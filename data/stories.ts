/**
 * The companies a career can start at (design doc §4.1). A story sets the shape: which roles the three
 * groups can play, how much it owes, how the Street and its people feel, how good the leaders are and
 * what the board wants first. game/origins.ts draws one company from it. Ranges are [low, high].
 */
import type { GoalId } from '../game/board';

export type GroupRole = 'engine' | 'cow' | 'turnaround' | 'core';
export type StoryId = 'fallenStar' | 'bigDeal' | 'sleepy' | 'thinMargins' | 'twoSpeeds' | 'founder' | 'cutToBone' | 'perfection' | SmallStoryId;
/** The stories only a small company can have. */
export type SmallStoryId = 'bigFish' | 'onePlant' | 'spunOff' | 'familyFirm';
type Range = readonly [number, number];

/** The groups that fit a sentence, by short name. */
export interface Cast {
  /** Growing fastest. */
  fast: string;
  /** Thinnest and richest margin. */
  thin: string;
  rich: string;
  /** Facts, as the screen shows them. */
  debt: string;
  margin: string;
  thinMargin: string;
  growth: string;
  morale: string;
  pe: string;
  leaders: string;
  /** The big customer of a small company, and its share of sales. */
  customer: string;
  customerShare: string;
}

export interface Story {
  id: StoryId;
  name: string;
  /** What happened here, in two or three short sentences. */
  tale: (c: Cast) => string;
  /** The biggest problem. It names a fact, never the answer. */
  problem: (c: Cast) => string;
  /** Sets of roles, dealt to the groups in any order. */
  roles: GroupRole[][];
  /** Net debt over EBITDA, and cash as a share of sales. */
  debt: Range;
  cash: Range;
  /** The Street's trust (0 to 1), and hype (+) or doubt (−) in the P/E, which wears off over a few years. */
  trust: Range;
  hype: Range;
  morale: Range;
  /** The talent you inherit (0 = average), and the state of the organization (1 = healthy). */
  talent: Range;
  health: Range;
  /** Points on every leader's skills. */
  leaders: Range;
  /** Points of margin on every group. */
  margin: number;
  /** R&D programs in progress against an ordinary book, on top of each group's own. */
  pipeline: number;
  /** The odds an engine's growth is about to fade, and that a turnaround can be fixed. */
  fades: number;
  fixable: number;
  /** What the board cares about most in the first year, and what it says. */
  focus: GoalId;
  /** The fourth goal: about debt, or about cash. */
  money: 'debt' | 'cash';
  board: string;
  /** A board with little patience left: its confidence in you on day one, and how many turns of debt under today's it asks for. Its first probation asks as much as another board's second. */
  strict?: { confidence: number; debt: number };
}

export const STORIES: Story[] = [
  {
    id: 'fallenStar',
    name: 'A fallen star',
    tale: (c) => `Ten years ago every fund owned this stock. Then profits missed, twice, and the last CEO kept promising a comeback. ${c.fast} still has the best growth in the company, but investors stopped believing.`,
    problem: (c) => `Nobody trusts the numbers. The stock trades at ${c.pe} times earnings, and ${c.thin} earns only ${c.thinMargin} on its sales.`,
    roles: [['engine', 'core', 'turnaround'], ['engine', 'engine', 'turnaround'], ['engine', 'turnaround', 'cow']],
    debt: [1, 1.7],
    cash: [0.08, 0.12],
    trust: [0.4, 0.5],
    hype: [-0.12, -0.06],
    morale: [50, 57],
    talent: [-0.01, 0.02],
    health: [0.92, 0.98],
    leaders: [-4, 3],
    margin: 0,
    pipeline: 0.9,
    fades: 0.6,
    fixable: 0.5,
    focus: 'eps',
    money: 'cash',
    board: 'We have heard enough promises. Hit the profit number we agree on.',
  },
  {
    id: 'bigDeal',
    name: 'The deal that went too far',
    tale: () => 'Your predecessor bought a rival at the top of the market, with borrowed money. The deal closed. The savings never came, and neither did the applause.',
    problem: (c) => `Debt is ${c.debt} times EBITDA. One bad year, and you lose your investment-grade rating.`,
    roles: [['engine', 'cow', 'core'], ['core', 'core', 'engine'], ['engine', 'turnaround', 'cow'], ['cow', 'cow', 'core']],
    debt: [2.1, 2.6],
    cash: [0.06, 0.09],
    trust: [0.45, 0.55],
    hype: [-0.12, -0.05],
    morale: [55, 62],
    talent: [-0.01, 0.01],
    health: [0.93, 1],
    leaders: [-3, 4],
    margin: 0.005,
    pipeline: 0.9,
    fades: 0.4,
    fixable: 0.6,
    focus: 'debt',
    money: 'debt',
    board: 'Get the debt down. Everything else can wait a year. We can’t: the last CEO used up our patience.',
    strict: { confidence: 48, debt: 0.6 },
  },
  {
    id: 'sleepy',
    name: 'A sleepy cash machine',
    tale: (c) => `It has paid a dividend every year since your parents were at school. ${c.rich} throws off cash, meetings start on time, and nobody can name the last new product.`,
    problem: (c) => `Nothing much is growing. Left alone, sales rise about ${c.growth} a year, and the rivals won’t wait.`,
    roles: [['cow', 'cow', 'core'], ['cow', 'core', 'core'], ['cow', 'cow', 'turnaround'], ['cow', 'core', 'turnaround']],
    debt: [0, 0.6],
    cash: [0.14, 0.2],
    trust: [0.6, 0.7],
    hype: [-0.08, 0],
    morale: [61, 67],
    talent: [-0.02, 0.01],
    health: [0.97, 1],
    leaders: [-5, 2],
    margin: 0.005,
    pipeline: 0.75,
    fades: 0.4,
    fixable: 0.5,
    focus: 'sales',
    money: 'cash',
    board: 'We don’t need another safe year. Find us some growth.',
  },
  {
    id: 'thinMargins',
    name: 'All growth, little profit',
    tale: () => 'Sales have climbed for years, and the parties were good. Everyone here can tell you what they sold last year. Fewer can tell you what it earned.',
    problem: (c) => `Margins are thin. The company keeps ${c.margin} of its sales as operating profit, and the Street has started to ask why.`,
    roles: [['engine', 'engine', 'core'], ['engine', 'engine', 'turnaround'], ['engine', 'core', 'turnaround']],
    debt: [0.6, 1.4],
    cash: [0.08, 0.13],
    trust: [0.5, 0.6],
    hype: [0.08, 0.15],
    morale: [65, 72],
    talent: [0, 0.03],
    health: [0.96, 1],
    leaders: [-4, 4],
    margin: -0.025,
    pipeline: 1.1,
    fades: 0.45,
    fixable: 0.6,
    focus: 'margin',
    money: 'cash',
    board: 'Growth is not the question. Show us it can make money.',
  },
  {
    id: 'twoSpeeds',
    name: 'Two companies in one',
    tale: (c) => `${c.rich} gets the headlines and the best people. ${c.thin} gets what is left. For years they have shared a logo and little else.`,
    problem: (c) => `${c.thin} earns ${c.thinMargin} on its sales and holds back the rest. The last two CEOs each said they would sort it out.`,
    roles: [['engine', 'turnaround', 'turnaround'], ['engine', 'cow', 'turnaround'], ['cow', 'turnaround', 'turnaround']],
    debt: [0.9, 1.8],
    cash: [0.08, 0.12],
    trust: [0.55, 0.65],
    hype: [-0.05, 0.03],
    morale: [57, 64],
    talent: [-0.01, 0.02],
    health: [0.94, 1],
    leaders: [-4, 4],
    margin: 0.005,
    pipeline: 1,
    fades: 0.4,
    fixable: 0.5,
    focus: 'margin',
    money: 'cash',
    board: 'We can’t go on carrying the weak parts. Do something about them.',
  },
  {
    id: 'founder',
    name: 'The founder has left the building',
    tale: () => 'She built it over thirty years, knew every customer by name and made every decision herself. She retired in the spring. Her people are proud, loyal and used to asking her.',
    problem: (c) => `The team has never run anything alone. Your leaders average ${c.leaders} out of 100, and the stock still has her name on it.`,
    roles: [['engine', 'core', 'core'], ['engine', 'cow', 'core'], ['engine', 'engine', 'cow'], ['core', 'cow', 'turnaround']],
    debt: [0.2, 0.9],
    cash: [0.1, 0.16],
    trust: [0.58, 0.66],
    hype: [0.02, 0.09],
    morale: [67, 74],
    talent: [0, 0.03],
    health: [0.97, 1],
    leaders: [-13, -8],
    margin: 0,
    pipeline: 1,
    fades: 0.45,
    fixable: 0.6,
    focus: 'sales',
    money: 'cash',
    board: 'She grew it every year for thirty years. Don’t be the one who stops.',
  },
  {
    id: 'cutToBone',
    name: 'Cut to the bone',
    tale: () => 'Your predecessor beat the Street for eleven quarters in a row, mostly by firing people. Labs closed and training stopped. Then he collected his bonus and left.',
    problem: (c) => `The profits look better than the company. Morale is ${c.morale} out of 100, and the R&D cupboard is close to empty.`,
    roles: [['cow', 'cow', 'core'], ['cow', 'core', 'engine'], ['cow', 'core', 'core'], ['cow', 'turnaround', 'core']],
    debt: [0.7, 1.5],
    cash: [0.09, 0.14],
    trust: [0.6, 0.72],
    hype: [-0.04, 0.02],
    morale: [49, 55],
    talent: [-0.025, -0.01],
    health: [0.9, 0.95],
    leaders: [-3, 4],
    margin: 0.006,
    pipeline: 0.75,
    fades: 0.7,
    fixable: 0.3,
    focus: 'sales',
    money: 'cash',
    board: 'You can’t cut your way to growth forever. We want sales moving again.',
  },
  {
    id: 'perfection',
    name: 'Priced for perfection',
    tale: (c) => `Business schools teach it. ${c.fast} is admired, the team is strong and the Street adores the stock. You follow a CEO who left on a magazine cover.`,
    problem: (c) => `Everyone expects more of the same. At ${c.pe} times earnings, a merely good year will disappoint.`,
    roles: [['engine', 'core', 'cow'], ['engine', 'engine', 'core'], ['engine', 'cow', 'cow'], ['engine', 'core', 'core']],
    debt: [0.4, 1.2],
    cash: [0.1, 0.14],
    trust: [0.74, 0.84],
    hype: [0.1, 0.18],
    morale: [67, 74],
    talent: [0.01, 0.04],
    health: [0.98, 1],
    leaders: [5, 10],
    margin: 0.012,
    pipeline: 1.1,
    fades: 0.5,
    fixable: 0.6,
    focus: 'eps',
    money: 'cash',
    board: 'You have been handed a winner. Keep it winning.',
  },
];

/** What each role looks like on the numbers: growth a year, EBITDA margin and R&D as shares of sales, and its weight in the company. */
export const ROLES: Record<GroupRole, { growth: Range; margin: Range; rd: Range; weight: Range }> = {
  engine: { growth: [0.045, 0.072], margin: [0.18, 0.245], rd: [0.055, 0.08], weight: [0.55, 1.45] },
  cow: { growth: [-0.004, 0.016], margin: [0.225, 0.28], rd: [0.015, 0.03], weight: [0.8, 1.6] },
  turnaround: { growth: [-0.014, 0.02], margin: [0.09, 0.145], rd: [0.02, 0.04], weight: [0.6, 1.3] },
  core: { growth: [0.016, 0.034], margin: [0.185, 0.225], rd: [0.025, 0.045], weight: [0.8, 1.6] },
};

/** Small companies: one or two businesses, and a customer that could sink them (design doc §4.4). */
export const SMALL_STORIES: Story[] = [
  {
    id: 'bigFish',
    name: 'One customer pays the bills',
    tale: (c) => `${c.customer} placed its first order here years ago and never stopped. The office has its logo on the wall. So far nobody has asked what happens if it leaves.`,
    problem: (c) => `${c.customer} brings in ${c.customerShare} of your sales, and its contract comes up every year.`,
    roles: [['core'], ['cow'], ['cow', 'engine'], ['core', 'core']],
    debt: [0.6, 1.4],
    cash: [0.06, 0.09],
    trust: [0.5, 0.6],
    hype: [-0.08, 0],
    morale: [60, 67],
    talent: [-0.02, 0.01],
    health: [0.95, 1],
    leaders: [-10, -4],
    margin: 0.005,
    pipeline: 0.9,
    fades: 0.5,
    fixable: 0.5,
    focus: 'sales',
    money: 'cash',
    board: 'We sleep badly, and you can guess why. Find us more customers.',
  },
  {
    id: 'onePlant',
    name: 'One good idea',
    tale: (c) => `Two engineers, one patent and a rented building. ${c.fast} grew faster than anyone planned. The second good idea still hasn’t come.`,
    problem: (c) => `Everything rides on one business. At ${c.pe} times earnings, the Street expects it to keep growing.`,
    roles: [['engine']],
    debt: [0.3, 1],
    cash: [0.08, 0.13],
    trust: [0.52, 0.64],
    hype: [0.05, 0.14],
    morale: [68, 75],
    talent: [0.01, 0.04],
    health: [0.97, 1],
    leaders: [-9, -3],
    margin: -0.01,
    pipeline: 1,
    fades: 0.55,
    fixable: 0.5,
    focus: 'sales',
    money: 'cash',
    board: 'This has been a good ride. What is the next one?',
  },
  {
    id: 'spunOff',
    name: 'Out on your own',
    tale: () => 'A big company spun you off last year, to tidy up its slides. It kept the cash and the good software. You got the debt and a farewell cake.',
    problem: (c) => `You owe ${c.debt} times EBITDA, and banks charge small companies more.`,
    roles: [['core'], ['cow', 'turnaround'], ['core', 'cow'], ['cow']],
    debt: [2, 2.6],
    cash: [0.05, 0.07],
    trust: [0.48, 0.58],
    hype: [-0.12, -0.04],
    morale: [54, 61],
    talent: [-0.02, 0.01],
    health: [0.94, 1],
    leaders: [-9, -3],
    margin: 0.01,
    pipeline: 0.85,
    fades: 0.4,
    fixable: 0.6,
    focus: 'debt',
    money: 'debt',
    board: 'Our old parent left us its bills. Pay them down, then we can talk about plans.',
  },
  {
    id: 'familyFirm',
    name: 'The family sold its shares',
    tale: () => 'Three generations ran it from the same desk. The fourth wanted to live in Portugal, so the shares went public. You are the first boss without the family name.',
    problem: (c) => `Nobody has pushed it for years. It keeps ${c.margin} of its sales as operating profit, and the big rivals set the prices.`,
    roles: [['turnaround', 'core'], ['core', 'cow'], ['turnaround', 'engine'], ['turnaround']],
    debt: [0, 0.7],
    cash: [0.09, 0.14],
    trust: [0.52, 0.62],
    hype: [-0.08, 0.02],
    morale: [63, 70],
    talent: [-0.01, 0.02],
    health: [0.93, 0.99],
    leaders: [-12, -6],
    margin: -0.005,
    pipeline: 0.85,
    fades: 0.4,
    fixable: 0.7,
    focus: 'margin',
    money: 'cash',
    board: 'The family never looked at the margins. We do.',
  },
];
