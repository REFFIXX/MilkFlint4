import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sensorLabel } from '@/features/dashboard/sensors';

const none = { wan: undefined };

test('the three radios of a Flint 4 are one phy, and each sensor has its own band', () => {
  const radios = ['2.4 GHz', '5 GHz', '6 GHz'].map((band) => ({ phy: 'phy0', band }));
  const labels = (on: typeof radios): string[] =>
    [0, 1, 2].map((n) =>
      sensorLabel({ name: `mt7996_phy0.${String(n)}`, celsius: 60, wiphy: 'phy0' }, { ...none, radios: on } as never),
    );
  assert.deepEqual(labels(radios), ['Wi-Fi 2.4 GHz', 'Wi-Fi 5 GHz', 'Wi-Fi 6 GHz']);
  // with the other radios off, or all of them
  assert.deepEqual(labels(radios.slice(0, 1)), ['Wi-Fi 2.4 GHz', 'Wi-Fi 5 GHz', 'Wi-Fi 6 GHz']);
  assert.deepEqual(labels([]), ['Wi-Fi 2.4 GHz', 'Wi-Fi 5 GHz', 'Wi-Fi 6 GHz']);
});

test('a router with a phy for each radio names them by the phy', () => {
  const radios = [
    { phy: 'phy0', band: '2.4 GHz' },
    { phy: 'phy1', band: '5 GHz' },
  ];
  const label = (phy: string): string =>
    sensorLabel({ name: `mt7915_${phy}`, celsius: 50, wiphy: phy }, { ...none, radios } as never);
  assert.equal(label('phy0'), 'Wi-Fi 2.4 GHz');
  assert.equal(label('phy1'), 'Wi-Fi 5 GHz');
  assert.equal(label('phy9'), 'Wi-Fi (phy9)');
});
