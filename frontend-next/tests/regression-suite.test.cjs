'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const parentRoot = path.resolve(root, '..');
const srcDir = path.join(root, 'src');
const { fetchRuntimeRoute } = require('./_runtime-html.cjs');

test('1. Runtime routes respond with valid HTML for exact matching URLs', async () => {
  const expectedRoutes = [
    { path: '/', status: 200 },
    { path: '/invoice/', status: 200 },
    { path: '/payment/', status: 200 },
    { path: '/login/', status: 200 },
    { path: '/admin/', status: 200 },
    { path: '/route-404-check/', status: 404 }
  ];

  for (const item of expectedRoutes) {
    const res = await fetchRuntimeRoute(item.path);
    assert.equal(res.status, item.status, `Unexpected status for ${item.path}`);
    assert.ok(res.html.includes('<!DOCTYPE html>') || res.html.includes('<html'), `Route must return valid HTML: ${item.path}`);
  }
});

test('2. No em dashes or en dashes exist across all Next.js sources', () => {
  function scanDir(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== '.next' && entry.name !== 'out') {
          scanDir(fullPath);
        }
      } else if (/\.(ts|tsx|js|mjs|css|json)$/.test(entry.name)) {
        const content = fs.readFileSync(fullPath, 'utf8');
        const lines = content.split('\n');
        lines.forEach((line, idx) => {
          assert.ok(
            !/[\u2013\u2014]/.test(line),
            `Found em/en dash in ${fullPath}:${idx + 1} -> ${line.trim()}`
          );
        });
      }
    }
  }

  scanDir(srcDir);
});

test('3. Next.js constants and business rules match production specifications', () => {
  const constantsPath = path.join(srcDir, 'lib/constants.ts');
  const content = fs.readFileSync(constantsPath, 'utf8');
  assert.ok(content.includes('regularMaxQty: 2'), 'Regular product max quantity must be 2');
  assert.ok(content.includes('specialMaxQty: 1'), 'Special product max quantity must be 1');
  assert.ok(content.includes('nightStart: 22'), 'Night hours start at 22');
  assert.ok(content.includes('nightEnd: 5'), 'Night hours end at 5');
});

test('4. CSS variables and animated border classes exist', () => {
  const cssPath = path.join(srcDir, 'app/globals.css');
  const content = fs.readFileSync(cssPath, 'utf8');
  assert.ok(content.includes('--bg-primary: #0a0e11'), 'Dark theme background must be #0a0e11');
  assert.ok(content.includes('--accent-green: #1fd18b'), 'Dark theme accent green must be #1fd18b');
  assert.ok(content.includes('.promo-lim'), 'Promo limit card class must exist');
  assert.ok(content.includes('conic-gradient'), 'Conic gradient spin border animation must exist');
});

test('5. Supabase configuration matches root client config', () => {
  const rootConfigPath = path.join(parentRoot, 'config.js');
  const nextConstantsPath = path.join(srcDir, 'lib/constants.ts');
  const rootConfig = fs.readFileSync(rootConfigPath, 'utf8');
  const nextConstants = fs.readFileSync(nextConstantsPath, 'utf8');

  assert.ok(rootConfig.includes('/api/supabase'), 'Root config must contain Supabase proxy URL');
  assert.ok(nextConstants.includes('/api/supabase'), 'Next.js constants must contain Supabase proxy URL');
  assert.ok(!nextConstants.includes('sb_publishable_'), 'Next.js constants must not contain publishable key');
});

test('6. Invoice runtime HTML contains prerendered loading fallback matching original page', async () => {
  const res = await fetchRuntimeRoute('/invoice/');
  assert.ok(res.html.includes('Memuat invoice...'), 'Invoice route must contain prerendered fallback matching original invoice/index.html');
});

test('7. Login runtime HTML contains staff portal credentials input fields', async () => {
  const res = await fetchRuntimeRoute('/login/');
  assert.ok(res.html.includes('Portal Staf JOKI.IN'), 'Login route must contain header text');
  assert.ok(res.html.includes('nama@jokiin.my.id'), 'Login route must contain email placeholder');
});

test('8. Admin runtime HTML contains token auth input and status dropdown', async () => {
  const res = await fetchRuntimeRoute('/admin/');
  assert.ok(res.html.includes('Admin Pesanan'), 'Admin route must contain title text');
  assert.ok(res.html.includes('Token admin'), 'Admin route must contain token placeholder');
  assert.ok(res.html.includes('Sudah dibayar'), 'Admin route must contain paid option');
});

test('9. Root runtime HTML contains header, promo limits, and catalog markers', async () => {
  const res = await fetchRuntimeRoute('/');
  assert.ok(res.html.includes('JOKI.IN'), 'Home route must contain brand name');
  assert.ok(res.html.includes('Katalog Layanan &amp; Produk') || res.html.includes('Katalog Layanan & Produk'), 'Home route must contain catalog section');
});

test('10. 404 runtime HTML contains error message and return link', async () => {
  const res = await fetchRuntimeRoute('/route-404-check/');
  assert.equal(res.status, 404);
  assert.ok(res.html.includes('404'), '404 route must contain 404 status code');
  assert.ok(res.html.includes('Halaman Tidak Ditemukan'), '404 route must contain error description');
  assert.ok(res.html.includes('Kembali ke Beranda'), '404 route must contain return link');
});
