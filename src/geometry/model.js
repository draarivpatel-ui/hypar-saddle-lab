import { assertSaddleParams, uvToPoint, pointToUv, evenlySpacedConstants } from '../math/saddle.js';
import {
  Mesh,
  vec,
  add,
  sub,
  scale,
  dot,
  cross,
  normalize,
  length,
  addOrientedBox,
  addAxisBox,
  addClosedRectangularSweep,
} from './mesh.js';

export const FABRICATION_LIMITS = Object.freeze({
  bedX: 180,
  bedY: 180,
  minStructuralWall: 2.4,
  minFdmClearance: 0.35,
});

export const FRAME_DEFAULTS = Object.freeze({
  beamWidth: 5.0,
  beamHeight: 5.0,
  toothAlongEdge: 3.0,
  toothProtrusion: 3.2,
  toothHeight: 4.8,
  toothEmbed: 0.45,
});

function mix(p, q, t) {
  return add(scale(p, 1 - t), scale(q, t));
}

function assertValidPrintMesh(report, kind) {
  if (!report.watertight || !report.positiveVolume) {
    throw new Error(`${kind} mesh validation failed for the supplied parameters: watertight=${report.watertight}, positiveVolume=${report.positiveVolume}`);
  }
}

export function patchCorners(params = {}) {
  const p = assertSaddleParams(params);
  const s = p.span;
  return [
    uvToPoint(-s, -s, p.a, p.b),
    uvToPoint(s, -s, p.a, p.b),
    uvToPoint(s, s, p.a, p.b),
    uvToPoint(-s, s, p.a, p.b),
  ];
}

function frameEdges(corners, p) {
  return [
    { index: 0, name: 'v-minus', boundary: 'v=-span', start: corners[0], end: corners[1], anchorFamily: 'u', count: p.countU },
    { index: 1, name: 'u-plus', boundary: 'u=+span', start: corners[1], end: corners[2], anchorFamily: 'v', count: p.countV },
    { index: 2, name: 'v-plus', boundary: 'v=+span', start: corners[2], end: corners[3], anchorFamily: 'u', count: p.countU },
    { index: 3, name: 'u-minus', boundary: 'u=-span', start: corners[3], end: corners[0], anchorFamily: 'v', count: p.countV },
  ];
}

/**
 * Build the doubly-ruled saddle string frame. The primary hoop is a single
 * closed rectangular sweep. The inward indexing teeth are separate closed
 * volumes intentionally embedded into the hoop; slicers fuse the overlap,
 * while every exported shell remains watertight and edge-manifold.
 */
export function buildFrameModel(params = {}, fabrication = {}) {
  const p = assertSaddleParams(params);
  const f = { ...FRAME_DEFAULTS, ...fabrication };
  const mesh = new Mesh('hypar-string-frame');
  const corners = patchCorners(p);
  addClosedRectangularSweep(mesh, corners, f.beamWidth, f.beamHeight);

  const center = vec(0, 0, 0);
  const edges = frameEdges(corners, p);
  const anchors = [];
  const teeth = [];

  for (const edge of edges) {
    const tangent = normalize(sub(edge.end, edge.start));
    let inward = sub(center, mix(edge.start, edge.end, 0.5));
    inward = sub(inward, scale(tangent, dot(inward, tangent)));
    inward = normalize(inward);
    let vertical = cross(tangent, inward);
    if (length(vertical) < 1e-7) vertical = vec(0, 0, 1);
    vertical = normalize(vertical);

    // Teeth sit at cell boundaries. Anchor valleys are therefore centered at
    // (i+1)/(count+1), directly indexed by the SVG template and BOM.
    for (let j = 0; j <= edge.count + 1; j += 1) {
      const t = j / (edge.count + 1);
      const railPoint = mix(edge.start, edge.end, t);
      const embedOffset = f.beamWidth / 2 + f.toothProtrusion / 2 - f.toothEmbed;
      const toothCenter = add(railPoint, scale(inward, embedOffset));
      addOrientedBox(
        mesh,
        toothCenter,
        tangent,
        inward,
        vertical,
        f.toothAlongEdge / 2,
        f.toothProtrusion / 2,
        f.toothHeight / 2,
      );
      teeth.push({ edge: edge.name, boundaryIndex: j, t, center: toothCenter });
    }

    const baseConstants = evenlySpacedConstants(edge.count, p.span);
    const startUv = pointToUv(edge.start.x, edge.start.y, p.a, p.b);
    const endUv = pointToUv(edge.end.x, edge.end.y, p.a, p.b);
    const constants = endUv[edge.anchorFamily] >= startUv[edge.anchorFamily]
      ? baseConstants
      : [...baseConstants].reverse();
    constants.forEach((constant, i) => {
      const t = (i + 1) / (edge.count + 1);
      const position = mix(edge.start, edge.end, t);
      const spacing = length(sub(edge.end, edge.start)) / (edge.count + 1);
      anchors.push({
        id: `${edge.anchorFamily.toUpperCase()}-${String(i + 1).padStart(2, '0')}`,
        family: edge.anchorFamily,
        index: i + 1,
        edge: edge.name,
        boundary: edge.boundary,
        constant,
        t,
        position,
        nominalClearNotchWidth: spacing - f.toothAlongEdge,
      });
    });
  }

  const report = mesh.validate();
  assertValidPrintMesh(report, 'frame');
  return {
    kind: 'frame',
    mesh,
    report,
    params: p,
    fabrication: f,
    corners,
    edges,
    anchors,
    teeth,
    constraints: evaluateFrameConstraints(mesh, f),
  };
}

export function evaluateFrameConstraints(mesh, fabrication = FRAME_DEFAULTS) {
  const bounds = mesh.bounds();
  return {
    minStructuralWall: Math.min(fabrication.beamWidth, fabrication.beamHeight, fabrication.toothAlongEdge, fabrication.toothHeight),
    structuralWallOk: Math.min(fabrication.beamWidth, fabrication.beamHeight, fabrication.toothAlongEdge, fabrication.toothHeight) >= FABRICATION_LIMITS.minStructuralWall,
    bedX: bounds.size.x,
    bedY: bounds.size.y,
    bedFitOk: bounds.size.x <= FABRICATION_LIMITS.bedX && bounds.size.y <= FABRICATION_LIMITS.bedY,
    bounds,
  };
}

function horizontalNormalize(v) {
  const h = vec(v.x, v.y, 0);
  const len = length(h);
  if (len < 1e-9) return vec(1, 0, 0);
  return scale(h, 1 / len);
}

/**
 * Build a tabletop snap-fit display cradle. Four corner pockets use opposed
 * flexible cheeks. The nominal beam-to-pocket clearance is 0.40 mm per side,
 * intentionally above the 0.35 mm FDM minimum.
 */
export function buildCradleModel(params = {}, options = {}) {
  const p = assertSaddleParams(params);
  const o = {
    clearance: 0.4,
    cheekThickness: 2.4,
    lipHeight: 2.4,
    lipEngagement: 1.0,
    lipEmbed: 0.18,
    baseThickness: 4.0,
    pocketDepth: 11.0,
    lift: p.span * p.span + 15,
    ...options,
  };
  const frame = buildFrameModel(p);
  const beamWidth = frame.fabrication.beamWidth;
  const pocketWidth = beamWidth + 2 * o.clearance;
  const corners = frame.corners.map((c) => add(c, vec(0, 0, o.lift)));
  const mesh = new Mesh('hypar-display-cradle');

  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const rawX = Math.max(...xs) - Math.min(...xs) + 14;
  const rawY = Math.max(...ys) - Math.min(...ys) + 10;
  const baseSize = vec(
    Math.min(FABRICATION_LIMITS.bedX, rawX),
    Math.min(FABRICATION_LIMITS.bedY, rawY),
    o.baseThickness,
  );
  addAxisBox(mesh, vec(0, 0, o.baseThickness / 2), baseSize);

  const pockets = [];
  corners.forEach((corner, index) => {
    const inward = horizontalNormalize(scale(corner, -1));
    const lateral = normalize(vec(-inward.y, inward.x, 0));
    const vertical = vec(0, 0, 1);
    const bottom = o.baseThickness - 0.25; // deliberate overlap into the base plate
    const top = corner.z + frame.fabrication.beamHeight / 2 + o.clearance + o.lipHeight;
    const height = top - bottom;
    const centerZ = bottom + height / 2;
    const offset = pocketWidth / 2 + o.cheekThickness / 2;

    for (const side of [-1, 1]) {
      const cheekCenter = add(vec(corner.x, corner.y, centerZ), scale(lateral, side * offset));
      addOrientedBox(
        mesh,
        cheekCenter,
        inward,
        lateral,
        vertical,
        o.pocketDepth / 2,
        o.cheekThickness / 2,
        height / 2,
      );

      const lipCenter = add(
        vec(corner.x, corner.y, top - o.lipHeight / 2),
        scale(lateral, side * (pocketWidth / 2 - o.lipEngagement / 2 + o.lipEmbed / 2)),
      );
      addOrientedBox(
        mesh,
        lipCenter,
        inward,
        lateral,
        vertical,
        (o.pocketDepth - 2) / 2,
        o.lipEngagement / 2,
        o.lipHeight / 2,
      );
    }

    const backstopCenter = add(
      vec(corner.x, corner.y, bottom + height / 2),
      scale(inward, -o.pocketDepth / 2 - 1.2 + 0.25),
    );
    addOrientedBox(
      mesh,
      backstopCenter,
      inward,
      lateral,
      vertical,
      1.2,
      (pocketWidth + 2 * o.cheekThickness) / 2 + 0.2,
      height / 2,
    );

    pockets.push({
      index: index + 1,
      corner,
      pocketWidth,
      clearancePerSide: o.clearance,
      cheekThickness: o.cheekThickness,
      lipEngagement: o.lipEngagement,
      top,
    });
  });

  const report = mesh.validate();
  assertValidPrintMesh(report, 'cradle');
  return {
    kind: 'cradle',
    mesh,
    report,
    params: p,
    options: o,
    pockets,
    displayCorners: corners,
    constraints: evaluateCradleConstraints(mesh, o),
  };
}

export function evaluateCradleConstraints(mesh, options) {
  const bounds = mesh.bounds();
  const minWall = Math.min(options.cheekThickness, options.lipHeight, options.baseThickness);
  return {
    clearancePerSide: options.clearance,
    clearanceOk: options.clearance >= FABRICATION_LIMITS.minFdmClearance,
    minStructuralWall: minWall,
    structuralWallOk: minWall >= FABRICATION_LIMITS.minStructuralWall,
    bedX: bounds.size.x,
    bedY: bounds.size.y,
    bedFitOk: bounds.size.x <= FABRICATION_LIMITS.bedX && bounds.size.y <= FABRICATION_LIMITS.bedY,
    bounds,
  };
}

export function buildPrintKit(params = {}) {
  const frame = buildFrameModel(params);
  const cradle = buildCradleModel(params);
  return { frame, cradle };
}
