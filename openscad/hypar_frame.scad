// Parametric Hyperbolic Paraboloid String-Sculpture Lab
// Zero-library OpenSCAD companion model. Dimensions are millimetres.
// Select part="frame", part="cradle", or part="assembly".

part = "frame"; // ["frame", "cradle", "assembly"]
a = 24;
b = 27;
span = 3;
count_u = 9;
count_v = 9;
beam_width = 5.0;
beam_height = 5.0;
tooth_along = 3.0;
tooth_protrusion = 3.2;
tooth_height = 4.8;
clearance = 0.40;
cheek_thickness = 2.4;

function px(u,v) = a*(u+v)/2;
function py(u,v) = b*(u-v)/2;
function pz(u,v) = u*v;
function pt(u,v) = [px(u,v), py(u,v), pz(u,v)];
function mix(p,q,t) = p*(1-t)+q*t;
function hypot2(x,y) = sqrt(x*x+y*y);

c0 = pt(-span,-span);
c1 = pt( span,-span);
c2 = pt( span, span);
c3 = pt(-span, span);
corners = [c0,c1,c2,c3];

module beam_between(p,q) {
  hull() {
    translate(p) cube([beam_width,beam_width,beam_height], center=true);
    translate(q) cube([beam_width,beam_width,beam_height], center=true);
  }
}

module edge_teeth(p,q,count,index_offset=0) {
  edge = q-p;
  edge_len = sqrt(edge[0]*edge[0]+edge[1]*edge[1]+edge[2]*edge[2]);
  angle = atan2(edge[1],edge[0]);
  inward2 = -[ (p+q)[0]/2, (p+q)[1]/2 ];
  inward_len = max(0.001, hypot2(inward2[0],inward2[1]));
  inward = [inward2[0]/inward_len, inward2[1]/inward_len, 0];
  for (j=[0:count+1]) {
    t = j/(count+1);
    rail = mix(p,q,t);
    center = rail + inward*(beam_width/2+tooth_protrusion/2-0.45);
    translate(center)
      rotate([0,0,angle])
        cube([tooth_along,tooth_protrusion,tooth_height], center=true);
  }
}

module hypar_frame() {
  union() {
    beam_between(c0,c1);
    beam_between(c1,c2);
    beam_between(c2,c3);
    beam_between(c3,c0);
    // Teeth are spaced at cell boundaries; the valleys at (i+1)/(count+1)
    // are the indexed string-anchor notches.
    edge_teeth(c0,c1,count_u);
    edge_teeth(c1,c2,count_v);
    edge_teeth(c2,c3,count_u);
    edge_teeth(c3,c0,count_v);
  }
}

module pocket(corner) {
  lift = span*span + 15;
  c = corner + [0,0,lift];
  pocket_width = beam_width + 2*clearance;
  inward_len = max(0.001,hypot2(c[0],c[1]));
  inward = [-c[0]/inward_len,-c[1]/inward_len,0];
  lateral = [-inward[1],inward[0],0];
  bottom = 4 - 0.25;
  top = c[2] + beam_height/2 + clearance + 2.4;
  height = top-bottom;
  angle = atan2(inward[1],inward[0]);
  offset = pocket_width/2+cheek_thickness/2;
  for (side=[-1,1]) {
    cheek = [c[0],c[1],bottom+height/2] + lateral*side*offset;
    translate(cheek)
      rotate([0,0,angle])
        cube([11,cheek_thickness,height], center=true);
    lip = [c[0],c[1],top-1.2] + lateral*side*(pocket_width/2-0.5+0.09);
    translate(lip)
      rotate([0,0,angle])
        cube([9,1.0,2.4], center=true);
  }
  backstop = [c[0],c[1],bottom+height/2] - inward*(11/2+1.2-0.25);
  translate(backstop)
    rotate([0,0,angle])
      cube([2.4,pocket_width+2*cheek_thickness+0.4,height], center=true);
}

// The cradle is authored around a centered base, matching the Node generator.
module cradle_centered() {
  xsize = min(180, (max([c0[0],c1[0],c2[0],c3[0]])-min([c0[0],c1[0],c2[0],c3[0]]))+14);
  ysize = min(180, (max([c0[1],c1[1],c2[1],c3[1]])-min([c0[1],c1[1],c2[1],c3[1]]))+10);
  translate([-xsize/2,-ysize/2,0]) cube([xsize,ysize,4], center=false);
  for (c=corners) pocket(c);
}

if (part == "frame") {
  hypar_frame();
} else if (part == "cradle") {
  cradle_centered();
} else {
  color("#f0f0f0") cradle_centered();
  color("#d94b40") translate([0,0,span*span+15]) hypar_frame();
}

// Exact ruling fact used by this model:
// u=x/a+y/b, v=x/a-y/b gives z=uv. Holding u or v fixed produces a straight
// ruling whose every point lies identically on z=x^2/a^2-y^2/b^2.
