// What soft body is near a point, and how deep the point is in it: shared by the pass that asks
// for the points of the soft bodies and the one that asks for the particles.
//
// The way of McAdams and others (2011). The point is looked for among the deformed tetrahedra
// of the cubes filed in its cell. The one it is in, or the one it is the least out of, says where
// in the body at rest the point would be. There the distance from the surface is known, and the
// way it grows is the way out; both are then bent as that tetrahedron is.
//
// Needs `params`, `nodes`, `cubes`, `softs`, `grid`, `fields` and `smooth_` (a linear sampler).

/** How far a point of a body at rest is from its surface: below 0 inside. */
fn fieldAt(soft: Soft, p: vec3f) -> f32 {
  if (soft.kind == 0.0) {
    return length(p) - soft.sizes.x;
  }
  if (soft.kind == 1.0) {
    let q = abs(p) - soft.sizes;
    return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0);
  }
  let g = (p - soft.fieldLow) / soft.texel;
  let inside = clamp(g, vec3f(0.0), soft.fieldMany - 1.0);
  let at = (soft.fieldAt + inside + 0.5) / vec3f(textureDimensions(fields));
  return textureSampleLevel(fields, smooth_, at, 0.0).x + length(g - inside) * soft.texel;
}

/** The way it grows, times how fast. */
fn slopeAt(soft: Soft, p: vec3f) -> vec3f {
  if (soft.kind == 0.0) {
    return p / max(length(p), 1e-6);
  }
  if (soft.kind == 1.0) {
    let q = abs(p) - soft.sizes;
    let way = select(vec3f(-1.0), vec3f(1.0), p >= vec3f(0.0));
    let out = max(q, vec3f(0.0));
    let far = length(out);
    if (far > 1e-6) {
      return way * out / far;
    }
    if (q.x >= q.y && q.x >= q.z) {
      return vec3f(way.x, 0.0, 0.0);
    }
    if (q.y >= q.z) {
      return vec3f(0.0, way.y, 0.0);
    }
    return vec3f(0.0, 0.0, way.z);
  }
  let e = soft.texel * 0.5;
  return vec3f(
    fieldAt(soft, p + vec3f(e, 0.0, 0.0)) - fieldAt(soft, p - vec3f(e, 0.0, 0.0)),
    fieldAt(soft, p + vec3f(0.0, e, 0.0)) - fieldAt(soft, p - vec3f(0.0, e, 0.0)),
    fieldAt(soft, p + vec3f(0.0, 0.0, e)) - fieldAt(soft, p - vec3f(0.0, 0.0, e)),
  ) / soft.texel;
}

/** A tetrahedron near a point: the least of the four weights the point has in it. */
struct Near {
  body: u32,
  at: u32,        // cube × 8 + tetrahedron
  least: f32,     // 0 or more: the point is in it
  weights: vec4f,
  way0: vec3f,    // the rows of the inverse of its edges
  way1: vec3f,
  way2: vec3f,
}
const BODIES = 2; // so many soft bodies at once, for one point
const FOUND_NONE = 0xffffffffu;

/** For each of those bodies, the cube the point is in, or the one it is the least out of. */
struct Found {
  body: array<u32, BODIES>,
  cube: array<u32, BODIES>,
  out: array<f32, BODIES>, // how far out of it, in cubes
}

/**
 * The cubes a ball at p is in or beside, or comes to in this substep, one for each body, two
 * bodies at most. `goes`: how far the ball goes in the substep. `own`: the body the point is part
 * of, whose cubes around `rest`, where the point is at rest, are left out: those it is always in.
 */
fn nearAt(p: vec3f, radius: f32, goes: vec3f, own: u32, rest: vec3f) -> Found {
  var found: Found;
  for (var k = 0; k < BODIES; k++) {
    found.body[k] = FOUND_NONE;
    found.out[k] = 1e9;
  }
  let here = slotIn(vec3i(floor(p / params.width)), params.slots);
  let there = slotIn(vec3i(floor((p + goes) / params.width)), params.slots);
  lookIn(&found, here, p, radius + length(goes), own, rest);
  if (there != here) {
    lookIn(&found, there, p, radius + length(goes), own, rest);
  }
  return found;
}

/**
 * What the cubes of one cell of the grid say. A bent cube is taken here for the slanted box that
 * is nearest to it: its middle, and the mean of its four edges along each side.
 */
fn lookIn(found: ptr<function, Found>, slot: u32, p: vec3f, radius: f32, own: u32, rest: vec3f) {
  let end = min(grid[slot + 1u], arrayLength(&grid) - params.slots - 1u);
  for (var e = grid[slot]; e < end; e++) {
    let k = grid[params.slots + 1u + e];
    let low = cubes[k].low;
    let reach = radius + low.w;
    if (any(p < low.xyz - reach) || any(p > cubes[k].high.xyz + reach)) {
      continue;
    }
    let body = cubes[k].body;
    if (body == own) {
      let cell = placeIn(cubes[k].place);
      let there = (rest - softs[own].low) / softs[own].side - 0.5;
      if (all(abs(vec3f(cell) - there) < vec3f(1.6))) {
        continue;
      }
    }
    // where this body is kept: its own place, or the next free one
    var spot = 0;
    while (spot < BODIES && (*found).body[spot] != body && (*found).body[spot] != FOUND_NONE) {
      spot++;
    }
    if (spot == BODIES) {
      continue;
    }
    var middle = vec3f(0.0);
    var x = vec3f(0.0);
    var y = vec3f(0.0);
    var z = vec3f(0.0);
    for (var c = 0u; c < 8u; c++) {
      let q = nodes[cubes[k].corners[c]].xyz - p;
      middle += q;
      x += select(-q, q, (c & 1u) != 0u);
      y += select(-q, q, (c & 2u) != 0u);
      z += select(-q, q, (c & 4u) != 0u);
    }
    let yz = cross(y, z);
    let six = dot(x, yz); // 64 times its volume
    let side = softs[body].side;
    if (abs(six) < 64.0 * 0.03 * side * side * side) {
      continue; // pressed flat: it says nothing
    }
    let at = vec3f(dot(yz, middle), dot(cross(z, x), middle), dot(cross(x, y), middle)) * (0.5 / six);
    let far = max(abs(at.x), max(abs(at.y), abs(at.z))) - 0.5;
    if (far < (*found).out[spot]) {
      (*found).body[spot] = body;
      (*found).cube[spot] = k;
      (*found).out[spot] = far;
    }
  }
}

/** Which of the five tetrahedra of a cube a point is in, or the least out of. */
fn tetAt(body: u32, k: u32, p: vec3f) -> Near {
  var best: Near;
  best.body = FOUND_NONE;
  best.least = -1e9;
  let side = softs[body].side;
  let odd = oddOf(placeIn(cubes[k].place));
  for (var t = 0u; t < 5u; t++) {
    let tet = TETS[odd * 5u + t];
    let d = nodes[cubes[k].corners[tet.w]].xyz;
    let e0 = nodes[cubes[k].corners[tet.x]].xyz - d;
    let e1 = nodes[cubes[k].corners[tet.y]].xyz - d;
    let e2 = nodes[cubes[k].corners[tet.z]].xyz - d;
    let c0 = cross(e1, e2);
    let six = dot(e0, c0);
    // pressed flat: it says nothing. Six times the volume at rest is side³, twice that for the
    // one in the middle
    if (abs(six) < 0.05 * side * side * side) {
      continue;
    }
    let way0 = c0 / six;
    let way1 = cross(e2, e0) / six;
    let way2 = cross(e0, e1) / six;
    let away = p - d;
    let b = vec3f(dot(way0, away), dot(way1, away), dot(way2, away));
    let weights = vec4f(b, 1.0 - b.x - b.y - b.z);
    let least = min(min(weights.x, weights.y), min(weights.z, weights.w));
    if (least > best.least) {
      best = Near(body, k * 8u + t, least, weights, way0, way1, way2);
      if (least >= 0.0) {
        break;
      }
    }
  }
  return best;
}

/** Where the point is in the body at rest, by the tetrahedron that was found for it. */
fn restOf(near: Near) -> vec3f {
  let cell = placeIn(cubes[near.at / 8u].place);
  let tet = TETS[oddOf(cell) * 5u + near.at % 8u];
  let inCube = cornerOf(tet.x) * near.weights.x + cornerOf(tet.y) * near.weights.y
    + cornerOf(tet.z) * near.weights.z + cornerOf(tet.w) * near.weights.w;
  return softs[near.body].low + (vec3f(cell) + inCube) * softs[near.body].side;
}

/**
 * How deep a ball is in the body whose tetrahedron was found, along xyz, the way out. That is the
 * face it is least deep under. But for a point of a surface, `back` is the way it came from, into
 * its own body: where the nearest way out is another, it goes back that way, if that is not much
 * longer. Near the edge of a box the nearest face can be the one at the side, and a cube that
 * landed on another stayed hooked to it by an edge, 5 cm in. No `back`, all zeros, for a particle.
 */
fn deepIn(near: Near, radius: f32, back: vec3f) -> vec4f {
  let cube = near.at / 8u;
  let cell = placeIn(cubes[cube].place);
  let soft = softs[near.body];
  let tet = TETS[oddOf(cell) * 5u + near.at % 8u];
  let c0 = cornerOf(tet.x);
  let c1 = cornerOf(tet.y);
  let c2 = cornerOf(tet.z);
  let c3 = cornerOf(tet.w);
  let rest = restOf(near);
  let far = fieldAt(soft, rest);
  let nearest = outOf(near, soft, tet, rest);
  let deep = radius - far / nearest.w;
  if (far >= 0.0 || dot(nearest.xyz, back) > 0.5 || all(back == vec3f(0.0))) {
    return vec4f(nearest.xyz, deep);
  }
  // the same way in the body at rest, for one meter here, and along it until it is out: each go
  // as far as the surface is at least
  let w = vec3f(dot(near.way0, back), dot(near.way1, back), dot(near.way2, back));
  let way = ((c0 - c3) * w.x + (c1 - c3) * w.y + (c2 - c3) * w.z) * soft.side;
  let fast = max(length(way), 1e-6);
  let most = 4.0 * (deep - radius) + 0.1 * soft.side;
  var gone = 0.0;
  var left = -far;
  for (var go = 0; go < 8 && left > 0.01 * soft.side && gone < most; go++) {
    gone += left / fast;
    left = -fieldAt(soft, rest + way * gone);
  }
  if (left > 0.05 * soft.side || gone >= most) {
    return vec4f(nearest.xyz, deep);
  }
  let out = outOf(near, soft, tet, rest + way * gone);
  let along = dot(out.xyz, back) * gone;
  if (along <= 0.0) {
    return vec4f(nearest.xyz, deep);
  }
  return vec4f(out.xyz, along + radius);
}

/** The way out at a place of the body at rest, bent as its tetrahedron is; w: how much it is. */
fn outOf(near: Near, soft: Soft, tet: vec4u, rest: vec3f) -> vec4f {
  let slope = slopeAt(soft, rest);
  let c3 = cornerOf(tet.w);
  // how the distance changes along each edge, then along each axis of the world
  let along = vec3f(
    dot(cornerOf(tet.x) - c3, slope),
    dot(cornerOf(tet.y) - c3, slope),
    dot(cornerOf(tet.z) - c3, slope),
  ) * soft.side;
  let bent = near.way0 * along.x + near.way1 * along.y + near.way2 * along.z;
  let steep = max(length(bent), 0.2);
  return vec4f(bent / steep, steep);
}
