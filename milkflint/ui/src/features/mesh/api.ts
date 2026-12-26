import { z } from 'zod';
import { call, exec } from '@/lib/ubus';

const peerSchema = z.object({
  id: z.string().optional(),
  hostname: z.string().nullable().optional(),
  mac: z.string().nullable().optional(),
  signal: z.number().nullable().optional(),
  metric: z.number().nullable().optional(),
  hops: z.number().nullable().optional(),
});

const statusSchema = z.object({
  installed: z.boolean().optional(),
  running: z.boolean().optional(),
  local: z
    .object({
      portalDetect: z.string().nullable().optional(),
      autoConfig: z.string().nullable().optional(),
      portalType: z.string().nullable().optional(),
      hostname: z.string().nullable().optional(),
      meshId: z.string().nullable().optional(),
    })
    .optional(),
  peers: z.array(peerSchema).optional(),
  error: z.string().optional(),
});
export type MeshStatus = z.output<typeof statusSchema>;
export type MeshPeer = z.output<typeof peerSchema>;

export function getMeshStatus(): Promise<MeshStatus> {
  return call('milkflint.mesh', 'status', {}, statusSchema).catch(() => ({
    installed: false,
    running: false,
    peers: [],
    error: 'status unavailable',
  }));
}

const count = z.number().nullable();

const nodeSchema = z.object({
  /** its address on the mesh, or on the cable */
  id: z.string(),
  name: z.string().nullable(),
  ip: z.string().nullable(),
  /** null: seen on the network, but not how it is connected */
  link: z.enum(['mesh', 'wire']).nullable(),
  signal: count,
  /** Mbit/s */
  rate: count,
  rx: count,
  tx: count,
  hops: count,
  /** the router it is reached through; null: a direct link */
  via: z.string().nullable(),
  devices: count,
});
const mapSchema = z.object({
  self: z.object({ name: z.string().nullable(), ip: z.string().nullable(), devices: count }),
  online: z.boolean(),
  /** null: this router is the main one */
  main: z.string().nullable(),
  nodes: z.array(nodeSchema),
  /** usteer runs, which is how a wired access point is found */
  roaming: z.boolean(),
});
export type MeshMap = z.output<typeof mapSchema>;
export type MeshNode = z.output<typeof nodeSchema>;

export function getMeshMap(): Promise<MeshMap> {
  return call('milkflint.mesh', 'map', {}, mapSchema);
}

export function reloadMesh(): Promise<void> {
  return exec('milkflint.mesh', 'reload').catch(() => undefined);
}
