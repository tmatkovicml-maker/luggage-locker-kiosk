// Simulirane brave: "otvaranje" postavlja vrata u stanje otvoreno, a nakon
// nekoliko sekundi ih "kupac zatvori". Admin panel prikazuje stanje uživo.
export function createMockLockDriver({ autoCloseMs = 8000, onChange = () => {} } = {}) {
  const doors = new Map(); // lockerId -> 'open' | 'closed'
  const timers = new Map();

  return {
    name: 'mock',
    async open(locker) {
      doors.set(locker.id, 'open');
      onChange(locker.id, 'open');
      clearTimeout(timers.get(locker.id));
      timers.set(
        locker.id,
        setTimeout(() => {
          doors.set(locker.id, 'closed');
          onChange(locker.id, 'closed');
        }, autoCloseMs).unref(),
      );
      return true;
    },
    doorState(lockerId) {
      return doors.get(lockerId) || 'closed';
    },
  };
}
