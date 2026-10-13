import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import { registerHousehold } from './household.js';
import { registerIdentity } from './identity.js';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function textField(body, field, label, maxLength) {
  if (typeof body?.[field] !== 'string') throw new HttpError(400, `${label} is required.`);
  const value = body[field].trim();
  if (!value || value.length > maxLength) {
    throw new HttpError(400, `${label} must be between 1 and ${maxLength} characters.`);
  }
  return value;
}

function apartmentFrom(row) {
  return {
    id: row.apartment_id,
    name: row.apartment_name,
    inviteCode: row.invite_code,
    currency: row.currency,
    createdAt: row.apartment_created_at,
  };
}

function memberFrom(row) {
  return {
    id: row.id,
    apartmentId: row.apartment_id,
    displayName: row.display_name,
    createdAt: row.created_at,
  };
}

const tokenHash = token => createHash('sha256').update(token).digest('hex');

function shoppingItemFrom(row) {
  return {
    id: row.id,
    apartmentId: row.apartment_id,
    name: row.name,
    purchased: row.purchased,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

function shoppingId(req) {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(req.params.id)) {
    throw new HttpError(400, 'Invalid shopping item.');
  }
  return req.params.id;
}

// Prototype limiter: scoped to the process and reset on restart.
function rateLimiter(maxAttempts, windowMs) {
  const attempts = new Map();
  return (req, res, next) => {
    const now = Date.now();
    for (const [key, entry] of attempts) {
      if (entry.resetAt <= now) attempts.delete(key);
    }
    const key = req.ip;
    const entry = attempts.get(key) ?? { count: 0, resetAt: now + windowMs };
    if (entry.count >= maxAttempts || (!attempts.has(key) && attempts.size >= 10000)) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      return res.status(429).json({ error: 'Too many attempts. Please wait and try again.' });
    }
    entry.count += 1;
    attempts.set(key, entry);
    next();
  };
}

async function transaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function addMemberSession(client, apartment, displayName) {
  const { rows: [member] } = await client.query(
    'INSERT INTO members (id, apartment_id, display_name) VALUES ($1, $2, $3) RETURNING *',
    [randomUUID(), apartment.id, displayName],
  );
  return issueSession(client, apartment, member);
}

async function issueSession(client, apartment, member, token = randomBytes(32).toString('base64url')) {
  const { rows: [session] } = await client.query(
    "INSERT INTO sessions (token_hash, member_id, expires_at) VALUES ($1, $2, now() + interval '30 days') RETURNING expires_at",
    [tokenHash(token), member.id],
  );
  return {
    apartment: {
      id: apartment.id,
      name: apartment.name,
      inviteCode: apartment.invite_code,
      currency: apartment.currency,
      createdAt: apartment.created_at,
    },
    member: memberFrom(member),
    token,
    expiresAt: session.expires_at,
  };
}

export function createApp(pool, { maxAttempts = 10, windowMs = 10 * 60 * 1000, receiptReader, today } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  app.use('/receipts/scan', express.json({ limit: '6mb' }));
  app.use(express.json({ limit: '100kb' }));
  // Authenticated responses include private membership and invitation data.
  app.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  app.get('/health', (_req, res) => res.json({ status: 'ok', app: 'Roomie', stage: 'household' }));
  app.get('/health/database', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });

  app.post('/apartments', rateLimiter(maxAttempts, windowMs), async (req, res) => {
    const apartmentName = textField(req.body, 'apartmentName', 'Apartment name', 80);
    const displayName = textField(req.body, 'displayName', 'Your name', 60);
    const currency = req.body.currency ?? 'CZK';
    if (!['CZK', 'EUR'].includes(currency)) throw new HttpError(400, 'Choose CZK or EUR for your apartment.');
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const result = await transaction(pool, async client => {
          const { rows: [apartment] } = await client.query(
            'INSERT INTO apartments (id, name, invite_code, currency) VALUES ($1, $2, $3, $4) RETURNING *',
            [randomUUID(), apartmentName, Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join(''), currency],
          );
          return addMemberSession(client, apartment, displayName);
        });
        return res.status(201).json(result);
      } catch (error) {
        if (error.code !== '23505' || error.constraint !== 'apartments_invite_code_key' || attempt === 2) throw error;
      }
    }
  });

  app.post('/apartments/join', rateLimiter(maxAttempts, windowMs), async (req, res) => {
    const displayName = textField(req.body, 'displayName', 'Your name', 60);
    const inviteCode = textField(req.body, 'inviteCode', 'Invite code', 16).toUpperCase();
    if (!/^(?:[A-Z0-9]{6}|[A-F0-9]{12})$/.test(inviteCode)) {
      throw new HttpError(400, 'Enter the invite code from your roommate.');
    }
    const result = await transaction(pool, async client => {
      const { rows: [apartment] } = await client.query('SELECT * FROM apartments WHERE invite_code = $1', [inviteCode]);
      if (!apartment) throw new HttpError(404, 'No apartment found. Check the invite code and try again.');
      return addMemberSession(client, apartment, displayName);
    });
    res.status(201).json(result);
  });

  async function authenticate(req, _res, next) {
    const authorization = req.get('Authorization');
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(authorization ?? '');
    if (!match) throw new HttpError(401, 'A valid Roomie session is required.');
    const hash = tokenHash(match[1]);
    const { rows: [row] } = await pool.query(
      `SELECT m.*, a.name AS apartment_name, a.invite_code, a.currency,
              a.created_at AS apartment_created_at
       FROM sessions s JOIN members m ON m.id = s.member_id
       JOIN apartments a ON a.id = m.apartment_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hash],
    );
    if (!row) throw new HttpError(401, 'Your session has expired. Please join your apartment again.');
    req.session = { apartment: apartmentFrom(row), member: memberFrom(row), hash };
    next();
  }

  app.get('/me', authenticate, (req, res) => {
    res.json({ apartment: req.session.apartment, member: req.session.member });
  });
  app.get('/members', authenticate, async (req, res) => {
    const { rows } = await pool.query(
      'SELECT * FROM members WHERE apartment_id = $1 ORDER BY created_at, id',
      [req.session.apartment.id],
    );
    res.json({ members: rows.map(memberFrom) });
  });
  app.post('/sessions/logout', authenticate, async (req, res) => {
    await pool.query('DELETE FROM sessions WHERE token_hash = $1', [req.session.hash]);
    res.status(204).end();
  });

  app.get('/shopping', authenticate, async (req, res) => {
    const { rows } = await pool.query(
      'SELECT * FROM shopping_items WHERE apartment_id = $1 ORDER BY purchased, created_at DESC, id',
      [req.session.apartment.id],
    );
    res.json({ items: rows.map(shoppingItemFrom) });
  });
  app.post('/shopping', authenticate, async (req, res) => {
    const name = textField(req.body, 'name', 'Item name', 120);
    const { rows: [item] } = await pool.query(
      'INSERT INTO shopping_items (id, apartment_id, name, created_by) VALUES ($1, $2, $3, $4) RETURNING *',
      [randomUUID(), req.session.apartment.id, name, req.session.member.id],
    );
    res.status(201).json({ item: shoppingItemFrom(item) });
  });
  app.patch('/shopping/:id', authenticate, async (req, res) => {
    const id = shoppingId(req);
    if (typeof req.body?.purchased !== 'boolean') throw new HttpError(400, 'Purchased must be true or false.');
    const { rows: [item] } = await pool.query(
      'UPDATE shopping_items SET purchased = $1 WHERE id = $2 AND apartment_id = $3 RETURNING *',
      [req.body.purchased, id, req.session.apartment.id],
    );
    if (!item) throw new HttpError(404, 'This shopping item is no longer available. Refresh the list.');
    res.json({ item: shoppingItemFrom(item) });
  });
  app.delete('/shopping/:id', authenticate, async (req, res) => {
    const result = await pool.query(
      'DELETE FROM shopping_items WHERE id = $1 AND apartment_id = $2',
      [shoppingId(req), req.session.apartment.id],
    );
    if (!result.rowCount) throw new HttpError(404, 'This shopping item is no longer available. Refresh the list.');
    res.status(204).end();
  });

  registerHousehold(app, pool, { authenticate, HttpError, textField, transaction, rateLimiter, receiptReader, today });
  registerIdentity(app, pool, { authenticate, HttpError, transaction, rateLimiter, issueSession });

  app.use((_req, res) => res.status(404).json({ error: 'Endpoint not implemented.' }));
  app.use((error, _req, res, _next) => {
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Send a valid JSON request.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    console.error('Roomie API error:', error.message);
    res.status(500).json({ error: 'Roomie could not complete this request. Please try again.' });
  });
  return app;
}
