import assert from 'node:assert/strict';
import test from 'node:test';
import { apartmentInviteLink, normalizeInviteCode, parseApartmentInvite } from '../src/lib/invitations.ts';

test('invite links round trip and normalize lowercase codes', () => {
  assert.equal(apartmentInviteLink(' abc123def456 '), 'roomie://join?inviteCode=ABC123DEF456');
  assert.equal(parseApartmentInvite(apartmentInviteLink('ABC123DEF456')), 'ABC123DEF456');
  assert.equal(parseApartmentInvite('roomie://join/?inviteCode=abc123def456'), 'ABC123DEF456');
  assert.equal(parseApartmentInvite('roomie://join?inviteCode=%41BC123DEF456'), 'ABC123DEF456');
  assert.equal(parseApartmentInvite(' abc123def456 '), 'ABC123DEF456');
  assert.equal(parseApartmentInvite(' brno42 '), 'BRNO42');
  assert.equal(parseApartmentInvite(apartmentInviteLink('BRNO42')), 'BRNO42');
});

test('reject invalid codes and malformed or unrelated QR payloads', () => {
  for (const value of ['', 'ABC12', 'ABC123DEF4567', 'GBC123DEF456', 'roomie://join',
    'https://example.com/join?inviteCode=ABC123DEF456', 'roomie://other?inviteCode=ABC123DEF456',
    'roomie://join/other?inviteCode=ABC123DEF456', 'roomie://user@join?inviteCode=ABC123DEF456',
    'roomie://join:8080?inviteCode=ABC123DEF456', 'roomie://join?inviteCode=ABC123DEF456#other',
    'roomie://join?inviteCode=ABC123DEF456&inviteCode=123456ABCDEF',
    'roomie://join?inviteCode=ABC123DEF456&token=private', 'not a url', 'a'.repeat(1000)]) {
    assert.equal(parseApartmentInvite(value), null, value);
  }
  assert.equal(normalizeInviteCode('ABC123DEF456\nX'), null);
  assert.throws(() => apartmentInviteLink('invalid'));
});
