import type { Session } from '../../../game/session';
import { LAUNCH_LABEL, ctoName } from '../../../game/launch';
import { ideaOf, readyVenture } from '../../../game/ventures';
import { Icon } from './bits';

/** A new business that works and waits for its launch, on the list of decisions. */
export function LaunchLink({ session: s, onOpen }: { session: Session; onOpen: () => void }) {
  const a = readyVenture(s);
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
