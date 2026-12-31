/**
 * What a choice is likely to bring back, on average (design doc §3d): each delayed consequence it schedules, played in the
 * quarter it would land and weighed by its odds. A forecast that left these out would always favor the answer whose costs come later.
 */
import { CONSEQUENCES, CONSEQUENCE_CARDS } from './consequences';
import { newFx, unit, type Fx, type Note } from './fx';
import { TURNED } from './angles';
import type { UnitShock } from '../engine/types';
import type { CardState } from './session';

export type Ahead = Fx['later'][number];

/** Deals have their own forecasts (mna.ts), which already count what can go wrong. */
const ELSEWHERE = new Set(['goodwillTest', 'priceTest', 'hiddenCost', 'earnoutDue', 'spinVerdict', 'promiseDue', 'luck']);

/** Play `run` on a clean sheet and add a share of what it did to the quarter. */
function weighed(fx: Fx, share: number, run: (f: Fx) => void): void {
  if (share <= 0) return;
  const { extras: _extras, ...d } = fx.d;
  const f = newFx(fx.s, { ...d, units: Object.fromEntries(Object.entries(d.units).map(([id, u]) => [id, { ...u, priceChange: 0 }])) }, { ...fx.policy }, true);
  run(f);
  const x = (fx.d.extras ??= {});
  const from = (f.d.extras ?? {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(from)) if (typeof v === 'number') (x as Record<string, unknown>)[k] = ((x as Record<string, number>)[k] ?? 0) + share * v;
  for (const [id, u] of Object.entries(f.d.extras?.units ?? {}))
    for (const [k, v] of Object.entries(u)) if (typeof v === 'number') (unit(fx, id) as Record<string, number>)[k] = ((unit(fx, id)[k as keyof UnitShock] as number) ?? 0) + share * v;
  for (const [id, u] of Object.entries(f.d.units)) if (u.priceChange && fx.d.units[id]) fx.d.units[id]!.priceChange = (fx.d.units[id]!.priceChange ?? 0) + share * u.priceChange;
  fx.d.costCutProgram += share * (f.d.costCutProgram - d.costCutProgram);
  for (const k of ['morale', 'pay', 'quality', 'grant'] as const) if (f.wf[k]) fx.wf[k] = (fx.wf[k] ?? 0) + share * f.wf[k]!;
  // A tax plan struck down stops saving: on average, that share of it.
  if (f.policy.taxCut !== fx.policy.taxCut && fx.policy.taxCut) fx.policy.taxCut = { ...fx.policy.taxCut, rate: fx.policy.taxCut.rate * (1 - share) };
}

/** The consequences of this quarter's choices that land in a later quarter of a forecast, by their odds. */
export function bringBack(fx: Fx, list: Ahead[]): void {
  for (const p of list) {
    if (p.fireAt !== fx.s.quarter || ELSEWHERE.has(p.kind)) continue;
    const def = CONSEQUENCES[p.kind];
    if (!def) continue;
    const cause = { quarter: 0, title: '', choice: '' };
    for (const fires of [true, false]) {
      const share = fires ? p.chance : 1 - p.chance;
      if (share <= 0) continue;
      const res = def.resolve(fx.s, { ...p, chance: 1, roll: fires ? 0 : 2, cause }, fires);
      if (!res) continue;
      if ('card' in res) {
        const card = CONSEQUENCE_CARDS[res.card]!;
        const c: CardState = { id: 'ahead', kind: res.card, choice: null, ...(p.unitId ? { unitId: p.unitId } : {}), ...(p.rivalId ? { rivalId: p.rivalId } : {}), ...(p.data !== undefined ? { data: p.data } : {}) };
        weighed(fx, share, (f) => card.apply(f, c, TURNED[res.card] ?? 'pass'));
      } else if (def.apply) {
        const n: Note = { ...p, quarter: fx.s.quarter, text: '', tone: res.tone, fired: res.fired, cause };
        weighed(fx, share, (f) => def.apply!(f, n));
      }
    }
  }
}
