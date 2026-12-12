// The coin's pulse: daily trading volume drawn as a strip-chart trace. Each beat is a day (or a
// week, for long lives) with trades; the line runs flat once nobody trades. Real CoinGecko OHLCV.

import { fmtDate, fmtUsd } from "@/lib/classify";

interface Props {
  chart: [number, number, number][];
  bornAt: string | null;
  diedAt: string | null;
  endAt: string;
  deceased: boolean;
  busiest: { at: string; volumeUsd: number } | null;
  height?: number;
  compact?: boolean;
}

const W = 640;

export function Pulse({ chart, bornAt, diedAt, endAt, deceased, busiest, height = 132, compact = false }: Props) {
  const H = height;
  const base = Math.round(H * 0.6);
  const end = Date.parse(endAt) / 1000;
  const firstCandle = chart.length ? chart[0][0] : end - 86_400 * 30;
  const born = bornAt ? Math.min(Date.parse(bornAt) / 1000, firstCandle) : firstCandle;
  const start = Math.min(born, end - 86_400 * 7);
  const span = Math.max(end - start, 86_400);
  const x = (t: number) => 12 + ((t - start) / span) * (W - 24);

  // Weekly beats for long lives, daily otherwise, so beats never pile into a solid band.
  const days = span / 86_400;
  const bucket = days > 120 ? 7 * 86_400 : 86_400;
  const beats = new Map<number, number>();
  for (const [t, , v] of chart) {
    const k = Math.floor((t - start) / bucket);
    beats.set(k, (beats.get(k) ?? 0) + (v || 0));
  }
  const vmax = Math.max(1, ...beats.values());
  const amp = (v: number) => (Math.log10(1 + v) / Math.log10(1 + vmax)) * (base - 10);

  const keys = [...beats.keys()].filter((k) => (beats.get(k) ?? 0) > 0).sort((a, b) => a - b);
  let d = `M ${x(start).toFixed(1)} ${base}`;
  for (const k of keys) {
    const cx = x(start + (k + 0.5) * bucket);
    const a = amp(beats.get(k)!);
    const w = Math.max(1.6, Math.min(5, (W / (span / bucket)) * 0.32));
    d += ` L ${(cx - 2 * w).toFixed(1)} ${base}`;
    d += ` L ${(cx - w).toFixed(1)} ${(base + a * 0.16).toFixed(1)}`;
    d += ` L ${cx.toFixed(1)} ${(base - a).toFixed(1)}`;
    d += ` L ${(cx + w).toFixed(1)} ${(base + a * 0.3).toFixed(1)}`;
    d += ` L ${(cx + 2 * w).toFixed(1)} ${base}`;
  }
  const lastBeatX = keys.length ? x(start + (keys[keys.length - 1] + 1) * bucket) : x(start);
  // Quiet days after the last recorded volume still count as life, up to the last trade.
  const flatFrom = Math.min(deceased && diedAt ? Math.max(lastBeatX, x(Date.parse(diedAt) / 1000)) : lastBeatX, W - 12);
  d += ` L ${flatFrom.toFixed(1)} ${base}`;
  const lifeD = d;
  const flatD = `M ${flatFrom.toFixed(1)} ${base} L ${(W - 12).toFixed(1)} ${base}`;
  const live = `${lifeD} L ${(W - 12).toFixed(1)} ${base}`;

  const busiestX = busiest ? x(Date.parse(busiest.at) / 1000 + 43_200) : null;
  const deathX = deceased && diedAt ? Math.min(Math.max(x(Date.parse(diedAt) / 1000), 12), W - 12) : null;

  return (
    <figure className="m-0">
      {(busiest || (deceased && diedAt)) && (
        <div className="mb-1.5 flex flex-wrap justify-between gap-x-4 gap-y-0.5 font-mono text-[12px] leading-snug">
          {busiest ? (
            <span className="text-ink-soft">
              Busiest day: {fmtUsd(busiest.volumeUsd)} traded, {fmtDate(busiest.at)}
            </span>
          ) : (
            <span />
          )}
          {deceased && diedAt && <span className="font-bold text-stamp">Flat since {fmtDate(diedAt)}</span>}
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Daily trading volume from ${fmtDate(bornAt)} to ${fmtDate(endAt)}`}>
        <defs>
          <pattern id="minor" width="8" height="8" patternUnits="userSpaceOnUse">
            <path d="M 8 0 L 0 0 0 8" fill="none" stroke="var(--color-rule)" strokeWidth="0.5" />
          </pattern>
          <pattern id="major" width="40" height="40" patternUnits="userSpaceOnUse">
            <rect width="40" height="40" fill="url(#minor)" />
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="var(--color-rule-strong)" strokeWidth="0.7" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#major)" opacity="0.75" />
        {deceased ? (
          <>
            <path d={lifeD} pathLength={1} className="trace-draw" fill="none" stroke="var(--color-ink)" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
            <path d={flatD} fill="none" stroke="var(--color-stamp)" strokeWidth="2" strokeLinecap="round" />
          </>
        ) : (
          <path d={live} pathLength={1} className="trace-draw" fill="none" stroke="var(--color-ink)" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
        )}
        {busiestX !== null && busiest && (
          <line x1={busiestX} x2={busiestX} y1={4} y2={base - amp(busiest.volumeUsd) - 4} stroke="var(--color-ink-faint)" strokeWidth="1" strokeDasharray="3 3" />
        )}
        {deathX !== null && <line x1={deathX} x2={deathX} y1={base - 18} y2={base + 18} stroke="var(--color-stamp)" strokeWidth="2" />}
      </svg>
      <figcaption className="mt-1.5 flex justify-between gap-3 font-mono text-[11.5px] text-ink-faint">
        <span>{fmtDate(bornAt ?? new Date(start * 1000).toISOString())}</span>
        {!compact && <span className="hidden text-center sm:inline">{bucket > 86_400 ? "one beat per week of trading" : "one beat per day of trading"}</span>}
        <span>{fmtDate(endAt)}</span>
      </figcaption>
    </figure>
  );
}
