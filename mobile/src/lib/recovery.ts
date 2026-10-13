export function parseRecoveryKey(value: string): string | null {
  const key = value.trim();
  return /^ROOMIE-[A-Za-z0-9_-]{43}$/.test(key) ? key : null;
}
