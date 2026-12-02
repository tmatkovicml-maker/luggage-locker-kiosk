// Poslovna logika: rezervacije, plaćanja, otvaranje ormarića, preuzimanje.
import crypto from 'node:crypto';
import { SIZES, DURATIONS } from './config.js';
import { priceFor, durationById, overtimeFee } from './pricing.js';

const ACTIVE_STATES = new Set(['pending_payment', 'active', 'pickup_payment']);

export class ServiceError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function createService({ config, db, payments, locks, fiscal, now = () => Date.now() }) {
  const { state } = db;

  const lockersArr = () => Object.values(state.lockers);
  const bookingById = (id) => state.bookings.find((b) => b.id === id);
  const paymentById = (id) => state.payments.find((p) => p.id === id);

  function isOccupied(lockerId) {
    return state.bookings.some((b) => b.lockerId === lockerId && ACTIVE_STATES.has(b.status));
  }

  function freeLockers(size) {
    return lockersArr()
      .filter((l) => l.size === size && !l.outOfService && !isOccupied(l.id))
      .sort((a, b) => a.id - b.id);
  }

  function availability() {
    return Object.fromEntries(Object.keys(SIZES).map((s) => [s, freeLockers(s).length]));
  }

  function publicConfig() {
    return {
      businessName: config.businessName,
      helpPhone: config.helpPhone,
      testMode: payments.name === 'mock',
      currency: config.currency,
      sizes: Object.entries(SIZES).map(([id, s]) => ({
        id,
        name: s.name,
        example: s.example,
        dims: s.dims,
        prices: Object.fromEntries(DURATIONS.map((d) => [d.id, priceFor(id, d.hours)])),
      })),
      durations: DURATIONS,
      availability: availability(),
      paymentHoldMinutes: config.paymentHoldMinutes,
      graceMinutes: config.graceMinutes,
    };
  }

  function generatePin() {
    const taken = new Set(state.bookings.filter((b) => ACTIVE_STATES.has(b.status)).map((b) => b.pin));
    for (;;) {
      const pin = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      if (!taken.has(pin)) return pin;
    }
  }

  async function createPayment(booking, kind, amountCents, description) {
    const payment = {
      id: crypto.randomUUID(),
      bookingId: booking.id,
      kind, // 'booking' | 'overtime'
      amountCents,
      description,
      status: 'pending',
      provider: payments.name,
      providerRef: null,
      checkoutUrl: null,
      createdAt: now(),
      expiresAt: now() + config.paymentHoldMinutes * 60_000,
      paidAt: null,
    };
    const { providerRef, checkoutUrl } = await payments.createCheckout(payment, description);
    payment.providerRef = providerRef;
    payment.checkoutUrl = checkoutUrl;
    state.payments.push(payment);
    return payment;
  }

  function payUrl(payment) {
    return `${config.publicUrl}/pay/${payment.id}`;
  }

  async function startBooking({ size, durationId, lang = 'hr' }) {
    if (!SIZES[size]) throw new ServiceError('invalid_size', 'Nepoznata veličina');
    const duration = durationById(durationId);
    if (!duration) throw new ServiceError('invalid_duration', 'Nepoznato trajanje');
    const locker = freeLockers(size)[0];
    if (!locker) throw new ServiceError('sold_out', 'Nema slobodnih ormarića te veličine', 409);

    const priceCents = priceFor(size, duration.hours);
    const booking = {
      id: crypto.randomUUID(),
      lockerId: locker.id,
      size,
      durationId,
      hours: duration.hours,
      priceCents,
      paidCents: 0,
      status: 'pending_payment',
      pin: null,
      lang,
      createdAt: now(),
      startAt: null,
      endAt: null,
      completedAt: null,
      receipts: [],
    };
    state.bookings.push(booking);
    const desc = `Pohrana prtljage – ormarić ${locker.id} (${size}), ${durationId}`;
    let payment;
    try {
      payment = await createPayment(booking, 'booking', priceCents, desc);
    } catch (err) {
      booking.status = 'cancelled';
      db.save();
      throw err;
    }
    db.log('booking_started', { bookingId: booking.id, lockerId: locker.id, size, durationId, priceCents });
    db.save();
    return { booking, payment, payUrl: payUrl(payment) };
  }

  async function openLocker(lockerId, reason) {
    const locker = state.lockers[lockerId];
    await locks.open(locker);
    db.log('locker_opened', { lockerId, reason });
  }

  // Ulazna vrata: relej spojen na jedan kanal upravljačke ploče brava.
  const door = config.entranceDoor;
  const DOOR = { id: 'door', board: door.board, channel: door.channel };
  if (door.enabled && lockersArr().some((l) => l.board === door.board && l.channel === door.channel)) {
    throw new Error(`Ulazna vrata (ploča ${door.board}, kanal ${door.channel}) koriste isti kanal kao ormarić – promijenite DOOR_CHANNEL`);
  }

  async function openDoor(reason) {
    if (!door.enabled) return;
    await locks.open(DOOR);
    db.log('entrance_opened', { reason });
  }

  /** Kupcu se otvaraju ulazna vrata i njegov ormarić. */
  async function openForCustomer(lockerId, reason) {
    await openDoor(reason);
    await openLocker(lockerId, reason);
  }

  /** 20 znamenki (~66 bita) – samo brojke jer USB čitači QR-a "tipkaju" kao tipkovnica,
   *  a slova i znakovi se mijenjaju ovisno o rasporedu tipkovnice (npr. Y/Z na HR rasporedu). */
  function generateAccessCode() {
    const taken = new Set(state.bookings.map((b) => b.accessCode).filter(Boolean));
    for (;;) {
      let code = '';
      for (let i = 0; i < 20; i++) code += crypto.randomInt(0, 10);
      if (!taken.has(code)) return code;
    }
  }

  function accessUrl(booking) {
    return `${config.publicUrl}/b/${booking.accessCode}`;
  }

  /** Poziva se kad pružatelj plaćanja potvrdi uplatu (mock gumb ili Stripe webhook). */
  async function markPaid(paymentId, providerRef) {
    const payment = paymentById(paymentId);
    if (!payment) throw new ServiceError('not_found', 'Plaćanje ne postoji', 404);
    if (payment.status === 'paid') return payment; // idempotentno (webhook može stići više puta)
    const booking = bookingById(payment.bookingId);

    if (payment.status !== 'pending') {
      // Uplata je stigla nakon isteka rezervacije. Ako je ormarić još slobodan, prihvati je;
      // inače je potreban povrat novca (bilježi se za administratora).
      const canAccept =
        payment.kind === 'booking'
          ? !isOccupied(booking.lockerId)
          : booking.status === 'active' || booking.status === 'pickup_payment';
      if (canAccept) {
        db.log('late_payment_accepted', { paymentId });
      } else {
        payment.status = 'paid_needs_refund';
        payment.paidAt = now();
        db.log('payment_needs_refund', { paymentId, amountCents: payment.amountCents });
        db.save();
        return payment;
      }
    }

    payment.status = 'paid';
    payment.paidAt = now();
    payment.providerRef = providerRef ?? payment.providerRef;
    booking.paidCents += payment.amountCents;

    const receipt = await fiscal.issueReceipt({
      bookingId: booking.id,
      amountCents: payment.amountCents,
      description: payment.description,
    });
    booking.receipts.push(receipt.id);
    payment.receiptId = receipt.id;

    if (payment.kind === 'booking') {
      booking.status = 'active';
      booking.pin = generatePin();
      booking.accessCode = generateAccessCode();
      booking.startAt = now();
      booking.endAt = booking.startAt + booking.hours * 3600_000;
      db.log('payment_paid', { paymentId, bookingId: booking.id, amountCents: payment.amountCents });
      await openForCustomer(booking.lockerId, 'drop_off');
    } else {
      booking.status = 'completed';
      booking.completedAt = now();
      db.log('payment_paid', { paymentId, bookingId: booking.id, amountCents: payment.amountCents, kind: 'overtime' });
      await openForCustomer(booking.lockerId, 'pickup');
    }
    db.save();
    return payment;
  }

  function cancelPayment(paymentId) {
    const payment = paymentById(paymentId);
    if (!payment) throw new ServiceError('not_found', 'Plaćanje ne postoji', 404);
    if (payment.status !== 'pending') return payment;
    payment.status = 'cancelled';
    const booking = bookingById(payment.bookingId);
    // Otkazivanje doplate vraća rezervaciju u aktivno stanje (prtljaga je još u ormariću).
    booking.status = payment.kind === 'booking' ? 'cancelled' : 'active';
    db.log('payment_cancelled', { paymentId });
    db.save();
    return payment;
  }

  function paymentStatus(paymentId) {
    const payment = paymentById(paymentId);
    if (!payment) throw new ServiceError('not_found', 'Plaćanje ne postoji', 404);
    const booking = bookingById(payment.bookingId);
    const out = {
      id: payment.id,
      kind: payment.kind,
      status: payment.status,
      amountCents: payment.amountCents,
      description: payment.description,
      expiresAt: payment.expiresAt,
      lockerId: booking.lockerId,
      size: booking.size,
    };
    if (payment.status === 'paid') {
      if (payment.kind === 'booking') {
        Object.assign(out, { pin: booking.pin, accessCode: booking.accessCode, accessUrl: accessUrl(booking) });
      }
      out.endAt = booking.endAt;
      const receipt = state.receipts.find((r) => r.id === payment.receiptId);
      if (receipt) out.receipt = { number: receipt.number, zki: receipt.zki, jir: receipt.jir, note: receipt.note };
    }
    return out;
  }

  // --- Preuzimanje prtljage ---------------------------------------------------------
  const pinAttempts = { count: 0, lockedUntil: 0 };

  /** Iz skeniranog sadržaja (URL ili sam kod) izvuci 20-znamenkasti pristupni kod. */
  function parseAccessCode(scanned) {
    const runs = String(scanned || '').match(/\d{20}/g);
    return runs ? runs[runs.length - 1] : null;
  }

  /** Preuzimanje s PIN-om ({ pin }) ili skeniranim QR kodom ({ code }). */
  async function pickup({ pin, code }) {
    if (now() < pinAttempts.lockedUntil) {
      throw new ServiceError('locked_out', 'Previše pokušaja, pričekajte', 429);
    }
    const accessCode = code ? parseAccessCode(code) : null;
    const usable = (b) => b.status === 'active' || b.status === 'pickup_payment';
    const booking = state.bookings.find((b) =>
      usable(b) && (accessCode ? b.accessCode === accessCode : pin && b.pin === pin),
    );
    if (!booking) {
      pinAttempts.count += 1;
      if (pinAttempts.count >= config.maxPinAttempts) {
        pinAttempts.lockedUntil = now() + config.pinLockoutSeconds * 1000;
        pinAttempts.count = 0;
        db.log('pin_lockout');
      }
      db.save();
      throw code
        ? new ServiceError('invalid_code', 'Neispravan ili istekao QR kod', 404)
        : new ServiceError('invalid_pin', 'Neispravan PIN', 404);
    }
    pinAttempts.count = 0;

    // Ako je već otvorena doplata za ovu rezervaciju, otkaži je i napravi novu (iznos se mogao promijeniti).
    for (const p of state.payments) {
      if (p.bookingId === booking.id && p.kind === 'overtime' && p.status === 'pending') p.status = 'cancelled';
    }

    const fee = overtimeFee(booking, now(), config.graceMinutes);
    if (fee > 0) {
      booking.status = 'pickup_payment';
      const payment = await createPayment(
        booking,
        'overtime',
        fee,
        `Doplata za prekoračenje – ormarić ${booking.lockerId}`,
      );
      db.log('overtime_required', { bookingId: booking.id, amountCents: fee });
      db.save();
      return { needsPayment: true, lockerId: booking.lockerId, payment, payUrl: payUrl(payment) };
    }

    booking.status = 'completed';
    booking.completedAt = now();
    await openForCustomer(booking.lockerId, 'pickup');
    db.save();
    return { needsPayment: false, lockerId: booking.lockerId };
  }

  /** Oslobađa ormariće čije plaćanje nije završeno u roku. */
  function expireStalePayments() {
    let changed = false;
    for (const p of state.payments) {
      if (p.status === 'pending' && now() > p.expiresAt) {
        p.status = 'expired';
        const booking = bookingById(p.bookingId);
        booking.status = p.kind === 'booking' ? 'expired' : 'active';
        db.log('payment_expired', { paymentId: p.id });
        changed = true;
      }
    }
    if (changed) db.save();
  }

  // --- Administracija ---------------------------------------------------------------
  function adminState() {
    const t = now();
    const startOfDay = new Date(t);
    startOfDay.setHours(0, 0, 0, 0);
    const paidToday = state.payments.filter((p) => p.status === 'paid' && p.paidAt >= startOfDay.getTime());
    return {
      now: t,
      paymentProvider: payments.name,
      lockDriver: locks.name,
      entranceDoor: door.enabled ? { state: locks.doorState('door') } : null,
      fiscal: fiscal.name,
      lockers: lockersArr().map((l) => {
        const booking = state.bookings.find((b) => b.lockerId === l.id && ACTIVE_STATES.has(b.status));
        return {
          ...l,
          door: locks.doorState(l.id),
          status: l.outOfService ? 'out_of_service' : booking ? booking.status : 'free',
          booking: booking && {
            id: booking.id,
            status: booking.status,
            startAt: booking.startAt,
            endAt: booking.endAt,
            pin: booking.pin,
            paidCents: booking.paidCents,
            overdue: booking.endAt ? t > booking.endAt : false,
            overtimeCents: booking.startAt ? overtimeFee(booking, t, config.graceMinutes) : 0,
          },
        };
      }),
      stats: {
        revenueTodayCents: paidToday.reduce((s, p) => s + p.amountCents, 0),
        paymentsToday: paidToday.length,
        activeBookings: state.bookings.filter((b) => b.status === 'active' || b.status === 'pickup_payment').length,
        needsRefund: state.payments.filter((p) => p.status === 'paid_needs_refund').length,
      },
      events: state.events.slice(-40).reverse(),
    };
  }

  async function adminOpenDoor() {
    if (!door.enabled) throw new ServiceError('door_disabled', 'Ulazna vrata nisu uključena u postavkama');
    await openDoor('admin');
    db.save();
  }

  /** Booking po pristupnom kodu – za stranicu /b/:code na mobitelu kupca. */
  function bookingPaymentByCode(code) {
    const booking = state.bookings.find((b) => b.accessCode && b.accessCode === parseAccessCode(code));
    if (!booking) return null;
    return state.payments.find((p) => p.bookingId === booking.id && p.kind === 'booking' && p.status === 'paid');
  }

  async function adminOpen(lockerId) {
    if (!state.lockers[lockerId]) throw new ServiceError('not_found', 'Ormarić ne postoji', 404);
    await openLocker(lockerId, 'admin');
    db.save();
  }

  function adminSetService(lockerId, outOfService) {
    const l = state.lockers[lockerId];
    if (!l) throw new ServiceError('not_found', 'Ormarić ne postoji', 404);
    l.outOfService = !!outOfService;
    db.log('locker_service', { lockerId, outOfService: l.outOfService });
    db.save();
  }

  function adminEndBooking(bookingId) {
    const b = bookingById(bookingId);
    if (!b) throw new ServiceError('not_found', 'Rezervacija ne postoji', 404);
    b.status = 'completed';
    b.completedAt = now();
    for (const p of state.payments) {
      if (p.bookingId === b.id && p.status === 'pending') p.status = 'cancelled';
    }
    db.log('booking_ended_by_admin', { bookingId });
    db.save();
  }

  return {
    publicConfig,
    startBooking,
    markPaid,
    cancelPayment,
    paymentStatus,
    pickup,
    expireStalePayments,
    adminState,
    adminOpen,
    adminOpenDoor,
    bookingPaymentByCode,
    parseAccessCode,
    adminSetService,
    adminEndBooking,
    _internal: { state, bookingById, paymentById },
  };
}
