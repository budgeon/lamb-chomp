/**
 * Jest stand-in for `../device` (enable with `jest.mock('../device')`, the path
 * seen from the test). It records every pulse with its time.
 *
 * Reach the probe through the mocked module, not by importing this file directly
 * (a direct import is a separate module instance):
 *   const { deviceProbe } = jest.requireMock<typeof import('../__mocks__/device')>('../device');
 */
import type { PulseKind } from '../../play/haptics';
import type { HapticDevice } from '../player';

interface DeviceProbe {
  /** Every pulse so far, oldest first. `at` is `performance.now()`, which Jest's fake timers also fake. */
  pulses: { kind: PulseKind; at: number }[];
  /** Forget the pulses. */
  reset: () => void;
}

export const deviceProbe: DeviceProbe = {
  pulses: [],
  reset: () => {
    deviceProbe.pulses = [];
  },
};

export const device: HapticDevice = {
  pulse: (kind) => void deviceProbe.pulses.push({ kind, at: performance.now() }),
};
