import { useSyncExternalStore } from 'react';
import { saveStatus, watchSaves } from '../storage';

const day = (t: number) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
const clock = (t: number) => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
/** "5:42 PM" today, "Dec 28, 5:42 PM" before. */
export const whenSaved = (t: number) => (new Date(t).toDateString() === new Date().toDateString() ? clock(t) : `${day(t)}, ${clock(t)}`);

/** "Saved 5:42 PM", in the header of the main screens. A tap opens the saved games. */
export function SavedAt({ onOpen }: { onOpen: () => void }) {
  const s = useSyncExternalStore(watchSaves, saveStatus);
  return (
    <button className={`saved-at${s.failed ? ' failed' : ''}`} onClick={onOpen} data-testid="saved-at" aria-label={s.failed ? 'Not saved. Open saved games' : 'Open saved games'}>
      {s.failed ? 'Not saved' : s.at ? `Saved ${whenSaved(s.at)}` : 'Saved games'}
    </button>
  );
}
