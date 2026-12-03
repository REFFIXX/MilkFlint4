// rpcd plugin for the "lcd-setup" feature: reports live front-panel device and service status.
'use strict';

import { stat } from 'fs';
import { connect } from 'ubus';

function lcd_status() {
	const fb_present = stat('/dev/fb0') != null;
	let service_running = false;
	const bus = connect();
	if (bus) {
		const svc = bus.call('service', 'list', { name: 'milkflint4-lcd-splash' });
		for (let n, inst in svc?.['milkflint4-lcd-splash']?.instances ?? {}) {
			if (inst?.running == true) {
				service_running = true;
				break;
			}
		}
		bus.disconnect();
	}
	return { fb_present, service_running };
}

return {
	'milkflint.lcd': {
		status: { call: lcd_status }
	}
};
