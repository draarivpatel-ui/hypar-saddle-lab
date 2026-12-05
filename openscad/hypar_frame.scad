// Parametric hyperbolic-paraboloid surface and ruling visualizer.
// Dimensions are millimetres. This file is a mathematical inspection
// companion only; the printable fused frame and cradle solids are generated
// by the Node generator and are not reproduced here.

part = "surface"; // ["surface", "rulings", "both"]
a = 24;
b = 27;
span = 3;
count_u = 9;
count_v = 9;
surface_steps = 12;
line_radius = 0.28;

function px(u,v) = a*(u+v)/2;
function py(u,v) = b*(u-v)/2;
function pz(u,v) = u*v;
function pt(u,v) = [px(u,v), py(u,v), pz(u,v)];

module segment(p,q) {
  hull() {
    translate(p) sphere(r=line_radius, $fn=10);
    translate(q) sphere(r=line_radius, $fn=10);
  }
}

module surface_grid() {
  for (iu=[0:surface_steps-1]) {
    u0=-span+2*span*iu/surface_steps;
    u1=-span+2*span*(iu+1)/surface_steps;
    for (iv=[0:surface_steps-1]) {
      v0=-span+2*span*iv/surface_steps;
      v1=-span+2*span*(iv+1)/surface_steps;
      color([0.25,0.48,0.72,0.28])
        hull() {
          translate(pt(u0,v0)) sphere(r=0.01,$fn=4);
          translate(pt(u1,v0)) sphere(r=0.01,$fn=4);
          translate(pt(u1,v1)) sphere(r=0.01,$fn=4);
        }
      color([0.25,0.48,0.72,0.28])
        hull() {
          translate(pt(u0,v0)) sphere(r=0.01,$fn=4);
          translate(pt(u1,v1)) sphere(r=0.01,$fn=4);
          translate(pt(u0,v1)) sphere(r=0.01,$fn=4);
        }
    }
  }
}

module rulings() {
  for (i=[1:count_u]) {
    u=-span+2*span*i/(count_u+1);
    color([1,0.22,0.16]) segment(pt(u,-span),pt(u,span));
  }
  for (i=[1:count_v]) {
    v=-span+2*span*i/(count_v+1);
    color([0.1,0.42,1]) segment(pt(-span,v),pt(span,v));
  }
}

if (part == "surface") {
  surface_grid();
} else if (part == "rulings") {
  rulings();
} else {
  surface_grid();
  rulings();
}

// Exact fact: u=x/a+y/b and v=x/a-y/b give z=uv. Holding u or v fixed
// produces a straight ruling on z=x^2/a^2-y^2/b^2.
