// What the router says about its USB disks and shares, for the tests of the USB sharing page.
import type { AbsentDisk, DiskPart, FormatStatus, SavedShare, UsbDisk, UsbStatus } from '@/features/usb-share/schema';

export const part: DiskPart = {
  name: 'sda1',
  bytes: 1000e9,
  mount: '/mnt/usb-3f2a',
  folder: '/mnt/usb-3f2a',
  used: 388e9,
  total: 985e9,
  free: 597e9,
  fstype: 'ext4',
  label: 'DATA',
  uuid: '3f2a91c0-5b1e-4c77-9a0d-2e6f8b41d3aa',
  healthy: true,
  ready: 'ready',
};
/** The part of a disk that is not mounted. */
export const off = { ...part, mount: '', used: 0, total: 0, free: 0 };
export const disk: UsbDisk = {
  name: 'sda',
  id: '125000000 A1B2',
  model: 'Samsung T7',
  ssd: true,
  port: 1,
  serial: 'A1B2',
  label: '',
  bytes: 64_000_000_000,
  blank: false,
  broken: false,
  part: 'sda1',
  ejected: false,
  shares: ['mf_1', 'mf_2'],
  parts: [part],
};
export const absent: AbsentDisk = {
  key: '8c41d7e2',
  model: 'WD Elements',
  bytes: 4000e9,
  serial: '91C0',
  ssd: false,
  folder: '/mnt/usb-8c41',
  shares: ['mf_3'],
};

export const share = (section: string, name: string, path: string, more: Partial<SavedShare> = {}): SavedShare => ({
  section,
  name,
  path,
  type: 'shared',
  access: 'accounts',
  people: [{ name: 'anna', write: true }],
  guestWrite: false,
  show: true,
  paused: 0,
  missing: false,
  ...more,
});

/** A format of the disk above, that makes the file system now. */
export const formatting = (more: Partial<FormatStatus> = {}): FormatStatus => ({
  state: 'running',
  dev: 'sda',
  steps: ['check', 'stop', 'unmount', 'part', 'format', 'mount'],
  at: 4,
  seconds: 65,
  error: '',
  disk: { model: 'Samsung T7', bytes: disk.bytes, serial: 'A1B2', ssd: true },
  ...more,
});

export const status = (more: Partial<UsbStatus>): UsbStatus => ({
  host: 'MilkFlint4',
  disks: [disk],
  absent: [],
  shares: [],
  accounts: [{ name: 'anna' }],
  format: { state: 'idle', dev: '', steps: [], at: 0, seconds: 0, error: '' },
  ...more,
});
