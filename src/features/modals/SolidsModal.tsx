import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { getFoodRevisitRecommendations } from '@/domain/alerts';
import { getLocalDateKey } from '@/domain/time';
import { fromLocalDateTimeInput, toLocalDateTimeInput } from '@/domain/timers';
import type { FoodReactionType } from '@/types/models';

interface SolidsModalProps {
  open: boolean;
  onClose: () => void;
}

export function SolidsModal({ open, onClose }: SolidsModalProps) {
  const { foods, addFoodEntry } = useApp();
  const [foodName, setFoodName] = useState('');
  const [timeStr, setTimeStr] = useState('');
  const [rating, setRating] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [reaction, setReaction] = useState<FoodReactionType>('none');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    setFoodName('');
    setTimeStr(toLocalDateTimeInput(new Date().toISOString()));
    setRating(4);
    setReaction('none');
    setNotes('');
  }, [open]);

  if (!open) return null;

  const today = getLocalDateKey();
  const revisit = getFoodRevisitRecommendations(foods, today);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!foodName.trim()) return;
    const ts = fromLocalDateTimeInput(timeStr) ?? new Date().toISOString();
    await addFoodEntry({
      foodName: foodName.trim(),
      dateTried: getLocalDateKey(ts),
      timestampUtc: ts,
      rating,
      reaction,
      notes: notes.trim() || undefined,
      revisitAfterDays: rating <= 3 && reaction !== 'allergy' ? 7 : undefined
    });
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col max-w-[480px] mx-auto"
      style={{ backgroundColor: 'var(--bg)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Add solids"
    >
      <header className="px-4 pt-3 pb-2.5 flex items-center justify-between border-b" style={{ borderColor: 'var(--border)' }}>
        <button type="button" onClick={onClose} aria-label="Close" className="btn-press w-11 h-11 rounded-full flex items-center justify-center">
          <X className="w-6 h-6" />
        </button>
        <h2 className="text-[16px] font-semibold">Add solids</h2>
        <span className="w-11" />
      </header>

      <form onSubmit={(e) => void handleSave(e)} className="flex-1 overflow-y-auto px-5 py-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          {revisit.length > 0 && (
            <div className="rounded-2xl p-3 text-[13px]" style={{ backgroundColor: 'var(--warn-bg)', border: '1px solid var(--warn)' }}>
              <div className="font-semibold" style={{ color: 'var(--warn)' }}>Good time to revisit</div>
              <div className="mt-0.5">{revisit.map((f) => `${f.foodName} (${f.rating}/5)`).join(', ')}</div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 py-2 border-b text-[14px]" style={{ borderColor: 'var(--border)' }}>
            <label htmlFor="solids-time-input" style={{ color: 'var(--muted)' }}>Time</label>
            <input
              id="solids-time-input"
              type="datetime-local"
              value={timeStr}
              onChange={(e) => setTimeStr(e.target.value)}
              className="bg-transparent text-right font-medium tabular outline-none min-h-[40px]"
              style={{ color: 'var(--sleep)' }}
            />
          </div>

          <input
            required
            value={foodName}
            onChange={(e) => setFoodName(e.target.value)}
            placeholder="Food name (e.g. Avocado, Egg, Sweet Potato)"
            className="w-full px-3.5 py-3 rounded-xl surface-subtle text-[15px] min-h-[48px] outline-none"
          />

          <div className="space-y-2">
            <div className="text-[14px] font-semibold">How much did they like it? (1 to 5)</div>
            <div className="grid grid-cols-5 gap-2 tabular">
              {([1, 2, 3, 4, 5] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRating(r)}
                  className="btn-press py-3 rounded-xl font-bold text-[15px] min-h-[48px]"
                  style={
                    rating === r
                      ? { backgroundColor: 'var(--tile-solids-bg)', color: 'var(--tile-solids-fg)' }
                      : { backgroundColor: 'var(--card)', border: '1px solid var(--border)' }
                  }
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[14px] font-semibold">Reaction / Allergy</div>
            <div className="grid grid-cols-3 gap-2">
              {(['none', 'sensitivity', 'allergy'] as FoodReactionType[]).map((rx) => (
                <button
                  key={rx}
                  type="button"
                  onClick={() => setReaction(rx)}
                  className="btn-press py-2.5 rounded-xl font-semibold text-[13px] capitalize min-h-[44px]"
                  style={
                    reaction === rx
                      ? {
                          backgroundColor: rx === 'none' ? 'var(--nappy-bg)' : 'var(--alert-bg)',
                          color: rx === 'none' ? 'var(--nappy)' : 'var(--alert)',
                          border: `1px solid ${rx === 'none' ? 'var(--nappy)' : 'var(--alert)'}`
                        }
                      : { backgroundColor: 'var(--card)', border: '1px solid var(--border)' }
                  }
                >
                  {rx}
                </button>
              ))}
            </div>
          </div>

          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Optional notes (texture, cheek redness, etc.)"
            className="w-full px-3.5 py-2.5 rounded-xl surface-subtle text-[14px] outline-none"
          />
        </div>

        <button
          type="submit"
          className="btn-press w-full py-3.5 rounded-full font-bold text-[15px] min-h-[50px]"
          style={{ backgroundColor: 'var(--cta-save-bg)', color: 'var(--cta-save-fg)' }}
        >
          Save
        </button>
      </form>
    </div>
  );
}
