import { useEffect, useRef, useState } from 'react';
import { Pause, Pencil, Play, RotateCcw, Thermometer, X } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { useBackClose } from '@/app/backNav';
import { SleepwearGuide } from '@/features/health/SleepwearGuide';
import { formatClockSeconds, formatDurationMinutes } from '@/domain/time';
import {
  fromLocalDateTimeInput,
  getSleepElapsedSeconds,
  inferSleepKindByTime,
  toLocalDateTimeInput
} from '@/domain/timers';
import type { SleepLog } from '@/types/models';
import { clearActiveTimerNotification } from '@/domain/timerNotifications';

interface SleepModalProps {
  open: boolean;
  editing?: SleepLog | null;
  onClose: () => void;
}

export function SleepModal({ open, editing, onClose }: SleepModalProps) {
  const { sleeps, startSleep, pauseSleep, resumeSleep, discardSleep, saveSleep, updateSleep, deleteSleep, showToast } = useApp();

  const activeSleep = editing ?? sleeps.find((s) => !s.endUtc) ?? null;
  const isEditingCompleted = Boolean(editing?.endUtc);

  const [tick, setTick] = useState(0);
  const [startStr, setStartStr] = useState('');
  const [startEdited, setStartEdited] = useState(false);
  const [endStr, setEndStr] = useState('');
  const [endEdited, setEndEdited] = useState(false);
  const [kind, setKind] = useState<'nap' | 'night'>('nap');
  const [notes, setNotes] = useState('');
  const [showNotes, setShowNotes] = useState(false);
  const [togOpen, setTogOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    if (open) {
      savingRef.current = false;
      setConfirmReset(false);
    }
  }, [open]);

  useBackClose(open, onClose);
  useBackClose(togOpen, () => setTogOpen(false));

  // Sync local form fields when modal opens or activeSleep changes
  useEffect(() => {
    if (!open) return;
    if (activeSleep) {
      setStartStr(toLocalDateTimeInput(activeSleep.startUtc));
      setStartEdited(false);
      setEndStr(toLocalDateTimeInput(activeSleep.endUtc ?? activeSleep.pausedAtUtc ?? new Date().toISOString()));
      setEndEdited(false);
      setKind(activeSleep.kind);
      setNotes(activeSleep.notes ?? '');
      setShowNotes(Boolean(activeSleep.notes));
    } else {
      const nowIso = new Date().toISOString();
      setStartStr(toLocalDateTimeInput(nowIso));
      setStartEdited(false);
      setEndStr(toLocalDateTimeInput(nowIso));
      setEndEdited(false);
      setKind(inferSleepKindByTime(nowIso));
      setNotes('');
      setShowNotes(false);
    }
  }, [open, activeSleep?.id]);

  // 1-second tick only while timer is actively running
  const isRunning = Boolean(activeSleep && !activeSleep.endUtc && !activeSleep.pausedAtUtc);
  const isPaused = Boolean(activeSleep && !activeSleep.endUtc && activeSleep.pausedAtUtc);

  useEffect(() => {
    if (!open || !isRunning) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [open, isRunning]);

  void tick;

  if (!open) return null;

  const elapsedSec = activeSleep ? getSleepElapsedSeconds(activeSleep) : 0;
  const clockParts = formatClockSeconds(elapsedSec).split(':');
  const hh = clockParts.length === 3 ? clockParts[0].padStart(2, '0') : '00';
  const mm = clockParts.length === 3 ? clockParts[1] : clockParts[0];
  const ss = clockParts.length === 3 ? clockParts[2] : clockParts[1];

  async function applyStartedAgo(minsAgo: number) {
    const anchorMs = activeSleep?.pausedAtUtc ? Date.parse(activeSleep.pausedAtUtc) : Date.now();
    const shiftedIso = new Date(anchorMs - minsAgo * 60000).toISOString();
    setStartStr(toLocalDateTimeInput(shiftedIso));
    setStartEdited(true);
    const inferred = inferSleepKindByTime(shiftedIso);
    setKind(inferred);
    if (activeSleep) {
      await updateSleep(activeSleep.id, { startUtc: shiftedIso, kind: inferred, pausedTotalSeconds: 0 });
    } else {
      await startSleep(inferred, shiftedIso);
    }
  }

  async function handleStartChange(val: string) {
    setStartStr(val);
    setStartEdited(true);
    const iso = fromLocalDateTimeInput(val);
    if (!iso) return;
    const inferred = inferSleepKindByTime(iso);
    setKind(inferred);
    if (activeSleep && !isEditingCompleted) {
      await updateSleep(activeSleep.id, { startUtc: iso, kind: inferred });
    }
  }

  async function handlePrimaryCircle() {
    if (!activeSleep) {
      const startIso = startEdited ? (fromLocalDateTimeInput(startStr) ?? new Date().toISOString()) : new Date().toISOString();
      setStartStr(toLocalDateTimeInput(startIso));
      await startSleep(kind, startIso);
    } else if (isRunning) {
      await pauseSleep(activeSleep.id);
      setEndStr(toLocalDateTimeInput(new Date().toISOString()));
    } else if (isPaused) {
      await resumeSleep(activeSleep.id);
    }
  }

  const previewStartIso = startEdited
    ? fromLocalDateTimeInput(startStr)
    : (activeSleep?.startUtc ?? fromLocalDateTimeInput(startStr));
  const previewEndIso = endEdited
    ? fromLocalDateTimeInput(endStr)
    : (activeSleep?.endUtc ?? activeSleep?.pausedAtUtc ?? fromLocalDateTimeInput(endStr));
  const showEndField = isPaused || isEditingCompleted || !activeSleep;
  const endBeforeStart = Boolean(
    showEndField &&
      previewStartIso &&
      previewEndIso &&
      Date.parse(previewEndIso) < Date.parse(previewStartIso)
  );
  const previewDurationMins =
    showEndField && previewStartIso && previewEndIso && !endBeforeStart
      ? Math.max(0, Math.round((Date.parse(previewEndIso) - Date.parse(previewStartIso)) / 60000))
      : null;

  function bumpEndNextDay() {
    if (!previewEndIso) return;
    const nextDay = new Date(Date.parse(previewEndIso) + 24 * 3600 * 1000).toISOString();
    setEndStr(toLocalDateTimeInput(nextDay));
    setEndEdited(true);
  }

  async function handleSave() {
    if (savingRef.current) return;
    if (endBeforeStart && (isEditingCompleted || isPaused || !activeSleep)) {
      showToast('End time is before start time. Tap +1 day for overnight.');
      return;
    }
    savingRef.current = true;
    const nowIso = new Date().toISOString();
    const parsedStart = startEdited
      ? (fromLocalDateTimeInput(startStr) ?? nowIso)
      : (activeSleep?.startUtc ?? nowIso);
    const parsedEnd = fromLocalDateTimeInput(endStr) ?? nowIso;
    if (isEditingCompleted && activeSleep) {
      onClose();
      await updateSleep(activeSleep.id, {
        startUtc: parsedStart,
        endUtc: Date.parse(parsedEnd) >= Date.parse(parsedStart) ? parsedEnd : parsedStart,
        kind,
        notes: notes.trim() || undefined
      });
      return;
    }
    if (activeSleep) {
      const rawEnd = isPaused ? (endEdited ? parsedEnd : (activeSleep.pausedAtUtc ?? parsedEnd)) : nowIso;
      const safeEnd = Date.parse(rawEnd) >= Date.parse(parsedStart) ? rawEnd : parsedStart;
      void clearActiveTimerNotification('lc-active-sleep');
      onClose();
      await saveSleep(activeSleep.id, {
        startUtc: parsedStart,
        endUtc: safeEnd,
        kind,
        notes: notes.trim() || undefined
      });
      return;
    }
    // Do not start a timer when pressing Save if timer was never started and no manual times were entered
    if (!startEdited && !endEdited) {
      savingRef.current = false;
      showToast('Timer not started, nothing to log');
      return;
    }
    // Manual sleep entry when user explicitly edited Start/End times
    onClose();
    const created = await startSleep(kind, parsedStart);
    if (created) {
      await saveSleep(created.id, {
        startUtc: parsedStart,
        endUtc: Date.parse(parsedEnd) >= Date.parse(parsedStart) ? parsedEnd : nowIso,
        kind,
        notes: notes.trim() || undefined
      });
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col max-w-[480px] mx-auto"
      style={{
        backgroundColor: 'var(--bg)',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)'
      }}
      role="dialog"
      aria-modal="true"
      aria-label={isEditingCompleted ? 'Edit sleep' : 'Add sleep'}
    >
      {/* Top Bar */}
      <header className="px-4 pt-3 pb-2.5 flex items-center justify-between border-b" style={{ borderColor: 'var(--border)' }}>
        <button type="button" onClick={onClose} aria-label="Close" className="btn-press w-11 h-11 rounded-full flex items-center justify-center">
          <X className="w-6 h-6" />
        </button>
        <h2 className="text-[16px] font-semibold">{isEditingCompleted ? 'Edit sleep' : 'Add sleep'}</h2>
        <div className="flex rounded-xl p-0.5 surface-subtle">
          {(['nap', 'night'] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className="px-3 py-2 rounded-lg text-[13px] font-medium capitalize min-h-[44px]"
              style={kind === k ? { backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' } : { color: 'var(--muted)' }}
            >
              {k}
            </button>
          ))}
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col justify-between gap-5">
        {/* Editable Start & End Time Rows */}
        <div className="space-y-2.5 text-[14px]">
          <div className="flex items-center justify-between gap-3 py-2 border-b" style={{ borderColor: 'var(--border)' }}>
            <label htmlFor="sleep-start-input" style={{ color: 'var(--muted)' }}>Start Time</label>
            <input
              id="sleep-start-input"
              type="datetime-local"
              value={startStr}
              onChange={(e) => void handleStartChange(e.target.value)}
              className="bg-transparent text-right font-medium tabular outline-none min-h-[40px]"
              style={{ color: 'var(--sleep)' }}
            />
          </div>

          {showEndField && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 py-2 border-b" style={{ borderColor: 'var(--border)' }}>
                <label htmlFor="sleep-end-input" style={{ color: 'var(--muted)' }}>End Time</label>
                <input
                  id="sleep-end-input"
                  type="datetime-local"
                  value={endStr}
                  onChange={(e) => {
                    setEndStr(e.target.value);
                    setEndEdited(true);
                  }}
                  className="bg-transparent text-right font-medium tabular outline-none min-h-[44px]"
                  style={{ color: 'var(--sleep)' }}
                />
              </div>
              {endBeforeStart ? (
                <div className="flex items-center justify-between gap-2 text-[13px] px-2.5 py-2 rounded-xl" style={{ backgroundColor: 'var(--alert-soft, rgba(239,68,68,0.12))', color: 'var(--alert)' }}>
                  <span>End time is before start time</span>
                  <button
                    type="button"
                    onClick={bumpEndNextDay}
                    className="btn-press px-2.5 py-1.5 rounded-lg font-semibold min-h-[36px]"
                    style={{ backgroundColor: 'var(--alert)', color: '#FFFFFF' }}
                  >
                    +1 day
                  </button>
                </div>
              ) : previewDurationMins !== null && (isEditingCompleted || endEdited || startEdited) ? (
                <div className="text-[13px] font-medium tabular" style={{ color: 'var(--muted)' }}>
                  Duration: <span style={{ color: 'var(--text)' }}>{formatDurationMinutes(previewDurationMins)}</span>
                </div>
              ) : null}
            </div>
          )}

          {!isEditingCompleted && (
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void applyStartedAgo(5)}
                className="btn-press flex-1 py-2 rounded-xl surface-subtle text-[13px] font-medium min-h-[44px]"
              >
                Started 5m ago
              </button>
              <button
                type="button"
                onClick={() => void applyStartedAgo(15)}
                className="btn-press flex-1 py-2 rounded-xl surface-subtle text-[13px] font-medium min-h-[44px]"
              >
                Started 15m ago
              </button>
            </div>
          )}
        </div>

        {/* Center Timer Display & Big Circular Action */}
        {!isEditingCompleted && (
          <div className="flex flex-col items-center justify-center gap-6 py-2">
            <div className="text-center tabular">
              <div className="text-5xl font-bold tracking-tight">
                {hh} : {mm} : {ss}
              </div>
              <div className="grid grid-cols-3 gap-6 text-[12px] mt-1 tracking-wider uppercase" style={{ color: 'var(--muted)' }}>
                <span>Hours</span>
                <span>Min</span>
                <span>Sec</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handlePrimaryCircle()}
              className="btn-press w-40 h-40 rounded-full flex flex-col items-center justify-center gap-2 font-bold text-[15px] tracking-wide"
              style={{
                backgroundColor: 'var(--tile-sleep-bg)',
                color: 'var(--tile-sleep-fg)',
                outline: '2px dashed var(--border)',
                outlineOffset: '8px'
              }}
            >
              {isRunning ? <Pause className="w-8 h-8" /> : <Play className="w-8 h-8" />}
              <span>{isRunning ? 'PAUSE' : isPaused ? 'RESUME' : 'START'}</span>
            </button>
          </div>
        )}

        {/* Optional Notes */}
        {showNotes && (
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Notes (e.g. settled in cot, woke happy)"
            className="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-[14px] outline-none"
          />
        )}

        {/* Secondary Row + Primary Save */}
        <div className="space-y-3 pb-2">
          <div className="flex items-center justify-between gap-3">
            {activeSleep && !isEditingCompleted ? (
              <button
                type="button"
                onClick={async () => {
                  if (!confirmReset) {
                    setConfirmReset(true);
                    return;
                  }
                  void clearActiveTimerNotification('lc-active-sleep');
                  onClose();
                  await discardSleep(activeSleep.id);
                }}
                className="btn-press px-3 py-2 rounded-xl flex items-center gap-1.5 text-[14px] font-medium min-h-[44px]"
                style={{ color: 'var(--alert)' }}
              >
                <RotateCcw className="w-4 h-4" /> {confirmReset ? 'Tap again to reset' : 'Reset'}
              </button>
            ) : isEditingCompleted && activeSleep ? (
              <button
                type="button"
                onClick={async () => {
                  await deleteSleep(activeSleep.id);
                  onClose();
                }}
                className="btn-press px-3 py-2 rounded-xl text-[14px] font-medium min-h-[44px]"
                style={{ color: 'var(--alert)' }}
              >
                Delete
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setTogOpen(true)}
                className="btn-press px-3 py-2 rounded-xl flex items-center gap-1.5 text-[14px] font-medium min-h-[44px]"
                style={{ color: 'var(--sleep)' }}
              >
                <Thermometer className="w-4 h-4" /> TOG Guide
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className="btn-press px-3 py-2 rounded-xl flex items-center gap-1.5 text-[14px] font-medium min-h-[44px]"
              style={{ color: 'var(--sleep)' }}
            >
              <Pencil className="w-4 h-4" /> Add Details
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleSave()}
            className="btn-press w-full py-3.5 rounded-full font-bold text-[15px] min-h-[50px]"
            style={{ backgroundColor: 'var(--cta-save-bg)', color: 'var(--cta-save-fg)' }}
          >
            Save
          </button>
        </div>
      </div>

      {/* Inline 1-tap TOG Sleepwear Guide Sheet */}
      {togOpen && (
        <div
          className="fixed inset-0 z-[60] flex flex-col max-w-[480px] mx-auto"
          style={{
            backgroundColor: 'var(--bg)',
            paddingTop: 'env(safe-area-inset-top)',
            paddingBottom: 'env(safe-area-inset-bottom)'
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Sleepwear TOG Guide"
        >
          <header className="shrink-0 px-4 pt-3 pb-2.5 flex items-center justify-between border-b" style={{ borderColor: 'var(--border)' }}>
            <h2 className="text-[16px] font-semibold">Sleepwear TOG Guide</h2>
            <button
              type="button"
              onClick={() => setTogOpen(false)}
              aria-label="Close TOG guide"
              className="btn-press w-11 h-11 rounded-full flex items-center justify-center"
            >
              <X className="w-6 h-6" />
            </button>
          </header>
          <div className="flex-1 overflow-y-auto px-4 py-4">
            <SleepwearGuide />
          </div>
        </div>
      )}
    </div>
  );
}
