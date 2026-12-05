import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBinarySTL } from './geometry/mesh.js';
import { analyzeSolid, countSelfIntersectingTrianglePairs } from './geometry/analysis.js';

/**
 * Direct binary-STL printability verification. This reads the exported bytes,
 * not the in-memory constructive geometry, so float32 quantization, byte
 * counts, topology, bed contact, overhangs, and surface crossings are all
 * measured exactly as a slicer receives them.
 */
export function verifyPrintableStl(buffer, file = 'inline.stl') {
  const parsed = parseBinarySTL(buffer);
  const analysis = analyzeSolid(parsed.triangles);
  const selfIntersectingPairs = countSelfIntersectingTrianglePairs(parsed.triangles);
  const failures = [];
  if (parsed.count === 0) failures.push('contains zero triangles');
  if (analysis.shells !== 1) failures.push(`contains ${analysis.shells} connected shells instead of 1`);
  if (analysis.boundaryEdges !== 0) failures.push(`contains ${analysis.boundaryEdges} boundary edges`);
  if (analysis.nonManifoldEdges !== 0) failures.push(`contains ${analysis.nonManifoldEdges} non-manifold edges`);
  if (analysis.orientationMismatches !== 0) failures.push(`contains ${analysis.orientationMismatches} orientation-mismatched edges`);
  if (analysis.degenerateTriangles !== 0) failures.push(`contains ${analysis.degenerateTriangles} degenerate triangles`);
  if (analysis.duplicateTriangles !== 0) failures.push(`contains ${analysis.duplicateTriangles} duplicate triangles`);
  if (!(analysis.signedVolume > 0)) failures.push(`signed volume ${analysis.signedVolume} is not positive`);
  if (analysis.zmin !== 0) failures.push(`zmin is ${analysis.zmin} mm instead of exactly 0 mm`);
  if (!(analysis.bedContactArea > 0)) failures.push('has no downward planar bed-contact area at zmin');
  if (analysis.overhang45Area !== 0) failures.push(`has ${analysis.overhang45Area} mm^2 of elevated overhang area steeper than 45 deg`);
  if (selfIntersectingPairs !== 0) failures.push(`has ${selfIntersectingPairs} nonadjacent intersecting triangle pairs`);
  return {
    file,
    bytes: buffer.length,
    declaredTriangles: parsed.count,
    expectedBytes: 84 + parsed.count * 50,
    ...analysis,
    selfIntersectingPairs,
    printable: failures.length === 0,
    failures,
  };
}

export function verifyStlFiles(paths) {
  return paths.map((path) => verifyPrintableStl(readFileSync(path), path));
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const paths = process.argv.slice(2);
  const selected = paths.length > 0
    ? paths
    : ['hypar-frame.stl', 'hypar-display-cradle.stl'].map((name) => join(process.cwd(), 'dist', name));
  const reports = verifyStlFiles(selected);
  console.log(JSON.stringify({
    units: 'mm',
    overhangRule: 'downward triangles with centroid more than 0.25 mm above zmin and overhang angle greater than 45 deg',
    files: reports,
    printable: reports.every((report) => report.printable),
  }, null, 2));
  if (!reports.every((report) => report.printable)) process.exitCode = 1;
}
