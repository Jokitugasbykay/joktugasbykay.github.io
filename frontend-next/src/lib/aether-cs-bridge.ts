export interface AetherRuntimeAssetConfig {
  wasmUrl: string;
  encoderUrl: string;
  decoderUrl: string;
  kbUrl: string;
}

export const AETHER_RUNTIME_ASSETS: AetherRuntimeAssetConfig = {
  wasmUrl: '/assets/aether/aether_v59.wasm',
  encoderUrl: '/assets/aether/aether_v53_context_resmlp_int8.aeth',
  decoderUrl: '/assets/aether/aether_v53_decoder_int8.aethd',
  kbUrl: '/assets/aether/cs-jokiin.json',
};

const ALLOWED_PREFIXES = [
  '/information',
  '/produk-digital',
  '/testimonials',
  '/invoice',
  '/payment',
  '/login',
];

const EXCLUDED_LAUNCHER_PREFIXES = ['/admin'];

export function getAetherRuntimeConfig(): AetherRuntimeAssetConfig {
  return { ...AETHER_RUNTIME_ASSETS };
}

export function shouldRenderAetherLauncher(pathname: string | null | undefined): boolean {
  const normalized = (pathname || '/').trim() || '/';
  return !EXCLUDED_LAUNCHER_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export function resolveSafeInternalPath(rawUrl: unknown, currentOrigin: string): string | null {
  if (typeof rawUrl !== 'string') return null;
  const s = rawUrl.trim();
  if (!s || s.startsWith('//')) return null;
  try {
    const u = new URL(s, currentOrigin);
    if (u.origin !== currentOrigin || (u.protocol !== 'http:' && u.protocol !== 'https:')) {
      return null;
    }
    const p = u.pathname;
    const ok = p === '/' || ALLOWED_PREFIXES.some((x) => p === x || p.startsWith(`${x}/`));
    return ok ? `${u.pathname}${u.search}${u.hash}` : null;
  } catch {
    return null;
  }
}

export interface SuggestedAction {
  label: string;
  href: string;
}

export function resolveSuggestedAction(intent: string, reply: string): SuggestedAction | null {
  const lower = `${intent} ${reply}`.toLowerCase();
  if (lower.includes('gemini pro') || lower.includes('produk digital')) {
    return { label: 'Buka Produk Digital', href: '/produk-digital/' };
  }
  if (lower.includes('katalog') || lower.includes('checkout') || lower.includes('makalah') || lower.includes('turnitin')) {
    return { label: 'Lihat Katalog Layanan', href: '/#katalog' };
  }
  if (lower.includes('informasi') || lower.includes('faq') || lower.includes('garansi') || lower.includes('revisi')) {
    return { label: 'Buka Pusat Informasi', href: '/information/' };
  }
  return null;
}
