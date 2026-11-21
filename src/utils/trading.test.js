import test from 'node:test';
import assert from 'node:assert/strict';
import { indiaDate, nextTradingDate, shiftDateOnly } from './trading.js';

test('next trading date skips Saturday and Sunday', () => {
  assert.equal(nextTradingDate('2026-11-21'), '2026-11-23');
  assert.equal(nextTradingDate('2026-11-22'), '2026-11-23');
  assert.equal(nextTradingDate('2026-11-20'), '2026-11-23');
  assert.equal(nextTradingDate('2026-11-23'), '2026-11-24');
});

test('next trading date skips manual market holidays', () => {
  assert.equal(nextTradingDate('2026-11-20', ['2026-11-23']), '2026-11-24');
  assert.equal(nextTradingDate('2026-11-23', ['2026-11-24']), '2026-11-25');
});

test('date values remain date-only strings', () => {
  assert.equal(shiftDateOnly('2026-11-30', 1), '2026-12-01');
  assert.match(indiaDate(new Date('2026-11-21T12:00:00.000Z')), /^\d{4}-\d{2}-\d{2}$/);
});
