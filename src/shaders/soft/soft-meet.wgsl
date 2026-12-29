// The points of the soft bodies are pushed out of what they were found near: walls, a ground, a
// mesh, other soft bodies, themselves, and rigid bodies. A push on a point is shared by the four nodes that carry
// it, each by its weight; what pushes it, if it is a soft body too, is pushed back as much, by
// the four nodes of the tetrahedron the point is in. Friction as between two particles (decision
// 020): what a point slid in this substep, taken back up to µ × the push.
//
// Every thread works on the nodes as they were when the pass began, so a node is pushed by many
// at once. Each contact takes a node for lighter than it is, by how much all its contacts weigh on
// it: as if it had a part of its mass (mass splitting, Tonge and others 2012). Where a whole patch
// of a body is as deep everywhere, one pass brings it out, neither short nor too far; and what one
// body gets the other loses.

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> points: array<Point>;
@group(0) @binding(2) var<storage, read> nodes: array<vec4f>;
@group(0) @binding(3) var<storage, read> start: array<vec4f>;
@group(0) @binding(4) var<storage, read> cubes: array<Cube>;
@group(0) @binding(6) var<storage, read> contacts: array<Contact>;
@group(0) @binding(7) var<storage, read_write> sums: array<atomic<i32>>;
// A rigid body moves on by its speed once, before the small steps: while they run it is taken to
// go there evenly, and to give way to the push of each point by the point's own share of it.
@group(0) @binding(8) var<storage, read_write> rigids: array<Rigid>;
@group(0) @binding(5) var<storage, read> busy: array<u32>; // 0 for a point that is near nothing
@group(0) @binding(9) var<uniform> left: vec4f; // x: how much of the substep is left after this step

fn addTo(node: u32, shift: vec3f) {
  let units = vec3i(round(shift * UNITS));
  atomicAdd(&sums[node * 4u], units.x);
  atomicAdd(&sums[node * 4u + 1u], units.y);
  atomicAdd(&sums[node * 4u + 2u], units.z);
}

/** The four nodes of the tetrahedron a contact was found in. */
fn nodesOf(at: u32) -> array<u32, 4> {
  let cube = at / 8u;
  let tet = TETS[oddOf(placeIn(cubes[cube].place)) * 5u + at % 8u];
  return array<u32, 4>(
    cubes[cube].corners[tet.x], cubes[cube].corners[tet.y],
    cubes[cube].corners[tet.z], cubes[cube].corners[tet.w],
  );
}
fn weightsOf(contact: Contact) -> vec4f {
  return vec4f(contact.weights, 1.0 - contact.weights.x - contact.weights.y - contact.weights.z);
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.points) {
    return;
  }
  if (busy[i] == 0u) {
    return;
  }
  let point = points[i];
  var p = vec3f(0.0);
  var began = vec3f(0.0);
  var light = 0.0; // how easily the point is moved
  var lights: vec4f;
  for (var k = 0u; k < 4u; k++) {
    let node = nodes[point.nodes[k]];
    let w = point.weights[k];
    p += node.xyz * w;
    began += start[point.nodes[k]].xyz * w;
    lights[k] = node.w;
    light += lightFor(node.w, w, atomicLoad(&sums[point.nodes[k] * 4u + 3u]));
  }
  var pushed = vec3f(0.0); // all the pushes on this point
  for (var k = 0u; k < PLACES && (busy[i] & 1u) != 0u; k++) {
    let contact = contacts[i * PLACES + k];
    if (contact.at == NOTHING) {
      continue;
    }
    let normal = unpackWay(contact.normal);
    var deep = contact.gap - dot(p, normal);
    var slide = p - began;
    var theirs = 0.0;
    var theirNodes: array<u32, 4>;
    var weights = vec4f(0.0);
    var theirLights = vec4f(0.0);
    if (contact.at != STILL) {
      theirNodes = nodesOf(contact.at);
      weights = weightsOf(contact);
      var q = vec3f(0.0);
      var was = vec3f(0.0);
      for (var c = 0u; c < 4u; c++) {
        let node = nodes[theirNodes[c]];
        q += node.xyz * weights[c];
        was += start[theirNodes[c]].xyz * weights[c];
        theirLights[c] = node.w;
        theirs += lightFor(node.w, weights[c], atomicLoad(&sums[theirNodes[c] * 4u + 3u]));
      }
      // where the point was found, that place of the other body was right at it
      deep = contact.gap - dot(p - q, normal);
      slide -= q - was;
    }
    let both = light + theirs;
    if (deep <= 0.0 || both <= 0.0) {
      continue;
    }
    let pressed = deep / both;
    var push = normal * pressed;
    let across = slide - normal * dot(slide, normal);
    let far = length(across);
    if (far > 0.0 && contact.friction > 0.0) {
      push -= across * (min(contact.friction * pressed, far / both) / far);
    }
    p += push * light;
    pushed += push;
    if (contact.at != STILL) {
      for (var c = 0u; c < 4u; c++) {
        addTo(theirNodes[c], push * (-weights[c] * theirLights[c]));
      }
    }
  }
  for (var k = 0u; k < RIGIDS && (busy[i] & 2u) != 0u; k++) {
    let rigid = rigids[i * RIGIDS + k];
    if (rigid.body == NOTHING) {
      continue;
    }
    let normal = rigid.normal;
    // where the face is now: on its way, and pushed back by what this point pushed it already
    var deep = rigid.gap - dot(p, normal) - left.x * dot(rigid.carried, normal)
      - dot(rigid.impulse, normal) * rigid.light;
    // a body that comes fast goes in for a few steps, and does not carry the points it meets
    // through the rest of their own body
    deep = min(deep, rigid.most / params.steps);
    let both = light + rigid.light * params.steps;
    if (deep <= 0.0 || both <= 0.0) {
      continue;
    }
    let pressed = deep / both;
    var push = normal * pressed;
    let slide = p - began - rigid.carried / params.steps;
    let across = slide - normal * dot(slide, normal);
    let far = length(across);
    if (far > 0.0 && rigid.friction > 0.0) {
      push -= across * (min(rigid.friction * pressed, far / both) / far);
    }
    rigids[i * RIGIDS + k].impulse = rigid.impulse + push * params.steps;
    p += push * light;
    pushed += push;
  }
  if (dot(pushed, pushed) > 0.0) {
    for (var k = 0u; k < 4u; k++) {
      addTo(point.nodes[k], pushed * (point.weights[k] * lights[k]));
    }
  }
}
