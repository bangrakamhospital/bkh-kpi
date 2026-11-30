/**
 * Small-cell suppression of person counts published per tambon plus the
 * district total. Pure (no I/O), server and client safe, but it must run
 * on the server: the exact counts may never leave it. Shared by the
 * elderly page and the vulnerable-group map so that both hide exactly the
 * same numbers. Rule: docs/kpi/district-center.md.
 */

/** Counts 1..(SMALL_CELL_MIN - 1) are hidden; 0 may stay visible. */
export const SMALL_CELL_MIN = 5;

export const isSmallCell = (n: number): boolean =>
  n > 0 && n < SMALL_CELL_MIN;

/** Nothing is published about a group of 1..(SMALL_BASE_MIN - 1) people. */
export const SMALL_BASE_MIN = 30;

export const isSmallBase = (n: number): boolean => n > 0 && n < SMALL_BASE_MIN;

export interface TambonCount {
  /** 6-digit tambon code. */
  areaCode: string;
  /** People found. */
  done: number;
  /**
   * People assessed. Pass it on EVERY page that shows the same count when
   * any page publishes the number assessed (rule 5).
   */
  target?: number;
}

export interface SuppressedTambonTotals {
  /** areaCode -> count; null = suppressed. */
  tambons: Map<string, number | null>;
  /** Sum of the rows; null = suppressed. */
  district: number | null;
}

/**
 * 1. A tambon with 1-4 people is suppressed.
 * 2. When exactly one is, the tambon with the next smallest NON-ZERO count
 *    is suppressed too (ties: smaller areaCode, so every page picks the
 *    same one); when there is none, the district total is suppressed.
 * 3. A district total of 1-4 is suppressed.
 * 4. When every suppressed tambon holds the SAME count, the district total
 *    is suppressed: zeros stay visible, so a hidden tambon is known to be
 *    1-4, and n hidden tambons that add up to n (all 1) or 4n (all 4)
 *    would otherwise be recovered exactly by subtraction.
 * 5. Small base: a tambon with 1-29 people ASSESSED (`target`) is
 *    suppressed whatever its count, even 0, and so is the district total.
 *    Otherwise "suppressed" would mean 1..target, i.e. exactly 1 when one
 *    person was assessed (such bases occur early in a year). So null may
 *    be 0.
 * 6. Rule 2 must leave both hidden tambons exchangeable, or the reader can
 *    tell which one holds 1-4 and subtract. The district total is also
 *    suppressed when the secondary count equals a published one (the tie
 *    rule tells them apart) or exceeds the number assessed in the other
 *    hidden tambon.
 *
 * 7. Half of the base: disjoint groups share one base (homebound + bedbound
 *    <= assessed), so one group's count could bound the other's down to a
 *    single value. A tambon where MORE than half of the assessed people are
 *    found is suppressed, and so is the district total. The district total
 *    is also suppressed when the hidden tambons together hold more than
 *    half of the base of any one of them. Every split that the reader must
 *    consider for one group then fits in its half of the base, whatever the
 *    other group is, so two groups tell no more than each one alone (for
 *    two disjoint groups; a third one would need thirds).
 *
 * Checked by listing every input in bounded sets (one group: up to 4
 * tambons; two disjoint groups together: up to 3) against a reader who
 * knows these rules and the bases: no count of 1-4 was recoverable. Not a
 * proof for all 11 tambons. Scope: docs/kpi/district-center.md.
 *
 * `rows` must be disjoint groups of people that add up to the district;
 * rows of one areaCode are summed first. Throws on a value that is not a
 * non-negative integer (fails closed instead of publishing it).
 */
export function suppressTambonTotals(
  rows: readonly TambonCount[],
): SuppressedTambonTotals {
  const exact = new Map<string, number>();
  const base = new Map<string, number>();
  const add = (map: Map<string, number>, code: string, n: number) => {
    if (!Number.isInteger(n) || n < 0) throw new RangeError("invalid count");
    map.set(code, (map.get(code) ?? 0) + n);
  };
  for (const { areaCode, done, target } of rows) {
    add(exact, areaCode, done);
    if (target !== undefined) add(base, areaCode, target);
  }
  const total = [...exact.values()].reduce((a, b) => a + b, 0);

  const hidden = new Set<string>();
  let hideDistrict = isSmallCell(total);
  for (const [code, n] of exact) if (isSmallCell(n)) hidden.add(code);
  for (const [code, n] of base) {
    const found = exact.get(code) ?? 0;
    if (!isSmallBase(n) && found * 2 <= n) continue;
    hidden.add(code);
    hideDistrict = true;
  }

  if (hidden.size === 1) {
    const [primary] = hidden;
    const [next, afterNext] = [...exact]
      .filter(([code, n]) => n > 0 && !hidden.has(code))
      .sort(([a, x], [b, y]) => x - y || (a < b ? -1 : 1));
    if (next) hidden.add(next[0]);
    if (
      !next ||
      next[1] === afterNext?.[1] ||
      next[1] > (base.get(primary) ?? Infinity)
    ) {
      hideDistrict = true;
    }
  }
  if (new Set([...hidden].map((code) => exact.get(code))).size === 1) {
    hideDistrict = true;
  }
  const hiddenSum = [...hidden].reduce((n, c) => n + (exact.get(c) ?? 0), 0);
  if ([...hidden].some((c) => hiddenSum * 2 > (base.get(c) ?? Infinity))) {
    hideDistrict = true;
  }

  return {
    tambons: new Map(
      [...exact].map(([code, n]) => [code, hidden.has(code) ? null : n]),
    ),
    district: hideDistrict ? null : total,
  };
}
