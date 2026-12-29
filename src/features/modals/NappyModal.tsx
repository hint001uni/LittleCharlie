import { useEffect, useRef, useState } from 'react';
import { Check, Cloud, Droplet, Sparkles, X } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { useBackClose } from '@/app/backNav';
import { resolveEditedTimestamp, toLocalDateTimeInput } from '@/domain/timers';
import type { NappyLog, PoopColor, PoopConsistency, PoopSize, WetLevel } from '@/types/models';

const POOP_COLORS: { id: PoopColor; label: string; hex: string; flag?: boolean }[] = [
  { id: 'yellow', label: 'Yellow', hex: '#FACC15' },
  { id: 'mustard', label: 'Mustard', hex: '#CA8A04' },
  { id: 'brown', label: 'Brown', hex: '#854D0E' },
  { id: 'dark', label: 'Dark (!)', hex: '#27272A', flag: true },
  { id: 'green', label: 'Green', hex: '#4D7C0F' },
  { id: 'red', label: 'Red (!)', hex: '#DC2626', flag: true },
  { id: 'pale', label: 'Pale (!)', hex: '#F3F4F6', flag: true }
];

type NappyKind = 'pee' | 'poo' | 'mixed' | 'dry';

interface NappyModalProps {
  open: boolean;
  editing?: NappyLog | null;
  onClose: () => void;
}

export function NappyModal({ open, editing, onClose }: NappyModalProps) {
  const { addNappy, updateNappy, deleteNappy } = useApp();

  const [mode, setMode] = useState<'nappy' | 'potty'>('nappy');
  const [kind, setKind] = useState<NappyKind>('pee');
  const [timeStr, setTimeStr] = useState('');
  const [size, setSize] = useState<PoopSize>('medium');
  const [color, setColor] = useState<PoopColor>('mustard');
  const [consistency, setConsistency] = useState<PoopConsistency>('soft');
  const [notes, setNotes] = useState('');
  const savingRef = useRef(false);

  useBackClose(open, onClose);

  useEffect(() => {
    if (!open) return;
    savingRef.current = false;
    if (editing) {
      setMode(editing.mode ?? 'nappy');
      setTimeStr(toLocalDateTimeInput(editing.timestampUtc));
      if (editing.hasPoop && editing.wet !== 'none') setKind('mixed');
      else if (editing.hasPoop) setKind('poo');
      else if (editing.wet !== 'none') setKind('pee');
      else setKind('dry');
      setSize(editing.poopSize ?? 'medium');
      setColor(editing.poopColor ?? 'mustard');
      setConsistency(editing.poopConsistency ?? 'soft');
      setNotes(editing.notes ?? '');
    } else {
      setMode('nappy');
      setKind('pee');
      setTimeStr(toLocalDateTimeInput(new Date().toISOString()));
      setSize('medium');
      setColor('mustard');
      setConsistency('soft');
      setNotes('');
    }
  }, [open, editing?.id]);

  if (!open) return null;

  const hasPoop = kind === 'poo' || kind === 'mixed';
  const wet: WetLevel = kind === 'pee' || kind === 'mixed'
    ? (size === 'small' ? 'light' : size === 'large' ? 'heavy' : 'normal')
    : 'none';

  async function handleSave() {
    if (savingRef.current) return;
    savingRef.current = true;
    const nowIso = new Date().toISOString();
    const ts = editing
      ? resolveEditedTimestamp(timeStr, editing.timestampUtc, nowIso)
      : resolveEditedTimestamp(timeStr, nowIso, nowIso);
    const payload = {
      mode,
      wet,
      hasPoop,
      poopSize: hasPoop ? size : undefined,
      poopColor: hasPoop ? color : undefined,
      poopConsistency: hasPoop ? consistency : undefined,
      notes: notes.trim() || undefined
    };
    onClose();
    if (editing) {
      await updateNappy(editing.id, { ...payload, timestampUtc: ts });
    } else {
      await addNappy(payload, ts);
    }
  }

  const kinds: { id: NappyKind; label: string; icon: typeof Droplet }[] = [
    { id: 'pee', label: 'Pee', icon: Droplet },
    { id: 'poo', label: 'Poo', icon: Cloud },
    { id: 'mixed', label: 'Mixed', icon: Sparkles },
    { id: 'dry', label: 'Dry', icon: Check }
  ];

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
      aria-label={editing ? 'Edit nappy' : 'Add nappy'}
    >
      <header className="px-4 pt-3 pb-2.5 flex items-center justify-between border-b" style={{ borderColor: 'var(--border)' }}>
        <button type="button" onClick={onClose} aria-label="Close" className="btn-press w-11 h-11 rounded-full flex items-center justify-center">
          <X className="w-6 h-6" />
        </button>
        <h2 className="text-[16px] font-semibold">{editing ? 'Edit nappy' : 'Add nappy'}</h2>
        {editing ? (
          <button
            type="button"
            onClick={async () => {
              await deleteNappy(editing.id);
              onClose();
            }}
            className="btn-press px-2 py-2 text-[13px] font-medium min-h-[44px]"
            style={{ color: 'var(--alert)' }}
          >
            Delete
          </button>
        ) : (
          <span className="w-11" />
        )}
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {/* Nappy / Potty Segmented Toggle */}
        <div className="grid grid-cols-2 rounded-xl overflow-hidden border" style={{ borderColor: 'var(--border)' }}>
          {(['nappy', 'potty'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className="py-2.5 font-semibold text-[14px] capitalize min-h-[44px]"
              style={
                mode === m
                  ? { backgroundColor: 'var(--cta-save-bg)', color: 'var(--cta-save-fg)' }
                  : { backgroundColor: 'var(--card)', color: 'var(--text)' }
              }
            >
              {m}
            </button>
          ))}
        </div>

        {/* Editable Time */}
        <div className="flex items-center justify-between gap-3 py-2 border-b text-[14px]" style={{ borderColor: 'var(--border)' }}>
          <label htmlFor="nappy-time-input" style={{ color: 'var(--muted)' }}>Start time</label>
          <input
            id="nappy-time-input"
            type="datetime-local"
            value={timeStr}
            onChange={(e) => setTimeStr(e.target.value)}
            className="bg-transparent text-right font-medium tabular outline-none min-h-[40px]"
            style={{ color: 'var(--sleep)' }}
          />
        </div>

        {/* Circular 4-Kind Selector */}
        <div className="grid grid-cols-4 gap-2">
          {kinds.map((item) => {
            const Icon = item.icon;
            const selected = kind === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setKind(item.id)}
                className="btn-press flex flex-col items-center justify-center rounded-full aspect-square gap-1 font-semibold text-[13px]"
                style={
                  selected
                    ? { backgroundColor: '#8B5A2B', color: '#FFFFFF', border: '2px solid var(--tile-nappy-bg)' }
                    : { backgroundColor: 'var(--card)', border: '1px solid var(--border)', color: 'var(--text)' }
                }
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Size (for Pee, Poo, Mixed) */}
        {kind !== 'dry' && (
          <div className="space-y-2">
            <div className="text-[14px] font-semibold">Size</div>
            <div className="grid grid-cols-3 rounded-xl overflow-hidden border" style={{ borderColor: 'var(--border)' }}>
              {([
                { id: 'small', label: 'Little' },
                { id: 'medium', label: 'Medium' },
                { id: 'large', label: 'Big' }
              ] as const).map((sz) => (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => setSize(sz.id)}
                  className="py-2.5 text-[14px] font-medium min-h-[44px]"
                  style={
                    size === sz.id
                      ? { backgroundColor: 'var(--sleep-bg)', color: 'var(--sleep)', fontWeight: 700 }
                      : { backgroundColor: 'var(--card)', color: 'var(--text)' }
                  }
                >
                  {sz.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Poop Colour & Consistency */}
        {hasPoop && (
          <>
            <div className="space-y-2">
              <div className="text-[14px] font-semibold">Colour</div>
              <div className="flex flex-wrap gap-2">
                {POOP_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setColor(c.id)}
                    className="btn-press px-2.5 py-2 rounded-full flex items-center gap-1.5 text-[13px] font-medium min-h-[44px]"
                    style={
                      color === c.id
                        ? { backgroundColor: 'var(--card-2)', border: '2px solid var(--text)' }
                        : { backgroundColor: 'var(--card)', border: '1px solid var(--border)' }
                    }
                  >
                    <span className="w-4 h-4 rounded-full border border-black/20" style={{ backgroundColor: c.hex }} />
                    <span>{c.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[14px] font-semibold">Consistency</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['watery', 'runny', 'mushy', 'soft', 'firm', 'hard'] as PoopConsistency[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setConsistency(c)}
                    className="btn-press py-2.5 rounded-xl text-[13px] font-medium capitalize min-h-[44px]"
                    style={
                      consistency === c
                        ? { backgroundColor: 'var(--feed-bg)', color: 'var(--feed)', border: '1px solid var(--feed)' }
                        : { backgroundColor: 'var(--card)', border: '1px solid var(--border)' }
                    }
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional note (e.g. slight redness)"
          className="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-[14px] min-h-[44px] outline-none"
        />
      </div>

      {/* Pinned Save CTA */}
      <div className="px-5 py-4 border-t" style={{ borderColor: 'var(--border)' }}>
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
  );
}
