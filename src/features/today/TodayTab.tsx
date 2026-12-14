import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Baby,
  Bell,
  Clock,
  Droplets,
  HeartPulse,
  Milk,
  Moon,
  Pill,
  Utensils
} from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { evaluateAbnormalityAlerts, getFoodRevisitRecommendations, getMedicationSpacing } from '@/domain/alerts';
import { getAgeBaseline, predictSchedule } from '@/domain/predictions';
import {
  diffMinutesUtc,
  formatClockSeconds,
  formatDurationMinutes,
  formatLocalTime,
  getChildAgeInfo,
  getLocalDateKey
} from '@/domain/time';
import {
  formatPredictionLabel,
  getNursingTotalSeconds,
  getSleepElapsedSeconds,
  isAlertDismissed
} from '@/domain/timers';
import { SleepModal } from '@/features/modals/SleepModal';
import { FeedModal } from '@/features/modals/FeedModal';
import { NappyModal } from '@/features/modals/NappyModal';
import { SolidsModal } from '@/features/modals/SolidsModal';

interface TodayTabProps {
  onOpenSickness: () => void;
  onOpenPumping?: () => void;
}

export function TodayTab({ onOpenSickness }: TodayTabProps) {
  const {
    activeChild,
    settings,
    sleeps,
    feeds,
    nappies,
    temperatures,
    routines,
    routineLogs,
    foods,
    pumpings,
    dismissAlert,
    logRoutineDose,
    addPumpingLog,
    updateSettings,
    showToast
  } = useApp();

  const [tick, setTick] = useState(0);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [feedModal, setFeedModal] = useState<{ open: boolean; tab: 'nursing' | 'bottle' }>({ open: false, tab: 'nursing' });
  const [nappyOpen, setNappyOpen] = useState(false);
  const [solidsOpen, setSolidsOpen] = useState(false);
  const [pumpOpen, setPumpOpen] = useState(false);
  const [pumpMl, setPumpMl] = useState('120');
  const [notifBannerDismissed, setNotifBannerDismissed] = useState(false);

  const activeSleep = sleeps.find((s) => !s.endUtc) ?? null;
  const activeNursing = feeds.find((f) => !f.endUtc && f.mode === 'breast') ?? null;
  const isAnyTimerRunning = Boolean((activeSleep && !activeSleep.pausedAtUtc) || activeNursing?.activeSide);

  useEffect(() => {
    const intervalMs = isAnyTimerRunning ? 1000 : 30000;
    const id = setInterval(() => setTick((t) => t + 1), intervalMs);
    return () => clearInterval(id);
  }, [isAnyTimerRunning]);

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
    }).filter((a) => !isAlertDismissed(a.id, settings.dismissedAlerts));
  }, [age, nappies, feeds, sleeps, temperatures, settings.alertRules, settings.dismissedAlerts]);

  const prediction = useMemo(() => {
    if (!age) return null;
    return predictSchedule({ ageMonths: age.correctedMonths, sleeps, feeds });
  }, [age, sleeps, feeds]);

  const baseline = useMemo(() => (age ? getAgeBaseline(age.correctedMonths) : null), [age]);

  const lastSleep = useMemo(
    () => [...sleeps].filter((s) => s.endUtc).sort((a, b) => Date.parse(b.endUtc!) - Date.parse(a.endUtc!))[0],
    [sleeps]
  );
  const lastNursing = useMemo(
    () => [...feeds].filter((f) => f.endUtc && f.mode === 'breast').sort((a, b) => Date.parse(b.endUtc!) - Date.parse(a.endUtc!))[0],
    [feeds]
  );
  const lastBottle = useMemo(
    () => [...feeds].filter((f) => f.endUtc && f.mode !== 'breast').sort((a, b) => Date.parse(b.endUtc!) - Date.parse(a.endUtc!))[0],
    [feeds]
  );
  const lastNappy = useMemo(
    () => [...nappies].sort((a, b) => Date.parse(b.timestampUtc) - Date.parse(a.timestampUtc))[0],
    [nappies]
  );
  const lastFood = useMemo(
    () => [...foods].sort((a, b) => Date.parse(b.timestampUtc ?? `${b.dateTried}T00:00:00Z`) - Date.parse(a.timestampUtc ?? `${a.dateTried}T00:00:00Z`))[0],
    [foods]
  );
  const lastPump = useMemo(
    () => [...pumpings].sort((a, b) => Date.parse(b.timestampUtc) - Date.parse(a.timestampUtc))[0],
    [pumpings]
  );

  const revisitFoods = useMemo(() => getFoodRevisitRecommendations(foods, getLocalDateKey()), [foods]);

  const medRoutines = useMemo(
    () =>
      routines
        .filter((r) => r.active && r.minIntervalHours && r.minIntervalHours > 0)
        .map((r) => getMedicationSpacing(r, routineLogs)),
    [routines, routineLogs]
  );

  if (!activeChild || !age || !prediction || !baseline) return null;

  const predDisplay = settings.predictionDisplay ?? 'clock';
  const nextSleepLabel = formatPredictionLabel(prediction.nextNapUtc, predDisplay);
  const canAskNotif =
    !notifBannerDismissed &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'default';

  const sleepTimerText = activeSleep ? formatClockSeconds(getSleepElapsedSeconds(activeSleep)) : null;
  const nursingTimerText = activeNursing ? formatClockSeconds(getNursingTotalSeconds(activeNursing)) : null;

  return (
    <div className="space-y-3.5">
      {/* Top Next Predicted Sleep Banner (Huckleberry SweetSpot inspired) */}
      <div className="surface-card rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-bold"
              style={{ backgroundColor: 'var(--cta-save-bg)', color: 'var(--cta-save-fg)' }}
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              Next sleep
            </span>
            <span className="text-[17px] font-bold tabular">{nextSleepLabel}</span>
          </div>
          <div className="text-[13px] mt-1 truncate" style={{ color: 'var(--muted)' }}>
            {baseline.napsPerDay} · ~{Math.round(prediction.blendedWakeWindowMins)}m wake window
          </div>
        </div>
        <button
          type="button"
          onClick={() => void updateSettings({ predictionDisplay: predDisplay === 'clock' ? 'countdown' : 'clock' })}
          className="btn-press px-2.5 py-2 rounded-xl surface-subtle text-[12px] font-semibold shrink-0 min-h-[44px]"
          title="Switch between clock time and countdown"
        >
          {predDisplay === 'clock' ? 'Clock' : 'Countdown'}
        </button>
      </div>

      {/* Gentle Notification Opt-in Banner (direct synchronous tap gesture for iOS & Android) */}
      {canAskNotif && (
        <div className="surface-card rounded-2xl px-3.5 py-3 flex items-center justify-between gap-2 text-[13px]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className="w-5 h-5 shrink-0" style={{ color: 'var(--sleep)' }} aria-hidden="true" />
            <span className="truncate">Enable notifications for timers &amp; alerts?</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                // Synchronous user gesture required by iOS Safari WebKit
                void Notification.requestPermission().then((p) => {
                  setNotifBannerDismissed(true);
                  showToast(p === 'granted' ? 'Notifications enabled' : 'Notifications dismissed');
                });
              }}
              className="btn-press px-3 py-1.5 rounded-xl font-semibold min-h-[40px]"
              style={{ backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' }}
            >
              Allow
            </button>
            <button
              type="button"
              onClick={() => setNotifBannerDismissed(true)}
              className="px-2 py-1.5 min-h-[40px]"
              style={{ color: 'var(--muted)' }}
            >
              Later
            </button>
          </div>
        </div>
      )}

      {/* Persisted Dismissible Alert Banners */}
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
            <div className="font-semibold" style={{ color: alert.severity === 'urgent' ? 'var(--alert)' : 'var(--warn)' }}>
              {alert.title}
            </div>
            <div className="mt-0.5">{alert.detail}</div>
          </div>
          <button
            type="button"
            onClick={() => void dismissAlert(alert.id)}
            className="px-2.5 py-1.5 text-[13px] font-medium min-h-[44px]"
            style={{ color: 'var(--muted)' }}
          >
            Hide
          </button>
        </div>
      ))}

      {/* Large Colour-Coded Activity Tiles (Huckleberry inspired) */}
      <div className="space-y-3">
        {/* 1. Sleep (Full width) */}
        <button
          type="button"
          onClick={() => setSleepOpen(true)}
          className="btn-press w-full rounded-2xl px-5 py-5 flex items-center justify-between gap-3 text-left min-h-[84px]"
          style={{ backgroundColor: 'var(--tile-sleep-bg)', color: 'var(--tile-sleep-fg)' }}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <Moon className="w-8 h-8 shrink-0 opacity-85" strokeWidth={2} aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[19px] font-bold leading-tight">Sleep</div>
              <div className="text-[13px] font-medium mt-0.5 tabular" style={{ color: 'var(--tile-sleep-sub)' }}>
                {activeSleep
                  ? activeSleep.pausedAtUtc ? 'Paused · tap to review' : `Started ${formatLocalTime(activeSleep.startUtc)}`
                  : lastSleep?.endUtc
                    ? `Awake ${formatDurationMinutes(diffMinutesUtc(lastSleep.endUtc))}`
                    : 'Tap to start timer'}
              </div>
            </div>
          </div>
          {sleepTimerText && (
            <span
              className="px-3 py-1 rounded-full text-[14px] font-bold tabular shrink-0"
              style={{ backgroundColor: '#FFFFFF', color: '#0E7490' }}
            >
              {sleepTimerText}
            </span>
          )}
        </button>

        {/* 2. Nursing & Bottle (2-column split) */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setFeedModal({ open: true, tab: 'nursing' })}
            className="btn-press rounded-2xl px-4 py-4 flex flex-col justify-between gap-2 text-left min-h-[96px]"
            style={{ backgroundColor: 'var(--tile-feed-bg)', color: 'var(--tile-feed-fg)' }}
          >
            <div className="flex items-center justify-between gap-1">
              <Baby className="w-6 h-6 opacity-85" strokeWidth={2} aria-hidden="true" />
              {nursingTimerText && (
                <span className="px-2 py-0.5 rounded-full text-[12px] font-bold tabular" style={{ backgroundColor: '#FFFFFF', color: '#C2410C' }}>
                  {nursingTimerText}
                </span>
              )}
            </div>
            <div>
              <div className="text-[17px] font-bold leading-tight">Nursing</div>
              <div className="text-[13px] font-medium mt-0.5 tabular truncate" style={{ color: 'var(--tile-feed-sub)' }}>
                {activeNursing
                  ? activeNursing.activeSide ? `Side ${activeNursing.activeSide}` : 'Paused'
                  : lastNursing?.endUtc
                    ? `${formatDurationMinutes(diffMinutesUtc(lastNursing.endUtc))} ago`
                    : 'Tap to start'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFeedModal({ open: true, tab: 'bottle' })}
            className="btn-press rounded-2xl px-4 py-4 flex flex-col justify-between gap-2 text-left min-h-[96px]"
            style={{ backgroundColor: 'var(--tile-feed-bg)', color: 'var(--tile-feed-fg)' }}
          >
            <Milk className="w-6 h-6 opacity-85" strokeWidth={2} aria-hidden="true" />
            <div>
              <div className="text-[17px] font-bold leading-tight">Bottle</div>
              <div className="text-[13px] font-medium mt-0.5 tabular truncate" style={{ color: 'var(--tile-feed-sub)' }}>
                {lastBottle?.endUtc
                  ? `${formatDurationMinutes(diffMinutesUtc(lastBottle.endUtc))} ago · ${lastBottle.amountMl ?? 0}mL`
                  : 'Formula / Expr.'}
              </div>
            </div>
          </button>
        </div>

        {/* 3. Solids (Full width) */}
        <button
          type="button"
          onClick={() => setSolidsOpen(true)}
          className="btn-press w-full rounded-2xl px-5 py-4 flex items-center justify-between gap-3 text-left min-h-[76px]"
          style={{ backgroundColor: 'var(--tile-solids-bg)', color: 'var(--tile-solids-fg)' }}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <Utensils className="w-7 h-7 shrink-0 opacity-85" strokeWidth={2} aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[18px] font-bold leading-tight">Solids</div>
              <div className="text-[13px] font-medium mt-0.5 truncate" style={{ color: 'var(--tile-solids-sub)' }}>
                {revisitFoods.length > 0
                  ? `Revisit: ${revisitFoods[0].foodName}`
                  : lastFood
                    ? `Last: ${lastFood.foodName} (${lastFood.rating}/5)`
                    : 'Log food & reactions'}
              </div>
            </div>
          </div>
        </button>

        {/* 4. Nappy (Full width) */}
        <button
          type="button"
          onClick={() => setNappyOpen(true)}
          className="btn-press w-full rounded-2xl px-5 py-4 flex items-center justify-between gap-3 text-left min-h-[76px]"
          style={{ backgroundColor: 'var(--tile-nappy-bg)', color: 'var(--tile-nappy-fg)' }}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <Droplets className="w-7 h-7 shrink-0 opacity-85" strokeWidth={2} aria-hidden="true" />
            <div className="min-w-0">
              <div className="text-[18px] font-bold leading-tight">Nappy</div>
              <div className="text-[13px] font-medium mt-0.5 tabular truncate" style={{ color: 'var(--tile-nappy-sub)' }}>
                {lastNappy
                  ? `${formatDurationMinutes(diffMinutesUtc(lastNappy.timestampUtc))} ago · ${lastNappy.hasPoop ? (lastNappy.wet !== 'none' ? 'Mixed' : 'Poo') : lastNappy.wet !== 'none' ? 'Pee' : 'Dry'}`
                  : 'Tap to log'}
              </div>
            </div>
          </div>
        </button>

        {/* 5. Optional Pumping Tile */}
        {settings.pumpingEnabled && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setPumpOpen((o) => !o)}
              className="btn-press w-full rounded-2xl px-5 py-4 flex items-center justify-between gap-3 text-left min-h-[72px]"
              style={{ backgroundColor: 'var(--tile-pump-bg)', color: 'var(--tile-pump-fg)' }}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Milk className="w-7 h-7 shrink-0 opacity-85" strokeWidth={2} aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[17px] font-bold leading-tight">Pumping</div>
                  <div className="text-[13px] font-medium mt-0.5 tabular truncate" style={{ color: 'var(--tile-pump-sub)' }}>
                    {lastPump ? `${formatDurationMinutes(diffMinutesUtc(lastPump.timestampUtc))} ago · ${lastPump.amountMl} mL` : 'Log expressed stash'}
                  </div>
                </div>
              </div>
            </button>
            {pumpOpen && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const num = Number(pumpMl);
                  if (!Number.isFinite(num) || num <= 0) return;
                  await addPumpingLog(num, 'both', true);
                  setPumpOpen(false);
                }}
                className="surface-card rounded-2xl p-3 flex items-center gap-2"
              >
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={pumpMl}
                  onChange={(e) => setPumpMl(e.target.value)}
                  placeholder="Volume (mL)"
                  aria-label="Pumped volume in mL"
                  className="flex-1 px-3 py-2 rounded-xl surface-subtle tabular min-h-[44px]"
                />
                <button
                  type="submit"
                  className="btn-press px-4 py-2 rounded-xl font-semibold min-h-[44px]"
                  style={{ backgroundColor: 'var(--tile-pump-bg)', color: 'var(--tile-pump-fg)' }}
                >
                  Log mL
                </button>
              </form>
            )}
          </div>
        )}

        {/* 6. Optional Sickness & Doctor Tile */}
        {settings.sicknessTileEnabled !== false && (
          <button
            type="button"
            onClick={onOpenSickness}
            className="btn-press w-full rounded-2xl px-5 py-4 flex items-center justify-between gap-3 text-left min-h-[72px]"
            style={{ backgroundColor: 'var(--tile-sick-bg)', color: 'var(--tile-sick-fg)' }}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <HeartPulse className="w-7 h-7 shrink-0 opacity-85" strokeWidth={2} aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-[17px] font-bold leading-tight">Sickness &amp; Temp</div>
                <div className="text-[13px] font-medium mt-0.5 truncate" style={{ color: 'var(--tile-sick-sub)' }}>
                  Log fever, photos &amp; Doctor summary
                </div>
              </div>
            </div>
          </button>
        )}
      </div>

      {/* Conditional Active Medication Safe-Spacing Cards (only shown when active) */}
      {medRoutines.map((med) => (
        <div key={med.routine.id} className="surface-card rounded-2xl p-3.5 space-y-2 text-[13px]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold flex items-center gap-1.5">
              <Pill className="w-4 h-4" style={{ color: med.isEligibleNow ? 'var(--nappy)' : 'var(--warn)' }} aria-hidden="true" />
              {med.routine.name} {med.routine.dose ? `(${med.routine.dose})` : ''}
            </span>
            <button
              type="button"
              onClick={() => void logRoutineDose(med.routine)}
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
              ? `Last given ${formatDurationMinutes(med.minsSinceLast ?? 0)} ago (${formatLocalTime(med.lastGivenUtc)}) · Next ${formatLocalTime(med.nextEligibleUtc ?? med.lastGivenUtc)}`
              : 'Not given yet today'}
          </div>
          <div className="w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--card-2)' }}>
            <div
              className="h-full rounded-full"
              style={{ width: `${med.progressPct}%`, backgroundColor: med.isEligibleNow ? 'var(--nappy)' : 'var(--warn)' }}
            />
          </div>
        </div>
      ))}

      {/* Reusable Full-Screen Logging Modals */}
      <SleepModal open={sleepOpen} onClose={() => setSleepOpen(false)} />
      <FeedModal open={feedModal.open} initialTab={feedModal.tab} onClose={() => setFeedModal((m) => ({ ...m, open: false }))} />
      <NappyModal open={nappyOpen} onClose={() => setNappyOpen(false)} />
      <SolidsModal open={solidsOpen} onClose={() => setSolidsOpen(false)} />
    </div>
  );
}
