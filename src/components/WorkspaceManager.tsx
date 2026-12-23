import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ExternalLink,
  FolderOpen,
  Link2,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Table2,
  Trash2,
} from 'lucide-react';
import type { ChatSpace, ConnectedSheetInfo, DrivePhotoFile } from '../types';
import {
  ChatConfigError,
  connectExistingSpreadsheet,
  createLostFoundSpreadsheet,
  listAppDrivePhotos,
  listChatSpaces,
  postChatMessage,
  saveConnectedSheet,
  saveSelectedChatSpace,
  trashDriveFile,
} from '../lib/workspaceApi';
import { CHAT_APP_CONSOLE_URL } from '../lib/firebaseAuth';
import { extractSpreadsheetId, formatBytes } from '../lib/utils';
import { ConfirmDialog } from './ConfirmDialog';

interface WorkspaceManagerProps {
  token: string;
  connectedSheet: ConnectedSheetInfo | null;
  savedChatSpace: ChatSpace | null;
  onSheetChange: (sheet: ConnectedSheetInfo | null) => void;
  onChatSpaceChange: (space: ChatSpace | null) => void;
  onAuthExpired: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function WorkspaceManager({
  token,
  connectedSheet,
  savedChatSpace,
  onSheetChange,
  onChatSpaceChange,
  onAuthExpired,
  onToast,
}: WorkspaceManagerProps) {
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [sheetBusy, setSheetBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);

  const [driveFiles, setDriveFiles] = useState<DrivePhotoFile[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [pendingDeleteFile, setPendingDeleteFile] = useState<DrivePhotoFile | null>(null);
  const [deleteFileBusy, setDeleteFileBusy] = useState(false);

  const [spaces, setSpaces] = useState<ChatSpace[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatConsoleUrl, setChatConsoleUrl] = useState<string | null>(null);
  const [chatMessage, setChatMessage] = useState('');
  const [confirmSendChat, setConfirmSendChat] = useState(false);
  const [sendingChat, setSendingChat] = useState(false);

  const handleApiError = useCallback(
    (err: unknown, setter: (msg: string) => void, fallback: string) => {
      if ((err as Error)?.name === 'AuthExpiredError') {
        onAuthExpired();
        return;
      }
      setter((err as Error)?.message || fallback);
    },
    [onAuthExpired]
  );

  const loadDrivePhotos = useCallback(async () => {
    setDriveLoading(true);
    setDriveError(null);
    try {
      const files = await listAppDrivePhotos(token);
      setDriveFiles(files);
    } catch (err) {
      handleApiError(err, setDriveError, 'Could not load Drive files.');
    } finally {
      setDriveLoading(false);
    }
  }, [token, handleApiError]);

  const loadChatSpaces = useCallback(async () => {
    setChatLoading(true);
    setChatError(null);
    setChatConsoleUrl(null);
    try {
      const result = await listChatSpaces(token);
      setSpaces(result);
    } catch (err) {
      if (err instanceof ChatConfigError) {
        setChatError(err.message);
        setChatConsoleUrl(err.consoleUrl);
      } else {
        handleApiError(err, setChatError, 'Could not load Google Chat spaces.');
      }
    } finally {
      setChatLoading(false);
    }
  }, [token, handleApiError]);

  useEffect(() => {
    void loadDrivePhotos();
    void loadChatSpaces();
  }, [loadDrivePhotos, loadChatSpaces]);

  const handleCreateSheet = async () => {
    setSheetBusy(true);
    setSheetError(null);
    try {
      const info = await createLostFoundSpreadsheet(token);
      onSheetChange(info);
      onToast('success', 'Created Campus Lost & Found Database in Google Sheets.');
    } catch (err) {
      handleApiError(err, setSheetError, 'Could not create spreadsheet.');
    } finally {
      setSheetBusy(false);
    }
  };

  const handleConnectSheet = async (e: FormEvent) => {
    e.preventDefault();
    setSheetError(null);
    const id = extractSpreadsheetId(sheetUrlInput);
    if (!id) {
      setSheetError('Paste a valid Google Sheet URL or spreadsheet ID.');
      return;
    }
    setSheetBusy(true);
    try {
      const info = await connectExistingSpreadsheet(id, token);
      onSheetChange(info);
      setSheetUrlInput('');
      onToast('success', `Connected "${info.title}".`);
    } catch (err) {
      handleApiError(err, setSheetError, 'Could not connect spreadsheet.');
    } finally {
      setSheetBusy(false);
    }
  };

  const handleDisconnectSheet = () => {
    saveConnectedSheet(null);
    onSheetChange(null);
    onToast('info', 'Disconnected spreadsheet from this browser.');
  };

  const handleConfirmDeleteDriveFile = async () => {
    if (!pendingDeleteFile) return;
    setDeleteFileBusy(true);
    try {
      await trashDriveFile(pendingDeleteFile.id, token);
      setDriveFiles((prev) => prev.filter((f) => f.id !== pendingDeleteFile.id));
      onToast('success', `Moved "${pendingDeleteFile.name}" to Drive trash.`);
      setPendingDeleteFile(null);
    } catch (err) {
      handleApiError(err, setDriveError, 'Could not delete Drive file.');
    } finally {
      setDeleteFileBusy(false);
    }
  };

  const handleSelectSpace = (spaceName: string) => {
    const found = spaces.find((s) => s.name === spaceName) || null;
    saveSelectedChatSpace(found);
    onChatSpaceChange(found);
    if (found) onToast('success', `Alerts space set to "${found.displayName}".`);
  };

  const handleConfirmSendChat = async () => {
    if (!savedChatSpace || !chatMessage.trim()) return;
    setSendingChat(true);
    try {
      await postChatMessage(token, savedChatSpace.name, chatMessage.trim());
      setChatMessage('');
      setConfirmSendChat(false);
      onToast('success', `Sent message to "${savedChatSpace.displayName}".`);
    } catch (err) {
      if (err instanceof ChatConfigError) {
        setChatError(err.message);
        setChatConsoleUrl(err.consoleUrl);
      } else {
        handleApiError(err, setChatError, 'Could not send message to Google Chat.');
      }
      setConfirmSendChat(false);
    } finally {
      setSendingChat(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div>
        <h2 className="text-2xl font-semibold text-ink">Google Workspace</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Manage your connected Google Sheets database, Google Drive item photos, and Google Chat alerts space.
        </p>
      </div>

      {/* 1. Google Sheets */}
      <section className="bg-surface rounded-3xl p-5 sm:p-6 shadow-[var(--shadow-soft)] space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-success-soft text-success flex items-center justify-center shrink-0">
              <Table2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-ink">Google Sheets Database</h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Stores reports and comments in <code className="font-mono">Items</code> and{' '}
                <code className="font-mono">Comments</code> tabs matching your <code className="font-mono">Code.gs</code> schema.
              </p>
            </div>
          </div>
        </div>

        {connectedSheet ? (
          <div className="p-4 rounded-2xl bg-success-soft flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-success-ink truncate">{connectedSheet.title}</p>
              <p className="text-xs text-success-ink/80 font-mono truncate">{connectedSheet.spreadsheetId}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={connectedSheet.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 rounded-xl bg-success hover:bg-success-ink text-white text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                Open Sheet
                <ExternalLink className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={handleDisconnectSheet}
                className="min-h-[44px] px-3.5 rounded-xl bg-white text-ink text-sm font-medium hover:bg-slate-100 cursor-pointer whitespace-nowrap"
              >
                Switch
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => void handleCreateSheet()}
              disabled={sheetBusy}
              className="min-h-[48px] px-5 rounded-xl bg-lost hover:bg-lost-hover text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {sheetBusy ? 'Creating...' : 'Create new Lost & Found Sheet'}
            </button>

            <form onSubmit={handleConnectSheet} className="pt-3 border-t border-slate-100 space-y-2">
              <label htmlFor="existing-sheet-url" className="block text-sm font-medium text-ink">
                Or connect an existing Google Sheet
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Link2 className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="existing-sheet-url"
                    type="text"
                    value={sheetUrlInput}
                    onChange={(e) => setSheetUrlInput(e.target.value)}
                    placeholder="Paste Google Sheet URL or ID"
                    className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 bg-canvas text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
                  />
                </div>
                <button
                  type="submit"
                  disabled={sheetBusy || !sheetUrlInput.trim()}
                  className="min-h-[44px] px-5 rounded-xl bg-ink hover:bg-slate-800 text-white text-sm font-medium cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  Connect Sheet
                </button>
              </div>
            </form>
          </div>
        )}

        {sheetError && (
          <div className="px-4 py-3 rounded-2xl bg-red-50 text-red-700 text-sm" role="alert">
            {sheetError}
          </div>
        )}
      </section>

      {/* 2. Google Drive */}
      <section className="bg-surface rounded-3xl p-5 sm:p-6 shadow-[var(--shadow-soft)] space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-lost-soft text-lost flex items-center justify-center shrink-0">
              <FolderOpen className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-ink">Google Drive Photos</h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Image files created by this app inside the <span className="font-medium">Campus Lost &amp; Found Photos</span> folder.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadDrivePhotos()}
            disabled={driveLoading}
            aria-label="Refresh Drive files"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${driveLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {driveError && (
          <div className="px-4 py-3 rounded-2xl bg-red-50 text-red-700 text-sm" role="alert">
            {driveError}
          </div>
        )}

        {driveLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((k) => (
              <div key={k} className="aspect-square rounded-2xl skeleton" />
            ))}
          </div>
        ) : driveFiles.length === 0 ? (
          <p className="text-sm text-ink-muted py-4">
            No uploaded photos yet. When you submit a report with a photo, it will appear here.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {driveFiles.map((file) => (
              <div
                key={file.id}
                className="flex items-center gap-3 p-3 rounded-2xl bg-canvas"
              >
                <img
                  src={file.thumbnailLink || `https://drive.google.com/thumbnail?id=${file.id}&sz=w200`}
                  alt={file.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover bg-slate-200 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-ink truncate">{file.name}</p>
                  <p className="text-[11px] text-ink-muted tabular-nums">
                    {formatBytes(file.size)}
                    {file.createdTime ? ` · ${new Date(file.createdTime).toLocaleDateString()}` : ''}
                  </p>
                </div>
                <div className="flex items-center shrink-0">
                  {file.webViewLink && (
                    <a
                      href={file.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${file.name} in Drive`}
                      className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-slate-200 flex items-center justify-center text-ink-muted"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setPendingDeleteFile(file)}
                    aria-label={`Move ${file.name} to trash`}
                    className="min-w-[40px] min-h-[40px] rounded-lg hover:bg-red-50 flex items-center justify-center text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Google Chat */}
      <section className="bg-surface rounded-3xl p-5 sm:p-6 shadow-[var(--shadow-soft)] space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-found-soft text-found flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-ink">Google Chat Alerts</h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Choose a space to post Lost &amp; Found alerts. Requires a Business or Enterprise Google Workspace account.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadChatSpaces()}
            disabled={chatLoading}
            aria-label="Refresh Google Chat spaces"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${chatLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {chatError && (
          <div className="p-4 rounded-2xl bg-warn-soft text-warn text-sm space-y-2" role="alert">
            <p>{chatError}</p>
            <a
              href={chatConsoleUrl || CHAT_APP_CONSOLE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold underline hover:opacity-80"
            >
              Open Google Chat API Configuration
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {!chatError && spaces.length > 0 && (
          <div className="space-y-4">
            <div>
              <label htmlFor="chat-space-select" className="block text-sm font-medium text-ink mb-1.5">
                Alerts space
              </label>
              <select
                id="chat-space-select"
                value={savedChatSpace?.name || ''}
                onChange={(e) => handleSelectSpace(e.target.value)}
                className="w-full sm:w-96 min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-canvas text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
              >
                <option value="">Select a space...</option>
                {spaces.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.displayName}
                  </option>
                ))}
              </select>
            </div>

            {savedChatSpace && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (chatMessage.trim()) setConfirmSendChat(true);
                }}
                className="space-y-2.5"
              >
                <label htmlFor="chat-broadcast" className="block text-sm font-medium text-ink">
                  Send announcement to {savedChatSpace.displayName}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="chat-broadcast"
                    type="text"
                    value={chatMessage}
                    onChange={(e) => setChatMessage(e.target.value)}
                    placeholder="e.g. Reminder: check Lost & Found desk near Main Gate..."
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-canvas text-ink text-sm focus:outline-none focus:ring-2 focus:ring-lost/40"
                  />
                  <button
                    type="submit"
                    disabled={!chatMessage.trim()}
                    className="min-h-[44px] px-5 rounded-xl bg-found hover:bg-found-hover text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <Send className="w-4 h-4" />
                    Send
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {!chatError && !chatLoading && spaces.length === 0 && (
          <p className="text-sm text-ink-muted">
            No Google Chat spaces were returned for this account. Create a space in Google Chat and click Refresh.
          </p>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingDeleteFile)}
        title="Move file to Google Drive trash?"
        message={
          pendingDeleteFile
            ? `Move "${pendingDeleteFile.name}" to your Google Drive trash? Any post displaying this photo will show a placeholder image.`
            : ''
        }
        confirmLabel="Move to trash"
        tone="danger"
        busy={deleteFileBusy}
        onConfirm={() => void handleConfirmDeleteDriveFile()}
        onCancel={() => setPendingDeleteFile(null)}
      />

      <ConfirmDialog
        open={confirmSendChat}
        title="Send Google Chat message?"
        message={
          savedChatSpace
            ? `Post this message to "${savedChatSpace.displayName}"?\n\n"${chatMessage.trim()}"`
            : ''
        }
        confirmLabel="Send message"
        busy={sendingChat}
        onConfirm={() => void handleConfirmSendChat()}
        onCancel={() => setConfirmSendChat(false)}
      />
    </div>
  );
}
