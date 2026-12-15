import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  CheckCircle2,
  Circle,
  ExternalLink,
  FileText,
  HeartPulse,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Stethoscope
} from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { useBackClose } from '@/app/backNav';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { SleepwearGuide } from '@/features/health/SleepwearGuide';
import { searchHealthArticles } from '@/domain/healthSearch';
import { compressImageToBlob } from '@/domain/photoCompression';
import { getAgeBaseline } from '@/domain/predictions';
import { formatClockSeconds, formatLocalTime, getChildAgeInfo, getLocalDateKey } from '@/domain/time';
import { getScheduleForState } from '@/domain/vaccines';
import type { SicknessPhoto } from '@/types/models';

export type HealthSubTab = 'sickness' | 'qa' | 'sleepwear' | 'vaccines' | 'insights';

export function HealthTab({ initialSub = 'qa' }: { initialSub?: HealthSubTab }) {
  const {
    activeChild,
    settings,
    vaccines,
    sicknesses,
    temperatures,
    nappies,
    growths,
    routines,
    routineLogs,
    loadEpisodePhotos,
    addTemperature,
    addSicknessEpisode,
    resolveSicknessEpisode,
    deleteSicknessEpisode,
    addSicknessPhoto,
    addCustomRoutine,
    toggleVaccine,
    updateSettings,
    showToast
  } = useApp();

  const [tummyStartMs, setTummyStartMs] = useState<number | null>(() => {
    try {
      const v = Number(localStorage.getItem('lc-tummy-start-ms'));
      return Number.isFinite(v) && v > 0 ? v : null;
    } catch {
      return null;
    }
  });
  const [tummyAccSec, setTummyAccSec] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('lc-tummy-acc-sec'));
      return Number.isFinite(v) && v > 0 ? v : 0;
    } catch {
      return 0;
    }
  });
  const [tummyTick, setTummyTick] = useState(0);
  const tummyRunning = tummyStartMs !== null;
  const tummySec = tummyAccSec + (tummyStartMs ? Math.max(0, Math.floor((Date.now() - tummyStartMs) / 1000)) : 0);
  void tummyTick;

  useEffect(() => {
    if (!tummyRunning) return;
    const id = setInterval(() => setTummyTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [tummyRunning]);

  function toggleTummy() {
    if (tummyStartMs) {
      const total = tummyAccSec + Math.max(0, Math.floor((Date.now() - tummyStartMs) / 1000));
      setTummyAccSec(total);
      setTummyStartMs(null);
      try {
        localStorage.setItem('lc-tummy-acc-sec', String(total));
        localStorage.removeItem('lc-tummy-start-ms');
      } catch { /* ignore */ }
    } else {
      const now = Date.now();
      setTummyStartMs(now);
      try {
        localStorage.setItem('lc-tummy-start-ms', String(now));
      } catch { /* ignore */ }
    }
  }

  function resetTummy() {
    setTummyStartMs(null);
    setTummyAccSec(0);
    try {
      localStorage.removeItem('lc-tummy-start-ms');
      localStorage.removeItem('lc-tummy-acc-sec');
    } catch { /* ignore */ }
  }

  const [sub, setSub] = useState<HealthSubTab>(initialSub);
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sickness state
  const sortedEpisodes = useMemo(
    () => [...sicknesses].sort((a, b) => Date.parse(b.startedAtUtc) - Date.parse(a.startedAtUtc)),
    [sicknesses]
  );
  const [selectedEpId, setSelectedEpId] = useState<string>('');
  const selectedEpisode = sortedEpisodes.find((e) => e.id === selectedEpId) ?? sortedEpisodes[0] ?? null;

  const [epTitle, setEpTitle] = useState('');
  const [epNotes, setEpNotes] = useState('');
  const [tempInput, setTempInput] = useState('37.8');
  const [photoCaption, setPhotoCaption] = useState('');
  const [episodePhotos, setEpisodePhotos] = useState<(SicknessPhoto & { previewUrl: string })[]>([]);
  const [lightboxPhoto, setLightboxPhoto] = useState<(SicknessPhoto & { previewUrl: string }) | null>(null);
  const [doctorOpen, setDoctorOpen] = useState(false);
  useBackClose(doctorOpen, () => setDoctorOpen(false));
  const [medFormOpen, setMedFormOpen] = useState(false);
  const [medName, setMedName] = useState('Baby Panadol');
  const [medDose, setMedDose] = useState('2.4 mL');
  const [medHrs, setMedHrs] = useState('4');

  useEffect(() => {
    setSub(initialSub);
  }, [initialSub]);

  useEffect(() => {
    let active = true;
    const createdUrls: string[] = [];
    if (!selectedEpisode) {
      setEpisodePhotos([]);
      return;
    }
    void loadEpisodePhotos(selectedEpisode.id).then((list) => {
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
  }, [selectedEpisode?.id, loadEpisodePhotos, sicknesses]);

  const episodeTemps = useMemo(
    () =>
      [...temperatures]
        .filter((t) => !selectedEpisode || !t.episodeId || t.episodeId === selectedEpisode.id)
        .sort((a, b) => Date.parse(b.timestampUtc) - Date.parse(a.timestampUtc)),
    [temperatures, selectedEpisode?.id]
  );

  if (!activeChild) return null;

  const age = getChildAgeInfo(activeChild);
  const baseline = getAgeBaseline(age.correctedMonths);
  const schedule = getScheduleForState(activeChild.auState);
  const results = searchHealthArticles(query);
  const visibleArticles = query.trim() ? results : results.slice(0, 4);

  const todayPrefix = getLocalDateKey();
  const todayWetCount = nappies.filter((n) => getLocalDateKey(n.timestampUtc) === todayPrefix && n.wet !== 'none').length;
  const latestGrowth = [...growths].sort((a, b) => a.date.localeCompare(b.date)).slice(-1)[0];
  const recentRoutineLogs = [...routineLogs].sort((a, b) => Date.parse(b.timestampUtc) - Date.parse(a.timestampUtc));

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !selectedEpisode) return;
    try {
      const blob = await compressImageToBlob(file);
      await addSicknessPhoto(selectedEpisode.id, photoCaption.trim() || 'Symptom photo', blob);
      const list = await loadEpisodePhotos(selectedEpisode.id);
      setEpisodePhotos(list.map((p) => ({ ...p, previewUrl: p.blob ? URL.createObjectURL(p.blob) : (p.dataUrl ?? '') })));
      setPhotoCaption('');
    } finally {
      e.target.value = '';
    }
  }

  const tabs: { id: HealthSubTab; label: string }[] = [
    { id: 'qa', label: 'Q&A' },
    { id: 'sickness', label: 'Sickness' },
    { id: 'sleepwear', label: 'Sleepwear' },
    { id: 'vaccines', label: 'Vaccines' },
    { id: 'insights', label: 'Insights' }
  ];

  return (
    <div className="space-y-3.5 text-[13px]">
      {/* Health Sub-Tabs */}
      <div className="flex gap-1 p-1 rounded-2xl surface-subtle overflow-x-auto whitespace-nowrap">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSub(t.id)}
            className="btn-press flex-1 px-3 py-2 rounded-xl font-semibold min-h-[44px] shrink-0"
            style={
              sub === t.id
                ? { backgroundColor: 'var(--card)', color: 'var(--text)' }
                : { color: 'var(--muted)' }
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* SLEEPWEAR / TOG DRESSING GUIDE */}
      {sub === 'sleepwear' && <SleepwearGuide />}

      {/* OFFLINE AU HEALTH Q&A */}
      {sub === 'qa' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold flex items-center gap-1.5">
              <BookOpen className="w-4 h-4" style={{ color: 'var(--nappy)' }} aria-hidden="true" />
              Offline AU Health Q&amp;A
            </h2>
            <span className="px-2.5 py-0.5 rounded-full font-medium" style={{ backgroundColor: 'var(--nappy-bg)', color: 'var(--nappy)' }}>
              100% Offline
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              searchInputRef.current?.blur();
            }}
            className="relative"
          >
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--muted)' }} aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
              placeholder="Search fever, sleep, poop, solids, rash, jaundice..."
              aria-label="Search offline Australian health guidance"
              className="w-full pl-10 pr-3 py-2.5 rounded-xl surface-card text-[14px] min-h-[46px] outline-none"
            />
          </form>

          <div className="space-y-2.5">
            {visibleArticles.length > 0 ? (
              visibleArticles.map((art) => (
                <article key={art.id} className="surface-card rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-[14px]">{art.title}</h3>
                      <div className="mt-0.5" style={{ color: 'var(--muted)' }}>
                        {art.source} · Updated {art.fetchedDate}
                      </div>
                    </div>
                    <a
                      href={art.url}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-press px-2.5 py-1.5 rounded-lg surface-subtle inline-flex items-center gap-1 shrink-0 font-medium min-h-[38px]"
                      style={{ color: 'var(--shop)' }}
                    >
                      Source <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>
                  <p className="leading-relaxed">{art.summary}</p>
                  <ul className="list-disc pl-4 space-y-1" style={{ color: 'var(--muted)' }}>
                    {art.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                  <div className="rounded-xl p-2.5 leading-relaxed" style={{ backgroundColor: 'var(--alert-bg)', border: '1px solid var(--border)' }}>
                    {art.whenToSeekHelp}
                  </div>
                </article>
              ))
            ) : (
              <div className="text-center py-6 surface-card rounded-2xl" style={{ color: 'var(--muted)' }}>
                No offline articles matched &ldquo;{query}&rdquo;. Try fever, sleep, poop, feed, teething, or rash.
              </div>
            )}
          </div>
        </section>
      )}

      {/* SICKNESS HISTORY + FULL-SCREEN ZOOMABLE GALLERY + DOCTOR MODE */}
      {sub === 'sickness' && (
        <section className="space-y-3.5">
          {/* Add New Episode */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!epTitle.trim()) return;
              const created = await addSicknessEpisode(epTitle.trim(), epNotes.trim() || undefined);
              if (created) setSelectedEpId(created.id);
              setEpTitle('');
              setEpNotes('');
            }}
            className="surface-card rounded-2xl p-3.5 space-y-2"
          >
            <div className="font-semibold text-[14px] flex items-center gap-1.5">
              <HeartPulse className="w-4 h-4" style={{ color: 'var(--alert)' }} aria-hidden="true" />
              Log Sickness / Issue
            </div>
            <div className="flex gap-2">
              <input
                value={epTitle}
                onChange={(e) => setEpTitle(e.target.value)}
                placeholder="Episode title (e.g. Viral fever, Ear infection)"
                className="flex-1 px-3 py-2 rounded-xl surface-subtle min-h-[44px] outline-none"
              />
              <button
                type="submit"
                aria-label="Add episode"
                className="btn-press px-3.5 py-2 rounded-xl font-semibold min-h-[44px]"
                style={{ backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' }}
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>
            <input
              value={epNotes}
              onChange={(e) => setEpNotes(e.target.value)}
              placeholder="Optional symptoms / notes"
              className="w-full px-3 py-2 rounded-xl surface-subtle min-h-[40px] outline-none"
            />
          </form>

          {/* Selected Episode Detail + Zoomable Photo Gallery (pinned ABOVE history so never buried) */}
          {selectedEpisode && (
            <div className="surface-card rounded-2xl p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[15px]">{selectedEpisode.title}</div>
                  <div style={{ color: 'var(--muted)' }}>
                    Started {getLocalDateKey(selectedEpisode.startedAtUtc)} {selectedEpisode.notes ? `· ${selectedEpisode.notes}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDoctorOpen(true)}
                  className="btn-press px-3 py-2 rounded-xl font-semibold flex items-center gap-1.5 shrink-0 min-h-[44px]"
                  style={{ backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' }}
                >
                  <Stethoscope className="w-4 h-4" aria-hidden="true" /> Doctor View
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.1"
                  value={tempInput}
                  onChange={(e) => setTempInput(e.target.value)}
                  aria-label="Temperature in Celsius"
                  className="w-24 px-3 py-2 rounded-xl surface-subtle tabular min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={() => void addTemperature(Number(tempInput) || 37.5, selectedEpisode.id)}
                  className="btn-press flex-1 py-2 rounded-xl font-semibold min-h-[44px]"
                  style={{ backgroundColor: 'var(--alert-bg)', color: 'var(--alert)' }}
                >
                  Log Temp (°C)
                </button>
                <button
                  type="button"
                  onClick={() => setMedFormOpen((o) => !o)}
                  className="btn-press px-3 py-2 rounded-xl surface-subtle font-semibold min-h-[44px]"
                  style={{ color: 'var(--warn)' }}
                >
                  + Med
                </button>
              </div>
              {medFormOpen && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!medName.trim()) return;
                    await addCustomRoutine({
                      name: medName.trim(),
                      category: 'medication',
                      dose: medDose.trim() || undefined,
                      minIntervalHours: Number(medHrs) || 4,
                      startDate: getLocalDateKey()
                    });
                    setMedFormOpen(false);
                  }}
                  className="surface-subtle rounded-xl p-2.5 space-y-2"
                >
                  <input
                    value={medName}
                    onChange={(e) => setMedName(e.target.value)}
                    placeholder="Medication (e.g. Baby Panadol)"
                    className="w-full px-3 py-2 rounded-lg surface-card min-h-[44px]"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      value={medDose}
                      onChange={(e) => setMedDose(e.target.value)}
                      placeholder="Dose"
                      className="min-w-0 px-2.5 py-2 rounded-lg surface-card min-h-[44px]"
                    />
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      value={medHrs}
                      onChange={(e) => setMedHrs(e.target.value)}
                      placeholder="Hours"
                      className="min-w-0 px-2.5 py-2 rounded-lg surface-card tabular min-h-[44px]"
                    />
                    <button
                      type="submit"
                      className="btn-press rounded-lg font-semibold min-h-[44px]"
                      style={{ backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' }}
                    >
                      Save
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                <input
                  value={photoCaption}
                  onChange={(e) => setPhotoCaption(e.target.value)}
                  placeholder="Photo caption (e.g. Torso rash Day 2)"
                  className="w-full px-3 py-2 rounded-xl surface-subtle min-h-[44px]"
                />
                <label className="btn-press w-full py-2.5 rounded-xl surface-subtle font-semibold flex items-center justify-center gap-2 cursor-pointer min-h-[44px]">
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>Add Photo (tap thumbnails to zoom)</span>
                  <input type="file" accept="image/*" onChange={(e) => void handlePhotoUpload(e)} className="hidden" />
                </label>
              </div>

              {episodePhotos.length > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {episodePhotos.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setLightboxPhoto(p)}
                      className="btn-press surface-subtle rounded-xl p-2 space-y-1 text-left"
                    >
                      <img src={p.previewUrl} alt={p.caption} className="w-full h-28 object-cover rounded-lg" />
                      <div className="font-medium truncate">{p.caption}</div>
                      <div className="text-[12px] tabular" style={{ color: 'var(--muted)' }}>
                        {getLocalDateKey(p.timestampUtc)} {formatLocalTime(p.timestampUtc)}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                <button
                  type="button"
                  onClick={() => void resolveSicknessEpisode(selectedEpisode.id, !selectedEpisode.resolvedAtUtc)}
                  className="btn-press px-3 py-2 rounded-xl surface-subtle font-medium min-h-[40px]"
                >
                  {selectedEpisode.resolvedAtUtc ? 'Reopen Episode' : 'Mark Resolved'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Delete "${selectedEpisode.title}"?`)) {
                      void deleteSicknessEpisode(selectedEpisode.id);
                    }
                  }}
                  className="btn-press px-3 py-2 rounded-xl surface-subtle font-medium min-h-[40px]"
                  style={{ color: 'var(--alert)' }}
                >
                  Delete
                </button>
              </div>
            </div>
          )}

          {/* Full Sickness History List */}
          {sortedEpisodes.length > 0 ? (
            <div className="space-y-2">
              <div className="font-semibold text-[14px]">Sickness History ({sortedEpisodes.length})</div>
              <div className="space-y-1.5">
                {sortedEpisodes.map((ep) => {
                  const active = selectedEpisode?.id === ep.id;
                  const epTemps = temperatures.filter((t) => t.episodeId === ep.id);
                  const peak = epTemps.length ? Math.max(...epTemps.map((t) => t.tempC)) : null;
                  return (
                    <button
                      key={ep.id}
                      type="button"
                      onClick={() => setSelectedEpId(ep.id)}
                      className="btn-press w-full text-left surface-card rounded-2xl p-3 flex items-center justify-between gap-2 min-h-[56px]"
                      style={active ? { borderColor: 'var(--sleep)' } : undefined}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[14px] truncate">{ep.title}</div>
                        <div className="tabular" style={{ color: 'var(--muted)' }}>
                          {getLocalDateKey(ep.startedAtUtc)}{peak ? ` · Peak ${peak.toFixed(1)}°C` : ''}
                        </div>
                      </div>
                      <span
                        className="px-2.5 py-1 rounded-full text-[12px] font-semibold shrink-0"
                        style={
                          ep.resolvedAtUtc
                            ? { backgroundColor: 'var(--nappy-bg)', color: 'var(--nappy)' }
                            : { backgroundColor: 'var(--alert-bg)', color: 'var(--alert)' }
                        }
                      >
                        {ep.resolvedAtUtc ? 'Resolved' : 'Active'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="surface-card rounded-2xl p-5 text-center" style={{ color: 'var(--muted)' }}>
              No sickness episodes logged yet. Add one above to track temperatures and doctor photos.
            </div>
          )}
        </section>
      )}

      {/* VACCINATIONS */}
      {sub === 'vaccines' && (
        <section className="surface-card rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" style={{ color: 'var(--sleep)' }} aria-hidden="true" />
              {activeChild.auState} Vaccination Schedule (NIP)
            </h2>
            <span style={{ color: 'var(--muted)' }}>Actual DOB</span>
          </div>
          <div className="space-y-2">
            {schedule.map((item) => {
              const rec = vaccines.find((v) => v.scheduleKey === item.key && v.completedDate);
              const dueSoon = !rec && age.actualMonths >= item.dueMonths - 0.75 && age.actualMonths <= item.dueMonths + 1;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => void toggleVaccine(item.key)}
                  className="btn-press w-full text-left surface-subtle rounded-xl p-3 flex items-start justify-between gap-2 min-h-[52px]"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold flex items-center gap-1.5">
                      <span>{item.ageLabel}</span>
                      {dueSoon && <span style={{ color: 'var(--warn)' }}>· Due soon</span>}
                    </div>
                    <div style={{ color: 'var(--muted)' }}>{item.vaccines}</div>
                    {item.stateNote && (
                      <div className="font-medium" style={{ color: 'var(--shop)' }}>{item.stateNote}</div>
                    )}
                  </div>
                  <span className="shrink-0 flex items-center gap-1 font-semibold pt-0.5" style={{ color: rec ? 'var(--nappy)' : 'var(--muted)' }}>
                    {rec ? <CheckCircle2 className="w-5 h-5" aria-hidden="true" /> : <Circle className="w-5 h-5" aria-hidden="true" />}
                    <span>{rec ? 'Done' : 'Due'}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* AGE INSIGHTS */}
      {sub === 'insights' && (
        <section className="space-y-3">
          {/* Tummy Time Quick Timer */}
          <div className="surface-card rounded-2xl p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-[14px] font-semibold">Tummy Time Timer</div>
              <div className="text-[20px] font-bold tabular mt-0.5" style={{ color: 'var(--sleep)' }}>
                {formatClockSeconds(tummySec)}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {tummySec > 0 && (
                <button
                  type="button"
                  onClick={resetTummy}
                  aria-label="Reset tummy time"
                  className="btn-press w-11 h-11 rounded-xl surface-subtle flex items-center justify-center"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={toggleTummy}
                className="btn-press px-4 py-2 rounded-xl font-semibold min-h-[44px] flex items-center gap-1.5"
                style={{ backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' }}
              >
                {tummyRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {tummyRunning ? 'Pause' : 'Start'}
              </button>
            </div>
          </div>

          <div className="surface-card rounded-2xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" style={{ color: 'var(--feed)' }} aria-hidden="true" />
                Suggested Plan ({baseline.ageRangeLabel})
              </h2>
              {age.isPretermCorrected && <span style={{ color: 'var(--shop)' }}>Corrected: {age.correctedLabel}</span>}
            </div>
            <div>{baseline.suggestedPlan}</div>
            <div style={{ color: 'var(--muted)' }}>
              Target: {baseline.napsPerDay} · {baseline.totalSleepHours} total sleep
            </div>
          </div>

          <div className="surface-card rounded-2xl p-3.5 space-y-2">
            <div className="font-semibold text-[14px]" style={{ color: 'var(--nappy)' }}>Milestones Checklist</div>
            <div className="space-y-1.5">
              {baseline.milestones.map((m) => {
                const key = `${activeChild.id}:${m}`;
                const doneDate = settings.completedMilestones?.[key];
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      const next = { ...(settings.completedMilestones ?? {}) };
                      if (doneDate) delete next[key];
                      else next[key] = getLocalDateKey();
                      void updateSettings({ completedMilestones: next });
                    }}
                    className="btn-press w-full text-left surface-subtle rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 min-h-[44px]"
                  >
                    <span className={doneDate ? 'line-through opacity-75' : ''}>{m}</span>
                    <span className="shrink-0 flex items-center gap-1 text-[12px] font-semibold tabular" style={{ color: doneDate ? 'var(--nappy)' : 'var(--muted)' }}>
                      {doneDate ? <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> : <Circle className="w-4 h-4" aria-hidden="true" />}
                      {doneDate ? doneDate : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="surface-card rounded-2xl p-3.5 space-y-1.5">
            <div className="font-semibold text-[14px]" style={{ color: 'var(--feed)' }}>Learning &amp; Activity Ideas</div>
            <ul className="list-disc pl-4 space-y-1">
              {baseline.activities.map((a, i) => <li key={i}>{a}</li>)}
            </ul>
          </div>
        </section>
      )}

      {/* FULL-SCREEN PINCH-TO-ZOOM PHOTO LIGHTBOX */}
      {lightboxPhoto && (
        <PhotoLightbox
          src={lightboxPhoto.previewUrl}
          caption={lightboxPhoto.caption}
          subtitle={`${getLocalDateKey(lightboxPhoto.timestampUtc)} · ${formatLocalTime(lightboxPhoto.timestampUtc)}`}
          onClose={() => setLightboxPhoto(null)}
        />
      )}

      {/* DOCTOR VISIT SUMMARY MODAL */}
      {doctorOpen && selectedEpisode && (
        <div
          className="fixed inset-0 z-50 flex flex-col px-4 overflow-y-auto"
          style={{
            backgroundColor: 'var(--bg)',
            paddingTop: 'max(1rem, env(safe-area-inset-top))',
            paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom))'
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Doctor Visit Summary"
        >
          <div className="max-w-md mx-auto w-full space-y-3.5 pb-10">
            <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: 'var(--border)' }}>
              <div>
                <h2 className="text-base font-semibold">Doctor Visit Summary</h2>
                <div style={{ color: 'var(--muted)' }}>{activeChild.name} · {age.label}</div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const peak = episodeTemps.length ? `${Math.max(...episodeTemps.map((t) => t.tempC)).toFixed(1)}°C` : 'N/A';
                    const text = [
                      `Doctor Visit Summary - ${activeChild.name} (${age.label})`,
                      `Episode: ${selectedEpisode.title}`,
                      `Peak Temp: ${peak} | Wet nappies today: ${todayWetCount} | Weight: ${latestGrowth?.weightKg ?? '--'} kg`,
                      selectedEpisode.notes ? `Notes: ${selectedEpisode.notes}` : ''
                    ]
                      .filter(Boolean)
                      .join('\n');
                    try {
                      if (navigator.share) {
                        await navigator.share({ title: `Doctor Summary - ${activeChild.name}`, text });
                      } else if (navigator.clipboard) {
                        await navigator.clipboard.writeText(text);
                        showToast('Summary copied to clipboard');
                      }
                    } catch {
                      // User cancelled share sheet
                    }
                  }}
                  className="btn-press px-3 py-2 rounded-xl font-semibold min-h-[44px] flex items-center gap-1.5"
                  style={{ backgroundColor: 'var(--sleep-bg)', color: 'var(--sleep)' }}
                >
                  <Share2 className="w-4 h-4" aria-hidden="true" /> Share
                </button>
                <button type="button" onClick={() => setDoctorOpen(false)} className="btn-press px-3.5 py-2 rounded-xl surface-subtle font-medium min-h-[44px]">
                  Close
                </button>
              </div>
            </div>

            <div className="surface-card rounded-2xl p-3.5 space-y-2 tabular">
              <div className="font-semibold text-[14px]">{selectedEpisode.title}</div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="surface-subtle rounded-xl p-2">
                  <div style={{ color: 'var(--muted)' }}>Peak Temp</div>
                  <div className="font-bold" style={{ color: 'var(--alert)' }}>
                    {episodeTemps.length ? `${Math.max(...episodeTemps.map((t) => t.tempC)).toFixed(1)}°C` : '--'}
                  </div>
                </div>
                <div className="surface-subtle rounded-xl p-2">
                  <div style={{ color: 'var(--muted)' }}>Wet (Today)</div>
                  <div className="font-bold">{todayWetCount}</div>
                </div>
                <div className="surface-subtle rounded-xl p-2">
                  <div style={{ color: 'var(--muted)' }}>Weight</div>
                  <div className="font-bold">{latestGrowth?.weightKg ?? '--'} kg</div>
                </div>
              </div>
            </div>

            <div className="surface-card rounded-2xl p-3.5 space-y-1.5">
              <div className="font-semibold text-[14px]">Recent Temperatures &amp; Medications</div>
              {episodeTemps.slice(0, 6).map((t) => (
                <div key={t.id} className="flex justify-between tabular py-1 border-b" style={{ borderColor: 'var(--border)' }}>
                  <span>Temp {t.tempC.toFixed(1)}°C</span>
                  <span style={{ color: 'var(--muted)' }}>{getLocalDateKey(t.timestampUtc)} {formatLocalTime(t.timestampUtc)}</span>
                </div>
              ))}
              {recentRoutineLogs.slice(0, 6).map((rl) => {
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
                <div className="font-semibold text-[14px]">Episode Photos ({episodePhotos.length} · tap to zoom)</div>
                <div className="grid grid-cols-2 gap-2">
                  {episodePhotos.map((p) => (
                    <button key={p.id} type="button" onClick={() => setLightboxPhoto(p)} className="surface-subtle rounded-xl p-2 space-y-1 text-left">
                      <img src={p.previewUrl} alt={p.caption} className="w-full h-28 object-cover rounded-lg" />
                      <div className="font-medium truncate">{p.caption}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="btn-press w-full py-3 rounded-full font-bold flex items-center justify-center gap-2 min-h-[48px]"
              style={{ backgroundColor: 'var(--cta-save-bg)', color: 'var(--cta-save-fg)' }}
            >
              <FileText className="w-4 h-4" aria-hidden="true" /> Print / Save Doctor PDF
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
