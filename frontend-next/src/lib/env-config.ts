const PROD_SUPABASE_HOST = 'xdbnwjvxqtpkoaigedsk.supabase.co';
const PROD_PAYMENT_HOST = 'jokiin-payment-api.gamingyoga14.workers.dev';

const DEFAULT_PROD_SUPABASE_URL = `https://${PROD_SUPABASE_HOST}`;
const DEFAULT_PROD_SUPABASE_ANON_KEY = 'sb_publishable_WuihnHZo0ZJbVGCMe1sWJg_QVdRKw4z';
const DEFAULT_PROD_PAYMENT_API_BASE = `https://${PROD_PAYMENT_HOST}`;

export interface PublicRuntimeEnv {
  appEnv: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  paymentApiBase: string;
  supabaseStorageKey: string;
}

function normalizeUrl(raw: string | undefined): string {
  return (raw || '').trim().replace(/\/+$/, '');
}

function deriveSupabaseStorageKey(supabaseUrl: string): string {
  try {
    const host = new URL(supabaseUrl).hostname;
    const ref = host.split('.')[0] || 'staging';
    return `sb-${ref}-auth-token`;
  } catch {
    return 'sb-jokiin-auth-token';
  }
}

export function resolvePublicRuntimeEnv(
  source: Record<string, string | undefined> = {
    NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_PAYMENT_API_BASE: process.env.NEXT_PUBLIC_PAYMENT_API_BASE,
  }
): PublicRuntimeEnv {
  const appEnv = (source.NEXT_PUBLIC_APP_ENV || 'production').trim().toLowerCase();
  const isStaging = appEnv === 'staging';

  const rawSupabaseUrl = normalizeUrl(source.NEXT_PUBLIC_SUPABASE_URL);
  const rawSupabaseAnonKey = (source.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();
  const rawPaymentApiBase = normalizeUrl(source.NEXT_PUBLIC_PAYMENT_API_BASE);

  if (isStaging) {
    const missing: string[] = [];
    if (!rawSupabaseUrl) missing.push('NEXT_PUBLIC_SUPABASE_URL');
    if (!rawSupabaseAnonKey) missing.push('NEXT_PUBLIC_SUPABASE_ANON_KEY');
    if (!rawPaymentApiBase) missing.push('NEXT_PUBLIC_PAYMENT_API_BASE');

    if (missing.length > 0) {
      throw new Error(
        `Konfigurasi staging tidak lengkap (fail-closed): ${missing.join(', ')} wajib diisi.`
      );
    }

    if (rawSupabaseUrl.includes(PROD_SUPABASE_HOST)) {
      throw new Error(
        'Pelanggaran isolasi staging (fail-closed): NEXT_PUBLIC_SUPABASE_URL tidak boleh mengarah ke Supabase produksi.'
      );
    }

    if (rawPaymentApiBase.includes(PROD_PAYMENT_HOST)) {
      throw new Error(
        'Pelanggaran isolasi staging (fail-closed): NEXT_PUBLIC_PAYMENT_API_BASE tidak boleh mengarah ke Payment API produksi.'
      );
    }

    return {
      appEnv,
      supabaseUrl: rawSupabaseUrl,
      supabaseAnonKey: rawSupabaseAnonKey,
      paymentApiBase: rawPaymentApiBase,
      supabaseStorageKey: deriveSupabaseStorageKey(rawSupabaseUrl),
    };
  }

  const supabaseUrl = rawSupabaseUrl || DEFAULT_PROD_SUPABASE_URL;
  const supabaseAnonKey = rawSupabaseAnonKey || DEFAULT_PROD_SUPABASE_ANON_KEY;
  const paymentApiBase = rawPaymentApiBase || DEFAULT_PROD_PAYMENT_API_BASE;

  return {
    appEnv,
    supabaseUrl,
    supabaseAnonKey,
    paymentApiBase,
    supabaseStorageKey: deriveSupabaseStorageKey(supabaseUrl),
  };
}

export const PUBLIC_RUNTIME_ENV = resolvePublicRuntimeEnv();
