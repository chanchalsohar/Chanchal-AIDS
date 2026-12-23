import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FolderKanban,
  Home,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Shield,
  SlidersHorizontal,
  Table2,
  WifiOff,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  CATEGORIES,
  LOCATIONS,
  type ActiveView,
  type AuthMode,
  type ChatSpace,
  type ConnectedSheetInfo,
  type CreateItemPayload,
  type Item,
  type ItemStatus,
  type ItemType,
  type ToastMessage,
} from './types';
import {
  clearCachedToken,
  googleLogout,
  googleSignIn,
  initAuth,
} from './lib/firebaseAuth';
import {
  addWorkspaceComment,
  createLostFoundSpreadsheet,
  createWorkspaceItem,
  deleteWorkspaceComment,
  deleteWorkspaceItem,
  fetchWorkspaceItems,
  getSavedChatSpace,
  getSavedSheet,
  postChatMessage,
  reportWorkspaceItem,
  resolveWorkspaceItem,
  toggleWorkspaceLike,
  updateWorkspaceItemStatus,
} from './lib/workspaceApi';
import {
  normalizeScriptItems,
  scriptAdminDelete,
  scriptAdminDeleteComment,
  scriptAdminList,
  scriptAdminStatus,
  scriptComment,
  scriptCreateItem,
  scriptListItems,
  scriptNotify,
  scriptReport,
  scriptResolve,
  scriptToggleLike,
} from './lib/scriptApi';
import { buildItemShareUrl, shareItemLink, timeAgo } from './lib/utils';
import { AuthScreen } from './components/AuthScreen';
import { Wordmark } from './components/Wordmark';
import { CategoryIcon } from './components/CategoryIcon';
import { ItemCard } from './components/ItemCard';
import { ItemPhoto } from './components/ItemPhoto';
import { ItemDetailsModal } from './components/ItemDetailsModal';
import { ReportFormModal } from './components/ReportFormModal';
import { AdminPanel } from './components/AdminPanel';
import { WorkspaceManager } from './components/WorkspaceManager';
import { PhotoZoomModal } from './components/PhotoZoomModal';
import { ToastStack } from './components/ToastStack';
import { FeedSkeletonGrid } from './components/Skeletons';

const SESSION_BT_KEY = 'clf_student_bt_id';
const PAGE_SIZE = 10;

function parseHashRoute(): { admin: boolean; itemId: string | null } {
  const hash = window.location.hash || '';
  if (hash === '#admin') return { admin: true, itemId: null };
  if (hash.startsWith('#item-')) {
    const raw = hash.slice(6);
    try {
      return { admin: false, itemId: decodeURIComponent(raw) || null };
    } catch {
      return { admin: false, itemId: raw || null };
    }
  }
  return { admin: false, itemId: null };
}

export default function App() {
  const initialRoute = useMemo(() => parseHashRoute(), []);

  // Auth state
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);
  const [googleNotice, setGoogleNotice] = useState<string | null>(null);

  const [studentId, setStudentId] = useState<string>(() => {
    try {
      return sessionStorage.getItem(SESSION_BT_KEY) || '';
    } catch {
      return '';
    }
  });
  // Admin key lives strictly in memory
  const [adminKey, setAdminKey] = useState<string | null>(null);

  // Workspace preferences
  const [connectedSheet, setConnectedSheet] = useState<ConnectedSheetInfo | null>(() => getSavedSheet());
  const [savedChatSpace, setSavedChatSpace] = useState<ChatSpace | null>(() => getSavedChatSpace());
  const [creatingSheet, setCreatingSheet] = useState(false);

  // Data state
  const [items, setItems] = useState<Item[]>([]);
  const [adminItems, setAdminItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Navigation & modals
  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [pendingItemId, setPendingItemId] = useState<string | null>(initialRoute.itemId);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [focusComment, setFocusComment] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportInitialType, setReportInitialType] = useState<ItemType>('lost');
  const [zoomPhoto, setZoomPhoto] = useState<{ src: string; alt: string } | null>(null);
  const [likingId, setLikingId] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ItemType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'returned'>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // UI state
  const [scrolled, setScrolled] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const feedReqIdRef = useRef(0);
  const adminReqIdRef = useRef(0);
  const feedSectionRef = useRef<HTMLElement | null>(null);

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleAuthExpired = useCallback(() => {
    clearCachedToken();
    setGoogleToken(null);
    setGoogleUser(null);
    setAuthMode(null);
    setGoogleNotice('Your Google session expired. Please sign in again.');
    pushToast('error', 'Session expired. Please sign in again.');
  }, [pushToast]);

  // Init Firebase Google Auth listener & restore BT ID session if present
  useEffect(() => {
    const storedBt = (() => {
      try {
        return sessionStorage.getItem(SESSION_BT_KEY) || '';
      } catch {
        return '';
      }
    })();

    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setGoogleUser(signedInUser);
        setGoogleToken(accessToken);
        setAuthMode('workspace');
        setIsCheckingAuth(false);
      },
      () => {
        setGoogleUser(null);
        setGoogleToken(null);
        if (storedBt && !initialRoute.admin) {
          setStudentId(storedBt);
          setAuthMode('script');
        } else {
          setAuthMode((prev) => (prev === 'script' ? 'script' : null));
        }
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, [initialRoute.admin]);

  // Track online/offline status
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Track scroll for compacting cards + sticky filter bar
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 140);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Listen to hash changes (#item-ID, #admin)
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashRoute();
      if (parsed.admin && !adminKey && authMode !== 'workspace') {
        setAuthMode(null);
      } else if (parsed.itemId) {
        if (authMode) setSelectedItemId(parsed.itemId);
        else setPendingItemId(parsed.itemId);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [adminKey, authMode]);

  // Load items (ignores stale responses)
  const loadFeed = useCallback(
    async (background = false) => {
      if (!authMode) return;
      if (authMode === 'workspace') {
        if (!googleToken || !connectedSheet) return;
      } else {
        if (!studentId) return;
      }

      const reqId = ++feedReqIdRef.current;
      if (background) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);

      try {
        if (authMode === 'workspace' && googleToken && connectedSheet) {
          const viewerId = googleUser?.uid || googleUser?.email || 'workspace-user';
          const list = await fetchWorkspaceItems(connectedSheet.spreadsheetId, googleToken, viewerId, false);
          if (reqId !== feedReqIdRef.current) return;
          setItems(list);
          // Also keep adminItems in sync for Workspace owner
          const fullList = await fetchWorkspaceItems(connectedSheet.spreadsheetId, googleToken, viewerId, true);
          if (reqId === feedReqIdRef.current) setAdminItems(fullList);
        } else if (authMode === 'script' && studentId) {
          const res = await scriptListItems(studentId);
          if (reqId !== feedReqIdRef.current) return;
          if (!res.ok) {
            setLoadError(res.error || 'Could not load campus reports.');
          } else {
            setItems(normalizeScriptItems(res.items));
          }
        }
      } catch (err) {
        if (reqId !== feedReqIdRef.current) return;
        if ((err as Error)?.name === 'AuthExpiredError') {
          handleAuthExpired();
          return;
        }
        setLoadError((err as Error)?.message || 'Failed to load reports.');
      } finally {
        if (reqId === feedReqIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [authMode, googleToken, googleUser, connectedSheet, studentId, handleAuthExpired]
  );

  const loadAdmin = useCallback(
    async (background = false) => {
      const reqId = ++adminReqIdRef.current;
      if (background) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);

      try {
        if (authMode === 'workspace' && googleToken && connectedSheet) {
          const viewerId = googleUser?.uid || googleUser?.email || 'workspace-user';
          const list = await fetchWorkspaceItems(connectedSheet.spreadsheetId, googleToken, viewerId, true);
          if (reqId === adminReqIdRef.current) setAdminItems(list);
        } else if (adminKey) {
          const res = await scriptAdminList(adminKey);
          if (reqId !== adminReqIdRef.current) return;
          if (!res.ok) setLoadError(res.error || 'Could not load admin list.');
          else setAdminItems(normalizeScriptItems(res.items));
        }
      } catch (err) {
        if (reqId !== adminReqIdRef.current) return;
        if ((err as Error)?.name === 'AuthExpiredError') {
          handleAuthExpired();
          return;
        }
        setLoadError((err as Error)?.message || 'Failed to load admin list.');
      } finally {
        if (reqId === adminReqIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [authMode, googleToken, googleUser, connectedSheet, adminKey, handleAuthExpired]
  );

  // Initial fetch on sign-in / sheet change
  useEffect(() => {
    if (adminKey && !authMode) return;
    if (adminKey && activeView === 'admin') {
      void loadAdmin(false);
    } else if (authMode === 'workspace' && googleToken && connectedSheet) {
      void loadFeed(false);
    } else if (authMode === 'script' && studentId) {
      void loadFeed(false);
    }
  }, [authMode, googleToken, connectedSheet, studentId, adminKey, activeView, loadFeed, loadAdmin]);

  // Open deep-linked #item-ID once logged in and items are loaded
  useEffect(() => {
    if (!pendingItemId || !authMode || items.length === 0) return;
    const found = items.find((i) => i.id === pendingItemId);
    if (found) {
      setSelectedItemId(found.id);
      setPendingItemId(null);
    }
  }, [pendingItemId, authMode, items]);

  // 30-second auto-refresh ONLY while tab is visible
  useEffect(() => {
    if (!authMode && !adminKey) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      if (activeView === 'admin' || (adminKey && authMode === 'script')) {
        void loadAdmin(true);
      } else if (activeView !== 'workspace') {
        void loadFeed(true);
      }
    }, 30000);
    return () => window.clearInterval(interval);
  }, [authMode, adminKey, activeView, loadFeed, loadAdmin]);

  // Auth Handlers
  const handleGoogleSignIn = async () => {
    setIsGoogleSigningIn(true);
    setGoogleNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setGoogleUser(result.user);
        setGoogleToken(result.accessToken);
        setAuthMode('workspace');
        setActiveView('home');
        pushToast('success', 'Signed in with Google.');
      }
    } catch {
      setGoogleNotice('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
    } finally {
      setIsGoogleSigningIn(false);
    }
  };

  const handleScriptStudentLogin = (sid: string) => {
    try {
      sessionStorage.setItem(SESSION_BT_KEY, sid);
    } catch {
      // ignore
    }
    setStudentId(sid);
    setAdminKey(null);
    setAuthMode('script');
    setActiveView('home');
  };

  const handleScriptAdminLogin = (key: string) => {
    setAdminKey(key);
    setAuthMode('script');
    setActiveView('admin');
  };

  const handleLogout = async () => {
    try {
      sessionStorage.removeItem(SESSION_BT_KEY);
    } catch {
      // ignore
    }
    if (authMode === 'workspace') {
      await googleLogout().catch(() => undefined);
    }
    setAuthMode(null);
    setGoogleUser(null);
    setGoogleToken(null);
    setStudentId('');
    setAdminKey(null);
    setItems([]);
    setAdminItems([]);
    setSelectedItemId(null);
    setActiveView('home');
    if (window.location.hash === '#admin') {
      window.history.replaceState(null, '', window.location.pathname);
    }
  };

  const handleQuickCreateSheet = async () => {
    if (!googleToken) return;
    setCreatingSheet(true);
    try {
      const info = await createLostFoundSpreadsheet(googleToken);
      setConnectedSheet(info);
      pushToast('success', 'Created Campus Lost & Found Database in Google Sheets.');
    } catch (err) {
      if ((err as Error)?.name === 'AuthExpiredError') handleAuthExpired();
      else pushToast('error', (err as Error)?.message || 'Could not create Google Sheet.');
    } finally {
      setCreatingSheet(false);
    }
  };

  // Item Mutations
  const currentActorId = authMode === 'workspace'
    ? (googleUser?.uid || googleUser?.email || 'workspace-user')
    : studentId;

  const handleCreateItem = async (payload: CreateItemPayload): Promise<boolean> => {
    try {
      if (authMode === 'workspace' && googleToken && connectedSheet) {
        await createWorkspaceItem(connectedSheet.spreadsheetId, googleToken, payload, currentActorId);
        pushToast('success', 'Report saved to Google Sheets.');
        await loadFeed(false);
        return true;
      }
      if (authMode === 'script' && studentId) {
        const res = await scriptCreateItem(studentId, payload);
        if (!res.ok) {
          pushToast('error', res.error || 'Could not submit report.');
          return false;
        }
        pushToast('success', 'Report posted!');
        await loadFeed(false);
        return true;
      }
      pushToast('error', 'Connect a Google Sheet first.');
      return false;
    } catch (err) {
      if ((err as Error)?.name === 'AuthExpiredError') handleAuthExpired();
      else pushToast('error', (err as Error)?.message || 'Could not submit report.');
      return false;
    }
  };

  const handleLike = async (item: Item) => {
    if (likingId === item.id) return;
    setLikingId(item.id);
    // Optimistic update
    setItems((prev) =>
      prev.map((x) =>
        x.id === item.id ? { ...x, liked: !x.liked, likes: Math.max(0, x.likes + (x.liked ? -1 : 1)) } : x
      )
    );
    try {
      if (authMode === 'workspace' && googleToken && connectedSheet) {
        await toggleWorkspaceLike(connectedSheet.spreadsheetId, googleToken, item.id, currentActorId);
      } else if (authMode === 'script' && studentId) {
        const res = await scriptToggleLike(studentId, item.id);
        if (!res.ok) throw new Error(res.error || 'Could not update like.');
      }
    } catch (err) {
      // Revert optimistic update
      setItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, liked: item.liked, likes: item.likes } : x))
      );
      if ((err as Error)?.name === 'AuthExpiredError') handleAuthExpired();
      else pushToast('error', (err as Error)?.message || 'Could not update like.');
    } finally {
      setLikingId(null);
    }
  };

  const handleComment = async (itemId: string, name: string, text: string): Promise<boolean> => {
    try {
      if (authMode === 'workspace' && googleToken && connectedSheet) {
        await addWorkspaceComment(connectedSheet.spreadsheetId, googleToken, itemId, name, text, currentActorId);
      } else if (authMode === 'script' && studentId) {
        const res = await scriptComment(studentId, itemId, name, text);
        if (!res.ok) {
          pushToast('error', res.error || 'Could not post comment.');
          return false;
        }
      }
      pushToast('success', 'Comment posted.');
      await loadFeed(true);
      return true;
    } catch (err) {
      if ((err as Error)?.name === 'AuthExpiredError') handleAuthExpired();
      else pushToast('error', (err as Error)?.message || 'Could not post comment.');
      return false;
    }
  };

  const handleReport = async (itemId: string) => {
    try {
      if (authMode === 'workspace' && googleToken && connectedSheet) {
        await reportWorkspaceItem(connectedSheet.spreadsheetId, googleToken, itemId);
      } else if (authMode === 'script' && studentId) {
        const res = await scriptReport(studentId, itemId);
        if (!res.ok) {
          pushToast('error', res.error || 'Could not report post.');
          return;
        }
      }
      pushToast('success', 'Post reported for admin review.');
      await loadFeed(true);
    } catch (err) {
      if ((err as Error)?.name === 'AuthExpiredError') handleAuthExpired();
      else pushToast('error', (err as Error)?.message || 'Could not report post.');
    }
  };

  const handleResolve = async (itemId: string, pin: string): Promise<boolean> => {
    try {
      if (authMode === 'workspace' && googleToken && connectedSheet) {
        await resolveWorkspaceItem(connectedSheet.spreadsheetId, googleToken, itemId, pin);
      } else if (authMode === 'script' && studentId) {
        const res = await scriptResolve(studentId, itemId, pin);
        if (!res.ok) {
          pushToast('error', res.error || 'Wrong PIN.');
          return false;
        }
      }
      pushToast('success', 'Marked as returned!');
      await loadFeed(true);
      return true;
    } catch (err) {
      if ((err as Error)?.name === 'AuthExpiredError') handleAuthExpired();
      else pushToast('error', (err as Error)?.message || 'Wrong PIN.');
      return false;
    }
  };

  const handleNotify = async (item: Item, name: string, email: string, text: string): Promise<boolean> => {
    try {
      if (authMode === 'script' && studentId) {
        const res = await scriptNotify(studentId, item.id, name, email, text);
        if (!res.ok) {
          pushToast('error', res.error || 'Could not send notification.');
          return false;
        }
        pushToast('success', 'Notification sent to the poster.');
        return true;
      }
      // In Google Workspace mode, post to Google Chat if a space is selected, otherwise open mailto
      if (authMode === 'workspace' && googleToken && savedChatSpace) {
        const body = `Alert for "${item.title}" (${item.type.toUpperCase()} - ${item.location})\nFrom: ${name || 'A student'} (${email})\n${text || 'Please check this report.'}\n${buildItemShareUrl(item.id)}`;
        await postChatMessage(googleToken, savedChatSpace.name, body);
        pushToast('success', `Alert sent to Google Chat space "${savedChatSpace.displayName}".`);
        return true;
      }
      const subject = encodeURIComponent(`Campus Lost & Found: ${item.title}`);
      const body = encodeURIComponent(`${name || 'A student'} (${email}) says:\n\n${text || 'Please contact me.'}`);
      window.location.href = `mailto:${encodeURIComponent(item.email)}?subject=${subject}&body=${body}`;
      pushToast('info', 'Opening your email app to notify the poster.');
      return true;
    } catch (err) {
      if ((err as Error)?.name === 'AuthExpiredError') handleAuthExpired();
      else pushToast('error', (err as Error)?.message || 'Could not send notification.');
      return false;
    }
  };

  const handleSendItemToChat = async (item: Item) => {
    if (!googleToken || !savedChatSpace) {
      pushToast('info', 'Select a Google Chat space in Workspace first.');
      return;
    }
    try {
      const msg = `${item.type === 'lost' ? 'LOST' : 'FOUND'}: ${item.title}\nCategory: ${item.category} | Location: ${item.location} | Date: ${item.date}\n${item.description}\nLink: ${buildItemShareUrl(item.id)}`;
      await postChatMessage(googleToken, savedChatSpace.name, msg);
      pushToast('success', `Posted "${item.title}" to "${savedChatSpace.displayName}".`);
    } catch (err) {
      if ((err as Error)?.name === 'AuthExpiredError') handleAuthExpired();
      else pushToast('error', (err as Error)?.message || 'Could not post to Google Chat.');
    }
  };

  const handleShare = async (item: Item) => {
    const result = await shareItemLink(item);
    if (result === 'copied') pushToast('success', 'Item link copied!');
    else if (result === 'failed') pushToast('error', 'Could not copy link.');
  };

  // Admin Mutations
  const handleAdminStatus = async (itemId: string, status: ItemStatus) => {
    try {
      if (authMode === 'workspace' && googleToken && connectedSheet) {
        await updateWorkspaceItemStatus(connectedSheet.spreadsheetId, googleToken, itemId, status);
      } else if (adminKey) {
        const res = await scriptAdminStatus(adminKey, itemId, status);
        if (!res.ok) {
          pushToast('error', res.error || 'Could not update status.');
          return;
        }
      }
      pushToast('success', `Status updated to ${status}.`);
      await loadAdmin(true);
    } catch (err) {
      if ((err as Error)?.name === 'AuthExpiredError') handleAuthExpired();
      else pushToast('error', (err as Error)?.message || 'Could not update status.');
    }
  };

  const handleAdminDeleteItem = async (itemId: string) => {
    try {
      if (authMode === 'workspace' && googleToken && connectedSheet) {
        await deleteWorkspaceItem(connectedSheet.spreadsheetId, googleToken, itemId);
      } else if (adminKey) {
        const res = await scriptAdminDelete(adminKey, itemId);
        if (!res.ok) {
          pushToast('error', res.error || 'Could not delete item.');
          return;
        }
      }
      pushToast('success', 'Post deleted.');
      await loadAdmin(true);
    } catch (err) {
      if ((err as Error)?.name === 'AuthExpiredError') handleAuthExpired();
      else pushToast('error', (err as Error)?.message || 'Could not delete item.');
    }
  };

  const handleAdminDeleteComment = async (commentId: string) => {
    try {
      if (authMode === 'workspace' && googleToken && connectedSheet) {
        await deleteWorkspaceComment(connectedSheet.spreadsheetId, googleToken, commentId);
      } else if (adminKey) {
        const res = await scriptAdminDeleteComment(adminKey, commentId);
        if (!res.ok) {
          pushToast('error', res.error || 'Could not delete comment.');
          return;
        }
      }
      pushToast('success', 'Comment deleted.');
      await loadAdmin(true);
    } catch (err) {
      if ((err as Error)?.name === 'AuthExpiredError') handleAuthExpired();
      else pushToast('error', (err as Error)?.message || 'Could not delete comment.');
    }
  };

  // Filtered Feed
  const effectiveStatusFilter = activeView === 'returned' ? 'returned' : statusFilter;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (locationFilter !== 'all' && item.location !== locationFilter) return false;
      if (effectiveStatusFilter !== 'all' && item.status !== effectiveStatusFilter) return false;
      if (dateFilter && String(item.date).slice(0, 10) !== dateFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [items, typeFilter, categoryFilter, locationFilter, effectiveStatusFilter, dateFilter, searchQuery]);

  const visibleItems = filteredItems.slice(0, visibleCount);
  const latestItems = items.slice(0, 8);
  const selectedItem = items.find((i) => i.id === selectedItemId) || null;

  const openReport = (type: ItemType) => {
    if (authMode === 'workspace' && !connectedSheet) {
      pushToast('info', 'Create or connect a Google Sheet first.');
      setActiveView('workspace');
      return;
    }
    setReportInitialType(type);
    setReportOpen(true);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setTypeFilter('all');
    setCategoryFilter('all');
    setLocationFilter('all');
    setStatusFilter('all');
    setDateFilter('');
    setVisibleCount(PAGE_SIZE);
  };

  const greetingName = googleUser?.displayName?.split(' ')[0] || 'there';

  // ---------- RENDER GATES ----------

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-4 p-6">
        <Wordmark size="lg" />
        <div className="w-8 h-8 rounded-full border-3 border-slate-200 border-t-lost animate-spin" aria-label="Checking session" />
      </div>
    );
  }

  if (!authMode) {
    return (
      <>
        <AuthScreen
          onGoogleSignIn={handleGoogleSignIn}
          isGoogleSigningIn={isGoogleSigningIn}
          googleNotice={googleNotice}
          onScriptStudentLogin={handleScriptStudentLogin}
          onScriptAdminLogin={handleScriptAdminLogin}
          initialAdminMode={initialRoute.admin}
          pendingItemNotice={Boolean(pendingItemId)}
        />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (activeView === 'admin') {
    return (
      <>
        <AdminPanel
          items={adminItems}
          loading={loading}
          refreshing={refreshing}
          error={loadError}
          onRefresh={() => loadAdmin(false)}
          onUpdateStatus={handleAdminStatus}
          onDeleteItem={handleAdminDeleteItem}
          onDeleteComment={handleAdminDeleteComment}
          onZoomPhoto={(src, alt) => setZoomPhoto({ src, alt })}
          onLogout={() => void handleLogout()}
          onBackToFeed={authMode === 'workspace' ? () => setActiveView('home') : undefined}
          onToast={pushToast}
        />
        <PhotoZoomModal
          src={zoomPhoto?.src || null}
          alt={zoomPhoto?.alt || ''}
          onClose={() => setZoomPhoto(null)}
        />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const hasActiveFilters =
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    locationFilter !== 'all' ||
    effectiveStatusFilter !== 'all' ||
    Boolean(dateFilter) ||
    Boolean(searchQuery.trim());

  return (
    <div className="min-h-screen bg-canvas pb-24 md:pb-12">
      {/* Desktop Top Bar (3-zone contract) */}
      <header className="hidden md:block sticky top-0 z-30 glass-bar border-b border-slate-200/70">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setActiveView('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="cursor-pointer whitespace-nowrap shrink-0"
          >
            <Wordmark size="sm" />
          </button>

          <nav className="flex items-center gap-6 text-sm font-medium text-ink-muted">
            <button
              type="button"
              onClick={() => setActiveView('home')}
              className={`min-h-[44px] cursor-pointer whitespace-nowrap shrink-0 hover:text-ink transition-colors ${
                activeView === 'home' ? 'text-lost font-semibold' : ''
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => setActiveView('returned')}
              className={`min-h-[44px] cursor-pointer whitespace-nowrap shrink-0 hover:text-ink transition-colors ${
                activeView === 'returned' ? 'text-lost font-semibold' : ''
              }`}
            >
              Returned
            </button>
            {authMode === 'workspace' && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveView('workspace')}
                  className={`min-h-[44px] cursor-pointer whitespace-nowrap shrink-0 hover:text-ink transition-colors ${
                    activeView === 'workspace' ? 'text-lost font-semibold' : ''
                  }`}
                >
                  Workspace
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('admin')}
                  className="min-h-[44px] cursor-pointer whitespace-nowrap shrink-0 hover:text-ink transition-colors"
                >
                  Admin
                </button>
              </>
            )}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openReport('lost')}
              className="min-h-[44px] px-4 rounded-xl bg-lost hover:bg-lost-hover text-white text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Report Item
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Log out"
              className="min-h-[44px] min-w-[44px] rounded-xl text-ink-muted hover:text-red-700 hover:bg-red-50 flex items-center justify-center cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Offline Banner */}
      {!isOnline && (
        <div className="bg-ink text-white text-xs py-2 px-4 flex items-center justify-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>You are offline. Changes cannot be saved until you reconnect.</span>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 space-y-6">
        {activeView === 'workspace' && authMode === 'workspace' && googleToken ? (
          <WorkspaceManager
            token={googleToken}
            connectedSheet={connectedSheet}
            savedChatSpace={savedChatSpace}
            onSheetChange={setConnectedSheet}
            onChatSpaceChange={setSavedChatSpace}
            onAuthExpired={handleAuthExpired}
            onToast={pushToast}
          />
        ) : (
          <>
            {/* Rounded blue header with greeting & search */}
            <section className="rounded-3xl bg-lost text-white p-5 sm:p-7 shadow-[var(--shadow-soft)] space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="md:hidden mb-2">
                    <Wordmark inverted size="sm" />
                  </div>
                  <h1 className="text-xl sm:text-2xl font-semibold leading-snug">
                    {activeView === 'returned' ? 'Returned items' : `Hi ${greetingName}, lost or found something?`}
                  </h1>
                  <p className="mt-1 text-xs sm:text-sm text-white/80">
                    {activeView === 'returned'
                      ? 'Items successfully reunited with their owners on campus.'
                      : 'Browse live reports, check possible matches, or post a new report in under a minute.'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void loadFeed(false)}
                    disabled={refreshing || loading}
                    aria-label="Refresh feed"
                    className="min-h-[44px] min-w-[44px] rounded-2xl bg-white/12 hover:bg-white/20 flex items-center justify-center cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-4 h-4 ${refreshing || loading ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    aria-label="Log out"
                    className="md:hidden min-h-[44px] min-w-[44px] rounded-2xl bg-white/12 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Search bar */}
              <div className="relative">
                <Search className="w-4 h-4 text-ink-subtle absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  placeholder="Search keys, ID card, earbuds, library..."
                  className="w-full min-h-[48px] pl-11 pr-10 rounded-2xl bg-white text-ink text-sm placeholder:text-ink-subtle focus:outline-none focus:ring-2 focus:ring-white/60 shadow-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="min-w-[40px] min-h-[40px] absolute right-1 top-1/2 -translate-y-1/2 rounded-xl text-ink-muted hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Workspace quick links on mobile */}
              {authMode === 'workspace' && (
                <div className="flex md:hidden items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setActiveView('workspace')}
                    className="min-h-[44px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <FolderKanban className="w-4 h-4" />
                    Drive &amp; Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('admin')}
                    className="min-h-[44px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Shield className="w-4 h-4" />
                    Admin
                  </button>
                </div>
              )}
            </section>

            {/* First-time Google Workspace sheet prompt (never fake data) */}
            {authMode === 'workspace' && !connectedSheet && (
              <section className="bg-surface rounded-3xl p-6 sm:p-8 shadow-[var(--shadow-soft)] flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-success-soft text-success flex items-center justify-center shrink-0">
                    <Table2 className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-lg font-semibold text-ink">Connect your Google Sheet to get started</h2>
                    <p className="mt-1 text-sm text-ink-muted max-w-xl leading-relaxed">
                      Create a fresh Campus Lost &amp; Found spreadsheet in your Google Drive or attach an existing sheet with <code className="font-mono text-xs">Items</code> and <code className="font-mono text-xs">Comments</code> tabs.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleQuickCreateSheet()}
                    disabled={creatingSheet}
                    className="min-h-[48px] px-5 rounded-xl bg-lost hover:bg-lost-hover text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    {creatingSheet ? 'Creating...' : 'Create Sheet'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('workspace')}
                    className="min-h-[48px] px-5 rounded-xl bg-slate-100 hover:bg-slate-200 text-ink text-sm font-medium cursor-pointer whitespace-nowrap"
                  >
                    Connect existing
                  </button>
                </div>
              </section>
            )}

            {/* Home-only controls */}
            {activeView === 'home' && (
              <>
                {/* Category chips */}
                <section aria-label="Filter by category" className="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto no-scrollbar">
                  <div className="flex items-center gap-2 pb-1">
                    <button
                      type="button"
                      onClick={() => {
                        setCategoryFilter('all');
                        setVisibleCount(PAGE_SIZE);
                      }}
                      className={`min-h-[44px] px-4 rounded-2xl text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        categoryFilter === 'all'
                          ? 'bg-ink text-white shadow-xs'
                          : 'bg-surface text-ink-muted hover:text-ink shadow-[var(--shadow-soft)]'
                      }`}
                    >
                      All
                    </button>
                    {CATEGORIES.map((cat) => {
                      const active = categoryFilter === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            setCategoryFilter(active ? 'all' : cat);
                            setVisibleCount(PAGE_SIZE);
                          }}
                          className={`min-h-[44px] px-4 rounded-2xl text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            active
                              ? 'bg-lost text-white shadow-xs'
                              : 'bg-surface text-ink-muted hover:text-ink shadow-[var(--shadow-soft)]'
                          }`}
                        >
                          <CategoryIcon category={cat} className="w-4 h-4" />
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Side-by-side I Lost / I Found action cards (smooth transform shrink on scroll) */}
                <section
                  aria-label="Report an item"
                  className="grid grid-cols-2 gap-3 sm:gap-5 origin-top transition-transform duration-200 ease-out"
                  style={{
                    transform: scrolled ? 'scale(0.96)' : 'scale(1)',
                    opacity: scrolled ? 0.92 : 1,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => openReport('lost')}
                    className="min-h-[116px] sm:min-h-[132px] p-5 sm:p-6 rounded-3xl bg-lost-soft hover:bg-[#e4ecf6] text-left shadow-[var(--shadow-soft)] transition-all cursor-pointer flex flex-col justify-between group"
                  >
                    <span className="w-11 h-11 rounded-2xl bg-lost text-white flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Search className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <div className="mt-3">
                      <p className="text-base sm:text-lg font-semibold text-lost-ink">I Lost</p>
                      <p className="text-xs text-lost-ink/75 hidden sm:block">Post a missing item report</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => openReport('found')}
                    className="min-h-[116px] sm:min-h-[132px] p-5 sm:p-6 rounded-3xl bg-found-soft hover:bg-[#fbe6e0] text-left shadow-[var(--shadow-soft)] transition-all cursor-pointer flex flex-col justify-between group"
                  >
                    <span className="w-11 h-11 rounded-2xl bg-found text-white flex items-center justify-center group-hover:scale-105 transition-transform">
                      <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <div className="mt-3">
                      <p className="text-base sm:text-lg font-semibold text-found-ink">I Found</p>
                      <p className="text-xs text-found-ink/75 hidden sm:block">Help return a found item</p>
                    </div>
                  </button>
                </section>

                {/* Latest thumbnail strip */}
                {latestItems.length > 0 && (
                  <section aria-label="Latest reports" className="space-y-3">
                    <div className="flex items-center justify-between gap-4">
                      <h2 className="text-base sm:text-lg font-semibold text-ink">Latest</h2>
                      <button
                        type="button"
                        onClick={() => {
                          resetFilters();
                          feedSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="min-h-[44px] px-2 text-sm font-medium text-lost hover:underline cursor-pointer whitespace-nowrap"
                      >
                        View all
                      </button>
                    </div>
                    <div className="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto no-scrollbar">
                      <div className="flex gap-3 pb-1">
                        {latestItems.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedItemId(item.id)}
                            className="w-32 sm:w-36 shrink-0 bg-surface rounded-2xl overflow-hidden shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-elevated)] transition-shadow text-left cursor-pointer"
                          >
                            <div className="aspect-square relative">
                              <ItemPhoto
                                src={item.photo}
                                alt={item.title}
                                category={item.category}
                                type={item.type}
                                iconClassName="w-8 h-8"
                              />
                              <span
                                className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-semibold text-white ${
                                  item.type === 'lost' ? 'bg-lost' : 'bg-found'
                                }`}
                              >
                                {item.type === 'lost' ? 'Lost' : 'Found'}
                              </span>
                            </div>
                            <div className="p-2.5">
                              <p className="text-xs font-medium text-ink truncate">{item.title}</p>
                              <p className="text-[11px] text-ink-muted truncate tabular-nums">
                                {timeAgo(item.createdAt) || item.location}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </section>
                )}
              </>
            )}

            {/* Sticky glass filter bar */}
            <div className="sticky top-0 md:top-16 z-20 -mx-4 px-4 sm:mx-0 sm:px-0 py-2">
              <div className="glass-bar rounded-2xl p-2.5 shadow-[var(--shadow-soft)] border border-slate-200/70 flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                    {(['all', 'lost', 'found'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          setTypeFilter(t);
                          setVisibleCount(PAGE_SIZE);
                        }}
                        className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer whitespace-nowrap ${
                          typeFilter === t
                            ? t === 'found'
                              ? 'bg-found text-white'
                              : t === 'lost'
                              ? 'bg-lost text-white'
                              : 'bg-surface text-ink shadow-xs'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowFiltersMobile((v) => !v)}
                    className="sm:hidden min-h-[44px] px-3 rounded-xl bg-slate-100 text-ink text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Filters
                  </button>
                </div>

                <div
                  className={`${
                    showFiltersMobile ? 'grid' : 'hidden sm:flex'
                  } grid-cols-2 sm:flex-wrap items-center gap-2 sm:ml-auto`}
                >
                  <select
                    aria-label="Filter by category"
                    value={categoryFilter}
                    onChange={(e) => {
                      setCategoryFilter(e.target.value);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-ink text-xs cursor-pointer"
                  >
                    <option value="all">All categories</option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by location"
                    value={locationFilter}
                    onChange={(e) => {
                      setLocationFilter(e.target.value);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-ink text-xs cursor-pointer"
                  >
                    <option value="all">All locations</option>
                    {LOCATIONS.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>

                  {activeView === 'home' && (
                    <select
                      aria-label="Filter by status"
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value as 'all' | 'open' | 'returned');
                        setVisibleCount(PAGE_SIZE);
                      }}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-ink text-xs cursor-pointer"
                    >
                      <option value="all">All statuses</option>
                      <option value="open">Open</option>
                      <option value="returned">Returned</option>
                    </select>
                  )}

                  <input
                    type="date"
                    aria-label="Filter by date"
                    value={dateFilter}
                    onChange={(e) => {
                      setDateFilter(e.target.value);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 bg-white text-ink text-xs tabular-nums"
                  />

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-lost hover:bg-lost-soft cursor-pointer whitespace-nowrap"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Feed */}
            <section ref={feedSectionRef} className="space-y-5">
              {loadError && (
                <div className="p-4 rounded-2xl bg-red-50 text-red-700 text-sm flex flex-wrap items-center justify-between gap-3" role="alert">
                  <span>{loadError}</span>
                  <button
                    type="button"
                    onClick={() => void loadFeed(false)}
                    className="min-h-[40px] px-4 rounded-xl bg-red-700 text-white text-xs font-medium cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              {loading && (authMode !== 'workspace' || connectedSheet) ? (
                <FeedSkeletonGrid />
              ) : filteredItems.length === 0 ? (
                authMode !== 'workspace' || connectedSheet ? (
                  <div className="bg-surface rounded-3xl p-10 text-center shadow-[var(--shadow-soft)] space-y-3">
                    <p className="text-base font-semibold text-ink">
                      {hasActiveFilters ? 'No items match your filters' : activeView === 'returned' ? 'No returned items yet' : 'No reports yet'}
                    </p>
                    <p className="text-sm text-ink-muted max-w-md mx-auto">
                      {hasActiveFilters
                        ? 'Try clearing a filter or broadening your search.'
                        : 'When students report a lost or found item, it will appear here in real time.'}
                    </p>
                    <div className="pt-2 flex flex-wrap justify-center gap-2.5">
                      {hasActiveFilters ? (
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="min-h-[44px] px-5 rounded-xl bg-slate-100 hover:bg-slate-200 text-ink text-sm font-medium cursor-pointer"
                        >
                          Clear filters
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openReport('lost')}
                            className="min-h-[44px] px-5 rounded-xl bg-lost hover:bg-lost-hover text-white text-sm font-medium cursor-pointer"
                          >
                            Report lost item
                          </button>
                          <button
                            type="button"
                            onClick={() => openReport('found')}
                            className="min-h-[44px] px-5 rounded-xl bg-found hover:bg-found-hover text-white text-sm font-medium cursor-pointer"
                          >
                            Report found item
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : null
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {visibleItems.map((item) => (
                      <ItemCard
                        key={item.id}
                        item={item}
                        likingId={likingId}
                        onLike={(it) => void handleLike(it)}
                        onOpenDetails={(it, focus) => {
                          setSelectedItemId(it.id);
                          setFocusComment(Boolean(focus));
                        }}
                        onShare={(it) => void handleShare(it)}
                      />
                    ))}
                  </div>

                  {filteredItems.length > visibleCount && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                        className="min-h-[48px] px-7 rounded-2xl bg-surface hover:bg-slate-50 text-ink text-sm font-semibold shadow-[var(--shadow-soft)] cursor-pointer tabular-nums"
                      >
                        Load more ({filteredItems.length - visibleCount} remaining)
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          </>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (Home, +, Returned) */}
      <nav
        aria-label="Primary navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 glass-bar border-t border-slate-200/80 pb-safe"
      >
        <div className="grid grid-cols-3 items-center h-16 px-4 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => {
              setActiveView('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
              activeView === 'home' ? 'text-lost' : 'text-ink-muted'
            }`}
          >
            <Home className="w-5 h-5" aria-hidden="true" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => openReport('lost')}
            aria-label="Report an item"
            className="mx-auto w-12 h-12 rounded-2xl bg-lost hover:bg-lost-hover text-white shadow-[var(--shadow-elevated)] flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
          >
            <Plus className="w-6 h-6" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveView('returned');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
              activeView === 'returned' ? 'text-lost' : 'text-ink-muted'
            }`}
          >
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            <span>Returned</span>
          </button>
        </div>
      </nav>

      {/* Modals */}
      <ItemDetailsModal
        item={selectedItem}
        allItems={items}
        authMode={authMode}
        savedChatSpace={savedChatSpace}
        focusCommentOnOpen={focusComment}
        defaultDisplayName={googleUser?.displayName || ''}
        defaultEmail={googleUser?.email || ''}
        onClose={() => {
          setSelectedItemId(null);
          setFocusComment(false);
          if (window.location.hash.startsWith('#item-')) {
            window.history.replaceState(null, '', window.location.pathname);
          }
        }}
        onSelectMatch={(match) => {
          setSelectedItemId(match.id);
          setFocusComment(false);
        }}
        onLike={handleLike}
        onComment={handleComment}
        onReport={handleReport}
        onResolve={handleResolve}
        onNotify={handleNotify}
        onSendToChat={authMode === 'workspace' ? handleSendItemToChat : undefined}
        onShare={(it) => void handleShare(it)}
        onZoomPhoto={(src, alt) => setZoomPhoto({ src, alt })}
      />

      <ReportFormModal
        open={reportOpen}
        initialType={reportInitialType}
        authMode={authMode}
        allItems={items}
        defaultName={googleUser?.displayName || ''}
        defaultEmail={googleUser?.email || ''}
        onClose={() => setReportOpen(false)}
        onSubmit={handleCreateItem}
        onSelectMatch={(match) => {
          setReportOpen(false);
          setSelectedItemId(match.id);
        }}
      />

      <PhotoZoomModal
        src={zoomPhoto?.src || null}
        alt={zoomPhoto?.alt || ''}
        onClose={() => setZoomPhoto(null)}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
