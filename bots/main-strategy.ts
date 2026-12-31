/**
 * Players with a main strategy (design doc §5.5): careful play that picks one and leans everything it can toward it,
 * and one that picks what suits the company.
 */
import { STEP, marketCap, type CapitalPlan } from '../game/allocation';
import { postureFit, stageNow, bookNow, type Posture } from '../game/bu';
import { cannotStart, freeSlots, initiativeDef, type Orders } from '../game/initiatives';
import { isHidden } from '../game/unitread';
import { lengthOf, setOrders, type Session } from '../game/session';
import { STRATEGIES, planFit, postureStrategyFit, programFit, strategyDef, strategyNow, suitOf, type StrategyId } from '../game/strategy';
import { PAYBACK_ROOM, PROGRAM_PREFERENCE, buyOnRead, deliberate, deliberateCapital, programWorth, textbookPostures, type Player } from './players';

export const PICKS: StrategyId[] = STRATEGIES.map((x) => x.id).filter((x) => x !== 'mixed');

/** Programs by what they are worth, with a lean toward those that fit; never one that works against the strategy. */
function leaningOrders(s: Session, base: Orders): Orders {
  if (!base.start.length && freeSlots(s) <= 0) return base;
  const id = strategyNow(s);
  const left = lengthOf(s) - s.quarter - PAYBACK_ROOM;
  const ranked = PROGRAM_PREFERENCE.filter((m) => initiativeDef(m.defId).duration <= left && cannotStart(s, m.defId, m.unitId) === null)
    .map((m) => ({ m, fit: programFit(id, m.defId)?.score ?? 0, worth: programWorth(s, m.defId, m.unitId) }))
    .filter((x) => x.worth > 0 && x.fit >= 0)
    .sort((a, b) => b.worth * (1 + 0.8 * b.fit) - a.worth * (1 + 0.8 * a.fit));
  const o: Orders = { start: [], scale: [], kill: [] };
  for (const { m } of ranked) {
    const cur = setOrders(s, o);
    if (freeSlots(cur) <= 0) break;
    if (cannotStart(cur, m.defId, m.unitId)) continue;
    o.start.push(m);
  }
  return o;
}

/** The team's advice for each unit, unless it fights the strategy: then the best-fitting posture that isn't plainly wrong there. */
function leaningPostures(s: Session): Record<string, Posture> {
  const id = strategyNow(s);
  return Object.fromEntries(
    Object.entries(textbookPostures(s)).map(([u, p]) => {
      const stage = stageNow(s, u);
      const score = (x: Posture) => postureStrategyFit(id, x, stage)?.score ?? 0;
      if (p === 'exit' || score(p) >= 0) return [u, p];
      const known = !isHidden(s.state.config.units.find((x) => x.id === u));
      const ok = (['maintain', 'invest', 'harvest', 'fix'] as Posture[]).filter((x) => x === 'maintain' || postureFit(x, stage, s.book[u]!.margin, known)?.good !== false);
      return [u, ok.sort((a, b) => score(b) - score(a))[0]!];
    }),
  );
}

function leaningCapital(s: Session, base: CapitalPlan): CapitalPlan {
  const id = strategyNow(s);
  const p = { ...deliberateCapital(s, base) };
  if (id === 'innovation' || id === 'lowCost' || id === 'premium') p.capex = Math.max(1.2, p.capex);
  if (id === 'acquirer') {
    const keep = Math.ceil((0.03 * marketCap(s.state)) / STEP) * STEP;
    p.buyback = Math.min(Math.max(0, p.buyback - keep), Math.floor((0.024 * marketCap(s.state)) / STEP) * STEP);
    p.deals = Math.max(p.deals, keep);
  }
  if (id === 'cash') {
    p.capex = Math.min(1, p.capex);
    p.deals = 0;
    if (p.dividend === 0) p.dividend = 0.05;
  }
  return p;
}

/** Careful play with a main strategy, everything it controls leaning that way. */
export function committed(name: string, pick: (s: Session) => StrategyId): Player {
  const base = deliberate({ name, postures: leaningPostures, capital: leaningCapital });
  return {
    ...base,
    strategy: pick,
    orders: (s, rng) => {
      const usual = base.orders(s, rng);
      return usual.start.length ? leaningOrders(s, usual) : usual;
    },
    deal: (s) => (strategyNow(s) === 'acquirer' ? buyOnRead(s) : undefined),
  };
}

/** What suits the company on day one, given what is already lined up; kept for the whole contract. */
export function suited(s: Session): StrategyId {
  if (s.strategy) return s.strategy.id;
  const book = bookNow(s);
  return [...PICKS].sort((a, b) => score(b) - score(a))[0]!;
  function score(id: StrategyId): number {
    return suitOf(s, book, id).x + 0.3 * planFit(s, id).aim;
  }
}
export const labelOf = (id: StrategyId) => strategyDef(id).label;
