import { useRef, useState } from 'react';
import { BookOpen, CheckCircle2, Circle, Search, ShieldCheck, Sparkles } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { searchHealthArticles } from '@/domain/healthSearch';
import { getAgeBaseline } from '@/domain/predictions';
import { getChildAgeInfo } from '@/domain/time';
import { getScheduleForState } from '@/domain/vaccines';

export function HealthTab() {
  const { activeChild, vaccines, toggleVaccine } = useApp();
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  if (!activeChild) return null;

  const age = getChildAgeInfo(activeChild);
  const baseline = getAgeBaseline(age.correctedMonths);
  const schedule = getScheduleForState(activeChild.auState);
  const results = searchHealthArticles(query);
  const visibleArticles = query.trim() ? results : results.slice(0, 3);

  return (
    <div className="space-y-4">
      {/* Offline AU Health Q&A */}
      <section className="surface-card rounded-2xl p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold flex items-center gap-1.5">
            <BookOpen className="w-4 h-4" style={{ color: 'var(--nappy)' }} aria-hidden="true" />
            Offline AU Health Q&amp;A
          </h2>
          <span
            className="px-2.5 py-0.5 rounded-full text-[13px] font-medium"
            style={{ backgroundColor: 'var(--nappy-bg)', color: 'var(--nappy)' }}
          >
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
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--muted)' }}
            aria-hidden="true"
          />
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
            placeholder="Search fever, sleep, poop, solids, rash..."
            aria-label="Search offline Australian health guidance"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl surface-subtle text-[14px] min-h-[44px] outline-none"
          />
        </form>

        <div className="space-y-2.5 text-[13px]">
          {visibleArticles.length > 0 ? (
            visibleArticles.map((art) => (
              <article key={art.id} className="surface-subtle rounded-xl p-3 space-y-2">
                <div>
                  <h3 className="font-semibold text-[14px]">{art.title}</h3>
                  <div className="mt-0.5" style={{ color: 'var(--muted)' }}>
                    {art.source} · Fetched {art.fetchedDate}
                  </div>
                </div>
                <p className="leading-relaxed">{art.summary}</p>
                <ul className="list-disc pl-4 space-y-1" style={{ color: 'var(--muted)' }}>
                  {art.bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
                <div
                  className="rounded-lg p-2.5 leading-relaxed"
                  style={{ backgroundColor: 'var(--alert-bg)', border: '1px solid var(--border)' }}
                >
                  {art.whenToSeekHelp}
                </div>
              </article>
            ))
          ) : (
            <div className="text-center py-4" style={{ color: 'var(--muted)' }}>
              No offline articles matched &ldquo;{query}&rdquo;. Try fever, sleep, poop, feed, solids, or rash.
            </div>
          )}
        </div>
      </section>

      {/* SA / Australian NIP Vaccination Schedule */}
      <section className="surface-card rounded-2xl p-3.5 space-y-2.5 text-[13px]">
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
                onClick={() => toggleVaccine(item.key)}
                className="btn-press w-full text-left surface-subtle rounded-xl p-3 flex items-start justify-between gap-2 min-h-[52px]"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="font-semibold flex items-center gap-1.5">
                    <span>{item.ageLabel}</span>
                    {dueSoon && (
                      <span style={{ color: 'var(--warn)' }}>· Due soon</span>
                    )}
                  </div>
                  <div style={{ color: 'var(--muted)' }}>{item.vaccines}</div>
                  {item.stateNote && (
                    <div className="font-medium" style={{ color: 'var(--shop)' }}>
                      {item.stateNote}
                    </div>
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

      {/* Age-Based Insights & Suggested Plans */}
      <section className="surface-card rounded-2xl p-3.5 space-y-2.5 text-[13px]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold flex items-center gap-1.5">
            <Sparkles className="w-4 h-4" style={{ color: 'var(--feed)' }} aria-hidden="true" />
            Age Insights ({baseline.ageRangeLabel})
          </h2>
          {age.isPretermCorrected && (
            <span style={{ color: 'var(--shop)' }}>Corrected: {age.correctedLabel}</span>
          )}
        </div>

        <div className="surface-subtle rounded-xl p-3 space-y-1">
          <div className="font-semibold" style={{ color: 'var(--sleep)' }}>
            Suggested Sleep &amp; Feed Plan
          </div>
          <div>{baseline.suggestedPlan}</div>
          <div style={{ color: 'var(--muted)' }}>
            Target: {baseline.napsPerDay} · {baseline.totalSleepHours} total sleep
          </div>
        </div>

        <div className="surface-subtle rounded-xl p-3 space-y-1.5">
          <div className="font-semibold" style={{ color: 'var(--nappy)' }}>
            Milestones to Watch
          </div>
          <ul className="list-disc pl-4 space-y-1">
            {baseline.milestones.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>

        <div className="surface-subtle rounded-xl p-3 space-y-1.5">
          <div className="font-semibold" style={{ color: 'var(--feed)' }}>
            Learning &amp; Activity Ideas
          </div>
          <ul className="list-disc pl-4 space-y-1">
            {baseline.activities.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
