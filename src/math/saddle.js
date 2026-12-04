/**
 * Exact analytic geometry for the hyperbolic paraboloid
 * z = x^2/a^2 - y^2/b^2.
 *
 * With u = x/a + y/b and v = x/a - y/b, the surface is z = u*v:
 *   x = a(u+v)/2, y = b(u-v)/2, z = u*v.
 * Holding either u or v fixed therefore gives a straight line in R^3.
 */

export const DEFAULTS = Object.freeze({
  a: 24,
  b: 27,
  span: 3,
  countU: 9,
  countV: 9,
});

export function assertSaddleParams(params = {}) {
  const p = { ...DEFAULTS, ...params };
  for (const key of ['a', 'b', 'span']) {
    if (!Number.isFinite(p[key]) || p[key] <= 0) {
      throw new RangeError(`${key} must be a positive finite number`);
    }
  }
  for (const key of ['countU', 'countV']) {
    if (!Number.isInteger(p[key]) || p[key] < 1 || p[key] > 200) {
      throw new RangeError(`${key} must be an integer from 1 through 200`);
    }
  }
  return p;
}

export function surfaceZ(x, y, a, b) {
  return (x * x) / (a * a) - (y * y) / (b * b);
}

export function uvToPoint(u, v, a, b) {
  return {
    x: (a * (u + v)) / 2,
    y: (b * (u - v)) / 2,
    z: u * v,
  };
}

export function pointToUv(x, y, a, b) {
  return {
    u: x / a + y / b,
    v: x / a - y / b,
  };
}

/**
 * family 'u' means u is constant while v varies.
 * family 'v' means v is constant while u varies.
 */
export function rulingPoint(family, constant, parameter, a, b) {
  return family === 'u'
    ? uvToPoint(constant, parameter, a, b)
    : uvToPoint(parameter, constant, a, b);
}

/**
 * Closed-form exact length of a complete ruling segment across a square
 * u/v patch whose moving coordinate ranges over [-halfRange, halfRange].
 * u=constant: L = halfRange * sqrt(a^2+b^2+4*constant^2)
 * v=constant: same expression with the respective constant.
 */
export function exactRulingLength(family, constant, halfRange, a, b) {
  if (family !== 'u' && family !== 'v') throw new RangeError('family must be u or v');
  return halfRange * Math.hypot(a, b, 2 * constant);
}

export function distance(p, q) {
  const dx = p.x - q.x;
  const dy = p.y - q.y;
  const dz = p.z - q.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function rulingEndpoints(family, constant, span, a, b) {
  const moving = family === 'u' ? 'v' : 'u';
  return {
    moving,
    start: rulingPoint(family, constant, -span, a, b),
    end: rulingPoint(family, constant, span, a, b),
  };
}

export function evenlySpacedConstants(count, span) {
  const values = [];
  for (let i = 0; i < count; i += 1) {
    const t = (i + 1) / (count + 1);
    values.push(-span + 2 * span * t);
  }
  return values;
}

function assertFinitePoint(point, label) {
  for (const axis of ['x', 'y', 'z']) {
    if (!Number.isFinite(point[axis])) {
      throw new RangeError(`${label} must be finite for the supplied saddle parameters`);
    }
  }
}

export function buildStringBOM(params = {}) {
  const p = assertSaddleParams(params);
  const rows = [];
  for (const [family, count] of [['u', p.countU], ['v', p.countV]]) {
    evenlySpacedConstants(count, p.span).forEach((constant, index) => {
      const endpoints = rulingEndpoints(family, constant, p.span, p.a, p.b);
      const exactLength = exactRulingLength(family, constant, p.span, p.a, p.b);
      assertFinitePoint(endpoints.start, 'ruling start coordinate');
      assertFinitePoint(endpoints.end, 'ruling end coordinate');
      if (!Number.isFinite(exactLength) || exactLength <= 0) {
        throw new RangeError('ruling lengths must be finite positive numbers for the supplied saddle parameters');
      }
      rows.push({
        id: `${family.toUpperCase()}-${String(index + 1).padStart(2, '0')}`,
        family,
        index: index + 1,
        constant,
        start: endpoints.start,
        end: endpoints.end,
        exactLength,
        measuredLength: distance(endpoints.start, endpoints.end),
        // A practical cutting allowance is explicit and separate from geometry.
        suggestedCutLength: exactLength + 20,
      });
    });
  }
  const totalExactLength = rows.reduce((sum, row) => sum + row.exactLength, 0);
  const totalSuggestedLength = rows.reduce((sum, row) => sum + row.suggestedCutLength, 0);
  if (!Number.isFinite(totalExactLength) || !Number.isFinite(totalSuggestedLength)) {
    throw new RangeError('total string lengths must be finite for the supplied saddle parameters');
  }
  return {
    units: 'mm',
    equation: 'z = x^2/a^2 - y^2/b^2',
    params: p,
    rows,
    totalExactLength,
    totalSuggestedLength,
  };
}

export function derivativesAt(x, y, a, b) {
  const fx = (2 * x) / (a * a);
  const fy = (-2 * y) / (b * b);
  return {
    fx,
    fy,
    fxx: 2 / (a * a),
    fyy: -2 / (b * b),
    fxy: 0,
  };
}

export function curvatureAt(x, y, a, b) {
  const d = derivativesAt(x, y, a, b);
  const q = 1 + d.fx * d.fx + d.fy * d.fy;
  const gaussian = (d.fxx * d.fyy - d.fxy * d.fxy) / (q * q);
  const mean =
    ((1 + d.fy * d.fy) * d.fxx -
      2 * d.fx * d.fy * d.fxy +
      (1 + d.fx * d.fx) * d.fyy) /
    (2 * Math.pow(q, 1.5));
  return { gaussian, mean, ...d, denominator: q };
}

export function curvatureSummary(params = {}) {
  const p = assertSaddleParams(params);
  const samples = [];
  for (const u of [-p.span, 0, p.span]) {
    for (const v of [-p.span, 0, p.span]) {
      const xyz = uvToPoint(u, v, p.a, p.b);
      samples.push({ u, v, ...xyz, ...curvatureAt(xyz.x, xyz.y, p.a, p.b) });
    }
  }
  return {
    center: curvatureAt(0, 0, p.a, p.b),
    minGaussian: Math.min(...samples.map((s) => s.gaussian)),
    maxGaussian: Math.max(...samples.map((s) => s.gaussian)),
    samples,
  };
}

/**
 * Exact symbolic facts rendered in documentation/UI. These are not fitted
 * approximations; they are direct consequences of z=u*v.
 */
export const MATH_PROOF = Object.freeze([
  'Define u=x/a+y/b and v=x/a-y/b. Then x=a(u+v)/2, y=b(u-v)/2, and x^2/a^2-y^2/b^2=(u+v)^2/4-(u-v)^2/4=uv.',
  'For fixed u=c, R(v)=(a(c+v)/2,b(c-v)/2,cv). Its derivative dR/dv=(a/2,-b/2,c) is constant, so the curve is a straight line; substitution gives z=cv=x^2/a^2-y^2/b^2 for every v.',
  'For fixed v=d, R(u)=(a(u+d)/2,b(u-d)/2,ud). Its derivative dR/du=(a/2,b/2,d) is constant, so this second family is also straight and lies on the same saddle.',
  'The graph derivatives are fx=2x/a^2, fy=-2y/b^2, fxx=2/a^2, fyy=-2/b^2, fxy=0. Hence K=(fxx*fyy-fxy^2)/(1+fx^2+fy^2)^2=-4/(a^2*b^2*(1+4x^2/a^4+4y^2/b^4)^2)<0 everywhere.',
  'Mean curvature is H=((1+fy^2)fxx-2fxfyfxy+(1+fx^2)fyy)/(2(1+fx^2+fy^2)^(3/2)); at the origin H=1/a^2-1/b^2.',
]);
