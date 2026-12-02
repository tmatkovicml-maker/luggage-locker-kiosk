import { createMockProvider } from './mock.js';
import { createStripeProvider } from './stripe.js';

export function createPaymentProvider(config) {
  switch (config.paymentProvider) {
    case 'stripe':
      return createStripeProvider({
        secretKey: config.stripeSecretKey,
        webhookSecret: config.stripeWebhookSecret,
        publicUrl: config.publicUrl,
      });
    case 'mock':
      return createMockProvider();
    default:
      throw new Error(`Nepoznat PAYMENT_PROVIDER: ${config.paymentProvider}`);
  }
}
