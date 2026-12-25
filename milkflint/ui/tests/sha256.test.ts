import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { sha256 } from '../src/lib/sha256.ts';

test('sha256 is the same as node’s, at every length around the padding', () => {
  for (const length of [0, 1, 3, 32, 51, 55, 56, 57, 63, 64, 65, 119, 120, 128, 279, 535, 5000]) {
    const data = Uint8Array.from({ length }, (_, i) => (i * 131 + length) & 0xff);
    assert.equal(Buffer.from(sha256(data)).toString('hex'), createHash('sha256').update(data).digest('hex'), String(length));
  }
});
