// Fiskalizacija – SIMULACIJA.
//
// U Hrvatskoj svaki račun (i kartični/online) mora biti fiskaliziran: račun dobiva
// ZKI (zaštitni kod izdavatelja, potpisan FINA certifikatom) i JIR (jedinstveni
// identifikator računa koji vraća Porezna uprava).
//
// Za produkciju postoje dva puta:
//   a) vlastita integracija s Poreznom (FINA aplikacijski certifikat + SOAP servis), ili
//   b) API hrvatskog servisa za fiskalizaciju/izdavanje računa (jednostavnije).
// Ovaj modul ima isto sučelje koje će imati prava implementacija.
import crypto from 'node:crypto';

export function createFiscalService(db) {
  return {
    name: 'mock',
    async issueReceipt({ bookingId, amountCents, description }) {
      db.state.seq.receipt += 1;
      const year = new Date().getFullYear();
      const receipt = {
        id: crypto.randomUUID(),
        number: `${db.state.seq.receipt}/KIOSK1/1`, // broj/oznaka poslovnog prostora/naplatni uređaj
        year,
        bookingId,
        amountCents,
        description,
        issuedAt: Date.now(),
        zki: crypto.randomBytes(16).toString('hex'),
        jir: null,
        fiscalized: false,
        note: 'TESTNI RAČUN – NIJE FISKALIZIRAN',
      };
      db.state.receipts.push(receipt);
      return receipt;
    },
  };
}
