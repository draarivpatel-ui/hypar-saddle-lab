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
  assert.equal(manifest.generatedDeterministically, true);
});

test('OpenSCAD companion is parametric and library-free', () => {
  const scad = readFileSync(join(process.cwd(), 'openscad', 'hypar_frame.scad'), 'utf8');
  assert.match(scad, /part = "frame"/);
  assert.match(scad, /count_u/);
  assert.match(scad, /count_v/);
  assert.match(scad, /z=uv/);
  assert.doesNotMatch(scad, /^\s*(use|include)\s*</m);
});

test('web studio is offline-only and uses no external runtime resources', () => {
  const html = readFileSync(join(process.cwd(), 'web', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /https?:\/\//i);
  assert.doesNotMatch(html, /(?:src|href)=["']https?:\/\//i);
  for (const file of ['js/saddle-math.js', 'js/geometry.js', 'js/svg-export.js', 'js/renderer.js', 'js/app.js', 'css/studio.css']) {
    assert.ok(html.includes(file), `index.html does not reference ${file}`);
    assert.equal(existsSync(join(process.cwd(), 'web', file)), true, `${file} missing`);
  }
});
