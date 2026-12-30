// The firmness of a soft body: a pull toward where the whole body would have each node, if it had
// only moved and turned. One thread for each body finds how it moved and turned, from all its
// nodes; then each node goes a part of the way. It reaches from one end of the body to the other
// in one pass, where the material hands a push on from cube to cube.
//
// The nodes that are held (`pin`) have no mass to weigh them by. Together they count HELD times the
// rest of the body: what is held says where the whole body is, and what is free follows it.

struct Whole {
  turn: vec4f,
  center: vec4f, // where the center of its mass is; w: 1 for a body with a firmness
  middle: vec4f, // and where it is in the body at rest
  push: vec4f,   // what the pass pulls the free nodes by, in kg × m
  twist: vec4f,  // and the same × its arm from the center: what holds the body gets both back
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> softs: array<Soft>;
@group(0) @binding(2) var<storage, read> rests: array<vec4f>; // w: its body
@group(0) @binding(3) var<storage, read_write> nodes: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> wholes: array<Whole>;

const HELD = 100.0;

@compute @workgroup_size(16)
fn find(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= params.bodies) {
    return;
  }
  let soft = softs[id.x];
  if (soft.firm <= 0.0) {
    wholes[id.x].push = vec4f(0.0);
    wholes[id.x].twist = vec4f(0.0);
    return;
  }
  let base = nodes[soft.first].xyz;
  let rest0 = rests[soft.first].xyz;
  var mass = 0.0;
  var now = vec3f(0.0);
  var was = vec3f(0.0);
  var held = 0.0;
  for (var k = soft.first; k < soft.first + soft.count; k++) {
    let free = nodes[k].w > 0.0 && !carriedNode(rests[k].w);
    mass += select(0.0, 1.0 / nodes[k].w, free);
    held += select(1.0, 0.0, free);
  }
  let heavy = HELD * mass / max(held, 1.0); // a node that is held
  mass += heavy * held;
  for (var k = soft.first; k < soft.first + soft.count; k++) {
    let m = select(heavy, 1.0 / nodes[k].w, nodes[k].w > 0.0 && !carriedNode(rests[k].w));
    now += (nodes[k].xyz - base) * m;
    was += (rests[k].xyz - rest0) * m;
  }
  now /= max(mass, 1e-20);
  was /= max(mass, 1e-20);
  var a0 = vec3f(0.0);
  var a1 = vec3f(0.0);
  var a2 = vec3f(0.0);
  for (var k = soft.first; k < soft.first + soft.count; k++) {
    let m = select(heavy, 1.0 / nodes[k].w, nodes[k].w > 0.0 && !carriedNode(rests[k].w));
    let p = (nodes[k].xyz - base - now) * m;
    let r = rests[k].xyz - rest0 - was;
    a0 += p * r.x;
    a1 += p * r.y;
    a2 += p * r.z;
  }
  var q = wholes[id.x].turn;
  if (!(dot(q, q) > 0.5)) {
    q = vec4f(0.0, 0.0, 0.0, 1.0);
  }
  q = nearestTurn(q, a0, a1, a2);
  // Summed here, from the center and not from the origin of the world, where what is left of so
  // many moves that nearly cancel would be the last places of the numbers.
  var push = vec3f(0.0);
  var twist = vec3f(0.0);
  if (soft.held != 0u) {
    for (var k = soft.first; k < soft.first + soft.count; k++) {
      if (nodes[k].w > 0.0 && !carriedNode(rests[k].w)) {
        let arm = nodes[k].xyz - base - now;
        let pull = (turnBy(q, rests[k].xyz - rest0 - was) - arm) * (soft.firm / nodes[k].w);
        push += pull;
        twist += cross(arm, pull);
      }
    }
  }
  wholes[id.x] = Whole(
    q, vec4f(base + now, 1.0), vec4f(rest0 + was, 0.0), vec4f(push, 0.0), vec4f(twist, 0.0),
  );
}

@compute @workgroup_size(64)
fn pull(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.nodes) {
    return;
  }
  let body = u32(rests[i].w);
  let firm = softs[body].firm;
  // a node a rigid body holds stays on it: soft-carry.wgsl gives that body what is due
  if (firm <= 0.0 || nodes[i].w == 0.0 || carriedNode(rests[i].w)) {
    return;
  }
  let whole = wholes[body];
  let goal = whole.center.xyz + turnBy(whole.turn, rests[i].xyz - whole.middle.xyz);
  nodes[i] = vec4f(nodes[i].xyz + (goal - nodes[i].xyz) * firm, nodes[i].w);
}
