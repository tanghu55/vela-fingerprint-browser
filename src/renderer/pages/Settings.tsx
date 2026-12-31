import { useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle, ArrowUpRight, Check, CheckCircle2, CloudDownload, Database, Download, ExternalLink,
  Eye, EyeOff, FileDown, FileUp, Fingerprint, FolderOpen, HardDrive, Info, KeyRound, Layers,
  Lock, Monitor, Network, PackageCheck, Palette, RefreshCw, RotateCcw, ShieldCheck, Sparkles
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { APP_REPO_URL, prettyVersion } from '../../shared/presets';
import type { AppTheme } from '../../shared/types';
import { BrandMark } from '../components/BrandMark';
import { Badge, Button, cx, Field, IconButton, Input, Modal, Spinner, Toggle } from '../components/ui';
import { formatBytes } from '../lib/format';
import { useApp, useAppShell } from '../state/AppContext';
import { GithubIcon } from '../shell/icons';
import { useUpdateActions } from '../shell/useUpdateActions';
import {
  formatCheckedAt, formatReleaseDate, progressPercent, updateStateLabel, updateStateTone
} from '../shell/update';
import './Settings.css';

type SettingsTab = 'appearance' | 'updates' | 'data' | 'about';
type BackupMode = 'export' | 'import';

const TABS: { key: SettingsTab; label: string; icon: LucideIcon }[] = [
  { key: 'appearance', label: '外观', icon: Palette },
  { key: 'updates', label: '更新', icon: CloudDownload },
  { key: 'data', label: '数据与备份', icon: Database },
  { key: 'about', label: '关于', icon: Info }
];

const THEME_OPTIONS: { value: AppTheme; label: string; description: string }[] = [
  { value: 'dark', label: '深色', description: '墨黑蓝底与荧光青柠，专注而沉浸。' },
  { value: 'light', label: '浅色', description: '明亮通透，适合日间与强光空间。' },
  { value: 'system', label: '跟随系统', description: '随 macOS 外观自动切换深浅色。' }
];

const SWATCHES = [
  { name: '墨黑蓝', color: '#080b11' },
  { name: '荧光青柠', color: '#b9f36b' },
  { name: '鸢尾紫', color: '#8b7cf6' },
  { name: '青绿', color: '#44d7c4' }
];

function SectionIntro({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <header className="settings-intro">
      <div>
        <span className="settings-intro__eyebrow">{eyebrow}</span>
        <h2 className="settings-intro__title">{title}</h2>
        <p className="settings-intro__desc">{description}</p>
      </div>
    </header>
  );
}

function ThumbWindow({ mode }: { mode: 'dark' | 'light' }) {
  return (
    <span className={cx('theme-thumb__window', 'theme-thumb__window--' + mode)}>
      <span className="theme-thumb__side"><i /><i /><i /><i /></span>
      <span className="theme-thumb__main">
        <span className="theme-thumb__bar"><i /><i /></span>
        <span className="theme-thumb__hero"><i /><i /><i /></span>
        <span className="theme-thumb__tiles"><i /><i /><i /></span>
      </span>
    </span>
  );
}

function versionWithV(value?: string): string {
  if (!value) return '—';
  return 'v' + prettyVersion(value);
}

function summarizeNotes(notes?: string): string {
  if (!notes) return '';
  return notes
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.replace(/^#{1,6}\s*/, '').replace(/^[-*•]\s+/, '• ').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1'))
    .join('\n');
}

/* --------------------------------- Appearance ------------------------------ */
function AppearanceSection() {
  const { data, resolvedTheme, toast } = useApp();
  const { patchSettings } = useAppShell();
  const [themeSaving, setThemeSaving] = useState<AppTheme | null>(null);

  async function chooseTheme(next: AppTheme) {
    if (themeSaving || data.settings.theme === next) return;
    setThemeSaving(next);
    try {
      const saved = await window.vela.settings.update({ theme: next });
      patchSettings(saved);
      const label = THEME_OPTIONS.find((option) => option.value === next)?.label ?? next;
      toast('已切换为「' + label + '」外观', 'success');
    } catch {
      toast('外观设置保存失败，请稍后重试', 'error');
    } finally {
      setThemeSaving(null);
    }
  }

  return (
    <div className="settings-section">
      <SectionIntro
        eyebrow="APPEARANCE"
        title="外观"
        description="选择最舒适的界面色调。切换后立即生效，并同步到 Vela 的所有窗口。"
      />

      <div className="theme-grid" role="radiogroup" aria-label="主题模式">
        {THEME_OPTIONS.map((option) => {
          const selected = data.settings.theme === option.value;
          const saving = themeSaving === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={option.label + '主题'}
              className={cx('theme-option', 'theme-option--' + option.value, selected && 'is-selected')}
              disabled={themeSaving !== null && !saving}
              onClick={() => { void chooseTheme(option.value); }}
            >
              <span className={cx('theme-thumb', option.value === 'system' && 'theme-thumb--system')} aria-hidden="true">
                {option.value === 'system' ? (
                  <><ThumbWindow mode="dark" /><ThumbWindow mode="light" /></>
                ) : (
                  <ThumbWindow mode={option.value} />
                )}
              </span>
              <span className="theme-option__body">
                <span className="theme-option__title-row">
                  <span className="theme-option__name">{option.label}</span>
                  {saving
                    ? <Spinner size={15} className="theme-option__spinner" />
                    : selected ? <span className="theme-option__check"><Check size={12} strokeWidth={3} /></span> : null}
                </span>
                <span className="theme-option__desc">{option.description}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="settings-card settings-live">
        <div className="settings-live__copy">
          <span className="settings-live__kicker"><span className="settings-live__pulse" aria-hidden="true" />实时预览</span>
          <h3 className="settings-live__title">当前生效：{resolvedTheme === 'dark' ? '深色外观' : '浅色外观'}</h3>
          <p className="settings-live__desc">以墨黑蓝为底、青柠作引，叠加鸢尾紫与青绿的微光层次。同一套布局，只切换光线。</p>
          <div className="settings-swatches" aria-label="品牌色板">
            {SWATCHES.map((swatch) => (
              <span key={swatch.name} className="settings-swatch">
                <i style={{ background: swatch.color }} aria-hidden="true" />{swatch.name}
              </span>
            ))}
          </div>
        </div>
        <div className="settings-live__window" aria-hidden="true">
          <span className="slw__side">
            <span className="slw__brand"><i />Vela</span>
            <span className="slw__nav slw__nav--active"><i />工作台</span>
            <span className="slw__nav"><i />空间管理</span>
            <span className="slw__nav"><i />网络</span>
            <span className="slw__nav"><i />设置</span>
          </span>
          <span className="slw__main">
            <span className="slw__top"><i /><span className="slw__actions"><b /><b /></span></span>
            <span className="slw__hero"><i /><i /><b /></span>
            <span className="slw__cards"><i /><i /><i /></span>
            <span className="slw__row"><i /><b /><i /></span>
            <span className="slw__row slw__row--soft"><i /><b /><i /></span>
          </span>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- Updates -------------------------------- */
function UpdatesSection() {
  const { data, toast, openUpdateCenter } = useApp();
  const { patchSettings } = useAppShell();
  const {
    status, currentVersion, latestVersion, effectiveState, checking, downloading, installing,
    installRequested, busy, errorMessage, check, download, install, openReleasePage
  } = useUpdateActions();
  const [autoSaving, setAutoSaving] = useState(false);
  const progress = progressPercent(status);
  const notesSummary = summarizeNotes(status.releaseNotes);
  const autoCheck = data.settings.autoCheckUpdates;
  const pct = Math.round(progress);
  const assetSummary = [status.assetName, status.assetSize ? formatBytes(status.assetSize) : null].filter(Boolean).join(' · ');

  async function handleAutoCheck(next: boolean) {
    if (autoSaving) return;
    const previous = data.settings.autoCheckUpdates;
    setAutoSaving(true);
    patchSettings({ autoCheckUpdates: next });
    try {
      const saved = await window.vela.settings.update({ autoCheckUpdates: next });
      patchSettings(saved);
      toast(next ? '已开启自动检查更新' : '已关闭自动检查更新', 'success');
    } catch {
      patchSettings({ autoCheckUpdates: previous });
      toast('设置保存失败，请稍后重试', 'error');
    } finally {
      setAutoSaving(false);
    }
  }

  const headIcon = effectiveState === 'checking'
    ? <RefreshCw size={19} className="ui-spin" />
    : effectiveState === 'available'
      ? <Sparkles size={19} />
      : effectiveState === 'downloading'
        ? <Download size={19} />
        : effectiveState === 'downloaded'
          ? <PackageCheck size={19} />
          : effectiveState === 'not-available'
            ? <CheckCircle2 size={19} />
            : effectiveState === 'error'
              ? <AlertCircle size={19} />
              : <CloudDownload size={19} />;

  let box: React.ReactNode;
  if (effectiveState === 'checking') {
    box = (
      <>
        <div className="update-box__main">
          <span className="update-box__icon is-checking"><RefreshCw size={18} className="ui-spin" /></span>
          <div className="update-box__copy">
            <h3>正在检查更新…</h3>
            <p className="update-box__desc">正在连接发布频道，请稍候。</p>
          </div>
        </div>
        <Button variant="primary" loading disabled>检查中…</Button>
      </>
    );
  } else if (effectiveState === 'available') {
    box = (
      <>
        <div className="update-box__main">
          <span className="update-box__icon is-accent"><Sparkles size={18} /></span>
          <div className="update-box__copy">
            <div className="update-box__title-line">
              <h3>{latestVersion ? '新版本 v' + latestVersion + ' 已发布' : '发现新版本'}</h3>
              {status.releaseName && <Badge tone="accent">{status.releaseName}</Badge>}
            </div>
            <p className="update-box__desc">
              {status.publishedAt ? '发布于 ' + formatReleaseDate(status.publishedAt) : '已获取最新版本信息'}{assetSummary ? ' · ' + assetSummary : ''}
            </p>
            {notesSummary && <p className="update-box__notes">{notesSummary}</p>}
          </div>
        </div>
        <Button variant="primary" icon={<Download size={15} />} onClick={() => { void download(); }}>下载更新</Button>
      </>
    );
  } else if (effectiveState === 'downloading') {
    box = (
      <>
        <div className="update-box__main">
          <span className="update-box__icon is-violet"><Download size={18} /></span>
          <div className="update-box__copy">
            <div className="update-box__title-line">
              <h3>{latestVersion ? '正在下载 v' + latestVersion : '正在下载更新'}</h3>
              <span className="update-box__percent">{pct}%</span>
            </div>
            <div className="settings-progress" role="progressbar" aria-label="更新下载进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <span className={cx('settings-progress__bar', progress <= 0 && 'is-indeterminate')} style={{ width: (progress <= 0 ? 32 : progress) + '%' }} />
            </div>
            <p className="update-box__desc">{assetSummary || '下载完成后，可自行选择重启安装的时间。'}</p>
          </div>
        </div>
        <Button variant="primary" loading disabled>下载中 {pct}%</Button>
      </>
    );
  } else if (effectiveState === 'downloaded') {
    box = (
      <>
        <div className="update-box__main">
          <span className="update-box__icon is-accent"><PackageCheck size={18} /></span>
          <div className="update-box__copy">
            <h3>{latestVersion ? 'v' + latestVersion + ' 已准备就绪' : '更新已准备就绪'}</h3>
            <p className="update-box__desc">重启 Vela 即可完成安装。应用将退出并自动重启，当前运行中的空间会被关闭。</p>
            {errorMessage && <p className="update-box__error" role="alert"><AlertCircle size={13} />{errorMessage}</p>}
          </div>
        </div>
        <Button
          variant="primary"
          icon={<RotateCcw size={15} />}
          loading={installing}
          disabled={installing}
          onClick={() => { void install(); }}
        >
          {installRequested ? '正在重启…' : installing ? '正在准备…' : '重启并更新'}
        </Button>
      </>
    );
  } else if (effectiveState === 'error') {
    box = (
      <>
        <div className="update-box__main">
          <span className="update-box__icon is-danger"><AlertCircle size={18} /></span>
          <div className="update-box__copy">
            <h3>更新未能完成</h3>
            <p className="update-box__error" role="alert">{errorMessage || '请稍后重试检查更新。'}</p>
          </div>
        </div>
        <Button variant="primary" icon={<RefreshCw size={14} />} onClick={() => { void check(); }}>重试</Button>
      </>
    );
  } else {
    const isLatest = effectiveState === 'not-available';
    box = (
      <>
        <div className="update-box__main">
          <span className={cx('update-box__icon', isLatest ? 'is-success' : 'is-idle')}>
            {isLatest ? <CheckCircle2 size={18} /> : <CloudDownload size={18} />}
          </span>
          <div className="update-box__copy">
            <h3>{isLatest ? '当前已是最新版本' : '尚未检查更新'}</h3>
            <p className="update-box__desc">
              {isLatest ? 'v' + currentVersion + ' 已是最新稳定版，无需更新。' : '点击检查更新，获取最新版本与发布说明。'}
            </p>
          </div>
        </div>
        <Button variant="primary" icon={<RefreshCw size={15} />} onClick={() => { void check(); }}>检查更新</Button>
      </>
    );
  }

  return (
    <div className="settings-section">
      <SectionIntro
        eyebrow="UPDATES"
        title="软件更新"
        description="检查、下载并安装 Vela 的新版本。更新只会在你确认后下载，并由你决定何时重启安装。"
      />

      <div className="settings-card update-panel">
        <div className="update-panel__head">
          <div className="update-panel__identity">
            <span className={cx('update-panel__icon', 'update-panel__icon--' + effectiveState)}>{headIcon}</span>
            <div className="update-panel__copy">
              <span className="update-panel__eyebrow">当前版本</span>
              <div className="update-panel__version-row">
                <strong>v{currentVersion}</strong>
                <Badge tone={updateStateTone(effectiveState)} dot>{updateStateLabel(effectiveState)}</Badge>
              </div>
              <p>{data.appInfo.isPackaged ? '正式发行版' : '开发预览版'} · {status.checkedAt ? '上次检查 ' + formatCheckedAt(status.checkedAt) : '尚未检查更新'}</p>
            </div>
          </div>
          <div className="update-panel__links">
            <Button variant="ghost" size="sm" icon={<ExternalLink size={14} />} onClick={openReleasePage}>打开发布页</Button>
            <Button variant="secondary" size="sm" icon={<ArrowUpRight size={14} />} onClick={openUpdateCenter}>更新中心</Button>
          </div>
        </div>
        <div className={cx('update-box', 'update-box--' + effectiveState)}>{box}</div>
      </div>

      <div className="settings-card settings-toggle-row">
        <span className="settings-toggle-row__icon"><RefreshCw size={17} /></span>
        <div className="settings-toggle-row__copy">
          <h3>自动检查更新</h3>
          <p>在后台静默检查新版本，不会自动下载或安装；发现新版本时会在更新中心提示。</p>
        </div>
        <Toggle
          checked={autoCheck}
          disabled={autoSaving}
          onChange={(next) => { void handleAutoCheck(next); }}
          label={<span className="settings-toggle-row__state">{autoCheck ? '已开启' : '已关闭'}</span>}
        />
      </div>

      <p className="settings-footnote"><Info size={13} />更新包由 GitHub Releases 提供。下载完成后，由你确认何时重启并安装。</p>
    </div>
  );
}

/* ------------------------------- Data & backup ----------------------------- */
function DataSection() {
  const { data, toast, refresh } = useApp();
  const [backupMode, setBackupMode] = useState<BackupMode | null>(null);
  const lastModeRef = useRef<BackupMode>('export');
  if (backupMode) lastModeRef.current = backupMode;
  const mode = backupMode ?? lastModeRef.current;
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [dirBusy, setDirBusy] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const exporting = mode === 'export';
  const dataDir = data.appInfo.dataDir;

  function openBackup(next: BackupMode) {
    lastModeRef.current = next;
    setBackupMode(next);
    setPassword('');
    setShowPassword(false);
    setBackupError(null);
    setBackupBusy(false);
  }

  function closeBackup() {
    if (backupBusy) return;
    setBackupMode(null);
    setBackupError(null);
    setPassword('');
    setShowPassword(false);
  }

  function focusPassword(select = false) {
    window.setTimeout(() => {
      passwordRef.current?.focus();
      if (select) passwordRef.current?.select();
    }, 40);
  }

  async function handleBackupSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!backupMode || backupBusy) return;
    setBackupBusy(true);
    setBackupError(null);
    const options = password ? { password } : {};
    try {
      if (backupMode === 'export') {
        const result = await window.vela.backup.export(options);
        if (result.canceled) { setBackupMode(null); return; }
        if (result.error) { setBackupError(result.error); return; }
        setBackupMode(null);
        toast(result.encrypted ? '加密备份已导出' : '未加密备份已导出', 'success');
      } else {
        const result = await window.vela.backup.import(options);
        if (result.ok) {
          setBackupMode(null);
          toast(typeof result.imported === 'number' ? '已成功导入 ' + result.imported + ' 个空间' : '备份已成功导入', 'success');
          void refresh();
          return;
        }
        if (result.code === 'CANCELED') { setBackupMode(null); return; }
        if (result.code === 'PASSWORD_REQUIRED') {
          setBackupError('该备份已加密，请输入导出时设置的备份密码。');
          focusPassword();
          return;
        }
        if (result.code === 'INVALID_PASSWORD') {
          setBackupError('密码不正确，请重新输入。');
          focusPassword(true);
          return;
        }
        if (result.code === 'INVALID_FILE') {
          setBackupError(result.message || '备份文件无效或已损坏，请选择由 Vela 导出的备份文件。');
          return;
        }
        setBackupError(result.message || '导入备份失败，请稍后重试。');
      }
    } catch (error) {
      setBackupError(error instanceof Error && error.message ? error.message : (backupMode === 'export' ? '导出备份失败，请稍后重试。' : '导入备份失败，请稍后重试。'));
    } finally {
      setBackupBusy(false);
    }
  }

  async function handleOpenDataDir() {
    if (dirBusy) return;
    setDirBusy(true);
    try {
      await window.vela.data.openDir();
    } catch {
      toast('无法打开数据目录，请稍后重试', 'error');
    } finally {
      setDirBusy(false);
    }
  }

  const stats: { label: string; value: number; icon: LucideIcon }[] = [
    { label: '浏览器空间', value: data.profiles.length, icon: Layers },
    { label: '代理节点', value: data.proxies.length, icon: Network },
    { label: '操作记录', value: data.activities.length, icon: Database },
    { label: '运行中', value: data.runningIds.length, icon: Monitor }
  ];

  return (
    <div className="settings-section">
      <SectionIntro
        eyebrow="DATA & BACKUP"
        title="数据与备份"
        description="Vela 采用本地优先的数据管理。你可以随时导出备份、恢复配置，或直接打开本机数据目录。"
      />

      <div className="backup-grid">
        <article className="settings-card backup-card">
          <span className="backup-card__icon backup-card__icon--export"><FileDown size={19} /></span>
          <div className="backup-card__body">
            <h3>导出备份</h3>
            <p>打包保存空间、代理与操作记录，便于迁移或留存。</p>
          </div>
          <Button variant="secondary" onClick={() => openBackup('export')}>导出备份</Button>
        </article>
        <article className="settings-card backup-card">
          <span className="backup-card__icon backup-card__icon--import"><FileUp size={19} /></span>
          <div className="backup-card__body">
            <h3>导入备份</h3>
            <p>从备份文件恢复空间与代理配置，可安全合并到当前数据。</p>
          </div>
          <Button variant="secondary" onClick={() => openBackup('import')}>导入备份</Button>
        </article>
      </div>

      <div className="settings-card backup-explain">
        <span className="backup-explain__icon"><Lock size={16} /></span>
        <div>
          <h3>加密备份与未加密备份</h3>
          <p><strong>加密备份</strong>需要设置密码，导入时凭同一密码解密，适合跨设备迁移；<strong>未加密备份</strong>不设密码、内容为可读明文，仅建议保存在可信的本机位置。</p>
        </div>
      </div>

      <div className="settings-card data-card">
        <div className="data-card__head">
          <div className="data-card__title">
            <span className="data-card__icon"><HardDrive size={18} /></span>
            <div className="data-card__copy">
              <h3>本机数据</h3>
              <p className="data-card__path" title={dataDir || undefined}>{dataDir || '数据目录将在首次启动后创建'}</p>
            </div>
          </div>
          <Button variant="secondary" size="sm" icon={<FolderOpen size={15} />} loading={dirBusy} onClick={() => { void handleOpenDataDir(); }}>
            打开数据目录
          </Button>
        </div>
        <div className="data-stats">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.label} className="data-stat">
                <span className="data-stat__icon"><Icon size={15} /></span>
                <div><strong>{stat.value}</strong><span>{stat.label}</span></div>
              </div>
            );
          })}
        </div>
      </div>

      <Modal
        open={backupMode !== null}
        onClose={closeBackup}
        size="sm"
        className="backup-modal"
        bodyClassName="backup-modal__body"
        closeOnBackdrop={!backupBusy}
        title={exporting ? '导出备份' : '导入备份'}
        subtitle={exporting ? '将空间、代理与操作记录保存为一个备份文件。' : '从备份文件恢复空间与代理配置。'}
        footer={(
          <>
            <Button variant="secondary" onClick={closeBackup} disabled={backupBusy}>取消</Button>
            <Button
              variant="primary"
              type="submit"
              form="backup-form"
              loading={backupBusy}
              icon={exporting ? <FileDown size={15} /> : <FileUp size={15} />}
            >
              {exporting ? (backupBusy ? '正在导出…' : '选择位置并导出') : (backupBusy ? '正在导入…' : '选择文件并导入')}
            </Button>
          </>
        )}
      >
        <form id="backup-form" className="backup-form" onSubmit={(event) => { void handleBackupSubmit(event); }}>
          <div className="backup-form__art" aria-hidden="true">
            <span className="backup-form__art-icon">{exporting ? <FileDown size={22} /> : <FileUp size={22} />}</span>
            <span className="backup-form__art-lock"><Lock size={12} /></span>
          </div>
          <p className="backup-form__lead">
            {exporting ? '为备份设置一个密码；也可以留空，直接导出未加密备份。' : '如果备份由密码保护，请输入导出时设置的密码；未加密备份可直接导入。'}
          </p>
          <Field
            label={<span className="backup-form__label">备份密码<span className="backup-form__optional">可选</span></span>}
            htmlFor="backup-password"
            error={backupError ?? undefined}
            hint={exporting ? '设置密码后，导入时必须输入同一密码。' : '留空表示备份未加密。'}
          >
            <div className="password-input">
              <span className="password-input__icon"><KeyRound size={15} /></span>
              <Input
                ref={passwordRef}
                id="backup-password"
                autoFocus
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => { setPassword(event.target.value); if (backupError) setBackupError(null); }}
                placeholder={exporting ? '设置备份密码（可留空）' : '输入备份密码（可留空）'}
                autoComplete={exporting ? 'new-password' : 'current-password'}
                spellCheck={false}
                disabled={backupBusy}
                aria-invalid={!!backupError}
              />
              <IconButton
                type="button"
                size="sm"
                label={showPassword ? '隐藏密码' : '显示密码'}
                className="password-input__toggle"
                disabled={backupBusy}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </IconButton>
            </div>
          </Field>
          <div className={cx('backup-form__note', exporting && password && 'is-encrypted')}>
            {exporting ? <Lock size={14} /> : <ShieldCheck size={14} />}
            <p>
              {exporting
                ? (password ? '已设置密码：将导出加密备份，导入时需要同一密码。' : '未设置密码：将导出未加密备份，内容为可读明文，请妥善保管。')
                : '备份文件仅在本机处理，不会上传到任何服务器。'}
            </p>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* ----------------------------------- About --------------------------------- */
function AboutSection() {
  const { data, openExternal } = useApp();
  const { appInfo } = data;
  const repoUrl = appInfo.repoUrl || APP_REPO_URL;
  const version = versionWithV(appInfo.version || data.updateStatus.currentVersion || '1.0.0');
  const runtime = [
    { label: '应用版本', value: version },
    { label: 'Electron', value: versionWithV(appInfo.electron) },
    { label: 'Chromium', value: versionWithV(appInfo.chrome) },
    { label: 'Node.js', value: versionWithV(appInfo.node) }
  ];
  const features: { icon: LucideIcon; title: string; description: string }[] = [
    { icon: Layers, title: '独立空间隔离', description: '每个空间拥有独立的 Cookie、本地存储与缓存目录。' },
    { icon: Fingerprint, title: '指纹一致性引擎', description: '协调 UA、平台、时区、Canvas / WebGL 与音频特征。' },
    { icon: Network, title: '代理与 WebRTC 防护', description: '按空间绑定代理，限制真实 IP 与本地网络信息泄漏。' },
    { icon: HardDrive, title: '本地优先的数据主权', description: '配置、日志与备份只保存在此设备，不经过 Vela 服务器。' }
  ];
  const platformLabel = [appInfo.platform, appInfo.arch].filter(Boolean).join(' · ') || 'macOS';

  return (
    <div className="settings-section">
      <SectionIntro
        eyebrow="ABOUT VELA"
        title="关于"
        description="了解 Vela 的版本信息、技术特性与合规使用声明。"
      />

      <article className="settings-card about-hero">
        <span className="about-hero__aurora" aria-hidden="true" />
        <div className="about-hero__main">
          <BrandMark size={58} showWordmark tagline="星帆指纹浏览器" className="about-brand" />
          <p className="about-hero__tagline">为多账号隔离与隐私保护而生的原创 macOS 桌面应用。<br />让每个账号，都拥有独立、自然且一致的浏览身份。</p>
        </div>
        <div className="about-hero__side">
          <Badge tone="accent" dot>版本 {version}</Badge>
          <Button variant="secondary" icon={<GithubIcon size={16} />} onClick={() => openExternal(repoUrl)}>访问 GitHub 仓库</Button>
        </div>
      </article>

      <div className="about-grid">
        <article className="settings-card about-runtime">
          <div className="about-section-head">
            <div>
              <h3>运行空间</h3>
              <p>驱动 Vela 的核心组件版本</p>
            </div>
            <span className="about-section-head__note">{platformLabel}</span>
          </div>
          <div className="runtime-grid">
            {runtime.map((item) => (
              <div key={item.label} className="runtime-tile">
                <span>{item.label}</span>
                <strong>{item.value}</strong>
              </div>
            ))}
          </div>
        </article>

        <article className="settings-card about-tech">
          <div className="about-section-head">
            <div>
              <h3>技术特性</h3>
              <p>为可信身份与隐私而设计</p>
            </div>
            <span className="about-section-head__badge"><Sparkles size={12} />本地优先</span>
          </div>
          <div className="tech-list">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <div key={feature.title} className="tech-item">
                  <span className="tech-item__icon"><Icon size={15} /></span>
                  <div><strong>{feature.title}</strong><p>{feature.description}</p></div>
                </div>
              );
            })}
          </div>
        </article>
      </div>

      <div className="settings-card about-declaration">
        <span className="about-declaration__icon"><ShieldCheck size={19} /></span>
        <div>
          <h3>合规使用声明</h3>
          <p>Vela 仅用于合规的多账号隔离与隐私保护。请遵守目标网站的服务条款及适用法律法规，勿将本工具用于欺诈、绕过风控或其他侵权、违法用途。</p>
        </div>
      </div>

      <p className="about-footer">© {new Date().getFullYear()} Vela · 星帆实验室 · 为 macOS 精心打造</p>
    </div>
  );
}

/* --------------------------------- Settings -------------------------------- */
export function Settings() {
  const [tab, setTab] = useState<SettingsTab>('appearance');
  const tabRefs = useRef(new Map<SettingsTab, HTMLButtonElement>());

  function moveTab(event: ReactKeyboardEvent<HTMLButtonElement>, current: SettingsTab) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const currentIndex = TABS.findIndex((item) => item.key === current);
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? TABS.length - 1
        : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
    const next = TABS[nextIndex].key;
    setTab(next);
    window.requestAnimationFrame(() => tabRefs.current.get(next)?.focus());
  }

  return (
    <div className="settings-page">
      <header className="settings-head">
        <div>
          <div className="settings-head__kicker">CONSOLE<span>/</span>设置</div>
          <h1>设置</h1>
          <p>主题、更新、本地数据与关于。</p>
        </div>
      </header>
      <div className="settings-tabbar">
        <div className="settings-tabs" role="tablist" aria-label="设置分类">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                id={'settings-tab-' + item.key}
                aria-selected={active}
                aria-controls="settings-panel"
                tabIndex={active ? 0 : -1}
                className={cx('settings-tab', active && 'is-active')}
                ref={(element) => {
                  if (element) tabRefs.current.set(item.key, element);
                  else tabRefs.current.delete(item.key);
                }}
                onClick={() => setTab(item.key)}
                onKeyDown={(event) => moveTab(event, item.key)}
              >
                <Icon size={16} strokeWidth={2} /><span>{item.label}</span>
              </button>
            );
          })}
        </div>
        <span className="settings-tabbar__note"><Lock size={12} />设置仅保存于此设备</span>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          id="settings-panel"
          role="tabpanel"
          aria-labelledby={'settings-tab-' + tab}
          className="settings-panel"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
        >
          {tab === 'appearance' && <AppearanceSection />}
          {tab === 'updates' && <UpdatesSection />}
          {tab === 'data' && <DataSection />}
          {tab === 'about' && <AboutSection />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
