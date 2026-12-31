import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { CornerDownLeft, Globe2, History, Layers, LayoutDashboard, Plus, Search, Settings, X } from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { PageKey } from '../state/AppContext';
import { SpaceSigil } from './SpaceSigil';
import { OS_SHORT } from '../../shared/presets';

type QuickAction = {
  id: string;
  label: string;
  detail: string;
  icon: LucideIcon;
  run: () => void;
};

export function QuickOpen() {
  const { data, toast, navigate, openEnvEditor } = useApp();
  const trigger = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [opening, setOpening] = useState(false);
  const shortcutLabel = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
  const runningIds = useMemo(() => {
    const ids = new Set(data.runningIds);
    data.profiles.forEach((profile) => { if (profile.status === 'running') ids.add(profile.id); });
    return ids;
  }, [data.profiles, data.runningIds]);
  const isRunning = (id: string) => runningIds.has(id);
  const term = query.trim().toLocaleLowerCase();
  const results = open ? data.profiles.filter(p =>
    [p.name, p.group, p.note].some(value => value.toLocaleLowerCase().includes(term))
  ).sort((a, b) =>
    Number(isRunning(b.id)) - Number(isRunning(a.id)) ||
    (b.lastOpenedAt || b.updatedAt).localeCompare(a.lastOpenedAt || a.updatedAt)
  ).slice(0, 8) : [];
  const actions = useMemo<QuickAction[]>(() => {
    const pages: { page: PageKey; label: string; detail: string; icon: LucideIcon }[] = [
      { page: 'dashboard', label: '打开工作台', detail: '查看空间概览与最近活动', icon: LayoutDashboard },
      { page: 'environments', label: '管理空间', detail: '搜索、启动或编辑浏览器空间', icon: Layers },
      { page: 'proxies', label: '打开网络', detail: '查看代理节点与连通性', icon: Globe2 },
      { page: 'activity', label: '查看动态', detail: '回溯本机的操作记录', icon: History },
      { page: 'settings', label: '打开设置', detail: '主题、更新与本地数据', icon: Settings }
    ];
    const pageActions = pages
      .filter(item => !term || item.label.toLocaleLowerCase().includes(term) || item.detail.toLocaleLowerCase().includes(term))
      .map(item => ({ ...item, id: 'page:' + item.page, run: () => navigate(item.page) }));
    const createAction: QuickAction = {
      id: 'create-profile', label: '新建浏览器空间', detail: '创建一个新的隔离空间', icon: Plus,
      run: () => openEnvEditor(null)
    };
    return term && createAction.label.toLocaleLowerCase().includes(term)
      ? [createAction, ...pageActions]
      : pageActions;
  }, [navigate, openEnvEditor, term]);
  const itemCount = open ? results.length + actions.length : 0;
  const active = itemCount > 0 ? Math.min(index, itemCount - 1) : -1;

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (opening || (!e.metaKey && !e.ctrlKey) || e.key.toLowerCase() !== 'k' || e.isComposing ||
          document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      field.current?.focus();
      field.current?.select();
      setOpen(true);
    }
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [opening]);

  function close() {
    setOpen(false);
    setQuery('');
    setIndex(0);
  }

  function dismiss() {
    close();
    requestAnimationFrame(() => trigger.current?.focus());
  }

  function runAction(action: QuickAction) {
    close();
    field.current?.blur();
    action.run();
  }

  async function launch(id: string) {
    if (opening) return;
    setOpening(true);
    close();
    field.current?.blur();
    try {
      const result = await window.vela.profiles.launch(id);
      if (!result.ok) toast(result.error || '无法打开空间', 'error');
    } catch {
      toast('无法打开空间，请稍后重试', 'error');
    } finally {
      setOpening(false);
    }
  }

  if (!open) {
    return (
      <button type="button" ref={trigger} className="quick-trigger" disabled={opening}
        aria-haspopup="listbox" aria-expanded={false} onClick={() => setOpen(true)}>
        <Search size={14} aria-hidden="true" /><span>搜索空间、路由或操作</span><kbd>{shortcutLabel}</kbd>
      </button>
    );
  }

  return (
    <div className="quick" ref={container} onBlur={e => {
      if (!container.current?.contains(e.relatedTarget)) close();
    }}>
      <Search size={15} aria-hidden="true" />
      <input autoFocus ref={field} role="combobox" aria-label="搜索空间或执行操作" placeholder="搜索空间或输入操作"
        aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? listId + '-' + active : undefined}
        autoComplete="off" spellCheck={false} value={query} disabled={opening}
        onChange={e => { setQuery(e.target.value); setIndex(0); }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') { e.preventDefault(); dismiss(); }
          if (e.key === 'Enter' && active >= 0) {
            e.preventDefault();
            if (active < results.length) void launch(results[active].id);
            else runAction(actions[active - results.length]);
          }
          if (itemCount && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + itemCount) % itemCount;
            setIndex(next);
            document.getElementById(listId + '-' + next)?.scrollIntoView({ block: 'nearest' });
          }
        }} />
      <button aria-label="关闭快速搜索" onClick={dismiss}
        onMouseDown={e => e.preventDefault()}><X size={14} /></button>
      <div className="quick__results" role="listbox" id={listId} aria-label="快速打开结果">
        <div className="quick__hint">{results.length ? (term ? '空间' : '最近空间') : '快速入口'}</div>
        {results.map((p, i) => (
          <div key={p.id} id={listId + '-' + i} role="option" aria-selected={i === active}
            onMouseDown={e => e.preventDefault()} onClick={() => void launch(p.id)} onMouseMove={() => setIndex(i)}>
            <SpaceSigil name={p.name} colorTheme={p.colorTheme} seed={p.seed} size={30} running={isRunning(p.id)} />
            <span>{p.name}<small>{p.group} · {OS_SHORT[p.fingerprint.os]}</small></span>
            <small>{isRunning(p.id) ? '切换窗口' : '启动'}</small>
            {i === active && <CornerDownLeft size={14} />}
          </div>
        ))}
        {actions.length > 0 && <div className="quick__hint quick__hint--actions">页面与操作</div>}
        {actions.map((action, i) => {
          const itemIndex = results.length + i;
          const Icon = action.icon;
          return (
            <div key={action.id} id={listId + '-' + itemIndex} role="option" aria-selected={itemIndex === active}
              onMouseDown={e => e.preventDefault()} onClick={() => runAction(action)} onMouseMove={() => setIndex(itemIndex)}>
              <span className="quick__action-icon"><Icon size={16} /></span>
              <span>{action.label}<small>{action.detail}</small></span>
              {itemIndex === active && <CornerDownLeft size={14} />}
            </div>
          );
        })}
        {!results.length && !actions.length && <div className="quick__hint">没有找到匹配的空间或操作</div>}
      </div>
    </div>
  );
}
