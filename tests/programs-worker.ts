/**
 * Counts how often a careful player with programs beats the same player without them, over games <from> to <from + n - 1>.
 * It runs as a process of its own, so core-pass.test.ts can play its games side by side:
 *   tsx tests/programs-worker.ts <from> <n>
 */
import { deliberate, runPlayer } from '../bots/players';

const [from, n] = process.argv.slice(2).map(Number) as [number, number];
const games = Array.from({ length: n }, (_, i) => from + i);
const with_ = runPlayer(deliberate(), games);
const without = runPlayer({ ...deliberate(), orders: () => ({ start: [], scale: [], kill: [] }) }, games);
console.log(with_.filter((r, i) => r.edge > without[i]!.edge).length);
