import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const SW_PATH = resolve(process.cwd(), 'public/push-sw.js');

interface MockNotification {
  title: string;
  tag: string;
  body?: string;
  renotify?: boolean;
  data?: { url?: string };
  closed: boolean;
  close: () => void;
}

function loadPushSwHarness() {
  const listeners = new Map<string, (event: unknown) => void>();
  const activeNotifications: MockNotification[] = [];
  const shownHistory: Array<{ title: string; options: Record<string, unknown> }> = [];
  const openedUrls: string[] = [];
  const focusedClients: string[] = [];

  const mockClients: Array<{ url: string; focus: () => Promise<void> }> = [];

  const registration = {
    scope: 'https://hint001uni.github.io/LittleCharlie/',
    getNotifications: vi.fn(async (filter?: { tag?: string }) => {
      return activeNotifications.filter((n) => !n.closed && (!filter?.tag || n.tag === filter.tag));
    }),
    showNotification: vi.fn(async (title: string, options: Record<string, unknown>) => {
      shownHistory.push({ title, options });
      const notif: MockNotification = {
        title,
        tag: String(options.tag ?? ''),
        body: options.body as string | undefined,
        renotify: options.renotify as boolean | undefined,
        data: options.data as { url?: string } | undefined,
        closed: false,
        close() {
          this.closed = true;
        }
      };
      activeNotifications.push(notif);
    })
  };

  const selfObj = {
    location: { origin: 'https://hint001uni.github.io' },
    registration,
    clients: {
      matchAll: vi.fn(async () => mockClients),
      openWindow: vi.fn(async (url: string) => {
        openedUrls.push(url);
      })
    },
    addEventListener: (name: string, fn: (event: unknown) => void) => {
      listeners.set(name, fn);
    }
  };

  const code = readFileSync(SW_PATH, 'utf8');
  vm.runInNewContext(code, { self: selfObj, URL, Promise });

  async function dispatchPush(payload: Record<string, unknown>) {
    const handler = listeners.get('push');
    if (!handler) throw new Error('push listener not registered');
    let pending: Promise<unknown> = Promise.resolve();
    handler({
      data: {
        json: () => payload,
        text: () => JSON.stringify(payload)
      },
      waitUntil: (p: Promise<unknown>) => {
        pending = p;
      }
    });
    await pending;
  }

  async function dispatchClick(url: string) {
    const handler = listeners.get('notificationclick');
    if (!handler) throw new Error('notificationclick listener not registered');
    let pending: Promise<unknown> = Promise.resolve();
    const closeSpy = vi.fn();
    handler({
      notification: {
        data: { url },
        close: closeSpy
      },
      waitUntil: (p: Promise<unknown>) => {
        pending = p;
      }
    });
    await pending;
    return { closeSpy };
  }

  return {
    activeNotifications,
    shownHistory,
    openedUrls,
    focusedClients,
    mockClients,
    dispatchPush,
    dispatchClick
  };
}

describe('public/push-sw.js behavioral notification tests', () => {
  it('closes opposite active timer tag on timer_start and shows notification with renotify: true', async () => {
    const h = loadPushSwHarness();

    await h.dispatchPush({
      title: 'Nursing (L) · since 12:00 am',
      body: 'Tap to open timer',
      tag: 'lc-active-feed',
      action: 'timer_start'
    });
    expect(h.activeNotifications.filter((n) => !n.closed).map((n) => n.tag)).toEqual(['lc-active-feed']);

    await h.dispatchPush({
      title: 'Sleeping · since 12:10 am',
      body: 'Tap to open timer',
      tag: 'lc-active-sleep',
      action: 'timer_start'
    });

    const openTags = h.activeNotifications.filter((n) => !n.closed).map((n) => n.tag);
    expect(openTags).toEqual(['lc-active-sleep']);
    expect(h.shownHistory[1].options.renotify).toBe(true);
  });

  it('always shows a visible notification on every received Web Push so iOS Safari never revokes subscription', async () => {
    const h = loadPushSwHarness();

    await h.dispatchPush({
      title: 'Sleeping · since 12:10 am',
      body: 'Tap to open timer',
      tag: 'lc-active-sleep',
      action: 'timer_start'
    });
    expect(h.shownHistory).toHaveLength(1);

    await h.dispatchPush({
      title: 'Sleep ended (5m)',
      body: 'Ended at 12:15 am',
      tag: 'lc-active-sleep',
      action: 'timer_end'
    });

    expect(h.activeNotifications.filter((n) => !n.closed)).toHaveLength(1);
    expect(h.shownHistory).toHaveLength(2);
  });

  it('replaces active timer notification with ended alert on non-silent timer_end (Save)', async () => {
    const h = loadPushSwHarness();

    await h.dispatchPush({
      title: 'Sleeping · since 12:10 am',
      body: 'Tap to open timer',
      tag: 'lc-active-sleep',
      action: 'timer_start'
    });

    await h.dispatchPush({
      title: 'Sleep ended (30m)',
      body: 'Ended at 12:40 am',
      tag: 'lc-active-sleep',
      action: 'timer_end',
      silent: false
    });

    const open = h.activeNotifications.filter((n) => !n.closed);
    expect(open).toHaveLength(1);
    expect(open[0].title).toBe('Sleep ended (30m)');
  });

  it('falls back to LittleCharlie when title is empty and blocks cross-origin click URLs', async () => {
    const h = loadPushSwHarness();

    await h.dispatchPush({ title: '', body: 'Reminder', tag: 'lc-nextNap' });
    expect(h.shownHistory[0].title).toBe('LittleCharlie');

    const { closeSpy } = await h.dispatchClick('https://evil.example/phish');
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(h.openedUrls).toEqual(['https://hint001uni.github.io/LittleCharlie/']);
  });
});
