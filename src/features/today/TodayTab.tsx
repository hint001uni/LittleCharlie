import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Baby, Droplets, Moon, Pill, Plus, Thermometer } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { evaluateAbnormalityAlerts, getMedicationSpacing } from '@/domain/alerts';
import { predictSchedule } from '@/domain/predictions';
import {
  diffMinutesUtc,
  diffSecondsUtc,
  formatClockSeconds,
  formatDurationMinutes,
  formatLocalTime,
  getChildAgeInfo
} from '@/domain/time';
import type { BreastSide, FeedMode } from '@/types/models';

export function TodayTab({ onNavigateTrack }: { onNavigateTrack: (sub: string) => void }) {
  const {
    activeChild,
    settings,
    sleeps,
    feeds,
    nappies,
    temperatures,
    routines,
    routineLogs,
    startSleep,
    stopSleep,
    nudgeSleepStart,
    startFeed,
    stopFeed,
    nudgeFeedStart,
    logRoutineDose,
    addTemperature
  } = useApp();

  const [tick, setTick] = useState(0);
  const [sleepKind, setSleepKind] = useState<'nap' | 'night'>('nap');
  const [feedMode, setFeedMode] = useState<FeedMode>('formula');
  const [feedMl, setFeedMl] = useState<number>(150);
  const [feedSide, setFeedSide] = useState<BreastSide>('L');
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  const activeSleep = sleeps.find((s) => !s.endUtc);
  const activeFeed = feeds.find((f) => !f.endUtc);

  useEffect(() => {
    if (!activeSleep && !activeFeed) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [activeSleep, activeFeed]);

  void tick;

  const age = useMemo(() => (activeChild ? getChildAgeInfo(activeChild) : null), [activeChild]);

  const alerts = useMemo(() => {
    if (!age) return [];
    return evaluateAbnormalityAlerts({
      nappies,
      feeds,
      sleeps,
      temps: temperatures,
      rules: settings.alertRules,
      ageMonths: age.actualMonths
    }).filter((a) => !dismissedIds.includes(a.id));
  }, [age, nappies, feeds, sleeps, temperatures, settings.alertRules, dismissedIds]);

  const prediction = useMemo(() => {
    if (!age) return null;
    return predictSchedule({
      ageMonths: age.correctedMonths,
      sleeps,
      feeds
    });
  }, [age, sleeps, feeds]);

  const lastSleep = useMemo(
    () => [...sleeps].filter((s) => s.endUtc).sort((a, b) => Date.parse(b.endUtc!) - Date.parse(a.endUtc!))[0],
    [sleeps]
  );
  const lastFeed = useMemo(
    () => [...feeds].filter((f) => f.endUtc).sort((a, b) => Date.parse(b.endUtc!) - Date.parse(a.endUtc!))[0],
    [feeds]
  );
  const lastNappy = useMemo(
    () => [...nappies].sort((a, b) => Date.parse(b.timestampUtc) - Date.parse(a.timestampUtc))[0],
    [nappies]
  );
  const lastTemp = useMemo(
    () => [...temperatures].sort((a, b) => Date.parse(b.timestampUtc) - Date.parse(a.timestampUtc))[0],
    [temperatures]
  );

  const medRoutines = useMemo(
    () =>
      routines
        .filter((r) => r.active && r.minIntervalHours && r.minIntervalHours > 0)
        .map((r) => getMedicationSpacing(r, routineLogs)),
    [routines, routineLogs]
  );

  if (!activeChild || !age || !prediction) return null;

  return (
    <div className="space-y-3.5">
      {/* Abnormality Alert Banners */}
      {alerts.map((alert) => (
        <div
          key={alert.id}
          role="alert"
          className="rounded-2xl p-3 flex items-start gap-2.5 text-[13px]"
          style={{
            backgroundColor: alert.severity === 'urgent' ? 'var(--alert-bg)' : 'var(--warn-bg)',
            border: `1px solid ${alert.severity === 'urgent' ? 'var(--alert)' : 'var(--warn)'}`
          }}
        >
          <AlertTriangle
            className="w-5 h-5 shrink-0 mt-0.5"
            style={{ color: alert.severity === 'urgent' ? 'var(--alert)' : 'var(--warn)' }}
            aria-hidden="true"
          />
          <div className="flex-1 min-w-0">
            <div
              className="font-semibold"
              style={{ color: alert.severity === 'urgent' ? 'var(--alert)' : 'var(--warn)' }}
            >
              {alert.title}
            </div>
            <div className="mt-0.5">{alert.detail}</div>
          </div>
          <button
            type="button"
            onClick={() => setDismissedIds((prev) => [...prev, alert.id])}
            className="px-2.5 py-1.5 text-[13px] min-h-[44px]"
            style={{ color: 'var(--muted)' }}
          >
            Hide
          </button>
        </div>
      ))}

      {/* One-Tap Hero Timers */}
      <div className="grid grid-cols-2 gap-3">
        {/* Sleep Timer Card */}
        <div className="surface-card rounded-2xl p-3.5 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[13px] font-semibold flex items-center gap-1.5" style={{ color: 'var(--sleep)' }}>
              <Moon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Sleep
            </span>
            <span className="text-[13px] tabular" style={{ color: 'var(--muted)' }}>
              {activeSleep
                ? 'Live'
                : lastSleep?.endUtc
                  ? `${formatDurationMinutes(diffMinutesUtc(lastSleep.endUtc))} ago`
                  : 'None yet'}
            </span>
          </div>

          <div className="tabular text-2xl font-bold tracking-tight">
            {activeSleep ? formatClockSeconds(diffSecondsUtc(activeSleep.startUtc)) : 'Ready'}
          </div>

          {activeSleep ? (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => nudgeSleepStart(activeSleep.id, -5)}
                className="btn-press flex-1 py-1.5 rounded-lg surface-subtle text-[13px] font-medium min-h-[44px]"
              >
                -5m
              </button>
              <button
                type="button"
                onClick={() => nudgeSleepStart(activeSleep.id, -15)}
                className="btn-press flex-1 py-1.5 rounded-lg surface-subtle text-[13px] font-medium min-h-[44px]"
              >
                -15m
              </button>
            </div>
          ) : (
            <div className="flex gap-1">
              {(['nap', 'night'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSleepKind(k)}
                  className="flex-1 py-1.5 rounded-lg text-[13px] font-medium capitalize min-h-[44px]"
                  style={
                    sleepKind === k
                      ? { backgroundColor: 'var(--sleep-bg)', color: 'var(--sleep)' }
                      : { color: 'var(--muted)' }
                  }
                >
                  {k}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => (activeSleep ? stopSleep(activeSleep.id) : startSleep(sleepKind))}
            className="btn-press w-full py-3 rounded-xl font-semibold text-[14px] min-h-[46px]"
            style={{
              backgroundColor: activeSleep ? 'var(--alert)' : 'var(--sleep-btn-bg)',
              color: activeSleep ? '#ffffff' : 'var(--sleep-btn-fg)'
            }}
          >
            {activeSleep ? 'Stop Sleep' : 'Start Sleep'}
          </button>
        </div>

        {/* Feed Timer Card */}
        <div className="surface-card rounded-2xl p-3.5 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[13px] font-semibold flex items-center gap-1.5" style={{ color: 'var(--feed)' }}>
              <Baby className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Feed
            </span>
            <span className="text-[13px] tabular" style={{ color: 'var(--muted)' }}>
              {activeFeed
                ? 'Live'
                : lastFeed?.endUtc
                  ? `${formatDurationMinutes(diffMinutesUtc(lastFeed.endUtc))} ago`
                  : 'None yet'}
            </span>
          </div>

          <div className="tabular text-2xl font-bold tracking-tight">
            {activeFeed ? formatClockSeconds(diffSecondsUtc(activeFeed.startUtc)) : 'Ready'}
          </div>

          {activeFeed ? (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => nudgeFeedStart(activeFeed.id, -5)}
                className="btn-press flex-1 py-1.5 rounded-lg surface-subtle text-[13px] font-medium min-h-[44px]"
              >
                -5m
              </button>
              <button
                type="button"
                onClick={() => nudgeFeedStart(activeFeed.id, -15)}
                className="btn-press flex-1 py-1.5 rounded-lg surface-subtle text-[13px] font-medium min-h-[44px]"
              >
                -15m
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1">
              {(['formula', 'breast', 'expressed'] as FeedMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFeedMode(m)}
                  className="py-1.5 rounded-lg text-[13px] font-medium min-h-[44px]"
                  style={
                    feedMode === m
                      ? { backgroundColor: 'var(--feed-bg)', color: 'var(--feed)' }
                      : { color: 'var(--muted)' }
                  }
                >
                  {m === 'formula' ? 'Form.' : m === 'breast' ? 'Breast' : 'Expr.'}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              activeFeed
                ? stopFeed(activeFeed.id, activeFeed.amountMl, activeFeed.side)
                : startFeed(feedMode, feedMode === 'breast' ? undefined : feedMl, feedMode === 'breast' ? feedSide : undefined)
            }
            className="btn-press w-full py-3 rounded-xl font-semibold text-[14px] min-h-[46px]"
            style={{
              backgroundColor: activeFeed ? 'var(--alert)' : 'var(--feed-btn-bg)',
              color: activeFeed ? '#ffffff' : 'var(--feed-btn-fg)'
            }}
          >
            {activeFeed ? 'Stop Feed' : 'Start Feed'}
          </button>
        </div>
      </div>

      {/* Formula Volume / Breast Side Quick Strip */}
      <div className="surface-card rounded-2xl p-3 space-y-2 text-[13px]">
        {feedMode !== 'breast' ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: 'var(--muted)' }}>{feedMode === 'expressed' ? 'Expressed volume (mL):' : 'Formula volume (mL):'}</span>
              <div className="flex items-center gap-1.5 tabular">
                <button
                  type="button"
                  onClick={() => setFeedMl((v) => Math.max(10, v - 10))}
                  className="btn-press px-2.5 py-1.5 rounded-lg surface-subtle font-semibold min-h-[40px]"
                  aria-label="Decrease formula by 10 mL"
                >
                  -10
                </button>
                <input
                  type="number"
                  min={5}
                  max={400}
                  step={5}
                  value={feedMl}
                  onChange={(e) => setFeedMl(Math.max(0, Number(e.target.value) || 0))}
                  aria-label="Formula volume in mL"
                  className="w-16 text-center py-1.5 rounded-lg surface-subtle font-bold min-h-[40px]"
                />
                <button
                  type="button"
                  onClick={() => setFeedMl((v) => Math.min(400, v + 10))}
                  className="btn-press px-2.5 py-1.5 rounded-lg surface-subtle font-semibold min-h-[40px]"
                  aria-label="Increase formula by 10 mL"
                >
                  +10
                </button>
              </div>
            </div>
            <div className="grid grid-cols-5 gap-1.5 tabular">
              {[60, 100, 150, 200, 240].map((ml) => (
                <button
                  key={ml}
                  type="button"
                  onClick={() => setFeedMl(ml)}
                  className="btn-press py-2 rounded-lg font-medium min-h-[44px]"
                  style={
                    feedMl === ml
                      ? { backgroundColor: 'var(--feed-bg)', color: 'var(--feed)', border: '1px solid var(--feed)' }
                      : { backgroundColor: 'var(--card-2)' }
                  }
                >
                  {ml}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <span style={{ color: 'var(--muted)' }}>Breastfed side (no volume):</span>
            <div className="flex gap-1.5">
              {(['L', 'R'] as BreastSide[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setFeedSide(s)}
                  className="px-4 py-2 rounded-lg font-semibold min-h-[44px]"
                  style={
                    feedSide === s
                      ? { backgroundColor: 'var(--feed-bg)', color: 'var(--feed)', border: '1px solid var(--feed)' }
                      : { backgroundColor: 'var(--card-2)' }
                  }
                >
                  {s === 'L' ? 'Left' : 'Right'}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Predicted Schedule */}
      <div className="surface-card rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold">Predicted Schedule</h2>
          <span className="text-[13px]" style={{ color: 'var(--muted)' }}>
            7d trend + AU baseline
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 tabular text-center text-[13px]">
          <div className="surface-subtle rounded-xl p-2.5">
            <div style={{ color: 'var(--muted)' }}>Next Nap</div>
            <div className="font-semibold mt-0.5" style={{ color: 'var(--sleep)' }}>
              {formatLocalTime(prediction.nextNapUtc)}
            </div>
          </div>
          <div className="surface-subtle rounded-xl p-2.5">
            <div style={{ color: 'var(--muted)' }}>Next Feed</div>
            <div className="font-semibold mt-0.5" style={{ color: 'var(--feed)' }}>
              {formatLocalTime(prediction.nextFeedUtc)}
            </div>
          </div>
          <div className="surface-subtle rounded-xl p-2.5">
            <div style={{ color: 'var(--muted)' }}>Bedtime</div>
            <div className="font-semibold mt-0.5">{formatLocalTime(prediction.bedtimeUtc)}</div>
          </div>
        </div>
      </div>

      {/* Medication Safe-Spacing Cards */}
      {medRoutines.map((med) => (
        <div key={med.routine.id} className="surface-card rounded-2xl p-3.5 space-y-2 text-[13px]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold flex items-center gap-1.5">
              <Pill className="w-4 h-4" style={{ color: med.isEligibleNow ? 'var(--nappy)' : 'var(--warn)' }} aria-hidden="true" />
              {med.routine.name} {med.routine.dose ? `(${med.routine.dose})` : ''}
            </span>
            <button
              type="button"
              onClick={() => logRoutineDose(med.routine)}
              className="btn-press px-3 py-1.5 rounded-full font-semibold min-h-[44px]"
              style={{
                backgroundColor: med.isEligibleNow ? 'var(--nappy-bg)' : 'var(--warn-bg)',
                color: med.isEligibleNow ? 'var(--nappy)' : 'var(--warn)'
              }}
            >
              {med.isEligibleNow ? 'Log Dose' : `Wait ${formatDurationMinutes(med.minsUntilEligible)}`}
            </button>
          </div>
          <div className="tabular" style={{ color: 'var(--muted)' }}>
            {med.lastGivenUtc
              ? `Last given ${formatDurationMinutes(med.minsSinceLast ?? 0)} ago (${formatLocalTime(med.lastGivenUtc)}) · Next eligible ${formatLocalTime(med.nextEligibleUtc ?? med.lastGivenUtc)}`
              : 'Not given yet today'}
          </div>
          <div className="w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--card-2)' }}>
            <div
              className="h-full rounded-full"
              style={{
                width: `${med.progressPct}%`,
                backgroundColor: med.isEligibleNow ? 'var(--nappy)' : 'var(--warn)'
              }}
            />
          </div>
        </div>
      ))}

      {/* Quick Actions Row */}
      <div className="grid grid-cols-3 gap-2 text-[13px]">
        <button
          type="button"
          onClick={() => onNavigateTrack('nappies')}
          className="btn-press surface-card rounded-2xl p-3 flex flex-col items-center justify-center gap-1 min-h-[68px]"
        >
          <span className="font-semibold flex items-center gap-1" style={{ color: 'var(--nappy)' }}>
            <Droplets className="w-4 h-4" aria-hidden="true" /> Nappy
          </span>
          <span className="tabular" style={{ color: 'var(--muted)' }}>
            {lastNappy ? `${formatDurationMinutes(diffMinutesUtc(lastNappy.timestampUtc))} ago` : 'Log'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            const val = window.prompt('Log temperature (°C):', lastTemp ? lastTemp.tempC.toFixed(1) : '37.2');
            if (val && !Number.isNaN(Number(val))) addTemperature(Number(val));
          }}
          className="btn-press surface-card rounded-2xl p-3 flex flex-col items-center justify-center gap-1 min-h-[68px]"
        >
          <span className="font-semibold flex items-center gap-1" style={{ color: 'var(--alert)' }}>
            <Thermometer className="w-4 h-4" aria-hidden="true" /> Temp
          </span>
          <span className="tabular" style={{ color: 'var(--muted)' }}>
            {lastTemp ? `${lastTemp.tempC.toFixed(1)}°C` : 'Log °C'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTrack('sickness')}
          className="btn-press surface-card rounded-2xl p-3 flex flex-col items-center justify-center gap-1 min-h-[68px]"
        >
          <span className="font-semibold flex items-center gap-1" style={{ color: 'var(--shop)' }}>
            <Plus className="w-4 h-4" aria-hidden="true" /> Doctor
          </span>
          <span style={{ color: 'var(--muted)' }}>Summary</span>
        </button>
      </div>
    </div>
  );
}
