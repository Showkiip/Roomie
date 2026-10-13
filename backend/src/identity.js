import { createHash, createHmac, randomBytes } from 'node:crypto';

export function registerIdentity(app, pool, { authenticate, HttpError, transaction, rateLimiter, issueSession }) {
  const hash = value => createHash('sha256').update(value).digest('hex');
  app.post('/identity/recovery', authenticate, async (req, res) => {
    const key = `ROOMIE-${randomBytes(32).toString('base64url')}`;
    await pool.query(`INSERT INTO member_recovery (member_id,key_hash) VALUES ($1,$2)
      ON CONFLICT (member_id) DO UPDATE SET key_hash=EXCLUDED.key_hash, request_id=NULL, consumed_at=NULL, created_at=now()`, [req.session.member.id, hash(key)]);
    res.status(201).json({ recoveryKey: key });
  });
  app.delete('/identity/recovery', authenticate, async (req, res) => {
    await pool.query('DELETE FROM member_recovery WHERE member_id=$1', [req.session.member.id]);
    res.status(204).end();
  });
  app.post('/identity/recover', rateLimiter(10, 10 * 60 * 1000), async (req, res) => {
    const key = typeof req.body?.recoveryKey === 'string' ? req.body.recoveryKey.trim() : '';
    const requestId = req.body?.requestId;
    if (!/^ROOMIE-[A-Za-z0-9_-]{43}$/.test(key) || typeof requestId !== 'string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(requestId)) throw new HttpError(400, 'Enter your private recovery key.');
    // Derive a repeatable token from the secret key and retry UUID. Only its hash
    // is stored. A lost response can be retried without losing the recovered identity.
    const token = createHmac('sha256', key).update(`Roomie recovery v1:${requestId}`).digest('base64url');
    const result = await transaction(pool, async client => {
      const { rows: [recovery] } = await client.query('SELECT * FROM member_recovery WHERE key_hash=$1 FOR UPDATE', [hash(key)]);
      if (!recovery || (recovery.consumed_at && recovery.request_id !== requestId)) throw new HttpError(400, 'This recovery key is invalid or has already been used.');
      const { rows: [member] } = await client.query('SELECT * FROM members WHERE id=$1', [recovery.member_id]);
      const { rows: [apartment] } = await client.query('SELECT * FROM apartments WHERE id=$1', [member.apartment_id]);
      if (recovery.consumed_at) {
        const { rows: [session] } = await client.query('SELECT expires_at FROM sessions WHERE token_hash=$1 AND expires_at > now()', [hash(token)]);
        if (!session) throw new HttpError(400, 'This recovery session has ended. Use your latest recovery key.');
        return { apartment: { id: apartment.id, name: apartment.name, inviteCode: apartment.invite_code, currency: apartment.currency, createdAt: apartment.created_at }, member: { id: member.id, apartmentId: member.apartment_id, displayName: member.display_name, createdAt: member.created_at }, token, expiresAt: session.expires_at };
      }
      await client.query('DELETE FROM sessions WHERE member_id=$1', [member.id]);
      const response = await issueSession(client, apartment, member, token);
      await client.query('UPDATE member_recovery SET request_id=$1, consumed_at=now() WHERE member_id=$2', [requestId, member.id]);
      return response;
    });
    res.json(result);
  });
}
