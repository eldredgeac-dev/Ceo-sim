import type { Session } from '../../../game/session';
import { SIZE_LABEL, pickText } from '../../../game/mna';
import { unitShort } from '../../../game/events';
import { shortNameOf } from '../../../game/campaign';
import { money } from '../../../game/format';
import { Icon } from './bits';

/** A fund you promised to buy nothing, or null. */
export const promisedNot = (s: Session): string | null => (s.camp?.step === 'watch' && s.camp.pledge?.style === 'buyback' ? `Buying it breaks your promise to ${shortNameOf(s.camp.who)}` : null);

/** The company for sale this quarter, on the list of decisions. */
export function DealLink({ session: s, onOpen }: { session: Session; onOpen: () => void }) {
  const o = s.offer;
  if (!o) return null;
  return (
    <button className={`card-link${s.dealSeen ? ' done' : ''}`} onClick={onOpen} data-testid="deal-card">
      <div>
        <div className="t">
          <span className="tag-cat strategy">For sale</span>
          Buy {o.name}?
        </div>
        <div className="s">{s.dealPick ? `Your bid is ${pickText(o, s.dealPick)}` : s.dealSeen ? 'You’re walking away' : `${SIZE_LABEL[o.size]} deal for ${unitShort(o.unitId)}, ${money(o.ask)}. Leave it, and you pass.`}</div>
        {promisedNot(s) ? <div className="s loss">{promisedNot(s)}.</div> : null}
      </div>
      {s.dealSeen ? Icon.check : Icon.chevron}
    </button>
  );
}
