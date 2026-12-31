/**
 * Saved games at each kind of quarter, for tools/deck-shots.mjs to photograph: careers are played until every scene has turned up,
 * so they survive a change to the seeds. BRANDS=1 also dresses the record quarter as every other company.
 *   npx tsx tools/deck-scenes.ts <out folder>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { committed, suited } from '../bots/main-strategy';
import { deliberate, playOne, venturePlayer } from '../bots/players';
import { PRODUCTS } from '../data/products';
import { Rng } from '../engine/rng';
import { careerMoment, newCareer, stay } from '../game/career';
import { withDeck } from '../game/deck';
import { withLedger } from '../game/ledger';
import { HOMES, RIVAL_SPECS } from '../game/rivals';
import { serialize, startNextQuarter, type Session } from '../game/session';

const out = process.argv[2]!;
mkdirSync(out, { recursive: true });
const found = new Map<string, Session>();
const WANT = ['record', 'miss', 'launch', 'deal', 'recession', 'steady', 'flop', 'venture', 'news', 'bid', 'activist', 'first'];
const keep = (name: string, s: Session) => {
  if (found.has(name)) return;
  found.set(name, s);
  writeFileSync(`${out}/${name}.json`, serialize(s));
};
const until = Date.now() + 1000 * Number(process.env.SECONDS ?? 100);
for (let seed = 1; Date.now() < until && WANT.some((w) => !found.has(w)); seed++) {
  const bot = !found.has('venture') || !found.has('news') ? (seed % 2 ? venturePlayer('Ventures', {}) : deliberate()) : seed % 2 ? deliberate() : committed('Suited', suited);
  // Never sell to a bidder: the job goes on.
  const p: typeof bot = { ...bot, card: (s, id, options, r) => (s.cards.find((c) => c.id === id)?.camp ? 'pass' : bot.card(s, id, options, r)) };
  const rng = new Rng(5);
  let s = playOne(newCareer(seed), p, rng);
  for (let q = 0; q < 24 && Date.now() < until && !(s.phase === 'ended'); q++) {
    const quick = withDeck(s).decks!.at(-1)!;
    const show = quick.show!;
    const tags = [
      ...(q === 0 ? ['first'] : []), ...(q > 3 ? [show.mood] : []), ...(show.products.some((x) => x.kind === 'flop' && x.group !== 'New venture') ? ['flop'] : []),
      ...(show.products.some((x) => x.kind === 'flop' && x.group === 'New venture') ? ['venture'] : []), ...(show.news ? ['news'] : []), ...(quick.campaign ? [quick.campaign.side] : []),
    ];
    if (tags.some((t) => !found.has(t))) {
      const full = withDeck(withLedger(s));
      for (const t of tags) keep(t, full);
    }
    try {
      s = playOne(careerMoment(s) ? stay(s) : startNextQuarter(s), p, rng);
    } catch {
      break;
    }
  }
}
console.log('missing:', WANT.filter((w) => !found.has(w)).join(', ') || 'none');
const star = found.get('record');
if (process.env.BRANDS && star)
  for (const ticker of Object.keys(PRODUCTS)) {
    const s: Session = { ...star, decks: [], state: { ...star.state, config: { ...star.state.config, ticker, name: [...HOMES, ...RIVAL_SPECS].find((x) => x.ticker === ticker)!.name } } };
    writeFileSync(`${out}/as-${ticker}.json`, serialize(withDeck(s)));
  }
