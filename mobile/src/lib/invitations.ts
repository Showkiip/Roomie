const inviteCodePattern = /^(?:[A-Z0-9]{6}|[A-F0-9]{12})$/i;

export function normalizeInviteCode(value: string): string | null {
  const code = value.trim();
  return inviteCodePattern.test(code) ? code.toUpperCase() : null;
}

export function apartmentInviteLink(inviteCode: string): string {
  const code = normalizeInviteCode(inviteCode);
  if (!code) throw new Error('Invalid apartment invite code');
  return `roomie://join?inviteCode=${code}`;
}

// QR contents are untrusted. Accept only our invitation format or a plain invite code.
export function parseApartmentInvite(value: string): string | null {
  if (value.length > 256) return null;
  const code = normalizeInviteCode(value);
  if (code) return code;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'roomie:' || url.hostname.toLowerCase() !== 'join' ||
        !['', '/'].includes(url.pathname) || url.port || url.username || url.password || url.hash) return null;
    const entries = [...url.searchParams.entries()];
    if (entries.length !== 1 || entries[0][0] !== 'inviteCode') return null;
    return normalizeInviteCode(entries[0][1]);
  } catch {
    return null;
  }
}
