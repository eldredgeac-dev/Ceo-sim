/**
 * Saved games at moments that seldom come up, for tools/shots.mjs to photograph: a plan that is fading, a stock dear enough to split,
 * the quarter a business is sold at a gain, and a high P/E. Prints one JSON object: scene name to save.
 */
import { newCareer } from '../game/career';
import { planFit, repick, setStrategy, STRATEGIES } from '../game/strategy';
import { setExit } from '../game/exits';
import { withDeck } from '../game/deck';
import { withLedger } from '../game/ledger';
import { choose, report, serialize, setCapital, setPosture, startNextQuarter, type Session } from '../game/session';
import { reword } from '../game/splits';
import { valuationView } from '../game/valuation';

const scenes: Record<string, string> = {};
const keep = (name: string, s: Session) => (scenes[name] ??= serialize(s));
const at = (seed: number, q: number): Session => {
  let s = newCareer(seed);
  while (s.quarter < q) s = startNextQuarter(withDeck(report(s)));
  return s;
};

for (let seed = 3; seed < 40 && !scenes.fading; seed++) {
  const s = at(seed, 4);
  for (const { id } of STRATEGIES) {
    if (id === 'mixed') continue;
    // A plan that was built up, and that nothing holds up any more.
    const book = { ...repick(s.strategy, id, s.quarter)!, built: 0.16 };
    const now = { ...setStrategy(s, id), strategy: book };
    const { aim } = planFit(now);
    if (aim > -0.02 && aim < 0.005) keep('fading', now);
  }
}
const s = at(3, 8);
// Every screen divides by `split`, so this is the same company with six times fewer shares, at six times the price.
const few = s.state.street.price / 620;
keep('split', { ...reword(s, few), state: { ...s.state, split: few } });
keep('dear', { ...s, state: { ...s.state, street: { ...s.state.street, price: (48 * s.state.street.price) / valuationView(s)!.raw.pe } } });
const sale = report(setExit(setPosture(s, 'consumer', 'exit'), 'consumer', { route: 'sell', cut: false, use: 'debt' }));
if (!((sale.records.at(-1)!.point.gain ?? 0) > 0)) throw new Error('Game 3 no longer sells Consumer at a gain: pick another seed.');
keep('sale', startNextQuarter(withDeck(sale)));
// Rivals: a warning, a planned move on the desk, a history with someone, and a partner at the door.
for (let seed = 1; seed < 30 && !(scenes.rivalHint && scenes.rivalCard && scenes.rivalGrudge && scenes.rivalPartner); seed++) {
  let r = newCareer(seed);
  while (r.quarter < 16 && r.phase === 'briefing') {
    const c = r.cards.find((x) => x.planned && x.kind !== 'raid');
    if (r.quarter > 5 && r.rivalry?.plan?.read === 'clear') keep('rivalHint', r);
    if (c && c.kind !== 'rivalPartner' && c.rival!.ready) keep('rivalCard', r);
    if (r.quarter > 8 && r.rivals.some((x) => x.boss!.mind <= -14) && r.rivals.some((x) => (x.past ?? []).length > 1)) keep('rivalGrudge', r);
    if (c?.kind === 'rivalPartner') keep('rivalPartner', r);
    r = startNextQuarter(withDeck(report(c ? choose(r, c.id, seed % 2 && c.rival!.mind > -10 ? (c.kind === 'rivalPartner' ? 'full' : 'team') : 'elsewhere') : r)));
  }
}
// Two years of buybacks, and a plan to borrow for more of a stock that got dear. Then the same company's results.
const room = (x: Session): Session => ({ ...x, auth: { ...x.auth!, size: x.auth!.used + 3000 } });
let b = newCareer(3);
for (let seed = 1; seed < 20; seed++) {
  b = newCareer(seed);
  while (b.quarter < 8) b = startNextQuarter(withDeck(withLedger(report(b.quarter % 4 ? b : room(b)))));
  // One with the cash to go on.
  if (b.capitalDefault.buyback >= 600) break;
}
b = room(b);
keep('buyback', setCapital(b, { ...b.capital, buyback: 800 }));
keep('buybackDebt', setCapital({ ...b, state: { ...b.state, street: { ...b.state.street, price: 1.8 * b.state.street.price } } }, { ...b.capital, buyback: 800, debt: 800 }));
keep('buybackDeck', withDeck(withLedger(report(setCapital(b, { ...b.capital, buyback: 800 })))));
if (!scenes.fading) throw new Error('No plan fades away any more: look at the search.');
console.log(JSON.stringify(scenes));
