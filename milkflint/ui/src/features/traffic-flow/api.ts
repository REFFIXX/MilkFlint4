import { z } from 'zod';
import { call } from '@/lib/ubus';

const countrySchema = z.object({
  cc: z.string(),
  country: z.string(),
  flows: z.number(),
  bytes: z.number(),
  /** now, in bits a second */
  downBps: z.number(),
  upBps: z.number(),
});

const asnSchema = z.object({
  asn: z.string(),
  org: z.string(),
  flows: z.number(),
  bytes: z.number(),
  cc: z.string(),
  /** now, in bits a second */
  downBps: z.number(),
  upBps: z.number(),
});

const portSchema = z.object({
  port: z.number(),
  proto: z.string(),
  service: z.string(),
  flows: z.number(),
  bytes: z.number(),
  /** now, in bits a second */
  downBps: z.number(),
  upBps: z.number(),
});

const deviceSchema = z.object({
  /** its MAC address, or its address without one */
  id: z.string(),
  ip: z.string(),
  mac: z.string(),
  name: z.string(),
  band: z.string(),
  flows: z.number(),
  rxBytes: z.number(),
  txBytes: z.number(),
  topService: z.string(),
  /** now, in bits a second */
  downBps: z.number(),
  upBps: z.number(),
});

const flowSchema = z.object({
  deviceId: z.string(),
  /** started from the internet (a forwarded port, say) */
  inbound: z.boolean(),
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
  /** now, in bits a second */
  downBps: z.number(),
  upBps: z.number(),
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
  /** those the filter leaves */
  matchedFlows: z.number(),
  /** more connections than the router reads at once */
  truncated: z.boolean(),
  totalCountries: z.number(),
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

/** What the page shows only: a country, a network, a device, a port, or some of these together. */
export interface TrafficFilter {
  cc?: string | undefined;
  asn?: string | undefined;
  device?: string | undefined;
  port?: { proto: string; port: number } | undefined;
}

/** The router looks through all its connections, also those that are too quiet to be shown without a filter. */
export function getTrafficSnapshot(filter: TrafficFilter = {}): Promise<TrafficSnapshot> {
  const { cc = '', asn = '', device = '', port } = filter;
  return call(
    'milkflint.trafficflow',
    'snapshot',
    { cc, asn, device, proto: port?.proto ?? '', port: port?.port ?? 0 },
    trafficSnapshotSchema,
  );
}

/** Whether a connection is one the filter asks for: for what was read before the filter changed, and for a replay. */
export function matchesFilter(f: TrafficFlow, { cc, asn, device, port }: TrafficFilter): boolean {
  return (
    (cc === undefined || f.cc === cc) &&
    (asn === undefined || f.asn === asn) &&
    (device === undefined || f.deviceId === device) &&
    (port === undefined || (f.port === port.port && f.proto === port.proto))
  );
}
