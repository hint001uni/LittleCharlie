import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { useBackClose } from '@/app/backNav';
import { getFoodRevisitRecommendations } from '@/domain/alerts';
import { getLocalDateKey } from '@/domain/time';
import { resolveEditedTimestamp, toLocalDateTimeInput } from '@/domain/timers';
import type { FoodReactionType } from '@/types/models';

interface SolidsModalProps {
  open: boolean;
  onClose: () => void;
}

const AU_TOP_9_ALLERGENS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: 'Egg', pattern: /\b(egg|eggs|omelette|scrambled)\b/i },
  { label: 'Peanut', pattern: /\b(peanut|peanuts)\b/i },
  { label: 'Dairy', pattern: /\b(dairy|milk|yogurt|yoghurt|cheese|butter|custard|ricotta)\b/i },
  { label: 'Soy', pattern: /\b(soy|soya|tofu|edamame)\b/i },
  { label: 'Wheat', pattern: /\b(wheat|bread|pasta|weet-bix|weetbix|toast|couscous)\b/i },
  { label: 'Sesame', pattern: /\b(sesame|tahini|hummus)\b/i },
  { label: 'Tree Nuts', pattern: /\b(tree nuts?|almond|cashew|walnut|pecan|pistachio|hazelnut|macadamia|brazil nut)\b/i },
  { label: 'Fish', pattern: /\b(fish|salmon|tuna|cod|barramundi|snapper|sardine|flathead)\b/i },
  { label: 'Shellfish', pattern: /\b(shellfish|prawn|shrimp|crab|lobster|mussel|oyster|scallop)\b/i }
];

export function SolidsModal({ open, onClose }: SolidsModalProps) {
  const { foods, addFoodEntry } = useApp();
  const [foodName, setFoodName] = useState('');
  const [timeStr, setTimeStr] = useState('');
  const [rating, setRating] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [reaction, setReaction] = useState<FoodReactionType>('none');
  const [notes, setNotes] = useState('');
  const [showAllRevisit, setShowAllRevisit] = useState(false);
  const savingRef = useRef(false);

  useBackClose(open, onClose);

  useEffect(() => {
    if (!open) return;
    savingRef.current = false;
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
    if (!foodName.trim() || savingRef.current) return;
    savingRef.current = true;
    const nowIso = new Date().toISOString();
    const ts = resolveEditedTimestamp(timeStr, nowIso, nowIso);
    onClose();
    await addFoodEntry({
      foodName: foodName.trim(),
      dateTried: getLocalDateKey(ts),
      timestampUtc: ts,
      rating,
      reaction,
      notes: notes.trim() || undefined,
      revisitAfterDays: rating <= 3 && reaction !== 'allergy' ? 7 : undefined
    });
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
      aria-label="Add solids"
    >
      <header className="px-4 pt-3 pb-2.5 flex items-center justify-between border-b" style={{ borderColor: 'var(--border)' }}>
        <button type="button" onClick={onClose} aria-label="Close" className="btn-press w-11 h-11 rounded-full flex items-center justify-center">
          <X className="w-6 h-6" />
        </button>
        <h2 className="text-[16px] font-semibold">Add solids</h2>
        <span className="w-11" />
      </header>

      <form onSubmit={(e) => void handleSave(e)} className="flex-1 flex flex-col min-h-0">
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {revisit.length > 0 && (
            <div className="space-y-1.5 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold" style={{ color: 'var(--warn)' }}>Try again</span>
                {revisit.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllRevisit((v) => !v)}
                    className="text-[12px] font-medium px-2 py-1"
                    style={{ color: 'var(--muted)' }}
                  >
                    {showAllRevisit ? 'Show less' : `+${revisit.length - 3} more`}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(showAllRevisit ? revisit : revisit.slice(0, 3)).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFoodName(f.foodName)}
                    className="btn-press px-2.5 py-1.5 rounded-full text-[12px] font-medium min-h-[36px]"
                    style={{ backgroundColor: 'var(--warn-bg)', color: 'var(--warn)', border: '1px solid var(--warn)' }}
                  >
                    {f.foodName} ({f.rating}/5)
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* AU Top-9 Allergen Tracker (ASCIA) */}
          <div className="space-y-1.5 text-[13px]">
            <div className="flex items-center justify-between">
              <span className="font-semibold" style={{ color: 'var(--muted)' }}>AU Top-9 Allergens</span>
              <span className="text-[12px] tabular" style={{ color: 'var(--muted)' }}>
                {AU_TOP_9_ALLERGENS.filter((a) => foods.some((f) => a.pattern.test(f.foodName))).length}/9 tried
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {AU_TOP_9_ALLERGENS.map((allergen) => {
                const matches = foods.filter((f) => allergen.pattern.test(f.foodName));
                const hasReaction = matches.some((f) => f.reaction === 'allergy' || f.reaction === 'sensitivity');
                const tried = matches.length > 0;
                const style = hasReaction
                  ? { backgroundColor: 'var(--alert-bg)', color: 'var(--alert)', border: '1px solid var(--alert)' }
                  : tried
                  ? { backgroundColor: 'var(--nappy-bg)', color: 'var(--nappy)', border: '1px solid var(--nappy)' }
                  : { backgroundColor: 'var(--card-2)', color: 'var(--muted)', border: '1px solid var(--border)' };
                return (
                  <button
                    key={allergen.label}
                    type="button"
                    onClick={() => setFoodName(allergen.label)}
                    className="btn-press px-2.5 py-1.5 rounded-full text-[12px] font-medium min-h-[36px]"
                    style={style}
                  >
                    {tried ? (hasReaction ? '! ' : '✓ ') : ''}{allergen.label}
                  </button>
                );
              })}
            </div>
          </div>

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

        <div className="shrink-0 px-5 py-4 border-t" style={{ borderColor: 'var(--border)' }}>
          <button
            type="submit"
            className="btn-press w-full py-3.5 rounded-full font-bold text-[15px] min-h-[50px]"
            style={{ backgroundColor: 'var(--cta-save-bg)', color: 'var(--cta-save-fg)' }}
          >
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
