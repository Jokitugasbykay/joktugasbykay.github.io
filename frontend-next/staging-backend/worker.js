const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const ALLOWED_EXT = new Set(['pdf', 'doc', 'docx', 'zip', 'jpg', 'jpeg', 'png', 'txt']);

function corsHeaders(request, env) {
  const origin = request.headers.get('origin') || '';
  const allowedOrigin = env.ALLOWED_ORIGIN || 'https://jokiin-web-staging.gamingyoga14.workers.dev';
  const isLocal = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(origin);
  const allowOrigin = origin === allowedOrigin || isLocal ? origin : allowedOrigin;
  return {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'private, no-store, no-cache, must-revalidate, max-age=0',
    'vary': 'Origin, Authorization, Cookie',
    'access-control-allow-origin': allowOrigin,
    'access-control-allow-headers':
      'content-type,authorization,apikey,x-order-id,x-order-key,x-file-name,x-file-size',
    'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
  };
}

function jsonResponse(request, env, body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(request, env) });
}

async function sha256Hex(buffer) {
  const hash = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return jsonResponse(request, env, {
        ok: true,
        worker: 'jokiin-payment-api-staging',
        env: env.APP_ENV || 'staging',
        r2Bound: Boolean(env.TASK_ATTACHMENTS),
      });
    }

    // Isolated Staging Auth Verification Endpoint (Mock Supabase /auth/v1/user)
    if (url.pathname === '/auth/v1/user' && request.method === 'GET') {
      const authHeader = request.headers.get('authorization') || '';
      const token = authHeader.replace(/^Bearer\s+/i, '').trim();
      const adminToken = env.STAGING_ADMIN_TOKEN || 'staging-admin-jwt-demo';
      const nonAdminToken = env.STAGING_NON_ADMIN_TOKEN || 'staging-non-admin-jwt-demo';
      const expiredToken = 'staging-expired-jwt-demo';
      const timeoutToken = 'staging-timeout-jwt-demo';

      if (token === timeoutToken) {
        await new Promise((r) => setTimeout(r, 6000));
        return jsonResponse(request, env, { error: 'timeout_simulated' }, 504);
      }
      if (token === expiredToken) {
        return jsonResponse(request, env, { error: 'token_expired' }, 401);
      }
      if (token === adminToken) {
        return jsonResponse(request, env, {
          id: env.STAGING_ADMIN_ID || 'staging-admin-0000-0000-0000-000000000001',
          email: 'staging-admin@jokiin.test',
          role: 'authenticated',
        });
      }
      if (token === nonAdminToken) {
        return jsonResponse(request, env, {
          id: env.STAGING_NON_ADMIN_ID || 'staging-user-0000-0000-0000-000000000002',
          email: 'staging-user@jokiin.test',
          role: 'authenticated',
        });
      }
      return jsonResponse(request, env, { error: 'invalid_token' }, 401);
    }

    // Mock Digital Store API (Staging only, matches jokiin-payment-api contract)
    if (url.pathname.startsWith('/api/digital-store/')) {
      const authHeader = request.headers.get('authorization') || '';
      const token = authHeader.replace(/^Bearer\s+/i, '').trim();
      const adminToken = env.STAGING_ADMIN_TOKEN || 'staging-admin-jwt-demo';
      if (!token) {
        return jsonResponse(request, env, { error: 'Login admin diperlukan.', code: 'UNAUTHORIZED' }, 401);
      }
      if (token !== adminToken) {
        return jsonResponse(request, env, { error: 'Akses ditolak (staging).', code: 'FORBIDDEN' }, 403);
      }

      if (url.pathname === '/api/digital-store/auth-verify' && request.method === 'GET') {
        return jsonResponse(request, env, {
          ok: true,
          mode: 'staging-mock',
          user_id: env.STAGING_ADMIN_ID || 'staging-admin-0000-0000-0000-000000000001',
        });
      }

      if (url.pathname === '/api/digital-store/products' && request.method === 'GET') {
        return jsonResponse(request, env, {
          ok: true,
          mode: 'staging-mock',
          products: [
            {
              id: 'stg-mlbb-5',
              slug: 'mlbb-5-diamonds',
              nama: 'Mobile Legends 5 Diamonds (Staging)',
              kategori: 'Top Up Game',
              provider: 'Mobile Legends',
              deskripsi: 'Mock produk digital staging.',
              harga_dasar: 2590,
              diskon_persen: 0,
              stok: 99,
              is_active: true,
            },
          ],
        });
      }

      if (url.pathname.startsWith('/api/digital-store/products/') && request.method === 'GET') {
        const slug = decodeURIComponent(url.pathname.slice('/api/digital-store/products/'.length));
        return jsonResponse(request, env, {
          ok: true,
          mode: 'staging-mock',
          product: {
            id: `stg-${slug}`,
            slug,
            nama: `Produk Staging (${slug})`,
            kategori: 'Top Up Game',
            harga_dasar: 10000,
            stok: 99,
            is_active: true,
          },
        });
      }

      if (url.pathname === '/api/digital-store/checkout' && request.method === 'POST') {
        const orderId = `STG-DIG-${Date.now()}`;
        return jsonResponse(
          request,
          env,
          {
            ok: true,
            mode: 'staging-mock',
            order_id: orderId,
            payment_status: 'PENDING',
            payment_url: `https://jokiin-web-staging.gamingyoga14.workers.dev/produk-digital/pesanan/?order=${orderId}`,
          },
          201
        );
      }

      if (url.pathname.startsWith('/api/digital-store/orders/') && request.method === 'GET') {
        const orderId = decodeURIComponent(url.pathname.slice('/api/digital-store/orders/'.length));
        return jsonResponse(request, env, {
          ok: true,
          mode: 'staging-mock',
          order: { id: orderId, payment_status: 'PAID' },
        });
      }
    }

    // Mock Promo Endpoint (Staging only)
    if (url.pathname === '/api/promo' && request.method === 'GET') {
      const code = (url.searchParams.get('code') || '').trim().toUpperCase();
      if (code === 'STAGING10') {
        return jsonResponse(request, env, {
          valid: true,
          code: 'STAGING10',
          discount_percent: 10,
          mode: 'staging-mock',
        });
      }
      return jsonResponse(request, env, { valid: false, error: 'Kode promo staging tidak valid.' }, 400);
    }

    // Mock Checkout & Payment Creation (Zero real Mayar calls)
    if (
      (url.pathname === '/api/create-mayar-payment' ||
        url.pathname === '/api/checkout/spesial' ||
        url.pathname === '/api/checkout/reguler') &&
      request.method === 'POST'
    ) {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse(request, env, { error: 'Payload JSON tidak valid.' }, 400);
      }
      const orderId = `STG-${Date.now()}`;
      return jsonResponse(
        request,
        env,
        {
          ok: true,
          mode: 'staging-mock',
          order_id: orderId,
          order_code: orderId,
          payment_status: 'PENDING',
          payment_url: `https://jokiin-web-staging.gamingyoga14.workers.dev/payment/?order=${orderId}&mock=1`,
          amount: Number(body?.amount || body?.total || 20000),
        },
        201
      );
    }

    // Mock Payment Status Recovery
    if (url.pathname === '/api/check-status' && request.method === 'GET') {
      const orderId = (url.searchParams.get('order') || url.searchParams.get('id') || '').trim();
      const sim = (url.searchParams.get('sim') || 'PAID').trim().toUpperCase();
      const status = ['PENDING', 'PAID', 'CANCELED'].includes(sim) ? sim : 'PAID';
      if (!orderId) {
        return jsonResponse(request, env, { error: 'Parameter order wajib diisi.' }, 400);
      }
      return jsonResponse(request, env, {
        ok: true,
        mode: 'staging-mock',
        order_id: orderId,
        payment_status: status,
      });
    }

    // Real R2 Staging Bucket Upload + SHA-256 Verification
    if (url.pathname === '/api/upload-task-file' && request.method === 'POST') {
      if (!env.TASK_ATTACHMENTS) {
        return jsonResponse(request, env, { error: 'R2 staging bucket belum terikat.' }, 503);
      }
      const orderId = (request.headers.get('x-order-id') || 'STG-TEST').replace(/[^A-Za-z0-9_-]/g, '');
      const rawName = request.headers.get('x-file-name') || 'sample.txt';
      let fileName;
      try {
        fileName = decodeURIComponent(rawName).replace(/[\\/\0]/g, '');
      } catch {
        return jsonResponse(request, env, { error: 'Nama file tidak valid.' }, 400);
      }
      const ext = fileName.split('.').pop()?.toLowerCase() || '';
      if (!ALLOWED_EXT.has(ext)) {
        return jsonResponse(request, env, { error: 'Ekstensi file tidak didukung.' }, 400);
      }
      const bytes = await request.arrayBuffer();
      if (bytes.byteLength < 1 || bytes.byteLength > MAX_UPLOAD_BYTES) {
        return jsonResponse(request, env, { error: 'Ukuran file tidak valid (1B - 50MB).' }, 400);
      }
      const hash = await sha256Hex(bytes);
      const key = `staging-tests/${orderId}/${hash}-${fileName}`;
      const stored = await env.TASK_ATTACHMENTS.put(key, bytes, {
        httpMetadata: { contentType: 'application/octet-stream', cacheControl: 'private, no-store' },
        customMetadata: { orderId, sha256: hash, env: 'staging' },
      });
      if (!stored || stored.size !== bytes.byteLength) {
        return jsonResponse(request, env, { error: 'Verifikasi ukuran R2 staging gagal.' }, 502);
      }
      return jsonResponse(
        request,
        env,
        {
          ok: true,
          bucket: 'jokiin-task-attachments-staging',
          attachment: {
            name: fileName,
            size: stored.size,
            sha256: hash,
            r2_key: key,
          },
        },
        201
      );
    }

    if (url.pathname === '/api/upload-task-file' && request.method === 'DELETE') {
      const key = (url.searchParams.get('key') || '').trim();
      if (!key.startsWith('staging-tests/')) {
        return jsonResponse(request, env, { error: 'Hanya objek staging-tests/ yang boleh dihapus.' }, 400);
      }
      await env.TASK_ATTACHMENTS.delete(key);
      return jsonResponse(request, env, { ok: true, deleted: key });
    }

    return jsonResponse(request, env, { error: 'Not found' }, 404);
  },
};
