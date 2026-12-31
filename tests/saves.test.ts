/** Saved games (game/saves.ts): old ones carry on, ones that can't say why, and files go out and come back whole. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { fileName, fromFile, readSave, saveInfo, saveName, toFile } from '../game/saves';
import { SAVE_VERSION, newSession, report, serialize, startNextQuarter, type Session } from '../game/session';
import { withLedger } from '../game/ledger';
import { withDeck } from '../game/deck';
import { ovr } from '../game/skills';

const old = (v: string) => gunzipSync(readFileSync(new URL(`./fixtures/save-${v}.json.gz`, import.meta.url))).toString();
const open = (json: string) => {
  const r = readSave(json);
  if (!r.ok) throw new Error(r.text);
  return r;
};
const play = (s: Session, n: number) => {
  for (let i = 0; i < n; i++) s = startNextQuarter(withDeck(withLedger(report(s))));
  return s;
};

describe('saves from older versions', () => {
  it('a version 20 game carries on: same company, same results, leaders with skills and a bench', () => {
    const raw = JSON.parse(old('v20')) as Session & { team: { seats: Record<string, { ratings: { competence: number } }> } };
    expect(raw.version).toBe(20);
    const r = open(old('v20'));
    expect(r.upgraded).toBe(true);
    const s = r.session;
    expect(s.version).toBe(SAVE_VERSION);
    expect(s.state.street.price).toBe(raw.state.street.price);
    expect(s.records.map((x) => x.income.eps)).toEqual(raw.records.map((x) => x.income.eps));
    for (const [id, e] of Object.entries(s.team.seats)) expect(Math.abs(ovr(e) - raw.team.seats[id]!.ratings.competence), id).toBeLessThanOrEqual(8);
    expect(s.team.bench!.length).toBeGreaterThan(0);
    const later = play(s, 3);
    expect(later.quarter).toBe(s.quarter + 3);
    expect(Number.isFinite(later.records.at(-1)!.income.eps)).toBe(true);
  }, 60_000);

  it('the same old save always becomes the same game', () => {
    expect(serialize(open(old('v20')).session)).toBe(serialize(open(old('v20')).session));
  });

  it('a game from an older build of this version keeps its history, and the update isn’t blamed on your choices', () => {
    const s = open(old('v21a')).session;
    const r = withLedger(report(s));
    const eps = r.ledger!.items.map((i) => i.effects.at(-1)!.slice(0, 10).reduce((a, x) => a + x, 0));
    // Before the fix, single choices were given dollars a share that were really the update's.
    expect(Math.max(...eps.map(Math.abs))).toBeLessThan(0.3);
    expect(Math.abs(r.ledger!.choices.at(-1)!.slice(0, 10).reduce((a, x) => a + x, 0))).toBeLessThan(0.6);
  }, 60_000);

  it('says why a save can’t be continued, and which game it was', () => {
    const s = JSON.parse(serialize(newSession(3))) as Session;
    const why = (x: unknown) => {
      const r = readSave(typeof x === 'string' ? x : JSON.stringify(x));
      return r.ok ? 'ok' : r.why;
    };
    expect(why(s)).toBe('ok');
    expect(why({ ...s, version: 12 })).toBe('older');
    expect(why({ ...s, version: SAVE_VERSION + 1 })).toBe('newer');
    expect(why('{"version":21,')).toBe('damaged');
    expect(why('null')).toBe('damaged');
    expect(why({ ...s, team: undefined })).toBe('damaged');
    expect(why({ ...s, state: { ...s.state, units: [] } })).toBe('broken');
    const r = readSave(JSON.stringify({ ...s, version: 12 }));
    expect(!r.ok && r.info?.company).toBe(s.state.config.name);
  });
});

describe('files', () => {
  it('a game goes out and comes back exactly', () => {
    const s = newSession(3);
    const f = fromFile(toFile(serialize(s), 'My “best” game', 123))!;
    expect(f).toMatchObject({ name: 'My “best” game', savedAt: 123 });
    expect(f.json).toBe(serialize(s));
    expect(serialize(open(f.json).session)).toBe(serialize(open(serialize(s)).session));
  });
  it('anything else is turned away', () => {
    for (const x of ['', 'hello', '{}', '[]', 'null', '{"app":"other","save":{}}', '{"app":"the-street"}']) expect(fromFile(x)).toBeNull();
  });
  it('names a save and its file', () => {
    const i = saveInfo(newSession(3));
    expect(saveName(i)).toMatch(/, Year 1, Q1$/);
    expect(fileName('Hollis, Year 3, Q2')).toBe('the-street-hollis-year-3-q2.json');
    expect(fileName('…')).toBe('the-street-game.json');
  });
});
