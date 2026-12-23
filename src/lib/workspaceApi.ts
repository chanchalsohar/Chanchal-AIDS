import {
  COMMENT_COLUMNS,
  ITEM_COLUMNS,
  type ChatSpace,
  type ConnectedSheetInfo,
  type CreateItemPayload,
  type DrivePhotoFile,
  type HoldingType,
  type Item,
  type ItemComment,
  type ItemStatus,
  type ItemType,
} from '../types';
import { CHAT_APP_CONSOLE_URL } from './firebaseAuth';
import { stripLeadingQuote } from './utils';

export class AuthExpiredError extends Error {
  constructor(message = 'Your Google session expired. Please sign in again.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

export class ChatConfigError extends Error {
  consoleUrl: string;
  constructor(message: string, consoleUrl = CHAT_APP_CONSOLE_URL) {
    super(message);
    this.name = 'ChatConfigError';
    this.consoleUrl = consoleUrl;
  }
}

const SHEET_STORAGE_KEY = 'clf_workspace_sheet_v1';
const FOLDER_STORAGE_KEY = 'clf_workspace_drive_folder_v1';
const CHAT_SPACE_STORAGE_KEY = 'clf_workspace_chat_space_v1';

export function getSavedSheet(): ConnectedSheetInfo | null {
  try {
    const raw = localStorage.getItem(SHEET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConnectedSheetInfo;
    return parsed?.spreadsheetId ? parsed : null;
  } catch {
    return null;
  }
}

export function saveConnectedSheet(info: ConnectedSheetInfo | null): void {
  try {
    if (info) localStorage.setItem(SHEET_STORAGE_KEY, JSON.stringify(info));
    else localStorage.removeItem(SHEET_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getSavedChatSpace(): ChatSpace | null {
  try {
    const raw = localStorage.getItem(CHAT_SPACE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ChatSpace;
    return parsed?.name ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSelectedChatSpace(space: ChatSpace | null): void {
  try {
    if (space) localStorage.setItem(CHAT_SPACE_STORAGE_KEY, JSON.stringify(space));
    else localStorage.removeItem(CHAT_SPACE_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

async function wsFetch(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    throw new AuthExpiredError();
  }
  return res;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    return data?.error?.message || fallback;
  } catch {
    return fallback;
  }
}

// ---------- GOOGLE SHEETS ----------

interface SheetMeta {
  properties?: { title?: string };
  sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
}

async function getSpreadsheetMeta(spreadsheetId: string, token: string): Promise<SheetMeta> {
  const res = await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties(sheetId,title)`,
    token
  );
  if (!res.ok) {
    const msg = await parseErrorMessage(res, 'Could not open this Google Sheet. Check the link and access.');
    throw new Error(msg);
  }
  return res.json();
}

async function ensureRequiredTabs(spreadsheetId: string, token: string): Promise<SheetMeta> {
  const meta = await getSpreadsheetMeta(spreadsheetId, token);
  const existingTitles = new Set((meta.sheets ?? []).map((s) => s.properties?.title));
  const missing: string[] = [];
  if (!existingTitles.has('Items')) missing.push('Items');
  if (!existingTitles.has('Comments')) missing.push('Comments');

  if (missing.length > 0) {
    const addRes = await wsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      token,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: missing.map((title) => ({
            addSheet: { properties: { title } },
          })),
        }),
      }
    );
    if (!addRes.ok) {
      throw new Error(await parseErrorMessage(addRes, 'Could not create Items/Comments tabs in the spreadsheet.'));
    }
  }

  // Ensure header rows exist on Items and Comments
  const checkRes = await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?ranges=Items!1:1&ranges=Comments!1:1`,
    token
  );
  if (checkRes.ok) {
    const batch = await checkRes.json();
    const itemHeader = batch?.valueRanges?.[0]?.values?.[0] ?? [];
    const commHeader = batch?.valueRanges?.[1]?.values?.[0] ?? [];
    const updates: Array<{ range: string; values: string[][] }> = [];
    if (itemHeader.length === 0) {
      updates.push({ range: 'Items!A1', values: [[...ITEM_COLUMNS]] });
    }
    if (commHeader.length === 0) {
      updates.push({ range: 'Comments!A1', values: [[...COMMENT_COLUMNS]] });
    }
    if (updates.length > 0) {
      await wsFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
        token,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ valueInputOption: 'RAW', data: updates }),
        }
      );
    }
  }

  return getSpreadsheetMeta(spreadsheetId, token);
}

export async function createLostFoundSpreadsheet(token: string): Promise<ConnectedSheetInfo> {
  const res = await wsFetch('https://sheets.googleapis.com/v4/spreadsheets', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      properties: { title: 'Campus Lost & Found Database' },
      sheets: [
        { properties: { title: 'Items', gridProperties: { frozenRowCount: 1 } } },
        { properties: { title: 'Comments', gridProperties: { frozenRowCount: 1 } } },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not create a new Google Sheet.'));
  }
  const created = await res.json();
  const spreadsheetId: string = created.spreadsheetId;

  await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          { range: 'Items!A1', values: [[...ITEM_COLUMNS]] },
          { range: 'Comments!A1', values: [[...COMMENT_COLUMNS]] },
        ],
      }),
    }
  );

  const info: ConnectedSheetInfo = {
    spreadsheetId,
    title: created?.properties?.title || 'Campus Lost & Found Database',
    url: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
  saveConnectedSheet(info);
  return info;
}

export async function connectExistingSpreadsheet(
  spreadsheetId: string,
  token: string
): Promise<ConnectedSheetInfo> {
  const meta = await ensureRequiredTabs(spreadsheetId, token);
  const info: ConnectedSheetInfo = {
    spreadsheetId,
    title: meta?.properties?.title || 'Connected Google Sheet',
    url: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
  saveConnectedSheet(info);
  return info;
}

function mapRows<T extends readonly string[]>(
  values: unknown[][],
  cols: T
): Array<{ rowNumber: number; record: Record<T[number], string> }> {
  return values
    .slice(1)
    .map((r, i) => {
      const record = {} as Record<T[number], string>;
      cols.forEach((col, j) => {
        (record as Record<string, string>)[col] = stripLeadingQuote(r?.[j] ?? '');
      });
      return { rowNumber: i + 2, record };
    })
    .filter((entry) => Boolean((entry.record as Record<string, string>).id));
}

export async function fetchWorkspaceItems(
  spreadsheetId: string,
  token: string,
  studentId: string,
  admin: boolean
): Promise<Item[]> {
  const res = await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?ranges=Items!A:T&ranges=Comments!A:F`,
    token
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not load items from Google Sheets.'));
  }
  const batch = await res.json();
  const itemRows: unknown[][] = batch?.valueRanges?.[0]?.values ?? [];
  const commentRows: unknown[][] = batch?.valueRanges?.[1]?.values ?? [];

  const parsedItems = mapRows(itemRows, ITEM_COLUMNS);
  const parsedComments = mapRows(commentRows, COMMENT_COLUMNS);

  const items: Item[] = parsedItems
    .filter((entry) => admin || entry.record.status !== 'hidden')
    .map((entry) => {
      const r = entry.record;
      const likesList = r.likedBy ? r.likedBy.split(',').filter(Boolean) : [];
      const comments: ItemComment[] = parsedComments
        .filter((c) => c.record.itemId === r.id)
        .map((c) => ({
          id: c.record.id,
          name: c.record.name,
          text: c.record.text,
          createdAt: c.record.createdAt,
          ...(admin ? { studentId: c.record.studentId } : {}),
        }));

      const item: Item = {
        id: r.id,
        type: (r.type === 'found' ? 'found' : 'lost') as ItemType,
        title: r.title,
        category: r.category,
        description: r.description,
        location: r.location,
        date: r.date,
        name: r.name,
        email: r.email,
        phone: r.phone,
        holding: (r.holding === 'with_me' || r.holding === 'submitted' ? r.holding : '') as HoldingType,
        place: r.place,
        department: r.department,
        photo: r.photo,
        status: (['open', 'returned', 'hidden'].includes(r.status) ? r.status : 'open') as ItemStatus,
        createdAt: r.createdAt,
        likes: likesList.length,
        liked: Boolean(studentId && likesList.includes(studentId)),
        comments,
        ...(admin ? { studentId: r.studentId, flags: Number(r.flags) || 0 } : {}),
      };
      return item;
    })
    .reverse();

  return items;
}

// ---------- GOOGLE DRIVE (Photos & Folder) ----------

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function getOrCreatePhotosFolder(token: string): Promise<string> {
  const cached = (() => {
    try {
      return localStorage.getItem(FOLDER_STORAGE_KEY);
    } catch {
      return null;
    }
  })();

  if (cached) {
    const check = await wsFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cached)}?fields=id,trashed`,
      token
    );
    if (check.ok) {
      const data = await check.json();
      if (data?.id && !data?.trashed) return data.id;
    }
  }

  // Search for existing folder created by this app
  const q = encodeURIComponent(
    "name = 'Campus Lost & Found Photos' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  );
  const searchRes = await wsFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`,
    token
  );
  if (searchRes.ok) {
    const found = await searchRes.json();
    if (found?.files?.[0]?.id) {
      try {
        localStorage.setItem(FOLDER_STORAGE_KEY, found.files[0].id);
      } catch {
        // ignore
      }
      return found.files[0].id;
    }
  }

  const createRes = await wsFetch('https://www.googleapis.com/drive/v3/files', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Campus Lost & Found Photos',
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(await parseErrorMessage(createRes, 'Could not create Drive folder for item photos.'));
  }
  const folder = await createRes.json();
  try {
    localStorage.setItem(FOLDER_STORAGE_KEY, folder.id);
  } catch {
    // ignore
  }
  return folder.id;
}

export async function uploadPhotoToDrive(
  base64Jpeg: string,
  title: string,
  token: string
): Promise<string> {
  const folderId = await getOrCreatePhotosFolder(token);
  const safeName = `${Date.now()}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'item'}.jpg`;

  const metadata = {
    name: safeName,
    mimeType: 'image/jpeg',
    parents: [folderId],
  };

  const boundary = '-------clf-boundary-' + Math.random().toString(36).slice(2);
  const headerPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: image/jpeg\r\n\r\n`;
  const footerPart = `\r\n--${boundary}--`;

  const encoder = new TextEncoder();
  const body = new Blob([
    encoder.encode(headerPart),
    base64ToUint8Array(base64Jpeg),
    encoder.encode(footerPart),
  ]);

  const uploadRes = await wsFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    token,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (!uploadRes.ok) {
    throw new Error(await parseErrorMessage(uploadRes, 'Photo upload to Google Drive failed.'));
  }
  const file = await uploadRes.json();

  // Grant link-view permission so other students can view the thumbnail
  await wsFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/permissions`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'reader', type: 'anyone' }),
    }
  ).catch(() => undefined);

  return `https://drive.google.com/thumbnail?id=${file.id}&sz=w800`;
}

export async function listAppDrivePhotos(token: string): Promise<DrivePhotoFile[]> {
  const q = encodeURIComponent("mimeType contains 'image/' and trashed = false");
  const res = await wsFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime desc&pageSize=30&fields=files(id,name,mimeType,createdTime,size,webViewLink,thumbnailLink)`,
    token
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not list photos from Google Drive.'));
  }
  const data = await res.json();
  return data?.files ?? [];
}

export async function trashDriveFile(fileId: string, token: string): Promise<void> {
  const res = await wsFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    token,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not remove file from Google Drive.'));
  }
}

// ---------- WORKSPACE SHEET MUTATIONS ----------

export async function createWorkspaceItem(
  spreadsheetId: string,
  token: string,
  payload: CreateItemPayload,
  studentId: string
): Promise<Item> {
  let photoUrl = '';
  if (payload.image) {
    photoUrl = await uploadPhotoToDrive(payload.image, payload.title, token);
  }

  const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const createdAt = new Date().toISOString();

  const rowValues = [
    id,
    payload.type,
    payload.title.trim(),
    payload.category,
    payload.description.trim(),
    payload.location,
    payload.date,
    payload.name.trim(),
    payload.email.trim(),
    payload.phone.trim(),
    payload.holding ?? '',
    payload.place?.trim() ?? '',
    payload.department?.trim() ?? '',
    photoUrl,
    'open',
    createdAt,
    studentId,
    payload.pin.trim(),
    '',
    '0',
  ];

  const res = await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/Items!A:T:append?valueInputOption=RAW`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: [rowValues] }),
    }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not save the report to Google Sheets.'));
  }

  return {
    id,
    type: payload.type,
    title: payload.title.trim(),
    category: payload.category,
    description: payload.description.trim(),
    location: payload.location,
    date: payload.date,
    name: payload.name.trim(),
    email: payload.email.trim(),
    phone: payload.phone.trim(),
    holding: (payload.holding ?? '') as HoldingType,
    place: payload.place?.trim() ?? '',
    department: payload.department?.trim() ?? '',
    photo: photoUrl,
    status: 'open',
    createdAt,
    likes: 0,
    liked: false,
    comments: [],
    studentId,
    flags: 0,
  };
}

async function findItemRow(
  spreadsheetId: string,
  token: string,
  itemId: string
): Promise<{ rowNumber: number; record: Record<(typeof ITEM_COLUMNS)[number], string> }> {
  const res = await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/Items!A:T`,
    token
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not read items from Google Sheets.'));
  }
  const data = await res.json();
  const rows = mapRows(data?.values ?? [], ITEM_COLUMNS);
  const found = rows.find((r) => r.record.id === itemId);
  if (!found) throw new Error('Item not found.');
  return found;
}

function columnIndexToLetter(index: number): string {
  let n = index;
  let s = '';
  while (n >= 0) {
    s = String.fromCharCode((n % 26) + 65) + s;
    n = Math.floor(n / 26) - 1;
  }
  return s;
}

async function updateItemCell(
  spreadsheetId: string,
  token: string,
  rowNumber: number,
  col: (typeof ITEM_COLUMNS)[number],
  value: string
): Promise<void> {
  const colIdx = ITEM_COLUMNS.indexOf(col);
  const colLetter = columnIndexToLetter(colIdx);
  const range = `Items!${colLetter}${rowNumber}`;
  const res = await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    token,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: [[value]] }),
    }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not update Google Sheet cell.'));
  }
}

export async function toggleWorkspaceLike(
  spreadsheetId: string,
  token: string,
  itemId: string,
  studentId: string
): Promise<void> {
  const { rowNumber, record } = await findItemRow(spreadsheetId, token, itemId);
  const likes = record.likedBy ? record.likedBy.split(',').filter(Boolean) : [];
  const next = likes.includes(studentId)
    ? likes.filter((id) => id !== studentId)
    : likes.concat(studentId);
  await updateItemCell(spreadsheetId, token, rowNumber, 'likedBy', next.join(','));
}

export async function addWorkspaceComment(
  spreadsheetId: string,
  token: string,
  itemId: string,
  name: string,
  text: string,
  studentId: string
): Promise<void> {
  const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const createdAt = new Date().toISOString();
  const res = await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/Comments!A:F:append?valueInputOption=RAW`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: [[id, itemId, name.trim(), text.trim(), createdAt, studentId]] }),
    }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Could not save comment to Google Sheets.'));
  }
}

export async function reportWorkspaceItem(
  spreadsheetId: string,
  token: string,
  itemId: string
): Promise<void> {
  const { rowNumber, record } = await findItemRow(spreadsheetId, token, itemId);
  const nextFlags = (Number(record.flags) || 0) + 1;
  await updateItemCell(spreadsheetId, token, rowNumber, 'flags', String(nextFlags));
}

export async function resolveWorkspaceItem(
  spreadsheetId: string,
  token: string,
  itemId: string,
  pin: string
): Promise<void> {
  const { rowNumber, record } = await findItemRow(spreadsheetId, token, itemId);
  if (String(record.pin).trim() !== String(pin).trim()) {
    throw new Error('Wrong PIN');
  }
  await updateItemCell(spreadsheetId, token, rowNumber, 'status', 'returned');
}

export async function updateWorkspaceItemStatus(
  spreadsheetId: string,
  token: string,
  itemId: string,
  status: ItemStatus
): Promise<void> {
  const { rowNumber } = await findItemRow(spreadsheetId, token, itemId);
  await updateItemCell(spreadsheetId, token, rowNumber, 'status', status);
}

async function deleteSheetRows(
  spreadsheetId: string,
  token: string,
  tabName: string,
  rowNumbersDesc: number[]
): Promise<void> {
  if (rowNumbersDesc.length === 0) return;
  const meta = await getSpreadsheetMeta(spreadsheetId, token);
  const sheetId = meta.sheets?.find((s) => s.properties?.title === tabName)?.properties?.sheetId;
  if (sheetId === undefined) throw new Error(`Tab "${tabName}" not found.`);

  const requests = rowNumbersDesc
    .slice()
    .sort((a, b) => b - a)
    .map((rowNum) => ({
      deleteDimension: {
        range: {
          sheetId,
          dimension: 'ROWS',
          startIndex: rowNum - 1,
          endIndex: rowNum,
        },
      },
    }));

  const res = await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests }),
    }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Could not delete row from ${tabName}.`));
  }
}

export async function deleteWorkspaceItem(
  spreadsheetId: string,
  token: string,
  itemId: string
): Promise<void> {
  const { rowNumber, record } = await findItemRow(spreadsheetId, token, itemId);

  // Move attached Drive photo to trash if it exists
  const photoMatch = String(record.photo).match(/id=([\w-]+)/);
  if (photoMatch?.[1]) {
    await trashDriveFile(photoMatch[1], token).catch(() => undefined);
  }

  // Delete comments linked to this item
  const commRes = await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/Comments!A:F`,
    token
  );
  if (commRes.ok) {
    const commData = await commRes.json();
    const commRows = mapRows(commData?.values ?? [], COMMENT_COLUMNS)
      .filter((c) => c.record.itemId === itemId)
      .map((c) => c.rowNumber);
    if (commRows.length > 0) {
      await deleteSheetRows(spreadsheetId, token, 'Comments', commRows);
    }
  }

  await deleteSheetRows(spreadsheetId, token, 'Items', [rowNumber]);
}

export async function deleteWorkspaceComment(
  spreadsheetId: string,
  token: string,
  commentId: string
): Promise<void> {
  const commRes = await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/Comments!A:F`,
    token
  );
  if (!commRes.ok) {
    throw new Error(await parseErrorMessage(commRes, 'Could not load comments from Google Sheets.'));
  }
  const commData = await commRes.json();
  const target = mapRows(commData?.values ?? [], COMMENT_COLUMNS).find((c) => c.record.id === commentId);
  if (!target) throw new Error('Comment not found.');
  await deleteSheetRows(spreadsheetId, token, 'Comments', [target.rowNumber]);
}

// ---------- GOOGLE CHAT ----------

export async function listChatSpaces(token: string): Promise<ChatSpace[]> {
  const res = await wsFetch('https://chat.googleapis.com/v1/spaces?pageSize=50', token);
  if (!res.ok) {
    const errText = await parseErrorMessage(res, 'Could not load Google Chat spaces.');
    if (res.status === 404 || /chat app not found|configure the app/i.test(errText)) {
      throw new ChatConfigError(
        'Google Chat app not found. To create a Chat app, turn on the Chat API and configure the app in the Google Cloud Console.'
      );
    }
    if (res.status === 403 || /workspace account|not supported|permission/i.test(errText)) {
      throw new ChatConfigError(
        'Google Chat requires a Business or Enterprise Google Workspace account (personal @gmail.com accounts are not supported).'
      );
    }
    throw new Error(errText);
  }
  const data = await res.json();
  const spaces: ChatSpace[] = (data?.spaces ?? []).map((s: Record<string, string>) => ({
    name: s.name,
    displayName: s.displayName || s.name,
    spaceType: s.spaceType,
    type: s.type,
  }));
  return spaces;
}

export async function postChatMessage(
  token: string,
  spaceName: string,
  text: string
): Promise<void> {
  const res = await wsFetch(
    `https://chat.googleapis.com/v1/${spaceName}/messages`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    }
  );
  if (!res.ok) {
    const errText = await parseErrorMessage(res, 'Could not send message to Google Chat.');
    if (res.status === 404 || /chat app not found|configure the app/i.test(errText)) {
      throw new ChatConfigError(
        'Google Chat app not found. Configure the Chat app in the Google Cloud Console before posting messages.'
      );
    }
    throw new Error(errText);
  }
}
