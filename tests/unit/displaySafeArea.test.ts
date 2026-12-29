import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const rootDir = path.resolve(__dirname, '..', '..');
const readRepoFile = (relPath: string) => readFileSync(path.join(rootDir, relPath), 'utf8');

describe('mobile display & safe-area regression guards', () => {
  it('configures Android styles.xml without splash background leak', () => {
    const styles = readRepoFile('android/app/src/main/res/values/styles.xml');
    expect(styles).toContain('android:windowBackground');
    expect(styles).toContain('postSplashScreenTheme');
    expect(styles).toContain('windowSplashScreenBackground');
    expect(styles).not.toContain('android:background">@drawable/splash');
  });

  it('calls EdgeToEdge.enable only after super.onCreate switches off the launch theme', () => {
    const mainActivity = readRepoFile('android/app/src/main/java/au/littlecharlie/app/MainActivity.java');
    const superIdx = mainActivity.indexOf('super.onCreate(savedInstanceState);');
    const edgeIdx = mainActivity.indexOf('EdgeToEdge.enable(this);');
    expect(superIdx).toBeGreaterThan(-1);
    expect(edgeIdx).toBeGreaterThan(superIdx);
  });

  it('configures Capacitor SystemBars in capacitor.config.ts (and synced Android assets when present)', () => {
    const capConfig = readRepoFile('capacitor.config.ts');
    expect(capConfig).toContain("insetsHandling: 'css'");
    expect(capConfig).toContain("initialViewportFitValueHint: 'cover'");

    const syncedPath = path.join(rootDir, 'android/app/src/main/assets/capacitor.config.json');
    if (existsSync(syncedPath)) {
      const syncedConfig = JSON.parse(readFileSync(syncedPath, 'utf8'));
      expect(syncedConfig.plugins?.SystemBars?.insetsHandling).toBe('css');
      expect(syncedConfig.plugins?.SystemBars?.initialViewportFitValueHint).toBe('cover');
    }
  });

  it('avoids 100dvh and -webkit-fill-available on root viewport container', () => {
    const css = readRepoFile('src/index.css');
    expect(css).not.toContain('height: 100dvh');
    expect(css).not.toContain('-webkit-fill-available');
  });

  it('defines Capacitor-and-iOS safe-area CSS tokens and uses additive breathing room on all top headers', () => {
    const tokens = readRepoFile('src/styles/tokens.css');
    expect(tokens).toContain('--sat: var(--safe-area-inset-top, env(safe-area-inset-top, 0px));');
    expect(tokens).toContain('--sab: var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px));');

    const expectedCounts: Record<string, number> = {
      'src/App.tsx': 2,
      'src/features/more/MoreTab.tsx': 1,
      'src/features/health/HealthTab.tsx': 1
    };
    for (const [file, minCount] of Object.entries(expectedCounts)) {
      const content = readRepoFile(file);
      expect(content).not.toContain('max(0.75rem, env(safe-area-inset-top))');
      expect(content).not.toContain('max(0.75rem, var(--sat))');
      const matches = content.match(/calc\(var\(--sat\) \+ 0\.75rem\)/g) ?? [];
      expect(matches.length).toBe(minCount);
    }
  });

  it('syncs theme-color meta and guards native SystemBars.setStyle in AppContext', () => {
    const appCtx = readRepoFile('src/app/AppContext.tsx');
    expect(appCtx).toContain('meta[name="theme-color"]');
    expect(appCtx).toContain('Capacitor.isNativePlatform()');
    expect(appCtx).toContain('SystemBars.setStyle');
  });
});
