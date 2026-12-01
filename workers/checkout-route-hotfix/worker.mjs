import { applyUiPatch } from './ui-patch.mjs';
import { enableAttachments } from './enable-attachments.mjs';
import { PRIVACY_HTML, TERMS_HTML, LEGAL_CSS } from './legal-pages.mjs';

const ALLOWED_PATHS = new Set(['/', '/index.html', '/services', '/services/', '/prices', '/prices/', '/testimonials', '/testimonials/']);
const LEGAL_ASSETS = new Map([
  ['/privacy', { body: PRIVACY_HTML, type: 'text/html; charset=utf-8' }],
  ['/privacy/', { body: PRIVACY_HTML, type: 'text/html; charset=utf-8' }],
  ['/terms', { body: TERMS_HTML, type: 'text/html; charset=utf-8' }],
  ['/terms/', { body: TERMS_HTML, type: 'text/html; charset=utf-8' }],
  ['/assets/legal-page.css', { body: LEGAL_CSS, type: 'text/css; charset=utf-8' }]
]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response('Not found', { status: 404 });
    }
    const legalAsset = LEGAL_ASSETS.get(url.pathname);
    if (legalAsset) {
      return new Response(request.method === 'HEAD' ? null : legalAsset.body, {
        status: 200,
        headers: {
          'content-type': legalAsset.type,
          'cache-control': 'public, max-age=300',
          'x-content-type-options': 'nosniff',
          'x-robots-tag': 'all',
          'x-jokiin-legal-page': 'edge-static'
        }
      });
    }
    if (!ALLOWED_PATHS.has(url.pathname)) {
      return new Response('Not found', { status: 404 });
    }
    url.hostname = 'jokiin.my.id';
    const originRequest = new Request(url, request);
    const original = await env.STOREFRONT.fetch(originRequest);
    if (request.method !== 'GET' || original.status !== 200 || !original.headers.get('content-type')?.includes('text/html')) return original;
    const source = await original.text();
    const html = env.TASK_UPLOADS_ENABLED === 'true' ? enableAttachments(source) : source;
    const fixed = html.replaceAll(/fetch\('https:\/\/jokiin-payment-api\.gamingyoga14\.workers\.dev(\/api\/(?:create-mayar-payment|upload-task-file|check-status))(?=['?])/g, "fetch('$1");
    const patched = applyUiPatch(fixed);
    const headers = new Headers(original.headers);
    headers.set('x-jokiin-ui-patch', patched === null ? 'baseline-mismatch' : 'applied');
    for (const name of ['etag', 'last-modified', 'content-length', 'content-encoding', 'accept-ranges', 'content-range']) headers.delete(name);
    headers.set('cache-control', 'no-store');
    if (fixed !== html) headers.set('x-jokiin-checkout-routing', 'same-origin');
    return new Response(patched ?? fixed, { status: 200, headers });
  }
};
