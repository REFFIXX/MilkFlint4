// AmneziaWG: WireGuard with its packets disguised, for networks that block
// VPNs. A provider's .conf for it is WireGuard's with these fields more, and
// network's protocol "amneziawg" (amneziawg-tools in the packages feed) takes
// them as awg_* options. All but Jc, Jmin and Jmax have to be the server's, so
// the page takes them from the config and shows them, no more.
import { type Section, str } from './uci';

const number = /^\d{1,5}$/;
const range = /^\d{1,10}(-\d{1,10})?$/;
const key = /^[A-Za-z0-9+/]{43}=$/;
/** packets sent before a handshake, in AmneziaWG's own notation: <b 0x0a0b><r 16><t> */
const packet = /^(<[a-z]{1,3}( (0x)?[0-9A-Fa-f]+)?> ?)+$/;
const onOff = /^(on|off|0|1)$/i;

export interface DisguiseField {
  /** the .conf's name for it */
  name: string;
  /** network.<interface>'s option */
  option: string;
  form: RegExp;
}

const field = (name: string, option: string, form: RegExp): DisguiseField => ({ name, option: `awg_${option}`, form });

export const DISGUISE_FIELDS: readonly DisguiseField[] = [
  field('Jc', 'jc', number),
  field('Jmin', 'jmin', number),
  field('Jmax', 'jmax', number),
  ...[1, 2, 3, 4].map((n) => field(`S${String(n)}`, `s${String(n)}`, number)),
  ...[1, 2, 3, 4].map((n) => field(`H${String(n)}`, `h${String(n)}`, range)),
  ...[1, 2, 3, 4, 5].map((n) => field(`I${String(n)}`, `i${String(n)}`, packet)),
  field('HeaderProtectionKey', 'header_protection_key', key),
  field('ContentPaddingAddition', 'content_padding_addition', range),
  field('RekeyAfterTime', 'rekey_after_time', range),
  field('RekeyTimeout', 'rekey_timeout', range),
  field('RejectAfterTime', 'reject_after_time', range),
  field('KeepaliveTimeout', 'keepalive_timeout', range),
  field('MaxHandshakeAttempts', 'max_handshake_attempts', range),
  field('RandomTrailers', 'random_trailers', onOff),
  field('DisableCookies', 'disable_cookies', onOff),
];

/** Values by option (awg_jc: "4"); empty for plain WireGuard. */
export type Disguise = Readonly<Record<string, string>>;

export function isDisguised(d: Disguise): boolean {
  return Object.keys(d).length > 0;
}

/** The field a .conf's [Interface] line is for, whatever its case. */
export function disguiseField(name: string): DisguiseField | undefined {
  return DISGUISE_FIELDS.find((f) => f.name.toLowerCase() === name.toLowerCase());
}

/** What an interface section has. */
export function disguiseOf(section: Section | undefined): Disguise {
  return Object.fromEntries(
    DISGUISE_FIELDS.flatMap((f) => {
      const v = str(section, f.option);
      return v === undefined || v === '' ? [] : [[f.option, v]];
    }),
  );
}

const bounds = (v: string): [number, number] => {
  const [lo = '0', hi = lo] = v.split('-');
  return [Number(lo), Number(hi)];
};

/** Why the router couldn't use these, in plain words; undefined when it can. */
export function disguiseError(d: Disguise): string | undefined {
  for (const f of DISGUISE_FIELDS) {
    const v = d[f.option];
    if (v === undefined) continue;
    if (!f.form.test(v) || v.length > 8192) return `Its ${f.name} isn’t a value AmneziaWG knows.`;
    if (f.form === number && Number(v) > 65535) return `Its ${f.name} is too large.`;
    if (f.form === range) {
      const [lo, hi] = bounds(v);
      if (lo > hi || hi > (/^awg_h\d$/.test(f.option) ? 4294967295 : 65535)) return `Its ${f.name} isn’t a range that works.`;
    }
  }
  // the kernel tells the four kinds of packet apart by these
  const headers = [1, 2, 3, 4].map((n) => bounds(d[`awg_h${String(n)}`] ?? String(n)));
  if (headers.some(([lo, hi], i) => headers.some(([lo2, hi2], j) => j > i && lo <= hi2 && lo2 <= hi)))
    return 'Its H1, H2, H3 and H4 overlap: each has to be different.';
  if (d['awg_jmin'] !== undefined && d['awg_jmax'] !== undefined && Number(d['awg_jmin']) > Number(d['awg_jmax']))
    return 'Its Jmin is larger than its Jmax.';
  if (d['awg_header_protection_key'] !== undefined && [1, 2, 3, 4].some((n) => Number(d[`awg_s${String(n)}`] ?? 0) < 12))
    return 'Its HeaderProtectionKey needs S1, S2, S3 and S4 of 12 or more.';
  return undefined;
}

/** For the page: each field as the .conf has it, long and secret ones cut short. */
export function disguiseLines(d: Disguise): { name: string; value: string }[] {
  return DISGUISE_FIELDS.flatMap((f) => {
    const v = d[f.option];
    if (v === undefined) return [];
    return [{ name: f.name, value: f.form === key ? '••••••' : v.length > 28 ? `${v.slice(0, 27)}…` : v }];
  });
}
