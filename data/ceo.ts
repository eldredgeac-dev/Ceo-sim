/**
 * You, the chief executive (design doc §8): the four skills, the four backgrounds, the perks and the labels a record earns.
 * Every number a skill, perk or label moves is here. The rules are in game/ceo.ts.
 */

export type SkillId = 'ops' | 'ir' | 'growth' | 'people';
export const SKILLS: Record<SkillId, { label: string; short: string }> = {
  ops: { label: 'Operations', short: 'operations' },
  ir: { label: 'Investor relations', short: 'investor relations' },
  growth: { label: 'Growth and R&D', short: 'growth and R&D' },
  people: { label: 'Leading people', short: 'leading people' },
};
export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];
export type CeoSkills = Record<SkillId, number>;

/** An ordinary chief executive. Under it a skill costs you a little, over it it helps, so a career starts behind and ends ahead. */
export const PAR = 50;

export type BackgroundId = 'engineer' | 'finance' | 'sales' | 'operations';
export interface Background {
  id: BackgroundId;
  /** What you were, for "… turned CEO". */
  was: string;
  label: string;
  /** The story, in one line. */
  about: string;
  strong: SkillId;
  /** Starts low, and is learned more slowly for the whole career. */
  weak: SkillId;
  skills: CeoSkills;
}
/** All four start with the same total. */
export const BACKGROUNDS: Background[] = [
  { id: 'engineer', label: 'Engineer', was: 'Engineer', about: 'You ran the labs. You know which ideas work, and analysts make you nervous.', strong: 'growth', weak: 'ir', skills: { growth: 60, ops: 47, people: 43, ir: 34 } },
  { id: 'finance', label: 'Finance', was: 'Finance chief', about: 'You were a CFO. The Street takes your calls. The plants think you only see numbers.', strong: 'ir', weak: 'people', skills: { ir: 58, growth: 44, ops: 46, people: 36 } },
  { id: 'sales', label: 'Sales', was: 'Sales chief', about: 'You sold your way up, and people follow you. Running a plant is another matter.', strong: 'people', weak: 'ops', skills: { people: 60, growth: 47, ir: 43, ops: 34 } },
  { id: 'operations', label: 'Operations', was: 'Plant boss', about: 'You came up through the plants. You can fix a line, but you have never launched anything.', strong: 'ops', weak: 'growth', skills: { ops: 60, people: 46, ir: 44, growth: 34 } },
];
export const backgroundOf = (id: BackgroundId): Background => BACKGROUNDS.find((b) => b.id === id)!;

/** What moves with who you are. Multiples start at 1, the rest at 0. */
export interface Levers {
  /** Odds that a cost or a growth program fails its test, and what it pays. */
  costRisk: number;
  growthRisk: number;
  costPay: number;
  growthPay: number;
  /** What programs cost: all of them, and growth ones on top. */
  programCost: number;
  growthCost: number;
  /** Programs at once. */
  slots: number;
  /** How hard trouble hits that nobody stopped. */
  trouble: number;
  /** Credibility won by good results, and lost by bad ones. */
  trustUp: number;
  trustDown: number;
  /** Points on morale. */
  morale: number;
  /** Where your leaders' loyalty settles, in points. */
  loyalty: number;
  /** How good the people are who want to work for you, in points, and what they ask. */
  recruits: number;
  hirePay: number;
  /** Asking price of a company for sale, and how much integration the team can carry. */
  ask: number;
  capacity: number;
  /** Points of exposure to activists. */
  exposed: number;
  /** What the board adds to your yearly goals: points of sales growth and margin, and a share of EPS. */
  sales: number;
  margin: number;
  eps: number;
  /** The board expects deals. */
  dealsDue: number;
}
const MULTIPLES = ['costRisk', 'growthRisk', 'costPay', 'growthPay', 'programCost', 'growthCost', 'trouble', 'trustUp', 'trustDown', 'hirePay', 'ask'] as const;
export const isMultiple = (k: keyof Levers): boolean => (MULTIPLES as readonly string[]).includes(k);
export const NEUTRAL: Levers = { costRisk: 1, growthRisk: 1, costPay: 1, growthPay: 1, programCost: 1, growthCost: 1, slots: 0, trouble: 1, trustUp: 1, trustDown: 1, morale: 0, loyalty: 0, recruits: 0, hirePay: 1, ask: 1, capacity: 0, exposed: 0, sales: 0, margin: 0, eps: 0, dealsDue: 0 };

/** What a skill moves at 100. At 50 it moves nothing, and at 0 the same the other way. */
export const SKILL_LEVERS: Record<SkillId, Partial<Levers>> = {
  ops: { costRisk: -0.6, costPay: 0.18, trouble: -0.5 },
  ir: { trustUp: 0.5, trustDown: -0.5 },
  growth: { growthRisk: -0.7, growthPay: 0.22 },
  people: { morale: 6, loyalty: 10, recruits: 6 },
};

/** Programs by the skill they belong to. Anything else counts as growth. */
export const COST_PROGRAMS = ['pricing', 'lean', 'digital', 'costReset', 'workingCapital', 'automation'];
export const PEOPLE_PROGRAMS = ['investPeople'];

// ------------------------------------------------------------------ learning

/** Skill points for what you do, before what you know already makes it count for less. */
export const LEARN = {
  call: 0.2, program: 1.2, programFailed: 0.7, venture: 2.4, ventureFailed: 1.4, beat: 0.25, miss: 0.25, guide: 1, guideMissed: 0.6, target: 0.5, campaign: 1, deal: 0.8, writeDown: 0.8, hire: 0.5, lost: 0.4, year: 1,
  /** In the weak spot of your background. */
  weak: 0.65,
  /** The most one quarter teaches one skill. */
  most: 3,
};
/** Companies in trouble on the day a career starts there (data/stories.ts). */
export const RESCUES: string[] = ['fallenStar', 'bigDeal', 'thinMargins', 'cutToBone'];

// ------------------------------------------------------------------ perks

export type PerkId = 'dealmaker' | 'integrator' | 'costHawk' | 'steadyHand' | 'labChampion' | 'bigBets' | 'showman' | 'straightTalker' | 'peopleFirst' | 'talentMagnet' | 'hardDriver' | 'fixer' | 'juggler' | 'holdersFriend';
export interface Perk {
  id: PerkId;
  label: string;
  gain: string;
  cost: string;
  skill: SkillId;
  levers: Partial<Levers>;
  /** What in your record makes it fit: deeds (game/ceo.ts) and how much each counts. */
  fits: Partial<Record<Deed, number>>;
  /** Not with this one. */
  not?: PerkId;
}
/** Quarters without a deal before a board that expects them minds, and the points of confidence it then costs a quarter. */
export const DEALS_DUE = { after: 6, points: -1.5 };

/** Multiples in `levers` multiply, points add. */
export const PERKS: Perk[] = [
  { id: 'dealmaker', label: 'Dealmaker', gain: 'Sellers ask 8% less for their companies.', cost: 'The board expects deals: 1.5 points of confidence a quarter once you go six quarters without one.', skill: 'growth', levers: { ask: 0.92, dealsDue: 1 }, fits: { empire: 1 } },
  { id: 'integrator', label: 'Integrator', gain: 'Your team can carry 30 more points of integration, so deals go wrong less often.', cost: 'Your best people are on the deals: every program costs 8% more.', skill: 'ops', levers: { capacity: 30, programCost: 1.08 }, fits: { empire: 0.8, overpaid: 1 } },
  { id: 'costHawk', label: 'Cost hawk', gain: 'Cost programs pay 35% more.', cost: 'Morale is 3 points lower. Nobody likes being a line on a list.', skill: 'ops', levers: { costPay: 1.35, morale: -3 }, fits: { cost: 1 }, not: 'peopleFirst' },
  { id: 'steadyHand', label: 'Steady hand', gain: 'Trouble you didn’t stop in time hits 40% softer.', cost: 'You play it safe: growth programs pay 12% less.', skill: 'ops', levers: { trouble: 0.6, growthPay: 0.88 }, fits: { kept: 0.4, cost: 0.4 }, not: 'bigBets' },
  { id: 'labChampion', label: 'Lab champion', gain: 'Growth programs and new ventures fail 35% less often.', cost: 'You give the labs what they ask for: growth programs cost 10% more.', skill: 'growth', levers: { growthRisk: 0.65, growthCost: 1.1 }, fits: { growth: 1 } },
  { id: 'bigBets', label: 'Big bets', gain: 'Growth programs pay 20% more.', cost: 'You swing harder: growth programs fail 30% more often.', skill: 'growth', levers: { growthPay: 1.2, growthRisk: 1.3 }, fits: { growth: 0.8, empire: 0.4 }, not: 'steadyHand' },
  { id: 'showman', label: 'Showman', gain: 'Good results win 40% more credibility.', cost: 'The fall is as public as the rise: misses cost 40% more.', skill: 'ir', levers: { trustUp: 1.4, trustDown: 1.4 }, fits: { kept: 0.8 }, not: 'straightTalker' },
  { id: 'straightTalker', label: 'Straight talker', gain: 'Misses cost 40% less credibility.', cost: 'You never oversell: good results win 25% less.', skill: 'ir', levers: { trustDown: 0.6, trustUp: 0.75 }, fits: { broken: 1 }, not: 'showman' },
  { id: 'peopleFirst', label: 'People first', gain: 'Morale is 4 points higher.', cost: 'You don’t cut deep: cost programs pay 25% less.', skill: 'people', levers: { morale: 4, costPay: 0.75 }, fits: { people: 1 }, not: 'costHawk' },
  { id: 'talentMagnet', label: 'Talent magnet', gain: 'Candidates are about 6 points better.', cost: 'They know what they are worth: new hires ask 20% more.', skill: 'people', levers: { recruits: 6, hirePay: 1.2 }, fits: { people: 0.8 } },
  { id: 'hardDriver', label: 'Hard driver', gain: 'Every program costs 15% less.', cost: 'You wear people out: your leaders’ loyalty settles 12 points lower, and rivals notice.', skill: 'people', levers: { programCost: 0.85, loyalty: -12 }, fits: { harsh: 1, cost: 0.4 } },
  { id: 'fixer', label: 'Fixer', gain: 'Cost programs fail 40% less often.', cost: 'Boards hire you to fix things: your margin goal is 0.3 points higher every year.', skill: 'ops', levers: { costRisk: 0.6, margin: 0.003 }, fits: { turnaround: 2, cost: 0.6 } },
  { id: 'juggler', label: 'Juggler', gain: 'You can run one more program at once.', cost: 'You are spread thin: programs fail 25% more often and cost 10% more.', skill: 'growth', levers: { slots: 1, costRisk: 1.25, growthRisk: 1.25, programCost: 1.1 }, fits: { growth: 0.5, cost: 0.5 } },
  { id: 'holdersFriend', label: 'Friend of the holders', gain: 'Activists and bidders are less likely to come: 8 points less exposure.', cost: 'You promised holders more: your EPS goal is 3% higher every year.', skill: 'ir', levers: { exposed: -8, eps: 0.03 }, fits: { kept: 0.5, broken: 0.5 } },
];
export const perkOf = (id: PerkId): Perk => PERKS.find((p) => p.id === id)!;
/** One pick for every this many quarters of a career. */
export const PERK_EVERY = 8;

// ------------------------------------------------------------------ reputation

/** What a record is made of. Each fades by a seventh a year. */
export type Deed = 'cost' | 'growth' | 'empire' | 'turnaround' | 'kept' | 'broken' | 'people' | 'harsh' | 'overpaid' | 'fired' | 'quit';
export const FADE = 0.86;

export type LabelId = 'turnaround' | 'empire' | 'cutter' | 'innovator' | 'word' | 'builder' | 'overpromiser' | 'overpayer' | 'bruiser' | 'hopper' | 'ousted';
export interface Label {
  id: LabelId;
  label: string;
  good: boolean;
  deed: Deed;
  /** The deeds it takes. It goes once they fade under 70% of that. */
  at: number;
  /** How the evidence reads. */
  because: string;
  /** What each group makes of it, for the page. */
  jobs: string;
  hires: string;
  investors: string;
  levers: Partial<Levers>;
  /** Credibility you bring to a new job (0.05 = 5 points), and points of confidence with a new board. */
  trust?: number;
  confidence?: number;
}
export const LABELS: Label[] = [
  { id: 'turnaround', label: 'Turnaround expert', good: true, deed: 'turnaround', at: 1, because: 'You took over a company in trouble and left it stronger', jobs: 'Companies in trouble call you first.', hires: 'Fighters like to work for you.', investors: 'Activists give you more time. Boards set a higher margin goal.', levers: { recruits: 2, exposed: -5, margin: 0.0015 }, trust: 0.02 },
  { id: 'empire', label: 'Empire builder', good: true, deed: 'empire', at: 2.4, because: 'You grow by buying', jobs: 'Bigger companies will talk to you.', hires: 'Ambitious people want in.', investors: 'Activists watch what you pay. Boards set a higher sales goal.', levers: { recruits: 1, exposed: 5, sales: 0.004 } },
  { id: 'cutter', label: 'Cost cutter', good: true, deed: 'cost', at: 4, because: 'You take out cost wherever you go', jobs: 'Companies with thin margins call you.', hires: 'Good people think twice.', investors: 'Activists have less to ask for. Boards set a higher margin goal.', levers: { recruits: -3, exposed: -6, margin: 0.0015 } },
  { id: 'innovator', label: 'Innovator', good: true, deed: 'growth', at: 3, because: 'You keep launching things that work', jobs: 'Companies that have stopped growing call you.', hires: 'Better candidates apply.', investors: 'Boards set a higher sales goal.', levers: { recruits: 3, sales: 0.004 } },
  { id: 'word', label: 'Keeps their word', good: true, deed: 'kept', at: 3.6, because: 'You beat the Street, make your yearly guide and rarely miss either', jobs: 'Even a company that is winning would trust you with it.', hires: 'People know what they are joining.', investors: 'Activists find few allies. The Street trusts you from day one, and boards set a higher EPS goal.', levers: { recruits: 1, exposed: -6, eps: 0.015 }, trust: 0.05 },
  { id: 'builder', label: 'Builder of people', good: true, deed: 'people', at: 3, because: 'People grow and stay under you', jobs: 'More companies call.', hires: 'The best want to work for you.', investors: 'They hardly notice.', levers: { recruits: 5 } },
  { id: 'overpromiser', label: 'Overpromiser', good: false, deed: 'broken', at: 1.9, because: 'You miss the Street and your yearly guide', jobs: 'Fewer companies call.', hires: 'Candidates check the story twice.', investors: 'New boards start out doubtful, the Street trusts you less, and activists smell a case.', levers: { recruits: -2, exposed: 6 }, trust: -0.06, confidence: -5 },
  { id: 'overpayer', label: 'Overpays for deals', good: false, deed: 'overpaid', at: 1.6, because: 'Your deals end in write-downs', jobs: 'Fewer companies call.', hires: 'No difference.', investors: 'Activists come sooner, and new boards start out wary.', levers: { exposed: 7 }, trust: -0.03, confidence: -4 },
  { id: 'bruiser', label: 'Hard to work for', good: false, deed: 'harsh', at: 2, because: 'People leave under you', jobs: 'A little quieter.', hires: 'The best go elsewhere.', investors: 'They hardly notice.', levers: { recruits: -6, loyalty: -4 }, confidence: -3 },
  { id: 'hopper', label: 'Job hopper', good: false, deed: 'quit', at: 1, because: 'You walked out on a contract', jobs: 'Companies wonder how long you would stay.', hires: 'Some won’t follow you.', investors: 'New boards start out wary.', levers: { recruits: -2 }, confidence: -4 },
  { id: 'ousted', label: 'Fired before', good: false, deed: 'fired', at: 1, because: 'A board let you go', jobs: 'Fewer companies call, and for less money.', hires: 'Candidates ask what happened.', investors: 'New boards have less patience, and activists know it.', levers: { recruits: -3, exposed: 5 }, trust: -0.02, confidence: -6 },
];
export const labelOf = (id: LabelId): Label => LABELS.find((l) => l.id === id)!;

/** What a strong name adds to the board's goals for the year, at its full size: points of sales growth and margin, and a share of EPS. */
export const NAME_RAISE = { sales: 0.004, margin: 0.0025, eps: 0.03 };
