import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importChanges, parseReservationText, planImport } from '../src/features/clients/import-reservations.ts';

const uci = `
config host
	option name 'nas'
	option ip '192.168.8.10'
	option mac 'AA-BB-CC-DD-EE-01'

config host 'printer'
	list mac 'aa:bb:cc:dd:ee:02'
	option hostname 'printer'
	option ip '192.168.8.11'

config host
	option name 'skip-me'
	option ip 'not-an-ip'
	option mac 'aa:bb:cc:dd:ee:03'
`;

test('a GL.iNet dhcp file becomes reservations, and a bad row is skipped', () => {
  const parsed = parseReservationText(uci);
  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.hosts, [
    { mac: 'aa:bb:cc:dd:ee:01', ip: '192.168.8.10', name: 'nas' },
    { mac: 'aa:bb:cc:dd:ee:02', ip: '192.168.8.11', name: 'printer' },
  ]);
});

test('JSON reservations use name or hostname', () => {
  const parsed = parseReservationText('[{"mac":"aa:bb:cc:dd:ee:04","ip":"192.168.1.20","hostname":"cam"}]');
  assert.deepEqual(parsed.hosts, [{ mac: 'aa:bb:cc:dd:ee:04', ip: '192.168.1.20', name: 'cam' }]);
});

test('a backup archive is refused', () => {
  const parsed = parseReservationText('\u001f\u008bnot-a-config');
  assert.match(parsed.error ?? '', /etc\/config\/dhcp/);
  assert.deepEqual(parsed.hosts, []);
});

test('preview splits new, same, conflict, and an address already used', () => {
  const rows = planImport(
    [
      { mac: 'aa:bb:cc:dd:ee:01', ip: '192.168.8.10', name: 'nas' },
      { mac: 'aa:bb:cc:dd:ee:02', ip: '192.168.1.11', name: 'printer' },
      { mac: 'aa:bb:cc:dd:ee:05', ip: '192.168.1.30', name: 'new' },
      { mac: 'aa:bb:cc:dd:ee:06', ip: '192.168.1.11', name: 'other' },
    ],
    [
      { section: 'h1', mac: 'aa:bb:cc:dd:ee:01', ip: '192.168.8.10', name: 'nas' },
      { section: 'h2', mac: 'aa:bb:cc:dd:ee:02', ip: '192.168.1.11', name: 'old' },
    ],
    '192.168.1.1',
    24,
  );
  assert.deepEqual(
    rows.map((row) => row.kind),
    ['same', 'conflict', 'new', 'address'],
  );
  assert.equal(rows[0]?.outside, true);
  assert.equal(rows[2]?.outside, false);
  const added = importChanges(rows, false);
  assert.equal(added.length, 1);
  assert.equal(added[0]?.op, 'add');
  const replaced = importChanges(rows, true);
  assert.equal(replaced.filter((change) => change.op === 'set').length, 1);
  assert.equal(
    replaced.some((change) => change.op === 'add'),
    true,
  );
});

test('inline comments are stripped and duplicate IPs inside the file are flagged', () => {
  const parsed = parseReservationText(`
config host
\toption name 'cam1' # front door
\toption ip '192.168.1.40' # static
\toption mac 'aa:bb:cc:dd:ee:10'
`);
  assert.deepEqual(parsed.hosts, [{ mac: 'aa:bb:cc:dd:ee:10', ip: '192.168.1.40', name: 'cam1' }]);

  const planned = planImport(
    [
      { mac: 'aa:bb:cc:dd:ee:10', ip: '192.168.1.40', name: 'cam1' },
      { mac: 'aa:bb:cc:dd:ee:11', ip: '192.168.1.40', name: 'cam2' },
    ],
    [],
    '192.168.1.1',
    24,
  );
  assert.deepEqual(
    planned.map((row) => row.kind),
    ['new', 'address'],
  );
});
