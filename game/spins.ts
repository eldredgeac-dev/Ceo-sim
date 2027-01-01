/**
 * Spin-offs and the share price (design doc §8). Stock handed to holders in a spin-off comes out of your price the same day, but
 * nobody lost it: they hold it under another name. So anything that compares today's price with an older one puts the
 * older one on today's footing first, as real price charts do.
 */
import type { QuarterRecord } from '../engine/types';
import type { Session } from './session';

/** What was left of the price once the spun-off stock had gone out: 1 in a quarter without a spin-off. */
export const spunShare = (r: Pick<QuarterRecord, 'price' | 'spinValue'>): number => (r.spinValue ? r.price / (r.price + r.spinValue) : 1);

/** What turns a price from the end of quarter `q` (−1: the day you started) into one that compares with today's. */
export const spunSince = (s: Pick<Session, 'records'>, q: number): number => s.records.slice(q + 1).reduce((a, r) => a * spunShare(r), 1);

/** The quarter's move for someone who kept the spun-off stock. The same as the price's without a spin-off. */
export const heldReturn = (r: Pick<QuarterRecord, 'price' | 'spinValue' | 'priceReturn'>): number => (1 + r.priceReturn) / spunShare(r) - 1;
