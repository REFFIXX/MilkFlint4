import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  conditionOf,
  diskName,
  diskNote,
  diskState,
  diskStateLabel,
  diskSummary,
  accountError,
  folderNameOk,
  formatError,
  formatRefusal,
  freeText,
  gb,
  joinSharePath,
  sambaValues,
  shareError,
  shareLine,
  spaceOf,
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
  assert.match(shareError({ name: 'photos', path: '/mnt/', readOnly: true, guest: false }) ?? '', /covers every disk/);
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
    force_root: '1',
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
      force_root: '1',
      users: 'anna',
      write_list: 'anna',
      timemachine: '1',
    },
  );
});

test('the size of a disk is in GB or TB of 1000, as on its box', () => {
  assert.equal(gb(388e9), '388 GB');
  assert.equal(gb(1_000_204_886_016), '1.0 TB');
  assert.equal(gb(4e12), '4.0 TB');
});

test('the free space is never more than there is', () => {
  assert.equal(freeText(5e8), 'Less than 1 GB');
  assert.equal(freeText(9.99e9), '9.9 GB');
  assert.equal(freeText(597e9), '597 GB');
  assert.equal(freeText(999.9e9), '999 GB');
  assert.equal(freeText(2.55e12), '2.5 TB');
  assert.equal(freeText(12.7e12), '12 TB');
});

test('a disk is empty, ready, unknown, ejected or absent', () => {
  const disk = { blank: false, part: 'sda1', ejected: false };
  assert.equal(conditionOf(disk), 'ready');
  assert.equal(conditionOf({ ...disk, part: '' }), 'unknown');
  assert.equal(conditionOf({ ...disk, part: '', blank: true }), 'blank');
  assert.equal(conditionOf({ ...disk, ejected: true }), 'ejected');
  assert.equal(conditionOf({ key: '3f2a91c0' }), 'absent');
});

test('a disk with no model is a USB disk', () => {
  assert.equal(diskName({ model: 'Samsung T7' }), 'Samsung T7');
  assert.equal(diskName({ model: '' }), 'USB disk');
});

test('the line of a share says what it is and who can open it', () => {
  const share = { path: '/mnt/usb-3f2a/Family', guest: false, users: ['anna', 'ben'], kind: 'share' as const };
  const line = (more: Partial<Parameters<typeof shareLine>[0]>): string =>
    shareLine({ ...share, ...more }, 'Samsung T7', '/mnt/usb-3f2a');
  assert.equal(line({}), 'Shared folder · anna, ben');
  assert.equal(line({ kind: 'timemachine', users: ['backup'] }), 'Time Machine · backup');
  assert.equal(line({ path: '/mnt/usb-3f2a/' }), 'All of Samsung T7 · anna, ben');
  assert.equal(line({ guest: true }), 'Shared folder · anna, ben');
  assert.equal(line({ guest: true, users: [] }), 'Shared folder · guests only');
  assert.equal(line({ users: [] }), 'Shared folder · People with accounts');
});

test('the space bar warns when the disk is almost full, but not if only backups fill it', () => {
  const part = (free: number): { bytes: number; free: number } => ({ bytes: 1000e9, free });
  assert.deepEqual(spaceOf(part(597e9), ['share']), { percent: 40.3, warning: '', note: '' });
  assert.deepEqual(spaceOf(part(40e9), ['share']), {
    percent: 96,
    warning: 'Almost full',
    note: 'Delete files, or use another disk for new files.',
  });
  assert.equal(spaceOf(part(40e9), ['share', 'timemachine']).note, 'Backups and files share this disk.');
  assert.deepEqual(spaceOf(part(5e8), ['share']), {
    percent: 100,
    warning: 'Full',
    note: 'Devices cannot save more files.',
  });
  assert.deepEqual(spaceOf(part(5e8), ['timemachine']), {
    percent: 100,
    warning: '',
    note: 'This is normal. Time Machine deletes its oldest backups when it needs space.',
  });
});
