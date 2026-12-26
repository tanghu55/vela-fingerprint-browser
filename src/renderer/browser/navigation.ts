import type { SearchEngine } from '../../shared/types';
import { searchUrl } from '../../shared/presets';

/** 搜索引擎在起始页与地址栏提示中的展示信息。 */
export const ENGINE_VALUES: SearchEngine[] = ['bing', 'google', 'duckduckgo', 'baidu'];
export const ENGINE_LABELS: Record<SearchEngine, string> = {
  bing: 'Bing',
  google: 'Google',
  duckduckgo: 'DuckDuckGo',
  baidu: '百度'
};
export const ENGINE_MARKS: Record<SearchEngine, string> = {
  bing: 'b',
  google: 'G',
  duckduckgo: 'D',
  baidu: '百'
};

export type InputIntent =
  | { kind: 'empty' }
  | { kind: 'url'; url: string }
  | { kind: 'search'; query: string };

export function normalizeEngine(raw: string | null | undefined): SearchEngine {
  const value = (raw ?? '').trim().toLowerCase();
  return (ENGINE_VALUES as string[]).includes(value) ? (value as SearchEngine) : 'bing';
}

function parseHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

const LOCAL_HOST = /^(localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|0\.0\.0\.0|\[::1\])(:\d{1,5})?([/?#].*)?$/i;
const IPV6_HOST = /^\[[0-9a-f:.]+\](:\d{1,5})?([/?#].*)?$/i;
const IPV4_HOST = /^\d{1,3}(\.\d{1,3}){3}(:\d{1,5})?([/?#].*)?$/;
const TOP_LEVEL_DOMAIN = /^(xn--[a-z0-9-]{2,}|[a-z\u00a1-\uffff]{2,24})$/i;

/**
 * 判断用户输入应当被当作网址访问还是交给搜索引擎。
 * 只放行 http/https 导航，其余一律作为搜索词，避免在起始页触发脚本或本地协议。
 */
export function classifyInput(raw: string): InputIntent {
  const value = raw.trim();
  if (!value) return { kind: 'empty' };
  if (/\s/.test(value)) return { kind: 'search', query: value };

  // 1. 带 http(s) 协议的完整网址
  if (/^https?:\/\//i.test(value)) {
    const url = parseHttpUrl(value);
    return url ? { kind: 'url', url: url.href } : { kind: 'search', query: value };
  }
  // 2. 其他带协议的输入（file:、javascript:、mailto: 等）一律搜索
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[^:/]+:\d+(?:[/?#].*)?$/i.test(value)) {
    return { kind: 'search', query: value };
  }
  // 3. 本机地址与 IP 默认使用 http
  if (LOCAL_HOST.test(value) || IPV6_HOST.test(value) || IPV4_HOST.test(value)) {
    const url = parseHttpUrl('http://' + value);
    if (url) return { kind: 'url', url: url.href };
  }
  // 4. 形如域名的输入默认升级为 https
  if (value.includes('.') && !value.includes('@')) {
    const url = parseHttpUrl('https://' + value);
    if (url) {
      const host = url.hostname;
      const labels = host.split('.');
      const tld = labels[labels.length - 1] ?? '';
      const shaped = labels.length >= 2 && labels.every((label) => label.length > 0) && host.length <= 253;
      if (shaped && TOP_LEVEL_DOMAIN.test(tld)) return { kind: 'url', url: url.href };
    }
  }
  return { kind: 'search', query: value };
}

export function resolveInput(raw: string, engine: SearchEngine): string | null {
  const intent = classifyInput(raw);
  if (intent.kind === 'empty') return null;
  if (intent.kind === 'url') return intent.url;
  return searchUrl(normalizeEngine(engine), intent.query);
}

export function hostOfUrl(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./i, '');
  } catch {
    return url;
  }
}
