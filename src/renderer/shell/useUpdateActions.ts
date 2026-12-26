import { useCallback, useEffect, useRef, useState } from 'react';
import { APP_REPO_URL, prettyVersion } from '../../shared/presets';
import type { UpdateState } from '../../shared/types';
import { useApp, useAppShell } from '../state/AppContext';
import { errorMessageOf, versionText } from './update';

export type UpdateAction = 'check' | 'download' | 'install';

export interface UpdateActionsApi {
  status: ReturnType<typeof useApp>['data']['updateStatus'];
  currentVersion: string;
  latestVersion?: string;
  effectiveState: UpdateState;
  action: UpdateAction | null;
  checking: boolean;
  downloading: boolean;
  installing: boolean;
  installRequested: boolean;
  busy: boolean;
  errorMessage: string | null;
  check(): Promise<void>;
  download(): Promise<void>;
  install(): Promise<void>;
  openReleasePage(): void;
}

/**
 * Shared update workflow used by both the update center and the settings page.
 * Every call goes through window.vela.updates.* and applies the returned status.
 */
export function useUpdateActions(): UpdateActionsApi {
  const { data, toast, openExternal } = useApp();
  const { applyUpdateStatus } = useAppShell();
  const status = data.updateStatus;
  const [action, setAction] = useState<UpdateAction | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [installRequested, setInstallRequested] = useState(false);
  const lockRef = useRef(false);
  const mountedRef = useRef(true);
  const statusRef = useRef(status);
  statusRef.current = status;

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (status.state !== 'error' && status.state !== 'downloaded') setLocalError(null);
  }, [status.state, status.checkedAt]);

  const checking = action === 'check' || status.state === 'checking';
  const downloading = action === 'download' || status.state === 'downloading';
  const installing = action === 'install' || installRequested;
  const effectiveState: UpdateState = checking ? 'checking' : downloading ? 'downloading' : status.state;
  const busy = action !== null || installRequested || status.state === 'checking' || status.state === 'downloading';
  const errorMessage = checking || downloading
    ? null
    : (localError || (status.state === 'error' ? (status.error || '检查更新时发生未知错误，请稍后重试。') : null));

  const check = useCallback(async () => {
    if (lockRef.current) return;
    const current = statusRef.current;
    if (current.state === 'checking' || current.state === 'downloading' || current.state === 'downloaded') return;
    lockRef.current = true;
    setAction('check');
    setLocalError(null);
    try {
      const next = await window.vela.updates.check();
      applyUpdateStatus(next);
      if (next.state === 'available') {
        toast(next.latestVersion ? '发现新版本 ' + versionText(next.latestVersion) : '发现新版本', 'info');
      } else if (next.state === 'not-available') {
        toast('当前已是最新版本', 'success');
      } else if (next.state === 'error' && mountedRef.current) {
        setLocalError(next.error || '检查更新失败，请稍后重试。');
      }
    } catch (error) {
      const message = errorMessageOf(error, '检查更新失败，请稍后重试。');
      if (mountedRef.current) setLocalError(message);
      applyUpdateStatus({ ...statusRef.current, state: 'error', error: message, checkedAt: new Date().toISOString() });
    } finally {
      lockRef.current = false;
      if (mountedRef.current) setAction(null);
    }
  }, [applyUpdateStatus, toast]);

  const download = useCallback(async () => {
    if (lockRef.current) return;
    if (statusRef.current.state !== 'available') return;
    lockRef.current = true;
    setAction('download');
    setLocalError(null);
    try {
      const next = await window.vela.updates.download();
      applyUpdateStatus(next);
      if (next.state === 'downloaded') {
        toast('更新已下载，重启 Vela 即可完成安装', 'success');
      } else if (next.state === 'error' && mountedRef.current) {
        setLocalError(next.error || '下载更新失败，请稍后重试。');
      }
    } catch (error) {
      const message = errorMessageOf(error, '下载更新失败，请稍后重试。');
      if (mountedRef.current) setLocalError(message);
      applyUpdateStatus({ ...statusRef.current, state: 'error', error: message, checkedAt: new Date().toISOString() });
    } finally {
      lockRef.current = false;
      if (mountedRef.current) setAction(null);
    }
  }, [applyUpdateStatus, toast]);

  const install = useCallback(async () => {
    if (lockRef.current || installRequested) return;
    if (statusRef.current.state !== 'downloaded') return;
    lockRef.current = true;
    setAction('install');
    setLocalError(null);
    try {
      const result = await window.vela.updates.install();
      if (result.ok) {
        if (mountedRef.current) setInstallRequested(true);
      } else if (mountedRef.current) {
        setLocalError(result.error || '无法启动更新安装，请稍后重试。');
      }
    } catch (error) {
      if (mountedRef.current) setLocalError(errorMessageOf(error, '无法启动更新安装，请稍后重试。'));
    } finally {
      lockRef.current = false;
      if (mountedRef.current) setAction(null);
    }
  }, [installRequested]);

  const openReleasePage = useCallback(() => {
    const base = (data.appInfo.repoUrl || APP_REPO_URL).replace(/\/$/, '');
    openExternal(statusRef.current.releaseUrl || (base + '/releases'));
  }, [data.appInfo.repoUrl, openExternal]);

  return {
    status,
    currentVersion: prettyVersion(status.currentVersion || data.appInfo.version || '1.0.0'),
    latestVersion: status.latestVersion ? prettyVersion(status.latestVersion) : undefined,
    effectiveState,
    action,
    checking,
    downloading,
    installing,
    installRequested,
    busy,
    errorMessage,
    check,
    download,
    install,
    openReleasePage
  };
}
