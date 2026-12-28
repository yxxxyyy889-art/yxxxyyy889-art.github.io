import assert from 'node:assert/strict';
import { test } from 'node:test';
import { areaInside, bearing, crossesItself, formatArea, sightLine } from '../js/measure.js';
import { metresPerPixel, paintShade, paintSteepness, planTiles } from '../js/terrain.js';

const near = (value, expected, slack) => assert.ok(Math.abs(value - expected) <= slack, `${value} is not ${expected}`);

test('bearings start from true north and go clockwise', () => {
  const from = { lat: 60, lon: 24 };
  near(bearing(from, { lat: 61, lon: 24 }), 0, 0.001);
  near(bearing(from, { lat: 60, lon: 24.01 }), 90, 0.01);
  near(bearing(from, { lat: 59, lon: 24 }), 180, 0.001);
  near(bearing(from, { lat: 60, lon: 23.99 }), 270, 0.01);
});

test('area does not depend on where the shape starts or which way it goes', () => {
  // About 1 km by 1 km at 60° north.
  const [h, w] = [1 / 111.195, 1 / (111.195 * Math.cos(60.0045 * Math.PI / 180))];
  const square = [{ lat: 60, lon: 24 }, { lat: 60 + h, lon: 24 }, { lat: 60 + h, lon: 24 + w }, { lat: 60, lon: 24 + w }];
  near(areaInside(square), 1e6, 1500);
  near(areaInside(square.toReversed()), areaInside(square), 1e-3);
  near(areaInside([...square.slice(2), ...square.slice(0, 2)]), areaInside(square), 1e-3);
  assert.equal(formatArea(812), '812 m²');
  assert.equal(formatArea(25000), '2.5 ha');
  assert.equal(formatArea(1e6), '1.00 km²');
  assert.equal(crossesItself(square), false);
  assert.equal(crossesItself([square[0], square[2], square[1], square[3]]), true);
  assert.equal(crossesItself(square.slice(0, 3)), false);
});

test('a hill and the curve of the earth can hide the far end', () => {
  const line = (length, heights) => heights.map((height, i) => ({ at: length * i / (heights.length - 1), height }));
  const hill = sightLine(line(2000, [10, 10, 60, 10, 10]));
  assert.equal(hill.index, 2);
  near(hill.over, 48, 0.1);
  assert.ok(sightLine(line(2000, [10, 10, 10, 10, 10])).over < 0);
  assert.ok(sightLine(line(2000, [100, 40, 60, 10, 10])).over > 0);
  assert.ok(sightLine(line(2000, [100, 20, 20, 10, 50])).over < 0);
  // Over 30 km of open sea the bulge is about 15 m, so two people on the shores cannot see each other.
  near(sightLine(line(30000, [0, 0, 0, 0, 0])).over, 13.4, 0.3);
});

test('shading and steepness follow the ground', () => {
  const size = 8;
  const plane = (east, south) => Float32Array.from({ length: size * size }, (_, i) => (i % size) * 10 * east + Math.floor(i / size) * 10 * south);
  const paint = (run) => { const pixels = new Uint8ClampedArray(size * size * 4); run(pixels); return [...pixels.slice(4 * 27, 4 * 28)]; };
  const steps = [[10, '#010203'], [30, '#040506']];
  const steep = (rise) => paint((pixels) => paintSteepness(plane(rise, 0), size, 10, steps, pixels));
  assert.deepEqual(steep(0.1), [0, 0, 0, 0]);
  assert.deepEqual(steep(0.2), [1, 2, 3, 255]);
  assert.deepEqual(steep(-0.6), [4, 5, 6, 255]);
  const shade = (east, south) => paint((pixels) => paintShade(plane(east, south), size, 10, 12, pixels));
  assert.equal(shade(0, 0)[3], 0);
  // Ground that rises to the south-east faces the light in the north-west.
  assert.equal(shade(0.1, 0.1)[0], 255);
  const away = shade(-0.1, -0.1);
  assert.ok(away[0] === 0 && away[3] > 20);
  assert.ok(Math.abs(metresPerPixel(12, 1186, 512) - 9.5) < 0.1);
});

test('the backup height source stays at its reliable zoom in the north', () => {
  assert.equal(planTiles([{ lat: 60.29, lon: 24.56 }]).z, 10);
  assert.equal(planTiles([{ lat: 52, lon: 13 }]).z, 13);
});
