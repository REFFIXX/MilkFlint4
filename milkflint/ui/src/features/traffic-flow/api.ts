import { z } from 'zod';
import { call } from '@/lib/ubus';

const countrySchema = z.object({
  cc: z.string(),
  country: z.string(),
  flows: z.number(),
  bytes: z.number(),
});

const asnSchema = z.object({
  asn: z.string(),
  org: z.string(),
  flows: z.number(),
  bytes: z.number(),
  cc: z.string(),
});

const portSchema = z.object({
  port: z.number(),
  proto: z.string(),
  service: z.string(),
  flows: z.number(),
  bytes: z.number(),
});

const deviceSchema = z.object({
  ip: z.string(),
  mac: z.string(),
  name: z.string(),
  band: z.string(),
  flows: z.number(),
  rxBytes: z.number(),
  txBytes: z.number(),
  topService: z.string(),
});

const flowSchema = z.object({
  srcIp: z.string(),
  device: z.string(),
  band: z.string(),
  dstIp: z.string(),
  proto: z.string(),
  port: z.number(),
  service: z.string(),
  category: z.string(),
  state: z.string(),
  bytesDown: z.number(),
  bytesUp: z.number(),
  cc: z.string(),
  country: z.string(),
  asn: z.string(),
  org: z.string(),
});

const probeSchema = z.object({
  ip: z.string(),
  proto: z.string(),
  port: z.number(),
  service: z.string(),
  ts: z.number(),
  cc: z.string(),
  country: z.string(),
  org: z.string(),
});

export const trafficSnapshotSchema = z.object({
  ts: z.number(),
  geoSource: z.enum(['maxmind', 'dbip-lite', 'none']),
  homeCc: z.string(),
  wan: z.object({
    device: z.string(),
    downMbps: z.number(),
    upMbps: z.number(),
    latencyMs: z.number().nullable(),
  }),
  cpu: z.object({
    total: z.number(),
    cores: z.array(z.number()),
  }),
  sqm: z.object({
    enabled: z.boolean(),
    delayMs: z.number(),
    drops: z.number(),
    backlogBytes: z.number(),
    downMbps: z.number(),
    upMbps: z.number(),
  }),
  offload: z.boolean(),
  totalFlows: z.number(),
  categories: z.object({
    web: z.number(),
    quic: z.number(),
    dns: z.number(),
    gaming: z.number(),
    vpn: z.number(),
    other: z.number(),
  }),
  countries: z.array(countrySchema),
  asns: z.array(asnSchema),
  tcpPorts: z.array(portSchema),
  udpPorts: z.array(portSchema),
  devices: z.array(deviceSchema),
  flows: z.array(flowSchema),
  probes: z.array(probeSchema),
});

export type TrafficSnapshot = z.output<typeof trafficSnapshotSchema>;
export type TrafficFlow = z.output<typeof flowSchema>;
export type TrafficPort = z.output<typeof portSchema>;
export type TrafficCountry = z.output<typeof countrySchema>;
export type TrafficDevice = z.output<typeof deviceSchema>;
export type TrafficProbe = z.output<typeof probeSchema>;

export function getTrafficSnapshot(): Promise<TrafficSnapshot> {
  return call('milkflint.trafficflow', 'snapshot', {}, trafficSnapshotSchema);
}
