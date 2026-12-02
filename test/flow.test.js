import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createApp } from '../src/server.js';
import { priceFor, overtimeFee } from '../src/pricing.js';
import { createStripeProvider } from '../src/payments/stripe.js';

const HOUR = 3600_000;

async function start(extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'locker-'));
  let clock = Date.now();
  const ctx = await createApp({ dataFile: path.join(dir, 'db.json'), now: () => clock, ...extra });
  const server = ctx.app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, body, headers = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json };
  };
  return {
    ...ctx,
    call,
    advance: (ms) => (clock += ms),
    stop: () => { ctx.close(); server.close(); },
  };
}

test('cijene', () => {
  assert.equal(priceFor('M', 4), 600);
  assert.equal(priceFor('M', 24), 1000);
  assert.equal(priceFor('M', 25), 2000);
  assert.equal(priceFor('L', 72), 4200);
  const b = { size: 'M', hours: 4, startAt: 0, paidCents: 600 };
  assert.equal(overtimeFee(b, 4 * HOUR + 10 * 60_000, 15), 0, 'unutar tolerancije');
  assert.equal(overtimeFee(b, 5 * HOUR, 15), 400, 'prelazi na dnevnu cijenu');
});

test('ostavljanje i preuzimanje prtljage (mock plaćanje)', async () => {
  const k = await start();
  try {
    const cfg = await k.call('GET', '/api/config');
    assert.equal(cfg.body.availability.M, 8);

    const bk = await k.call('POST', '/api/bookings', { size: 'M', durationId: '1d', lang: 'en' });
    assert.equal(bk.status, 201);
    assert.equal(bk.body.amountCents, 1000);
    assert.match(bk.body.qrSvg, /<svg/);
    assert.equal(bk.body.lockerId, 7); // prvi M ormarić

    // Rezervirani ormarić nije dostupan drugima.
    assert.equal((await k.call('GET', '/api/config')).body.availability.M, 7);

    // Stranica za plaćanje na mobitelu
    const page = await k.call('GET', `/pay/${bk.body.paymentId}`);
    assert.equal(page.status, 200);
    assert.match(page.body, /TEST MODE/);

    // Kupac plaća
    assert.equal((await k.call('POST', `/api/mock-pay/${bk.body.paymentId}`)).body.status, 'paid');
    const st = await k.call('GET', `/api/payments/${bk.body.paymentId}`);
    assert.equal(st.body.status, 'paid');
    assert.match(st.body.pin, /^\d{6}$/);
    assert.ok(st.body.receipt.zki);

    // Ponovljena potvrda (npr. dupli webhook) ne mijenja ništa
    await k.call('POST', `/api/mock-pay/${bk.body.paymentId}`);
    assert.equal(k.db.state.receipts.length, 1);

    // Pogrešan PIN
    assert.equal((await k.call('POST', '/api/pickup', { pin: '000000' === st.body.pin ? '111111' : '000000' })).status, 404);

    // Preuzimanje unutar plaćenog vremena
    k.advance(20 * HOUR);
    const pu = await k.call('POST', '/api/pickup', { pin: st.body.pin });
    assert.deepEqual(pu.body, { needsPayment: false, lockerId: 7 });
    assert.equal((await k.call('GET', '/api/config')).body.availability.M, 8);

    // PIN više ne vrijedi
    assert.equal((await k.call('POST', '/api/pickup', { pin: st.body.pin })).status, 404);
  } finally {
    k.stop();
  }
});

test('prekoračenje vremena traži doplatu', async () => {
  const k = await start();
  try {
    const bk = await k.call('POST', '/api/bookings', { size: 'S', durationId: '4h' });
    await k.call('POST', `/api/mock-pay/${bk.body.paymentId}`);
    const { pin } = (await k.call('GET', `/api/payments/${bk.body.paymentId}`)).body;

    k.advance(6 * HOUR);
    const pu = await k.call('POST', '/api/pickup', { pin });
    assert.equal(pu.body.needsPayment, true);
    assert.equal(pu.body.amountCents, 700 - 400);

    await k.call('POST', `/api/mock-pay/${pu.body.paymentId}`);
    const st = await k.call('GET', `/api/payments/${pu.body.paymentId}`);
    assert.equal(st.body.status, 'paid');
    assert.equal(st.body.pin, undefined, 'PIN se ne prikazuje na doplati');
    assert.equal(k.db.state.bookings[0].status, 'completed');
  } finally {
    k.stop();
  }
});

test('neplaćena rezervacija istječe i oslobađa ormarić', async () => {
  const k = await start();
  try {
    const bk = await k.call('POST', '/api/bookings', { size: 'XL', durationId: '4h' });
    await k.call('POST', '/api/bookings', { size: 'XL', durationId: '4h' });
    const full = await k.call('POST', '/api/bookings', { size: 'XL', durationId: '4h' });
    assert.equal(full.status, 409);

    k.advance(11 * 60_000);
    k.service.expireStalePayments();
    assert.equal((await k.call('GET', '/api/config')).body.availability.XL, 2);

    // Zakašnjelo plaćanje: ormarić je slobodan pa se prihvaća
    await k.call('POST', `/api/mock-pay/${bk.body.paymentId}`);
    assert.equal((await k.call('GET', `/api/payments/${bk.body.paymentId}`)).body.status, 'paid');
  } finally {
    k.stop();
  }
});

test('blokada nakon previše pogrešnih PIN-ova', async () => {
  const k = await start();
  try {
    for (let i = 0; i < 5; i++) await k.call('POST', '/api/pickup', { pin: '123456' });
    assert.equal((await k.call('POST', '/api/pickup', { pin: '123456' })).status, 429);
    k.advance(121_000);
    assert.equal((await k.call('POST', '/api/pickup', { pin: '123456' })).status, 404);
  } finally {
    k.stop();
  }
});

test('administracija traži lozinku', async () => {
  const k = await start({ adminPassword: 'tajna' });
  try {
    assert.equal((await k.call('GET', '/api/admin/state')).status, 401);
    const auth = { Authorization: `Basic ${Buffer.from('admin:tajna').toString('base64')}` };
    const r = await k.call('GET', '/api/admin/state', null, auth);
    assert.equal(r.status, 200);
    assert.equal(r.body.lockers.length, 20);
  } finally {
    k.stop();
  }
});

test('provjera potpisa Stripe webhooka', () => {
  const secret = 'whsec_test';
  const p = createStripeProvider({ secretKey: 'sk_test', webhookSecret: secret, publicUrl: 'http://x' });
  const body = JSON.stringify({ type: 'checkout.session.completed' });
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
  assert.equal(p.parseWebhook(body, `t=${t},v1=${sig}`).type, 'checkout.session.completed');
  assert.throws(() => p.parseWebhook(body, `t=${t},v1=${'0'.repeat(64)}`));
  assert.throws(() => p.parseWebhook(body + ' ', `t=${t},v1=${sig}`));
});

test('QR kod: preuzimanje skeniranjem i otvaranje ulaznih vrata', async () => {
  const k = await start();
  try {
    const bk = await k.call('POST', '/api/bookings', { size: 'L', durationId: '1d' });
    await k.call('POST', `/api/mock-pay/${bk.body.paymentId}`);
    const st = (await k.call('GET', `/api/payments/${bk.body.paymentId}`)).body;
    assert.match(st.accessCode, /^\d{20}$/);
    assert.equal(st.accessUrl, `${k.config.publicUrl}/b/${st.accessCode}`);
    const opened = () => k.db.state.events.filter((e) => e.type === 'entrance_opened').length;
    assert.equal(opened(), 1, 'vrata se otvaraju nakon plaćanja');

    // Mobitel: poveznica iz QR koda prikazuje ulaznicu s QR kodom i PIN-om
    const ticket = await k.call('GET', `/b/${st.accessCode}`);
    assert.equal(ticket.status, 200);
    assert.match(ticket.body, /<svg/);
    assert.ok(ticket.body.includes(st.pin));
    assert.equal((await k.call('GET', '/b/12345678901234567890')).status, 404);

    // Neispravan QR
    const bad = await k.call('POST', '/api/pickup', { code: 'http://x/b/11111111111111111111' });
    assert.equal(bad.body.error, 'invalid_code');

    // Čitač "otipka" cijeli URL (s pogrešnim znakovima zbog rasporeda tipkovnice) – kod se ipak prepozna
    const scanned = st.accessUrl.replace('://', 'Č--').replace(/\//g, '-');
    const pu = await k.call('POST', '/api/pickup', { code: scanned });
    assert.deepEqual(pu.body, { needsPayment: false, lockerId: bk.body.lockerId });
    assert.equal(opened(), 2, 'vrata se otvaraju kod preuzimanja');

    // Iskorišteni kod više ne vrijedi
    assert.equal((await k.call('POST', '/api/pickup', { code: st.accessCode })).status, 404);
  } finally {
    k.stop();
  }
});

test('administrator otključava ulazna vrata', async () => {
  const k = await start();
  try {
    const auth = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}` };
    assert.equal((await k.call('POST', '/api/admin/door/open', null, auth)).status, 200);
    const st = await k.call('GET', '/api/admin/state', null, auth);
    assert.equal(st.body.entranceDoor.state, 'open');
  } finally {
    k.stop();
  }
});
