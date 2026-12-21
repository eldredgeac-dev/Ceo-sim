/** The people: a fixed exec team (hiring comes in M4) and three sell-side analysts with their own personalities (M2). */
export interface Person {
  name: string;
  role: string;
  initials: string;
  color: string;
}

export const PEOPLE = {
  cfo: { name: 'Dana Kowalczyk', role: 'CFO', initials: 'DK', color: '#0E5A43' },
  gc: { name: 'Ray Okafor', role: 'General Counsel', initials: 'RO', color: '#9A5B00' },
  coo: { name: 'Marcus Hale', role: 'COO', initials: 'MH', color: '#2E4237' },
  cto: { name: 'Lena Brandt', role: 'CTO', initials: 'LB', color: '#3B5446' },
  cco: { name: 'Tomás Reyes', role: 'Chief Commercial Officer', initials: 'TR', color: '#137A3F' },
  chro: { name: 'Grace Liu', role: 'CHRO', initials: 'GL', color: '#55645B' },
  chair: { name: 'Helen Park', role: 'Board chair', initials: 'HP', color: '#13231C' },
} satisfies Record<string, Person>;

export type PersonId = keyof typeof PEOPLE;

export interface Analyst {
  name: string;
  firm: string;
  initials: string;
  stance: string;
}

export const ANALYSTS = {
  priya: { name: 'Priya Shah', firm: 'Morgan Stanfield', initials: 'PS', stance: 'The skeptic. Rates you Hold. Rewards candor, punishes spin.' },
  tom: { name: 'Tom Becker', firm: 'Goldline Securities', initials: 'TB', stance: 'The perma-bull. Rates you Buy. Runs with a good story.' },
  elena: { name: 'Elena Ruiz', firm: 'Barclay Hartwell', initials: 'ER', stance: 'Sector specialist. Rates you Hold. Knows your plants, prices and rivals.' },
} satisfies Record<string, Analyst>;

export type AnalystId = keyof typeof ANALYSTS;
