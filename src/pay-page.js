// HTML stranica koju kupac vidi na svom mobitelu nakon skeniranja QR koda.
import { formatEur } from './pricing.js';

const T = {
  hr: {
    qrIntro: 'Za preuzimanje prtljage i ulaz pokažite ovaj QR kod čitaču na kiosku ili upišite PIN:',
    pinLabel: 'PIN',
    title: 'Plaćanje', locker: 'Ormarić', amount: 'Iznos', pay: 'Plati', paying: 'Obrada…',
    mockNote: 'TESTNI NAČIN – novac se ne naplaćuje', paid: 'Plaćeno!',
    pinIntro: 'Vaš PIN za preuzimanje prtljage:', pinSave: 'Spremite snimku ekrana ove stranice.',
    validUntil: 'Vrijedi do', opened: 'Ormarić je otvoren – pospremite prtljagu i zatvorite vrata.',
    pickupDone: 'Ormarić je otvoren – preuzmite prtljagu. Hvala!', expired: 'Vrijeme za plaćanje je isteklo.',
    cancelled: 'Plaćanje je otkazano.', notFound: 'Plaćanje nije pronađeno.', receipt: 'Račun',
    refund: 'Plaćanje je zaprimljeno nakon isteka rezervacije. Novac će biti vraćen.',
  },
  en: {
    qrIntro: 'To enter and collect your luggage, show this QR code to the kiosk reader or enter your PIN:',
    pinLabel: 'PIN',
    title: 'Payment', locker: 'Locker', amount: 'Amount', pay: 'Pay', paying: 'Processing…',
    mockNote: 'TEST MODE – no money is charged', paid: 'Paid!',
    pinIntro: 'Your PIN to collect your luggage:', pinSave: 'Take a screenshot of this page.',
    validUntil: 'Valid until', opened: 'The locker is open – put your luggage in and close the door.',
    pickupDone: 'The locker is open – collect your luggage. Thank you!', expired: 'The payment time has expired.',
    cancelled: 'The payment was cancelled.', notFound: 'Payment not found.', receipt: 'Receipt',
    refund: 'Payment arrived after the reservation expired. You will be refunded.',
  },
  de: {
    qrIntro: 'Zum Eintreten und Abholen zeigen Sie diesen QR-Code am Kiosk-Leser oder geben Sie die PIN ein:',
    pinLabel: 'PIN',
    title: 'Zahlung', locker: 'Schließfach', amount: 'Betrag', pay: 'Bezahlen', paying: 'Wird bearbeitet…',
    mockNote: 'TESTMODUS – es wird kein Geld abgebucht', paid: 'Bezahlt!',
    pinIntro: 'Ihre PIN zum Abholen des Gepäcks:', pinSave: 'Machen Sie einen Screenshot dieser Seite.',
    validUntil: 'Gültig bis', opened: 'Das Schließfach ist offen – Gepäck einlegen und Tür schließen.',
    pickupDone: 'Das Schließfach ist offen – bitte Gepäck entnehmen. Danke!', expired: 'Die Zahlungszeit ist abgelaufen.',
    cancelled: 'Die Zahlung wurde storniert.', notFound: 'Zahlung nicht gefunden.', receipt: 'Rechnung',
    refund: 'Zahlung nach Ablauf der Reservierung erhalten. Der Betrag wird erstattet.',
  },
  it: {
    qrIntro: 'Per entrare e ritirare i bagagli, mostra questo QR code al lettore del chiosco o inserisci il PIN:',
    pinLabel: 'PIN',
    title: 'Pagamento', locker: 'Armadietto', amount: 'Importo', pay: 'Paga', paying: 'Elaborazione…',
    mockNote: 'MODALITÀ TEST – nessun addebito', paid: 'Pagato!',
    pinIntro: 'Il tuo PIN per ritirare i bagagli:', pinSave: 'Fai uno screenshot di questa pagina.',
    validUntil: 'Valido fino a', opened: "L'armadietto è aperto – inserisci i bagagli e chiudi la porta.",
    pickupDone: "L'armadietto è aperto – ritira i bagagli. Grazie!", expired: 'Il tempo per il pagamento è scaduto.',
    cancelled: 'Il pagamento è stato annullato.', notFound: 'Pagamento non trovato.', receipt: 'Ricevuta',
    refund: 'Pagamento ricevuto dopo la scadenza della prenotazione. Verrai rimborsato.',
  },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderPayPage({ status, lang = 'hr', mock, businessName, notFound, accessQrSvg }) {
  const t = T[lang] || T.hr;
  let body;
  let refresh = false;

  if (notFound) {
    body = `<p class="msg">${t.notFound}</p>`;
  } else if (status.status === 'pending') {
    refresh = !mock;
    body = `
      <div class="row"><span>${t.locker}</span><b>${status.lockerId} (${esc(status.size)})</b></div>
      <div class="row"><span>${t.amount}</span><b>${formatEur(status.amountCents)}</b></div>
      <p class="desc">${esc(status.description)}</p>
      ${mock ? `
        <div class="wallets"><span>Apple Pay</span><span>Google Pay</span><span>Visa / Mastercard</span></div>
        <button id="pay">${t.pay} ${formatEur(status.amountCents)}</button>
        <p class="note">${t.mockNote}</p>
        <script>
          document.getElementById('pay').onclick = async (e) => {
            e.target.disabled = true; e.target.textContent = ${JSON.stringify(t.paying)};
            await fetch('/api/mock-pay/${esc(status.id)}', { method: 'POST' });
            location.reload();
          };
        </script>` : ''}`;
  } else if (status.status === 'paid') {
    const until = status.endAt
      ? new Date(status.endAt).toLocaleString('hr-HR', { dateStyle: 'short', timeStyle: 'short' })
      : '';
    body = `
      <div class="ok">✓ ${t.paid}</div>
      ${status.kind === 'booking' ? `
        <div class="row"><span>${t.locker}</span><b class="big">${status.lockerId}</b></div>
        <p>${t.qrIntro}</p>
        ${accessQrSvg ? `<div class="qr">${accessQrSvg}</div>` : ''}
        <div class="pin"><small>${t.pinLabel}</small>${esc(status.pin)}</div>
        <p class="note">${t.pinSave}</p>
        <div class="row"><span>${t.validUntil}</span><b>${until}</b></div>
        <p class="msg">${t.opened}</p>` : `<p class="msg">${t.pickupDone}</p>`}
      ${status.receipt ? `
        <details><summary>${t.receipt} ${esc(status.receipt.number)}</summary>
          <p class="small">ZKI: ${esc(status.receipt.zki)}<br>JIR: ${esc(status.receipt.jir || '—')}<br>${esc(status.receipt.note)}</p>
        </details>` : ''}`;
  } else if (status.status === 'paid_needs_refund') {
    body = `<p class="msg">${t.refund}</p>`;
  } else {
    body = `<p class="msg">${status.status === 'expired' ? t.expired : t.cancelled}</p>`;
  }

  return `<!doctype html>
<html lang="${esc(lang)}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${refresh ? '<meta http-equiv="refresh" content="3">' : ''}
<title>${t.title} – ${esc(businessName || '')}</title>
<style>
  :root { --bg:#f4f1ea; --card:#fff; --ink:#1d2a2e; --muted:#5f6b6e; --accent:#0f6e64; --line:#e3ded3; }
  @media (prefers-color-scheme: dark) { :root { --bg:#111819; --card:#1a2426; --ink:#eef2f1; --muted:#9aa8a8; --accent:#3fb7a6; --line:#2a3639; } }
  * { box-sizing:border-box } body { margin:0; font:16px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif; background:var(--bg); color:var(--ink); }
  main { max-width:420px; margin:0 auto; padding:24px 16px; }
  h1 { font-size:15px; letter-spacing:.08em; text-transform:uppercase; color:var(--muted); margin:0 0 16px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:20px; }
  .row { display:flex; justify-content:space-between; padding:10px 0; border-bottom:1px solid var(--line); }
  .row span { color:var(--muted) } .big { font-size:28px }
  .desc,.note,.small { color:var(--muted); font-size:13px } .note { text-align:center }
  button { width:100%; margin-top:16px; padding:16px; border:0; border-radius:12px; background:var(--ink); color:var(--bg); font-size:18px; font-weight:600; }
  button:disabled { opacity:.6 }
  .wallets { display:flex; gap:6px; margin-top:14px; flex-wrap:wrap } .wallets span { font-size:12px; border:1px solid var(--line); border-radius:6px; padding:4px 8px; color:var(--muted) }
  .ok { font-size:24px; font-weight:700; color:var(--accent); margin-bottom:8px }
  .pin { font:700 44px/1 ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing:.18em; text-align:center; padding:18px; border:2px dashed var(--accent); border-radius:12px; margin:8px 0 }
  .qr { background:#fff; border-radius:12px; padding:12px; width:220px; margin:8px auto 4px; }
  .qr svg { display:block; width:100%; height:auto; }
  .pin small { display:block; font:600 12px/1 system-ui,sans-serif; letter-spacing:.1em; color:var(--muted); margin-bottom:8px; }
  .msg { font-size:17px } details { margin-top:14px } summary { cursor:pointer; color:var(--muted) }
</style></head>
<body><main><h1>${esc(businessName || '')} · ${t.title}</h1><div class="card">${body}</div></main></body></html>`;
}
