/**
 * Calendar days and UTC instants as files write them, checked strictly: Date.parse quietly accepts
 * impossible ones (2026-02-30 is read as March 2, and 24:00 as the next day), so a date counts only
 * when it reads back as written.
 */

/** A calendar day: YYYY-MM-DD. */
const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/** A UTC instant: YYYY-MM-DDTHH:MM:SS, an optional fraction of a second, then Z. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;

/** Characters of "YYYY-MM-DD" and of "YYYY-MM-DDTHH:MM:SS". */
const DAY_LENGTH = 10;
const SECONDS_LENGTH = 19;

/** The milliseconds of a day. */
const DAY_MS = 86_400_000;

/** Whether `value` parses and reads back the same up to its first `length` characters. */
function readsBack(value: string, length: number): boolean {
  const time = Date.parse(value);
  return (
    !Number.isNaN(time) && new Date(time).toISOString().slice(0, length) === value.slice(0, length)
  );
}

/** Whether `value` is a real calendar day, written YYYY-MM-DD. */
function isRealDay(value: string): boolean {
  return DAY.test(value) && readsBack(value, DAY_LENGTH);
}

/** Whether `value` is a real UTC instant, written YYYY-MM-DDTHH:MM:SS[.fraction]Z. */
function isRealInstant(value: string): boolean {
  return INSTANT.test(value) && readsBack(value, SECONDS_LENGTH);
}

/** The UTC day (YYYY-MM-DD) of an ISO-8601 UTC instant. */
function dayOf(instant: string): string {
  return instant.slice(0, DAY_LENGTH);
}

export { DAY_MS, dayOf, INSTANT, isRealDay, isRealInstant };
