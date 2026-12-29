import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db, importAllDataJson } from '@/db/database';

describe('importAllDataJson validation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects malformed JSON and missing children array without touching DB', async () => {
    const txSpy = vi.spyOn(db, 'transaction');
    await expect(importAllDataJson('not-json')).rejects.toThrow();
    await expect(importAllDataJson('{}')).rejects.toThrow(/missing children array/i);
    await expect(importAllDataJson(JSON.stringify({ version: 99, children: [] }))).rejects.toThrow(/Unsupported backup version/i);
    await expect(importAllDataJson(JSON.stringify({ version: 1, children: [{ name: 'No ID' }] }))).rejects.toThrow(/Missing record id/i);
    expect(txSpy).not.toHaveBeenCalled();
  });

  it('sanitizes prototype keys and strips unsafe photo dataUrl schemes before bulkPut', async () => {
    const captured: Record<string, unknown[]> = {};
    vi.spyOn(db, 'transaction').mockImplementation((async (...args: unknown[]) => {
      const fn = args[args.length - 1] as () => Promise<void>;
      await fn();
    }) as unknown as typeof db.transaction);

    vi.spyOn(db.syncQueue, 'clear').mockResolvedValue(undefined);
    for (const table of db.tables) {
      vi.spyOn(table, 'clear').mockResolvedValue(undefined);
      if (table.name === 'syncQueue') continue;
      vi.spyOn(table, 'bulkPut').mockImplementation((async (rows: unknown[]) => {
        captured[table.name] = rows;
        return '' as never;
      }) as never);
    }

    const payload = JSON.stringify({
      version: 1,
      children: [{ id: 'c1', name: 'Charlie', __proto__: { polluted: true } }],
      photos: [
        { id: 'p-bad', dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
        { id: 'p-ok', dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' }
      ]
    });

    await importAllDataJson(payload);

    expect(captured.children).toHaveLength(1);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    const photos = captured.photos as Array<{ id: string; dataUrl?: string }>;
    expect(photos.find((p) => p.id === 'p-bad')?.dataUrl).toBeUndefined();
    expect(photos.find((p) => p.id === 'p-ok')?.dataUrl).toBe('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
  });
});
