import { useState } from 'react';
import { AlertTriangle, ExternalLink, Link2, Minus, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useApp } from '@/app/AppContext';
import { cleanProductUrl, parseProductFromUrl } from '@/domain/shopUrl';
import type { ShopCategory, StoreListing } from '@/types/models';

const AU_STORE_SEARCHES = [
  { name: 'Amazon AU', buildUrl: (q: string) => `https://www.amazon.com.au/s?k=${encodeURIComponent(q)}` },
  { name: 'Chemist Warehouse', buildUrl: (q: string) => `https://www.chemistwarehouse.com.au/search?search=${encodeURIComponent(q)}` },
  { name: 'Woolworths', buildUrl: (q: string) => `https://www.woolworths.com.au/shop/search/products?searchTerm=${encodeURIComponent(q)}` },
  { name: 'Coles', buildUrl: (q: string) => `https://www.coles.com.au/search/products?q=${encodeURIComponent(q)}` },
  { name: 'Big W', buildUrl: (q: string) => `https://www.bigw.com.au/search?text=${encodeURIComponent(q)}` },
  { name: 'Baby Bunting', buildUrl: (q: string) => `https://www.babybunting.com.au/search?q=${encodeURIComponent(q)}` },
  { name: 'Google Shopping AU', buildUrl: (q: string) => `https://www.google.com.au/search?udm=28&q=${encodeURIComponent(q)}` },
  { name: 'PriceHipster AU', buildUrl: (q: string) => `https://pricehipster.com/?q=${encodeURIComponent(q)}` }
];

interface DraftLink {
  id: string;
  label: string;
  url: string;
}

const CATEGORY_LABELS: Record<ShopCategory, string> = {
  nappies: 'Nappies',
  formula: 'Formula',
  wipes: 'Wipes',
  meds: 'Meds',
  gear: 'Gear',
  other: 'Other'
};

function labelFromUrl(rawUrl: string): string {
  const parsed = parseProductFromUrl(rawUrl);
  if (parsed.store) return parsed.store;
  try {
    return new URL(parsed.cleanUrl).hostname.replace(/^www\./, '');
  } catch {
    return 'Link';
  }
}

export function ShopTab() {
  const { shopItems, addShopItem, updateShopItem, deleteShopItem } = useApp();

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ShopCategory>('nappies');
  const [stockCount, setStockCount] = useState('1');
  const [lowStockThreshold, setLowStockThreshold] = useState('1');
  const [draftLinks, setDraftLinks] = useState<DraftLink[]>([{ id: 'dl-1', label: '', url: '' }]);

  const [addingLinkForId, setAddingLinkForId] = useState<string | null>(null);
  const [searchingItemId, setSearchingItemId] = useState<string | null>(null);
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');

  const [editingItem, setEditingItem] = useState<{
    id: string;
    name: string;
    category: ShopCategory;
    stockCount: string;
    lowStockThreshold: string;
  } | null>(null);

  const lowStockItems = shopItems.filter((i) => i.lowStockThreshold > 0 && i.stockCount <= i.lowStockThreshold);

  function updateDraftLink(id: string, patch: Partial<DraftLink>) {
    setDraftLinks((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }

  function addDraftLinkRow() {
    setDraftLinks((prev) => [...prev, { id: `dl-${Date.now()}-${prev.length}`, label: '', url: '' }]);
  }

  function removeDraftLinkRow(id: string) {
    setDraftLinks((prev) => (prev.length <= 1 ? [{ id: 'dl-1', label: '', url: '' }] : prev.filter((l) => l.id !== id)));
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;

    const validListings: StoreListing[] = draftLinks
      .map((dl, idx): StoreListing | null => {
        const cleaned = cleanProductUrl(dl.url);
        if (!cleaned) return null;
        return {
          id: `ls-${Date.now()}-${idx}`,
          store: dl.label.trim() || labelFromUrl(cleaned),
          productUrl: cleaned,
          currentPriceAud: 0
        };
      })
      .filter((x): x is StoreListing => x !== null);

    await addShopItem({
      name: name.trim(),
      category,
      store: validListings[0]?.store ?? 'Saved',
      productUrl: validListings[0]?.productUrl,
      listings: validListings,
      baselinePriceAud: 0,
      currentPriceAud: 0,
      stockCount: Math.max(0, Number(stockCount) || 0),
      lowStockThreshold: Math.max(0, Number(lowStockThreshold) || 0)
    });

    setName('');
    setCategory('nappies');
    setStockCount('1');
    setLowStockThreshold('1');
    setDraftLinks([{ id: 'dl-1', label: '', url: '' }]);
    setShowAdd(false);
  }

  async function handleAdjustStock(itemId: string, current: number, delta: number) {
    const next = Math.max(0, current + delta);
    if (next === current) return;
    await updateShopItem(itemId, { stockCount: next });
  }

  async function handleAddLinkToItem(itemId: string, existingListings: StoreListing[]) {
    const cleaned = cleanProductUrl(newLinkUrl);
    if (!cleaned) return;
    const nextListing: StoreListing = {
      id: `ls-${Date.now()}`,
      store: newLinkLabel.trim() || labelFromUrl(cleaned),
      productUrl: cleaned,
      currentPriceAud: 0
    };
    await updateShopItem(itemId, { listings: [...existingListings, nextListing] });
    setNewLinkLabel('');
    setNewLinkUrl('');
    setAddingLinkForId(null);
  }

  async function handleRemoveLink(itemId: string, existingListings: StoreListing[], listingId: string) {
    const next = existingListings.filter((l) => l.id !== listingId);
    await updateShopItem(itemId, { listings: next });
  }

  return (
    <div className="space-y-3.5 text-[13px]">
      {/* Low Stock Banner */}
      {lowStockItems.length > 0 && (
        <div
          className="rounded-2xl p-3 flex items-start gap-2.5"
          style={{ backgroundColor: 'var(--warn-bg)', border: '1px solid var(--warn)' }}
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--warn)' }} aria-hidden="true" />
          <div>
            <div className="font-semibold" style={{ color: 'var(--warn)' }}>
              {lowStockItems.length} {lowStockItems.length === 1 ? 'Item' : 'Items'} Running Low
            </div>
            <div className="mt-0.5">
              {lowStockItems.map((i) => `${i.name} (${i.stockCount})`).join(', ')}
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[16px] font-bold">Stocktake ({shopItems.length})</h2>
        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="btn-press px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1 min-h-[44px]"
          style={{ backgroundColor: 'var(--shop)', color: 'var(--shop-btn-fg)' }}
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> Add Product
        </button>
      </div>

      {/* Add Product Form */}
      {showAdd && (
        <form onSubmit={handleAdd} className="surface-card rounded-2xl p-3.5 space-y-3">
          <div className="text-[14px] font-semibold">Add Product</div>

          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Product name (e.g. Huggies Size 3 108pk)"
            className="w-full px-3 py-2.5 rounded-xl surface-subtle text-[14px] min-h-[44px]"
          />

          <div className="grid grid-cols-3 gap-2 tabular">
            <label className="space-y-1">
              <span style={{ color: 'var(--muted)' }}>Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ShopCategory)}
                className="w-full min-w-0 px-2.5 py-2.5 rounded-xl surface-subtle text-[13px] min-h-[44px]"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span style={{ color: 'var(--muted)' }}>On Hand</span>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={stockCount}
                onChange={(e) => setStockCount(e.target.value)}
                className="w-full min-w-0 px-2.5 py-2 rounded-xl surface-subtle min-h-[44px]"
              />
            </label>
            <label className="space-y-1">
              <span style={{ color: 'var(--muted)' }}>Low Alert</span>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className="w-full min-w-0 px-2.5 py-2 rounded-xl surface-subtle min-h-[44px]"
              />
            </label>
          </div>

          {/* Multiple Direct Links */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium" style={{ color: 'var(--muted)' }}>Direct Product Links (optional)</span>
              <button
                type="button"
                onClick={addDraftLinkRow}
                className="text-[12px] font-semibold px-2 py-1 rounded-lg"
                style={{ color: 'var(--shop)' }}
              >
                + Add another link
              </button>
            </div>
            {draftLinks.map((dl, idx) => (
              <div key={dl.id} className="surface-subtle rounded-xl p-2 space-y-1.5">
                <div className="flex gap-1.5">
                  <input
                    value={dl.url}
                    onChange={(e) => updateDraftLink(dl.id, { url: e.target.value })}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text').trim();
                      if (/^https?:\/\//i.test(pasted)) {
                        e.preventDefault();
                        const parsed = parseProductFromUrl(pasted);
                        updateDraftLink(dl.id, {
                          url: parsed.cleanUrl,
                          label: dl.label.trim() ? dl.label : labelFromUrl(parsed.cleanUrl)
                        });
                        if (!name.trim() && parsed.guessedName) {
                          setName(parsed.guessedName);
                        }
                      }
                    }}
                    onBlur={() => {
                      if (/^https?:\/\//i.test(dl.url.trim())) {
                        const parsed = parseProductFromUrl(dl.url.trim());
                        updateDraftLink(dl.id, {
                          url: parsed.cleanUrl,
                          label: dl.label.trim() ? dl.label : labelFromUrl(parsed.cleanUrl)
                        });
                        if (!name.trim() && parsed.guessedName) {
                          setName(parsed.guessedName);
                        }
                      }
                    }}
                    placeholder={`Direct URL #${idx + 1} (paste link)`}
                    className="flex-1 min-w-0 px-2.5 py-2 rounded-lg surface-card text-[13px] min-h-[40px]"
                  />
                  {draftLinks.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeDraftLinkRow(dl.id)}
                      aria-label="Remove link"
                      className="px-2 rounded-lg surface-card min-h-[40px]"
                      style={{ color: 'var(--muted)' }}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <input
                  value={dl.label}
                  onChange={(e) => updateDraftLink(dl.id, { label: e.target.value })}
                  placeholder="Store / label (auto-filled from URL)"
                  className="w-full px-2.5 py-2 rounded-lg surface-card text-[13px] min-h-[40px]"
                />
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              className="btn-press flex-1 py-2.5 rounded-xl font-semibold min-h-[44px]"
              style={{ backgroundColor: 'var(--shop)', color: 'var(--shop-btn-fg)' }}
            >
              Save Product
            </button>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="btn-press px-4 py-2.5 rounded-xl surface-subtle min-h-[44px]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Empty State */}
      {shopItems.length === 0 && !showAdd && (
        <div className="surface-card rounded-2xl p-6 text-center space-y-2">
          <div className="font-semibold text-[14px]">No products in your stocktake yet</div>
          <div style={{ color: 'var(--muted)' }}>
            Add nappies, formula, wipes, or essentials and attach direct links to where you buy them.
          </div>
        </div>
      )}

      {/* Product List */}
      <div className="space-y-2.5">
        {shopItems.map((item) => {
          const isLow = item.lowStockThreshold > 0 && item.stockCount <= item.lowStockThreshold;
          const links: StoreListing[] =
            item.listings && item.listings.length > 0
              ? item.listings.filter((l) => Boolean(l.productUrl))
              : item.productUrl
                ? [{ id: 'primary', store: item.store || labelFromUrl(item.productUrl), productUrl: item.productUrl, currentPriceAud: 0 }]
                : [];

          return (
            <div key={item.id} className="surface-card rounded-2xl p-3.5 space-y-2.5">
              {/* Top Row: Name + Stock Stepper */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[14px]">{item.name}</div>
                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap" style={{ color: 'var(--muted)' }}>
                    <span>{CATEGORY_LABELS[item.category] ?? item.category}</span>
                    {item.lowStockThreshold > 0 && (
                      <span>· Alert at {item.lowStockThreshold}</span>
                    )}
                    {isLow && (
                      <span
                        className="px-1.5 py-0.5 rounded text-[11px] font-semibold"
                        style={{ backgroundColor: 'var(--warn-bg)', color: 'var(--warn)' }}
                      >
                        Low stock
                      </span>
                    )}
                  </div>
                </div>

                {/* Inline Stocktake Counter */}
                <div className="flex items-center gap-1 shrink-0 tabular">
                  <button
                    type="button"
                    onClick={() => void handleAdjustStock(item.id, item.stockCount, -1)}
                    aria-label={`Decrease stock for ${item.name}`}
                    className="btn-press w-10 h-10 rounded-xl surface-subtle flex items-center justify-center"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span
                    className="min-w-[2.25rem] text-center font-bold text-[15px]"
                    style={{ color: isLow ? 'var(--warn)' : 'var(--text)' }}
                  >
                    {item.stockCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleAdjustStock(item.id, item.stockCount, 1)}
                    aria-label={`Increase stock for ${item.name}`}
                    className="btn-press w-10 h-10 rounded-xl surface-subtle flex items-center justify-center"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Saved Direct Links */}
              {links.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {links.map((ls) => (
                    <div key={ls.id} className="surface-subtle rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <Link2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                        <span className="font-medium truncate">{ls.store}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {ls.productUrl && (
                          <a
                            href={cleanProductUrl(ls.productUrl)}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1.5 rounded-lg surface-card font-semibold inline-flex items-center gap-1 min-h-[36px]"
                            style={{ color: 'var(--shop)' }}
                          >
                            Open <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleRemoveLink(item.id, links, ls.id)}
                          aria-label={`Remove ${ls.store} link`}
                          className="p-2 rounded-lg surface-card min-h-[36px]"
                          style={{ color: 'var(--muted)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Quick AU Store Search Links */}
              {searchingItemId === item.id && (
                <div className="surface-subtle rounded-xl p-2.5 space-y-2">
                  <div style={{ color: 'var(--muted)' }}>Search AU stores for {item.name}:</div>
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

              {/* Add Direct Link Form */}
              {addingLinkForId === item.id && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleAddLinkToItem(item.id, links);
                  }}
                  className="surface-subtle rounded-xl p-2.5 space-y-2"
                >
                  <input
                    required
                    value={newLinkUrl}
                    onChange={(e) => setNewLinkUrl(e.target.value)}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text').trim();
                      if (/^https?:\/\//i.test(pasted)) {
                        e.preventDefault();
                        const cleaned = cleanProductUrl(pasted);
                        setNewLinkUrl(cleaned);
                        if (!newLinkLabel.trim()) setNewLinkLabel(labelFromUrl(cleaned));
                      }
                    }}
                    placeholder="Paste direct product URL..."
                    className="w-full min-w-0 px-2.5 py-2 rounded-lg surface-card min-h-[44px]"
                  />
                  <input
                    value={newLinkLabel}
                    onChange={(e) => setNewLinkLabel(e.target.value)}
                    placeholder="Store / label (auto-filled from URL)"
                    className="w-full min-w-0 px-2.5 py-2 rounded-lg surface-card min-h-[44px]"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="btn-press flex-1 py-2 rounded-lg font-semibold min-h-[44px]"
                      style={{ backgroundColor: 'var(--shop)', color: 'var(--shop-btn-fg)' }}
                    >
                      Save Link
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingLinkForId(null);
                        setNewLinkLabel('');
                        setNewLinkUrl('');
                      }}
                      className="btn-press px-3 py-2 rounded-lg surface-card min-h-[44px]"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* Edit Product Form */}
              {editingItem && editingItem.id === item.id && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!editingItem.name.trim()) return;
                    await updateShopItem(item.id, {
                      name: editingItem.name.trim(),
                      category: editingItem.category,
                      stockCount: Math.max(0, Number(editingItem.stockCount) || 0),
                      lowStockThreshold: Math.max(0, Number(editingItem.lowStockThreshold) || 0)
                    });
                    setEditingItem(null);
                  }}
                  className="surface-subtle rounded-xl p-2.5 space-y-2"
                >
                  <input
                    required
                    value={editingItem.name}
                    onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                    placeholder="Product name"
                    className="w-full px-2.5 py-2 rounded-lg surface-card min-h-[44px]"
                  />
                  <div className="grid grid-cols-3 gap-2 tabular">
                    <select
                      value={editingItem.category}
                      onChange={(e) => setEditingItem({ ...editingItem, category: e.target.value as ShopCategory })}
                      aria-label="Product category"
                      className="min-w-0 px-2 py-2 rounded-lg surface-card min-h-[44px]"
                    >
                      {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      value={editingItem.stockCount}
                      onChange={(e) => setEditingItem({ ...editingItem, stockCount: e.target.value })}
                      placeholder="Stock"
                      aria-label="Stock on hand"
                      className="min-w-0 px-2.5 py-2 rounded-lg surface-card min-h-[44px]"
                    />
                    <input
                      type="number"
                      min={0}
                      value={editingItem.lowStockThreshold}
                      onChange={(e) => setEditingItem({ ...editingItem, lowStockThreshold: e.target.value })}
                      placeholder="Alert"
                      aria-label="Low stock alert"
                      className="min-w-0 px-2.5 py-2 rounded-lg surface-card min-h-[44px]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="btn-press flex-1 py-2 rounded-lg font-semibold min-h-[44px]"
                      style={{ backgroundColor: 'var(--shop)', color: 'var(--shop-btn-fg)' }}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingItem(null)}
                      className="btn-press px-3 py-2 rounded-lg surface-card min-h-[44px]"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* Action Row */}
              <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
                <button
                  type="button"
                  onClick={() => setSearchingItemId((cur) => (cur === item.id ? null : item.id))}
                  className="btn-press px-2.5 py-2 rounded-xl surface-subtle font-medium inline-flex items-center gap-1 min-h-[44px]"
                >
                  <Search className="w-3.5 h-3.5" aria-hidden="true" /> Search
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingLinkForId((cur) => (cur === item.id ? null : item.id));
                    setNewLinkLabel('');
                    setNewLinkUrl('');
                  }}
                  className="btn-press px-2.5 py-2 rounded-xl surface-subtle font-medium inline-flex items-center gap-1 min-h-[44px]"
                >
                  <Link2 className="w-3.5 h-3.5" aria-hidden="true" /> + Link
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
                            category: item.category,
                            stockCount: String(item.stockCount),
                            lowStockThreshold: String(item.lowStockThreshold)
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
                  className="btn-press px-2.5 py-2 rounded-xl surface-subtle font-medium min-h-[44px]"
                  style={{ color: 'var(--alert)' }}
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
