/** First-time tips: each shows once on this phone, and all of them can be turned off. Kept apart from saved games. */
export const TIPS = {
  briefing: 'Decide the few things at the top. Anything you leave alone, your team handles when you report.',
  decision: 'Read “What it turns on” first. Then check what each leader leaves out: their numbers miss it, so you have to weigh it.',
  reaction: 'A stock moves for two reasons: what you earn (EPS), and how much investors pay for each dollar of it (the P/E).',
  year: 'The strategy is the big choice here. Goals and guidance can stay as they are until you know the company.',
  units: 'A direction pays when it suits the business. Trust the numbers over the label, and ask why the president disagrees.',
  deal: 'Compare the price with what it is worth to you. Near the low end is safe. Past the middle, you are betting.',
  strategy: 'A program costs profit first and pays later. Two at once in the same place slow each other down.',
  capital: 'Buy back stock when it is cheap, not when cash is high. Debt is fine until a recession comes.',
} as const;
export type TipId = keyof typeof TIPS;

const KEY = 'the-street:tips';
interface Kept {
  off?: boolean;
  seen: TipId[];
}
// Where storage is blocked, a tip can come back after a reload. Nothing else depends on it.
let kept: Kept | null = null;
function read(): Kept {
  if (kept) return kept;
  try {
    const x = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Kept> | null;
    kept = { ...(x?.off ? { off: true } : {}), seen: Array.isArray(x?.seen) ? x.seen : [] };
  } catch {
    kept = { seen: [] };
  }
  return kept;
}
function write(x: Kept) {
  kept = x;
  try {
    localStorage.setItem(KEY, JSON.stringify(x));
  } catch {
    // Still right until the page closes.
  }
}
export const tipsOn = (): boolean => !read().off;
export const wantsTip = (id: TipId): boolean => tipsOn() && !read().seen.includes(id);
export const sawTip = (id: TipId): void => {
  if (!read().seen.includes(id)) write({ ...read(), seen: [...read().seen, id] });
};
/** Off for good, or on again from the first one. */
export const setTips = (on: boolean): void => write(on ? { seen: [] } : { off: true, seen: read().seen });
