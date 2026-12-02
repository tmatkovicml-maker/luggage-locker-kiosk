# Kiosk za pohranu prtljage – prototip

Samoposlužni kiosk za ormariće za prtljagu: kupac na ekranu odabere veličinu i trajanje,
**plati mobitelom skeniranjem QR koda** (Apple Pay, Google Pay, kartica), ormarić se otvori i
kupac na mobitelu dobije **QR kod i 6-znamenkasti PIN**. Za preuzimanje **skenira QR kod** na
čitaču kioska ili upiše PIN – otključaju se ulazna vrata i njegov ormarić. Ako je prekoračio
vrijeme, kiosk prvo naplati doplatu.

> **Status: prototip.** Plaćanje, brave i fiskalizacija su **simulirani** dok se ne spoje
> stvarni servisi i hardver (vidi „Što treba za produkciju").

![Odabir veličine](docs/screenshots/2-velicina.png)

| Plaćanje QR kodom | Mobitel kupca: QR i PIN | Ormarić otvoren |
|---|---|---|
| ![](docs/screenshots/4-qr-placanje.png) | ![](docs/screenshots/12-mobitel-qr-ulaznica.png) | ![](docs/screenshots/7-kiosk-otvoren.png) |

Preuzimanje – skeniranje QR koda ili upis PIN-a:
![Preuzimanje](docs/screenshots/13-kiosk-skeniraj-ili-pin.png)

Administracija (stanje ormarića uživo, ručno otvaranje, prihod):
![Admin](docs/screenshots/9-admin.png)

## Pokretanje

Potreban je Node.js 20+.

```bash
npm install
npm start
```

- Kiosk: http://localhost:3000/kiosk/
- Administracija: http://localhost:3000/admin/ (zadano `admin` / `admin`)

Da bi QR kod radio s pravim mobitelom, postavite adresu računala u lokalnoj mreži:

```bash
PUBLIC_URL=http://192.168.1.50:3000 npm start
```

U testnom načinu stranica na mobitelu ima gumb **Plati** koji simulira uspješnu uplatu.

Testovi: `npm test`

## Postavke (varijable okruženja)

| Varijabla | Značenje | Zadano |
|---|---|---|
| `PORT` | Port servera | `3000` |
| `PUBLIC_URL` | Adresa dostupna s mobitela kupca (QR vodi ovdje) | `http://localhost:PORT` |
| `BUSINESS_NAME` | Naziv prikazan na kiosku | `Luggage Lockers` |
| `HELP_PHONE` | Broj za pomoć | — |
| `ADMIN_USER` / `ADMIN_PASSWORD` | Prijava u administraciju | `admin` / `admin` |
| `PAYMENT_PROVIDER` | `mock` ili `stripe` | `mock` |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Ključevi za Stripe | — |
| `LOCK_DRIVER` | `mock` ili `serial` | `mock` |
| `SERIAL_PATH` | USB–RS485 adapter | `/dev/ttyUSB0` |
| `LOCKS_PER_BOARD` | Broj brava po upravljačkoj ploči | `24` |
| `ENTRANCE_DOOR` | Otključavanje ulaznih vrata (`1` uključeno, `0` isključeno) | `1` |
| `DOOR_BOARD` / `DOOR_CHANNEL` | Ploča i kanal releja ulaznih vrata | `1` / `24` |
| `PAYMENT_HOLD_MINUTES` | Koliko dugo je ormarić rezerviran tijekom plaćanja | `10` |
| `GRACE_MINUTES` | Tolerancija prije naplate prekoračenja | `15` |
| `DATA_FILE` | Datoteka s podacima | `data/db.json` |

Veličine ormarića, cijene, trajanja i raspored (koji broj je koje veličine) mijenjaju se u
[`src/config.js`](src/config.js).

**Zadane cijene** (do 4 sata / po danu): Mali 4 € / 7 €, Srednji 6 € / 10 €, Veliki 8 € / 14 €,
Obiteljski 10 € / 18 €. Prekoračenje se naplaćuje kao razlika do cijene stvarno korištenog vremena.

## Kako radi

```
Kupac          Kiosk (ekran)                 Server                     Mobitel kupca
  │ odabir veličine+trajanja ──► POST /api/bookings ─► rezervira ormarić (10 min)
  │                 ◄── QR kod (https://.../pay/<id>)
  │ skenira QR ───────────────────────────────────────────────────────► stranica za plaćanje
  │                                              ◄── potvrda (Stripe webhook / test gumb)
  │                                              ─► račun, PIN, OTVORI BRAVU
  │ kiosk prikazuje broj ormarića i PIN ◄── (provjera svake 1,5 s)   ◄── PIN i na mobitelu
  │
  │ preuzimanje: skenira QR / upiše PIN ─► POST /api/pickup ─► prekoračenje? ─► da: QR za doplatu
  │                                                                       └► ne: OTKLJUČAJ ULAZ + OTVORI BRAVU
```

**QR kod za preuzimanje** sadrži poveznicu `PUBLIC_URL/b/<20 znamenki>`. Otvorena na mobitelu
prikazuje ulaznicu (QR + PIN + vrijeme do kada vrijedi). Na kiosku ga čita USB/ugradbeni čitač
koji radi kao tipkovnica; kiosk prepoznaje brzi niz znakova koji završava s Enter i iz njega
uzima samo 20-znamenkasti kod (zato raspored tipkovnice ne smeta). Kod vrijedi samo za aktivnu
rezervaciju i prestaje vrijediti nakon preuzimanja.

**Ulazna vrata** se otključavaju nakon plaćanja i kod preuzimanja; administrator ih može otključati
ručno. Pretpostavka: kiosk je na ulazu (vani ili u predprostoru).

Zaštite: neplaćene rezervacije istječu i oslobađaju ormarić, 5 pogrešnih PIN-ova blokira unos
na 2 minute, ponovljena potvrda plaćanja ne izdaje dvostruki račun, uplata stigla nakon isteka
označava se za povrat novca ako je ormarić u međuvremenu zauzet.

## Struktura

```
src/
  config.js          veličine, cijene, raspored ormarića, postavke
  service.js         poslovna logika (rezervacije, plaćanja, PIN, doplata, admin)
  server.js          HTTP API i statičke stranice
  pay-page.js        stranica za plaćanje na mobitelu (HR/EN/DE/IT)
  pricing.js         izračun cijena i doplate
  payments/          mock.js (test) i stripe.js (Stripe Checkout + provjera webhooka)
  locks/             mock.js (simulacija) i serial-board.js (predložak za RS485 ploču)
  fiscal/            simulacija fiskalizacije
public/kiosk/        ekran kioska (HR/EN/DE/IT, uspravni i položeni zaslon, tamni način)
public/admin/        administracija
test/                automatski testovi
```

## Što treba za produkciju

Popis hardvera, okvirne cijene i shema spajanja: [docs/POPIS-DIJELOVA.md](docs/POPIS-DIJELOVA.md).

1. **Plaćanje** – otvoriti Stripe račun (ili drugog pružatelja), postaviti `PAYMENT_PROVIDER=stripe`,
   ključeve i webhook na `https://<domena>/api/webhooks/stripe` (događaj `checkout.session.completed`).
   Server mora biti dostupan s interneta preko HTTPS-a.
2. **Fiskalizacija** – obavezna u Hrvatskoj. Zamijeniti `src/fiscal/index.js` stvarnom integracijom
   (FINA certifikat + servis Porezne uprave ili API servisa za fiskalizaciju). Na račun treba dodati
   OIB, oznaku poslovnog prostora i naplatnog uređaja.
3. **Brave** – kupiti upravljačku ploču brava i brave, upisati format naredbi iz dokumentacije ploče
   u `src/locks/serial-board.js`, `npm install serialport`, `LOCK_DRIVER=serial`.
4. **Kiosk računalo** – Chromium u kiosk načinu: `chromium --kiosk --noerrdialogs http://localhost:3000/kiosk/`,
   automatsko pokretanje servera (systemd) i UPS.
5. **Sigurnost** – jaka `ADMIN_PASSWORD`, HTTPS, mehanički ključ za svaki ormarić, redovite kopije `data/`.
6. **Pravno** – uvjeti korištenja (zabranjene stvari, odgovornost, najdulje trajanje pohrane),
   obavijest o video nadzoru (GDPR).
