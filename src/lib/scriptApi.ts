import type { ApiResponse, CreateItemPayload, Item, ItemStatus } from '../types';

const CUSTOM_API_URL_KEY = 'clf_custom_api_url';

export function getApiUrl(): string {
  const envUrl = String(import.meta.env.VITE_API_URL || '').trim();
  if (envUrl) return envUrl;
  try {
    return localStorage.getItem(CUSTOM_API_URL_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

export function setCustomApiUrl(url: string): void {
  try {
    const clean = url.trim();
    if (clean) localStorage.setItem(CUSTOM_API_URL_KEY, clean);
    else localStorage.removeItem(CUSTOM_API_URL_KEY);
  } catch {
    // ignore storage errors
  }
}

// POST with Content-Type: text/plain avoids CORS preflight on Google Apps Script
async function callScriptApi(payload: Record<string, unknown>, timeoutMs = 25000): Promise<ApiResponse> {
  const apiUrl = getApiUrl();
  if (!apiUrl) {
    return {
      ok: false,
      error: 'VITE_API_URL is not configured. Add your Google Apps Script Web App URL in .env or sign in with Google.',
    };
  }
  if (!navigator.onLine) {
    return { ok: false, error: 'You appear to be offline. Check your connection and try again.' };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await res.text();
    let json: ApiResponse;
    try {
      json = JSON.parse(text) as ApiResponse;
    } catch {
      return {
        ok: false,
        error: 'Unexpected response from the campus API. Verify your deployed Web App URL.',
      };
    }
    return json;
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError') {
      return { ok: false, error: 'The request timed out. Please try again.' };
    }
    return { ok: false, error: 'Could not reach the campus API. Please try again.' };
  } finally {
    window.clearTimeout(timer);
  }
}

// Student calls
export const scriptLogin = (studentId: string) =>
  callScriptApi({ action: 'login', studentId });

export const scriptListItems = (studentId: string): Promise<ApiResponse> =>
  callScriptApi({ action: 'list', studentId });

export const scriptCreateItem = (studentId: string, payload: CreateItemPayload) =>
  callScriptApi({ action: 'create', studentId, ...payload });

export const scriptToggleLike = (studentId: string, id: string) =>
  callScriptApi({ action: 'like', studentId, id });

export const scriptComment = (studentId: string, id: string, name: string, text: string) =>
  callScriptApi({ action: 'comment', studentId, id, name, text });

export const scriptReport = (studentId: string, id: string) =>
  callScriptApi({ action: 'report', studentId, id });

export const scriptResolve = (studentId: string, id: string, pin: string) =>
  callScriptApi({ action: 'resolve', studentId, id, pin });

export const scriptNotify = (
  studentId: string,
  id: string,
  name: string,
  email: string,
  text: string
) => callScriptApi({ action: 'notify', studentId, id, name, email, text });

// Admin calls
export const scriptAdminList = (key: string): Promise<ApiResponse> =>
  callScriptApi({ action: 'adminList', key });

export const scriptAdminStatus = (key: string, id: string, status: ItemStatus) =>
  callScriptApi({ action: 'adminStatus', key, id, status });

export const scriptAdminDelete = (key: string, id: string) =>
  callScriptApi({ action: 'adminDelete', key, id });

export const scriptAdminDeleteComment = (key: string, id: string) =>
  callScriptApi({ action: 'adminDeleteComment', key, id });

export function normalizeScriptItems(items: Item[] | undefined): Item[] {
  if (!Array.isArray(items)) return [];
  return items.map((x) => ({
    ...x,
    likes: Number(x.likes) || 0,
    liked: Boolean(x.liked),
    comments: Array.isArray(x.comments) ? x.comments : [],
    flags: x.flags !== undefined ? Number(x.flags) || 0 : undefined,
  }));
}
