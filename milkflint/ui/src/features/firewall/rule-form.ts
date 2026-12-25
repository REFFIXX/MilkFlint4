// The traffic rule editor's form: what it holds for a rule, and the options a save writes.
import { list, type Section, str } from '@/lib/api/uci';
import { bedtime, type RulePreset, type ScheduleForm, scheduleForm, scheduleValues } from './forms';
import { type Family, isAddress, isMac, portError, type Rule, type Values } from './model';

export const ROUTER = '@router';
export const ANY = '*';

export type CondKey = 'dest_port' | 'src_port' | 'src_ip' | 'dest_ip' | 'src_mac' | 'icmp_type';

export interface Cond {
  include: string[];
  exclude: string[];
  /** the exclude field is showing */
  excluding: boolean;
}

export interface SheetForm {
  name: string;
  src: string;
  dest: string;
  proto: string[];
  family: Family;
  conds: Partial<Record<CondKey, Cond>>;
  target: string;
  enabled: boolean;
  limit: string;
  limitBurst: string;
  log: string;
  scheduled: boolean;
  schedule: ScheduleForm;
  /** ticked: open every port, as opensEverything describes */
  openAll: boolean;
}

export const conditions: readonly {
  key: CondKey;
  label: string;
  placeholder: string;
  check: (v: string) => boolean;
}[] = [
  { key: 'dest_port', label: 'Destination ports', placeholder: 'Port or range', check: (v) => portError(v) === undefined },
  { key: 'src_port', label: 'Source ports', placeholder: 'Port or range', check: (v) => portError(v) === undefined },
  { key: 'src_ip', label: 'Source addresses', placeholder: 'Address or network', check: isAddress },
  { key: 'dest_ip', label: 'Destination addresses', placeholder: 'Address or network', check: isAddress },
  { key: 'src_mac', label: 'Source devices', placeholder: 'MAC address', check: isMac },
  { key: 'icmp_type', label: 'ICMP types', placeholder: 'e.g. echo-request', check: (v) => /^[a-z0-9-]+(\/\d+)?$/i.test(v) },
];

/** Values of one option: "!x" entries (fw4's "not") go to exclude. */
function cond(s: Section | undefined, option: string): Cond | undefined {
  const include: string[] = [];
  const exclude: string[] = [];
  let not = false;
  for (const v of list(s, option)) {
    if (v === '!') {
      not = true;
      continue;
    }
    if (not || v.startsWith('!')) exclude.push(v.replace(/^!/, ''));
    else include.push(v);
    not = false;
  }
  if (include.length + exclude.length === 0) return undefined;
  return { include, exclude, excluding: exclude.length > 0 };
}

export function formOf(rule: Rule | undefined, s: Section | undefined, preset: RulePreset | undefined): SheetForm {
  const conds: Partial<Record<CondKey, Cond>> = {};
  for (const c of conditions) {
    const v = cond(s, c.key);
    if (v !== undefined) conds[c.key] = v;
  }
  if (rule === undefined) {
    const ports = preset?.ports.split(/\s+/).filter((p) => p !== '') ?? [];
    if (ports.length > 0) conds.dest_port = { include: ports, exclude: [], excluding: false };
    return {
      name: preset?.name ?? '',
      src: preset === undefined ? 'wan' : preset.src === '' ? ROUTER : preset.src,
      dest: preset === undefined || preset.dest === '' ? ROUTER : preset.dest,
      proto: preset === undefined || preset.proto === 'tcp udp' ? [] : preset.proto.split(' '),
      family: 'any',
      conds,
      target: preset?.target ?? 'ACCEPT',
      enabled: true,
      limit: '',
      limitBurst: '',
      log: '',
      scheduled: false,
      schedule: bedtime,
      openAll: false,
    };
  }
  return {
    name: rule.name ?? '',
    src: rule.src ?? ROUTER,
    dest: rule.dest ?? ROUTER,
    proto: list(s, 'proto').map((p) => p.toLowerCase()),
    family: rule.family,
    conds,
    target: rule.target,
    enabled: rule.enabled,
    limit: str(s, 'limit') ?? '',
    limitBurst: str(s, 'limit_burst') ?? '',
    log: str(s, 'log') ?? '',
    scheduled: rule.schedule !== undefined,
    schedule: scheduleForm(rule.schedule),
    openAll: false,
  };
}

/** A list option written as it was stored: one space-separated option stays one, a list stays a list. */
function asStored(s: Section | undefined, option: string, values: string[]): string | string[] | undefined {
  if (values.length === 0) return undefined;
  return typeof s?.[option] === 'string' ? values.join(' ') : values;
}

export function valuesOf(f: SheetForm, s: Section | undefined): Values {
  const values: Values = {
    name: f.name.trim(),
    src: f.src === ROUTER ? undefined : f.src,
    dest: f.dest === ROUTER ? undefined : f.dest,
    proto: asStored(s, 'proto', f.proto),
    family: f.family === 'any' ? undefined : f.family,
    target: f.target,
    enabled: f.enabled ? undefined : '0',
    limit: f.limit.trim() === '' ? undefined : f.limit.trim(),
    limit_burst: f.limit.trim() === '' || f.limitBurst.trim() === '' ? undefined : f.limitBurst.trim(),
    log: f.log.trim() === '' ? undefined : f.log.trim(),
    ...scheduleValues(f.scheduled ? f.schedule : undefined),
  };
  for (const c of conditions) {
    const v = f.conds[c.key];
    values[c.key] = asStored(s, c.key, v === undefined ? [] : [...v.include, ...v.exclude.map((x) => `!${x}`)]);
  }
  return values;
}
