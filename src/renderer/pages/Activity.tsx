import { useMemo, useState } from 'react';
import {
  Activity, Clock3, Download, Eraser, History, Layers, Network, Play, Plus, PowerOff,
  RefreshCw, ScrollText, SquarePen, Trash2, Upload
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ActivityEntry, ActivityType } from '../../shared/types';
import { useApp } from '../state/AppContext';
import { Button, EmptyState, cx } from '../components/ui';
import { ProfileAvatar } from '../components/ProfileAvatar';
import { dayLabel, formatClock } from '../lib/format';
import './envs.css';

/* --------------------------------- config ---------------------------------- */

type ActivityFilter = 'all' | 'launch' | 'env' | 'proxy' | 'data';
type ActivityCategory = Exclude<ActivityFilter, 'all'>;
type ActivityTone = 'accent' | 'cyan' | 'violet' | 'danger' | 'warning' | 'muted';

interface ActivityMeta {
  icon: LucideIcon;
  tone: ActivityTone;
  label: string;
  category: ActivityCategory;
}

const TYPE_META: Record<ActivityType, ActivityMeta> = {
  launch: { icon: Play, tone: 'accent', label: '启动', category: 'launch' },
  close: { icon: PowerOff, tone: 'muted', label: '关闭', category: 'launch' },
  create: { icon: Plus, tone: 'cyan', label: '新建', category: 'env' },
  update: { icon: SquarePen, tone: 'violet', label: '更新', category: 'env' },
  delete: { icon: Trash2, tone: 'danger', label: '删除', category: 'env' },
  proxy: { icon: Network, tone: 'cyan', label: '代理', category: 'proxy' },
  import: { icon: Download, tone: 'accent', label: '导入', category: 'data' },
  export: { icon: Upload, tone: 'violet', label: '导出', category: 'data' },
  clear: { icon: Eraser, tone: 'warning', label: '清理', category: 'data' },
  'update-app': { icon: RefreshCw, tone: 'cyan', label: '应用更新', category: 'data' }
};

const FILTERS: { id: ActivityFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'launch', label: '启动' },
  { id: 'env', label: '空间' },
  { id: 'proxy', label: '代理' },
  { id: 'data', label: '数据' }
];

function metaOf(type: ActivityType): ActivityMeta {
  return TYPE_META[type] ?? { icon: Activity, tone: 'muted', label: '记录', category: 'data' };
}

function safeClock(iso: string): string {
  if (Number.isNaN(Date.parse(iso))) return '—';
  return formatClock(iso);
}

function errorText(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
  }
  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
}

interface DayGroup { key: string; label: string; items: ActivityEntry[] }

/* ---------------------------------- page ----------------------------------- */

export function ActivityPage() {
  const { data, toast, confirm, navigate } = useApp();
  const activities = data.activities;
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [clearing, setClearing] = useState(false);

  const profileMap = useMemo(() => new Map(data.profiles.map((profile) => [profile.id, profile])), [data.profiles]);

  const counts = useMemo<Record<ActivityFilter, number>>(() => {
    const result: Record<ActivityFilter, number> = { all: 0, launch: 0, env: 0, proxy: 0, data: 0 };
    for (const entry of activities) {
      result.all += 1;
      result[metaOf(entry.type).category] += 1;
    }
    return result;
  }, [activities]);

  const filtered = useMemo(() => {
    if (filter === 'all') return activities;
    return activities.filter((entry) => metaOf(entry.type).category === filter);
  }, [activities, filter]);

  const groups = useMemo<DayGroup[]>(() => {
    const byDay = new Map<string, DayGroup>();
    for (const entry of filtered) {
      const date = new Date(entry.createdAt);
      const valid = !Number.isNaN(date.getTime());
      const key = valid ? `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}` : 'unknown';
      let group = byDay.get(key);
      if (!group) {
        group = { key, label: valid ? dayLabel(entry.createdAt) : '日期未知', items: [] };
        byDay.set(key, group);
      }
      group.items.push(entry);
    }
    return Array.from(byDay.values());
  }, [filtered]);

  const handleClear = async () => {
    if (clearing) return;
    const accepted = await confirm({
      title: '清空活动日志',
      message: '将删除全部活动记录，且无法恢复。空间、代理与系统设置不会受到影响。',
      confirmLabel: '清空全部日志',
      cancelLabel: '保留记录',
      tone: 'danger'
    });
    if (!accepted) return;
    setClearing(true);
    try {
      await window.vela.activity.clear();
      setFilter('all');
      toast('活动日志已清空', 'success');
    } catch (error) {
      toast(errorText(error, '清空活动日志失败，请稍后重试'), 'error');
    } finally {
      setClearing(false);
    }
  };

  const activeFilterLabel = FILTERS.find((item) => item.id === filter)?.label ?? '全部';

  return (
    <div className="act-page">
      <div className="act-inner">
        <header className="act-head">
          <div className="act-head__copy">
            <div className="act-head__kicker"><span className="act-head__kicker-icon"><History size={13} /></span>SIGNAL LOG<span className="act-head__sep">/</span>本机操作轨迹</div>
            <h1 className="act-head__title">动态</h1>
            <p className="act-head__subtitle">每一次空间启动、指纹调整与网络变更，都按时间顺序妥善记录在本机。</p>
          </div>
          <div className="act-head__actions">
            <Button
              variant="danger" size="lg" icon={<Trash2 />} loading={clearing} disabled={activities.length === 0 || clearing}
              onClick={() => { void handleClear(); }}
            >
              {clearing ? '正在清空…' : '清空日志'}
            </Button>
          </div>
        </header>

        {activities.length === 0 ? (
          <div className="act-empty">
            <EmptyState
              icon={<ScrollText size={28} />}
              title="还没有活动记录"
              description="启动空间、保存指纹或测试代理后，每一次操作都会按日期记录在这里，方便随时回溯。"
              action={<Button variant="secondary" size="lg" icon={<Layers />} onClick={() => navigate('environments')}>前往空间管理</Button>}
            />
          </div>
        ) : (
          <>
            <div className="act-toolbar">
              <div className="act-chips" role="group" aria-label="按活动类型筛选">
                {FILTERS.map((item) => (
                  <button
                    key={item.id} type="button" className={cx('act-chip', filter === item.id && 'is-active')}
                    aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}
                  >
                    {item.label}<span className="act-chip__count">{counts[item.id]}</span>
                  </button>
                ))}
              </div>
              <span className="act-order"><History size={13} aria-hidden="true" />按时间倒序 · 当前 {filtered.length} 条</span>
            </div>

            {filtered.length === 0 ? (
              <div className="act-empty">
                <EmptyState
                  icon={<ScrollText size={27} />}
                  title="这个分类下还没有记录"
                  description={`暂时没有与「${activeFilterLabel}」相关的活动。可以切换其他分类，或在使用空间后再回来查看。`}
                  action={<Button variant="secondary" onClick={() => setFilter('all')}>查看全部活动</Button>}
                />
              </div>
            ) : (
              <div className="act-timeline">
                {groups.map((group) => (
                  <section key={group.key} className="act-day" aria-label={group.label}>
                    <div className="act-day__head">
                      <span className="act-day__label">{group.label}</span>
                      <span className="act-day__rule" aria-hidden="true" />
                      <span className="act-day__count">{group.items.length} 条记录</span>
                    </div>
                    <div className="act-day__list">
                      {group.items.map((entry) => {
                        const meta = metaOf(entry.type);
                        const Icon = meta.icon;
                        const profile = entry.profileId ? profileMap.get(entry.profileId) : undefined;
                        return (
                          <article key={entry.id} className={cx('act-row', 'act-tone--' + meta.tone)}>
                            <div className="act-rail" aria-hidden="true"><span className="act-node"><Icon size={15} /></span></div>
                            <div className="act-card">
                              <div className="act-card__top">
                                <div className="act-card__tags">
                                  <span className="act-kind">{meta.label}</span>
                                  {entry.profileId && (profile ? (
                                    <span className="act-profile" title={`关联空间：${profile.name}`}>
                                      <ProfileAvatar name={profile.name} colorTheme={profile.colorTheme} size={18} radius={6} />
                                      <span className="act-profile__name">{profile.name}</span>
                                    </span>
                                  ) : (
                                    <span className="act-profile act-profile--gone"><Layers size={12} aria-hidden="true" />空间已删除</span>
                                  ))}
                                </div>
                                <time className="act-time" dateTime={entry.createdAt}><Clock3 size={12} aria-hidden="true" />{safeClock(entry.createdAt)}</time>
                              </div>
                              <p className="act-message">{entry.message}</p>
                              {entry.detail && <p className="act-detail">{entry.detail}</p>}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
