import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { APP_REPO_URL, prettyVersion } from '../../shared/presets';
import type { AppSettings, BootstrapData, FingerprintProfile, UpdateStatus } from '../../shared/types';

export type PageKey = 'dashboard' | 'environments' | 'proxies' | 'activity' | 'settings';
export type ToastKind = 'success' | 'error' | 'info';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
}

export interface AppContextValue {
  data: BootstrapData;
  loading: boolean;
  page: PageKey;
  navigate(page: PageKey, options?: { group?: string | null; newProfile?: boolean }): void;
  envGroupFilter: string | null;
  setEnvGroupFilter(group: string | null): void;
  refresh(): Promise<void>;
  resolvedTheme: 'dark' | 'light';
  openEnvEditor(profile?: FingerprintProfile | null): void;
  openUpdateCenter(): void;
  toast(message: string, kind?: ToastKind): void;
  confirm(options: ConfirmOptions): Promise<boolean>;
  openExternal(url: string): void;
}

/* -------------------------------------------------------------------------- */
/* Shell-only runtime state (editor, overlays, toasts). Kept separate so the   */
/* public AppContextValue consumed by every page stays unchanged.              */
/* -------------------------------------------------------------------------- */
export interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

export interface ConfirmRequest extends ConfirmOptions {
  id: number;
  resolve: (confirmed: boolean) => void;
}

export interface EnvEditorState {
  open: boolean;
  profile: FingerprintProfile | null;
}

export interface AppShellValue {
  editor: EnvEditorState;
  closeEnvEditor(): void;
  handleProfileSaved(profile: FingerprintProfile): void;
  updateCenterOpen: boolean;
  closeUpdateCenter(): void;
  toasts: ToastItem[];
  dismissToast(id: number): void;
  confirmRequest: ConfirmRequest | null;
  resolveConfirm(confirmed: boolean): void;
  applyUpdateStatus(status: UpdateStatus): void;
  patchSettings(patch: Partial<AppSettings>): void;
}

const EMPTY_DATA: BootstrapData = {
  profiles: [],
  proxies: [],
  activities: [],
  settings: { theme: 'dark', autoCheckUpdates: true },
  updateStatus: { state: 'idle', currentVersion: '1.0.0' },
  appInfo: {
    version: '1.0.0',
    electron: '',
    chrome: '',
    node: '',
    platform: '',
    arch: '',
    repoUrl: APP_REPO_URL,
    isPackaged: false,
    dataDir: ''
  },
  runningIds: []
};

export const AppContext = createContext<AppContextValue | null>(null);
const AppShellContext = createContext<AppShellValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside <AppProvider>');
  return value;
}

export function useAppShell(): AppShellValue {
  const value = useContext(AppShellContext);
  if (!value) throw new Error('useAppShell must be used inside <AppProvider>');
  return value;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<BootstrapData>(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState<PageKey>('dashboard');
  const [envGroupFilter, setEnvGroupFilter] = useState<string | null>(null);
  const [resolvedSystemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const [editor, setEditor] = useState<EnvEditorState>({ open: false, profile: null });
  const [updateCenterOpen, setUpdateCenterOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);

  const toastSeq = useRef(0);
  const toastTimers = useRef<Map<number, number>>(new Map());
  const confirmSeq = useRef(0);
  const confirmRef = useRef<ConfirmRequest | null>(null);
  const noticeAnnouncedRef = useRef<string | null>(null);

  /* ------------------------------- Toasts -------------------------------- */
  const dismissToast = useCallback((id: number) => {
    const timer = toastTimers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimers.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((message: string, kind: ToastKind = 'info') => {
    const text = (message ?? '').trim();
    if (!text) return;
    const id = ++toastSeq.current;
    setToasts((prev) => [...prev.slice(-3), { id, message: text, kind }]);
    const timer = window.setTimeout(() => {
      toastTimers.current.delete(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
    toastTimers.current.set(id, timer);
  }, []);

  /* ------------------------------ Confirm -------------------------------- */
  const resolveConfirm = useCallback((confirmed: boolean) => {
    const pending = confirmRef.current;
    if (!pending) return;
    confirmRef.current = null;
    setConfirmRequest(null);
    pending.resolve(confirmed);
  }, []);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise<boolean>((resolve) => {
      const previous = confirmRef.current;
      if (previous) previous.resolve(false);
      const request: ConfirmRequest = { ...options, id: ++confirmSeq.current, resolve };
      confirmRef.current = request;
      setConfirmRequest(request);
    });
  }, []);

  /* ------------------------------ Bootstrap ------------------------------ */
  useEffect(() => {
    let cancelled = false;
    if (typeof window === 'undefined' || !window.vela) {
      setLoading(false);
      return;
    }

    const unsubscribeData = window.vela.onDataChanged((next) => {
      if (!cancelled) setData(next);
    });
    const unsubscribeUpdate = window.vela.onUpdateStatus((status) => {
      if (!cancelled) setData((prev) => ({ ...prev, updateStatus: status }));
    });

    (async () => {
      try {
        const boot = await window.vela.bootstrap();
        if (cancelled) return;
        setData(boot);
        setLoading(false);

        const notice = boot.settings.installedNotice;
        if (notice && noticeAnnouncedRef.current !== notice) {
          noticeAnnouncedRef.current = notice;
          toast('已更新至 v' + prettyVersion(notice), 'success');
          setData((prev) => ({
            ...prev,
            settings: { ...prev.settings, installedNotice: undefined }
          }));
          try {
            const saved = await window.vela.settings.update({ installedNotice: '' });
            if (!cancelled) {
              setData((prev) => ({
                ...prev,
                settings: { ...prev.settings, ...saved, installedNotice: undefined }
              }));
            }
          } catch {
            /* 提示已展示；清理失败不打断进入应用 */
          }
        }
      } catch {
        if (cancelled) return;
        setLoading(false);
        toast('初始化失败，请重启 Vela 后重试', 'error');
      }
    })();

    return () => {
      cancelled = true;
      unsubscribeData?.();
      unsubscribeUpdate?.();
    };
  }, [toast]);

  /* --------------------------- Cleanup on exit --------------------------- */
  useEffect(() => {
    return () => {
      toastTimers.current.forEach((timer) => window.clearTimeout(timer));
      toastTimers.current.clear();
      const pending = confirmRef.current;
      confirmRef.current = null;
      pending?.resolve(false);
    };
  }, []);

  /* ------------------------- System theme tracking ----------------------- */
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(query.matches);
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'dark' | 'light' = data.settings.theme === 'system'
    ? (resolvedSystemDark ? 'dark' : 'light')
    : (data.settings.theme === 'light' ? 'light' : 'dark');

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  /* ------------------------------- Actions ------------------------------- */
  const refresh = useCallback(async () => {
    if (!window.vela) return;
    try {
      const next = await window.vela.bootstrap();
      setData(next);
    } catch {
      toast('同步数据失败，请稍后重试', 'error');
    }
  }, [toast]);

  const navigate = useCallback((nextPage: PageKey, options?: { group?: string | null; newProfile?: boolean }) => {
    if (options && Object.prototype.hasOwnProperty.call(options, 'group')) {
      setEnvGroupFilter(options.group ?? null);
    } else if (nextPage === 'environments') {
      setEnvGroupFilter(null);
    }
    setPage(nextPage);
    if (options?.newProfile) setEditor({ open: true, profile: null });
  }, []);

  const openEnvEditor = useCallback((profile?: FingerprintProfile | null) => {
    setEditor({ open: true, profile: profile ?? null });
  }, []);

  const closeEnvEditor = useCallback(() => {
    setEditor((prev) => (prev.open ? { ...prev, open: false } : prev));
  }, []);

  const handleProfileSaved = useCallback((profile: FingerprintProfile) => {
    setEditor((prev) => (prev.open ? { ...prev, profile } : prev));
  }, []);

  const openUpdateCenter = useCallback(() => setUpdateCenterOpen(true), []);
  const closeUpdateCenter = useCallback(() => setUpdateCenterOpen(false), []);

  const openExternal = useCallback((url: string) => {
    if (!url) return;
    try {
      Promise.resolve(window.vela?.app.openExternal(url)).catch(() => {
        toast('无法打开链接，请稍后重试', 'error');
      });
    } catch {
      toast('无法打开链接，请稍后重试', 'error');
    }
  }, [toast]);

  const applyUpdateStatus = useCallback((status: UpdateStatus) => {
    setData((prev) => ({ ...prev, updateStatus: status }));
  }, []);

  const patchSettings = useCallback((patch: Partial<AppSettings>) => {
    setData((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
  }, []);

  const appValue = useMemo<AppContextValue>(() => ({
    data,
    loading,
    page,
    navigate,
    envGroupFilter,
    setEnvGroupFilter,
    refresh,
    resolvedTheme,
    openEnvEditor,
    openUpdateCenter,
    toast,
    confirm,
    openExternal
  }), [
    data, loading, page, navigate, envGroupFilter, refresh, resolvedTheme,
    openEnvEditor, openUpdateCenter, toast, confirm, openExternal
  ]);

  const shellValue = useMemo<AppShellValue>(() => ({
    editor,
    closeEnvEditor,
    handleProfileSaved,
    updateCenterOpen,
    closeUpdateCenter,
    toasts,
    dismissToast,
    confirmRequest,
    resolveConfirm,
    applyUpdateStatus,
    patchSettings
  }), [
    editor, closeEnvEditor, handleProfileSaved, updateCenterOpen, closeUpdateCenter,
    toasts, dismissToast, confirmRequest, resolveConfirm, applyUpdateStatus, patchSettings
  ]);

  return (
    <AppContext.Provider value={appValue}>
      <AppShellContext.Provider value={shellValue}>{children}</AppShellContext.Provider>
    </AppContext.Provider>
  );
}
