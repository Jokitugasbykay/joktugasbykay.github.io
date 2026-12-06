'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ENV_MODULE_URL = pathToFileURL(
  path.resolve(__dirname, '..', 'src', 'lib', 'env-config.ts')
).href;

let envMod;
test.before(async () => {
  envMod = await import(ENV_MODULE_URL);
});

test('1. Staging mode fails closed when required NEXT_PUBLIC_* variables are missing', () => {
  assert.throws(
    () =>
      envMod.resolvePublicRuntimeEnv({
        NEXT_PUBLIC_APP_ENV: 'staging',
      }),
    /fail-closed/i
  );
});

test('2. Staging mode fails closed if NEXT_PUBLIC_SUPABASE_URL points to production Supabase', () => {
  assert.throws(
    () =>
      envMod.resolvePublicRuntimeEnv({
        NEXT_PUBLIC_APP_ENV: 'staging',
        NEXT_PUBLIC_SUPABASE_URL: 'https://xdbnwjvxqtpkoaigedsk.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'staging-key',
        NEXT_PUBLIC_PAYMENT_API_BASE: 'https://jokiin-payment-api-staging.gamingyoga14.workers.dev',
      }),
    /Supabase produksi/i
  );
});

test('3. Staging mode fails closed if NEXT_PUBLIC_PAYMENT_API_BASE points to production Worker', () => {
  assert.throws(
    () =>
      envMod.resolvePublicRuntimeEnv({
        NEXT_PUBLIC_APP_ENV: 'staging',
        NEXT_PUBLIC_SUPABASE_URL: 'https://jokiin-payment-api-staging.gamingyoga14.workers.dev',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'staging-key',
        NEXT_PUBLIC_PAYMENT_API_BASE: 'https://jokiin-payment-api.gamingyoga14.workers.dev',
      }),
    /Payment API produksi/i
  );
});

test('4. Staging mode resolves cleanly with isolated staging endpoints and dynamic storage key', () => {
  const cfg = envMod.resolvePublicRuntimeEnv({
    NEXT_PUBLIC_APP_ENV: 'staging',
    NEXT_PUBLIC_SUPABASE_URL: 'https://jokiin-payment-api-staging.gamingyoga14.workers.dev/',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'staging-anon-key',
    NEXT_PUBLIC_PAYMENT_API_BASE: 'https://jokiin-payment-api-staging.gamingyoga14.workers.dev/',
  });
  assert.equal(cfg.appEnv, 'staging');
  assert.equal(cfg.supabaseUrl, 'https://jokiin-payment-api-staging.gamingyoga14.workers.dev');
  assert.equal(cfg.paymentApiBase, 'https://jokiin-payment-api-staging.gamingyoga14.workers.dev');
  assert.equal(cfg.supabaseStorageKey, 'sb-jokiin-payment-api-staging-auth-token');
});
