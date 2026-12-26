// Runs in OpenWrt, from run-boards.sh: the description (device-describe.uc) of every model in
// /tmp/boards.tsv, and of each router with a file of its own in files/boards.
import { glob, open, readfile } from 'fs';
import { describe } from '/files/features/device/bin/device-describe.uc';

let models = 0, failed = 0;
const kinds = {}, by_name = {};

function fail(model, what) {
	failed++;
	print(`FAIL ${model}: ${what}\n`);
}

function check(model, board, d) {
	const labels = {}, devices = {};
	for (let p in d.ports) {
		if (!length(p.label))
			fail(model, `port ${p.device} has no name`);
		if (labels[p.label])
			fail(model, `two ports are called ${p.label}`);
		if (devices[p.device])
			fail(model, `port ${p.device} is there twice`);
		if (index([ 'wan', 'lan', 'other' ], p.role) < 0)
			fail(model, `port ${p.device} has the role ${p.role}`);
		labels[p.label] = devices[p.device] = true;
	}
	if (d.internet == 'port' && !length(filter(d.ports, (p) => p.role == 'wan')))
		fail(model, 'the internet comes in through a port, and none is it');
}

const f = open('/tmp/boards.tsv');
for (let line = f.read('line'); length(line); line = f.read('line')) {
	const c = split(rtrim(line), '\t', 3);
	const board = json(c[2]);
	const d = describe({ board });
	models++;
	kinds[d.switching] = (kinds[d.switching] ?? 0) + 1;
	by_name[c[1]] = board;
	check(c[1], board, d);
}
f.close();

// each MilkFlint has the image of only its own router in its tree, and the files of both
const flints = [ 'glinet,gl-be14000', 'glinet,gl-mt6000' ];
let own_files = 0;

// a file of our own names sockets that the board really has
for (let path in glob('/files/boards/*.json')) {
	const model = replace(replace(path, /^.*\//, ''), /\.json$/, '');
	const own = json(readfile(path));
	const board = by_name[model];
	if (board == null) {
		if (index(flints, model) < 0)
			fail(model, 'OpenWrt has no such model');
		continue;
	}
	own_files++;
	const d = describe({ board, own });
	check(model, board, d);
	const has = map(d.ports, (p) => p.device);
	for (let p in own.ports)
		if (index(has, p.device) < 0)
			fail(model, `its file names the port ${p.device}, which it does not have`);
	for (let p in d.ports)
		if (p.case == null)
			fail(model, `its file leaves out the port ${p.device}`);
}

if (!own_files)
	fail('all', 'no file in files/boards is for a router of this tree');
// fewer means that the set-up scripts did not run here
if (models < 1500)
	fail('all', `only ${models} models were described`);
print(`${models} models: ${kinds}\n`);
exit(failed ? 1 : 0);
