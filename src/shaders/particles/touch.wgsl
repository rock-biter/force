// What the ground with hills and a mesh that does not move share (decisions 106 and 122): what a
// touch is, how the touches of a sphere are kept, and the nearest point of a triangle. Added to
// the shaders of the particles before ground.wgsl and mesh.wgsl, or what stands for them in a
// world with neither.

// Where a particle touches the ground, or a mesh: the way out, and how far in it is along it.
struct Touch {
  normal: vec3f,
  overlap: f32,
}
// A particle touches four slopes at most: two that face the same way count once.
struct Touches {
  count: u32,
  mesh: u32, // a bit for each place of the list: set where the touch is with a mesh
  list: array<Touch, 4>,
}

// The radius a sphere really has, where it asks farther than it reaches (kept-ask.wgsl, decision
// 128): less than 0, as everywhere else, says it is the radius it asks with.
var<private> realRadius: f32 = -1.0;

// Whether a sphere this far from the nearest point of a triangle really touches it. On a seam
// that is no edge the way out is the normal of the face, and how deep is measured from its
// plane, not from that point: so a sphere that asks farther than it reaches would be given the
// plane of a face it is beside, and not on, as one it is in. Particles at rest on a ridge cut in
// pieces were pushed off it by the faces of the triangles beside them.
fn reallyTouches(far: f32, radius: f32) -> bool {
  return far < select(radius, realRadius, realRadius >= 0.0);
}

const GROUND_SAME = 0.9962;   // the cosine of 5°: two ways out nearer than this are one

// The point of the triangle a b c nearest to p, and where on the triangle it is: 0 on its face,
// 1, 2, 3 on the edges ab, bc, ca, and 4, 5, 6 at the corners a, b, c. The way of Ericson,
// Real-Time Collision Detection, 5.1.5: the corners first, then the edges, then the face.
struct Nearest {
  point: vec3f,
  part: u32,
}
fn nearestOn(p: vec3f, a: vec3f, b: vec3f, c: vec3f) -> Nearest {
  let ab = b - a;
  let ac = c - a;
  let ap = p - a;
  let d1 = dot(ab, ap);
  let d2 = dot(ac, ap);
  if (d1 <= 0.0 && d2 <= 0.0) {
    return Nearest(a, 4u);
  }
  let bp = p - b;
  let d3 = dot(ab, bp);
  let d4 = dot(ac, bp);
  if (d3 >= 0.0 && d4 <= d3) {
    return Nearest(b, 5u);
  }
  let vc = d1 * d4 - d3 * d2;
  if (vc <= 0.0 && d1 >= 0.0 && d3 <= 0.0) {
    return Nearest(a + ab * (d1 / (d1 - d3)), 1u);
  }
  let cp = p - c;
  let d5 = dot(ab, cp);
  let d6 = dot(ac, cp);
  if (d6 >= 0.0 && d5 <= d6) {
    return Nearest(c, 6u);
  }
  let vb = d5 * d2 - d1 * d6;
  if (vb <= 0.0 && d2 >= 0.0 && d6 <= 0.0) {
    return Nearest(a + ac * (d2 / (d2 - d6)), 3u);
  }
  let va = d3 * d6 - d5 * d4;
  if (va <= 0.0 && d4 - d3 >= 0.0 && d5 - d6 >= 0.0) {
    return Nearest(b + (c - b) * ((d4 - d3) / ((d4 - d3) + (d5 - d6))), 2u);
  }
  let whole = 1.0 / (va + vb + vc);
  return Nearest(a + ab * (vb * whole) + ac * (vc * whole), 0u);
}

/** Says whether the touch at this place of the list is with a mesh. */
fn markTouch(touches: ptr<function, Touches>, place: u32, mesh: bool) {
  (*touches).mesh &= ~(1u << place);
  if (mesh) {
    (*touches).mesh |= 1u << place;
  }
}

/** Keeps a touch of a ground with hills: see `keepFrom`. */
fn keepTouch(touches: ptr<function, Touches>, touch: Touch) {
  keepFrom(touches, touch, false);
}

// Keeps a touch, unless it is none; of two that face the same way, the deeper; four in all, the
// deepest. `mesh` says it comes from a mesh that does not move, and not from a ground with
// hills: kept as a bit for each place of the list, since the two can be of two materials.
fn keepFrom(touches: ptr<function, Touches>, touch: Touch, mesh: bool) {
  if (touch.overlap <= 0.0) {
    return;
  }
  for (var k = 0u; k < (*touches).count; k++) {
    if (dot((*touches).list[k].normal, touch.normal) > GROUND_SAME) {
      if (touch.overlap > (*touches).list[k].overlap) {
        (*touches).list[k] = touch;
        markTouch(touches, k, mesh);
      }
      return;
    }
  }
  if ((*touches).count < 4u) {
    (*touches).list[(*touches).count] = touch;
    markTouch(touches, (*touches).count, mesh);
    (*touches).count += 1u;
    return;
  }
  // No place left: it takes that of the shallowest, if it is deeper. In a bowl finer than a
  // ball the ball is near many slopes, and those it is deepest in are the ones that hold it:
  // with the first four found, a ball of 40 cm sank 12 cm into the sides of a bowl.
  var least = 0u;
  for (var k = 1u; k < 4u; k++) {
    if ((*touches).list[k].overlap < (*touches).list[least].overlap) {
      least = k;
    }
  }
  if (touch.overlap > (*touches).list[least].overlap) {
    (*touches).list[least] = touch;
    markTouch(touches, least, mesh);
  }
}
