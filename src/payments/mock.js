// Simulirani pružatelj plaćanja: QR vodi na našu stranicu /pay/:id koja izgleda
// kao mobilna naplata, a gumb "Plati" odmah označava uplatu kao uspješnu.
export function createMockProvider() {
  return {
    name: 'mock',
    async createCheckout() {
      return { providerRef: null, checkoutUrl: null };
    },
  };
}
