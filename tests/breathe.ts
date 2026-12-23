import { afterEach } from 'vitest';

/**
 * The bot tests are long and never pause, and the test runner gives up on a worker that stays silent for
 * a minute. This lets it catch up: after every test, and wherever a long test calls it.
 */
export const breathe = () => new Promise<void>((r) => setTimeout(r, 20));

afterEach(breathe);
