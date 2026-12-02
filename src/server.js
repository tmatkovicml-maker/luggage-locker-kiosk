import express from 'express';
import QRCode from 'qrcode';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config as defaultConfig, LOCKERS } from './config.js';
import { openDb } from './db.js';
import { createPaymentProvider } from './payments/index.js';
import { createLockDriver } from './locks/index.js';
import { createFiscalService } from './fiscal/index.js';
import { createService, ServiceError } from './service.js';
import { renderPayPage } from './pay-page.js';

const publicDir = fileURLToPath(new URL('../public', import.meta.url));

export async function createApp(overrides = {}) {
  const config = { ...defaultConfig, ...overrides };
  const db = openDb(config.dataFile, LOCKERS);
  const payments = createPaymentProvider(config);
  const locks = await createLockDriver(config, (lockerId, door) => db.log('door', { lockerId, door }));
  const fiscal = createFiscalService(db);
  const service = createService({ config, db, payments, locks, fiscal, now: overrides.now });

  const app = express();
  app.disable('x-powered-by');

  // Stripe webhook treba sirovo tijelo zahtjeva za provjeru potpisa – mora biti prije express.json().
  app.post('/api/webhooks/stripe', express.text({ type: '*/*' }), async (req, res) => {
    if (!payments.parseWebhook) return res.status(404).end();
    let event;
    try {
      event = payments.parseWebhook(req.body, req.get('stripe-signature'));
    } catch (err) {
      return res.status(400).send(err.message);
    }
    if (event.type === 'checkout.session.completed' && event.data.object.payment_status === 'paid') {
      const s = event.data.object;
      try {
        await service.markPaid(s.metadata?.paymentId || s.client_reference_id, s.id);
      } catch (err) {
        console.error('Webhook greška:', err);
        return res.status(500).end();
      }
    }
    res.json({ received: true });
  });

  app.use(express.json({ limit: '10kb' }));

  const qr = (url) => QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

  // --- Kiosk API -------------------------------------------------------------------
  app.get('/api/config', (req, res) => res.json(service.publicConfig()));

  app.post(
    '/api/bookings',
    wrap(async (req, res) => {
      const { size, durationId, lang } = req.body || {};
      const { booking, payment, payUrl } = await service.startBooking({ size, durationId, lang });
      res.status(201).json({
        bookingId: booking.id,
        lockerId: booking.lockerId,
        paymentId: payment.id,
        amountCents: payment.amountCents,
        expiresAt: payment.expiresAt,
        payUrl,
        qrSvg: await qr(payUrl),
      });
    }),
  );

  app.get('/api/payments/:id', (req, res) => res.json(service.paymentStatus(req.params.id)));

  app.post('/api/payments/:id/cancel', (req, res) => res.json(service.cancelPayment(req.params.id)));

  app.post(
    '/api/pickup',
    wrap(async (req, res) => {
      const { pin, code } = req.body || {};
      if (code !== undefined) {
        if (typeof code !== 'string' || code.length > 500) throw new ServiceError('invalid_code', 'Neispravan QR kod');
      } else if (!/^\d{6}$/.test(String(pin || ''))) {
        throw new ServiceError('invalid_pin', 'PIN mora imati 6 znamenki');
      }
      const r = await service.pickup(code !== undefined ? { code } : { pin: String(pin) });
      if (!r.needsPayment) return res.json(r);
      res.json({
        needsPayment: true,
        lockerId: r.lockerId,
        paymentId: r.payment.id,
        amountCents: r.payment.amountCents,
        expiresAt: r.payment.expiresAt,
        payUrl: r.payUrl,
        qrSvg: await qr(r.payUrl),
      });
    }),
  );

  // --- Stranica za plaćanje na mobitelu kupca --------------------------------------
  async function sendPayPage(res, paymentId, query = {}) {
    let status;
    try {
      status = service.paymentStatus(paymentId);
    } catch {
      return res.status(404).send(renderPayPage({ notFound: true }));
    }
    // Stvarni pružatelj: preusmjeri na njegovu stranicu dok plaćanje nije završeno.
    const payment = service._internal.paymentById(paymentId);
    if (payment.checkoutUrl && status.status === 'pending' && !query.cancelled) {
      return res.redirect(303, payment.checkoutUrl);
    }
    const lang = service._internal.bookingById(payment.bookingId).lang;
    const accessQrSvg = status.accessUrl ? await qr(status.accessUrl) : null;
    res.set('Cache-Control', 'no-store');
    res.send(renderPayPage({ status, lang, accessQrSvg, mock: payments.name === 'mock', businessName: config.businessName }));
  }

  app.get('/pay/:id', wrap((req, res) => sendPayPage(res, req.params.id, req.query)));

  // Poveznica u QR kodu za preuzimanje: na mobitelu prikazuje ulaznicu (QR + PIN),
  // a na kiosku je čitač skenira kao kod za otvaranje.
  app.get('/b/:code', wrap(async (req, res) => {
    const payment = service.bookingPaymentByCode(req.params.code);
    if (!payment) return res.status(404).send(renderPayPage({ notFound: true }));
    return sendPayPage(res, payment.id);
  }));

  // Samo za simulirano plaćanje.
  app.post(
    '/api/mock-pay/:id',
    wrap(async (req, res) => {
      if (payments.name !== 'mock') return res.status(404).end();
      const p = await service.markPaid(req.params.id, `mock_${crypto.randomBytes(6).toString('hex')}`);
      res.json({ status: p.status });
    }),
  );

  // --- Administracija ----------------------------------------------------------------
  const adminAuth = (req, res, next) => {
    const [user, pass] = Buffer.from((req.get('authorization') || '').replace(/^Basic /, ''), 'base64')
      .toString()
      .split(':');
    const eq = (a = '', b = '') => {
      const ha = crypto.createHash('sha256').update(a).digest();
      const hb = crypto.createHash('sha256').update(b).digest();
      return crypto.timingSafeEqual(ha, hb);
    };
    if (eq(user, config.adminUser) & eq(pass, config.adminPassword)) return next();
    res.set('WWW-Authenticate', 'Basic realm="Admin"').status(401).send('Prijava potrebna');
  };

  app.use('/admin', adminAuth, express.static(`${publicDir}/admin`));
  app.get('/api/admin/state', adminAuth, (req, res) => res.json(service.adminState()));
  app.post('/api/admin/lockers/:id/open', adminAuth, wrap(async (req, res) => {
    await service.adminOpen(Number(req.params.id));
    res.json({ ok: true });
  }));
  app.post('/api/admin/door/open', adminAuth, wrap(async (req, res) => {
    await service.adminOpenDoor();
    res.json({ ok: true });
  }));
  app.post('/api/admin/lockers/:id/service', adminAuth, (req, res) => {
    service.adminSetService(Number(req.params.id), req.body?.outOfService);
    res.json({ ok: true });
  });
  app.post('/api/admin/bookings/:id/end', adminAuth, (req, res) => {
    service.adminEndBooking(req.params.id);
    res.json({ ok: true });
  });

  // --- Statičke datoteke -----------------------------------------------------------
  app.use('/kiosk', express.static(`${publicDir}/kiosk`));
  app.get('/', (req, res) => res.redirect('/kiosk/'));

  app.use((err, req, res, next) => {
    if (err instanceof ServiceError) return res.status(err.status).json({ error: err.code, message: err.message });
    console.error(err);
    res.status(500).json({ error: 'server_error', message: 'Greška na serveru' });
  });

  const timer = setInterval(() => service.expireStalePayments(), 15_000);
  timer.unref();

  return { app, service, config, db, close: () => clearInterval(timer) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { app, config } = await createApp();
  app.listen(config.port, () => {
    console.log(`Kiosk:  http://localhost:${config.port}/kiosk/`);
    console.log(`Admin:  http://localhost:${config.port}/admin/  (${config.adminUser} / ****)`);
    console.log(`QR kodovi vode na: ${config.publicUrl}`);
    console.log(`Plaćanje: ${config.paymentProvider} | Brave: ${config.lockDriver} | Fiskalizacija: SIMULACIJA`);
    if (config.adminPassword === 'admin') console.warn('UPOZORENJE: postavite ADMIN_PASSWORD prije produkcije!');
  });
}
