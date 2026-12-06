'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const NEXT_APP_HTML_DIR = path.join(ROOT, '.next', 'server', 'app');
const LEGACY_OUT_DIR = path.join(ROOT, 'out');

function routeToBuildHtmlCandidates(routePath) {
  const clean = routePath.replace(/^\/+|\/+$/g, '');
  if (!clean) {
    return [
      path.join(NEXT_APP_HTML_DIR, 'index.html'),
      path.join(LEGACY_OUT_DIR, 'index.html'),
    ];
  }
  if (clean === '404' || clean === '_not-found' || clean.includes('404')) {
    return [
      path.join(NEXT_APP_HTML_DIR, '_not-found.html'),
      path.join(LEGACY_OUT_DIR, '404.html'),
      path.join(LEGACY_OUT_DIR, '_not-found', 'index.html'),
    ];
  }
  return [
    path.join(NEXT_APP_HTML_DIR, `${clean}.html`),
    path.join(NEXT_APP_HTML_DIR, clean, 'index.html'),
    path.join(LEGACY_OUT_DIR, clean, 'index.html'),
  ];
}

async function fetchRuntimeRoute(routePath, options = {}) {
  const baseUrl = (process.env.JOKIIN_RUNTIME_URL || '').trim().replace(/\/+$/, '');
  if (baseUrl) {
    const res = await fetch(`${baseUrl}${routePath}`, {
      redirect: options.redirect || 'manual',
      headers: options.headers || { accept: 'text/html' },
    });
    const html = await res.text();
    return {
      mode: 'http',
      status: res.status,
      headers: res.headers,
      html,
    };
  }

  for (const candidate of routeToBuildHtmlCandidates(routePath)) {
    if (fs.existsSync(candidate)) {
      return {
        mode: 'build-artifact',
        status: routePath.includes('not-found') || routePath.includes('404') ? 404 : 200,
        headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
        html: fs.readFileSync(candidate, 'utf8'),
      };
    }
  }

  throw new Error(
    `Runtime route ${routePath} unavailable: set JOKIIN_RUNTIME_URL or run next/opennext build first.`
  );
}

function isLiveHttpMode() {
  return Boolean((process.env.JOKIIN_RUNTIME_URL || '').trim());
}

module.exports = {
  fetchRuntimeRoute,
  isLiveHttpMode,
};
