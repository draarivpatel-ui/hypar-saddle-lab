import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { validateTriangles } from '../src/geometry/mesh.js';

function loadBrowserCore() {
  const window = {};
  const context = vm.createContext({ window, console });
  for (const file of ['saddle-math.js', 'geometry.js', 'svg-export.js']) {
    vm.runInContext(readFileSync(join(process.cwd(), 'web', 'js', file), 'utf8'), context, { filename: file });
  }
  return window;
}

test('browser math, geometry, and SVG scripts execute without a DOM or network', () => {
  const window = loadBrowserCore();
  assert.equal(typeof window.HyparMath.buildStringBOM, 'function');
  assert.equal(typeof window.HyparGeometry.frameMesh, 'function');
  assert.equal(typeof window.HyparSvg.renderAssemblySvg, 'function');
  const bom = window.HyparMath.buildStringBOM({ a: 24, b: 27, span: 3, countU: 9, countV: 9 });
  assert.equal(bom.rows.length, 18);
  const svg = window.HyparSvg.renderAssemblySvg(bom.params);
  assert.equal(svg, window.HyparSvg.renderAssemblySvg(bom.params));
  assert.match(svg, /Hyperbolic paraboloid string template/);
});

test('browser-exported frame and cradle meshes are watertight and positive-volume', () => {
  const window = loadBrowserCore();
  const params = { a: 24, b: 27, span: 3, countU: 9, countV: 9 };
  for (const [name, mesh] of [
    ['browser-frame', window.HyparGeometry.frameMesh(params)],
    ['browser-cradle', window.HyparGeometry.cradleMesh(params)],
  ]) {
    const report = validateTriangles(mesh.triangles, name);
    assert.deepEqual(report.badEdges, [], `${name} bad edges`);
    assert.equal(report.watertight, true, `${name} watertight`);
    assert.equal(report.positiveVolume, true, `${name} positive volume`);
    const bytes = window.HyparGeometry.writeBinarySTL(mesh);
    assert.equal(bytes.byteLength, 84 + mesh.triangles.length * 50);
  }
});
