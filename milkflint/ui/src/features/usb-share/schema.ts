// What the router answers about the USB disks and their shares.
import { z } from 'zod';

const shareSchema = z.object({
  section: z.string().optional(),
  name: z.string(),
  path: z.string(),
  type: z.enum(['shared', 'media', 'tm']),
  access: z.enum(['accounts', 'both', 'guests']),
  people: z.array(z.object({ name: z.string(), write: z.boolean() })),
  guestWrite: z.boolean(),
  /** In the network list of other devices. */
  show: z.boolean(),
  /** Seconds since 1970. 0 is a share that is on, 1 is a pause with no known time. */
  paused: z.number(),
  /** The disk is there, but the folder is not. */
  missing: z.boolean(),
});

const partSchema = z.object({
  name: z.string(),
  bytes: z.number(),
  mount: z.string(),
  /** Its folder, also if it is not mounted. */
  folder: z.string(),
  /** used, total and free are 0 if it is not mounted. */
  used: z.number(),
  total: z.number(),
  free: z.number(),
  fstype: z.string().optional(),
  label: z.string().optional(),
  uuid: z.string(),
  /** Its file system counts errors, and found none. */
  healthy: z.boolean(),
  ready: z.string().optional(),
});

const diskSchema = z.object({
  name: z.string(),
  id: z.string(),
  model: z.string(),
  ssd: z.boolean(),
  /** 0 if the port is not known. */
  port: z.number(),
  serial: z.string(),
  label: z.string(),
  bytes: z.number(),
  blank: z.boolean().optional(),
  /** The last format of this disk did not finish. */
  broken: z.boolean(),
  /** The part that the page shows. Empty if the router can open none. */
  part: z.string(),
  ejected: z.boolean(),
  /** The sections of its shares, also if the disk is not mounted. */
  shares: z.array(z.string()),
  parts: z.array(partSchema),
});

/** A disk that the router remembers and that is not connected now. */
const absentSchema = z.object({
  key: z.string(),
  model: z.string(),
  bytes: z.number(),
  /** Only the last 4 characters. */
  serial: z.string(),
  ssd: z.boolean(),
  folder: z.string(),
  shares: z.array(z.string()),
});

/** The last format. */
export const formatStatusSchema = z.object({
  state: z.enum(['idle', 'running', 'complete', 'error']),
  /** The name of the disk, such as sda. */
  dev: z.string(),
  /** Only the steps that this disk needs. */
  steps: z.array(z.enum(['check', 'stop', 'unmount', 'part', 'format', 'mount'])),
  /** The step that runs now, or where it stopped. */
  at: z.number(),
  seconds: z.number(),
  /**
   * check: nothing was erased. busy: also not, because something still used the disk. pulled: the
   * files are gone. mount: only the last step failed.
   */
  error: z.enum(['', 'check', 'busy', 'pulled', 'mount']),
  /** Its disk, also if somebody unplugged it. */
  disk: z
    .object({
      model: z.string(),
      bytes: z.number(),
      /** Only the last 4 characters. */
      serial: z.string(),
      ssd: z.boolean(),
    })
    .nullish(),
});

/** The folders of a disk, or of one folder on it. All paths are relative to the disk. */
export const folderListSchema = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
  mode: z.enum(['empty', 'tree', 'levels']).default('empty'),
  folders: z.array(z.string()).default([]),
  more: z.boolean().default(false),
  /** Some folders are left out, because Samba cannot use their names. */
  skipped: z.boolean().default(false),
});

/** The answer of a method that changes a share or an account. */
export const changeSchema = z.object({ ok: z.boolean(), section: z.string().optional(), error: z.string().optional() });

export const statusSchema = z.object({
  host: z.string(),
  disks: z.array(diskSchema),
  absent: z.array(absentSchema),
  shares: z.array(shareSchema),
  accounts: z.array(z.object({ name: z.string() })).optional(),
  format: formatStatusSchema.optional(),
});

export type UsbStatus = z.output<typeof statusSchema>;
export type SavedShare = z.output<typeof shareSchema>;
export type DiskPart = z.output<typeof partSchema>;
export type UsbDisk = z.output<typeof diskSchema>;
export type FormatStatus = z.output<typeof formatStatusSchema>;
export type AbsentDisk = z.output<typeof absentSchema>;
