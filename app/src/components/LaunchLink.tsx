import type { Session } from '../../../game/session';
import { LAUNCH_LABEL, TRIAL_LABEL, ctoName } from '../../../game/launch';
import { ideaOf, readyVenture, trialToSet } from '../../../game/ventures';
import { Icon } from './bits';

/** A new business that waits for a word from you, on the list of decisions: when to hold its trial, or how to launch it. */
export function LaunchLink({ session: s, onOpen }: { session: Session; onOpen: () => void }) {
  const a = readyVenture(s);
  const due = trialToSet(s);
  if (due) {
    const when = s.orders.trial?.when;
    return (
      <button className={`card-link${when ? ' done' : ''}`} onClick={onOpen} data-testid="trial-card">
        <div>
          <div className="t">
            <span className="tag-cat strategy">New venture</span>
            {ideaOf(due.defId).unit.name}: is it ready to test?
          </div>
          <div className="s">{when ? TRIAL_LABEL[when] : 'Test now or pay for more time. Leave it, and the trial is next quarter'}</div>
        </div>
        {when ? Icon.check : Icon.chevron}
      </button>
    );
  }
  if (!a) return null;
  const how = s.orders.launch?.how;
  return (
    <button className={`card-link${how ? ' done' : ''}`} onClick={onOpen} data-testid="launch-card">
      <div>
        <div className="t">
          <span className="tag-cat strategy">New business</span>
          Launch {ideaOf(a.defId).unit.name}
        </div>
        <div className="s">{how ? LAUNCH_LABEL[how] : `It works. Say how to launch it, or ${ctoName(s)} will`}</div>
      </div>
      {how ? Icon.check : Icon.chevron}
    </button>
  );
}
