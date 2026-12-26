// Where each router stands on the map of the Mesh page, and the lines between them.
import type { MeshMap, MeshNode } from './api';

export type Strength = 'cable' | 'strong' | 'ok' | 'weak' | 'unknown';

export interface Spot {
  id: string;
  x: number;
  y: number;
  /** 0: the main router, 1: linked to it, 2: linked to one of those… */
  depth: number;
  /** undefined: the router this page is on */
  node: MeshNode | undefined;
}

export interface Line {
  id: string;
  from: Spot;
  to: Spot;
  /** the router whose link this is */
  node: MeshNode;
  strength: Strength;
}

export interface Layout {
  width: number;
  height: number;
  internet: { x: number; y: number };
  main: Spot;
  spots: Spot[];
  lines: Line[];
}

export const SELF = 'self';

/** How good a link is. A radio link between routers wants more than a phone does. */
export function strengthOf(node: MeshNode): Strength {
  if (node.link === 'wire') return 'cable';
  if (node.link !== 'mesh' || node.signal === null) return 'unknown';
  if (node.signal >= -60) return 'strong';
  return node.signal >= -72 ? 'ok' : 'weak';
}

export function nodeName(node: MeshNode): string {
  return node.name ?? node.ip ?? node.id;
}

interface Branch {
  id: string;
  node: MeshNode | undefined;
  /** the link to the router it hangs on */
  link: MeshNode | undefined;
  children: Branch[];
}

/** The routers as a tree with the main router on top. */
function tree(map: MeshMap): Branch {
  const branches = new Map<string, Branch>();
  for (const node of map.nodes) branches.set(node.id, { id: node.id, node, link: node, children: [] });
  const self: Branch = { id: SELF, node: undefined, link: undefined, children: [] };
  const main = map.main === null ? undefined : branches.get(map.main);
  const top = main ?? self;
  if (main !== undefined) {
    // this router is an access point, and its link to the main router is the one it knows
    self.link = main.node;
    main.link = undefined;
    main.children.push(self);
  }
  const placed = new Set([top.id, SELF]);
  const waiting = map.nodes.filter((n) => n.id !== top.id);
  // a router can come before the one it hangs on
  for (let round = 0; waiting.length > 0 && round <= map.nodes.length; round++)
    for (const node of [...waiting]) {
      const parent = node.via === null || node.via === node.id ? self : branches.get(node.via);
      const branch = branches.get(node.id);
      if (branch === undefined) continue;
      if (parent !== undefined && !placed.has(parent.id)) continue;
      (parent ?? self).children.push(branch);
      placed.add(node.id);
      waiting.splice(waiting.indexOf(node), 1);
    }
  // two routers that name each other
  for (const node of waiting) {
    const branch = branches.get(node.id);
    if (branch !== undefined) self.children.push(branch);
  }
  return top;
}

function leaves(b: Branch): number {
  return Math.max(
    1,
    b.children.reduce((n, c) => n + leaves(c), 0),
  );
}

function depthOf(b: Branch): number {
  return b.children.reduce((n, c) => Math.max(n, 1 + depthOf(c)), 0);
}

/** How big a router is drawn. */
export const MAIN_SIZE = { w: 148, h: 136 };
export const SIZE = { w: 124, h: 110 };
/** The room each router has for itself, with the glow around it. */
const ROW = SIZE.h + 26;
const COLUMN = SIZE.w + 14;
/** From one row to the next on a narrow screen. */
const DROP = 184;

/**
 * Wide: the main router in the middle, with branches to the right and the left.
 * Narrow: rows from the top down. Each router has room of its own, so none covers another.
 */
export function layout(map: MeshMap, narrow: boolean): Layout {
  const top = tree(map);
  const depth = Math.max(1, depthOf(top));
  const spots: Spot[] = [];
  const lines: Line[] = [];

  /** Give each child of a branch its part of "room", starting at "start". */
  const place = (
    children: readonly Branch[],
    at: Spot,
    start: number,
    where: (middle: number, depth: number) => { x: number; y: number },
  ): void => {
    let from = start;
    for (const child of children) {
      const part = leaves(child);
      const spot: Spot = { id: child.id, ...where(from + part / 2, at.depth + 1), depth: at.depth + 1, node: child.node };
      spots.push(spot);
      if (child.link !== undefined)
        lines.push({ id: child.id, from: at, to: spot, node: child.link, strength: strengthOf(child.link) });
      place(child.children, spot, from, where);
      from += part;
    }
  };

  if (narrow) {
    const count = leaves(top);
    const width = Math.max(360, count * COLUMN);
    const main: Spot = { id: top.id, x: width / 2, y: 190, depth: 0, node: top.node };
    place(top.children, main, 0, (middle, d) => ({ x: (middle / count) * width, y: 190 + d * DROP }));
    return { width, height: 190 + depth * DROP + SIZE.h / 2 + 16, internet: { x: width / 2, y: 52 }, main, spots, lines };
  }

  const right: Branch[] = [];
  const left: Branch[] = [];
  const size = (side: readonly Branch[]): number => side.reduce((n, b) => n + leaves(b), 0);
  for (const child of top.children) (size(right) <= size(left) ? right : left).push(child);
  const step = depth === 1 ? 330 : 262;
  const width = Math.max(960, 2 * (depth * step + SIZE.w / 2 + 16));
  const half = (Math.max(size(right), size(left)) * ROW) / 2;
  const main: Spot = { id: top.id, x: width / 2, y: Math.max(198, half + 8), depth: 0, node: top.node };
  for (const [side, way] of [
    [right, 1],
    [left, -1],
  ] as const)
    place(side, main, 0, (middle, d) => ({
      x: main.x + way * d * step,
      y: main.y + (middle - size(side) / 2) * ROW,
    }));
  return {
    width,
    height: main.y + Math.max(half + 8, MAIN_SIZE.h / 2 + 24),
    internet: { x: width / 2, y: 58 },
    main,
    spots,
    lines,
  };
}

/** Mbit/s now, from the byte counters of two answers. */
export function trafficOf(before: MeshMap | undefined, now: MeshMap, seconds: number): Map<string, number> {
  const out = new Map<string, number>();
  if (before === undefined || seconds <= 0) return out;
  for (const node of now.nodes) {
    const old = before.nodes.find((n) => n.id === node.id);
    if (old === undefined || node.rx === null || node.tx === null || old.rx === null || old.tx === null) continue;
    const bytes = node.rx + node.tx - old.rx - old.tx;
    // less than before: the link was made anew
    if (bytes >= 0) out.set(node.id, (bytes * 8) / 1e6 / seconds);
  }
  return out;
}
