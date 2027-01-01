import { autopilot, deliberate, playCareer, playOne, type Player } from './players';
import { careerMoment, stay } from '../game/career';
import { startNextQuarter, type Session } from '../game/session';
import { Rng } from '../engine/rng';
const [which, size, a, b] = [process.argv[2], process.argv[3] as 'large', Number(process.argv[4]), Number(process.argv[5])];
const base: Player = which === 'c' ? deliberate({ name: 'c' }) : autopilot;
const pick = (v: string): Player => ({ ...base, card: (s, id, o, r) => (id.endsWith('lenderSwap') ? v : base.card(s, id, o, r)) });
let jobs = 0;
for (let seed = a; seed < b; seed++) {
  let job = -1;
  const seen = new Set<number>();
  playCareer(seed, base, 'move', size, (s) => {
    const j = s.career!.jobs.length;
    if (j !== job) { job = j; jobs++; }
    if (seen.has(j) || s.quarter + 2 > 40 - s.career!.before) return;
    const m = careerMoment(s);
    if (m?.due && !m.board.renews) return;
    const t = m ? stay(s) : startNextQuarter(s);
    if (t.phase !== 'briefing' || !t.cards.some((c) => c.kind === 'lenderSwap')) return;
    seen.add(j);
    const p0 = t.state.street.price;
    const out = ['pass', 'half', 'deep'].map((v) => {
      let x: Session = t;
      const g = new Rng(seed);
      let r = '';
      let lo = 9;
      for (let i = 1; i <= 9; i++) {
        x = playOne(x, pick(v), g);
        lo = Math.min(lo, x.state.street.price / p0);
        if (i % 4 === 1) r += ` ${(x.state.street.price / p0).toFixed(2)}`;
        const mm = careerMoment(x);
        if (x.quarter >= 40 - x.career!.before) { r += ' end'; break; }
        if (mm?.due && !mm.board.renews) { r += ` OUT${i}`; break; }
        x = mm ? stay(x) : startNextQuarter(x);
      }
      return `${v}${r} lo${lo.toFixed(2)} c${x.board!.confidence}`;
    });
    console.log(`${which} ${size} s${seed} job${j + 1} q${t.quarter} $${p0.toFixed(2)}/${t.state.initialPrice.toFixed(1)} | ${out.join(' | ')}`);
  });
}
console.log('jobs', jobs);
