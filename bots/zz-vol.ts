// @ts-nocheck
import { autopilot, deliberate, playCareer } from './players';
import { ttmEbitda, netDebt } from '../engine/metrics';
const p = process.argv[2] === 'c' ? deliberate({ name: 'c' }) : autopilot;
const [a, b] = [Number(process.argv[3]), Number(process.argv[4])];
const sum: any = { first: {}, later: {} }; const n: any = { first: 0, later: 0 }; const vol: any = { first: 0, later: 0 }; const mar: any = { first: 0, later: 0 }; const reg: any = { first: {}, later: {} };
const lev: any = { first: [], later: [] };
const KEYS = new Set(['economy', 'demand', 'debt', 'health', 'price', 'salesForce', 'products', 'focus', 'people', 'answers', 'posture', 'recall', 'programFailure']);
for (let seed = a; seed < b; seed++) { let prev: any = null, job = -1;
 playCareer(seed, p, 'move', 'large', (s) => {
  const jj = s.career!.jobs.length, j = jj ? 'later' : 'first'; if (jj !== job) { prev = s.start?.state ?? null; job = jj; lev[j].push(netDebt(s.state) / Math.max(1, ttmEbitda(s.state))); }
  if (prev && s.quarter <= 12) { n[j]++; reg[j][s.state.regime] = (reg[j][s.state.regime] ?? 0) + 1;
   const v0 = prev.units.reduce((t: number, u: any) => t + u.volume, 0), v1 = s.state.units.reduce((t, u) => t + u.volume, 0); vol[j] += Math.log(v1 / v0);
   for (const [i, u] of s.state.units.entries()) { const w: any = (u as any).volumeBy ?? {}, q: any = prev.units[i]?.volumeBy ?? {}; for (const k0 of new Set([...Object.keys(w), ...Object.keys(q)])) { const k = k0.startsWith('market:') ? 'market' : k0.startsWith('bet:') ? 'bet' : KEYS.has(k0) ? k0 : 'choices'; sum[j][k] = (sum[j][k] ?? 0) + ((w[k0] ?? 0) - (q[k0] ?? 0)) / v0; } } }
  prev = s.state; }); }
for (const j of ['first', 'later']) console.log(j, n[j], 'net', (400 * vol[j] / n[j]).toFixed(1), Object.entries(sum[j]).map(([k, v]: any) => `${k} ${(400 * v / n[j]).toFixed(1)}`).join(', '), JSON.stringify(reg[j]), 'lev', lev[j].sort((x: number, y: number) => x - y).map((x: number) => x.toFixed(1)).join(' '));
