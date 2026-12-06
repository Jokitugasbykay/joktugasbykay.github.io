export interface AdminAuthGateConfig {
  supabaseUrl: string;
  supabaseApiKey: string;
  adminKaylaId: string;
  timeoutMs?: number;
}

export type AdminAuthVerificationResult =
  | { ok: true; userId: string }
  | { ok: false; reason: 'unauthenticated' | 'forbidden' | 'error' };

export type DigitalStoreGateDecision =
  | { action: 'allow'; noStore: boolean }
  | { action: 'respond'; response: Response };

export const PRIVATE_NO_STORE_CACHE_CONTROL =
  'private, no-store, no-cache, must-revalidate, max-age=0';
export const AUTH_VARY_HEADER = 'Cookie, Authorization';

const MAX_COOKIE_HEADER_BYTES = 32768;
const MAX_COOKIE_VALUE_BYTES = 16384;
const MAX_TOKEN_LENGTH = 8192;
const MAX_CHUNKS = 16;

const PUBLIC_ASSET_ALLOWLIST_RE =
  /^\/produk-digital\/(?:[a-z0-9_-]+\/)*[a-z0-9][a-z0-9._-]*\.(?:png|jpg|jpeg|gif|svg|ico|webp|woff|woff2|ttf|eot)$/i;
const PATH_TRAVERSAL_RE = /(?:^|\/)\.\.(?:\/|$)|%2e|%2f|%5c|\\|\0|\/\//i;

export const DIGITAL_LOCKED_HTML = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>403 Akses Ditolak - JOKI.IN</title>
<style>
body { background: #0d1117; color: #f0f6fc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; text-align: center; }
.card { background: #161b22; border: 1px solid rgba(255,255,255,0.1); border-radius: 16px; padding: 36px 28px; max-width: 440px; box-shadow: 0 10px 30px rgba(0,0,0,0.5); }
.badge { display: inline-block; padding: 4px 14px; border-radius: 999px; background: rgba(239,68,68,0.15); color: #ef4444; font-size: 12px; font-weight: 700; margin-bottom: 16px; letter-spacing: 0.5px; border: 1px solid rgba(239,68,68,0.3); }
h1 { font-size: 20px; font-weight: 700; margin-bottom: 12px; }
p { font-size: 14px; color: #8b949e; line-height: 1.6; margin-bottom: 24px; }
a { display: inline-block; padding: 10px 22px; border-radius: 8px; background: #10b981; color: #fff; text-decoration: none; font-weight: 600; font-size: 14px; transition: background 0.2s; }
a:hover { background: #059669; }
</style>
</head>
<body>
<div class="card">
  <div class="badge">AKSES TERBATAS</div>
  <h1>Khusus Admin Kayla</h1>
  <p>Modul Toko Produk Digital sedang dalam masa pengembangan dan pengujian internal terbatas. Akses publik akan dibuka setelah pengujian selesai.</p>
  <a href="/">Kembali ke Beranda</a>
</div>
</body>
</html>`;

export function isDigitalStoreRoute(pathname: string): boolean {
  const normalized = pathname.toLowerCase();
  return normalized === '/produk-digital' || normalized.startsWith('/produk-digital/');
}

export function isAllowedPublicAssetPath(pathname: string): boolean {
  if (!pathname || PATH_TRAVERSAL_RE.test(pathname)) {
    return false;
  }
  return PUBLIC_ASSET_ALLOWLIST_RE.test(pathname);
}

function parseCookieHeader(cookieHeader: string): Map<string, string> | null {
  if (!cookieHeader) return new Map();
  if (cookieHeader.length > MAX_COOKIE_HEADER_BYTES) return null;

  const result = new Map<string, string>();
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!key) continue;
    result.set(key, val);
  }
  return result;
}

function decodeBase64Utf8(encoded: string): string | null {
  if (!encoded || encoded.length > MAX_COOKIE_VALUE_BYTES) return null;
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) return null;
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);

  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function parseSessionPayloadToToken(rawValue: string): string | null {
  if (!rawValue || rawValue.length > MAX_COOKIE_VALUE_BYTES) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawValue).trim();
  } catch {
    return null;
  }
  if (!decoded || decoded.length > MAX_COOKIE_VALUE_BYTES) return null;

  if (decoded.startsWith('base64-')) {
    const fromB64 = decodeBase64Utf8(decoded.slice(7));
    if (!fromB64) return null;
    decoded = fromB64.trim();
  }

  if (!decoded) return null;

  if (decoded.startsWith('{') || decoded.startsWith('[')) {
    try {
      const parsed = JSON.parse(decoded) as { access_token?: unknown } | unknown[];
      let token: string | null = null;
      if (Array.isArray(parsed)) {
        token = typeof parsed[0] === 'string' ? parsed[0].trim() : null;
      } else if (parsed && typeof parsed === 'object') {
        token = typeof parsed.access_token === 'string' ? parsed.access_token.trim() : null;
      }
      if (!token || token.length > MAX_TOKEN_LENGTH || /\s/.test(token)) return null;
      return token;
    } catch {
      return null;
    }
  }

  if (decoded.length > MAX_TOKEN_LENGTH || /\s/.test(decoded)) return null;
  return decoded;
}

function extractChunkedSupabaseCookie(cookies: Map<string, string>): string | null {
  const groups = new Map<string, Map<number, string>>();

  for (const [key, val] of cookies.entries()) {
    const match = key.match(/^(sb-[a-z0-9]+-auth-token)\.(\d+)$/i);
    if (!match) continue;
    const baseKey = match[1].toLowerCase();
    const index = Number(match[2]);
    if (!Number.isSafeInteger(index) || index < 0 || index >= MAX_CHUNKS) {
      return null;
    }
    let chunkMap = groups.get(baseKey);
    if (!chunkMap) {
      chunkMap = new Map<number, string>();
      groups.set(baseKey, chunkMap);
    }
    chunkMap.set(index, val);
  }

  for (const chunkMap of groups.values()) {
    if (chunkMap.size === 0 || chunkMap.size > MAX_CHUNKS) return null;
    let combined = '';
    for (let i = 0; i < chunkMap.size; i++) {
      if (!chunkMap.has(i)) {
        // Missing chunk or non-contiguous sequence: fail closed.
        return null;
      }
      const chunkVal = chunkMap.get(i)!;
      combined += chunkVal;
      if (combined.length > MAX_COOKIE_VALUE_BYTES) return null;
    }
    const token = parseSessionPayloadToToken(combined);
    if (token) return token;
  }

  return null;
}

export function extractAuthTokenFromHeaders(headers: Headers): string | null {
  if (headers.has('authorization')) {
    const authHeader = headers.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+([^\s]+)$/i);
    if (!match) return null;
    const token = match[1].trim();
    if (!token || token.length > MAX_TOKEN_LENGTH) return null;
    return token;
  }

  const cookieHeader = headers.get('cookie') || '';
  const cookies = parseCookieHeader(cookieHeader);
  if (!cookies || cookies.size === 0) return null;

  const directAccess = cookies.get('sb-access-token');
  if (directAccess !== undefined) {
    return parseSessionPayloadToToken(directAccess);
  }

  for (const [key, val] of cookies.entries()) {
    if (/^sb-[a-z0-9]+-auth-token$/i.test(key)) {
      return parseSessionPayloadToToken(val);
    }
  }

  return extractChunkedSupabaseCookie(cookies);
}

export async function verifyAdminKaylaToken(
  headers: Headers,
  config: AdminAuthGateConfig,
  fetchImpl: typeof fetch = fetch
): Promise<AdminAuthVerificationResult> {
  const token = extractAuthTokenFromHeaders(headers);
  if (typeof token !== 'string' || !token.trim()) {
    return { ok: false, reason: 'unauthenticated' };
  }

  const supabaseUrl = (config.supabaseUrl || '').trim().replace(/\/+$/, '');
  const supabaseApiKey = (config.supabaseApiKey || '').trim();
  const adminKaylaId = (config.adminKaylaId || '').trim();
  const timeoutMs = config.timeoutMs ?? 5000;

  if (!supabaseUrl || !supabaseApiKey || !adminKaylaId) {
    return { ok: false, reason: 'error' };
  }

  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  try {
    const user = await Promise.race([
      (async () => {
        const res = await fetchImpl(`${supabaseUrl}/auth/v1/user`, {
          headers: {
            apikey: supabaseApiKey,
            authorization: `Bearer ${token}`,
          },
          redirect: 'manual',
          signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403) {
          return { __unauth: true as const };
        }
        if (!res.ok) {
          throw new Error(`Supabase auth error ${res.status}`);
        }
        return (await res.json()) as { id?: unknown };
      })(),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          controller.abort();
          reject(new Error('Auth verification timed out'));
        }, timeoutMs);
      }),
    ]);

    if ('__unauth' in user) {
      return { ok: false, reason: 'unauthenticated' };
    }
    if (!user || typeof user.id !== 'string' || !user.id.trim()) {
      return { ok: false, reason: 'unauthenticated' };
    }
    if (user.id !== adminKaylaId) {
      return { ok: false, reason: 'forbidden' };
    }
    return { ok: true, userId: user.id };
  } catch {
    return { ok: false, reason: 'error' };
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    controller.abort();
  }
}

export async function evaluateDigitalStoreGate(
  request: Request,
  config: AdminAuthGateConfig,
  fetchImpl: typeof fetch = fetch
): Promise<DigitalStoreGateDecision> {
  const url = new URL(request.url);
  if (!isDigitalStoreRoute(url.pathname)) {
    return { action: 'allow', noStore: false };
  }

  if (isAllowedPublicAssetPath(url.pathname)) {
    return { action: 'allow', noStore: false };
  }

  const auth = await verifyAdminKaylaToken(request.headers, config, fetchImpl);
  if (auth.ok) {
    return { action: 'allow', noStore: true };
  }

  const securityHeaders = {
    'cache-control': PRIVATE_NO_STORE_CACHE_CONTROL,
    pragma: 'no-cache',
    vary: AUTH_VARY_HEADER,
  };

  if (auth.reason === 'forbidden') {
    return {
      action: 'respond',
      response: new Response(request.method === 'HEAD' ? null : DIGITAL_LOCKED_HTML, {
        status: 403,
        headers: {
          ...securityHeaders,
          'content-type': 'text/html; charset=utf-8',
        },
      }),
    };
  }

  const accept = request.headers.get('accept') || '';
  if (accept.includes('text/html') || request.method === 'GET') {
    const redirectLocation = new URL(
      `/login?redirect=${encodeURIComponent(url.pathname + url.search)}`,
      url.origin
    ).toString();
    return {
      action: 'respond',
      response: new Response(null, {
        status: 302,
        headers: {
          ...securityHeaders,
          location: redirectLocation,
        },
      }),
    };
  }

  return {
    action: 'respond',
    response: new Response(
      request.method === 'HEAD' ? null : JSON.stringify({ error: 'Login admin diperlukan.' }),
      {
        status: 401,
        headers: {
          ...securityHeaders,
          'content-type': 'application/json; charset=utf-8',
        },
      }
    ),
  };
}
