// @ts-nocheck
import { autopilot, playOne } from './players';
import { careerMoment, newCareer, stay, takeJob } from '../game/career';
import { originFor } from '../game/origins';
import { startNextQuarter, type Session } from '../game/session';
import { Rng } from '../engine/rng';
import { ttmEbitda } from '../engine/metrics';
const seed = Number(process.argv[2]);
const rng = new Rng(seed * 7919 + 101);
let s = newCareer(seed, originFor(seed, 'large'));
const sh = (st: any) => `$${st.street.price.toFixed(2)} ebitda ${Math.round(ttmEbitda(st))} nd ${Math.round(st.balance.debt - st.balance.cash)} ` + st.units.filter((u: any) => !u.gone).map((u: any, i: number) => `${u.id.slice(0, 4)} ${Math.round(4 * u.quarterlyRevenue)} tr${(100 * (u.trend ?? 0)).toFixed(1)} md${(100 * u.marginDrift).toFixed(1)} cap${(u.capability ?? 0).toFixed(3)} h${(u.health ?? 0).toFixed(2)} p${u.priceIndex?.toFixed(2)} pipe${Math.round(u.pipeline)}`).join(' | ');
let first: string | null = null; let stop = 0;
while (stop < 12) {
  const before = s;
  s = playOne(s, autopilot, rng);
  if (s.career!.jobs.length) { console.log('ME', s.quarter, s.state.street.regime ?? '', sh(s.state)); stop++; if (stop === 1) { console.log(JSON.stringify(s.records.at(-1)!.units ?? null)?.slice(0, 1500)); console.log(Object.keys(s.records.at(-1)!), JSON.stringify(s.state.units[0])); } if (stop===12) for (const q of [3, 7, 11]) console.log(q, JSON.stringify((s.records[q] as any).volume ?? (s.records[q] as any).growth ?? '').slice(0, 900)); }
  const m = careerMoment(s);
  if (m?.offers.length && !s.career!.jobs.length) {
    const id = m.offers[0]!.rivalId; console.log('TAKE', id, 'after', s.quarter);
    const r = s.rivals.find((x) => x.id === id)!; console.log(JSON.stringify(r.state.config.units.map((u: any) => ({...u}))).slice(0, 2500)); console.log('prices', r.prices.map((x) => x.toFixed(1)).join(' '));
    // the same company had I stayed
    let c: Session | null = s; const g = new Rng(5);
    for (let i = 0; i < 12 && c; i++) { c = careerMoment(c)?.due && !careerMoment(c)!.board.renews ? null : careerMoment(c) ? stay(c) : startNextQuarter(c); if (!c) { console.log('no stay'); break; } c = playOne(c, autopilot, g); console.log('RIVAL', i + 1, sh(c.rivals.find((x) => x.id === id)!.state)); }
    s = takeJob(s, id);
  } else s = m ? (m.due && !m.board.renews ? (() => { throw new Error('end'); })() : stay(s)) : startNextQuarter(s);
}
