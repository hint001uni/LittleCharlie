import { useEffect, useRef, useState } from 'react';
import { Pause, Pencil, Play, RotateCcw, X } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { useBackClose } from '@/app/backNav';
import { formatClockSeconds } from '@/domain/time';
import {
  fromLocalDateTimeInput,
  getNursingSideSeconds,
  getNursingTotalSeconds,
  toLocalDateTimeInput
} from '@/domain/timers';
import { clearActiveTimerNotification } from '@/domain/timerNotifications';
import type { FeedLog } from '@/types/models';

interface FeedModalProps {
  open: boolean;
  initialTab?: 'nursing' | 'bottle';
  editing?: FeedLog | null;
  onClose: () => void;
}

export function FeedModal({ open, initialTab = 'nursing', editing, onClose }: FeedModalProps) {
  const {
    feeds,
    toggleNursingSide,
    saveNursingFeed,
    discardFeed,
    logBottleFeed,
    updateFeed,
    deleteFeed
  } = useApp();

  const activeNursing = !editing ? feeds.find((f) => !f.endUtc && f.mode === 'breast') ?? null : null;
  const lastCompletedNursing = [...feeds]
    .filter((f) => f.endUtc && f.mode === 'breast')
    .sort((a, b) => Date.parse(b.startUtc) - Date.parse(a.startUtc))[0];

  const [tab, setTab] = useState<'nursing' | 'bottle'>(initialTab);
  const [bottleType, setBottleType] = useState<'formula' | 'expressed'>('formula');
  const [amountMl, setAmountMl] = useState(150);
  const [startStr, setStartStr] = useState('');
  const [notes, setNotes] = useState('');
  const [showNotes, setShowNotes] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const savingRef = useRef(false);

  useBackClose(open, onClose);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!open) return;
    savingRef.current = false;
    setConfirmReset(false);
    if (editing) {
      setTab(editing.mode === 'breast' ? 'nursing' : 'bottle');
      if (editing.mode === 'expressed') setBottleType('expressed');
      else setBottleType('formula');
      setAmountMl(editing.amountMl ?? 150);
      setStartStr(toLocalDateTimeInput(editing.startUtc));
      setNotes(editing.notes ?? '');
      setShowNotes(Boolean(editing.notes));
    } else {
      setTab(activeNursing ? 'nursing' : initialTab);
      setStartStr(toLocalDateTimeInput(activeNursing?.startUtc ?? new Date().toISOString()));
      setNotes(activeNursing?.notes ?? '');
      setShowNotes(Boolean(activeNursing?.notes));
    }
  }, [open, initialTab, editing?.id, activeNursing?.id]);

  const isNursingRunning = Boolean(activeNursing?.activeSide);
  useEffect(() => {
    if (!open || !isNursingRunning) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [open, isNursingRunning]);

  void tick;

  if (!open) return null;

  const targetNursing = editing?.mode === 'breast' ? editing : activeNursing;
  const leftSec = targetNursing ? getNursingSideSeconds(targetNursing, 'L') : 0;
  const rightSec = targetNursing ? getNursingSideSeconds(targetNursing, 'R') : 0;
  const totalSec = targetNursing ? getNursingTotalSeconds(targetNursing) : 0;
  const parts = formatClockSeconds(totalSec).split(':');
  const hh = parts.length === 3 ? parts[0].padStart(2, '0') : '00';
  const mm = parts.length === 3 ? parts[1] : parts[0];
  const ss = parts.length === 3 ? parts[2] : parts[1];
  const lastHintSide = activeNursing?.lastSide ?? lastCompletedNursing?.lastSide ?? (lastCompletedNursing?.side === 'R' ? 'R' : lastCompletedNursing?.side === 'L' ? 'L' : undefined);

  async function handleSave() {
    if (savingRef.current) return;
    savingRef.current = true;
    const nowIso = new Date().toISOString();
    const parsedStart = fromLocalDateTimeInput(startStr) ?? nowIso;
    if (editing) {
      const startIso = startStr === toLocalDateTimeInput(editing.startUtc) ? editing.startUtc : parsedStart;
      onClose();
      await updateFeed(editing.id, {
        startUtc: startIso,
        mode: tab === 'nursing' ? 'breast' : bottleType,
        amountMl: tab === 'bottle' ? amountMl : undefined,
        notes: notes.trim() || undefined
      });
      return;
    }

    if (tab === 'nursing') {
      if (activeNursing) {
        const startIso = startStr === toLocalDateTimeInput(activeNursing.startUtc) ? activeNursing.startUtc : parsedStart;
        void clearActiveTimerNotification('lc-active-feed');
        onClose();
        await saveNursingFeed(activeNursing.id, { startUtc: startIso, notes: notes.trim() || undefined });
      } else {
        onClose();
      }
      return;
    }

    const bottleStart = startStr === toLocalDateTimeInput(nowIso) ? nowIso : parsedStart;
    onClose();
    await logBottleFeed(bottleType, amountMl, bottleStart, notes.trim() || undefined);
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
      aria-label={editing ? 'Edit feeding' : 'Add feeding'}
    >
      <header className="px-4 pt-3 pb-2.5 flex items-center justify-between border-b" style={{ borderColor: 'var(--border)' }}>
        <button type="button" onClick={onClose} aria-label="Close" className="btn-press w-11 h-11 rounded-full flex items-center justify-center">
          <X className="w-6 h-6" />
        </button>
        <h2 className="text-[16px] font-semibold">{editing ? 'Edit feeding' : 'Add feeding'}</h2>
        <span className="w-11" />
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col justify-between gap-5">
        {/* Nursing / Bottle Segmented Control */}
        <div className="space-y-3">
          <div className="grid grid-cols-2 rounded-xl overflow-hidden border" style={{ borderColor: 'var(--border)' }}>
            {(['nursing', 'bottle'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className="py-2.5 font-semibold text-[14px] capitalize min-h-[44px]"
                style={
                  tab === t
                    ? { backgroundColor: 'var(--cta-save-bg)', color: 'var(--cta-save-fg)' }
                    : { backgroundColor: 'var(--card)', color: 'var(--text)' }
                }
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3 py-2 border-b text-[14px]" style={{ borderColor: 'var(--border)' }}>
            <label htmlFor="feed-start-input" style={{ color: 'var(--muted)' }}>Start Time</label>
            <input
              id="feed-start-input"
              type="datetime-local"
              value={startStr}
              onChange={(e) => setStartStr(e.target.value)}
              className="bg-transparent text-right font-medium tabular outline-none min-h-[40px]"
              style={{ color: 'var(--feed)' }}
            />
          </div>
        </div>

        {/* NURSING DUAL L / R TIMERS */}
        {tab === 'nursing' ? (
          <div className="flex flex-col items-center gap-6 py-2">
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

            {!editing && (
              <div className="flex items-center justify-center gap-6">
                {(['L', 'R'] as const).map((side) => {
                  const active = activeNursing?.activeSide === side;
                  const sec = side === 'L' ? leftSec : rightSec;
                  const isLast = lastHintSide === side && !active;
                  return (
                    <button
                      key={side}
                      type="button"
                      onClick={async () => {
                        await toggleNursingSide(side);
                      }}
                      className="btn-press rounded-full flex flex-col items-center justify-center gap-1 font-bold tabular transition-transform"
                      style={{
                        width: active ? '138px' : '116px',
                        height: active ? '138px' : '116px',
                        backgroundColor: active ? 'var(--tile-feed-bg)' : 'var(--feed-bg)',
                        color: active ? 'var(--tile-feed-fg)' : 'var(--feed)',
                        outline: '2px dashed var(--border)',
                        outlineOffset: '6px'
                      }}
                    >
                      {active ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6" />}
                      <span className="text-[18px]">{formatClockSeconds(sec)}</span>
                      <span className="text-[12px] font-semibold">
                        {side === 'L' ? 'Left' : 'Right'}{isLast ? ' · Last' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* BOTTLE (FORMULA / EXPRESSED) */
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(['formula', 'expressed'] as const).map((bt) => (
                <button
                  key={bt}
                  type="button"
                  onClick={() => setBottleType(bt)}
                  className="btn-press py-2.5 rounded-xl font-semibold text-[14px] capitalize min-h-[46px]"
                  style={
                    bottleType === bt
                      ? { backgroundColor: 'var(--feed-bg)', color: 'var(--feed)', border: '1px solid var(--feed)' }
                      : { backgroundColor: 'var(--card)', border: '1px solid var(--border)' }
                  }
                >
                  {bt}
                </button>
              ))}
            </div>

            <div className="surface-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px]" style={{ color: 'var(--muted)' }}>Volume (mL)</span>
                <div className="flex items-center gap-2 tabular">
                  <button
                    type="button"
                    onClick={() => setAmountMl((v) => Math.max(10, v - 10))}
                    className="btn-press px-3 py-2 rounded-xl surface-subtle font-semibold min-h-[44px]"
                  >
                    -10
                  </button>
                  <input
                    type="number"
                    min={5}
                    max={400}
                    step={5}
                    value={amountMl}
                    onChange={(e) => setAmountMl(Math.max(0, Number(e.target.value) || 0))}
                    aria-label="Bottle volume in mL"
                    className="w-20 text-center py-2 rounded-xl surface-subtle text-[18px] font-bold min-h-[44px]"
                  />
                  <button
                    type="button"
                    onClick={() => setAmountMl((v) => Math.min(400, v + 10))}
                    className="btn-press px-3 py-2 rounded-xl surface-subtle font-semibold min-h-[44px]"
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
                    onClick={() => setAmountMl(ml)}
                    className="btn-press py-2.5 rounded-xl font-semibold text-[13px] min-h-[44px]"
                    style={
                      amountMl === ml
                        ? { backgroundColor: 'var(--tile-feed-bg)', color: 'var(--tile-feed-fg)' }
                        : { backgroundColor: 'var(--card-2)' }
                    }
                  >
                    {ml}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {showNotes && (
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Notes (e.g. burped well, sleepy feed)"
            className="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-[14px] outline-none"
          />
        )}

        <div className="space-y-3 pb-2">
          <div className="flex items-center justify-between">
            {activeNursing && tab === 'nursing' && !editing ? (
              <button
                type="button"
                onClick={async () => {
                  if (!confirmReset) {
                    setConfirmReset(true);
                    return;
                  }
                  void clearActiveTimerNotification('lc-active-feed');
                  onClose();
                  await discardFeed(activeNursing.id);
                }}
                className="btn-press px-3 py-2 rounded-xl flex items-center gap-1.5 text-[14px] font-medium min-h-[44px]"
                style={{ color: 'var(--alert)' }}
              >
                <RotateCcw className="w-4 h-4" /> {confirmReset ? 'Tap again to reset' : 'Reset'}
              </button>
            ) : editing ? (
              <button
                type="button"
                onClick={async () => {
                  await deleteFeed(editing.id);
                  onClose();
                }}
                className="btn-press px-3 py-2 rounded-xl text-[14px] font-medium min-h-[44px]"
                style={{ color: 'var(--alert)' }}
              >
                Delete
              </button>
            ) : (
              <span />
            )}

            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className="btn-press px-3 py-2 rounded-xl flex items-center gap-1.5 text-[14px] font-medium min-h-[44px]"
              style={{ color: 'var(--feed)' }}
            >
              <Pencil className="w-4 h-4" /> Add Details
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={tab === 'nursing' && !editing && !activeNursing}
            className="btn-press w-full py-3.5 rounded-full font-bold text-[15px] min-h-[50px] disabled:opacity-50"
            style={{ backgroundColor: 'var(--cta-save-bg)', color: 'var(--cta-save-fg)' }}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
