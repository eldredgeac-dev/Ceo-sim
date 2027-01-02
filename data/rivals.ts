/** The people who run your rivals: their styles, what each style really does with a company, and how they plan, remember and move on. */

export type BossStyle = 'fighter' | 'innovator' | 'dealmaker' | 'cutter' | 'steady';
export type PlanKind = 'prices' | 'product' | 'deal' | 'entry' | 'customer' | 'leaders' | 'partner';

export interface StyleDef {
  id: BossStyle;
  label: string;
  /** "a price fighter". */
  a: string;
  /** What you can expect of a company run this way, on the Rivals page. */
  blurb: string;
  /** What it means for a fight with them, on a card. {N} is their name, {R} the company. */
  tell: string;
  /** Budgets against the industry's usual. */
  rd: number;
  capex: number;
  sales: number;
  /** Where their prices settle against the industry's. */
  price: number;
  /** Debt they are happy to carry on top of the company's usual, in turns of EBITDA. */
  leverage: number;
  /** Odds of buying a small business in a year. */
  buys: number;
  /** How they answer your price moves: matching, undercutting or sitting it out. */
  habit: 'matcher' | 'undercutter' | 'opportunist';
  /** How likely they are to work with you (0 = ordinary). */
  teams: number;
  /** What they plan, by weight. */
  plans: Record<Exclude<PlanKind, 'partner'>, number>;
}

export const STYLES: Record<BossStyle, StyleDef> = {
  fighter: {
    id: 'fighter', label: 'Price fighter', a: 'a price fighter',
    blurb: 'Would rather win volume with low prices than keep a fat margin.',
    tell: '{N} is a price fighter. {R} won’t be the first to back down.',
    rd: 0.9, capex: 1.02, sales: 1.14, price: 0.988, leverage: 0.1, buys: 0, habit: 'undercutter', teams: -0.18,
    plans: { prices: 1, customer: 0.5, entry: 0.3, product: 0.1, leaders: 0.2, deal: 0.1 },
  },
  innovator: {
    id: 'innovator', label: 'Innovator', a: 'an innovator',
    blurb: 'Puts research and launches first. Profits can wait.',
    tell: '{N} is an innovator. {R} cares about being first, and loses interest in price.',
    rd: 1.3, capex: 1.05, sales: 1, price: 1, leverage: -0.1, buys: 0, habit: 'opportunist', teams: 0.08,
    plans: { product: 1, leaders: 0.5, customer: 0.25, entry: 0.3, prices: 0.05, deal: 0.1 },
  },
  dealmaker: {
    id: 'dealmaker', label: 'Dealmaker', a: 'a dealmaker',
    blurb: 'Wants to grow by buying companies, often with borrowed money.',
    tell: '{N} is a dealmaker. {R} would rather sign something than fight.',
    rd: 0.97, capex: 0.97, sales: 1, price: 1, leverage: 0.6, buys: 0.75, habit: 'opportunist', teams: 0.15,
    plans: { deal: 1, entry: 0.5, leaders: 0.3, customer: 0.3, product: 0.15, prices: 0.1 },
  },
  cutter: {
    id: 'cutter', label: 'Cost cutter', a: 'a cost cutter',
    blurb: 'Wants better margins, even if it costs growth. Trims everything.',
    tell: '{N} is a cost cutter. {R} drops whatever stops paying.',
    rd: 0.75, capex: 0.88, sales: 0.84, price: 1, leverage: 0.1, buys: 0, habit: 'matcher', teams: 0,
    plans: { prices: 0.5, customer: 0.55, leaders: 0.15, product: 0.1, entry: 0.15, deal: 0.15 },
  },
  steady: {
    id: 'steady', label: 'Steady hand', a: 'a steady hand',
    blurb: 'Wants to keep to the plan, pay down debt and stay out of fights.',
    tell: '{N} is a steady hand. {R} finishes what it starts, and rarely goes further.',
    rd: 1, capex: 1, sales: 1, price: 1, leverage: -0.1, buys: 0.1, habit: 'matcher', teams: 0.08,
    plans: { customer: 0.35, product: 0.35, entry: 0.3, prices: 0.15, deal: 0.2, leaders: 0.2 },
  },
};
export const STYLE_IDS = Object.keys(STYLES) as BossStyle[];

/** Who each company tends to hire on day one. Two rivals never start with the same style. */
export const LEANS: Record<string, Partial<Record<BossStyle, number>>> = {
  bramwell: { fighter: 0.75, cutter: 0.25 },
  ostrander: { innovator: 0.65, dealmaker: 0.25, steady: 0.1 },
  vantrell: { steady: 0.5, cutter: 0.3, dealmaker: 0.2 },
};

/** None of these names are in your own hiring market (execs.ts), so nobody is mixed up with your team. */
export const BOSS_FIRST = ['Adrian', 'Beatrix', 'Cyrus', 'Dalia', 'Edmund', 'Freya', 'Gideon', 'Helena', 'Ivo', 'Josephine', 'Karim', 'Leonora', 'Magnus', 'Noor', 'Octavia', 'Percival', 'Renata', 'Silas', 'Thandi', 'Ulrich', 'Viola', 'Winston', 'Xiomara', 'Yusuf', 'Zelda', 'Anselm'];
export const BOSS_LAST = ['Ashcombe', 'Brandt', 'Calloway', 'Drummond', 'Ellery', 'Fairbanks', 'Grimaldi', 'Holloway', 'Ibarra', 'Jessup', 'Kessler', 'Lockhart', 'Marchetti', 'Northcott', 'Okonkwo', 'Pemberton', 'Radcliffe', 'Santoro', 'Thorne', 'Ueda', 'Vandermeer', 'Wexler', 'Yardley', 'Zielinski'];

/** A plan shows up as a hint this many quarters before it lands: one or two. Only one is aimed at you at a time. */
export const PLANS = {
  /** No plans before this quarter: you have just arrived. */
  from: 1,
  /** Quarters of peace after one has landed (or come to nothing). */
  rest: 2,
  /** How much weight "nobody plans anything this quarter" has. */
  idle: 1.5,
  /** How often in a row a full desk can put one off before they drop it. */
  waits: 3,
  /** Quarters before the same kind of move can come again, as for any situation (EVENT_COOLDOWN in game/cards.ts). */
  again: 14,
};

/** How hard their moves hit your sales, against what the cards were first drawn up with. */
export const HIT = 0.75;
/** What your team's warning saves you: the share of the damage left when they read it well, or roughly. */
export const READY = { clear: 0.65, rough: 0.85 };

/** How rivals feel about you, −100 to 100. It fades, and starts at zero. */
export const MIND = {
  fade: 0.96,
  /** What a new CEO takes over of it. */
  inherits: 0.35,
  /** From here they work with you: they offer partnerships and sell you businesses. */
  friend: 20,
  /** From here they hold a grudge. */
  grudge: -14,
  outbid: -24,
  poached: -26,
  boughtFrom: 12,
};

export const CAREERS = { retire: 64, tenure: 6, behind: 0.2, fired: 0.5, leaves: 0.05 };
