#!/usr/bin/env ucode
// netifd's protocol "amneziawg": OpenWrt's wireguard.uc (wireguard-tools) for
// AmneziaWG. The same options and the same peer sections (wireguard_<name>),
// so a tunnel changes between the two by its proto alone, plus awg_*: how
// AmneziaWG disguises its packets. All of them but Jc, Jmin and Jmax have to
// be the server's.
'use strict';

import * as fs from 'fs';

const AWG = '/usr/bin/awg';

const NUMBER = /^[0-9]{1,5}$/;
const RANGE = /^[0-9]{1,10}(-[0-9]{1,10})?$/;
const KEY = /^[A-Za-z0-9+\/]{43}=$/;
const PACKET = /^[A-Za-z0-9<> ]+$/;
const SWITCH = /^(on|off|0|1)$/;

// uci option: [ awg's name for it, what it looks like ]. awg refuses the
// whole configuration for one bad value.
const DISGUISE = {
	awg_jc: [ 'Jc', NUMBER ],
	awg_jmin: [ 'Jmin', NUMBER ],
	awg_jmax: [ 'Jmax', NUMBER ],
	awg_s1: [ 'S1', NUMBER ],
	awg_s2: [ 'S2', NUMBER ],
	awg_s3: [ 'S3', NUMBER ],
	awg_s4: [ 'S4', NUMBER ],
	awg_h1: [ 'H1', RANGE ],
	awg_h2: [ 'H2', RANGE ],
	awg_h3: [ 'H3', RANGE ],
	awg_h4: [ 'H4', RANGE ],
	awg_i1: [ 'I1', PACKET ],
	awg_i2: [ 'I2', PACKET ],
	awg_i3: [ 'I3', PACKET ],
	awg_i4: [ 'I4', PACKET ],
	awg_i5: [ 'I5', PACKET ],
	awg_header_protection_key: [ 'HeaderProtectionKey', KEY ],
	awg_content_padding_addition: [ 'ContentPaddingAddition', RANGE ],
	awg_rekey_after_time: [ 'RekeyAfterTime', RANGE ],
	awg_rekey_timeout: [ 'RekeyTimeout', RANGE ],
	awg_reject_after_time: [ 'RejectAfterTime', RANGE ],
	awg_keepalive_timeout: [ 'KeepaliveTimeout', RANGE ],
	awg_max_handshake_attempts: [ 'MaxHandshakeAttempts', RANGE ],
	awg_random_trailers: [ 'RandomTrailers', SWITCH ],
	awg_disable_cookies: [ 'DisableCookies', SWITCH ],
};

function say(iface, ...what) {
	warn('amneziawg: ', iface, ': ', ...what, '\n');
}

function link_exists(iface) {
	return fs.access(`/sys/class/net/${iface}`);
}

function to_array(val) {
	return type(val) == 'array' ? val : filter(split(trim(`${val ?? ''}`), /\s+/), (v) => v != '');
}

function parse_address(addr) {
	const parts = split(addr, '/');
	const v6 = index(addr, ':') >= 0;
	return { v6, address: parts[0], mask: parts[1] ?? (v6 ? '128' : '32') };
}

function is_literal(host) {
	return match(host, /^[0-9.]+$/) != null || index(host, ':') >= 0;
}

// awg gives up on the whole configuration for a name that does not resolve
function resolves(host) {
	if (is_literal(host))
		return true;
	if (!match(host, /^[A-Za-z0-9._-]+$/))
		return false;
	const proc = fs.popen([ 'nslookup', host ], 'r');
	const out = proc?.read('all') ?? '';
	proc?.close();
	return index(out, 'Name:') >= 0;
}

// OpenWrt's watchdog for WireGuard: it looks an endpoint's name up again and
// again, also one that did not resolve at boot. It runs "wg", which is awg here.
function watchdog_stop(iface) {
	system([ 'ubus', '-S', 'call', 'service', 'delete', sprintf('%J', { name: `amneziawg_watchdog_${iface}` }) ]);
}

function watchdog_start(iface) {
	system([ 'ubus', 'call', 'service', 'set', sprintf('%J', {
		name: `amneziawg_watchdog_${iface}`,
		instances: {
			main: {
				command: [ '/usr/bin/wireguard_watchdog', iface ],
				env: { PATH: '/usr/lib/amneziawg:/usr/sbin:/usr/bin:/sbin:/bin' },
				respawn: [ '3600', '1', '10' ],
				stdout: true,
				stderr: true
			}
		}
	}) ]);
}

function load_peers(cursor, iface) {
	const peers = [];
	cursor.foreach('network', `wireguard_${iface}`, (p) => {
		if (p.disabled != '1')
			push(peers, p);
	});
	return peers;
}

function peer_config(iface, peer, link, metric) {
	const name = `peer ${peer['.name']}`;
	if (!match(peer.public_key ?? '', KEY)) {
		say(iface, name, ' has no usable public key, skipping it');
		return '';
	}
	let out = `\n[Peer]\nPublicKey=${peer.public_key}\n`;
	if (peer.preshared_key) {
		if (match(peer.preshared_key, KEY))
			out += `PresharedKey=${peer.preshared_key}\n`;
		else
			say(iface, name, ': omitting a preshared key that is not a key');
	}
	const host = peer.endpoint_host;
	if (host) {
		const port = `${peer.endpoint_port ?? '51820'}`;
		if (!match(port, NUMBER) || +port < 1 || +port > 65535)
			say(iface, name, ': omitting the endpoint, its port is not a port');
		else if (!resolves(host))
			say(iface, name, ': the endpoint does not resolve yet');
		else
			out += `Endpoint=${index(host, ':') >= 0 ? `[${host}]` : host}:${port}\n`;
	}
	const allowed = filter(to_array(peer.allowed_ips), (a) => match(a, /^[0-9A-Fa-f.:]+(\/[0-9]+)?$/));
	if (length(allowed))
		out += `AllowedIPs=${join(', ', allowed)}\n`;
	if (peer.route_allowed_ips == '1') {
		for (let a in map(allowed, parse_address)) {
			const route = { target: a.address, netmask: a.mask };
			if (metric)
				route.metric = metric;
			push(a.v6 ? link.routes6 : link.routes, route);
		}
	}
	if (match(`${peer.persistent_keepalive ?? ''}`, NUMBER) && +peer.persistent_keepalive <= 65535)
		out += `PersistentKeepalive=${peer.persistent_keepalive}\n`;
	return out;
}

function proto_setup(proto) {
	const iface = proto.iface;
	const config = proto.config;

	if (!match(config.private_key ?? '', KEY)) {
		say(iface, 'it has no usable private key');
		proto.setup_failed();
		return;
	}
	if (!link_exists(iface) && system([ 'ip', 'link', 'add', 'dev', iface, 'type', 'amneziawg' ]) != 0) {
		say(iface, 'the kernel has no AmneziaWG (kmod-amneziawg)');
		proto.setup_failed();
		return;
	}
	if (config.mtu)
		system([ 'ip', 'link', 'set', 'mtu', int(config.mtu), 'dev', iface ]);

	let conf = `[Interface]\nPrivateKey=${config.private_key}\n`;
	if (config.listen_port)
		conf += sprintf('ListenPort=%d\n', int(config.listen_port));
	if (match(`${config.fwmark ?? ''}`, /^[0-9A-Fa-fx]+$/))
		conf += `FwMark=${config.fwmark}\n`;
	for (let option, how in DISGUISE) {
		const value = config[option];
		if (value == null || value == '')
			continue;
		if (match(`${value}`, how[1]))
			conf += `${how[0]}=${value}\n`;
		else
			say(iface, 'omitting ', option, ', which is not a value for ', how[0]);
	}

	const link = { ifname: iface, ipaddr: [], ip6addr: [], routes: [], routes6: [] };
	for (let peer in config.peers)
		conf += peer_config(iface, peer, link, int(config.metric));

	const proc = fs.popen([ AWG, 'syncconf', iface, '/dev/stdin' ], 'w');
	proc?.write(conf);
	if (proc?.close() !== 0) {
		say(iface, 'awg refused the settings');
		proto.setup_failed();
		return;
	}
	system([ 'ip', 'link', 'set', 'up', 'dev', iface ]);

	for (let a in map(to_array(config.addresses), parse_address))
		push(a.v6 ? link.ip6addr : link.ipaddr, { ipaddr: a.address, mask: a.mask });
	for (let k in [ 'ipaddr', 'ip6addr', 'routes', 'routes6' ])
		if (!length(link[k]))
			delete link[k];

	if (config.nohostroute != '1') {
		const show = fs.popen([ AWG, 'show', iface, 'endpoints' ]);
		for (let line in split(show?.read('all') ?? '', '\n')) {
			const m = match(line, /\t\[?([0-9.:a-f]+)\]?:([0-9]+)$/);
			if (m)
				proto.add_host_dependency(m[1], config.tunlink);
		}
		show?.close();
	}

	proto.update_link(true, link);

	watchdog_stop(iface);
	if (config.watchdog == '1' && length(filter(config.peers, (p) => p.endpoint_host && !is_literal(p.endpoint_host))))
		watchdog_start(iface);
}

function proto_teardown(proto) {
	watchdog_stop(proto.iface);
	if (link_exists(proto.iface))
		system([ 'ip', 'link', 'del', 'dev', proto.iface ]);
	proto.update_link(false);
}

netifd.add_proto({
	available: true,
	no_proto_task: true,
	'renew-handler': true,
	name: 'amneziawg',

	config: function(ctx) {
		return { ...ctx.data, peers: load_peers(ctx.uci, ctx.section) };
	},

	setup: proto_setup,
	teardown: proto_teardown,
	renew: proto_setup
});
