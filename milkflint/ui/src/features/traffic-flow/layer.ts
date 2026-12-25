// The two animations paint what does not move once, and copy that picture on each frame.

/** At least this long between two pictures: 30 a second, whatever the screen can do. */
export const FRAME_MS = 1000 / 30 - 4;

/** Paint a picture of w by h that is as sharp as the screen. */
export function paintLayer(
  layer: HTMLCanvasElement,
  w: number,
  h: number,
  dpr: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): void {
  // this also empties it
  layer.width = Math.round(w * dpr);
  layer.height = Math.round(h * dpr);
  const ctx = layer.getContext('2d');
  if (ctx === null) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  paint(ctx);
}
