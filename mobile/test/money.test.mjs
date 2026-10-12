import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAmount, formatMoney, requestId } from '../src/lib/household.ts';

test('parses exact cents without floating point rounding or partial inputs', () => {
  for (const [value, expected] of [['1.50', 150], [' 12,34 ', 1234], ['0.01', 1], ['1000000', 100000000], ['001.5', 150]]) assert.equal(parseAmount(value), expected);
  for (const value of ['', '0', '-1', '1.001', '1e2', '12abc', '.1', '1,2.3', '1000000.01', 'Infinity']) assert.equal(parseAmount(value), null, value);
});
test('shows apartment currency and creates UUID retry identifiers', () => {
  assert.equal(formatMoney(1500, 'EUR'), '€15.00');
  assert.match(formatMoney(1500, 'CZK'), /15\.00/);
  assert.match(requestId(), /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/);
});
