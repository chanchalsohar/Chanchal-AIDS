import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Flag,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
  ZoomIn,
} from 'lucide-react';
import type { Item, ItemStatus, ItemType } from '../types';
import { copyToClipboard, exportItemsToCsv, formatShortDate, timeAgo } from '../lib/utils';
import { ItemPhoto } from './ItemPhoto';
import { ConfirmDialog } from './ConfirmDialog';
import { Wordmark } from './Wordmark';

type StatFilter = 'all' | 'reported' | 'open' | 'returned' | 'hidden' | 'comments';
type SortMode = 'reported' | 'newest' | 'oldest' | 'likes' | 'comments';

interface AdminPanelProps {
  items: Item[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onUpdateStatus: (itemId: string, status: ItemStatus) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
  onZoomPhoto: (src: string, alt: string) => void;
  onLogout: () => void;
  onBackToFeed?: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function AdminPanel({
  items,
  loading,
  refreshing,
  error,
  onRefresh,
  onUpdateStatus,
  onDeleteItem,
  onDeleteComment,
  onZoomPhoto,
  onLogout,
  onBackToFeed,
  onToast,
}: AdminPanelProps) {
  const [statFilter, setStatFilter] = useState<StatFilter>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | ItemType>('all');
  const [sortBy, setSortBy] = useState<SortMode>('reported');
  const [search, setSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [pendingDeleteItem, setPendingDeleteItem] = useState<Item | null>(null);
  const [pendingDeleteComment, setPendingDeleteComment] = useState<{
    id: string;
    name: string;
    itemTitle: string;
  } | null>(null);

  const stats = useMemo(() => {
    const reported = items.filter((i) => (i.flags ?? 0) > 0).length;
    const open = items.filter((i) => i.status === 'open').length;
    const returned = items.filter((i) => i.status === 'returned').length;
    const hidden = items.filter((i) => i.status === 'hidden').length;
    const comments = items.reduce((sum, i) => sum + i.comments.length, 0);
    return { total: items.length, reported, open, returned, hidden, comments };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (statFilter === 'reported' && (item.flags ?? 0) === 0) return false;
      if (statFilter === 'open' && item.status !== 'open') return false;
      if (statFilter === 'returned' && item.status !== 'returned') return false;
      if (statFilter === 'hidden' && item.status !== 'hidden') return false;
      if (statFilter === 'comments' && item.comments.length === 0) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        (item.studentId ?? '').toLowerCase().includes(q) ||
        item.comments.some(
          (c) =>
            c.text.toLowerCase().includes(q) ||
            c.name.toLowerCase().includes(q) ||
            (c.studentId ?? '').toLowerCase().includes(q)
        )
      );
    });

    return list.slice().sort((a, b) => {
      if (sortBy === 'reported') {
        const flagDiff = (b.flags ?? 0) - (a.flags ?? 0);
        if (flagDiff !== 0) return flagDiff;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sortBy === 'newest') return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (sortBy === 'oldest') return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      if (sortBy === 'likes') return b.likes - a.likes;
      return b.comments.length - a.comments.length;
    });
  }, [items, statFilter, typeFilter, sortBy, search]);

  const handleCopyId = async (value: string, key: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedKey(key);
      onToast('success', `Copied ${value}`);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } else {
      onToast('error', 'Could not copy ID');
    }
  };

  const handleStatusChange = async (itemId: string, status: ItemStatus) => {
    setBusyId(itemId);
    try {
      await onUpdateStatus(itemId, status);
    } finally {
      setBusyId(null);
    }
  };

  const confirmDeleteItem = async () => {
    if (!pendingDeleteItem) return;
    setBusyId(pendingDeleteItem.id);
    try {
      await onDeleteItem(pendingDeleteItem.id);
      setPendingDeleteItem(null);
    } finally {
      setBusyId(null);
    }
  };

  const confirmDeleteComment = async () => {
    if (!pendingDeleteComment) return;
    setBusyId(pendingDeleteComment.id);
    try {
      await onDeleteComment(pendingDeleteComment.id);
      setPendingDeleteComment(null);
    } finally {
      setBusyId(null);
    }
  };

  const statCards: Array<{ key: StatFilter; label: string; value: number; accent?: string }> = [
    { key: 'all', label: 'Total', value: stats.total },
    { key: 'reported', label: 'Reported', value: stats.reported, accent: stats.reported > 0 ? 'text-red-700' : undefined },
    { key: 'open', label: 'Open', value: stats.open, accent: 'text-lost' },
    { key: 'returned', label: 'Returned', value: stats.returned, accent: 'text-success' },
    { key: 'hidden', label: 'Hidden', value: stats.hidden },
    { key: 'comments', label: 'Comments', value: stats.comments },
  ];

  return (
    <div className="min-h-screen bg-canvas">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 glass-bar border-b border-slate-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Wordmark size="sm" />
            <span className="text-sm font-medium text-ink-muted hidden sm:inline whitespace-nowrap">
              Admin Panel
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onBackToFeed && (
              <button
                type="button"
                onClick={onBackToFeed}
                className="min-h-[44px] px-3.5 rounded-xl text-sm font-medium text-ink hover:bg-slate-100 cursor-pointer whitespace-nowrap"
              >
                Feed
              </button>
            )}
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={refreshing}
              aria-label="Refresh admin data"
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl text-sm font-medium text-ink bg-slate-100 hover:bg-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => {
                exportItemsToCsv(filteredItems);
                onToast('success', `Exported ${filteredItems.length} rows to CSV.`);
              }}
              className="min-h-[44px] px-3.5 rounded-xl text-sm font-medium text-white bg-lost hover:bg-lost-hover inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Log out"
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl text-sm font-medium text-ink-muted hover:text-red-700 hover:bg-red-50 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">Log out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Clickable stat cards */}
        <section aria-label="Overview statistics" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {statCards.map((card) => {
            const active = statFilter === card.key;
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => setStatFilter(card.key)}
                className={`min-h-[84px] p-4 rounded-3xl text-left transition-all cursor-pointer flex flex-col justify-between ${
                  active
                    ? 'bg-lost text-white shadow-[var(--shadow-elevated)]'
                    : 'bg-surface text-ink shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-elevated)]'
                }`}
              >
                <span className={`text-xs font-medium ${active ? 'text-white/85' : 'text-ink-muted'}`}>
                  {card.label}
                </span>
                <span className={`text-2xl font-bold tabular-nums ${active ? 'text-white' : card.accent || 'text-ink'}`}>
                  {card.value}
                </span>
              </button>
            );
          })}
        </section>

        {/* Controls */}
        <section className="bg-surface rounded-3xl p-4 shadow-[var(--shadow-soft)] flex flex-col md:flex-row gap-3 items-stretch md:items-center">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, location, email, comment, or BT ID..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 bg-canvas text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
            />
          </div>

          <div className="flex flex-wrap sm:flex-nowrap gap-2">
            <select
              aria-label="Filter by type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | ItemType)}
              className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-canvas text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
            >
              <option value="all">All types</option>
              <option value="lost">Lost</option>
              <option value="found">Found</option>
            </select>

            <select
              aria-label="Sort items"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-canvas text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
            >
              <option value="reported">Reported first</option>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="likes">Most liked</option>
              <option value="comments">Most commented</option>
            </select>
          </div>
        </section>

        {error && (
          <div className="px-4 py-3 rounded-2xl bg-red-50 text-red-700 text-sm" role="alert">
            {error}
          </div>
        )}

        {/* List */}
        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((k) => (
              <div key={k} className="h-44 rounded-3xl skeleton" />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="bg-surface rounded-3xl p-10 text-center shadow-[var(--shadow-soft)]">
            <p className="text-base font-medium text-ink">No matching posts</p>
            <p className="mt-1 text-sm text-ink-muted">Try adjusting the search or active stat filter.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredItems.map((item) => {
              const isReported = (item.flags ?? 0) > 0;
              return (
                <article
                  key={item.id}
                  className={`bg-surface rounded-3xl p-4 sm:p-5 shadow-[var(--shadow-soft)] space-y-4 ${
                    isReported ? 'ring-1 ring-red-200' : ''
                  }`}
                >
                  <div className="flex flex-col md:flex-row gap-4">
                    {/* Photo */}
                    <button
                      type="button"
                      onClick={() => item.photo && onZoomPhoto(item.photo, item.title)}
                      className={`relative w-full md:w-44 aspect-[4/3] rounded-2xl overflow-hidden shrink-0 ${
                        item.photo ? 'cursor-zoom-in' : 'cursor-default'
                      }`}
                    >
                      <ItemPhoto
                        src={item.photo}
                        alt={item.title}
                        category={item.category}
                        type={item.type}
                      />
                      {item.photo && (
                        <span className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-slate-900/65 text-white flex items-center justify-center">
                          <ZoomIn className="w-4 h-4" />
                        </span>
                      )}
                    </button>

                    {/* Body */}
                    <div className="flex-1 min-w-0 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-semibold ${
                              item.type === 'lost' ? 'bg-lost text-white' : 'bg-found text-white'
                            }`}
                          >
                            {item.type === 'lost' ? 'Lost' : 'Found'}
                          </span>
                          <span className="text-ink-muted">{item.category}</span>
                          <span aria-hidden="true" className="text-ink-subtle">·</span>
                          <span className="text-ink-muted">{item.location}</span>
                          <span aria-hidden="true" className="text-ink-subtle">·</span>
                          <span className="text-ink-muted tabular-nums">{formatShortDate(item.date)}</span>
                          {isReported && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold tabular-nums">
                              <Flag className="w-3 h-3" aria-hidden="true" />
                              {item.flags} {item.flags === 1 ? 'report' : 'reports'}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Status for ${item.title}`}
                            value={item.status}
                            disabled={busyId === item.id}
                            onChange={(e) => void handleStatusChange(item.id, e.target.value as ItemStatus)}
                            className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-canvas text-ink text-xs font-medium cursor-pointer disabled:opacity-60"
                          >
                            <option value="open">Open</option>
                            <option value="returned">Returned</option>
                            <option value="hidden">Hidden</option>
                          </select>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => setPendingDeleteItem(item)}
                            aria-label={`Delete ${item.title}`}
                            className="min-h-[44px] min-w-[44px] rounded-xl text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer disabled:opacity-60"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <h3 className="text-lg font-semibold text-ink break-words">{item.title}</h3>
                      <p className="text-sm text-ink-muted whitespace-pre-wrap break-words">{item.description}</p>

                      {item.type === 'found' && (
                        <p className="text-xs text-found-ink">
                          {item.holding === 'submitted'
                            ? `Submitted at ${item.place} (${item.department})`
                            : 'With finder'}
                        </p>
                      )}

                      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-muted">
                        <span>
                          Poster: <strong className="font-medium text-ink">{item.name}</strong> ({item.email}
                          {item.phone ? `, ${item.phone}` : ''})
                        </span>
                        <span className="tabular-nums">Likes: {item.likes}</span>
                        <span className="tabular-nums">Posted {timeAgo(item.createdAt)}</span>
                        {item.studentId && (
                          <button
                            type="button"
                            onClick={() => void handleCopyId(item.studentId!, `item-${item.id}`)}
                            className="min-h-[36px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-ink font-mono inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {item.studentId}
                            {copiedKey === `item-${item.id}` ? (
                              <Check className="w-3.5 h-3.5 text-success" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-ink-muted" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Comments moderation */}
                  {item.comments.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <p className="text-xs font-semibold text-ink-muted tabular-nums">
                        Comments ({item.comments.length})
                      </p>
                      <ul className="space-y-2">
                        {item.comments.map((c) => (
                          <li
                            key={c.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-2xl bg-canvas"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-semibold text-ink">{c.name}</span>
                                <span className="text-ink-muted tabular-nums">{timeAgo(c.createdAt)}</span>
                                {c.studentId && (
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyId(c.studentId!, `comm-${c.id}`)}
                                    className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-ink font-mono inline-flex items-center gap-1 cursor-pointer hover:bg-slate-50"
                                  >
                                    {c.studentId}
                                    {copiedKey === `comm-${c.id}` ? (
                                      <Check className="w-3 h-3 text-success" />
                                    ) : (
                                      <Copy className="w-3 h-3 text-ink-muted" />
                                    )}
                                  </button>
                                )}
                              </div>
                              <p className="mt-1 text-sm text-ink break-words whitespace-pre-wrap">{c.text}</p>
                            </div>
                            <button
                              type="button"
                              disabled={busyId === c.id}
                              onClick={() =>
                                setPendingDeleteComment({ id: c.id, name: c.name, itemTitle: item.title })
                              }
                              aria-label={`Delete comment by ${c.name}`}
                              className="min-h-[44px] min-w-[44px] self-end sm:self-center rounded-xl text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer disabled:opacity-60 shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>

      <ConfirmDialog
        open={Boolean(pendingDeleteItem)}
        title="Delete this post permanently?"
        message={
          pendingDeleteItem
            ? `Delete "${pendingDeleteItem.title}" along with its photo and ${pendingDeleteItem.comments.length} comment(s)? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete post"
        tone="danger"
        busy={Boolean(pendingDeleteItem && busyId === pendingDeleteItem.id)}
        onConfirm={() => void confirmDeleteItem()}
        onCancel={() => setPendingDeleteItem(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteComment)}
        title="Delete this comment?"
        message={
          pendingDeleteComment
            ? `Remove the comment by ${pendingDeleteComment.name} on "${pendingDeleteComment.itemTitle}"?`
            : ''
        }
        confirmLabel="Delete comment"
        tone="danger"
        busy={Boolean(pendingDeleteComment && busyId === pendingDeleteComment.id)}
        onConfirm={() => void confirmDeleteComment()}
        onCancel={() => setPendingDeleteComment(null)}
      />
    </div>
  );
}
