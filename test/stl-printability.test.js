import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { verifyPrintableStl } from '../src/verify-stl.js';

for (const name of ['hypar-frame.stl', 'hypar-display-cradle.stl']) {
  test(`${name} passes direct binary-STL printability verification`, () => {
    const report = verifyPrintableStl(readFileSync(join(process.cwd(), 'dist', name)), name);
    assert.deepEqual(report.failures, []);
    assert.equal(report.printable, true);
    assert.equal(report.shells, 1);
    assert.equal(report.boundaryEdges, 0);
    assert.equal(report.nonManifoldEdges, 0);
    assert.equal(report.degenerateTriangles, 0);
    assert.equal(report.duplicateTriangles, 0);
    assert.equal(report.zmin, 0);
    assert.ok(report.bedContactArea > 0);
    assert.equal(report.overhang45Area, 0);
    assert.equal(report.selfIntersectingPairs, 0);
  });
}
