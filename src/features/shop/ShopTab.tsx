import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Link2, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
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
  const { shopItems, addShopItem, updateShopItem, deleteShopItem, showToast } = useApp();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ShopCategory>('nappies');
  const [notes, setNotes] = useState('');
  const [draftLinks, setDraftLinks] = useState<DraftLink[]>([{ id: 'dl-1', label: '', url: '' }]);

  const [addingLinkForId, setAddingLinkForId] = useState<string | null>(null);
  const [searchingItemId, setSearchingItemId] = useState<string | null>(null);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');

  const [editingItem, setEditingItem] = useState<{
    id: string;
    name: string;
    category: ShopCategory;
    notes: string;
  } | null>(null);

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
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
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
        notes: notes.trim() || undefined,
        baselinePriceAud: 0,
        currentPriceAud: 0,
        stockCount: 0,
        lowStockThreshold: 0
      });

      setName('');
      setCategory('nappies');
      setNotes('');
      setDraftLinks([{ id: 'dl-1', label: '', url: '' }]);
      setShowAdd(false);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddLinkToItem(itemId: string, existingListings: StoreListing[]) {
    const cleaned = cleanProductUrl(newLinkUrl);
    if (!cleaned) {
      showToast('Enter a valid http/https product link');
      return;
    }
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
    await updateShopItem(itemId, {
      listings: next,
      productUrl: next[0]?.productUrl ?? ''
    });
  }

  return (
    <div className="space-y-3.5 text-[13px]">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[16px] font-bold">Shopping List ({shopItems.length})</h2>
        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="btn-press px-3.5 py-2 rounded-xl font-semibold flex items-center gap-1 min-h-[44px]"
          style={{ backgroundColor: 'var(--shop)', color: 'var(--shop-btn-fg)' }}
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> Add Item
        </button>
      </div>

      {/* Add Item Form */}
      {showAdd && (
        <form onSubmit={handleAdd} className="surface-card rounded-2xl p-3.5 space-y-3">
          <div className="text-[14px] font-semibold">Add Item</div>

          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Item name (e.g. Huggies Size 3 108pk)"
            className="w-full px-3 py-2.5 rounded-xl surface-subtle text-[14px] min-h-[44px]"
          />

          <label className="block space-y-1">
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

          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Details / notes (size, brand, target price, aisle...)"
            className="w-full px-3 py-2 rounded-xl surface-subtle text-[13px]"
          />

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
              Save Item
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
          <div className="font-semibold text-[14px]">No items on your shopping list yet</div>
          <div style={{ color: 'var(--muted)' }}>
            Add nappies, formula, wipes, or essentials with notes and direct links so you know what to look for when shopping.
          </div>
        </div>
      )}

      {/* Item List */}
      <div className="space-y-2.5">
        {shopItems.map((item) => {
          const links: StoreListing[] =
            item.listings && item.listings.length > 0
              ? item.listings.filter((l) => Boolean(l.productUrl))
              : item.productUrl
                ? [{ id: 'primary', store: item.store || labelFromUrl(item.productUrl), productUrl: item.productUrl, currentPriceAud: 0 }]
                : [];
          const isExpanded = expandedItemId === item.id;

          return (
            <div key={item.id} className="surface-card rounded-2xl p-3.5 space-y-2.5">
              {/* Top Row: Clickable Header (Name + Category + Link Count + Details) */}
              <button
                type="button"
                onClick={() => setExpandedItemId((cur) => (cur === item.id ? null : item.id))}
                aria-expanded={isExpanded}
                className="w-full text-left min-w-0 space-y-1"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-[14px] min-w-0">{item.name}</div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className="px-2 py-0.5 rounded-lg text-[11px] font-medium surface-subtle"
                      style={{ color: 'var(--muted)' }}
                    >
                      {CATEGORY_LABELS[item.category] ?? item.category}
                    </span>
                    {links.length > 0 && (
                      <span
                        className="px-2 py-0.5 rounded-lg text-[11px] font-medium surface-subtle"
                        style={{ color: 'var(--shop)' }}
                      >
                        {links.length} {links.length === 1 ? 'link' : 'links'}
                      </span>
                    )}
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                    )}
                  </div>
                </div>
                {item.notes && (
                  <div className="whitespace-pre-wrap leading-snug" style={{ color: 'var(--muted)' }}>
                    {item.notes}
                  </div>
                )}
              </button>

              {/* Expanded Section: Saved Direct Links, Inline Forms, and Actions */}
              {isExpanded && (
                <div className="space-y-2.5 pt-1">
                  {/* Saved Direct Links */}
                  {links.length > 0 && (
                    <div className="space-y-1.5">
                      {links.map((ls) => {
                        const safeUrl = ls.productUrl ? cleanProductUrl(ls.productUrl) : '';
                        return (
                        <div key={ls.id} className="surface-subtle rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <div className="min-w-0 flex items-center gap-1.5">
                            <Link2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                            <span className="font-medium truncate">{ls.store}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {safeUrl && (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-3 py-2 rounded-lg surface-card font-semibold inline-flex items-center gap-1 min-h-[44px]"
                                style={{ color: 'var(--shop)' }}
                              >
                                Open <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleRemoveLink(item.id, links, ls.id)}
                              aria-label={`Remove ${ls.store} link`}
                              className="p-2.5 rounded-lg surface-card min-h-[44px] min-w-[44px] flex items-center justify-center"
                              style={{ color: 'var(--muted)' }}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        );
                      })}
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

                  {/* Edit Item Form */}
                  {editingItem && editingItem.id === item.id && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!editingItem.name.trim()) return;
                        await updateShopItem(item.id, {
                          name: editingItem.name.trim(),
                          category: editingItem.category,
                          notes: editingItem.notes.trim() || undefined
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
                      <select
                        value={editingItem.category}
                        onChange={(e) => setEditingItem({ ...editingItem, category: e.target.value as ShopCategory })}
                        aria-label="Item category"
                        className="w-full min-w-0 px-2.5 py-2 rounded-lg surface-card min-h-[44px]"
                      >
                        {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </select>
                      <textarea
                        rows={2}
                        value={editingItem.notes}
                        onChange={(e) => setEditingItem({ ...editingItem, notes: e.target.value })}
                        placeholder="Details / notes (size, brand, target price, aisle...)"
                        className="w-full px-2.5 py-2 rounded-lg surface-card text-[13px]"
                      />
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
                                notes: item.notes ?? ''
                              }
                        )
                      }
                      className="btn-press px-2.5 py-2 rounded-xl surface-subtle font-medium inline-flex items-center gap-1 min-h-[44px]"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirmDeleteId === item.id) {
                          setConfirmDeleteId(null);
                          void deleteShopItem(item.id);
                        } else {
                          setConfirmDeleteId(item.id);
                        }
                      }}
                      className="btn-press px-2.5 py-2 rounded-xl surface-subtle font-medium min-h-[44px]"
                      style={{ color: 'var(--alert)' }}
                    >
                      {confirmDeleteId === item.id ? 'Confirm?' : 'Delete'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
