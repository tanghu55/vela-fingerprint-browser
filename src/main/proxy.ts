import { net, session } from 'electron';
import { randomUUID } from 'node:crypto';
import type { ProxyCheckResult, ProxyProtocol } from '../shared/types';

export interface ProxyTestSpec {
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username?: string;
  password?: string;
}

function friendlyError(raw: string): string {
  const message = String(raw || '').replace(/^Error: /, '');
  const map: Array<[string, string]> = [
    ['ERR_PROXY_CONNECTION_FAILED', '无法连接到代理服务器，请检查地址与端口'],
    ['ERR_TUNNEL_CONNECTION_FAILED', '代理隧道握手失败，请确认协议与认证信息'],
    ['ERR_PROXY_AUTH_REQUESTED', '代理认证失败，请检查用户名与密码'],
    ['ERR_INVALID_AUTH_CREDENTIALS', '代理认证失败，请检查用户名与密码'],
    ['ERR_TIMED_OUT', '连接超时，请检查代理网络'],
    ['ETIMEDOUT', '连接超时，请检查代理网络'],
    ['ERR_CONNECTION_TIMED_OUT', '连接超时，请检查代理网络'],
    ['ERR_NAME_NOT_RESOLVED', '无法解析代理主机地址'],
    ['ERR_CONNECTION_REFUSED', '代理服务器拒绝连接'],
    ['ERR_CONNECTION_RESET', '连接被代理服务器重置'],
    ['ERR_CONNECTION_CLOSED', '代理服务器提前关闭了连接'],
    ['ERR_SOCKS_CONNECTION_FAILED', 'SOCKS5 握手失败，请检查协议类型'],
    ['ERR_PROXY_CERTIFICATE_INVALID', '代理服务器证书无效'],
    ['ERR_EMPTY_RESPONSE', '代理服务器返回了空响应'],
    ['ERR_INTERNET_DISCONNECTED', '本机网络未连接']
  ];
  for (const [code, text] of map) if (message.includes(code)) return text;
  return message || '连接失败';
}

export async function testProxyConnection(spec: ProxyTestSpec): Promise<ProxyCheckResult> {
  const checkedAt = new Date().toISOString();
  if (!spec.host) return { ok: false, error: '请输入代理主机地址', checkedAt };
  if (!Number.isFinite(spec.port) || spec.port < 1 || spec.port > 65535) return { ok: false, error: '代理端口无效', checkedAt };
  const hostForUrl = spec.host.includes(':') && !spec.host.startsWith('[') ? '[' + spec.host + ']' : spec.host;
  if (!['http', 'https', 'socks5'].includes(spec.protocol)) return { ok: false, error: '不支持的代理协议', checkedAt };
  const rules = spec.protocol + '://' + hostForUrl + ':' + spec.port;
  const ses = session.fromPartition('vela-proxy-test-' + randomUUID(), { cache: false });
  try {
    await ses.setProxy({ proxyRules: rules, proxyBypassRules: 'localhost,127.0.0.1,<local>' });
    return await new Promise<ProxyCheckResult>((resolve) => {
      let settled = false;
      const start = Date.now();
      const finish = (result: ProxyCheckResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      };
      const request = net.request({ method: 'GET', url: 'https://ipwho.is/', session: ses, useSessionCookies: false, redirect: 'follow' });
      request.setHeader('User-Agent', 'Vela/1.0 (macOS Proxy Check)');
      request.setHeader('Accept', 'application/json');
      request.on('login', (_authInfo, callback) => {
        callback(spec.username || '', spec.password || '');
      });
      const timer = setTimeout(() => {
        try { request.abort(); } catch { /* ignore */ }
        finish({ ok: false, error: '连接超时，请检查代理网络', checkedAt });
      }, 12000);
      request.on('response', (response) => {
        let body = '';
        response.on('data', (chunk) => { if (body.length < 200_000) body += chunk.toString('utf8'); });
        response.on('end', () => {
          const latencyMs = Date.now() - start;
          try {
            const data = JSON.parse(body) as { success?: boolean; ip?: string; country?: string; country_code?: string; region?: string; city?: string; message?: string; flag?: { emoji?: string } };
            if (data.success === false) {
              finish({ ok: false, error: data.message || '出口检测服务返回失败', latencyMs, checkedAt });
              return;
            }
            if (!data.ip) {
              finish({ ok: false, error: '出口检测服务未返回 IP，请确认代理可访问外网', latencyMs, checkedAt });
              return;
            }
            finish({ ok: true, ip: data.ip, countryCode: data.country_code ? data.country_code.toUpperCase() : undefined, country: data.country, region: data.region, city: data.city, flag: data.flag && data.flag.emoji, latencyMs, checkedAt });
          } catch {
            finish({ ok: false, error: '出口检测响应无法解析（HTTP ' + response.statusCode + '）', latencyMs, checkedAt });
          }
        });
      });
      request.on('error', (error) => {
        finish({ ok: false, error: friendlyError(error.message), latencyMs: Date.now() - start, checkedAt });
      });
      request.end();
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: friendlyError(message), checkedAt };
  } finally {
    try { await ses.clearStorageData(); } catch { /* ignore */ }
    try { const anySession = ses as unknown as { closeAllConnections?: () => Promise<void> }; if (anySession.closeAllConnections) await anySession.closeAllConnections(); } catch { /* ignore */ }
  }
}
