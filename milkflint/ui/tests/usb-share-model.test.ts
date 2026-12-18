import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dlnaDirs, sambaValues, shareError } from '@/features/usb-share/model';

test('a USB share must stay under /mnt with a plain name', () => {
  assert.equal(shareError({ name: 'photos', path: '/mnt/sda1', readOnly: true, guest: false }), undefined);
  assert.equal(shareError({ name: 'my photos', path: '/mnt/sda1', readOnly: true, guest: false }) !== undefined, true);
  assert.equal(shareError({ name: 'photos', path: '/srv/adguardhome', readOnly: true, guest: false }) !== undefined, true);
  assert.equal(shareError({ name: 'photos', path: '/mnt/../etc', readOnly: true, guest: false }) !== undefined, true);
});

test('DLNA uses share folders under /mnt, else mounts, and skips paths that leave the disk', () => {
  assert.deepEqual(
    dlnaDirs([{ path: '/mnt/sda1' }, { path: '/mnt/sda1' }, { path: '/etc' }, { path: "/mnt/bad'path" }], ['/mnt/sdb1']),
    ['/mnt/sda1'],
  );
  assert.deepEqual(dlnaDirs([{ path: '/tmp' }], ['/mnt/sdb1', '/mnt/../etc', '/mnt/sdb1']), ['/mnt/sdb1']);
  assert.deepEqual(dlnaDirs([], []), []);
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
