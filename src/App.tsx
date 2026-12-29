import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BarChart3, Heart, PlusCircle, Settings, ShoppingBag, X } from 'lucide-react';
import { AppProvider, useApp } from '@/app/AppContext';
import { consumeProgrammaticPop, popTopOverlay, useBackClose } from '@/app/backNav';
import { getChildAgeInfo, getLocalDateKey } from '@/domain/time';
import { TodayTab } from '@/features/today/TodayTab';
import { TrackTab } from '@/features/track/TrackTab';
import { ShopTab } from '@/features/shop/ShopTab';
import { MoreTab } from '@/features/more/MoreTab';
import type { AuState, Sex } from '@/types/models';
import type { HealthSubTab } from '@/features/health/HealthTab';

const HealthTab = lazy(() => import('@/features/health/HealthTab').then((m) => ({ default: m.HealthTab })));

// Catches stale-chunk 404 errors after a new PWA deploy instead of crashing to a blank screen
class ChunkErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    try {
      const key = 'lc-chunk-reload';
      const last = Number(sessionStorage.getItem(key) ?? '0');
      if (Date.now() - last > 15000) {
        sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
      }
    } catch { /* ignore */ }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="py-12 px-4 text-center space-y-3 text-[14px]">
          <div className="font-semibold">App updated in the background</div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-press px-4 py-2.5 rounded-xl font-semibold min-h-[44px]"
            style={{ backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' }}
          >
            Tap to Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

type TabId = 'home' | 'reports' | 'health' | 'shop';

function TabFallback() {
  return (
    <div className="py-12 text-center text-[13px]" style={{ color: 'var(--muted)' }}>
      Loading...
    </div>
  );
}

function FirstRunSetup() {
  const { addChild, cloudAuth, unlockFamilySync, showToast } = useApp();
  const [name, setName] = useState('Charlie');
  const [dob, setDob] = useState(getLocalDateKey());
  const [dueDate, setDueDate] = useState('');
  const [sex, setSex] = useState<Sex>('male');
  const [auState, setAuState] = useState<AuState>('SA');
  const [passphrase, setPassphrase] = useState('');
  const [err, setErr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const todayKey = getLocalDateKey();
  const [notifGranted, setNotifGranted] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  return (
    <div
      className="min-h-[100dvh] flex flex-col justify-center max-w-[480px] mx-auto px-4 space-y-4 text-[13px]"
      style={{
        paddingTop: 'calc(var(--sat) + 2rem)',
        paddingBottom: 'calc(var(--sab) + 2rem)'
      }}
    >
      <div className="text-center space-y-1">
        <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="LittleCharlie" className="w-16 h-16 rounded-2xl mx-auto" />
        <h1 className="text-xl font-bold pt-1">Welcome to LittleCharlie</h1>
        <p style={{ color: 'var(--muted)' }}>Create your child profile below, or unlock cloud sync if already set up on another phone.</p>
      </div>

      {cloudAuth.configured && !cloudAuth.signedIn && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (submitting) return;
            setErr('');
            if (!passphrase.trim()) return;
            setSubmitting(true);
            try {
              const res = await unlockFamilySync(passphrase.trim());
              if (!res.ok) setErr(res.error ?? 'Could not unlock cloud sync');
            } finally {
              setSubmitting(false);
            }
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
              disabled={submitting}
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
          if (submitting) return;
          if (!name.trim() || !dob) return;
          if (dob > todayKey) {
            showToast('Date of birth cannot be in the future');
            return;
          }
          setSubmitting(true);
          try {
            await addChild({ name: name.trim(), dob, dueDate: dueDate || undefined, sex, auState });
          } finally {
            setSubmitting(false);
          }
        }}
        className="surface-card rounded-2xl p-4 space-y-3"
      >
        <div className="text-[14px] font-semibold">Create Child Profile</div>
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Child name" className="w-full px-3 py-2.5 rounded-xl surface-subtle text-[14px] min-h-[44px]" />
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 min-w-0">
            <span style={{ color: 'var(--muted)' }}>Date of Birth</span>
            <input required type="date" max={todayKey} value={dob} onChange={(e) => setDob(e.target.value)} className="w-full px-2.5 py-2 rounded-xl surface-subtle min-h-[44px]" />
          </label>
          <label className="space-y-1 min-w-0">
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

        {typeof Notification !== 'undefined' && !notifGranted && (
          <button
            type="button"
            onClick={() => {
              void Notification.requestPermission().then((p) => {
                setNotifGranted(p === 'granted');
                showToast(p === 'granted' ? 'Notifications enabled' : 'You can enable notifications later in Settings');
              });
            }}
            className="btn-press w-full py-2.5 rounded-xl surface-subtle font-medium min-h-[44px]"
          >
            Enable Alerts &amp; Timer Notifications
          </button>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="btn-press w-full py-3 rounded-full font-bold text-[15px] min-h-[48px]"
          style={{ backgroundColor: 'var(--cta-save-bg)', color: 'var(--cta-save-fg)' }}
        >
          Get Started
        </button>
      </form>
    </div>
  );
}

function AppShell() {
  const { ready, activeChild, childrenList, cloudAuth, pendingSyncCount, toast, dismissToast, triggerSync, showToast } = useApp();
  const [tab, setTab] = useState<TabId>('home');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [healthSub, setHealthSub] = useState<HealthSubTab>('qa');

  const tabRef = useRef<TabId>(tab);
  tabRef.current = tab;
  const tabHistoryRef = useRef<TabId[]>([]);
  const rearmTimerRef = useRef<number | null>(null);

  // Register Settings drawer with mobile back button / edge-swipe stack
  useBackClose(settingsOpen, () => setSettingsOpen(false));

  // Clear Settings drawer state if data was reset so it never stays on the back stack or re-opens after onboarding
  useEffect(() => {
    if (childrenList.length === 0 && settingsOpen) {
      setSettingsOpen(false);
    }
  }, [childrenList.length, settingsOpen]);

  const navigateTab = useCallback((next: TabId) => {
    const prev = tabRef.current;
    if (next === prev) return;
    const hist = tabHistoryRef.current;
    if (hist[hist.length - 1] !== prev) {
      hist.push(prev);
      if (hist.length > 10) hist.shift();
    }
    setTab(next);
    if (rearmTimerRef.current) {
      window.clearTimeout(rearmTimerRef.current);
      rearmTimerRef.current = null;
    }
    try {
      if (window.history.state?.lc !== 'guard') {
        window.history.pushState({ lc: 'guard' }, '');
      }
    } catch { /* ignore */ }
  }, []);

  // Mobile hardware Back button / edge-swipe navigation:
  // 1) Close open modal/drawer -> 2) Go to previous tab -> 3) Go to Home -> 4) Double-back on Home to minimize
  useEffect(() => {
    try {
      if (!window.history.state?.lc) {
        window.history.replaceState({ lc: 'root' }, '');
        window.history.pushState({ lc: 'guard' }, '');
      }
    } catch { /* ignore */ }

    const onPopState = () => {
      if (consumeProgrammaticPop()) return;

      // 1. Close topmost open modal/drawer/lightbox
      if (popTopOverlay()) {
        return;
      }

      // 2. Return to previous tab in history
      if (tabHistoryRef.current.length > 0) {
        const prevTab = tabHistoryRef.current.pop()!;
        setTab(prevTab);
        try {
          window.history.pushState({ lc: 'guard' }, '');
        } catch { /* ignore */ }
        return;
      }

      // 3. If not on Home, return to Home first
      if (tabRef.current !== 'home') {
        setTab('home');
        try {
          window.history.pushState({ lc: 'guard' }, '');
        } catch { /* ignore */ }
        return;
      }

      // 4. Already on Home with no overlays: stay on 'root' for 2s so a 2nd Back press minimizes the app
      showToast('Press back again to exit');
      if (rearmTimerRef.current) window.clearTimeout(rearmTimerRef.current);
      rearmTimerRef.current = window.setTimeout(() => {
        rearmTimerRef.current = null;
        try {
          if (window.history.state?.lc === 'root') {
            window.history.pushState({ lc: 'guard' }, '');
          }
        } catch { /* ignore */ }
      }, 2000);
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (rearmTimerRef.current) window.clearTimeout(rearmTimerRef.current);
    };
  }, [showToast]);

  if (!ready) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center text-[14px]" style={{ color: 'var(--muted)' }}>
        Loading LittleCharlie...
      </div>
    );
  }

  if (childrenList.length === 0) {
    return <FirstRunSetup />;
  }

  const age = activeChild ? getChildAgeInfo(activeChild) : null;

  const navItems: { id: TabId; label: string; icon: typeof PlusCircle }[] = [
    { id: 'home', label: 'Home', icon: PlusCircle },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'health', label: 'Health', icon: Heart },
    { id: 'shop', label: 'Shop', icon: ShoppingBag }
  ];

  // Show sync status ONLY when cloud sync is active and items are pending
  const showPendingSync = cloudAuth.signedIn && pendingSyncCount > 0;

  return (
    // fixed inset-0 instead of 100dvh: iOS standalone PWAs (black-translucent status bar) report a
    // shorter dvh than the physical screen, which left a blank band under the bottom nav.
    <div className="fixed inset-0 flex flex-col max-w-[480px] mx-auto overflow-hidden">
      {/* Fixed Top Bar */}
      <header
        className="shrink-0 z-20 px-4 pb-2.5 flex items-center justify-between border-b"
        style={{
          backgroundColor: 'var(--bg)',
          borderColor: 'var(--border)',
          paddingTop: 'calc(var(--sat) + 0.75rem)'
        }}
      >
        <div className="flex items-center gap-2 min-w-0 px-1 py-1 min-h-[44px]">
          <span
            className="w-8 h-8 rounded-full flex items-center justify-center text-[14px] font-bold shrink-0"
            style={{ backgroundColor: 'var(--tile-sleep-bg)', color: 'var(--tile-sleep-fg)' }}
          >
            {activeChild?.name.slice(0, 1) ?? 'C'}
          </span>
          <div className="min-w-0 text-left">
            <div className="text-[15px] font-bold truncate">
              {activeChild?.name ?? 'Charlie'} · {age?.label ?? ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {showPendingSync && (
            <button
              type="button"
              onClick={() => void triggerSync()}
              className="btn-press flex items-center gap-1.5 px-3 py-1.5 rounded-full surface-subtle text-[13px] min-h-[44px]"
            >
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--warn)' }} aria-hidden="true" />
              <span className="font-medium tabular">{pendingSyncCount} pending</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings"
            className="btn-press w-11 h-11 rounded-full flex items-center justify-center"
            style={{ color: 'var(--muted)' }}
          >
            <Settings className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>
      </header>

      {/* Isolated Scroll Container (prevents iOS Safari body rubber-band pull-to-refresh) */}
      <main className="flex-1 overflow-y-auto px-4 py-3.5 pb-4">
        {tab === 'home' && (
          <TodayTab
            onOpenSickness={() => {
              setHealthSub('sickness');
              navigateTab('health');
            }}
          />
        )}
        {tab === 'reports' && <TrackTab />}
        {tab === 'shop' && <ShopTab />}
        <ChunkErrorBoundary>
          <Suspense fallback={<TabFallback />}>
            {tab === 'health' && <HealthTab initialSub={healthSub} />}
          </Suspense>
        </ChunkErrorBoundary>
      </main>

      {/* Settings Drawer (replaces 5th bottom tab for minimalist 4-tab bar) */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-40 flex flex-col max-w-[480px] mx-auto"
          style={{ backgroundColor: 'var(--bg)', paddingBottom: 'var(--sab)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Settings"
        >
          <header
            className="shrink-0 px-4 pb-2.5 flex items-center justify-between border-b"
            style={{ borderColor: 'var(--border)', paddingTop: 'calc(var(--sat) + 0.75rem)' }}
          >
            <h2 className="text-[16px] font-semibold">Settings</h2>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              aria-label="Close settings"
              className="btn-press w-11 h-11 rounded-full flex items-center justify-center"
            >
              <X className="w-6 h-6" />
            </button>
          </header>
          <div className="flex-1 overflow-y-auto px-4 py-4 pb-10">
            <MoreTab />
          </div>
        </div>
      )}

      {/* Non-intrusive Top Floating Toast (tap to dismiss) */}
      {toast && (
        <div
          className="fixed left-4 right-4 max-w-[448px] mx-auto z-[60] flex justify-center pointer-events-none"
          style={{ top: 'calc(0.75rem + var(--sat))' }}
        >
          <div
            role="status"
            onClick={dismissToast}
            className="pointer-events-auto max-w-full rounded-full px-3.5 py-2 shadow-lg flex items-center gap-2 text-[12px] font-medium surface-subtle border cursor-pointer"
            style={{ borderColor: 'var(--border)' }}
          >
            <span className="truncate">{toast.message}</span>
            {toast.onUndo && (
              <button
                type="button"
                onClick={async (e) => {
                  e.stopPropagation();
                  await toast.onUndo?.();
                  dismissToast();
                }}
                className="font-semibold px-2.5 py-1 rounded-full shrink-0"
                style={{ color: 'var(--sleep)', backgroundColor: 'var(--sleep-bg)' }}
              >
                Undo
              </button>
            )}
          </div>
        </div>
      )}

      {/* Minimalist 4-Tab Bottom Navigation */}
      <nav
        aria-label="Primary navigation"
        className="shrink-0 z-20 px-2 pt-1.5 grid grid-cols-4 gap-1 border-t"
        style={{
          backgroundColor: 'var(--nav-bg)',
          borderColor: 'var(--border)',
          backdropFilter: 'blur(12px)',
          paddingBottom: 'max(0.5rem, var(--sab))'
        }}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTab(item.id)}
              className="btn-press flex flex-col items-center justify-center py-1 rounded-xl min-h-[50px]"
              style={{
                color: active ? 'var(--cta-save-bg)' : 'var(--muted)'
              }}
            >
              <Icon className="w-5 h-5" strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
              <span className="text-[12px] mt-0.5 font-semibold">{item.label}</span>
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
