import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { renderAssemblySvg } from '../src/export/svg.js';
import { generateKit } from '../src/cli.js';
import { buildStringBOM } from '../src/math/saddle.js';

test('SVG export is byte-for-byte deterministic for fixed parameters', () => {
  const svg1 = renderAssemblySvg();
  const svg2 = renderAssemblySvg();
  assert.equal(svg1, svg2);
  assert.ok(svg1.length > 1000);
});

test('SVG export is self-contained and contains exact indexed lengths', () => {
  const svg = renderAssemblySvg();
  const bom = buildStringBOM();
  assert.match(svg, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(svg, /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.doesNotMatch(svg, /(?:src|href)=["']https?:\/\//i);
  assert.doesNotMatch(svg, /<script/i);
  assert.doesNotMatch(svg, /C:\\|\/home\/|\/Users\//i);
  for (const row of bom.rows) {
    assert.ok(svg.includes(row.id), `missing ${row.id}`);
    assert.ok(svg.includes(row.exactLength.toFixed(2)), `missing length for ${row.id}`);
  }
});

test('SVG export keeps maximum-count BOM rows inside the declared viewBox', () => {
  const svg = renderAssemblySvg({ countU: 200, countV: 200 });
  const viewBox = /<svg[^>]*viewBox="[^"]*?\s([\d.]+)"/.exec(svg);
  assert.ok(viewBox, 'missing numeric viewBox height');
  const height = Number(viewBox[1]);
  const ys = [...svg.matchAll(/\sy="([\d.eE+-]+)"/g)].map((match) => Number(match[1]));
  assert.equal(ys.length > 0, true);
  assert.equal(Math.max(...ys) <= height, true, `max y ${Math.max(...ys)} exceeds viewBox height ${height}`);
  assert.equal(svg.includes('Infinity') || svg.includes('NaN'), false);
});

test('CLI kit generation writes all required deterministic artifacts', (t) => {
  const out = join(process.cwd(), '.test-output');
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const result = generateKit(out, { countU: 4, countV: 5 });
  for (const file of ['hypar-frame.stl', 'hypar-display-cradle.stl', 'assembly-string-template.svg', 'string-bom.json', 'manifest.json']) {
    assert.equal(existsSync(join(out, file)), true, `${file} was not generated`);
  }
  assert.equal(result.bom.rows.length, 9);
  const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
  assert.equal(manifest.frame.watertight, true);
  assert.equal(manifest.cradle.watertight, true);
  assert.equal(manifest.frame.positiveVolume, true);
  assert.equal(manifest.cradle.positiveVolume, true);
  assert.equal(manifest.frame.print.shells, 1);
  assert.equal(manifest.cradle.print.shells, 1);
  assert.equal(manifest.frame.print.overhang45Area, 0);
  assert.equal(manifest.cradle.print.overhang45Area, 0);
  assert.equal(manifest.assembly.ok, true);
  assert.equal(manifest.generatedDeterministically, true);
});

test('OpenSCAD companion is an honest parametric math visualizer', () => {
  const scad = readFileSync(join(process.cwd(), 'openscad', 'hypar_frame.scad'), 'utf8');
  assert.match(scad, /part = "surface"/);
  assert.match(scad, /printable fused frame and cradle solids are generated/);
  assert.match(scad, /count_u/);
  assert.match(scad, /count_v/);
  assert.doesNotMatch(scad, /snap|pocket|cheek/i);
  assert.match(scad, /z=uv/);
  assert.doesNotMatch(scad, /^\s*(use|include)\s*</m);
});

test('web studio is offline-only and uses no external runtime resources', () => {
  const html = readFileSync(join(process.cwd(), 'web', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /https?:\/\//i);
  assert.doesNotMatch(html, /(?:src|href)=["']https?:\/\//i);
  for (const file of ['js/cad-bundle.js', 'js/geometry.js', 'js/svg-export.js', 'js/renderer.js', 'js/app.js', 'css/studio.css']) {
    assert.ok(html.includes(file), `index.html does not reference ${file}`);
    assert.equal(existsSync(join(process.cwd(), 'web', file)), true, `${file} missing`);
  }
});

test('web studio exposes keyboard-operable viewport controls and standalone title hierarchy', () => {
  const html = readFileSync(join(process.cwd(), 'web', 'index.html'), 'utf8');
  const css = readFileSync(join(process.cwd(), 'web', 'css', 'studio.css'), 'utf8');
  assert.match(html, /<canvas[^>]*tabindex="0"/);
  assert.match(html, /<canvas[^>]*role="application"/);
  assert.match(html, /data-view="left"/);
  assert.match(html, /data-view="zoom-in"/);
  assert.match(html, /<label for="a">/);
  assert.doesNotMatch(html, /class="eyebrow"|class="lede"/);
  assert.match(css, /touch-action:\s*pan-y/);
  assert.match(css, /:focus-visible/);
});

test('browser CAD bundle is fresh generated output from the Node CAD sources', async () => {
  const { buildWebCadBundle } = await import('../tools/build-web-cad.js');
  assert.equal(readFileSync(join(process.cwd(), 'web', 'js', 'cad-bundle.js'), 'utf8'), buildWebCadBundle());
});
