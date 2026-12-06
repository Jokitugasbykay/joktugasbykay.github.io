const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fetchRuntimeRoute, isLiveHttpMode } = require('./_runtime-html.cjs');

const srcDir = path.resolve(__dirname, '..', 'src', 'app');

test('storefront root route renders with catalog and hero', async () => {
  const res = await fetchRuntimeRoute('/');
  assert.equal(res.status, 200, 'GET / must return HTTP 200');
  assert.match(res.html, /Tugas Kamu/, 'Must include hero title');
  assert.match(res.html, /Serahkan ke/, 'Must include hero brand lead');
  assert.match(res.html, /Rekomendasi Produk/, 'Must include recommendations heading');
  assert.match(res.html, /Apa Kata Mahasiswa/, 'Must include testimonials heading');
});

test('admin route renders with expected markup and controls', async () => {
  const res = await fetchRuntimeRoute('/admin/');
  assert.equal(res.status, 200, 'GET /admin/ must return HTTP 200');
  assert.match(res.html, /Pesanan/, 'Must include Pesanan title/heading');
  assert.match(res.html, /Folder Lampiran/, 'Must include Folder Lampiran tab');
  assert.match(res.html, /Token admin/, 'Must include Token admin placeholder');
});

test('invoice route renders with Suspense fallback and client hydration', async () => {
  const res = await fetchRuntimeRoute('/invoice/');
  assert.equal(res.status, 200, 'GET /invoice/ must return HTTP 200');
  assert.match(res.html, /Memuat invoice\.\.\./, 'Must include Suspense fallback');

  // Verify component source contains required controls
  const srcContent = fs.readFileSync(path.join(srcDir, 'invoice', 'page.tsx'), 'utf8');
  assert.match(srcContent, /Kembali ke JOKI\.IN/, 'Must include back link in source');
  assert.match(srcContent, /Cetak Invoice/, 'Must include print button in source');
  assert.match(srcContent, /Deskripsi/, 'Must include table header Deskripsi in source');
});

test('login route renders with Suspense fallback and client hydration', async () => {
  const res = await fetchRuntimeRoute('/login/');
  assert.equal(res.status, 200, 'GET /login/ must return HTTP 200');
  assert.match(res.html, /Memuat halaman\.\.\./, 'Must include Suspense fallback');

  // Verify component source contains required controls
  const srcContent = fs.readFileSync(path.join(srcDir, 'login', 'page.tsx'), 'utf8');
  assert.match(srcContent, /Masuk Sekarang/, 'Must include Masuk button in source');
  assert.match(srcContent, /Buat Akun Baru/, 'Must include Daftar button in source');
  assert.match(srcContent, /Kembali ke Beranda/, 'Must include safe back link in source');
});

test('payment route renders with Suspense fallback and redirect', async () => {
  const res = await fetchRuntimeRoute('/payment/');
  assert.equal(res.status, 200, 'GET /payment/ must return HTTP 200');
  assert.match(res.html, /Mengalihkan ke/, 'Must include redirect message in HTML');

  const srcContent = fs.readFileSync(path.join(srcDir, 'payment', 'page.tsx'), 'utf8');
  assert.match(srcContent, /halaman utama/, 'Must include link text in source');
});

test('produk-digital storefront and home routes are protected and rendered cleanly', async () => {
  const digitalRes = await fetchRuntimeRoute('/produk-digital/');
  const digitalHomeRes = await fetchRuntimeRoute('/produk-digital/home/');

  if (isLiveHttpMode()) {
    assert.equal(digitalRes.status, 302, 'Unauthenticated /produk-digital/ must redirect 302');
    assert.match(digitalRes.headers.get('location') || '', /\/login\?redirect=/);
    assert.equal(digitalHomeRes.status, 302, 'Unauthenticated /produk-digital/home/ must redirect 302');
  } else {
    assert.equal(digitalRes.status, 200);
    assert.equal(digitalHomeRes.status, 200);
    assert.match(digitalRes.html, /Memuat JOKI\.IN Digital Store\.\.\./, 'Must include Suspense fallback');
  }

  const srcContent = fs.readFileSync(path.join(srcDir, 'produk-digital', 'page.tsx'), 'utf8');
  assert.match(srcContent, /ADMIN_KAYLA_ID|ADMIN_ONLY/, 'Must include admin restriction logic in source');
  assert.match(srcContent, /Digital Store/, 'Must include Digital Store brand tag in source');
  assert.match(srcContent, /Keranjang belanja/, 'Must include Cart button in source');
});

test('produk-digital checkout route is protected and has buyer form controls', async () => {
  const res = await fetchRuntimeRoute('/produk-digital/checkout/');
  if (isLiveHttpMode()) {
    assert.equal(res.status, 302, 'Unauthenticated /produk-digital/checkout/ must redirect 302');
    assert.match(res.headers.get('location') || '', /\/login\?redirect=/);
  } else {
    assert.equal(res.status, 200);
    assert.match(res.html, /Memuat checkout\.\.\./, 'Must include Suspense fallback');
  }

  const srcContent = fs.readFileSync(path.join(srcDir, 'produk-digital', 'checkout', 'page.tsx'), 'utf8');
  assert.match(srcContent, /Data pembeli/, 'Must include buyer form in source');
  assert.match(srcContent, /Mayar/, 'Must include payment submit button in source');
});

test('produk-digital pesanan route is protected and has payment refresh controls', async () => {
  const res = await fetchRuntimeRoute('/produk-digital/pesanan/');
  if (isLiveHttpMode()) {
    assert.equal(res.status, 302, 'Unauthenticated /produk-digital/pesanan/ must redirect 302');
    assert.match(res.headers.get('location') || '', /\/login\?redirect=/);
  } else {
    assert.equal(res.status, 200);
    assert.match(res.html, /Memuat status pesanan\.\.\./, 'Must include Suspense fallback');
  }

  const srcContent = fs.readFileSync(path.join(srcDir, 'produk-digital', 'pesanan', 'page.tsx'), 'utf8');
  assert.match(srcContent, /Perbarui Status Pembayaran/, 'Must include refresh button in source');
});
