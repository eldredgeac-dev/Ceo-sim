/** How long a job lasts. On its own, so any module can ask without loading the whole session. */
import { TENURE_QUARTERS } from '../data/industrial';

/** The quarters this job lasts: five years on its own, or what is left of a career. */
export const lengthOf = (s: { length?: number }): number => s.length ?? TENURE_QUARTERS;
