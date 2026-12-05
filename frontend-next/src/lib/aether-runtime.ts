'use client';

import {
  getAetherRuntimeConfig,
  resolveSuggestedAction,
  type SuggestedAction,
} from './aether-cs-bridge';

interface AetherWasmExports {
  memory: WebAssembly.Memory;
  v5_alloc: (size: number) => number;
  v5_free?: (ptr: number, len: number) => void;
  v5_load_model_bytes: (ptr: number, len: number) => number;
  v5_load_decoder_bytes: (ptr: number, len: number) => number;
  v5_reset_session: (ptr: number, len: number) => number;
  v5_provenance_json: () => bigint;
  v5_process_json: (ptr: number, len: number) => bigint;
}

interface AetherWasmRawReply {
  engine_version?: string;
  intent?: string;
  confidence?: number;
  reply?: string;
  verified_passed?: boolean;
  escalation_needed?: boolean;
  runtime_profile?: string;
}

interface AetherProvenance {
  architecture?: string;
  tier?: string;
  param_count?: number;
  artifact_checksum?: number;
}

export interface AetherRuntimeHandle {
  exports: AetherWasmExports;
  provenance: AetherProvenance;
  initializedAt: number;
}

export interface AetherQueryResult {
  reply: string;
  intent: string;
  confidence: number;
  verifiedPassed: boolean;
  escalationNeeded: boolean;
  latencyMs: number;
  engineVersion: string;
  suggestedAction: SuggestedAction | null;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

let runtimeInstance: AetherRuntimeHandle | null = null;
let runtimePromise: Promise<AetherRuntimeHandle> | null = null;
let activeConsumers = 0;

function withWasmBytes<T>(
  exports: AetherWasmExports,
  bytes: Uint8Array,
  fn: (ptr: number, len: number) => T
): T {
  const ptr = exports.v5_alloc(bytes.length);
  if (!ptr) {
    throw new Error('Alokasi buffer WASM AETHER gagal.');
  }
  try {
    new Uint8Array(exports.memory.buffer, ptr, bytes.length).set(bytes);
    return fn(ptr, bytes.length);
  } finally {
    exports.v5_free?.(ptr, bytes.length);
  }
}

function readPackedJson<T>(exports: AetherWasmExports, packed: bigint): T {
  const outPtr = Number(packed >> BigInt(32));
  const outLen = Number(packed & BigInt(0xffffffff));
  if (outLen === 0) {
    throw new Error('AETHER WASM mengembalikan payload kosong.');
  }
  const slice = new Uint8Array(exports.memory.buffer, outPtr, outLen);
  return JSON.parse(textDecoder.decode(slice)) as T;
}

async function fetchBinary(url: string, signal?: AbortSignal): Promise<Uint8Array> {
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`Gagal memuat aset runtime AETHER (${url}): HTTP ${res.status}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Initializes the AETHER Rust/WASM cognitive runtime once per browser tab.
 * Prevents duplicate WebAssembly instantiation across React StrictMode or route transitions.
 */
export async function initAetherRuntime(signal?: AbortSignal): Promise<AetherRuntimeHandle> {
  if (typeof window === 'undefined') {
    throw new Error('AETHER WASM runtime hanya dapat berjalan di sisi browser (client boundary).');
  }

  if (runtimeInstance) {
    return runtimeInstance;
  }

  if (!runtimePromise) {
    const config = getAetherRuntimeConfig();
    runtimePromise = (async () => {
      const [wasmBytes, encoderBytes, decoderBytes] = await Promise.all([
        fetchBinary(config.wasmUrl, signal),
        fetchBinary(config.encoderUrl, signal),
        fetchBinary(config.decoderUrl, signal),
      ]);

      const { instance } = await WebAssembly.instantiate(
        wasmBytes as unknown as BufferSource,
        {}
      );
      const exports = instance.exports as unknown as AetherWasmExports;

      const encoderRc = withWasmBytes(exports, encoderBytes, (ptr, len) =>
        exports.v5_load_model_bytes(ptr, len)
      );
      if (encoderRc !== 0) {
        throw new Error('Verifikasi checksum FNV-1a encoder AETHER gagal.');
      }

      const decoderRc = withWasmBytes(exports, decoderBytes, (ptr, len) =>
        exports.v5_load_decoder_bytes(ptr, len)
      );
      if (decoderRc !== 0) {
        throw new Error('Verifikasi checksum FNV-1a decoder AETHER gagal.');
      }

      const provenance = readPackedJson<AetherProvenance>(exports, exports.v5_provenance_json());
      const handle: AetherRuntimeHandle = {
        exports,
        provenance,
        initializedAt: Date.now(),
      };
      runtimeInstance = handle;
      return handle;
    })().catch((err) => {
      runtimePromise = null;
      runtimeInstance = null;
      throw err;
    });
  }

  return runtimePromise;
}

export async function acquireAetherRuntime(signal?: AbortSignal): Promise<AetherRuntimeHandle> {
  activeConsumers += 1;
  try {
    return await initAetherRuntime(signal);
  } catch (err) {
    activeConsumers = Math.max(0, activeConsumers - 1);
    throw err;
  }
}

export function releaseAetherRuntime(): void {
  activeConsumers = Math.max(0, activeConsumers - 1);
}

export function isAetherRuntimeReady(): boolean {
  return runtimeInstance !== null;
}

export function getActiveAetherConsumerCount(): number {
  return activeConsumers;
}

export function disposeAetherRuntime(): void {
  if (activeConsumers > 0) return;
  runtimeInstance = null;
  runtimePromise = null;
}

export async function resetAetherSession(sessionId: string): Promise<void> {
  if (!runtimeInstance) return;
  const payload = textEncoder.encode(
    JSON.stringify({
      domain: 'jokiin',
      userId: 'jokiin_web_guest',
      sessionId,
    })
  );
  withWasmBytes(runtimeInstance.exports, payload, (ptr, len) =>
    runtimeInstance!.exports.v5_reset_session(ptr, len)
  );
}

export async function sendAetherCsMessage(params: {
  sessionId: string;
  message: string;
  pageContext?: string;
}): Promise<AetherQueryResult> {
  const t0 = performance.now();
  const rt = await initAetherRuntime();

  const requestJson = JSON.stringify({
    domain: 'jokiin',
    userId: 'jokiin_web_guest',
    sessionId: params.sessionId,
    message: params.message,
    budget: 'standard',
    adaptiveBudget: true,
    nlgStrategy: 'compositional',
  });

  const payload = textEncoder.encode(requestJson);
  const packed = withWasmBytes(rt.exports, payload, (ptr, len) =>
    rt.exports.v5_process_json(ptr, len)
  );
  const raw = readPackedJson<AetherWasmRawReply>(rt.exports, packed);

  const reply =
    (raw.reply || '').trim() ||
    'Maaf Kak, silakan sampaikan pertanyaan layanan atau konsultasi JOKI.IN yang ingin dibantu.';
  const intent = raw.intent || 'ServiceInquiry';

  return {
    reply,
    intent,
    confidence: typeof raw.confidence === 'number' ? raw.confidence : 0.85,
    verifiedPassed: raw.verified_passed !== false,
    escalationNeeded: Boolean(raw.escalation_needed),
    latencyMs: Number((performance.now() - t0).toFixed(2)),
    engineVersion: raw.engine_version || '5.9',
    suggestedAction: resolveSuggestedAction(intent, reply),
  };
}
