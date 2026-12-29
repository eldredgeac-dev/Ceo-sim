/**
 * What each company looks like: a mark of its own, a wordmark and a set of colors. Looks only; the game never reads it.
 * Gains stay green and losses red everywhere, so no company's main color is either.
 */
import type { CSSProperties, ReactNode } from 'react';

export interface Brand {
  /** Two lines, as the wordmark sets them. */
  words: [string, string];
  /** Cover and headers, and the same a step lighter for the art on it. */
  deep: string;
  deep2: string;
  /** Text and buttons on a light page. */
  brand: string;
  /** The second color: marks, never small text on white. */
  accent: string;
  /** The page behind the slides, and lines on it. */
  page: string;
  line: string;
  /** The wordmark's own lettering. */
  type: 'serif' | 'wide' | 'plain';
  /** The mark on a 48 by 48 grid, in one main color and the accent. */
  mark: (main: string, accent: string) => ReactNode;
}

const BRANDS: Record<string, Brand> = {
  // An F built from an arrow: the shaft, its point, and two feathers for the arms.
  FNWR: {
    words: ['Fenwarrow', '& Sons'],
    deep: '#38203F',
    deep2: '#4B2E54',
    brand: '#6A3A78',
    accent: '#D9A03F',
    page: '#F1EDF3',
    line: '#DAD0DE',
    type: 'serif',
    mark: (main, accent) => (
      <>
        <path d="M15 1 26 16h-7v31h-8V16H4Z" fill={main} />
        <path d="M21 19h15l8 7H21zM21 30h9l8 7H21z" fill={accent} />
      </>
    ),
  },
  // A B made of two suns coming up out of the well: the straight edge is the wall, the rings are the light.
  BWTX: {
    words: ['Brightwell', 'Technologies'],
    deep: '#0B2A8C',
    deep2: '#1439AE',
    brand: '#1744D1',
    accent: '#36C9E8',
    page: '#EDF1FB',
    line: '#CFD8F0',
    type: 'wide',
    mark: (main, accent) => (
      <>
        <path d="M14 2a11 11 0 0 1 0 22z" fill={accent} />
        <path d="M14 24a11 11 0 0 1 0 22z" fill={accent} />
        <path d="M20 3.2A11.5 11.5 0 0 1 22 23.5 11.5 11.5 0 0 1 20 44.8" fill="none" stroke={main} strokeWidth="5" transform="translate(6 0)" />
        <path d="M5 2h5v44H5z" fill={main} />
      </>
    ),
  },
};

/** A company without a mark yet: its initial, in the game's own green. */
const plain = (name: string): Brand => ({
  words: [name, ''],
  deep: '#13231C',
  deep2: '#1D3229',
  brand: '#0E5A43',
  accent: '#E8B04B',
  page: '#EEF2EC',
  line: '#C9D3CB',
  type: 'plain',
  mark: (main) => (
    <text x="24" y="38" textAnchor="middle" fontSize="42" fontWeight="800" fill={main}>
      {name[0]}
    </text>
  ),
});

export const brandOf = (c: { name: string; ticker: string }): Brand => BRANDS[c.ticker] ?? plain(c.name);

/** The company's colors, for a screen to wear. */
export const themeOf = (b: Brand): CSSProperties =>
  ({ '--b-deep': b.deep, '--b-deep2': b.deep2, '--b-brand': b.brand, '--b-accent': b.accent, '--b-page': b.page, '--b-line': b.line }) as CSSProperties;

export function Mark({ brand, size, on = 'light', className }: { brand: Brand; size?: number; on?: 'light' | 'dark' | 'ghost'; className?: string }) {
  const [main, accent] = on === 'dark' ? ['#fff', brand.accent] : on === 'ghost' ? [brand.deep2, brand.deep2] : [brand.brand, brand.accent];
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {brand.mark(main, accent)}
    </svg>
  );
}

/** Mark and wordmark together. */
export function Logo({ brand, size = 28, on = 'light' }: { brand: Brand; size?: number; on?: 'light' | 'dark' }) {
  return (
    <span className={`logo ${brand.type} on-${on}`} style={{ fontSize: size * 0.52 }} role="img" aria-label={brand.words.join(' ').trim()}>
      <Mark brand={brand} size={size} on={on} />
      <span aria-hidden="true">
        <b>{brand.words[0]}</b>
        {brand.words[1] ? <i>{brand.words[1]}</i> : null}
      </span>
    </span>
  );
}
