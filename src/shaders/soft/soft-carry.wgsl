// A part of a soft body held by a rigid one (decision 135): the foot of an antenna on a car, a jelly
// on a tray. One thread for each rigid body that holds something, a carrier; what it holds is a list
// of nodes, each with its place as the body sees it.
//
// In every small step, `place` puts the nodes where the body takes them, and the material, the
// contacts and the hand then pull at them as at any other. `gather` sees how far they were pulled
// away: that, times their mass, is what the body is pulled by. The body and the nodes are one stiff
// thing, so together they go where the sum of those pulls sends them, by one move and one turn
// (as in shape matching: Müller and others, 2005), and the nodes are put back in their place on it.
//
// `leap`: a body put elsewhere at once (`Body.place`) takes with it the soft one that nothing else
// holds. `begin`: before anything is looked for, the nodes go where the body will be at the end of the
// substep. `give`: after the small steps the body itself takes the move and the speed they gave
// it. `follow`: after the rigid bodies are solved, the nodes go where the body ended.
//
// A body that nothing moves carries and is not pulled. One that sleeps is pulled in the small steps as
// if it were awake, and stays where it is after them: so nothing changes for the soft body.

/** Where a body was when the substep began: as in bodies.wgsl. */
struct Start {
  position: vec3f,
  stirred: f32,
  turn: vec4f,
  alone: vec3f,
  held: f32,
  turnAlone: vec4f,
}
struct Carrier {
  body: u32,
  first: u32,    // the first of the nodes it holds
  count: u32,
  held: f32,     // their mass, in kg, which the body counts as its own
  shift: vec3f,  // how far it was pulled so far in this substep, in meters
  heft: f32,     // so many times heavier each node is taken to be than it is
  speed: vec3f,  // and the speed that gave it, in m/s
  spare0: f32,
  tilt: vec3f,   // the same for its turn, around the direction of the vector
  spare1: f32,
  spin: vec3f,
  spare2: f32,
  at: vec4f,     // where the nodes were last put on it: its center
  turn: vec4f,   // and its turn
  pull: vec3f,   // what it is pulled by, as an acceleration, in m/s²
  spare3: f32,
  felt: vec3f,   // the same as it fell asleep
  spare4: f32,
}
struct Hold {
  arm: vec3f,    // where the node is, as the body sees it
  node: u32,
  soft: u32,     // its soft body
  leads: u32,    // 1 if this carrier says how fast that body goes as a whole; 2 if none else holds it
  share: f32,    // 1 / how many nodes of that body are held: its part of what they get together
  spare: f32,
}
/** What the firmness of a soft body pulled its free nodes by: as in soft-whole.wgsl. */
struct Whole {
  turn: vec4f,
  center: vec4f,
  middle: vec4f,
  push: vec4f,
  twist: vec4f,
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> bodies: array<Body>;
@group(0) @binding(2) var<storage, read_write> starts: array<Start>;
@group(0) @binding(3) var<storage, read_write> carriers: array<Carrier>;
@group(0) @binding(4) var<storage, read> holds: array<Hold>;
@group(0) @binding(5) var<storage, read_write> nodes: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> start: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> pushes: array<atomic<i32>>; // see bodies.wgsl
@group(0) @binding(8) var<storage, read_write> drifts: array<Drift>;
@group(0) @binding(9) var<uniform> left: vec4f; // x: how much of the substep is left after this step
@group(0) @binding(10) var<storage, read> wholes: array<Whole>;
@group(0) @binding(11) var<storage, read> softs: array<Soft>;
@group(0) @binding(12) var<storage, read_write> velocities: array<vec4f>;

const BALL = 1.0;
const CAPSULE = 2.0;
const HULL = 3.0;
const HULL_WIDE = 256u; // texels across the texture of the hulls, as in bodies.wgsl
@group(1) @binding(0) var hulls: texture_2d<f32>;
fn hullTexel(k: u32) -> vec4f {
  return textureLoad(hulls, vec2u(k % HULL_WIDE, k / HULL_WIDE), 0);
}
// `momentsOf`, how hard a body is to turn, is taken from meeting.wgsl by soft-pipelines.ts.

/**
 * A body asleep wakes when its load pulls it otherwise than as it fell asleep, by so many m/s² or by
 * a part of that load: a small one across it, which slides or tips a body; a larger one along it,
 * where a jelly on a tray goes up and down for a while and moves nothing.
 */
const WAKES = 0.3;
const WAKES_ACROSS = 0.05;
const WAKES_ALONG = 0.25;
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

@compute @workgroup_size(1)
fn leap(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&carriers)) {
    return;
  }
  let carrier = carriers[id.x];
  let now = starts[carrier.body];
  // where `follow` left it, or nowhere before the first substep
  if (carrier.turn.w == 0.0 && all(carrier.turn.xyz == vec3f(0.0))) {
    return;
  }
  let near = abs(dot(carrier.turn, now.turn)) > 0.999999;
  if (near && distance(carrier.at.xyz, now.position) < 0.00001) {
    return;
  }
  let by = after(now.turn, back(carrier.turn));
  let body = bodies[carrier.body];
  var done = NOTHING;
  for (var k = carrier.first; k < carrier.first + carrier.count; k++) {
    if (holds[k].leads != 2u || holds[k].soft == done) {
      continue;
    }
    done = holds[k].soft;
    for (var n = softs[done].first; n < softs[done].first + softs[done].count; n++) {
      let arm = rotateBy(by, start[n].xyz - carrier.at.xyz);
      start[n] = vec4f(now.position + arm, start[n].w);
      velocities[n] = vec4f(body.velocity + cross(body.spin, arm), velocities[n].w);
    }
  }
}

@compute @workgroup_size(1)
fn begin(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&carriers)) {
    return;
  }
  let carrier = carriers[id.x];
  let was = starts[carrier.body];
  let body = bodies[carrier.body];
  carriers[id.x].shift = vec3f(0.0);
  carriers[id.x].tilt = vec3f(0.0);
  carriers[id.x].pull = vec3f(0.0);
  var by = after(body.turn, back(was.turn));
  by *= select(-1.0, 1.0, by.w >= 0.0);
  let drift = Drift(
    (body.position - was.position) / params.whole, 0.0,
    2.0 * by.xyz / params.whole, 0.0,
    vec4f(body.position, 0.0),
  );
  for (var k = carrier.first; k < carrier.first + carrier.count; k++) {
    let hold = holds[k];
    nodes[hold.node] = vec4f(body.position + rotateBy(body.turn, hold.arm), nodes[hold.node].w);
    if (hold.leads == 1u) {
      drifts[hold.soft] = drift;
    }
  }
}

@compute @workgroup_size(1)
fn place(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&carriers)) {
    return;
  }
  let carrier = carriers[id.x];
  let was = starts[carrier.body];
  let body = bodies[carrier.body];
  let gone = 1.0 - left.x;
  let shift = carrier.shift + carrier.speed * params.h;
  let tilt = carrier.tilt + carrier.spin * params.h;
  let near = select(-1.0, 1.0, dot(was.turn, body.turn) >= 0.0);
  let at = mix(was.position, body.position, gone) + shift;
  let turn = turnedBy(normalize(mix(was.turn * near, body.turn, gone)), tilt);
  carriers[id.x].shift = shift;
  carriers[id.x].tilt = tilt;
  carriers[id.x].at = vec4f(at, 0.0);
  carriers[id.x].turn = turn;
  for (var k = carrier.first; k < carrier.first + carrier.count; k++) {
    let node = holds[k].node;
    nodes[node] = vec4f(at + rotateBy(turn, holds[k].arm), nodes[node].w);
  }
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

@compute @workgroup_size(1)
fn gather(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&carriers)) {
    return;
  }
  let carrier = carriers[id.x];
  let body = bodies[carrier.body];
  var at = carrier.at.xyz;
  var turn = carrier.turn;
  if (body.mass > 0.0) {
    var sum: Sum;
    for (var k = carrier.first; k < carrier.first + carrier.count; k++) {
      let node = nodes[holds[k].node];
      let arm = rotateBy(turn, holds[k].arm);
      add(&sum, node.xyz - (at + arm), arm, node.w, carrier.heft);
      let whole = wholes[holds[k].soft];
      sum.push -= whole.push.xyz * holds[k].share;
      sum.twist -= (whole.twist.xyz + cross(whole.center.xyz - at, whole.push.xyz)) * holds[k].share;
    }
    carriers[id.x].pull = carrier.pull + sum.push / (body.mass * params.h * params.whole);
    let go = goes(sum, body, body.mass - carrier.held, turn);
    at += go.shift;
    turn = turnedBy(turn, go.tilt);
    carriers[id.x].shift = carrier.shift + go.shift;
    carriers[id.x].tilt = carrier.tilt + go.tilt;
    carriers[id.x].speed = carrier.speed + go.shift / params.h;
    carriers[id.x].spin = carrier.spin + go.tilt / params.h;
    carriers[id.x].at = vec4f(at, 0.0);
    carriers[id.x].turn = turn;
  }
  for (var k = carrier.first; k < carrier.first + carrier.count; k++) {
    let node = holds[k].node;
    nodes[node] = vec4f(at + rotateBy(turn, holds[k].arm), nodes[node].w);
  }
}

@compute @workgroup_size(1)
fn give(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&carriers)) {
    return;
  }
  let carrier = carriers[id.x];
  let j = carrier.body;
  let body = bodies[j];
  if (body.mass > 0.0 && body.asleep == 0.0) {
    // As far as that speed takes it in a substep, so that the solver of the rigid bodies, which
    // reads a speed from how far a body went, gives it that one; and what a floor takes back of the
    // move it takes back of the speed.
    let shift = carrier.speed * params.whole;
    let tilt = carrier.spin * params.whole;
    bodies[j].position += shift;
    bodies[j].turn = turnedBy(bodies[j].turn, tilt);
    starts[j].alone += shift;
    starts[j].turnAlone = turnedBy(starts[j].turnAlone, tilt);
    carriers[id.x].felt = carrier.pull;
  } else if (body.mass > 0.0) {
    let load = length(carrier.felt);
    let change = carrier.pull - carrier.felt;
    let way = carrier.felt / max(load, 1e-9);
    let along = dot(change, way);
    if (
      abs(along) > max(WAKES, WAKES_ALONG * load) ||
      length(change - way * along) > max(WAKES, WAKES_ACROSS * load)
    ) {
      atomicMax(&pushes[j * 8u + 6u], 2);
    }
  }
  carriers[id.x].speed = vec3f(0.0);
  carriers[id.x].spin = vec3f(0.0);
}

@compute @workgroup_size(1)
fn follow(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&carriers)) {
    return;
  }
  let carrier = carriers[id.x];
  let body = bodies[carrier.body];
  if (body.mass > 0.0 && body.asleep == 0.0 && params.grains > 0u) {
    // what the particles pushed the nodes by, after the small steps: a speed for the next substep
    var sum: Sum;
    for (var k = carrier.first; k < carrier.first + carrier.count; k++) {
      let node = start[holds[k].node];
      let arm = rotateBy(carrier.turn, holds[k].arm);
      add(&sum, node.xyz - (carrier.at.xyz + arm), arm, node.w, carrier.heft);
    }
    let go = goes(sum, body, body.mass - carrier.held, carrier.turn);
    carriers[id.x].speed = go.shift / params.whole;
    carriers[id.x].spin = go.tilt / params.whole;
  }
  carriers[id.x].at = vec4f(body.position, 0.0);
  carriers[id.x].turn = body.turn;
  for (var k = carrier.first; k < carrier.first + carrier.count; k++) {
    let node = holds[k].node;
    start[node] = vec4f(body.position + rotateBy(body.turn, holds[k].arm), start[node].w);
  }
}
