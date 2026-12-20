export type LatLon = { lat: number; lon: number };

function asPair(point: unknown): [number, number] | null {
  if (!Array.isArray(point) || point.length < 2) return null;
  const a = Number(point[0]);
  const b = Number(point[1]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return [a, b];
}

/** Self Point polygons are stored as [lat, lon] pairs. */
export function pointInLatLonRing(lat: number, lon: number, ring: unknown[]): boolean {
  const points = ring.map(asPair).filter((pair): pair is [number, number] => Boolean(pair));
  if (points.length < 3) return false;
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [yi, xi] = points[i];
    const [yj, xj] = points[j];
    const intersects =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi || Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function pointInLatLonPolygons(lat: number, lon: number, polygons: unknown): boolean {
  if (!Array.isArray(polygons)) return false;
  return polygons.some((ring) => Array.isArray(ring) && pointInLatLonRing(lat, lon, ring));
}

/** GeoJSON rings are [lon, lat] pairs. */
export function pointInGeoJsonPolygon(lat: number, lon: number, coordinates: unknown): boolean {
  if (!Array.isArray(coordinates) || coordinates.length === 0) return false;
  const rings = Array.isArray(coordinates[0]?.[0]) ? coordinates : [coordinates];
  const outer = rings[0];
  if (!Array.isArray(outer)) return false;
  const latLonRing = outer
    .map(asPair)
    .filter((pair): pair is [number, number] => Boolean(pair))
    .map(([x, y]) => [y, x] as [number, number]);
  if (!pointInLatLonRing(lat, lon, latLonRing)) return false;
  for (const hole of rings.slice(1)) {
    if (!Array.isArray(hole)) continue;
    const holeRing = hole
      .map(asPair)
      .filter((pair): pair is [number, number] => Boolean(pair))
      .map(([x, y]) => [y, x] as [number, number]);
    if (pointInLatLonRing(lat, lon, holeRing)) return false;
  }
  return true;
}

export const MAJOR_CITY_COORDS: Record<string, LatLon> = {
  "תלאביביפו": { lat: 32.0853, lon: 34.7818 },
  "תלאביב": { lat: 32.0853, lon: 34.7818 },
  "ירושלים": { lat: 31.7683, lon: 35.2137 },
  "חיפה": { lat: 32.794, lon: 34.9896 },
  "בארשבע": { lat: 31.2518, lon: 34.7913 },
  "ראשוןלציון": { lat: 31.973, lon: 34.7925 },
  "רעננה": { lat: 32.1848, lon: 34.8713 },
  "פתחתקווה": { lat: 32.084, lon: 34.8878 },
  "חולון": { lat: 32.0158, lon: 34.7874 },
  "רמתגן": { lat: 32.0684, lon: 34.8248 },
  "נתניה": { lat: 32.3215, lon: 34.8532 },
  "אשדוד": { lat: 31.8044, lon: 34.6553 },
  "אשקלון": { lat: 31.6688, lon: 34.5743 },
  "הרצליה": { lat: 32.1624, lon: 34.8447 },
  "כפרסבא": { lat: 32.1782, lon: 34.9076 },
  "מודיעיןמכביםרעות": { lat: 31.8969, lon: 35.0104 },
  "מודיעין": { lat: 31.8969, lon: 35.0104 },
  "ביתשמש": { lat: 31.747, lon: 34.9881 },
  "רחובות": { lat: 31.8928, lon: 34.8113 },
};
