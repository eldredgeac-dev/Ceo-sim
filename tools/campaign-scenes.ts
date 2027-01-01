/**
 * Saved games at the moments an activist or a bid brings, for tools/shots.mjs to photograph. Careful careers are played until
 * each moment has turned up, so the scenes survive a change to the seeds. Prints one JSON object: scene name to save.
 */
import { deliberate, playOne } from '../bots/players';
import { Rng } from '../engine/rng';
import { cardView } from '../game/cards';
import { careerMoment, newCareer, retire, stay, takeJob } from '../game/career';
import { withDeck } from '../game/deck';
import { choose, lengthOf, report, serialize, startNextQuarter, type Session } from '../game/session';

const scenes: Record<string, string> = {};
const WANT = ['letter', 'press', 'vote', 'again', 'refused', 'promise', 'voted', 'offer', 'final', 'sold'];
const keep = (name: string, s: Session) => {
  scenes[name] ??= serialize(s);
};

/** The same quarter, answered this way. */
const answer = (s: Session, id: string): Session | null => {
  const c = s.cards.find((x) => x.camp)!;
  return cardView(s, c).options.some((o) => o.id === id) ? withDeck(report(choose(s, c.id, id))) : null;
};

for (let seed = 1; seed <= 60 && WANT.some((w) => !scenes[w]); seed++) {
  let s = newCareer(seed);
  const p = deliberate();
  while (s.phase !== 'ended') {
    const c = s.cards.find((x) => x.camp)?.camp;
    if (c?.side === 'activist') {
      if (c.step === 'arrive') keep('letter', s);
      if (c.step === 'press') keep('press', s);
      if (c.step === 'vote') {
        keep('vote', s);
        if (c.broke) {
          keep('again', s);
          const no = scenes.refused ? null : answer(s, 'deal');
          if (no?.campNews?.vote) keep('refused', no);
        }
        const r = answer(s, 'pass') ?? withDeck(report(s));
        if (r.campNews?.vote) keep('voted', r);
      }
    } else if (c) {
      keep(c.step === 'offer' ? 'offer' : 'final', s);
      const r = scenes.sold ? null : answer(s, 'accept');
      if (r?.sold) keep('sold', r);
    } else if (s.camp?.step === 'watch') keep('promise', s);
    s = playOne(s, p, new Rng(s.seed * 7919 + s.quarter));
    if (s.quarter >= lengthOf(s)) break;
    const m = careerMoment(s);
    if (m?.due && !m.board.renews) s = m.offers.length ? takeJob(s, m.offers[0]!.rivalId) : retire(s);
    else s = m ? stay(s) : startNextQuarter(s);
  }
}
// The lenders' offer (rescue.ts), and an Investor Day with more cash than debt: both set up by hand, as they are rare.
{
  let s = newCareer(7);
  const ready = () => withDeck(report(s));
  while (s.quarter < 5) {
    if (s.quarter === 4) {
      const state = { ...s.state, balance: { ...s.state.balance, debt: 0, paidInCapital: s.state.balance.paidInCapital + s.state.balance.debt } };
      keep('day', { ...s, state, records: s.records.map((r) => ({ ...r, netDebtToEbitda: -3.9 })) });
    }
    s = startNextQuarter(ready());
  }
  const r = ready();
  const b = r.state.balance;
  const more = 4.3 * r.state.trailing.slice(-4).reduce((a, t) => a + t.adjEbitda, 0) - (b.debt - b.cash);
  const state = { ...r.state, balance: { ...b, debt: b.debt + more, totalLiabilities: b.totalLiabilities + more, paidInCapital: b.paidInCapital - more, totalEquity: b.totalEquity - more }, street: { ...r.state.street, price: 0.3 * r.state.initialPrice, pricedLeverage: 4.3 } };
  keep('lenders', startNextQuarter({ ...r, state, start: { ...r.start, state } }));
}
console.log(JSON.stringify(scenes));
