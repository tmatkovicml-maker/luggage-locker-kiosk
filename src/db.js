// Jednostavna pohrana u JSON datoteku – dovoljno za prototip i jedan kiosk.
// Za produkciju s više lokacija zamijeniti s SQLite/PostgreSQL.
import fs from 'node:fs';
import path from 'node:path';

export function openDb(file, lockers) {
  let state;
  if (fs.existsSync(file)) {
    state = JSON.parse(fs.readFileSync(file, 'utf8'));
  } else {
    state = { lockers: {}, bookings: [], payments: [], receipts: [], events: [], seq: { receipt: 0 } };
  }
  // Uskladi ormariće s konfiguracijom (dodaj nove, zadrži stanje "izvan funkcije").
  for (const l of lockers) {
    state.lockers[l.id] = { ...l, outOfService: state.lockers[l.id]?.outOfService ?? false };
  }

  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
    fs.renameSync(tmp, file); // atomarna zamjena – nema polovično zapisane datoteke
  }

  function log(type, data = {}) {
    state.events.push({ at: Date.now(), type, ...data });
    if (state.events.length > 2000) state.events.splice(0, state.events.length - 2000);
  }

  save();
  return { state, save, log };
}
