(function () {
  'use strict';

  function vec(x, y, z) { return { x: x || 0, y: y || 0, z: z || 0 }; }
  function sub(p, q) { return vec(p.x - q.x, p.y - q.y, p.z - q.z); }
  function cross(p, q) { return vec(p.y * q.z - p.z * q.y, p.z * q.x - p.x * q.z, p.x * q.y - p.y * q.x); }
  function dot(p, q) { return p.x * q.x + p.y * q.y + p.z * q.z; }
  function len(p) { return Math.sqrt(dot(p, p)); }
  function norm(p) { const l = len(p); return l ? { x: p.x / l, y: p.y / l, z: p.z / l } : vec(0, 0, 0); }
  function normal(a, b, c) { return norm(cross(sub(b, a), sub(c, a))); }

  function frameMesh(input) {
    return window.HyparCAD.buildFrameModel(window.HyparMath.params(input)).mesh;
  }

  function cradleMesh(input) {
    return window.HyparCAD.buildCradleModel(window.HyparMath.params(input)).mesh;
  }

  function printKit(input) {
    return window.HyparCAD.buildPrintKit(window.HyparMath.params(input));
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
    printKit: printKit,
    writeBinarySTL: writeBinarySTL,
    patchCorners: window.HyparCAD.patchCorners
  };
}());
