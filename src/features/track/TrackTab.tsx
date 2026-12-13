import { useEffect, useMemo, useState } from 'react';
import { Camera, FileText, Plus, Stethoscope } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { getFoodRevisitRecommendations } from '@/domain/alerts';
import { calculatePercentile, getReferenceCurve } from '@/domain/percentiles';
import { compressImageToBlob } from '@/domain/photoCompression';
import { diffMinutesUtc, formatDurationMinutes, formatLocalTime, getChildAgeInfo, getLocalDateKey } from '@/domain/time';
import type { GrowthMetric } from '@/domain/percentiles';
import type { BreastSide, FoodReactionType, PoopColor, PoopConsistency, PoopSize, SicknessPhoto, WetLevel } from '@/types/models';

const POOP_COLORS: { id: PoopColor; label: string; hex: string; flag?: boolean }[] = [
  { id: 'yellow', label: 'Yellow', hex: '#FACC15' },
  { id: 'mustard', label: 'Mustard', hex: '#CA8A04' },
  { id: 'green', label: 'Green', hex: '#4D7C0F' },
  { id: 'brown', label: 'Brown', hex: '#78350F' },
  { id: 'dark', label: 'Dark (!)', hex: '#27272A', flag: true },
  { id: 'pale', label: 'Pale (!)', hex: '#E5E7EB', flag: true },
  { id: 'red', label: 'Red (!)', hex: '#DC2626', flag: true }
];

export function TrackTab({ initialSub = 'trends' }: { initialSub?: string }) {
  const {
    activeChild,
    settings,
    sleeps,
    feeds,
    pumpings,
    nappies,
    growths,
    sicknesses,
    temperatures,
    loadEpisodePhotos,
    routineLogs,
    routines,
    foods,
    addNappy,
    updateSleep,
    deleteSleep,
    updateFeed,
    deleteFeed,
    deleteNappy,
    deleteFood,
    addGrowth,
    addTemperature,
    addSicknessEpisode,
    addSicknessPhoto,
    addFoodEntry,
    addPumpingLog
  } = useApp();

  const [sub, setSub] = useState(initialSub);
  const [doctorOpen, setDoctorOpen] = useState(false);
  const [trendRange, setTrendRange] = useState<7 | 30>(7);
  const [historyLimit, setHistoryLimit] = useState(15);
  const [episodePhotos, setEpisodePhotos] = useState<(SicknessPhoto & { previewUrl: string })[]>([]);

  // Nappy form state
  const [wet, setWet] = useState<WetLevel>('normal');
  const [hasPoop, setHasPoop] = useState(true);
  const [poopConsistency, setPoopConsistency] = useState<PoopConsistency>('soft');
  const [poopColor, setPoopColor] = useState<PoopColor>('mustard');
  const [poopSize, setPoopSize] = useState<PoopSize>('medium');

  // Growth form state
  const [growthMetric, setGrowthMetric] = useState<GrowthMetric>('weight');
  const [growthDate, setGrowthDate] = useState(getLocalDateKey());
  const [wKg, setWKg] = useState('');
  const [lCm, setLCm] = useState('');
  const [hCm, setHCm] = useState('');

  // Food form state
  const [foodName, setFoodName] = useState('');
  const [foodRating, setFoodRating] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [foodReaction, setFoodReaction] = useState<FoodReactionType>('none');
  const [foodNotes, setFoodNotes] = useState('');

  // Sickness form state
  const [epTitle, setEpTitle] = useState('');
  const [tempInput, setTempInput] = useState('37.8');
  const [photoCaption, setPhotoCaption] = useState('');

  // Pumping form state
  const [pumpMl, setPumpMl] = useState('120');
  const [pumpSide, setPumpSide] = useState<BreastSide>('both');

  if (!activeChild) return null;

  const age = getChildAgeInfo(activeChild);
  const subs = [
    { id: 'trends', label: 'Trends' },
    { id: 'nappies', label: 'Nappies' },
    { id: 'growth', label: 'Growth' },
    { id: 'food', label: 'Food' },
    { id: 'sickness', label: 'Sickness' },
    ...(settings.pumpingEnabled ? [{ id: 'pumping', label: 'Pumping' }] : [])
  ];

  // Today's summaries (Adelaide local date safe)
  const todayPrefix = getLocalDateKey();
  const todayFeeds = feeds.filter((f) => getLocalDateKey(f.startUtc) === todayPrefix);
  const todayFormulaMl = todayFeeds.reduce((s, f) => s + (f.amountMl ?? 0), 0);
  const todayBfCount = todayFeeds.filter((f) => f.mode === 'breast').length;
  const todayNappies = nappies.filter((n) => getLocalDateKey(n.timestampUtc) === todayPrefix);

  // Latest growth + percentiles calculated at measurement date (zero age drift)
  const sortedGrowths = [...growths].sort((a, b) => a.date.localeCompare(b.date));
  const latestGrowth = sortedGrowths[sortedGrowths.length - 1];
  const ageAtLatestGrowth = latestGrowth
    ? getChildAgeInfo(activeChild, new Date(`${latestGrowth.date}T00:00:00Z`)).correctedMonths
    : age.correctedMonths;
  const weightPct = latestGrowth?.weightKg
    ? calculatePercentile('weight', activeChild.sex, ageAtLatestGrowth, latestGrowth.weightKg)
    : null;
  const lengthPct = latestGrowth?.lengthCm
    ? calculatePercentile('length', activeChild.sex, ageAtLatestGrowth, latestGrowth.lengthCm)
    : null;
  const headPct = latestGrowth?.headCm
    ? calculatePercentile('head', activeChild.sex, ageAtLatestGrowth, latestGrowth.headCm)
    : null;

  const revisitFoods = getFoodRevisitRecommendations(foods, todayPrefix);
  const sortedEpisodes = useMemo(
    () => [...sicknesses].sort((a, b) => Date.parse(b.startedAtUtc) - Date.parse(a.startedAtUtc)),
    [sicknesses]
  );
  const activeEpisode = sortedEpisodes[0];

  useEffect(() => {
    let active = true;
    let createdUrls: string[] = [];
    if (!activeEpisode) {
      setEpisodePhotos([]);
      return;
    }
    void loadEpisodePhotos(activeEpisode.id).then((list) => {
      if (!active) return;
      const withUrls = list.map((p) => {
        if (p.blob) {
          const url = URL.createObjectURL(p.blob);
          createdUrls.push(url);
          return { ...p, previewUrl: url };
        }
        return { ...p, previewUrl: p.dataUrl ?? '' };
      });
      setEpisodePhotos(withUrls);
    });
    return () => {
      active = false;
      for (const u of createdUrls) URL.revokeObjectURL(u);
    };
  }, [activeEpisode, loadEpisodePhotos]);

  const episodeTemps = useMemo(
    () =>
      [...temperatures]
        .filter((t) => !activeEpisode || !t.episodeId || t.episodeId === activeEpisode.id)
        .sort((a, b) => Date.parse(b.timestampUtc) - Date.parse(a.timestampUtc)),
    [temperatures, activeEpisode]
  );
  const recentRoutineLogs = useMemo(
    () => [...routineLogs].sort((a, b) => Date.parse(b.timestampUtc) - Date.parse(a.timestampUtc)),
    [routineLogs]
  );

  // Daily trend buckets (7d or 30d) for Sleep hours, Feed count, and Poop count
  const dailyTrend = useMemo(() => {
    const days: { dateKey: string; label: string; sleepHrs: number; feeds: number; poops: number }[] = [];
    const byKey = new Map<string, { dateKey: string; label: string; sleepHrs: number; feeds: number; poops: number }>();
    for (let i = trendRange - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = getLocalDateKey(d);
      const bucket = {
        dateKey: key,
        label: d.toLocaleDateString([], { weekday: 'short' }).slice(0, 2),
        sleepHrs: 0,
        feeds: 0,
        poops: 0
      };
      days.push(bucket);
      byKey.set(key, bucket);
    }
    const cutoffMs = Date.now() - (trendRange + 1) * 86400000;
    for (const s of sleeps) {
      if (!s.endUtc || Date.parse(s.startUtc) < cutoffMs) continue;
      const b = byKey.get(getLocalDateKey(s.startUtc));
      if (b) b.sleepHrs += diffMinutesUtc(s.startUtc, s.endUtc) / 60;
    }
    for (const f of feeds) {
      if (Date.parse(f.startUtc) < cutoffMs) continue;
      const b = byKey.get(getLocalDateKey(f.startUtc));
      if (b) b.feeds += 1;
    }
    for (const n of nappies) {
      if (!n.hasPoop || Date.parse(n.timestampUtc) < cutoffMs) continue;
      const b = byKey.get(getLocalDateKey(n.timestampUtc));
      if (b) b.poops += 1;
    }
    return days;
  }, [sleeps, feeds, nappies, trendRange]);

  const sortedSleeps = useMemo(
    () => [...sleeps].sort((a, b) => Date.parse(b.startUtc) - Date.parse(a.startUtc)),
    [sleeps]
  );
  const sortedFeeds = useMemo(
    () => [...feeds].sort((a, b) => Date.parse(b.startUtc) - Date.parse(a.startUtc)),
    [feeds]
  );
  const sortedNappies = useMemo(
    () => [...nappies].sort((a, b) => Date.parse(b.timestampUtc) - Date.parse(a.timestampUtc)),
    [nappies]
  );

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeEpisode) return;
    try {
      const blob = await compressImageToBlob(file);
      await addSicknessPhoto(activeEpisode.id, photoCaption.trim() || 'Symptom photo', blob);
      const list = await loadEpisodePhotos(activeEpisode.id);
      setEpisodePhotos(list.map((p) => ({ ...p, previewUrl: p.blob ? URL.createObjectURL(p.blob) : (p.dataUrl ?? '') })));
      setPhotoCaption('');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-3.5 text-[13px]">
      {/* Sub-navigation pills */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {subs.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSub(s.id)}
            className="btn-press px-3.5 py-2 rounded-full font-medium shrink-0 min-h-[44px]"
            style={
              sub === s.id
                ? { backgroundColor: 'var(--sleep)', color: '#ffffff' }
                : { backgroundColor: 'var(--card)', border: '1px solid var(--border)', color: 'var(--muted)' }
            }
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* TRENDS */}
      {sub === 'trends' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 tabular">
            <div className="surface-card rounded-2xl p-3.5">
              <div style={{ color: 'var(--muted)' }}>Today&apos;s Feeds</div>
              <div className="text-lg font-bold mt-1" style={{ color: 'var(--feed)' }}>
                {todayFormulaMl} mL {todayBfCount > 0 ? `+ ${todayBfCount} BF` : ''}
              </div>
              <div className="mt-0.5" style={{ color: 'var(--muted)' }}>{todayFeeds.length} sessions</div>
            </div>
            <div className="surface-card rounded-2xl p-3.5">
              <div style={{ color: 'var(--muted)' }}>Today&apos;s Nappies</div>
              <div className="text-lg font-bold mt-1" style={{ color: 'var(--nappy)' }}>
                {todayNappies.filter((n) => n.wet !== 'none').length} Wet · {todayNappies.filter((n) => n.hasPoop).length} Poop
              </div>
              <div className="mt-0.5" style={{ color: 'var(--muted)' }}>{nappies.length} total logged</div>
            </div>
          </div>

          {/* 7d / 30d Sleep, Feed & Poop Trend Chart */}
          <div className="surface-card rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[14px] font-semibold">Sleep, Feed &amp; Poop Trends</div>
                <div className="tabular" style={{ color: 'var(--muted)' }}>
                  Avg {(dailyTrend.reduce((a, d) => a + d.sleepHrs, 0) / dailyTrend.length).toFixed(1)}h sleep ·{' '}
                  {(dailyTrend.reduce((a, d) => a + d.feeds, 0) / dailyTrend.length).toFixed(1)} feeds ·{' '}
                  {(dailyTrend.reduce((a, d) => a + d.poops, 0) / dailyTrend.length).toFixed(1)} poops/day
                </div>
              </div>
              <div className="flex gap-1">
                {([7, 30] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setTrendRange(r)}
                    className="px-2.5 py-1 rounded-lg font-medium min-h-[40px]"
                    style={trendRange === r ? { backgroundColor: 'var(--sleep-bg)', color: 'var(--sleep)' } : { color: 'var(--muted)' }}
                  >
                    {r}d
                  </button>
                ))}
              </div>
            </div>
            <svg viewBox="0 0 320 96" className="w-full" role="img" aria-label="Sleep hours trend chart">
              {(() => {
                const maxH = Math.max(16, ...dailyTrend.map((d) => d.sleepHrs));
                const step = 280 / Math.max(1, dailyTrend.length - 1);
                const pts = dailyTrend
                  .map((d, idx) => `${(24 + idx * step).toFixed(1)},${(76 - (d.sleepHrs / maxH) * 62).toFixed(1)}`)
                  .join(' ');
                return (
                  <>
                    <polyline fill="none" stroke="var(--sleep)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={pts} />
                    {dailyTrend.map((d, idx) => {
                      const x = 24 + idx * step;
                      const y = 76 - (d.sleepHrs / maxH) * 62;
                      return (
                        <g key={d.dateKey}>
                          {trendRange === 7 && <circle cx={x} cy={y} r="3.5" fill="var(--sleep)" />}
                          {(trendRange === 7 || idx % 6 === 0 || idx === dailyTrend.length - 1) && (
                            <text x={x} y="92" textAnchor="middle" fill="var(--muted)" fontSize="11">
                              {trendRange === 7 ? d.label : d.dateKey.slice(5)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </>
                );
              })()}
            </svg>
          </div>

          <div className="surface-card rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-[14px] font-semibold">Sleep History ({sortedSleeps.length})</div>
              <span style={{ color: 'var(--muted)' }}>Newest first</span>
            </div>
            <div className="space-y-1.5 tabular">
              {sortedSleeps.slice(0, historyLimit).map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 py-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
                  <span className="capitalize font-medium">{s.kind} · {getLocalDateKey(s.startUtc)} {formatLocalTime(s.startUtc)}</span>
                  <div className="flex items-center gap-1.5">
                    <span style={{ color: 'var(--sleep)' }}>
                      {s.endUtc ? formatDurationMinutes(diffMinutesUtc(s.startUtc, s.endUtc)) : 'Running'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const curMins = s.endUtc ? diffMinutesUtc(s.startUtc, s.endUtc) : 60;
                        const val = window.prompt('Edit sleep duration in minutes:', String(curMins));
                        if (val && !Number.isNaN(Number(val)) && Number(val) > 0) {
                          const newEnd = new Date(Date.parse(s.startUtc) + Number(val) * 60000).toISOString();
                          void updateSleep(s.id, { endUtc: newEnd });
                        }
                      }}
                      className="px-2 py-1 rounded-lg surface-subtle text-[13px] min-h-[40px]"
                      style={{ color: 'var(--muted)' }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSleep(s.id)}
                      className="px-2 py-1 rounded-lg surface-subtle text-[13px] min-h-[40px]"
                      style={{ color: 'var(--muted)' }}
                    >
                      Del
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {sortedSleeps.length > historyLimit && (
              <button
                type="button"
                onClick={() => setHistoryLimit((n) => n + 20)}
                className="btn-press w-full py-2.5 rounded-xl surface-subtle font-medium min-h-[44px]"
              >
                Load more ({sortedSleeps.length - historyLimit} remaining)
              </button>
            )}
          </div>

          <div className="surface-card rounded-2xl p-3.5 space-y-2">
            <div className="text-[14px] font-semibold">Recent Feeds ({sortedFeeds.length}) &amp; Nappies ({sortedNappies.length})</div>
            <div className="space-y-1.5 tabular">
              {sortedFeeds.slice(0, 6).map((f) => (
                <div key={f.id} className="flex items-center justify-between gap-2 py-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
                  <span className="capitalize">{f.mode}{f.amountMl ? ` · ${f.amountMl} mL` : f.side ? ` (${f.side})` : ''} · {formatLocalTime(f.startUtc)}</span>
                  <div className="flex items-center gap-1.5">
                    {f.mode !== 'breast' && (
                      <button
                        type="button"
                        onClick={() => {
                          const val = window.prompt('Edit volume (mL):', String(f.amountMl ?? 150));
                          if (val && !Number.isNaN(Number(val)) && Number(val) > 0) {
                            void updateFeed(f.id, { amountMl: Number(val) });
                          }
                        }}
                        className="px-2 py-1 rounded-lg surface-subtle min-h-[40px]"
                        style={{ color: 'var(--muted)' }}
                      >
                        Edit
                      </button>
                    )}
                    <button type="button" onClick={() => deleteFeed(f.id)} className="px-2 py-1 rounded-lg surface-subtle min-h-[40px]" style={{ color: 'var(--muted)' }}>
                      Del
                    </button>
                  </div>
                </div>
              ))}
              {sortedNappies.slice(0, 6).map((n) => (
                <div key={n.id} className="flex items-center justify-between gap-2 py-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
                  <span className="capitalize">Wet: {n.wet}{n.hasPoop ? ` · Poop (${n.poopColor ?? ''}, ${n.poopConsistency ?? ''})` : ''} · {formatLocalTime(n.timestampUtc)}</span>
                  <button type="button" onClick={() => deleteNappy(n.id)} className="px-2 py-1 rounded-lg surface-subtle min-h-[40px]" style={{ color: 'var(--muted)' }}>
                    Del
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* NAPPIES */}
      {sub === 'nappies' && (
        <div className="space-y-3">
          <div className="surface-card rounded-2xl p-3.5 space-y-3">
            <h2 className="text-[14px] font-semibold">Log Nappy</h2>
            <div>
              <div className="mb-1.5" style={{ color: 'var(--muted)' }}>Wet (Pee)</div>
              <div className="grid grid-cols-4 gap-1.5">
                {(['none', 'light', 'normal', 'heavy'] as WetLevel[]).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWet(w)}
                    className="py-2 rounded-xl font-medium capitalize min-h-[44px]"
                    style={
                      wet === w
                        ? { backgroundColor: 'var(--nappy-bg)', color: 'var(--nappy)', border: '1px solid var(--nappy)' }
                        : { backgroundColor: 'var(--card-2)' }
                    }
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="font-medium">Includes Poop?</span>
              <button
                type="button"
                onClick={() => setHasPoop((p) => !p)}
                className="px-3.5 py-2 rounded-xl font-semibold min-h-[44px]"
                style={
                  hasPoop
                    ? { backgroundColor: 'var(--feed-bg)', color: 'var(--feed)' }
                    : { backgroundColor: 'var(--card-2)', color: 'var(--muted)' }
                }
              >
                {hasPoop ? 'Yes' : 'No'}
              </button>
            </div>

            {hasPoop && (
              <>
                <div>
                  <div className="mb-1.5" style={{ color: 'var(--muted)' }}>Consistency</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['watery', 'runny', 'mushy', 'soft', 'firm', 'hard'] as PoopConsistency[]).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setPoopConsistency(c)}
                        className="py-2 rounded-xl font-medium capitalize min-h-[44px]"
                        style={
                          poopConsistency === c
                            ? { backgroundColor: 'var(--feed-bg)', color: 'var(--feed)', border: '1px solid var(--feed)' }
                            : { backgroundColor: 'var(--card-2)' }
                        }
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5" style={{ color: 'var(--muted)' }}>Colour (swatch + label)</div>
                  <div className="flex flex-wrap gap-1.5">
                    {POOP_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setPoopColor(c.id)}
                        className="px-2.5 py-2 rounded-xl flex items-center gap-1.5 font-medium min-h-[44px]"
                        style={
                          poopColor === c.id
                            ? { backgroundColor: 'var(--card-2)', border: '1.5px solid var(--text)' }
                            : { backgroundColor: 'var(--card-2)', opacity: 0.85 }
                        }
                      >
                        <span className="w-3.5 h-3.5 rounded-full border border-white/25" style={{ backgroundColor: c.hex }} />
                        <span>{c.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5" style={{ color: 'var(--muted)' }}>Size</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['small', 'medium', 'large'] as PoopSize[]).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setPoopSize(sz)}
                        className="py-2 rounded-xl font-medium capitalize min-h-[44px]"
                        style={
                          poopSize === sz
                            ? { backgroundColor: 'var(--sleep-bg)', color: 'var(--sleep)', border: '1px solid var(--sleep)' }
                            : { backgroundColor: 'var(--card-2)' }
                        }
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() =>
                addNappy({
                  wet,
                  hasPoop,
                  poopConsistency: hasPoop ? poopConsistency : undefined,
                  poopColor: hasPoop ? poopColor : undefined,
                  poopSize: hasPoop ? poopSize : undefined
                })
              }
              className="btn-press w-full py-3 rounded-xl font-semibold text-[14px] min-h-[46px]"
              style={{ backgroundColor: 'var(--nappy)', color: '#111318' }}
            >
              Save Nappy
            </button>
          </div>
        </div>
      )}

      {/* GROWTH */}
      {sub === 'growth' && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 tabular text-center">
            <div className="surface-card rounded-2xl p-3">
              <div style={{ color: 'var(--muted)' }}>Weight</div>
              <div className="font-bold text-[15px] mt-0.5">{latestGrowth?.weightKg ?? '--'} kg</div>
              <div className="font-medium" style={{ color: 'var(--nappy)' }}>
                {weightPct ? `${weightPct.percentile}th (${weightPct.standard})` : '--'}
              </div>
            </div>
            <div className="surface-card rounded-2xl p-3">
              <div style={{ color: 'var(--muted)' }}>Length</div>
              <div className="font-bold text-[15px] mt-0.5">{latestGrowth?.lengthCm ?? '--'} cm</div>
              <div className="font-medium" style={{ color: 'var(--nappy)' }}>
                {lengthPct ? `${lengthPct.percentile}th` : '--'}
              </div>
            </div>
            <div className="surface-card rounded-2xl p-3">
              <div style={{ color: 'var(--muted)' }}>Head</div>
              <div className="font-bold text-[15px] mt-0.5">{latestGrowth?.headCm ?? '--'} cm</div>
              <div className="font-medium" style={{ color: 'var(--nappy)' }}>
                {headPct ? `${headPct.percentile}th` : '--'}
              </div>
            </div>
          </div>

          {/* WHO/CDC Reference Curve SVG (Weight / Length / Head) */}
          <div className="surface-card rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-semibold capitalize">{growthMetric}-for-Age (AU Blue Book)</span>
              <div className="flex gap-1">
                {(['weight', 'length', 'head'] as GrowthMetric[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setGrowthMetric(m)}
                    className="px-2.5 py-1 rounded-lg capitalize font-medium min-h-[40px]"
                    style={growthMetric === m ? { backgroundColor: 'var(--nappy-bg)', color: 'var(--nappy)' } : { color: 'var(--muted)' }}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            {(() => {
              const maxM = Math.max(6, Math.ceil(age.correctedMonths + 1));
              const curve = getReferenceCurve(growthMetric, activeChild.sex, maxM);
              const maxVal = Math.max(...curve.map((c) => c.p85)) * 1.1;
              const toX = (m: number) => 28 + (m / maxM) * 276;
              const toY = (v: number) => 122 - (v / maxVal) * 105;
              const pts = (key: 'p15' | 'p50' | 'p85') => curve.map((c) => `${toX(c.ageMonths).toFixed(1)},${toY(c[key]).toFixed(1)}`).join(' ');
              const valOf = (g: typeof sortedGrowths[number]) =>
                growthMetric === 'weight' ? g.weightKg : growthMetric === 'length' ? g.lengthCm : g.headCm;
              return (
                <svg viewBox="0 0 320 138" className="w-full" role="img" aria-label={`${growthMetric}-for-age percentile curve`}>
                  <polyline fill="none" stroke="var(--border)" strokeDasharray="4 3" strokeWidth="1.5" points={pts('p85')} />
                  <polyline fill="none" stroke="var(--muted)" strokeWidth="1.5" points={pts('p50')} />
                  <polyline fill="none" stroke="var(--border)" strokeDasharray="4 3" strokeWidth="1.5" points={pts('p15')} />
                  <text x="28" y="135" fill="var(--muted)" fontSize="11">Birth</text>
                  <text x="275" y="135" fill="var(--muted)" fontSize="11">{maxM}m</text>
                  {sortedGrowths
                    .filter((g) => valOf(g) !== undefined)
                    .map((g) => {
                      const gMonths = getChildAgeInfo(activeChild, new Date(`${g.date}T00:00:00Z`)).correctedMonths;
                      return (
                        <circle
                          key={g.id}
                          cx={toX(Math.min(maxM, gMonths))}
                          cy={toY(valOf(g)!)}
                          r="4.5"
                          fill="var(--nappy)"
                        />
                      );
                    })}
                </svg>
              );
            })()}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!wKg && !lCm && !hCm) return;
              await addGrowth({
                date: growthDate || todayPrefix,
                weightKg: wKg ? Number(wKg) : undefined,
                lengthCm: lCm ? Number(lCm) : undefined,
                headCm: hCm ? Number(hCm) : undefined
              });
              setWKg('');
              setLCm('');
              setHCm('');
            }}
            className="surface-card rounded-2xl p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-[14px] font-semibold">Add Measurement</div>
              <input type="date" value={growthDate} onChange={(e) => setGrowthDate(e.target.value)} aria-label="Measurement date" className="px-2.5 py-1.5 rounded-xl surface-subtle tabular min-h-[40px]" />
            </div>
            <div className="grid grid-cols-3 gap-2 tabular">
              <input type="number" step="0.01" value={wKg} onChange={(e) => setWKg(e.target.value)} placeholder="Weight kg" className="px-2.5 py-2.5 rounded-xl surface-subtle min-h-[44px]" />
              <input type="number" step="0.1" value={lCm} onChange={(e) => setLCm(e.target.value)} placeholder="Length cm" className="px-2.5 py-2.5 rounded-xl surface-subtle min-h-[44px]" />
              <input type="number" step="0.1" value={hCm} onChange={(e) => setHCm(e.target.value)} placeholder="Head cm" className="px-2.5 py-2.5 rounded-xl surface-subtle min-h-[44px]" />
            </div>
            <button type="submit" className="btn-press w-full py-2.5 rounded-xl font-semibold min-h-[44px]" style={{ backgroundColor: 'var(--nappy)', color: '#111318' }}>
              Save Growth Record
            </button>
          </form>
        </div>
      )}

      {/* FOOD REACTIONS */}
      {sub === 'food' && (
        <div className="space-y-3">
          {revisitFoods.length > 0 && (
            <div className="rounded-2xl p-3.5 space-y-1" style={{ backgroundColor: 'var(--warn-bg)', border: '1px solid var(--warn)' }}>
              <div className="font-semibold" style={{ color: 'var(--warn)' }}>Recommended to Revisit</div>
              <div>
                {revisitFoods.map((f) => `${f.foodName} (last rated ${f.rating}/5)`).join(', ')}
              </div>
            </div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!foodName.trim()) return;
              await addFoodEntry({
                foodName: foodName.trim(),
                dateTried: todayPrefix,
                rating: foodRating,
                reaction: foodReaction,
                notes: foodNotes.trim() || undefined,
                revisitAfterDays: foodRating <= 3 && foodReaction !== 'allergy' ? 7 : undefined
              });
              setFoodName('');
              setFoodNotes('');
            }}
            className="surface-card rounded-2xl p-3.5 space-y-2.5"
          >
            <div className="text-[14px] font-semibold">Log Food &amp; Reaction</div>
            <input required value={foodName} onChange={(e) => setFoodName(e.target.value)} placeholder="Food name (e.g. Avocado, Egg)" className="w-full px-3 py-2.5 rounded-xl surface-subtle text-[14px] min-h-[44px]" />
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: 'var(--muted)' }}>Like rating:</span>
              <div className="flex gap-1.5 tabular">
                {([1, 2, 3, 4, 5] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setFoodRating(r)}
                    className="w-10 h-10 rounded-xl font-semibold"
                    style={foodRating === r ? { backgroundColor: 'var(--sleep)', color: '#fff' } : { backgroundColor: 'var(--card-2)' }}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['none', 'sensitivity', 'allergy'] as FoodReactionType[]).map((rx) => (
                <button
                  key={rx}
                  type="button"
                  onClick={() => setFoodReaction(rx)}
                  className="py-2 rounded-xl font-medium capitalize min-h-[44px]"
                  style={
                    foodReaction === rx
                      ? { backgroundColor: rx === 'none' ? 'var(--nappy-bg)' : 'var(--alert-bg)', color: rx === 'none' ? 'var(--nappy)' : 'var(--alert)' }
                      : { backgroundColor: 'var(--card-2)' }
                  }
                >
                  {rx}
                </button>
              ))}
            </div>
            <input value={foodNotes} onChange={(e) => setFoodNotes(e.target.value)} placeholder="Notes (optional)" className="w-full px-3 py-2.5 rounded-xl surface-subtle min-h-[44px]" />
            <button type="submit" className="btn-press w-full py-2.5 rounded-xl font-semibold min-h-[44px]" style={{ backgroundColor: 'var(--sleep)', color: '#fff' }}>
              Save Food Entry
            </button>
          </form>

          <div className="space-y-2">
            {foods.slice(0, 30).map((f) => (
              <div key={f.id} className="surface-card rounded-2xl p-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[14px] truncate">{f.foodName}</div>
                  <div style={{ color: f.reaction === 'none' ? 'var(--muted)' : 'var(--alert)' }}>
                    {f.reaction === 'none' ? 'No reaction' : `Flagged: ${f.reaction}`} {f.notes ? `· ${f.notes}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="px-2.5 py-1 rounded-full font-semibold tabular" style={{ backgroundColor: 'var(--sleep-bg)', color: 'var(--sleep)' }}>
                    {f.rating} / 5
                  </span>
                  <button type="button" onClick={() => deleteFood(f.id)} className="px-2 py-1 rounded-lg surface-subtle min-h-[40px]" style={{ color: 'var(--muted)' }}>
                    Del
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SICKNESS & DOCTOR GALLERY */}
      {sub === 'sickness' && (
        <div className="space-y-3">
          {activeEpisode && (
            <div className="surface-card rounded-2xl p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-[14px]">{activeEpisode.title}</div>
                  <div style={{ color: 'var(--muted)' }}>{activeEpisode.notes ?? 'Active episode'}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setDoctorOpen(true)}
                  className="btn-press px-3 py-2 rounded-xl font-semibold flex items-center gap-1.5 min-h-[44px]"
                  style={{ backgroundColor: 'var(--sleep)', color: '#ffffff' }}
                >
                  <Stethoscope className="w-4 h-4" aria-hidden="true" /> Doctor View
                </button>
              </div>

              {/* Log Temperature */}
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.1"
                  value={tempInput}
                  onChange={(e) => setTempInput(e.target.value)}
                  aria-label="Temperature in Celsius"
                  className="w-28 px-3 py-2 rounded-xl surface-subtle tabular min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={() => addTemperature(Number(tempInput) || 37.5, activeEpisode.id)}
                  className="btn-press flex-1 py-2 rounded-xl font-semibold min-h-[44px]"
                  style={{ backgroundColor: 'var(--alert-bg)', color: 'var(--alert)' }}
                >
                  Log Temp (°C)
                </button>
              </div>

              {/* Upload Compressed Photo */}
              <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                <input
                  value={photoCaption}
                  onChange={(e) => setPhotoCaption(e.target.value)}
                  placeholder="Photo caption (e.g. Torso rash Day 2)"
                  className="w-full px-3 py-2 rounded-xl surface-subtle min-h-[44px]"
                />
                <label className="btn-press w-full py-2.5 rounded-xl surface-subtle font-semibold flex items-center justify-center gap-2 cursor-pointer min-h-[44px]">
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>Add Photo for Doctor Gallery</span>
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                </label>
              </div>

              {episodePhotos.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {episodePhotos.map((p) => (
                    <div key={p.id} className="surface-subtle rounded-xl p-2 space-y-1">
                      <img src={p.previewUrl} alt={p.caption} className="w-full h-24 object-cover rounded-lg" />
                      <div className="font-medium truncate">{p.caption}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!epTitle.trim()) return;
              await addSicknessEpisode(epTitle.trim());
              setEpTitle('');
            }}
            className="surface-card rounded-2xl p-3.5 flex gap-2"
          >
            <input value={epTitle} onChange={(e) => setEpTitle(e.target.value)} placeholder="New sickness / issue title..." className="flex-1 px-3 py-2 rounded-xl surface-subtle min-h-[44px]" />
            <button type="submit" className="btn-press px-3.5 py-2 rounded-xl font-semibold min-h-[44px]" style={{ backgroundColor: 'var(--sleep)', color: '#fff' }}>
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      )}

      {/* OPTIONAL PUMPING */}
      {sub === 'pumping' && settings.pumpingEnabled && (
        <div className="surface-card rounded-2xl p-3.5 space-y-3">
          <div className="text-[14px] font-semibold">Pumping &amp; Freezer Milk Stash</div>
          <div className="flex gap-2">
            <input type="number" value={pumpMl} onChange={(e) => setPumpMl(e.target.value)} className="w-28 px-3 py-2 rounded-xl surface-subtle tabular min-h-[44px]" />
            <select value={pumpSide} onChange={(e) => setPumpSide(e.target.value as BreastSide)} className="px-3 py-2 rounded-xl surface-subtle min-h-[44px]">
              <option value="both">Both</option>
              <option value="L">Left</option>
              <option value="R">Right</option>
            </select>
            <button
              type="button"
              onClick={() => addPumpingLog(Number(pumpMl) || 100, pumpSide, true)}
              className="btn-press flex-1 py-2 rounded-xl font-semibold min-h-[44px]"
              style={{ backgroundColor: 'var(--feed)', color: '#111318' }}
            >
              Log + Freeze
            </button>
          </div>
          <div style={{ color: 'var(--muted)' }} className="tabular">
            Total freezer stash logged: {pumpings.filter((p) => p.storedInFreezer).reduce((s, p) => s + p.amountMl, 0)} mL
          </div>
        </div>
      )}

      {/* DOCTOR VISIT SUMMARY MODAL */}
      {doctorOpen && (
        <div className="fixed inset-0 z-50 flex flex-col p-4 overflow-y-auto" style={{ backgroundColor: 'var(--bg)' }} role="dialog" aria-modal="true" aria-label="Doctor Visit Summary">
          <div className="max-w-md mx-auto w-full space-y-3.5 pb-10">
            <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: 'var(--border)' }}>
              <div>
                <h2 className="text-base font-semibold">Doctor Visit Summary</h2>
                <div style={{ color: 'var(--muted)' }}>{activeChild.name} · {age.label}</div>
              </div>
              <button type="button" onClick={() => setDoctorOpen(false)} className="btn-press px-3.5 py-2 rounded-xl surface-subtle font-medium min-h-[44px]">
                Close
              </button>
            </div>

            <div className="surface-card rounded-2xl p-3.5 space-y-2 tabular">
              <div className="font-semibold text-[14px]">{activeEpisode?.title ?? 'Recent Summary'}</div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="surface-subtle rounded-xl p-2">
                  <div style={{ color: 'var(--muted)' }}>Peak Temp</div>
                  <div className="font-bold" style={{ color: 'var(--alert)' }}>
                    {episodeTemps.length ? `${Math.max(...episodeTemps.map((t) => t.tempC)).toFixed(1)}°C` : '--'}
                  </div>
                </div>
                <div className="surface-subtle rounded-xl p-2">
                  <div style={{ color: 'var(--muted)' }}>Wet (Today)</div>
                  <div className="font-bold">{todayNappies.filter((n) => n.wet !== 'none').length}</div>
                </div>
                <div className="surface-subtle rounded-xl p-2">
                  <div style={{ color: 'var(--muted)' }}>Weight</div>
                  <div className="font-bold">{latestGrowth?.weightKg ?? '--'} kg</div>
                </div>
              </div>
            </div>

            <div className="surface-card rounded-2xl p-3.5 space-y-1.5">
              <div className="font-semibold text-[14px]">Recent Medications &amp; Temperatures</div>
              {episodeTemps.slice(0, 5).map((t) => (
                <div key={t.id} className="flex justify-between tabular py-1 border-b" style={{ borderColor: 'var(--border)' }}>
                  <span>Temp {t.tempC.toFixed(1)}°C</span>
                  <span style={{ color: 'var(--muted)' }}>{formatLocalTime(t.timestampUtc)}</span>
                </div>
              ))}
              {recentRoutineLogs.slice(0, 5).map((rl) => {
                const rt = routines.find((r) => r.id === rl.routineId);
                return (
                  <div key={rl.id} className="flex justify-between tabular py-1 border-b" style={{ borderColor: 'var(--border)' }}>
                    <span>{rt?.name ?? 'Routine'} ({rl.doseGiven ?? ''})</span>
                    <span style={{ color: 'var(--muted)' }}>{formatLocalTime(rl.timestampUtc)}</span>
                  </div>
                );
              })}
            </div>

            {episodePhotos.length > 0 && (
              <div className="surface-card rounded-2xl p-3.5 space-y-2">
                <div className="font-semibold text-[14px]">Episode Photo Gallery ({episodePhotos.length})</div>
                <div className="grid grid-cols-2 gap-2">
                  {episodePhotos.map((p) => (
                    <div key={p.id} className="surface-subtle rounded-xl p-2 space-y-1">
                      <img src={p.previewUrl} alt={p.caption} className="w-full h-28 object-cover rounded-lg" />
                      <div className="font-medium truncate">{p.caption}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="btn-press w-full py-3 rounded-xl font-semibold flex items-center justify-center gap-2 min-h-[46px]"
              style={{ backgroundColor: 'var(--sleep)', color: '#ffffff' }}
            >
              <FileText className="w-4 h-4" aria-hidden="true" /> Print / Save Doctor PDF
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
