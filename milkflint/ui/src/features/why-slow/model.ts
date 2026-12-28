// One answer to "why is it slow?", out of what the router measures anyway.
// Each check says what it saw, or that it can't know. The answer is the first
// one that found something, in the order a problem reaches a person: without
// internet nothing else matters, and a bad Wi-Fi link slows down everything
// behind it. A check never blames without a number that says so.
import { CORE_BUSY, ms, type Responsiveness, SHAPING_BUSY, shapingShare } from '@/features/dashboard/model';
import { type Port, speedText } from '@/features/dashboard/ports';
import type { FeatureId } from '@/features/ids';
import type { ProbeSummary } from '@/features/network-quality/score';
import { classifyClientLink } from '@/features/wifi-health/model';
import { formatBitrate } from '@/lib/format';

export interface SlowDevice {
  name: string;
  /** The Wi-Fi link; undefined for a device on a cable. */
  wifi:
    { band: string | undefined; signal: number | undefined; snr: number | undefined; toDevice: number | undefined } | undefined;
  /** The limit a person gave it, Mbit/s as typed; empty for none. */
  limitDown: string;
  limitUp: string;
}

export interface Measured {
  /** An access point: its internet is the main router's. */
  ap: boolean;
  /** The internet connection has an address; undefined when the router doesn't say. */
  wanUp: boolean | undefined;
  /** Network Quality is on; undefined while the router did not say yet. */
  measures: boolean | undefined;
  /** Network Quality's pings; undefined while it is off. */
  line: Responsiveness | undefined;
  dns: ProbeSummary | undefined;
  /** The internet's traffic now, bit/s. */
  down: number | undefined;
  up: number | undefined;
  /** Smart Queue's directions; empty while it is off. */
  queues: readonly { download: boolean; rate: number | undefined; bandwidth: number | undefined }[];
  /** The busiest devices on the Wi-Fi now. */
  busiest: { name: string; rate: number } | undefined;
  /** The internet's port. */
  wanPort: Pick<Port, 'mbit' | 'maxMbit' | 'half'> | undefined;
  /** The busiest core at each of the last looks, 0..1, oldest first. */
  cores: readonly number[];
  device: SlowDevice | undefined;
}

export type CheckState = 'ok' | 'warning' | 'bad' | 'unknown';

export interface Check {
  id: 'internet' | 'device' | 'busy' | 'dns' | 'router';
  title: string;
  state: CheckState;
  /** What it is, in one sentence. */
  text: string;
  /** It is unknown, and waiting does not change that. */
  stays?: true;
  /** What helps, for a check that found something. */
  advice?: string;
  go?: { page: FeatureId; label: string };
}

/** Fewer tries than this in five minutes say nothing yet. */
const MIN_ROUNDS = 6;
/** How often it was asked, with or without an answer (at least one answer). */
const rounds = (p: ProbeSummary): number => (p.loss < 1 ? Math.round(p.answered / (1 - p.loss)) : MIN_ROUNDS);
/** Looks at the cores that must all be busy: one alone is a page that opened. */
const CORE_LOOKS = 4;
/** Traffic below this doesn't fill a line. */
const BUSY_BPS = 1e6;
const DNS_SLOW_MS = 150;
const DNS_LOSS = 0.1;

const quality = { page: 'network-quality', label: 'Network Quality' } as const;

function internetCheck(m: Measured): Check {
  const base = { id: 'internet', title: 'Internet line' } as const;
  if (!m.ap && m.wanUp === false && typeof m.line?.now !== 'number')
    return {
      ...base,
      state: 'bad',
      text: 'The router has no internet connection.',
      advice: 'Check the cable to the modem, and restart the modem. If it stays this way, ask your provider.',
      go: { page: 'internet', label: 'Internet' },
    };
  const p = m.wanPort;
  if (!m.ap && p?.half === true)
    return {
      ...base,
      state: 'bad',
      text: 'The internet port can only send or receive, not both at once. A cable or a plug is nearly always the reason.',
      advice: 'Put in another cable between the router and the modem.',
    };
  if (!m.ap && p?.mbit !== undefined && p.mbit <= 100 && (p.maxMbit ?? 0) > 100)
    return {
      ...base,
      state: 'warning',
      text: `The cable to the modem runs at only ${speedText(p.mbit)}, and this port can do ${speedText(p.maxMbit ?? 0)}.`,
      advice: 'If you pay for more, put in another cable (Cat 5e or better). If the modem has more ports, try another one.',
    };
  if (m.measures === undefined) return { ...base, state: 'unknown', text: 'Asking the router…' };
  if (m.line === undefined)
    return { ...base, state: 'unknown', stays: true, text: 'Network Quality is off, so the line isn’t measured.', go: quality };
  const { recent, hour, state } = m.line;
  if (recent.answered === 0 && recent.loss === 0)
    return { ...base, state: 'unknown', text: 'Still measuring. This takes a few minutes.' };
  if (recent.answered === 0)
    return {
      ...base,
      state: 'bad',
      text: 'Nothing on the internet has answered in the last five minutes.',
      advice: 'Restart the modem. If it stays this way, ask your provider.',
      go: quality,
    };
  if (rounds(recent) < MIN_ROUNDS) return { ...base, state: 'unknown', text: 'Still measuring. This takes a few minutes.' };
  if (recent.loss > 0.02)
    return {
      ...base,
      state: 'bad',
      text: `The line loses data: ${String(Math.max(1, Math.round(recent.loss * 100)))}% of the pings got no answer in the last five minutes.`,
      advice: isBusy(m)
        ? 'The line is busy too, and a full line can lose data. Look again when it is quiet.'
        : 'No device here fills the line, so the problem is on the way to your provider. Check the cable, then show them this page.',
      go: quality,
    };
  if (state.label === 'Slower than usual' && !isBusy(m))
    return {
      ...base,
      state: 'warning',
      text: `The line answers slower than usual: ${ms(recent.typical ?? 0)}, and ${ms(hour.typical ?? 0)} in the last hour.`,
      advice:
        'No device here fills the line, so the cause is outside your home. It often goes away by itself, as in the evening.',
      go: quality,
    };
  return { ...base, state: 'ok', text: `Answers in ${ms(recent.typical ?? 0)}, as usual, and loses nothing.` };
}

function isBusy(m: Measured): boolean {
  return Math.max(m.down ?? 0, m.up ?? 0) >= BUSY_BPS;
}

function busyCheck(m: Measured): Check {
  const base = { id: 'busy', title: 'Is the line full?' } as const;
  if (m.down === undefined || m.up === undefined) return { ...base, state: 'unknown', text: 'Counting the traffic…' };
  const upload = m.up > m.down;
  const most =
    m.busiest !== undefined && m.busiest.rate >= BUSY_BPS
      ? ` ${m.busiest.name} uses the most Wi-Fi now, ${formatBitrate(m.busiest.rate)}.`
      : '';
  const full = m.queues.find((q) => shapingShare(q) >= SHAPING_BUSY);
  const slower = m.line?.state.label === 'Slower than usual';
  if (full !== undefined)
    return {
      ...base,
      state: 'warning',
      text: `Your ${full.download ? 'download' : 'upload'} is full: ${formatBitrate(full.rate ?? 0)} of the ${formatBitrate(full.bandwidth ?? 0)} you set in Smart Queue.${most}`,
      advice: slower
        ? 'The answers are slow too, so that speed is set too high. Set it a little lower.'
        : 'Smart Queue shares it fairly, so calls and games stay smooth. A download takes longer until the others are done.',
      go: { page: 'sqm', label: 'Smart Queue' },
    };
  if (slower && isBusy(m))
    return {
      ...base,
      state: 'bad',
      text: `Someone fills the ${upload ? 'upload' : 'download'} (${formatBitrate(upload ? m.up : m.down)}), and everything else waits behind it.${most}`,
      advice:
        m.queues.length > 0
          ? 'Smart Queue is on, but its speed is set too high to help. Set it to a little below what your line really does.'
          : 'Smart Queue shares the line fairly, so one big download no longer stops the others.',
      ...(m.ap ? {} : { go: { page: 'sqm', label: 'Smart Queue' } as const }),
    };
  return { ...base, state: 'ok', text: `No. ${formatBitrate(m.down)} down and ${formatBitrate(m.up)} up now.${most}` };
}

/** Bits a second to a device: less than the slowest usual link of Wi-Fi 4. */
const SLOW_LINK = 72e6;

function deviceCheck(d: SlowDevice): Check {
  const base = { id: 'device', title: d.name } as const;
  if (d.limitDown !== '' || d.limitUp !== '') {
    const parts = [
      ...(d.limitDown === '' ? [] : [`${d.limitDown} Mbit/s down`]),
      ...(d.limitUp === '' ? [] : [`${d.limitUp} Mbit/s up`]),
    ];
    return {
      ...base,
      state: 'warning',
      text: `It has a speed limit: ${parts.join(' and ')}.`,
      advice: 'Someone set this on the device’s page. Remove it there if it is too low.',
      go: { page: 'clients', label: 'All Devices' },
    };
  }
  const w = d.wifi;
  if (w === undefined) return { ...base, state: 'ok', text: 'It is on a cable, so the Wi-Fi is not the reason.' };
  const noise = w.signal !== undefined && w.snr !== undefined ? w.signal - w.snr : undefined;
  const { grade } = classifyClientLink(w.signal, noise);
  const seen = `${w.band ?? 'Wi-Fi'}, signal ${w.signal === undefined ? 'unknown' : `${String(w.signal)} dBm`}${w.toDevice === undefined ? '' : `, link ${formatBitrate(w.toDevice)}`}`;
  if (grade === 'unknown') return { ...base, state: 'unknown', text: 'The router doesn’t know its signal yet.' };
  const good = grade === 'strong' || grade === 'good';
  // a good signal at a low speed is often a device that saves power, or an old one
  const near = good && w.toDevice !== undefined && w.toDevice < SLOW_LINK;
  if (good && !near) return { ...base, state: 'ok', text: `Its Wi-Fi is good (${seen}).` };
  return {
    ...base,
    state: grade === 'poor' ? 'bad' : 'warning',
    text: near ? `It is close, but its link is slow (${seen}).` : `It hardly hears the router (${seen}).`,
    advice: near
      ? 'An idle device does this to save power. Start a download and look again. If it stays slow, it is an old device, or a neighbor uses the same channel.'
      : 'Move it closer, or move the router to the middle of the home. For a room far away, an access point on a cable helps the most.',
    go: { page: 'wifi-health', label: 'Wi-Fi Health' },
  };
}

function dnsCheck(m: Measured): Check {
  const base = { id: 'dns', title: 'Finding websites (DNS)' } as const;
  const d = m.dns;
  if (m.measures === false)
    return { ...base, state: 'unknown', stays: true, text: 'Network Quality is off, so this isn’t measured.', go: quality };
  if (d === undefined || (d.answered === 0 && d.loss === 0)) return { ...base, state: 'unknown', text: 'Not measured yet.' };
  const go = { page: 'dns', label: 'DNS' } as const;
  const advice = 'Every new website waits for this first. Try another DNS server.';
  if (d.answered === 0)
    return { ...base, state: 'bad', text: 'The DNS server doesn’t answer, so names of websites are not found.', advice, go };
  if (rounds(d) < MIN_ROUNDS) return { ...base, state: 'unknown', text: 'Still measuring. This takes a few minutes.' };
  if (d.loss > DNS_LOSS)
    return {
      ...base,
      state: 'bad',
      text: `The DNS server didn’t answer ${String(Math.round(d.loss * 100))}% of the time in the last five minutes.`,
      advice,
      go,
    };
  if ((d.typical ?? 0) > DNS_SLOW_MS)
    return { ...base, state: 'warning', text: `The DNS server is slow: ${ms(d.typical ?? 0)} for each new name.`, advice, go };
  return { ...base, state: 'ok', text: `Fast, ${ms(d.typical ?? 0)} for each new name.` };
}

function routerCheck(m: Measured): Check {
  const base = { id: 'router', title: 'The router itself' } as const;
  const looks = m.cores.slice(-CORE_LOOKS);
  if (looks.length < CORE_LOOKS) return { ...base, state: 'unknown', text: 'Looking for a few seconds…' };
  if (looks.every((c) => c >= CORE_BUSY))
    return {
      ...base,
      state: 'warning',
      text: 'One of the router’s processor cores is full, and traffic waits for it.',
      advice: 'A VPN, Smart Queue at a very high speed, or a program can do this.',
      go: { page: 'startup', label: 'Startup' },
    };
  return {
    ...base,
    state: 'ok',
    text: `Not busy. Its busiest core is at ${String(Math.round((looks.at(-1) ?? 0) * 100))}%.`,
  };
}

export interface Diagnosis {
  /** The check that gives the answer; undefined when none found something. */
  answer: Check | undefined;
  /** Not everything is measured yet. */
  measuring: boolean;
  /** What it can't know, however long it looks. */
  blind: Check | undefined;
  checks: Check[];
}

export function diagnose(m: Measured): Diagnosis {
  const checks = [
    internetCheck(m),
    ...(m.device === undefined ? [] : [deviceCheck(m.device)]),
    busyCheck(m),
    dnsCheck(m),
    routerCheck(m),
  ];
  const offline = checks[0]?.id === 'internet' && checks[0].state === 'bad' ? checks[0] : undefined;
  const answer = offline ?? checks.find((c) => c.state === 'bad') ?? checks.find((c) => c.state === 'warning');
  return {
    answer,
    measuring: checks.some((c) => c.state === 'unknown' && c.stays !== true),
    blind: checks.find((c) => c.stays === true),
    checks,
  };
}
