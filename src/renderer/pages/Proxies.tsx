import { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2, Clock3, Eraser, Eye, EyeOff, Globe2, Layers, Loader2, LockKeyhole,
  Network, Plus, Radar, Server, ShieldCheck, SquarePen, Trash2, XCircle, Zap
} from 'lucide-react';
import type {
  FingerprintProfile, ProxyCheckResult, ProxyEndpoint, ProxyInput, ProxyProtocol
} from '../../shared/types';
import { useApp } from '../state/AppContext';
import {
  Badge, Button, EmptyState, Field, IconButton, Input, Modal, Segmented, cx
} from '../components/ui';
import { formatDateTime, formatRelativeTime } from '../lib/format';
import './envs.css';

/* --------------------------------- helpers --------------------------------- */

const PROTOCOL_OPTIONS: { value: ProxyProtocol; label: string }[] = [
  { value: 'http', label: 'HTTP' },
  { value: 'https', label: 'HTTPS' },
  { value: 'socks5', label: 'SOCKS5' }
];

const PROTOCOL_TONES: Record<ProxyProtocol, 'cyan' | 'accent' | 'violet'> = {
  http: 'cyan',
  https: 'accent',
  socks5: 'violet'
};

function errorText(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
  }
  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
}

function flagOf(flag?: string): string {
  if (!flag) return '';
  if (/^[a-z]{2}$/i.test(flag)) {
    return String.fromCodePoint(...flag.toUpperCase().split('').map((char) => 0x1f1e6 + char.charCodeAt(0) - 65));
  }
  return flag;
}

function locationOf(result: ProxyCheckResult): string {
  const regionOrCity = result.city || result.region;
  const tail = [result.country, regionOrCity]
    .filter((value): value is string => !!value && !!value.trim())
    .filter((value, index, all) => all.indexOf(value) === index)
    .join(' · ');
  return [flagOf(result.flag), tail].filter(Boolean).join(' ') || '已取得出口信息';
}

function authSummary(proxy: Pick<ProxyEndpoint, 'username' | 'hasPassword'>): string {
  if (proxy.username) return proxy.hasPassword ? `${proxy.username} · 已保存凭据` : proxy.username;
  return proxy.hasPassword ? '已保存凭据' : '无需认证';
}

/* ---------------------------------- page ----------------------------------- */

export function ProxiesPage() {
  const { data, toast, confirm } = useApp();
  const proxies = data.proxies;
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorSession, setEditorSession] = useState<{ session: number; proxy: ProxyEndpoint | null }>({ session: 0, proxy: null });

  const proxyIds = useMemo(() => new Set(proxies.map((proxy) => proxy.id)), [proxies]);
  const usageByProxy = useMemo(() => {
    const map = new Map<string, FingerprintProfile[]>();
    for (const profile of data.profiles) {
      if (!profile.proxyId) continue;
      const list = map.get(profile.proxyId);
      if (list) list.push(profile);
      else map.set(profile.proxyId, [profile]);
    }
    return map;
  }, [data.profiles]);
  const usedEnvCount = data.profiles.filter((profile) => !!profile.proxyId && proxyIds.has(profile.proxyId)).length;
  const successCount = proxies.filter((proxy) => proxy.lastCheck?.ok).length;

  const openAdd = () => {
    setEditorSession((previous) => ({ session: previous.session + 1, proxy: null }));
    setEditorOpen(true);
  };

  const openEdit = (proxy: ProxyEndpoint) => {
    setEditorSession((previous) => ({ session: previous.session + 1, proxy }));
    setEditorOpen(true);
  };

  const markTesting = (id: string, active: boolean) => {
    setTesting((previous) => {
      const next = { ...previous };
      if (active) next[id] = true;
      else delete next[id];
      return next;
    });
  };

  const handleTest = async (proxy: ProxyEndpoint) => {
    if (testing[proxy.id]) return;
    markTesting(proxy.id, true);
    try {
      const input: ProxyInput = {
        id: proxy.id,
        name: proxy.name,
        protocol: proxy.protocol,
        host: proxy.host,
        port: proxy.port,
        ...(proxy.username ? { username: proxy.username } : {})
      };
      const result = await window.vela.proxies.test(input);
      if (result.ok) {
        const latency = typeof result.latencyMs === 'number' ? ` · ${Math.round(result.latencyMs)} ms` : '';
        toast(`「${proxy.name}」连接正常${latency}`, 'success');
      } else {
        toast(`「${proxy.name}」检测失败：${result.error || '无法通过代理建立连接'}`, 'error');
      }
    } catch (error) {
      toast(`「${proxy.name}」检测失败：${errorText(error, '请稍后重试')}`, 'error');
    } finally {
      markTesting(proxy.id, false);
    }
  };

  const handleDelete = async (proxy: ProxyEndpoint) => {
    const usedBy = usageByProxy.get(proxy.id) ?? [];
    const previewNames = usedBy.slice(0, 3).map((profile) => `「${profile.name}」`).join('、');
    const names = previewNames + (usedBy.length > 3 ? ' 等' : '');
    const accepted = await confirm({
      title: usedBy.length > 0 ? '删除使用中的代理节点' : '删除代理节点',
      message: usedBy.length > 0
        ? `「${proxy.name}」正被 ${usedBy.length} 个空间使用（${names}）。删除后，这些空间将改为直连，可能暴露本机网络出口。此操作无法撤销。`
        : `确定要删除代理「${proxy.name}」吗？将移除 ${proxy.host}:${proxy.port} 及其已保存的认证凭据，此操作无法撤销。`,
      confirmLabel: '删除代理',
      cancelLabel: '保留节点',
      tone: 'danger'
    });
    if (!accepted) return;
    try {
      await window.vela.proxies.remove(proxy.id);
      toast(`已删除代理「${proxy.name}」`, 'success');
    } catch (error) {
      toast(errorText(error, '删除代理失败，请稍后重试'), 'error');
    }
  };

  return (
    <div className="prx-page">
      <div className="prx-inner">
        <header className="prx-head">
          <div className="prx-head__copy">
            <div className="prx-head__kicker"><span className="prx-head__kicker-icon"><Radar size={13} /></span>ROUTE ATLAS<span className="prx-head__sep">/</span>网络基础设施</div>
            <h1 className="prx-head__title">网络</h1>
            <p className="prx-head__subtitle">管理 HTTP、HTTPS 与 SOCKS5 路由节点，为每个空间分配干净、独立的出口。</p>
          </div>
          <div className="prx-head__actions">
            <Button variant="primary" size="lg" icon={<Plus />} onClick={openAdd}>添加路由</Button>
          </div>
        </header>

        {proxies.length === 0 ? (
          <div className="prx-empty">
            <EmptyState
              icon={<Network size={28} />}
              title="还没有路由节点"
              description="添加第一条路由，支持 HTTP、HTTPS 与 SOCKS5 协议，可使用账号密码认证。为每个空间分配独立出口，让网络身份彼此隔离。"
              action={<Button variant="primary" size="lg" icon={<Plus />} onClick={openAdd}>添加第一条路由</Button>}
            />
            <div className="prx-empty__protocols" aria-label="支持的代理协议">
              <span className="prx-empty__label">支持的协议</span>
              {PROTOCOL_OPTIONS.map((item) => <Badge key={item.value} tone={PROTOCOL_TONES[item.value]}>{item.label}</Badge>)}
              <span className="prx-empty__auth"><LockKeyhole size={13} aria-hidden="true" />支持账号密码认证</span>
            </div>
          </div>
        ) : (
          <>
            <section className="prx-overview" aria-label="代理池概览">
              <div className="prx-overview__intro">
                <span className="prx-overview__orb" aria-hidden="true"><Radar size={21} /></span>
                <div>
                  <strong>独立出口，隔离风险</strong>
                  <p>为不同空间分配专属代理节点，避免账号之间因共享 IP 而被关联。</p>
                </div>
              </div>
              <div className="prx-stats">
                <div className="prx-stat">
                  <span className="prx-stat__icon prx-stat__icon--cyan" aria-hidden="true"><Server size={16} /></span>
                  <div><span className="prx-stat__label">节点数量</span><strong className="prx-stat__value">{proxies.length}</strong></div>
                </div>
                <div className="prx-stat">
                  <span className="prx-stat__icon prx-stat__icon--violet" aria-hidden="true"><Layers size={16} /></span>
                  <div><span className="prx-stat__label">已用于空间</span><strong className="prx-stat__value">{usedEnvCount}</strong></div>
                </div>
                <div className="prx-stat">
                  <span className="prx-stat__icon prx-stat__icon--accent" aria-hidden="true"><ShieldCheck size={16} /></span>
                  <div><span className="prx-stat__label">最近检测成功</span><strong className="prx-stat__value">{successCount}<small> / {proxies.length}</small></strong></div>
                </div>
              </div>
            </section>

            <div className="prx-listbar">
              <h2>路由节点<span>{proxies.length}</span></h2>
              <span className="prx-listbar__note"><LockKeyhole size={13} aria-hidden="true" />密码与认证凭据不会在界面中明文显示</span>
            </div>

            <div className="prx-list">
              {proxies.map((proxy, index) => {
                const usedBy = usageByProxy.get(proxy.id) ?? [];
                const isTesting = !!testing[proxy.id];
                const check = proxy.lastCheck;
                const auth = authSummary(proxy);
                const checkTitle = check
                  ? check.ok
                    ? `${locationOf(check)}${check.ip ? ` · IP ${check.ip}` : ''}${typeof check.latencyMs === 'number' ? ` · ${Math.round(check.latencyMs)} ms` : ''} · ${formatDateTime(check.checkedAt)}`
                    : `${check.error || '连接失败'} · ${formatDateTime(check.checkedAt)}`
                  : '尚未检测';
                return (
                  <article
                    key={proxy.id} className="prx-item"
                    style={{ animationDelay: `${Math.min(index * 0.035, 0.2)}s` }}
                    aria-label={`代理节点 ${proxy.name}`}
                  >
                    <div className="prx-id">
                      <span className={cx('prx-avatar', 'prx-avatar--' + proxy.protocol)} aria-hidden="true"><Server size={19} /></span>
                      <div className="prx-id__text">
                        <div className="prx-id__line">
                          <h3 className="prx-id__name" title={proxy.name}>{proxy.name}</h3>
                          <Badge tone={PROTOCOL_TONES[proxy.protocol]}>{proxy.protocol.toUpperCase()}</Badge>
                        </div>
                        <div className="prx-id__addr" title={`${proxy.host}:${proxy.port}`}><code>{proxy.host}:{proxy.port}</code></div>
                        <div className="prx-id__meta">
                          <span className="prx-auth" title={auth}><LockKeyhole size={11} aria-hidden="true" /><span>{auth}</span></span>
                          {check && <span className="prx-id__time" title={`最近检测：${formatDateTime(check.checkedAt)}`}><Clock3 size={11} aria-hidden="true" />{formatRelativeTime(check.checkedAt)}检测</span>}
                        </div>
                      </div>
                    </div>

                    <div className="prx-usage" title={usedBy.length > 0 ? `使用此节点的空间：${usedBy.map((profile) => profile.name).join('、')}` : '尚未被任何空间使用'}>
                      <span className={cx('prx-usage__icon', usedBy.length > 0 && 'is-used')} aria-hidden="true"><Layers size={15} /></span>
                      <div className="prx-usage__text">
                        <strong><span>{usedBy.length}</span> 个空间使用</strong>
                        <small>{usedBy.length > 0 ? '正在分配此出口' : '尚未分配'}</small>
                      </div>
                    </div>

                    <div className={cx('prx-result', check ? (check.ok ? 'is-ok' : 'is-fail') : 'is-idle')} title={checkTitle}>
                      {check ? (
                        check.ok ? (
                          <>
                            <div className="prx-result__main"><CheckCircle2 size={15} aria-hidden="true" /><span className="prx-result__place">{locationOf(check)}</span></div>
                            <div className="prx-result__sub">
                              <span className="prx-result__ip"><Globe2 size={11} aria-hidden="true" /><code>{check.ip || '未返回 IP'}</code></span>
                              {typeof check.latencyMs === 'number' && <span className="prx-result__latency">{Math.round(check.latencyMs)} ms</span>}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="prx-result__main"><XCircle size={15} aria-hidden="true" /><span className="prx-result__error">{check.error || '连接失败，请检查节点与认证信息'}</span></div>
                            <div className="prx-result__sub"><span>检测未通过，可修正后重新测试</span></div>
                          </>
                        )
                      ) : (
                        <>
                          <div className="prx-result__main"><Clock3 size={15} aria-hidden="true" /><span>尚未检测</span></div>
                          <div className="prx-result__sub"><span>点击「测试」检查连通性与出口位置</span></div>
                        </>
                      )}
                    </div>

                    <div className="prx-actions">
                      <Button
                        variant="secondary" size="sm" icon={<Zap />} loading={isTesting} disabled={isTesting}
                        onClick={() => { void handleTest(proxy); }}
                      >
                        {isTesting ? '测试中…' : '测试'}
                      </Button>
                      <IconButton variant="outline" className="prx-action-btn" label="编辑代理" disabled={isTesting} onClick={() => openEdit(proxy)}><SquarePen /></IconButton>
                      <IconButton variant="danger" className="prx-action-btn" label="删除代理" disabled={isTesting} onClick={() => { void handleDelete(proxy); }}><Trash2 /></IconButton>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </div>

      <ProxyEditorModal
        key={editorSession.session}
        open={editorOpen}
        proxy={editorSession.proxy}
        onClose={() => setEditorOpen(false)}
      />
    </div>
  );
}

/* ---------------------------------- modal ---------------------------------- */

function ProxyEditorModal({
  open, proxy, onClose, onSaved
}: {
  open: boolean; proxy: ProxyEndpoint | null; onClose: () => void; onSaved?: (proxy: ProxyEndpoint) => void;
}) {
  const { toast } = useApp();
  const isEdit = proxy !== null;
  const [name, setName] = useState(proxy?.name ?? '');
  const [protocol, setProtocol] = useState<ProxyProtocol>(proxy?.protocol ?? 'http');
  const [host, setHost] = useState(proxy?.host ?? '');
  const [port, setPort] = useState(proxy ? String(proxy.port) : '');
  const [username, setUsername] = useState(proxy?.username ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [clearPassword, setClearPassword] = useState(false);
  const [testResult, setTestResult] = useState<ProxyCheckResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [testAttempted, setTestAttempted] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<'name' | 'host' | 'port' | 'password', boolean>>>({});
  const requestSeq = useRef(0);
  const savingRef = useRef(false);

  const trimmedName = name.trim();
  const trimmedHost = host.trim();
  const trimmedUsername = username.trim();
  const trimmedPort = port.trim();
  const portNumber = /^\d+$/.test(trimmedPort) ? Number(trimmedPort) : NaN;
  const portValid = Number.isInteger(portNumber) && portNumber >= 1 && portNumber <= 65535;
  const nameInvalid = !trimmedName;
  const hostEmpty = !trimmedHost;
  const hostInvalid = hostEmpty || /\s/.test(trimmedHost) || trimmedHost.includes('://') || trimmedHost.includes('/');
  const passwordEntered = password.length > 0 && !clearPassword;
  const passwordNeedsUsername = passwordEntered && !trimmedUsername;
  const connectionValid = !hostInvalid && portValid && !passwordNeedsUsername;

  const markTouched = (key: 'name' | 'host' | 'port' | 'password') => {
    setTouched((previous) => (previous[key] ? previous : { ...previous, [key]: true }));
  };

  const nameError = (attempted || touched.name) && nameInvalid ? '请填写代理名称，便于在空间中选择。' : undefined;
  const hostError = (attempted || testAttempted || touched.host) && hostInvalid
    ? hostEmpty ? '请输入代理服务器的主机名或 IP 地址。' : '只需填写主机名或 IP，不要包含协议前缀、路径或空格。'
    : undefined;
  const portError = (attempted || testAttempted || touched.port) && !portValid ? '端口需为 1–65535 之间的整数。' : undefined;
  const passwordError = (attempted || testAttempted || touched.password) && passwordNeedsUsername ? '填写密码时，请同时填写用户名。' : undefined;

  const passwordHint = clearPassword
    ? '测试与保存时都不会再使用已保存的密码。'
    : isEdit && proxy?.hasPassword
      ? '留空表示保持当前已保存的密码；输入新密码即可替换。'
      : '可选。密码仅用于代理认证，不会在列表中显示。';

  /* Any edit invalidates an in-flight or displayed connectivity result. */
  const invalidateTest = () => {
    requestSeq.current += 1;
    setTesting(false);
    setTestResult(null);
  };

  const handleClose = () => {
    if (savingRef.current) return;
    onClose();
  };

  const buildInput = (fallbackName: string): ProxyInput => ({
    ...(proxy ? { id: proxy.id } : {}),
    name: trimmedName || fallbackName,
    protocol,
    host: trimmedHost,
    port: Number.isFinite(portNumber) ? portNumber : 0,
    ...(trimmedUsername ? { username: trimmedUsername } : {}),
    ...(passwordEntered ? { password } : {}),
    ...(isEdit && clearPassword ? { clearPassword: true } : {})
});

  const handleTest = async () => {
    if (testing || savingRef.current) return;
    setTestAttempted(true);
    if (!connectionValid) return;
    requestSeq.current += 1;
    const seq = requestSeq.current;
    setTesting(true);
    setTestResult(null);
    try {
      const result = await window.vela.proxies.test(buildInput(trimmedHost));
      if (requestSeq.current !== seq) return;
      setTestResult(result);
    } catch (error) {
      if (requestSeq.current !== seq) return;
      setTestResult({ ok: false, error: errorText(error, '测试请求失败，请稍后重试'), checkedAt: new Date().toISOString() });
    } finally {
      if (requestSeq.current === seq) setTesting(false);
    }
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    setAttempted(true);
    if (nameInvalid || !connectionValid) return;
    savingRef.current = true;
    setSaving(true);
    let saved: ProxyEndpoint;
    try {
      saved = await window.vela.proxies.save(buildInput(trimmedName));
    } catch (error) {
      savingRef.current = false;
      setSaving(false);
      toast(errorText(error, '保存代理失败，请稍后重试'), 'error');
      return;
    }
    savingRef.current = false;
    setSaving(false);
    toast(`${isEdit ? '已更新' : '已添加'}代理「${saved.name}」`, 'success');
    onSaved?.(saved);
    onClose();
  };

  const handleMarkClearPassword = () => {
    invalidateTest();
    setClearPassword(true);
    setShowPassword(false);
  };

  const handleUndoClearPassword = () => {
    invalidateTest();
    setClearPassword(false);
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      size="md"
      className="prx-modal"
      closeOnBackdrop={!saving}
      showClose={!saving}
      title={<span className="prx-modal-title"><span className="prx-modal-title__icon" aria-hidden="true"><Network size={18} /></span>{isEdit ? '编辑代理节点' : '添加代理节点'}</span>}
      subtitle={isEdit ? '更新节点信息，保存前可以先测试连通性。' : '支持 HTTP、HTTPS 与 SOCKS5，可使用账号密码认证。'}
      footer={
        <>
          <Button variant="ghost" onClick={handleClose} disabled={saving}>取消</Button>
          <Button variant="primary" type="submit" form="prx-editor-form" icon={<ShieldCheck />} loading={saving}>
            {saving ? '正在保存…' : isEdit ? '保存更改' : '添加代理'}
          </Button>
        </>
      }
    >
      <form
        id="prx-editor-form" className="prx-form" noValidate
        onSubmit={(event) => { event.preventDefault(); void handleSave(); }}
      >
        <Field label="代理名称" required htmlFor="prx-name" error={nameError} hint="用于在空间管理中快速识别这个出口节点。">
          <Input
            id="prx-name" className={cx('prx-input', nameError && 'is-invalid')} value={name} maxLength={32}
            placeholder="例如：美国西部 · 住宅出口" autoComplete="off"
            onChange={(event) => { setName(event.target.value); }} onBlur={() => markTouched('name')}
          />
        </Field>

        <div className="prx-form__field">
          <span className="prx-form__label">代理协议</span>
          <Segmented options={PROTOCOL_OPTIONS} value={protocol} onChange={(value) => { invalidateTest(); setProtocol(value); }} full />
        </div>

        <div className="prx-form__grid">
          <Field label="主机" required htmlFor="prx-host" error={hostError} hint={!hostError ? '填写主机名或 IP，无需包含 http:// 等协议前缀。' : undefined}>
            <Input
              id="prx-host" className={cx('prx-input', 'prx-mono-input', hostError && 'is-invalid')} value={host}
              placeholder="proxy.example.com" autoComplete="off" spellCheck={false} maxLength={255}
              onChange={(event) => { invalidateTest(); setHost(event.target.value); }} onBlur={() => markTouched('host')}
            />
          </Field>
          <Field label="端口" required htmlFor="prx-port" error={portError}>
            <Input
              id="prx-port" className={cx('prx-input', 'prx-mono-input', portError && 'is-invalid')} value={port}
              placeholder="8080" inputMode="numeric" maxLength={5} autoComplete="off"
              onChange={(event) => { invalidateTest(); setPort(event.target.value.replace(/[^\d]/g, '').slice(0, 5)); }} onBlur={() => markTouched('port')}
            />
          </Field>
        </div>

        <div className="prx-form__grid prx-form__grid--equal">
          <Field label="用户名" htmlFor="prx-user" hint="可选，填写代理服务商提供的认证账号。">
            <Input
              id="prx-user" value={username} maxLength={128} placeholder="用户名（可选）" autoComplete="off" spellCheck={false}
              onChange={(event) => { invalidateTest(); setUsername(event.target.value); }}
            />
          </Field>
          <Field label="密码" htmlFor="prx-pass" error={passwordError} hint={passwordHint}>
            <div className="prx-password">
              <Input
                id="prx-pass" className={cx('prx-password__input', passwordError && 'is-invalid')}
                type={showPassword ? 'text' : 'password'} value={clearPassword ? '' : password} disabled={clearPassword}
                placeholder={clearPassword ? '已标记清除密码' : isEdit && proxy?.hasPassword ? '留空保持原密码' : '密码（可选）'}
                autoComplete="new-password" spellCheck={false} maxLength={256}
                onChange={(event) => { invalidateTest(); setPassword(event.target.value); }} onBlur={() => markTouched('password')}
              />
              <IconButton
                className="prx-password__eye" size="sm" label={showPassword ? '隐藏密码' : '显示密码'}
                disabled={clearPassword} onClick={() => setShowPassword((previous) => !previous)}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </IconButton>
            </div>
            {isEdit && proxy?.hasPassword && (
              clearPassword ? (
                <div className="prx-clear-note">
                  <Eraser size={13} aria-hidden="true" /><span>保存后将清除已保存的密码</span>
                  <button type="button" onClick={handleUndoClearPassword}>撤销</button>
                </div>
              ) : (
                <button type="button" className="prx-clear-link" onClick={handleMarkClearPassword}>
                  <Eraser size={13} aria-hidden="true" />清除已保存密码
                </button>
              )
            )}
          </Field>
        </div>

        <div className="prx-test-panel" aria-live="polite">
          <div className="prx-test-panel__head">
            <div>
              <strong>连接测试</strong>
              <span>通过节点请求出口信息，仅用于预览，不会保存当前输入。</span>
            </div>
            <Button variant="secondary" size="sm" icon={<Zap />} loading={testing} disabled={saving} onClick={() => { void handleTest(); }}>
              {testing ? '测试中…' : '测试连接'}
            </Button>
          </div>
          {testing ? (
            <div className="prx-test-result prx-test-result--testing" role="status">
              <Loader2 size={16} className="ui-spin" aria-hidden="true" />
              <span>正在通过代理节点请求出口信息，请稍候…</span>
            </div>
          ) : testResult ? (
            testResult.ok ? (
              <div className="prx-test-result prx-test-result--ok" role="status">
                <CheckCircle2 size={18} aria-hidden="true" />
                <div>
                  <strong>连接成功</strong>
                  <p>{locationOf(testResult)}</p>
                  <div className="prx-test-result__meta">
                    <span>IP <code>{testResult.ip || '未返回'}</code></span>
                    {typeof testResult.latencyMs === 'number' && <span>延迟 <b>{Math.round(testResult.latencyMs)} ms</b></span>}
                  </div>
                </div>
              </div>
            ) : (
              <div className="prx-test-result prx-test-result--fail" role="status">
                <XCircle size={18} aria-hidden="true" />
                <div>
                  <strong>连接失败</strong>
                  <p>{testResult.error || '无法通过该代理建立连接，请检查主机、端口与认证信息。'}</p>
                  <span className="prx-test-result__hint">请确认节点信息与网络状态后重试。</span>
                </div>
              </div>
            )
          ) : (
            <div className="prx-test-result prx-test-result--idle">
              <Globe2 size={16} aria-hidden="true" />
              <span>填写节点信息后点击「测试连接」，可预览出口 IP、地区与延迟。</span>
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}
