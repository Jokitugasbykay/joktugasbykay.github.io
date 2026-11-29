import {applyUiPatch} from './ui-patch.mjs';
import {enableAttachments} from './enable-attachments.mjs';
const ALLOWED_PATHS = new Set(["/", "/index.html", "/services", "/services/"]);
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!ALLOWED_PATHS.has(url.pathname) || !["GET", "HEAD"].includes(request.method)) {
      return new Response("Not found", { status: 404 });
    }
    url.hostname = "jokiin.my.id";
    const originRequest = new Request(url, request);
    const original = await env.STOREFRONT.fetch(originRequest);
    if (request.method !== "GET" || original.status !== 200 || !original.headers.get("content-type")?.includes("text/html")) return original;
    const source = await original.text();
    const html = env.TASK_UPLOADS_ENABLED === 'true' ? enableAttachments(source) : source;
    const fixed = html.replaceAll(/fetch\('https:\/\/jokiin-payment-api\.gamingyoga14\.workers\.dev(\/api\/(?:create-mayar-payment|upload-task-file|check-status))(?=['?])/g, "fetch('$1");
    const patched = applyUiPatch(fixed);
    const headers = new Headers(original.headers);
    headers.set("x-jokiin-ui-patch", patched === null ? "baseline-mismatch" : "applied");
    for (const name of ["etag", "last-modified", "content-length", "content-encoding", "accept-ranges", "content-range"]) headers.delete(name);
    headers.set("cache-control", "no-store");
    if (fixed !== html) headers.set("x-jokiin-checkout-routing", "same-origin");
    return new Response(patched ?? fixed, { status: 200, headers });
  }
};