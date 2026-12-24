import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  diskNote,
  diskState,
  diskStateLabel,
  diskSummary,
  dlnaDirs,
  accountError,
  folderNameOk,
  formatError,
  formatRefusal,
  joinSharePath,
  sambaValues,
  shareError,
} from '@/features/usb-share/model';

test('disk state: empty, readable, or a format the router cannot open', () => {
  assert.equal(diskState(undefined, true), 'blank');
  assert.equal(diskState({ fstype: 'ext4', ready: 'ready' }), 'ready');
  assert.equal(diskState({ fstype: '' }), 'unreadable');
  assert.equal(diskStateLabel('blank'), 'Empty — format it before you use it');
});

test('a disk is only called empty when the router found nothing on it', () => {
  assert.equal(diskNote({ blank: true, parts: [] }), 'Empty — format it before you use it');
  assert.match(diskNote({ blank: false, parts: [] }), /^Not empty/);
  assert.equal(diskNote({ blank: false, parts: [{}] }), '');
});

test('format needs a USB disk name typed back, and ext4 or exFAT', () => {
  assert.equal(formatError('sda', 'ext4', 'sda'), undefined);
  assert.equal(formatError('sda1', 'ext4', 'sda1') !== undefined, true);
  assert.equal(formatError('sda', 'ntfs', 'sda') !== undefined, true);
  assert.equal(formatError('sda', 'ext4', 'yes') !== undefined, true);
});

test('the format dialog names the disk by size, label and serial number', () => {
  const disk = { name: 'sda', bytes: 64 * 1024 ** 3, serial: 'A1B2', label: '', parts: [{ label: 'PHOTOS' }, { label: '' }] };
  assert.equal(diskSummary(disk), 'sda · 64 GB · PHOTOS · serial number A1B2');
  assert.equal(diskSummary({ ...disk, serial: '', label: 'STICK', parts: [] }), 'sda · 64 GB · STICK');
});

test('a refused format says when another disk took the name', () => {
  assert.match(formatRefusal('sda', 'changed'), /Nothing was erased.*Look at the list of disks again/);
  assert.equal(formatRefusal('sda', 'busy'), 'Could not format sda.');
});

test('folder names stay on the disk, and join onto the mount point', () => {
  assert.equal(folderNameOk('Photos'), true);
  assert.equal(folderNameOk('..'), false);
  assert.equal(folderNameOk('a/b'), false);
  assert.equal(joinSharePath('/mnt/sda1', ''), '/mnt/sda1');
  assert.equal(joinSharePath('/mnt/sda1', 'Photos'), '/mnt/sda1/Photos');
});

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

test('share accounts need a safe name and a password of 8 characters', () => {
  assert.equal(accountError('anna', 'long-enough'), undefined);
  assert.equal(accountError('root', 'long-enough') !== undefined, true);
  assert.equal(accountError('anna', 'short') !== undefined, true);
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

test('Time Machine shares are writeable, need an account, and set the Samba flag', () => {
  assert.equal(
    shareError({ name: 'backup', path: '/mnt/sda1', readOnly: false, guest: false, kind: 'timemachine', users: [] }) !==
      undefined,
    true,
  );
  assert.deepEqual(
    sambaValues({
      name: 'backup',
      path: '/mnt/sda1',
      readOnly: true,
      guest: true,
      kind: 'timemachine',
      users: ['anna'],
    }),
    {
      name: 'backup',
      path: '/mnt/sda1',
      read_only: 'no',
      guest_ok: 'no',
      create_mask: '0664',
      dir_mask: '0775',
      users: 'anna',
      write_list: 'anna',
      timemachine: '1',
    },
  );
});
