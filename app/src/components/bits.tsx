import { createContext, useContext, type ReactNode } from 'react';
import { SavedAt } from './SavedAt';
import { brandOf, Mark, type Brand } from '../brand';
import { PEOPLE, type PersonId } from '../../../game/people';
import { ROLES, ROLE_INFO, type Exec, type Role, type Team } from '../../../game/execs';

/** The team in the seats now: voices on cards and memos speak as whoever holds the role. */
export const TeamContext = createContext<Team | null>(null);

/** The company whose colors the screen wears. */
/** Opens the saved games from a main screen's header. */
export const SavesContext = createContext<(() => void) | null>(null);
export const BrandContext = createContext<Brand>(brandOf({ name: '', ticker: '' }));

/** The bar at the top of a main screen, in the company's colors with its mark. */
export function Header({ title, when, testid }: { title: ReactNode; when?: ReactNode; testid?: string }) {
  const brand = useContext(BrandContext);
  return (
    <header className="topbar">
      <div className="name">
        <Mark brand={brand} size={22} on="dark" />
        {title}
      </div>
      <WhenSaved when={when} testid={testid} />
    </header>
  );
}

/** The right of a header: the quarter, and when the game was last saved. */
export function WhenSaved({ when, testid }: { when?: ReactNode; testid?: string | undefined }) {
  const open = useContext(SavesContext);
  return (
    <div className="when">
      {when ? <div data-testid={testid}>{when}</div> : null}
      {open ? <SavedAt onOpen={open} /> : null}
    </div>
  );
}

/** Details on tap: a title, the one number worth seeing without opening it, and the rest inside. */
export function Fold({ title, note, value, tone, children, testid, open }: { title: ReactNode; note?: ReactNode; value?: ReactNode; tone?: string; children: ReactNode; testid?: string; open?: boolean }) {
  return (
    <details className="fold" data-testid={testid} open={open}>
      <summary>
        <span className="fold-title">
          {title}
          {note ? <small>{note}</small> : null}
        </span>
        {value !== undefined ? <strong className={tone ?? ''}>{value}</strong> : null}
        {Icon.chevron}
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}

/** A row that opens another screen. */
export function LinkRow({ title, note, onClick, testid }: { title: ReactNode; note?: ReactNode; onClick: () => void; testid?: string }) {
  return (
    <button className="card-link" onClick={onClick} data-testid={testid}>
      <div>
        <div className="t">{title}</div>
        {note ? <div className="s">{note}</div> : null}
      </div>
      {Icon.chevron}
    </button>
  );
}

const isRole = (who: string): who is Role => (ROLES as string[]).includes(who);

export function ExecAvatar({ e, size = 36 }: { e: Pick<Exec, 'initials' | 'color'> & { interim?: boolean }; size?: number }) {
  return (
    <div className={`avatar${e.interim ? ' interim' : ''}`} style={{ background: e.color, width: size, height: size }} aria-hidden="true">
      {e.initials}
    </div>
  );
}

/** Icons drawn as on the design screens (24px grid, 2px stroke). */
export const Icon = {
  chevron: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="m9 6 6 6-6 6" />
    </svg>
  ),
  back: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="m15 6-6 6 6 6" />
    </svg>
  ),
  check: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--brand)" strokeWidth="2.4" aria-hidden="true">
      <path d="m5 12 5 5 9-10" />
    </svg>
  ),
  warning: (color: string) => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" aria-hidden="true">
      <path d="M12 3 2 20h20L12 3z" />
      <path d="M12 10v4M12 17v.5" />
    </svg>
  ),
  trend: (color: string) => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" aria-hidden="true">
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </svg>
  ),
  briefing: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M4 5h16M4 12h16M4 19h10" />
    </svg>
  ),
  decisions: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M9 8h6M9 12h6" />
    </svg>
  ),
  company: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 21V9l6-4v16M9 21V5l6 4v12M15 21V11l6 2v8M2 21h20" />
    </svg>
  ),
  street: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </svg>
  ),
  team: (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="9" cy="8" r="3" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M3 20c0-3 3-5 6-5s6 2 6 5M15 15c3 0 6 1.5 6 4" />
    </svg>
  ),
};

export function Voice({ who, children }: { who: PersonId; children: ReactNode }) {
  const team = useContext(TeamContext);
  const e = team && isRole(who) ? team.seats[who] : null;
  const p = e ? { name: e.name, role: e.interim ? 'until you hire' : ROLE_INFO[e.role].title, initials: e.initials, color: e.color } : PEOPLE[who];
  return (
    <div className="voice">
      <div className="avatar" style={{ background: p.color }} aria-hidden="true">
        {p.initials}
      </div>
      <div className="quote">
        <span className="who">
          {p.name}, {p.role}
        </span>
        {children}
      </div>
    </div>
  );
}

export type Tab = 'briefing' | 'decisions' | 'company' | 'street' | 'team';

const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'briefing', label: 'Briefing', icon: Icon.briefing },
  { id: 'decisions', label: 'Decisions', icon: Icon.decisions },
  { id: 'company', label: 'Company', icon: Icon.company },
  { id: 'street', label: 'Street', icon: Icon.street },
  { id: 'team', label: 'Team', icon: Icon.team },
];

export function Nav({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  return (
    <nav className="nav" aria-label="Sections">
      {TABS.map((t) => (
        <button key={t.id} aria-current={t.id === tab ? 'page' : undefined} onClick={() => onTab(t.id)}>
          {t.icon}
          {t.label}
        </button>
      ))}
    </nav>
  );
}

export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="impact-row">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}
