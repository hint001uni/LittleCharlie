import { useState } from 'react';
import { ExternalLink, Pencil, Plus, Sparkles, Store, Tag, TrendingDown } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { cleanProductUrl, findDuplicateTrackedItem, parseProductFromUrl } from '@/domain/shopUrl';
import { getLocalMonthKey } from '@/domain/time';
import type { ShopCategory } from '@/types/models';

const AU_STORE_SEARCHES = [
  { name: 'Google Shopping AU', buildUrl: (q: string) => `https://www.google.com.au/search?tbm=shop&q=${encodeURIComponent(q)}` },
  { name: 'PriceHipster AU', buildUrl: (q: string) => `https://www.pricehipster.com/search?q=${encodeURIComponent(q)}` },
  { name: 'Chemist Warehouse', buildUrl: (q: string) => `https://www.chemistwarehouse.com.au/search?searchtext=${encodeURIComponent(q)}` },
  { name: 'Woolworths', buildUrl: (q: string) => `https://www.woolworths.com.au/shop/search/products?searchTerm=${encodeURIComponent(q)}` },
  { name: 'Coles', buildUrl: (q: string) => `https://www.coles.com.au/search/products?q=${encodeURIComponent(q)}` },
  { name: 'Big W', buildUrl: (q: string) => `https://www.bigw.com.au/search?text=${encodeURIComponent(q)}` },
  { name: 'Amazon AU', buildUrl: (q: string) => `https://www.amazon.com.au/s?k=${encodeURIComponent(q)}` },
  { name: 'Baby Bunting', buildUrl: (q: string) => `https://www.babybunting.com.au/search?q=${encodeURIComponent(q)}` }
];

export function ShopTab() {
  const { shopItems, expenses, addShopItem, updateShopItem, updateShopItemPrice, addStoreListing, mergeShopItemListing, deleteShopItem, showToast } = useApp();
  const [selectedMonth, setSelectedMonth] = useState(getLocalMonthKey());
  const [showAdd, setShowAdd] = useState(false);
  const [addingStoreForId, setAddingStoreForId] = useState<string | null>(null);
  const [searchingItemId, setSearchingItemId] = useState<string | null>(null);
  const [editingPrice, setEditingPrice] = useState<{ itemId: string; listingId?: string; val: string } | null>(null);
  const [editingItem, setEditingItem] = useState<{ id: string; name: string; desired: string; category: ShopCategory; packUnits: string } | null>(null);
  const [newStoreName, setNewStoreName] = useState('');
  const [newStorePrice, setNewStorePrice] = useState('');
  const [newStoreUrl, setNewStoreUrl] = useState('');
  const [detectingStore, setDetectingStore] = useState(false);
  const [packUnits, setPackUnits] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [detecting, setDetecting] = useState(false);
  const [showMoreFields, setShowMoreFields] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ShopCategory>('nappies');
  const [store, setStore] = useState('Chemist Warehouse');
  const [url, setUrl] = useState('');
  const [baseline, setBaseline] = useState('');
  const [current, setCurrent] = useState('');

  const deals = shopItems.filter((i) => i.baselinePriceAud > 0 && i.currentPriceAud <= i.baselinePriceAud);
  const availableMonths = Array.from(new Set([getLocalMonthKey(), ...expenses.map((e) => e.date.slice(0, 7))])).sort().reverse();
  const monthExpenses = expenses.filter((e) => e.date.startsWith(selectedMonth));
  const totalMonthAud = monthExpenses.reduce((sum, e) => sum + e.totalAud, 0);

  const byCategory = monthExpenses.reduce<Record<string, number>>((acc, e) => {
    acc[e.category] = (acc[e.category] ?? 0) + e.totalAud;
    return acc;
  }, {});

  const duplicateMatch = name.trim() || url.trim()
    ? findDuplicateTrackedItem(name, cleanProductUrl(url), shopItems)
    : null;

  async function handleAutoDetectUrl(rawUrl: string) {
    if (!rawUrl.trim()) return;
    setDetecting(true);
    const parsed = parseProductFromUrl(rawUrl);
    setUrl(parsed.cleanUrl);
    if (parsed.store) setStore(parsed.store);
    if (parsed.guessedName && !name.trim()) setName(parsed.guessedName);

    // Best-effort Supabase Edge Function metadata fetch (falls back cleanly if blocked or local)
    const supaUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    const supaKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
    if (supaUrl && supaKey) {
      try {
        const res = await fetch(`${supaUrl.replace(/\/$/, '')}/functions/v1/inspect-product`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: supaKey,
            Authorization: `Bearer ${supaKey}`
          },
          body: JSON.stringify({ url: parsed.cleanUrl })
        });
        if (res.ok) {
          const data = (await res.json()) as { blocked?: boolean; title?: string; imageUrl?: string; priceAud?: number };
          if (!data.blocked) {
            if (data.title) setName(data.title);
            if (data.imageUrl) setImageUrl(data.imageUrl);
            if (data.priceAud) {
              setCurrent(data.priceAud.toFixed(2));
            }
            showToast('Detected product details from URL');
            setDetecting(false);
            return;
          }
        }
      } catch {
        // Fallback to local URL parser already applied above
      }
    }
    showToast(`Cleaned link & detected ${parsed.store || 'store'}`);
    setDetecting(false);
  }

  async function handleAutoDetectStoreUrl(rawUrl: string) {
    if (!rawUrl.trim()) return;
    setDetectingStore(true);
    const parsed = parseProductFromUrl(rawUrl);
    setNewStoreUrl(parsed.cleanUrl);
    if (parsed.store) setNewStoreName(parsed.store);

    const supaUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    const supaKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
    if (supaUrl && supaKey) {
      try {
        const res = await fetch(`${supaUrl.replace(/\/$/, '')}/functions/v1/inspect-product`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: supaKey,
            Authorization: `Bearer ${supaKey}`
          },
          body: JSON.stringify({ url: parsed.cleanUrl })
        });
        if (res.ok) {
          const data = (await res.json()) as { blocked?: boolean; priceAud?: number };
          if (!data.blocked && data.priceAud) {
            setNewStorePrice(data.priceAud.toFixed(2));
            showToast(`Detected ${parsed.store || 'store'} ($${data.priceAud.toFixed(2)})`);
            setDetectingStore(false);
            return;
          }
        }
      } catch {
        // Fallback to local URL parser already applied above
      }
    }
    showToast(`Detected ${parsed.store || 'store'} link`);
    setDetectingStore(false);
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const cleaned = cleanProductUrl(url);
    await addShopItem({
      name: name.trim(),
      category,
      store: store.trim() || 'Chemist Warehouse',
      productUrl: cleaned || undefined,
      imageUrl: imageUrl.trim() || undefined,
      packUnits: Number(packUnits) > 0 ? Number(packUnits) : undefined,
      listings: [
        {
          id: `ls-${Date.now()}`,
          store: store.trim() || 'Chemist Warehouse',
          productUrl: cleaned || undefined,
          currentPriceAud: Number(current) || Number(baseline) || 0,
          lastCheckedUtc: new Date().toISOString()
        }
      ],
      baselinePriceAud: Number(baseline) || 0,
      currentPriceAud: Number(current) || Number(baseline) || 0,
      stockCount: 0,
      lowStockThreshold: 0
    });
    setName('');
    setUrl('');
    setCurrent('');
    setBaseline('');
    setImageUrl('');
    setPackUnits('');
    setShowAdd(false);
  }

  return (
    <div className="space-y-3.5 text-[13px]">
      {/* Price Drop Alert Banner */}
      {deals.length > 0 && (
        <div
          className="rounded-2xl p-3 flex items-start gap-2.5"
          style={{ backgroundColor: 'var(--shop-bg)', border: '1px solid var(--shop)' }}
        >
          <TrendingDown className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--shop)' }} aria-hidden="true" />
          <div>
            <div className="font-semibold" style={{ color: 'var(--shop)' }}>
              {deals.length} {deals.length === 1 ? 'Item' : 'Items'} At or Below Desired Price
            </div>
            <div className="mt-0.5">
              {deals[0].name} is <strong>${deals[0].currentPriceAud.toFixed(2)}</strong> at {deals[0].store} (desired ${deals[0].baselinePriceAud.toFixed(2)}).
            </div>
          </div>
        </div>
      )}

      {/* Monthly Baby Expenses Summary */}
      <div className="surface-card rounded-2xl p-3.5 space-y-2 tabular">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span style={{ color: 'var(--muted)' }}>Monthly Spend</span>
              <select
                aria-label="Select expense month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-2 py-1 rounded-lg surface-subtle tabular min-h-[40px]"
              >
                {availableMonths.slice(0, 60).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div className="text-xl font-bold mt-1">${totalMonthAud.toFixed(2)} AUD</div>
          </div>
          <button
            type="button"
            onClick={() => setShowAdd((s) => !s)}
            className="btn-press px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1 min-h-[44px]"
            style={{ backgroundColor: 'var(--shop)', color: '#111318' }}
          >
            <Plus className="w-4 h-4" aria-hidden="true" /> Track Item
          </button>
        </div>
        {Object.keys(byCategory).length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {Object.entries(byCategory).map(([cat, amt]) => (
              <span key={cat} className="px-2.5 py-1 rounded-lg surface-subtle capitalize">
                {cat}: ${amt.toFixed(2)}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Add Tracked Item Form */}
      {showAdd && (
        <form onSubmit={handleAdd} className="surface-card rounded-2xl p-3.5 space-y-2.5">
          <div className="text-[14px] font-semibold">Add Tracked Item</div>
          <div className="flex gap-1.5">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData('text');
                if (pasted && /^https?:\/\//i.test(pasted.trim())) {
                  void handleAutoDetectUrl(pasted.trim());
                }
              }}
              placeholder="Paste AU product URL to auto-detect..."
              className="flex-1 px-3 py-2.5 rounded-xl surface-subtle text-[14px] min-h-[44px]"
            />
            <button
              type="button"
              disabled={detecting || !url.trim()}
              onClick={() => void handleAutoDetectUrl(url)}
              className="btn-press px-3 py-2 rounded-xl font-semibold inline-flex items-center gap-1 min-h-[44px] disabled:opacity-50"
              style={{ backgroundColor: 'var(--shop-bg)', color: 'var(--shop)' }}
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>{detecting ? '...' : 'Detect'}</span>
            </button>
          </div>

          {duplicateMatch && (
            <div className="rounded-xl p-2.5 space-y-2" style={{ backgroundColor: 'var(--warn-bg)', border: '1px solid var(--warn)' }}>
              <div>
                Matches existing item <strong>{duplicateMatch.name}</strong>. Merge this store into it instead of creating a duplicate?
              </div>
              <button
                type="button"
                onClick={async () => {
                  await mergeShopItemListing(duplicateMatch.id, store || 'Store', Number(current) || Number(baseline) || 0, cleanProductUrl(url) || undefined, imageUrl || undefined);
                  setName('');
                  setUrl('');
                  setImageUrl('');
                  setShowAdd(false);
                }}
                className="btn-press w-full py-2 rounded-xl font-semibold min-h-[40px]"
                style={{ backgroundColor: 'var(--cta-save-bg)', color: 'var(--cta-save-fg)' }}
              >
                Merge into {duplicateMatch.name}
              </button>
            </div>
          )}

          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Item name (e.g. Huggies Size 3 108pk)"
            className="w-full px-3 py-2.5 rounded-xl surface-subtle text-[14px] min-h-[44px]"
          />
          <div className="grid grid-cols-2 gap-2 tabular">
            <label className="space-y-1">
              <span style={{ color: 'var(--muted)' }}>Current Price ($)</span>
              <input type="number" step="0.01" placeholder="Auto or enter" value={current} onChange={(e) => setCurrent(e.target.value)} className="w-full px-3 py-2 rounded-xl surface-subtle min-h-[44px]" />
            </label>
            <label className="space-y-1">
              <span style={{ color: 'var(--muted)' }}>Desired Price ($)</span>
              <input type="number" step="0.01" placeholder="Alert target" value={baseline} onChange={(e) => setBaseline(e.target.value)} className="w-full px-3 py-2 rounded-xl surface-subtle min-h-[44px]" />
            </label>
          </div>

          <button
            type="button"
            onClick={() => setShowMoreFields((v) => !v)}
            className="text-[13px] font-medium py-1"
            style={{ color: 'var(--shop)' }}
          >
            {showMoreFields ? 'Hide extra options' : '+ More options (category, store, pack size)'}
          </button>

          {showMoreFields && (
            <div className="space-y-2.5 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ShopCategory)}
                  className="px-3 py-2.5 rounded-xl surface-subtle text-[14px] min-h-[44px]"
                >
                  <option value="nappies">Nappies</option>
                  <option value="formula">Formula</option>
                  <option value="wipes">Wipes</option>
                  <option value="meds">Meds</option>
                  <option value="gear">Gear</option>
                  <option value="other">Other</option>
                </select>
                <input
                  value={store}
                  onChange={(e) => setStore(e.target.value)}
                  placeholder="Retailer (e.g. Woolworths)"
                  className="px-3 py-2.5 rounded-xl surface-subtle text-[14px] min-h-[44px]"
                />
              </div>
              <label className="block space-y-1 tabular">
                <span style={{ color: 'var(--muted)' }}>Pack Units (optional, for per-unit cost)</span>
                <input type="number" value={packUnits} onChange={(e) => setPackUnits(e.target.value)} placeholder="e.g. 108" className="w-full px-2.5 py-2 rounded-xl surface-subtle min-h-[44px]" />
              </label>
            </div>
          )}
          <div className="flex gap-2">
            <button type="submit" className="btn-press flex-1 py-2.5 rounded-xl font-semibold min-h-[44px]" style={{ backgroundColor: 'var(--shop)', color: '#111318' }}>
              Save Item
            </button>
            <button type="button" onClick={() => setShowAdd(false)} className="btn-press px-4 py-2.5 rounded-xl surface-subtle min-h-[44px]">
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Tracked Items List */}
      <div className="space-y-2.5">
        {shopItems.map((item) => {
          const isDeal = item.baselinePriceAud > 0 && item.currentPriceAud <= item.baselinePriceAud;
          const sortedListings = [...(item.listings ?? [{ id: 'primary', store: item.store, productUrl: item.productUrl, currentPriceAud: item.currentPriceAud }])]
            .sort((a, b) => a.currentPriceAud - b.currentPriceAud);
          const perUnit = item.packUnits && item.packUnits > 0 ? item.currentPriceAud / item.packUnits : null;

          return (
            <div key={item.id} className="surface-card rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[14px]">{item.name}</div>
                  <div style={{ color: 'var(--muted)' }}>
                    Best: {item.store}
                    {item.baselinePriceAud > 0 ? ` · Desired $${item.baselinePriceAud.toFixed(2)}` : ''}
                    {perUnit !== null ? ` · $${perUnit.toFixed(2)}/unit` : ''}
                  </div>
                </div>
                <div className="text-right tabular shrink-0">
                  <div className="text-[15px] font-bold" style={{ color: isDeal ? 'var(--nappy)' : 'var(--text)' }}>
                    ${item.currentPriceAud.toFixed(2)}
                  </div>
                  {item.baselinePriceAud > 0 && (
                    <div className="font-medium flex items-center justify-end gap-1" style={{ color: isDeal ? 'var(--nappy)' : 'var(--muted)' }}>
                      {isDeal && <Tag className="w-3.5 h-3.5" aria-hidden="true" />}
                      <span>{isDeal ? 'Desired price!' : 'Above desired'}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Multi-Store Comparison List */}
              <div className="space-y-1.5 pt-1">
                {sortedListings.map((ls, idx) => (
                  <div key={ls.id} className="surface-subtle rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 tabular">
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span className="font-medium truncate">{ls.store}</span>
                      {idx === 0 && sortedListings.length > 1 && (
                        <span className="px-1.5 py-0.5 rounded text-xs font-semibold" style={{ backgroundColor: 'var(--nappy-bg)', color: 'var(--nappy)' }}>
                          Cheapest
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-semibold">${ls.currentPriceAud.toFixed(2)}</span>
                      {ls.productUrl && (
                        <a
                          href={cleanProductUrl(ls.productUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1.5 rounded-lg surface-card font-semibold inline-flex items-center gap-1 min-h-[36px]"
                          style={{ color: 'var(--shop)' }}
                        >
                          Buy <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                      {editingPrice && editingPrice.itemId === item.id && editingPrice.listingId === (item.listings ? ls.id : undefined) ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const num = Number(editingPrice.val.trim());
                            if (Number.isFinite(num) && num > 0) {
                              updateShopItemPrice(item.id, num, editingPrice.listingId);
                            }
                            setEditingPrice(null);
                          }}
                          className="flex items-center gap-1"
                        >
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            inputMode="decimal"
                            value={editingPrice.val}
                            onChange={(e) => setEditingPrice({ ...editingPrice, val: e.target.value })}
                            className="w-16 px-2 py-1 rounded-lg surface-card tabular text-[12px] min-h-[36px]"
                            autoFocus
                          />
                          <button type="submit" className="px-2 py-1 rounded-lg font-semibold min-h-[36px]" style={{ backgroundColor: 'var(--shop-bg)', color: 'var(--shop)' }}>
                            OK
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingPrice({
                              itemId: item.id,
                              listingId: item.listings ? ls.id : undefined,
                              val: ls.currentPriceAud.toFixed(2)
                            })
                          }
                          className="px-2 py-1 rounded-lg surface-card min-h-[36px]"
                          style={{ color: 'var(--muted)' }}
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Quick AU Store Search Links */}
              {searchingItemId === item.id && (
                <div className="surface-subtle rounded-xl p-2.5 space-y-2">
                  <div style={{ color: 'var(--muted)' }}>Open pre-filled AU retailer search:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {AU_STORE_SEARCHES.map((s) => (
                      <a
                        key={s.name}
                        href={s.buildUrl(item.name)}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1.5 rounded-lg surface-card font-medium inline-flex items-center gap-1 min-h-[40px]"
                        style={{ color: 'var(--shop)' }}
                      >
                        <span>{s.name}</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Add Another Store Form (paste URL to auto-detect store & price) */}
              {addingStoreForId === item.id && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newStoreName.trim() || !newStorePrice) return;
                    await addStoreListing(item.id, newStoreName, Number(newStorePrice), cleanProductUrl(newStoreUrl) || undefined);
                    setNewStoreName('');
                    setNewStorePrice('');
                    setNewStoreUrl('');
                    setAddingStoreForId(null);
                  }}
                  className="surface-subtle rounded-xl p-2.5 space-y-2"
                >
                  <div className="flex gap-1.5">
                    <input
                      value={newStoreUrl}
                      onChange={(e) => setNewStoreUrl(e.target.value)}
                      onPaste={(e) => {
                        const pasted = e.clipboardData.getData('text');
                        if (pasted && /^https?:\/\//i.test(pasted.trim())) {
                          void handleAutoDetectStoreUrl(pasted.trim());
                        }
                      }}
                      placeholder="Paste competing store URL to auto-detect..."
                      className="flex-1 min-w-0 px-2.5 py-2 rounded-lg surface-card min-h-[44px]"
                    />
                    <button
                      type="button"
                      disabled={detectingStore || !newStoreUrl.trim()}
                      onClick={() => void handleAutoDetectStoreUrl(newStoreUrl)}
                      className="btn-press px-2.5 py-2 rounded-lg font-semibold inline-flex items-center gap-1 min-h-[44px] disabled:opacity-50 shrink-0"
                      style={{ backgroundColor: 'var(--shop-bg)', color: 'var(--shop)' }}
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{detectingStore ? '...' : 'Detect'}</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input value={newStoreName} onChange={(e) => setNewStoreName(e.target.value)} placeholder="Store name" className="px-2.5 py-2 rounded-lg surface-card min-h-[44px]" />
                    <input type="number" step="0.01" required value={newStorePrice} onChange={(e) => setNewStorePrice(e.target.value)} placeholder="Price ($)" className="px-2.5 py-2 rounded-lg surface-card tabular min-h-[44px]" />
                  </div>
                  <div className="flex gap-2">
                    <button type="submit" className="btn-press flex-1 py-2 rounded-lg font-semibold min-h-[44px]" style={{ backgroundColor: 'var(--shop)', color: '#111318' }}>Save Store</button>
                    <button type="button" onClick={() => setAddingStoreForId(null)} className="btn-press px-3 py-2 rounded-lg surface-card min-h-[44px]">Cancel</button>
                  </div>
                </form>
              )}

              {/* Edit Tracked Item Form */}
              {editingItem && editingItem.id === item.id && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!editingItem.name.trim()) return;
                    await updateShopItem(item.id, {
                      name: editingItem.name.trim(),
                      category: editingItem.category,
                      baselinePriceAud: Number(editingItem.desired) || 0,
                      packUnits: Number(editingItem.packUnits) > 0 ? Number(editingItem.packUnits) : undefined
                    });
                    setEditingItem(null);
                  }}
                  className="surface-subtle rounded-xl p-2.5 space-y-2"
                >
                  <input
                    required
                    value={editingItem.name}
                    onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                    placeholder="Item name"
                    className="w-full px-2.5 py-2 rounded-lg surface-card min-h-[44px]"
                  />
                  <div className="grid grid-cols-3 gap-2 tabular">
                    <input
                      type="number"
                      step="0.01"
                      value={editingItem.desired}
                      onChange={(e) => setEditingItem({ ...editingItem, desired: e.target.value })}
                      placeholder="Desired ($)"
                      aria-label="Desired price"
                      className="min-w-0 px-2.5 py-2 rounded-lg surface-card min-h-[44px]"
                    />
                    <select
                      value={editingItem.category}
                      onChange={(e) => setEditingItem({ ...editingItem, category: e.target.value as ShopCategory })}
                      aria-label="Item category"
                      className="min-w-0 px-2 py-2 rounded-lg surface-card min-h-[44px]"
                    >
                      <option value="nappies">Nappies</option>
                      <option value="formula">Formula</option>
                      <option value="wipes">Wipes</option>
                      <option value="meds">Meds</option>
                      <option value="gear">Gear</option>
                      <option value="other">Other</option>
                    </select>
                    <input
                      type="number"
                      value={editingItem.packUnits}
                      onChange={(e) => setEditingItem({ ...editingItem, packUnits: e.target.value })}
                      placeholder="Pack"
                      aria-label="Pack units"
                      className="min-w-0 px-2.5 py-2 rounded-lg surface-card min-h-[44px]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button type="submit" className="btn-press flex-1 py-2 rounded-lg font-semibold min-h-[44px]" style={{ backgroundColor: 'var(--shop)', color: '#111318' }}>Save</button>
                    <button type="button" onClick={() => setEditingItem(null)} className="btn-press px-3 py-2 rounded-lg surface-card min-h-[44px]">Cancel</button>
                  </div>
                </form>
              )}

              <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                <a
                  href={`https://www.google.com.au/search?tbm=shop&q=${encodeURIComponent(item.name)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-press px-2.5 py-2 rounded-xl font-semibold inline-flex items-center gap-1 min-h-[44px]"
                  style={{ backgroundColor: 'var(--shop-bg)', color: 'var(--shop)' }}
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /> Compare AU
                </a>
                <button
                  type="button"
                  onClick={() => setSearchingItemId((cur) => (cur === item.id ? null : item.id))}
                  className="btn-press px-2.5 py-2 rounded-xl surface-subtle font-medium inline-flex items-center gap-1 min-h-[44px]"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /> Stores
                </button>
                <button
                  type="button"
                  onClick={() => setAddingStoreForId((cur) => (cur === item.id ? null : item.id))}
                  className="btn-press px-2.5 py-2 rounded-xl surface-subtle font-medium inline-flex items-center gap-1 min-h-[44px]"
                >
                  <Store className="w-3.5 h-3.5" aria-hidden="true" /> + Store
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditingItem((cur) =>
                      cur?.id === item.id
                        ? null
                        : {
                            id: item.id,
                            name: item.name,
                            desired: item.baselinePriceAud > 0 ? item.baselinePriceAud.toFixed(2) : '',
                            category: item.category,
                            packUnits: item.packUnits ? String(item.packUnits) : ''
                          }
                    )
                  }
                  className="btn-press px-2.5 py-2 rounded-xl surface-subtle font-medium inline-flex items-center gap-1 min-h-[44px]"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => deleteShopItem(item.id)}
                  className="btn-press px-2.5 py-2 rounded-xl surface-subtle min-h-[44px]"
                  style={{ color: 'var(--muted)' }}
                >
                  Del
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
