/**
 * People situations that react to the workforce (M3): they are dealt when morale, attrition, pay,
 * underwater grants, IT systems or controls give them a reason, so a run-down organization sees
 * more of them and a happy one sees the good ones.
 */
import type { ConsequenceDef } from './consequences';
import { amt, late, opt, setUnitAndRival, unitName, unitShort, view, type EventDef } from './events';
import { add, later, morale, people, shock, talent, type Fx } from './fx';
import { money, pct } from './format';
import type { CardState, Session } from './session';
import { DIVISIONS, MARKET_RAISE, divisionMorale, equityPosition, refreshValue, type DivId } from './workforce';

const wf = (s: Session) => s.workforce;
const lastPeople = (s: Session) => s.people.at(-1);
/** The division with the highest attrition last quarter (sales, R&D, ops or IT: the ones that hurt). */
function worstDivision(s: Session): DivId {
  const ids: DivId[] = ['sales', 'rnd', 'ops', 'it', 'support'];
  return ids.reduce((a, b) => (wf(s).divisions[b].attrition / DIVISIONS.find((d) => d.id === b)!.attrition > wf(s).divisions[a].attrition / DIVISIONS.find((d) => d.id === a)!.attrition ? b : a));
}
const divIndex = (id: DivId) => DIVISIONS.findIndex((d) => d.id === id);
const divAt = (c: CardState) => DIVISIONS[Math.floor(Math.abs(c.data ?? 0)) % DIVISIONS.length]!;
const divOf = (c: CardState): DivId => divAt(c).id;
const divName = (c: CardState) => divAt(c).name;
const divShort = (c: CardState) => divAt(c).short;

export const PEOPLE_EVENTS: Record<string, EventDef> = {
  attritionWave: {
    group: 'event',
    category: 'people',
    weight: (s) => {
      const p = lastPeople(s);
      if (!p) return 0;
      return Math.max(0, 45 * (p.attrition - 0.17)) + Math.max(0, 0.15 * (50 - p.morale));
    },
    setup: (s, c) => {
      c.data = divIndex(worstDivision(s));
    },
    view: (s, c) => {
      const d = wf(s).divisions[divOf(c)];
      return view({
        title: `${divShort(c)} resignations double`,
        subtitle: `${pct(d.attrition)} a year are leaving.`,
        headline: `People are leaving ${divName(c)} twice as fast as last year`,
        body: `Exit interviews name pay and workload; the best people go first, because they have offers. Every leaver costs recruiting time and money, and the replacements take a year to get as good. Morale in the division is ${Math.round(divisionMorale(wf(s), divOf(c)))}.`,
        question: 'How to respond',
        options: [
          opt('retention', 'Retention pay', `Pay retention bonuses in ${divShort(c)}`, `${money(amt(s, 20))} now. Stops the bleeding for a year.`),
          opt('raise', 'Raise pay', 'Raise pay 1% across the company', 'Costs about 1% of payroll every year. Morale and retention up everywhere.'),
        ],
        pass: ['Ride it out', `${divShort(c)} attrition left to run`],
        voices: [
          ['chro', 'We are training people for our rivals. The ones leaving are the ones we can least afford to lose.'],
          ['cfo', 'A retention bonus is a one-off. A raise is forever.'],
        ],
      });
    },
    apply: (fx, c, choice) => {
      const d = divOf(c);
      if (choice === 'retention') {
        add(fx, 'opex', amt(fx.s, 20));
        morale(fx, 10, d);
        talent(fx, d, 0.01);
      } else if (choice === 'raise') {
        people(fx, 'pay', 0.01);
        morale(fx, 2);
      } else {
        talent(fx, d, -0.03);
        morale(fx, -4, d);
      }
    },
  },

  viralReviews: {
    group: 'event',
    category: 'people',
    weight: (s) => Math.max(0, 0.15 * (48 - wf(s).morale)),
    view: (s) =>
      view({
        title: 'Employee reviews go viral',
        subtitle: 'A post about your plants has 2 million views.',
        headline: 'An ex-employee’s post about working here goes viral',
        body: `It describes mandatory overtime, broken promises and managers who don’t listen. Recruiters say candidates are asking about it. Morale is ${Math.round(wf(s).morale)} of 100.`,
        question: 'How to respond',
        options: [
          opt('townhall', 'Town halls', 'Hold town halls and fund the fixes', `${money(amt(s, 12))}. You hear the complaints in person; morale recovers.`),
          opt('pr', 'PR push', 'Answer it with a PR campaign', `${money(amt(s, 4))}. Outside it helps; inside, people roll their eyes.`),
        ],
        pass: ['Ignore it', 'The post left unanswered'],
        voices: [
          ['chro', 'Half of what it says is true. People are waiting to see if we admit it.'],
          ['cco', 'Customers read this too. I’d rather we answer it.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'townhall') {
        add(fx, 'opex', amt(fx.s, 12));
        morale(fx, 6);
      } else if (choice === 'pr') {
        add(fx, 'opex', amt(fx.s, 4));
        morale(fx, -1);
        add(fx, 'sentiment', 0.003);
      } else {
        morale(fx, -3);
        for (const d of ['sales', 'rnd', 'it'] as DivId[]) talent(fx, d, -0.01);
      }
    },
  },

  unionDrive: {
    group: 'event',
    category: 'people',
    weight: (s) => Math.max(0, 0.15 * (48 - divisionMorale(wf(s), 'ops'))),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: `Organizers at ${unitShort(c.unitId)}`,
        subtitle: 'A non-union plant is collecting cards.',
        headline: `A union drive starts at a ${unitName(c.unitId)} plant`,
        body: `Plant morale is ${Math.round(divisionMorale(wf(s), 'ops'))}. Organizers say they have cards from more than half the floor. A union isn’t a disaster, but the first contract sets the cost base for years, and a fight leaves scars either way.`,
        question: 'Your stance',
        options: [
          opt('listen', 'Fix it first', 'Raise plant pay and fix the shifts', 'About 0.3% more payroll a year. Takes the air out of the drive.'),
          opt('fight', 'Fight it', 'Hire consultants to fight the drive', `${money(amt(s, 8))}. Often works; plant morale takes a hit.`),
        ],
        pass: ['Stay neutral', 'Neutral on the union drive'],
        voices: [
          ['chro', 'People don’t organize over pay alone. They organize when they stop believing us.'],
          ['coo', 'A contract with bad work rules costs more than the raise.'],
        ],
      }),
    apply: (fx, c, choice) => {
      if (choice === 'listen') {
        people(fx, 'pay', 0.003);
        morale(fx, 10, 'ops');
      } else if (choice === 'fight') {
        add(fx, 'opex', amt(fx.s, 8));
        morale(fx, -8, 'ops');
        later(fx, 'strike', 3, 0.15, { unitId: c.unitId, rivalId: c.rivalId });
      } else {
        morale(fx, 2, 'ops');
        later(fx, 'strike', 3, 0.35, { unitId: c.unitId, rivalId: c.rivalId });
      }
    },
  },

  topWorkplace: {
    group: 'event',
    category: 'people',
    weight: (s) => Math.max(0, 0.15 * (wf(s).morale - 74)),
    view: (s) =>
      view({
        title: 'Named a top workplace',
        subtitle: 'Your morale is the best in the sector.',
        headline: 'A national survey names you a top place to work',
        body: `Morale is ${Math.round(wf(s).morale)} of 100. Applications are up and engineers at rivals are returning your recruiters’ calls. A good moment to hire the people you usually can’t get.`,
        question: 'How to use it',
        options: [
          opt('recruit', 'Recruit', 'Run a hiring push for top engineers and sellers', `${money(amt(s, 10))}. Talent in R&D and sales goes up.`),
          opt('celebrate', 'Celebrate', 'Thank everyone with a day off and a party', `${money(amt(s, 4))}. Morale up a little more.`),
        ],
        pass: ['Note it', 'The award noted'],
        voices: [
          ['chro', 'This is when the good people say yes. It won’t last forever.'],
          ['cto', 'There are three engineers at Ostrander I’ve wanted for years.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'recruit') {
        add(fx, 'opex', amt(fx.s, 10));
        talent(fx, 'rnd', 0.03);
        talent(fx, 'sales', 0.02);
      } else if (choice === 'celebrate') {
        add(fx, 'opex', amt(fx.s, 4));
        morale(fx, 3);
      }
    },
  },

  underwaterGrants: {
    group: 'event',
    category: 'people',
    weight: (s) => {
      if (s.quarter < 2 || s.quarter % 4 === 0) return 0;
      const u = equityPosition(wf(s), s.state, s.quarter).underwater;
      return Math.max(0, 6 * (u - 0.6));
    },
    view: (s) => {
      const e = equityPosition(wf(s), s.state, s.quarter);
      const v = refreshValue(wf(s), s.state, s.quarter);
      const shares = (v / s.state.street.price) * 1.75;
      return view({
        title: 'Engineers’ grants are underwater',
        subtitle: `${Math.round(e.underwater * 100)}% of unvested equity is below its grant price.`,
        headline: 'Your equity grants have stopped holding people',
        body: `The stock is below where most grants were made, so the options in them are worth little and recruiters know it. Ostrander is offering new grants at today’s price. A refresh restores what the grants were meant to hold, at the cost of more stock comp and more shares.`,
        question: 'How to respond',
        options: [
          opt('refresh', 'Refresh', 'Make an off-cycle refresh grant', `${money(v)} of grants (${pct(shares / s.state.sharesOutstanding, 1)} dilution), expensed over three years.`),
          opt('cash', 'Cash', 'Pay cash retention in R&D and IT', `${money(amt(s, 18))} now. No dilution; it holds people for a year.`),
        ],
        pass: ['Wait it out', 'Underwater grants left alone'],
        voices: [
          ['cto', 'My best engineers are interviewing. Their grants are worth less than a signing bonus.'],
          ['cfo', 'A refresh rewards people for the stock going down. Holders will notice the dilution.'],
        ],
      });
    },
    apply: (fx, _c, choice) => {
      if (choice === 'refresh') {
        people(fx, 'grant', refreshValue(fx.s.workforce, fx.s.state, fx.s.quarter));
        morale(fx, 4, 'rnd');
        morale(fx, 3, 'it');
      } else if (choice === 'cash') {
        add(fx, 'opex', amt(fx.s, 18));
        morale(fx, 5, 'rnd');
        talent(fx, 'rnd', 0.01);
      } else {
        morale(fx, -6, 'rnd');
        talent(fx, 'rnd', -0.02);
      }
    },
  },

  wageWar: {
    group: 'event',
    category: 'people',
    weight: (s) => (late(s) || s.state.regime === 'expansion' ? Math.max(0, 40 * (0.985 - wf(s).payIndex)) : 0),
    view: (s) =>
      view({
        title: 'Plant wages are rising',
        subtitle: 'A new warehouse nearby pays 8% more.',
        headline: 'A labor shortage bids up plant wages',
        body: `Two distribution centers opened near your biggest plants and are hiring operators at 8% over your rate. The market raise this year is ${pct(MARKET_RAISE[s.state.regime], 1)}; your pay is ${Math.round((wf(s).payIndex - 1) * 1000) / 10}% ${wf(s).payIndex >= 1 ? 'above' : 'below'} market.`,
        question: 'How to respond',
        options: [
          opt('match', 'Raise wages', 'Raise plant wages 4%', 'About 1.5% more payroll for good. Keeps experienced operators.'),
          opt('bonus', 'Stay bonus', 'Pay a one-off stay bonus', `${money(amt(s, 12))} now. Buys a year.`),
        ],
        pass: ['Hold rates', 'Plant wages held'],
        voices: [
          ['coo', 'Experienced operators run the lines at 95% yield. New ones run them at 85%.'],
          ['cfo', 'Wages don’t come down when the shortage ends.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'match') {
        people(fx, 'pay', 0.015);
        morale(fx, 6, 'ops');
      } else if (choice === 'bonus') {
        add(fx, 'opex', amt(fx.s, 12));
        morale(fx, 4, 'ops');
      } else {
        morale(fx, -5, 'ops');
        talent(fx, 'ops', -0.025);
      }
    },
  },

  itOutage: {
    group: 'event',
    category: 'supply',
    weight: (s) => Math.max(0, 15 * (0.93 - wf(s).systems)),
    view: (s) =>
      view({
        title: 'The ERP system goes down',
        subtitle: 'Orders and shipping are on paper.',
        headline: 'An outage takes down ordering and shipping for a week',
        body: `The system is ${Math.round((1 - wf(s).systems) * 100)}% past where it should be: patches were skipped and the people who knew it left. Shipments are slipping while the team rebuilds it.`,
        question: 'What to do',
        options: [
          opt('contractors', 'Contractors', 'Bring in contractors to fix it properly', `${money(amt(s, 20))}. Restores the systems; shipments slip a little.`),
          opt('patch', 'Patch it', 'Patch it and keep going', 'Cheap. Shipments slip more, and it will happen again.'),
        ],
        pass: ['Let IT handle it', 'IT left to handle the outage'],
        voices: [
          ['coo', 'Every day on paper is a day of late shipments.'],
          ['cfo', 'This is the IT budget we cut, coming back with interest.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      const all = (x: number) => {
        for (const u of fx.s.state.units) shock(fx, u.id, 'tempVolume', x);
      };
      if (choice === 'contractors') {
        add(fx, 'opex', amt(fx.s, 20));
        people(fx, 'systems', 0.08);
        all(0.005);
      } else if (choice === 'patch') {
        all(0.012);
        people(fx, 'systems', 0.02);
      } else all(0.018);
    },
  },

  controlWeakness: {
    group: 'event',
    category: 'legal',
    weight: (s) => Math.max(0, 15 * (0.92 - wf(s).controls)),
    view: (s) =>
      view({
        title: 'Auditors flag a weakness',
        subtitle: 'Revenue cut-off and reconciliations.',
        headline: 'The auditors find a weakness in your controls',
        body: `Finance is short-staffed and reconciliations are late. The auditors want it fixed before year-end, or they will report a material weakness, which the Street reads as “the numbers might be wrong.”`,
        question: 'How to respond',
        options: [
          opt('remediate', 'Remediate', 'Hire and fix it now', `${money(amt(s, 15))}. Controls restored. The Street hardly notices.`),
          opt('contest', 'Push back', 'Argue it isn’t material', 'Free now. About an even chance it ends up in the 10-K anyway.'),
        ],
        pass: ['Accept the finding', 'Material weakness disclosed'],
        voices: [
          ['cfo', 'We cut finance too far. I can fix it with twelve people and a quarter.'],
          ['gc', 'A disclosed weakness invites the SEC to look at everything else.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'remediate') {
        add(fx, 'opex', amt(fx.s, 15));
        people(fx, 'controls', 0.12);
      } else if (choice === 'contest') later(fx, 'materialWeakness', 2, 0.5);
      else {
        add(fx, 'credibility', -0.05);
        add(fx, 'sentiment', -0.02);
        people(fx, 'controls', 0.05);
      }
    },
  },
};

export const PEOPLE_CONSEQUENCES: Record<string, ConsequenceDef> = {
  materialWeakness: {
    resolve: (_s, _p, f) =>
      f ? { text: 'The auditors reported a material weakness after all. The Street wonders what else is wrong.', tone: 'bad', fired: true } : { text: 'The auditors accepted your argument. No weakness reported.', tone: 'good', fired: false },
    apply: (fx: Fx, n) => {
      if (!n.fired) return;
      add(fx, 'credibility', -0.08);
      add(fx, 'sentiment', -0.035);
      people(fx, 'controls', 0.05);
    },
  },
};
