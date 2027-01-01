/** The livelier earnings slides (docs/PLAYTEST.md, December 31): one chart for one point. What they say comes from game/show.ts. */
import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import type { DeckData, GuideTrack, Highlights, SalesSlide, UnitSlide } from '../../../game/deck';
import type { Glyph } from '../../../data/products';
import { pct, pctDelta } from '../../../game/format';
import type { DeckShow, MixRow, Mood, Point, ProductCard, StrategyShow } from '../../../game/show';
import { Logo, vividOf, type Brand } from '../brand';

/** Whether the phone is open. It can change while a slide is up. */
const WIDE = '(min-width: 640px)';
export const useWide = () =>
  useSyncExternalStore(
    (f) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener('change', f);
      return () => m.removeEventListener('change', f);
    },
    () => window.matchMedia(WIDE).matches,
  );

/** Whether a color needs dark text on it. */
const isPale = (hex: string) => [0.299, 0.587, 0.114].reduce((a, k, i) => a + k * parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16), 0) > 145;
export function livelyVars(b: Brand): CSSProperties {
  const v = vividOf(b);
  return { '--v-from': v.from, '--v-to': v.to, '--v-hot': v.hot, ...Object.fromEntries(v.groups.flatMap((c, i) => [[`--g${i}`, c], [`--g${i}-ink`, isPale(c) ? '#15161a' : '#ffffff']])) } as CSSProperties;
}
const groupColor = (slot: number) => `var(--g${Math.min(slot, 5)})`;
/** Where something comes in, in steps: its place in the queue. */
const turn = (i: number) => ({ '--i': i }) as CSSProperties;

// ------------------------------------------------------------------ icons and product logos

const GLYPH: Record<Glyph, ReactNode> = {
  drop: <path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z" />,
  bolt: <path d="M14 2 5 13.5h5.5L9 22l10-12.5h-6z" />,
  layers: <path d="m12 3 9 5-9 5-9-5zM3.5 12.2 12 17l8.500-4.800M3.500 16.200 12 21l8.500-4.800" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />,
  shield: <path d="M12 2.500 20 5v6.500c0 5-3.400 8.400-8 10-4.600-1.600-8-5-8-10V5z" />,
  hook: <path d="M12 3v9.500a4.500 4.500 0 1 0 4.500 4.500M8 3h8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />,
  roll: <path fillRule="evenodd" d="M11 3a8.500 8.500 0 1 0 0 17h10.500v-3H17A8.500 8.500 0 0 0 11 3zm0 5a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7z" />,
  snow: <path d="M12 2.500v19M3.800 7.200l16.400 9.600M20.200 7.200 3.800 16.800M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" />,
  wave: <path d="M2.500 8.500c3-4 6.300-4 9.500 0s6.500 4 9.500 0M2.500 16c3-4 6.300-4 9.500 0s6.500 4 9.500 0" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />,
  lens: <path fillRule="evenodd" d="M12 5c5 0 8.500 3.800 10.500 7-2 3.200-5.500 7-10.500 7S3.500 15.200 1.500 12C3.500 8.800 7 5 12 5zm0 3.200a3.800 3.800 0 1 0 0 7.600 3.800 3.800 0 0 0 0-7.600z" />,
  spark: <path d="M12 1.500 14.500 9.500 22.500 12l-8 2.500L12 22.500 9.500 14.500 1.500 12l8-2.500z" />,
  mask: <path fillRule="evenodd" d="M4 7c5-2.500 11-2.500 16 0v5.500c0 4.500-4 7.500-8 7.500s-8-3-8-7.500zm8 2.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM1 9.500h3v2H1zm19 0h3v2h-3z" />,
  brick: <path d="M3 5h8v6H3zm10 0h8v6h-8zM3 13h4v6H3zm6 0h8v6H9zm10 0h2v6h-2z" />,
  pad: <path fillRule="evenodd" d="M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zm1.500 4v2h9V8zm0 5v2h6v-2z" />,
  link: <path d="M10 8H7.500a4 4 0 0 0 0 8H10m4-8h2.500a4 4 0 0 1 0 8H14m-5.500-4h7" fill="none" stroke="currentColor" strokeWidth="2.800" strokeLinecap="round" />,
  flame: <path d="M12.500 2c1 4 6 6.500 6 12a6.500 6.500 0 0 1-13 0c0-3 1.500-4.500 2.500-6.500.5 1.500 1.200 2.300 2 2.500C9.800 7 10.500 4 12.500 2z" />,
};
const BADGE = [
  <circle key="c" cx="32" cy="32" r="30" />,
  <path key="h" d="M32 2 58 17v30L32 62 6 47V17z" />,
  <rect key="s" x="3" y="3" width="58" height="58" rx="17" />,
  <path key="a" d="M4 60V32a28 28 0 0 1 56 0v28z" />,
  <path key="l" d="M4 24A20 20 0 0 1 24 4h36v36a20 20 0 0 1-20 20H4z" />,
];
const hash = (x: string) => [...x].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/** A product's own small logo: a badge in its group's color with its picture on it. */
export function ProductLogo({ p, size, dark }: { p: Pick<ProductCard, 'name' | 'glyph' | 'slot' | 'kind'>; size: number; dark?: boolean }) {
  const n = hash(p.name);
  return (
    <svg className="p-logo" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={`${p.name} logo`}>
      <g fill={p.kind === 'flop' ? '#7d808c' : dark ? '#ffffff' : groupColor(p.slot)}>{BADGE[n % BADGE.length]}</g>
      <g transform="translate(14 14) scale(1.5)" fill="currentColor" color={dark ? 'var(--v-from)' : '#ffffff'}>{GLYPH[p.glyph]}</g>
      {p.kind === 'flop' ? null : <circle cx="54" cy="10" r="6" fill="var(--v-hot)" stroke={dark ? 'var(--v-from)' : '#ffffff'} strokeWidth="2.500" />}
    </svg>
  );
}

const LINE = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const PICTURE: Record<string, ReactNode> = {
  sales: <path {...LINE} d="M4 8h16l-1.500 12h-13zM8.500 8a3.500 3.500 0 0 1 7 0" />,
  organic: <path {...LINE} d="M12 21v-9M12 14c-5 0-7-3-7-7 5 0 7 3 7 7zm0-3c0-4 2.500-6.500 7-6.500 0 4.500-2.500 6.500-7 6.500z" />,
  margin: <path {...LINE} d="M12 3a9 9 0 1 0 9 9h-9zM15.500 3.500A8 8 0 0 1 20.500 8.500h-5z" />,
  eps: <path {...LINE} d="M3 17l6-6 4 4 8-9M15 6h6v6" />,
  cash: <path {...LINE} d="M3 6.500h18v11H3zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM6 12h.01M18 12h.01" />,
  innovation: <path {...LINE} d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.5.400.500 1.100.500 1.600h6c0-.5 0-1.200.5-1.600A6 6 0 0 0 12 3z" />,
  lowCost: <path {...LINE} d="M3 20V10l5 3.500V10l5 3.500V6h3l1 14zM19 4v7m-2.500-2.500L19 11l2.500-2.500" />,
  premium: <path {...LINE} d="M6.500 4h11L22 9.500 12 21 2 9.500zM2 9.500h20M9 9.500 12 21l3-11.500" />,
  acquirer: <path {...LINE} d="M9 12a6 6 0 1 0 0-.01M15 12a6 6 0 1 0 0-.01" transform="translate(-3 0)" />,
  strategyCash: <path {...LINE} d="M4 8c0-1.700 3.600-3 8-3s8 1.300 8 3-3.600 3-8 3-8-1.300-8-3zv8c0 1.700 3.600 3 8 3s8-1.300 8-3V8M4 12c0 1.700 3.600 3 8 3s8-1.300 8-3" />,
};
const Pic = ({ id, size = 22 }: { id: string; size?: number }) => (
  <svg className="pic" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    {PICTURE[id]}
  </svg>
);

// ------------------------------------------------------------------ the cover

/** The weather of the quarter, drawn behind the number. */
function Scene({ mood }: { mood: Mood }) {
  if (mood === 'record' || mood === 'launch')
    return (
      <svg className="scene" viewBox="0 0 400 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <g className="rays" fill="var(--v-hot)">
          {Array.from({ length: 16 }, (_, i) => (
            <path key={i} d="M200 210 188 -240h24z" transform={`rotate(${i * 22.5} 200 210)`} opacity={i % 2 ? 0.1 : 0.2} />
          ))}
        </g>
        {mood === 'record' ? (
          <g transform="translate(56 92)">
            <path className="hill" style={turn(0)} d="M-280 660 70 250l390 410z" fill="var(--v-from)" opacity="0.45" />
            <path className="hill" style={turn(1)} d="M-120 660 250 170l370 490z" fill="var(--v-from)" opacity="0.75" />
            <path className="hill" style={turn(1)} d="m250 170-36 47 20 14 18-16 20 18 16-14z" fill="#ffffff" />
            <g className="flag" style={turn(3)}>
              <path d="M250 172v-62" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" />
              <path d="M252 111h46l-12 14 12 14h-46z" fill="var(--v-hot)" />
            </g>
          </g>
        ) : (
          <g className="confetti">
            {[[330, 60, 1], [350, 190, 2], [46, 210, 0], [300, 300, 1], [96, 316, 2], [366, 330, 0], [30, 350, 1]].map(([x, y, c], i) => (
              <rect key={i} x={x} y={y} width="16" height="9" rx="2" transform={`rotate(${i * 47} ${x} ${y})`} fill={['var(--v-hot)', '#ffffff', 'var(--g2)'][c!]} style={turn(i % 4)} />
            ))}
          </g>
        )}
      </svg>
    );
  if (mood === 'miss')
    return (
      <svg className="scene" viewBox="0 0 400 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <g className="rain" stroke="#ffffff" strokeWidth="2.500" strokeLinecap="round" opacity="0.28">
          {Array.from({ length: 26 }, (_, i) => (
            <path key={i} d={`M${(i * 67) % 420} ${130 + ((i * 53) % 250)}l-9 26`} />
          ))}
        </g>
        <g fill="#ffffff" opacity="0.2">
          <path d="M210 118a34 34 0 0 1 10-66 52 52 0 0 1 98-6 38 38 0 0 1 22 72z" />
          <path d="M30 96a24 24 0 0 1 8-47 38 38 0 0 1 72-4 27 27 0 0 1 14 51z" opacity="0.7" />
        </g>
        <g className="fall"><path className="draw" pathLength="1" d="M-10 200l80 24 60-14 70 62 60-10 70 84 40 6" fill="none" stroke="var(--v-hot)" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" />
        <path className="late" d="M352 332l30 21-34 14z" fill="var(--v-hot)" /></g>
      </svg>
    );
  if (mood === 'deal')
    return (
      <svg className="scene" viewBox="0 0 400 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <g className="skyline">
          <g className="hill" style={turn(0)}>
            <path d="M-300 900V262h70v-44h60v30h70v-26h54v26h72v-40h52v66h38v-34h34v660z" fill="var(--v-from)" opacity="0.9" />
            <g fill="var(--v-hot)" opacity="0.75">
              {[[38, 224], [56, 224], [38, 246], [56, 268], [2, 266], [128, 258], [90, 294]].map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="8" height="11" />)}
            </g>
          </g>
          <g className="hill" style={turn(2)}>
            <path d="M700 330V250h-70v-36h-60v26h-80v-40h-46v26h-66v-46h-50v74h-34v-26h-40v102z" fill="#ffffff" opacity="0.92" />
            <g fill="var(--v-to)">
              {[[340, 196], [358, 196], [340, 218], [358, 240], [392, 244], [264, 246], [304, 272]].map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="8" height="11" />)}
            </g>
          </g>
          <path d="M-300 312H700V900H-300z" fill="var(--v-from)" />
          <path className="draw" pathLength="1" d="M148 292q55-64 108 0" fill="none" stroke="var(--v-hot)" strokeWidth="8" strokeLinecap="round" />
          <path className="late" d="M148 296h108M166 294v-16M184 294v-28M202 294v-33M220 294v-28M238 294v-16" stroke="var(--v-hot)" strokeWidth="4" />
        </g>
      </svg>
    );
  if (mood === 'recession')
    return (
      <svg className="scene" viewBox="0 0 400 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <path className="late" d="M306 176-40 92v92z" fill="var(--v-hot)" opacity="0.2" />
        <path className="late" d="M322 176 470 132v80z" fill="var(--v-hot)" opacity="0.2" />
        <path d="M302 192h26l12 178h-50z" fill="#ffffff" />
        <path d="M299.500 232h31l2.700 40h-36.400zM294.300 312h41.700l2.700 40h-47.200z" fill="var(--v-to)" />
        <path d="M296 192h38v-6h-6v-20l-13-13-13 13v20h-6z" fill="var(--v-from)" stroke="#ffffff" strokeWidth="3" />
        <circle cx="315" cy="176" r="7" fill="var(--v-hot)" />
        <path className="hill" style={turn(0)} d="M-300 344q35-26 70 0t70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0V700H-300z" fill="var(--v-to)" opacity="0.75" />
        <path className="hill" style={turn(1)} d="M-330 372q35-26 70 0t70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0 70 0V700H-330z" fill="var(--v-from)" />
      </svg>
    );
  return (
    <svg className="scene" viewBox="0 0 400 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <circle cx="296" cy="248" r="30" fill="var(--v-hot)" opacity="0.9" />
      <path d="M-300 900V290l110-34 90 44 90-32 80-8 90 40 110-50 150 54 280-40v696z" fill="var(--v-from)" opacity="0.6" />
      <path d="M-300 900V346l150-20 140 24 120 16 130-30 170 34 290-30v560z" fill="var(--v-from)" />
    </svg>
  );
}

export function MoodCover({ d, show, brand }: { d: DeckData; show: DeckShow; brand: Brand }) {
  const { cover: c } = d;
  const launch = show.mood === 'launch' ? show.products.find((p) => p.kind === 'launch') : undefined;
  return (
    <div className="mc">
      <Scene mood={show.mood} />
      <div className="mc-top">
        <Logo brand={brand} on="dark" size={42} />
        <span className="cover-ticker">{d.company.ticker}</span>
      </div>
      <div className="mc-mid">
        <span className="mc-tag">{show.cover.tag}</span>
        {launch ? (
          <div className="mc-launch">
            <ProductLogo p={launch} size={124} dark />
            <strong>{launch.name}</strong>
            <span>{launch.what[0]!.toUpperCase() + launch.what.slice(1)}</span>
          </div>
        ) : (
          <div className="mc-eps">
            <span>Adjusted EPS</span>
            <strong>{c.eps}</strong>
          </div>
        )}
      </div>
      <div className="mc-foot">
        <p>{`${c.quarter} quarter results, year ${c.year}`}</p>
        <h1>{launch ? show.cover.note : show.cover.headline}</h1>
        <div className="mc-chips">
          {launch ? <span>Adjusted EPS <b>{c.eps}</b></span> : null}
          {show.cover.bid ? <span><b>{show.cover.bid}</b></span> : null}
          <span>{c.street}</span>
          {(show.mood === 'record' || show.mood === 'deal') && show.cover.note ? <span>{show.cover.note}</span> : null}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ trend lines

/** One line, its last point named, and the same quarter a year ago to read it against. */
function Line({ points, best, tall }: { points: Point[]; best?: boolean; tall?: number }) {
  const [w, h, l, r, top, bot] = [340, tall ?? 128, 14, 48, 26, 22];
  const vs = points.map((p) => p.value);
  const [hi, lo] = [Math.max(...vs), Math.min(...vs)];
  const pad = Math.max((hi - lo) * 0.18, Math.abs(hi) * 0.02, 0.005);
  const x = (i: number) => l + (i * (w - l - r)) / Math.max(1, points.length - 1);
  const y = (v: number) => top + ((hi + pad - v) / (hi - lo + 2 * pad)) * (h - top - bot);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join('');
  const last = points.length - 1;
  const ago = last - 4;
  const tag = (i: number, bold?: boolean) => {
    const p = points[i]!;
    // On the way down the line comes in from above, so the number moves to its right. Before a steep climb it moves to the left.
    const up = i < last && y(p.value) - y(points[i + 1]!.value) > 9;
    const down = !up && i > 0 && points[i - 1]!.value > p.value && y(p.value) - y(points[i - 1]!.value) > 5;
    return (
      <text x={x(i) + (down ? -4 : x(i) < 40 ? -8 : up ? 5 : 0)} y={y(p.value) - 11} textAnchor={down || x(i) < 40 ? 'start' : up ? 'end' : 'middle'} className={bold ? 'ln-now' : 'ln-then'}>
        {p.text}
      </text>
    );
  };
  return (
    <svg className="ln" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={points.map((p) => `${p.label} ${p.text}`).join(', ')}>
      <line x1={l} x2={w - r} y1={h - bot} y2={h - bot} className="axis" />
      <path className="ln-area" d={`${path}L${x(last)} ${h - bot}L${x(0)} ${h - bot}Z`} />
      <path className="ln-line draw" pathLength="1" d={path} />
      {ago >= 0 ? <circle cx={x(ago)} cy={y(points[ago]!.value)} r="4.500" className="ln-dot then" /> : null}
      <g className="late">
        {best ? <path transform={`translate(${x(last) - 11} ${y(points[last]!.value) - 11}) scale(.92)`} d="M12 1.500 15.300 8.500 23 9.500 17.400 14.800 18.800 22.500 12 18.800 5.200 22.500 6.600 14.800 1 9.500 8.700 8.500z" className="star" /> : <circle cx={x(last)} cy={y(points[last]!.value)} r="6" className="ln-dot" />}
        {tag(last, true)}
      </g>
      {ago >= 0 ? tag(ago) : null}
      {points.map((p, i) => (i === last || i === ago || (i === 0 && ago !== 1) ? <text key={p.label} x={x(i)} y={h - 5} textAnchor={i ? 'middle' : 'start'} className="tick">{p.label}</text> : null))}
    </svg>
  );
}

export function Trends({ h, show }: { h: Highlights; show: DeckShow }) {
  const wide = useWide();
  const m = (id: string) => h.metrics.find((x) => x.id === id)!;
  const chart = (id: 'sales' | 'eps', points: Point[]) => (
    <section className="card tr" data-testid="deck-metric" data-id={id}>
      <div className="tr-top">
        <span className="tr-name"><Pic id={id} />{m(id).label}</span>
        <span className={`pill ${m(id).tone}`}>{m(id).change}</span>
      </div>
      <strong className="big">{m(id).now}</strong>
      <Line points={points} {...(wide ? { tall: 290 } : {})} best={show.mood === 'record' && id === 'eps'} />
    </section>
  );
  return (
    <>
      <h1>{h.title}</h1>
      <div className="two">
        {chart('sales', show.sales)}
        {chart('eps', show.eps)}
      </div>
      <div className="tiles">
        {['organic', 'margin', 'cash'].map((id) => (
          <div key={id} data-testid="deck-metric" data-id={id}>
            <Pic id={id} />
            <strong>{m(id).now}</strong>
            <span>{id === 'margin' ? 'Operating margin' : m(id).label}</span>
            {m(id).change ? <b className={m(id).tone}>{m(id).change}</b> : null}
          </div>
        ))}
      </div>
      {h.reported ? <p className="reported" data-testid="reported-line">{h.reported}</p> : null}
    </>
  );
}

// ------------------------------------------------------------------ products

export function Products({ show }: { show: DeckShow }) {
  const wide = useWide();
  const [lead, ...rest] = show.products;
  const news = show.news ?? [];
  const title =
    !lead ? (news.length === 1 ? `News from ${news[0]!.name}` : 'News from our new businesses')
    : lead!.kind === 'flop' ? `${lead!.name} didn’t make it${show.products.some((p) => p.kind === 'launch') ? `, but ${show.products.find((p) => p.kind === 'launch')!.name} did` : ''}`
    : lead!.kind === 'launch' ? `${lead!.name} is out, and ${lead!.value.startsWith('+') ? `added ${lead!.value.slice(1)} of sales` : 'selling'}`
    : lead!.kind === 'new' ? `${lead!.name} is new this quarter`
    : `${lead!.group} grew ${lead!.value.replace('+', '')}${/before deals/.test(lead!.label) ? ' before deals' : ''}, with ${lead!.name} its best seller`;
  return (
    <>
      <h1>{title}</h1>
      <div className={`prods n${show.products.length}`}>
        {show.products.map((p, i) => (
          <article key={p.name} className={`card prod ${p.kind}${i ? '' : ' lead'}`} style={{ ...turn(i), '--c': groupColor(p.slot) } as CSSProperties} data-testid="product" data-kind={p.kind}>
            <header>
              <ProductLogo p={p} size={i ? 54 : 76} />
              <div>
                <span className="prod-tag">{p.kind === 'flop' ? '✕ ' : ''}{p.tag}</span>
                <h2>{p.name}</h2>
                <small>{p.what[0]!.toUpperCase() + p.what.slice(1)} · {p.group}</small>
              </div>
            </header>
            <p className="prod-num"><strong>{p.value}</strong><span>{p.label}</span></p>
            {p.steps && (p.kind === 'flop' || !i) ? (
              <ol className="prod-steps">
                {p.steps.map((s) => <li key={s.text} className={s.state}><i aria-hidden="true">{s.state === 'done' ? '✓' : s.state === 'failed' ? '✕' : ''}</i>{s.text}</li>)}
              </ol>
            ) : null}
            {p.sales && p.sales.length > 2 && !(show.products.length + news.length > 2 && i) ? <figure className="prod-line-chart"><figcaption>{p.group} sales</figcaption><Line points={p.sales} tall={!wide ? 104 : show.products.length > 1 ? 210 : 128} /></figure> : null}
            {p.line ? <p className="prod-line">{p.line}</p> : null}
          </article>
        ))}
      </div>
      {news.map((n) => (
        <section key={n.name + n.text} className={`card prod-news ${n.tone}`} data-testid="venture-moment">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">{GLYPH.spark}</svg>
          <p><b>{n.name}.</b> {n.text}</p>
        </section>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ sales by group, and growth against margin

const polar = (r: number, a: number) => `${(110 + r * Math.sin(a)).toFixed(2)} ${(110 - r * Math.cos(a)).toFixed(2)}`;
function Donut({ rows, total }: { rows: MixRow[]; total: string }) {
  const sum = rows.reduce((a, r) => a + r.sales, 0);
  let at = 0;
  return (
    <svg className="donut" viewBox="0 0 220 220" role="img" aria-label={rows.map((r) => `${r.name} ${r.share}`).join(', ')}>
      {rows.map((r, i) => {
        const [a, b] = [at + 0.014, (at += (2 * Math.PI * r.sales) / sum) - 0.014];
        const mid = (a + b) / 2;
        const wide = b - a > Math.PI ? 1 : 0;
        return (
          <g key={r.id} className="arc" style={turn(i)}>
            <path d={`M${polar(104, a)}A104 104 0 ${wide} 1 ${polar(104, b)}L${polar(64, b)}A64 64 0 ${wide} 0 ${polar(64, a)}Z`} fill={groupColor(r.slot)} />
            {b - a > 0.4 ? <text x={110 + 84 * Math.sin(mid)} y={115 - 84 * Math.cos(mid)} textAnchor="middle" style={{ fill: `var(--g${Math.min(r.slot, 5)}-ink)` }}>{r.share}</text> : null}
          </g>
        );
      })}
      <text x="110" y="112" textAnchor="middle" className="donut-total">{total}</text>
      <text x="110" y="132" textAnchor="middle" className="donut-word">total sales</text>
    </svg>
  );
}
const Dot = ({ slot }: { slot: number }) => <i className="dot" style={{ background: groupColor(slot) }} aria-hidden="true" />;

export function SalesMix({ v, show }: { v: SalesSlide; show: DeckShow }) {
  return (
    <>
      <h1>{v.title}</h1>
      <div className="split mix">
        <Donut rows={show.mix} total={show.total} />
        <div>
          <table className={`tidy${show.mix.length > 4 ? ' dense' : ''}`} data-testid="sales-groups">
            <thead><tr><th>Group</th><th>Sales</th><th>Growth</th></tr></thead>
            <tbody>
              {show.mix.map((r) => <tr key={r.id}><td><Dot slot={r.slot} />{r.name}</td><td>{r.text}</td><td className={r.tone}><b>{r.growth}</b></td></tr>)}
              <tr className="sum-row"><td>Company</td><td>{show.total}</td><td className={v.groups.at(-1)!.total.tone}><b>{v.groups.at(-1)!.total.text}</b></td></tr>
            </tbody>
          </table>
          <div className="why" data-testid="sales-why">
            {v.bars.filter((b) => b.value).map((b) => (
              <p key={b.id} data-testid="sales-bar" data-id={b.id} data-value={b.value}>
                <span>{b.label}</span>
                <strong className={b.value > 0 ? 'gain' : 'loss'}>{b.text}</strong>
                <small>{(b.notes.find((n) => n.tone === (b.value > 0 ? 'gain' : 'loss'))?.text ?? '').split(': ')[0]}</small>
              </p>
            ))}
          </div>
        </div>
      </div>
      {v.reported ? <p className="reported" data-testid="reported-line">{v.reported}</p> : null}
    </>
  );
}

/** Growth across, margin up, and sales as the size. The lines are the whole company. */
function Bubbles({ show }: { show: DeckShow }) {
  const wide = useWide();
  const [w, h, l, b, top] = [340, wide ? 480 : 274, 34, 34, 26];
  const rows = show.mix.filter((r) => r.organic !== undefined);
  const xs = [0, show.company.organic, ...rows.map((r) => r.organic!)];
  const ys = [0, show.company.margin, ...rows.map((r) => r.margin)];
  const range = (v: number[], p: number) => { const [a, z] = [Math.min(...v), Math.max(...v)]; const g = Math.max(0.02, (z - a) * p); return [a - g, z + g] as const; };
  const [x0, x1] = range(xs, 0.3);
  // Room at the top for a name over the highest bubble.
  const [y0, y1] = ((r) => [r[0], r[1] + 0.2 * (r[1] - r[0])] as const)(range(ys, 0.24));
  const x = (v: number) => l + ((v - x0) / (x1 - x0)) * (w - l - 6);
  const y = (v: number) => h - b - ((v - y0) / (y1 - y0)) * (h - b - top);
  const most = Math.max(...rows.map((r) => r.sales));
  // Each name goes where it touches no bubble and no other name: above, below, then either side.
  const spots = [...rows].sort((p, q) => q.sales - p.sales).map((r) => ({ r, cx: x(r.organic!), cy: y(r.margin), rad: 9 + 19 * Math.sqrt(r.sales / most), tx: 0, ty: 0 }));
  spots.forEach((s, i) => {
    const half = 3.9 * s.r.name.length;
    const tries = [[s.cx, s.cy - s.rad - 7], [s.cx, s.cy + s.rad + 16], [s.cx - s.rad - half - 6, s.cy + 5], [s.cx + s.rad + half + 6, s.cy + 5],
      ...[1, -1].flatMap((d) => [16, 32, 48].flatMap((far) => [0, 0.9, -0.9].map((side) => [s.cx + side * (s.rad + half), s.cy + d * (s.rad + far)])))] as [number, number][];
    const clear = ([tx, ty]: [number, number]) =>
      tx - half > l && tx + half < w && ty - 11 > top - 8 && ty < h - b
      && spots.every((o) => Math.hypot(Math.max(0, Math.abs(o.cx - tx) - half), Math.max(0, Math.abs(o.cy - ty + 5) - 7)) > o.rad + 1)
      && spots.slice(0, i).every((o) => Math.abs(o.tx - tx) > half + 3.9 * o.r.name.length + 4 || Math.abs(o.ty - ty) > 15);
    [s.tx, s.ty] = tries.find(clear) ?? tries[0]!;
  });
  const ticks = (a: number, z: number) => { const step = [0.02, 0.05, 0.1, 0.2, 0.5].find((s) => (z - a) / s <= 5) ?? 1; return Array.from({ length: 12 }, (_, i) => (Math.ceil(a / step) + i) * step).filter((t) => t <= z); };
  return (
    <svg className="bub" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={rows.map((r) => `${r.name}: growth ${pctDelta(r.organic!)}, margin ${pct(r.margin, 1)}`).join('; ')}>
      <rect x={x(0)} y={top} width={w - 6 - x(0)} height={h - b - top} className="grow-zone" />
      {ticks(x0, x1).map((t) => <g key={t}><line x1={x(t)} x2={x(t)} y1={top} y2={h - b} className={Math.abs(t) < 1e-9 ? 'zero' : 'grid'} /><text x={x(t)} y={h - b + 14} textAnchor="middle" className="tick">{pct(t)}</text></g>)}
      {ticks(y0, y1).map((t) => <g key={t}><line x1={l} x2={w - 6} y1={y(t)} y2={y(t)} className={Math.abs(t) < 1e-9 ? 'zero' : 'grid'} /><text x={l - 5} y={y(t) + 4} textAnchor="end" className="tick">{pct(t)}</text></g>)}
      <text x={w - 6} y={h - 4} textAnchor="end" className="axis-name">Organic growth →</text>
      <text x="0" y="12" className="axis-name">↑ Operating margin</text>
      {spots.map((s, i) => <circle key={s.r.id} className="bubble" style={{ ...turn(i), transformOrigin: `${s.cx}px ${s.cy}px` }} cx={s.cx} cy={s.cy} r={s.rad} fill={groupColor(s.r.slot)} />)}
      {spots.map((s) => {
        const far = Math.hypot(Math.max(0, Math.abs(s.cx - s.tx) - 3.9 * s.r.name.length), Math.max(0, Math.abs(s.cy - s.ty + 5) - 7)) > s.rad + 10;
        return far ? <line key={`${s.r.id}-to`} x1={s.cx} y1={s.cy} x2={s.tx} y2={s.ty - 4} className="lead late" /> : null;
      })}
      {spots.map((s) => <text key={s.r.id} x={s.tx} y={s.ty} textAnchor="middle" className="bub-name late">{s.r.name}</text>)}
    </svg>
  );
}

export function Groups({ show, units, detail, next = [], smaller }: { show: DeckShow; units: UnitSlide[]; /** Groups the next slide covers. */ next?: string[]; /** The slide for the small ones. */ smaller?: boolean; detail: (u: UnitSlide) => ReactNode }) {
  const rows = show.mix.filter((r) => r.organic !== undefined);
  const best = [...rows].sort((a, b) => b.organic! - a.organic!)[0]!;
  const rich = [...rows].sort((a, b) => b.margin - a.margin)[0]!;
  const falling = rows.every((r) => r.organic! < 0);
  // Groups that show the same growth share the headline.
  const level = rows.filter((r) => pct(r.organic!, 1) === pct(best.organic!, 1));
  const title = !falling && level.length > 1 ? `${level.length === rows.length ? 'Every group' : level.map((r) => r.name).join(' and ')} each grew ${pct(best.organic!, 1)}` : smaller ? `Of our smaller groups, ${best.name} grew fastest` : falling ? `Every group shrank; ${best.name} held up best` : best.id === rich.id ? `${best.name} grew fastest and earned the best margin` : `${best.name} grew fastest; ${rich.name} earned the best margin`;
  return (
    <>
      <h1>{title}</h1>
      <div className="split">
        <div className="card">
          <Bubbles show={show} />
          <p className="key">Bigger circle, bigger sales.</p>
        </div>
        <div className="folds">
          <div className="fold-head"><span>Tap a group for the reasons</span><span>Growth</span><span>Margin</span></div>
          {units.map((u) => {
            const r = show.mix.find((x) => x.id === u.id);
            if (!r) return null;
            return (
              <details key={u.id} className="unit-fold" name="group" data-testid="unit-fold" data-id={u.id}>
                <summary>
                  <span className="uf-name"><Dot slot={r.slot} /><span>{r.name}</span></span>
                  {r.organic === undefined ? <b>New</b> : <b className={r.organic < 0 ? 'loss' : 'gain'}>{pctDelta(r.organic)}</b>}
                  <b>{pct(r.margin, 1)}</b>
                </summary>
                <p className="uf-title">{u.title}.</p>
                {detail(u)}
              </details>
            );
          })}
          {next.length ? <p className="key">{next.join(' and ')} {next.length > 1 ? 'are' : 'is'} on the next slide.</p> : null}
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ costs

const PARTS = ['operating', 'cogs', 'sga', 'rd', 'depreciation'] as const;
export function Costs({ show }: { show: DeckShow }) {
  const c = show.costs;
  const wide = useWide();
  const [w, h, bot, top] = [340, wide ? 480 : 252, 40, 8];
  const tall = Math.max(1, ...c.columns.map((x) => PARTS.reduce((a, p) => a + Math.max(0, x[p]), 0)));
  const px = (v: number) => (v / tall) * (h - bot - top);
  const slot = w / c.columns.length;
  const cw = 46;
  return (
    <>
      <h1>{c.title}</h1>
      <div className="split">
        <div className="card">
          <p className="chart-name">Where each $1 of sales went. <span>Under each bar: <i className="dot c-operating" aria-hidden="true" />operating profit</span></p>
          <svg className="stack" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={c.columns.map((x) => `${x.label}: ${PARTS.map((p) => `${p} ${(100 * x[p]).toFixed(1)} cents`).join(', ')}`).join('; ')}>
            {c.columns.map((x, i) => {
              let at = h - bot;
              return (
                <g key={x.label} className={x.now ? 'now' : ''}>
                  <g className="rise" style={{ ...turn(i), transformOrigin: `0 ${h - bot}px` }}>
                    {PARTS.map((p) => {
                      const tallness = px(Math.max(0, x[p]));
                      if (tallness < 0.5) return null;
                      at -= tallness;
                      return <rect key={p} x={slot * (i + 0.5) - cw / 2} y={at + 1} width={cw} height={Math.max(1, tallness - 2)} rx="2.500" className={`c-${p}`} />;
                    })}
                  </g>
                  <text x={slot * (i + 0.5)} y={h - bot + 15} textAnchor="middle" className="kept">{(100 * x.operating).toFixed(1).replace('-', '−')}¢</text>
                  {x.now || i === 0 ? <text x={slot * (i + 0.5)} y={h - bot - px(Math.max(0, x.operating)) - px(x.cogs) / 2 + 4} textAnchor="middle" className="on-dark">{(100 * x.cogs).toFixed(1)}¢</text> : null}
                  <text x={slot * (i + 0.5)} y={h - 5} textAnchor="middle" className="tick">{x.label}</text>
                </g>
              );
            })}
          </svg>
        </div>
        <table className="tidy" data-testid="cost-lines">
          <thead><tr><th>This quarter</th><th>Total</th><th>Per $1</th><th>Change</th></tr></thead>
          <tbody>
            {c.lines.map((l) => (
              <tr key={l.id} className={l.id === 'operating' ? 'sum-row' : ''}>
                <td><i className={`dot c-${l.id}`} aria-hidden="true" />{l.label}</td><td>{l.now}</td><td>{l.share}</td><td className={l.tone}><b>{l.change}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ the main strategy

export function Strategy({ v }: { v: StrategyShow }) {
  const wide = useWide();
  const [w, h, top, bot] = [340, wide ? 440 : 170, 24, 22];
  const vs = v.quarters.map((q) => q.value);
  const [hi, lo] = [Math.max(0.01, ...vs), Math.min(0, ...vs)];
  const y = (x: number) => top + ((hi - x) / (hi - lo)) * (h - top - bot - (lo < 0 ? 14 : 0));
  const slot = w / Math.max(4, v.quarters.length);
  return (
    <>
      <h1>{v.label}: {v.title}</h1>
      <div className="split">
        <div className="card">
          <p className="chart-name with-pic"><Pic id={v.id === 'cash' ? 'strategyCash' : v.id} size={26} />EPS it added or cost, by quarter</p>
          <svg className="cols" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={v.quarters.map((q) => `${q.label} ${q.text}`).join(', ')}>
            {v.quarters.map((q, i) => {
              const [a, b] = [y(Math.max(0, q.value)), y(Math.min(0, q.value))];
              const now = i === v.quarters.length - 1;
              return (
                <g key={q.label} className={now ? 'now' : ''}>
                  <rect className={`rise ${q.value < 0 ? 'neg' : 'pos'}`} style={{ ...turn(i), transformOrigin: `0 ${y(0)}px` }} x={slot * (i + 0.5) - 13} y={a} width="26" height={Math.max(2, b - a)} rx="4" />
                  <text x={slot * (i + 0.5)} y={q.value < 0 ? b + 13 : a - 6} textAnchor="middle" className="val">{q.value ? `${q.value > 0 ? '+' : '−'}${Math.abs(Math.round(100 * q.value))}¢` : '0'}</text>
                  <text x={slot * (i + 0.5)} y={h - 5} textAnchor="middle" className="tick">{q.label.replace(' ', '\u00a0')}</text>
                </g>
              );
            })}
            <line x1="0" x2={w} y1={y(0)} y2={y(0)} className="axis" />
          </svg>
        </div>
        <div>
          <div className="tiles strat">
            <div><strong className={v.tone}>{v.eps}</strong><span>EPS this quarter</span></div>
            <div><strong className={v.soFarTone}>{v.soFar}</strong><span>EPS since {v.since.replace(' ', '\u00a0')}</span></div>
            <div><strong>{v.sales}</strong><span>sales this quarter</span></div>
          </div>
          <section className="card meter-card">
            <p className="meter-top"><b>{pct(v.built)} lined up behind it</b>{Math.abs(v.aim - v.built) > 0.02 ? <span>heading for {pct(v.aim)}</span> : null}</p>
            <div className="meter" aria-hidden="true"><i className="grow-x" style={{ width: `${100 * v.built}%` }} /><u style={{ left: `${Math.min(99, 100 * v.aim)}%` }} /></div>
            <dl>
              {v.best ? <div><dt className="gain">✓ Helping most</dt><dd>{v.best}</dd></div> : null}
              {v.worst ? <div><dt className="loss">✕ Holding it back</dt><dd>{v.worst}</dd></div> : null}
            </dl>
          </section>
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ guidance

export function Gauge({ g }: { g: GuideTrack }) {
  const guide = Number(g.guide.replace(/[^\d.]/g, '')) || 1;
  const done = Math.max(0, Number(g.soFar.replace('−', '-').replace(/[^\d.-]/g, '')) / guide);
  const at = (f: number, r: number) => { const a = Math.PI * Math.min(1, f); return `${(150 - r * Math.cos(a)).toFixed(1)} ${(146 - r * Math.sin(a)).toFixed(1)}`; };
  return (
    <section className="card gauge" aria-label="Against your full-year guidance" data-testid="deck-guide">
      <p className="chart-name">Full-year EPS against our guide</p>
      <svg viewBox="0 0 300 172" role="img" aria-label={`${g.soFar} of ${g.guide}`}>
        <path d={`M${at(0, 118)}A118 118 0 0 1 ${at(1, 118)}`} className="g-track" />
        {done > 0.005 ? <path pathLength="1" d={`M${at(0, 118)}A118 118 0 0 1 ${at(done, 118)}`} className={`g-fill draw ${g.tone}`} /> : null}
        {g.pace ? <g className="late"><path d={`M${at(g.pace, 98)}L${at(g.pace, 138)}`} className="g-pace" /></g> : null}
        <text x="150" y="124" textAnchor="middle" className="g-num">{g.soFar}</text>
        <text x="150" y="146" textAnchor="middle" className="g-of">{g.done ? 'for the year' : 'so far'}</text>
        <text x="32" y="167" textAnchor="middle" className="tick">$0</text>
        <text x="266" y="167" textAnchor="middle" className="g-end">{g.guide}</text>
      </svg>
      <p>{g.verdict ? <b className={g.tone}>{g.verdict} </b> : null}{g.text}{g.pace ? ' The black mark is where last year stood by now.' : ''}</p>
    </section>
  );
}
