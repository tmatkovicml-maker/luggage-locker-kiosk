// Upravljački program za stvarnu RS485 upravljačku ploču brava – PREDLOŽAK.
//
// Ploče za elektroničke brave ormarića (npr. one koje proizvođači brava isporučuju
// u kompletu) primaju kratke binarne naredbe preko RS485 (USB–RS485 adapter):
//   - "otvori bravu N na ploči B"
//   - "pročitaj stanje svih brava/senzora vrata"
// Točan format okvira (zaglavlje, adresa ploče, broj kanala, kontrolni zbroj)
// razlikuje se od proizvođača do proizvođača i MORA se uzeti iz dokumentacije
// ploče koju kupite. Zato ovdje namjerno nije izmišljen protokol.
//
// Za implementaciju:
//   1. npm install serialport
//   2. U buildOpenFrame()/buildStatusFrame() upisati okvire iz dokumentacije.
//   3. Testirati s jednom pločom i 2–3 brave prije spajanja svih ormarića.
//
// Sučelje koje server očekuje: { name, open(locker): Promise<boolean>, doorState(id): 'open'|'closed' }

export async function createSerialLockDriver({ path, baudRate = 9600, onChange = () => {} }) {
  let SerialPort;
  try {
    ({ SerialPort } = await import('serialport'));
  } catch {
    throw new Error('Za LOCK_DRIVER=serial instalirajte paket: npm install serialport');
  }

  const port = new SerialPort({ path, baudRate });
  const doors = new Map();

  function buildOpenFrame(/* board, channel */) {
    throw new Error('TODO: upisati okvir za otvaranje iz dokumentacije upravljačke ploče');
  }

  return {
    name: 'serial',
    async open(locker) {
      const frame = buildOpenFrame(locker.board, locker.channel);
      await new Promise((resolve, reject) => port.write(frame, (err) => (err ? reject(err) : resolve())));
      doors.set(locker.id, 'open');
      onChange(locker.id, 'open');
      return true;
    },
    doorState(lockerId) {
      return doors.get(lockerId) || 'closed';
    },
  };
}
