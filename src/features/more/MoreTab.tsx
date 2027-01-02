import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { ArrowLeft, Bell, Download, ExternalLink, Moon, Pencil, RefreshCw, RotateCcw, Sun, Users } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { useBackClose } from '@/app/backNav';
import {
  DEFAULT_PUSH_PREFS,
  getPushStatus,
  sendTestPush,
  subscribeToWebPush,
  syncPushPreferences,
  unsubscribeFromWebPush
} from '@/sync/push';
import {
  isIgnoringBatteryOptimizations,
  requestIgnoreBatteryOptimizations
} from '@/domain/timerNotifications';
import type { AuState, ChildProfile, PushPreferences, Sex, ThemeMode } from '@/types/models';
import pkg from '../../../package.json';

const APP_VERSION = pkg.version.replace(/\.0$/, '');
const ANDROID_APK_URL = 'https://github.com/hint001uni/LittleCharlie/releases/download/android-latest/LittleCharlie.apk';

export function MoreTab() {
  const {
    activeChild,
    settings,
    storageQuota,
    cloudAuth,
    refreshStorageQuota,
    updateChild,
    setTheme,
    updateSettings,
    unlockFamilySync,
    lockFamilySync,
    exportBackup,
    importBackup,
    resetDemoData,
    triggerSync,
    showToast
  } = useApp();

  const [passphrase, setPassphrase] = useState('');
  const [authError, setAuthError] = useState('');
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [batteryUnrestricted, setBatteryUnrestricted] = useState(true);

  const pushPrefs: PushPreferences = { ...DEFAULT_PUSH_PREFS, ...(settings.pushPrefs ?? {}) };

  useEffect(() => {
    void refreshStorageQuota();
    void getPushStatus().then((st) => setPushSubscribed(st.subscribed));
    if (Capacitor.isNativePlatform()) {
      void isIgnoringBatteryOptimizations().then(setBatteryUnrestricted);
    }
  }, [refreshStorageQuota]);

  const quietStart = settings.alertRules.quietHoursStart || '22:00';
  const quietEnd = settings.alertRules.quietHoursEnd || '07:00';

  async function togglePushCategory(key: keyof PushPreferences) {
    const next: PushPreferences = { ...pushPrefs, [key]: !pushPrefs[key] };
    await updateSettings({ pushPrefs: next });
    if (pushSubscribed) {
      await syncPushPreferences({
        householdId: settings.householdId,
        prefs: next,
        quietStart,
        quietEnd
      });
    }
  }

  const [editChildOpen, setEditChildOpen] = useState(false);
  const [childName, setChildName] = useState('');
  const [childDob, setChildDob] = useState('');
  const [childDue, setChildDue] = useState('');
  const [childSex, setChildSex] = useState<Sex>('female');
  const [childState, setChildState] = useState<AuState>('SA');

  useBackClose(editChildOpen, () => setEditChildOpen(false));

  function openEditChildPage(c: ChildProfile) {
    setChildName(c.name);
    setChildDob(c.dob);
    setChildDue(c.dueDate ?? '');
    setChildSex(c.sex);
    setChildState(c.auState);
    setEditChildOpen(true);
  }

  async function handleDownloadBackup() {
    const json = await exportBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `baby-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    showToast('Backup JSON downloaded');
  }

  return (
    <div className="space-y-3.5 text-[13px]">
      {/* Theme Selector */}
      <section className="surface-card rounded-2xl p-3.5 space-y-2.5">
        <h2 className="text-[14px] font-semibold flex items-center gap-1.5">
          {settings.theme === 'light' ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
          Appearance
        </h2>
        <div className="grid grid-cols-3 gap-2">
          {(['dark', 'light', 'system'] as ThemeMode[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTheme(t)}
              className="btn-press py-2.5 rounded-xl font-medium capitalize min-h-[44px]"
              style={
                settings.theme === t
                  ? { backgroundColor: 'var(--sleep)', color: '#ffffff' }
                  : { backgroundColor: 'var(--card-2)' }
              }
            >
              {t === 'dark' ? '3 AM Dark' : t}
            </button>
          ))}
        </div>
      </section>

      {/* Single Child Profile */}
      {activeChild && (
        <section className="surface-card rounded-2xl p-3.5 space-y-2.5">
          <h2 className="text-[14px] font-semibold">Child Profile</h2>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-semibold text-[14px] truncate">{activeChild.name} ({activeChild.auState})</div>
              <div className="tabular" style={{ color: 'var(--muted)' }}>DOB: {activeChild.dob}</div>
            </div>
            <button
              type="button"
              onClick={() => openEditChildPage(activeChild)}
              aria-label={`Edit ${activeChild.name}`}
              className="btn-press px-3.5 py-2 rounded-xl surface-subtle font-medium min-h-[44px] flex items-center gap-1.5 shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Edit</span>
            </button>
          </div>
        </section>
      )}

      {/* Full-Screen Edit Child Profile Page */}
      {editChildOpen && activeChild && (
        <div
          className="fixed inset-0 z-50 flex flex-col max-w-[480px] mx-auto"
          style={{ backgroundColor: 'var(--bg)', paddingBottom: 'var(--sab)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Edit Child Profile"
        >
          <header
            className="shrink-0 px-4 pb-2.5 flex items-center justify-between gap-2 border-b"
            style={{ borderColor: 'var(--border)', paddingTop: 'calc(var(--sat) + 0.75rem)' }}
          >
            <button
              type="button"
              onClick={() => setEditChildOpen(false)}
              aria-label="Back to settings"
              className="btn-press flex items-center gap-1.5 px-2 py-1.5 rounded-xl min-h-[44px] font-semibold"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              <span>Back</span>
            </button>
            <h2 className="text-[16px] font-semibold">Edit Child Profile</h2>
            <div className="w-14" aria-hidden="true" />
          </header>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!childName.trim() || !childDob) return;
              await updateChild(activeChild.id, {
                name: childName.trim(),
                dob: childDob,
                dueDate: childDue || undefined,
                sex: childSex,
                auState: childState
              });
              setEditChildOpen(false);
            }}
            className="flex-1 overflow-y-auto px-4 py-4 pb-10 space-y-3"
          >
            <div className="surface-card rounded-2xl p-4 space-y-3">
              <label className="block space-y-1">
                <span style={{ color: 'var(--muted)' }}>Child Name</span>
                <input
                  required
                  value={childName}
                  onChange={(e) => setChildName(e.target.value)}
                  placeholder="Child name"
                  className="w-full px-3 py-2.5 rounded-xl surface-subtle min-h-[44px]"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 min-w-0">
                  <span style={{ color: 'var(--muted)' }}>Date of Birth</span>
                  <input
                    required
                    type="date"
                    value={childDob}
                    onChange={(e) => setChildDob(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl surface-subtle min-h-[44px]"
                  />
                </label>
                <label className="space-y-1 min-w-0">
                  <span style={{ color: 'var(--muted)' }}>Due Date (optional)</span>
                  <input
                    type="date"
                    value={childDue}
                    onChange={(e) => setChildDue(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl surface-subtle min-h-[44px]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>Sex (WHO/CDC)</span>
                  <select value={childSex} onChange={(e) => setChildSex(e.target.value as Sex)} className="w-full px-3 py-2 rounded-xl surface-subtle min-h-[44px]">
                    <option value="female">Female (WHO/CDC)</option>
                    <option value="male">Male (WHO/CDC)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span style={{ color: 'var(--muted)' }}>Australian State</span>
                  <select value={childState} onChange={(e) => setChildState(e.target.value as AuState)} className="w-full px-3 py-2 rounded-xl surface-subtle min-h-[44px]">
                    {(['SA', 'NSW', 'VIC', 'QLD', 'WA', 'TAS', 'ACT', 'NT'] as AuState[]).map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </label>
              </div>
              <button
                type="submit"
                className="btn-press w-full py-3 rounded-full font-bold text-[15px] min-h-[48px]"
                style={{ backgroundColor: 'var(--cta-save-bg)', color: 'var(--cta-save-fg)' }}
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 1-Field Family Passphrase Cloud Sync & Preferences */}
      <section className="surface-card rounded-2xl p-3.5 space-y-3">
        <h2 className="text-[14px] font-semibold flex items-center gap-1.5">
          <Users className="w-4 h-4" aria-hidden="true" /> Family Cloud Sync &amp; Storage
        </h2>
        {cloudAuth.signedIn ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-medium" style={{ color: 'var(--nappy)' }}>Connected · Live Realtime Sync</div>
              <div className="truncate" style={{ color: 'var(--muted)' }}>
                {cloudAuth.email}
                {cloudAuth.lastSyncUtc ? ` · Synced ${new Date(cloudAuth.lastSyncUtc).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => void triggerSync()}
                className="btn-press px-3 py-2 rounded-xl font-semibold min-h-[44px]"
                style={{ backgroundColor: 'var(--sleep-bg)', color: 'var(--sleep)' }}
              >
                Sync Now
              </button>
              <button type="button" onClick={lockFamilySync} className="btn-press px-3 py-2 rounded-xl surface-subtle min-h-[44px]">
                Lock
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (isUnlocking || !passphrase.trim()) return;
              setAuthError('');
              setIsUnlocking(true);
              try {
                const res = await unlockFamilySync(passphrase.trim());
                if (!res.ok) setAuthError(res.error ?? 'Could not unlock cloud sync');
                else setPassphrase('');
              } finally {
                setIsUnlocking(false);
              }
            }}
            className="space-y-2"
          >
            <div style={{ color: 'var(--muted)' }}>
              {cloudAuth.configured
                ? 'Enter your Family Passphrase once on this phone to enable live two-phone sync:'
                : 'Running in local-only mode on this device.'}
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Family passphrase"
                aria-label="Family passphrase"
                disabled={isUnlocking}
                className="flex-1 px-3 py-2 rounded-xl surface-subtle min-h-[44px]"
              />
              <button
                type="submit"
                disabled={isUnlocking}
                className="btn-press px-3.5 py-2 rounded-xl font-semibold min-h-[44px] disabled:opacity-60"
                style={{ backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' }}
              >
                {isUnlocking ? 'Unlocking...' : 'Unlock'}
              </button>
            </div>
            {authError && <div style={{ color: 'var(--alert)' }}>{authError}</div>}
          </form>
        )}

        {storageQuota && (
          <div className="flex items-center justify-between pt-2 border-t tabular" style={{ borderColor: 'var(--border)' }}>
            <span style={{ color: 'var(--muted)' }}>Device Storage Used</span>
            <span style={{ color: storageQuota.pct > 80 ? 'var(--alert)' : 'var(--text)' }}>
              {storageQuota.usedMb} MB / {storageQuota.quotaMb} MB ({storageQuota.pct}%)
            </span>
          </div>
        )}
        <div className="flex items-center justify-between">
          <div>
            <div className="font-medium">Predicted Schedule Format</div>
            <div style={{ color: 'var(--muted)' }}>Clock time (10:15 AM) or countdown (in 25m)</div>
          </div>
          <button
            type="button"
            onClick={() =>
              updateSettings({
                predictionDisplay: (settings.predictionDisplay ?? 'clock') === 'clock' ? 'countdown' : 'clock'
              })
            }
            className="btn-press px-3.5 py-2 rounded-full font-semibold min-h-[44px]"
            style={{ backgroundColor: 'var(--sleep-bg)', color: 'var(--sleep)' }}
          >
            {(settings.predictionDisplay ?? 'clock') === 'clock' ? 'Clock' : 'Countdown'}
          </button>
        </div>

        <div className="pt-2 border-t space-y-2.5" style={{ borderColor: 'var(--border)' }}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-medium flex items-center gap-1.5">
                <Bell className="w-4 h-4" aria-hidden="true" /> Background Push Notifications
              </div>
              <div style={{ color: 'var(--muted)' }}>Quiet hours {quietStart} to {quietEnd} (urgent meds &amp; health still ring)</div>
            </div>
            <button
              type="button"
              disabled={pushBusy}
              onClick={async () => {
                setPushBusy(true);
                try {
                  if (pushSubscribed) {
                    await unsubscribeFromWebPush();
                    try {
                      localStorage.setItem('lc_push_opt_out', '1');
                    } catch {
                      // Ignore
                    }
                    setPushSubscribed(false);
                    showToast('Background push turned off on this phone');
                  } else {
                    const res = await subscribeToWebPush({
                      householdId: settings.householdId,
                      prefs: pushPrefs,
                      quietStart,
                      quietEnd
                    });
                    if (res.ok) {
                      try {
                        localStorage.removeItem('lc_push_opt_out');
                      } catch {
                        // Ignore
                      }
                      setPushSubscribed(true);
                      showToast('Background push enabled on this phone');
                    } else {
                      showToast(res.error ?? 'Could not enable push');
                    }
                  }
                } finally {
                  setPushBusy(false);
                }
              }}
              className="btn-press px-3.5 py-2 rounded-full font-semibold min-h-[44px] shrink-0"
              style={
                pushSubscribed
                  ? { backgroundColor: 'var(--nappy-bg)', color: 'var(--nappy)' }
                  : { backgroundColor: 'var(--shop-bg)', color: 'var(--shop)' }
              }
            >
              {pushBusy ? '...' : pushSubscribed ? 'On' : 'Enable'}
            </button>
          </div>

          <div className="space-y-1.5">
            {(
              [
                ['medsDue', 'Medication safe-spacing due (urgent)'],
                ['nextNap', 'Next nap / bedtime (15 mins before)'],
                ['healthAlerts', 'Health / wet-nappy gap alerts (urgent)'],
                ['priceDrops', 'Shop price drops'],
                ['partnerUpdates', 'Partner logged an entry']
              ] as Array<[keyof PushPreferences, string]>
            ).map(([key, label]) => (
              <div key={key} className="flex items-center justify-between gap-2 py-1">
                <span className="text-[12px]" style={{ color: 'var(--text)' }}>{label}</span>
                <button
                  type="button"
                  onClick={() => togglePushCategory(key)}
                  className="btn-press px-3 py-1 rounded-full text-[11px] font-semibold min-h-[32px]"
                  style={
                    pushPrefs[key]
                      ? { backgroundColor: 'var(--sleep-bg)', color: 'var(--sleep)' }
                      : { backgroundColor: 'var(--card-2)', color: 'var(--muted)' }
                  }
                >
                  {pushPrefs[key] ? 'On' : 'Off'}
                </button>
              </div>
            ))}
          </div>

          {pushSubscribed && (
            <button
              type="button"
              onClick={async () => {
                const res = await sendTestPush(settings.householdId);
                showToast(res.ok ? (res.summary ?? 'Test push sent! Check your lock screen.') : (res.error ?? 'Test push failed'));
              }}
              className="btn-press w-full py-2 rounded-xl surface-subtle font-semibold min-h-[44px]"
              style={{ color: 'var(--sleep)' }}
            >
              Send Test Push
            </button>
          )}
        </div>

        <div className="flex items-center justify-between">
          <div>
            <div className="font-medium">Pumping &amp; Freezer Stash</div>
            <div style={{ color: 'var(--muted)' }}>Optional tab under Track</div>
          </div>
          <button
            type="button"
            onClick={() => updateSettings({ pumpingEnabled: !settings.pumpingEnabled })}
            className="btn-press px-3.5 py-2 rounded-full font-semibold min-h-[44px]"
            style={
              settings.pumpingEnabled
                ? { backgroundColor: 'var(--nappy-bg)', color: 'var(--nappy)' }
                : { backgroundColor: 'var(--card-2)', color: 'var(--muted)' }
            }
          >
            {settings.pumpingEnabled ? 'On' : 'Off'}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-1">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="btn-press py-2.5 rounded-xl surface-subtle font-semibold flex items-center justify-center gap-1 min-h-[44px]"
          >
            <Download className="w-4 h-4" aria-hidden="true" /> Backup
          </button>
          <label className="btn-press py-2.5 rounded-xl surface-subtle font-semibold flex items-center justify-center gap-1 cursor-pointer min-h-[44px]">
            <span>Restore</span>
            <input
              type="file"
              accept="application/json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  await importBackup(await file.text());
                } catch {
                  showToast('Invalid backup file');
                }
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              if (!confirmReset) {
                setConfirmReset(true);
                setTimeout(() => setConfirmReset(false), 4000);
                return;
              }
              setConfirmReset(false);
              void resetDemoData();
            }}
            className="btn-press py-2.5 rounded-xl surface-subtle font-semibold flex items-center justify-center gap-1 min-h-[44px]"
            style={confirmReset ? { backgroundColor: 'var(--alert-bg)', color: 'var(--alert)' } : undefined}
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" /> {confirmReset ? 'Confirm?' : 'Reset'}
          </button>
        </div>

        {/* Native Android Background Battery Permission */}
        {Capacitor.isNativePlatform() && (
          <div
            className="pt-2 border-t flex items-center justify-between gap-2"
            style={{ borderColor: 'var(--border)' }}
          >
            <div>
              <div className="font-medium">Background Battery</div>
              <div className="text-[12px]" style={{ color: 'var(--muted)' }}>
                {batteryUnrestricted
                  ? 'Unrestricted · Instant widget sync & FCM'
                  : 'Allow unrestricted battery for instant background sync'}
              </div>
            </div>
            {batteryUnrestricted ? (
              <span
                className="px-3 py-1.5 rounded-full text-[12px] font-semibold shrink-0"
                style={{ backgroundColor: 'var(--nappy-bg)', color: 'var(--nappy)' }}
              >
                Allowed
              </span>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await requestIgnoreBatteryOptimizations();
                  setTimeout(() => {
                    void isIgnoringBatteryOptimizations().then(setBatteryUnrestricted);
                  }, 1000);
                }}
                className="btn-press px-3.5 py-2 rounded-xl font-semibold shrink-0 min-h-[40px]"
                style={{ backgroundColor: 'var(--sleep-bg)', color: 'var(--sleep)' }}
              >
                Allow
              </button>
            )}
          </div>
        )}

        {/* Version & Update Check */}
        <div
          className="pt-2 border-t flex items-center justify-between gap-2"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <div className="font-medium">LittleCharlie v{APP_VERSION}</div>
            <div className="text-[12px]" style={{ color: 'var(--muted)' }}>
              {Capacitor.isNativePlatform() ? 'Android App (Offline Bundle)' : 'Web / iOS PWA'}
            </div>
          </div>
          {Capacitor.isNativePlatform() ? (
            <a
              href={ANDROID_APK_URL}
              target="_blank"
              rel="noreferrer"
              className="btn-press px-3 py-2 rounded-xl surface-subtle font-semibold inline-flex items-center gap-1.5 min-h-[40px]"
              style={{ color: 'var(--sleep)' }}
            >
              Update APK <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          ) : (
            <button
              type="button"
              onClick={async () => {
                try {
                  if ('serviceWorker' in navigator) {
                    const reg = await navigator.serviceWorker.getRegistration();
                    await reg?.update();
                  }
                  if ('caches' in window) {
                    const keys = await caches.keys();
                    await Promise.all(keys.map((k) => caches.delete(k)));
                  }
                } catch {
                  // Ignore cache cleanup errors
                }
                window.location.reload();
              }}
              className="btn-press px-3 py-2 rounded-xl surface-subtle font-semibold inline-flex items-center gap-1.5 min-h-[40px]"
              style={{ color: 'var(--sleep)' }}
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Refresh App
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
