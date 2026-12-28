import { useState } from 'react';
import type { Session } from '../../../game/session';
import { RATING_KEYS, RATING_LABEL, TRAITS, shownRating, type RatingKey, type Trait } from '../../../game/execs';
import { candorRecord, ratingEffect, type Leader } from '../../../game/leaders';

/** The four ratings as you can see them, each with what it does. Tap one for the whole story. */
export function Ratings({ s, e, at = s.quarter }: { s: Session; e: Leader; at?: number }) {
  const [open, setOpen] = useState<RatingKey | null>(null);
  const seen = { quarter: at };
  return (
    <div className="ratings">
      {RATING_KEYS.map((k) => {
        const r = shownRating(seen, e, k);
        const [lo, hi] = [Math.round(r.lo), Math.round(r.hi)];
        const fx = ratingEffect(seen, e, k);
        const on = open === k;
        return (
            <button className="rating" key={k} aria-expanded={on} onClick={() => setOpen(on ? null : k)} data-testid="rating" data-rating={k}>
              <span className="rating-lbl">{RATING_LABEL[k]}</span>
              <span className="rating-track" aria-hidden="true">
                <span className="rating-fill" style={{ left: `${lo}%`, width: `${Math.max(2, hi - lo)}%` }} />
              </span>
              <span className="rating-num">{lo === hi ? lo : `${lo}–${hi}`}</span>
              <span className={`rating-does ${fx.tone}`}>{fx.short}</span>
            </button>
        );
      })}
      {open ? <p className="tap-note" data-testid="rating-note"><strong>{RATING_LABEL[open]}.</strong> {ratingEffect(seen, e, open).long}</p> : null}
    </div>
  );
}

/** Trait chips. Tap one to see what it does. */
export function TraitChips({ traits }: { traits: Trait[] }) {
  const [open, setOpen] = useState<Trait | null>(null);
  if (!traits.length) return null;
  return (
    <div>
      <div className="traits">
        {traits.map((t) => (
          <button className="trait-btn" key={t} aria-expanded={open === t} onClick={() => setOpen(open === t ? null : t)} data-testid="trait">
            <span className={`trait ${t}`}>{TRAITS[t].label}</span>
          </button>
        ))}
      </div>
      {open ? <p className="tap-note" data-testid="trait-note"><strong>{TRAITS[open].label}.</strong> {TRAITS[open].blurb}</p> : null}
    </div>
  );
}

/** What their record says about whether they tell you things. */
export function Candor({ s, e }: { s: Session; e: Leader }) {
  const { told, hid } = candorRecord(s, e.id);
  if (!told && !hid) return null;
  const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
  return (
    <div className="small" data-testid="candor">
      {hid ? <span className="loss">Kept trouble from you {times(hid)}.</span> : null}
      {hid && told ? ' ' : null}
      {told ? <span className="gain">Brought you bad news early {times(told)}.</span> : null}
    </div>
  );
}
