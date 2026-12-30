// Ropes and cloths tied to rigid bodies (decision 137): a box at the end of a rope, a flag on a
// pole that moves. One thread for each rigid body that has some particles tied to it; what is tied
// is a list, each with its place as the body sees it, the knot.
//
// `begin`, before the springs: every tied particle goes on its knot, where the body is about to be.
// `again`, before every other pass of the springs: how far the pass before pulled it from there,
// times its mass, is what the body is pulled by; and it goes back on the knot. `give`, after the
// rounds of pushes: the same once more, and the body takes all of it, a move and a turn. Then the
// particle is put out of the way, so that it does not push the body it is tied to. `follow`, after
// the rigid bodies are solved: the particle goes where the knot ended.
//
// A body that nothing moves holds and is not pulled. One that sleeps stays where it is, and wakes
// when it is pulled otherwise than as it fell asleep.

/** Where a body was when the substep began: as in bodies.wgsl. */
struct Start {
  position: vec3f,
  stirred: f32,
  turn: vec4f,
  alone: vec3f,
  held: f32,
  turnAlone: vec4f,
}
struct Tied {
  body: u32,
  first: u32,   // the first of its knots
  count: u32,
  held: f32,    // the mass of its particles, in kg, which the body counts as its own
  pull: vec3f,  // what its particles were pulled by so far in this substep, in kg × m
  spare1: f32,
  twist: vec3f, // the same × its arm, about the center of the body
  spare2: f32,
  felt: vec3f,  // the pull as an acceleration, in m/s², when it was last awake
  spare3: f32,
}
struct Knot {
  arm: vec3f,   // where it is, as the body sees it
  name: u32,    // of the particle
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> bodies: array<Body>;
@group(0) @binding(2) var<storage, read_write> starts: array<Start>;
@group(0) @binding(3) var<storage, read_write> tied: array<Tied>;
@group(0) @binding(4) var<storage, read> knots: array<Knot>;
@group(0) @binding(5) var<storage, read> rowOf: array<u32>; // see register.wgsl
@group(0) @binding(6) var<storage, read_write> particles: array<vec4f>; // w: 1 / mass
@group(0) @binding(7) var<storage, read_write> pushes: array<atomic<i32>>; // see bodies.wgsl

/** Where a tied particle waits while the others and the bodies push each other, in meters. */
const AWAY = 100000.0;
// What a load does to a body, `goes` and the rest, is in ../load.wgsl.

@compute @workgroup_size(1)
fn begin(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&tied)) {
    return;
  }
  let own = tied[id.x];
  let body = bodies[own.body];
  tied[id.x].pull = vec3f(0.0);
  tied[id.x].twist = vec3f(0.0);
  for (var k = own.first; k < own.first + own.count; k++) {
    let row = rowOf[knots[k].name];
    particles[row] = vec4f(body.position + rotateBy(body.turn, knots[k].arm), particles[row].w);
  }
}

@compute @workgroup_size(1)
fn again(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&tied)) {
    return;
  }
  let own = tied[id.x];
  let body = bodies[own.body];
  var pull = own.pull;
  var twist = own.twist;
  for (var k = own.first; k < own.first + own.count; k++) {
    let row = rowOf[knots[k].name];
    let p = particles[row];
    let arm = rotateBy(body.turn, knots[k].arm);
    let moved = (p.xyz - body.position - arm) / p.w;
    pull += moved;
    twist += cross(arm, moved);
    particles[row] = vec4f(body.position + arm, p.w);
  }
  tied[id.x].pull = pull;
  tied[id.x].twist = twist;
}

@compute @workgroup_size(1)
fn give(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&tied)) {
    return;
  }
  let own = tied[id.x];
  let j = own.body;
  let body = bodies[j];
  var sum: Sum;
  sum.push = own.pull;
  sum.twist = own.twist;
  for (var k = own.first; k < own.first + own.count; k++) {
    let row = rowOf[knots[k].name];
    let p = particles[row];
    let arm = rotateBy(body.turn, knots[k].arm);
    add(&sum, p.xyz - body.position - arm, arm, p.w, 1.0);
    particles[row] = vec4f(vec3f(AWAY), p.w);
  }
  if (body.mass <= 0.0) {
    return;
  }
  let pull = sum.push / (body.mass * params.step * params.step);
  if (body.asleep > 0.0) {
    if (rouses(pull, own.felt)) {
      atomicMax(&pushes[j * 8u + 6u], 2);
    }
    return;
  }
  // Moved, and held there by the solve that follows, which reads a speed from how far the body
  // went. All of it is speed: the push of a particle a body went into is not, a pull is.
  let go = goes(sum, body, body.mass - own.held, body.turn);
  bodies[j].position += go.shift;
  bodies[j].turn = turnedBy(body.turn, go.tilt);
  starts[j].alone += go.shift;
  starts[j].turnAlone = turnedBy(starts[j].turnAlone, go.tilt);
  tied[id.x].felt = pull;
}

@compute @workgroup_size(1)
fn follow(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&tied)) {
    return;
  }
  let own = tied[id.x];
  let body = bodies[own.body];
  for (var k = own.first; k < own.first + own.count; k++) {
    let row = rowOf[knots[k].name];
    particles[row] = vec4f(body.position + rotateBy(body.turn, knots[k].arm), particles[row].w);
  }
}
