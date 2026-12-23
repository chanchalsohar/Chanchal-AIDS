import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Flag,
  Heart,
  KeyRound,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Send,
  Share2,
  User as UserIcon,
  X,
  ZoomIn,
} from 'lucide-react';
import type { AuthMode, ChatSpace, Item } from '../types';
import { findPossibleMatches, formatShortDate, timeAgo } from '../lib/utils';
import { ItemPhoto } from './ItemPhoto';
import { ConfirmDialog } from './ConfirmDialog';

interface ItemDetailsModalProps {
  item: Item | null;
  allItems: Item[];
  authMode: AuthMode;
  savedChatSpace: ChatSpace | null;
  focusCommentOnOpen?: boolean;
  onClose: () => void;
  onSelectMatch: (item: Item) => void;
  onLike: (item: Item) => Promise<void>;
  onComment: (itemId: string, name: string, text: string) => Promise<boolean>;
  onReport: (itemId: string) => Promise<void>;
  onResolve: (itemId: string, pin: string) => Promise<boolean>;
  onNotify: (item: Item, name: string, email: string, text: string) => Promise<boolean>;
  onSendToChat?: (item: Item) => Promise<void>;
  onShare: (item: Item) => void;
  onZoomPhoto: (src: string, alt: string) => void;
  defaultDisplayName?: string;
  defaultEmail?: string;
}

export function ItemDetailsModal({
  item,
  allItems,
  authMode,
  savedChatSpace,
  focusCommentOnOpen = false,
  onClose,
  onSelectMatch,
  onLike,
  onComment,
  onReport,
  onResolve,
  onNotify,
  onSendToChat,
  onShare,
  onZoomPhoto,
  defaultDisplayName = '',
  defaultEmail = '',
}: ItemDetailsModalProps) {
  const [commentName, setCommentName] = useState(defaultDisplayName);
  const [commentText, setCommentText] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);

  const [showPinForm, setShowPinForm] = useState(false);
  const [pinValue, setPinValue] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  const [showNotifyForm, setShowNotifyForm] = useState(false);
  const [notifyName, setNotifyName] = useState(defaultDisplayName);
  const [notifyEmail, setNotifyEmail] = useState(defaultEmail);
  const [notifyText, setNotifyText] = useState('');
  const [notifyBusy, setNotifyBusy] = useState(false);

  const [confirmReport, setConfirmReport] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);

  const [confirmChat, setConfirmChat] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);

  const commentInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!item) return;
    if (defaultDisplayName && !commentName) setCommentName(defaultDisplayName);
    if (defaultDisplayName && !notifyName) setNotifyName(defaultDisplayName);
    if (defaultEmail && !notifyEmail) setNotifyEmail(defaultEmail);
    if (focusCommentOnOpen) {
      window.setTimeout(() => commentInputRef.current?.focus(), 120);
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmReport && !confirmChat) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // Only run when opening/switching item
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, focusCommentOnOpen]);

  const matches = useMemo(() => {
    if (!item) return [];
    return findPossibleMatches(
      {
        id: item.id,
        type: item.type,
        category: item.category,
        location: item.location,
        title: item.title,
      },
      allItems
    );
  }, [item, allItems]);

  if (!item) return null;

  const isLost = item.type === 'lost';
  const isReturned = item.status === 'returned';

  const handleCommentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!commentName.trim() || !commentText.trim()) return;
    setCommentBusy(true);
    try {
      const ok = await onComment(item.id, commentName.trim(), commentText.trim());
      if (ok) setCommentText('');
    } finally {
      setCommentBusy(false);
    }
  };

  const handleResolveSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinValue.trim())) return;
    setPinBusy(true);
    try {
      const ok = await onResolve(item.id, pinValue.trim());
      if (ok) {
        setPinValue('');
        setShowPinForm(false);
      }
    } finally {
      setPinBusy(false);
    }
  };

  const handleNotifySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!notifyEmail.trim()) return;
    setNotifyBusy(true);
    try {
      const ok = await onNotify(item, notifyName.trim(), notifyEmail.trim(), notifyText.trim());
      if (ok) {
        setNotifyText('');
        setShowNotifyForm(false);
      }
    } finally {
      setNotifyBusy(false);
    }
  };

  const handleConfirmReport = async () => {
    setReportBusy(true);
    try {
      await onReport(item.id);
      setConfirmReport(false);
    } finally {
      setReportBusy(false);
    }
  };

  const handleConfirmChat = async () => {
    if (!onSendToChat) return;
    setChatBusy(true);
    try {
      await onSendToChat(item);
      setConfirmChat(false);
    } finally {
      setChatBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end md:items-center justify-center p-0 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-details-title"
      onClick={onClose}
    >
      <div
        className="glass-modal w-full max-w-4xl max-h-[94vh] md:max-h-[90vh] rounded-t-3xl md:rounded-3xl shadow-[var(--shadow-elevated)] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-3.5 border-b border-slate-200/70 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${
                isLost ? 'bg-lost text-white' : 'bg-found text-white'
              }`}
            >
              {isLost ? 'Lost' : 'Found'}
            </span>
            {isReturned && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-success text-white whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Returned
              </span>
            )}
            <span className="text-xs text-ink-muted truncate">{item.category}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close item details"
            className="min-w-[44px] min-h-[44px] -mr-2 rounded-full flex items-center justify-center text-ink-muted hover:bg-slate-100 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto p-5 sm:p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            {/* Photo */}
            <div className="md:col-span-5">
              <div className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-slate-100">
                <ItemPhoto
                  src={item.photo}
                  alt={item.title}
                  category={item.category}
                  type={item.type}
                  onClick={item.photo ? () => onZoomPhoto(item.photo, item.title) : undefined}
                  className={`w-full h-full object-cover ${item.photo ? 'cursor-zoom-in' : ''}`}
                />
                {item.photo && (
                  <button
                    type="button"
                    onClick={() => onZoomPhoto(item.photo, item.title)}
                    aria-label="Zoom photo"
                    className="absolute bottom-3 right-3 min-w-[44px] min-h-[44px] rounded-full bg-slate-900/65 hover:bg-slate-900/80 text-white flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void onLike(item)}
                  aria-pressed={item.liked}
                  className={`min-h-[44px] px-4 rounded-xl text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                    item.liked
                      ? 'bg-found-soft text-found'
                      : 'bg-slate-100 text-ink hover:bg-slate-200'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${item.liked ? 'fill-current' : ''}`} aria-hidden="true" />
                  <span className="tabular-nums">{item.likes}</span>
                  <span>{item.likes === 1 ? 'Like' : 'Likes'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onShare(item)}
                  className="min-h-[44px] px-4 rounded-xl text-sm font-medium bg-slate-100 text-ink hover:bg-slate-200 inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Share2 className="w-4 h-4" aria-hidden="true" />
                  Share
                </button>
              </div>
            </div>

            {/* Info */}
            <div className="md:col-span-7 space-y-5">
              <div>
                <h2 id="item-details-title" className="text-2xl font-semibold text-ink leading-tight break-words">
                  {item.title}
                </h2>
                <p className="mt-2 text-xs text-ink-muted tabular-nums">
                  Posted {timeAgo(item.createdAt) || formatShortDate(item.date)}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-ink whitespace-pre-wrap break-words">
                  {item.description}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm pt-2 border-t border-slate-100">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-ink-subtle mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-ink-muted">Location</p>
                    <p className="font-medium text-ink">{item.location}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Calendar className="w-4 h-4 text-ink-subtle mt-0.5 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="text-xs text-ink-muted">{isLost ? 'Date lost' : 'Date found'}</p>
                    <p className="font-medium text-ink tabular-nums">{formatShortDate(item.date)}</p>
                  </div>
                </div>
              </div>

              {item.type === 'found' && (
                <div className="p-4 rounded-2xl bg-found-soft text-found-ink text-sm">
                  <div className="flex items-start gap-2.5">
                    <Building2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">Where is this item now?</p>
                      {item.holding === 'submitted' ? (
                        <p className="mt-0.5 break-words">
                          Submitted at <span className="font-medium">{item.place}</span> ({item.department})
                        </p>
                      ) : (
                        <p className="mt-0.5">With finder — reach out to arrange pickup.</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Poster Info (No studentId shown in student screens) */}
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <h3 className="text-xs font-semibold text-ink-muted">Contact Poster</h3>
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink">
                  <span className="inline-flex items-center gap-2 break-all">
                    <UserIcon className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden="true" />
                    {item.name}
                  </span>
                  <span className="inline-flex items-center gap-2 break-all">
                    <Mail className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden="true" />
                    {item.email}
                  </span>
                  {item.phone && (
                    <a
                      href={`tel:${item.phone}`}
                      className="inline-flex items-center gap-2 text-lost hover:underline tabular-nums"
                    >
                      <Phone className="w-4 h-4 shrink-0" aria-hidden="true" />
                      {item.phone}
                    </a>
                  )}
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={`mailto:${encodeURIComponent(item.email)}?subject=${encodeURIComponent(
                    `Campus Lost & Found: ${item.title}`
                  )}`}
                  className="min-h-[44px] px-4 rounded-xl bg-lost hover:bg-lost-hover text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Mail className="w-4 h-4" aria-hidden="true" />
                  Email
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setShowNotifyForm((v) => !v);
                    setShowPinForm(false);
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-ink text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  Notify
                </button>

                {authMode === 'workspace' && onSendToChat && (
                  <button
                    type="button"
                    onClick={() => setConfirmChat(true)}
                    className="min-h-[44px] px-4 rounded-xl bg-found-soft hover:bg-[#f9e1da] text-found-ink text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <MessageSquare className="w-4 h-4" aria-hidden="true" />
                    Send to Chat
                  </button>
                )}

                {!isReturned && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowPinForm((v) => !v);
                      setShowNotifyForm(false);
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-success-soft hover:bg-[#dff0e8] text-success-ink text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <KeyRound className="w-4 h-4" aria-hidden="true" />
                    Mark as returned
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setConfirmReport(true)}
                  className="min-h-[44px] px-3.5 rounded-xl text-sm font-medium text-ink-muted hover:text-red-700 hover:bg-red-50 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Flag className="w-4 h-4" aria-hidden="true" />
                  Report post
                </button>
              </div>

              {/* Inline PIN form */}
              {showPinForm && !isReturned && (
                <form onSubmit={handleResolveSubmit} className="p-4 rounded-2xl bg-success-soft space-y-3">
                  <label htmlFor="resolve-pin" className="block text-sm font-medium text-success-ink">
                    Enter the 4-digit PIN set when posting to mark this item as returned.
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="resolve-pin"
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={pinValue}
                      onChange={(e) => setPinValue(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="4-digit PIN"
                      className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-emerald-200 bg-white text-ink text-sm tracking-widest tabular-nums focus:outline-none focus:ring-2 focus:ring-success/40"
                    />
                    <button
                      type="submit"
                      disabled={pinBusy || pinValue.length !== 4}
                      className="min-h-[44px] px-5 rounded-xl bg-success hover:bg-success-ink text-white text-sm font-medium cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      {pinBusy ? 'Checking...' : 'Confirm'}
                    </button>
                  </div>
                </form>
              )}

              {/* Inline Notify form */}
              {showNotifyForm && (
                <form onSubmit={handleNotifySubmit} className="p-4 rounded-2xl bg-canvas space-y-3 border border-slate-200/80">
                  <p className="text-sm font-medium text-ink">
                    {authMode === 'workspace'
                      ? 'Send a quick notification via email or Google Chat'
                      : 'Send an email alert to the poster'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={notifyName}
                      onChange={(e) => setNotifyName(e.target.value)}
                      placeholder="Your name"
                      className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
                    />
                    <input
                      type="email"
                      required
                      value={notifyEmail}
                      onChange={(e) => setNotifyEmail(e.target.value)}
                      placeholder="Your email"
                      className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={notifyText}
                    onChange={(e) => setNotifyText(e.target.value)}
                    placeholder="Share a quick detail so the poster can verify it's you..."
                    className="w-full p-3.5 rounded-xl border border-slate-200 bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNotifyForm(false)}
                      className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-ink-muted hover:bg-slate-200 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={notifyBusy || !notifyEmail.trim()}
                      className="min-h-[44px] px-5 rounded-xl bg-lost hover:bg-lost-hover text-white text-sm font-medium cursor-pointer disabled:opacity-60"
                    >
                      {notifyBusy ? 'Sending...' : 'Send alert'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Possible Matches */}
          {matches.length > 0 && (
            <section className="pt-5 border-t border-slate-200/70">
              <h3 className="text-base font-semibold text-ink">Possible matches</h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Open {isLost ? 'found' : 'lost'} items in {item.category} ranked by location and title overlap.
              </p>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                {matches.map(({ item: m, sameLocation }) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMatch(m)}
                    className="flex items-center gap-3 p-2.5 rounded-2xl bg-canvas hover:bg-slate-100 text-left transition-colors cursor-pointer min-h-[64px]"
                  >
                    <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0">
                      <ItemPhoto
                        src={m.photo}
                        alt={m.title}
                        category={m.category}
                        type={m.type}
                        iconClassName="w-5 h-5"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink truncate">{m.title}</p>
                      <p className="text-xs text-ink-muted truncate">
                        {m.location}
                        {sameLocation ? ' · Same spot' : ''}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Comments */}
          <section className="pt-5 border-t border-slate-200/70 space-y-4">
            <h3 className="text-base font-semibold text-ink">
              Comments <span className="text-ink-muted font-normal tabular-nums">({item.comments.length})</span>
            </h3>

            {item.comments.length === 0 ? (
              <p className="text-sm text-ink-muted">No comments yet. Leave a helpful clue or question below.</p>
            ) : (
              <ul className="space-y-3">
                {item.comments.map((c) => (
                  <li key={c.id} className="p-3.5 rounded-2xl bg-canvas">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-ink">{c.name}</span>
                      <span className="text-ink-muted tabular-nums">{timeAgo(c.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-sm text-ink whitespace-pre-wrap break-words">{c.text}</p>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={handleCommentSubmit} className="space-y-2.5 pt-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={commentName}
                  onChange={(e) => setCommentName(e.target.value)}
                  placeholder="Your name"
                  className="sm:col-span-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
                />
                <div className="sm:col-span-2 flex gap-2">
                  <textarea
                    ref={commentInputRef}
                    rows={1}
                    required
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Write a comment..."
                    className="flex-1 min-h-[44px] py-2.5 px-3.5 rounded-xl border border-slate-200 bg-white text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40 resize-none"
                  />
                  <button
                    type="submit"
                    disabled={commentBusy || !commentName.trim() || !commentText.trim()}
                    className="min-h-[44px] px-4 rounded-xl bg-lost hover:bg-lost-hover text-white text-sm font-medium cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    {commentBusy ? 'Posting...' : 'Post'}
                  </button>
                </div>
              </div>
            </form>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={confirmReport}
        title="Report this post?"
        message="This flags the post for campus admins to review. Are you sure you want to report it?"
        confirmLabel="Report post"
        tone="danger"
        busy={reportBusy}
        onConfirm={() => void handleConfirmReport()}
        onCancel={() => setConfirmReport(false)}
      />

      <ConfirmDialog
        open={confirmChat}
        title="Post alert to Google Chat?"
        message={
          savedChatSpace
            ? `Send details for "${item.title}" to the Google Chat space "${savedChatSpace.displayName}"?`
            : 'Select a Google Chat space in the Workspace tab first.'
        }
        confirmLabel={savedChatSpace ? 'Send message' : 'OK'}
        busy={chatBusy}
        onConfirm={() => {
          if (savedChatSpace) void handleConfirmChat();
          else setConfirmChat(false);
        }}
        onCancel={() => setConfirmChat(false)}
      />
    </div>
  );
}
