'use strict';

/* PWA (installable desktop + mobile app): manifest installability,
   service-worker safety contract (API never cached, versioned cache,
   old caches purged), icon assets decode to real PNGs of the declared
   sizes, and CSP compatibility (worker-src/manifest allowed from
   self, no unsafe-inline scripts). Sources are text modules because
   snapshot pushes reject binaries; Vite emits the real files. */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');

async function loadPwa() {
  return import(path.join(root, 'client', 'pwa.js'));
}

test('manifest meets installability criteria', async () => {
  const { PWA_MANIFEST } = await loadPwa();
  assert.equal(PWA_MANIFEST.name, 'RollSync — Smart Attendance System');
  assert.equal(PWA_MANIFEST.short_name, 'RollSync');
  assert.equal(PWA_MANIFEST.display, 'standalone');
  assert.equal(PWA_MANIFEST.start_url, '/');
  assert.equal(PWA_MANIFEST.scope, '/');
  assert.match(PWA_MANIFEST.theme_color, /^#[0-9a-f]{6}$/i);
  assert.match(PWA_MANIFEST.background_color, /^#[0-9a-f]{6}$/i);
  const sizes = PWA_MANIFEST.icons.map((i) => `${i.sizes}:${i.purpose}`);
  assert.ok(sizes.includes('192x192:any'), '192 any icon required');
  assert.ok(sizes.includes('512x512:any'), '512 any icon required');
  assert.ok(sizes.includes('512x512:maskable'), 'maskable icon required');
  for (const icon of PWA_MANIFEST.icons) {
    assert.equal(icon.type, 'image/png');
    assert.ok(icon.src.startsWith('/icons/'), `icon served same-origin: ${icon.src}`);
  }
});

test('icons decode to real PNGs at declared sizes', async () => {
  const { PWA_ICONS } = await import(path.join(root, 'client', 'pwaIcons.js'));
  const expect = { icon192: 192, icon512: 512, iconMaskable512: 512, appleTouch180: 180 };
  for (const [key, size] of Object.entries(expect)) {
    const buf = Buffer.from(PWA_ICONS[key], 'base64');
    assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${key} PNG signature`);
    assert.equal(buf.readUInt32BE(16), size, `${key} width`);
    assert.equal(buf.readUInt32BE(20), size, `${key} height`);
  }
});

test('service worker: API network-only, shell cached, versioned purge', async () => {
  const { serviceWorkerSource } = await loadPwa();
  const sw = serviceWorkerSource('testbuild123');
  assert.ok(sw.includes("const CACHE = 'rollsync-shell-testbuild123'"), 'cache versioned per build');
  assert.ok(sw.includes("url.pathname.startsWith('/api/')"), 'API bypass present');
  assert.ok(!/cache\.put\([^)]*api/.test(sw), 'API responses never cached');
  assert.ok(sw.includes("req.mode === 'navigate'"), 'navigation fallback present');
  assert.ok(sw.includes("caches.match('/index.html')"), 'offline shell fallback');
  assert.ok(sw.includes('caches.delete'), 'old caches purged on activate');
  assert.ok(sw.includes('skipWaiting') && sw.includes('clients.claim'), 'update takes over, no stale trap');
  assert.ok(sw.includes("'/manifest.webmanifest'"), 'manifest precached');
  /* SW source must be syntactically valid JS. */
  assert.doesNotThrow(() => new Function(sw), 'SW parses');
});

test('index.html links manifest + theme; CSP allows worker/manifest from self', () => {
  const html = fs.readFileSync(path.join(root, 'client', 'index.html'), 'utf8');
  assert.ok(html.includes('<link rel="manifest" href="/manifest.webmanifest" />'));
  assert.ok(html.includes('name="theme-color"'));
  assert.ok(html.includes('apple-touch-icon'));
  const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  const all = vercel.headers.flatMap((h) => h.headers);
  const csp = all.find((h) => h.key === 'Content-Security-Policy').value;
  assert.ok(csp.includes("worker-src 'self'"), 'CSP worker-src self');
  assert.ok(csp.includes("default-src 'self'"), 'manifest falls under default-src self');
  assert.ok(!/script-src[^;]*unsafe-inline/.test(csp), 'no unsafe-inline scripts');
  const swHeaders = vercel.headers.find((h) => h.source === '/sw.js');
  assert.ok(swHeaders, 'sw.js header rule present');
  assert.ok(swHeaders.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('must-revalidate')),
    'sw.js revalidated so updates are seen');
});

test('client registers SW + install prompt without touching auth', () => {
  const main = fs.readFileSync(path.join(root, 'client', 'src', 'main.jsx'), 'utf8');
  assert.ok(main.includes("navigator.serviceWorker.register('/sw.js')"));
  assert.ok(main.includes('beforeinstallprompt'));
  const banner = fs.readFileSync(path.join(root, 'client', 'src', 'components', 'InstallPrompt.jsx'), 'utf8');
  assert.ok(banner.includes('Add to Home Screen'), 'iOS instructions present');
  assert.ok(banner.includes('display-mode: standalone'), 'hidden once installed');
  assert.ok(banner.includes('Internet nahi hai'), 'honest offline message');
  assert.ok(!banner.includes('/api/'), 'banner never calls the API');
});

test('/download page: public route, install button, all platform steps', () => {
  const app = fs.readFileSync(path.join(root, 'client', 'src', 'App.jsx'), 'utf8');
  assert.ok(app.includes("=== '/download'"), 'download route registered');
  const page = fs.readFileSync(path.join(root, 'client', 'src', 'components', 'DownloadPage.jsx'), 'utf8');
  assert.ok(page.includes('Install RollSync App'), 'big install button');
  assert.ok(page.includes('Windows Desktop') && page.includes('Android') && page.includes('iPhone'),
    'desktop + Android + iPhone instructions');
  assert.ok(page.includes('Add to Home Screen'), 'iOS steps');
  assert.ok(page.includes('System Requirements'));
  assert.ok(page.includes('href="/"'), 'link back to login');
  assert.ok(!page.includes('/api/'), 'download page needs no API/login');
});
