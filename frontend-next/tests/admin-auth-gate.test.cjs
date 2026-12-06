'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const GATE_MODULE_URL = pathToFileURL(
  path.resolve(__dirname, '..', 'src', 'lib', 'admin-auth-gate.ts')
).href;

const TEST_CONFIG = {
  supabaseUrl: 'https://supabase.test.local',
  supabaseApiKey: 'test-public-anon-key',
  adminKaylaId: '92e7a1cb-2136-496a-913b-00cd402c04f5',
  timeoutMs: 120,
};

function toBase64Url(text) {
  return Buffer.from(text, 'utf8')
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function assertPrivateNoStoreHeaders(response) {
  assert.equal(
    response.headers.get('cache-control'),
    'private, no-store, no-cache, must-revalidate, max-age=0'
  );
  assert.equal(response.headers.get('pragma'), 'no-cache');
  assert.equal(response.headers.get('vary'), 'Cookie, Authorization');
}

let gate;
test.before(async () => {
  gate = await import(GATE_MODULE_URL);
});

test('1. Anonymous user on /produk-digital/ redirects 302 with private, no-store and Vary', async () => {
  let called = false;
  const mockFetch = async () => {
    called = true;
    return new Response('{}', { status: 200 });
  };
  const req = new Request('https://jokiin.my.id/produk-digital/?ref=test', {
    method: 'GET',
    headers: { accept: 'text/html' },
  });

  const decision = await gate.evaluateDigitalStoreGate(req, TEST_CONFIG, mockFetch);
  assert.equal(called, false, 'Supabase must not be called when no token is present');
  assert.equal(decision.action, 'respond');
  assert.equal(decision.response.status, 302);
  assert.equal(
    decision.response.headers.get('location'),
    'https://jokiin.my.id/login?redirect=%2Fproduk-digital%2F%3Fref%3Dtest'
  );
  assertPrivateNoStoreHeaders(decision.response);
});

test('2. Missing auth cookie fails closed with 302 (GET) and 401 (POST JSON) + private, no-store', async () => {
  const reqHtml = new Request('https://jokiin.my.id/produk-digital/home/', {
    method: 'GET',
    headers: { cookie: 'jokiin_theme=dark; other=123', accept: 'text/html' },
  });
  const decHtml = await gate.evaluateDigitalStoreGate(reqHtml, TEST_CONFIG, async () => {
    throw new Error('Should not invoke Supabase');
  });
  assert.equal(decHtml.action, 'respond');
  assert.equal(decHtml.response.status, 302);
  assertPrivateNoStoreHeaders(decHtml.response);

  const reqApi = new Request('https://jokiin.my.id/produk-digital/checkout/', {
    method: 'POST',
    headers: { cookie: 'jokiin_theme=dark', accept: 'application/json' },
  });
  const decApi = await gate.evaluateDigitalStoreGate(reqApi, TEST_CONFIG, async () => {
    throw new Error('Should not invoke Supabase');
  });
  assert.equal(decApi.action, 'respond');
  assert.equal(decApi.response.status, 401);
  assertPrivateNoStoreHeaders(decApi.response);
});

test('3. Invalid token in sb-access-token cookie is rejected via Supabase verification', async () => {
  let authHeaderSeen = '';
  const mockFetch = async (_url, init) => {
    authHeaderSeen = init.headers.authorization;
    return new Response(JSON.stringify({ msg: 'invalid jwt' }), { status: 401 });
  };
  const req = new Request('https://jokiin.my.id/produk-digital/', {
    method: 'GET',
    headers: { cookie: 'sb-access-token=forged.jwt.token', accept: 'text/html' },
  });

  const decision = await gate.evaluateDigitalStoreGate(req, TEST_CONFIG, mockFetch);
  assert.equal(authHeaderSeen, 'Bearer forged.jwt.token');
  assert.equal(decision.action, 'respond');
  assert.equal(decision.response.status, 302);
  assertPrivateNoStoreHeaders(decision.response);
});

test('4. Expired token returns 302 fail-closed when Supabase rejects with 401', async () => {
  const mockFetch = async () =>
    new Response(JSON.stringify({ error: 'token_expired' }), { status: 401 });
  const req = new Request('https://jokiin.my.id/produk-digital/pesanan/', {
    method: 'GET',
    headers: { cookie: 'sb-access-token=expired.jwt.token', accept: 'text/html' },
  });

  const decision = await gate.evaluateDigitalStoreGate(req, TEST_CONFIG, mockFetch);
  assert.equal(decision.action, 'respond');
  assert.equal(decision.response.status, 302);
  assertPrivateNoStoreHeaders(decision.response);
});

test('5. Authenticated non-admin user receives 403 DIGITAL_LOCKED_HTML with private, no-store', async () => {
  const mockFetch = async () =>
    new Response(JSON.stringify({ id: '00000000-0000-0000-0000-000000000001' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  const req = new Request('https://jokiin.my.id/produk-digital/', {
    method: 'GET',
    headers: { cookie: 'sb-access-token=valid-non-admin-jwt', accept: 'text/html' },
  });

  const decision = await gate.evaluateDigitalStoreGate(req, TEST_CONFIG, mockFetch);
  assert.equal(decision.action, 'respond');
  assert.equal(decision.response.status, 403);
  assertPrivateNoStoreHeaders(decision.response);
  const html = await decision.response.text();
  assert.match(html, /Khusus Admin Kayla/);
});

test('6. Authorized Admin Kayla (exact ADMIN_KAYLA_ID match) is allowed with noStore=true', async () => {
  const mockFetch = async (url, init) => {
    assert.equal(url, 'https://supabase.test.local/auth/v1/user');
    assert.equal(init.headers.apikey, 'test-public-anon-key');
    assert.equal(init.headers.authorization, 'Bearer valid-admin-jwt');
    return new Response(JSON.stringify({ id: TEST_CONFIG.adminKaylaId }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  const req = new Request('https://jokiin.my.id/produk-digital/', {
    method: 'GET',
    headers: { cookie: 'sb-access-token=valid-admin-jwt', accept: 'text/html' },
  });

  const decision = await gate.evaluateDigitalStoreGate(req, TEST_CONFIG, mockFetch);
  assert.equal(decision.action, 'allow');
  assert.equal(decision.noStore, true);
});

test('7. Supabase timeout, 500 error, and missing server config all fail closed', async () => {
  const hangingFetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new Error('Aborted')));
    });
  const req = new Request('https://jokiin.my.id/produk-digital/', {
    method: 'GET',
    headers: { cookie: 'sb-access-token=some-jwt', accept: 'text/html' },
  });

  const timeoutDecision = await gate.evaluateDigitalStoreGate(req, TEST_CONFIG, hangingFetch);
  assert.equal(timeoutDecision.action, 'respond');
  assert.equal(timeoutDecision.response.status, 302);
  assertPrivateNoStoreHeaders(timeoutDecision.response);

  const errorDecision = await gate.evaluateDigitalStoreGate(req, TEST_CONFIG, async () =>
    new Response('Internal Error', { status: 500 })
  );
  assert.equal(errorDecision.action, 'respond');
  assert.equal(errorDecision.response.status, 302);

  const missingEnvDecision = await gate.evaluateDigitalStoreGate(
    req,
    { supabaseUrl: '', supabaseApiKey: '', adminKaylaId: '' },
    async () => new Response(JSON.stringify({ id: TEST_CONFIG.adminKaylaId }), { status: 200 })
  );
  assert.equal(missingEnvDecision.action, 'respond');
  assert.equal(missingEnvDecision.response.status, 302);
});

test('8. Base64-encoded Supabase SSR session cookie is parsed and verified via Supabase', async () => {
  const sessionPayload = JSON.stringify({ access_token: 'ssr-base64-admin-jwt', token_type: 'bearer' });
  const encodedCookie = `base64-${toBase64Url(sessionPayload)}`;
  let seenToken = '';
  const mockFetch = async (_url, init) => {
    seenToken = init.headers.authorization;
    return new Response(JSON.stringify({ id: TEST_CONFIG.adminKaylaId }), { status: 200 });
  };
  const req = new Request('https://jokiin.my.id/produk-digital/', {
    method: 'GET',
    headers: { cookie: `sb-xdbnwjvxqtpkoaigedsk-auth-token=${encodedCookie}`, accept: 'text/html' },
  });

  const decision = await gate.evaluateDigitalStoreGate(req, TEST_CONFIG, mockFetch);
  assert.equal(seenToken, 'Bearer ssr-base64-admin-jwt');
  assert.equal(decision.action, 'allow');
  assert.equal(decision.noStore, true);
});

test('9. Chunked Supabase SSR cookies (.0, .1, .2) are reassembled in order and verified', async () => {
  const sessionPayload = JSON.stringify({ access_token: 'chunked-admin-jwt-token', refresh_token: 'r1' });
  const fullVal = `base64-${toBase64Url(sessionPayload)}`;
  const part0 = fullVal.slice(0, 20);
  const part1 = fullVal.slice(20, 45);
  const part2 = fullVal.slice(45);

  let seenToken = '';
  const mockFetch = async (_url, init) => {
    seenToken = init.headers.authorization;
    return new Response(JSON.stringify({ id: TEST_CONFIG.adminKaylaId }), { status: 200 });
  };
  // Deliberately send chunks out of order in header to test sorting by index
  const req = new Request('https://jokiin.my.id/produk-digital/home/', {
    method: 'GET',
    headers: {
      cookie: `sb-xdbnwjvxqtpkoaigedsk-auth-token.2=${part2}; sb-xdbnwjvxqtpkoaigedsk-auth-token.0=${part0}; sb-xdbnwjvxqtpkoaigedsk-auth-token.1=${part1}`,
      accept: 'text/html',
    },
  });

  const decision = await gate.evaluateDigitalStoreGate(req, TEST_CONFIG, mockFetch);
  assert.equal(seenToken, 'Bearer chunked-admin-jwt-token');
  assert.equal(decision.action, 'allow');
  assert.equal(decision.noStore, true);
});

test('10. Missing chunk in chunked Supabase cookie fails closed without calling Supabase', async () => {
  const sessionPayload = JSON.stringify({ access_token: 'chunked-admin-jwt-token' });
  const fullVal = `base64-${toBase64Url(sessionPayload)}`;
  const part0 = fullVal.slice(0, 20);
  const part2 = fullVal.slice(40);

  let called = false;
  const req = new Request('https://jokiin.my.id/produk-digital/', {
    method: 'GET',
    headers: {
      cookie: `sb-xdbnwjvxqtpkoaigedsk-auth-token.0=${part0}; sb-xdbnwjvxqtpkoaigedsk-auth-token.2=${part2}`,
      accept: 'text/html',
    },
  });

  const decision = await gate.evaluateDigitalStoreGate(req, TEST_CONFIG, async () => {
    called = true;
    return new Response('{}', { status: 200 });
  });
  assert.equal(called, false);
  assert.equal(decision.action, 'respond');
  assert.equal(decision.response.status, 302);
});

test('11. Malformed base64, invalid/truncated JSON, and oversized cookies fail closed', async () => {
  const badCookies = [
    'sb-xdbnwjvxqtpkoaigedsk-auth-token=base64-!!!not_valid_base64!!!',
    'sb-xdbnwjvxqtpkoaigedsk-auth-token=%7B%22access_token%22%3A%22truncated',
    `sb-access-token=${'a'.repeat(17000)}`,
    `sb-access-token=${'b'.repeat(35000)}`,
  ];

  for (const cookie of badCookies) {
    let called = false;
    const req = new Request('https://jokiin.my.id/produk-digital/', {
      method: 'GET',
      headers: { cookie, accept: 'text/html' },
    });
    const decision = await gate.evaluateDigitalStoreGate(req, TEST_CONFIG, async () => {
      called = true;
      return new Response('{}', { status: 200 });
    });
    assert.equal(called, false, `Bad cookie must not call Supabase: ${cookie.slice(0, 40)}`);
    assert.equal(decision.action, 'respond');
    assert.equal(decision.response.status, 302);
  }
});

test('12. Public asset allowlist permits only safe media/fonts and blocks .json, .txt, .map, and traversal', async () => {
  const allowedAssets = [
    '/produk-digital/banner.png',
    '/produk-digital/icons/logo.webp',
    '/produk-digital/fonts/main.woff2',
  ];
  for (const assetPath of allowedAssets) {
    const req = new Request(`https://jokiin.my.id${assetPath}`, { method: 'GET' });
    const dec = await gate.evaluateDigitalStoreGate(req, TEST_CONFIG, async () => {
      throw new Error('Allowed public asset must not call Supabase');
    });
    assert.equal(dec.action, 'allow', `Expected allow for ${assetPath}`);
    assert.equal(dec.noStore, false);
  }

  assert.equal(gate.isAllowedPublicAssetPath('/produk-digital/../banner.png'), false);
  assert.equal(gate.isAllowedPublicAssetPath('/produk-digital/sub/../banner.png'), false);
  assert.equal(gate.isAllowedPublicAssetPath('/produk-digital/%2e%2e/banner.png'), false);
  assert.equal(gate.isAllowedPublicAssetPath('/produk-digital//banner.png'), false);
  assert.equal(gate.isAllowedPublicAssetPath('/produk-digital/\\banner.png'), false);

  const blockedPaths = [
    '/produk-digital/data.json',
    '/produk-digital/bundle.js.map',
    '/produk-digital/rsc.txt',
    '/produk-digital/config.js',
    '/produk-digital/style.css',
    '/produk-digital/.env',
    '/produk-digital/%2fbanner.png',
    '/produk-digital/%252e%252e/banner.png',
  ];
  for (const blockedPath of blockedPaths) {
    const req = new Request(`https://jokiin.my.id${blockedPath}`, {
      method: 'GET',
      headers: { accept: 'text/html' },
    });
    const dec = await gate.evaluateDigitalStoreGate(req, TEST_CONFIG, async () => {
      throw new Error('Anonymous blocked path must fail closed before Supabase');
    });
    assert.equal(dec.action, 'respond', `Must NOT bypass auth for ${blockedPath}`);
    assert.equal(dec.response.status, 302, `Expected 302 for ${blockedPath}`);
    assertPrivateNoStoreHeaders(dec.response);
  }
});
