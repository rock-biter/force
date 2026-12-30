// The rigid bodies look for the soft ones too. The points of a soft body are most of a cube apart,
// and between them a small ball sank by a third of itself, and the corner of a crate went in: so
// the corners of a box, the center of a small ball, three places along a capsule and the corners
// of a hull ask how deep they are in the soft bodies, as the particles do (soft-near.wgsl).
//
// `find`: what each of them is in, asked once a substep, and how many ask for each body. `weigh`:
// how light the body is there, as one of so many copies. `push`: the small steps, as
// soft-meet.wgsl. `shove`: what the bodies were pushed by, at the end of them.

struct Probe {
  normal: vec3f,   // the way out of the soft body
  gap: f32,        // how deep the probe was where it was found
  place: vec3f,    // where it is at the end of the substep, if nothing pushes it
  light: f32,      // how easily the body is moved there, as one of so many copies of it
  carried: vec3f,  // how far it goes in the substep
  friction: f32,
  impulse: vec3f,  // what the body was pushed by so far, in kg × m
  most: f32,       // how deep it is taken to be in a small step, at most
  weights: vec3f,
  at: u32,         // cube × 8 + tetrahedron, or NOTHING
}
const PROBES = 8u; // for each body
// `momentsOf`, how hard a body is to turn, is taken from meeting.wgsl by soft-pipelines.ts.

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> bodies: array<Body>;
@group(0) @binding(2) var<storage, read> nodes: array<vec4f>;
@group(0) @binding(3) var<storage, read> cubes: array<Cube>;
@group(0) @binding(4) var<storage, read> softs: array<Soft>;
@group(0) @binding(5) var<storage, read> grid: array<u32>;
@group(0) @binding(6) var<storage, read_write> probes: array<Probe>;
@group(0) @binding(7) var<storage, read_write> sums: array<atomic<i32>>;
@group(0) @binding(8) var fields: texture_3d<f32>;
@group(0) @binding(9) var smooth_: sampler;
struct Materials {
  pairs: array<vec4f, 1024>,
}
@group(0) @binding(10) var<uniform> materials: Materials;
@group(0) @binding(11) var<storage, read_write> pushes: array<atomic<i32>>; // see bodies.wgsl
@group(0) @binding(12) var<storage, read> start: array<vec4f>;
@group(0) @binding(13) var<uniform> left: vec4f; // x: how much of the substep is left after this step

const BOX = 0.0;
const BALL = 1.0;
const CAPSULE = 2.0;
const HULL = 3.0;
const HULL_WIDE = 256u; // texels across the texture of the hulls, as in bodies.wgsl
const HULL_HEAD = 4u;
@group(1) @binding(0) var hulls: texture_2d<f32>;
fn hullTexel(k: u32) -> vec4f {
  return textureLoad(hulls, vec2u(k % HULL_WIDE, k / HULL_WIDE), 0);
}

fn rotateBy(q: vec4f, v: vec3f) -> vec3f {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

/** Probe k of a body, as the body sees it; w: its radius, below 0 for none. */
fn probeOf(body: Body, k: u32) -> vec4f {
  if (body.shape == BOX) {
    return vec4f(select(-body.half, body.half, vec3<bool>((k & 1u) != 0u, (k & 2u) != 0u, (k & 4u) != 0u)), 0.0);
  }
  if (body.shape == BALL && k == 0u) {
    return vec4f(0.0, 0.0, 0.0, body.half.x);
  }
  if (body.shape == CAPSULE && k < 3u) {
    return vec4f(0.0, (f32(k) - 1.0) * (body.half.y - body.half.x), 0.0, body.half.x);
  }
  if (HULLS && body.shape >= HULL) {
    // its corners, or eight of them spread over the list
    let first = u32(body.shape - HULL);
    let many = u32(hullTexel(first).x);
    if (k < many) {
      return vec4f(hullTexel(first + HULL_HEAD + (k * max(many, PROBES)) / PROBES).xyz, 0.0);
    }
  }
  return vec4f(0.0, 0.0, 0.0, -1.0);
}

@compute @workgroup_size(64)
fn find(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let j = i / PROBES;
  if (i >= arrayLength(&probes) || j >= arrayLength(&bodies)) {
    return;
  }
  probes[i].at = NOTHING;
  let body = bodies[j];
  let local = probeOf(body, i % PROBES);
  if (local.w < 0.0) {
    return;
  }
  let arm = rotateBy(body.turn, local.xyz);
  let p = body.position + arm;
  // a ball reaches farther than the cubes are filed around themselves: it reads every cell its box
  // is in, two along each side at most, since it is no larger than a cube
  var found: Found;
  for (var k = 0; k < BODIES; k++) {
    found.body[k] = FOUND_NONE;
    found.out[k] = 1e9;
  }
  let first = vec3i(floor((p - local.w) / params.width));
  let last = min(vec3i(floor((p + local.w) / params.width)), first + 1);
  for (var z = first.z; z <= last.z; z++) {
    for (var y = first.y; y <= last.y; y++) {
      for (var x = first.x; x <= last.x; x++) {
        lookIn(&found, slotIn(vec3i(x, y, z), params.slots), p, local.w, NOTHING, vec3f(0.0));
      }
    }
  }
  // of two soft bodies, the one it is deeper in
  var best = -1e9;
  for (var k = 0; k < BODIES; k++) {
    if (found.body[k] == FOUND_NONE) {
      continue;
    }
    let near = tetAt(found.body[k], found.cube[k], p);
    // a large ball is held by the points of the surface: from its center, farther than a cube
    // away, the nearest tetrahedron says little of what is under it
    let side = softs[found.body[k]].side;
    // nor what this body holds: that is in it, or beside it, by intent
    if (near.body == FOUND_NONE || local.w > side || near.least < -1.5
      || (cubes[near.at / 8u].outer >> 1u) == j + 1u) {
      continue;
    }
    let deep = deepIn(near, local.w, vec3f(0.0));
    if (deep.w <= -NEAR * side || deep.w <= best) {
      continue;
    }
    best = deep.w;
    let friction = materials.pairs[min(u32(body.row), 31u) * 32u + u32(softs[near.body].row)].x;
    let carried = (body.velocity + cross(body.spin, arm)) * params.whole;
    probes[i] = Probe(
      deep.xyz, deep.w, p, 0.0, carried, friction, vec3f(0.0), 0.5 * side / params.steps,
      near.weights.xyz, near.at,
    );
  }
  if (probes[i].at == NOTHING) {
    return;
  }
  let cube = probes[i].at / 8u;
  let tet = TETS[oddOf(placeIn(cubes[cube].place)) * 5u + probes[i].at % 8u];
  let weights = vec4f(probes[i].weights, 1.0 - dot(probes[i].weights, vec3f(1.0)));
  for (var c = 0u; c < 4u; c++) {
    atomicAdd(&sums[cubes[cube].corners[tet[c]] * 4u + 3u], shareOf(weights[c]));
  }
  atomicAdd(&pushes[j * 8u + 7u], 1);
  // a body asleep wakes if what it lies on moves: as in meeting.wgsl, more than 10 cm/s is not at
  // rest, more than 50 cm/s is moving for real
  let goes = cubes[cube].low.w / params.whole;
  if (goes > 0.1) {
    atomicMax(&pushes[j * 8u + 6u], select(1, 2, goes > 0.5));
  }
}

@compute @workgroup_size(64)
fn weigh(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&probes) || probes[i].at == NOTHING) {
    return;
  }
  let body = bodies[i / PROBES];
  // As light asleep as awake, and only not moved by what it is given. Taken for a thing that cannot
  // move the moment it fell asleep, a crate on a jelly came all the way out of it: that left it with
  // nothing under it, and it woke, fell a millimeter and jumped, at every sleep.
  if (body.mass <= 0.0) {
    return;
  }
  let lever = cross(probes[i].place - body.position, probes[i].normal);
  let back = vec4f(-body.turn.xyz, body.turn.w);
  let turned = rotateBy(body.turn, rotateBy(back, lever) / momentsOf(body));
  let copies = f32(max(atomicLoad(&pushes[(i / PROBES) * 8u + 7u]), 1));
  probes[i].light = copies * (1.0 / body.mass + dot(lever, turned));
}

@compute @workgroup_size(64)
fn push(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&probes) || probes[i].at == NOTHING) {
    return;
  }
  let probe = probes[i];
  let cube = probe.at / 8u;
  let tet = TETS[oddOf(placeIn(cubes[cube].place)) * 5u + probe.at % 8u];
  let weights = vec4f(probe.weights, 1.0 - probe.weights.x - probe.weights.y - probe.weights.z);
  var q = vec3f(0.0);
  var was = vec3f(0.0);
  var theirs = 0.0;
  for (var c = 0u; c < 4u; c++) {
    let node = cubes[cube].corners[tet[c]];
    q += nodes[node].xyz * weights[c];
    was += start[node].xyz * weights[c];
    theirs += lightFor(nodes[node].w, weights[c], atomicLoad(&sums[node * 4u + 3u]));
  }
  let p = probe.place - probe.carried * left.x
    + probe.normal * (dot(probe.impulse, probe.normal) * probe.light);
  let deep = min(probe.gap - dot(p - q, probe.normal), probe.most);
  let both = theirs + probe.light * params.steps;
  if (deep <= 0.0 || both <= 0.0) {
    return;
  }
  let pressed = deep / both;
  var given = probe.normal * pressed;
  let slide = probe.carried / params.steps - (q - was);
  let across = slide - probe.normal * dot(slide, probe.normal);
  let far = length(across);
  if (far > 0.0 && probe.friction > 0.0) {
    given -= across * (min(probe.friction * pressed, far / both) / far);
  }
  probes[i].impulse = probe.impulse + given * params.steps;
  for (var c = 0u; c < 4u; c++) {
    let node = cubes[cube].corners[tet[c]];
    let units = vec3i(round(given * (-weights[c] * nodes[node].w) * UNITS));
    atomicAdd(&sums[node * 4u], units.x);
    atomicAdd(&sums[node * 4u + 1u], units.y);
    atomicAdd(&sums[node * 4u + 2u], units.z);
  }
}

const PUSH_UNITS = 100000.0; // as in bodies.wgsl

@compute @workgroup_size(64)
fn shove(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&probes) || probes[i].at == NOTHING || probes[i].light <= 0.0) {
    return;
  }
  let j = (i / PROBES) * 8u;
  let units = vec3i(round(probes[i].impulse * PUSH_UNITS));
  let arm = probes[i].place - bodies[i / PROBES].position;
  let twists = vec3i(round(cross(arm, probes[i].impulse) * PUSH_UNITS));
  atomicAdd(&pushes[j], units.x);
  atomicAdd(&pushes[j + 1u], units.y);
  atomicAdd(&pushes[j + 2u], units.z);
  atomicAdd(&pushes[j + 3u], twists.x);
  atomicAdd(&pushes[j + 4u], twists.y);
  atomicAdd(&pushes[j + 5u], twists.z);
  atomicAdd(&pushes[j + 7u], 1); // as in soft-place.wgsl
}
