/**
 * Activist funds and buyers (design doc §10): who they are, how they work, and the numbers that decide how
 * often they come, how holders vote and what winning or losing costs. All names are made up.
 */

/** What a fund always ends up asking for. */
export type Style = 'breakup' | 'cost' | 'buyback' | 'ceo' | 'builder';

export interface Fund {
  id: Style;
  name: string;
  short: string;
  label: string;
  /** What they are known for, in one line. */
  about: string;
  /** How ready they are to take less than they asked for, 0 to 1. */
  soft: number;
  /** How well the big holders think of them, in vote points. */
  pull: number;
}

export const FUNDS: Record<Style, Fund> = {
  breakup: { id: 'breakup', name: 'Corrigan Partners', short: 'Corrigan', label: 'Break-up specialist', about: 'Buys into groups with a unit they think is worth more on its own, and pushes for a sale.', soft: 0.4, pull: 2 },
  cost: { id: 'cost', name: 'Cutler Ridge Capital', short: 'Cutler Ridge', label: 'Cost cutter', about: 'Compares your overhead with your rivals’, line by line, and publishes the list.', soft: 0.5, pull: 2 },
  buyback: { id: 'buyback', name: 'Bellhaven Yield', short: 'Bellhaven', label: 'Buyback fund', about: 'Wants spare cash and spare borrowing room returned to holders. Rarely stays longer than a year.', soft: 0.6, pull: 0 },
  ceo: { id: 'ceo', name: 'Marlock Management', short: 'Marlock', label: 'Replaces CEOs', about: 'Goes after the person in charge. Has unseated a CEO in about half its campaigns.', soft: 0.2, pull: 3 },
  builder: { id: 'builder', name: 'Fairmead Stewardship', short: 'Fairmead', label: 'Patient builder', about: 'Holds for five years or more. Asks for more research and less financial engineering.', soft: 0.75, pull: -2 },
};
export const STYLES = Object.keys(FUNDS) as Style[];

/** Buyout firms. Rivals bid too. */
export const FIRMS: Record<string, { name: string; short: string; about: string }> = {
  stonecroft: { name: 'Stonecroft Partners', short: 'Stonecroft', about: 'A buyout firm. It pays with borrowed money and brings its own managers.' },
  harrow: { name: 'Harrow Lane Capital', short: 'Harrow Lane', about: 'A buyout firm that buys steady manufacturers and holds them about five years.' },
};

/** How often somebody comes. */
export const ODDS = {
  /** Nobody in your first year in a job, or with less than this left in it. */
  firstYear: 4,
  lastQuarters: 4,
  /** After one campaign ends, the next waits this long. */
  rest: 8,
  /** Odds a quarter: a floor, and what each point of exposure adds. */
  base: 0.015,
  perPoint: 0.005,
  most: 0.35,
  /** The share of campaigns that are bids for the whole company. */
  bids: 0.3,
  /** Odds a quarter of a bid for a company the funds still overlook: big companies buy small ones. */
  small: 0.025,
};

/** Where the exposure meter turns: under `some` is Low, from `high` is High. */
export const BARS = { some: 20, high: 40 };

/** The holders' vote. Leaning points: 0 is an even split, and near it each 10 points moves about 15% of the votes. */
export const VOTE = {
  /** Size of each group of holders (they add up to 1), and how much each thing moves it. */
  blocks: [
    { id: 'index', label: 'Index funds', share: 0.27, base: -1, lag: 38, results: 1, board: 0.2, merit: 14, trust: 1 },
    { id: 'pension', label: 'Pension funds', share: 0.19, base: -3, lag: 24, results: 1, board: 0.3, merit: 14, trust: 1.4 },
    { id: 'pickers', label: 'Stock pickers', share: 0.25, base: 3, lag: 48, results: 1.6, board: 0.12, merit: 18, trust: 0.8 },
    { id: 'fast', label: 'Hedge funds', share: 0.13, base: 11, lag: 34, results: 1.2, board: 0, merit: 12, trust: 0.4 },
    { id: 'own', label: 'Staff and small holders', share: 0.16, base: -13, lag: 16, results: 0.4, board: 0.1, merit: 6, trust: 1 },
  ],
  /** Leaning points that turn an even split into about 73%. Higher keeps votes closer: few are safe or hopeless. */
  scale: 16,
  /** How far the day itself can move the total, one standard deviation. */
  luck: 0.06,
  /** The odds a fund you broke your word to takes a deal on the eve of the vote. Anyone else always does. */
  trustAgain: 0.5,
};

/** What each way out costs or earns you with the board, in points of confidence. */
export const BOARD = {
  settle: -4,
  part: -1,
  lateDeal: -6,
  fight: -1,
  kept: 3,
  broken: -4,
  won: 6,
  lost: -14,
  lostCeo: -18,
  /** After a lost vote, under this you are out at once: usually, and with the fund that came for you. */
  fire: 28,
  fireCeo: 50,
  /** Bids. */
  refusedGood: -3,
  refusedLow: 2,
  heldOff: 4,
  /** A year after you turned a good price down. */
  lagged: -9,
  vindicated: 5,
};

export const SEATS = { settle: 1, lateDeal: 2, lost: 2, ceo: 3 };
/** Each seat a fund holds makes a lagging stock weigh this much more in the boardroom, for this long. */
export const SEAT_WEIGHT = 0.3;
export const SEAT_QUARTERS = 8;

/** Bids. */
export const BID = {
  /** What a buyer can pay at most, over what the company is worth: the least and the spread; a rival can cut overlapping costs, so it can pay more. */
  most: 1.2,
  spread: 0.2,
  rival: 0.07,
  /** The first offer, as a share of that. */
  open: [0.86, 0.94] as const,
  /** Never under or over this much above today's price. */
  premium: [1.14, 1.6] as const,
  /** Asking for more: odds they raise by how much room is left, and otherwise they walk. */
  walk: 0.24,
  /** A friendlier buyer turns up, and by how much more than the offer it pays. */
  knight: 0.45,
  knightPays: [1.02, 1.09] as const,
  /** The first bidder leaves while you look. */
  knightWalk: 0.2,
  /** A price this far over what the company is worth is a good one: holders expect you to take it seriously. */
  good: 1.12,
  /** Odds a refused bidder goes over your head to the holders. */
  hostile: 0.6,
  /** Holders judge a refusal after this long. */
  judged: 4,
  /** Share of the premium your own record gets credit for: the rest is what any seller would have got. */
  credit: 0.4,
};
