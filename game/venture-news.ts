/**
 * The moments of a venture worth stopping for (design doc §5.3): the trial, the launch with the market's
 * true size, and a new unit's first profit. The results show them first, and the next briefing leads with them.
 */
import { money } from './format';
import { initiativeDef, marketGap, programOf } from './initiatives';
import type { Session } from './session';
import { ideaOf, isVenture } from './ventures';

export interface VentureMoment {
  name: string;
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

/** What happened to your ventures in the quarter just played. */
export function ventureMoments(s: Pick<Session, 'quarter' | 'initiatives' | 'records'>): VentureMoment[] {
  const q = s.quarter - 1;
  const out: VentureMoment[] = [];
  for (const a of s.initiatives) {
    if (!isVenture(a.defId)) continue;
    const name = initiativeDef(a.defId).name;
    const gate = a.start + programOf(a).milestones.find((m) => m.gate)!.at;
    // From the trial on: samples out of the lab is ordinary news.
    if (q >= gate) for (const e of a.log) if (e.quarter === q && a.status !== 'killed') {
      // Shown in amber when the market came in small. The log keeps its tone: milestones move morale.
      const small = a.launch?.quarter === q && marketGap(a) <= -5;
      out.push({ name, text: e.text, tone: small ? 'neutral' : e.tone });
    }
    if (a.launch?.how !== 'own' || a.launch.quarter >= q) continue;
    const id = ideaOf(a.defId).unit.id;
    const at = (i: number) => s.records[i]?.point.units.find((u) => u.id === id);
    const now = at(q);
    if (!now || now.revenue <= 0 || now.ebit <= 0) continue;
    const before = Array.from({ length: q - a.launch.quarter }, (_, i) => at(a.launch!.quarter + i));
    if (before.every((u) => !u || u.ebit <= 0)) out.push({ name, text: `Its first profit: ${money(now.ebit)} on ${money(now.revenue)} of sales.`, tone: 'good' });
  }
  return out;
}
