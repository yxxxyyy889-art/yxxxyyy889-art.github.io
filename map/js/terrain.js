// Ground heights read from open terrain pictures (Terrain Tiles on AWS), for when the elevation service is down.
// Each pixel's colour is a height: red * 256 + green + blue / 256 - 32768 metres.
const URL_OF = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const SIZE = 256;
const MAX_TILES = 16;

export const heightOf = (r, g, b) => r * 256 + g + b / 256 - 32768;

/** Where a point is at a zoom level: tile numbers and the pixel inside the tile. */
export function pixelOf({ lat, lon }, z) {
  const n = 2 ** z;
  const rad = lat * Math.PI / 180;
  const x = ((lon + 180) / 360) * n;
  const y = ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n;
  const inside = (value) => Math.min(SIZE - 1, Math.floor((value - Math.floor(value)) * SIZE));
  return { x: Math.floor(x), y: Math.floor(y), px: inside(x), py: inside(y) };
}

/** The finest level, 13 at most, at which the points need only a few pictures. */
export function planTiles(points) {
  for (let z = 13; ; z--) {
    const spots = points.map((point) => pixelOf(point, z));
    const tiles = [...new Set(spots.map(({ x, y }) => `${x}/${y}`))];
    if (tiles.length <= MAX_TILES || z === 5) return { z, spots, tiles };
  }
}

async function readTile(z, key, signal) {
  const [x, y] = key.split('/');
  const response = await fetch(URL_OF(z, x, y), { signal });
  if (!response.ok) throw new Error(`the terrain server answered ${response.status}`);
  const picture = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(picture, 0, 0);
  return context.getImageData(0, 0, SIZE, SIZE).data;
}

export async function readHeights(points, signal) {
  const { z, spots, tiles } = planTiles(points);
  const pixels = new Map(await Promise.all(tiles.map(async (key) => [key, await readTile(z, key, signal)])));
  return spots.map(({ x, y, px, py }) => {
    const at = (py * SIZE + px) * 4;
    const [r, g, b] = pixels.get(`${x}/${y}`).subarray(at, at + 3);
    return heightOf(r, g, b);
  });
}
