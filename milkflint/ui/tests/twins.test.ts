// Two radios on one band have names of their own, in warnings too, and security follows what the
// router's Wi-Fi program can do.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { impactLines, radioLabel } from '@/features/wifi/model';
import { securityOptionsFor } from '@/features/wifi/security';
import { twinOf } from '@/lib/twins';

test('a tri-band router: 2.4 GHz, 5 GHz (1) and 5 GHz (2)', () => {
  const radios = [
    { name: 'radio0', band: '2g' },
    { name: 'radio1', band: '5g' },
    { name: 'radio2', band: '5g' },
  ];
  assert.deepEqual(
    radios.map((r) => radioLabel({ band: r.band, twin: twinOf(radios, r.name) })),
    ['2.4 GHz', '5 GHz (1)', '5 GHz (2)'],
  );
  assert.equal(twinOf(radios, 'none'), undefined);
  const lines = impactLines([{ band: '5g', twin: 2, kind: 'restart', changed: [], radarS: 0 }]);
  assert.match(lines.join(), /5 GHz \(2\)/);
});

test('no WPA3 is offered where the Wi-Fi program has none', () => {
  const values = (band: string, wpad?: Record<string, boolean>): string[] => securityOptionsFor(band, wpad).map((o) => o.value);
  assert.deepEqual(values('5g', { sae: false, owe: false }), ['psk2', 'psk-mixed', 'none']);
  assert.deepEqual(values('5g', { sae: true }), values('5g'));
  assert.deepEqual(values('6g', { sae: true, owe: false }), ['sae']);
});
