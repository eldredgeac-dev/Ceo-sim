/**
 * Whole careers with and without the chief executive's own skills, perks and reputation (design doc §8), on the same seeds: nothing here
 * may make the game easier, and no background or perk may be best.
 *   node tools/fast.mjs bots/ceo-run.ts [paths|perks|bad] [careers] [small,mid,large] [first seed] [which rows, by number]
 * It uses every core. `paths`: no skills, then each background. `perks`: each perk from Year 3, next to none. `bad`: a CEO with every
 * skill at 80 who plays at random or leaves it all to the team.
 */
import { fork } from 'node:child_process';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { BACKGROUNDS, PERKS, SKILL_IDS, type PerkId } from '../data/ceo';
import { careerQuarter, perkOpen } from '../game/ceo';
import type { Session } from '../game/session';
import type { Size } from '../game/size';
import { autopilot, buyOnRead, deliberate, playCareer, random, type Mover, type Player } from './players';

const [what = 'paths', n = '40', sizes = 'small,mid,large', base = '3000', which] = process.argv.slice(2);
const games = Number(n);
/** The first row is what the others are measured against. */
const wanted = (i: number) => !which || i === 0 || which.split(',').includes(String(i));
type Path = { name: string; p: Player; mover: Mover; skill?: number };
const careful = (name: string, more: Partial<Player> = {}): Player => ({ ...deliberate({ name }), ...more });
const only = (id: PerkId | null): Player['perk'] => (s: Session) => (id && !s.ceo!.perks.some((p) => p.id === id) ? id : undefined);
const PATHS: Record<string, Path[]> = {
  paths: [
    { name: 'No skills', p: careful('', { background: null }), mover: 'stay' },
    ...BACKGROUNDS.map((b): Path => ({ name: b.label, p: careful('', { background: b.id }), mover: 'stay' })),
    { name: 'No skills, moves', p: careful('', { background: null }), mover: 'move' },
    { name: 'Skills, moves', p: careful(''), mover: 'move' },
    { name: 'No skills, buys', p: careful('', { background: null, deal: buyOnRead }), mover: 'stay' },
    { name: 'Skills, buys', p: careful('', { deal: buyOnRead }), mover: 'stay' },
    { name: 'Autopilot, no skills', p: { ...autopilot, background: null }, mover: 'stay' },
    { name: 'Autopilot, skills', p: autopilot, mover: 'stay' },
    { name: 'Random, no skills', p: { ...random, background: null }, mover: 'stay' },
    { name: 'Random, skills', p: random, mover: 'stay' },
  ],
  perks: [null, ...PERKS.map((p) => p.id)].map((id) => ({ name: id ?? 'No perk', p: careful('', { ...(id === 'dealmaker' || id === 'integrator' ? { deal: buyOnRead } : {}), perk: only(id) }), mover: 'stay' as const })).concat([{ name: 'No perk, buys', p: careful('', { deal: buyOnRead, perk: only(null) }), mover: 'stay' as const }]),
  bad: [
    { name: 'Random, every skill at 80', p: random, mover: 'stay', skill: 80 },
    { name: 'Autopilot, every skill at 80', p: autopilot, mover: 'stay', skill: 80 },
    { name: 'Careful, every skill at 80', p: careful(''), mover: 'stay', skill: 80 },
  ],
};
const avg = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length);

interface Row { score: number; edge: number; fired: number; y4: number[]; skill: number[]; weak: number; labels: string[]; over: number[] }
function play(path: Path, size: Size, seed: number): Row {
  const y4: number[] = [];
  const over: number[] = [];
  let end: Session | undefined;
  const force = path.skill;
  const p: Player = {
    ...path.p,
    // Perks are forced here, whatever is on offer, so each is measured on the same careers.
    ...(what === 'perks' ? { perk: undefined } : {}),
    card: path.p.card,
  };
  const r = playCareer(seed, p, path.mover, size, (s) => {
    const at = careerQuarter(s) - 1;
    if (at >= 12 && at < 16) y4.push(s.board!.confidence);
    if (at >= 16) over.push(s.board!.confidence);
    end = s;
  }, (s) => {
    if (force && s.ceo) s = { ...s, ceo: { ...s.ceo, skills: { ops: force, ir: force, growth: force, people: force } } };
    if (what === 'perks' && perkOpen(s)) {
      const id = path.p.perk!(s, undefined as never);
      if (id) s = { ...s, ceo: { ...s.ceo!, perks: [...s.ceo!.perks, { id, at: careerQuarter(s) }] } };
    }
    return s;
  });
  return { score: r.score, edge: r.edge, fired: r.fired, y4, over, skill: end!.ceo ? SKILL_IDS.map((k) => end!.ceo!.skills[k]) : [], weak: 0, labels: end!.ceo?.labels ?? [] };
}

if (process.send) {
  process.on('message', (m: { path: number; size: Size; seed: number } | null) => {
    if (!m) process.exit(0);
    process.send!({ ...m, row: play(PATHS[what]![m.path]!, m.size, m.seed) });
  });
} else {
  const jobs = (sizes.split(',') as Size[]).flatMap((size) => PATHS[what]!.flatMap((_, path) => !wanted(path) ? [] : Array.from({ length: games }, (_, g) => ({ path, size, seed: Number(base) + g }))));
  const rows = new Map<string, Row[]>();
  let at = 0;
  let left = jobs.length;
  const workers = cpus().map(() => fork(fileURLToPath(import.meta.url), process.argv.slice(2)));
  for (const w of workers) {
    const next = () => w.send(jobs[at] ? jobs[at++]! : (null as never));
    w.on('message', (m: { path: number; size: Size; seed: number; row: Row }) => {
      const key = `${m.size}|${m.path}`;
      (rows.get(key) ?? rows.set(key, []).get(key)!)[m.seed - Number(base)] = m.row;
      if (--left === 0) done();
      next();
    });
    next();
  }
  const done = () => {
    // Every size together first: one size alone is mostly luck.
    const pool = (i: number) => (sizes.split(',') as Size[]).flatMap((z) => rows.get(`${z}|${i}`)!);
    if (sizes.includes(',')) rows.set('all|0', pool(0));
    for (const [i] of PATHS[what]!.entries()) if (i && wanted(i) && sizes.includes(',')) rows.set(`all|${i}`, pool(i));
    for (const size of [...(sizes.includes(',') ? ['all'] : []), ...sizes.split(',')]) {
      const first = rows.get(`${size}|0`)!;
      for (const [i, path] of PATHS[what]!.entries()) {
        if (!wanted(i)) continue;
        const rs = rows.get(`${size}|${i}`)!;
        const d = rs.map((r, g) => r.score - first[g]!.score);
        const se = Math.sqrt(avg(d.map((x) => (x - avg(d)) ** 2)) / d.length);
        const y4 = rs.flatMap((r) => r.y4);
        const over = rs.flatMap((r) => r.over);
        const labels: Record<string, number> = {};
        for (const r of rs) for (const l of r.labels) labels[l] = (labels[l] ?? 0) + 1;
        console.log([size.padEnd(5), path.name.padEnd(26), `score ${avg(rs.map((r) => r.score)).toFixed(1)}`, `vs first ${avg(d).toFixed(1)}±${se.toFixed(1)}`, `wins ${Math.round(100 * avg(rs.map((r) => (r.edge > 0 ? 1 : 0))))}%`, `edge ${avg(rs.map((r) => r.edge)).toFixed(1)}`, `fired ${avg(rs.map((r) => r.fired)).toFixed(2)}`, `Y4>95 ${Math.round(100 * avg(y4.map((x) => (x > 95 ? 1 : 0))))}%`, `later>95 ${Math.round(100 * avg(over.map((x) => (x > 95 ? 1 : 0))))}%`, rs[0]!.skill.length ? `skills ${[0, 1, 2, 3].map((k) => Math.round(avg(rs.map((r) => r.skill[k]!)))).join('/')}` : '', Object.entries(labels).map(([k, v]) => `${k} ${v}`).join(' ')].join('  '));
      }
    }
  };
}
