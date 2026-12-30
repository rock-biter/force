// What a rigid body is given by what it holds: a part of a soft body (soft-carry.wgsl), the
// particles of a rope or a cloth tied to it (particles/ties.wgsl). Pasted after them, with
// `momentsOf` of meeting.wgsl, how hard a body is to turn. The body and what it holds are one stiff
// thing, so together they go where the sum of the pulls sends them, by one move and one turn (as in
// shape matching: Müller and others, 2005).

const BALL = 1.0;
const CAPSULE = 2.0;
const HULL = 3.0;
const HULL_WIDE = 256u; // texels across the texture of the hulls, as in bodies.wgsl
@group(1) @binding(0) var hulls: texture_2d<f32>;
fn hullTexel(k: u32) -> vec4f {
  return textureLoad(hulls, vec2u(k % HULL_WIDE, k / HULL_WIDE), 0);
}
fn rotateBy(q: vec4f, v: vec3f) -> vec3f {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}
fn back(q: vec4f) -> vec4f {
  return vec4f(-q.xyz, q.w);
}
fn after(a: vec4f, b: vec4f) -> vec4f {
  return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}
/** The turn q, then one around the direction of a vector, as many radians as it is long. */
fn turnedBy(q: vec4f, way: vec3f) -> vec4f {
  let angle = length(way);
  if (angle < 1e-9) {
    return q;
  }
  return normalize(after(vec4f(way * (sin(0.5 * angle) / angle), cos(0.5 * angle)), q));
}

/**
 * A body asleep wakes when its load pulls it otherwise than as it fell asleep, by so many m/s² or by
 * a part of that load: a small one across it, which slides or tips a body; a larger one along it,
 * where a jelly on a tray goes up and down for a while and moves nothing.
 */
const WAKES = 0.3;
const WAKES_ACROSS = 0.05;
const WAKES_ALONG = 0.25;
/** Whether a body asleep wakes: `pull` is what its load pulls it by now, `felt` as it fell asleep. */
fn rouses(pull: vec3f, felt: vec3f) -> bool {
  let load = length(felt);
  let change = pull - felt;
  let way = felt / max(load, 1e-9);
  let along = dot(change, way);
  return abs(along) > max(WAKES, WAKES_ALONG * load) ||
    length(change - way * along) > max(WAKES, WAKES_ACROSS * load);
}

/** A move and a turn. */
struct Go {
  shift: vec3f,
  tilt: vec3f,
}
/** How the pulls on the nodes are summed. */
struct Sum {
  push: vec3f,   // in kg × m
  twist: vec3f,  // the same × its arm
  first: vec3f,  // Σ mass × arm of the nodes
  i0: vec3f,     // how hard they are to turn about the center of the body, by columns
  i1: vec3f,
  i2: vec3f,
}
fn add(sum: ptr<function, Sum>, away: vec3f, arm: vec3f, light: f32, heft: f32) {
  let taken = 1.0 / light;   // kg, as the passes took the node to weigh
  let mass = taken / heft;   // as it weighs
  (*sum).push += away * taken;
  (*sum).twist += cross(arm, away) * taken;
  (*sum).first += arm * mass;
  let far = dot(arm, arm);
  (*sum).i0 += (vec3f(far, 0.0, 0.0) - arm * arm.x) * mass;
  (*sum).i1 += (vec3f(0.0, far, 0.0) - arm * arm.y) * mass;
  (*sum).i2 += (vec3f(0.0, 0.0, far) - arm * arm.z) * mass;
}
/** Where the body and its nodes, one stiff thing, go by those pulls. */
fn goes(sum: Sum, body: Body, own: f32, turn: vec4f) -> Go {
  let mass = body.mass;
  // the body alone, about each of its own axes, seen from the world
  let moments = momentsOf(body) * (own / mass);
  let x = rotateBy(turn, vec3f(1.0, 0.0, 0.0));
  let y = rotateBy(turn, vec3f(0.0, 1.0, 0.0));
  let z = rotateBy(turn, vec3f(0.0, 0.0, 1.0));
  let s = sum.first;
  let ss = dot(s, s) / mass;
  // and all of it, about the center of the two together
  let i0 = sum.i0 + x * (moments.x * x.x) + y * (moments.y * y.x) + z * (moments.z * z.x)
    - (vec3f(ss, 0.0, 0.0) - s * (s.x / mass));
  let i1 = sum.i1 + x * (moments.x * x.y) + y * (moments.y * y.y) + z * (moments.z * z.y)
    - (vec3f(0.0, ss, 0.0) - s * (s.y / mass));
  let i2 = sum.i2 + x * (moments.x * x.z) + y * (moments.y * y.z) + z * (moments.z * z.z)
    - (vec3f(0.0, 0.0, ss) - s * (s.z / mass));
  let twist = sum.twist - cross(s, sum.push) / mass;
  let c0 = cross(i1, i2);
  let det = dot(i0, c0);
  let size = i0.x + i1.y + i2.z;
  var tilt = vec3f(0.0);
  if (det > 1e-9 * size * size * size) {
    tilt = (c0 * twist.x + cross(i2, i0) * twist.y + cross(i0, i1) * twist.z) / det;
  }
  return Go((sum.push - cross(tilt, s)) / mass, tilt);
}
