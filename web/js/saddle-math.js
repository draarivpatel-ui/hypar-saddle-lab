(function () {
  'use strict';

  function params(input) {
    const p = Object.assign({ a: 24, b: 27, span: 3, countU: 9, countV: 9 }, input || {});
    p.a = Number(p.a); p.b = Number(p.b); p.span = Number(p.span);
    p.countU = Math.round(Number(p.countU)); p.countV = Math.round(Number(p.countV));
    return p;
  }

  function surfaceZ(x, y, a, b) {
    return x * x / (a * a) - y * y / (b * b);
  }

  function uvToPoint(u, v, a, b) {
    return { x: a * (u + v) / 2, y: b * (u - v) / 2, z: u * v };
  }

  function rulingPoint(family, constant, parameter, a, b) {
    return family === 'u' ? uvToPoint(constant, parameter, a, b) : uvToPoint(parameter, constant, a, b);
  }

  function distance(p, q) {
    const dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function exactRulingLength(family, constant, halfRange, a, b) {
    return halfRange * Math.sqrt(a * a + b * b + 4 * constant * constant);
  }

  function constants(count, span) {
    const out = [];
    for (let i = 0; i < count; i += 1) out.push(-span + 2 * span * (i + 1) / (count + 1));
    return out;
  }

  function buildStringBOM(input) {
    const p = params(input);
    const rows = [];
    [['u', p.countU], ['v', p.countV]].forEach(function (entry) {
      const family = entry[0], count = entry[1];
      constants(count, p.span).forEach(function (constant, index) {
        const start = rulingPoint(family, constant, -p.span, p.a, p.b);
        const end = rulingPoint(family, constant, p.span, p.a, p.b);
        const len = exactRulingLength(family, constant, p.span, p.a, p.b);
        rows.push({
          id: family.toUpperCase() + '-' + String(index + 1).padStart(2, '0'),
          family: family,
          index: index + 1,
          constant: constant,
          start: start,
          end: end,
          exactLength: len,
          measuredLength: distance(start, end),
          suggestedCutLength: len + 20
        });
      });
    });
    return {
      units: 'mm', params: p, rows: rows,
      totalExactLength: rows.reduce(function (s, r) { return s + r.exactLength; }, 0),
      totalSuggestedLength: rows.reduce(function (s, r) { return s + r.suggestedCutLength; }, 0)
    };
  }

  function curvatureAt(x, y, a, b) {
    const fx = 2 * x / (a * a);
    const fy = -2 * y / (b * b);
    const fxx = 2 / (a * a);
    const fyy = -2 / (b * b);
    const q = 1 + fx * fx + fy * fy;
    return {
      gaussian: fxx * fyy / (q * q),
      mean: ((1 + fy * fy) * fxx + (1 + fx * fx) * fyy) / (2 * Math.pow(q, 1.5)),
      fx: fx, fy: fy, fxx: fxx, fyy: fyy, fxy: 0
    };
  }

  function patchCorners(p0) {
    const p = params(p0), s = p.span;
    return [uvToPoint(-s, -s, p.a, p.b), uvToPoint(s, -s, p.a, p.b), uvToPoint(s, s, p.a, p.b), uvToPoint(-s, s, p.a, p.b)];
  }

  window.HyparMath = {
    params: params,
    surfaceZ: surfaceZ,
    uvToPoint: uvToPoint,
    rulingPoint: rulingPoint,
    exactRulingLength: exactRulingLength,
    constants: constants,
    buildStringBOM: buildStringBOM,
    curvatureAt: curvatureAt,
    patchCorners: patchCorners
  };
}());
