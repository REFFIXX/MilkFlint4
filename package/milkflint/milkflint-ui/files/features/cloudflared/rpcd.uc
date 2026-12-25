// Cloudflare Tunnel. cloudflared is not in the image: the page installs it.
// The tunnel runs from a token made in the Cloudflare dashboard. The token is
// kept in a file only root can read and is never returned to the browser.
'use strict';

import { access, chmod, mkdir, open, popen, readfile, rename, stat, unlink } from 'fs';
import { cursor } from 'uci';

const PROG = '/usr/bin/cloudflared';
const INIT = '/etc/init.d/milkflint-cloudflared';
const TOKEN = '/etc/milkflint/cloudflared.token';
const READY = 'http://127.0.0.1:20250/ready';
const INSTALL_PID = '/var/run/milkflint-cloudflared-install.pid';
const INSTALL_OUT = '/tmp/milkflint-cloudflared-install.log';

function sh(cmd) {
	const p = popen(cmd, 'r');
	if (!p)
		return '';
	const v = trim(p.read('all') ?? '');
	p.close();
	return v;
}

function parse(text) {
	try {
		return json(text);
	}
	catch (e) {
		return null;
	}
}

// The token is base64 of {"a": account, "t": tunnel id, "s": secret}.
// Returns the tunnel's id, which is not a secret, or null for anything else.
function tunnel_of(token) {
	if (type(token) != 'string' || length(token) > 4096 || !match(token, /^[A-Za-z0-9+\/]+=*$/))
		return null;
	const raw = b64dec(token);
	const data = raw != null ? parse(raw) : null;
	if (type(data) != 'object')
		return null;
	for (let key in [ 'a', 't', 's' ])
		if (type(data[key]) != 'string' || data[key] == '')
			return null;
	return match(data.t, /^[0-9A-Fa-f-]{36}$/) ? data.t : null;
}

function installed() {
	return access(PROG, 'x') == true;
}

function installing() {
	const pid = trim(readfile(INSTALL_PID) ?? '');
	return match(pid, /^[0-9]+$/) != null && stat(`/proc/${pid}`) != null;
}

function install_error() {
	const out = readfile(INSTALL_OUT);
	if (out == null)
		return '';
	const errors = filter(split(out, '\n'), (l) => index(l, 'ERROR:') == 0);
	return substr(trim(length(errors) ? join('\n', errors) : out), -600);
}

function enabled() {
	return cursor().get('milkflint', 'cloudflared', 'enabled') == '1';
}

function running() {
	const svc = parse(sh(`ubus call service list '{"name":"milkflint-cloudflared"}' 2>/dev/null`));
	for (let name, inst in svc?.['milkflint-cloudflared']?.instances ?? {})
		if (inst.running == true)
			return true;
	return false;
}

function connections() {
	const n = parse(sh(`curl -s -m 2 ${READY}`))?.readyConnections;
	return type(n) == 'int' ? n : 0;
}

// The newest error in the log, unless it is older than the token in use.
// An indented line and "Please try" are advice that follows an error, and the
// empty config file is the init script's own.
function last_error() {
	const since = stat(TOKEN)?.mtime ?? 0;
	const lines = split(sh(`ubus list log >/dev/null 2>&1 && logread -e cloudflared | grep ' ERR ' | tail -n 40`), '\n');
	for (let i = length(lines) - 1; i >= 0; i--) {
		const m = match(lines[i], /([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})Z ERR ([^ ].*)$/);
		if (!m || index(m[7], 'Please try ') == 0 || index(m[7], 'Configuration file ') == 0)
			continue;
		const at = timegm({ year: +m[1], mon: +m[2], mday: +m[3], hour: +m[4], min: +m[5], sec: +m[6] });
		if (at < since)
			break;
		return { time: at, text: substr(replace(m[7], /eyJ[A-Za-z0-9+\/=_-]{20,}/g, '(token)'), 0, 400) };
	}
	return null;
}

function status() {
	const token = trim(readfile(TOKEN) ?? '');
	const on = enabled();
	const live = on && running();
	const count = live ? connections() : 0;
	const error = on ? last_error() : null;
	const busy = installing();
	let state = 'off';
	if (count > 0)
		state = 'connected';
	else if (live)
		state = error ? 'failing' : 'starting';
	else if (on)
		state = 'stopped';
	return {
		installed: installed(),
		installing: busy,
		install_error: busy || installed() ? '' : install_error(),
		enabled: on,
		has_token: token != '',
		tunnel: tunnel_of(token) ?? '',
		state,
		connections: count,
		error_time: error?.time ?? 0,
		error_text: error?.text ?? '',
	};
}

// What a change answers: the status, and why it was refused if it was.
function reply(refused) {
	return { ...status(), refused: refused ?? '' };
}

function save_enabled(on) {
	const file = open('/etc/config/milkflint', 'a');
	file?.close();
	const c = cursor();
	c.set('milkflint', 'cloudflared', 'cloudflared');
	c.set('milkflint', 'cloudflared', 'enabled', on ? '1' : '0');
	return c.commit('milkflint') == true;
}

function set_enabled(on) {
	if (on && !installed())
		return reply('missing');
	if (on && tunnel_of(trim(readfile(TOKEN) ?? '')) == null)
		return reply('no_token');
	if (!save_enabled(on))
		return reply('write');
	if (on)
		system(`${INIT} enable >/dev/null 2>&1`);
	system(`${INIT} ${on ? 'restart' : 'stop'} >/dev/null 2>&1`);
	return reply();
}

function write_token(token) {
	mkdir('/etc/milkflint', 0o700);
	chmod('/etc/milkflint', 0o700);
	const tmp = `${TOKEN}.tmp`;
	unlink(tmp);
	const f = open(tmp, 'w', 0o600);
	if (!f)
		return false;
	const wrote = f.write(`${token}\n`) == length(token) + 1;
	if (f.close() != true || !wrote || !chmod(tmp, 0o600) || system([ 'fsync', tmp ]) != 0 || !rename(tmp, TOKEN)) {
		unlink(tmp);
		return false;
	}
	return true;
}

// An empty token removes the saved one and turns the tunnel off. A token that
// is not one leaves the saved one as it was.
function set_token(raw) {
	const token = type(raw) == 'string' ? trim(raw) : null;
	if (token == '') {
		const off = set_enabled(false);
		if (off.refused != '')
			return off;
		unlink(TOKEN);
		return reply(stat(TOKEN) ? 'write' : '');
	}
	if (tunnel_of(token) == null)
		return reply('bad_token');
	if (!write_token(token))
		return reply('write');
	if (enabled())
		system(`${INIT} restart >/dev/null 2>&1`);
	return reply();
}

function install() {
	if (installed() || installing())
		return reply();
	unlink(INSTALL_OUT);
	system('/usr/libexec/milkflint/cloudflared-install </dev/null >/dev/null 2>&1 &');
	// the job may not have written its pid yet
	return { ...reply(), installing: true };
}

return {
	'milkflint.cloudflared': {
		status: {
			call: function() {
				return status();
			},
		},
		set_enabled: {
			args: { enabled: false },
			call: function(req) {
				return set_enabled(req.args.enabled == true);
			},
		},
		set_token: {
			args: { token: '' },
			call: function(req) {
				return set_token(req.args.token);
			},
		},
		install: {
			call: function() {
				return install();
			},
		},
	},
};
