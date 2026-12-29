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
  // Three coats of paint, each laid a little past the last.
  MCAX: {
    words: ['Minnesota', 'Coatings & Adhesives'],
    deep: '#0D3B4A',
    deep2: '#164D5F',
    brand: '#0F5F78',
    accent: '#F2913D',
    page: '#ECF2F4',
    line: '#CBDADF',
    type: 'plain',
    mark: (main, accent) => (
      <>
        <path d="M4 6h30l-6 10H4z" fill={main} />
        <path d="M4 19h38l-6 10H4z" fill={accent} />
        <path d="M4 32h30l-6 10H4z" fill={main} />
      </>
    ),
  },
  // An H as a stone bridge over the moor, with the sun under the arch.
  HLMR: {
    words: ['Hallmoor', 'Industries'],
    deep: '#28343F',
    deep2: '#364552',
    brand: '#41586B',
    accent: '#E3B23C',
    page: '#EFF1F3',
    line: '#D2D8DD',
    type: 'plain',
    mark: (main, accent) => (
      <>
        <path d="M4 4h10v15h20V4h10v40H34a10 10 0 0 0-20 0H4z" fill={main} />
        <circle cx="24" cy="41" r="5.5" fill={accent} />
      </>
    ),
  },
  // A bird on the wing, cut from two folds, over its own C.
  CRVN: {
    words: ['Corvane', 'Group'],
    deep: '#1E2028',
    deep2: '#2C2F3A',
    brand: '#3A3F52',
    accent: '#35B7BE',
    page: '#EFEFF2',
    line: '#D3D4DB',
    type: 'wide',
    mark: (main, accent) => (
      <>
        <path d="M2 10 24 22 46 6 28 34z" fill={main} />
        <path d="M2 10 28 34 16 44z" fill={accent} />
      </>
    ),
  },
  // Three cells of one material, sharing an edge.
  SLVN: {
    words: ['Solvane', 'Materials'],
    deep: '#063F57',
    deep2: '#0C5371',
    brand: '#086A92',
    accent: '#F5C32C',
    page: '#EAF3F6',
    line: '#C7DCE4',
    type: 'wide',
    mark: (main, accent) => (
      <>
        <path d="M24 2 34 8v11l-10 6-10-6V8z" fill={accent} />
        <path d="M12.5 23 22.5 29v11l-10 6-10-6V29z" fill={main} />
        <path d="M35.5 23 45.5 29v11l-10 6-10-6V29z" fill={main} />
      </>
    ),
  },
  // A castle wall bent into a C, with a lit window.
  CSTL: {
    words: ['Castrel', 'Holdings'],
    deep: '#332B1D',
    deep2: '#463C2A',
    brand: '#6E5728',
    accent: '#CFA64A',
    page: '#F4F1EA',
    line: '#DFD7C6',
    type: 'serif',
    mark: (main, accent) => (
      <>
        <path d="M6 4h7v6h6V4h8v6h6V4h9v15H17v14h25v11H6z" fill={main} />
        <path d="M23 24h12v5H23z" fill={accent} />
      </>
    ),
  },
  // A gate standing open: two leaves and the road through it.
  RVGT: {
    words: ['Ravensgate', 'Manufacturing'],
    deep: '#23235A',
    deep2: '#313173',
    brand: '#41419C',
    accent: '#F0A92E',
    page: '#EFEFF8',
    line: '#D3D3E8',
    type: 'plain',
    mark: (main, accent) => (
      <>
        <path d="M4 14 19 4v40H4zM44 14 29 4v40h15z" fill={main} />
        <path d="M22 26h4l2 18h-8z" fill={accent} />
      </>
    ),
  },
  // An A as a tent of two beams, crossed by one bright tie.
  AVHC: {
    words: ['Averholt', 'Corporation'],
    deep: '#4A1240',
    deep2: '#631C56',
    brand: '#8A2878',
    accent: '#F08C5A',
    page: '#F7EEF5',
    line: '#E5D0E0',
    type: 'plain',
    mark: (main, accent) => (
      <>
        <path d="M19 3h10l17 42H35L24 17 13 45H2z" fill={main} />
        <path d="M17 31h14l3 7H14z" fill={accent} />
      </>
    ),
  },
  // A peak and its reflection in still water.
  LKMP: {
    words: ['Lakemont', 'Products'],
    deep: '#143F63',
    deep2: '#1D5380',
    brand: '#1F6798',
    accent: '#7CC4E6',
    page: '#ECF3F8',
    line: '#CBDCE8',
    type: 'plain',
    mark: (main, accent) => (
      <>
        <path d="M24 3 46 24H2z" fill={main} />
        <path d="M8 28h32l-6 6H14zM18 38h12l-6 6z" fill={accent} />
      </>
    ),
  },
  // A V struck from two plates, one folded over the other.
  VTRL: {
    words: ['Vantrell', 'Industries'],
    deep: '#1C2B45',
    deep2: '#293C5D',
    brand: '#34548A',
    accent: '#9DB7E0',
    page: '#EEF1F6',
    line: '#D0D8E5',
    type: 'wide',
    mark: (main, accent) => (
      <>
        <path d="M2 5h14l15 38H17z" fill={main} />
        <path d="M32 5h14L34 36l-7-17z" fill={accent} />
      </>
    ),
  },
  // An electron's path around an O.
  OSTR: {
    words: ['Ostrander', 'Materials'],
    deep: '#2E1F78',
    deep2: '#3E2C97',
    brand: '#5439C6',
    accent: '#58D3C4',
    page: '#F1EFFB',
    line: '#D9D3F2',
    type: 'wide',
    mark: (main, accent) => (
      <>
        <circle cx="24" cy="24" r="14" fill="none" stroke={main} strokeWidth="8" />
        <circle cx="38" cy="10" r="8" fill={accent} />
      </>
    ),
  },
  // A B rolled from tape, its end still loose.
  BRWL: {
    words: ['Bramwell', 'Adhesives'],
    deep: '#4A2F18',
    deep2: '#613F22',
    brand: '#83532A',
    accent: '#EFB73E',
    page: '#F6F1EB',
    line: '#E4D8CA',
    type: 'serif',
    mark: (main, accent) => (
      <>
        <path d="M6 4h16a10.5 10.5 0 0 1 7 18.3A12 12 0 0 1 22 44H6z" fill={main} />
        <circle cx="19" cy="14.5" r="4" fill={accent} />
        <circle cx="19" cy="32.5" r="5" fill={accent} />
        <path d="M30 38h14v6H22z" fill={accent} />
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

/** The company's colors, for the slides to wear. */
const vars = (b: Brand): Record<string, string> => ({ '--b-deep': b.deep, '--b-deep2': b.deep2, '--b-brand': b.brand, '--b-accent': b.accent, '--b-page': b.page, '--b-line': b.line });
export const themeOf = (b: Brand): CSSProperties => vars(b) as CSSProperties;

/** Dress the whole game as a company, or take it off again. */
export function wear(b: Brand | null): void {
  const root = document.documentElement;
  const names = Object.keys(vars(plain('X')));
  for (const n of names) root.style.removeProperty(n);
  if (b) for (const [n, v] of Object.entries(vars(b))) root.style.setProperty(n, v);
  root.dataset.type = b?.type ?? 'plain';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', b?.deep ?? '#13231C');
}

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
