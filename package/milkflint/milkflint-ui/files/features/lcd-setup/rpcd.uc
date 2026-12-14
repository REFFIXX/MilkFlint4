// rpcd plugin for the "lcd-setup" feature: reports the upstream DRM panel and service status.
'use strict';

import { stat } from 'fs';
import { connect } from 'ubus';

function lcd_status() {
	const display_present = stat('/dev/dri/card0') != null;
	let service_running = false;
	let locked = false;
	let saw_view = false;
	const bus = connect();
	if (bus) {
		const svc = bus.call('service', 'list', { name: 'glinet-panel-ui' });
		for (let n, inst in svc?.['glinet-panel-ui']?.instances ?? {}) {
			if (inst?.running == true) {
				service_running = true;
				break;
			}
		}
		// The idle clock and a dark panel both report locked. On is a page someone can swipe.
		if (service_running) {
			const view = bus.call('lvgl', 'status', {});
			if (type(view) == 'object') {
				saw_view = true;
				locked = view.locked == true;
			}
		}
		bus.disconnect();
	}
	let mode = 'off';
	if (service_running)
		mode = (saw_view && locked) ? 'idle' : 'on';
	return { display_present: display_present, service_running: service_running, mode: mode };
}

function lcd_mode(req) {
	const action = req.args?.action;
	if (action != 'on' && action != 'off' && action != 'idle')
		return { ok: false, ...lcd_status() };
	// The same script Schedules runs. The action is one of three literals.
	const rc = system(`/usr/libexec/milkflint/lcd-ctl ${action} >/dev/null 2>&1`);
	return { ok: rc == 0, ...lcd_status() };
}

return {
	'milkflint.lcd': {
		status: { call: lcd_status },
		mode: {
			call: lcd_mode,
			args: { action: '' }
		}
	}
};
