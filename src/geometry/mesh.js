export function vec(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export function add(p, q) {
  return vec(p.x + q.x, p.y + q.y, p.z + q.z);
}

export function sub(p, q) {
  return vec(p.x - q.x, p.y - q.y, p.z - q.z);
}

export function scale(p, s) {
  return vec(p.x * s, p.y * s, p.z * s);
}

export function dot(p, q) {
  return p.x * q.x + p.y * q.y + p.z * q.z;
}

export function cross(p, q) {
  return vec(
    p.y * q.z - p.z * q.y,
    p.z * q.x - p.x * q.z,
    p.x * q.y - p.y * q.x,
  );
}

export function length(p) {
  return Math.sqrt(dot(p, p));
}

export function normalize(p) {
  const len = length(p);
  if (len === 0) throw new Error('cannot normalize a zero vector');
  return scale(p, 1 / len);
}

export function centroid(points) {
  const sum = points.reduce((acc, p) => add(acc, p), vec());
  return scale(sum, 1 / points.length);
}

export function triangleNormal(a, b, c) {
  return normalize(cross(sub(b, a), sub(c, a)));
}

function keyOf(p, digits = 5) {
  return `${p.x.toFixed(digits)},${p.y.toFixed(digits)},${p.z.toFixed(digits)}`;
}

function isFinitePoint(p) {
  return Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
}

export class Mesh {
  constructor(name = 'mesh') {
    this.name = name;
    this.triangles = [];
  }

  addTriangle(a, b, c) {
    if (!isFinitePoint(a) || !isFinitePoint(b) || !isFinitePoint(c)) {
      throw new Error(`${this.name}: triangle vertices must be finite`);
    }
    const n = cross(sub(b, a), sub(c, a));
    const normalLength = length(n);
    if (!Number.isFinite(normalLength) || normalLength < 1e-10) throw new Error(`${this.name}: degenerate triangle`);
    this.triangles.push([{ ...a }, { ...b }, { ...c }]);
  }

  addQuad(a, b, c, d) {
    this.addTriangle(a, b, c);
    this.addTriangle(a, c, d);
  }

  triangleCount() {
    return this.triangles.length;
  }

  signedVolume() {
    let total = 0;
    for (const [a, b, c] of this.triangles) {
      total += dot(a, cross(b, c)) / 6;
    }
    return total;
  }

  surfaceArea() {
    let total = 0;
    for (const [a, b, c] of this.triangles) {
      total += length(cross(sub(b, a), sub(c, a))) / 2;
    }
    return total;
  }

  bounds() {
    const min = vec(Infinity, Infinity, Infinity);
    const max = vec(-Infinity, -Infinity, -Infinity);
    for (const tri of this.triangles) {
      for (const p of tri) {
        min.x = Math.min(min.x, p.x); min.y = Math.min(min.y, p.y); min.z = Math.min(min.z, p.z);
        max.x = Math.max(max.x, p.x); max.y = Math.max(max.y, p.y); max.z = Math.max(max.z, p.z);
      }
    }
    return { min, max, size: sub(max, min) };
  }

  validate() {
    return validateTriangles(this.triangles, this.name);
  }
}

function orientTriangleOutward(a, b, c, outwardReference) {
  const n = cross(sub(b, a), sub(c, a));
  return dot(n, outwardReference) >= 0 ? [a, b, c] : [a, c, b];
}

function addOrientedQuad(mesh, quad, outwardReference) {
  const [a, b, c, d] = quad;
  for (const tri of [[a, b, c], [a, c, d]]) {
    const oriented = orientTriangleOutward(tri[0], tri[1], tri[2], outwardReference);
    mesh.addTriangle(...oriented);
  }
}

/**
 * Add a closed rectangular box whose axes are independent direction vectors.
 * axisX/axisY/axisZ need only be linearly independent; lengths are measured
 * along each supplied direction.
 */
export function addOrientedBox(mesh, center, axisX, axisY, axisZ, halfX, halfY, halfZ) {
  const ax = normalize(axisX);
  const ay = normalize(axisY);
  const az = normalize(axisZ);
  if (Math.abs(dot(ax, ay)) > 0.999 || Math.abs(dot(ax, az)) > 0.999 || Math.abs(dot(ay, az)) > 0.999) {
    throw new Error('box axes must be linearly independent');
  }
  const point = (sx, sy, sz) => add(center, add(add(scale(ax, sx * halfX), scale(ay, sy * halfY)), scale(az, sz * halfZ)));
  const p = {
    '---': point(-1, -1, -1), '+--': point(1, -1, -1), '++-': point(1, 1, -1), '-+-': point(-1, 1, -1),
    '--+': point(-1, -1, 1), '+-+': point(1, -1, 1), '+++': point(1, 1, 1), '-++': point(-1, 1, 1),
  };
  const faces = [
    [p['+--'], p['++-'], p['+++'], p['+-+'], scale(ax, halfX)],
    [p['---'], p['--+'], p['-++'], p['-+-'], scale(ax, -halfX)],
    [p['-+-'], p['-++'], p['+++'], p['++-'], scale(ay, halfY)],
    [p['---'], p['+--'], p['+-+'], p['--+'], scale(ay, -halfY)],
    [p['--+'], p['+-+'], p['+++'], p['-++'], scale(az, halfZ)],
    [p['---'], p['-+-'], p['++-'], p['+--'], scale(az, -halfZ)],
  ];
  for (const face of faces) addOrientedQuad(mesh, face.slice(0, 4), face[4]);
}

export function addAxisBox(mesh, center, size) {
  addOrientedBox(
    mesh,
    center,
    vec(1, 0, 0),
    vec(0, 1, 0),
    vec(0, 0, 1),
    size.x / 2,
    size.y / 2,
    size.z / 2,
  );
}

/**
 * Sweep a rectangular section once around a closed center polygon. Each
 * section ring is continuously shared by neighboring sides, yielding a closed,
 * edge-manifold tubular frame without cap seams.
 */
export function addClosedRectangularSweep(mesh, centers, width, height) {
  const n = centers.length;
  if (n < 3) throw new Error('closed sweep requires at least three centers');
  const rings = centers.map((center, i) => {
    const prev = centers[(i - 1 + n) % n];
    const next = centers[(i + 1) % n];
    const tangent = normalize(sub(next, prev));
    let side = cross(tangent, vec(0, 0, 1));
    if (length(side) < 1e-7) side = cross(tangent, vec(0, 1, 0));
    side = normalize(side);
    const up = normalize(cross(side, tangent));
    return [
      add(center, add(scale(side, -width / 2), scale(up, -height / 2))),
      add(center, add(scale(side, width / 2), scale(up, -height / 2))),
      add(center, add(scale(side, width / 2), scale(up, height / 2))),
      add(center, add(scale(side, -width / 2), scale(up, height / 2))),
    ];
  });

  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    for (let k = 0; k < 4; k += 1) {
      const k2 = (k + 1) % 4;
      const quad = [rings[i][k], rings[i][k2], rings[j][k2], rings[j][k]];
      const centerlineMid = scale(add(centers[i], centers[j]), 0.5);
      const faceMid = centroid(quad);
      const radial = sub(faceMid, centerlineMid);
      addOrientedQuad(mesh, quad, radial);
    }
  }
}

export function validateTriangles(triangles, name = 'mesh') {
  const undirected = new Map();
  const directed = new Map();
  const vertexKeys = new Set();
  let degenerate = 0;
  let nonFiniteVertices = 0;

  for (const tri of triangles) {
    for (const point of tri) if (!isFinitePoint(point)) nonFiniteVertices += 1;
    const keys = tri.map((p) => keyOf(p));
    if (new Set(keys).size !== 3) degenerate += 1;
    for (let i = 0; i < 3; i += 1) {
      const a = keys[i];
      const b = keys[(i + 1) % 3];
      vertexKeys.add(a); vertexKeys.add(b);
      const u = a < b ? `${a}|${b}` : `${b}|${a}`;
      undirected.set(u, (undirected.get(u) || 0) + 1);
      const d = `${a}->${b}`;
      directed.set(d, (directed.get(d) || 0) + 1);
    }
  }

  const badEdges = [];
  for (const [edge, count] of undirected) {
    if (count !== 2) {
      badEdges.push({ edge, count });
      continue;
    }
    const [a, b] = edge.split('|');
    const forward = directed.get(`${a}->${b}`) || 0;
    const reverse = directed.get(`${b}->${a}`) || 0;
    if (forward !== 1 || reverse !== 1) badEdges.push({ edge, count, forward, reverse, orientation: 'mismatch' });
  }

  const mesh = new Mesh(name);
  mesh.triangles = triangles;
  const volume = mesh.signedVolume();
  return {
    name,
    triangles: triangles.length,
    vertices: vertexKeys.size,
    edges: undirected.size,
    degenerate,
    nonFiniteVertices,
    badEdges,
    edgeManifold: badEdges.length === 0 && degenerate === 0 && nonFiniteVertices === 0,
    watertight: badEdges.length === 0 && degenerate === 0 && nonFiniteVertices === 0,
    signedVolume: volume,
    positiveVolume: volume > 0,
    surfaceArea: mesh.surfaceArea(),
    bounds: mesh.bounds(),
  };
}

const FLOAT32_MAX = 3.4028234663852886e38;

export function writeBinarySTL(mesh, solidName = mesh.name || 'hypar') {
  const triangles = mesh.triangles;
  const buffer = Buffer.alloc(84 + triangles.length * 50);
  const header = `binary STL generated locally; solid ${solidName}`.slice(0, 79);
  buffer.write(header, 0, 'ascii');
  buffer.writeUInt32LE(triangles.length, 80);
  let offset = 84;
  for (const [a, b, c] of triangles) {
    const n = triangleNormal(a, b, c);
    for (const value of [n.x, n.y, n.z, a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z]) {
      if (!Number.isFinite(value) || Math.abs(value) > FLOAT32_MAX) {
        throw new RangeError(`${mesh.name}: STL values must be finite and within the binary float32 range`);
      }
      buffer.writeFloatLE(value, offset);
      offset += 4;
    }
    buffer.writeUInt16LE(0, offset);
    offset += 2;
  }
  return buffer;
}

export function parseBinarySTL(buffer) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  if (buffer.length < 84) throw new Error('binary STL is shorter than 84 bytes');
  const count = buffer.readUInt32LE(80);
  const expected = 84 + count * 50;
  if (buffer.length !== expected) {
    throw new Error(`binary STL byte length mismatch: got ${buffer.length}, expected ${expected}`);
  }
  const triangles = [];
  let offset = 84;
  for (let i = 0; i < count; i += 1) {
    offset += 12; // stored normal is recomputed by validation rather than trusted
    const points = [];
    for (let vertex = 0; vertex < 3; vertex += 1) {
      points.push(vec(buffer.readFloatLE(offset), buffer.readFloatLE(offset + 4), buffer.readFloatLE(offset + 8)));
      offset += 12;
    }
    offset += 2;
    triangles.push(points);
  }
  return { count, triangles, report: validateTriangles(triangles, 'parsed-stl') };
}
