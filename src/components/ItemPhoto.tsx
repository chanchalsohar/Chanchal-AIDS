import { useState } from 'react';
import { CategoryIcon } from './CategoryIcon';

interface ItemPhotoProps {
  src?: string;
  alt: string;
  category: string;
  type: 'lost' | 'found';
  className?: string;
  iconClassName?: string;
  onClick?: () => void;
}

export function ItemPhoto({
  src,
  alt,
  category,
  type,
  className = 'w-full h-full object-cover',
  iconClassName = 'w-12 h-12',
  onClick,
}: ItemPhotoProps) {
  const [failed, setFailed] = useState(false);

  const isLost = type === 'lost';
  const fallbackBg = isLost
    ? 'bg-gradient-to-br from-[#e7eff8] via-[#eef3f9] to-[#dce6f4] text-lost'
    : 'bg-gradient-to-br from-[#fcebe6] via-[#fdf1ee] to-[#f8ddd5] text-found';

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 ${fallbackBg} w-full h-full`}
        role="img"
        aria-label={alt}
        onClick={onClick}
      >
        <CategoryIcon category={category} className={`${iconClassName} opacity-80`} />
        <span className="text-xs font-medium opacity-80 truncate max-w-[80%]">{category}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      onClick={onClick}
      className={className}
    />
  );
}
