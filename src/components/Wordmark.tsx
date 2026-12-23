interface WordmarkProps {
  inverted?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function Wordmark({ inverted = false, size = 'md' }: WordmarkProps) {
  const topClass = inverted ? 'text-white' : 'text-ink';
  const ampClass = inverted ? 'text-[#ffd8cc]' : 'text-found';
  const bottomClass = inverted ? 'text-white/95' : 'text-lost';

  const sizeClass =
    size === 'lg'
      ? 'text-[1.75rem] leading-[1.02]'
      : size === 'sm'
      ? 'text-[1rem] leading-[1.02]'
      : 'text-[1.2rem] leading-[1.02]';

  return (
    <span
      className={`inline-flex flex-col font-bold tracking-tight select-none whitespace-nowrap shrink-0 ${sizeClass}`}
      aria-label="Lost & Found"
    >
      <span className={topClass}>
        Lost <span className={`font-semibold ${ampClass}`}>&amp;</span>
      </span>
      <span className={bottomClass}>Found</span>
    </span>
  );
}
