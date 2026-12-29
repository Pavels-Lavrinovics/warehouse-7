// Shared by the tests: serves the game and opens it in headless Chromium with ?test.
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };

const SOFTWARE = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const HARDWARE = [
  '--enable-gpu',
  '--ignore-gpu-blocklist',
  ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
];

// errors collects page errors. openGame(init, options) loads a fresh page, running init before any game code.
//   gpu: draw on the real graphics card; the default software renderer is slow but gives the same picture every time
//   options.ref: take the game from this git commit instead of the working tree
//   options.viewport: page size
export async function launchGame({ gpu = false } = {}) {
  const server = http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    const file = path.join(ROOT, pathname === '/' ? 'index.html' : pathname);
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  let browser;
  try {
    browser = await chromium.launch({
      args: gpu ? HARDWARE : SOFTWARE,
    });
  } catch (e) {
    server.close();
    throw e;
  }
  const errors = [];

  async function openGame(init, { ref, viewport = { width: 640, height: 400 } } = {}) {
    const page = await browser.newPage({ viewport });
    page.on('pageerror', (e) => errors.push(e.message));
    // Three.js reports shader compilation failures through console.error, not as exceptions
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    // Three.js comes from node_modules, so the tests need no network
    await page.route(`${THREE_CDN}**`, (route) => {
      const file = route
        .request()
        .url()
        .slice(THREE_CDN.length)
        .replace(/^[^/]+\//, '');
      return route.fulfill({ path: path.join(ROOT, 'node_modules/three', file), contentType: 'text/javascript' });
    });
    if (ref)
      await page.route(/^http:\/\/127\.0\.0\.1:\d+\/(js\/.*)?(\?.*)?$/, (route) => {
        const file = new URL(route.request().url()).pathname.slice(1) || 'index.html';
        const body = execFileSync('git', ['show', `${ref}:${file}`], { cwd: ROOT, maxBuffer: 1e8 });
        return route.fulfill({ body, contentType: TYPES[path.extname(file)] });
      });
    if (init) await page.addInitScript(init);
    await page.goto(`http://127.0.0.1:${server.address().port}/?test`);
    await page.waitForFunction('window.ready', null, { timeout: 60_000 });
    return page;
  }

  async function close() {
    await browser.close();
    server.close();
  }
  return { version: browser.version(), errors, openGame, close };
}
