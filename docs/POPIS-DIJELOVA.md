# Popis dijelova

Popis je podijeljen u dvije faze: **prvo mali testni komplet** (da se softver spoji sa stvarnim
bravama prije veće kupnje), **zatim cijeli sustav** za 20 ormarića.

> Cijene su **okvirne** (EUR, s PDV-om, stanje krajem 2026.) i služe za planiranje. Konačne cijene
> provjerite kroz ponude. Nazivi modela su primjeri – može i ekvivalent drugog proizvođača.

---

## Faza 1 – testni komplet (~170–340 €)

Cilj: iz softvera otvoriti 2–3 prave brave i čitati senzor vrata.

| # | Dio | Kol. | Što točno tražiti | Okvirno |
|---|---|---|---|---|
| 1 | Upravljačka ploča brava | 1 | RS485 ploča za 12V brave ormarića, 16 ili 24 kanala, **s dokumentacijom protokola** (npr. Kerong CU16 / CU24 ili ekvivalent) | 30 – 70 € |
| 2 | Elektronička brava za ormarić | 3 | 12V DC, **sa senzorom zatvorenosti vrata**, mehaničko otključavanje ključem u nuždi (npr. Kerong KR-S99N ili ekvivalent) | 10 – 25 €/kom |
| 3 | USB–RS485 adapter | 1 | S FTDI ili CH340 čipom, s priključnicama A/B/GND | 5 – 15 € |
| 4 | Napajanje 12V | 1 | 12V DC, min. 5A, kvalitetno (npr. Mean Well LRS-75-12) | 20 – 35 € |
| 5 | Kabeli i spojnice | – | Kabel 2×0,75 mm² za brave, upleteni par (npr. UTP) za RS485, WAGO spojnice, osigurač 5A | 10 – 20 € |
| 6 | USB čitač QR kodova | 1 | Ručni USB čitač 2D/QR kodova koji radi kao tipkovnica (HID), čita i s ekrana mobitela – za test je dovoljan najjeftiniji | 20 – 40 € |
| 7 | Računalo za test | 1 | Postojeći laptop je dovoljan, **ili** Raspberry Pi 5 (4 GB) + napajanje + microSD 64 GB | 0 – 110 € |

**Prije kupnje ploče od dobavljača tražite:**
- PDF s protokolom komunikacije (format naredbe za otvaranje i za čitanje stanja),
- da brave i ploča budu kompatibilni (isti proizvođač ili potvrđena kompatibilnost),
- kako se postavlja adresa ploče (ako ih kasnije bude više na istoj liniji).

---

## Faza 2 – cijeli sustav za 20 ormarića

### A) Kiosk (ekran za kupce)

| Dio | Kol. | Što točno tražiti | Okvirno |
|---|---|---|---|
| Mini PC | 1 | Intel N100 ili sličan, 8 GB RAM, 128+ GB SSD, Linux ili Windows, automatsko paljenje nakon nestanka struje („Power on after AC loss" u BIOS-u) | 150 – 250 € |
| Touch monitor | 1 | 21,5" kapacitivni, Full HD, **dovoljno svijetao za rad pri suncu ako je na vanjskim vratima** (min. 700–1000 cd/m² za vanjski rad) | 250 – 600 € |
| Kućište kioska | 1 | Metalno, protuprovalno, s ventilacijom; za vanjsku montažu IP54+ i nadstrešnica | 300 – 1.200 € |
| Ugradbeni čitač QR kodova | 1 | 2D/QR čitač za ugradnju u kiosk, **USB HID (radi kao tipkovnica)**, čita s ekrana mobitela, s osvjetljenjem; za vanjsku montažu IP54+ | 40 – 120 € |
| QR naljepnica / nosač | 1 | Rezervni statični QR s brojem za pomoć, ako ekran ne radi | 10 € |

Napomena: ako je kiosk **unutar** prostora, a vrata se otvaraju online rezervacijom, dovoljan je
obični touch monitor i kućište ne mora biti za vanjsku montažu.

### B) Ormarići i brave

| Dio | Kol. | Što točno tražiti | Okvirno |
|---|---|---|---|
| Metalni ormarići | 20 pretinaca | 6× S (~35×45×50 cm), 8× M (~45×60×50 cm), 4× L (~45×85×60 cm), 2× XL (~90×85×60 cm). Tražiti verziju **pripremljenu za elektroničke brave** (izrezi i provrti) | 2.500 – 6.000 € |
| Elektroničke brave | 20 (+2 rezerva) | Iste kao u testnom kompletu | 220 – 550 € |
| Upravljačka ploča | 1–2 | Jedna ploča od 24 ili 48 kanala, ili dvije od 16 (u `src/config.js` postaviti `LOCKS_PER_BOARD`) | 60 – 150 € |
| USB–RS485 adapter | 1 (+1 rezerva) | Kao u testu | 10 – 30 € |
| Napajanje 12V | 1 | 12V, 10A (otvara se jedna brava odjednom, ali ostavite rezervu) | 35 – 60 € |
| Kabeli, kanalice, uvodnice | – | Razvod do svake brave unutar ormarića | 50 – 120 € |

Ormariće je najjeftinije naručiti kod domaćeg proizvođača metalnog namještaja po mjeri
ili kupiti gotove „smart locker" korpuse bez elektronike.

### C) Ulazna vrata

| Dio | Kol. | Što točno tražiti | Okvirno |
|---|---|---|---|
| Električni prihvatnik ili elektromagnetska brava | 1 | 12V. Za protupožarne propise vrata se **iznutra uvijek moraju moći otvoriti** (kvaka ili tipkalo za izlaz) | 50 – 200 € |
| Relejni modul | 1 | 1 kanal, upravljan USB-om ili jednim slobodnim kanalom upravljačke ploče | 10 – 30 € |
| Tipkalo za izlaz | 1 | Unutarnje, „push to exit" | 10 – 25 € |
| Zatvarač vrata (hidraulični) | 1 | Da se vrata sama zatvore | 40 – 120 € |

Ulazna vrata otključavaju se automatski nakon plaćanja i kod preuzimanja (QR kod ili PIN).
Relej se spaja na jedan slobodan kanal upravljačke ploče brava (`DOOR_BOARD` / `DOOR_CHANNEL`,
zadano ploča 1, kanal 24).

### D) Napajanje, mreža i sigurnost

| Dio | Kol. | Što točno tražiti | Okvirno |
|---|---|---|---|
| UPS | 1 | 600–1000 VA, za mini PC, monitor, napajanje brava i router | 100 – 200 € |
| Internet | 1 | Fiksni internet + **4G router kao rezerva** (bez interneta nema plaćanja) | 80 – 150 € |
| IP kamere + snimač | 2–4 | Pregled ormarića i ulaza, s noćnim snimanjem | 200 – 600 € |
| Naljepnica video nadzora | 1 | Obavezna obavijest (GDPR) | 10 € |
| Detektor dima | 1 | Preporučeno | 20 – 40 € |

---

## Okvirni zbroj

| Stavka | Od | Do |
|---|---|---|
| Faza 1 – testni komplet | 170 € | 340 € |
| A) Kiosk | 750 € | 2.170 € |
| B) Ormarići i brave | 2.900 € | 6.900 € |
| C) Ulazna vrata | 110 € | 380 € |
| D) Napajanje, mreža, sigurnost | 410 € | 1.000 € |
| Montaža (električar, ugradnja) | 300 € | 1.000 € |
| **Ukupno** | **≈ 4.600 €** | **≈ 11.800 €** |

Najveća razlika u cijeni dolazi od ormarića (po mjeri ili gotovi) i od toga je li kiosk vani
(skuplji ekran i kućište) ili unutra.

**Mjesečni troškovi:** internet i 4G (~20–40 €), naknade za plaćanje karticom (približno 1,5–3 %
po transakciji, ovisno o pružatelju i vrsti kartice), servis za fiskalizaciju (ako se koristi,
~5–20 €), hosting ako server ne radi na samom kiosku (~5–15 €).

---

## Shema spajanja

```
              230V ──► UPS ──┬──► Mini PC ──USB──► USB–RS485 adapter
                             │       │                    │ A/B (upleteni par)
                             │       ├──HDMI/USB──► Touch monitor
                             │       └──USB───────► Čitač QR kodova
                             │                            ▼
                             ├──► Napajanje 12V ──► Upravljačka ploča brava
                             │      (osigurač)         │   │   │  ... (do 24/48 kanala)
                             │                         ▼   ▼   ▼        ▼ (kanal DOOR_CHANNEL)
                             │                       brava brava brava   relej ──► prihvatnik ulaznih vrata
                             │
                             ├──► 4G / internet router ──► Mini PC (LAN)
                             └──► Snimač kamera
```

Pravila:
- Čitač QR kodova postavite na **US raspored tipkovnice** (u postavkama čitača); softver ionako
  čita samo brojke iz koda, pa radi i ako raspored nije točan.
- Napajanje brava (12V) odvojeno je od napajanja računala; mase (GND) spojiti prema uputi ploče.
- RS485 vodiči A i B idu upletenim parom; na kraju duge linije otpornik 120 Ω ako to traži ploča.
- Svaka brava mora imati **mehaničko otključavanje ključem** za slučaj kvara ili nestanka struje.

---

## Redoslijed nabave

1. Kupiti **testni komplet** (Faza 1) i dokumentaciju protokola ploče.
2. Dovršiti `src/locks/serial-board.js` prema dokumentaciji i testirati otvaranje i senzor vrata.
3. Istovremeno zatražiti 2–3 ponude za ormariće (dimenzije gore, priprema za brave).
4. Otvoriti račun kod pružatelja plaćanja i riješiti fiskalizaciju.
5. Tek nakon uspješnog testa naručiti sve brave, ploče, kiosk i ormariće.
