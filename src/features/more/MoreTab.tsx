import { useEffect, useState } from 'react';
import { Bell, Download, Moon, RotateCcw, Sun, Users } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { getLocalDateKey } from '@/domain/time';
import {
  DEFAULT_PUSH_PREFS,
  getPushStatus,
  sendTestPush,
  subscribeToWebPush,
  syncPushPreferences,
  unsubscribeFromWebPush
} from '@/sync/push';
import type { AuState, PushPreferences, Sex, ThemeMode } from '@/types/models';

export function MoreTab() {
  const {
    activeChild,
    childrenList,
    settings,
    routines,
    storageQuota,
    cloudAuth,
    refreshStorageQuota,
    setActiveChildId,
    addChild,
    deleteChild,
    setTheme,
    updateSettings,
    addCustomRoutine,
    deactivateRoutine,
    unlockFamilySync,
    lockFamilySync,
    exportBackup,
    importBackup,
    resetDemoData,
    showToast
  } = useApp();

  const [passphrase, setPassphrase] = useState('');
  const [authError, setAuthError] = useState('');
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const pushPrefs: PushPreferences = { ...DEFAULT_PUSH_PREFS, ...(settings.pushPrefs ?? {}) };

  useEffect(() => {
    void refreshStorageQuota();
    void getPushStatus().then((st) => setPushSubscribed(st.subscribed));
  }, [refreshStorageQuota]);

  async function togglePushCategory(key: keyof PushPreferences) {
    const next: PushPreferences = { ...pushPrefs, [key]: !pushPrefs[key] };
    await updateSettings({ pushPrefs: next });
    if (pushSubscribed) {
      await syncPushPreferences({
        householdId: settings.householdId,
        prefs: next,
        quietStart: '21:00',
        quietEnd: '07:00'
      });
    }
  }

  const [childName, setChildName] = useState('');
  const [childDob, setChildDob] = useState('');
  const [childDue, setChildDue] = useState('');
  const [childSex, setChildSex] = useState<Sex>('female');
  const [childState, setChildState] = useState<AuState>('SA');

  const [rtName, setRtName] = useState('');
  const [rtDose, setRtDose] = useState('');
  const [rtInterval, setRtInterval] = useState('4');

  async function handleDownloadBackup() {
    const json = await exportBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `baby-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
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

      {/* Child Profiles */}
      <section className="surface-card rounded-2xl p-3.5 space-y-2.5">
        <h2 className="text-[14px] font-semibold">Child Profiles</h2>
        <div className="space-y-1.5">
          {childrenList.map((c) => (
            <div key={c.id} className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveChildId(c.id)}
                className="btn-press flex-1 text-left px-3.5 py-2 rounded-xl font-medium min-h-[44px]"
                style={
                  activeChild?.id === c.id
                    ? { backgroundColor: 'var(--sleep-bg)', color: 'var(--sleep)', border: '1px solid var(--sleep)' }
                    : { backgroundColor: 'var(--card-2)' }
                }
              >
                {c.name} ({c.auState})
              </button>
              {childrenList.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Delete ${c.name} and all their logged data?`)) {
                      void deleteChild(c.id);
                    }
                  }}
                  className="btn-press px-3 py-2 rounded-xl surface-subtle font-medium min-h-[44px]"
                  style={{ color: 'var(--alert)' }}
                >
                  Del
                </button>
              )}
            </div>
          ))}
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!childName.trim() || !childDob) return;
            await addChild({
              name: childName.trim(),
              dob: childDob,
              dueDate: childDue || undefined,
              sex: childSex,
              auState: childState
            });
            setChildName('');
            setChildDob('');
            setChildDue('');
          }}
          className="space-y-2 pt-2 border-t"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="font-medium" style={{ color: 'var(--muted)' }}>Add Another Child</div>
          <input value={childName} onChange={(e) => setChildName(e.target.value)} placeholder="Child name" className="w-full px-3 py-2 rounded-xl surface-subtle min-h-[44px]" />
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span style={{ color: 'var(--muted)' }}>DOB</span>
              <input type="date" value={childDob} onChange={(e) => setChildDob(e.target.value)} className="w-full px-2.5 py-2 rounded-xl surface-subtle min-h-[44px]" />
            </label>
            <label className="space-y-1">
              <span style={{ color: 'var(--muted)' }}>Due Date (optional)</span>
              <input type="date" value={childDue} onChange={(e) => setChildDue(e.target.value)} className="w-full px-2.5 py-2 rounded-xl surface-subtle min-h-[44px]" />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select value={childSex} onChange={(e) => setChildSex(e.target.value as Sex)} className="px-3 py-2 rounded-xl surface-subtle min-h-[44px]">
              <option value="female">Female (WHO/CDC)</option>
              <option value="male">Male (WHO/CDC)</option>
            </select>
            <select value={childState} onChange={(e) => setChildState(e.target.value as AuState)} className="px-3 py-2 rounded-xl surface-subtle min-h-[44px]">
              {(['SA', 'NSW', 'VIC', 'QLD', 'WA', 'TAS', 'ACT', 'NT'] as AuState[]).map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-press w-full py-2.5 rounded-xl font-semibold min-h-[44px]" style={{ backgroundColor: 'var(--sleep)', color: '#fff' }}>
            Add Child Profile
          </button>
        </form>
      </section>

      {/* Custom Routine / Medication */}
      <section className="surface-card rounded-2xl p-3.5 space-y-2.5">
        <h2 className="text-[14px] font-semibold">Custom Routines &amp; Medications</h2>
        {routines.filter((r) => r.active).length > 0 && (
          <div className="space-y-1.5">
            {routines.filter((r) => r.active).map((r) => (
              <div key={r.id} className="surface-subtle rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium truncate">{r.name} {r.dose ? `(${r.dose})` : ''}</div>
                  <div style={{ color: 'var(--muted)' }}>{r.minIntervalHours ? `Every ${r.minIntervalHours}h+` : 'Flexible'}</div>
                </div>
                <button type="button" onClick={() => deactivateRoutine(r.id)} className="btn-press px-3 py-1.5 rounded-lg surface-card font-medium min-h-[40px]" style={{ color: 'var(--alert)' }}>
                  End
                </button>
              </div>
            ))}
          </div>
        )}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!rtName.trim()) return;
            await addCustomRoutine({
              name: rtName.trim(),
              category: 'medication',
              dose: rtDose.trim() || undefined,
              minIntervalHours: Number(rtInterval) || undefined,
              startDate: getLocalDateKey()
            });
            setRtName('');
            setRtDose('');
          }}
          className="space-y-2"
        >
          <input value={rtName} onChange={(e) => setRtName(e.target.value)} placeholder="Name (e.g. Nurofen, Antibiotics)" className="w-full px-3 py-2 rounded-xl surface-subtle min-h-[44px]" />
          <div className="grid grid-cols-2 gap-2">
            <input value={rtDose} onChange={(e) => setRtDose(e.target.value)} placeholder="Dose (e.g. 2.4 mL)" className="px-3 py-2 rounded-xl surface-subtle min-h-[44px]" />
            <input type="number" step="0.5" value={rtInterval} onChange={(e) => setRtInterval(e.target.value)} placeholder="Min hours" className="px-3 py-2 rounded-xl surface-subtle tabular min-h-[44px]" />
          </div>
          <button type="submit" className="btn-press w-full py-2.5 rounded-xl font-semibold min-h-[44px]" style={{ backgroundColor: 'var(--nappy)', color: '#111318' }}>
            Add Routine
          </button>
        </form>
      </section>

      {/* 1-Field Family Passphrase Cloud Sync & Preferences */}
      <section className="surface-card rounded-2xl p-3.5 space-y-3">
        <h2 className="text-[14px] font-semibold flex items-center gap-1.5">
          <Users className="w-4 h-4" aria-hidden="true" /> Family Cloud Sync &amp; Storage
        </h2>
        {cloudAuth.signedIn ? (
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-medium" style={{ color: 'var(--nappy)' }}>Connected · Live Realtime Sync</div>
              <div style={{ color: 'var(--muted)' }}>{cloudAuth.email}</div>
            </div>
            <button type="button" onClick={lockFamilySync} className="btn-press px-3 py-2 rounded-xl surface-subtle min-h-[44px]">
              Lock
            </button>
          </div>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setAuthError('');
              if (!passphrase.trim()) return;
              const res = await unlockFamilySync(passphrase.trim());
              if (!res.ok) setAuthError(res.error ?? 'Could not unlock cloud sync');
              else setPassphrase('');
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
                className="flex-1 px-3 py-2 rounded-xl surface-subtle min-h-[44px]"
              />
              <button
                type="submit"
                className="btn-press px-3.5 py-2 rounded-xl font-semibold min-h-[44px]"
                style={{ backgroundColor: 'var(--sleep-btn-bg)', color: 'var(--sleep-btn-fg)' }}
              >
                Unlock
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
              <div style={{ color: 'var(--muted)' }}>Quiet hours 9 PM to 7 AM (urgent meds &amp; health still ring)</div>
            </div>
            <button
              type="button"
              disabled={pushBusy}
              onClick={async () => {
                setPushBusy(true);
                try {
                  if (pushSubscribed) {
                    await unsubscribeFromWebPush();
                    setPushSubscribed(false);
                    showToast('Background push turned off on this phone');
                  } else {
                    const res = await subscribeToWebPush({
                      householdId: settings.householdId,
                      prefs: pushPrefs,
                      quietStart: '21:00',
                      quietEnd: '07:00'
                    });
                    if (res.ok) {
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
                showToast(res.ok ? 'Test push sent! Check your lock screen.' : res.error ?? 'Test push failed');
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
      </section>
    </div>
  );
}
