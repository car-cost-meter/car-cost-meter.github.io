/**
 * Screen-space grouping of map points so that their labels never pile up.
 * Pure logic, no DOM.
 */

export interface GeoPoint { lat: number; lon: number }

/** Web Mercator position in pixels at a zoom level (512 px tiles, as
 *  MapLibre) — independent of the pan, so groups don't change while the
 *  map is dragged. */
export function worldPixel(p: GeoPoint, zoom: number): { x: number; y: number } {
  const size = 512 * 2 ** zoom;
  const sin = Math.sin(p.lat * Math.PI / 180);
  return {
    x: (p.lon + 180) / 360 * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size
  };
}

/**
 * Greedy grouping of items given in priority order: each one joins the
 * closest group whose anchor is within `width` × `height` pixels, else it
 * anchors a new group. The first member of a group is its anchor, so with
 * items sorted cheapest first a group sits on its cheapest station, and two
 * anchors are never close enough for their labels to overlap.
 */
export function clusterByOverlap<T extends GeoPoint>(
  items: readonly T[], zoom: number, width: number, height: number
): T[][] {
  const groups: { x: number; y: number; members: T[] }[] = [];
  // Grid of width × height cells: only the 9 around a point can collide.
  const grid = new Map<string, number[]>();
  for (const item of items) {
    const { x, y } = worldPixel(item, zoom);
    const cx = Math.floor(x / width);
    const cy = Math.floor(y / height);
    let best: number | undefined;
    let bestDistance = Infinity;
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cy - 1; j <= cy + 1; j++) {
        for (const index of grid.get(`${i},${j}`) ?? []) {
          const dx = Math.abs(groups[index].x - x);
          const dy = Math.abs(groups[index].y - y);
          if (dx >= width || dy >= height) continue;
          const distance = (dx / width) ** 2 + (dy / height) ** 2;
          if (distance < bestDistance) { best = index; bestDistance = distance; }
        }
      }
    }
    if (best !== undefined) {
      groups[best].members.push(item);
      continue;
    }
    const key = `${cx},${cy}`;
    const cell = grid.get(key);
    if (cell) cell.push(groups.length);
    else grid.set(key, [groups.length]);
    groups.push({ x, y, members: [item] });
  }
  return groups.map(g => g.members);
}
