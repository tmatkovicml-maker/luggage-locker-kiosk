// Središnja konfiguracija: veličine ormarića, cijene, raspored i postavke iz okruženja.
// Cijene su u centima (EUR) kako bi se izbjegle greške zaokruživanja.

const port = Number(process.env.PORT || 3000);

export const config = {
  port,
  // Adresa na kojoj je server dostupan s mobitela kupca (QR kod vodi ovdje).
  // Lokalno: http://<IP-računala-u-mreži>:3000, u produkciji: https://vasa-domena.hr
  publicUrl: (process.env.PUBLIC_URL || `http://localhost:${port}`).replace(/\/$/, ''),
  dataFile: process.env.DATA_FILE || new URL('../data/db.json', import.meta.url).pathname,
  adminUser: process.env.ADMIN_USER || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || 'admin',
  paymentProvider: process.env.PAYMENT_PROVIDER || 'mock', // 'mock' | 'stripe'
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  lockDriver: process.env.LOCK_DRIVER || 'mock', // 'mock' | 'serial'
  serialPath: process.env.SERIAL_PATH || '/dev/ttyUSB0',
  currency: 'EUR',
  // Koliko dugo je ormarić rezerviran dok kupac plaća (minute).
  paymentHoldMinutes: Number(process.env.PAYMENT_HOLD_MINUTES || 10),
  // Tolerancija prije naplate prekoračenja (minute).
  graceMinutes: Number(process.env.GRACE_MINUTES || 15),
  // Nakon koliko pogrešnih PIN-ova se unos privremeno blokira.
  maxPinAttempts: 5,
  pinLockoutSeconds: 120,
  businessName: process.env.BUSINESS_NAME || 'Luggage Lockers',
  helpPhone: process.env.HELP_PHONE || '+385 00 000 0000',
  // Ulazna vrata: električni prihvatnik preko releja na jednom kanalu upravljačke ploče brava.
  // Otvaraju se zajedno s ormarićem nakon plaćanja i kod preuzimanja (PIN ili QR).
  entranceDoor: {
    enabled: (process.env.ENTRANCE_DOOR ?? '1') !== '0',
    board: Number(process.env.DOOR_BOARD || 1),
    channel: Number(process.env.DOOR_CHANNEL || 24),
  },
};

export const SIZES = {
  S: {
    name: { hr: 'Mali', en: 'Small', de: 'Klein', it: 'Piccolo' },
    example: {
      hr: 'Ruksak, torba',
      en: 'Backpack, bag',
      de: 'Rucksack, Tasche',
      it: 'Zaino, borsa',
    },
    dims: '35 × 45 × 50 cm',
    prices: { short: 400, day: 700 },
  },
  M: {
    name: { hr: 'Srednji', en: 'Medium', de: 'Mittel', it: 'Medio' },
    example: {
      hr: 'Kabinski kofer',
      en: 'Cabin suitcase',
      de: 'Handgepäckkoffer',
      it: 'Trolley da cabina',
    },
    dims: '45 × 60 × 50 cm',
    prices: { short: 600, day: 1000 },
  },
  L: {
    name: { hr: 'Veliki', en: 'Large', de: 'Groß', it: 'Grande' },
    example: {
      hr: 'Veliki kofer',
      en: 'Large suitcase',
      de: 'Großer Koffer',
      it: 'Valigia grande',
    },
    dims: '45 × 85 × 60 cm',
    prices: { short: 800, day: 1400 },
  },
  XL: {
    name: { hr: 'Obiteljski', en: 'Family', de: 'Familie', it: 'Famiglia' },
    example: {
      hr: '2 velika kofera',
      en: '2 large suitcases',
      de: '2 große Koffer',
      it: '2 valigie grandi',
    },
    dims: '90 × 85 × 60 cm',
    prices: { short: 1000, day: 1800 },
  },
};

// "short" cijena vrijedi do SHORT_HOURS sati, nakon toga se naplaćuje po započetom danu.
export const SHORT_HOURS = 4;

export const DURATIONS = [
  { id: '4h', hours: 4 },
  { id: '1d', hours: 24 },
  { id: '2d', hours: 48 },
  { id: '3d', hours: 72 },
];

// Broj brava koje jedna upravljačka ploča može otvarati (npr. 16, 24 ili 48 – prema kupljenoj ploči).
export const LOCKS_PER_BOARD = Number(process.env.LOCKS_PER_BOARD || 24);

// Raspored ormarića: broj na vratima, veličina i kanal na upravljačkoj ploči brava.
const LAYOUT = [
  { size: 'S', count: 6 },
  { size: 'M', count: 8 },
  { size: 'L', count: 4 },
  { size: 'XL', count: 2 },
];

export const LOCKERS = (() => {
  const list = [];
  let n = 1;
  for (const { size, count } of LAYOUT) {
    for (let i = 0; i < count; i++, n++) {
      list.push({
        id: n,
        size,
        board: Math.floor((n - 1) / LOCKS_PER_BOARD) + 1,
        channel: ((n - 1) % LOCKS_PER_BOARD) + 1,
      });
    }
  }
  return list;
})();
