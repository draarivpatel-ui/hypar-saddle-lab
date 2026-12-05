import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { validateTriangles } from '../src/geometry/mesh.js';
import { analyzeSolid } from '../src/geometry/analysis.js';
import { buildFrameModel, buildCradleModel } from '../src/geometry/model.js';

function loadBrowserCore() {
  const window = {};
  const context = vm.createContext({ window, console });
  for (const file of ['cad-bundle.js', 'geometry.js', 'svg-export.js']) {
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

test('browser math applies the same parameter validation as the Node generator', () => {
  const window = loadBrowserCore();
  for (const bad of [
    { a: 0 }, { a: -1 }, { b: NaN }, { span: 0 }, { countU: 0 }, { countU: 1.5 }, { countU: 201 },
  ]) {
    assert.throws(() => window.HyparMath.buildStringBOM(bad), /must be/, JSON.stringify(bad));
  }
});

test('browser CAD meshes are byte-identical to the Node generator meshes', () => {
  const window = loadBrowserCore();
  const params = { a: 24, b: 27, span: 3, countU: 9, countV: 9 };
  const pairs = [
    [window.HyparGeometry.frameMesh(params), buildFrameModel(params).mesh],
    [window.HyparGeometry.cradleMesh(params), buildCradleModel(params).mesh],
  ];
  for (const [browser, node] of pairs) {
    assert.equal(browser.triangles.length, node.triangles.length);
    assert.equal(JSON.stringify(browser.triangles), JSON.stringify(node.triangles));
  }
});

test('browser STL writer rejects nonfinite or float32-overflowing geometry', () => {
  const window = loadBrowserCore();
  const mesh = { triangles: [[{ x: 3.5e38, y: 0, z: 0 }, { x: 3.5e38, y: 1, z: 0 }, { x: 3.5e38, y: 0, z: 1 }]] };
  assert.throws(() => window.HyparGeometry.writeBinarySTL(mesh), /float32|finite/);
});

test('browser-exported frame and cradle meshes are watertight, single-shell, printable solids', () => {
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
    const print = analyzeSolid(mesh.triangles);
    assert.equal(print.shells, 1, name);
    assert.equal(print.zmin, 0, name);
    assert.ok(print.bedContactArea > 0, name);
    assert.equal(print.overhang45Area, 0, name);
    const bytes = window.HyparGeometry.writeBinarySTL(mesh);
    assert.equal(bytes.byteLength, 84 + mesh.triangles.length * 50);
  }
});
