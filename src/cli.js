import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStringBOM, MATH_PROOF, curvatureSummary } from './math/saddle.js';
import { buildPrintKit } from './geometry/model.js';
import { writeBinarySTL } from './geometry/mesh.js';
import { renderAssemblySvg } from './export/svg.js';

export function parseArgs(argv) {
  const params = {};
  let outDir = 'dist';
  for (const arg of argv) {
    if (arg.startsWith('--out=')) outDir = arg.slice('--out='.length);
    else if (arg.startsWith('--')) {
      const [key, value] = arg.slice(2).split('=');
      if (['a', 'b', 'span'].includes(key)) params[key] = Number(value);
      else if (['countU', 'countV'].includes(key)) params[key] = Number(value);
      else throw new Error(`unknown option --${key}`);
    }
  }
  return { params, outDir };
}

export function generateKit(outDir, params = {}) {
  mkdirSync(outDir, { recursive: true });
  const kit = buildPrintKit(params);
  const bom = buildStringBOM(params);
  const svg = renderAssemblySvg(params);
  const frameStl = writeBinarySTL(kit.frame.mesh);
  const cradleStl = writeBinarySTL(kit.cradle.mesh);

  writeFileSync(join(outDir, 'hypar-frame.stl'), frameStl);
  writeFileSync(join(outDir, 'hypar-display-cradle.stl'), cradleStl);
  writeFileSync(join(outDir, 'assembly-string-template.svg'), svg);
  writeFileSync(join(outDir, 'string-bom.json'), `${JSON.stringify(bom, null, 2)}\n`);

  const manifest = {
    name: 'Parametric Hyperbolic Paraboloid String-Sculpture Lab',
    generatedDeterministically: true,
    units: 'mm',
    equation: 'z = x^2/a^2 - y^2/b^2',
    params: bom.params,
    files: {
      frameStl: 'hypar-frame.stl',
      cradleStl: 'hypar-display-cradle.stl',
      svgTemplate: 'assembly-string-template.svg',
      stringBom: 'string-bom.json',
    },
    frame: {
      triangles: kit.frame.report.triangles,
      signedVolume: kit.frame.report.signedVolume,
      watertight: kit.frame.report.watertight,
      positiveVolume: kit.frame.report.positiveVolume,
      print: kit.frame.print,
      constraints: kit.frame.constraints,
      anchorCount: kit.frame.anchors.length,
    },
    cradle: {
      triangles: kit.cradle.report.triangles,
      signedVolume: kit.cradle.report.signedVolume,
      watertight: kit.cradle.report.watertight,
      positiveVolume: kit.cradle.report.positiveVolume,
      print: kit.cradle.print,
      constraints: kit.cradle.constraints,
      seatCount: kit.cradle.seats.length,
    },
    assembly: kit.assembly,
    curvature: curvatureSummary(params),
    proof: MATH_PROOF,
  };
  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return { kit, bom, svg, manifest, files: { frameStl, cradleStl } };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { params, outDir } = parseArgs(process.argv.slice(2));
  const result = generateKit(outDir, params);
  const frame = result.manifest.frame;
  const cradle = result.manifest.cradle;
  console.log(`wrote ${outDir}`);
  console.log(`frame: ${frame.triangles} triangles, watertight=${frame.watertight}, volume=${frame.signedVolume.toFixed(3)} mm^3`);
  console.log(`cradle: ${cradle.triangles} triangles, watertight=${cradle.watertight}, volume=${cradle.signedVolume.toFixed(3)} mm^3`);
}
