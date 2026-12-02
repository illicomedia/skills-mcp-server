/**
 * Whether a verified seat file (license format 2, D35) may be used now: checks 3 and 4 of
 * docs/specs/license-v2-seats.md §3, after its signature verified. Its messages may name the
 * seat: a signed file's ids come from the issuer, never from a file a caller made up.
 */

import { DAY_MS } from '../dates.js';
import { PRICING_URL } from '../links.js';
import type { SeatLicense } from './format.types.js';

/** The longest validity a seat file may claim: bounds the delay before a removed seat stops. */
const MAX_VALIDITY_DAYS = 92;

/** Tolerance for a computer clock slightly behind the issuer's. */
const CLOCK_SKEW_MS = 300_000;

const RENEW = `Download a fresh one from your organization's account: ${PRICING_URL}`;

/** Why a seat cannot be used now: a malformed window, or a seat that is not active at `now`. */
interface SeatProblem {
  readonly message: string;
  /** A genuine seat outside its window (expired, or not valid yet), not a malformed file. */
  readonly inactive: boolean;
}

/** Why `seat` cannot be used at `now` (milliseconds since the epoch), or null when it can. */
function seatProblem(seat: SeatLicense, now: number): SeatProblem | null {
  const start = Date.parse(seat.issued_at);
  const end = Date.parse(seat.valid_until);
  const named = `seat ${seat.seat_id}, license ${seat.license_id}`;
  if (end <= start) {
    return {
      message: `Invalid license: the seat file ends before it starts. Free tier active. ${RENEW}`,
      inactive: false,
    };
  }
  if (end - start > MAX_VALIDITY_DAYS * DAY_MS) {
    return {
      message: `Invalid license: the seat file is valid for more than ${MAX_VALIDITY_DAYS} days, which this server refuses. Free tier active. ${RENEW}`,
      inactive: false,
    };
  }
  if (now < start - CLOCK_SKEW_MS) {
    return {
      message: `Your seat file (${named}) is valid from ${seat.issued_at}: check this computer's clock. Free tier active.`,
      inactive: true,
    };
  }
  if (now > end) {
    return {
      message: `Your seat file (${named}) expired on ${seat.valid_until}. Free tier active. ${RENEW}`,
      inactive: true,
    };
  }
  return null;
}

export { seatProblem };
