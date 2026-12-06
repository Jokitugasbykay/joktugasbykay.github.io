import { NextRequest, NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import {
  AUTH_VARY_HEADER,
  PRIVATE_NO_STORE_CACHE_CONTROL,
  evaluateDigitalStoreGate,
} from '@/lib/admin-auth-gate';

interface CloudflareAuthEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  ADMIN_KAYLA_ID?: string;
  STAGING_AUTH_SERVICE?: {
    fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  };
}

export async function proxy(request: NextRequest) {
  let cfEnv: CloudflareAuthEnv = {};
  try {
    const ctx = await getCloudflareContext({ async: true });
    cfEnv = (ctx?.env || {}) as CloudflareAuthEnv;
  } catch {
    // Fallback to process.env outside Cloudflare Workers runtime
  }

  const fetchImpl: typeof fetch = cfEnv.STAGING_AUTH_SERVICE
    ? (input, init) => cfEnv.STAGING_AUTH_SERVICE!.fetch(input, init)
    : fetch;

  const decision = await evaluateDigitalStoreGate(
    request,
    {
      supabaseUrl: cfEnv.SUPABASE_URL || process.env.SUPABASE_URL || '',
      supabaseApiKey:
        cfEnv.SUPABASE_SERVICE_ROLE_KEY ||
        cfEnv.SUPABASE_ANON_KEY ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.SUPABASE_ANON_KEY ||
        '',
      adminKaylaId: cfEnv.ADMIN_KAYLA_ID || process.env.ADMIN_KAYLA_ID || '',
      timeoutMs: 5000,
    },
    fetchImpl
  );

  if (decision.action === 'respond') {
    return decision.response;
  }

  const response = NextResponse.next();
  if (decision.noStore) {
    response.headers.set('cache-control', PRIVATE_NO_STORE_CACHE_CONTROL);
    response.headers.set('pragma', 'no-cache');
    response.headers.set('vary', AUTH_VARY_HEADER);
  }
  return response;
}

export const config = {
  matcher: ['/produk-digital', '/produk-digital/:path*'],
};
