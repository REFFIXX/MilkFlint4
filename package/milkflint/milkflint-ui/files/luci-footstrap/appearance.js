'use strict';
'require view';

/* System → Footstrap used to edit the theme. That page calls prefs.listAxis, which the
 * current Footstrap modules do not export, so it died on open. MilkFlint's look is
 * Monokai milk, painted before the page loads. This view stays so an old bookmark
 * does not throw, and the menu entry is removed. */
return view.extend({
	render: function () {
		return E('div', { class: 'cbi-section' }, [
			E('h2', {}, 'Monokai milk'),
			E('p', {}, 'MilkFlint sets this look. It is not changed from LuCI.'),
		]);
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null,
});
