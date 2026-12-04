(function () {
  'use strict';

  function vec(x, y, z) { return { x: x || 0, y: y || 0, z: z || 0 }; }
  function add(p, q) { return vec(p.x + q.x, p.y + q.y, p.z + q.z); }
  function sub(p, q) { return vec(p.x - q.x, p.y - q.y, p.z - q.z); }
  function scale(p, s) { return vec(p.x * s, p.y * s, p.z * s); }
  function dot(p, q) { return p.x * q.x + p.y * q.y + p.z * q.z; }
  function cross(p, q) { return vec(p.y * q.z - p.z * q.y, p.z * q.x - p.x * q.z, p.x * q.y - p.y * q.x); }
  function len(p) { return Math.sqrt(dot(p, p)); }
  function norm(p) { const l = len(p); return scale(p, 1 / (l || 1)); }
  function mix(p, q, t) { return add(scale(p, 1 - t), scale(q, t)); }
  function normal(a, b, c) { return norm(cross(sub(b, a), sub(c, a))); }

  function Mesh(name) { this.name = name; this.triangles = []; }
  Mesh.prototype.tri = function (a, b, c) { this.triangles.push([a, b, c]); };
  Mesh.prototype.quad = function (a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); };

  function orient(mesh, quad, outward) {
    const a = quad[0], b = quad[1], c = quad[2], d = quad[3];
    [[a, b, c], [a, c, d]].forEach(function (t) {
      const n = cross(sub(t[1], t[0]), sub(t[2], t[0]));
      if (dot(n, outward) >= 0) mesh.tri(t[0], t[1], t[2]); else mesh.tri(t[0], t[2], t[1]);
    });
  }

  function orientedBox(mesh, center, ax0, ay0, az0, hx, hy, hz) {
    const ax = norm(ax0), ay = norm(ay0), az = norm(az0);
    function point(sx, sy, sz) {
      return add(center, add(add(scale(ax, sx * hx), scale(ay, sy * hy)), scale(az, sz * hz)));
    }
    const p = {
      mmm: point(-1, -1, -1), pmm: point(1, -1, -1), ppm: point(1, 1, -1), mpm: point(-1, 1, -1),
      mmp: point(-1, -1, 1), pmp: point(1, -1, 1), ppp: point(1, 1, 1), mpp: point(-1, 1, 1)
    };
    [
      [[p.pmm, p.ppm, p.ppp, p.pmp], ax],
      [[p.mmm, p.mmp, p.mpp, p.mpm], scale(ax, -1)],
      [[p.mpm, p.mpp, p.ppp, p.ppm], ay],
      [[p.mmm, p.pmm, p.pmp, p.mmp], scale(ay, -1)],
      [[p.mmp, p.pmp, p.ppp, p.mpp], az],
      [[p.mmm, p.mpm, p.ppm, p.pmm], scale(az, -1)]
    ].forEach(function (face) { orient(mesh, face[0], face[1]); });
  }

  function axisBox(mesh, center, size) {
    orientedBox(mesh, center, vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1), size.x / 2, size.y / 2, size.z / 2);
  }

  function sweep(mesh, centers, width, height) {
    const n = centers.length;
    const rings = centers.map(function (center, i) {
      const prev = centers[(i - 1 + n) % n], next = centers[(i + 1) % n];
      const tangent = norm(sub(next, prev));
      let side = cross(tangent, vec(0, 0, 1));
      if (len(side) < 1e-7) side = cross(tangent, vec(0, 1, 0));
      side = norm(side);
      const up = norm(cross(side, tangent));
      return [
        add(center, add(scale(side, -width / 2), scale(up, -height / 2))),
        add(center, add(scale(side, width / 2), scale(up, -height / 2))),
        add(center, add(scale(side, width / 2), scale(up, height / 2))),
        add(center, add(scale(side, -width / 2), scale(up, height / 2)))
      ];
    });
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      for (let k = 0; k < 4; k += 1) {
        const k2 = (k + 1) % 4;
        const quad = [rings[i][k], rings[i][k2], rings[j][k2], rings[j][k]];
        const midline = scale(add(centers[i], centers[j]), 0.5);
        const faceMid = scale(add(add(quad[0], quad[1]), add(quad[2], quad[3])), 0.25);
        orient(mesh, quad, sub(faceMid, midline));
      }
    }
  }

  function patchCorners(p) {
    const s = p.span, M = window.HyparMath;
    return [M.uvToPoint(-s, -s, p.a, p.b), M.uvToPoint(s, -s, p.a, p.b), M.uvToPoint(s, s, p.a, p.b), M.uvToPoint(-s, s, p.a, p.b)];
  }

  function frameMesh(input) {
    const p = window.HyparMath.params(input);
    const mesh = new Mesh('hypar-string-frame');
    const corners = patchCorners(p);
    const width = 5, height = 5, toothAlong = 3, toothProtrusion = 3.2, toothHeight = 4.8;
    sweep(mesh, corners, width, height);
    const specs = [
      [corners[0], corners[1], p.countU], [corners[1], corners[2], p.countV],
      [corners[2], corners[3], p.countU], [corners[3], corners[0], p.countV]
    ];
    specs.forEach(function (spec) {
      const start = spec[0], end = spec[1], count = spec[2];
      const tangent = norm(sub(end, start));
      let inward = sub(vec(0, 0, 0), mix(start, end, 0.5));
      inward = sub(inward, scale(tangent, dot(inward, tangent)));
      inward = norm(inward);
      let vertical = cross(tangent, inward);
      if (len(vertical) < 1e-7) vertical = vec(0, 0, 1);
      for (let j = 0; j <= count + 1; j += 1) {
        const t = j / (count + 1);
        const rail = mix(start, end, t);
        const center = add(rail, scale(inward, width / 2 + toothProtrusion / 2 - 0.45));
        orientedBox(mesh, center, tangent, inward, vertical, toothAlong / 2, toothProtrusion / 2, toothHeight / 2);
      }
    });
    return mesh;
  }

  function horizontalNormalize(v) {
    const h = vec(v.x, v.y, 0), l = len(h);
    return l < 1e-9 ? vec(1, 0, 0) : scale(h, 1 / l);
  }

  function cradleMesh(input) {
    const p = window.HyparMath.params(input);
    const mesh = new Mesh('hypar-display-cradle');
    const lift = p.span * p.span + 15;
    const corners = patchCorners(p).map(function (c) { return add(c, vec(0, 0, lift)); });
    const xs = corners.map(function (c) { return c.x; }), ys = corners.map(function (c) { return c.y; });
    const base = vec(Math.min(180, Math.max.apply(null, xs) - Math.min.apply(null, xs) + 14), Math.min(180, Math.max.apply(null, ys) - Math.min.apply(null, ys) + 10), 4);
    axisBox(mesh, vec(0, 0, 2), base);
    const clearance = 0.4, cheekThickness = 2.4, pocketWidth = 5 + 2 * clearance;
    corners.forEach(function (corner) {
      const inward = horizontalNormalize(scale(corner, -1));
      const lateral = norm(vec(-inward.y, inward.x, 0));
      const vertical = vec(0, 0, 1);
      const bottom = 3.75, top = corner.z + 2.5 + clearance + 2.4;
      const height = top - bottom, centerZ = bottom + height / 2;
      const offset = pocketWidth / 2 + cheekThickness / 2;
      [-1, 1].forEach(function (side) {
        orientedBox(mesh, add(vec(corner.x, corner.y, centerZ), scale(lateral, side * offset)), inward, lateral, vertical, 5.5, cheekThickness / 2, height / 2);
        orientedBox(mesh, add(vec(corner.x, corner.y, top - 1.2), scale(lateral, side * (pocketWidth / 2 - 0.5 + 0.09))), inward, lateral, vertical, 4.5, 0.5, 1.2);
      });
      orientedBox(mesh, add(vec(corner.x, corner.y, centerZ), scale(inward, -5.5 - 1.2 + 0.25)), inward, lateral, vertical, 1.2, (pocketWidth + 2 * cheekThickness) / 2 + 0.2, height / 2);
    });
    return mesh;
  }

  function writeBinarySTL(mesh) {
    const count = mesh.triangles.length;
    const buffer = new ArrayBuffer(84 + count * 50);
    const view = new DataView(buffer);
    const header = 'binary STL generated offline in browser';
    for (let i = 0; i < Math.min(79, header.length); i += 1) view.setUint8(i, header.charCodeAt(i));
    view.setUint32(80, count, true);
    let offset = 84;
    mesh.triangles.forEach(function (tri) {
      const n = normal(tri[0], tri[1], tri[2]);
      [n.x, n.y, n.z, tri[0].x, tri[0].y, tri[0].z, tri[1].x, tri[1].y, tri[1].z, tri[2].x, tri[2].y, tri[2].z].forEach(function (value) {
        if (!Number.isFinite(value) || Math.abs(value) > 3.4028234663852886e38) throw new RangeError('STL values must be finite and within the binary float32 range');
        view.setFloat32(offset, value, true); offset += 4;
      });
      view.setUint16(offset, 0, true); offset += 2;
    });
    return buffer;
  }

  window.HyparGeometry = {
    frameMesh: frameMesh,
    cradleMesh: cradleMesh,
    writeBinarySTL: writeBinarySTL,
    patchCorners: patchCorners
  };
}());
