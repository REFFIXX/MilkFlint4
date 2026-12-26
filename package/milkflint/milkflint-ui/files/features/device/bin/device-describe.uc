// What router is this: its ports, radios, memory and sensors, from what OpenWrt
// itself wrote down in /etc/board.json and what the kernel says now. Every page
// asks here, so no page knows a chip or a port name by itself.
// Plain data in and out: router-tests/device.uc runs it for every router that
// OpenWrt supports.
'use strict';

const GENERATIONS = [ [ 'eht', 7 ], [ 'he', 6 ], [ 'vht', 5 ], [ 'ht', 4 ] ];

function names(value) {
	if (type(value) == 'array')
		return filter(value, (v) => type(v) == 'string' && length(v));
	return filter(split(value ?? '', /[ \t]+/), length);
}

// eth0.2 is VLAN 2 of eth0; a name such as 2g5-sfp or eth1 is itself
function base(device) {
	const m = match(device, /^(.+)\.[0-9]+$/);
	return m ? m[1] : device;
}

// A network that is a modem or another chip inside the router is no socket.
function is_socket(device) {
	return !match(device, /^\/dev\/|^(wwan|usb|modem|wlan|wifi|ppp|dsl|ptm|atm|nas|br-)/);
}

// "lan3" is LAN 3 and "wan" is WAN; what the maker printed is in the router's own file
function label(device, role, order) {
	let m;
	if (role == 'wan' && match(device, /^(wan|internet|uplink|eth[0-9]+|ethernet[0-9]*|switch[0-9]*|lan)$/))
		return 'WAN';
	if ((m = match(device, /^(lan|wan|sfp|port|poe|game|dmz|iptv)[-_]?([0-9]*)$/)) != null)
		return trim(`${m[1] == 'port' ? 'Port' : m[1] == 'game' ? 'Game' : uc(m[1])} ${m[2]}`);
	if ((m = match(device, /^sfp[-+_]?(lan|wan)$/)) != null)
		return `SFP ${uc(m[1])}`;
	if (role == 'lan' && order == null && match(device, /^eth[0-9]+$/))
		return 'LAN';
	return device;
}

// The old way: one network card behind a switch that swconfig programs. Its
// sockets have a number and no device, and the kernel cannot tell them apart.
function switch_ports(board) {
	const out = [];
	for (let name, sw in board.switch ?? {}) {
		const count = {};
		for (let p in sw.ports ?? []) {
			if (p.device != null || p.role == null)
				continue;
			count[p.role] = (count[p.role] ?? 0) + 1;
			push(out, { switch: name, num: p.num, role: p.role, index: p.index ?? count[p.role] });
		}
		for (let p in out)
			if (p.switch == name) {
				p.device = `${name}:${p.num}`;
				p.kind = 'switch';
				p.label = count[p.role] > 1 ? `${uc(p.role)} ${p.index}` : uc(p.role);
			}
	}
	// a powerline or DSL side of the switch is not a socket for a cable of the house
	for (let p in out)
		p.role = p.role in [ 'wan', 'lan' ] ? p.role : 'other';
	return sort(out, (a, b) => a.role == b.role ? a.index - b.index : a.role == 'wan' ? -1 : 1);
}

// lan2 before lan10
function natural(a, b) {
	const x = match(a, /^(.*[^0-9])?([0-9]+)$/), y = match(b, /^(.*[^0-9])?([0-9]+)$/);
	if (x && y && x[1] == y[1])
		return +x[2] - +y[2];
	return a < b ? -1 : a > b ? 1 : 0;
}

// Two sockets must not have one name: two switches both start at LAN 1, and
// some routers have two internet ports.
function distinct(list) {
	const used = {};
	for (let p in list)
		used[p.label] = (used[p.label] ?? 0) + 1;
	const number = {};
	for (let p in list) {
		if (used[p.label] < 2)
			continue;
		const word = replace(p.label, / [0-9]+$/, '');
		number[word] = (number[word] ?? 0) + 1;
		while (used[`${word} ${number[word]}`] == 1)
			number[word]++;
		p.label = `${word} ${number[word]}`;
	}
	return list;
}

/**
 * The sockets on the case. `devices` is what the kernel has now:
 * { eth0: { dsa: false, physical: true, max: 1000 } }.
 */
export function ports(board, devices, own) {
	const out = [], seen = {};
	const old = switch_ports(board);
	const behind = {};
	for (let name, sw in board.switch ?? {})
		for (let p in sw.ports ?? [])
			if (p.device != null)
				behind[base(p.device)] = true;

	const add = (device, role, order) => {
		if (seen[device] || behind[device] || !is_socket(device))
			return;
		seen[device] = true;
		const live = devices?.[device];
		push(out, {
			device, role,
			label: label(device, role, order),
			kind: live?.dsa ? 'dsa' : 'nic',
			present: devices == null || live != null,
			max: live?.max
		});
	};
	for (let role in [ 'wan', ...filter(keys(board.network ?? {}), (r) => r != 'wan') ]) {
		const net = board.network?.[role];
		if (!net)
			continue;
		const list = length(net.ports) ? names(net.ports) : names(net.device);
		for (let i = 0; i < length(list); i++)
			add(base(list[i]), role == 'lan' || role == 'wan' ? role : match(role, /^wan/) ? 'wan' : 'other', length(list) > 1 ? i + 1 : null);
	}
	// The ports of a big switch, which only the kernel lists, and a network card
	// that somebody added, on a PC for example
	for (let device in sort(keys(devices ?? {}), natural))
		if (devices[device].dsa)
			add(device, 'lan', 1);
		else if (devices[device].physical && !devices[device].conduit)
			add(device, 'other');

	for (let p in own?.ports ?? [])
		for (let q in out)
			if (q.device == p.device)
				for (let k in [ 'label', 'case', 'max', 'chip' ])
					q[k] = k == 'max' ? (q.max ?? p.max) : (p[k] ?? q[k]);
	if (length(own?.ports))
		sort(out, (a, b) => (a.case ?? 100) - (b.case ?? 100));
	return distinct([ ...out, ...old ]);
};

/** How the router reaches the internet out of the box. */
function internet(board, list) {
	const wan = board.network?.wan;
	if (board.dsl || match(wan?.device ?? '', /^(dsl|ptm|atm|nas)/))
		return 'dsl';
	if (match(wan?.device ?? '', /^(\/dev\/|usb|wwan|modem)/) || match(wan?.protocol ?? '', /^(qmi|mbim|ncm|3g|modemmanager)$/))
		return 'modem';
	return length(filter(list, (p) => p.role == 'wan')) ? 'port' : 'none';
}

/** One entry for each band of each radio, as OpenWrt's own first start sees them. */
export function radios(board) {
	const out = [];
	for (let phy, w in board.wlan ?? {}) {
		const info = w?.info;
		if (type(info) != 'object')
			continue;
		const parts = length(info.radios) ? info.radios : [ { bands: info.bands } ];
		for (let part in parts) {
			const bands = [];
			for (let id in [ '2G', '5G', '6G', '60G' ]) {
				if (part.bands?.[id] == null)
					continue;
				const b = info.bands?.[id] ?? {};
				let gen = 0;
				for (let g in GENERATIONS)
					if (b[g[0]]) {
						gen = g[1];
						break;
					}
				push(bands, { band: lc(id), generation: gen, width: b.max_width ?? 20 });
			}
			if (length(bands))
				push(out, { phy, radio: part.index, path: w.path, bands, tx: info.antenna_tx, rx: info.antenna_rx });
		}
	}
	return out;
};

export function describe(input) {
	const board = input.board ?? {};
	const has_switch = length(board.switch) > 0;
	const list = ports(board, input.devices, input.own);
	return {
		model: input.own?.name ?? board.model?.name ?? board.model?.id ?? 'OpenWrt',
		board: board.model?.id,
		switching: has_switch ? 'swconfig' : length(filter(list, (p) => p.kind == 'dsa')) ? 'dsa' : 'none',
		ports: list,
		internet: internet(board, list),
		radios: radios(board),
		memory: input.memory,
		storage: input.storage,
		sensors: input.sensors ?? { temperature: false, fan: false },
		display: input.own?.display == true,
		usb: input.usb ?? false,
		wpad: input.wpad ?? {},
		packages: input.packages ?? {},
		quirks: input.own?.quirks ?? []
	};
};
