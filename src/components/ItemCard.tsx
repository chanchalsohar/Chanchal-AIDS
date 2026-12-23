import { CheckCircle2, Heart, MessageCircle, Share2 } from 'lucide-react';
import type { Item } from '../types';
import { timeAgo } from '../lib/utils';
import { ItemPhoto } from './ItemPhoto';

interface ItemCardProps {
  item: Item;
  onLike: (item: Item) => void;
  onOpenDetails: (item: Item, focusComment?: boolean) => void;
  onShare: (item: Item) => void;
  likingId: string | null;
}

export function ItemCard({ item, onLike, onOpenDetails, onShare, likingId }: ItemCardProps) {
  const isLost = item.type === 'lost';
  const isReturned = item.status === 'returned';

  return (
    <article className="bg-surface rounded-3xl shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-elevated)] transition-shadow duration-200 overflow-hidden flex flex-col">
      {/* Media */}
      <button
        type="button"
        onClick={() => onOpenDetails(item)}
        className="relative aspect-[4/3] w-full overflow-hidden text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-lost"
        aria-label={`View details for ${item.title}`}
      >
        <ItemPhoto
          src={item.photo}
          alt={item.title}
          category={item.category}
          type={item.type}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div
          className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/55 via-black/15 to-transparent pointer-events-none"
          aria-hidden="true"
        />
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
          <span
            className={`px-3 py-1 rounded-full text-xs font-semibold tracking-wide shadow-xs ${
              isLost
                ? 'bg-lost text-white'
                : 'bg-found text-white'
            }`}
          >
            {isLost ? 'Lost' : 'Found'}
          </span>
          {isReturned && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-success text-white shadow-xs">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Returned
            </span>
          )}
        </div>
      </button>

      {/* Content */}
      <div className="p-5 flex-1 flex flex-col">
        <div className="text-xs text-ink-muted flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span>{item.category}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate max-w-[140px]">{item.location}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{timeAgo(item.createdAt) || item.date}</span>
        </div>

        <button
          type="button"
          onClick={() => onOpenDetails(item)}
          className="mt-1.5 text-left cursor-pointer focus-visible:outline-none focus-visible:underline"
        >
          <h3 className="text-base font-semibold text-ink line-clamp-2 leading-snug">
            {item.title}
          </h3>
        </button>

        <p className="mt-1.5 text-sm text-ink-muted line-clamp-2 leading-relaxed flex-1">
          {item.description}
        </p>

        {/* Actions */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-1">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onLike(item)}
              disabled={likingId === item.id}
              aria-pressed={item.liked}
              aria-label={item.liked ? 'Unlike item' : 'Like item'}
              className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                item.liked
                  ? 'text-found bg-found-soft'
                  : 'text-ink-muted hover:text-ink hover:bg-slate-100'
              }`}
            >
              <Heart className={`w-4 h-4 ${item.liked ? 'fill-current' : ''}`} aria-hidden="true" />
              <span className="tabular-nums">{item.likes}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenDetails(item, true)}
              aria-label={`Comments (${item.comments.length})`}
              className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              <span className="tabular-nums">{item.comments.length}</span>
            </button>

            <button
              type="button"
              onClick={() => onShare(item)}
              aria-label="Share item link"
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-ink-muted hover:text-ink hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onOpenDetails(item)}
            className="min-h-[44px] px-3.5 rounded-xl text-xs font-semibold text-lost hover:bg-lost-soft transition-colors cursor-pointer whitespace-nowrap"
          >
            Details
          </button>
        </div>
      </div>
    </article>
  );
}
