import { describe, expect, it } from 'vitest';
import { PRICE_IN_LINE, applyCardQuarter, cardView, openingRd, raiseLoss, raiseVolumeLoss } from '../game/cards';
import { CONSEQUENCES, SITUATION_DEFS } from '../game/consequences';
import { midSentence } from '../game/format';
import { cardRead, metricText } from '../game/forecasts';
import { newFx, type Note } from '../game/fx';
import { choiceNews, newsTitle, returnNews } from '../game/newsnames';
import { NO_AUTH } from '../game/authorization';
import { closeQuarter, forecast, newSession, resolveCards, startNextQuarter, type CardState } from '../game/session';

// The dividend held and buybacks already authorized: both are news of their own.
const APPROVED = { ...NO_AUTH, size: 5000 };
const opening = newSession(7);
const s = { ...opening, auth: APPROVED, capital: { ...opening.capital, dividend: 0 } };
const fresh = () => newFx(s, resolveCards(s).decisions, { ...s.policy });
const moved = (fx: ReturnType<typeof fresh>) => (fx.d.extras?.sentiment ?? 0) !== 0;
/** Reads inside a sentence: starts in lower case, quotes nothing, asks nothing. */
const fits = (name: string | undefined, what: string) => {
  expect(name, what).toMatch(/^[a-z][^?“”]+$/);
  expect(newsTitle(name!)).toMatch(/^[A-Z]/);
};

describe('news that moves the stock has a plain name', () => {
  it('for every choice on every situation card', () => {
    let n = 0;
    for (const kind of Object.keys(SITUATION_DEFS)) {
      const card = { id: 'x', kind, unitId: 'industrial', rivalId: s.rivals[0]!.id, amount: 100, data: 0.2, choice: null } as unknown as CardState;
      for (const choice of ['pass', ...cardView(s, card).options.map((o) => o.id)]) {
        const fx = fresh();
        applyCardQuarter(fx, { ...card, choice });
        if (!moved(fx)) continue;
        n++;
        fits(choiceNews({ ...card, choice }), `${kind}: ${choice}`);
      }
    }
    expect(n).toBeGreaterThan(5);
  });

  it('for everything that comes back', () => {
    let n = 0;
    for (const [kind, def] of Object.entries(CONSEQUENCES))
      for (const fired of [true, false])
        for (const tone of ['good', 'bad'] as const) {
          const note: Note = { kind, quarter: 0, text: '', tone, fired, unitId: 'industrial', rivalId: s.rivals[0]!.id, data: 0.02, cause: { quarter: 0, title: '', choice: '' } };
          const fx = fresh();
          def.apply?.(fx, note);
          if (!moved(fx)) continue;
          n++;
          fits(returnNews(note), `${kind}: ${fired}`);
        }
    expect(n).toBeGreaterThan(10);
  });

  it('is what the quarter logs', () => {
    const card = { ...s.cards[0]!, kind: 'takeoverRumor', choice: 'engage' } as CardState;
    expect(closeQuarter({ ...s, cards: [card] }).history.at(-1)!.newsName).toBe('the opening of buyout talks');
  });
});

describe('card numbers', () => {
  it('a raise shows one total for the volume it costs', () => {
    expect(raiseVolumeLoss(0, 0.02)).toBeCloseTo(0.032);
    expect(raiseVolumeLoss(0.03, 0.02) - raiseVolumeLoss(0, 0.02)).toBeCloseTo(raiseLoss(0.03, PRICE_IN_LINE));
    const card = { id: 'p', kind: 'pricing', unitId: 'industrial', choice: null } as CardState;
    for (const o of cardView({ ...s, state: { ...s.state, regime: 'expansion' } }, card).options) expect(o.note).toMatch(/Costs about \d+% of the unit’s volume in all/);
  });

  it('the leverage if you pass is the forecast with the card passed', () => {
    const c = s.cards[0]!;
    const read = cardRead(s, c.id);
    const pass = forecast(s, s.cards.map((x) => ({ ...x, choice: x.id === c.id ? 'pass' : null })));
    for (const o of Object.values(read.lead.options)) expect(o.leveragePass).toBe(pass.leverageAfter);
  });

  it('lower case inside a sentence leaves EPS and R&D alone', () => {
    expect(midSentence('Adjusted EPS')).toBe('adjusted EPS');
    expect(midSentence('R&D pipeline value')).toBe('R&D pipeline value');
    expect(midSentence('Digital / IT modernization')).toBe('digital / IT modernization');
  });

  it('the new CEO’s briefing is true: R&D is above the range and nothing is running', () => {
    expect(openingRd(s).total).toBeGreaterThan(0.045);
    expect(s.initiatives).toHaveLength(0);
  });
});

describe('forecast track record', () => {
  it('is judged on the figures shown', () => {
    let edge = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let g = newSession(seed);
      for (let q = 0; q < 8; q++) {
        g = closeQuarter(g);
        for (const f of g.history.at(-1)!.forecasts ?? []) {
          const [lo, hi, a] = [f.lo, f.hi, f.actual].map((x) => metricText(f.metric, x));
          if (a === lo || a === hi) expect(f.hit).toBe(true);
          if ((a === lo || a === hi) && (f.actual < f.lo || f.actual > f.hi)) edge++;
        }
        g = startNextQuarter(g);
      }
    }
    expect(edge).toBeGreaterThan(0);
  });
});
