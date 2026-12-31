/**
 * People situations that react to the workforce (M3): they are dealt when morale, attrition, pay,
 * underwater grants or a lean, cut-back company give them a reason, so a run-down organization sees
 * more of them and a happy one sees the good ones.
 */
import { BREWING, LEFT_ALONE, troubleOf, WATCH, costText, fixCost, warningText } from './surprises';
import type { ConsequenceDef } from './consequences';
import { amt, late, opt, rivalName, setUnitAndRival, unitName, unitShort, view, type EventDef } from './events';
import { add, later, morale, people, shock, talent, type Fx } from './fx';
import { an, midSentence, money, salary, pct } from './format';
import { ROLE_INFO, UNHAPPY } from './execs';
import { shownOvr, shownPotential } from './execs';
import { gradeOf } from './skills';
import { MATCH_RAISE, MATCH_YEARS, disruption, leaves, setUpRaid, targetNow } from './raids';
import { rivalSpec } from './rivals';
import type { PersonId } from './people';
import type { Session } from './session';
import { MARKET_RAISE, equityPosition, refreshValue, strain } from './workforce';

const wf = (s: Session) => s.workforce;
const lastPeople = (s: Session) => s.people.at(-1);
export const PEOPLE_EVENTS: Record<string, EventDef> = {
  attritionWave: {
    group: 'event',
    category: 'people',
    weight: (s) => {
      const p = lastPeople(s);
      if (!p) return 0;
      return Math.max(0, 45 * (p.attrition - 0.17)) + Math.max(0, 0.15 * (50 - p.morale));
    },
    view: (s) =>
      view({
        title: 'Resignations double',
        subtitle: `${pct(wf(s).attrition)} a year are leaving.`,
        headline: 'People are leaving twice as fast as last year',
        body: `Exit interviews name pay and workload; the best people go first, because they have offers. Every leaver costs recruiting time and money, and the replacements take a year to get as good. Morale is ${Math.round(wf(s).morale)} of 100.`,
        question: 'How to respond',
        options: [
          opt('retention', 'Retention pay', 'Pay retention bonuses to key people', `${money(amt(s, 20))} now. Stops the bleeding for a year.`),
          opt('raise', 'Raise pay', 'Raise pay 1% across the company', 'Costs about 1% of payroll every year. Morale and retention up everywhere.'),
        ],
        pass: ['Ride it out', 'Attrition left to run'],
        voices: [
          ['chro', 'We are training people for our rivals. The ones leaving are the ones we can least afford to lose.'],
          ['cfo', 'A retention bonus is a one-off. A raise is forever.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'retention') {
        add(fx, 'opex', amt(fx.s, 20));
        morale(fx, 4);
        talent(fx, 0.005);
      } else if (choice === 'raise') {
        people(fx, 'pay', 0.01);
        morale(fx, 2);
      } else {
        talent(fx, -0.012);
        morale(fx, -2);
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
          ['cmo', 'Customers read this too. I’d rather we answer it.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      if (choice === 'townhall') {
        add(fx, 'opex', amt(fx.s, 12));
        morale(fx, 6);
      } else if (choice === 'pr') {
        add(fx, 'opex', amt(fx.s, 4));
        morale(fx, -1);
      } else {
        morale(fx, -3);
        talent(fx, -0.006);
      }
    },
  },

  /** Somebody tells you about trouble while it is still small (surprises.ts). Dealt by its own odds. */
  earlyWarning: {
    group: 'event',
    category: 'supply',
    weight: () => 0,
    view: (s, c) => {
      const t = troubleOf(c.data);
      const w = warningText(s, c);
      return view({
        title: t.title,
        subtitle: 'Someone told you before it was too late.',
        headline: `Early warning: ${midSentence(t.title)}`,
        body: `${w.who} asked for ten minutes. “${w.body}” If it goes wrong, it hits in about two quarters.`,
        question: 'What to do about it',
        options: [
          opt('fix', 'Fix it now', t.fix, `${costText(s, c)} now, and it’s over.`),
          opt('watch', 'Watch it', 'Put a team on it', `${costText(s, c, WATCH.cost)} now. It can still go wrong, but about half as badly.`),
        ],
        pass: ['Hope it passes', 'Left alone'],
        voices: [
          ['coo', 'Small problems are cheap. That’s the whole reason we want to hear about them.'],
          ['cfo', 'It’s real money for something that may never happen. But I’ve seen what these cost when they do.'],
        ],
      });
    },
    apply: (fx, c, choice) => {
      if (choice === 'fix') return add(fx, 'opex', fixCost(fx.s, c.data ?? 0));
      if (choice === 'watch') add(fx, 'opex', fixCost(fx.s, c.data ?? 0, WATCH.cost));
      later(fx, 'trouble', BREWING, LEFT_ALONE, { ...(c.unitId ? { unitId: c.unitId } : {}), data: (c.data ?? 0) + (choice === 'watch' ? 0.5 : 0) });
    },
  },

  /** A rival makes an offer to one of your leaders (raids.ts). Dealt by its own odds, not by weight (cards.ts). */
  raid: {
    group: 'event',
    category: 'people',
    weight: () => 0,
    setup: setUpRaid,
    view: (s, c) => {
      const p = c.person ?? { id: '', name: 'one of your leaders', pay: 4, stays: 0.5 };
      const now = targetNow(s.team, c);
      const who = p.role ? `your ${ROLE_INFO[p.role].title}` : p.bench ? 'one of your up-and-comers' : `who runs ${unitShort(c.unitId)}`;
      const loyalty = now?.exec?.loyalty ?? now?.president?.loyalty ?? now?.prospect?.loyalty ?? 60;
      const skill = now?.president ? shownOvr(s, now.president) : null;
      const young = now?.prospect;
      const mood = loyalty < UNHAPPY ? 'They haven’t been happy here, and it shows.' : loyalty >= 72 ? 'They like it here, and they told you about the call themselves.' : 'They haven’t said yes, and they haven’t said no.';
      const know = young ? ` You put them at OVR ${shownOvr(s, young).mid} now, with ${gradeOf(shownPotential(s, young).mid)} potential. If they go, the bench has a gap until next year.` : skill ? ` You put them at OVR ${skill.lo === skill.hi ? skill.lo : `${skill.lo} to ${skill.hi}`}. If they go, their deputy steps up.` : p.role ? ' If they go, an acting executive covers until you hire.' : '';
      return view({
        title: `${rivalName(s, c)} wants ${p.name}`,
        subtitle: `An offer is out to ${p.role || p.bench ? who : `your ${unitShort(c.unitId)} president`}.`,
        headline: `${rivalSpec(c.rivalId!).name} courts ${p.name}`,
        body: `${rivalName(s, c)} has offered ${p.name}, ${who}, ${pct(MATCH_RAISE, 0)} more than the ${salary(p.pay)} a year you pay. ${mood}${know}`,
        question: 'Your answer',
        options: [
          opt('match', 'Match it', 'Match the offer', `${salary(MATCH_YEARS * p.pay)} now and ${pct(MATCH_RAISE, 0)} more pay a year. They stay, and the rest of the team hears the price.`),
          opt('case', 'Make your case', 'Ask them to stay', `Costs nothing. About ${pct(p.stays, 0)} odds they stay, going by how they feel about you.`),
        ],
        pass: ['Let them go', `Let ${p.name} go`],
        voices: [
          ['chro', 'Offers like this come to people who are good. If we shrug, the next call goes to their deputy.'],
          // The CFO has nothing to say about their own offer.
          ...(p.role === 'cfo' ? [] : [['cfo', 'Pay one person to stay and you’ve set the price for the whole floor.'] as [PersonId, string]]),
        ],
      });
    },
    apply: (fx, c, choice) => {
      const who = targetNow(fx.s.team, c);
      if (!who) return;
      if (choice === 'match') add(fx, 'opex', MATCH_YEARS * c.person!.pay);
      const out = leaves(c, choice, fx.preview) * disruption(who);
      if (!out) return;
      for (const u of fx.s.state.units) if (!u.gone && (!c.unitId || u.id === c.unitId)) shock(fx, u.id, 'volume', -out);
    },
  },

  unionDrive: {
    group: 'event',
    category: 'people',
    weight: (s) => Math.max(0, 0.15 * (48 - wf(s).morale)),
    setup: (s, c, rng) => setUnitAndRival(s, c, rng),
    view: (s, c) =>
      view({
        title: `Organizers at ${unitShort(c.unitId)}`,
        subtitle: 'A non-union plant is collecting cards.',
        headline: `A union drive starts at ${an(unitName(c.unitId))} ${unitName(c.unitId)} plant`,
        body: `Morale is ${Math.round(wf(s).morale)}. Organizers say they have cards from more than half the floor. A union isn’t a disaster, but the first contract sets the cost base for years, and a fight leaves scars either way.`,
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
        morale(fx, 5);
      } else if (choice === 'fight') {
        add(fx, 'opex', amt(fx.s, 8));
        morale(fx, -4);
        later(fx, 'strike', 3, 0.15, { unitId: c.unitId, rivalId: c.rivalId });
      } else {
        morale(fx, 1);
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
          opt('recruit', 'Recruit', 'Run a hiring push for top engineers and sellers', `${money(amt(s, 10))}. Talent goes up.`),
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
        talent(fx, 0.01);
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
          opt('cash', 'Cash', 'Pay cash retention to key engineers', `${money(amt(s, 18))} now. No dilution; it holds people for a year.`),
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
        morale(fx, 2);
      } else if (choice === 'cash') {
        add(fx, 'opex', amt(fx.s, 18));
        morale(fx, 1.5);
        talent(fx, 0.003);
      } else {
        morale(fx, -2);
        talent(fx, -0.006);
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
        morale(fx, 4);
      } else if (choice === 'bonus') {
        add(fx, 'opex', amt(fx.s, 12));
        morale(fx, 2.5);
      } else {
        morale(fx, -3);
        talent(fx, -0.013);
      }
    },
  },

  itOutage: {
    group: 'event',
    category: 'supply',
    weight: (s) => 0.8 * Math.max(0, strain(wf(s)) - 0.4),
    view: (s) =>
      view({
        title: 'The ERP system goes down',
        subtitle: 'Orders and shipping are on paper.',
        headline: 'An outage takes down ordering and shipping for a week',
        body: 'Patches were skipped, training was cut, and the people who knew the system left. Shipments are slipping while the team rebuilds it.',
        question: 'What to do',
        options: [
          opt('contractors', 'Contractors', 'Bring in contractors to fix it properly', `${money(amt(s, 20))}. A clean fix; shipments slip a little.`),
          opt('patch', 'Patch it', 'Patch it and keep going', 'Cheap. Shipments slip more.'),
        ],
        pass: ['Let IT handle it', 'IT left to handle the outage'],
        voices: [
          ['coo', 'Every day on paper is a day of late shipments.'],
          ['cfo', 'This is what we saved by running lean, coming back with interest.'],
        ],
      }),
    apply: (fx, _c, choice) => {
      const all = (x: number) => {
        for (const u of fx.s.state.units) shock(fx, u.id, 'tempVolume', x);
      };
      if (choice === 'contractors') {
        add(fx, 'opex', amt(fx.s, 20));
        all(0.005);
      } else if (choice === 'patch') {
        all(0.012);
      } else all(0.018);
    },
  },

  controlWeakness: {
    group: 'event',
    category: 'legal',
    weight: (s) => 0.8 * Math.max(0, strain(wf(s)) - 0.4),
    view: (s) =>
      view({
        title: 'Auditors flag a weakness',
        subtitle: 'Revenue cut-off and reconciliations.',
        headline: 'The auditors find a weakness in your controls',
        body: `Finance is short-staffed and reconciliations are late. The auditors want it fixed before year-end, or they will report a material weakness, which the Street reads as “the numbers might be wrong.”`,
        question: 'How to respond',
        options: [
          opt('remediate', 'Remediate', 'Hire and fix it now', `${money(amt(s, 15))}. Controls restored. The Street hardly notices.`),
          opt('contest', 'Push back', 'Argue it isn’t material', 'Free now. It may end up in the 10-K anyway.'),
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
      } else if (choice === 'contest') later(fx, 'materialWeakness', 2, 0.5);
      else add(fx, 'credibility', -0.05);
    },
  },
};

export const PEOPLE_CONSEQUENCES: Record<string, ConsequenceDef> = {
  materialWeakness: {
    resolve: (_s, _p, f) =>
      f ? { text: 'The auditors reported a material weakness after all. The Street wonders what else is wrong.', tone: 'bad', fired: true } : { text: 'The auditors accepted your argument. No weakness reported.', tone: 'good', fired: false },
    apply: (fx: Fx, n) => {
      if (n.fired) add(fx, 'credibility', -0.08);
    },
  },
};
