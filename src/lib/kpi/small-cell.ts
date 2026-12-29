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

export interface SuppressedSeries {
  /** Same order as the input; null = suppressed (1-4, or its complement). */
  values: (number | null)[];
  /** Sum of the input; null = suppressed. */
  total: number | null;
}

export interface SeriesOptions {
  /** Cells that must be hidden whatever their value (e.g. set by another table). */
  forced?: readonly boolean[];
  /** The total must be hidden (e.g. hidden in another table). */
  forceTotal?: boolean;
}

/**
 * Small-cell suppression of a series of disjoint counts published with
 * their total (e.g. visits or operations per day of a period). Same idea
 * as suppressTambonTotals() rules 1-4 and 6, for a series without a base:
 *  1. a value of 1-4 is hidden (0 stays visible), and every `forced` cell;
 *  2. when the total is published and exactly one value is hidden, or
 *     every hidden value is the same (n hidden values adding up to n or 4n
 *     would be recovered exactly), the smallest other NON-ZERO value is
 *     hidden too (ties: the earlier one); when there is none, or that
 *     value ties with a published one, the total is hidden as well;
 *  3. a total of 1-4 (or `forceTotal`) is hidden; a hidden total with no
 *     hidden value would equal the sum of the published ones, so the
 *     smallest non-zero value is hidden too.
 * Throws on a value that is not a non-negative integer (fails closed).
 */
export function suppressSeries(
  values: readonly number[],
  options: SeriesOptions = {},
): SuppressedSeries {
  for (const n of values) {
    if (!Number.isInteger(n) || n < 0) throw new RangeError("invalid count");
  }
  const total = values.reduce((a, b) => a + b, 0);
  const hidden = new Set<number>();
  values.forEach((n, i) => {
    if (isSmallCell(n) || options.forced?.[i]) hidden.add(i);
  });
  let hideTotal = isSmallCell(total) || options.forceTotal === true;

  const smallestVisible = (): number => {
    let next = -1;
    values.forEach((n, i) => {
      if (n > 0 && !hidden.has(i) && (next < 0 || n < values[next])) next = i;
    });
    return next;
  };

  if (hideTotal) {
    if (hidden.size === 0) {
      const next = smallestVisible();
      if (next >= 0) hidden.add(next);
    }
  } else {
    const sameValues = hidden.size > 1 && new Set([...hidden].map((i) => values[i])).size === 1;
    if (hidden.size === 1 || sameValues) {
      const next = smallestVisible();
      if (next < 0) {
        hideTotal = true;
      } else {
        hidden.add(next);
        if (values.some((n, i) => !hidden.has(i) && n === values[next])) hideTotal = true;
      }
    }
  }
  return {
    values: values.map((n, i) => (hidden.has(i) ? null : n)),
    total: hideTotal ? null : total,
  };
}

export interface SuppressedHierarchy {
  /** Leaves per group (e.g. days of each month); null = hidden. */
  leaves: (number | null)[][];
  /** Group totals (e.g. months); null = hidden. */
  groups: (number | null)[];
  /** Grand total (e.g. fiscal year); null = hidden. */
  total: number | null;
}

/**
 * Two-level suppression (days -> months -> fiscal year) for counts that
 * are published at every level on different views: the days of a month
 * with the month total (month view) and the months with the year total
 * (year view). One decision per cell, so no view can be combined with
 * another to recover a hidden value:
 *  1. each group: suppressSeries(leaves) (forced leaves / total allowed);
 *  2. the groups: suppressSeries(group totals), the groups hidden in 1
 *     forced;
 *  3. a group newly hidden in 2 is re-run with its total forced hidden
 *     (so at least one of its leaves is hidden too).
 */
export function suppressHierarchy(
  leaves: readonly (readonly number[])[],
  options: {
    forcedLeaves?: readonly (readonly boolean[])[];
    forcedGroups?: readonly boolean[];
    forceTotal?: boolean;
  } = {},
): SuppressedHierarchy {
  const runGroup = (g: number, forceTotal: boolean) =>
    suppressSeries(leaves[g], {
      forced: options.forcedLeaves?.[g],
      forceTotal: forceTotal || options.forcedGroups?.[g] === true,
    });
  const groups = leaves.map((_, g) => runGroup(g, false));
  const sums = leaves.map((l) => l.reduce((a, b) => a + b, 0));
  const top = suppressSeries(sums, {
    forced: groups.map((r) => r.total === null),
    forceTotal: options.forceTotal,
  });
  top.values.forEach((v, g) => {
    if (v === null && groups[g].total !== null) groups[g] = runGroup(g, true);
  });
  return {
    leaves: groups.map((r) => r.values),
    groups: top.values,
    total: top.total,
  };
}
