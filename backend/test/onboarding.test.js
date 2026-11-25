import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, describe, it } from 'node:test';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { migrate } from '../src/migrations.js';

const schema = `roomie_test_${randomUUID().replaceAll('-', '')}`;
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${schema}` });
let server;
let baseUrl;
let creator;
let roommate;
let other;

async function listen(app) {
  const running = app.listen(0, '127.0.0.1');
  await new Promise(resolve => running.once('listening', resolve));
  return { server: running, baseUrl: `http://127.0.0.1:${running.address().port}` };
}
const close = running => new Promise((resolve, reject) => running.close(error => error ? reject(error) : resolve()));

async function request(path, { body, token, method = body ? 'POST' : 'GET', url = baseUrl } = {}) {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, headers: response.headers, body: response.status === 204 ? null : await response.json() };
}

describe('apartment onboarding with PostgreSQL', { concurrency: false }, () => {
  before(async () => {
    await admin.query(`CREATE SCHEMA ${schema}`);
    await pool.query(await readFile(new URL('../sql/001_initial.sql', import.meta.url), 'utf8'));
    await migrate(pool); // The server always migrates before it accepts requests.
    ({ server, baseUrl } = await listen(createApp(pool, { maxAttempts: 100 })));
  });
  after(async () => {
    if (server) await close(server);
    await pool.end();
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  });

  it('validates names before creating any rows', async () => {
    for (const body of [
      {}, { apartmentName: ' ', displayName: 'Alex' },
      { apartmentName: 'Home', displayName: ' ' },
      { apartmentName: 'X'.repeat(81), displayName: 'Alex' },
      { apartmentName: 'Home', displayName: 'X'.repeat(61) },
      { apartmentName: ['Home'], displayName: 'Alex' },
    ]) {
      assert.equal((await request('/apartments', { body })).status, 400);
    }
    assert.equal((await pool.query('SELECT count(*) FROM apartments')).rows[0].count, '0');
  });

  it('creates the apartment, first member and a hashed, expiring session', async () => {
    const result = await request('/apartments', { body: { apartmentName: '  Maple House  ', displayName: '  Alex  ' } });
    assert.equal(result.status, 201);
    creator = result.body;
    assert.equal(creator.apartment.name, 'Maple House');
    assert.equal(creator.member.displayName, 'Alex');
    assert.equal(creator.member.apartmentId, creator.apartment.id);
    assert.match(creator.apartment.inviteCode, /^[A-Z2-9]{6}$/);
    assert.match(creator.token, /^[A-Za-z0-9_-]{43}$/);
    const { rows: [stored] } = await pool.query('SELECT * FROM sessions WHERE member_id = $1', [creator.member.id]);
    assert.equal(stored.token_hash, createHash('sha256').update(creator.token).digest('hex'));
    assert.notEqual(stored.token_hash, creator.token);
    assert.ok(stored.expires_at > new Date());
    assert.equal(result.headers.get('cache-control'), 'no-store');
  });

  it('joins a second member with a trimmed, lowercase code', async () => {
    const result = await request('/apartments/join', {
      body: { inviteCode: ` ${creator.apartment.inviteCode.toLowerCase()} `, displayName: 'Sam' },
    });
    assert.equal(result.status, 201);
    roommate = result.body;
    assert.equal(roommate.apartment.id, creator.apartment.id);
    assert.notEqual(roommate.member.id, creator.member.id);
    assert.notEqual(roommate.token, creator.token);
    const me = await request('/me', { token: roommate.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.member.displayName, 'Sam');
  });

  it('rejects invalid and unknown codes without creating members or sessions', async () => {
    const before = (await pool.query('SELECT count(*) FROM members')).rows[0].count;
    assert.equal((await request('/apartments/join', { body: { inviteCode: 'bad', displayName: 'Pat' } })).status, 400);
    const unknownCode = (creator.apartment.inviteCode.startsWith('0') ? '1' : '0') + creator.apartment.inviteCode.slice(1);
    assert.equal((await request('/apartments/join', { body: { inviteCode: unknownCode, displayName: 'Pat' } })).status, 404);
    assert.equal((await pool.query('SELECT count(*) FROM members')).rows[0].count, before);
  });

  it('rejects missing, unknown and expired sessions', async () => {
    assert.equal((await request('/me')).status, 401);
    assert.equal((await request('/members', { token: creator.apartment.inviteCode })).status, 401);
    assert.equal((await request('/me', { token: 'x'.repeat(43) })).status, 401);
    const expired = (await request('/apartments/join', { body: { inviteCode: creator.apartment.inviteCode, displayName: 'Expired' } })).body;
    await pool.query("UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE member_id = $1", [expired.member.id]);
    assert.equal((await request('/me', { token: expired.token })).status, 401);
  });

  it('scopes roommate reads to the token even when another apartment ID is supplied', async () => {
    other = (await request('/apartments', { body: { apartmentName: 'Other House', displayName: 'Taylor' } })).body;
    const result = await request(`/members?apartmentId=${other.apartment.id}`, { token: creator.token });
    assert.equal(result.status, 200);
    assert.ok(result.body.members.some(member => member.id === roommate.member.id));
    assert.ok(result.body.members.every(member => member.apartmentId === creator.apartment.id));
    assert.ok(!result.body.members.some(member => member.id === other.member.id));
    const otherMembers = await request('/members', { token: other.token });
    assert.deepEqual(otherMembers.body.members.map(member => member.id), [other.member.id]);
  });

  it('rolls back apartment and member creation if session creation fails', async () => {
    const before = await pool.query('SELECT (SELECT count(*) FROM apartments) AS apartments, (SELECT count(*) FROM members) AS members');
    await pool.query('ALTER TABLE sessions ADD CONSTRAINT reject_test_sessions CHECK (false) NOT VALID');
    try {
      const result = await request('/apartments', { body: { apartmentName: 'Must Roll Back', displayName: 'Rollback' } });
      assert.equal(result.status, 500);
      assert.equal(result.body.error, 'Roomie could not complete this request. Please try again.');
      const after = await pool.query('SELECT (SELECT count(*) FROM apartments) AS apartments, (SELECT count(*) FROM members) AS members');
      assert.deepEqual(after.rows, before.rows);
      assert.equal((await request('/apartments/join', { body: { inviteCode: creator.apartment.inviteCode, displayName: 'Rollback Join' } })).status, 500);
      assert.deepEqual((await pool.query('SELECT (SELECT count(*) FROM apartments) AS apartments, (SELECT count(*) FROM members) AS members')).rows, before.rows);
    } finally {
      await pool.query('ALTER TABLE sessions DROP CONSTRAINT reject_test_sessions');
    }
  });

  it('keeps data and sessions when the API server restarts', async () => {
    await close(server);
    ({ server, baseUrl } = await listen(createApp(pool)));
    const result = await request('/me', { token: creator.token });
    assert.equal(result.status, 200);
    assert.equal(result.body.apartment.id, creator.apartment.id);
  });

  it('revokes only the signed-out session and retains the member', async () => {
    assert.equal((await request('/sessions/logout', { token: roommate.token, method: 'POST' })).status, 204);
    assert.equal((await request('/me', { token: roommate.token })).status, 401);
    assert.equal((await request('/me', { token: creator.token })).status, 200);
    const members = await request('/members', { token: creator.token });
    assert.ok(members.body.members.some(member => member.id === roommate.member.id));
  });

  it('rate-limits repeated invite attempts and gives a retry delay', async () => {
    const limited = await listen(createApp(pool, { maxAttempts: 2 }));
    try {
      const options = { body: { inviteCode: 'bad', displayName: 'Pat' }, url: limited.baseUrl };
      assert.equal((await request('/apartments/join', options)).status, 400);
      assert.equal((await request('/apartments/join', options)).status, 400);
      const result = await request('/apartments/join', options);
      assert.equal(result.status, 429);
      assert.ok(Number(result.headers.get('retry-after')) > 0);
    } finally { await close(limited.server); }
  });
});
