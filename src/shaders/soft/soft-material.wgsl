// The material of a soft body that holds its shape (decision 132): one thread for each cube of
// its lattice. A cube is cut into five tetrahedra, and each is a piece of a rubber-like material
// (neo-Hookean), kept by two constraints solved together, as Macklin and Müller wrote them (2021):
//
// - one on its shape: C = √(|f₁|² + |f₂|² + |f₃|²), with f the columns of F, the matrix that says
//   how the tetrahedron is deformed from its rest; how hard it resists is the shear stiffness µ;
// - one on its volume: C = det F − γ, with γ = 1 + µ / λ; how hard, the stiffness λ.
//
// They are constraints of XPBD, as our springs are (springs.wgsl): each moves the four corners
// along its gradient, by their 1 / mass, with a compliance, 1 / (stiffness × volume at rest),
// divided by the square of the substep, and a running total for each constraint. Nothing here
// needs the tetrahedron to be the right way out: turned inside out, the second constraint pushes
// it back. That is why such a body comes back from anything.
//
// A cube that is only partly full is that much less stiff, as it is that much less heavy.
//
// A thread reads and writes the 8 corners of its cube, in place. Two cubes of the same color share
// no corner, so each color is a launch of its own: 8 launches a pass, whatever the bodies.
//
// In the first pass of a substep a cube also takes back a part of what deforms it: of how far its
// corners went in this substep, the part that is not a move or a turn of the whole cube. That is
// its damping. It slows a wobble and not a flight, since a move and a turn are left as they are.

struct Part {
  first: u32, // where this color begins in the list of cubes
  count: u32, // how many cubes it has
  fresh: u32, // 1 in the first pass of a substep: the running totals start from zero
  h: f32,     // seconds in a substep
}
@group(0) @binding(0) var<uniform> part: Part;
// A list of its own, color after color. The passes that look for contacts have another, body after
// body: what they read together is then near in memory, and so is what this one does.
struct Colored {
  corners: array<u32, 8>,
  odd: u32,
  body: u32,
  fill: f32,
  spare: u32,
}
@group(0) @binding(1) var<storage, read> cubes: array<Colored>;
@group(0) @binding(2) var<storage, read> softs: array<Soft>;
@group(0) @binding(3) var<storage, read> start: array<vec4f>; // where the substep began
@group(0) @binding(4) var<storage, read_write> nodes: array<vec4f>; // w: 1 / mass, 0 if held
@group(0) @binding(5) var<storage, read_write> totals: array<vec2f>; // two for each tetrahedron

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= part.count) {
    return;
  }
  let k = part.first + id.x;
  let cube = cubes[k];
  let soft = softs[cube.body];
  let odd = cube.odd;
  var at: array<vec4f, 8>;
  for (var c = 0u; c < 8u; c++) {
    at[c] = nodes[cube.corners[c]];
  }
  if (part.fresh == 1u && soft.damping > 0.0) {
    // the move and the turn that best say how the eight corners went in this substep
    var went: array<vec3f, 8>;
    var center = vec3f(0.0);
    var shift = vec3f(0.0);
    var mass = 0.0;
    for (var c = 0u; c < 8u; c++) {
      let was = start[cube.corners[c]].xyz;
      went[c] = at[c].xyz - was;
      let m = select(0.0, 1.0 / at[c].w, at[c].w > 0.0);
      center += (at[c].xyz - at[0].xyz) * m;
      shift += went[c] * m;
      mass += m;
    }
    if (mass > 0.0) {
      center = at[0].xyz + center / mass;
      shift /= mass;
      var twist = vec3f(0.0);
      var i0 = vec3f(0.0); // the matrix of inertia, by its columns
      var i1 = vec3f(0.0);
      var i2 = vec3f(0.0);
      for (var c = 0u; c < 8u; c++) {
        let m = select(0.0, 1.0 / at[c].w, at[c].w > 0.0);
        let r = at[c].xyz - center;
        twist += cross(r, went[c]) * m;
        let rr = dot(r, r);
        i0 += (vec3f(rr, 0.0, 0.0) - r * r.x) * m;
        i1 += (vec3f(0.0, rr, 0.0) - r * r.y) * m;
        i2 += (vec3f(0.0, 0.0, rr) - r * r.z) * m;
      }
      let c0 = cross(i1, i2);
      let det = dot(i0, c0);
      let size = max(i0.x + i1.y + i2.z, 1e-20);
      if (det > 1e-6 * size * size * size) {
        let turn = (c0 * twist.x + cross(i2, i0) * twist.y + cross(i0, i1) * twist.z) / det;
        for (var c = 0u; c < 8u; c++) {
          if (at[c].w > 0.0) {
            let whole = shift + cross(turn, at[c].xyz - center);
            at[c] = vec4f(at[c].xyz - (went[c] - whole) * soft.damping, at[c].w);
          }
        }
      }
    }
  }
  let h2 = part.h * part.h;
  let gamma = 1.0 + soft.mu / soft.lambda;
  for (var t = 0u; t < 5u; t++) {
    let tet = TETS[odd * 5u + t];
    let a = tet.x;
    let b = tet.y;
    let c = tet.z;
    let d = tet.w;
    // the edges from the fourth corner, at rest and now
    let r0 = (cornerOf(a) - cornerOf(d)) * soft.side;
    let r1 = (cornerOf(b) - cornerOf(d)) * soft.side;
    let r2 = (cornerOf(c) - cornerOf(d)) * soft.side;
    let six = dot(r0, cross(r1, r2)); // six times the volume at rest, with a sign
    // the rows of the inverse of the edges at rest
    let q0 = cross(r1, r2) / six;
    let q1 = cross(r2, r0) / six;
    let q2 = cross(r0, r1) / six;
    let x0 = at[a].xyz - at[d].xyz;
    let x1 = at[b].xyz - at[d].xyz;
    let x2 = at[c].xyz - at[d].xyz;
    // F = the edges now × that inverse: its columns
    let f0 = x0 * q0.x + x1 * q1.x + x2 * q2.x;
    let f1 = x0 * q0.y + x1 * q1.y + x2 * q2.y;
    let f2 = x0 * q0.z + x1 * q1.z + x2 * q2.z;
    let shape = sqrt(dot(f0, f0) + dot(f1, f1) + dot(f2, f2));
    if (shape < 1e-9) {
      continue;
    }
    let volume = abs(six) / 6.0 * cube.fill;
    let cVolume = dot(f0, cross(f1, f2)) - gamma;
    // the gradients by F, as columns, then by the corners: G × a row of the inverse
    let s0 = f0 / shape;
    let s1 = f1 / shape;
    let s2 = f2 / shape;
    let v0 = cross(f1, f2);
    let v1 = cross(f2, f0);
    let v2 = cross(f0, f1);
    let gs0 = s0 * q0.x + s1 * q0.y + s2 * q0.z;
    let gs1 = s0 * q1.x + s1 * q1.y + s2 * q1.z;
    let gs2 = s0 * q2.x + s1 * q2.y + s2 * q2.z;
    let gs3 = -(gs0 + gs1 + gs2);
    let gv0 = v0 * q0.x + v1 * q0.y + v2 * q0.z;
    let gv1 = v0 * q1.x + v1 * q1.y + v2 * q1.z;
    let gv2 = v0 * q2.x + v1 * q2.y + v2 * q2.z;
    let gv3 = -(gv0 + gv1 + gv2);
    let wa = at[a].w;
    let wb = at[b].w;
    let wc = at[c].w;
    let wd = at[d].w;
    // The two together, a block of 2 × 2: one after the other they undo each other's work, the
    // first always pulling the tetrahedron smaller and the second holding its volume.
    let softShape = 1.0 / (soft.mu * volume * h2);
    let softVolume = 1.0 / (soft.lambda * volume * h2);
    let m00 = wa * dot(gs0, gs0) + wb * dot(gs1, gs1) + wc * dot(gs2, gs2) + wd * dot(gs3, gs3)
      + softShape;
    let m11 = wa * dot(gv0, gv0) + wb * dot(gv1, gv1) + wc * dot(gv2, gv2) + wd * dot(gv3, gv3)
      + softVolume;
    let m01 = wa * dot(gs0, gv0) + wb * dot(gs1, gv1) + wc * dot(gs2, gv2) + wd * dot(gs3, gv3);
    let det = m00 * m11 - m01 * m01;
    if (!(det > 1e-9 * m00 * m11)) {
      continue;
    }
    var total = totals[k * 5u + t];
    if (part.fresh == 1u) {
      total = vec2f(0.0);
    }
    let rShape = -shape - softShape * total.x;
    let rVolume = -cVolume - softVolume * total.y;
    let ask = vec2f(rShape * m11 - rVolume * m01, rVolume * m00 - rShape * m01) / det;
    // an answer that is not a number moves nothing
    if (!(dot(ask, ask) < 1e30)) {
      continue;
    }
    totals[k * 5u + t] = total + ask;
    at[a] = vec4f(at[a].xyz + (gs0 * ask.x + gv0 * ask.y) * wa, wa);
    at[b] = vec4f(at[b].xyz + (gs1 * ask.x + gv1 * ask.y) * wb, wb);
    at[c] = vec4f(at[c].xyz + (gs2 * ask.x + gv2 * ask.y) * wc, wc);
    at[d] = vec4f(at[d].xyz + (gs3 * ask.x + gv3 * ask.y) * wd, wd);
  }
  for (var c = 0u; c < 8u; c++) {
    nodes[cube.corners[c]] = at[c];
  }
}
