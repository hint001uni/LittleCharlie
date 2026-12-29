import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Camera,
  CheckCircle2,
  Circle,
  ExternalLink,
  HeartPulse,
  Search,
  ShieldCheck,
  Sparkles,
  X
} from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { useBackClose } from '@/app/backNav';
import { PhotoLightbox } from '@/components/PhotoLightbox';
import { SleepwearGuide } from '@/features/health/SleepwearGuide';
import { searchHealthArticles } from '@/domain/healthSearch';
import { compressImageToBlob } from '@/domain/photoCompression';
import { getAgeBaseline } from '@/domain/predictions';
import { formatLocalTime, getChildAgeInfo, getLocalDateKey } from '@/domain/time';
import { getScheduleForState, getVaccineDueDate } from '@/domain/vaccines';
import type { SicknessPhoto } from '@/types/models';

export type HealthSubTab = 'sickness' | 'qa' | 'sleepwear' | 'vaccines' | 'insights';

export function HealthTab({ initialSub = 'qa' }: { initialSub?: HealthSubTab }) {
  const {
    activeChild,
    settings,
    vaccines,
    sicknesses,
    temperatures,
    loadEpisodePhotos,
    addTemperature,
    addSicknessEpisode,
    resolveSicknessEpisode,
    deleteSicknessEpisode,
    addSicknessPhoto,
    toggleVaccine,
    updateSettings,
    showToast
  } = useApp();

  const [sub, setSub] = useState<HealthSubTab>(initialSub);
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sickness state
  const sortedEpisodes = useMemo(
    () => [...sicknesses].sort((a, b) => Date.parse(b.startedAtUtc) - Date.parse(a.startedAtUtc)),
    [sicknesses]
  );
  const [selectedEpId, setSelectedEpId] = useState<string>('');
  const selectedEpisode = selectedEpId ? sortedEpisodes.find((e) => e.id === selectedEpId) ?? null : null;

  const [epTitle, setEpTitle] = useState('');
  const [epNotes, setEpNotes] = useState('');
  const [epTemp, setEpTemp] = useState('');
  const [epPhotoCaption, setEpPhotoCaption] = useState('');
  const [epPhotoFile, setEpPhotoFile] = useState<File | null>(null);
  const [epSaving, setEpSaving] = useState(false);
  const [tempInput, setTempInput] = useState('37.8');
  const [photoCaption, setPhotoCaption] = useState('');
  const [episodePhotos, setEpisodePhotos] = useState<(SicknessPhoto & { previewUrl: string })[]>([]);
  const [lightboxPhoto, setLightboxPhoto] = useState<(SicknessPhoto & { previewUrl: string }) | null>(null);
  const blobUrlsRef = useRef<Set<string>>(new Set());
  const selectedEpIdRef = useRef<string>('');
  selectedEpIdRef.current = selectedEpisode?.id ?? '';
  useBackClose(Boolean(selectedEpisode), () => {
    setSelectedEpId('');
  });

  useEffect(() => {
    setSub(initialSub);
  }, [initialSub]);

  useEffect(() => {
    const revokeTracked = () => {
      for (const u of blobUrlsRef.current) URL.revokeObjectURL(u);
      blobUrlsRef.current.clear();
    };
    let active = true;
    setLightboxPhoto(null);
    if (!selectedEpisode) {
      revokeTracked();
      setEpisodePhotos([]);
      return;
    }
    void loadEpisodePhotos(selectedEpisode.id).then((list) => {
      if (!active) return;
      revokeTracked();
      const withUrls = list.map((p) => {
        if (p.blob) {
          const url = URL.createObjectURL(p.blob);
          blobUrlsRef.current.add(url);
          return { ...p, previewUrl: url };
        }
        return { ...p, previewUrl: p.dataUrl ?? '' };
      });
      setEpisodePhotos(withUrls);
    });
    return () => {
      active = false;
      revokeTracked();
    };
  }, [selectedEpisode?.id, loadEpisodePhotos]);

  if (!activeChild) return null;

  const age = getChildAgeInfo(activeChild);
  const baseline = getAgeBaseline(age.correctedMonths);
  const schedule = getScheduleForState(activeChild.auState);
  const results = searchHealthArticles(query);
  const visibleArticles = query.trim() ? results : results.slice(0, 4);

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const targetEpId = selectedEpisode?.id;
    if (!file || !targetEpId) return;
    try {
      const blob = await compressImageToBlob(file);
      await addSicknessPhoto(targetEpId, photoCaption.trim() || 'Symptom photo', blob);
      if (selectedEpIdRef.current !== targetEpId) return;
      const list = await loadEpisodePhotos(targetEpId);
      if (selectedEpIdRef.current !== targetEpId) return;
      for (const u of blobUrlsRef.current) URL.revokeObjectURL(u);
      blobUrlsRef.current.clear();
      setEpisodePhotos(
        list.map((p) => {
          if (p.blob) {
            const url = URL.createObjectURL(p.blob);
            blobUrlsRef.current.add(url);
            return { ...p, previewUrl: url };
          }
          return { ...p, previewUrl: p.dataUrl ?? '' };
        })
      );
      setPhotoCaption('');
    } catch {
      showToast('Could not upload photo');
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
              placeholder="Search fever, rash, feeding..."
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
                  <div className="rounded-xl p-2.5 leading-relaxed flex items-start gap-2" style={{ backgroundColor: 'var(--alert-bg)', border: '1px solid var(--border)' }}>
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--alert)' }} aria-hidden="true" />
                    <span>{art.whenToSeekHelp}</span>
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
          {/* Add New Episode (with optional initial temp, photo caption & photo) */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!epTitle.trim() || epSaving) return;
              setEpSaving(true);
              try {
                const created = await addSicknessEpisode(epTitle.trim(), epNotes.trim() || undefined);
                setEpTitle('');
                setEpNotes('');
                if (created) {
                  const parsedTemp = Number(epTemp);
                  if (epTemp.trim() && Number.isFinite(parsedTemp) && parsedTemp > 30 && parsedTemp < 45) {
                    await addTemperature(parsedTemp, created.id);
                  }
                  if (epPhotoFile) {
                    const blob = await compressImageToBlob(epPhotoFile);
                    await addSicknessPhoto(created.id, epPhotoCaption.trim() || 'Symptom photo', blob);
                  }
                }
                setEpTemp('');
                setEpPhotoCaption('');
                setEpPhotoFile(null);
              } catch {
                showToast('Could not save sickness entry');
              } finally {
                setEpSaving(false);
              }
            }}
            className="surface-card rounded-2xl p-3.5 space-y-2.5"
          >
            <div className="font-semibold text-[14px] flex items-center gap-1.5">
              <HeartPulse className="w-4 h-4" style={{ color: 'var(--alert)' }} aria-hidden="true" />
              Log Sickness / Issue
            </div>
            <input
              value={epTitle}
              onChange={(e) => setEpTitle(e.target.value)}
              placeholder="Episode title (e.g. Viral fever, Ear infection)"
              className="w-full px-3 py-2 rounded-xl surface-subtle min-h-[44px] outline-none"
            />
            <input
              value={epNotes}
              onChange={(e) => setEpNotes(e.target.value)}
              placeholder="Optional symptoms / notes"
              className="w-full px-3 py-2 rounded-xl surface-subtle min-h-[44px] outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.1"
                min="30"
                max="44"
                value={epTemp}
                onChange={(e) => setEpTemp(e.target.value)}
                placeholder="Temp °C (optional)"
                aria-label="Initial temperature in Celsius"
                className="min-w-0 px-3 py-2 rounded-xl surface-subtle tabular min-h-[44px] outline-none"
              />
              <input
                value={epPhotoCaption}
                onChange={(e) => setEpPhotoCaption(e.target.value)}
                placeholder="Photo caption"
                aria-label="Initial photo caption"
                className="min-w-0 px-3 py-2 rounded-xl surface-subtle min-h-[44px] outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="btn-press flex-1 py-2.5 px-3 rounded-xl surface-subtle font-medium flex items-center justify-center gap-2 cursor-pointer min-h-[44px] min-w-0">
                <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{epPhotoFile ? epPhotoFile.name : 'Attach Photo (optional)'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setEpPhotoFile(f);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
              {epPhotoFile && (
                <button
                  type="button"
                  onClick={() => setEpPhotoFile(null)}
                  aria-label="Remove attached photo"
                  className="btn-press w-11 h-11 rounded-xl surface-subtle flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={!epTitle.trim() || epSaving}
              className="btn-press w-full py-2.5 rounded-full font-bold min-h-[46px] disabled:opacity-50"
              style={{ backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' }}
            >
              {epSaving ? 'Saving...' : 'Log Sickness'}
            </button>
          </form>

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
                          {getLocalDateKey(ep.startedAtUtc)} · {formatLocalTime(ep.startedAtUtc)}{peak ? ` · Peak ${peak.toFixed(1)}°C` : ''}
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
            <span className="tabular shrink-0" style={{ color: 'var(--muted)' }}>DOB: {activeChild.dob}</span>
          </div>
          <div className="space-y-2">
            {schedule.map((item) => {
              const rec = vaccines.find((v) => v.scheduleKey === item.key && v.completedDate);
              const dueSoon = !rec && age.actualMonths >= item.dueMonths - 0.75 && age.actualMonths <= item.dueMonths + 1;
              const dueDateLabel = getVaccineDueDate(activeChild.dob, item.dueMonths);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => void toggleVaccine(item.key)}
                  className="btn-press w-full text-left surface-subtle rounded-xl p-3 flex items-start justify-between gap-2 min-h-[52px]"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold flex flex-wrap items-center gap-1.5">
                      <span>{item.ageLabel}</span>
                      {dueDateLabel && (
                        <span className="text-[12px] font-medium tabular" style={{ color: 'var(--sleep)' }}>
                          · Due {dueDateLabel}
                        </span>
                      )}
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

      {/* SICKNESS EPISODE FULL-SCREEN DETAIL PAGE */}
      {selectedEpisode && (
        <div
          className="fixed inset-0 z-40 flex flex-col max-w-[480px] mx-auto"
          style={{ backgroundColor: 'var(--bg)', paddingBottom: 'var(--sab)' }}
          role="dialog"
          aria-modal="true"
          aria-label={selectedEpisode.title}
        >
          <header
            className="shrink-0 px-4 pb-2.5 flex items-center justify-between gap-2 border-b"
            style={{ borderColor: 'var(--border)', paddingTop: 'calc(var(--sat) + 0.75rem)' }}
          >
            <button
              type="button"
              onClick={() => setSelectedEpId('')}
              aria-label="Back to sickness history"
              className="btn-press flex items-center gap-1.5 px-2 py-1.5 rounded-xl min-h-[44px] font-semibold"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              <span>Back</span>
            </button>
          </header>

          <div className="flex-1 overflow-y-auto px-4 py-4 pb-10 space-y-3.5">
            <div className="surface-card rounded-2xl p-3.5 space-y-3">
              <div className="min-w-0">
                <div className="font-semibold text-[16px]">{selectedEpisode.title}</div>
                <div className="tabular" style={{ color: 'var(--muted)' }}>
                  Started {getLocalDateKey(selectedEpisode.startedAtUtc)} · {formatLocalTime(selectedEpisode.startedAtUtc)}{selectedEpisode.notes ? ` · ${selectedEpisode.notes}` : ''}
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  type="number"
                  min="34"
                  max="43"
                  step="0.1"
                  value={tempInput}
                  onChange={(e) => setTempInput(e.target.value)}
                  aria-label="Temperature in Celsius"
                  className="w-24 px-3 py-2 rounded-xl surface-subtle tabular min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const parsed = Number(tempInput);
                    if (!Number.isFinite(parsed) || parsed < 34 || parsed > 43) return;
                    void addTemperature(parsed, selectedEpisode.id);
                  }}
                  className="btn-press flex-1 py-2 rounded-xl font-semibold min-h-[44px]"
                  style={{ backgroundColor: 'var(--alert-bg)', color: 'var(--alert)' }}
                >
                  Log Temp (°C)
                </button>
              </div>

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
                  className="btn-press px-3 py-2 rounded-xl surface-subtle font-medium min-h-[44px]"
                >
                  {selectedEpisode.resolvedAtUtc ? 'Reopen Episode' : 'Mark Resolved'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Delete "${selectedEpisode.title}"?`)) {
                      void deleteSicknessEpisode(selectedEpisode.id);
                      setSelectedEpId('');
                    }
                  }}
                  className="btn-press px-3 py-2 rounded-xl surface-subtle font-medium min-h-[44px]"
                  style={{ color: 'var(--alert)' }}
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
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

    </div>
  );
}
