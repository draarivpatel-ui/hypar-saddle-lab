# Draft Instructables Entry: Parametric Hyperbolic Paraboloid String-Sculpture Lab

> **Publication status:** draft text only. This document intentionally uses CAD-render-only and mathematics-only language. It contains no personal identifying information, no hardcoded local file paths, no fabricated workshop story, and no claim that a physical object has been printed, assembled, photographed, tested, or submitted.

## Working title

**Parametric Hyperbolic Paraboloid: A Doubly-Ruled Saddle String-Sculpture Lab**

## Draft summary

A hyperbolic paraboloid is one of the most surprising surfaces in mathematics: although it curves downward in one direction and upward in another, it can be woven entirely from straight lines. This project turns that classical saddle surface into a parametric string-sculpture system. A small local program generates a printable indexed frame, a clearance-fit tabletop display cradle, exact string lengths, and a cutting template. An offline browser studio lets readers rotate the surface, toggle the two ruling families, tune the curvature, and inspect negative Gaussian curvature before exporting new CAD files.

The project is built around one equation:

```text
z = x²/a² − y²/b²
```

and one elegant change of coordinates:

```text
u = x/a + y/b
v = x/a − y/b
z = uv
```

Holding `u` fixed produces one family of straight lines. Holding `v` fixed produces a second family. Every point of every line lies exactly on the curved saddle.

## Accuracy and evidence policy

Use this policy verbatim in the published entry:

- Every illustration in this entry is a digital CAD render, browser-studio screenshot, or generated diagram.
- No image is represented as a physical print or physical assembly.
- No physical strength, print-time, material-use, fit, or durability result is claimed unless independently measured and clearly documented later.
- The automated validation reported here is computational geometry validation: manifold edge topology, positive signed volume, dimensions, clearances, analytic identities, and deterministic export behavior.
- Computational validation is not a substitute for printer-specific prototyping.
- No personal identifying information or machine-specific local paths are included.

If a future physical prototype is actually made, update the entry honestly with real photographs, measured dimensions, printer/model/material settings, failures, and post-processing notes. Do not retrofit physical claims into this draft.

## Supplies

For the digital mathematics-and-CAD version:

- Computer capable of running a modern browser
- Node.js 20 or newer
- Optional OpenSCAD for inspecting the saddle-and-rulings visualizer
- No npm packages or external libraries

For a reader who chooses to attempt a physical build after independent prototyping:

- FDM printer with at least a 180 × 180 mm bed
- Filament appropriate for small locating features
- String, cord, or monofilament selected by the builder
- Cutting tool, measuring ruler, and printer-appropriate safety equipment
- Optional adhesive only if the builder's tuned clearance fit requires it

Do not state that these supplies have already been used in this draft.

## Step 1 — Understand why straight strings make a curved saddle

Start with the saddle equation:

```text
z = x²/a² − y²/b²
```

Define:

```text
u = x/a + y/b
v = x/a − y/b
```

Solving for `x` and `y` gives:

```text
x = a(u+v)/2
y = b(u−v)/2
```

Substitution gives:

```text
x²/a² − y²/b² = (u+v)²/4 − (u−v)²/4 = uv
```

Now hold `u=c` fixed and let `v` vary:

```text
R(v) = (a(c+v)/2, b(c−v)/2, cv)
```

The derivative is constant:

```text
dR/dv = (a/2, −b/2, c)
```

Therefore this is a straight line in three-dimensional space. Since its coordinates satisfy the saddle equation for every `v`, the entire line lies on the surface.

Likewise, hold `v=d` fixed and let `u` vary:

```text
R(u) = (a(u+d)/2, b(u−d)/2, ud)
```

with constant derivative:

```text
dR/du = (a/2, b/2, d)
```

That is the second straight-line family. The two families cross the same saddle in different directions, which is why the surface is called doubly ruled.

Suggested figure caption:

> Digital browser-studio screenshot showing both exact ruling families. Red lines have fixed `u`; blue lines have fixed `v`. This is a computational visualization, not a photograph of a physical object.

## Step 2 — Inspect negative Gaussian curvature

For a graph `z=f(x,y)`, Gaussian curvature is

```text
K = (fxx fyy − fxy²)/(1 + fx² + fy²)²
```

For this saddle:

```text
fx = 2x/a²
fy = −2y/b²
fxx = 2/a²
fyy = −2/b²
fxy = 0
```

so

```text
K(x,y) = −4/(a²b²(1 + 4x²/a⁴ + 4y²/b⁴)²)
```

The numerator and denominator structure make `K` negative everywhere. That negative curvature is the mathematical reason the surface cannot be flattened without distortion and why it has its characteristic saddle shape.

The studio also displays mean curvature `H`, computed from the exact graph derivatives rather than from mesh triangles.

Suggested figure caption:

> Digital studio screenshot of the curvature panel. Values are analytic results for the continuous surface equation, not measurements taken from a physical object.

## Step 3 — Generate the parametric frame and cradle

Run the local generator with Node.js:

```sh
npm run build
```

or choose parameters explicitly:

```sh
node src/cli.js --out=dist --a=24 --b=27 --span=3 --countU=9 --countV=9
```

The generator writes:

- `hypar-frame.stl` — binary STL frame
- `hypar-display-cradle.stl` — binary STL display cradle
- `assembly-string-template.svg` — indexed cutting and assembly template
- `string-bom.json` — endpoints and exact lengths
- `manifest.json` — validation report and parameters

The frame boundary is a skew quadrilateral in three-dimensional space. Small inward indexing fins form valleys. The valleys are the string-anchor notches; labels in the SVG template match the generated BOM identifiers.

Suggested figure caption:

> CAD render of the generated frame. The visible fins and valleys are digital geometry. This render does not depict a completed print.

## Step 4 — Understand the exact string-length table

For a patch whose moving parameter ranges from `−s` to `+s`, a ruling with fixed parameter `c` has length

```text
L(c) = s sqrt(a² + b² + 4c²)
```

This is exact analytic geometry, not a measurement from a printed part. The generated JSON BOM also compares the closed form with Euclidean endpoint distance. The SVG template lists:

1. stable string identifier;
2. ruling family;
3. exact geometric segment length;
4. suggested cut length equal to the geometric length plus a clearly labeled 20 mm handling allowance.

Readers should treat the suggested allowance as a starting design value and adjust it only after their own physical test.

## Step 5 — Use the offline studio

Open `web/index.html` in a browser. The studio runs locally and does not require a server. It provides controls for:

- `a`, the x-direction curvature scale;
- `b`, the y-direction curvature scale;
- `span`, the half-range of the square `u/v` patch;
- string count per family;
- visibility of each ruling family;
- surface and label visibility.

The canvas can be dragged horizontally to rotate the saddle and scrolled to zoom. On-screen view buttons and keyboard controls provide non-dragging alternatives. Export buttons generate a parametric binary frame STL, cradle STL, SVG template, or JSON BOM locally in the browser.

Suggested figure caption:

> Screen recording or screenshot of the offline HTML5 Canvas studio. All geometry is rendered digitally in the browser.

## Step 6 — Review printability constraints before prototyping

The default computational model checks:

- frame footprint no larger than 180 × 180 mm;
- cradle footprint no larger than 180 × 180 mm;
- nominal structural design dimensions at or above the 2.4 mm design target (sharp intentional keel edges are not a measured minimum wall thickness);
- cradle locating clearance of 0.40 mm per side in the seated pose, above the 0.35 mm minimum target;
- single-shell watertight edge-manifold STL topology;
- positive signed volume;
- zmin exactly 0 mm with planar bed contact;
- zero elevated downward area steeper than 45°;
- zero nonadjacent intersecting triangle pairs;
- deterministic regeneration.

These are design-rule checks. They are not printer-specific guarantees. Real FDM results depend on printer calibration, filament, orientation, cooling, support strategy, nozzle diameter, and slicer behavior.

A responsible physical prototyping section should begin with language like:

> The digital model passes the computational checks described above. A physical builder should slice both parts, inspect the toolpaths, and print a small fit-test section before committing to a full build. No physical fit result is claimed in this draft.

## Step 7 — Assembly concept for a future physical prototype

If a reader later produces physical parts, the intended assembly concept is:

1. Compare the frame against the indexed SVG template.
2. Identify the four boundary edges and the two label families.
3. Install the fixed-`u` strings first, matching each BOM label to the same indexed valleys at opposite edges.
4. Install the fixed-`v` strings second.
5. Keep tension even and avoid crushing the indexing fins.
6. Seat the frame corners into the open cradle collars only after verifying the actual printed fit.
7. Record any sanding, resizing, reprinting, adhesive, or design changes honestly.

Do not present this sequence as completed work unless it has actually been performed and documented.

## Step 8 — Verification workflow

The project includes a deterministic Node test suite:

```sh
npm test
```

The tests verify that:

- both ruling families lie on `z=x²/a²−y²/b²`;
- both families are straight;
- Gaussian curvature is negative and matches the exact formula;
- mean curvature matches the exact graph formula;
- closed-form string lengths equal Euclidean endpoint lengths;
- frame and cradle meshes are single-shell, watertight, edge-manifold, bedded printable solids;
- volumes are positive;
- nominal wall, clearance, bed, overhang, and assembly-interference design limits are satisfied for the default model;
- binary STL files have exact byte counts and valid topology;
- SVG output is deterministic and self-contained.

Suggested caption for a terminal screenshot:

> Automated computational verification results. These tests validate geometry and exports; they do not claim physical print success.

## Contest-fit statement draft

This project uses mathematics as the complete design language: the saddle equation determines the sculpture surface, the coordinate transformation determines the straight strings, differential geometry explains the shape, analytic length formulas generate the bill of materials, and parametric code turns the mathematics into printable CAD. The result is not merely decorated with mathematics—the object, its assembly pattern, its curvature display, and its fabrication instructions are all direct consequences of one doubly ruled surface equation.

## Pre-publication checklist

- [ ] Replace every placeholder image with an actual browser-studio screenshot, CAD render, generated SVG excerpt, or terminal screenshot.
- [ ] Caption every image as digital/CAD/generated unless it is a real photograph documented later.
- [ ] Remove any sentence that sounds like a completed physical print claim unless supported by real evidence.
- [ ] Do not include names, usernames, serial numbers, local absolute paths, or machine-specific identifiers.
- [ ] Confirm that the final text complies with the Instructables “Made with Math” contest rules and the January 25, 2027 deadline.
- [ ] Keep the project local; do not submit until a human reviews the final entry.
