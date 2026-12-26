// The fan of Performance Tuning, on a copy of what the kernel of a Flint 4 shows in /sys:
//   ucode milkflint/router-tests/fan.uc DIR      (DIR is empty; run-plugins.sh runs it)
'use strict';

import { mkdir, readfile, writefile } from 'fs';
import * as fan from '/usr/libexec/milkflint/fan.uc';

const sys = ARGV[0];
let failed = false;
function check(what, ok) {
	print(ok ? 'ok' : 'not ok', ` - ${what}\n`);
	failed = failed || !ok;
}

check('a router without a fan has none', fan.status(sys) == null && !fan.set([ 50, 65, 80 ], sys));

for (let d in [ '', '/class', '/class/thermal', '/class/thermal/thermal_zone0', '/class/thermal/cooling_device0',
                '/class/thermal/cooling_device1', '/class/hwmon', '/class/hwmon/hwmon1' ])
	mkdir(sys + d);
const zone = `${sys}/class/thermal/thermal_zone0`;
const trips = [ [ 'critical', 125 ], [ 'hot', 120 ], [ 'active', 110 ], [ 'active', 80 ], [ 'active', 60 ], [ 'active', 40 ] ];
writefile(`${zone}/type`, 'cpu-thermal\n');
for (let i, t in trips) {
	writefile(`${zone}/trip_point_${i}_type`, `${t[0]}\n`);
	writefile(`${zone}/trip_point_${i}_temp`, `${t[1] * 1000}\n`);
}
writefile(`${sys}/class/thermal/cooling_device0/type`, 'mt7996_phy0.0\n');
writefile(`${sys}/class/thermal/cooling_device1/type`, 'pwm-fan\n');
writefile(`${sys}/class/thermal/cooling_device1/cur_state`, '1\n');
writefile(`${sys}/class/hwmon/hwmon1/name`, 'pwmfan\n');
writefile(`${sys}/class/hwmon/hwmon1/fan1_input`, '2100\n');
const now = () => join(' ', map(trips, (t, i) => int(+trim(readfile(`${zone}/trip_point_${i}_temp`)) / 1000)));

check('it reads the fan of a new router', sprintf('%J', fan.status(sys)) == sprintf('%J', { temps: fan.DEFAULT, level: 1, rpm: 2100 }));
check('it sets the three speeds, and not the emergency stop', fan.set([ 45, 55, 70 ], sys) && now() == '125 120 70 55 45 40');
check('it goes back to the board\'s own', fan.set(fan.DEFAULT, sys) && now() == '125 120 110 80 60 40');
check('good temperatures', join(' ', fan.parse(50, '65', 80)) == '50 65 80');
for (let bad in [ [ 40, 65, 80 ], [ 61, 80, 110 ], [ 50, 52, 80 ], [ 50, 81, 110 ], [ 50, 65, 111 ], [ 50, 65 ], [ '5x', 65, 80 ], [ null, null, null ] ])
	check(`it refuses ${sprintf('%J', bad)}`, fan.parse(...bad) == null);
exit(failed ? 1 : 0);
