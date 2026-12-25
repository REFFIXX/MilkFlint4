// rpcd plugin for the Weekly Report page: the week so far and the weeks before.
'use strict';

import { unlink } from 'fs';
import { cursor } from 'uci';
import * as w from '/usr/libexec/milkflint/watch.uc';

function restart() {
	return system('/etc/init.d/milkflint-watch restart >/dev/null 2>&1') == 0;
}

return {
	'milkflint.watch': {
		report: {
			call: function() {
				const now = time();
				const s = w.load(w.RAM, now) ?? w.load(w.SAVED, now);
				return { enabled: w.enabled(), now, week: s && w.enabled() ? w.summary(s.week, now) : null, reports: s?.reports ?? [],
					firmware: s?.firmware?.told ?? null };
			}
		},
		set: {
			args: { enabled: true },
			call: function(req) {
				if (type(req.args.enabled) != 'bool')
					return { error: 'invalid settings' };
				const c = cursor();
				c.set('milkflint', 'watch', 'watch');
				c.set('milkflint', 'watch', 'enabled', req.args.enabled ? '1' : '0');
				if (!c.commit('milkflint'))
					return { error: 'The router could not save this.' };
				return { ok: restart() };
			}
		},
		clear: {
			call: function() {
				system('/etc/init.d/milkflint-watch stop >/dev/null 2>&1');
				const now = time();
				const s = w.load(w.SAVED, now) ?? w.fresh(now);
				// the devices it knows stay, or each of them would be new again
				w.save(w.SAVED, { ...w.fresh(now), known: s.known, learn_until: s.learn_until, firmware: s.firmware });
				unlink(w.RAM);
				restart();
				return { ok: true };
			}
		}
	}
};
