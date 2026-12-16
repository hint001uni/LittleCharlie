import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { db } from './database';
import type { SyncQueueItem } from '@/types/models';

let cachedClient: SupabaseClient | null = null;
let flushInFlight: Promise<{ flushed: number; remaining: number; mode: 'local' | 'supabase' }> | null = null;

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

export async function flushSyncQueue(householdId: string): Promise<{ flushed: number; remaining: number; mode: 'local' | 'supabase' }> {
  if (flushInFlight) return flushInFlight;
  flushInFlight = doFlushSyncQueue(householdId);
  try {
    return await flushInFlight;
  } finally {
    flushInFlight = null;
  }
}

async function doFlushSyncQueue(householdId: string): Promise<{ flushed: number; remaining: number; mode: 'local' | 'supabase' }> {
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

  for (let i = 0; i < compacted.length; i += BATCH_SIZE) {
    const batch = compacted.slice(i, i + BATCH_SIZE);
    const rows = batch.map((item) => ({
      id: `${item.table}:${item.recordId}`,
      household_id: householdId,
      record_type: item.table,
      payload: item.payload ?? { id: item.recordId },
      deleted: item.operation === 'delete',
      updated_at: item.createdAtUtc
    }));

    const { error } = await client.from('sync_records').upsert(rows);
    if (error) break;
    flushed += batch.length;
  }

  if (flushed === compacted.length && rawPending.length > 0) {
    const flushedIds = rawPending.map((r) => r.id).filter((id): id is number => typeof id === 'number');
    if (flushedIds.length > 0) {
      await db.syncQueue.bulkDelete(flushedIds);
    }
  }

  const remaining = await db.syncQueue.count();
  return { flushed, remaining, mode: 'supabase' };
}

export async function pullFromSupabase(householdId: string, sinceUtc?: string): Promise<number> {
  const client = await getSupabaseClient();
  if (!client) return 0;
  const { data: sess } = await client.auth.getSession();
  if (!sess.session) return 0;

  let query = client.from('sync_records').select('*').eq('household_id', householdId);
  if (sinceUtc) query = query.gt('updated_at', sinceUtc);

  const { data, error } = await query;
  if (error || !data) return 0;

  let applied = 0;
  const pendingKeys = new Set((await db.syncQueue.toArray()).map((q) => `${q.table}:${q.recordId}`));
  await db.transaction('rw', db.tables, async () => {
    for (const row of data) {
      const table = db.tables.find((t) => t.name === row.record_type);
      if (!table || table.name === 'syncQueue') continue;
      if (row.payload?.id && pendingKeys.has(`${table.name}:${row.payload.id}`)) continue;
      if (row.deleted && row.payload?.id) {
        await table.delete(row.payload.id);
      } else if (row.payload) {
        if (table.name === 'photos' && row.payload.id) {
          const existing = (await table.get(row.payload.id)) as { blob?: Blob } | undefined;
          await table.put(existing?.blob ? { ...row.payload, blob: existing.blob } : row.payload);
        } else {
          await table.put(row.payload);
        }
      }
      applied++;
    }
  });
  return applied;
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
        const row = change.new as { record_type?: string; payload?: { id?: string }; deleted?: boolean } | null;
        if (!row?.record_type || !row.payload) return;
        const table = db.tables.find((t) => t.name === row.record_type);
        if (!table || table.name === 'syncQueue') return;
        if (row.deleted && row.payload.id) {
          await table.delete(row.payload.id);
        } else if (table.name === 'photos' && row.payload.id) {
          const existing = (await table.get(row.payload.id)) as { blob?: Blob } | undefined;
          await table.put(existing?.blob ? { ...row.payload, blob: existing.blob } : row.payload);
        } else {
          await table.put(row.payload);
        }
        onRemoteUpdate();
      }
    )
    .subscribe();

  return () => {
    client.removeChannel(channel);
  };
}
