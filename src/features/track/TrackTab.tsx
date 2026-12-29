import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { calculatePercentile, getReferenceCurve } from '@/domain/percentiles';
import type { GrowthMetric } from '@/domain/percentiles';
import { diffMinutesUtc, formatDurationMinutes, formatLocalTime, getChildAgeInfo, getLocalDateKey } from '@/domain/time';
import { getNursingTotalSeconds, getSleepElapsedSeconds } from '@/domain/timers';
import { splitSleepByLocalDate } from '@/domain/sleepSplit';
import { SleepModal } from '@/features/modals/SleepModal';
import { FeedModal } from '@/features/modals/FeedModal';
import { NappyModal } from '@/features/modals/NappyModal';
import type { FeedLog, NappyLog, SleepLog } from '@/types/models';

type ReportView = 'day' | 'week' | 'list' | 'summary';
type CategoryFilter = 'all' | 'sleep' | 'feeds' | 'nappies' | 'solids' | 'growth';

interface TimelineItem {
  id: string;
  category: 'sleep' | 'feeds' | 'nappies' | 'solids';
  dateKey: string;
  startUtc: string;
  startMinOfDay: number;
  durationMins: number;
  title: string;
  detail: string;
  color: string;
  textColor: string;
  rawSleep?: SleepLog;
  rawFeed?: FeedLog;
  rawNappy?: NappyLog;
}

function minutesOfDayLocal(utcIso: string): number {
  const d = new Date(utcIso);
  if (Number.isNaN(d.getTime())) return 0;
  return d.getHours() * 60 + d.getMinutes();
}

function addDays(dateKey: string, delta: number): string {
  const d = new Date(`${dateKey}T12:00:00`);
  d.setDate(d.getDate() + delta);
  return getLocalDateKey(d);
}

function formatOrdinal(n: number): string {
  const rounded = Math.round(n);
  const mod100 = rounded % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  const last = rounded % 10;
  const suffix = last === 1 ? 'st' : last === 2 ? 'nd' : last === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
}

export function TrackTab() {
  const { activeChild, sleeps, feeds, nappies, foods, growths, addGrowth, deleteGrowth, deleteFood } = useApp();

  const todayKey = getLocalDateKey();
  const [view, setView] = useState<ReportView>('day');
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [weekEndDate, setWeekEndDate] = useState(todayKey);
  const [selectedItem, setSelectedItem] = useState<TimelineItem | null>(null);
  const [selectedSummaryDay, setSelectedSummaryDay] = useState<string | null>(null);
  const [listLimit, setListLimit] = useState(25);

  // Reusable edit modal states
  const [editingSleep, setEditingSleep] = useState<SleepLog | null>(null);
  const [editingFeed, setEditingFeed] = useState<FeedLog | null>(null);
  const [editingNappy, setEditingNappy] = useState<NappyLog | null>(null);

  // Growth state
  const [growthMetric, setGrowthMetric] = useState<GrowthMetric>('weight');
  const [growthDate, setGrowthDate] = useState(getLocalDateKey());
  const [wKg, setWKg] = useState('');
  const [lCm, setLCm] = useState('');
  const [hCm, setHCm] = useState('');

  // Build 7-day calendar strip anchored to weekEndDate so selecting a day never shifts the week
  const weekDays = useMemo(() => {
    const arr: { dateKey: string; weekday: string; dayNum: string }[] = [];
    for (let i = -6; i <= 0; i++) {
      const k = addDays(weekEndDate, i);
      const d = new Date(`${k}T12:00:00`);
      arr.push({
        dateKey: k,
        weekday: d.toLocaleDateString([], { weekday: 'short' }).slice(0, 2),
        dayNum: String(d.getDate()).padStart(2, '0')
      });
    }
    return arr;
  }, [weekEndDate]);

  // Unified normalized timeline items (only computing within relevant window for 5-year speed)
  const allItems = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = [];

    if (filter === 'all' || filter === 'sleep') {
      for (const s of sleeps) {
        const totalDurMins = Math.max(1, Math.round(getSleepElapsedSeconds(s) / 60));
        const segments = splitSleepByLocalDate(s);
        if (segments.length === 0) {
          items.push({
            id: s.id,
            category: 'sleep',
            dateKey: getLocalDateKey(s.startUtc),
            startUtc: s.startUtc,
            startMinOfDay: minutesOfDayLocal(s.startUtc),
            durationMins: totalDurMins,
            title: s.kind === 'night' ? 'Night sleep' : 'Nap',
            detail: `${formatLocalTime(s.startUtc)} · ${s.endUtc ? formatDurationMinutes(totalDurMins) : 'Running'}${s.notes ? ` · ${s.notes}` : ''}`,
            color: 'var(--tile-sleep-bg)',
            textColor: 'var(--tile-sleep-fg)',
            rawSleep: s
          });
        } else {
          segments.forEach((seg, idx) => {
            items.push({
              id: segments.length > 1 ? `${s.id}-seg-${idx}` : s.id,
              category: 'sleep',
              dateKey: seg.dateKey,
              startUtc: s.startUtc,
              startMinOfDay: seg.startMin,
              durationMins: Math.max(1, seg.durationMins),
              title: s.kind === 'night' ? 'Night sleep' : 'Nap',
              detail: `${formatLocalTime(s.startUtc)} · ${s.endUtc ? formatDurationMinutes(totalDurMins) : 'Running'}${s.notes ? ` · ${s.notes}` : ''}`,
              color: 'var(--tile-sleep-bg)',
              textColor: 'var(--tile-sleep-fg)',
              rawSleep: s
            });
          });
        }
      }
    }

    if (filter === 'all' || filter === 'feeds') {
      for (const f of feeds) {
        const durMins = f.mode === 'breast'
          ? Math.max(1, Math.round(getNursingTotalSeconds(f) / 60))
          : Math.max(5, f.endUtc ? diffMinutesUtc(f.startUtc, f.endUtc) : 10);
        const title = f.mode === 'breast'
          ? `Breast (${f.side ?? 'L'})`
          : `${f.mode === 'expressed' ? 'Expressed' : 'Formula'} ${f.amountMl ?? 0} mL`;
        items.push({
          id: f.id,
          category: 'feeds',
          dateKey: getLocalDateKey(f.startUtc),
          startUtc: f.startUtc,
          startMinOfDay: minutesOfDayLocal(f.startUtc),
          durationMins: durMins,
          title,
          detail: `${formatLocalTime(f.startUtc)} · ${f.mode === 'breast' ? formatDurationMinutes(durMins) : `${f.amountMl ?? 0} mL`}${f.notes ? ` · ${f.notes}` : ''}`,
          color: 'var(--tile-feed-bg)',
          textColor: 'var(--tile-feed-fg)',
          rawFeed: f
        });
      }
    }

    if (filter === 'all' || filter === 'nappies') {
      for (const n of nappies) {
        const label = n.hasPoop
          ? n.wet !== 'none' ? 'Mixed nappy' : 'Poo'
          : n.wet !== 'none' ? 'Pee' : 'Dry';
        const extras = [n.mode === 'potty' ? 'Potty' : null, n.poopColor, n.poopConsistency, n.poopSize, n.notes].filter(Boolean).join(', ');
        items.push({
          id: n.id,
          category: 'nappies',
          dateKey: getLocalDateKey(n.timestampUtc),
          startUtc: n.timestampUtc,
          startMinOfDay: minutesOfDayLocal(n.timestampUtc),
          durationMins: 15,
          title: label,
          detail: `${formatLocalTime(n.timestampUtc)}${extras ? ` · ${extras}` : ''}`,
          color: 'var(--tile-nappy-bg)',
          textColor: 'var(--tile-nappy-fg)',
          rawNappy: n
        });
      }
    }

    if (filter === 'all' || filter === 'solids') {
      for (const fo of foods) {
        const ts = fo.timestampUtc ?? `${fo.dateTried}T12:00:00Z`;
        items.push({
          id: fo.id,
          category: 'solids',
          dateKey: fo.dateTried,
          startUtc: ts,
          startMinOfDay: minutesOfDayLocal(ts),
          durationMins: 20,
          title: `${fo.foodName} (${fo.rating}/5)`,
          detail: `${formatLocalTime(ts)}${fo.reaction !== 'none' ? ` · Flagged: ${fo.reaction}` : ''}${fo.notes ? ` · ${fo.notes}` : ''}`,
          color: 'var(--tile-solids-bg)',
          textColor: 'var(--tile-solids-fg)'
        });
      }
    }

    return items.sort((a, b) => Date.parse(b.startUtc) - Date.parse(a.startUtc));
  }, [sleeps, feeds, nappies, foods, filter]);

  // Day items with side-by-side lane layout so concurrent/close events never overlap
  const dayItemsWithLanes = useMemo(() => {
    const sorted = allItems.filter((i) => i.dateKey === selectedDate).sort((a, b) => a.startMinOfDay - b.startMinOfDay);
    const laneEnd: number[] = [];
    const placed = sorted.map((item) => {
      const visualEnd = item.startMinOfDay + Math.max(45, item.durationMins);
      let lane = laneEnd.findIndex((end) => end <= item.startMinOfDay);
      if (lane === -1) {
        lane = laneEnd.length;
        laneEnd.push(visualEnd);
      } else {
        laneEnd[lane] = visualEnd;
      }
      return { item, lane };
    });
    const totalLanes = Math.max(1, laneEnd.length);
    return placed.map((p) => ({ ...p, totalLanes }));
  }, [allItems, selectedDate]);

  // Daily totals + 7-day averages
  const weekStats = useMemo(() => {
    const byKey = new Map<string, { dateKey: string; label: string; sleepMins: number; feeds: number; formulaMl: number; wet: number; poo: number }>();
    for (const d of weekDays) {
      byKey.set(d.dateKey, { dateKey: d.dateKey, label: `${d.weekday} ${d.dayNum}`, sleepMins: 0, feeds: 0, formulaMl: 0, wet: 0, poo: 0 });
    }
    for (const s of sleeps) {
      if (!s.endUtc) continue;
      for (const seg of splitSleepByLocalDate(s)) {
        const b = byKey.get(seg.dateKey);
        if (b) b.sleepMins += seg.durationMins;
      }
    }
    for (const f of feeds) {
      const b = byKey.get(getLocalDateKey(f.startUtc));
      if (b) {
        b.feeds += 1;
        b.formulaMl += f.amountMl ?? 0;
      }
    }
    for (const n of nappies) {
      const b = byKey.get(getLocalDateKey(n.timestampUtc));
      if (b) {
        if (n.wet !== 'none') b.wet += 1;
        if (n.hasPoop) b.poo += 1;
      }
    }
    const rows = Array.from(byKey.values());
    const avgSleepMins = Math.round(rows.reduce((a, r) => a + r.sleepMins, 0) / 7);
    const avgFeeds = (rows.reduce((a, r) => a + r.feeds, 0) / 7).toFixed(1);
    const avgWet = (rows.reduce((a, r) => a + r.wet, 0) / 7).toFixed(1);
    const avgPoo = (rows.reduce((a, r) => a + r.poo, 0) / 7).toFixed(1);
    const selected = byKey.get(selectedDate) ?? rows[rows.length - 1];
    return { rows, selected, avgSleepMins, avgFeeds, avgWet, avgPoo };
  }, [weekDays, sleeps, feeds, nappies, selectedDate]);

  if (!activeChild) return null;

  const age = getChildAgeInfo(activeChild);
  const isViewingToday = selectedDate === todayKey && weekEndDate === todayKey;
  const selectedMonthLabel = new Date(`${selectedDate}T12:00:00`).toLocaleDateString([], { month: 'short', year: 'numeric' });
  const selectedFullLabel = new Date(`${selectedDate}T12:00:00`).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });

  function openEditor(item: TimelineItem) {
    if (item.rawSleep) setEditingSleep(item.rawSleep);
    else if (item.rawFeed) setEditingFeed(item.rawFeed);
    else if (item.rawNappy) setEditingNappy(item.rawNappy);
  }

  // Growth calculations (measurement-date accurate, zero drift)
  const sortedGrowths = [...growths].sort((a, b) => a.date.localeCompare(b.date));
  const latestGrowth = sortedGrowths[sortedGrowths.length - 1];
  const ageAtLatestGrowth = latestGrowth
    ? getChildAgeInfo(activeChild, new Date(`${latestGrowth.date}T00:00:00Z`)).correctedMonths
    : age.correctedMonths;
  const weightPct = latestGrowth?.weightKg ? calculatePercentile('weight', activeChild.sex, ageAtLatestGrowth, latestGrowth.weightKg) : null;
  const lengthPct = latestGrowth?.lengthCm ? calculatePercentile('length', activeChild.sex, ageAtLatestGrowth, latestGrowth.lengthCm) : null;
  const headPct = latestGrowth?.headCm ? calculatePercentile('head', activeChild.sex, ageAtLatestGrowth, latestGrowth.headCm) : null;

  return (
    <div className="space-y-3.5 text-[13px]">
      {/* Category Filter Strip */}
      <div className="flex flex-wrap gap-1.5 pb-0.5">
        {([
          { id: 'all', label: 'All' },
          { id: 'sleep', label: 'Sleep' },
          { id: 'feeds', label: 'Feeds' },
          { id: 'nappies', label: 'Nappies' },
          { id: 'solids', label: 'Solids' },
          { id: 'growth', label: 'Growth' }
        ] as const).map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setFilter(c.id);
              setSelectedItem(null);
            }}
            className="btn-press px-3 py-2 rounded-full font-semibold shrink-0 min-h-[40px]"
            style={
              filter === c.id
                ? { backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' }
                : { backgroundColor: 'var(--card)', border: '1px solid var(--border)', color: 'var(--muted)' }
            }
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* GROWTH VIEW (WHO / CDC Blue Book Curve + Log Measurement) */}
      {filter === 'growth' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 tabular text-center">
            <div className="surface-card rounded-2xl p-3">
              <div style={{ color: 'var(--muted)' }}>Weight</div>
              <div className="font-bold text-[15px] mt-0.5">{latestGrowth?.weightKg ?? '--'} kg</div>
              <div className="font-medium" style={{ color: 'var(--nappy)' }}>
                {weightPct ? `${formatOrdinal(weightPct.percentile)} (${weightPct.standard})` : '--'}
              </div>
            </div>
            <div className="surface-card rounded-2xl p-3">
              <div style={{ color: 'var(--muted)' }}>Length</div>
              <div className="font-bold text-[15px] mt-0.5">{latestGrowth?.lengthCm ?? '--'} cm</div>
              <div className="font-medium" style={{ color: 'var(--nappy)' }}>
                {lengthPct ? formatOrdinal(lengthPct.percentile) : '--'}
              </div>
            </div>
            <div className="surface-card rounded-2xl p-3">
              <div style={{ color: 'var(--muted)' }}>Head</div>
              <div className="font-bold text-[15px] mt-0.5">{latestGrowth?.headCm ?? '--'} cm</div>
              <div className="font-medium" style={{ color: 'var(--nappy)' }}>
                {headPct ? formatOrdinal(headPct.percentile) : '--'}
              </div>
            </div>
          </div>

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
              const toY = (v: number) => Math.max(6, Math.min(122, 122 - (v / maxVal) * 105));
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
                    .filter((g) => {
                      const val = valOf(g);
                      return typeof val === 'number' && Number.isFinite(val) && val > 0;
                    })
                    .map((g) => {
                      const gMonths = getChildAgeInfo(activeChild, new Date(`${g.date}T00:00:00Z`)).correctedMonths;
                      return (
                        <circle key={g.id} cx={toX(Math.min(maxM, gMonths))} cy={toY(valOf(g)!)} r="5" fill="var(--nappy)">
                          <title>{`${g.date}: ${valOf(g)}`}</title>
                        </circle>
                      );
                    })}
                </svg>
              );
            })()}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const parsedW = wKg ? Number(wKg) : undefined;
              const parsedL = lCm ? Number(lCm) : undefined;
              const parsedH = hCm ? Number(hCm) : undefined;
              const weightKg = parsedW && Number.isFinite(parsedW) && parsedW > 0 ? parsedW : undefined;
              const lengthCm = parsedL && Number.isFinite(parsedL) && parsedL > 0 ? parsedL : undefined;
              const headCm = parsedH && Number.isFinite(parsedH) && parsedH > 0 ? parsedH : undefined;
              if (!weightKg && !lengthCm && !headCm) return;
              await addGrowth({
                date: growthDate || getLocalDateKey(),
                weightKg,
                lengthCm,
                headCm
              });
              setWKg('');
              setLCm('');
              setHCm('');
            }}
            className="surface-card rounded-2xl p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-[14px] font-semibold">Log Measurement</div>
              <input type="date" value={growthDate} onChange={(e) => setGrowthDate(e.target.value)} aria-label="Measurement date" className="px-2.5 py-1.5 rounded-xl surface-subtle tabular min-h-[40px]" />
            </div>
            <div className="grid grid-cols-3 gap-2 tabular">
              <input type="number" min="0.5" max="40" step="0.01" value={wKg} onChange={(e) => setWKg(e.target.value)} placeholder="Weight kg" className="min-w-0 px-2.5 py-2.5 rounded-xl surface-subtle min-h-[44px]" />
              <input type="number" min="20" max="150" step="0.1" value={lCm} onChange={(e) => setLCm(e.target.value)} placeholder="Length cm" className="min-w-0 px-2.5 py-2.5 rounded-xl surface-subtle min-h-[44px]" />
              <input type="number" min="20" max="70" step="0.1" value={hCm} onChange={(e) => setHCm(e.target.value)} placeholder="Head cm" className="min-w-0 px-2.5 py-2.5 rounded-xl surface-subtle min-h-[44px]" />
            </div>
            <button type="submit" className="btn-press w-full py-3 rounded-full font-bold min-h-[46px]" style={{ backgroundColor: 'var(--cta-save-bg)', color: 'var(--cta-save-fg)' }}>
              Save Growth Record
            </button>
          </form>

          {growths.length > 0 && (
            <div className="surface-card rounded-2xl p-3.5 space-y-2">
              <div className="font-semibold text-[14px]">Growth History</div>
              {[...growths]
                .sort((a, b) => b.date.localeCompare(a.date))
                .slice(0, 12)
                .map((g) => (
                  <div key={g.id} className="surface-subtle rounded-xl px-3 py-2 flex items-center justify-between gap-2 tabular">
                    <div className="min-w-0">
                      <div className="font-semibold">{g.date}</div>
                      <div className="text-[12px]" style={{ color: 'var(--muted)' }}>
                        {[
                          g.weightKg ? `${g.weightKg} kg` : null,
                          g.lengthCm ? `${g.lengthCm} cm` : null,
                          g.headCm ? `Head ${g.headCm} cm` : null
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteGrowth(g.id)}
                      className="btn-press px-3 py-1.5 rounded-lg surface-card text-[12px] font-medium min-h-[40px]"
                      style={{ color: 'var(--alert)' }}
                    >
                      Delete
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Day / Week / List / Summary Segmented Bar (Huckleberry Screenshot 6) */}
          <div className="grid grid-cols-4 rounded-xl overflow-hidden border" style={{ borderColor: 'var(--border)' }}>
            {(['day', 'week', 'list', 'summary'] as ReportView[]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => {
                  setView(v);
                  setSelectedItem(null);
                }}
                className="py-2.5 font-semibold capitalize min-h-[44px]"
                style={
                  view === v
                    ? { backgroundColor: 'var(--cta-save-bg)', color: 'var(--cta-save-fg)' }
                    : { backgroundColor: 'var(--card)', color: 'var(--text)' }
                }
              >
                {v}
              </button>
            ))}
          </div>

          {/* Horizontal Calendar Week Strip (Screenshot 6) */}
          <div className="surface-card rounded-2xl p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 px-1">
              <button
                type="button"
                onClick={() => {
                  setWeekEndDate((w) => addDays(w, -7));
                  setSelectedDate((d) => addDays(d, -7));
                  setSelectedItem(null);
                  setSelectedSummaryDay(null);
                }}
                aria-label="Previous week"
                className="btn-press w-11 h-11 rounded-full flex items-center justify-center surface-subtle shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-semibold text-[14px] truncate">{selectedMonthLabel}</span>
                <button
                  type="button"
                  onClick={() => {
                    const nowToday = getLocalDateKey();
                    setWeekEndDate(nowToday);
                    setSelectedDate(nowToday);
                    setSelectedItem(null);
                    setSelectedSummaryDay(null);
                  }}
                  title="Jump to today"
                  className="btn-press px-3 py-1.5 rounded-full text-[13px] font-semibold min-h-[44px] shrink-0"
                  style={
                    isViewingToday
                      ? { backgroundColor: 'var(--card-2)', color: 'var(--muted)' }
                      : { backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' }
                  }
                >
                  Today
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setWeekEndDate((w) => addDays(w, 7));
                  setSelectedDate((d) => addDays(d, 7));
                  setSelectedItem(null);
                  setSelectedSummaryDay(null);
                }}
                aria-label="Next week"
                className="btn-press w-11 h-11 rounded-full flex items-center justify-center surface-subtle shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center tabular">
              {weekDays.map((d) => {
                const active = d.dateKey === selectedDate;
                const isToday = d.dateKey === todayKey;
                return (
                  <button
                    key={d.dateKey}
                    type="button"
                    data-date-key={d.dateKey}
                    aria-pressed={active}
                    aria-current={isToday ? 'date' : undefined}
                    onClick={() => {
                      setSelectedDate(d.dateKey);
                      setSelectedItem(null);
                    }}
                    className="btn-press flex flex-col items-center justify-center py-1.5 rounded-xl min-h-[52px]"
                  >
                    <span className="text-[13px]" style={{ color: 'var(--muted)' }}>{d.weekday}</span>
                    <span
                      className="w-8 h-8 mt-0.5 rounded-full flex items-center justify-center font-bold text-[13px]"
                      style={
                        active
                          ? { backgroundColor: 'var(--text)', color: 'var(--bg)' }
                          : isToday
                            ? { border: '1.5px solid var(--sleep)', color: 'var(--sleep)' }
                            : undefined
                      }
                    >
                      {d.dayNum}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pinned Tapped Block Detail Callout (always visible above bottom nav) */}
          {selectedItem && (
            <div
              className="fixed left-4 right-4 max-w-[448px] mx-auto z-30 surface-card rounded-2xl p-3 shadow-xl flex items-center justify-between gap-2"
              style={{ bottom: 'calc(5rem + var(--sab))' }}
            >
              <div className="min-w-0">
                <div className="font-semibold text-[14px] truncate">{selectedItem.title}</div>
                <div className="truncate" style={{ color: 'var(--muted)' }}>{selectedItem.detail}</div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {(selectedItem.rawSleep || selectedItem.rawFeed || selectedItem.rawNappy) && (
                  <button
                    type="button"
                    onClick={() => openEditor(selectedItem)}
                    className="btn-press px-3 py-2 rounded-xl surface-subtle font-semibold flex items-center gap-1 min-h-[44px]"
                    style={{ color: 'var(--sleep)' }}
                  >
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </button>
                )}
                <button type="button" onClick={() => setSelectedItem(null)} className="px-2 py-2 min-h-[44px]" style={{ color: 'var(--muted)' }}>
                  Close
                </button>
              </div>
            </div>
          )}

          {/* VIEW 1: DAY VERTICAL TIMELINE (Screenshot 6) */}
          {view === 'day' && (
            <div className="space-y-3">
              {/* Day Totals Strip */}
              <div className="grid grid-cols-3 gap-2 tabular text-center">
                <div className="surface-card rounded-2xl p-2.5">
                  <div style={{ color: 'var(--muted)' }}>Sleep</div>
                  <div className="font-bold text-[15px] mt-0.5" style={{ color: 'var(--sleep)' }}>
                    {formatDurationMinutes(weekStats.selected.sleepMins)}
                  </div>
                </div>
                <div className="surface-card rounded-2xl p-2.5">
                  <div style={{ color: 'var(--muted)' }}>Feeds</div>
                  <div className="font-bold text-[15px] mt-0.5" style={{ color: 'var(--feed)' }}>
                    {weekStats.selected.feeds}{weekStats.selected.formulaMl > 0 ? ` · ${weekStats.selected.formulaMl}mL` : ''}
                  </div>
                </div>
                <div className="surface-card rounded-2xl p-2.5">
                  <div style={{ color: 'var(--muted)' }}>Nappies</div>
                  <div className="font-bold text-[15px] mt-0.5" style={{ color: 'var(--nappy)' }}>
                    {weekStats.selected.wet}W · {weekStats.selected.poo}P
                  </div>
                </div>
              </div>

              <div className="surface-card rounded-2xl p-3.5 space-y-2">
                <div className="font-semibold text-[14px]">{selectedFullLabel}</div>
                {dayItemsWithLanes.length === 0 ? (
                  <div className="py-8 text-center" style={{ color: 'var(--muted)' }}>
                    No entries logged for this day.
                  </div>
                ) : (
                  <div className="relative" style={{ height: '672px' }}>
                    {Array.from({ length: 24 }, (_, hr) => (
                      <div
                        key={hr}
                        className="absolute left-0 right-0 flex items-center"
                        style={{ top: `${hr * 28}px`, height: '28px' }}
                      >
                        <span className="w-11 text-[11px] tabular shrink-0" style={{ color: 'var(--muted)' }}>
                          {hr === 0 ? '12am' : hr < 12 ? `${hr}am` : hr === 12 ? '12pm' : `${hr - 12}pm`}
                        </span>
                        <div className="flex-1 border-t" style={{ borderColor: 'var(--border)' }} />
                      </div>
                    ))}

                    {/* Non-overlapping side-by-side lane bars */}
                    {dayItemsWithLanes.map(({ item, lane, totalLanes }) => {
                      const topPx = (item.startMinOfDay / 60) * 28;
                      const rawHeight = Math.max(24, (Math.min(item.durationMins, 720) / 60) * 28);
                      const heightPx = Math.min(rawHeight, Math.max(16, 672 - topPx));
                      const widthPct = 100 / totalLanes;
                      const leftPct = lane * widthPct;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedItem(item)}
                          className="btn-press absolute rounded-lg px-2 flex items-center justify-between gap-1 text-left overflow-hidden"
                          style={{
                            top: `${topPx}px`,
                            height: `${heightPx}px`,
                            left: `calc(48px + (100% - 52px) * ${leftPct / 100})`,
                            width: `calc((100% - 52px) * ${widthPct / 100} - 3px)`,
                            backgroundColor: item.color,
                            color: item.textColor
                          }}
                        >
                          <span className="font-semibold text-[12px] truncate">{item.title}</span>
                          {totalLanes === 1 && (
                            <span className="text-[11px] font-medium tabular shrink-0">{formatLocalTime(item.startUtc)}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* VIEW 2: WEEK PATTERN GRID (Each Day as 1 Row) */}
          {view === 'week' && (
            <div className="surface-card rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[14px]">Week Pattern (Tap any block)</span>
                <span className="text-[12px] tabular" style={{ color: 'var(--muted)' }}>12am · 6am · 12pm · 6pm</span>
              </div>
              <div className="space-y-2">
                {weekDays.map((d) => {
                  const rowItems = allItems.filter((i) => i.dateKey === d.dateKey);
                  const isSelectedDay = d.dateKey === selectedDate;
                  return (
                    <div key={d.dateKey} className="flex items-center gap-2">
                      <span
                        className={`w-12 text-[12px] tabular shrink-0 ${isSelectedDay ? 'font-bold' : 'font-medium'}`}
                        style={{ color: isSelectedDay ? 'var(--text)' : 'var(--muted)' }}
                      >
                        {d.weekday} {d.dayNum}
                      </span>
                      <div className="flex-1 h-8 rounded-lg surface-subtle relative overflow-hidden">
                        {rowItems.map((it) => {
                          const leftPct = (it.startMinOfDay / 1440) * 100;
                          const widthPct = Math.max(2.5, (Math.min(it.durationMins, 600) / 1440) * 100);
                          return (
                            <button
                              key={it.id}
                              type="button"
                              aria-label={`${it.title} at ${formatLocalTime(it.startUtc)}`}
                              onClick={() => setSelectedItem(it)}
                              className="absolute top-1 bottom-1 rounded"
                              style={{ left: `${leftPct}%`, width: `${widthPct}%`, backgroundColor: it.color }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* VIEW 3: LIST (Chronological Paginated) */}
          {view === 'list' && (
            <div className="surface-card rounded-2xl p-3.5 space-y-2">
              <div className="font-semibold text-[14px]">History ({allItems.length})</div>
              {allItems.length === 0 ? (
                <div className="py-6 text-center" style={{ color: 'var(--muted)' }}>No logs found for this filter.</div>
              ) : (
                <div className="space-y-1.5">
                  {allItems.slice(0, listLimit).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 py-2 border-b"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <button
                        type="button"
                        onClick={() => openEditor(item)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left min-h-[44px]"
                      >
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{item.title}</div>
                          <div className="text-[12px] tabular truncate" style={{ color: 'var(--muted)' }}>
                            {item.dateKey} · {item.detail}
                          </div>
                        </div>
                      </button>
                      {item.category === 'solids' && (
                        <button
                          type="button"
                          onClick={() => void deleteFood(item.id)}
                          className="px-2.5 py-1.5 rounded-lg surface-subtle min-h-[40px]"
                          style={{ color: 'var(--muted)' }}
                        >
                          Del
                        </button>
                      )}
                    </div>
                  ))}
                  {allItems.length > listLimit && (
                    <button
                      type="button"
                      onClick={() => setListLimit((n) => n + 25)}
                      className="btn-press w-full py-2.5 rounded-xl surface-subtle font-medium min-h-[44px]"
                    >
                      Load more ({allItems.length - listLimit} remaining)
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* VIEW 4: SUMMARY (7-Day Averages + Tappable Bar Chart) */}
          {view === 'summary' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2 tabular text-center">
                <div className="surface-card rounded-2xl p-3">
                  <div style={{ color: 'var(--muted)' }}>7d Avg Sleep</div>
                  <div className="font-bold text-[15px] mt-0.5" style={{ color: 'var(--sleep)' }}>
                    {formatDurationMinutes(weekStats.avgSleepMins)}
                  </div>
                </div>
                <div className="surface-card rounded-2xl p-3">
                  <div style={{ color: 'var(--muted)' }}>7d Avg Feeds</div>
                  <div className="font-bold text-[15px] mt-0.5" style={{ color: 'var(--feed)' }}>
                    {weekStats.avgFeeds} / day
                  </div>
                </div>
                <div className="surface-card rounded-2xl p-3">
                  <div style={{ color: 'var(--muted)' }}>7d Avg Nappy</div>
                  <div className="font-bold text-[15px] mt-0.5" style={{ color: 'var(--nappy)' }}>
                    {weekStats.avgWet}W · {weekStats.avgPoo}P
                  </div>
                </div>
              </div>

              {/* Tappable 7-Day Daily Totals Bar Chart */}
              <div className="surface-card rounded-2xl p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[14px]">Daily Sleep Totals (Tap a bar)</span>
                  <span className="text-[12px]" style={{ color: 'var(--muted)' }}>7 days</span>
                </div>

                {selectedSummaryDay && (() => {
                  const row = weekStats.rows.find((r) => r.dateKey === selectedSummaryDay);
                  if (!row) return null;
                  return (
                    <div className="surface-subtle rounded-xl p-2.5 tabular flex items-center justify-between text-[13px]">
                      <span className="font-semibold">{row.label}</span>
                      <span>
                        {formatDurationMinutes(row.sleepMins)} sleep · {row.feeds} feeds · {row.wet}W/{row.poo}P
                      </span>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-7 gap-2 items-end h-32 pt-2">
                  {weekStats.rows.map((r) => {
                    const maxM = Math.max(720, ...weekStats.rows.map((x) => x.sleepMins));
                    const pct = Math.max(8, Math.round((r.sleepMins / maxM) * 100));
                    const active = selectedSummaryDay === r.dateKey;
                    return (
                      <button
                        key={r.dateKey}
                        type="button"
                        onClick={() => setSelectedSummaryDay(r.dateKey)}
                        className="flex flex-col items-center justify-end gap-1 h-full"
                      >
                        <div className="w-full flex-1 flex items-end">
                          <div
                            className="w-full rounded-t-lg transition-all"
                            style={{
                              height: `${pct}%`,
                              backgroundColor: active ? 'var(--cta-save-bg)' : 'var(--tile-sleep-bg)'
                            }}
                          />
                        </div>
                        <span className="text-[11px] tabular" style={{ color: active ? 'var(--text)' : 'var(--muted)' }}>
                          {r.label.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Reusable Edit Modals */}
      <SleepModal open={Boolean(editingSleep)} editing={editingSleep} onClose={() => { setEditingSleep(null); setSelectedItem(null); }} />
      <FeedModal open={Boolean(editingFeed)} editing={editingFeed} onClose={() => { setEditingFeed(null); setSelectedItem(null); }} />
      <NappyModal open={Boolean(editingNappy)} editing={editingNappy} onClose={() => { setEditingNappy(null); setSelectedItem(null); }} />
    </div>
  );
}
