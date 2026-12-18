// Country flag and the AbuseIPDB link for one firewall-log row. The flags
// are the subset shipped with the log package (MIT), served from this UI.
// A code outside that set gets a text badge. The lookup link is only for a
// public address: opening it shares that address with AbuseIPDB.

const FLAGS = new Set([
  'ae',
  'au',
  'be',
  'br',
  'ca',
  'ch',
  'cn',
  'cz',
  'de',
  'es',
  'fi',
  'fr',
  'gb',
  'hk',
  'id',
  'il',
  'in',
  'ir',
  'it',
  'jp',
  'kr',
  'mx',
  'my',
  'nl',
  'no',
  'ph',
  'pl',
  'pt',
  'ro',
  'ru',
  'sa',
  'se',
  'sg',
  'th',
  'tr',
  'tw',
  'ua',
  'us',
  'vn',
  'za',
]);

export function flagSrc(code: string): string | undefined {
  const c = code.trim().toLowerCase();
  if (!FLAGS.has(c)) return undefined;
  const env = import.meta.env as { BASE_URL?: string } | undefined;
  const raw = env?.BASE_URL ?? '/';
  const base = raw === '' ? '/' : raw;
  return `${base.endsWith('/') ? base : `${base}/`}flags/${c}.svg`;
}

function ipv4(ip: string): number[] | undefined {
  const parts = ip.split('.');
  if (parts.length !== 4) return undefined;
  const nums = parts.map((part) => Number(part));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return undefined;
  return nums;
}

function publicV4(ip: string): boolean {
  const n = ipv4(ip);
  if (n === undefined) return false;
  const a = n[0] ?? 0;
  const b = n[1] ?? 0;
  const c = n[2] ?? 0;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 192 && b === 0 && c === 2) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  if (a >= 224) return false;
  return true;
}

function publicV6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return false;
  if (!/^[0-9a-f:]+$/.test(lower)) return false;
  const head = Number.parseInt(lower.split(':')[0] ?? '0', 16);
  if (!Number.isFinite(head)) return false;
  if (head >= 0xfe80 && head <= 0xfebf) return false;
  if ((head & 0xfe00) === 0xfc00) return false;
  if ((head & 0xff00) === 0xff00) return false;
  if (lower.startsWith('2001:db8')) return false;
  return true;
}

/** A routable address. Private, link-local, unique-local, and documentation ranges are not. */
export function isPublicIp(ip: string): boolean {
  if (ip.includes(':')) return publicV6(ip);
  return publicV4(ip);
}

/** The AbuseIPDB page for a public address. Opening it shares that address. */
export function abuseUrl(ip: string): string | undefined {
  if (!isPublicIp(ip)) return undefined;
  return `https://www.abuseipdb.com/check/${encodeURIComponent(ip)}`;
}
