// MilkUI: the newest OpenWrt with the owner's own packages in it, made by the
// build service of OpenWrt (the one behind LuCI's "Attended Sysupgrade" and
// owut). This browser asks the service, because only a browser gets its
// reasons when it says no; the router fetches the finished image itself and
// checks it. Nothing is asked before a person presses the button.
import { z } from 'zod';
import type { Board } from '@/lib/api/system';
import { call } from '@/lib/ubus';

const infoSchema = z.object({
  fits: z.boolean(),
  server: z.string().default(''),
  efi: z.boolean().default(false),
  addon: z.string().default(''),
});
export type BuildInfo = z.output<typeof infoSchema>;
export function getBuildInfo(): Promise<BuildInfo> {
  return call('milkflint.upgrade', 'build_info', {}, infoSchema);
}

/** 25.12.7 as numbers; undefined for a snapshot or a release candidate, which have no "newest". */
export function versionParts(version: string): [number, number, number] | undefined {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return m === null ? undefined : [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function isNewer(a: string, b: string): boolean {
  const x = versionParts(a);
  const y = versionParts(b);
  if (x === undefined || y === undefined) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** The highest finished version that is newer than this router's. */
export function newestFor(running: string, latest: readonly string[]): string | undefined {
  return latest
    .filter((v) => isNewer(v, running))
    .reduce<string | undefined>((best, v) => (best === undefined || isNewer(v, best) ? v : best), undefined);
}

/** How the service names a router: by its board, and one name for every PC. */
export function profileOf(target: string, board: string): string {
  return /^(?:x86|armsr|loongarch64)\//.test(target) ? 'generic' : board.replaceAll(',', '_');
}

export interface PackageChange {
  source: string;
  target?: string | undefined;
  revision: number;
}

export interface PackagePlan {
  /** what the image gets */
  packages: string[];
  /** the owner's packages that OpenWrt doesn't have, so they can't be in it */
  missing: string[];
}

/** r33553-be3d18fc70 → 33553 */
export const revisionNumber = (revision: string): number => Number(/^r(\d+)/.exec(revision)?.[1] ?? 0);

/**
 * The packages of the new image: all that are on the router now by themselves
 * (not as a part of another one), by the names of the new version, and what is
 * new in OpenWrt for this router. What the owner removed stays away.
 */
export function planPackages({
  installed,
  all,
  available,
  defaultsNow,
  defaultsNew,
  changes,
  revision,
}: {
  /** packages in their own right */
  installed: readonly string[];
  /** also the ones that came with another package */
  all: ReadonlySet<string>;
  /** every package of the new version for this router */
  available: ReadonlySet<string>;
  /** what OpenWrt puts on this router, in the running version and in the new one */
  defaultsNow: readonly string[];
  defaultsNew: readonly string[];
  changes: readonly PackageChange[];
  /** the number of the new version's revision */
  revision: number;
}): PackagePlan {
  const packages = new Set<string>();
  const missing: string[] = [];
  for (const name of installed) {
    // MilkUI comes back by itself, from its own source
    if (name === 'milkflint') continue;
    const change = changes.find((c) => c.source === name && c.revision <= revision && !available.has(name));
    if (change !== undefined) {
      if (change.target !== undefined) packages.add(change.target);
      continue;
    }
    if (available.has(name)) packages.add(name);
    else missing.push(name);
  }
  const known = new Set(defaultsNow);
  for (const name of defaultsNew) if (available.has(name) && (all.has(name) || !known.has(name))) packages.add(name);
  return { packages: [...packages].sort(), missing: missing.sort() };
}

/** What a router can't start or be reached without; an image that would lack one is not asked for. */
export function essentialsMissing(plan: PackagePlan, defaultsNow: readonly string[], all: ReadonlySet<string>): string[] {
  return defaultsNow.filter((name) => all.has(name) && plan.missing.includes(name));
}

const imageSchema = z.object({ name: z.string(), type: z.string(), filesystem: z.string().optional(), sha256: z.string() });
export type BuiltImage = z.output<typeof imageSchema>;

/** The image that sysupgrade takes: for the file system and the way of starting of this router. */
export function pickImage(
  images: readonly BuiltImage[],
  { target, filesystem, efi }: { target: string; filesystem: string; efi: boolean },
): BuiltImage | undefined {
  const pc = /^(?:x86|armsr|loongarch64)\//.test(target);
  const fits = images.filter((i) =>
    pc ? i.type === (efi ? 'combined-efi' : 'combined') : i.type === 'sysupgrade' || i.type === 'combined',
  );
  return fits.find((i) => i.filesystem === filesystem) ?? (pc ? undefined : fits[0]);
}

export interface Offer {
  version: string;
  revision: string;
  profile: string;
  target: string;
  plan: PackagePlan;
}

const latestSchema = z.object({ latest: z.array(z.string()) });
const overviewSchema = z.object({
  branches: z.record(
    z.string(),
    z
      .object({
        package_changes: z
          .array(z.object({ source: z.string(), target: z.string().optional(), revision: z.number() }))
          .default([]),
      })
      .loose(),
  ),
});
const profileSchema = z.object({
  arch_packages: z.string(),
  default_packages: z.array(z.string()),
  device_packages: z.array(z.string()).default([]),
});
const packagesSchema = z.object({ packages: z.record(z.string(), z.string()) });

async function read<T>(url: string, schema: z.ZodType<T>): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(url, { cache: 'no-store', referrerPolicy: 'no-referrer' });
  } catch {
    throw new Error('OpenWrt’s build service does not answer. Is this device online?');
  }
  if (answer.status === 404) throw new NotThere(url);
  if (!answer.ok) throw new Error(`OpenWrt’s build service answered ${String(answer.status)}. Try again later.`);
  return schema.parse(await answer.json());
}
class NotThere extends Error {}

export type Check =
  | { kind: 'newest'; version: string }
  /** a snapshot, a release candidate, or a build of the owner: the service has no "next" for it */
  | { kind: 'other'; version: string }
  /** the service has no image for this model */
  | { kind: 'unknown'; version: string }
  | { kind: 'offer'; offer: Offer };

/** Ask what is newer, and work out which packages go into it. */
export async function checkForNew(info: BuildInfo, board: Board): Promise<Check> {
  const running = board.release?.version ?? '';
  const target = board.release?.target ?? '';
  if (versionParts(running) === undefined || target === '' || board.release?.distribution !== 'OpenWrt')
    return { kind: 'other', version: running };
  const json = `${info.server}/json/v1`;
  const { latest } = await read(`${json}/latest.json`, latestSchema);
  const version = newestFor(running, latest);
  if (version === undefined) return { kind: 'newest', version: running };
  const profile = profileOf(target, board.board_name ?? '');
  const branch = version.split('.').slice(0, 2).join('.');
  const list = (all: boolean): Promise<string[]> =>
    call('rpc-sys', 'packagelist', { all }, packagesSchema).then((r) => Object.keys(r.packages));
  try {
    const next = await read(`${json}/releases/${version}/targets/${target}/${profile}.json`, profileSchema);
    const [now, ofTarget, ofArch, overview, { revision }, installed, all] = await Promise.all([
      read(`${json}/releases/${running}/targets/${target}/${profile}.json`, profileSchema).catch(() => next),
      read(`${json}/releases/${version}/targets/${target}/index.json`, packagesSchema),
      read(`${json}/releases/${version}/packages/${next.arch_packages}-index.json`, z.record(z.string(), z.string())),
      read(`${json}/overview.json`, overviewSchema),
      read(`${info.server}/api/v1/revision/${version}/${target}`, z.object({ revision: z.string() })),
      list(false),
      list(true),
    ]);
    const allSet = new Set(all);
    const defaultsNow = [...now.default_packages, ...now.device_packages];
    const plan = planPackages({
      installed,
      all: allSet,
      available: new Set([...Object.keys(ofTarget.packages), ...Object.keys(ofArch)]),
      defaultsNow,
      defaultsNew: [...next.default_packages, ...next.device_packages],
      changes: overview.branches[branch]?.package_changes ?? [],
      revision: revisionNumber(revision),
    });
    const lost = essentialsMissing(plan, defaultsNow, allSet);
    if (lost.length > 0)
      throw new Error(`OpenWrt ${version} has no ${lost.join(', ')} for this router. Use the OpenWrt firmware selector.`);
    return { kind: 'offer', offer: { version, revision, profile, target, plan } };
  } catch (err) {
    if (err instanceof NotThere) return { kind: 'unknown', version };
    throw err;
  }
}

const STEPS: Record<string, string> = {
  init: 'The build starts…',
  container_setup: 'Getting the tools ready…',
  download_imagebuilder: 'Getting the tools ready…',
  unpack_imagebuilder: 'Getting the tools ready…',
  validate_revision: 'Checking the version…',
  validate_manifest: 'Checking your packages…',
  calculate_packages_hash: 'Checking your packages…',
  building_image: 'Building the image…',
  signing_images: 'Signing the image…',
};
const buildSchema = z
  .object({
    detail: z.unknown().optional(),
    request_hash: z.string().optional(),
    queue_position: z.number().optional(),
    imagebuilder_status: z.string().optional(),
    bin_dir: z.string().optional(),
    images: z.array(imageSchema).optional(),
  })
  .loose();
type BuildAnswer = z.output<typeof buildSchema>;

export function buildStep(a: Pick<BuildAnswer, 'queue_position' | 'imagebuilder_status'>): string {
  if (a.queue_position !== undefined)
    return a.queue_position > 0 ? `Waiting: ${String(a.queue_position)} before you…` : 'It is your turn next…';
  return STEPS[a.imagebuilder_status ?? ''] ?? 'Building the image…';
}

const POLL_MS = 5000;
const pause = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((done, stop) => {
    const timer = window.setTimeout(done, ms);
    signal.addEventListener('abort', () => {
      window.clearTimeout(timer);
      stop(new Error('stopped'));
    });
  });

/** Have the image made. Resolves with its address and checksum. */
export async function buildImage(
  info: BuildInfo,
  offer: Offer,
  filesystem: string,
  onStep: (text: string) => void,
  signal: AbortSignal,
  pollMs = POLL_MS,
): Promise<{ url: string; name: string; sha256: string }> {
  const api = `${info.server}/api/v1/build`;
  const request: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client: `milkflint/${info.addon}`,
      version: offer.version,
      version_code: offer.revision,
      target: offer.target,
      profile: offer.profile,
      packages: offer.plan.packages,
      // the list is all of it: nothing that was removed comes back
      diff_packages: true,
    }),
  };
  let hash: string | undefined;
  let silent = 0;
  onStep('Asking the build service…');
  for (;;) {
    let answer: Response;
    try {
      answer = await fetch(hash === undefined ? api : `${api}/${hash}`, {
        ...(hash === undefined ? request : {}),
        signal,
        referrerPolicy: 'no-referrer',
      });
    } catch (err) {
      if (signal.aborted) throw err;
      // the service goes on without this page: a short break in the line is no failure
      if (++silent > 12) throw new Error('OpenWrt’s build service stopped answering. Try again.', { cause: err });
      await pause(pollMs, signal);
      continue;
    }
    if (answer.status >= 502 && answer.status <= 504 && ++silent <= 12) {
      await pause(pollMs, signal);
      continue;
    }
    silent = 0;
    const text = await answer.text();
    let said: BuildAnswer = {};
    try {
      said = buildSchema.parse(JSON.parse(text));
    } catch {
      if (answer.ok) throw new Error('OpenWrt’s build service gave an unknown answer.');
    }
    if (answer.status === 202) {
      hash = said.request_hash ?? hash;
      onStep(buildStep(said));
      await pause(pollMs, signal);
      continue;
    }
    if (!answer.ok)
      throw new Error(
        typeof said.detail === 'string'
          ? `The build service said: ${said.detail}`
          : `The build service answered ${String(answer.status)}.`,
      );
    const image = pickImage(said.images ?? [], { target: offer.target, filesystem, efi: info.efi });
    if (image === undefined || said.bin_dir === undefined) throw new Error('The answer has no image for this router.');
    return { url: `${info.server}/store/${said.bin_dir}/${image.name}`, name: image.name, sha256: image.sha256 };
  }
}

const fetchSchema = z.object({ busy: z.boolean(), bytes: z.number(), done: z.boolean(), error: z.string() });

/** The router gets the image into its memory, and keeps it only when the checksum is right. */
export async function fetchImage(
  image: { url: string; sha256: string },
  onBytes: (bytes: number) => void,
  signal: AbortSignal,
  pollMs = 1500,
): Promise<void> {
  const start = await call(
    'milkflint.upgrade',
    'fetch',
    { url: image.url, sha256: image.sha256 },
    z.object({ started: z.boolean(), error: z.string().optional() }),
  );
  if (!start.started) throw new Error(start.error ?? 'The router did not start the download.');
  await arrival(onBytes, signal, pollMs);
}

/** Waits until the router has the image that it is getting. */
export async function arrival(onBytes: (bytes: number) => void, signal: AbortSignal, pollMs = 1500): Promise<void> {
  for (;;) {
    await pause(pollMs, signal);
    const s = await call('milkflint.upgrade', 'fetch_status', {}, fetchSchema);
    if (s.done) return;
    if (s.error !== '') throw new Error(s.error);
    if (!s.busy) throw new Error('The download stopped. Try again.');
    onBytes(s.bytes);
  }
}
