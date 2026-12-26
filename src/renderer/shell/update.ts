import { compareSemver, prettyVersion } from '../../shared/presets';
import type { UpdateState, UpdateStatus } from '../../shared/types';

export type UpdateTone = 'neutral' | 'accent' | 'violet' | 'success' | 'danger' | 'warning';

export function versionText(value?: string): string {
  if (!value) return '—';
  return 'v' + prettyVersion(value);
}

export function currentVersionOf(status: UpdateStatus, fallback?: string): string {
  return prettyVersion(status.currentVersion || fallback || '1.0.0');
}

export function hasNewerVersion(status: UpdateStatus): boolean {
  if (!status.latestVersion) return false;
  return compareSemver(status.latestVersion, status.currentVersion) > 0;
}

export function hasPendingUpdate(status: UpdateStatus): boolean {
  return status.state === 'available' || status.state === 'downloading' || status.state === 'downloaded';
}

/** Download progress is provided by the main process as a 0–100 percentage. */
export function progressPercent(status: UpdateStatus): number {
  const raw = Number(status.progress ?? 0);
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(100, raw));
}

export function updateStateLabel(state: UpdateState): string {
  switch (state) {
    case 'checking': return '正在检查';
    case 'available': return '发现新版本';
    case 'not-available': return '已是最新';
    case 'downloading': return '正在下载';
    case 'downloaded': return '等待重启';
    case 'error': return '更新失败';
    default: return '等待检查';
  }
}

export function updateStateTone(state: UpdateState): UpdateTone {
  switch (state) {
    case 'available': return 'accent';
    case 'downloading': return 'violet';
    case 'downloaded': return 'accent';
    case 'not-available': return 'success';
    case 'error': return 'danger';
    case 'checking': return 'accent';
    default: return 'neutral';
  }
}

export function formatReleaseDate(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
}

export function formatCheckedAt(iso?: string): string {
  if (!iso) return '尚未检查';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '尚未检查';
  return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function errorMessageOf(error: unknown, fallback = '操作未完成，请稍后重试。'): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
}
