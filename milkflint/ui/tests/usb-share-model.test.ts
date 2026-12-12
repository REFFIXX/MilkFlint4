import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sambaValues, shareError } from '@/features/usb-share/model';

test('a USB share must stay under /mnt with a plain name', () => {
  assert.equal(shareError({ name: 'photos', path: '/mnt/sda1', readOnly: true, guest: false }), undefined);
  assert.equal(shareError({ name: 'my photos', path: '/mnt/sda1', readOnly: true, guest: false }) !== undefined, true);
  assert.equal(shareError({ name: 'photos', path: '/srv/adguardhome', readOnly: true, guest: false }) !== undefined, true);
  assert.equal(shareError({ name: 'photos', path: '/mnt/../etc', readOnly: true, guest: false }) !== undefined, true);
});

test('samba options follow read-only and guest', () => {
  assert.deepEqual(sambaValues({ name: 'photos', path: '/mnt/sda1', readOnly: false, guest: true }), {
    name: 'photos',
    path: '/mnt/sda1',
    read_only: 'no',
    guest_ok: 'yes',
    create_mask: '0664',
    dir_mask: '0775',
  });
});
