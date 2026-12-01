// Read the DDNS service list without returning passwords or token material.
'use strict';

import { cursor } from 'uci';

return {
	'milkflint.dynamic_dns': {
		get: {
			call: function() {
				const services = [];
				cursor().foreach('ddns', 'service', function(section) {
					const safe = {};
					for (let key in section) {
						if (key == 'password')
							continue;
						safe[key] = section[key];
					}
					safe.password_set = !!section.password;
					push(services, safe);
				});
				return { services: services };
			}
		}
	}
};
