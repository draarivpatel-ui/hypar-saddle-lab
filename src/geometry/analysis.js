/**
 * Direct measurements on triangle data as it exists inside a binary STL:
 * float32 vertex positions. These are the numbers the regression tests
 * and the manifest report, so they never depend on how a solid was
 * authored.
 */
import { vec, add, sub, scale, dot, cross, length } from './mesh.js';

const pointKey = (p) => `${p.x},${p.y},${p.z}`;

/** Round every vertex coordinate to binary32, exactly as an STL stores it. */
export function toFloat32Triangles(triangles) {
  return triangles.map((tri) => tri.map((p) => vec(Math.fround(p.x), Math.fround(p.y), Math.fround(p.z))));
}

function percentile(sorted, fraction) {
  if (sorted.length === 0) return null;
  const position = Math.min(sorted.length - 1, Math.max(0, fraction * (sorted.length - 1)));
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

function boxOf(tri) {
  return {
    min: vec(Math.min(tri[0].x, tri[1].x, tri[2].x), Math.min(tri[0].y, tri[1].y, tri[2].y), Math.min(tri[0].z, tri[1].z, tri[2].z)),
    max: vec(Math.max(tri[0].x, tri[1].x, tri[2].x), Math.max(tri[0].y, tri[1].y, tri[2].y), Math.max(tri[0].z, tri[1].z, tri[2].z)),
  };
}

function rayHitsBox(ox, oy, oz, dx, dy, dz, box, maxT) {
  const o = [ox, oy, oz];
  const d = [dx, dy, dz];
  const axes = ['x', 'y', 'z'];
  let tmin = 0;
  let tmax = maxT;
  for (let k = 0; k < 3; k += 1) {
    const axis = axes[k];
    if (Math.abs(d[k]) < 1e-12) {
      if (o[k] < box.min[axis] || o[k] > box.max[axis]) return false;
    } else {
      let t1 = (box.min[axis] - o[k]) / d[k];
      let t2 = (box.max[axis] - o[k]) / d[k];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }
  }
  return true;
}

function firstHitDistance(face, triangles, boxes, skip) {
  const ox = face.centroid.x - face.normal.x * 1e-4;
  const oy = face.centroid.y - face.normal.y * 1e-4;
  const oz = face.centroid.z - face.normal.z * 1e-4;
  const dx = -face.normal.x;
  const dy = -face.normal.y;
  const dz = -face.normal.z;
  let best = Infinity;
  for (let j = 0; j < triangles.length; j += 1) {
    if (j === skip || !rayHitsBox(ox, oy, oz, dx, dy, dz, boxes[j], best)) continue;
    const [a, b, c] = triangles[j];
    const e1x = b.x - a.x, e1y = b.y - a.y, e1z = b.z - a.z;
    const e2x = c.x - a.x, e2y = c.y - a.y, e2z = c.z - a.z;
    const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
    const det = e1x * hx + e1y * hy + e1z * hz;
    if (Math.abs(det) < 1e-14) continue;
    const f = 1 / det;
    const sx = ox - a.x, sy = oy - a.y, sz = oz - a.z;
    const u = f * (sx * hx + sy * hy + sz * hz);
    if (u < -1e-9 || u > 1 + 1e-9) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = f * (dx * qx + dy * qy + dz * qz);
    if (v < -1e-9 || u + v > 1 + 1e-9) continue;
    const t = f * (e2x * qx + e2y * qy + e2z * qz);
    if (t > 1e-6 && t < best) best = t;
  }
  return best;
}

/**
 * Sampled wall thickness: from each triangle centroid, cast a ray along
 * the inward normal and record the first surface hit. Sharp ridges and
 * keels legitimately report small values, so the percentiles matter more
 * than the minimum.
 */
function thicknessSamples(triangles, faces) {
  const boxes = triangles.map(boxOf);
  const samples = [];
  for (let i = 0; i < triangles.length; i += 1) {
    const hit = firstHitDistance(faces[i], triangles, boxes, i);
    if (Number.isFinite(hit)) samples.push(hit);
  }
  return samples.sort((a, b) => a - b);
}

/**
 * Measure a triangle soup exactly as stored in a binary STL.
 *
 * Overhang convention: 0 deg is a vertical wall and 90 deg is a horizontal
 * ceiling, so a face is unsupported when its downward normal component
 * exceeds sin(45 deg). Faces lying in the bed plane (all vertices at zmin)
 * are bed contact, not overhang. For the strict printability gate, only
 * triangles whose centroids are more than 0.25 mm above zmin count as
 * elevated overhang area.
 */
export function analyzeSolid(triangles, options = {}) {
  const count = triangles.length;
  const edges = new Map();
  const triangleCounts = new Map();
  const parent = triangles.map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const faces = [];
  const min = vec(Infinity, Infinity, Infinity);
  const max = vec(-Infinity, -Infinity, -Infinity);
  let signedVolume = 0;
  let surfaceArea = 0;
  let degenerate = 0;

  for (let i = 0; i < count; i += 1) {
    const [a, b, c] = triangles[i];
    for (const p of [a, b, c]) {
      min.x = Math.min(min.x, p.x); min.y = Math.min(min.y, p.y); min.z = Math.min(min.z, p.z);
      max.x = Math.max(max.x, p.x); max.y = Math.max(max.y, p.y); max.z = Math.max(max.z, p.z);
    }
    const normalVector = cross(sub(b, a), sub(c, a));
    const twiceArea = length(normalVector);
    const keys = [pointKey(a), pointKey(b), pointKey(c)];
    if (new Set(keys).size !== 3 || !(twiceArea > 0)) degenerate += 1;
    const triangleKey = [...keys].sort().join('|');
    triangleCounts.set(triangleKey, (triangleCounts.get(triangleKey) || 0) + 1);
    for (let k = 0; k < 3; k += 1) {
      const ka = keys[k];
      const kb = keys[(k + 1) % 3];
      const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      let entry = edges.get(key);
      if (!entry) {
        entry = { count: 0, forward: 0, reverse: 0, triangles: [] };
        edges.set(key, entry);
      }
      entry.count += 1;
      if (ka < kb) entry.forward += 1;
      else entry.reverse += 1;
      entry.triangles.push(i);
    }
    const area = twiceArea / 2;
    signedVolume += dot(a, cross(b, c)) / 6;
    surfaceArea += area;
    faces.push({
      normal: scale(normalVector, 1 / twiceArea),
      area,
      centroid: scale(add(add(a, b), c), 1 / 3),
    });
  }

  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  let orientationMismatches = 0;
  for (const entry of edges.values()) {
    if (entry.count === 1) boundaryEdges += 1;
    else if (entry.count !== 2) nonManifoldEdges += 1;
    else if (entry.forward !== 1 || entry.reverse !== 1) orientationMismatches += 1;
    if (entry.count >= 2) {
      const ra = find(entry.triangles[0]);
      const rb = find(entry.triangles[1]);
      if (ra !== rb) parent[rb] = ra;
    }
  }
  let duplicateTriangles = 0;
  for (const seen of triangleCounts.values()) {
    if (seen > 1) duplicateTriangles += seen - 1;
  }
  const roots = new Set();
  for (let i = 0; i < count; i += 1) roots.add(find(i));

  let bedContactArea = 0;
  let downFacingArea = 0;
  let overhang45Area = 0;
  let maxOverhangAngle = 0;
  const overhangLimit = Math.sin((45 * Math.PI) / 180);
  const elevatedOverhangZ = min.z + (options.elevatedOverhangHeight ?? 0.25);
  for (let i = 0; i < count; i += 1) {
    const face = faces[i];
    if (!(face.normal.z < -1e-12)) continue;
    const onBed = triangles[i].every((p) => Math.abs(p.z - min.z) <= 1e-9);
    if (onBed) {
      bedContactArea += face.area;
      continue;
    }
    downFacingArea += face.area;
    if (!(face.centroid.z > elevatedOverhangZ)) continue;
    const angle = (Math.asin(Math.min(1, -face.normal.z)) * 180) / Math.PI;
    maxOverhangAngle = Math.max(maxOverhangAngle, angle);
    if (-face.normal.z > overhangLimit) overhang45Area += face.area;
  }

  const report = {
    triangles: count,
    vertices: new Set(triangles.flat().map(pointKey)).size,
    shells: roots.size,
    boundaryEdges,
    nonManifoldEdges,
    orientationMismatches,
    degenerateTriangles: degenerate,
    duplicateTriangles,
    watertight: boundaryEdges === 0 && nonManifoldEdges === 0 && orientationMismatches === 0 && degenerate === 0 && duplicateTriangles === 0,
    signedVolume,
    surfaceArea,
    bounds: { min, max, size: sub(max, min) },
    zmin: Object.is(min.z, -0) ? 0 : min.z,
    zmax: Object.is(max.z, -0) ? 0 : max.z,
    bedContactArea,
    downFacingArea,
    elevatedOverhangHeight: options.elevatedOverhangHeight ?? 0.25,
    overhang45Area,
    maxOverhangAngle,
  };
  if (options.thickness) {
    const samples = thicknessSamples(triangles, faces);
    report.thickness = {
      samples: samples.length,
      min: samples[0] ?? null,
      p001: percentile(samples, 0.001),
      p01: percentile(samples, 0.01),
      p10: percentile(samples, 0.1),
      median: percentile(samples, 0.5),
    };
  }
  return report;
}

function axisProjection(points, axis) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    const v = dot(p, axis);
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  return { min, max };
}

function separatedOnAxis(pointsA, pointsB, axis, tolerance = 1e-7) {
  const size = length(axis);
  if (!(size > 1e-12)) return false;
  const unit = scale(axis, 1 / size);
  const a = axisProjection(pointsA, unit);
  const b = axisProjection(pointsB, unit);
  return a.min > b.max + tolerance || b.min > a.max + tolerance;
}

function projectTriangle2D(triangle, normal) {
  const ax = Math.abs(normal.x);
  const ay = Math.abs(normal.y);
  const az = Math.abs(normal.z);
  return triangle.map((p) => (ax >= ay && ax >= az ? [p.y, p.z] : ay >= az ? [p.x, p.z] : [p.x, p.y]));
}

function coplanarTrianglesIntersect(triangleA, triangleB, normal) {
  const a = projectTriangle2D(triangleA, normal);
  const b = projectTriangle2D(triangleB, normal);
  const axes = [];
  for (const polygon of [a, b]) {
    for (let i = 0; i < 3; i += 1) {
      const p = polygon[i];
      const q = polygon[(i + 1) % 3];
      axes.push([q[1] - p[1], -(q[0] - p[0])]);
    }
  }
  for (const axis of axes) {
    const size = Math.hypot(axis[0], axis[1]);
    if (!(size > 1e-12)) continue;
    const ux = axis[0] / size;
    const uy = axis[1] / size;
    const project = (polygon) => {
      let min = Infinity;
      let max = -Infinity;
      for (const p of polygon) {
        const v = p[0] * ux + p[1] * uy;
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
      return { min, max };
    };
    const pa = project(a);
    const pb = project(b);
    if (pa.min > pb.max + 1e-7 || pb.min > pa.max + 1e-7) return false;
  }
  return true;
}

/** Conservative triangle intersection test, including coplanar overlap. */
export function trianglesIntersect(triangleA, triangleB) {
  const normalA = cross(sub(triangleA[1], triangleA[0]), sub(triangleA[2], triangleA[0]));
  const normalB = cross(sub(triangleB[1], triangleB[0]), sub(triangleB[2], triangleB[0]));
  const lengthA = length(normalA);
  const lengthB = length(normalB);
  if (!(lengthA > 0) || !(lengthB > 0)) return false;
  const unitA = scale(normalA, 1 / lengthA);
  const unitB = scale(normalB, 1 / lengthB);
  // Float32 quantization can make two triangles that were coplanar in the
  // exact constructive solid differ by a few microradians and fractions of
  // a micrometre. Treat only that numerical-scale noise as coplanar; larger
  // tilts still use the full three-dimensional test.
  const parallel = length(cross(unitA, unitB)) < 1e-6;
  if (parallel) {
    const planeGap = dot(unitA, sub(triangleB[0], triangleA[0]));
    if (Math.abs(planeGap) > 1e-5) return false;
    return coplanarTrianglesIntersect(triangleA, triangleB, unitA);
  }
  const edgesA = [sub(triangleA[1], triangleA[0]), sub(triangleA[2], triangleA[1]), sub(triangleA[0], triangleA[2])];
  const edgesB = [sub(triangleB[1], triangleB[0]), sub(triangleB[2], triangleB[1]), sub(triangleB[0], triangleB[2])];
  const axes = [unitA, unitB];
  for (const edgeA of edgesA) for (const edgeB of edgesB) axes.push(cross(edgeA, edgeB));
  for (const axis of axes) {
    if (separatedOnAxis(triangleA, triangleB, axis)) return false;
  }
  return true;
}

function triangleBox(triangle) {
  return boxOf(triangle);
}

function boxesOverlap(a, b, margin = 1e-7) {
  return a.min.x <= b.max.x + margin && b.min.x <= a.max.x + margin
    && a.min.y <= b.max.y + margin && b.min.y <= a.max.y + margin
    && a.min.z <= b.max.z + margin && b.min.z <= a.max.z + margin;
}

/**
 * Count nonadjacent intersecting triangle pairs inside one surface mesh.
 * Triangles sharing an exact binary-STL vertex are adjacent mesh topology
 * rather than self-intersection. Any positive count is a print-solid defect:
 * either a true crossing, an unmerged partial-edge contact, or a coplanar
 * interior overlap.
 */
export function countSelfIntersectingTrianglePairs(triangles) {
  const keys = triangles.map((tri) => tri.map(pointKey));
  const boxes = triangles.map(triangleBox);
  let crossings = 0;
  for (let i = 0; i < triangles.length; i += 1) {
    for (let j = i + 1; j < triangles.length; j += 1) {
      if (!boxesOverlap(boxes[i], boxes[j])) continue;
      if (keys[i].some((key) => keys[j].includes(key))) continue;
      if (trianglesIntersect(triangles[i], triangles[j])) crossings += 1;
    }
  }
  return crossings;
}

/**
 * Exact surface-crossing test between two triangle soups. Returns the
 * number of triangle pairs whose edges pass through the interior of the
 * other triangle, so any positive count means the two shells intersect.
 */
export function countCrossingTrianglePairs(trianglesA, trianglesB) {
  const boxesB = trianglesB.map(([a, b, c]) => ({
    min: vec(Math.min(a.x, b.x, c.x), Math.min(a.y, b.y, c.y), Math.min(a.z, b.z, c.z)),
    max: vec(Math.max(a.x, b.x, c.x), Math.max(a.y, b.y, c.y), Math.max(a.z, b.z, c.z)),
  }));
  let crossings = 0;
  for (const tri of trianglesA) {
    const box = {
      min: vec(Math.min(tri[0].x, tri[1].x, tri[2].x), Math.min(tri[0].y, tri[1].y, tri[2].y), Math.min(tri[0].z, tri[1].z, tri[2].z)),
      max: vec(Math.max(tri[0].x, tri[1].x, tri[2].x), Math.max(tri[0].y, tri[1].y, tri[2].y), Math.max(tri[0].z, tri[1].z, tri[2].z)),
    };
    for (let j = 0; j < trianglesB.length; j += 1) {
      const other = boxesB[j];
      if (box.min.x > other.max.x || other.min.x > box.max.x) continue;
      if (box.min.y > other.max.y || other.min.y > box.max.y) continue;
      if (box.min.z > other.max.z || other.min.z > box.max.z) continue;
      if (edgesCross(tri, trianglesB[j]) || edgesCross(trianglesB[j], tri)) crossings += 1;
    }
  }
  return crossings;
}

function edgesCross(tri, other) {
  const [a, b, c] = other;
  const n = cross(sub(b, a), sub(c, a));
  const offset = dot(n, a);
  for (let k = 0; k < 3; k += 1) {
    const p = tri[k];
    const q = tri[(k + 1) % 3];
    const sp = dot(n, p) - offset;
    const sq = dot(n, q) - offset;
    if (sp === 0 || sq === 0 || (sp > 0) === (sq > 0)) continue;
    const t = sp / (sp - sq);
    const hit = add(p, scale(sub(q, p), t));
    if (pointInsideTriangle(hit, a, b, c, n)) return true;
  }
  return false;
}

function pointInsideTriangle(p, a, b, c, n) {
  const unit = scale(n, 1 / length(n));
  for (const [u, v] of [[a, b], [b, c], [c, a]]) {
    if (dot(cross(sub(v, u), sub(p, u)), unit) <= 1e-9) return false;
  }
  return true;
}
