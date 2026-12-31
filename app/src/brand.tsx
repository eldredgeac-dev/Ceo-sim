/**
 * What each company looks like: a mark of its own, a bespoke wordmark lockup, a color palette, and an earnings report style.
 * Looks only; the game never reads it. Gains stay green and losses red everywhere, so no company's main color is either.
 */
import type { CSSProperties, ReactNode } from 'react';

export type ReportStyle = 'industrial' | 'tech' | 'letter' | 'holding' | 'consumer';

export type LogoLockup =
  | 'crest'
  | 'aperture'
  | 'emblem'
  | 'arch'
  | 'kinetic'
  | 'wordmark'
  | 'seal'
  | 'plate'
  | 'mono-a'
  | 'peak'
  | 'monolith'
  | 'reticle'
  | 'stencil'
  | 'plain';

export interface Vivid {
  from: string;
  to: string;
  /** Highlights on the band and what stands out in a chart. Never small text on white. */
  hot: string;
  groups: string[];
}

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
  /** Legacy typography class kept for slide-level fallbacks. */
  type: 'serif' | 'wide' | 'plain';
  /** Earnings report layout style. */
  report: ReportStyle;
  /** Bespoke logo lockup architecture. */
  lockup: LogoLockup;
  /** Full two-color mark on a 32 by 32 grid. */
  mark: (main: string, accent: string) => ReactNode;
  /** The slides' louder colors: the title band's two ends, the highlight, and one for each group. Missing: made from the ones above. */
  vivid?: Vivid;
  /** Single-color mark on a 32 by 32 grid for 22px and monochrome contexts. */
  mono: (color: string) => ReactNode;
}

const BRANDS: Record<string, Brand> = {
  // 1. Fenwarrow & Sons — Heraldic broadhead shield crest
  FNWR: {
    words: ['Fenwarrow', '& Sons'],
    deep: '#2D1B36',
    deep2: '#40284D',
    brand: '#5B2E6B',
    accent: '#C99B3B',
    page: '#FAF7F2',
    line: '#DCD3C6',
    type: 'serif',
    report: 'letter',
    vivid: { from: '#3A1450', to: '#8A2FA6', hot: '#F5B92E', groups: ['#8C3BA8', '#D9981B', '#1F86A8'] },
    lockup: 'crest',
    mark: (main, accent) => (
      <>
        <path d="M5 3h22v12c0 7.2-4.8 12-11 14C9.8 27 5 22.2 5 15V3z" fill={main} />
        <path d="M16 6.5L22.5 14h-4.2v10.5h-4.6V14H9.5L16 6.5z" fill={accent} />
        <path d="M11.5 22.5l4.5-3.2 4.5 3.2" fill="none" stroke={main} strokeWidth="1.8" />
      </>
    ),
    mono: (color) => (
      <path
        fill={color}
        fillRule="evenodd"
        d="M5 3h22v12c0 7.2-4.8 12-11 14C9.8 27 5 22.2 5 15V3zm11 4.2L9.8 14.5h4V24h4.4v-9.5h4L16 7.2z"
      />
    ),
  },

  // 2. Brightwell Technologies — Optical aperture / focused light well
  BWTX: {
    words: ['Brightwell', 'Technologies'],
    deep: '#0A1F5C',
    deep2: '#133080',
    brand: '#1643C7',
    accent: '#38BDF8',
    page: '#F3F6FD',
    line: '#DCE4F5',
    type: 'wide',
    report: 'tech',
    vivid: { from: '#0A1F7A', to: '#1B57F0', hot: '#4FD6FF', groups: ['#2A5BEA', '#F08A24', '#0E9CB5'] },
    lockup: 'aperture',
    mark: (main, accent) => (
      <>
        <path d="M4 5.5A13 13 0 0 1 14.5 16 13 13 0 0 1 4 26.5V5.5z" fill={main} />
        <path d="M28 5.5A13 13 0 0 0 17.5 16 13 13 0 0 0 28 26.5V5.5z" fill={main} />
        <path d="M16 8.5L20 16l-4 7.5L12 16l4-7.5z" fill={accent} />
      </>
    ),
    mono: (color) => (
      <path
        fill={color}
        d="M3 5A13 13 0 0 1 14 16 13 13 0 0 1 3 27V5zm26 0A13 13 0 0 0 18 16 13 13 0 0 0 29 27V5zM16 10l3.2 6-3.2 6-3.2-6L16 10z"
      />
    ),
  },

  // 3. Minnesota Coatings & Adhesives — Three stepped beveled coats
  MCAX: {
    words: ['Minnesota', 'Coatings & Adhesives'],
    deep: '#0E2E3D',
    deep2: '#174257',
    brand: '#12546E',
    accent: '#D97A2B',
    page: '#EEF3F5',
    line: '#CBD8DE',
    type: 'plain',
    report: 'consumer',
    vivid: { from: '#0A3247', to: '#0B7C9E', hot: '#FF9F45', groups: ['#0A7FB0', '#E97F22', '#C2408F'] },
    lockup: 'emblem',
    mark: (main, accent) => (
      <>
        <path d="M3 5h20l-3.5 6H3V5z" fill={main} />
        <path d="M3 13h26l-3.5 6H3v-6z" fill={accent} />
        <path d="M3 21h20l-3.5 6H3v-6z" fill={main} />
      </>
    ),
    mono: (color) => (
      <path fill={color} d="M3 5h20l-3.5 6H3V5zm0 8h26l-3.5 6H3v-6zm0 8h20l-3.5 6H3v-6z" />
    ),
  },

  // 4. Hallmoor Industries — Architectural stone viaduct H with keystone notch
  HLMR: {
    words: ['Hallmoor', 'Industries'],
    deep: '#1E262E',
    deep2: '#2C3742',
    brand: '#3A4B5C',
    accent: '#D4A12A',
    page: '#F2F4F6',
    line: '#CFD6DD',
    type: 'plain',
    report: 'industrial',
    vivid: { from: '#1B2735', to: '#456A92', hot: '#FFC42E', groups: ['#2F5FB3', '#DFA01A', '#12A0B8'] },
    lockup: 'arch',
    mark: (main, accent) => (
      <>
        <path d="M3 4h8v8.5h10V4h8v24h-7.5v-5.5a5.5 5.5 0 0 0-11 0V28H3V4z" fill={main} />
        <path d="M13.5 4h5l-1 5h-3l-1-5z" fill={accent} />
      </>
    ),
    mono: (color) => (
      <path
        fill={color}
        d="M3 4h8v8.5h10V4h8v24h-7.5v-5.5a5.5 5.5 0 0 0-11 0V28H3V4zm10.5 0h5l-1 5h-3l-1-5z"
      />
    ),
  },

  // 5. Corvane Group — Two swept dihedral composite blades
  CRVN: {
    words: ['Corvane', 'Group'],
    deep: '#161822',
    deep2: '#242736',
    brand: '#2D3247',
    accent: '#389FD6',
    page: '#F0F1F5',
    line: '#D4D6E0',
    type: 'wide',
    report: 'tech',
    vivid: { from: '#15173A', to: '#3F3BD1', hot: '#2FD3F5', groups: ['#4B56E0', '#E8871E', '#0FA3B8'] },
    lockup: 'kinetic',
    mark: (main, accent) => (
      <>
        <path d="M2 7l14.5 9.5L30 4 19 24.5 2 7z" fill={main} />
        <path d="M2 11.5L17.5 27.5 11.5 28 2 11.5z" fill={accent} />
      </>
    ),
    mono: (color) => (
      <path fill={color} d="M2 7l14.5 9.5L30 4 19 24.5 2 7zm1 6.5l13.5 14-5.5.5L3 13.5z" />
    ),
  },

  // 6. Solvane Materials — Pure typographic wordmark; interlocking S ribbon at 22px
  SLVN: {
    words: ['Solvane', 'Materials'],
    deep: '#09314A',
    deep2: '#114464',
    brand: '#0F5C87',
    accent: '#EAB308',
    page: '#EDF3F7',
    line: '#C9DBE6',
    type: 'wide',
    report: 'holding',
    vivid: { from: '#062F4A', to: '#0A78B0', hot: '#FFD21F', groups: ['#0B74B8', '#DDA40F', '#C2408F'] },
    lockup: 'wordmark',
    mark: (main, accent) => (
      <>
        <path
          d="M25 4H13a7.5 7.5 0 0 0 0 15h5a2.5 2.5 0 0 1 0 5H7v4h11a6.5 6.5 0 0 0 0-13h-5a3.5 3.5 0 0 1 0-7h12V4z"
          fill={main}
        />
        <rect x="13" y="13.5" width="6" height="3" fill={accent} />
      </>
    ),
    mono: (color) => (
      <path
        fill={color}
        d="M25 4H13a7.5 7.5 0 0 0 0 15h5a2.5 2.5 0 0 1 0 5H7v4h11a6.5 6.5 0 0 0 0-13h-5a3.5 3.5 0 0 1 0-7h12V4z"
      />
    ),
  },

  // 7. Castrel Holdings — Boxed merchant-seal monogram C
  CSTL: {
    words: ['Castrel', 'Holdings'],
    deep: '#261F15',
    deep2: '#3A3021',
    brand: '#614C23',
    accent: '#C89D46',
    page: '#F6F4EE',
    line: '#D8D1C2',
    type: 'serif',
    report: 'holding',
    vivid: { from: '#2E210E', to: '#8A6018', hot: '#F5C552', groups: ['#B5761A', '#1F5FA8', '#0FA3B8'] },
    lockup: 'seal',
    mark: (main, accent) => (
      <>
        <rect x="2.5" y="2.5" width="27" height="27" fill="none" stroke={main} strokeWidth="2.5" />
        <path d="M23 11.5V8H9v16h14v-3.5h-4.5v.5H13V11h5.5v.5H23z" fill={main} />
        <rect x="17.5" y="14" width="6.5" height="4" fill={accent} />
      </>
    ),
    mono: (color) => (
      <path
        fill={color}
        fillRule="evenodd"
        d="M2 2h28v28H2V2zm3 3v22h22V5H5zm4 3h14v4h-4.5v-1H13v10h5.5v-1H23v4H9V8zm9 6h6v4h-6v-4z"
      />
    ),
  },

  // 8. Ravensgate Manufacturing — Chamfered octagonal cast-metal gate emblem
  RVGT: {
    words: ['Ravensgate', 'Manufacturing'],
    deep: '#1B1C45',
    deep2: '#292A61',
    brand: '#353785',
    accent: '#E59A24',
    page: '#F0F0F8',
    line: '#D3D3E8',
    type: 'plain',
    report: 'industrial',
    vivid: { from: '#191A52', to: '#4446C4', hot: '#FFAC2F', groups: ['#4A4CCB', '#E8921C', '#1695A8'] },
    lockup: 'plate',
    mark: (main, accent) => (
      <>
        <polygon points="9,2 23,2 30,9 30,23 23,30 9,30 2,23 2,9" fill={main} />
        <path d="M13.5 9h5v17h-5z" fill={accent} />
        <path d="M8 9h3.5v17H8zm12.5 0H24v17h-3.5z" fill="#ffffff" opacity="0.24" />
      </>
    ),
    mono: (color) => (
      <path
        fill={color}
        fillRule="evenodd"
        d="M9 2h14l7 7v14l-7 7H9l-7-7V9l7-7zm4.5 7v17h5V9h-5z"
      />
    ),
  },

  // 9. Averholt Corporation — Sculptural cantilevered mid-century A
  AVHC: {
    words: ['Averholt', 'Corporation'],
    deep: '#3B1033',
    deep2: '#521848',
    brand: '#7A226A',
    accent: '#E08256',
    page: '#FAF5F9',
    line: '#E5D0E0',
    type: 'plain',
    report: 'letter',
    vivid: { from: '#430E39', to: '#A32C8C', hot: '#FF9F72', groups: ['#A63190', '#E5853A', '#1296BC'] },
    lockup: 'mono-a',
    mark: (main, accent) => (
      <>
        <path d="M19 3h7v26h-6.5V11.5L9.5 29H2.5L19 3z" fill={main} />
        <path d="M13.5 20.5H26v5H10.5l3-5z" fill={accent} />
      </>
    ),
    mono: (color) => (
      <path
        fill={color}
        d="M19 3h7v26h-6.5V11.5L9.5 29H2.5L19 3zm-5.5 17.5h12.5v5H10.5l3-5z"
      />
    ),
  },

  // 10. Lakemont Products — Kept & refined geometric peak and water reflection
  LKMP: {
    words: ['Lakemont', 'Products'],
    deep: '#103554',
    deep2: '#194970',
    brand: '#1C5E8C',
    accent: '#6AB8DE',
    page: '#EBF4FA',
    line: '#CBE0EE',
    type: 'plain',
    report: 'consumer',
    vivid: { from: '#0A3A6B', to: '#1486D4', hot: '#FFB62E', groups: ['#1479C9', '#F0941A', '#C2408F'] },
    lockup: 'peak',
    mark: (main, accent) => (
      <>
        <polygon points="16,3 30,17 2,17" fill={main} />
        <polygon points="6,20.5 26,20.5 22.5,24 9.5,24" fill={accent} />
        <polygon points="11.5,26.5 20.5,26.5 16,30.5" fill={accent} />
      </>
    ),
    mono: (color) => (
      <path
        fill={color}
        d="M16 3L30 17H2L16 3zM6 20.5h20L22.5 24h-13L6 20.5zm5.5 6h9L16 30.5l-4.5-4z"
      />
    ),
  },

  // 11. Vantrell Industries (rival) — Monumental twin-flange steel V monolith
  VTRL: {
    words: ['Vantrell', 'Industries'],
    deep: '#142138',
    deep2: '#1E3152',
    brand: '#294675',
    accent: '#8FAAD6',
    page: '#EEF1F6',
    line: '#D0D8E5',
    type: 'wide',
    report: 'industrial',
    vivid: { from: '#12203F', to: '#2F5FB0', hot: '#A6CBFF', groups: ['#2F63C4', '#E08A2B', '#12A0B8'] },
    lockup: 'monolith',
    mark: (main, accent) => (
      <>
        <path d="M2 4h9.5l5.5 16.5L14 28 2 4z" fill={main} />
        <path d="M30 4h-9.5L15 20.5 18 28 30 4z" fill={accent} />
        <polygon points="14,28 18,28 16,22" fill={main} />
      </>
    ),
    mono: (color) => <path fill={color} d="M2 4h9l5 15.5L21 4h9L18.5 28h-5L2 4z" />,
  },

  // 12. Ostrander Materials (rival) — Cleanroom silicon-wafer reticle O
  OSTR: {
    words: ['Ostrander', 'Materials'],
    deep: '#201559',
    deep2: '#30217A',
    brand: '#4930B8',
    accent: '#56C2E6',
    page: '#F2F0FC',
    line: '#D9D3F2',
    type: 'wide',
    report: 'tech',
    vivid: { from: '#1E1266', to: '#5B37E0', hot: '#5FDAF9', groups: ['#6642E0', '#EB8A22', '#1597AE'] },
    lockup: 'reticle',
    mark: (main, accent) => (
      <>
        <path
          d="M16 3a13 13 0 1 0 11.2 19.6l-4.5-2.6A7.8 7.8 0 1 1 20 9.3l2.6-4.5A12.9 12.9 0 0 0 16 3z"
          fill={main}
        />
        <circle cx="24.5" cy="11.5" r="3.6" fill={accent} />
        <circle cx="16" cy="16" r="2.2" fill={main} />
      </>
    ),
    mono: (color) => (
      <>
        <path
          fill={color}
          d="M16 3a13 13 0 1 0 11.2 19.6l-4.5-2.6A7.8 7.8 0 1 1 20 9.3l2.6-4.5A12.9 12.9 0 0 0 16 3z"
        />
        <circle cx="24.5" cy="11.5" r="3.4" fill={color} />
        <circle cx="16" cy="16" r="2.3" fill={color} />
      </>
    ),
  },

  // 13. Bramwell Adhesives (rival) — Industrial packing-tape roll & tear-off tab
  BRWL: {
    words: ['Bramwell', 'Adhesives'],
    deep: '#362110',
    deep2: '#4D3018',
    brand: '#6E431D',
    accent: '#E6A82E',
    page: '#F6F1EB',
    line: '#E4D8CA',
    type: 'plain',
    report: 'consumer',
    vivid: { from: '#3A210D', to: '#9C5719', hot: '#FFC043', groups: ['#B5601A', '#2460B8', '#12A0B8'] },
    lockup: 'stencil',
    mark: (main, accent) => (
      <>
        <path
          fillRule="evenodd"
          d="M15 4a11 11 0 1 0 0 22h14v-5.5H23.2A11 11 0 0 0 15 4zm0 6.2a4.8 4.8 0 1 1 0 9.6 4.8 4.8 0 0 1 0-9.6z"
          fill={main}
        />
        <rect x="19" y="20.5" width="10" height="5.5" fill={accent} />
      </>
    ),
    mono: (color) => (
      <path
        fill={color}
        fillRule="evenodd"
        d="M14.5 4a11 11 0 1 0 0 22H29v-5.5h-6A11 11 0 0 0 14.5 4zm0 6.2a4.8 4.8 0 1 1 0 9.6 4.8 4.8 0 0 1 0-9.6z"
      />
    ),
  },
};

/** A company without a mark yet: its initial, in the game's own green, wearing the industrial report style. */
const plain = (name: string): Brand => {
  const initial = name.trim()[0]?.toUpperCase() || 'C';
  return {
    words: [name, ''],
    deep: '#13231C',
    deep2: '#1D3229',
    brand: '#0E5A43',
    accent: '#E8B04B',
    page: '#EEF2EC',
    line: '#C9D3CB',
    type: 'plain',
    report: 'industrial',
    lockup: 'plain',
    mark: (main) => (
      <text x="16" y="25" textAnchor="middle" fontSize="26" fontWeight="800" fill={main}>
        {initial}
      </text>
    ),
    mono: (color) => (
      <text x="16" y="25" textAnchor="middle" fontSize="26" fontWeight="800" fill={color}>
        {initial}
      </text>
    ),
  };
};

export const brandOf = (c: { name: string; ticker: string }): Brand => BRANDS[c.ticker] ?? plain(c.name);

/** The company's colors, for the slides to wear. */
const vars = (b: Brand): Record<string, string> => ({
  '--b-deep': b.deep,
  '--b-deep2': b.deep2,
  '--b-brand': b.brand,
  '--b-accent': b.accent,
  '--b-page': b.page,
  '--b-line': b.line,
});

/** Groups beyond the first three: units your own labs open. */
const MORE = ['#C2528B', '#5E7A2E', '#6B7280'];
export function vividOf(b: Brand): Vivid {
  const v = b.vivid ?? { from: b.deep, to: b.brand, hot: b.accent, groups: ['#2F6BDE', '#E08A1E', '#8B4FCF'] };
  return { ...v, groups: [...v.groups, ...MORE] };
}

export const themeOf = (b: Brand): CSSProperties => vars(b) as CSSProperties;

/** Dress the whole game as a company, or take it off again. */
export function wear(b: Brand | null): void {
  const root = document.documentElement;
  const names = Object.keys(vars(plain('X')));
  for (const n of names) root.style.removeProperty(n);
  if (b) {
    for (const [n, v] of Object.entries(vars(b))) root.style.setProperty(n, v);
  }
  root.dataset.type = b?.type ?? 'plain';
  root.dataset.report = b?.report ?? 'industrial';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', b?.deep ?? '#13231C');
}

export function Mark({
  brand,
  size,
  on = 'light',
  className,
}: {
  brand: Brand;
  size?: number;
  on?: 'light' | 'dark' | 'ghost' | 'mono';
  className?: string;
}) {
  const useMono = on === 'mono' || (size !== undefined && size <= 22);
  const main =
    on === 'dark'
      ? '#ffffff'
      : on === 'ghost'
        ? brand.deep2
        : on === 'mono'
          ? 'currentColor'
          : brand.brand;
  const accent = brand.accent;

  return (
    <svg className={className} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      {useMono || on === 'ghost' ? brand.mono(main) : brand.mark(main, accent)}
    </svg>
  );
}

/** Mark and wordmark together, styled per company lockup. */
export function Logo({
  brand,
  size = 28,
  on = 'light',
}: {
  brand: Brand;
  size?: number;
  on?: 'light' | 'dark';
}) {
  const label = brand.words.join(' ').trim();
  const style = {
    fontSize: size * 0.52,
    '--logo-deep': brand.deep,
    '--logo-brand': brand.brand,
    '--logo-accent': brand.accent,
  } as CSSProperties;

  // Below this the second line would be too small to read, so the name stands alone.
  const small = size < 36;
  const primary = brand.words[0];
  const secondary = small ? '' : brand.words[1];

  if (brand.lockup === 'aperture' && !small) {
    return (
      <span className={`logo logo-aperture on-${on}`} style={style} role="img" aria-label={label}>
        <b aria-hidden="true">{primary}</b>
        <span className="logo-rule-row" aria-hidden="true">
          <Mark brand={brand} size={Math.max(23, Math.round(size * 0.52))} on={on} />
          <span className="logo-rule" />
          {secondary ? <i>{secondary}</i> : null}
        </span>
      </span>
    );
  }

  if (brand.lockup === 'wordmark') {
    return (
      <span className={`logo logo-wordmark on-${on}`} style={style} role="img" aria-label={label}>
        <b aria-hidden="true">{primary}</b>
        <span className="logo-bond" aria-hidden="true">
          <span className="logo-bond-line" />
          <span className="logo-bond-accent" />
          <span className="logo-bond-line" />
        </span>
        {secondary ? <i aria-hidden="true">{secondary}</i> : null}
      </span>
    );
  }

  if (brand.lockup === 'kinetic') {
    return (
      <span className={`logo logo-kinetic on-${on}`} style={style} role="img" aria-label={label}>
        <Mark brand={brand} size={size} on={on} />
        <b aria-hidden="true">{primary}</b>
        {secondary ? (
          <>
            <span className="logo-pipe" aria-hidden="true" />
            <i aria-hidden="true">{secondary}</i>
          </>
        ) : null}
      </span>
    );
  }

  if (brand.lockup === 'monolith') {
    return (
      <span className={`logo logo-monolith on-${on}`} style={style} role="img" aria-label={label}>
        <span className="logo-top" aria-hidden="true">
          <Mark brand={brand} size={Math.round(size * 0.9)} on={on} />
          <b>{primary}</b>
        </span>
        {secondary ? <span className="logo-rule" aria-hidden="true" /> : null}
        {secondary ? <i aria-hidden="true">{secondary}</i> : null}
      </span>
    );
  }

  if (brand.lockup === 'stencil') {
    const iconOn = on === 'dark' ? 'light' : 'dark';
    return (
      <span className={`logo logo-stencil on-${on}`} style={style} role="img" aria-label={label}>
        <span className="logo-top" aria-hidden="true">
          <Mark brand={brand} size={Math.round(size * 0.86)} on={iconOn} />
          <b>{primary}</b>
        </span>
        {secondary ? <i aria-hidden="true">{secondary}</i> : null}
      </span>
    );
  }

  return (
    <span className={`logo logo-${brand.lockup} on-${on}${small ? ' small' : ''}`} style={style} role="img" aria-label={label}>
      <Mark brand={brand} size={size} on={on} />
      <span className="logo-text" aria-hidden="true">
        <b>{primary}</b>
        {brand.lockup === 'arch' ? <span className="logo-bar" /> : null}
        {secondary ? <i>{secondary}</i> : null}
      </span>
    </span>
  );
}