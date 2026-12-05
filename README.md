# Parametric Hyperbolic Paraboloid String-Sculpture Lab

A zero-dependency, local-only mathematics-and-CAD project for a doubly-ruled hyperbolic paraboloid string sculpture. It generates:

- a parametric string-art frame for `z = x²/a² − y²/b²` with indexed anchor valleys on both ruling families;
- a clearance-fit tabletop display cradle with open locating collars and nominal 0.40 mm per-side FDM clearance;
- binary STL files in millimetres;
- an exact string-length JSON BOM;
- a deterministic SVG assembly/string-cutting template;
- an offline HTML5 Canvas studio for rotating, tuning, inspecting, and exporting the design;
- a library-free parametric OpenSCAD saddle-and-rulings visualizer (not a print-CAD source).

Everything is generated locally. There are no npm dependencies, CDN references, network calls, accounts, tracking pixels, or build-time services.

## Quick start

Requires Node.js 20 or newer.

```sh
npm run build
npm test
```

Open `web/index.html` directly in a browser for the offline studio. It uses ordinary local scripts rather than module imports so it can run from a local file without a server.

Useful parameterized builds:

```sh
node src/cli.js --out=dist --a=24 --b=27 --span=3 --countU=9 --countV=9
```

Generated outputs are written to the selected output directory:

| File | Purpose |
| --- | --- |
| `hypar-frame.stl` | Binary STL string-art frame |
| `hypar-display-cradle.stl` | Binary STL clearance-fit display cradle |
| `assembly-string-template.svg` | Deterministic indexed layout and cutting template |
| `string-bom.json` | Exact endpoints and per-string lengths |
| `manifest.json` | Parameters, validation metrics, constraints, and proof statements |

## Exact geometry

The saddle is

```text
z = x²/a² − y²/b²
```

Introduce rotated surface coordinates

```text
u = x/a + y/b
v = x/a − y/b
```

so that

```text
x = a(u+v)/2
y = b(u−v)/2
z = uv
```

For fixed `u=c`, the curve parameterized by `v` is

```text
R(v) = (a(c+v)/2, b(c−v)/2, cv)
```

Its derivative `(a/2, −b/2, c)` is constant, so it is a straight line. Substitution gives `z=cv=x²/a²−y²/b²` for every `v`; every point of the line lies on the saddle.

For fixed `v=d`, the curve parameterized by `u` is

```text
R(u) = (a(u+d)/2, b(u−d)/2, ud)
```

Its derivative `(a/2, b/2, d)` is also constant. This is the second independent family of straight rulings, and substitution again places every point exactly on the saddle.

For a square patch where the moving coordinate ranges over `[-s,s]`, both families have the exact segment length

```text
L(c) = s sqrt(a² + b² + 4c²)
```

where `c` is the fixed `u` or `v` value. The BOM computes this closed form and independently checks it against Euclidean endpoint distance in the test suite.

## Curvature

For a graph `z=f(x,y)`,

```text
K = (fxx fyy − fxy²) / (1 + fx² + fy²)²
```

Here `fx=2x/a²`, `fy=−2y/b²`, `fxx=2/a²`, `fyy=−2/b²`, and `fxy=0`, hence

```text
K(x,y) = −4 / (a²b²(1 + 4x²/a⁴ + 4y²/b⁴)²) < 0
```

everywhere. The mean curvature implementation uses the exact graph formula

```text
H = ((1+fy²)fxx − 2fxfyfxy + (1+fx²)fyy) / (2(1+fx²+fy²)^(3/2))
```

At the origin this reduces to `H(0,0)=1/a²−1/b²`.

## Default print constraints

The default parameter set is `a=24`, `b=27`, `span=3`, nine strings per family.

| Part | Checked property | Default result |
| --- | --- | --- |
| Frame | XY footprint | 148.2 × 166.2 mm |
| Frame | nominal beam width | 3.0 mm (tapered keel edges are intentional print-orientation geometry) |
| Frame | direct binary-STL printability | one watertight shell, zmin 0.0 mm, planar bed contact, 0.0 mm² elevated overhang over 45° |
| Cradle | XY footprint | 157.0 × 175.0 mm |
| Cradle | locating clearance | 0.40 mm per side in the seated pose |
| Cradle | nominal collar wall thickness | 2.4 mm |
| Cradle | direct binary-STL printability | one watertight shell, zmin 0.0 mm, planar bed contact, 0.0 mm² elevated overhang over 45° |

The automated tests verify the 180 × 180 mm bed bounds, minimum 2.4 mm structural wall target, minimum 0.35 mm clearance target, positive volume, exact binary STL byte counts, one-shell watertight topology, zero boundary/non-manifold/degenerate/duplicate triangles, zmin exactly 0, planar bed contact, zero elevated overhang area over 45°, zero nonadjacent intersecting triangle pairs, certified assembly clearance, deterministic regeneration, and deterministic SVG output. `npm run verify:stl` rereads the exported binary STL bytes directly.

The frame is a fused union of four keeled beams, indexing fins, and four corner foot blocks. The keeled underside keeps every elevated downward face within the 45° support-free design limit. The physical “notch” is the clear valley between adjacent fins, indexed by the SVG and BOM labels. The cradle is a fused plate with four open locating collars; it is not represented as a snap-fit or as a physically tested assembly.

## Repository layout

```text
openscad/hypar_frame.scad    Parametric library-free saddle/ruling visualizer (not a print-CAD source)
src/math/saddle.js           Exact saddle, ruling, curvature, and BOM math
src/geometry/mesh.js         Mesh construction, validation, binary STL writer/parser
src/geometry/model.js        Printable fused frame and clearance-fit cradle generators
src/geometry/csg.js          Exact convex-piece fusion and assembly clearance queries
src/geometry/analysis.js     Direct triangle/STL printability analysis
src/verify-stl.js            Direct binary STL verification CLI
tools/build-web-cad.js       Generator for the browser CAD bundle
src/export/svg.js            Deterministic SVG template exporter
src/cli.js                   Local generation CLI
test/*.test.js               node:test deterministic verification suite
web/index.html               Offline interactive studio
web/js/*.js                  Canvas renderer, browser exporters, UI modules
web/css/studio.css           Studio styling
dist/                        Deterministically generated default artifacts
```

## Honesty and use note

This repository contains CAD geometry, mathematical analysis, generated templates, and automated validation. It does not claim that any particular physical print, material, printer, or assembly has been built or tested. See `INSTRUCTABLES_GUIDE.md` for the strict publication-safe wording and image policy.
