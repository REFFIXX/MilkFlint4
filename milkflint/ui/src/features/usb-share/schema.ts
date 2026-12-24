// What the router answers about the USB disks and their shares.
import { z } from 'zod';

const shareSchema = z.object({
  section: z.string().optional(),
  name: z.string(),
  path: z.string(),
  readOnly: z.boolean(),
  guest: z.boolean(),
  users: z.array(z.string()).optional(),
  kind: z.enum(['share', 'timemachine']).optional(),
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
  /** The part that the page shows. Empty if the router can open none. */
  part: z.string(),
  ejected: z.boolean().default(false),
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

export const formatStatusSchema = z.object({
  state: z.string(),
  message: z.string(),
  mount: z.string(),
});

export const statusSchema = z.object({
  host: z.string(),
  enabled: z.boolean(),
  dlna: z.boolean(),
  folders: z.boolean(),
  disks: z.array(diskSchema),
  absent: z.array(absentSchema),
  shares: z.array(shareSchema),
  accounts: z.array(z.object({ name: z.string() })).optional(),
  dlna_path: z.string().optional(),
  format: formatStatusSchema.optional(),
});

export type UsbStatus = z.output<typeof statusSchema>;
export type SavedShare = z.output<typeof shareSchema>;
export type DiskPart = z.output<typeof partSchema>;
export type UsbDisk = z.output<typeof diskSchema>;
export type AbsentDisk = z.output<typeof absentSchema>;
