import { lazy, Suspense, useState } from 'react';
import { Activity, Clock, Heart, Settings, ShoppingBag } from 'lucide-react';
import { AppProvider, useApp } from '@/app/AppContext';
import { getChildAgeInfo, getLocalDateKey } from '@/domain/time';
import { TodayTab } from '@/features/today/TodayTab';
import type { AuState, Sex } from '@/types/models';

// Code-split secondary tabs so 3 AM app startup only downloads and parses TodayTab
const TrackTab = lazy(() => import('@/features/track/TrackTab').then((m) => ({ default: m.TrackTab })));
const HealthTab = lazy(() => import('@/features/health/HealthTab').then((m) => ({ default: m.HealthTab })));
const ShopTab = lazy(() => import('@/features/shop/ShopTab').then((m) => ({ default: m.ShopTab })));
const MoreTab = lazy(() => import('@/features/more/MoreTab').then((m) => ({ default: m.MoreTab })));

type TabId = 'today' | 'track' | 'health' | 'shop' | 'more';

function TabFallback() {
  return (
    <div className="py-12 text-center text-[13px]" style={{ color: 'var(--muted)' }}>
      Loading...
    </div>
  );
}

function FirstRunSetup() {
  const { addChild, cloudAuth, unlockFamilySync } = useApp();
  const [name, setName] = useState('Charlie');
  const [dob, setDob] = useState(getLocalDateKey());
  const [dueDate, setDueDate] = useState('');
  const [sex, setSex] = useState<Sex>('male');
  const [auState, setAuState] = useState<AuState>('SA');
  const [passphrase, setPassphrase] = useState('');
  const [err, setErr] = useState('');

  return (
    <div className="min-h-screen flex flex-col justify-center max-w-[480px] mx-auto px-4 py-8 space-y-4 text-[13px]">
      <div className="text-center space-y-1">
        <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="LittleCharlie" className="w-16 h-16 rounded-2xl mx-auto shadow" />
        <h1 className="text-xl font-bold pt-1">Welcome to LittleCharlie</h1>
        <p style={{ color: 'var(--muted)' }}>Add your child profile below, or unlock cloud sync if your partner already set it up.</p>
      </div>

      {cloudAuth.configured && !cloudAuth.signedIn && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setErr('');
            if (!passphrase.trim()) return;
            const res = await unlockFamilySync(passphrase.trim());
            if (!res.ok) setErr(res.error ?? 'Could not unlock cloud sync');
          }}
          className="surface-card rounded-2xl p-4 space-y-2.5"
        >
          <div className="text-[14px] font-semibold">Already Set Up on Another Phone?</div>
          <div className="flex gap-2">
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="Enter Family Passphrase"
              className="flex-1 px-3 py-2.5 rounded-xl surface-subtle min-h-[44px]"
            />
            <button
              type="submit"
              className="btn-press px-4 py-2.5 rounded-xl font-semibold min-h-[44px]"
              style={{ backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' }}
            >
              Sync
            </button>
          </div>
          {err && <div style={{ color: 'var(--alert)' }}>{err}</div>}
        </form>
      )}

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim() || !dob) return;
          await addChild({ name: name.trim(), dob, dueDate: dueDate || undefined, sex, auState });
        }}
        className="surface-card rounded-2xl p-4 space-y-3"
      >
        <div className="text-[14px] font-semibold">Create Child Profile</div>
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Child name" className="w-full px-3 py-2.5 rounded-xl surface-subtle text-[14px] min-h-[44px]" />
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span style={{ color: 'var(--muted)' }}>Date of Birth</span>
            <input required type="date" value={dob} onChange={(e) => setDob(e.target.value)} className="w-full px-2.5 py-2 rounded-xl surface-subtle min-h-[44px]" />
          </label>
          <label className="space-y-1">
            <span style={{ color: 'var(--muted)' }}>Due Date (optional)</span>
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-2.5 py-2 rounded-xl surface-subtle min-h-[44px]" />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select value={sex} onChange={(e) => setSex(e.target.value as Sex)} className="px-3 py-2.5 rounded-xl surface-subtle min-h-[44px]">
            <option value="male">Boy (WHO/CDC)</option>
            <option value="female">Girl (WHO/CDC)</option>
          </select>
          <select value={auState} onChange={(e) => setAuState(e.target.value as AuState)} className="px-3 py-2.5 rounded-xl surface-subtle min-h-[44px]">
            {(['SA', 'NSW', 'VIC', 'QLD', 'WA', 'TAS', 'ACT', 'NT'] as AuState[]).map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          className="btn-press w-full py-3 rounded-xl font-semibold text-[14px] min-h-[46px]"
          style={{ backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' }}
        >
          Get Started
        </button>
      </form>
    </div>
  );
}

function AppShell() {
  const { ready, activeChild, childrenList, setActiveChildId, pendingSyncCount, toast, dismissToast, triggerSync } = useApp();
  const [tab, setTab] = useState<TabId>('today');
  const [trackSub, setTrackSub] = useState('trends');

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center text-[14px]" style={{ color: 'var(--muted)' }}>
        Loading LittleCharlie...
      </div>
    );
  }

  if (childrenList.length === 0) {
    return <FirstRunSetup />;
  }

  const age = activeChild ? getChildAgeInfo(activeChild) : null;

  const navItems: { id: TabId; label: string; icon: typeof Clock }[] = [
    { id: 'today', label: 'Today', icon: Clock },
    { id: 'track', label: 'Track', icon: Activity },
    { id: 'health', label: 'Health', icon: Heart },
    { id: 'shop', label: 'Shop', icon: ShoppingBag },
    { id: 'more', label: 'More', icon: Settings }
  ];

  return (
    <div className="min-h-screen flex flex-col max-w-[480px] mx-auto relative">
      {/* Top Bar */}
      <header
        className="sticky top-0 z-20 px-4 pt-3 pb-2.5 flex items-center justify-between border-b"
        style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
      >
        <button
          type="button"
          onClick={() => {
            if (childrenList.length < 2 || !activeChild) return;
            const idx = childrenList.findIndex((c) => c.id === activeChild.id);
            const next = childrenList[(idx + 1) % childrenList.length];
            if (next) void setActiveChildId(next.id);
          }}
          className="btn-press flex items-center gap-2 min-w-0 px-2 py-1 rounded-full min-h-[44px]"
          title={childrenList.length > 1 ? 'Tap to switch child' : undefined}
        >
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center text-[13px] font-bold shrink-0"
            style={{ backgroundColor: 'var(--sleep-bg)', color: 'var(--sleep)' }}
          >
            {activeChild?.name.slice(0, 1) ?? 'B'}
          </span>
          <div className="min-w-0 text-left">
            <div className="text-[14px] font-semibold truncate">
              {activeChild?.name ?? 'Baby'} · {age?.label ?? ''}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={triggerSync}
          className="btn-press flex items-center gap-1.5 px-3 py-1.5 rounded-full surface-subtle text-[13px] min-h-[44px]"
        >
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: pendingSyncCount > 0 ? 'var(--warn)' : 'var(--nappy)' }}
            aria-hidden="true"
          />
          <span className="font-medium tabular">
            {pendingSyncCount > 0 ? `Offline (${pendingSyncCount})` : 'Synced'}
          </span>
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 py-3.5 pb-28">
        {tab === 'today' && (
          <TodayTab
            onNavigateTrack={(sub) => {
              setTrackSub(sub);
              setTab('track');
            }}
          />
        )}
        <Suspense fallback={<TabFallback />}>
          {tab === 'track' && <TrackTab key={trackSub} initialSub={trackSub} />}
          {tab === 'health' && <HealthTab />}
          {tab === 'shop' && <ShopTab />}
          {tab === 'more' && <MoreTab />}
        </Suspense>
      </main>

      {/* Undo Toast */}
      {toast && (
        <div
          role="status"
          className="fixed left-4 right-4 bottom-22 max-w-[448px] mx-auto z-30 rounded-xl px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-2 text-[13px] surface-subtle"
        >
          <span className="truncate">{toast.message}</span>
          {toast.onUndo && (
            <button
              type="button"
              onClick={async () => {
                await toast.onUndo?.();
                dismissToast();
              }}
              className="font-semibold px-3 py-1.5 rounded-lg min-h-[44px]"
              style={{ color: 'var(--sleep)', backgroundColor: 'var(--sleep-bg)' }}
            >
              Undo
            </button>
          )}
        </div>
      )}

      {/* Persistent 5-Tab Bottom Navigation */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 max-w-[480px] mx-auto px-2 pt-1.5 pb-3 grid grid-cols-5 gap-1 z-20 border-t"
        style={{ backgroundColor: 'var(--nav-bg)', borderColor: 'var(--border)', backdropFilter: 'blur(12px)' }}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className="btn-press flex flex-col items-center justify-center py-1 rounded-xl min-h-[50px]"
              style={{
                color: active ? 'var(--sleep)' : 'var(--muted)',
                backgroundColor: active ? 'var(--sleep-bg)' : 'transparent'
              }}
            >
              <Icon className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
              <span className="text-[13px] mt-0.5 font-medium">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
