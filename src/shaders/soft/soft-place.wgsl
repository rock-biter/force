// The points of the soft bodies and the rigid bodies. What each point is near among the rigid
// bodies is asked in meeting.wgsl, the code that finds it for particles: here the points are
// written as it reads particles (`place`), and after it each adds the bodies it is near to what
// weighs on its nodes (`tally`). Then the small steps push, in soft-meet.wgsl, and at the end of them the
// bodies are given what they were pushed by (`shove`).

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> points: array<Point>;
@group(0) @binding(2) var<storage, read> nodes: array<vec4f>;
@group(0) @binding(3) var<storage, read> start: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> places: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> began: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> sums: array<atomic<i32>>;
@group(0) @binding(7) var<storage, read> rigids: array<Rigid>;
@group(0) @binding(8) var<storage, read_write> pushes: array<atomic<i32>>; // see `pushes` in bodies.wgsl

@group(0) @binding(9) var<storage, read> contacts: array<Contact>;
// for each point, 1 if it is near something that is not a rigid body, 2 if near one, 3 for both:
// the small steps read it first, and most points are done there
@group(0) @binding(10) var<storage, read_write> busy: array<u32>;

/**
 * The way out of the surface at a point, in one number: the octahedron of `packWay`, 12 bits each
 * way, which a float keeps to the last. meeting.wgsl reads it (`outwardOf`).
 */
fn packOutward(point: Point) -> f32 {
  var out = vec3f(0.0);
  for (var k = 0u; k < 4u; k++) {
    out += start[point.nodes[k]].xyz * point.outward[k];
  }
  let flat = out / max(abs(out.x) + abs(out.y) + abs(out.z), 1e-6);
  let folded = (1.0 - abs(flat.yx)) * select(vec2f(-1.0), vec2f(1.0), flat.xy >= vec2f(0.0));
  let e = round((select(flat.xy, folded, flat.z < 0.0) + 1.0) * 2047.5);
  return clamp(e.x, 0.0, 4095.0) + 4096.0 * clamp(e.y, 0.0, 4095.0);
}

@compute @workgroup_size(64)
fn place(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.points) {
    return;
  }
  let point = points[i];
  var now = vec3f(0.0);
  var next = vec3f(0.0);
  var light = 0.0;
  for (var k = 0u; k < 4u; k++) {
    let node = start[point.nodes[k]];
    now += node.xyz * point.weights[k];
    next += nodes[point.nodes[k]].xyz * point.weights[k];
    light += node.w * point.weights[k] * point.weights[k];
  }
  // where it is as the substep begins: the rigid bodies are already where they go in it
  places[i] = vec4f(now, light);
  began[i] = vec4f(next, packOutward(point));
}

@compute @workgroup_size(64)
fn tally(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.points) {
    return;
  }
  var many = 0;
  for (var k = 0u; k < RIGIDS; k++) {
    many += select(1, 0, rigids[i * RIGIDS + k].body == NOTHING);
  }
  var near = select(0u, 2u, many > 0);
  for (var k = 0u; k < PLACES; k++) {
    near |= select(1u, 0u, contacts[i * PLACES + k].at == NOTHING);
  }
  busy[i] = near;
  if (many > 0) {
    for (var k = 0u; k < 4u; k++) {
      atomicAdd(&sums[points[i].nodes[k] * 4u + 3u], many * shareOf(points[i].weights[k]));
    }
  }
}

const PUSH_UNITS = 100000.0; // as in bodies.wgsl

@compute @workgroup_size(64)
fn shove(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.points) {
    return;
  }
  for (var k = 0u; k < RIGIDS; k++) {
    let rigid = rigids[i * RIGIDS + k];
    if (rigid.body == NOTHING || rigid.light <= 0.0 || all(rigid.impulse == vec3f(0.0))) {
      continue;
    }
    let units = vec3i(round(rigid.impulse * -PUSH_UNITS));
    let twists = vec3i(round(cross(rigid.arm, rigid.impulse) * -PUSH_UNITS));
    let j = rigid.body * 8u;
    atomicAdd(&pushes[j], units.x);
    atomicAdd(&pushes[j + 1u], units.y);
    atomicAdd(&pushes[j + 2u], units.z);
    atomicAdd(&pushes[j + 3u], twists.x);
    atomicAdd(&pushes[j + 4u], twists.y);
    atomicAdd(&pushes[j + 5u], twists.z);
    // one more that touches it: a body that nothing touches is not moved, and the points that were
    // counted before the small steps are those that touched it already then
    atomicAdd(&pushes[j + 7u], 1);
  }
}
