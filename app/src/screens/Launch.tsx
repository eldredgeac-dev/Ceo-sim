import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { LAUNCH_LABEL, ctoPick, launchCost, marketRead, openingSales, ownBlocked, ventureCase } from '../../../game/launch';
import { homeUnit, ideaOf, readyVenture } from '../../../game/ventures';
import { firstName, seat } from '../../../game/execs';
import { epsDelta, halfCent, money, pctDelta, quarterLabel, quarterTag } from '../../../game/format';
import { shortOf } from '../../../game/units';
import type { LaunchHow } from '../../../game/initiatives';
import { Icon, Row, Voice } from '../components/bits';

const WAYS: LaunchHow[] = ['own', 'fold', 'license'];
const tone = (x: number, eps: number) => (x >= eps ? 'gain' : x <= -eps ? 'loss' : '');

/** A venture whose trial worked: open it as a unit, fold it in, or license it. */
export function Launch({ session: s, onBack, onPick }: { session: Session; onBack: () => void; onPick: (how: LaunchHow) => void }) {
  const a = readyVenture(s)!;
  const idea = ideaOf(a.defId);
  const cto = ctoPick(s, a);
  const [how, setHow] = useState<LaunchHow>(s.orders.launch?.how ?? cto.how);
  const market = useMemo(() => marketRead(s, a), [s, a]);
  const cases = useMemo(() => Object.fromEntries(WAYS.map((w) => [w, ventureCase(s, a.defId, w, market.mid, a)])) as Record<LaunchHow, ReturnType<typeof ventureCase>>, [s, a, market]);
  const [lo, hi] = useMemo(() => [market.lo, market.hi].map((m) => ventureCase(s, a.defId, how, m, a)), [s, a, how, market]);
  const c = cases[how];
  const hoped = useMemo(() => ventureCase(s, a.defId, how, 1, a).sales, [s, a, how]);
  const home = shortOf(homeUnit(s, a.defId));
  const cmo = firstName(seat(s, 'cmo'));
  const blocked = ownBlocked(s);
  const plant = launchCost(s, a.defId);
  const about: Record<LaunchHow, string> = {
    own: `A new unit with its own plant and sales team. You build the plant now, for ${money(plant)}. It loses money at first, and then you own all of it: set its posture, run programs in it, or sell it one day.`,
    fold: `${home} sells it with the people and plants it has. Sales start at once and nothing is lost on the way, but it never gets the push it would have on its own.`,
    license: 'Others make it and pay you a royalty. No plant, no sales team, no risk, and most of the profit is theirs.',
  };
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to briefing" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">New business · {quarterLabel(s.quarter)}</div>
      </header>
      <div className="page deal">
        <h1>Launch {idea.unit.name}?</h1>
        <p>The trial worked. {idea.pitch.split('. ')[0]}.</p>
        <Voice who="cmo">
          {market.mid >= 1.08 ? 'Customers want this more than we hoped.' : market.mid >= 0.95 ? 'The market looks about as big as we hoped.' : market.mid >= 0.75 ? 'The market looks a bit smaller than we hoped.' : 'The market looks much smaller than we hoped.'} On its own I’d expect {money(openingSales(s, a.defId, market.lo))} to {money(openingSales(s, a.defId, market.hi))} of sales in the first year. We hoped for {money(openingSales(s, a.defId, 1))}.
        </Voice>
        <Voice who="cto">
          {LAUNCH_LABEL[cto.how]}. {cto.text}
        </Voice>

        <h2>How do you launch it?</h2>
        <div className="segmented exit-routes" role="group" aria-label="How to launch it">
          {WAYS.map((w) => (
            <button key={w} className="seg day-seg" aria-pressed={how === w} disabled={w === 'own' && !!blocked} onClick={() => setHow(w)} data-testid={`launch-${w}`}>
              <span className="day-level">{w === 'fold' ? `Into ${home}` : LAUNCH_LABEL[w]}</span>
              <span className="day-goal">{pctDelta(cases[w].worth, 0)}</span>
              <span className="day-odds">stock, by the end</span>
              <span className="small launch-cost">{w === 'own' ? `${money(plant)} plant` : w === 'fold' ? 'no new plant' : 'royalty only'}</span>
            </button>
          ))}
        </div>
        {blocked ? <p className="small muted">{blocked}</p> : null}
        <p>{about[how]}</p>
        <div className="panel" data-testid="launch-read">
          <Row label="EPS this year">
            <span className={tone(c.firstYear, halfCent())}>{epsDelta(c.firstYear)}</span>
          </Row>
          <Row label={<span>EPS in your last year<span className="small muted block-note">{epsDelta(lo!.lastYear)} to {epsDelta(hi!.lastYear)} across {cmo}’s range</span></span>}>
            <span className={tone(c.lastYear, halfCent())}>{epsDelta(c.lastYear)}</span>
          </Row>
          {how === 'license' ? null : <Row label={<span>Extra sales in your last year<span className="small muted block-note">{money(hoped)} if the market were as big as we hoped</span></span>}>{money(c.sales)}</Row>}
          <Row label={<span>Earns back its launch losses<span className="small muted block-note">Not counting what development cost</span></span>}>{c.low > -halfCent() ? 'Nothing to earn back' : c.payback !== null ? `By ${quarterTag(c.payback)}` : 'Not in your tenure'}</Row>
          <Row label={<span>Your stock by the end<span className="small muted block-note">{pctDelta(lo!.worth, 0)} to {pctDelta(hi!.worth, 0)} across {cmo}’s range</span></span>}>
            <span className={tone(c.worth, 0.005)}>{pctDelta(c.worth, 0)}</span>
          </Row>
        </div>
        <p className="small muted">All against dropping it, on {cmo}’s middle guess. You find out the market’s true size once you’re in it.</p>
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={() => onPick(how)} data-testid="launch-done">
          {how === 'own' ? 'Open the new unit' : how === 'fold' ? `Fold it into ${home}` : 'License it out'}
        </button>
      </div>
    </>
  );
}
