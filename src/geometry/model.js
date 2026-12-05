import { assertSaddleParams, uvToPoint, pointToUv, evenlySpacedConstants } from '../math/saddle.js';
import { vec, add, sub, scale, dot, cross, length, normalize } from './mesh.js';
import {
  axisBox,
  convexPrism,
  fuseConvexPieces,
  minClearance,
  minClearanceAlongPath,
  piecesIntersect,
  translatePiece,
} from './csg.js';
import { analyzeSolid, toFloat32Triangles } from './analysis.js';

export const FABRICATION_LIMITS = Object.freeze({
  bedX: 180,
  bedY: 180,
  minStructuralWall: 2.4,
  minFdmClearance: 0.35,
  maxUnsupportedOverhangDeg: 45,
});

/**
 * The frame is printed in its own saddle orientation, resting on the two
 * low corner blocks. Every beam carries a keel instead of a flat underside
 * so that no downward face is shallower than the support-free limit.
 */
export const FRAME_DEFAULTS = Object.freeze({
  beamWidth: 5.0,
  sideHalfHeight: 1.2,
  topFlatHalfWidth: 1.5,
  upperChamferDeg: 45,
  lowerChamferDeg: 50,
  toothAlongEdge: 3.0,
  minNotchWidth: 1.2,
  toothProtrusion: 2.0,
  toothEmbed: 1.0,
  toothTop: 1.5,
  toothUndersideDeg: 55,
  toothUndersideAtFace: -0.6,
  blockHalfLength: 2.2,
  blockInward: 4.0,
  blockOutward: 2.1,
  blockBelow: 6.0,
  blockAbove: 2.7,
});

/**
 * The cradle is a plate with four open collars. Each collar is an outer
 * wall plus two posts whose inner ends follow the adjacent beam at the
 * seating clearance, so every corner block is located in x and y without
 * any snap interference.
 */
export const CRADLE_DEFAULTS = Object.freeze({
  clearance: 0.4,
  wallThickness: 2.4,
  wallHeight: 4.0,
  postExtraHeight: 0.6,
  baseThickness: 4.0,
  plateMargin: 1.6,
  embed: 0.5,
  postOverlap: 1.0,
  postInset: 0.4,
  insertionLift: 10.0,
});

const DEG = Math.PI / 180;
const UP = vec(0, 0, 1);

function mix(p, q, t) {
  return add(scale(p, 1 - t), scale(q, t));
}

function rad(degrees) {
  return degrees * DEG;
}

function assertValidPrintMesh(report, kind) {
  if (!report.watertight || !report.positiveVolume) {
    throw new Error(`${kind} mesh validation failed for the supplied parameters: watertight=${report.watertight}, positiveVolume=${report.positiveVolume}`);
  }
}

function assertSingleShell(report, kind) {
  const problems = [];
  if (!report.watertight) problems.push(`not watertight (boundary=${report.boundaryEdges}, non-manifold=${report.nonManifoldEdges}, orientation=${report.orientationMismatches}, degenerate=${report.degenerateTriangles}, duplicate=${report.duplicateTriangles})`);
  if (report.shells !== 1) problems.push(`${report.shells} connected shells instead of 1`);
  if (!(report.signedVolume > 0)) problems.push(`signed volume ${report.signedVolume} is not positive`);
  if (problems.length > 0) {
    throw new Error(`${kind} mesh validation failed for the supplied parameters: ${problems.join('; ')}`);
  }
}

function assertPrintable(report, kind) {
  const problems = [];
  if (report.zmin !== 0) problems.push(`zmin is ${report.zmin} mm instead of 0`);
  if (!(report.bedContactArea > 0)) problems.push('no planar bed contact at zmin');
  if (report.overhang45Area > 0) problems.push(`${report.overhang45Area} mm^2 of downward faces exceed ${FABRICATION_LIMITS.maxUnsupportedOverhangDeg} deg (worst ${report.maxOverhangAngle} deg)`);
  if (problems.length > 0) {
    throw new Error(`${kind} is not printable without support for the supplied parameters: ${problems.join('; ')}`);
  }
}

function measure(mesh) {
  return analyzeSolid(toFloat32Triangles(mesh.triangles));
}

function beamFrame(start, end) {
  const tangent = normalize(sub(end, start));
  let side = cross(tangent, UP);
  if (length(side) < 1e-7) side = cross(tangent, vec(0, 1, 0));
  side = normalize(side);
  const up = normalize(cross(side, tangent));
  const toCenter = sub(vec(0, 0, 0), scale(add(start, end), 0.5));
  const inwardSign = dot(toCenter, side) >= 0 ? 1 : -1;
  return { tangent, inward: scale(side, inwardSign), up };
}

/** Beam cross-section in (inward, up) coordinates: flat top, vertical sides, keel. */
function beamSection(f) {
  const hw = f.beamWidth / 2;
  const v = f.sideHalfHeight;
  const wt = f.topFlatHalfWidth;
  const ht = v + (hw - wt) * Math.tan(rad(f.upperChamferDeg));
  const hb = v + hw * Math.tan(rad(f.lowerChamferDeg));
  return {
    hw,
    v,
    ht,
    hb,
    polygon: [[-wt, ht], [wt, ht], [hw, v], [hw, -v], [0, -hb], [-hw, -v], [-hw, v]],
  };
}

/**
 * Indexing fin in (inward, up) coordinates. Its underside crosses the
 * beam's vertical side face at toothUndersideAtFace and its back is buried
 * toothEmbed deep, so the fin meets the beam on generic plane crossings.
 */
function toothSection(f, section) {
  const hw = section.hw;
  const back = hw - f.toothEmbed;
  const outer = hw + f.toothProtrusion;
  const slope = Math.tan(rad(f.toothUndersideDeg));
  const atFace = f.toothUndersideAtFace;
  return {
    back,
    outer,
    polygon: [
      [back, f.toothTop],
      [outer, f.toothTop],
      [outer, atFace - f.toothProtrusion * slope],
      [back, atFace + f.toothEmbed * slope],
    ],
  };
}

function assertFrameFabrication(f) {
  const section = beamSection(f);
  const tooth = toothSection(f, section);
  const upperAtBack = section.v + (section.hw - tooth.back) * Math.tan(rad(f.upperChamferDeg));
  const lowerAtBack = -section.v - (section.hw - tooth.back) * Math.tan(rad(f.lowerChamferDeg));
  const problems = [];
  if (!(f.topFlatHalfWidth < f.beamWidth / 2)) problems.push('topFlatHalfWidth must be smaller than half of beamWidth');
  if (!(f.lowerChamferDeg >= FABRICATION_LIMITS.maxUnsupportedOverhangDeg)) problems.push('lowerChamferDeg must be at least the support-free limit');
  if (!(f.toothUndersideDeg >= f.lowerChamferDeg)) problems.push('toothUndersideDeg must be at least lowerChamferDeg');
  if (!(f.toothUndersideAtFace > -section.v && f.toothUndersideAtFace < section.v)) problems.push('toothUndersideAtFace must lie on the vertical side face');
  if (!(tooth.polygon[3][1] > lowerAtBack && tooth.polygon[3][1] < upperAtBack)) problems.push('fin back must end inside the beam');
  if (!(f.toothTop > section.v && f.toothTop < upperAtBack)) problems.push('toothTop must clear the side face and stay inside the beam at the fin back');
  if (!(f.toothEmbed > 0 && f.toothProtrusion > 0)) problems.push('fin embed and protrusion must be positive');
  if (!(f.blockHalfLength > 0 && f.blockInward > 0 && f.blockOutward > 0)) problems.push('corner block extents must be positive');
  if (problems.length > 0) throw new RangeError(`invalid frame fabrication settings: ${problems.join('; ')}`);
  return { section, tooth };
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
 * Build the doubly-ruled saddle string frame as one fused solid: four
 * keeled beams, one fin between each pair of neighbouring string anchors,
 * and four corner blocks that contain the beam ends, close the end
 * valleys, and provide flat feet. Coordinates are print coordinates: the
 * saddle frame translated so the low feet rest on z = 0.
 */
export function buildFrameModel(params = {}, fabrication = {}) {
  const p = assertSaddleParams(params);
  const f = { ...FRAME_DEFAULTS, ...fabrication };
  const { section, tooth } = assertFrameFabrication(f);
  const printOffset = vec(0, 0, p.span * p.span + f.blockBelow);
  const corners = patchCorners(p).map((c) => add(c, printOffset));
  const edges = frameEdges(corners, p);
  const pieces = [];
  const anchors = [];
  const teeth = [];
  const blocks = [];

  for (const edge of edges) {
    const frame = beamFrame(edge.start, edge.end);
    const edgeLength = length(sub(edge.end, edge.start));
    const along = dot(frame.tangent, normalize(cross(frame.inward, frame.up)));
    const spacing = edgeLength / (edge.count + 1);
    const toothAlong = Math.min(f.toothAlongEdge, spacing - f.minNotchWidth);
    pieces.push(convexPrism(edge.start, frame.inward, frame.up, section.polygon, 0, along * edgeLength, `beam-${edge.name}`));

    for (let j = 1; j <= edge.count - 1; j += 1) {
      const t = j / (edge.count + 1);
      const station = mix(edge.start, edge.end, t);
      const half = (toothAlong / 2) * along;
      pieces.push(convexPrism(station, frame.inward, frame.up, tooth.polygon, -half, half, `fin-${edge.name}-${j}`));
      teeth.push({ edge: edge.name, betweenAnchors: [j, j + 1], t, alongEdge: toothAlong, center: station });
    }

    const baseConstants = evenlySpacedConstants(edge.count, p.span);
    const startUv = pointToUv(edge.start.x, edge.start.y, p.a, p.b);
    const endUv = pointToUv(edge.end.x, edge.end.y, p.a, p.b);
    const constants = endUv[edge.anchorFamily] >= startUv[edge.anchorFamily]
      ? baseConstants
      : [...baseConstants].reverse();
    constants.forEach((constant, i) => {
      const t = (i + 1) / (edge.count + 1);
      anchors.push({
        id: `${edge.anchorFamily.toUpperCase()}-${String(i + 1).padStart(2, '0')}`,
        family: edge.anchorFamily,
        index: i + 1,
        edge: edge.name,
        boundary: edge.boundary,
        constant,
        t,
        position: sub(mix(edge.start, edge.end, t), printOffset),
        nominalClearNotchWidth: spacing - toothAlong,
      });
    });
    edge.frame = frame;
    edge.toothAlong = toothAlong;
  }

  // The bisector at each corner is a coordinate axis and the two adjacent
  // beams leave along it, so an axis-aligned block covers both beam ends.
  corners.forEach((corner, index) => {
    const radial = Math.abs(corner.x) < 1e-9 ? vec(0, Math.sign(corner.y), 0) : vec(Math.sign(corner.x), 0, 0);
    const bisector = Math.abs(radial.x) > 0.5 ? vec(0, 1, 0) : vec(1, 0, 0);
    // The two high corners carry taller posts so that all four feet share
    // one plane; no horizontal face is then left facing down above the bed.
    const isLowCorner = index === 1 || index === 3;
    const drop = f.blockBelow + (isLowCorner ? 0 : 2 * p.span * p.span);
    const inner = vec(
      corner.x - radial.x * f.blockInward - bisector.x * f.blockHalfLength,
      corner.y - radial.y * f.blockInward - bisector.y * f.blockHalfLength,
      corner.z - drop,
    );
    const outer = vec(
      corner.x + radial.x * f.blockOutward + bisector.x * f.blockHalfLength,
      corner.y + radial.y * f.blockOutward + bisector.y * f.blockHalfLength,
      corner.z + f.blockAbove,
    );
    const low = vec(Math.min(inner.x, outer.x), Math.min(inner.y, outer.y), Math.min(inner.z, outer.z));
    const high = vec(Math.max(inner.x, outer.x), Math.max(inner.y, outer.y), Math.max(inner.z, outer.z));
    pieces.push(axisBox(low, high, `block-${index}`));
    blocks.push({
      index,
      corner,
      low,
      high,
      radial,
      bisector,
      isLowCorner,
      adjacentEdges: [(index + 3) % 4, index],
    });
  });

  const mesh = fuseConvexPieces(pieces, 'hypar-string-frame');
  const report = mesh.validate();
  assertValidPrintMesh(report, 'frame');
  const print = measure(mesh);
  assertSingleShell(print, 'frame STL');
  assertPrintable(print, 'frame');
  const constraints = evaluateFrameConstraints(mesh, f, edges);
  if (!constraints.structuralWallOk) {
    throw new RangeError(`frame features fall below the ${FABRICATION_LIMITS.minStructuralWall} mm structural wall target (${constraints.minStructuralWall} mm); reduce the string count`);
  }
  if (!constraints.bedFitOk) {
    throw new RangeError(`frame footprint ${constraints.bedX} x ${constraints.bedY} mm exceeds the ${FABRICATION_LIMITS.bedX} x ${FABRICATION_LIMITS.bedY} mm bed`);
  }
  return {
    kind: 'frame',
    mesh,
    report,
    print,
    params: p,
    fabrication: f,
    printOffset,
    corners,
    edges,
    anchors,
    teeth,
    blocks,
    pieces,
    constraints,
  };
}

export function evaluateFrameConstraints(mesh, fabrication = FRAME_DEFAULTS, edges = []) {
  const bounds = mesh.bounds();
  const finAlong = edges.length > 0 ? Math.min(...edges.map((edge) => edge.toothAlong)) : fabrication.toothAlongEdge;
  const minWall = Math.min(
    fabrication.beamWidth,
    finAlong,
    fabrication.toothProtrusion + fabrication.toothEmbed,
    2 * fabrication.blockHalfLength,
  );
  return {
    minStructuralWall: minWall,
    structuralWallOk: minWall >= FABRICATION_LIMITS.minStructuralWall,
    bedX: bounds.size.x,
    bedY: bounds.size.y,
    bedFitOk: bounds.size.x <= FABRICATION_LIMITS.bedX && bounds.size.y <= FABRICATION_LIMITS.bedY,
    bounds,
  };
}

/**
 * Build the clearance-fit display cradle from the frame's actual corner
 * blocks and beam faces. `lift` is the z translation that places the frame
 * print coordinates into the cradle's seated pose.
 */
export function buildCradleModel(params = {}, options = {}) {
  const p = assertSaddleParams(params);
  const o = { ...CRADLE_DEFAULTS, ...options };
  if (!(o.clearance >= FABRICATION_LIMITS.minFdmClearance)) {
    throw new RangeError(`cradle clearance ${o.clearance} mm is below the ${FABRICATION_LIMITS.minFdmClearance} mm FDM minimum`);
  }
  const frame = buildFrameModel(p);
  const section = beamSection(frame.fabrication);
  // In the seated pose the frame feet rest directly on the plate top.
  // Clearance applies to the locating walls and posts, not to intentional
  // gravity-bearing support contact.
  const lift = o.baseThickness;
  const c = o.clearance;
  const t = o.wallThickness;
  const pieces = [];
  const seats = [];
  const plateTop = o.baseThickness;

  for (const block of frame.blocks) {
    const floorZ = plateTop;
    const corner = add(block.corner, vec(0, 0, lift));
    const { radial, bisector } = block;
    const plan = (b, u) => vec(corner.x + bisector.x * b + radial.x * u, corner.y + bisector.y * b + radial.y * u, 0);
    const halfWidth = frame.fabrication.blockHalfLength;

    const wallInner = frame.fabrication.blockOutward + c;
    const wallSpan = halfWidth + c + t;
    const wallLow = plan(-wallSpan, wallInner);
    const wallHigh = plan(wallSpan, wallInner + t);
    pieces.push(axisBox(
      vec(Math.min(wallLow.x, wallHigh.x), Math.min(wallLow.y, wallHigh.y), plateTop - o.embed),
      vec(Math.max(wallLow.x, wallHigh.x), Math.max(wallLow.y, wallHigh.y), floorZ + o.wallHeight),
      `wall-${block.index}`,
    ));

    // Each post faces the outer side of its adjacent beam. Its locating
    // face stands one clearance off the beam where they are closest, so
    // the posts grip the block along the bisector without touching the
    // beam.
    const postTop = floorZ + o.wallHeight + o.postExtraHeight;
    for (const side of [-1, 1]) {
      // The post on one side of the bisector faces the beam that leaves
      // the corner toward that side.
      const away = (edge) => (edge.index === block.index ? edge.frame.tangent : scale(edge.frame.tangent, -1));
      const beam = block.adjacentEdges
        .map((index) => frame.edges[index])
        .find((edge) => Math.sign(dot(away(edge), bisector)) === side);
      const alpha = dot(bisector, beam.frame.inward);
      const beta = dot(radial, beam.frame.inward);
      const reach = -(section.hw + c);
      const uAt = (b) => (reach - alpha * b) / beta;
      const bInner = side * (halfWidth + c);
      const bOuter = side * (halfWidth + c + t - o.postInset);
      const uOverlap = wallInner + o.postOverlap;
      const uInner = uAt(bInner);
      if (!(uInner < wallInner - 0.3)) {
        throw new RangeError('cradle posts cannot clear the adjacent beam for the supplied parameters');
      }
      // The post is a plain rectangle whose front face passes through the
      // single closest point to the beam, one clearance away.
      const polygon = [[bInner, uInner], [bOuter, uInner], [bOuter, uOverlap], [bInner, uOverlap]];
      // The prism extrudes along cross(bisector, radial), which points up
      // at two corners and down at the other two.
      const upSign = cross(bisector, radial).z > 0 ? 1 : -1;
      const zLow = plateTop - o.embed - corner.z;
      const zHigh = postTop - corner.z;
      pieces.push(convexPrism(corner, bisector, radial, polygon, zLow * upSign, zHigh * upSign, `post-${block.index}-${side > 0 ? 'p' : 'm'}`));
    }

    seats.push({
      index: block.index,
      lowCorner: block.isLowCorner,
      floorZ,
      wallTopZ: floorZ + o.wallHeight,
      postTopZ: postTop,
      clearance: c,
      wallThickness: t,
    });
  }

  let extentX = 0;
  let extentY = 0;
  for (const piece of pieces) {
    extentX = Math.max(extentX, Math.abs(piece.bounds.min.x), Math.abs(piece.bounds.max.x));
    extentY = Math.max(extentY, Math.abs(piece.bounds.min.y), Math.abs(piece.bounds.max.y));
  }
  pieces.push(axisBox(vec(-extentX - o.plateMargin, -extentY - o.plateMargin, 0), vec(extentX + o.plateMargin, extentY + o.plateMargin, plateTop), 'plate'));

  const mesh = fuseConvexPieces(pieces, 'hypar-display-cradle');
  const report = mesh.validate();
  assertValidPrintMesh(mesh.validate(), 'cradle');
  const print = measure(mesh);
  assertSingleShell(print, 'cradle STL');
  assertPrintable(print, 'cradle');
  const constraints = evaluateCradleConstraints(mesh, o);
  if (!constraints.structuralWallOk) {
    throw new RangeError(`cradle walls fall below the ${FABRICATION_LIMITS.minStructuralWall} mm structural wall target`);
  }
  if (!constraints.bedFitOk) {
    throw new RangeError(`cradle footprint ${constraints.bedX} x ${constraints.bedY} mm exceeds the ${FABRICATION_LIMITS.bedX} x ${FABRICATION_LIMITS.bedY} mm bed`);
  }
  return {
    kind: 'cradle',
    mesh,
    report,
    print,
    params: p,
    options: o,
    lift,
    seats,
    pieces,
    constraints,
  };
}

export function evaluateCradleConstraints(mesh, options) {
  const bounds = mesh.bounds();
  const minWall = Math.min(options.wallThickness, options.baseThickness, options.wallHeight);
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

/**
 * Exact assembly validation in the seated pose and along the vertical
 * insertion path. Generation fails on positive-volume interference or when
 * locating surfaces come closer than the FDM clearance. Intentional planar
 * support contact between the feet and the plate is allowed and reported
 * separately from locating clearance.
 */
export function evaluateAssembly(frame, cradle) {
  const seated = frame.pieces.map((piece) => translatePiece(piece, vec(0, 0, cradle.lift)));
  const limit = FABRICATION_LIMITS.minFdmClearance;
  const supportContact = (framePiece, cradlePiece) => framePiece.name.startsWith('block-') && cradlePiece.name === 'plate';
  const intersect = piecesIntersect(seated, cradle.pieces);
  const clearance = minClearance(seated, cradle.pieces, supportContact);
  // The removal direction covers the same relative z positions as lowering
  // the frame into the cradle, just in reverse order. Intentional bottom
  // contact between the corner blocks and the plate is excluded from the
  // lateral-clearance metric but still checked for positive-volume overlap.
  const path = minClearanceAlongPath(seated, cradle.pieces, vec(0, 0, -cradle.options.insertionLift), limit, supportContact);
  const ok = !intersect && clearance >= limit && path.ok;
  if (!ok) {
    throw new Error(`frame and cradle interfere: intersect=${intersect}, seated clearance=${clearance} mm, insertion clearance lower bound=${path.clearance} mm (limit ${limit} mm)`);
  }
  return {
    pose: { translation: [0, 0, cradle.lift], axisOrder: 'x,y,z in millimetres' },
    insertionPath: { direction: [0, 0, -1], travel: cradle.options.insertionLift },
    intersectionVolume: 0,
    intersects: intersect,
    seatedClearance: clearance,
    insertionClearanceLowerBound: path.clearance,
    insertionClearanceCertified: path.certified,
    insertionWorstPair: path.worstPair,
    minRequiredClearance: limit,
    ok,
  };
}

export function buildPrintKit(params = {}) {
  const frame = buildFrameModel(params);
  const cradle = buildCradleModel(params);
  return { frame, cradle, assembly: evaluateAssembly(frame, cradle) };
}
