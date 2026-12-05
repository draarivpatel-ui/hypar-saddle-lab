import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildFrameModel, buildCradleModel, buildPrintKit, FABRICATION_LIMITS } from '../src/geometry/model.js';
import { uvToPoint, distance } from '../src/math/saddle.js';
import { vec, writeBinarySTL, parseBinarySTL } from '../src/geometry/mesh.js';

function assertWatertightPositive(report, label) {
  assert.equal(report.degenerate, 0, `${label} has degenerate triangles`);
  assert.deepEqual(report.badEdges, [], `${label} has non-manifold or boundary edges`);
  assert.equal(report.edgeManifold, true, `${label} is not edge-manifold`);
  assert.equal(report.watertight, true, `${label} is not watertight`);
  assert.equal(report.positiveVolume, true, `${label} does not have positive signed volume`);
  assert.ok(report.surfaceArea > 0, `${label} surface area must be positive`);
}

test('frame mesh is watertight, edge-manifold, positive-volume, and bed-sized', () => {
  const frame = buildFrameModel();
  assertWatertightPositive(frame.report, 'frame');
  assert.equal(frame.constraints.structuralWallOk, true);
  assert.ok(frame.constraints.minStructuralWall >= FABRICATION_LIMITS.minStructuralWall);
  assert.equal(frame.constraints.bedFitOk, true);
  assert.ok(frame.constraints.bedX <= 180);
  assert.ok(frame.constraints.bedY <= 180);
  assert.equal(frame.anchors.length, 36);
  assert.equal(frame.edges.length, 4);
});

test('indexed anchor notches exist on both ruling families and all four boundary edges', () => {
  const frame = buildFrameModel();
  const families = new Set(frame.anchors.map((anchor) => anchor.family));
  const edges = new Set(frame.anchors.map((anchor) => anchor.edge));
  assert.deepEqual([...families].sort(), ['u', 'v']);
  assert.equal(edges.size, 4);
  for (const anchor of frame.anchors) {
    assert.match(anchor.id, /^[UV]-\d\d$/);
    assert.ok(anchor.nominalClearNotchWidth > FABRICATION_LIMITS.minFdmClearance);
    assert.ok(Number.isFinite(anchor.position.x));
    assert.ok(Number.isFinite(anchor.position.y));
    assert.ok(Number.isFinite(anchor.position.z));
  }
});

test('anchor positions match the exact u/v boundary coordinate for every string id', () => {
  const frame = buildFrameModel();
  const { a, b, span } = frame.params;
  for (const anchor of frame.anchors) {
    const sign = anchor.boundary.includes('+') ? 1 : -1;
    const expected = anchor.boundary.startsWith('v=')
      ? uvToPoint(anchor.constant, sign * span, a, b)
      : uvToPoint(sign * span, anchor.constant, a, b);
    assert.ok(
      distance(anchor.position, expected) < 1e-9,
      `${anchor.id} on ${anchor.edge} is ${distance(anchor.position, expected)} mm away from its exact boundary coordinate`,
    );
  }
});

test('binary STL writer rejects coordinates outside the finite float32 range', () => {
  const mesh = {
    name: 'oversize',
    triangles: [[vec(3.5e38, 0, 0), vec(3.5e38, 1, 0), vec(3.5e38, 0, 1)]],
  };
  assert.throws(() => writeBinarySTL(mesh), /float32/i);
});

test('cradle mesh is watertight, manifold, positive-volume, and respects FDM clearance', () => {
  const cradle = buildCradleModel();
  assertWatertightPositive(cradle.report, 'cradle');
  assert.equal(cradle.constraints.clearanceOk, true);
  assert.ok(cradle.constraints.clearancePerSide >= 0.35);
  assert.equal(cradle.constraints.structuralWallOk, true);
  assert.ok(cradle.constraints.minStructuralWall >= 2.4);
  assert.equal(cradle.constraints.bedFitOk, true);
  assert.ok(cradle.constraints.bedX <= 180);
  assert.ok(cradle.constraints.bedY <= 180);
  assert.equal(cradle.seats.length, 4);
  for (const seat of cradle.seats) {
    assert.equal(seat.clearance, 0.4);
    assert.equal(seat.wallThickness, 2.4);
  }
});

test('binary STL writer emits exact byte counts and parser recovers watertight topology', () => {
  const frame = buildFrameModel();
  const cradle = buildCradleModel();
  for (const model of [frame, cradle]) {
    const buffer = writeBinarySTL(model.mesh);
    assert.equal(buffer.length, 84 + model.mesh.triangleCount() * 50);
    assert.equal(buffer.readUInt32LE(80), model.mesh.triangleCount());
    const parsed = parseBinarySTL(buffer);
    assert.equal(parsed.count, model.mesh.triangleCount());
    assertWatertightPositive(parsed.report, `${model.kind} parsed STL`);
    assert.ok(Math.abs(parsed.report.signedVolume - model.report.signedVolume) / model.report.signedVolume < 0.002);
  }
});

test('binary STL output is deterministic across repeated generation', () => {
  const a1 = writeBinarySTL(buildFrameModel().mesh);
  const a2 = writeBinarySTL(buildFrameModel().mesh);
  const c1 = writeBinarySTL(buildCradleModel().mesh);
  const c2 = writeBinarySTL(buildCradleModel().mesh);
  assert.deepEqual(a1, a2);
  assert.deepEqual(c1, c2);
});

test('generated dist STL artifacts are valid binary STL and match embedded counts', () => {
  for (const name of ['hypar-frame.stl', 'hypar-display-cradle.stl']) {
    const buffer = readFileSync(join(process.cwd(), 'dist', name));
    const parsed = parseBinarySTL(buffer);
    assert.equal(buffer.length, 84 + parsed.count * 50);
    assertWatertightPositive(parsed.report, name);
  }
});

test('mesh bounds stay within print bed for exported artifacts', () => {
  for (const name of ['hypar-frame.stl', 'hypar-display-cradle.stl']) {
    const parsed = parseBinarySTL(readFileSync(join(process.cwd(), 'dist', name)));
    assert.ok(parsed.report.bounds.size.x <= 180, `${name} x size ${parsed.report.bounds.size.x}`);
    assert.ok(parsed.report.bounds.size.y <= 180, `${name} y size ${parsed.report.bounds.size.y}`);
  }
});


test('fused print meshes are single-shell, bedded, self-intersection-free, and support-free', () => {
  for (const model of [buildFrameModel(), buildCradleModel()]) {
    assert.equal(model.print.shells, 1, model.kind);
    assert.equal(model.print.boundaryEdges, 0, model.kind);
    assert.equal(model.print.nonManifoldEdges, 0, model.kind);
    assert.equal(model.print.degenerateTriangles, 0, model.kind);
    assert.equal(model.print.duplicateTriangles, 0, model.kind);
    assert.equal(model.print.zmin, 0, model.kind);
    assert.ok(model.print.bedContactArea > 0, model.kind);
    assert.equal(model.print.overhang45Area, 0, model.kind);
    assert.ok(model.print.signedVolume > 0, model.kind);
  }
});

test('frame and cradle have certified positive-volume clearance in the seated pose and insertion sweep', () => {
  const kit = buildPrintKit();
  assert.equal(kit.assembly.ok, true);
  assert.equal(kit.assembly.intersects, false);
  assert.equal(kit.assembly.intersectionVolume, 0);
  assert.ok(kit.assembly.seatedClearance >= FABRICATION_LIMITS.minFdmClearance);
  assert.ok(kit.assembly.insertionClearanceLowerBound >= FABRICATION_LIMITS.minFdmClearance);
  assert.equal(kit.assembly.insertionClearanceCertified, true);
});
