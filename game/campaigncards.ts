/**
 * The cards of a campaign (campaign.ts): what each quarter's card says and does, and what the CFO, the General
 * Counsel and a group president make of it. Every figure comes from the card as it was dealt, so a replay repeats it.
 */
import { BID, BOARD, FUNDS } from '../data/campaigns';
import { clamp } from '../engine/metrics';
import { PER_POINT, SWAY, isRivalBuyer, loseOdds, nameOf, pledgeFor, shortNameOf, type CampCard } from './campaign';
import type { CardOption, CardView } from './cards';
import { heldUnits } from '../engine/portfolio';
import { amt, opt, unitShort, view } from './events';
import { hasTrait, normalOf, seat, type Exec } from './execs';
import { dollars, money, pct, pctDelta } from './format';
import type { ExecRead } from './forecasts';
import { salePay } from './career';
import { add, shock, type Fx } from './fx';
import { asExec } from './presidents';
import { leanOf, skillOf } from './reads';
import type { CardState, Session } from './session';

const VOTE_DEFENSE = 0.05;
/** Stock bought back to win a bid's vote, $M. */
const defense = (c: CampCard) => Math.max(25, Math.round((VOTE_DEFENSE * c.cap) / 25) * 25);
const premium = (c: CampCard) => c.offer!.price / c.price - 1;
const share = (x: number) => `${dollars(x)} a share`;

// ------------------------------------------------------------------ the card

/** What they want, as a phrase that follows "wants". */
export function askText(c: CampCard, part = false): string {
  const a = c.ask!;
  const unit = unitShort(a.unitId);
  switch (a.style) {
    case 'buyback':
      return part ? `a ${money(a.part)} buyback` : `a ${money(a.full)} buyback`;
    case 'cost':
      return `${money(part ? a.gainPart! : a.gain!)} a year of overhead cut`;
    case 'breakup':
      return part ? `an outside review of ${unit}` : `${unit} sold`;
    case 'ceo':
      return part ? 'an independent chair, and your pay tied to the stock' : 'you replaced';
    case 'builder':
      return part ? `${money(a.gainPart!)} a year more for research` : `${money(a.gain!)} a year more for research, and no buybacks`;
  }
}
const TITLE = (c: CampCard): string => {
  const [w, a] = [shortNameOf(c.who), c.ask!];
  return { buyback: `${w} wants a ${money(a.full)} buyback`, cost: `${w} wants deeper cuts`, breakup: `${w} wants ${unitShort(a.unitId)} sold`, ceo: `${w} wants you out`, builder: `${w} wants more research` }[a.style];
};
/** What settling means for each style: they never get your head without a vote. */
const settleText = (c: CampCard): string => (c.ask!.style === 'ceo' ? 'a deadline for the stock' : askText(c));

export function campView(s: Session, card: CardState): CardView {
  const c = card.camp!;
  const w = shortNameOf(c.who);
  if (c.side === 'bid') return bidView(s, card);
  const a = c.ask!;
  const fund = FUNDS[a.style];
  const base = { context: `${nameOf(c.who)} · ${fund.label}`, voices: [] };
  if (c.step === 'vote') {
    return view({
      ...base,
      title: `The vote against ${w}`,
      subtitle: 'Your holders vote when this quarter’s results are in.',
      headline: `${w} against you: the holders decide`,
      body: `${c.broke ? `You broke your promise, and ${w} has not forgotten. ` : ''}They want ${askText(c)}. Lose, and they take ${a.style === 'ceo' ? 'three' : 'two'} board seats and your board thinks again about you. This quarter’s results count too.`,
      question: 'Your last move',
      options: [
        opt('rally', 'Rally holders', 'Visit the big holders in person', `${money(amt(s, 20))} and most of your time. Wins some of them over.`),
        opt('attack', 'Attack them', `Go after ${w}’s record`, `${money(amt(s, 12))} of ads and letters. It works if their case is weak, and backfires if it isn’t.`),
        opt('deal', 'Late deal', 'Make a deal before the vote', `${a.style === 'ceo' ? 'Two seats' : `Two seats and ${askText(c)}`}. ${c.broke ? 'They took your word once, and may refuse. You carry out the plan either way.' : 'No vote, and no doubt about who won.'}`),
      ],
      pass: ['Let results speak', 'Let the results speak'],
    });
  }
  const pressed = c.step === 'press';
  const lastTalk = pressed || (a.style === 'breakup' && s.quarter % 4 === 2);
  const partDoes = { buyback: `Buy back ${money(a.part)} now`, cost: `Cut ${money(a.gainPart!)} a year now`, breakup: `Pay for an outside review of ${unitShort(a.unitId)}`, ceo: 'Accept an independent chair and pay tied to the stock', builder: `Raise research by ${money(a.gainPart!)} a year` }[a.style];
  return view({
    ...base,
    title: TITLE(c),
    subtitle: pressed ? 'They want an answer this quarter.' : `An activist fund has bought ${pct(c.stake, 1)} of you.`,
    headline: pressed ? `${w} publishes its letter to your board` : TITLE(c),
    body: `${pressed ? `“We were patient.” ` : `${fund.name} owns ${pct(c.stake, 1)} of the company. `}It wants ${askText(c)}. ${a.because}${a.style === 'breakup' && a.part ? ` You would keep about ${money(a.part)} after tax.` : ''}${a.style === 'buyback' && s.auth ? ' If you agree, your board authorizes it. While they are here, the board is also readier to say yes to a bigger one.' : ''}`,
    question: 'Your answer',
    options: [
      opt('settle', 'Settle', `Settle: a board seat and ${settleText(c)}`, `They always accept this. It costs you a seat, and you have to deliver.`),
      opt('part', 'Offer part', partDoes, 'You do this even if they refuse. They may take it and wait, or ask for more.'),
      opt('fight', 'Fight', 'Fight: say no and go to a vote', `${money(amt(s, 25))} of lawyers and advisers. Your holders vote next quarter.`),
    ],
    pass: lastTalk ? ['Say nothing', 'Say nothing, and let them call a vote'] : ['Hear them out', 'Meet them and promise nothing'],
  });
}

function bidView(s: Session, card: CardState): CardView {
  const c = card.camp!;
  const o = c.offer!;
  const w = shortNameOf(c.who);
  const more = pctDelta(premium(c), 0).replace(/^\+/, '');
  const over = premium(c) > 0.005 ? `${more} above today’s ${dollars(c.price)}` : `against ${dollars(c.price)} today`;
  const options: CardOption[] = [];
  const accept = opt('accept', 'Accept', `Sell at ${share(o.price)}`, 'Your holders are paid in cash and your job ends. Rivals may call.');
  if (c.step === 'vote') {
    options.push(
      accept,
      opt('rally', 'Rally holders', 'Visit the big holders in person', `${money(amt(s, 20))} and most of your time. Wins some of them over.`),
      opt('buyback', 'Buy back', `Buy back ${money(defense(c))} of stock`, 'Pays holders something now for staying. Some of it is borrowed.'),
    );
    return view({ context: `${nameOf(c.who)} · Hostile bid`, title: `The vote on ${w}’s bid`, subtitle: `Your holders choose: ${share(o.price)}, or you.`, headline: `${w} asks your holders to sell`, body: `${share(o.price)}, ${over}. They vote when this quarter’s results are in. If they sell, you are out with a smaller payout than if you had agreed.`, question: 'Your last move', options, pass: ['Let results speak', 'Let the results speak'], voices: [] });
  }
  options.push(accept);
  if (c.step === 'offer') options.push(opt('negotiate', 'Ask for more', 'Ask for a higher price', 'They raise the bid or walk away. You hear next quarter.'));
  if (!o.looked) options.push(opt('knight', 'Find another', 'Look for a friendlier buyer', 'Bankers call around. The first offer may not wait.'));
  const what = isRivalBuyer(c.who) ? `${nameOf(c.who)}, your rival,` : `${nameOf(c.who)}, a buyout firm,`;
  return view({
    context: `${nameOf(c.who)} · ${o.friend ? 'Friendly bid' : 'Takeover bid'}`,
    title: c.step === 'final' ? `${w}’s last offer: ${share(o.price)}` : `${w} bids ${share(o.price)}`,
    subtitle: `For the whole company, ${over}.`,
    headline: c.step === 'final' ? `The last offer: ${share(o.price)}` : `${what} wants to buy the company`,
    body: c.step === 'final' ? `${o.friend ? `${nameOf(c.who)} is the friendlier buyer you asked for.` : o.raised ? `Up from ${dollars(o.first)}.` : 'Nobody friendlier turned up.'} That is ${over}. Say no to a good price and your holders may be asked instead.` : `The rumors were true. ${what.replace(/^./, (x) => x.toUpperCase())} offers ${share(o.price)} in cash, ${over}. Say no to a good price and your holders will remember it.`,
    question: 'Your answer',
    options,
    pass: ['Reject', `Reject ${share(o.price)}`],
    voices: [],
  });
}

// ------------------------------------------------------------------ what it does to the business

/** Carry out their plan, all of it or the part you offered. */
function carryOut(fx: Fx, c: CampCard, full: boolean): void {
  const a = c.ask!;
  if (a.style === 'buyback') {
    const x = full ? a.full : a.part;
    fx.d.buyback += x;
    fx.d.debtChange += Math.max(0, x - Math.max(0, c.spare ?? 0));
  } else if (a.style === 'cost') fx.d.costCutProgram = Math.max(fx.d.costCutProgram, full ? a.full : a.part);
  else if (a.style === 'builder') {
    const k = full ? a.full : a.part;
    for (const u of heldUnits(fx.s.state)) {
      const was = fx.policy.rd[u.id] ?? 1;
      const now = Math.min(1.6, was * k);
      fx.policy.rd[u.id] = now;
      const d = fx.d.units[u.id];
      if (d) d.rdMultiplier *= now / was;
    }
  } else add(fx, 'opex', amt(fx.s, a.style === 'breakup' ? 8 : 4));
}

export function campApply(fx: Fx, card: CardState, choice: string): void {
  const c = card.camp!;
  const s = fx.s;
  const tired = () => {
    for (const u of s.state.units) shock(fx, u.id, 'health', -0.01);
  };
  if (choice === 'rally') {
    add(fx, 'opex', amt(s, 20));
    tired();
    return;
  }
  if (c.side === 'activist') {
    if (choice === 'settle' || choice === 'deal') carryOut(fx, c, true);
    else if (choice === 'part') carryOut(fx, c, false);
    else if (choice === 'fight') {
      add(fx, 'opex', amt(s, 25));
      tired();
    } else if (choice === 'attack') add(fx, 'opex', amt(s, 12));
    else add(fx, 'opex', amt(s, c.step === 'vote' ? 8 : 3));
    return;
  }
  // A bid lifts the stock toward its price while it stands. It fades by itself when the bid goes.
  const pull = Math.log(Math.max(1, c.offer!.price / c.price));
  if (choice === 'accept') {
    add(fx, 'sentiment', Math.min(0.3, pull));
    return;
  }
  add(fx, 'sentiment', Math.min(0.12, (choice === 'pass' && c.step !== 'vote' ? 0.1 : 0.3) * pull));
  if (choice === 'buyback') {
    const x = defense(c);
    fx.d.buyback += x;
    fx.d.debtChange += Math.max(0, x - Math.max(0, c.spare ?? 0));
  }
  // Bankers and lawyers.
  add(fx, 'charge', amt(s, choice === 'negotiate' || choice === 'knight' ? 12 : 6));
  if (choice === 'knight') tired();
}

// ------------------------------------------------------------------ how the team reads it

export interface Span2 {
  lo: number;
  mid: number;
  hi: number;
}
const noise = (s: Session, c: CampCard, e: Exec, what: string) => clamp(normalOf(`${s.seed}|camp|${c.id}|${c.step}|${e.id}|${what}`), -2, 2);

/** The odds you would lose a vote, as your General Counsel counts them. */
export function voteRead(s: Session, c: CampCard, sway = 0): Span2 & { exec: Exec } {
  const e = seat(s, 'gc');
  const sd = 0.015 + 0.14 * skillOf(e);
  const lean = hasTrait(e, 'riskAverse') ? 0.03 * leanOf(e) : 0;
  const mid = c.against + lean + sd * noise(s, c, e, 'count') + sway * PER_POINT;
  const odds = (x: number) => clamp(Math.round(20 * loseOdds(x)) / 20, 0.05, 0.95);
  return { exec: e, lo: odds(mid - 0.6 * sd - 0.01), mid: loseOdds(mid), hi: odds(mid + 0.6 * sd + 0.01) };
}

/** How right the fund is, as your CFO sees it. */
export function meritRead(s: Session, c: CampCard): { exec: Exec; x: number; text: string } {
  const e = seat(s, 'cfo');
  const x = clamp(c.ask!.merit + 0.6 * skillOf(e) * noise(s, c, e, 'merit'), 0.02, 0.98);
  return { exec: e, x, text: x >= 0.62 ? 'Mostly right' : x >= 0.42 ? 'Half right' : 'Mostly wrong' };
}

/** What a share is worth without a bid, as your CFO sees it. */
export function worthRead(s: Session, c: CampCard): { exec: Exec } & Span2 {
  const e = seat(s, 'cfo');
  const sd = 0.02 + 0.22 * skillOf(e);
  const mid = Math.max(c.offer!.worth, c.price) * (1 + 0.6 * sd * noise(s, c, e, 'worth'));
  const q = (x: number) => Math.round(4 * x) / 4;
  return { exec: e, lo: q(mid * (1 - sd)), mid, hi: q(mid * (1 + sd)) };
}

/** The group president with most at stake: the unit they want sold, else your biggest. */
export function campPresident(s: Session, c: CampCard): Exec | undefined {
  const biggest = [...heldUnits(s.state)].sort((a, b) => b.quarterlyRevenue - a.quarterlyRevenue)[0]?.id;
  const id = c.ask?.unitId ?? biggest;
  const p = id ? s.team.presidents?.[id] : undefined;
  return p ? { ...asExec(p, p.style === 'grower' ? 'cmo' : p.style === 'operator' ? 'coo' : 'cfo', s.team.pay), track: 'president' } : undefined;
}

type Voice = 'cfo' | 'gc' | 'president';

/** What each answer is worth to one leader: how it is likely to end, how right the fund is, and what they care about. */
function worthTo(s: Session, card: CardState, e: Exec, as: Voice, choice: string): number {
  const c = card.camp!;
  const err = 0.55 * skillOf(e) * noise(s, c, e, choice);
  if (c.side === 'activist') {
    const a = c.ask!;
    const against = c.against + 0.14 * skillOf(e) * noise(s, c, e, 'count');
    const P = (sway: number) => loseOdds(against + PER_POINT * sway);
    const M = 2 * (clamp(a.merit + 0.6 * skillOf(e) * noise(s, c, e, 'merit'), 0, 1) - 0.5);
    const stake = a.style === 'ceo' ? 1.2 : 0.9;
    const own = (own: Partial<Record<string, number>>) => own[choice] ?? 0;
    const lean =
      as === 'gc'
        ? own({ fight: -0.12, settle: 0.06, part: 0.04, attack: -0.12, rally: 0.04, deal: 0.08 })
        : as === 'president'
          ? a.style === 'breakup'
            ? own({ settle: -0.7, part: -0.05, fight: 0.25, deal: -0.5, rally: 0.1 })
            : a.style === 'builder'
              ? own({ settle: 0.25, part: 0.15, fight: -0.1, deal: 0.15 })
              : own({ settle: -0.18, fight: 0.1, attack: 0.08, deal: -0.12 })
          : own(a.style === 'builder' ? { settle: -0.12, part: -0.03 } : { settle: 0.04 * M, part: 0.05 });
    const base = {
      settle: -0.42 + 0.55 * M,
      part: -0.12 + 0.25 * M - (1 - (c.takes ?? 0.5)) * stake * P(SWAY.part),
      fight: -0.12 - stake * P(SWAY.fight) + 0.2 * (1 - P(SWAY.fight)) - 0.12 * M,
      rally: -0.05 - stake * P(SWAY.rally),
      attack: -0.03 - stake * P(M > 0 ? SWAY.attackGood : SWAY.attackWeak),
      deal: (c.takes ?? 1) * (-0.62 + 0.4 * M) + (1 - (c.takes ?? 1)) * (-0.05 - stake * P(0)),
      pass: c.step === 'vote' ? -stake * P(0) : c.step === 'press' ? -0.05 - stake * P(SWAY.silent) : -0.02 - 0.75 * stake * P(SWAY.meet) + (as === 'gc' ? 0.05 : 0),
    }[choice] ?? 0;
    return base + lean + err;
  }
  const o = c.offer!;
  const G = o.price / (Math.max(o.worth, c.price) * (1 + 0.13 * skillOf(e) * noise(s, c, e, 'worth'))) - 1;
  const rival = isRivalBuyer(c.who);
  const own = (own: Partial<Record<string, number>>) => own[choice] ?? 0;
  const lean = as === 'gc' ? own({ negotiate: 0.06, knight: 0.08, accept: -0.02, buyback: -0.06, rally: 0.05 }) : as === 'president' ? own({ accept: rival ? -0.45 : -0.2, knight: rival ? 0.1 : 0.03, rally: 0.1 }) : own({ accept: 0.03, negotiate: 0.05 });
  const base = {
    accept: 2.4 * (G - BID.good + 1),
    negotiate: 0.04 + 1.2 * Math.max(-0.1, G - 0.1),
    knight: 0.02 + 1.1 * Math.max(-0.1, G - 0.1),
    rally: -0.05 - 0.6 * loseOdds(c.against + PER_POINT * SWAY.rally),
    buyback: -0.08 - 0.6 * loseOdds(c.against + PER_POINT * SWAY.buyback),
    pass: c.step === 'vote' ? -0.6 * loseOdds(c.against) : 0.03 - 0.9 * Math.max(0, G - 0.12),
  }[choice] ?? 0;
  return base + lean + 0.5 * err;
}

export interface CampVoice {
  exec: Exec;
  as: Voice;
  pick: string;
  text: string;
}

function pickAs(s: Session, card: CardState, e: Exec, as: Voice, options: string[]): string {
  return [...options, 'pass'].map((o) => ({ o, x: worthTo(s, card, e, as, o) })).sort((a, b) => b.x - a.x)[0]!.o;
}

/** The answer a leader would give, replacing what the ordinary forecast says for them (it can't see a vote). */
export function campPick(s: Session, card: CardState, e: Exec, options: string[]): Pick<ExecRead, 'pick' | 'autoPick'> {
  const as: Voice = e.track === 'president' ? 'president' : e.role === 'gc' ? 'gc' : 'cfo';
  const pick = pickAs(s, card, e, as, options);
  // Nobody sells the company for you.
  const auto = pick === 'accept' ? pickAs(s, card, e, as, options.filter((o) => o !== 'accept')) : pick;
  return { pick, autoPick: auto };
}

/** What each of them says for their pick, in figures. */
export function campLine(s: Session, card: CardState, e: Exec, pick: string): string {
  const c = card.camp!;
  const w = shortNameOf(c.who);
  const as: Voice = e.track === 'president' ? 'president' : e.role === 'gc' ? 'gc' : 'cfo';
  if (c.side === 'bid') return bidLine(s, card, e, as, pick);
  const a = c.ask!;
  const unit = unitShort(a.unitId);
  const v = voteRead(s, c);
  const odds = v.lo === v.hi ? pct(v.lo, 0) : `${Math.round(100 * v.lo)} to ${pct(v.hi, 0)}`;
  const right = {
    buyback: `The stock is cheap, and ${money(a.full)} is money we have.`,
    cost: `${money(a.gain ?? 0)} a year is there to be saved, and we should have found it first.`,
    breakup: `${money(a.full)} for ${unit} is more than it earns us here.`,
    ceo: 'The return is what it is. A seat buys us time to fix it.',
    builder: 'We have been starving research, and it will show in three years.',
  }[a.style];
  const wrong = {
    buyback: `${money(a.full)} would leave us short the day a recession comes.`,
    cost: `Cutting ${money(a.gain ?? 0)} would save money for a year and cost us customers after it.`,
    breakup: `After tax we would keep ${money(a.part)}. ${unit} is worth more to us than that.`,
    ceo: 'They have no plan beyond a new name on the door.',
    builder: `Another ${money(a.gain ?? 0)} a year of research comes straight out of EPS.`,
  }[a.style];
  if (as === 'cfo')
    return (
      {
        settle: `${right} Take the deal while it is on our terms.`,
        part: { buyback: `${money(a.part)} is easy to pay for, and it answers most of their letter.`, cost: `${money(a.gainPart ?? 0)} of cuts is easy to find. The rest would hurt.`, breakup: `An outside review of ${unit} costs little, and may prove us right.`, ceo: 'Tie my pay to the stock too, if it helps. It costs nothing if we perform.', builder: `I can find ${money(a.gainPart ?? 0)} for research. Not ${money(a.gain ?? 0)}.` }[a.style],
        fight: `${wrong} I would say so in public.`,
        rally: 'The big holders have questions about the numbers. I would rather answer them in person.',
        attack: 'Their case has holes. I can show the holders where.',
        deal: `${right} Better two seats than a lost vote.`,
        pass: c.step === 'vote' ? 'Our best argument is a clean quarter. I can give you one.' : c.step === 'press' ? `${wrong} I wouldn’t put anything on the table.` : 'Let them talk. I want to see their numbers before we answer.',
      } as Record<string, string>
    )[pick]!;
  if (as === 'gc')
    return (
      {
        settle: `I put the odds of losing a vote at ${odds}. One seat is cheaper than two.`,
        part: `Give them something and the holders see a reasonable board. Today I’d put a lost vote at ${odds}.`,
        fight: `I count ${odds} odds of losing. We can win this one.`,
        rally: `It is close enough to matter: ${odds} odds of losing. A visit from you moves votes.`,
        attack: 'They have skeletons too. I have the filings.',
        deal: `At ${odds} odds of losing, I would settle tonight.`,
        pass: c.step === 'vote' ? `${odds} odds of losing. Anything more we say can only be quoted back at us.` : c.step === 'press' ? 'An offer now reads as an admission. Let them make their case.' : 'Listening commits us to nothing. Sign nothing yet.',
      } as Record<string, string>
    )[pick]!;
  return (
    {
      settle: a.style === 'builder' ? 'Finally, somebody who reads the lab reports.' : 'My people need this to end. Settle it.',
      part: a.style === 'breakup' ? `Let them review ${unit}. I’m not afraid of the answer.` : a.style === 'builder' ? 'I’ll take any research money I can get.' : 'Give them the easy half and let us get back to customers.',
      fight: a.style === 'breakup' ? `They want to sell my business to pay for their exit. Fight them.` : 'They have never run a plant. Don’t let them near ours.',
      rally: 'Take me along. I can tell holders what we are building.',
      attack: `Everything ${w} has touched is smaller now. Say it.`,
      deal: 'Customers are asking who will own us. End it.',
      pass: c.step === 'vote' ? 'We’ll make the quarter. That is the best answer.' : 'Keep them talking and keep them out of my plants.',
    } as Record<string, string>
  )[pick]!;
}

function bidLine(s: Session, card: CardState, e: Exec, as: Voice, pick: string): string {
  const c = card.camp!;
  const o = c.offer!;
  const w = shortNameOf(c.who);
  const v = worthRead(s, c);
  const worth = v.lo === v.hi ? dollars(v.lo) : `${dollars(v.lo)} to ${dollars(v.hi)}`;
  const rival = isRivalBuyer(c.who);
  const G = o.price / v.mid - 1;
  const cfo: Record<string, string> = {
    accept: `I value us at ${worth} a share. ${dollars(o.price)} is a price we may not see again for years.`,
    negotiate: `I value us at ${worth}. ${dollars(o.price)} is an opening bid, and they know it.`,
    knight: 'If we are for sale at this price, let somebody else say so too.',
    rally: 'The holders can do the arithmetic. Let me help them with ours.',
    buyback: 'Give them some of the money now, and fewer will need the rest.',
    pass: c.step === 'vote' ? 'A good quarter argues for us better than I can.' : G > 0.1 ? `It isn’t a bad price. But I value us at ${worth}, and that is growing.` : `I value us at ${worth}. This is low.`,
  };
  const gc: Record<string, string> = {
    accept: 'If you mean to sell, sell now. A fair price turned down ends up in court.',
    negotiate: 'We have to be seen to ask for more. No holder can fault that.',
    knight: 'Talking to other buyers protects you, whatever you decide.',
    rally: `${Math.round(100 * voteRead(s, c).lo)} to ${pct(voteRead(s, c).hi, 0)} odds they sell. Go and see the big ones.`,
    buyback: 'It is legal, and it works. They will call it desperate.',
    pass: c.step === 'vote' ? 'Say no more. The offer document will be read line by line.' : 'You can say no. Write down why, and mean it.',
  };
  const president: Record<string, string> = {
    accept: 'My people would be fine with new owners. I would take it.',
    negotiate: 'If they want us, they can pay for us.',
    knight: rival ? `Anyone but ${w}. They would close half my plants.` : 'Find somebody who will keep the plants open.',
    rally: 'Take me along. I can tell holders what they would be selling.',
    buyback: 'Whatever keeps us independent.',
    pass: rival ? `${w} would fold us into its own plants within a year. Say no.` : `${w} would load us with debt and cut my research. Say no.`,
  };
  return ({ cfo, gc, president }[as] as Record<string, string>)[pick]!;
}

// ------------------------------------------------------------------ what each answer means for you

export interface Meaning {
  label: string;
  value: string;
  tone?: 'gain' | 'loss';
}

const pts = (x: number) => `${x > 0 ? '+' : '−'}${Math.abs(x)}`;

/** What an answer means for you and your job, beyond the business. */
export function campMeans(s: Session, card: CardState, choice: string): Meaning[] {
  const c = card.camp!;
  const out: Meaning[] = [];
  const conf = (x: number, why = '') => out.push({ label: 'Board confidence', value: `${pts(x)}${why}`, tone: x > 0 ? 'gain' : 'loss' });
  if (c.side === 'activist') {
    const a = c.ask!;
    const ceo = a.style === 'ceo';
    const promise = (full: boolean) => out.push({ label: 'You promise', value: pledgeFor(s, c, full, s.quarter).text });
    const odds = (sway: number) => {
      const v = voteRead(s, c, sway);
      out.push({ label: 'Odds you lose', value: v.lo === v.hi ? `About ${pct(v.lo, 0)}` : `${Math.round(100 * v.lo)} to ${pct(v.hi, 0)}` });
    };
    if (choice === 'settle') {
      out.push({ label: 'They get', value: 'One board seat for two years' });
      conf(BOARD.settle);
      promise(true);
    } else if (choice === 'part') {
      const t = clamp(c.takes! + 0.25 * skillOf(seat(s, 'gc')) * noise(s, c, seat(s, 'gc'), 'takes'), 0.05, 0.95);
      out.push({ label: 'Odds they take it', value: `About ${pct(Math.round(10 * t) / 10, 0)}` });
      conf(BOARD.part, ' if they do');
      promise(false);
    } else if (choice === 'fight' || (choice === 'pass' && (c.step === 'press' || (a.style === 'breakup' && s.quarter % 4 === 2)))) {
      out.push({ label: 'Next quarter', value: 'The holders vote' });
      if (choice === 'fight') conf(BOARD.fight);
      odds(choice === 'fight' ? SWAY.fight : SWAY.silent);
    } else if (choice === 'deal') {
      if (c.broke) out.push({ label: 'Odds they take it', value: `About ${pct(c.takes ?? 1, 0)}` });
      out.push({ label: 'They get', value: 'Two board seats for two years' });
      conf(BOARD.lateDeal, c.broke ? ' if they do' : '');
      if (c.broke) {
        out.push({ label: 'If they refuse', value: 'The holders vote this quarter' });
        odds(0);
      }
    } else if (c.step === 'vote') {
      if (choice === 'attack') out.push({ label: 'Odds you lose', value: 'Lower if their case is weak, higher if it isn’t' });
      else odds(choice === 'rally' ? SWAY.rally : 0);
      out.push({ label: 'If you win', value: `Confidence ${pts(BOARD.won)}, and they leave`, tone: 'gain' });
      out.push({ label: 'If you lose', value: `Confidence ${pts(ceo ? BOARD.lostCeo : BOARD.lost)}, ${ceo ? 'three' : 'two'} seats. Under ${ceo ? BOARD.fireCeo : BOARD.fire} after that, you are fired`, tone: 'loss' });
    } else out.push({ label: 'Next quarter', value: 'They want an answer' });
    return out;
  }
  const o = c.offer!;
  const vote = (sway: number) => {
    const v = voteRead(s, c, sway);
    out.push({ label: 'Odds they sell', value: v.lo === v.hi ? `About ${pct(v.lo, 0)}` : `${Math.round(100 * v.lo)} to ${pct(v.hi, 0)}` });
    out.push({ label: 'If they stay', value: `Confidence ${pts(BOARD.heldOff)}`, tone: 'gain' });
    out.push({ label: 'If they sell', value: `Your job ends, with ${money(salePay(s, o.price, s.state.street.price, false))}`, tone: 'loss' });
  };
  if (choice === 'accept') {
    out.push({ label: 'Your payout', value: money(salePay(s, o.price, s.state.street.price, true)) });
    out.push({ label: 'Your job', value: 'Ends this quarter. Rivals may call' });
  } else if (choice === 'negotiate') {
    out.push({ label: 'They raise it', value: `About ${pct(1 - BID.walk, 0)} of the time` }, { label: 'They walk away', value: 'Otherwise. If the price was good, it is held against you' });
  } else if (choice === 'knight') {
    out.push({ label: 'Another buyer', value: 'A little under even odds, for a little more' }, { label: 'If nobody comes', value: `${shortNameOf(c.who)} usually waits` });
  } else if (c.step === 'vote') vote(choice === 'rally' ? SWAY.rally : choice === 'buyback' ? SWAY.buyback : 0);
  else {
    const v = worthRead(s, c);
    const good = o.price > BID.good * v.mid;
    out.push({ label: 'Board confidence', value: good ? `${pts(BOARD.refusedGood)} now` : `${pts(BOARD.refusedLow)}, if they agree it is low`, tone: good ? 'loss' : 'gain' });
    out.push({ label: 'A year from now', value: good ? `Under ${dollars(o.price)} with dividends, confidence ${pts(BOARD.lagged)}. Over it, ${pts(BOARD.vindicated)}` : 'Holders forget a low bid' });
    if (good && !o.friend) out.push({ label: 'They may', value: 'Go straight to your holders', tone: 'loss' });
  }
  return out;
}
