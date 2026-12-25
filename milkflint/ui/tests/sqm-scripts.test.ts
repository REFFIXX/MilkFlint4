// Smart Queue's scripts as the image has them (./sqm-tree.sh: upstream
// sqm-scripts at the version of the pinned packages feed, with
// package/milkflint/patches/feeds-packages/sqm-scripts), run for real by dash,
// an ash like the router's, against a pretend /sys, uci config and kernel. The
// pretend tc and ip keep each device's qdiscs, its download redirect and its
// ifb, and refuse what the kernel refuses: a word tc doesn't know, cake_mq on
// one queue.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { CakeQdisc } from '../src/lib/api/stats.ts';
import { shapingProblems } from '../src/features/sqm/running.ts';
import { functionsSh, uciExport } from './openwrt-shell.ts';

const testTree = fileURLToPath(new URL('./sqm-tree.sh', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'sqm-scripts-'));
after(() => {
  rmSync(scratch, { recursive: true, force: true });
});

// Without the tree there is nothing to test, and that is a failure: these tests
// once skipped themselves unseen for a whole major version.
const tree = join(scratch, 'tree');
execFileSync('sh', [testTree, tree], { stdio: ['ignore', 'pipe', 'inherit'] });

// The pretend kernel's qdiscs, per device under /sys/class/net/<dev>/.tc:
// root (kind, handle, options), leaves, ingress, redirect.
const TC = `#!/bin/dash
R=$SQM_ROOT
NET=$R/sys/class/net
echo "tc $*" >> $R/calls.log
while :; do case "$1" in -p | -s | -d) shift ;; *) break ;; esac; done
obj=$1 cmd=$2
shift 2
dev= parent= handle= where=
while [ $# -gt 0 ]; do
	case "$1" in
	dev) dev=$2; shift 2 ;;
	parent) parent=$2; shift 2 ;;
	handle) handle=$2; shift 2 ;;
	root) where=root; shift ;;
	*) break ;;
	esac
done
[ -d "$NET/$dev" ] || { echo "Cannot find device \\"$dev\\"" >&2; exit 1; }
T=$NET/$dev/.tc
if [ "$1" = stab ]; then
	shift
	while [ $# -gt 0 ]; do case "$1" in mtu | tsize | mpu | overhead | linklayer) shift 2 ;; *) break ;; esac; done
fi
kind=$1
[ $# -gt 0 ] && shift
args="$*"
usage() { echo "What is \\"$1\\"?" >&2; exit 1; }
check() {
	local k=$1
	shift
	if [ -f $R/refuse ]; then
		while read -r r; do [ "$r" = "$k" ] && { echo "Error: Specified qdisc kind is unknown." >&2; exit 2; }; done < $R/refuse
	fi
	case "$k" in
	cake | cake_mq)
		while [ $# -gt 0 ]; do
			case "$1" in
			bandwidth | rtt | memlimit | fwmark | overhead | mpu) [ $# -ge 2 ] || usage "$1"; shift ;;
			autorate-ingress) [ "$k" = cake ] || { echo "Error: Can't use autorate-ingress with cake_mq." >&2; exit 2; } ;;
			unlimited | besteffort | diffserv3 | diffserv4 | diffserv8 | precedence | nat | nonat | wash | nowash | \\
				split-gso | no-split-gso | ack-filter | ack-filter-aggressive | no-ack-filter | atm | ptm | noatm | raw | \\
				conservative | ethernet | docsis | flowblind | srchost | dsthost | hosts | flows | dual-srchost | \\
				dual-dsthost | triple-isolate | ingress | egress | datacentre | lan | metro | regional | internet | \\
				oceanic | satellite | interplanetary) ;;
			*) usage "$1" ;;
			esac
			shift
		done
		[ "$k" = cake ] || [ -d $NET/$dev/queues/tx-1 ] || { echo "Error: Operation not supported." >&2; exit 2; }
		;;
	fq_codel | codel | pie | sfq | fq_pie)
		while [ $# -gt 0 ]; do
			case "$1" in
			limit | target | interval | quantum | flows | memory_limit | ce_threshold | tupdate) [ $# -ge 2 ] || usage "$1"; shift ;;
			ecn | noecn) ;;
			*) usage "$1" ;;
			esac
			shift
		done
		;;
	htb | tbf | ingress) ;;
	*) echo "Error: Specified qdisc kind is unknown." >&2; exit 2 ;;
	esac
}
handle() {
	local n=32768
	[ -f $R/tc.handle ] && read -r n < $R/tc.handle
	n=$((n + 1))
	echo $n > $R/tc.handle
	printf '%x:' $n
}
case "$obj $cmd" in
"qdisc add" | "qdisc replace")
	if [ "$kind" = ingress ]; then
		[ "$cmd" = add ] && [ -f "$T/ingress" ] && { echo "Error: Exclusivity flag on, cannot modify." >&2; exit 2; }
		touch "$T/ingress"
		exit 0
	fi
	check "$kind" $args
	if [ "$where" = root ]; then
		[ "$cmd" = add ] && [ -f "$T/root" ] && { echo "Error: Exclusivity flag on, cannot modify." >&2; exit 2; }
		rm -f "$T/leaves"
		[ -n "$handle" ] || handle=$(handle)
		echo "$kind $handle $args" > "$T/root"
	else
		[ -f "$T/root" ] || { echo "Error: Failed to find specified qdisc." >&2; exit 2; }
		echo "$kind \${handle:-0:} $parent $args" >> "$T/leaves"
	fi
	;;
"qdisc del")
	if [ "$kind" = ingress ]; then
		[ -f "$T/ingress" ] || { echo "Error: Invalid handle." >&2; exit 2; }
		rm -f "$T/ingress" "$T/redirect"
	else
		[ -f "$T/root" ] || { echo "Error: Cannot delete qdisc with handle of zero." >&2; exit 2; }
		rm -f "$T/root" "$T/leaves"
	fi
	;;
"qdisc show")
	if [ "$kind" != ingress ]; then
		if [ -f "$T/root" ]; then
			read -r k h a < "$T/root"
			echo "qdisc $k $h root refcnt 2 $a"
			if [ -z "$where" ] && [ "$k" = cake_mq ]; then
				for q in $NET/$dev/queues/tx-*; do echo "qdisc cake 0: parent \${h%:}:$((\${q##*tx-} + 1)) $a"; done
			fi
		else
			echo "qdisc noqueue 0: root refcnt 2"
		fi
		[ -z "$where" ] && [ -f "$T/leaves" ] && while read -r k h p a; do echo "qdisc $k $h parent $p $a"; done < "$T/leaves"
	fi
	[ "$where" != root ] && [ -f "$T/ingress" ] && echo "qdisc ingress ffff: parent ffff:fff1 ----------------"
	;;
"class add")
	[ -f "$T/root" ] || { echo "Error: Failed to find qdisc with specified handle." >&2; exit 2; }
	;;
"filter add")
	if [ "$parent" = ffff: ]; then
		[ -f "$T/ingress" ] || { echo "Error: Parent Qdisc doesn't exists." >&2; exit 2; }
		rest="$kind $args"
		case "$rest" in
		*"redirect dev "*)
			to=\${rest##*redirect dev }
			to=\${to%% *}
			[ -d "$NET/$to" ] || { echo "Cannot find device \\"$to\\"" >&2; exit 1; }
			echo "$to" > "$T/redirect"
			;;
		esac
	else
		[ -f "$T/root" ] || { echo "Error: Parent Qdisc doesn't exists." >&2; exit 2; }
	fi
	;;
"filter show")
	if [ "$parent" = ffff: ] && [ -f "$T/redirect" ]; then
		echo "filter parent ffff: protocol all pref 10 u32 chain 0 "
		echo "filter parent ffff: protocol all pref 10 u32 chain 0 fh 800::800 order 2048 key ht 800 bkt 0 flowid 1:1 not_in_hw "
		echo "  match 00000000/00000000 at 0"
		read -r to < "$T/redirect"
		echo "	action order 1: mirred (Egress Redirect to device $to) stolen"
	fi
	;;
*)
	echo "pretend tc: $obj $cmd isn't pretended" >&2
	exit 1
	;;
esac
exit 0
`;

// a device in the pretend /sys: mkdev <name> <transmit queues> <up|down> [mtu]
const MKDEV = `#!/bin/dash
R=$SQM_ROOT
n=10
[ -f $R/ifindex ] && read -r n < $R/ifindex
n=$((n + 1))
echo $n > $R/ifindex
d=$R/sys/class/net/$1
mkdir -p "$d/queues" "$d/.tc"
echo $n > "$d/ifindex"
echo "\${4:-1500}" > "$d/mtu"
if [ "$3" = up ]; then echo 0x1003 > "$d/flags"; else echo 0x1002 > "$d/flags"; fi
i=0
while [ $i -lt "$2" ]; do
	mkdir -p "$d/queues/tx-$i" "$d/queues/rx-$i"
	i=$((i + 1))
done
`;

const IP = `#!/bin/dash
R=$SQM_ROOT
NET=$R/sys/class/net
echo "ip $*" >> $R/calls.log
[ "$1" = link ] || { echo "pretend ip: $* isn't pretended" >&2; exit 1; }
cmd=$2
shift 2
case "$cmd" in
add)
	name= nq=1
	while [ $# -gt 0 ]; do
		case "$1" in
		name) name=$2; shift 2 ;;
		numtxqueues) nq=$2; shift 2 ;;
		type) shift 2 ;;
		*) name=\${name:-$1}; shift ;;
		esac
	done
	[ -d "$NET/$name" ] && { echo "RTNETLINK answers: File exists" >&2; exit 2; }
	mkdev "$name" "$nq" down
	;;
set | delete | del)
	[ "$1" = dev ] && shift
	name=$1
	[ -d "$NET/$name" ] || { echo "Cannot find device \\"$name\\"" >&2; exit 1; }
	read -r f < "$NET/$name/flags"
	case "$cmd $2" in
	"set up") printf '0x%x\\n' $((f | 1)) > "$NET/$name/flags" ;;
	"set down") printf '0x%x\\n' $((f & ~1)) > "$NET/$name/flags" ;;
	del* ) rm -rf "\${NET:?}/$name" ;;
	esac
	;;
esac
exit 0
`;

// uci -q get <config>.<section>.<option>, for the hotplug
const UCI = `#!/bin/dash
[ "$1" = -q ] && shift
[ "$1" = get ] || exit 1
p=$2
cfg=\${p%%.*}
p=\${p#*.}
sec=\${p%%.*}
opt=\${p#*.}
[ -f "$SQM_ROOT/etc/config/$cfg" ] || exit 1
awk -v sec="$sec" -v opt="$opt" '
$1 == "config" { s = $3; gsub(/\\047/, "", s); a = "@" $2 "[" (n[$2]++) "]"; next }
$1 == "option" && (s == sec || a == sec) && $2 == opt { v = $3; gsub(/\\047/, "", v); print v; found = 1 }
END { exit !found }' "$SQM_ROOT/etc/config/$cfg"
`;

type Section = Record<string, string>;

/** The internet's queue, one CAKE each way */
const WAN: Section = {
  enabled: '1',
  interface: 'eth1',
  download: '650000',
  upload: '45000',
  qdisc: 'cake',
  script: 'piece_of_cake.qos',
  qdisc_advanced: '1',
  qdisc_really_really_advanced: '1',
  ingress_ecn: 'ECN',
  egress_ecn: 'ECN',
  itarget: 'auto',
  etarget: 'auto',
  linklayer: 'ethernet',
  overhead: '44',
  tcMPU: '84',
  linklayer_advanced: '1',
  use_mq: '0',
  iqdisc_opts: 'no-split-gso',
  eqdisc_opts: 'ack-filter',
};
/** A guest network's speed limit, as the Guest Wi-Fi page writes it */
const GUEST: Section = {
  enabled: '1',
  interface: 'br-guest',
  download: '25000',
  upload: '150000',
  qdisc: 'cake',
  script: 'piece_of_cake.qos',
  linklayer: 'none',
  qdisc_advanced: '1',
  qdisc_really_really_advanced: '1',
  iqdisc_opts: 'dual-srchost nonat',
  eqdisc_opts: 'dual-dsthost nonat',
};

interface Qdiscs {
  /** the root qdisc's kind, handle and options, as the pretend kernel has them */
  root: { kind: string; handle: string; args: string } | undefined;
  ingress: boolean;
  redirect: string | undefined;
}

interface Run {
  status: number;
  out: string;
}

/** the scripts as the package installs them (its Makefile), their paths moved into a pretend root ($SQM_ROOT) */
function install(lib: string, dir: string): void {
  const exe = (path: string, text: string): void => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, text);
    chmodSync(path, 0o755);
  };
  const copy = (from: string, to: string): void => {
    exe(
      join(dir, to),
      readFileSync(join(tree, from), 'utf8')
        .replace(/^#!\/bin\/sh/, '#!/bin/dash')
        .replaceAll('. /lib/functions.sh', `. ${join(shared, 'lib/functions.sh')}`)
        .replaceAll('/etc/sqm/sqm.conf', '${SQM_ROOT}/etc/sqm/sqm.conf')
        .replaceAll('/sys/class/net', '${SQM_ROOT}/sys/class/net')
        .replaceAll('/proc/cpuinfo', '${SQM_ROOT}/proc/cpuinfo')
        .replaceAll('/usr/lib/sqm', lib)
        .replaceAll('/etc/init.d/sqm', join(shared, 'etc/init.d/sqm')),
    );
  };
  for (const f of readdirSync(join(tree, 'src'))) copy(`src/${f}`, `usr/lib/sqm/${f}`);
  copy('src/run-openwrt.sh', 'usr/lib/sqm/run.sh');
  copy('platform/openwrt/sqm-hotplug', 'etc/hotplug.d/iface/11-sqm');
  copy('platform/openwrt/sqm-init', 'etc/init.d/sqm.init');
}

// The pretend tc, ip and the rest, and the scripts, written once: macOS
// checks a new executable the first time it runs, which costs more than the
// scripts themselves. Each router's own files are found by $SQM_ROOT.
const shared = join(scratch, 'shared');
{
  const exe = (path: string, text: string): void => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, text);
    chmodSync(path, 0o755);
  };
  exe(join(shared, 'bin/tc'), TC);
  exe(join(shared, 'bin/ip'), IP);
  exe(join(shared, 'bin/mkdev'), MKDEV);
  exe(join(shared, 'bin/uci'), UCI);
  exe(join(shared, 'bin/logger'), '#!/bin/dash\nwhile [ $# -gt 1 ]; do shift; done\necho "$1" >> "$SQM_ROOT/syslog"\n');
  exe(join(shared, 'bin/modprobe'), '#!/bin/dash\nexit 0\n');
  exe(join(shared, 'bin/nft'), '#!/bin/dash\necho "nft $*" >> "$SQM_ROOT/calls.log"\n');
  exe(join(shared, 'etc/init.d/sqm'), '#!/bin/dash\n[ "$1" = enabled ]\n');
  exe(join(shared, 'lib/functions.sh'), functionsSh('${SQM_ROOT}/etc/config'));
  install(join(shared, 'usr/lib/sqm'), shared);
}

class Router {
  readonly root = mkdtempSync(join(scratch, 'router-'));
  private readonly net = join(this.root, 'sys/class/net');
  readonly state = join(this.root, 'var/run/sqm');
  /** where its scripts are: shared, or its own (to change them) */
  readonly lib: string;
  private readonly scripts: string;
  private readonly env: Record<string, string>;

  constructor({ ownScripts = false } = {}) {
    const r = this.root;
    this.scripts = ownScripts ? r : shared;
    this.lib = join(this.scripts, 'usr/lib/sqm');
    if (ownScripts) install(this.lib, r);
    this.env = { PATH: `${join(shared, 'bin')}:/usr/bin:/bin:/usr/sbin:/sbin`, LC_ALL: 'C', SQM_ROOT: r };
    for (const d of ['etc/config', 'etc/sqm', 'proc', 'var/run']) mkdirSync(join(r, d), { recursive: true });
    writeFileSync(join(r, 'proc/cpuinfo'), [0, 1, 2, 3].map((n) => `processor\t: ${n}\n`).join(''));
    writeFileSync(
      join(r, 'etc/sqm/sqm.conf'),
      readFileSync(join(tree, 'platform/openwrt/sqm.conf'), 'utf8')
        .replaceAll('/usr/lib/sqm', this.lib)
        .replaceAll('/var/run/sqm', this.state),
    );
    // the qdiscs found usable at the first run since boot, as a router has them
    for (const q of ['fq_codel', 'codel', 'pie', 'sfq', 'cake']) {
      mkdirSync(join(this.state, 'available_qdiscs'), { recursive: true });
      writeFileSync(join(this.state, 'available_qdiscs', q), '');
    }
    this.dev('eth1', 4);
    this.dev('br-guest', 1);
    this.network({
      wan: { device: 'eth1', proto: 'dhcp' },
      wan6: { device: '@wan', proto: 'dhcpv6' },
      guest: { device: 'br-guest', proto: 'static' },
    });
  }

  private exec(args: string[], env: Record<string, string> = {}): Promise<Run> {
    return new Promise((resolve) => {
      execFile('dash', args, { env: { ...this.env, ...env } }, (error, stdout, stderr) => {
        resolve({ status: error === null ? 0 : typeof error.code === 'number' ? error.code : -1, out: `${stdout}${stderr}` });
      });
    });
  }

  /** a device that's up, with that many transmit queues */
  dev(name: string, queues = 1, mtu = 1500): void {
    execFileSync(join(shared, 'bin/mkdev'), [name, String(queues), 'up', String(mtu)], { env: this.env });
  }

  gone(name: string): void {
    rmSync(join(this.net, name), { recursive: true, force: true });
  }

  exists(name: string): boolean {
    return existsSync(join(this.net, name));
  }

  /** a file of a device in the pretend /sys (e.g. queues/tx-0/xps_cpus), undefined if it has none */
  sys(name: string, path: string): string | undefined {
    const f = join(this.net, name, path);
    return existsSync(f) ? readFileSync(f, 'utf8').trim() : undefined;
  }

  /** a PPP device (ARPHRD_PPP), as pppd's pppoe-wan is */
  ppp(name: string): void {
    this.dev(name, 1, 1492);
    writeFileSync(join(this.net, name, 'type'), '512\n');
  }

  write(config: string, sections: Record<string, Section>, type: string): void {
    writeFileSync(join(this.root, 'etc/config', config), uciExport(config, type, sections));
  }

  sqm(sections: Record<string, Section>): void {
    this.write('sqm', sections, 'queue');
  }

  network(sections: Record<string, Section>, globals?: Section): void {
    this.write('network', sections, 'interface');
    // network.@globals[0], as netifd's config has it (packet_steering)
    if (globals !== undefined)
      appendFileSync(
        join(this.root, 'etc/config/network'),
        `\n${uciExport('network', 'globals', { globals }).replace(/^package .*\n\n/, '')}`,
      );
  }

  /** run.sh <action> [iface] */
  run(...args: string[]): Promise<Run> {
    return this.exec([join(this.lib, 'run.sh'), ...args]);
  }

  /** the iface hotplug, as hotplug-call runs it (sourced, in a subshell) */
  hotplug(env: Record<string, string>): Promise<Run> {
    return this.exec(['-c', `. ${join(this.scripts, 'etc/hotplug.d/iface/11-sqm')}`], env);
  }

  /** the init script's reload, with rc.common's stop and start as they call the script */
  initReload(): Promise<Run> {
    const rc = 'stop() { stop_service "$@"; }; start() { start_service "$@"; }';
    return this.exec(['-c', `. ${join(this.scripts, 'etc/init.d/sqm.init')}; ${rc}; reload_service`]);
  }

  qdiscs(dev: string): Qdiscs {
    const tc = join(this.net, dev, '.tc');
    const read = (f: string): string | undefined =>
      existsSync(join(tc, f)) ? readFileSync(join(tc, f), 'utf8').trim() : undefined;
    const root = read('root')?.split(' ');
    return {
      root: root === undefined ? undefined : { kind: root[0] ?? '', handle: root[1] ?? '', args: root.slice(2).join(' ') },
      ingress: read('ingress') !== undefined,
      redirect: read('redirect'),
    };
  }

  ifbUp(dev: string): boolean {
    return (Number(readFileSync(join(this.net, dev, 'flags'), 'utf8')) & 1) === 1;
  }

  stateFile(iface: string): string | undefined {
    const f = join(this.state, `${iface}.state`);
    return existsSync(f) ? readFileSync(f, 'utf8') : undefined;
  }

  /** the tc and ip commands run since <mark> (calls().length before) */
  calls(mark = 0): string[] {
    const f = join(this.root, 'calls.log');
    return existsSync(f)
      ? readFileSync(f, 'utf8')
          .split('\n')
          .filter((l) => l !== '')
          .slice(mark)
      : [];
  }

  syslog(): string[] {
    const f = join(this.root, 'syslog');
    return existsSync(f)
      ? readFileSync(f, 'utf8')
          .split('\n')
          .filter((l) => l !== '')
      : [];
  }

  /** the pretend tc and ip themselves, as someone at the router's shell */
  tc(...args: string[]): void {
    execFileSync(join(shared, 'bin/tc'), args, { env: this.env });
  }

  ip(...args: string[]): void {
    execFileSync(join(shared, 'bin/ip'), args, { env: this.env });
  }

  /** qdiscs the pretend kernel refuses from now on, as a missing module */
  refuse(kind: string): void {
    appendFileSync(join(this.root, 'refuse'), `${kind}\n`);
  }
}

/** what a start leaves: a CAKE each way, the download redirected to an ifb that's up */
function assertShaping(r: Router, iface: string, upKind = 'cake', downKind = 'cake'): void {
  const ifb = `ifb4${iface}`;
  const q = r.qdiscs(iface);
  assert.equal(q.root?.kind, upKind, `${iface}'s root`);
  assert.equal(q.ingress, true, `${iface}'s ingress qdisc`);
  assert.equal(q.redirect, ifb, `${iface}'s download redirect`);
  assert.equal(r.qdiscs(ifb).root?.kind, downKind, `${ifb}'s root`);
  assert.equal(r.ifbUp(ifb), true, `${ifb} up`);
  assert.notEqual(r.stateFile(iface), undefined, `${iface}'s state file`);
}

/** nothing of a queue left: no qdisc of its own, no redirect, no ifb, no state file */
function assertNothing(r: Router, iface: string): void {
  const q = r.qdiscs(iface);
  assert.equal(q.root, undefined, `${iface}'s root: ${JSON.stringify(q.root)}`);
  assert.equal(q.ingress, false, `${iface}'s ingress qdisc`);
  assert.equal(q.redirect, undefined, `${iface}'s redirect`);
  assert.equal(r.exists(`ifb4${iface}`), false, `ifb4${iface}`);
  assert.equal(r.stateFile(iface), undefined, `${iface}'s state file`);
}

/** the tc and ip commands since <mark> that changed <dev>'s qdiscs or its ifb */
function touched(r: Router, mark: number, dev: string): string[] {
  return r.calls(mark).filter((c) => /^(tc qdisc (add|del|replace)|tc filter add|ip link)/.test(c) && c.includes(` ${dev}`));
}

// each test has a pretend router of its own, so they run side by side
void describe('sqm-scripts', { concurrency: 8 }, () => {
  test('a start shapes both ways and says so', async () => {
    const r = new Router();
    r.sqm({ eth1: WAN });
    const run = await r.run('start');
    assert.equal(run.status, 0, run.out);
    assertShaping(r, 'eth1');
    assert.match(r.qdiscs('eth1').root?.args ?? '', /bandwidth 45000kbit .*overhead 44 mpu 84 .*ack-filter/);
    assert.match(r.qdiscs('ifb4eth1').root?.args ?? '', /bandwidth 650000kbit .*no-split-gso/);
    assert.ok(r.syslog().some((l) => l.includes('piece_of_cake.qos was started on eth1 successfully')));
  });

  test('multi-queue: one CAKE per queue, both ways', async () => {
    const r = new Router();
    r.sqm({ eth1: { ...WAN, use_mq: '1' } });
    assert.equal((await r.run('start')).status, 0);
    assertShaping(r, 'eth1', 'cake_mq', 'cake_mq');
  });

  test('multi-queue on a device with one queue (PPPoE): one CAKE up, one per CPU down', async () => {
    const r = new Router();
    r.dev('pppoe-wan', 1, 1492);
    r.sqm({ wan: { ...WAN, interface: 'pppoe-wan', use_mq: '1' } });
    assert.equal((await r.run('start')).status, 0);
    assertShaping(r, 'pppoe-wan', 'cake', 'cake_mq');
  });

  test('multi-queue on a kernel without cake_mq: one CAKE each way instead', async () => {
    const r = new Router();
    r.refuse('cake_mq');
    r.sqm({ eth1: { ...WAN, use_mq: '1' } });
    assert.equal((await r.run('start')).status, 0);
    assertShaping(r, 'eth1');
  });

  // MilkFlint's patch (100-propagate-startup-failures): it used to say "started successfully"
  for (const [what, options] of [
    ['piece_of_cake.qos', { eqdisc_opts: 'ack-filter bogus' }],
    ['layer_cake.qos', { script: 'layer_cake.qos', eqdisc_opts: 'bogus' }],
  ] as const) {
    test(`a word tc does not know in the upload options fails the start, and the log says so: ${what}`, async () => {
      const r = new Router();
      r.sqm({ eth1: { ...WAN, ...options } });
      assert.notEqual((await r.run('start')).status, 0, 'run.sh start fails');
      assert.equal(r.stateFile('eth1'), undefined);
      const log = r.syslog();
      assert.ok(
        log.some((l) => l.includes('failed to start on eth1')),
        log.join('\n'),
      );
      assert.ok(!log.some((l) => l.includes('started on eth1 successfully')));
    });
  }

  // MilkFlint's patch (110-report-a-queue-that-was-not-added): the redirect
  // after it works, so it used to say "started successfully"
  for (const [what, options] of [
    ['piece_of_cake.qos', {}],
    ['layer_cake.qos', { script: 'layer_cake.qos' }],
    ['simple.qos', { script: 'simple.qos', qdisc: 'fq_codel', eqdisc_opts: '' }],
    ['simple.qos with CAKE', { script: 'simple.qos' }],
    ['simplest.qos', { script: 'simplest.qos', qdisc: 'fq_codel', eqdisc_opts: '' }],
    ['simplest_tbf.qos', { script: 'simplest_tbf.qos', qdisc: 'fq_codel', eqdisc_opts: '' }],
  ] as const) {
    test(`a word tc does not know in the download options fails the start, and a stop still works: ${what}`, async () => {
      const r = new Router();
      r.sqm({ eth1: { ...WAN, ...options, iqdisc_opts: 'bogus' } });
      assert.notEqual((await r.run('start')).status, 0, 'run.sh start fails');
      const log = r.syslog();
      assert.ok(
        log.some((l) => l.includes('failed to start on eth1')),
        log.join('\n'),
      );
      assert.ok(!log.some((l) => l.includes('started on eth1 successfully')));
      assert.notEqual(r.qdiscs('eth1').root, undefined, 'uploads are still shaped');
      await r.run('stop');
      assertNothing(r, 'eth1');
      r.sqm({ eth1: { ...WAN, ...options, iqdisc_opts: '' } });
      const again = await r.run('start');
      assert.equal(again.status, 0, again.out);
      assert.ok(r.syslog().some((l) => l.includes('started on eth1 successfully')));
    });
  }

  test('download options tc refuses: no CAKE there, and the page says so', async () => {
    const r = new Router();
    const queue = { ...WAN, iqdisc_opts: 'bogus' };
    r.sqm({ eth1: queue });
    await r.run('start');
    assert.equal(r.qdiscs('ifb4eth1').root, undefined);
    const upload: CakeQdisc = { dev: 'eth1', kind: 'cake', options: { bandwidth: 45_000_000 / 8 } };
    assert.deepEqual(shapingProblems({ '.type': 'queue', '.name': 'eth1', ...queue }, [upload]), [
      'Downloads aren’t shaped: there’s no CAKE on ifb4eth1.',
    ]);
  });

  test('a start that fails on one queue: the others start, and run.sh fails', async () => {
    const r = new Router();
    r.sqm({ guest: { ...GUEST, eqdisc_opts: 'bogus' }, eth1: WAN });
    assert.notEqual((await r.run('start')).status, 0);
    assertShaping(r, 'eth1');
    assert.equal(r.stateFile('br-guest'), undefined);
  });

  test('a kernel without CAKE: the start fails before it changes the port', async () => {
    const r = new Router();
    r.refuse('cake');
    r.sqm({ eth1: WAN });
    assert.notEqual((await r.run('start')).status, 0);
    assert.equal(r.qdiscs('eth1').root, undefined);
    assert.equal(r.qdiscs('eth1').redirect, undefined);
  });

  test('settings put right after a failed start work at the next save', async () => {
    const r = new Router();
    r.sqm({ eth1: { ...WAN, iqdisc_opts: 'bogus' } });
    await r.run('start');
    r.sqm({ eth1: WAN });
    assert.equal((await r.initReload()).status, 0);
    assertShaping(r, 'eth1');
    await r.run('stop');
    assertNothing(r, 'eth1');
  });

  test('a save takes the new speed', async () => {
    const r = new Router();
    r.sqm({ eth1: WAN, guest: GUEST });
    await r.run('start');
    r.sqm({ eth1: WAN, guest: { ...GUEST, upload: '100000' } });
    assert.equal((await r.initReload()).status, 0);
    assertShaping(r, 'eth1');
    assertShaping(r, 'br-guest');
    assert.match(r.qdiscs('br-guest').root?.args ?? '', /bandwidth 100000kbit/);
  });

  test('a queue turned off or removed is stopped; one moved to another device starts there', async () => {
    const r = new Router();
    r.dev('eth2', 4);
    r.sqm({ eth1: WAN, guest: GUEST });
    await r.run('start');
    r.sqm({ eth1: { ...WAN, enabled: '0' }, guest: GUEST });
    await r.initReload();
    assertNothing(r, 'eth1');
    assertShaping(r, 'br-guest');
    r.sqm({ eth1: WAN });
    await r.initReload();
    assertShaping(r, 'eth1');
    assertNothing(r, 'br-guest');
    r.sqm({ eth1: { ...WAN, interface: 'eth2' } });
    await r.initReload();
    assertNothing(r, 'eth1');
    assertShaping(r, 'eth2');
  });

  test('two sections on one device: the first that is on runs', async () => {
    const r = new Router();
    r.sqm({ a: { ...WAN, upload: '1000' }, b: { ...WAN, upload: '2000' } });
    assert.equal((await r.run('start')).status, 0);
    assert.match(r.qdiscs('eth1').root?.args ?? '', /bandwidth 1000kbit/);
    r.sqm({ a: { ...WAN, upload: '1000', enabled: '0' }, b: { ...WAN, upload: '2000' } });
    await r.initReload();
    assert.match(r.qdiscs('eth1').root?.args ?? '', /bandwidth 2000kbit/);
  });

  test('an ifup starts what is set for its device, and nothing for another', async () => {
    const r = new Router();
    r.sqm({ eth1: WAN });
    await r.hotplug({ ACTION: 'ifup', INTERFACE: 'lan', DEVICE: 'br-lan' });
    assert.equal(r.stateFile('eth1'), undefined);
    await r.hotplug({ ACTION: 'ifup', INTERFACE: 'wan', DEVICE: 'eth1' });
    assertShaping(r, 'eth1');
  });

  test('an ifup on one device leaves the other queues as they are', async () => {
    const r = new Router();
    r.sqm({ eth1: WAN, guest: GUEST });
    await r.run('start');
    const mark = r.calls().length;
    await r.hotplug({ ACTION: 'ifup', INTERFACE: 'wan', DEVICE: 'eth1' });
    assert.deepEqual(touched(r, mark, 'br-guest'), []);
    assertShaping(r, 'eth1');
  });

  test('a PPPoE session made again by a reconnect is shaped again', async () => {
    const r = new Router();
    r.dev('pppoe-wan', 1, 1492);
    r.sqm({ wan: { ...WAN, interface: 'pppoe-wan' } });
    await r.run('start');
    r.gone('pppoe-wan');
    await r.hotplug({ ACTION: 'ifdown', INTERFACE: 'wan', DEVICE: 'pppoe-wan' });
    assert.equal(r.exists('ifb4pppoe-wan'), false);
    assert.equal(r.stateFile('pppoe-wan'), undefined);
    r.dev('pppoe-wan', 1, 1492);
    await r.hotplug({ ACTION: 'ifup', INTERFACE: 'wan', DEVICE: 'pppoe-wan' });
    assertShaping(r, 'pppoe-wan');
  });

  for (const [what, options] of [
    ['both ways', {}],
    ['a queue without a download', { download: '0' }],
    ['a queue without an upload (a guest network limiting only uploads)', { upload: '0' }],
  ] as const) {
    test(`a stop takes down everything: ${what}`, async () => {
      const r = new Router();
      r.sqm({ eth1: { ...WAN, ...options } });
      assert.equal((await r.run('start')).status, 0);
      assert.equal((await r.run('stop')).status, 0);
      assertNothing(r, 'eth1');
    });
  }

  test('a run waits for one in progress, then goes ahead', async () => {
    const r = new Router();
    r.sqm({ eth1: WAN });
    const lock = join(r.state, 'sqm-run.lock');
    mkdirSync(lock);
    writeFileSync(join(lock, 'pid'), '99999\n');
    const run = r.run('start');
    const until = Date.now() + 8000;
    while (Date.now() < until && !r.syslog().some((l) => l.includes('Unable to get run lock')))
      await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(r.stateFile('eth1'), undefined, 'nothing started while the lock was held');
    rmSync(lock, { recursive: true });
    assert.equal((await run).status, 0);
    assertShaping(r, 'eth1');
  });

  // the page and its options are written for these: a new sqm-scripts that drops one must not pass unseen
  test('the scripts read every option the Smart Queue page writes', () => {
    const src = readFileSync(join(tree, 'src/run-openwrt.sh'), 'utf8');
    const read = new Set([...src.matchAll(/config_get "\$section" (\w+)\)/g)].map((m) => m[1]));
    const page = readFileSync(fileURLToPath(new URL('../src/features/sqm/advanced.ts', import.meta.url)), 'utf8');
    const written = [...page.matchAll(/^\s*put\('(\w+)'/gm)].map((m) => m[1]);
    assert.ok(written.length > 5, written.join(' '));
    assert.deepEqual(
      written.filter((o) => !read.has(o)),
      [],
    );
  });
});
