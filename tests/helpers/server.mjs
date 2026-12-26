import http from 'node:http';

const COLLECT_HTML = [
  '<!doctype html><html><head><meta charset="utf-8"><title>Vela Fingerprint Probe</title></head><body style="font-family: sans-serif; padding: 24px">',
  '<h1>Fingerprint Probe</h1><p>This page is served from the local QA server.</p><canvas id="c" width="160" height="80"></canvas>',
  '<script>',
  '(function () {',
  '  function fnv(input) { let h = 0x811c9dc5; for (let i = 0; i < input.length; i++) { h ^= input.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, "0"); }',
  '  const canvas = document.getElementById("c");',
  '  const ctx = canvas.getContext("2d");',
  '  const grad = ctx.createLinearGradient(0, 0, 160, 80); grad.addColorStop(0, "#ff7a59"); grad.addColorStop(0.5, "#8b7cf6"); grad.addColorStop(1, "#44d7c4");',
  '  ctx.fillStyle = grad; ctx.fillRect(0, 0, 160, 80); ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.font = "bold 18px sans-serif"; ctx.fillText("Vela FP 2026", 12, 46);',
  '  const dataUrl = canvas.toDataURL("image/png");',
  '  const probe = document.createElement("canvas"); probe.width = 64; probe.height = 32; const pctx = probe.getContext("2d"); pctx.fillStyle = "#334455"; pctx.fillRect(0, 0, 64, 32); pctx.fillStyle = "#ffffff"; pctx.fillRect(5, 5, 24, 12);',
  '  const raw = pctx.getImageData(0, 0, 64, 32).data; let rawHash = ""; for (let i = 0; i < raw.length; i += 97) rawHash += raw[i].toString(16).padStart(2, "0");',
  '  let glVendor = null, glRenderer = null, glError = null;',
  '  try { const glCanvas = document.createElement("canvas"); const gl = glCanvas.getContext("webgl"); if (gl) { const ext = gl.getExtension("WEBGL_debug_renderer_info"); if (ext) { glVendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL); glRenderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL); } } } catch (e) { glError = String(e); }',
  '  const uad = navigator.userAgentData || null;',
  '  const result = {',
  '    userAgent: navigator.userAgent, appVersion: navigator.appVersion, platform: navigator.platform, language: navigator.language, languages: Array.from(navigator.languages),',
  '    hardwareConcurrency: navigator.hardwareConcurrency, deviceMemory: navigator.deviceMemory, maxTouchPoints: navigator.maxTouchPoints,',
  '    webdriver: navigator.webdriver, vendor: navigator.vendor, doNotTrack: navigator.doNotTrack,',
  '    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, timezoneOffset: new Date().getTimezoneOffset(),',
  '    screenWidth: screen.width, screenHeight: screen.height, availWidth: screen.availWidth, availHeight: screen.availHeight, devicePixelRatio: window.devicePixelRatio,',
  '    canvasHash: fnv(dataUrl), canvasLength: dataUrl.length, rawHash: fnv(rawHash), glVendor: glVendor, glRenderer: glRenderer, glError: glError,',
  '    webrtc: typeof RTCPeerConnection, uaData: uad ? { brands: uad.brands, platform: uad.platform, mobile: uad.mobile } : null,',
  '    origin: location.origin, path: location.pathname',
  '  };',
  '  window.__fp = result;',
  '  window.__fpReady = (uad && uad.getHighEntropyValues) ? uad.getHighEntropyValues(["uaFullVersion", "platformVersion", "architecture", "bitness", "fullVersionList"]).then(function (v) { window.__fp.highEntropy = v; return true; }).catch(function (e) { window.__fp.highEntropyError = String(e); return true; }) : Promise.resolve(true);',
  '  window.__geo = new Promise(function (resolve) { if (!navigator.geolocation) { resolve(null); return; } navigator.geolocation.getCurrentPosition(function (p) { resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy }); }, function (e) { resolve({ error: e.message, code: e.code }); }); });',
  '})();',
  '</script></body></html>'
].join('\n');

export async function startTestServer() {
  const state = { headers: null, requests: [] };
  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url || '/', 'http://127.0.0.1');
    state.requests.push({ path: parsed.pathname, at: Date.now() });
    if (parsed.pathname === '/collect') {
      state.headers = req.headers;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(COLLECT_HTML);
      return;
    }
    if (parsed.pathname === '/headers') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(state.headers || {}));
      return;
    }
    if (parsed.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    if (parsed.pathname === '/plain') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('<!doctype html><html><head><title>Vela Plain Page</title></head><body><h1>Plain QA page</h1></body></html>');
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    url: 'http://127.0.0.1:' + port,
    state,
    async close() { await new Promise((resolve) => server.close(resolve)); }
  };
}
