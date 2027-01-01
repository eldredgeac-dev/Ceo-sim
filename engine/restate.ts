/**
 * Like-for-like results (design doc §5.3). When a business is bought, sold, spun off, part-listed or split, the quarters before
 * it are restated as if the change had always been there, so a comparison shows how the business did and not
 * what you bought or sold. Every screen, the P/E, the board and the Street read past quarters through here. What was reported
 * stays as it was in the records. A quarter from the deal on needs no restating, so the adjustment ends by itself
 * once the quarter a year ago has the deal in it too.
 */
import type { CompanyState, PeriodPoint, PortfolioChange, TrailingPoint, UnitPoint } from './types';

const nothing = (id: string, price: number): UnitPoint => ({ id, revenue: 0, volume: 0, price, acquired: 0, ebitda: 0, gross: 0, rd: 0, ebit: 0 });
/** Gross profit and R&D of a unit in a quarter. Old saves didn't keep them: its share of the company's then. */
const linesOf = (p: PeriodPoint, u: UnitPoint) => {
  const share = p.revenue > 0 ? u.revenue / p.revenue : 0;
  const [gross, rd] = [u.gross ?? (p.revenue - p.cogs) * share, u.rd ?? p.rd * share];
  return { gross, rd, sga: gross - rd - u.ebitda, depreciation: u.ebitda - u.ebit };
};

/** A unit's causes of its margin, kept adding up to the margin after its profit is restated. */
const reparted = (was: UnitPoint, now: UnitPoint, cause: string): UnitPoint => {
  if (!was.parts || was.revenue <= 0 || now.revenue <= 0) return now;
  return { ...now, parts: { ...was.parts, [cause]: (was.parts[cause] ?? 0) + now.ebit / now.revenue - was.ebit / was.revenue } };
};

/** One quarter from before a change, as if the change had already been made. */
export function applyChange(p: PeriodPoint, c: PortfolioChange): PeriodPoint {
  const old = p.units.find((u) => u.id === c.unitId);
  /** What the change does to the company's own lines. */
  const d = { revenue: 0, cogs: 0, depreciation: 0, rd: 0, sga: 0 };
  let minority = p.minority ?? 0;
  let units = p.units;
  const put = (u: UnitPoint) => (units = units.some((x) => x.id === u.id) ? units.map((x) => (x.id === u.id ? u : x)) : [...units, u]);

  if (c.kind === 'buy' && c.lines) {
    const u = old ?? nothing(c.unitId, c.lines.price);
    // The same customers at the prices of the time.
    const k = u.price / c.lines.price;
    const [revenue, gross, rd, ebitda, ebit] = [c.lines.revenue, c.lines.gross, c.lines.rd, c.lines.ebitda, c.lines.ebit].map((x) => x * k) as [number, number, number, number, number];
    const was = linesOf(p, u);
    put(reparted(u, { ...u, revenue: u.revenue + revenue, volume: u.volume + c.lines.volume, acquired: u.acquired + c.lines.volume, gross: was.gross + gross, rd: was.rd + rd, ebitda: u.ebitda + ebitda, ebit: u.ebit + ebit }, 'by:deals'));
    Object.assign(d, { revenue, cogs: revenue - gross, depreciation: ebitda - ebit, rd, sga: gross - rd - ebitda + c.corporate * revenue });
  }
  if (c.kind === 'leave' && old) {
    const x = linesOf(p, old);
    Object.assign(d, { revenue: -old.revenue, cogs: -(old.revenue - x.gross), depreciation: -x.depreciation, rd: -x.rd, sga: -x.sga - c.corporate * old.revenue + (c.stranded ?? 0) / 4 });
    put({ ...nothing(old.id, old.price), acquired: c.acquired ?? 0 });
    if (c.share) minority = 0;
  }
  if (c.kind === 'list' && old) minority += (c.share ?? 0) * old.ebit;
  if (c.kind === 'split' && old && c.into && c.parts) {
    const s = c.parts;
    const x = linesOf(p, old);
    const scaled = (k: number) => (old.volumeBy ? { volumeBy: Object.fromEntries(Object.entries(old.volumeBy).map(([id, v]) => [id, v * k])) } : {});
    const two: UnitPoint = { ...old, id: c.into, revenue: old.revenue * s.revenue, volume: old.volume * s.revenue, acquired: old.acquired * s.revenue, ...scaled(s.revenue), gross: x.gross * s.gross, rd: x.rd * s.rd, ebitda: old.ebitda * s.ebitda, ebit: old.ebit * s.ebit };
    const one: UnitPoint = { ...old, revenue: old.revenue - two.revenue, volume: old.volume - two.volume, acquired: old.acquired - two.acquired, ...scaled(1 - s.revenue), gross: x.gross - two.gross!, rd: x.rd - two.rd!, ebitda: old.ebitda - two.ebitda, ebit: old.ebit - two.ebit };
    put(reparted(old, one, 'base'));
    put(reparted(old, two, 'base'));
  }

  const pretax = d.revenue - d.cogs - d.depreciation - d.rd - d.sga - c.interest - (minority - (p.minority ?? 0));
  const shares = p.shares + c.shares;
  const eps = (x: number) => (x * p.shares + pretax * (1 - p.taxRate)) / shares;
  const { minority: _was, ...rest } = p;
  return {
    ...rest,
    revenue: p.revenue + d.revenue,
    cogs: p.cogs + d.cogs,
    depreciation: p.depreciation + d.depreciation,
    rd: p.rd + d.rd,
    sga: p.sga + d.sga,
    interest: p.interest + c.interest,
    shares,
    issued: p.issued + c.shares,
    eps: eps(p.eps),
    adjustedEps: eps(p.adjustedEps),
    ...(minority ? { minority } : {}),
    units,
  };
}

/** A past quarter as it looks with everything bought, left and split since. The same object when nothing was. */
export const restatePoint = (p: PeriodPoint, quarter: number, changes: PortfolioChange[] | undefined): PeriodPoint => (changes ?? []).reduce((a, c) => (quarter < c.quarter ? applyChange(a, c) : a), p);

/** A company's last quarters, like for like. */
export const pointsNow = (s: Pick<CompanyState, 'trailing' | 'quarter' | 'changes'>): PeriodPoint[] => s.trailing.map((t, k) => restatePoint(t.point, s.quarter - s.trailing.length + k, s.changes));

/**
 * A company with its past deals settled: the quarters it carries are like for like for good, and the log is empty. For a new
 * boss, whose quarters count from zero: an old deal's quarter means nothing on the new clock.
 */
export function settled(s: CompanyState): CompanyState {
  const { changes, ...rest } = s;
  if (!changes?.length) return rest;
  const points = pointsNow(s);
  return { ...rest, trailing: s.trailing.map(({ pf, ...t }, k) => ({ ...t, point: points[k]!, adjEps: t.adjEps + (pf?.eps ?? 0) })) };
}

/** Adjusted EBITDA of a quarter from its lines. */
export const ebitdaOf = (p: PeriodPoint) => p.revenue - p.cogs - p.rd - p.sga - p.oneOffOpex;

/** The Street's trailing quarters, restated. `last` is the quarter the newest one belongs to. */
export function restateTrailing(trailing: TrailingPoint[], changes: PortfolioChange[], last: number): TrailingPoint[] {
  return trailing.map((t, k) => {
    const now = restatePoint(t.point, last - trailing.length + 1 + k, changes);
    if (now === t.point) return t;
    const was = t.pf ?? { eps: 0, units: {} };
    const sum = (of: (x: { revenue: number; volume: number; ebitda: number }) => number) => Object.values(was.units).reduce((a, x) => a + of(x), 0);
    const units = Object.fromEntries(
      now.units.flatMap((u) => {
        const x = t.point.units.find((y) => y.id === u.id) ?? { revenue: 0, volume: 0, ebitda: 0 };
        const d = { revenue: u.revenue - x.revenue, volume: u.volume - x.volume, ebitda: u.ebitda - x.ebitda };
        return d.revenue || d.volume || d.ebitda ? [[u.id, d] as const] : [];
      }),
    );
    const volume = Object.values(units).reduce((a, x) => a + x.volume, 0);
    return {
      ...t,
      revenue: now.revenue,
      volume: (t.volume ?? t.revenue) - sum((x) => x.volume) + volume,
      adjEbitda: t.adjEbitda - (was.ebitda ?? 0) + ebitdaOf(now) - ebitdaOf(t.point),
      pf: { eps: now.adjustedEps - t.adjEps, units, ebitda: ebitdaOf(now) - ebitdaOf(t.point) },
    };
  });
}
