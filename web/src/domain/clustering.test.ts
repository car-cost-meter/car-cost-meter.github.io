import { describe, test, expect } from 'bun:test';
import { clusterByOverlap, worldPixel } from './clustering.js';

const paris = { id: 1, lat: 48.8566, lon: 2.3522 };
const nextDoor = { id: 2, lat: 48.857, lon: 2.353 };
const lyon = { id: 3, lat: 45.75, lon: 4.85 };

describe('worldPixel', () => {
  test('centre of the world at zoom 0', () => {
    expect(worldPixel({ lat: 0, lon: 0 }, 0)).toEqual({ x: 256, y: 256 });
  });
});

describe('clusterByOverlap', () => {
  test('groups what overlaps, anchored on the first (cheapest) item', () => {
    const groups = clusterByOverlap([nextDoor, paris, lyon], 10, 96, 34);
    expect(groups.map(g => g.map(p => p.id))).toEqual([[2, 1], [3]]);
  });

  test('zooming in separates neighbours', () => {
    expect(clusterByOverlap([paris, nextDoor], 18, 96, 34)).toHaveLength(2);
  });

  test('zoomed out, everything is one group', () => {
    expect(clusterByOverlap([paris, nextDoor, lyon], 1, 96, 34)).toHaveLength(1);
  });

  test('no two anchors are close enough to overlap', () => {
    const points = Array.from({ length: 500 }, (_, i) => ({ lat: 48 + (i % 23) * 0.04, lon: 2 + (i % 31) * 0.05 }));
    const anchors = clusterByOverlap(points, 9, 96, 34).map(g => worldPixel(g[0], 9));
    for (const [i, a] of anchors.entries()) {
      for (const b of anchors.slice(i + 1)) {
        expect(Math.abs(a.x - b.x) >= 96 || Math.abs(a.y - b.y) >= 34).toBe(true);
      }
    }
  });
});
