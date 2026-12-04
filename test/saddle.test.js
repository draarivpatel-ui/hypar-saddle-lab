import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULTS,
  surfaceZ,
  uvToPoint,
  pointToUv,
  rulingPoint,
  exactRulingLength,
  distance,
  buildStringBOM,
  curvatureAt,
  derivativesAt,
  MATH_PROOF,
} from '../src/math/saddle.js';

const EPS = 1e-10;

function close(actual, expected, eps = EPS) {
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} to be within ${eps} of ${expected}`);
}

test('uv parameterization satisfies z=x^2/a^2-y^2/b^2 exactly', () => {
  const { a, b } = DEFAULTS;
  const samples = [
    [-3, -3], [-2.4, 1.7], [-0.3, 2.9], [0, 0], [0.7, -2.2], [1.8, 0.4], [3, 3],
  ];
  for (const [u, v] of samples) {
    const p = uvToPoint(u, v, a, b);
    close(surfaceZ(p.x, p.y, a, b), p.z, 1e-11);
    close(surfaceZ(p.x, p.y, a, b), u * v, 1e-11);
    const roundTrip = pointToUv(p.x, p.y, a, b);
    close(roundTrip.u, u);
    close(roundTrip.v, v);
  }
});

test('fixed-u rulings are straight and every sampled point lies on the saddle', () => {
  const { a, b } = DEFAULTS;
  for (const u of [-2.4, -0.6, 0.9, 2.7]) {
    const r0 = rulingPoint('u', u, -3, a, b);
    const r1 = rulingPoint('u', u, 3, a, b);
    const direction = { x: (r1.x - r0.x) / 6, y: (r1.y - r0.y) / 6, z: (r1.z - r0.z) / 6 };
    for (const v of [-3, -1.5, 0, 1.5, 3]) {
      const p = rulingPoint('u', u, v, a, b);
      const expected = { x: r0.x + direction.x * (v + 3), y: r0.y + direction.y * (v + 3), z: r0.z + direction.z * (v + 3) };
      close(p.x, expected.x);
      close(p.y, expected.y);
      close(p.z, expected.z);
      close(surfaceZ(p.x, p.y, a, b), p.z, 1e-11);
    }
    close(direction.x, a / 2);
    close(direction.y, -b / 2);
    close(direction.z, u);
  }
});

test('fixed-v rulings are straight and every sampled point lies on the saddle', () => {
  const { a, b } = DEFAULTS;
  for (const v of [-2.7, -0.9, 0.6, 2.4]) {
    const r0 = rulingPoint('v', v, -3, a, b);
    const r1 = rulingPoint('v', v, 3, a, b);
    const direction = { x: (r1.x - r0.x) / 6, y: (r1.y - r0.y) / 6, z: (r1.z - r0.z) / 6 };
    for (const u of [-3, -1.5, 0, 1.5, 3]) {
      const p = rulingPoint('v', v, u, a, b);
      const expected = { x: r0.x + direction.x * (u + 3), y: r0.y + direction.y * (u + 3), z: r0.z + direction.z * (u + 3) };
      close(p.x, expected.x);
      close(p.y, expected.y);
      close(p.z, expected.z);
      close(surfaceZ(p.x, p.y, a, b), p.z, 1e-11);
    }
    close(direction.x, a / 2);
    close(direction.y, b / 2);
    close(direction.z, v);
  }
});

test('closed-form ruling lengths match Euclidean endpoint lengths', () => {
  const { a, b, span } = DEFAULTS;
  for (const family of ['u', 'v']) {
    for (const constant of [-2.4, 0, 1.8]) {
      const p0 = rulingPoint(family, constant, -span, a, b);
      const p1 = rulingPoint(family, constant, span, a, b);
      const measured = distance(p0, p1);
      const exact = exactRulingLength(family, constant, span, a, b);
      close(measured, exact, 1e-11);
      close(exact, span * Math.sqrt(a * a + b * b + 4 * constant * constant));
    }
  }
});

test('Gaussian curvature is negative and matches the exact graph formula', () => {
  const { a, b } = DEFAULTS;
  for (const [x, y] of [[0, 0], [12, -20], [-36, 15], [72, 81]]) {
    const c = curvatureAt(x, y, a, b);
    const denominator = 1 + 4 * x * x / a ** 4 + 4 * y * y / b ** 4;
    const exactK = -4 / (a * a * b * b * denominator * denominator);
    close(c.gaussian, exactK, 1e-14);
    assert.ok(c.gaussian < 0);
  }
});

test('mean curvature uses the exact first and second graph derivatives', () => {
  const { a, b } = DEFAULTS;
  const x = 10.5;
  const y = -13.25;
  const d = derivativesAt(x, y, a, b);
  const c = curvatureAt(x, y, a, b);
  const q = 1 + d.fx * d.fx + d.fy * d.fy;
  const expected = ((1 + d.fy * d.fy) * d.fxx + (1 + d.fx * d.fx) * d.fyy) / (2 * q ** 1.5);
  close(c.mean, expected, 1e-14);
  close(curvatureAt(0, 0, a, b).mean, 1 / (a * a) - 1 / (b * b), 1e-14);
});

test('string BOM is deterministic, indexed, and totals exact segment lengths', () => {
  const bom1 = buildStringBOM();
  const bom2 = buildStringBOM();
  assert.deepEqual(bom1, bom2);
  assert.equal(bom1.rows.length, DEFAULTS.countU + DEFAULTS.countV);
  assert.equal(bom1.rows.filter((row) => row.family === 'u').length, DEFAULTS.countU);
  assert.equal(bom1.rows.filter((row) => row.family === 'v').length, DEFAULTS.countV);
  for (const row of bom1.rows) {
    assert.match(row.id, /^[UV]-\d\d$/);
    close(row.measuredLength, row.exactLength, 1e-10);
    close(row.suggestedCutLength, row.exactLength + 20);
  }
  close(bom1.totalExactLength, bom1.rows.reduce((sum, row) => sum + row.exactLength, 0));
  assert.ok(bom1.totalExactLength > 0);
});

test('string BOM rejects parameter combinations whose coordinates or lengths are not finite', () => {
  assert.throws(() => buildStringBOM({ a: 1e200, b: 1e200, span: 1e200 }), /finite/i);
  assert.throws(() => buildStringBOM({ a: 1e-200, b: 1e-200, span: 1e-200 }), /finite positive/i);
});

test('exact ruling length uses numerically stable scaling across magnitudes', () => {
  const length = exactRulingLength('u', 1e-200, 1e-200, 1e200, 1e200);
  assert.ok(Number.isFinite(length));
  close(length, Math.SQRT2, 1e-12);
});

test('proof text explicitly covers both families and negative Gaussian curvature', () => {
  const proof = MATH_PROOF.join('\n');
  assert.match(proof, /fixed u/);
  assert.match(proof, /fixed v/);
  assert.match(proof, /K=/);
  assert.match(proof, /<0/);
});
