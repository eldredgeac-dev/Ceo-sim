import { useEffect, useState } from 'react';
import { TIPS, sawTip, setTips, tipsOn, wantsTip, type TipId } from '../tips';

/** A short tip, the first time you see a screen. */
export function Tip({ id }: { id: TipId }) {
  const [show, setShow] = useState(() => wantsTip(id));
  useEffect(() => sawTip(id), [id]);
  if (!show) return null;
  return (
    <aside className="tip" aria-label="Tip" data-testid="tip" data-id={id}>
      <p>
        <strong>Tip:</strong> {TIPS[id]}
      </p>
      <div>
        <button onClick={() => setShow(false)} data-testid="tip-ok">
          Got it
        </button>
        <button
          onClick={() => {
            setTips(false);
            setShow(false);
          }}
          data-testid="tips-off"
        >
          Turn tips off
        </button>
      </div>
    </aside>
  );
}

/** On the Team tab, with the saved games. */
export function TipSwitch() {
  const [on, setOn] = useState(tipsOn);
  return (
    <button
      className="btn btn-outline"
      onClick={() => {
        setTips(!on);
        setOn(!on);
      }}
      aria-pressed={on}
      data-testid="tip-switch"
    >
      {on ? 'Turn tips off' : 'Show tips again'}
    </button>
  );
}
