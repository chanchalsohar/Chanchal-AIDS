import type { Item } from '../types';

export function normalizeBtId(raw: string): string {
  return String(raw || '').replace(/\s+/g, '').toUpperCase();
}

// Accepts 24BT, 25BT or 26BT followed by 3 or 4 digits (not all zeros)
export function isValidBtId(raw: string): boolean {
  const sid = normalizeBtId(raw);
  return /^(24|25|26)BT(?!0{3,4}$)\d{3,4}$/.test(sid);
}

// Helper for padding 3-digit BT IDs if someone calls strict Apps Script regex
export function formatBtIdForApi(raw: string): string {
  return normalizeBtId(raw);
}

export function timeAgo(iso: string): string {
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '';
  const clean = String(dateStr).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return dateStr;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function stripLeadingQuote(val: unknown): string {
  const s = String(val ?? '');
  return s.startsWith("'") ? s.slice(1) : s;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'near', 'from', 'lost', 'found', 'my', 'a', 'an', 'in', 'on', 'at', 'of', 'to', 'is',
]);

function extractWords(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

export interface ScoredMatch {
  item: Item;
  score: number;
  sameLocation: boolean;
  sharedWords: string[];
}

// Opposite type, same category, status open.
// Same location: +2. Each shared title word: +1. Top 3 above 0.
export function findPossibleMatches(
  target: { id?: string; type: 'lost' | 'found'; category: string; location: string; title: string },
  allItems: Item[]
): ScoredMatch[] {
  const targetWords = new Set(extractWords(target.title));
  const matches: ScoredMatch[] = [];

  for (const candidate of allItems) {
    if (candidate.id === target.id) continue;
    if (candidate.status !== 'open') continue;
    if (candidate.type === target.type) continue;
    if (!target.category || candidate.category !== target.category) continue;

    const sameLocation = Boolean(target.location && candidate.location === target.location);
    const candidateWords = new Set(extractWords(candidate.title));
    const sharedWords: string[] = [];
    for (const w of targetWords) {
      if (candidateWords.has(w)) sharedWords.push(w);
    }

    const score = (sameLocation ? 2 : 0) + sharedWords.length;
    if (score > 0) {
      matches.push({ item: candidate, score, sameLocation, sharedWords });
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, 3);
}

// Resize image client-side to max 800px JPEG, returning { base64, dataUrl }
export async function resizeImageToJpeg(
  file: File,
  maxDimension = 800,
  quality = 0.82
): Promise<{ base64: string; dataUrl: string }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxDimension || height > maxDimension) {
      if (width >= height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is not supported on this device.');

    // White background so transparent PNGs become clean JPEGs
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
    if (base64.length > 1_900_000) {
      const retryUrl = canvas.toDataURL('image/jpeg', 0.65);
      return {
        dataUrl: retryUrl,
        base64: retryUrl.replace(/^data:image\/jpeg;base64,/, ''),
      };
    }
    return { base64, dataUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function buildItemShareUrl(itemId: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#item-${encodeURIComponent(itemId)}`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function shareItemLink(item: Item): Promise<'shared' | 'copied' | 'failed'> {
  const url = buildItemShareUrl(item.id);
  const title = `Campus Lost & Found: ${item.title}`;
  const text = `${item.type === 'lost' ? 'Lost' : 'Found'} ${item.category} near ${item.location}`;

  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return 'shared';
    }
  }

  const copied = await copyToClipboard(url);
  return copied ? 'copied' : 'failed';
}

// Safely escape CSV cell and prevent formula injection (=, +, -, @)
function csvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function exportItemsToCsv(items: Item[]): void {
  const headers = [
    'ID',
    'Type',
    'Status',
    'Flags',
    'Title',
    'Category',
    'Location',
    'Date',
    'Description',
    'Holding',
    'Place',
    'Department',
    'Poster Name',
    'Poster Email',
    'Poster Phone',
    'Student ID',
    'Likes',
    'Comments Count',
    'Photo URL',
    'Created At',
  ];

  const rows = items.map((item) => [
    item.id,
    item.type,
    item.status,
    item.flags ?? 0,
    item.title,
    item.category,
    item.location,
    item.date,
    item.description,
    item.holding,
    item.place,
    item.department,
    item.name,
    item.email,
    item.phone,
    item.studentId ?? '',
    item.likes,
    item.comments.length,
    item.photo,
    item.createdAt,
  ]);

  const csvContent =
    '\uFEFF' + [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `campus-lost-and-found-${todayIsoDate()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

export function formatBytes(bytesStr?: string): string {
  const bytes = Number(bytesStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
