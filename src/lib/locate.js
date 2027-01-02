// Finds the county and constituency a GPS pin is in, on the phone itself.
// public/kenya-boundaries.json: IEBC constituency outlines, via mikelmaron/kenya-election-data.
let cache;
const load = () => {
  cache = cache || fetch("/kenya-boundaries.json").then((r) => { if (!r.ok) throw new Error("boundaries"); return r.json(); }).catch((e) => { cache = null; throw e; });
  return cache;
};

// ray casting over a flat [lng, lat, lng, lat, …] ring
function inside(ring, x, y) {
  let hit = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

export function findArea(shapes, lat, lng) {
  const match = shapes.find(([, , rings]) => rings.reduce((hit, ring) => (inside(ring, lng, lat) ? !hit : hit), false));
  return match ? { county: match[0], constituency: match[1] } : null;
}

export const locate = async (lat, lng) => findArea(await load(), lat, lng);
