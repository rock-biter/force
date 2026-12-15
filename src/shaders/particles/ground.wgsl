// A ground with hills (decisions 104 to 106): a grid of heights, in a texture of one float a
// point (105), and how a particle meets it. Added to the shaders of the particles in a world
// whose ground has heights; ground-none.wgsl is added in the others, with the same functions
// that find nothing.
//
// The grid is laid out as a three.js PlaneGeometry turned to lie flat: height (column, row) is at
// x = origin.x + column × cell.x and z = origin.y + row × cell.y. A square has the corners
// a (column, row), b (column, row + 1), c (column + 1, row + 1) and d (column + 1, row), and is
// cut from b to d into the triangles a b d and b c d, as that geometry cuts it: so what is
// touched is what is drawn.

struct Ground {
  origin: vec2f, // x and z of the first height, in meters
  cell: vec2f,   // meters between two heights, along x and along z
  size: vec2u,   // heights along x and along z: columns and rows
  friction: f32, // µ between the ground and the one material of the particles, where they have one
  row: u32,      // the ground's material, as its row in the table of pairs
}
@group(1) @binding(0) var<uniform> ground: Ground;
@group(1) @binding(1) var heights: texture_2d<f32>;
// For each point of the grid, the highest of the points around it, two rows and two columns
// each way: nothing lower than a radius over it can touch the squares a particle over this
// point is tried against. One read then tells a particle in the air, or in the upper layers of
// a heap, that it has nothing to look for.
@group(1) @binding(2) var tops: texture_2d<f32>;

// Where a particle touches the ground: the way out, and how far in it is along it.
struct Touch {
  normal: vec3f,
  overlap: f32,
}
// A particle touches four slopes at most: two that face the same way count once.
struct Touches {
  count: u32,
  list: array<Touch, 4>,
}

const GROUND_SPAN = 3;        // squares along x and along z a particle is tried against, at most
const GROUND_SPAN_WIDE = 6;   // the same for a rigid body, which can be wider than a square
const GROUND_FOLD = 0.0875;   // the tangent of 5°: a ridge flatter than this is no ridge (decision 106)
const GROUND_SAME = 0.9962;   // the cosine of 5°: two ways out nearer than this are one

/** The point of the grid at this column and row. */
fn groundPoint(c: vec2i) -> vec3f {
  let height = textureLoad(heights, c, 0).r;
  return vec3f(ground.origin.x + f32(c.x) * ground.cell.x, height, ground.origin.y + f32(c.y) * ground.cell.y);
}

/** Whether the grid has a point at this column and row. */
fn groundHas(c: vec2i) -> bool {
  let inside = c.x >= 0 && c.y >= 0;
  return inside && c.x < i32(ground.size.x) && c.y < i32(ground.size.y);
}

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

// Whether the ground folds as a ridge along the edge from `start` to `end` of a triangle whose
// normal is `normal`: the corner beyond the edge, of the triangle on its other side, lies below
// this triangle's plane by more than 5°. Where the grid ends there is no such corner, and the
// edge is the rim of the ground: a ridge.
fn ridge(normal: vec3f, start: vec3f, end: vec3f, beyond: vec2i) -> bool {
  if (!groundHas(beyond)) {
    return true;
  }
  let far = groundPoint(beyond) - start;
  let along = normalize(end - start);
  let above = dot(far, normal);
  let away = length(far - along * dot(far, along) - normal * above);
  return -above > GROUND_FOLD * away;
}

// How a sphere at p meets the triangle a b c, whose corners beyond its edges ab, bc and ca are
// at the columns and rows `beyond`. `under` is the point of the ground right under p, with a w
// of 0 if there is none. An overlap of 0 or less is no touch.
//
// By the nearest point of the triangle, and not by its plane: on a ridge the plane of the next
// slope, carried on past the top, would push a sphere that lies on this one. But only where the
// nearest point is on a ridge. On an edge where the ground is flat, or the bottom of a valley,
// the way out is the normal of the face: or a sphere that slides over the seam of two triangles
// lying flat would be pushed aside by it (a ghost collision, decision 106).
fn touchTriangle(p: vec3f, radius: f32, a: vec3f, b: vec3f, c: vec3f, beyond: array<vec2i, 3>, under: vec4f) -> Touch {
  let near = nearestOn(p, a, b, c);
  let out = p - near.point;
  let far = length(out);
  if (far >= radius) {
    return Touch(vec3f(0.0), 0.0);
  }
  let normal = normalize(cross(b - a, c - a));
  let onFace = Touch(normal, radius - dot(p - a, normal));
  if (near.part == 0u || far == 0.0) {
    return onFace;
  }
  // The edges the nearest point is on: one, or the two that meet at a corner.
  var first = near.part - 1u;
  var second = first;
  if (near.part > 3u) {
    first = near.part - 4u;        // the corner a is on ab and ca, b on bc and ab, c on ca and bc
    second = (near.part - 2u) % 3u;
  }
  var corners = array<vec3f, 4>(a, b, c, a);
  var across = beyond;
  var sharp = ridge(normal, corners[first], corners[first + 1u], across[first]);
  if (sharp && second != first) {
    sharp = ridge(normal, corners[second], corners[second + 1u], across[second]);
  }
  // No ridge at the edge: the plane of the face. But the sphere may be past the next triangle
  // too, over a pit: there the plane, carried on, is above the ground, and would hold the sphere
  // up over the pit. So the ground right under the sphere is asked: if it lies below this plane
  // by more than a fold does, the plane is not the ground there, and the nearest point speaks.
  if (!sharp && under.w > 0.0) {
    let down = under.xyz - near.point;
    let above = dot(down, normal);
    sharp = -above > GROUND_FOLD * length(down - normal * above);
  }
  if (sharp) {
    return Touch(out / far, radius - far);
  }
  return onFace;
}

/** Keeps a touch, unless it is none; of two that face the same way, the deeper; four in all, the deepest. */
fn keepTouch(touches: ptr<function, Touches>, touch: Touch) {
  if (touch.overlap <= 0.0) {
    return;
  }
  for (var k = 0u; k < (*touches).count; k++) {
    if (dot((*touches).list[k].normal, touch.normal) > GROUND_SAME) {
      if (touch.overlap > (*touches).list[k].overlap) {
        (*touches).list[k] = touch;
      }
      return;
    }
  }
  if ((*touches).count < 4u) {
    (*touches).list[(*touches).count] = touch;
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
  }
}

// Whether a sphere at p is clear of the ground: beside it, or higher than everything near.
fn groundClear(p: vec3f, radius: f32) -> bool {
  let at = (p.xz - ground.origin) / ground.cell;
  let reach = vec2f(radius) / ground.cell;
  let last = vec2f(ground.size) - 1.0;
  if (any(at + reach < vec2f(0.0)) || any(at - reach > last)) {
    return true;
  }
  let near = clamp(vec2i(floor(at)), vec2i(0), vec2i(ground.size) - 1);
  return p.y - radius > textureLoad(tops, near, 0).r;
}

// How far under the ground p is, along the normal of the triangle over it: 0 if it is not.
fn groundDepth(p: vec3f) -> vec4f {
  let under = groundUnder(p);
  if (under.y <= 0.0) {
    return vec4f(0.0);
  }
  return vec4f(under.xyz, max(under.w - dot(p, under.xyz), 0.0));
}

// The plane of the triangle under p: its normal, and how far the plane is along it, as the
// walls are said. A normal of no length where p is not over the ground.
fn groundUnder(p: vec3f) -> vec4f {
  let at = (p.xz - ground.origin) / ground.cell;
  let square = vec2i(floor(at));
  if (!groundHas(square) || !groundHas(square + 1)) {
    return vec4f(0.0);
  }
  let part = at - floor(at);
  let b = groundPoint(square + vec2i(0, 1));
  let d = groundPoint(square + vec2i(1, 0));
  var normal = vec3f(0.0);
  if (part.x + part.y <= 1.0) {
    normal = normalize(cross(b - groundPoint(square), d - groundPoint(square)));
  } else {
    normal = normalize(cross(groundPoint(square + 1) - b, d - b));
  }
  return vec4f(normal, dot(normal, b));
}

// Where a sphere at p touches the ground, for a particle: tried against GROUND_SPAN squares
// along each way, enough while a square is no narrower than its radius, and not at all if one
// read says it is above everything near (`groundClear`).
fn groundTouches(p: vec3f, radius: f32) -> Touches {
  if (groundClear(p, radius)) {
    var none: Touches;
    none.count = 0u;
    return none;
  }
  return groundTouchesIn(p, radius, GROUND_SPAN);
}

// Where a sphere at p touches the ground. It is tried against the triangles of the squares its
// shadow falls on, `span` along each way at most, those nearest to it. One that is under the
// ground is inside it, since the ground has one height at each place: it is pushed back up,
// along the triangle over it, however deep it is.
fn groundTouchesIn(p: vec3f, radius: f32, span: i32) -> Touches {
  var touches: Touches;
  touches.count = 0u;
  let at = (p.xz - ground.origin) / ground.cell;
  let home = vec2i(floor(at));
  let part = at - floor(at);
  let reach = vec2f(radius) / ground.cell;
  // the point of the ground right under p, or over it: with a w of 0 where there is no ground
  var under = vec4f(0.0);
  let plane = groundUnder(p);
  if (plane.y > 0.0) {
    under = vec4f(p.x, (plane.w - plane.x * p.x - plane.z * p.z) / plane.y, p.z, 1.0);
  }
  // the squares its shadow falls on; if they are more than `span`, those around the one it is over
  let low = max(max(vec2i(floor(at - reach)), home - (span - 1) / 2), vec2i(0));
  let high = min(min(vec2i(floor(at + reach)), vec2i(ground.size) - 2), low + span - 1);
  for (var row = low.y; row <= high.y; row++) {
    for (var column = low.x; column <= high.x; column++) {
      let square = vec2i(column, row);
      let a = groundPoint(square);
      let b = groundPoint(square + vec2i(0, 1));
      let c = groundPoint(square + vec2i(1, 1));
      let d = groundPoint(square + vec2i(1, 0));
      // The square p is over: is p under its triangle there? Then it is inside the ground, and
      // that triangle alone speaks, whatever was found before.
      if (all(square == home)) {
        var over = normalize(cross(b - a, d - a));
        if (part.x + part.y > 1.0) {
          over = normalize(cross(c - b, d - b));
        }
        let above = dot(p - b, over);
        if (above < 0.0) {
          touches.count = 0u;
          keepTouch(&touches, Touch(over, radius - above));
          return touches;
        }
      }
      // a sphere wholly above the highest corner of a square touches nothing of it
      if (p.y - radius > max(max(a.y, b.y), max(c.y, d.y))) {
        continue;
      }
      // a b d: beyond ab the square to the left, beyond bd the corner c, beyond da the square above
      keepTouch(&touches, touchTriangle(p, radius, a, b, d, array<vec2i, 3>(
        square + vec2i(-1, 1), square + vec2i(1, 1), square + vec2i(1, -1)), under));
      // b c d: beyond bc the square below, beyond cd the square to the right, beyond db the corner a
      keepTouch(&touches, touchTriangle(p, radius, b, c, d, array<vec2i, 3>(
        square + vec2i(0, 2), square + vec2i(2, 0), square), under));
    }
  }
  return touches;
}

/** µ between the ground and the one material of the particles, and the ground's material. */
fn groundFriction() -> f32 {
  return ground.friction;
}
fn groundRow() -> u32 {
  return ground.row;
}
