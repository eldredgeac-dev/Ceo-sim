/**
 * Plain names for the news that moves the stock, for "What moved the stock": what was done or what
 * happened, as a noun phrase that fits inside a sentence. Every choice and every returning consequence
 * that moves sentiment needs one (tests/newsnames.test.ts checks).
 */
import { unitShort } from './events';
import type { Note } from './fx';
import type { CardState } from './session';

type Name = string | ((unit: string) => string);

/** By card, then by choice. */
const CHOICE: Record<string, Record<string, Name>> = {
  dividend: { 'd0.3': 'the dividend cut', 'd0.5': 'the new dividend', 'd0.6': 'the dividend raise' },
  takeoverRumor: { defend: 'the new takeover defenses', engage: 'the opening of buyout talks', pass: 'the takeover rumor' },
  qualityDefect: { recall: (u) => `the ${u} recall` },
  regulation: { comply: 'the early start on the solvent rules' },
  esgPush: { commit: 'the new climate commitments', report: 'the new climate disclosure', pass: 'the refusal of a climate plan' },
  investorDay: { bold: 'the bold margin target', modest: 'the modest margin target', pass: 'the lack of a margin target' },
  greenLine: { pilot: 'the bio-based pilot' },
  activist: { engage: 'the talks with the activist', buyback: 'the buyback the activist wanted', pass: 'the fight with the activist' },
  shortReport: { sue: 'the lawsuit against the short seller', pass: 'the unanswered short-seller report' },
  creditWatch: { dividend: 'the dividend cut', pass: 'the ignored credit warning' },
  viralReviews: { pr: 'the PR campaign' },
  controlWeakness: { pass: 'the disclosed accounting weakness' },
  promiseMissed: { own: 'the admitted margin miss', pass: 'the unexplained margin miss' },
};

/** Consequences that come back: when they fired, and when they did not. */
const RETURN: Record<string, { fired?: Name; not?: Name }> = {
  forcedRecall: { fired: (u) => `the forced ${u} recall` },
  rumorFades: { fired: 'the fading buyout rumor' },
  talksCollapse: { fired: 'the collapse of the buyout talks', not: 'the stalled buyout talks' },
  esgDelivers: { fired: 'holders’ support for the climate plan' },
  promiseDue: { fired: 'the margin target you hit' },
  goodwillTest: { fired: (u) => `the write-off of the ${u} deal` },
  priceTest: { fired: (u) => `the write-off of the ${u} deal` },
  safetyRegulator: { fired: (u) => `the ${u} safety fine` },
  greenDemand: { fired: 'demand for the bio-based line' },
  taxRuling: { fired: 'the lost tax case' },
  activistReturns: { fired: 'the return of the activist' },
  cyberRepeat: { fired: 'the second ransomware attack' },
  regFine: { fired: 'the solvent rule fines' },
  materialWeakness: { fired: 'the accounting weakness the auditors reported' },
};

const text = (n: Name | undefined, unitId?: string) => (typeof n === 'function' ? n(unitShort(unitId)) : n);

export const choiceNews = (c: Pick<CardState, 'kind' | 'choice' | 'unitId'>): string | undefined => text(CHOICE[c.kind]?.[c.choice ?? 'pass'], c.unitId);

export function returnNews(n: Pick<Note, 'kind' | 'fired' | 'tone' | 'unitId'>): string | undefined {
  const named = RETURN[n.kind];
  if (named) return text(n.fired ? named.fired : (named.not ?? named.fired), n.unitId);
  if (n.kind.startsWith('promise')) return n.tone === 'good' ? 'the promise you kept' : 'the promise you broke';
  if (n.kind.startsWith('spin')) return 'the spin the Street caught';
  return undefined;
}

/** A card choice that moved credibility, as a list names it: "The forced recall", or the card and the answer. */
export const choiceTrust = (c: Pick<CardState, 'kind' | 'choice' | 'unitId'>, title: string, label: string): string => {
  const known = choiceNews(c);
  return known ? newsTitle(known) : `${title.replace(/\?$/, '')}: ${label}`;
};

/** News that reached you from outside: a bid rumor you didn't answer. Everything else followed from a choice. */
export const choiceNewsIsYours = (c: Pick<CardState, 'kind' | 'choice'>) => !(c.kind === 'takeoverRumor' && (c.choice ?? 'pass') === 'pass');
export const returnNewsIsYours = (n: Pick<Note, 'kind'>) => n.kind !== 'rumorFades';

/** The same name as a label in a list: "Takeover rumor". */
export const newsTitle = (name: string) => name.replace(/^the /, '').replace(/^./, (c) => c.toUpperCase());
