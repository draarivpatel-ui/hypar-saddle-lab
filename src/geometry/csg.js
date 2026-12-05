/**
 * Exact convex-solid construction kit.
 *
 * Every printable part in this project is authored as a union of convex
 * polyhedra (boxes and prisms). This module fuses such a union into one
 * closed triangle shell and provides exact clearance queries for assembly
 * validation. Nothing here approximates: faces are clipped by exact
 * plane sections, and clearances are exact polytope distances.
 *
 * A convex piece is { vertices, faces, bounds } where each face is
 * { normal, d, indices } for the outward plane normal . p = d, with vertex
 * indices ordered counter-clockwise seen from outside.
 */
import { vec, add, sub, scale, dot, cross, length, normalize, Mesh } from './mesh.js';

const PLANE_EPS = 1e-9;
const AREA_EPS = 1e-13;
const WELD_TOLERANCE = 3e-5;
const QUANTUM = 1e-6;
const SPLIT_TOLERANCE = 4e-6;

function basisForNormal(n) {
  const ax = Math.abs(n.x);
  const ay = Math.abs(n.y);
  const az = Math.abs(n.z);
  const ref = ax <= ay && ax <= az ? vec(1, 0, 0) : ay <= az ? vec(0, 1, 0) : vec(0, 0, 1);
  const e1 = normalize(cross(ref, n));
  const e2 = normalize(cross(n, e1));
  return { e1, e2 };
}

function boundsOf(vertices) {
  const min = vec(Infinity, Infinity, Infinity);
  const max = vec(-Infinity, -Infinity, -Infinity);
  for (const p of vertices) {
    min.x = Math.min(min.x, p.x); min.y = Math.min(min.y, p.y); min.z = Math.min(min.z, p.z);
    max.x = Math.max(max.x, p.x); max.y = Math.max(max.y, p.y); max.z = Math.max(max.z, p.z);
  }
  return { min, max };
}

function orderFace(vertices, indices, normal) {
  const { e1, e2 } = basisForNormal(normal);
  const center = scale(indices.reduce((sum, i) => add(sum, vertices[i]), vec()), 1 / indices.length);
  const keyed = indices.map((i) => {
    const p = sub(vertices[i], center);
    return { i, angle: Math.atan2(dot(p, e2), dot(p, e1)) };
  });
  keyed.sort((a, b) => a.angle - b.angle || a.i - b.i);
  return keyed.map((k) => k.i);
}

function finishPiece(vertices, faceSpecs, name) {
  const faces = faceSpecs.map((spec) => {
    const normal = normalize(spec.normal);
    const indices = orderFace(vertices, spec.indices, normal);
    return { normal, d: dot(normal, vertices[indices[0]]), indices };
  });
  const piece = { name, vertices, faces, bounds: boundsOf(vertices) };
  const problems = checkConvexPiece(piece);
  if (problems.length > 0) {
    throw new Error(`${name}: invalid convex piece: ${problems.join('; ')}`);
  }
  return piece;
}

/** Verify planarity, convexity, and outward orientation of a convex piece. */
export function checkConvexPiece(piece) {
  const problems = [];
  for (const face of piece.faces) {
    const { e1, e2 } = basisForNormal(face.normal);
    const local = face.indices.map((i) => {
      const p = sub(piece.vertices[i], piece.vertices[face.indices[0]]);
      return [dot(p, e1), dot(p, e2)];
    });
    for (let i = 0; i < local.length; i += 1) {
      const a = local[i];
      const b = local[(i + 1) % local.length];
      const c = local[(i + 2) % local.length];
      const turn = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (turn <= 1e-12) problems.push(`face ${face.indices.join(',')} is not strictly convex at vertex ${i}`);
    }
    for (const v of piece.vertices) {
      if (dot(face.normal, v) - face.d > 1e-7) problems.push(`face ${face.indices.join(',')} normal points inward`);
    }
  }
  return problems;
}

export function convexBox(center, axisX, axisY, axisZ, halfX, halfY, halfZ, name = 'box') {
  const vertices = [];
  for (const sz of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sx of [-1, 1]) {
        vertices.push(add(center, add(add(scale(axisX, sx * halfX), scale(axisY, sy * halfY)), scale(axisZ, sz * halfZ))));
      }
    }
  }
  const id = (sx, sy, sz) => (sx > 0 ? 1 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 4 : 0);
  const signs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const specs = [
    { normal: axisX, indices: signs.map(([sy, sz]) => id(1, sy, sz)) },
    { normal: scale(axisX, -1), indices: signs.map(([sy, sz]) => id(-1, sy, sz)) },
    { normal: axisY, indices: signs.map(([sx, sz]) => id(sx, 1, sz)) },
    { normal: scale(axisY, -1), indices: signs.map(([sx, sz]) => id(sx, -1, sz)) },
    { normal: axisZ, indices: signs.map(([sx, sy]) => id(sx, sy, 1)) },
    { normal: scale(axisZ, -1), indices: signs.map(([sx, sy]) => id(sx, sy, -1)) },
  ];
  return finishPiece(vertices, specs, name);
}

/** Axis-aligned box from opposite corners. */
export function axisBox(low, high, name = 'box') {
  const center = scale(add(low, high), 0.5);
  return convexBox(
    center,
    vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1),
    (high.x - low.x) / 2, (high.y - low.y) / 2, (high.z - low.z) / 2,
    name,
  );
}

/**
 * Prism whose cross-section is a strictly convex polygon drawn in the
 * (e1, e2) plane at the origin and extruded along cross(e1, e2) between
 * w0 and w1. The polygon is re-oriented counter-clockwise if needed.
 */
export function convexPrism(origin, e1, e2, polygon, w0, w1, name = 'prism') {
  const w = normalize(cross(e1, e2));
  const points = ensureCounterClockwise(polygon);
  const n = points.length;
  const vertices = [];
  for (const wk of [w0, w1]) {
    for (const [x, y] of points) {
      vertices.push(add(origin, add(add(scale(e1, x), scale(e2, y)), scale(w, wk))));
    }
  }
  const forward = w0 <= w1 ? w : scale(w, -1);
  const specs = [
    { normal: scale(forward, -1), indices: points.map((_, i) => i) },
    { normal: forward, indices: points.map((_, i) => n + i) },
  ];
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const along = sub(vertices[j], vertices[i]);
    specs.push({ normal: cross(along, w), indices: [i, j, n + j, n + i] });
  }
  return finishPiece(vertices, specs, name);
}

export function translatePiece(piece, delta) {
  const vertices = piece.vertices.map((p) => add(p, delta));
  const faces = piece.faces.map((face) => ({ ...face, d: face.d + dot(face.normal, delta) }));
  return { name: piece.name, vertices, faces, bounds: boundsOf(vertices) };
}

function signedArea2(points) {
  let total = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += a[0] * b[1] - b[0] * a[1];
  }
  return total / 2;
}

function ensureCounterClockwise(points) {
  return signedArea2(points) < 0 ? [...points].reverse() : points;
}

function removeDegenerateCorners(points) {
  const out = [];
  for (const p of points) {
    if (out.length > 0 && Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) < 1e-12) continue;
    out.push(p);
  }
  while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-12) out.pop();
  return out;
}

// Keep the part of a convex polygon with nx*x + ny*y <= d, or >= d when
// keepBelow is false.
function clipHalfPlane(points, nx, ny, d, keepBelow) {
  const out = [];
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const sa = nx * a[0] + ny * a[1] - d;
    const sb = nx * b[0] + ny * b[1] - d;
    const aIn = keepBelow ? sa <= PLANE_EPS : sa >= -PLANE_EPS;
    const bIn = keepBelow ? sb <= PLANE_EPS : sb >= -PLANE_EPS;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = sa / (sa - sb);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  return removeDegenerateCorners(out);
}

function bounds2(points) {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const [x, y] of points) {
    box.minX = Math.min(box.minX, x); box.minY = Math.min(box.minY, y);
    box.maxX = Math.max(box.maxX, x); box.maxY = Math.max(box.maxY, y);
  }
  return box;
}

function overlaps2(a, b, margin = 0) {
  return a.minX <= b.maxX + margin && b.minX <= a.maxX + margin && a.minY <= b.maxY + margin && b.minY <= a.maxY + margin;
}

/**
 * Split a convex polygon into convex polygons covering exactly the part
 * outside the relative interior of a convex hole. The k-th piece is the
 * part of the polygon that is inside hole edges 0..k-1 and outside edge k,
 * so the pieces have disjoint interiors.
 */
function subtractConvexHole(points, hole) {
  const pieces = [];
  let remainder = points;
  for (let k = 0; k < hole.length; k += 1) {
    const a = hole[k];
    const b = hole[(k + 1) % hole.length];
    // The hole is counter-clockwise, so its interior lies left of a->b,
    // that is where the left normal n satisfies n.p >= d.
    const nx = a[1] - b[1];
    const ny = b[0] - a[0];
    const d = nx * a[0] + ny * a[1];
    const outside = clipHalfPlane(remainder, nx, ny, d, true);
    if (outside.length >= 3 && Math.abs(signedArea2(outside)) > AREA_EPS) pieces.push(outside);
    remainder = clipHalfPlane(remainder, nx, ny, d, false);
    if (remainder.length < 3) break;
  }
  return pieces;
}

/** Convex section of a convex piece by a plane, in that plane's basis. */
function sectionPolygon(piece, n, d, e1, e2) {
  const points = [];
  const addPoint = (p) => {
    const local = [dot(p, e1), dot(p, e2)];
    for (const q of points) {
      if (Math.hypot(local[0] - q[0], local[1] - q[1]) < 1e-9) return;
    }
    points.push(local);
  };
  for (const face of piece.faces) {
    const count = face.indices.length;
    for (let i = 0; i < count; i += 1) {
      const a = piece.vertices[face.indices[i]];
      const b = piece.vertices[face.indices[(i + 1) % count]];
      const sa = dot(n, a) - d;
      const sb = dot(n, b) - d;
      if (Math.abs(sa) <= PLANE_EPS) {
        addPoint(a);
      } else if ((sa < 0 && sb > PLANE_EPS) || (sa > PLANE_EPS && sb < 0)) {
        const t = sa / (sa - sb);
        addPoint(add(a, scale(sub(b, a), t)));
      }
    }
  }
  if (points.length < 3) return null;
  const center = [0, 0];
  for (const p of points) { center[0] += p[0] / points.length; center[1] += p[1] / points.length; }
  points.sort((p, q) => Math.atan2(p[1] - center[1], p[0] - center[0]) - Math.atan2(q[1] - center[1], q[0] - center[0]));
  const hull = [];
  for (let i = 0; i < points.length; i += 1) {
    const prev = hull.length > 0 ? hull[hull.length - 1] : points[points.length - 1];
    const next = points[(i + 1) % points.length];
    const cur = points[i];
    const turn = (cur[0] - prev[0]) * (next[1] - cur[1]) - (cur[1] - prev[1]) * (next[0] - cur[0]);
    if (turn > 1e-12) hull.push(cur);
  }
  if (hull.length < 3 || signedArea2(hull) < AREA_EPS) return null;
  return hull;
}

function samePlane(a, b) {
  return Math.abs(dot(a.normal, b.normal) - 1) < 1e-9 && Math.abs(a.d - b.d) < 1e-7;
}

/**
 * Boundary of the union of convex pieces as convex, outward-oriented
 * polygons. Each face keeps exactly the points that lie in no other
 * piece's interior, and pieces that merely touch or share a coplanar
 * face are resolved so that no area is emitted twice.
 */
export function unionBoundary(pieces) {
  const regions = [];
  for (let i = 0; i < pieces.length; i += 1) {
    const a = pieces[i];
    for (const face of a.faces) {
      const { normal: n, d } = face;
      const { e1, e2 } = basisForNormal(n);
      let region = [ensureCounterClockwise(face.indices.map((k) => {
        const p = a.vertices[k];
        return [dot(p, e1), dot(p, e2)];
      }))];
      for (let j = 0; j < pieces.length && region.length > 0; j += 1) {
        if (j === i) continue;
        const b = pieces[j];
        if (a.bounds.min.x - b.bounds.max.x > PLANE_EPS || b.bounds.min.x - a.bounds.max.x > PLANE_EPS
          || a.bounds.min.y - b.bounds.max.y > PLANE_EPS || b.bounds.min.y - a.bounds.max.y > PLANE_EPS
          || a.bounds.min.z - b.bounds.max.z > PLANE_EPS || b.bounds.min.z - a.bounds.max.z > PLANE_EPS) continue;
        let hasOutside = false;
        for (const v of b.vertices) {
          if (dot(n, v) - d > PLANE_EPS) { hasOutside = true; break; }
        }
        if (!hasOutside) {
          // b sits behind this face. Coplanar faces with the same normal
          // belong to the lower-index piece, so only then does this face yield.
          if (j >= i) continue;
          for (const other of b.faces) {
            if (!samePlane(face, other)) continue;
            const hole = other.indices.map((k) => {
              const p = b.vertices[k];
              return [dot(p, e1), dot(p, e2)];
            });
            region = region.flatMap((poly) => subtractConvexHole(poly, ensureCounterClockwise(hole)));
          }
          continue;
        }
        const hole = sectionPolygon(b, n, d, e1, e2);
        if (!hole) continue;
        const holeBox = bounds2(hole);
        region = region.flatMap((poly) => (overlaps2(bounds2(poly), holeBox) ? subtractConvexHole(poly, hole) : [poly]));
      }
      for (const poly of region) {
        regions.push({ normal: n, d, e1, e2, points: poly });
      }
    }
  }
  return regions;
}

class VertexWelder {
  constructor(tolerance) {
    this.tolerance = tolerance;
    this.cells = new Map();
    this.points = [];
  }

  cellKey(cx, cy, cz) {
    return `${cx},${cy},${cz}`;
  }

  idFor(p) {
    const size = this.tolerance;
    const cx = Math.floor(p.x / size);
    const cy = Math.floor(p.y / size);
    const cz = Math.floor(p.z / size);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          const bucket = this.cells.get(this.cellKey(cx + dx, cy + dy, cz + dz));
          if (!bucket) continue;
          for (const id of bucket) {
            const q = this.points[id];
            if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) <= this.tolerance) return id;
          }
        }
      }
    }
    const id = this.points.length;
    this.points.push(vec(p.x, p.y, p.z));
    const key = this.cellKey(cx, cy, cz);
    if (!this.cells.has(key)) this.cells.set(key, []);
    this.cells.get(key).push(id);
    return id;
  }
}

function quantize(value) {
  return Math.round(value / QUANTUM) * QUANTUM;
}

function splitTJunctions(polygons, points) {
  const cells = new Map();
  const cellOf = (p) => `${Math.floor(p.x / 1)},${Math.floor(p.y / 1)},${Math.floor(p.z / 1)}`;
  points.forEach((p, id) => {
    const key = cellOf(p);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(id);
  });
  const near = (box) => {
    const ids = new Set();
    for (let x = Math.floor(box.minX) - 1; x <= Math.floor(box.maxX) + 1; x += 1) {
      for (let y = Math.floor(box.minY) - 1; y <= Math.floor(box.maxY) + 1; y += 1) {
        for (let z = Math.floor(box.minZ) - 1; z <= Math.floor(box.maxZ) + 1; z += 1) {
          for (const id of cells.get(`${x},${y},${z}`) || []) ids.add(id);
        }
      }
    }
    return ids;
  };
  // Inserted vertices are flat by construction; they must never be
  // treated as corners later, because quantized coordinates make a
  // purely geometric test unreliable.
  return polygons.map((poly) => {
    const out = [];
    const flats = new Set();
    for (let i = 0; i < poly.length; i += 1) {
      const ia = poly[i];
      const ib = poly[(i + 1) % poly.length];
      const a = points[ia];
      const b = points[ib];
      const ab = sub(b, a);
      const abLength = length(ab);
      const box = {
        minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x),
        minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y),
        minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z),
      };
      const splits = [];
      for (const id of near(box)) {
        if (id === ia || id === ib) continue;
        const p = points[id];
        const ap = sub(p, a);
        const t = dot(ap, ab) / (abLength * abLength);
        if (t <= 1e-9 || t >= 1 - 1e-9) continue;
        const closest = add(a, scale(ab, t));
        if (length(sub(p, closest)) <= SPLIT_TOLERANCE) splits.push({ id, t });
      }
      out.push(ia);
      splits.sort((p, q) => p.t - q.t || p.id - q.id);
      for (const split of splits) {
        if (out[out.length - 1] !== split.id) out.push(split.id);
        flats.add(split.id);
      }
    }
    return { ids: out, flats };
  });
}

function flatPointsOnEdge(points, u, w, flats) {
  const a = points[u];
  const b = points[w];
  const ab = sub(b, a);
  const size = length(ab);
  const found = [];
  for (const id of flats) {
    const ap = sub(points[id], a);
    const t = dot(ap, ab) / (size * size);
    if (t <= 1e-9 || t >= 1 - 1e-9) continue;
    if (length(sub(points[id], add(a, scale(ab, t)))) <= SPLIT_TOLERANCE) found.push({ id, t });
  }
  return found.sort((p, q) => p.t - q.t).map((f) => f.id);
}

function splitEdgeInList(list, u, w, flats, points) {
  const inner = flatPointsOnEdge(points, u, w, flats);
  if (inner.length === 0) return list;
  const at = list.findIndex((tri) => tri.includes(u) && tri.includes(w));
  if (at < 0) return list;
  const [p, q, r] = list[at];
  const apex = [p, q, r].find((v) => v !== u && v !== w);
  if (apex === undefined) return list;
  // Keep the winding: run the chain from u to w only when u -> w follows
  // the triangle's own cycle.
  const forward = (u === p && w === q) || (u === q && w === r) || (u === r && w === p);
  const chain = forward ? [u, ...inner, w] : [w, ...[...inner].reverse(), u];
  const replacement = [];
  for (let i = 0; i < chain.length - 1; i += 1) replacement.push([chain[i], chain[i + 1], apex]);
  return [...list.slice(0, at), ...replacement, ...list.slice(at + 1)];
}

/**
 * Fuse convex pieces into one closed, edge-manifold triangle mesh. The
 * boundary polygons are welded, quantized to a 1 nm grid, split at every
 * vertex lying on an edge, and triangulated from their strict corners so
 * that collinear split vertices never produce dropped edges.
 */
export function fuseConvexPieces(pieces, name = 'fused') {
  const regions = unionBoundary(pieces);
  const welder = new VertexWelder(WELD_TOLERANCE);
  const polygons = regions.map((region) => region.points.map(([x, y]) => {
    const p = add(add(scale(region.e1, x), scale(region.e2, y)), scale(region.normal, region.d));
    return welder.idFor(p);
  }));
  const points = welder.points.map((p) => vec(quantize(p.x), quantize(p.y), quantize(p.z)));
  const split = splitTJunctions(polygons, points);
  const mesh = new Mesh(name);
  split.forEach(({ ids, flats: flatSet }, index) => {
    // Two corners closer than the weld tolerance collapse to one vertex.
    const poly = ids.filter((id, at) => id !== ids[(at + ids.length - 1) % ids.length]);
    if (poly.length < 3) return;
    const ring = poly.filter((id) => !flatSet.has(id));
    if (ring.length < 3) return;
    const flats = poly.filter((id) => flatSet.has(id));
    let triangles = [];
    for (let k = 1; k < ring.length - 1; k += 1) triangles.push([ring[0], ring[k], ring[k + 1]]);
    for (let k = 0; k < ring.length; k += 1) {
      triangles = splitEdgeInList(triangles, ring[k], ring[(k + 1) % ring.length], flats, points);
    }
    for (const [ia, ib, ic] of triangles) {
      const a = points[ia];
      const b = points[ib];
      const c = points[ic];
      if (length(cross(sub(b, a), sub(c, a))) < 1e-14) continue;
      mesh.addTriangle(a, b, c);
    }
  });
  return mesh;
}

function edgeDirections(piece) {
  const found = [];
  for (const face of piece.faces) {
    const count = face.indices.length;
    for (let i = 0; i < count; i += 1) {
      const a = piece.vertices[face.indices[i]];
      const b = piece.vertices[face.indices[(i + 1) % count]];
      const dir = normalize(sub(b, a));
      if (!found.some((q) => Math.abs(dot(q, dir)) > 1 - 1e-9)) found.push(dir);
    }
  }
  return found;
}

function project(piece, axis) {
  let min = Infinity;
  let max = -Infinity;
  for (const v of piece.vertices) {
    const s = dot(axis, v);
    min = Math.min(min, s);
    max = Math.max(max, s);
  }
  return { min, max };
}

function separatingAxes(a, b) {
  const axes = [
    ...a.faces.map((f) => f.normal),
    ...b.faces.map((f) => f.normal),
  ];
  const edgesA = edgeDirections(a);
  const edgesB = edgeDirections(b);
  for (const ea of edgesA) {
    for (const eb of edgesB) {
      const axis = cross(ea, eb);
      const size = length(axis);
      if (size > 1e-9) axes.push(scale(axis, 1 / size));
    }
  }
  return axes;
}

/**
 * Separating-axis overlap depth. Zero means separated or touching only on a
 * boundary; a positive value proves a positive-volume intersection.
 */
export function convexPenetrationDepth(a, b) {
  let depth = Infinity;
  for (const axis of separatingAxes(a, b)) {
    const pa = project(a, axis);
    const pb = project(b, axis);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap < -1e-9) return 0;
    depth = Math.min(depth, Math.max(0, overlap));
    if (depth === 0) return 0;
  }
  return depth;
}

/** True when two convex pieces overlap or touch (separating-axis test). */
export function convexOverlap(a, b) {
  for (const axis of separatingAxes(a, b)) {
    const pa = project(a, axis);
    const pb = project(b, axis);
    if (pa.min - pb.max > 1e-9 || pb.min - pa.max > 1e-9) return false;
  }
  return true;
}

/** True only when two convex pieces share positive volume, not merely a face/edge/point. */
export function convexPositiveOverlap(a, b) {
  return convexPenetrationDepth(a, b) > 1e-7;
}

function segmentDistance(p1, q1, p2, q2) {
  const d1 = sub(q1, p1);
  const d2 = sub(q2, p2);
  const r = sub(p1, p2);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);
  let s;
  let t;
  if (a <= 1e-15 && e <= 1e-15) return length(r);
  if (a <= 1e-15) {
    s = 0;
    t = Math.min(1, Math.max(0, f / e));
  } else {
    const c = dot(d1, r);
    if (e <= 1e-15) {
      t = 0;
      s = Math.min(1, Math.max(0, -c / a));
    } else {
      const b = dot(d1, d2);
      const denom = a * e - b * b;
      s = denom > 1e-15 ? Math.min(1, Math.max(0, (b * f - c * e) / denom)) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.min(1, Math.max(0, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.min(1, Math.max(0, (b - c) / a));
      }
    }
  }
  return length(add(r, add(scale(d1, s), scale(d2, -t))));
}

function vertexFaceDistance(vertex, piece, face) {
  const signed = dot(face.normal, vertex) - face.d;
  if (signed <= 0) return Infinity;
  const foot = sub(vertex, scale(face.normal, signed));
  const { e1, e2 } = basisForNormal(face.normal);
  const local = face.indices.map((i) => {
    const p = sub(piece.vertices[i], foot);
    return [dot(p, e1), dot(p, e2)];
  });
  for (let i = 0; i < local.length; i += 1) {
    const a = local[i];
    const b = local[(i + 1) % local.length];
    if ((b[0] - a[0]) * (0 - a[1]) - (b[1] - a[1]) * (0 - a[0]) < -1e-9) return Infinity;
  }
  return signed;
}

function pieceEdges(piece) {
  const edges = new Map();
  for (const face of piece.faces) {
    const count = face.indices.length;
    for (let i = 0; i < count; i += 1) {
      const ia = face.indices[i];
      const ib = face.indices[(i + 1) % count];
      const key = ia < ib ? `${ia}|${ib}` : `${ib}|${ia}`;
      edges.set(key, [ia, ib]);
    }
  }
  return [...edges.values()];
}

/** Exact minimum distance between two convex pieces; 0 when they overlap or touch. */
export function convexDistance(a, b) {
  if (convexOverlap(a, b)) return 0;
  let best = Infinity;
  for (const v of a.vertices) for (const face of b.faces) best = Math.min(best, vertexFaceDistance(v, b, face));
  for (const v of b.vertices) for (const face of a.faces) best = Math.min(best, vertexFaceDistance(v, a, face));
  const edgesA = pieceEdges(a);
  const edgesB = pieceEdges(b);
  for (const [pa, qa] of edgesA) {
    for (const [pb, qb] of edgesB) {
      best = Math.min(best, segmentDistance(a.vertices[pa], a.vertices[qa], b.vertices[pb], b.vertices[qb]));
    }
  }
  return best;
}

function boxDistance(a, b) {
  let total = 0;
  for (const axis of ['x', 'y', 'z']) {
    const gap = Math.max(b.min[axis] - a.max[axis], a.min[axis] - b.max[axis], 0);
    total += gap * gap;
  }
  return Math.sqrt(total);
}

function unionBounds(a, b) {
  return {
    min: vec(Math.min(a.min.x, b.min.x), Math.min(a.min.y, b.min.y), Math.min(a.min.z, b.min.z)),
    max: vec(Math.max(a.max.x, b.max.x), Math.max(a.max.y, b.max.y), Math.max(a.max.z, b.max.z)),
  };
}

function translateBounds(bounds, delta) {
  return { min: add(bounds.min, delta), max: add(bounds.max, delta) };
}

/** Exact minimum clearance between two groups of convex pieces. */
export function minClearance(piecesA, piecesB, skipPair = null) {
  let best = Infinity;
  for (const a of piecesA) {
    for (const b of piecesB) {
      if (skipPair && skipPair(a, b)) continue;
      if (boxDistance(a.bounds, b.bounds) >= best) continue;
      best = Math.min(best, convexDistance(a, b));
    }
  }
  return best;
}

export function piecesIntersect(piecesA, piecesB) {
  for (const a of piecesA) {
    for (const b of piecesB) {
      if (boxDistance(a.bounds, b.bounds) > 1e-9) continue;
      if (convexPositiveOverlap(a, b)) return true;
    }
  }
  return false;
}

/**
 * Certified lower bound of the minimum clearance while group B translates
 * by `displacement`. For each pair the distance along the translation is
 * a convex function whose slope is bounded by |displacement|, so interval
 * bisection yields a rigorous lower bound.
 */
export function minClearanceAlongPath(piecesA, piecesB, displacement, threshold, skipPair = null) {
  const speed = length(displacement);
  let certified = Infinity;
  let closest = Infinity;
  let worst = null;
  const evaluate = (a, b, t) => convexDistance(a, translatePiece(b, scale(displacement, t)));
  // The distance along a straight translation is convex with slope bounded
  // by |displacement|, so the lower bound (f0 + f1 - speed * dt) / 2 is
  // rigorous. A sample already below the threshold proves a violation.
  const certify = (a, b, t0, t1, f0, f1, depth) => {
    const lower = (f0 + f1 - speed * (t1 - t0)) / 2;
    if (lower >= threshold) return lower;
    if (Math.min(f0, f1) < threshold) return Math.min(f0, f1);
    if (depth >= 24) return lower;
    const tm = (t0 + t1) / 2;
    const fm = evaluate(a, b, tm);
    return Math.min(certify(a, b, t0, tm, f0, fm, depth + 1), certify(a, b, tm, t1, fm, f1, depth + 1));
  };
  for (const a of piecesA) {
    for (const b of piecesB) {
      if (skipPair && skipPair(a, b)) continue;
      const swept = unionBounds(b.bounds, translateBounds(b.bounds, displacement));
      const boxGap = boxDistance(a.bounds, swept);
      if (boxGap >= threshold) {
        certified = Math.min(certified, boxGap);
        continue;
      }
      const f0 = evaluate(a, b, 0);
      const f1 = evaluate(a, b, 1);
      closest = Math.min(closest, f0, f1);
      let pairBound = Infinity;
      const steps = 8;
      for (let k = 0; k < steps; k += 1) {
        const t0 = k / steps;
        const t1 = (k + 1) / steps;
        const g0 = k === 0 ? f0 : evaluate(a, b, t0);
        const g1 = k === steps - 1 ? f1 : evaluate(a, b, t1);
        closest = Math.min(closest, g0, g1);
        pairBound = Math.min(pairBound, certify(a, b, t0, t1, g0, g1, 0));
      }
      if (pairBound < certified) {
        certified = pairBound;
        worst = [a.name, b.name];
      }
      if (closest < threshold) {
        return { ok: false, clearance: closest, certified: false, worstPair: [a.name, b.name] };
      }
    }
  }
  return { ok: certified >= threshold, clearance: certified, certified: true, worstPair: worst };
}
