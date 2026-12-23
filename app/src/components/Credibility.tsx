import type { CredibilityChange } from '../../../game/credibility';

export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;

/** Every cause of the quarter's change in credibility: "Litigation reserve −10". */
export function CredibilityCauses({ change }: { change: CredibilityChange }) {
  if (!change.lines.length) return <div className="small muted">Nothing moved it this quarter.</div>;
  return (
    <div className="trust-lines" data-testid="credibility-causes">
      {change.lines.map((x, i) => (
        <div className="trust-line" key={i} data-testid="credibility-line" data-pts={x.pts}>
          <span>{x.label}</span>
          <strong className={x.pts > 0 ? 'gain' : 'loss'}>{signed(x.pts)}</strong>
        </div>
      ))}
    </div>
  );
}
