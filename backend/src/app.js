import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import { registerHousehold } from './household.js';
import { registerIdentity } from './identity.js';
import { registerShopping } from './shopping.js';
import { registerEvents } from './events.js';
import { registerPersonalExpenses } from './personal-expenses.js';
import { registerPhotos } from './photos.js';

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Free variants of a taken name ("Kim 2", "Kim 3", …), short enough for the app's 20-character name field.
async function nameSuggestions(client, apartmentId, displayName) {
  const { rows } = await client.query('SELECT lower(display_name) AS name FROM members WHERE apartment_id = $1', [apartmentId]);
  const taken = new Set(rows.map(row => row.name));
  const suggestions = [];
  // "Kim 2" is taken: offer "Kim 3", not "Kim 2 2".
  const base = displayName.replace(/\s+\d+$/, '') || displayName;
  for (let n = 2; suggestions.length < 3 && n < 1000; n += 1) {
    const candidate = `${base.slice(0, 19 - String(n).length).trim()} ${n}`;
    if (!taken.has(candidate.toLowerCase())) suggestions.push(candidate);
  }
  return suggestions;
}
async function takenName(client, apartmentId, displayName) {
  const suggestions = await nameSuggestions(client, apartmentId, displayName);
  return new HttpError(409, `${displayName} is already taken in this apartment. Choose another name.`, { suggestions });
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
    // Added by a roommate and not yet signed in on their own phone.
    pending: !!row.added_by && !row.claimed_at,
  };
}

const CURRENCIES = ['CZK', 'EUR', 'USD'];

const tokenHash = token => createHash('sha256').update(token).digest('hex');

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

export function createApp(pool, { maxAttempts = 10, windowMs = 10 * 60 * 1000, receiptReader, chorePlanner, today } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  app.use('/receipts/scan', express.json({ limit: '6mb' }));
  app.use('/attachments',express.json({limit:'1100kb'}));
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
    if (!CURRENCIES.includes(currency)) throw new HttpError(400, 'Choose CZK, EUR or USD for your apartment.');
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

  // Lets the join screen reject a mistyped code before asking for a name.
  app.post('/apartments/check', rateLimiter(maxAttempts * 3, windowMs), async (req, res) => {
    const inviteCode = textField(req.body, 'inviteCode', 'Invite code', 16).toUpperCase();
    const { rowCount } = await pool.query('SELECT 1 FROM apartments WHERE invite_code = $1', [inviteCode]);
    if (!rowCount) throw new HttpError(404, 'No apartment with this code.');
    res.json({ found: true });
  });

  app.post('/apartments/join', rateLimiter(maxAttempts, windowMs), async (req, res) => {
    const displayName = textField(req.body, 'displayName', 'Your name', 60);
    const inviteCode = textField(req.body, 'inviteCode', 'Invite code', 16).toUpperCase();
    if (!/^(?:[A-Z0-9]{6}|[A-F0-9]{12})$/.test(inviteCode)) {
      throw new HttpError(400, 'Enter the invite code from your roommate.');
    }
    const result = await transaction(pool, async client => {
      const { rows: [apartment] } = await client.query('SELECT * FROM apartments WHERE invite_code = $1 FOR UPDATE', [inviteCode]);
      if (!apartment) throw new HttpError(404, 'No apartment found. Check the invite code and try again.');
      const { rows: [added] } = await client.query(
        `SELECT * FROM members WHERE apartment_id = $1 AND added_by IS NOT NULL AND claimed_at IS NULL AND lower(display_name) = lower($2)
         ORDER BY created_at LIMIT 1 FOR UPDATE`, [apartment.id, displayName]);
      if (!added) {
        // Roommates tell each other apart by name, so names are unique per apartment.
        const { rowCount } = await client.query('SELECT 1 FROM members WHERE apartment_id = $1 AND lower(display_name) = lower($2)', [apartment.id, displayName]);
        if (rowCount) throw await takenName(client, apartment.id, displayName);
        return addMemberSession(client, apartment, displayName);
      }
      const { rows: [claimed] } = await client.query('UPDATE members SET claimed_at = now() WHERE id = $1 RETURNING *', [added.id]);
      return issueSession(client, apartment, claimed);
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
  // Changes how amounts are labelled. Recorded numbers are not converted.
  app.patch('/apartment/currency', authenticate, async (req, res) => {
    const currency = req.body?.currency;
    if (!CURRENCIES.includes(currency)) throw new HttpError(400, 'Choose CZK, EUR or USD for your apartment.');
    await pool.query('UPDATE apartments SET currency = $1 WHERE id = $2', [currency, req.session.apartment.id]);
    res.json({ apartment: { ...req.session.apartment, currency } });
  });
  app.post('/members', authenticate, async (req, res) => {
    const displayName = textField(req.body, 'displayName', 'Name', 60);
    const member = await transaction(pool, async client => {
      await client.query('SELECT id FROM apartments WHERE id = $1 FOR UPDATE', [req.session.apartment.id]);
      const { rowCount } = await client.query('SELECT 1 FROM members WHERE apartment_id = $1 AND lower(display_name) = lower($2)', [req.session.apartment.id, displayName]);
      if (rowCount) throw await takenName(client, req.session.apartment.id, displayName);
      const { rows: [row] } = await client.query('INSERT INTO members (id, apartment_id, display_name, added_by) VALUES ($1, $2, $3, $4) RETURNING *',
        [randomUUID(), req.session.apartment.id, displayName, req.session.member.id]);
      return row;
    });
    res.status(201).json({ member: memberFrom(member) });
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

  registerShopping(app,pool,{authenticate,HttpError,textField,transaction});

  registerHousehold(app, pool, { authenticate, HttpError, textField, transaction, rateLimiter, receiptReader, chorePlanner, today });
  registerIdentity(app, pool, { authenticate, HttpError, transaction, rateLimiter, issueSession });
  registerEvents(app,pool,{authenticate,HttpError,textField,transaction,today});
  registerPersonalExpenses(app,pool,{authenticate,HttpError,textField,transaction});
  registerPhotos(app,pool,{authenticate,HttpError,transaction});

  app.use((_req, res) => res.status(404).json({ error: 'Endpoint not implemented.' }));
  app.use((error, _req, res, _next) => {
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message, ...error.details });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Send a valid JSON request.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    console.error('Roomie API error:', error.message);
    res.status(500).json({ error: 'Roomie could not complete this request. Please try again.' });
  });
  return app;
}
