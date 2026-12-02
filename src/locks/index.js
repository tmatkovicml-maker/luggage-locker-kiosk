import { createMockLockDriver } from './mock.js';
import { createSerialLockDriver } from './serial-board.js';

export async function createLockDriver(config, onChange) {
  switch (config.lockDriver) {
    case 'serial':
      return createSerialLockDriver({ path: config.serialPath, onChange });
    case 'mock':
      return createMockLockDriver({ onChange });
    default:
      throw new Error(`Nepoznat LOCK_DRIVER: ${config.lockDriver}`);
  }
}
