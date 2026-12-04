# Parametric Hyperbolic Paraboloid String-Sculpture Lab

A zero-dependency, local-only mathematics-and-CAD project for a doubly-ruled hyperbolic paraboloid string sculpture. It generates:

- a parametric string-art frame for `z = x²/a² − y²/b²` with indexed anchor valleys on both ruling families;
- a snap-fit tabletop display cradle with nominal 0.40 mm per-side FDM clearance;
- binary STL files in millimetres;
- an exact string-length JSON BOM;
- a deterministic SVG assembly/string-cutting template;
- an offline HTML5 Canvas studio for rotating, tuning, inspecting, and exporting the design;
- a library-free parametric OpenSCAD companion file.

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
| `hypar-display-cradle.stl` | Binary STL snap-fit display cradle |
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
| Frame | XY footprint | 149.0 × 167.0 mm |
| Frame | minimum modeled structural feature | 3.0 mm |
| Frame | topology | watertight, edge-manifold, positive signed volume |
| Cradle | XY footprint | 159.3 × 177.3 mm |
| Cradle | snap clearance | 0.40 mm per side |
| Cradle | minimum modeled structural feature | 2.4 mm |
| Cradle | topology | watertight, edge-manifold, positive signed volume |

The automated tests verify the 180 × 180 mm bed bounds, minimum 2.4 mm structural wall target, minimum 0.35 mm clearance target, positive volume, exact binary STL byte counts, edge-manifold topology, deterministic regeneration, and deterministic SVG output.

The frame hoop is a continuous closed sweep. Indexing teeth intentionally overlap the hoop so common slicers fuse them; each individual exported shell is closed. The physical “notch” is the clear valley between adjacent teeth, indexed by the SVG and BOM labels.

## Repository layout

```text
openscad/hypar_frame.scad    Parametric library-free OpenSCAD companion
src/math/saddle.js           Exact saddle, ruling, curvature, and BOM math
src/geometry/mesh.js         Mesh construction, validation, binary STL writer/parser
src/geometry/model.js        Printable frame and snap-fit cradle generators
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
