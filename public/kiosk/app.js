import { LANGS, T } from './i18n.js';

const app = document.getElementById('app');
const IDLE_MS = 60_000; // povratak na početni ekran nakon neaktivnosti
const DONE_MS = 40_000; // koliko dugo ostaje ekran s PIN-om

const s = {
  lang: 'hr',
  screen: 'home',
  cfg: null,
  size: null,
  durationId: null,
  pay: null, // { paymentId, qrSvg, amountCents, expiresAt, lockerId, kind }
  result: null,
  pin: '',
  pinError: null,
};

let pollTimer = null;
let tickTimer = null;
let idleTimer = null;

const t = () => T[s.lang];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const eur = (c) =>
  (c / 100).toLocaleString(s.lang === 'en' ? 'en-IE' : `${s.lang}-${s.lang.toUpperCase()}`, {
    style: 'currency',
    currency: 'EUR',
  });
const fmtTime = (ms) =>
  new Date(ms).toLocaleString(s.lang === 'en' ? 'en-GB' : s.lang, {
    weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit',
  });

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json' },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.message || res.status), { code: json.error, status: res.status });
  return json;
}

async function loadConfig() {
  s.cfg = await api('/api/config');
}

// ---------- Ikone ----------------------------------------------------------------
const ICONS = {
  lock: `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>`,
  drop: `<svg class="icon" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="14" y="18" width="36" height="38" rx="6"/><path d="M24 18v-6h16v6"/><path d="M32 28v16M25 37l7 7 7-7"/></svg>`,
  scan: `<svg viewBox="0 0 48 48" width="56" height="56" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 16V8h8M34 8h8v8M42 32v8h-8M14 40H6v-8"/><rect x="14" y="14" width="8" height="8" rx="1"/><rect x="26" y="14" width="8" height="8" rx="1"/><rect x="14" y="26" width="8" height="8" rx="1"/><path d="M26 26h3v3M34 34h-3v-2M26 34v0"/></svg>`,
  pick: `<svg class="icon" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="14" y="18" width="36" height="38" rx="6"/><path d="M24 18v-6h16v6"/><path d="M32 46V30M25 37l7-7 7 7"/></svg>`,
};

// Crteži prtljage proporcionalni veličini ormarića.
function bagArt(size) {
  const suitcase = (x, w, h) => `
    <rect x="${x}" y="${120 - h}" width="${w}" height="${h - 6}" rx="7" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="3"/>
    <path d="M${x + w / 2 - 9} ${120 - h}v-8h18v8" fill="none" stroke="currentColor" stroke-width="3"/>
    <circle cx="${x + 10}" cy="117" r="3" fill="currentColor"/><circle cx="${x + w - 10}" cy="117" r="3" fill="currentColor"/>`;
  const art = {
    S: `<rect x="62" y="58" width="36" height="58" rx="14" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="3"/>
        <path d="M70 58c0-14 20-14 20 0" fill="none" stroke="currentColor" stroke-width="3"/>
        <rect x="68" y="84" width="24" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="3"/>`,
    M: suitcase(58, 44, 66),
    L: suitcase(52, 56, 98),
    XL: suitcase(22, 56, 98) + suitcase(86, 52, 86),
  }[size];
  return `<svg viewBox="0 0 160 124" height="100%" aria-hidden="true">${art}</svg>`;
}

// ---------- Ekrani -----------------------------------------------------------------
function header() {
  const cfg = s.cfg;
  return `
    <header class="top">
      <div class="brand">
        <div class="brand-mark">${ICONS.lock}</div>
        <div><b>${esc(cfg.businessName)}</b><small>${t().tagline}</small></div>
        ${cfg.testMode ? `<span class="badge-test">${t().testMode}</span>` : ''}
      </div>
      <nav class="langs">
        ${LANGS.map((l) => `<button data-lang="${l.id}" aria-pressed="${l.id === s.lang}">${l.label}</button>`).join('')}
      </nav>
    </header>`;
}

function footer({ back = true, cancel = false } = {}) {
  return `
    <div class="bottom">
      <div>
        ${back ? `<button class="btn" data-go="back">← ${t().back}</button>` : ''}
        ${cancel ? `<button class="btn" data-action="cancel-pay">${t().cancel}</button>` : ''}
      </div>
      <span class="help">${t().helpText} ${esc(s.cfg.helpPhone)}</span>
    </div>`;
}

function minPrice() {
  return Math.min(...s.cfg.sizes.map((z) => z.prices['4h']));
}

const screens = {
  home: () => `
    <section class="screen">
      <div class="home">
        <button class="big-action primary" data-go="size">
          ${ICONS.drop}
          <div><strong>${t().dropOff}</strong><span>${t().dropOffSub}</span>
          <span class="from">${t().fromPrice} ${eur(minPrice())}</span></div>
        </button>
        <button class="big-action secondary" data-go="pin">
          ${ICONS.pick}
          <div><strong>${t().pickUp}</strong><span>${t().pickUpSub}</span></div>
        </button>
      </div>
      ${footer({ back: false })}
    </section>`,

  size: () => `
    <section class="screen">
      <h1>${t().chooseSize}</h1>
      <p class="sub">${t().chooseSizeSub}</p>
      <div class="grid-sizes">
        ${s.cfg.sizes
          .map((z) => {
            const free = s.cfg.availability[z.id] ?? 0;
            return `
            <button class="card" data-size="${z.id}" ${free ? '' : 'disabled'}>
              <div class="art">${bagArt(z.id)}</div>
              <div class="name">${esc(z.name[s.lang])}</div>
              <div class="ex">${esc(z.example[s.lang])}</div>
              <div class="dims">${esc(z.dims)}</div>
              <div class="foot">
                <span class="price">${t().fromPrice} ${eur(z.prices['4h'])}</span>
                <span class="avail ${free ? '' : 'none'}">${free ? `${free} ${t().free}` : t().soldOut}</span>
              </div>
            </button>`;
          })
          .join('')}
      </div>
      ${footer()}
    </section>`,

  duration: () => {
    const z = s.cfg.sizes.find((x) => x.id === s.size);
    return `
    <section class="screen">
      <span class="chosen">${esc(z.name[s.lang])} · ${esc(z.example[s.lang])}</span>
      <h1>${t().chooseDuration}</h1>
      <p class="sub">&nbsp;</p>
      <div class="grid-dur">
        ${s.cfg.durations
          .map(
            (d) => `
          <button class="card dur" data-duration="${d.id}">
            <div class="label">${t().durations[d.id]}</div>
            <div class="until">${t().until} ${fmtTime(Date.now() + d.hours * 3600_000)}</div>
            <div class="price">${eur(z.prices[d.id])}</div>
          </button>`,
          )
          .join('')}
      </div>
      ${footer()}
    </section>`;
  },

  pay: () => {
    const p = s.pay;
    const isOvertime = p.kind === 'overtime';
    const z = s.cfg.sizes.find((x) => x.id === s.size);
    return `
    <section class="screen">
      <h1>${isOvertime ? t().overtime : t().scanToPay}</h1>
      <p class="sub">${isOvertime ? t().overtimeSub : t().scanSub}</p>
      <div class="pay">
        <div class="qr" role="img" aria-label="QR">${p.qrSvg}</div>
        <div class="summary">
          ${isOvertime ? '' : `<div class="wallets"><span>Apple Pay</span><span>Google Pay</span><span>Visa</span><span>Mastercard</span></div>`}
          <div class="row"><span>${t().locker}</span><b>${p.lockerId}${z && !isOvertime ? ` · ${esc(z.name[s.lang])}` : ''}</b></div>
          ${isOvertime ? '' : `<div class="row"><span>${t().chooseDuration.replace('?', '')}</span><b>${t().durations[s.durationId]}</b></div>`}
          <div class="row total"><span>${t().total}</span><b>${eur(p.amountCents)}</b></div>
          <div class="status-line"><div class="spinner"></div><span>${t().waiting}</span></div>
          <div class="status-line"><span>${t().holdLeft} <b id="countdown">--:--</b></span></div>
        </div>
      </div>
      ${footer({ back: false, cancel: true })}
    </section>`;
  },

  dropDone: () => {
    const r = s.result;
    return `
    <section class="screen">
      <div class="done">
        <div class="locker-no"><small>${t().locker}</small><b>${r.lockerId}</b></div>
        <div>
          <h1>${t().opened}</h1>
          <p class="sub">${t().openedSub}</p>
          <div class="pin-box"><small>${t().yourPin}</small><br><span class="pin">${esc(r.pin)}</span></div>
          <p class="note">${t().pinNote}</p>
          <p><span class="note">${t().validUntil}:</span> <b>${fmtTime(r.endAt)}</b></p>
        </div>
      </div>
      <div class="bottom"><span></span><button class="btn primary" data-go="home">${t().done}</button></div>
    </section>`;
  },

  pin: () => `
    <section class="screen">
      <div class="pinpad-wrap">
        <div>
          <h1>${t().enterPin}</h1>
          <p class="sub">${t().enterPinSub}</p>
          <div class="scan-hint">${ICONS.scan}<span>${t().scanHint}</span></div>
          <p class="or-pin">${t().orPin}</p>
          <div class="pin-dots">${Array.from({ length: 6 }, (_, i) => `<i class="${i < s.pin.length ? 'on' : ''}">${s.pin[i] ?? ''}</i>`).join('')}</div>
          ${s.pinError ? `<p class="error">${s.pinError}</p>` : ''}
        </div>
        <div class="pinpad">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-digit="${n}">${n}</button>`).join('')}
          <button data-action="del" aria-label="Delete">⌫</button>
          <button data-digit="0">0</button>
          <button class="ok" data-action="submit-pin" ${s.pin.length === 6 ? '' : 'disabled'}>${t().ok}</button>
        </div>
      </div>
      ${footer()}
    </section>`,

  pickupDone: () => `
    <section class="screen">
      <div class="done">
        <div class="locker-no"><small>${t().locker}</small><b>${s.result.lockerId}</b></div>
        <div><h1>${t().pickupOpened}</h1><p class="sub">${t().pickupOpenedSub}</p></div>
      </div>
      <div class="bottom"><span></span><button class="btn primary" data-go="home">${t().done}</button></div>
    </section>`,

  message: () => `
    <section class="screen">
      <div class="done"><div><h1>${esc(s.result.message)}</h1></div></div>
      <div class="bottom"><span></span><button class="btn primary" data-go="home">${t().done}</button></div>
    </section>`,
};

function render() {
  document.documentElement.lang = s.lang;
  app.innerHTML = header() + screens[s.screen]();
  if (s.screen === 'pay') updateCountdown();
}

// ---------- Navigacija i timeri ----------------------------------------------------
function stopTimers() {
  clearInterval(pollTimer);
  clearInterval(tickTimer);
  pollTimer = tickTimer = null;
}

function resetIdle() {
  clearTimeout(idleTimer);
  if (s.screen === 'home' || s.screen === 'pay') return; // plaćanje ima vlastiti rok
  const ms = s.screen === 'dropDone' || s.screen === 'pickupDone' || s.screen === 'message' ? DONE_MS : IDLE_MS;
  idleTimer = setTimeout(() => go('home'), ms);
}

async function go(screen) {
  stopTimers();
  if (screen === 'home') {
    Object.assign(s, { size: null, durationId: null, pay: null, result: null, pin: '', pinError: null });
    loadConfig().then(() => s.screen === 'home' && render()).catch(() => {});
  }
  if (screen === 'size') await loadConfig().catch(() => {}); // svježa dostupnost
  if (screen === 'pin') Object.assign(s, { pin: '', pinError: null });
  s.screen = screen;
  render();
  resetIdle();
}

function back() {
  const prev = { size: 'home', duration: 'size', pin: 'home' }[s.screen] || 'home';
  go(prev);
}

function showMessage(message) {
  s.result = { message };
  go('message');
}

function updateCountdown() {
  const el = document.getElementById('countdown');
  if (!el || !s.pay) return;
  const left = Math.max(0, s.pay.expiresAt - Date.now());
  const m = Math.floor(left / 60000);
  const sec = Math.floor((left % 60000) / 1000);
  el.textContent = `${m}:${String(sec).padStart(2, '0')}`;
}

function startPayment(pay) {
  s.pay = pay;
  s.screen = 'pay';
  stopTimers();
  render();
  resetIdle();
  tickTimer = setInterval(updateCountdown, 1000);
  pollTimer = setInterval(async () => {
    try {
      const st = await api(`/api/payments/${pay.paymentId}`);
      if (st.status === 'paid') {
        s.result = st;
        go(pay.kind === 'overtime' ? 'pickupDone' : 'dropDone');
      } else if (st.status === 'expired' || st.status === 'cancelled') {
        showMessage(t().expired);
      }
    } catch {
      /* mrežna greška – pokušaj ponovno u sljedećem ciklusu */
    }
  }, 1500);
}

// ---------- Akcije -----------------------------------------------------------------
async function chooseDuration(durationId) {
  s.durationId = durationId;
  try {
    const r = await api('/api/bookings', { method: 'POST', body: { size: s.size, durationId, lang: s.lang } });
    startPayment({ ...r, kind: 'booking' });
  } catch (err) {
    if (err.code === 'sold_out') {
      await loadConfig();
      go('size');
    } else showMessage(t().error);
  }
}

async function submitPin() {
  return submitPickup({ pin: s.pin });
}

async function submitPickup(body) {
  try {
    const r = await api('/api/pickup', { method: 'POST', body });
    if (r.needsPayment) startPayment({ ...r, kind: 'overtime' });
    else {
      s.result = r;
      go('pickupDone');
    }
  } catch (err) {
    s.pin = '';
    s.pinError =
      { locked_out: t().lockedOut, invalid_pin: t().invalidPin, invalid_code: t().invalidCode }[err.code] || t().error;
    if (s.screen !== 'pin') {
      s.screen = 'pin';
      resetIdle();
    }
    render();
  }
}

async function cancelPay() {
  if (s.pay) await api(`/api/payments/${s.pay.paymentId}/cancel`, { method: 'POST' }).catch(() => {});
  go('home');
}

app.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  resetIdle();
  const d = b.dataset;
  if (d.lang) {
    s.lang = d.lang;
    render();
  } else if (d.go === 'back') back();
  else if (d.go) go(d.go);
  else if (d.size) {
    s.size = d.size;
    go('duration');
  } else if (d.duration) {
    b.disabled = true;
    chooseDuration(d.duration);
  } else if (d.digit && s.pin.length < 6) {
    s.pin += d.digit;
    s.pinError = null;
    render();
  } else if (d.action === 'del') {
    s.pin = s.pin.slice(0, -1);
    render();
  } else if (d.action === 'submit-pin') {
    b.disabled = true;
    submitPin();
  } else if (d.action === 'cancel-pay') cancelPay();
});

// ---------- Čitač QR kodova ---------------------------------------------------------
// USB/ugradbeni čitač radi kao tipkovnica: "otipka" sadržaj QR koda vrlo brzo i završi s Enter.
// Brzi niz znakova razlikujemo od ručnog tipkanja po razmaku između tipki.
const SCAN_GAP_MS = 60;
let scanBuf = '';
let lastKeyAt = 0;
document.addEventListener('keydown', (e) => {
  const at = performance.now();
  if (at - lastKeyAt > SCAN_GAP_MS) scanBuf = '';
  lastKeyAt = at;
  if (e.key === 'Enter') {
    const scanned = scanBuf;
    scanBuf = '';
    if (scanned.length >= 20 && s.screen !== 'pay') {
      e.preventDefault();
      clearTimeout(idleTimer);
      submitPickup({ code: scanned });
    }
    return;
  }
  if (e.key.length === 1) scanBuf += e.key;
});

// Zabrani kontekstni izbornik i zumiranje na kiosku.
document.addEventListener('contextmenu', (e) => e.preventDefault());

(async function init() {
  for (;;) {
    try {
      await loadConfig();
      break;
    } catch {
      app.innerHTML = '<p style="padding:40px">Povezivanje… / Connecting…</p>';
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  render();
})();
