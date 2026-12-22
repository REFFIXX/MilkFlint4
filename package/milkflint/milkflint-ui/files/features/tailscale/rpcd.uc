// Tailscale. The package is in the image; the daemon stays off until this
// page turns it on. Login tells Tailscale not to replace the router's DNS
// and not to accept other nodes' routes. Exit node and subnet routes stay
// on the command line.
'use strict';

import { access, popen } from 'fs';

function sh(cmd) {
	const p = popen(cmd, 'r');
	if (!p)
		return '';
	const v = trim(p.read('all') ?? '');
	p.close();
	return v;
}

function installed() {
	return access('/usr/sbin/tailscale', 'x') == true;
}

function service_enabled() {
	return system('/etc/init.d/tailscale enabled >/dev/null 2>&1') == 0;
}

function running() {
	return system('pidof tailscaled >/dev/null 2>&1') == 0;
}

function https_url(text) {
	if (type(text) != 'string' || text == '')
		return '';
	const m = match(text, /https:\/\/[^ \t\r\n<>"')\],;]+/);
	if (!m)
		return '';
	const url = m[0];
	return substr(url, 0, 8) == 'https://' ? url : '';
}

function first_ip(ips) {
	if (type(ips) != 'array')
		return '';
	let v6 = '';
	for (let ip in ips) {
		if (type(ip) != 'string' || ip == '')
			continue;
		if (match(ip, /^\d+\.\d+\.\d+\.\d+$/))
			return ip;
		if (v6 == '')
			v6 = ip;
	}
	return v6;
}

function read_state() {
	const raw = sh('tailscale status --json 2>/dev/null || true');
	let data = null;
	if (raw != '') {
		try {
			data = json(raw);
		}
		catch (e) {
			data = null;
		}
	}
	let state = 'starting';
	let name = '';
	let ip = '';
	let url = '';
	if (type(data) == 'object') {
		const backend = data.BackendState ?? '';
		if (backend == 'Running')
			state = 'connected';
		else if (backend == 'NeedsLogin' || backend == 'NeedsMachineAuth')
			state = 'login';
		else if (backend == 'Stopped')
			state = 'stopped';
		url = https_url(data.AuthURL ?? '');
		const self = data.Self;
		if (type(self) == 'object') {
			const dns = self.DNSName ?? '';
			if (type(dns) == 'string' && dns != '')
				name = replace(dns, /\.$/, '');
			else if (type(self.HostName) == 'string')
				name = self.HostName;
			ip = first_ip(self.TailscaleIPs);
		}
		if (ip == '')
			ip = first_ip(data.TailscaleIPs);
	}
	return { state, name, ip, url };
}

function status() {
	const on = installed() && service_enabled();
	let state = 'off';
	let name = '';
	let ip = '';
	let url = '';
	if (on && running()) {
		const live = read_state();
		state = live.state;
		name = live.name;
		ip = live.ip;
		url = live.url;
	} else if (on) {
		state = 'stopped';
	}
	return {
		installed: installed(),
		enabled: on,
		running: on && running(),
		state,
		name,
		ip,
		url,
	};
}

function ensure_started() {
	system('/etc/init.d/tailscale enable >/dev/null 2>&1');
	if (!running()) {
		system('/etc/init.d/tailscale start >/dev/null 2>&1');
		sh('i=0; while [ "$i" -lt 8 ]; do pidof tailscaled >/dev/null 2>&1 && exit 0; i=$((i+1)); sleep 1; done; exit 0');
	}
}

function set_enabled(on) {
	if (!installed())
		return status();
	if (on) {
		ensure_started();
	} else {
		if (running())
			system('timeout 8 tailscale down >/dev/null 2>&1 || true');
		system('/etc/init.d/tailscale stop >/dev/null 2>&1');
		system('/etc/init.d/tailscale disable >/dev/null 2>&1');
	}
	return status();
}

function login() {
	if (!installed())
		return status();
	ensure_started();
	let out = status();
	if (out.state == 'connected')
		return out;
	// Safe on a router: do not take Tailscale's DNS or other nodes' routes,
	// and do not offer this router as an exit node. Runs only to join.
	const text = sh('tailscale up --accept-dns=false --accept-routes=false --ssh=false --advertise-exit-node=false --timeout=8s 2>&1 || true');
	out = status();
	if (out.url == '')
		out.url = https_url(text);
	return out;
}

function logout() {
	if (running())
		system('timeout 8 tailscale logout >/dev/null 2>&1 || true');
	return status();
}

return {
	'milkflint.tailscale': {
		status: {
			call: function() {
				return status();
			},
		},
		set_enabled: {
			args: { enabled: false },
			call: function(req) {
				return set_enabled(req.args.enabled ? true : false);
			},
		},
		login: {
			call: function() {
				return login();
			},
		},
		logout: {
			call: function() {
				return logout();
			},
		},
	},
};
