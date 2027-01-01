// @ts-nocheck
import { autopilot, deliberate, random, playCareer, POOR, type Player } from './players';
import { ttmEbitda } from '../engine/metrics';
const [n, base] = [Number(process.argv[2] ?? 20), Number(process.argv[3] ?? 1)];
const only = process.argv[4]?.split(',').map(Number);
const ps: Player[] = [random, autopilot, deliberate({ name: "careful" }), ...POOR].flatMap((p) => ["pass", "deep", "half"].map((v) => ({ ...p, name: p.name + " " + v, card: (s: any, id: string, o: string[], r: any) => (id.endsWith("lenderSwap") ? v : p.card(s, id, o, r)) })));
for (const [i, p] of ps.entries()) { if (only && !only.includes(i)) continue;
 for (const size of ['large', 'small', 'mid'] as const) for (let seed = base; seed < base + n; seed++) {
  let job = -1; let rows: string[] = []; let p0 = 0, lo = 1e9, hit = false;
  const flush = () => { if (job > 0 && rows.length && lo / p0 < 0.25) console.log(`## ${p.name} ${size} seed${seed} job${job + 1} from ${p0.toFixed(2)} low ${lo.toFixed(2)} ${hit ? 'PENNY' : ''}\n` + rows.join('\n')); };
  let jobs = 0; let offered = "";
  try { playCareer(seed, p, 'move', size, (s) => {
    const j = s.career!.jobs.length;
    if (j !== job) { flush(); job = j; rows = []; p0 = s.state.initialPrice; lo = 1e9; hit = false; if (j) jobs++; }
    const r = s.records.at(-1)!; lo = Math.min(lo, r.price); if (r.price < 1) hit = true;
    const h = s.history.at(-1)!.cards.find((c) => c.kind === "lenderSwap"); if (h) offered += ` J${j + 1}q${s.quarter}:${h.choice}`;
    rows.push(`q${s.quarter} $${r.price.toFixed(2)} rev ${Math.round(r.income.revenue*4)} ebitda ${Math.round(ttmEbitda(s.state))} gm ${(r.income.grossProfit/r.income.revenue*100).toFixed(0)} debt ${Math.round(r.balance.debt)} cash ${Math.round(r.balance.cash)} int ${Math.round(r.income.interest*4)} fcf ${Math.round(r.cashFlow.cashFromOperations+r.cashFlow.capex)} conf ${s.board!.confidence} ${s.board!.stage}`);
  }); flush(); } catch (e) { console.log('ERR', p.name, size, seed, String(e)); }
  console.log(`@ ${i} ${size} ${seed} jobs ${jobs} ${offered}`);
 } }
