// Stripe Checkout preko REST API-ja (bez SDK-a). Podržava kartice, Apple Pay i Google Pay.
// Potrebno: STRIPE_SECRET_KEY i STRIPE_WEBHOOK_SECRET, te webhook na
//   <PUBLIC_URL>/api/webhooks/stripe  (događaj: checkout.session.completed)
import crypto from 'node:crypto';

export function createStripeProvider({ secretKey, webhookSecret, publicUrl }) {
  if (!secretKey) throw new Error('STRIPE_SECRET_KEY nije postavljen');

  return {
    name: 'stripe',

    async createCheckout(payment, description) {
      const body = new URLSearchParams({
        mode: 'payment',
        'line_items[0][price_data][currency]': 'eur',
        'line_items[0][price_data][unit_amount]': String(payment.amountCents),
        'line_items[0][price_data][product_data][name]': description,
        'line_items[0][quantity]': '1',
        client_reference_id: payment.id,
        'metadata[paymentId]': payment.id,
        success_url: `${publicUrl}/pay/${payment.id}`,
        cancel_url: `${publicUrl}/pay/${payment.id}?cancelled=1`,
      });
      const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(`Stripe greška: ${json.error?.message || res.status}`);
      return { providerRef: json.id, checkoutUrl: json.url };
    },

    /** Provjera potpisa webhooka (Stripe-Signature zaglavlje). Vraća događaj ili baca grešku. */
    parseWebhook(rawBody, signatureHeader, toleranceSec = 300) {
      if (!webhookSecret) throw new Error('STRIPE_WEBHOOK_SECRET nije postavljen');
      const parts = Object.fromEntries(
        String(signatureHeader || '')
          .split(',')
          .map((kv) => kv.split('='))
          .filter((kv) => kv.length === 2 && kv[0] !== 'v1'),
      );
      const signatures = String(signatureHeader || '')
        .split(',')
        .filter((kv) => kv.startsWith('v1='))
        .map((kv) => kv.slice(3));
      const t = Number(parts.t);
      if (!t || !signatures.length) throw new Error('Neispravan potpis');
      if (Math.abs(Date.now() / 1000 - t) > toleranceSec) throw new Error('Potpis je istekao');
      const expected = crypto
        .createHmac('sha256', webhookSecret)
        .update(`${t}.${rawBody}`)
        .digest('hex');
      const ok = signatures.some(
        (s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)),
      );
      if (!ok) throw new Error('Potpis se ne podudara');
      return JSON.parse(rawBody);
    },
  };
}
