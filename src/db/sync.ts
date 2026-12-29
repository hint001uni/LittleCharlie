import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { db } from './database';
import type { SyncQueueItem } from '@/types/models';

let cachedClient: SupabaseClient | null = null;
let flushInFlight: Promise<{ flushed: number; remaining: number; mode: 'local' | 'supabase'; error?: string }> | null = null;
const recentLocalWrites = new Map<string, number>();
const LOCAL_WRITE_IMMUNITY_MS = 15_000;

export function markLocalWrite(table: string, recordId: string, nowMs: number = Date.now()): void {
  recentLocalWrites.set(`${table}:${recordId}`, nowMs);
}

export function isRecentlyWrittenLocally(key: string, nowMs: number = Date.now()): boolean {
  const ts = recentLocalWrites.get(key);
  if (ts === undefined) return false;
  if (nowMs - ts < LOCAL_WRITE_IMMUNITY_MS) return true;
  recentLocalWrites.delete(key);
  return false;
}

/** Preserve device-local UI preferences (theme, predictionDisplay, pumpingEnabled) when applying remote settings. */
export function mergeRemoteSettingsPreservingLocal(
  existing: Record<string, unknown> | undefined,
  incoming: Record<string, unknown>
): Record<string, unknown> {
  if (!existing) return incoming;
  return {
    ...incoming,
    ...(existing.theme !== undefined ? { theme: existing.theme } : {}),
    ...(existing.predictionDisplay !== undefined ? { predictionDisplay: existing.predictionDisplay } : {}),
    ...(existing.pumpingEnabled !== undefined ? { pumpingEnabled: existing.pumpingEnabled } : {})
  };
}

export function isCloudConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  return Boolean(url && anonKey);
}

// Dynamic import keeps @supabase/supabase-js (~65 KB) out of the initial offline startup bundle
export async function getSupabaseClient(): Promise<SupabaseClient | null> {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !anonKey) return null;
  if (!cachedClient) {
    const { createClient } = await import('@supabase/supabase-js');
    cachedClient = createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true }
    });
  }
  return cachedClient;
}

export async function getCloudAuthState(): Promise<{ configured: boolean; signedIn: boolean; email?: string }> {
  if (!isCloudConfigured()) return { configured: false, signedIn: false };
  const client = await getSupabaseClient();
  if (!client) return { configured: false, signedIn: false };
  const { data } = await client.auth.getSession();
  return {
    configured: true,
    signedIn: Boolean(data.session),
    email: data.session?.user?.email
  };
}

export async function signInWithFamilyPassphrase(passphrase: string, overrideEmail?: string): Promise<{ ok: boolean; error?: string }> {
  const client = await getSupabaseClient();
  if (!client) return { ok: false, error: 'Supabase environment variables not configured.' };
  const email = overrideEmail?.trim() || (import.meta.env.VITE_FAMILY_EMAIL as string | undefined) || 'family@littlecharlie.local';
  const { error } = await client.auth.signInWithPassword({ email, password: passphrase });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function signOutFamily(): Promise<void> {
  const client = await getSupabaseClient();
  if (client) await client.auth.signOut();
}

export function compactSyncQueue(items: SyncQueueItem[]): SyncQueueItem[] {
  const map = new Map<string, SyncQueueItem>();
  for (const item of items) {
    map.set(`${item.table}:${item.recordId}`, item);
  }
  return Array.from(map.values());
}

export async function flushSyncQueue(householdId: string): Promise<{ flushed: number; remaining: number; mode: 'local' | 'supabase'; error?: string }> {
  if (flushInFlight) return flushInFlight;
  flushInFlight = doFlushSyncQueue(householdId);
  try {
    return await flushInFlight;
  } finally {
    flushInFlight = null;
  }
}

async function doFlushSyncQueue(householdId: string): Promise<{ flushed: number; remaining: number; mode: 'local' | 'supabase'; error?: string }> {
  const rawPending = await db.syncQueue.orderBy('id').toArray();
  const compacted = compactSyncQueue(rawPending);

  const client = await getSupabaseClient();
  if (!client) {
    return { flushed: 0, remaining: compacted.length, mode: 'local' };
  }

  const { data: sess } = await client.auth.getSession();
  if (!sess.session) {
    return { flushed: 0, remaining: compacted.length, mode: 'local' };
  }

  const BATCH_SIZE = 100;
  let flushed = 0;

  // Map each compacted key to all rawPending IDs so each succeeded batch is deleted immediately
  const idsByKey = new Map<string, number[]>();
  for (const r of rawPending) {
    if (typeof r.id !== 'number') continue;
    const key = `${r.table}:${r.recordId}`;
    const list = idsByKey.get(key) ?? [];
    list.push(r.id);
    idsByKey.set(key, list);
  }

  let lastError: string | undefined;
  for (let i = 0; i < compacted.length; i += BATCH_SIZE) {
    const batch = compacted.slice(i, i + BATCH_SIZE);
    // Use monotonic flush time for server sync cursor so offline/overnight queued records
    // are always newer than partner devices' last pull cursor.
    const syncedAt = new Date().toISOString();
    const rows = batch.map((item) => ({
      id: `${item.table}:${item.recordId}`,
      household_id: householdId,
      record_type: item.table,
      payload: item.payload ?? { id: item.recordId },
      deleted: item.operation === 'delete',
      updated_at: syncedAt
    }));

    const { error } = await client.from('sync_records').upsert(rows);
    if (error) {
      lastError = error.message;
      break;
    }

    const batchQueueIds: number[] = [];
    for (const item of batch) {
      const ids = idsByKey.get(`${item.table}:${item.recordId}`);
      if (ids) batchQueueIds.push(...ids);
    }
    if (batchQueueIds.length > 0) {
      await db.syncQueue.bulkDelete(batchQueueIds);
    }
    flushed += batch.length;
  }

  const remaining = await db.syncQueue.count();
  return { flushed, remaining, mode: 'supabase', ...(lastError ? { error: lastError } : {}) };
}

function getLastPullCursor(householdId: string): string | undefined {
  try {
    return localStorage.getItem(`lc_last_pull_${householdId}`) ?? undefined;
  } catch {
    return undefined;
  }
}

function setLastPullCursor(householdId: string, iso: string): void {
  try {
    localStorage.setItem(`lc_last_pull_${householdId}`, iso);
  } catch {
    // Ignore storage errors
  }
}

function isIncomingStale(existing: unknown, incomingUpdatedAt?: string): boolean {
  if (!existing || !incomingUpdatedAt) return false;
  const existingUpdatedAt = (existing as { updatedAt?: string })?.updatedAt;
  if (!existingUpdatedAt) return false;
  const exMs = Date.parse(existingUpdatedAt);
  const inMs = Date.parse(incomingUpdatedAt);
  return Number.isFinite(exMs) && Number.isFinite(inMs) && exMs > inMs;
}

export async function pullFromSupabase(householdId: string, sinceUtc?: string): Promise<number> {
  const client = await getSupabaseClient();
  if (!client) return 0;
  const { data: sess } = await client.auth.getSession();
  if (!sess.session) return 0;

  const cursor = sinceUtc ?? getLastPullCursor(householdId);
  const PAGE_SIZE = 1000;
  const allRows: Array<{
    record_type: string;
    payload?: { id?: string; updatedAt?: string };
    deleted?: boolean;
    updated_at?: string;
  }> = [];

  for (let offset = 0; offset < 50_000; offset += PAGE_SIZE) {
    let query = client
      .from('sync_records')
      .select('*')
      .eq('household_id', householdId)
      .order('updated_at', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (cursor) query = query.gte('updated_at', cursor);

    const { data, error } = await query;
    if (error || !data) return 0;
    allRows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }

  if (allRows.length === 0) return 0;

  let applied = 0;
  let maxUpdatedAt = cursor;
  const affectedTableNames = new Set(
    allRows.map((r) => r.record_type).filter((t) => Boolean(t) && t !== 'syncQueue')
  );
  const targetTables = db.tables.filter((t) => affectedTableNames.has(t.name));

  if (targetTables.length > 0) {
    await db.transaction('rw', [...targetTables, db.syncQueue], async () => {
      // Read pendingKeys inside the transaction so an in-flight pull never clobbers a concurrent local save
      const pendingKeys = new Set((await db.syncQueue.toArray()).map((q) => `${q.table}:${q.recordId}`));
      for (const row of allRows) {
        if (row.updated_at && (!maxUpdatedAt || row.updated_at > maxUpdatedAt)) {
          maxUpdatedAt = row.updated_at;
        }
        const table = targetTables.find((t) => t.name === row.record_type);
        if (!table) continue;
        const recordId = row.payload?.id;
        if (recordId) {
          const key = `${table.name}:${recordId}`;
          if (pendingKeys.has(key) || isRecentlyWrittenLocally(key)) continue;
        }
        if (row.deleted && recordId) {
          await table.delete(recordId);
          applied++;
        } else if (row.payload) {
          const existing = recordId ? await table.get(recordId) : undefined;
          if (isIncomingStale(existing, row.payload.updatedAt ?? row.updated_at)) continue;
          if (table.name === 'photos' && recordId) {
            const existingBlob = (existing as { blob?: Blob } | undefined)?.blob;
            await table.put(existingBlob ? { ...row.payload, blob: existingBlob } : row.payload);
          } else if (table.name === 'settings') {
            await table.put(
              mergeRemoteSettingsPreservingLocal(
                existing as Record<string, unknown> | undefined,
                row.payload as Record<string, unknown>
              )
            );
          } else {
            await table.put(row.payload);
          }
          applied++;
        }
      }
    });
  }

  if (maxUpdatedAt) {
    setLastPullCursor(householdId, maxUpdatedAt);
  }
  return applied;
}

export async function enqueueAllLocalForSync(): Promise<void> {
  const now = new Date().toISOString();
  const queueItems: SyncQueueItem[] = [];
  for (const table of db.tables) {
    if (table.name === 'syncQueue') continue;
    const rows = await table.toArray();
    for (const row of rows as Array<{ id?: string; blob?: Blob }>) {
      if (!row?.id) continue;
      const payload = table.name === 'photos' ? { ...row, blob: undefined } : row;
      queueItems.push({
        table: table.name,
        recordId: row.id,
        operation: 'upsert',
        payload,
        createdAtUtc: now
      });
    }
  }
  if (queueItems.length > 0) {
    await db.syncQueue.bulkAdd(queueItems);
  }
}

export async function wipeHouseholdCloud(householdId: string): Promise<{ ok: boolean; error?: string }> {
  // Marks every cloud record deleted (rather than removing rows) so the partner phone
  // applies the deletes through Realtime or its next pull instead of keeping stale copies.
  const client = await getSupabaseClient();
  if (!client) return { ok: true };
  const { data: sess } = await client.auth.getSession();
  if (!sess.session) return { ok: true };
  const { error } = await client
    .from('sync_records')
    .update({ deleted: true, updated_at: new Date().toISOString() })
    .eq('household_id', householdId)
    .eq('deleted', false);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function subscribeToHouseholdRealtime(householdId: string, onRemoteUpdate: () => void): Promise<() => void> {
  const client = await getSupabaseClient();
  if (!client) return () => {};

  const channel: RealtimeChannel = client
    .channel(`hh-${householdId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'sync_records', filter: `household_id=eq.${householdId}` },
      async (change) => {
        const row = change.new as {
          record_type?: string;
          payload?: { id?: string; updatedAt?: string };
          deleted?: boolean;
          updated_at?: string;
        } | null;
        if (!row?.record_type || !row.payload) return;
        const table = db.tables.find((t) => t.name === row.record_type);
        if (!table || table.name === 'syncQueue') return;
        const recordId = row.payload.id;
        if (recordId && isRecentlyWrittenLocally(`${table.name}:${recordId}`)) return;

        let changed = false;
        await db.transaction('rw', [table, db.syncQueue], async () => {
          if (recordId) {
            const pending = await db.syncQueue
              .where('table')
              .equals(table.name)
              .filter((q) => q.recordId === recordId)
              .count();
            if (pending > 0 || isRecentlyWrittenLocally(`${table.name}:${recordId}`)) return;
          }
          if (row.deleted && recordId) {
            await table.delete(recordId);
            changed = true;
          } else if (row.payload) {
            const existing = recordId ? await table.get(recordId) : undefined;
            if (isIncomingStale(existing, row.payload.updatedAt ?? row.updated_at)) return;
            if (table.name === 'photos' && recordId) {
              const existingBlob = (existing as { blob?: Blob } | undefined)?.blob;
              await table.put(existingBlob ? { ...row.payload, blob: existingBlob } : row.payload);
            } else if (table.name === 'settings') {
              await table.put(
                mergeRemoteSettingsPreservingLocal(
                  existing as Record<string, unknown> | undefined,
                  row.payload as Record<string, unknown>
                )
              );
            } else {
              await table.put(row.payload);
            }
            changed = true;
          }
        });
        // Never advance lc_last_pull cursor from Realtime: only pullFromSupabase advances it
        // so records written while offline are never skipped.
        if (changed) {
          onRemoteUpdate();
        }
      }
    )
    .subscribe();

  return () => {
    client.removeChannel(channel);
  };
}
