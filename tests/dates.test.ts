import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { DAY_MS, dayOf, isRealDay, isRealInstant } from '../dist/dates.js';

describe('dates', () => {
  test('isRealDay: a real YYYY-MM-DD day, leap days included', () => {
    for (const day of ['2026-01-01', '2028-02-29', '2026-12-31', '0001-01-01']) {
      assert.equal(isRealDay(day), true, day);
    }
    for (const day of [
      '2026-02-29', // not a leap year
      '2026-02-30',
      '2026-04-31',
      '2026-13-01',
      '2026-00-10',
      '2026-01-00',
      '2026-1-1',
      '26-01-01',
      '2026-01-01T00:00:00Z',
      ' 2026-01-01',
      '',
    ]) {
      assert.equal(isRealDay(day), false, day);
    }
  });

  test('isRealInstant: a real UTC instant, with or without a fraction of a second', () => {
    for (const instant of [
      '2026-11-12T00:00:00Z',
      '2028-02-29T23:59:59Z',
      '2026-11-12T09:30:00.5Z',
      '2026-11-12T09:30:00.123456Z',
    ]) {
      assert.equal(isRealInstant(instant), true, instant);
    }
    for (const instant of [
      '2026-02-30T00:00:00Z', // Date.parse reads it as March 2
      '2026-01-01T24:00:00Z', // Date.parse reads it as the next day
      '2026-01-01T23:60:00Z',
      '2026-01-01T23:59:60Z',
      '2026-01-01T00:00:00',
      '2026-01-01T00:00:00+00:00',
      '2026-01-01 00:00:00Z',
      '2026-01-01T00:00:00.Z',
      '2026-01-01',
      '',
    ]) {
      assert.equal(isRealInstant(instant), false, instant);
    }
  });

  test('dayOf: the UTC day of an instant; DAY_MS: the milliseconds of a day', () => {
    assert.equal(dayOf('2026-11-12T00:00:00Z'), '2026-11-12');
    assert.equal(dayOf('2026-01-02T23:59:59.999Z'), '2026-01-02');
    assert.equal(dayOf(new Date(Date.UTC(2026, 1, 3, 12)).toISOString()), '2026-02-03');
    assert.equal(DAY_MS, Date.UTC(2026, 0, 2) - Date.UTC(2026, 0, 1));
  });
});
