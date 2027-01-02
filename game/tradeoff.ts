/** The main trade-off of an option in one line: this year's EPS against where value stands in 3 years. */
import { centUnit } from './format';
import type { OptionRead, Range } from './forecasts';

/** Which way a range points: 1 up, -1 down, 0 no real change, null when it could go either way. */
const way = (r: Range, flat: number): 1 | -1 | 0 | null => (r.lo > flat ? 1 : r.hi < -flat ? -1 : r.lo >= -flat && r.hi <= flat ? 0 : null);
/** Under these, a change is "a little" or "slightly". */
const SMALL_EPS = 0.02;
const SMALL_VALUE = 0.02;

/** `baseEps4` is the EPS over the next four quarters if you pass. The thresholds match the colors in the table under it. */
export function tradeoff(o: OptionRead, baseEps4: number): string {
  // A cent and half a percent at the most, either way: that is no trade-off.
  if (Math.max(-o.eps.lo, o.eps.hi) < centUnit() && Math.max(-o.valueY3.lo, o.valueY3.hi) < 0.005) return 'Little change to EPS this year or value in 3 years.';
  const now = way(o.eps, 0.004);
  const later = way(o.valueY3, 0.0005);
  const bit = Math.abs(o.eps.mid) < SMALL_EPS * Math.max(0.2, Math.abs(baseEps4));
  const slight = Math.abs(o.valueY3.mid) < SMALL_VALUE;
  const near = now === null ? 'EPS could go either way this year' : now === 0 ? 'EPS barely moves this year' : `${bit ? 'A little ' : ''}${now > 0 ? 'more' : 'less'} EPS this year`;
  const far =
    later === null ? 'value in 3 years could go either way' : later === 0 ? 'value in 3 years barely moves' : `a ${slight ? 'slightly ' : ''}${later > 0 ? 'higher' : 'lower'} value in 3 years`;
  const text =
    now === null && later === null
      ? 'EPS this year and value in 3 years could both go either way'
      : now === 0 && later === 0
        ? 'Little change to EPS this year or value in 3 years'
        : `${near}${now && later && now !== later ? ', but ' : later && now ? ' and ' : later ? ', with ' : ', and '}${far}`;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}
