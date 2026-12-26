import { useMemo } from 'react';
import type { ReactNode } from 'react';
import {
  AlertCircle, ArrowRight, CheckCircle2, CloudDownload, Download, ExternalLink, Laptop,
  PackageCheck, RefreshCw, RotateCcw, ScrollText, Sparkles
} from 'lucide-react';
import { formatBytes } from '../lib/format';
import { useApp, useAppShell } from '../state/AppContext';
import { useUpdateActions } from '../shell/useUpdateActions';
import {
  formatCheckedAt, formatReleaseDate, progressPercent, updateStateLabel, updateStateTone
} from '../shell/update';
import { Badge, Button, cx, Modal } from './ui';

type NoteBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: string[] };

function plainNoteText(value: string): string {
  return value.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').trim();
}

function parseReleaseNotes(notes?: string): NoteBlock[] {
  if (!notes || !notes.trim()) return [];
  const lines = notes.replace(/\r\n/g, '\n').split('\n');
  const blocks: NoteBlock[] = [];
  let currentList: string[] | null = null;
  const flushList = () => {
    if (currentList && currentList.length) blocks.push({ kind: 'list', items: currentList });
    currentList = null;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flushList(); continue; }
    const heading = line.match(/^#{1,6}\s*(.+)$/);
    if (heading) {
      flushList();
      blocks.push({ kind: 'heading', text: plainNoteText(heading[1]) });
      continue;
    }
    const bullet = line.match(/^[-*•]\s+(.+)$/);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    if (bullet || numbered) {
      if (!currentList) currentList = [];
      currentList.push(plainNoteText((bullet || numbered)![1]));
      continue;
    }
    flushList();
    blocks.push({ kind: 'paragraph', text: plainNoteText(line) });
  }
  flushList();
  return blocks;
}

function ReleaseNotes({ notes }: { notes?: string }) {
  const blocks = useMemo(() => parseReleaseNotes(notes), [notes]);
  if (!blocks.length) return null;
  return (
    <div className="update-notes">
      {blocks.map((block, index) => {
        if (block.kind === 'heading') return <h4 key={index} className="update-notes__heading">{block.text}</h4>;
        if (block.kind === 'list') {
          return (
            <ul key={index} className="update-notes__list">
              {block.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}
            </ul>
          );
        }
        return <p key={index} className="update-notes__paragraph">{block.text}</p>;
      })}
    </div>
  );
}

interface HeroCopy { icon: ReactNode; title: string; description: string; }

function heroCopy(effectiveState: string, latestVersion: string | undefined, currentVersion: string, assetName: string | undefined, errorMessage: string | null, progress: number): HeroCopy {
  switch (effectiveState) {
    case 'checking':
      return { icon: <RefreshCw size={20} className="ui-spin" />, title: '正在检查更新…', description: '正在连接发布频道，请稍候。' };
    case 'available':
      return {
        icon: <Sparkles size={20} />,
        title: latestVersion ? '新版本 v' + latestVersion + ' 已发布' : '发现新版本',
        description: '下载完成后，由你决定何时重启并安装。'
      };
    case 'not-available':
      return {
        icon: <CheckCircle2 size={20} />,
        title: '你正在使用最新版本',
        description: 'v' + currentVersion + ' 已是最新稳定版本，无需更新。'
      };
    case 'downloading':
      return {
        icon: <Download size={20} />,
        title: latestVersion ? '正在下载 v' + latestVersion : '正在下载更新',
        description: assetName ? assetName + ' · 已完成 ' + Math.round(progress) + '%' : '已完成 ' + Math.round(progress) + '%，请保持网络连接。'
      };
    case 'downloaded':
      return {
        icon: <PackageCheck size={20} />,
        title: latestVersion ? 'v' + latestVersion + ' 已准备就绪' : '更新已准备就绪',
        description: '重启 Vela 即可完成安装，更新将在退出后自动应用。'
      };
    case 'error':
      return {
        icon: <AlertCircle size={20} />,
        title: '更新未能完成',
        description: errorMessage || '检查更新时遇到问题，请稍后重试。'
      };
    default:
      return {
        icon: <CloudDownload size={20} />,
        title: '检查是否有新版本可用',
        description: 'Vela 会从 GitHub Releases 获取版本信息，由你决定何时下载与安装。'
      };
  }
}

export function UpdateCenter() {
  const { data } = useApp();
  const { updateCenterOpen, closeUpdateCenter } = useAppShell();
  const {
    status, currentVersion, latestVersion, effectiveState, checking, downloading, installing,
    installRequested, busy, errorMessage, check, download, install, openReleasePage
  } = useUpdateActions();

  const progress = progressPercent(status);
  const latestDisplay = latestVersion ?? (effectiveState === 'not-available' ? currentVersion : undefined);
  const hero = heroCopy(effectiveState, latestVersion, currentVersion, status.assetName, errorMessage, progress);
  const showAsNew = effectiveState === 'available' || effectiveState === 'downloading' || effectiveState === 'downloaded';
  const checkDisabled = downloading || installing || installRequested || effectiveState === 'downloaded' || (busy && !checking);
  const hasMeta = !!(status.releaseName || status.publishedAt || status.assetName);
  const notesEmptyText = effectiveState === 'idle'
    ? '检查更新后，这里会显示新版本的改进内容。'
    : effectiveState === 'checking'
      ? '正在获取发布说明…'
      : effectiveState === 'error'
        ? '暂时无法获取发布说明，请重试检查更新。'
        : '本次发布暂未附带详细说明。';
  const trimmedNotes = status.releaseNotes?.trim();
  const installError = effectiveState === 'downloaded' && !!errorMessage;

  return (
    <Modal
      open={updateCenterOpen}
      onClose={closeUpdateCenter}
      size="lg"
      className="update-modal"
      bodyClassName="update-modal__body"
      title={(
        <span className="update-heading">
          <span className="update-heading__icon"><Sparkles size={17} strokeWidth={2} /></span>
          <span>更新中心</span>
        </span>
      )}
      subtitle="保持 Vela 处于最新、最稳定的状态。"
      footer={(
        <div className="update-footer">
          <Button variant="ghost" size="sm" icon={<ExternalLink size={14} />} onClick={openReleasePage} className="update-footer__link">
            打开发布页
          </Button>
          <div className="update-footer__actions">
            {effectiveState !== 'error' && (
              <Button
                variant="secondary"
                icon={<RefreshCw size={15} />}
                loading={checking}
                disabled={checkDisabled}
                onClick={() => { void check(); }}
              >
                {checking ? '检查中…' : '检查更新'}
              </Button>
            )}
            {effectiveState === 'available' && (
              <Button variant="primary" icon={<Download size={15} />} onClick={() => { void download(); }}>
                下载更新
              </Button>
            )}
            {effectiveState === 'downloading' && (
              <Button variant="primary" icon={<Download size={15} />} loading disabled>
                下载中 {Math.round(progress)}%
              </Button>
            )}
            {effectiveState === 'downloaded' && (
              <Button
                variant="primary"
                icon={<RotateCcw size={15} />}
                loading={installing}
                disabled={installing}
                onClick={() => { void install(); }}
              >
                {installRequested ? '正在重启…' : installing ? '正在准备…' : '重启并更新'}
              </Button>
            )}
            {effectiveState === 'error' && (
              <Button variant="primary" icon={<RefreshCw size={15} />} onClick={() => { void check(); }}>
                重试
              </Button>
            )}
          </div>
        </div>
      )}
    >
      <div className="update-body">
        <div className={cx('update-hero', 'update-hero--' + effectiveState)}>
          <span className="update-hero__icon">{hero.icon}</span>
          <div className="update-hero__copy">
            <span className="update-hero__eyebrow">更新状态</span>
            <h3 className="update-hero__title">{hero.title}</h3>
            <p className="update-hero__desc">{hero.description}</p>
          </div>
          {effectiveState === 'downloading' && (
            <span className="update-hero__percent">{Math.round(progress)}<small>%</small></span>
          )}
        </div>

        {effectiveState === 'downloading' && (
          <div
            className="update-progress"
            role="progressbar"
            aria-label="更新下载进度"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
          >
            <span
              className={cx('update-progress__bar', progress <= 0 && 'is-indeterminate')}
              style={{ width: (progress <= 0 ? 32 : progress) + '%' }}
            />
          </div>
        )}

        <div className="update-versions">
          <div className="update-version-card update-version-card--current">
            <span className="update-version-card__label"><Laptop size={13} />当前版本</span>
            <strong className="update-version-card__value">v{currentVersion}</strong>
            <span className="update-version-card__meta">
              <Badge dot>已安装</Badge>
              <span>{data.appInfo.isPackaged ? '正式版' : '开发版'}</span>
            </span>
          </div>

          <div className="update-versions__arrow" aria-hidden="true">
            <span className="update-versions__line" />
            <span className="update-versions__arrow-icon"><ArrowRight size={15} /></span>
            <span className="update-versions__line" />
          </div>

          <div className={cx('update-version-card', 'update-version-card--latest', showAsNew && 'is-new')}>
            <span className="update-version-card__label"><Sparkles size={13} />最新版本</span>
            <strong className="update-version-card__value">{latestDisplay ? 'v' + latestDisplay : '—'}</strong>
            <span className="update-version-card__meta">
              <Badge tone={updateStateTone(effectiveState)} dot>{updateStateLabel(effectiveState)}</Badge>
              <span title={formatCheckedAt(status.checkedAt)}>
                {status.checkedAt ? '检查于 ' + formatCheckedAt(status.checkedAt) : '尚未检查'}
              </span>
            </span>
          </div>
        </div>

        {hasMeta && (
          <div className="update-meta">
            {status.releaseName && (
              <div className="update-meta__item update-meta__item--wide">
                <span>发布名称</span>
                <strong title={status.releaseName}>{status.releaseName}</strong>
              </div>
            )}
            <div className="update-meta__item">
              <span>发布时间</span>
              <strong>{formatReleaseDate(status.publishedAt)}</strong>
            </div>
            {status.assetName && (
              <div className="update-meta__item update-meta__item--wide">
                <span>安装包</span>
                <strong title={status.assetName}>
                  {status.assetName}{status.assetSize ? ' · ' + formatBytes(status.assetSize) : ''}
                </strong>
              </div>
            )}
          </div>
        )}

        <div className="update-notes-card">
          <div className="update-notes-card__head">
            <span className="update-notes-card__title"><ScrollText size={15} />发布说明</span>
            <span className="update-notes-card__name">Release Notes</span>
          </div>
          <div className="update-notes-card__body">
            {trimmedNotes ? <ReleaseNotes notes={status.releaseNotes} /> : <p className="update-notes__empty">{notesEmptyText}</p>}
          </div>
        </div>

        {effectiveState === 'downloaded' && (
          <div className="update-install-note">
            <span className="update-install-note__icon"><RotateCcw size={16} className={installing ? 'ui-spin' : undefined} /></span>
            <p>
              {installRequested
                ? '更新安装已启动，Vela 即将退出并自动重启。'
                : '安装时 Vela 将退出并自动重启；当前运行中的浏览器环境会被关闭，请先保存重要操作。'}
            </p>
          </div>
        )}

        {errorMessage && (
          <div className={cx('update-error', installError && 'update-error--inline')} role="alert">
            <span className="update-error__icon"><AlertCircle size={17} /></span>
            <div className="update-error__copy">
              <strong>{installError ? '无法启动安装' : '遇到了一个问题'}</strong>
              <p>{errorMessage}</p>
            </div>
            {effectiveState === 'error' && (
              <button type="button" className="update-error__retry" onClick={() => { void check(); }}>
                <RefreshCw size={13} />重试
              </button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
