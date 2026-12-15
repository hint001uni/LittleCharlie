import { useState } from 'react';
import { Thermometer } from 'lucide-react';

type GarmentKind = 'bag05' | 'bag10' | 'bag25' | 'nappy' | 'shortBody' | 'longBody' | 'onesie';

interface OutfitOption {
  parts: Array<GarmentKind | '+' | 'or'>;
  label: string;
}

interface TempBand {
  id: string;
  minC: number;
  maxC: number;
  rangeLabel: string;
  togLabel: string;
  options: OutfitOption[];
}

const STORAGE_KEY = 'lc-nursery-temp-c';

const TEMP_BANDS: TempBand[] = [
  {
    id: '25+',
    minC: 25,
    maxC: 30,
    rangeLabel: 'Above 24°C',
    togLabel: '0.5 TOG',
    options: [
      { parts: ['bag05', '+', 'nappy'], label: '0.5 TOG bag + Nappy only' }
    ]
  },
  {
    id: '24',
    minC: 24,
    maxC: 24,
    rangeLabel: '24°C',
    togLabel: '0.5 or 1.0 TOG',
    options: [
      { parts: ['bag05', '+', 'shortBody'], label: '0.5 TOG + Short-sleeve bodysuit' },
      { parts: ['bag10', '+', 'nappy'], label: '1.0 TOG + Nappy only' }
    ]
  },
  {
    id: '21-23',
    minC: 21,
    maxC: 23,
    rangeLabel: '21 to 23°C',
    togLabel: '0.5 or 1.0 TOG',
    options: [
      { parts: ['bag10', '+', 'shortBody'], label: '1.0 TOG + Short-sleeve bodysuit' },
      { parts: ['bag05', '+', 'longBody', 'or', 'onesie'], label: '0.5 TOG + Long-sleeve or Onesie' }
    ]
  },
  {
    id: '18-20',
    minC: 18,
    maxC: 20,
    rangeLabel: '18 to 20°C',
    togLabel: '2.5 TOG',
    options: [
      { parts: ['bag25', '+', 'shortBody'], label: '2.5 TOG + Short-sleeve bodysuit' },
      { parts: ['bag10', '+', 'onesie'], label: '1.0 TOG + Full onesie' }
    ]
  },
  {
    id: '16-17',
    minC: 16,
    maxC: 17,
    rangeLabel: '16 to 17°C',
    togLabel: '2.5 TOG',
    options: [
      { parts: ['bag25', '+', 'shortBody', '+', 'onesie'], label: '2.5 TOG + Bodysuit + Full onesie' }
    ]
  }
];

function GarmentSvg({ kind }: { kind: GarmentKind }) {
  if (kind === 'bag05' || kind === 'bag10' || kind === 'bag25') {
    const tog = kind === 'bag05' ? '0.5' : kind === 'bag10' ? '1.0' : '2.5';
    return (
      <svg viewBox="0 0 44 52" className="w-9 h-10 shrink-0" aria-hidden="true">
        <path
          d="M12 6 L17 6 C17 11 27 11 27 6 L32 6 L35 16 L33 19 L38 43 C39 47 36 50 31 50 L13 50 C8 50 5 47 6 43 L11 19 L9 16 Z"
          fill="#CBD5E1"
          stroke="#64748B"
          strokeWidth="1.5"
        />
        <line x1="22" y1="11" x2="22" y2="22" stroke="#F97316" strokeWidth="1.8" strokeLinecap="round" />
        <text x="22" y="34" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#0F172A">
          {tog}
        </text>
        <text x="22" y="43" textAnchor="middle" fontSize="6.8" fontWeight="700" fill="#334155">
          TOG
        </text>
      </svg>
    );
  }
  if (kind === 'nappy') {
    return (
      <svg viewBox="0 0 44 36" className="w-8 h-8 shrink-0" aria-hidden="true">
        <path
          d="M6 8 L38 8 L38 18 C34 19 30 24 27 31 L17 31 C14 24 10 19 6 18 Z"
          fill="#F8FAFC"
          stroke="#94A3B8"
          strokeWidth="1.6"
        />
        <rect x="7" y="10" width="6" height="4" rx="1.5" fill="#94A3B8" />
        <rect x="31" y="10" width="6" height="4" rx="1.5" fill="#94A3B8" />
      </svg>
    );
  }
  if (kind === 'shortBody') {
    return (
      <svg viewBox="0 0 48 50" className="w-9 h-10 shrink-0" aria-hidden="true">
        <path
          d="M14 6 L18 6 C19 10 29 10 30 6 L34 6 L43 14 L38 22 L34 19 L34 35 C31 37 29 41 27 45 L21 45 C19 41 17 37 14 35 L14 19 L10 22 L5 14 Z"
          fill="#1E3A5F"
          stroke="#60A5FA"
          strokeWidth="1.3"
        />
        <path
          d="M24 21 C24 18 20 18 20 21 C20 24 24 27 24 27 C24 27 28 24 28 21 C28 18 24 18 24 21 Z"
          fill="#F59E0B"
        />
      </svg>
    );
  }
  if (kind === 'longBody') {
    return (
      <svg viewBox="0 0 54 50" className="w-10 h-10 shrink-0" aria-hidden="true">
        <path
          d="M17 6 L21 6 C22 10 32 10 33 6 L37 6 L49 26 L44 30 L37 19 L37 35 C34 37 32 41 30 45 L24 45 C22 41 20 37 17 35 L17 19 L10 30 L5 26 Z"
          fill="#D99B43"
          stroke="#92400E"
          strokeWidth="1.3"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 54 54" className="w-10 h-10 shrink-0" aria-hidden="true">
      <path
        d="M18 5 L22 5 C23 9 31 9 32 5 L36 5 L48 25 L43 29 L36 18 L36 33 L39 50 L31 50 L27 37 L23 50 L15 50 L18 33 L18 18 L11 29 L6 25 Z"
        fill="#E89A8A"
        stroke="#BE123C"
        strokeWidth="1.2"
      />
      <line x1="27" y1="9" x2="27" y2="35" stroke="#FFF1F2" strokeWidth="1.6" />
    </svg>
  );
}

function OutfitRow({ option }: { option: OutfitOption }) {
  return (
    <div
      className="rounded-xl px-2.5 py-2 flex items-center gap-2.5 border"
      style={{ backgroundColor: 'var(--card)', borderColor: 'var(--border)' }}
    >
      <div className="flex items-center gap-1 shrink-0">
        {option.parts.map((part, i) =>
          part === '+' || part === 'or' ? (
            <span key={i} className="text-[12px] font-bold px-0.5" style={{ color: 'var(--muted)' }}>
              {part}
            </span>
          ) : (
            <GarmentSvg key={i} kind={part} />
          )
        )}
      </div>
      <div className="text-[13px] font-medium leading-snug">{option.label}</div>
    </div>
  );
}

export function SleepwearGuide() {
  const [tempC, setTempC] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEY));
      if (Number.isFinite(saved) && saved >= 16 && saved <= 26) return saved;
    } catch {
      // Ignore storage errors
    }
    return 21;
  });

  function updateTemp(next: number) {
    const clamped = Math.min(26, Math.max(16, next));
    setTempC(clamped);
    try {
      localStorage.setItem(STORAGE_KEY, String(clamped));
    } catch {
      // Ignore
    }
  }

  const activeBand = TEMP_BANDS.find((b) => tempC >= b.minC && tempC <= b.maxC) ?? TEMP_BANDS[2];

  return (
    <div className="space-y-3.5 text-[13px]">
      {/* Interactive Nursery Room Temp Hero */}
      <section className="surface-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--muted)' }}>
              <Thermometer className="w-4 h-4" aria-hidden="true" />
              Nursery Room Temp
            </div>
            <div className="text-[28px] font-bold leading-tight tabular mt-0.5">{tempC}°C</div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Decrease room temperature"
              onClick={() => updateTemp(tempC - 1)}
              className="btn-press w-11 h-11 rounded-xl surface-subtle text-[18px] font-bold flex items-center justify-center"
            >
              -
            </button>
            <button
              type="button"
              aria-label="Increase room temperature"
              onClick={() => updateTemp(tempC + 1)}
              className="btn-press w-11 h-11 rounded-xl surface-subtle text-[18px] font-bold flex items-center justify-center"
            >
              +
            </button>
          </div>
        </div>

        <input
          type="range"
          min={16}
          max={26}
          step={1}
          value={tempC}
          onChange={(e) => updateTemp(Number(e.target.value))}
          aria-label="Nursery room temperature in Celsius"
          className="w-full min-h-[44px]"
          style={{ accentColor: 'var(--sleep)' }}
        />

        <div className="rounded-xl p-3 space-y-2" style={{ backgroundColor: 'var(--sleep-bg)' }}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold" style={{ color: 'var(--sleep)' }}>
              Recommended Outfit
            </span>
            <span
              className="text-[12px] font-semibold px-2.5 py-0.5 rounded-full tabular"
              style={{ backgroundColor: 'var(--card)', color: 'var(--text)' }}
            >
              {activeBand.togLabel}
            </span>
          </div>
          <div className="space-y-2">
            {activeBand.options.map((opt, idx) => (
              <OutfitRow key={idx} option={opt} />
            ))}
          </div>
        </div>
      </section>

      {/* 3-Column TOG Quick Summary */}
      <section className="grid grid-cols-3 gap-2 text-center">
        {[
          { tog: '0.5 TOG', range: '23 to 26°C', mood: 'Warm' },
          { tog: '1.0 TOG', range: '21 to 23°C', mood: 'Mild' },
          { tog: '2.5 TOG', range: '16 to 20°C', mood: 'Cool' }
        ].map((item) => (
          <div key={item.tog} className="surface-card rounded-xl p-2.5">
            <div className="font-bold" style={{ color: 'var(--sleep)' }}>
              {item.tog}
            </div>
            <div className="font-semibold tabular mt-0.5">{item.range}</div>
            <div className="text-[12px]" style={{ color: 'var(--muted)' }}>
              {item.mood}
            </div>
          </div>
        ))}
      </section>

      {/* Full Tappable Dressing Chart */}
      <section className="space-y-2">
        <div className="font-semibold px-1" style={{ color: 'var(--muted)' }}>
          Dressing Chart (tap any temperature)
        </div>
        {TEMP_BANDS.map((band) => {
          const isCurrent = band.id === activeBand.id;
          return (
            <button
              key={band.id}
              type="button"
              onClick={() => updateTemp(band.minC)}
              className="btn-press w-full text-left surface-card rounded-2xl p-3 space-y-2"
              style={
                isCurrent
                  ? { borderColor: 'var(--sleep)', boxShadow: '0 0 0 1px var(--sleep)' }
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-bold tabular">{band.rangeLabel}</span>
                {isCurrent ? (
                  <span
                    className="text-[12px] font-semibold px-2.5 py-0.5 rounded-full"
                    style={{ backgroundColor: 'var(--sleep-bg)', color: 'var(--sleep)' }}
                  >
                    Your room
                  </span>
                ) : (
                  <span className="text-[12px] font-medium" style={{ color: 'var(--muted)' }}>
                    {band.togLabel}
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                {band.options.map((opt, idx) => (
                  <OutfitRow key={idx} option={opt} />
                ))}
              </div>
            </button>
          );
        })}
      </section>

      {/* Red Nose Australia Safe Sleep Note */}
      <div
        className="rounded-xl p-3 border leading-snug"
        style={{ backgroundColor: 'var(--warn-bg)', borderColor: 'var(--border)' }}
      >
        <span className="font-semibold" style={{ color: 'var(--warn)' }}>
          Safe sleep tip:{' '}
        </span>
        <span>
          Check baby's chest or back of neck (hands and feet naturally feel cooler). Avoid hats or loose blankets.
        </span>
      </div>
    </div>
  );
}
