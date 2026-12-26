import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MeshMap, MeshNode } from '@/features/mesh/api';
import { layout, MAIN_SIZE, SELF, SIZE, type Spot, strengthOf, trafficOf } from '@/features/mesh/map';

const node = (id: string, more: Partial<MeshNode> = {}): MeshNode => ({
  id,
  name: null,
  ip: null,
  link: 'mesh',
  signal: -50,
  rate: null,
  rx: null,
  tx: null,
  hops: 1,
  via: null,
  devices: null,
  ...more,
});
const map = (nodes: MeshNode[], main: string | null = null): MeshMap => ({
  self: { name: 'here', ip: '192.168.1.1', devices: 0 },
  online: true,
  main,
  nodes,
  roaming: true,
});
const links = (m: MeshMap): string[] => layout(m, false).lines.map((l) => `${l.from.id}>${l.to.id}`);

test('puts this router in the middle when it is the main one', () => {
  const at = layout(map([node('a'), node('b', { link: 'wire' })]), false);
  assert.equal(at.main.id, SELF);
  assert.deepEqual(
    at.lines.map((l) => [l.to.id, l.strength]),
    [
      ['a', 'strong'],
      ['b', 'cable'],
    ],
  );
});

test('puts the main router in the middle on an access point too', () => {
  assert.deepEqual(links(map([node('main'), node('c')], 'main')), [`main>${SELF}`, `${SELF}>c`]);
});

test('hangs a router on the one it is reached through, whatever their order', () => {
  assert.deepEqual(links(map([node('far', { via: 'near', hops: 2 }), node('near')])), [`${SELF}>near`, 'near>far']);
});

test('draws each router once, also when two name each other or one that is gone', () => {
  const at = layout(map([node('a', { via: 'b' }), node('b', { via: 'a' }), node('c', { via: 'gone' })]), false);
  assert.deepEqual(at.spots.map((s) => s.id).sort(), ['a', 'b', 'c']);
});

for (const narrow of [false, true])
  test(`keeps the routers apart and inside the picture (narrow: ${String(narrow)})`, () => {
    for (const n of [1, 2, 3, 4, 6, 9]) {
      const nodes = Array.from({ length: n }, (_, i) => node(`n${String(i)}`));
      const at = layout(map([...nodes, node('far', { via: 'n0' })]), narrow);
      const all = [at.main, ...at.spots];
      const box = (a: Spot): [number, number, number, number] => {
        const size = a.depth === 0 ? MAIN_SIZE : SIZE;
        return [a.x - size.side, a.x + size.side, a.y - size.up, a.y + size.down];
      };
      for (const a of all) {
        const [left, right, top, bottom] = box(a);
        assert.ok(left >= 0 && right <= at.width && top >= 0 && bottom <= at.height, `${String(n)}: ${a.id} is cut off`);
        for (const b of all) {
          const [l, r, t, u] = box(b);
          assert.ok(a === b || right <= l || left >= r || bottom <= t || top >= u, `${String(n)}: ${a.id} on ${b.id}`);
        }
      }
    }
  });

test('tells a cable from the air, and a good link from a bad one', () => {
  const of = (more: Partial<MeshNode>): string => strengthOf(node('x', more));
  assert.deepEqual(
    [of({ link: 'wire', signal: null }), of({ signal: -60 }), of({ signal: -70 }), of({ signal: -80 })],
    ['cable', 'strong', 'ok', 'weak'],
  );
  assert.deepEqual([of({ signal: null }), of({ link: null })], ['unknown', 'unknown']);
});

test('counts the traffic of a link between two answers', () => {
  const before = map([node('a', { rx: 0, tx: 0 }), node('b', { rx: 900, tx: 900 })]);
  const now = map([node('a', { rx: 1_000_000, tx: 250_000 }), node('b', { rx: 0, tx: 0 })]);
  // b was joined anew, and its counters with it
  assert.deepEqual([...trafficOf(before, now, 2)], [['a', 5]]);
  assert.equal(trafficOf(undefined, now, 2).size, 0);
});
