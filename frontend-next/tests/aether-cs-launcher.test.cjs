const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const componentPath = path.resolve(__dirname, '..', 'src', 'components', 'AetherCsLauncher.tsx');
const bridgePath = path.resolve(__dirname, '..', 'src', 'lib', 'aether-cs-bridge.ts');
const runtimePath = path.resolve(__dirname, '..', 'src', 'lib', 'aether-runtime.ts');
const cssPath = path.resolve(__dirname, '..', 'src', 'components', 'AetherCsLauncher.module.css');
const layoutPath = path.resolve(__dirname, '..', 'src', 'app', 'layout.tsx');
const assetsDir = path.resolve(__dirname, '..', 'public', 'assets', 'aether');
const outIndexPath = path.resolve(__dirname, '..', 'out', 'index.html');

test('AetherCsLauncher integrates natively into Next.js without iframe or standalone index.html dependency', () => {
  const compSrc = fs.readFileSync(componentPath, 'utf8');
  const bridgeSrc = fs.readFileSync(bridgePath, 'utf8');
  const runtimeSrc = fs.readFileSync(runtimePath, 'utf8');

  assert.doesNotMatch(compSrc, /<iframe\b/i, 'Must NOT embed AETHER via iframe');
  assert.doesNotMatch(compSrc, /postMessage/i, 'Must NOT rely on cross-origin iframe postMessage');
  assert.doesNotMatch(bridgeSrc, /AETHER-AI-V3\/\?mode=cs&embed=1/, 'Must NOT point to standalone AETHER index.html');
  assert.match(compSrc, /'use client'/);
  assert.match(compSrc, /shouldRenderAetherLauncher/);
  assert.match(compSrc, /acquireAetherRuntime/);
  assert.match(compSrc, /releaseAetherRuntime/);
  assert.match(runtimeSrc, /typeof window === 'undefined'/, 'Must guard browser-only WASM APIs');
  assert.match(runtimeSrc, /v5_free/, 'Must release WASM allocations with v5_free');
  assert.match(runtimeSrc, /domain:\s*'jokiin'/, 'Must lock AETHER runtime to jokiin domain');
});

test('AetherCsLauncher z-index sits below OrderModal (1000) and CartModal (2000)', () => {
  const css = fs.readFileSync(cssPath, 'utf8');
  const zMatches = [...css.matchAll(/z-index:\s*(\d+)/g)].map((m) => Number(m[1]));
  assert(zMatches.length >= 2, 'Expected z-index rules for button and popup');
  for (const z of zMatches) {
    assert(z > 100 && z < 1000, `Expected z-index between 101 and 999, got ${z}`);
  }
});

test('RootLayout mounts AetherCsLauncher and exported index.html renders native launcher without iframe', () => {
  const layoutSrc = fs.readFileSync(layoutPath, 'utf8');
  assert.match(layoutSrc, /AetherCsLauncher/);

  if (fs.existsSync(outIndexPath)) {
    const html = fs.readFileSync(outIndexPath, 'utf8');
    assert.match(html, /id="aether-cs-launcher"/, 'Exported HTML should include floating CS button');
    assert.match(html, /id="aether-cs-popup"/, 'Exported HTML should include popup container');
    assert.doesNotMatch(html, /AETHER-AI-V3\/\?mode=cs&embed=1/, 'Exported HTML must not reference standalone iframe');
  }
});

test('Internal path whitelist rejects external, protocol-relative, script, and admin URLs', () => {
  const bridgeSrc = fs.readFileSync(bridgePath, 'utf8');
  const prefixesMatch = bridgeSrc.match(/const ALLOWED_PREFIXES\s*=\s*\[([\s\S]*?)\];/);
  assert(prefixesMatch, 'ALLOWED_PREFIXES must exist');
  assert.doesNotMatch(prefixesMatch[1], /\/admin/, '/admin must not be whitelisted');
  assert.match(bridgeSrc, /EXCLUDED_LAUNCHER_PREFIXES\s*=\s*\['\/admin'\]/, 'Launcher must exclude /admin');
  assert.match(bridgeSrc, /s\.startsWith\('\/\/'\)/, 'Must reject protocol-relative URLs');
  assert.match(bridgeSrc, /u\.origin\s*!==\s*currentOrigin/, 'Must reject cross-origin URLs');
});

test('AETHER Rust/WASM runtime assets exist and execute JOKI.IN CS inference cleanly', async () => {
  const wasmBytes = fs.readFileSync(path.join(assetsDir, 'aether_v59.wasm'));
  const encoderBytes = fs.readFileSync(path.join(assetsDir, 'aether_v53_context_resmlp_int8.aeth'));
  const decoderBytes = fs.readFileSync(path.join(assetsDir, 'aether_v53_decoder_int8.aethd'));
  const kbJson = JSON.parse(fs.readFileSync(path.join(assetsDir, 'cs-jokiin.json'), 'utf8'));
  assert.equal(kbJson.domain, 'jokiin');

  const { instance } = await WebAssembly.instantiate(wasmBytes, {});
  const exports = instance.exports;
  assert.equal(typeof exports.v5_alloc, 'function');
  assert.equal(typeof exports.v5_free, 'function');
  assert.equal(typeof exports.v5_process_json, 'function');

  const withBytes = (bytes, fn) => {
    const ptr = exports.v5_alloc(bytes.length);
    assert(ptr > 0);
    try {
      new Uint8Array(exports.memory.buffer, ptr, bytes.length).set(bytes);
      return fn(ptr, bytes.length);
    } finally {
      exports.v5_free(ptr, bytes.length);
    }
  };

  assert.equal(withBytes(encoderBytes, (p, l) => exports.v5_load_model_bytes(p, l)), 0);
  assert.equal(withBytes(decoderBytes, (p, l) => exports.v5_load_decoder_bytes(p, l)), 0);

  const reqBytes = new TextEncoder().encode(
    JSON.stringify({
      domain: 'jokiin',
      userId: 'test_user',
      sessionId: 'test_session_native',
      message: 'berapa tarif cek turnitin kak?',
      budget: 'standard',
      adaptiveBudget: true,
      nlgStrategy: 'compositional',
    })
  );
  const packed = withBytes(reqBytes, (p, l) => exports.v5_process_json(p, l));
  const outPtr = Number(packed >> 32n);
  const outLen = Number(packed & 0xffffffffn);
  assert(outLen > 0);
  const parsed = JSON.parse(new TextDecoder().decode(new Uint8Array(exports.memory.buffer, outPtr, outLen)));
  assert.equal(parsed.domain, 'jokiin');
  assert.equal(parsed.verified_passed, true);
  assert.match(parsed.reply, /10\.000|turnitin/i);
  assert.doesNotMatch(parsed.reply, /xauusd|win rate|profit factor/i);
});

test('AetherCsLauncher clears runtimeError when runtime acquisition or retry send succeeds', () => {
  const launcherSrc = fs.readFileSync(
    path.resolve(__dirname, '..', 'src', 'components', 'AetherCsLauncher.tsx'),
    'utf8'
  );
  assert.match(
    launcherSrc,
    /setRuntimeState\('ready'\);\s*setRuntimeError\(null\);/,
    'AetherCsLauncher must clear runtimeError after runtime or retry send succeeds'
  );
});
