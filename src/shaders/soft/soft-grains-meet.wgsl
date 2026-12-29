// The particles and the soft bodies push each other: soft-meet.wgsl, for a particle. It moves by
// its own part of the push, and the four nodes of the tetrahedron it was found in by theirs.

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> grains: array<vec4f>; // w: 1 / mass
@group(0) @binding(2) var<storage, read> began: array<vec4f>;
@group(0) @binding(3) var<storage, read> nodes: array<vec4f>;
@group(0) @binding(4) var<storage, read> start: array<vec4f>;
@group(0) @binding(5) var<storage, read> cubes: array<Cube>;
@group(0) @binding(6) var<storage, read> contacts: array<Contact>;
@group(0) @binding(7) var<storage, read_write> sums: array<atomic<i32>>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.grains) {
    return;
  }
  var p = grains[i];
  var touched = false;
  for (var k = 0u; k < 2u; k++) {
    let contact = contacts[i * 2u + k];
    if (contact.at == NOTHING) {
      continue;
    }
    let cube = contact.at / 8u;
    let tet = TETS[oddOf(placeIn(cubes[cube].place)) * 5u + contact.at % 8u];
    let weights = vec4f(contact.weights, 1.0 - contact.weights.x - contact.weights.y - contact.weights.z);
    var theirNodes: array<u32, 4>;
    var lights = vec4f(0.0);
    var q = vec3f(0.0);
    var was = vec3f(0.0);
    var theirs = 0.0;
    for (var c = 0u; c < 4u; c++) {
      theirNodes[c] = cubes[cube].corners[tet[c]];
      let node = nodes[theirNodes[c]];
      q += node.xyz * weights[c];
      was += start[theirNodes[c]].xyz * weights[c];
      lights[c] = node.w;
      theirs += lightFor(node.w, weights[c], atomicLoad(&sums[theirNodes[c] * 4u + 3u]));
    }
    let normal = unpackWay(contact.normal);
    let deep = contact.gap - dot(p.xyz - q, normal);
    let both = p.w + theirs;
    if (deep <= 0.0 || both <= 0.0) {
      continue;
    }
    var push = normal * (deep / both);
    let slide = (p.xyz - began[i].xyz) - (q - was);
    let across = slide - normal * dot(slide, normal);
    let far = length(across);
    if (far > 0.0 && contact.friction > 0.0) {
      push -= across * (min(contact.friction * deep, far) / (far * both));
    }
    p = vec4f(p.xyz + push * p.w, p.w);
    touched = true;
    for (var c = 0u; c < 4u; c++) {
      let units = vec3i(round(push * (-weights[c] * lights[c]) * UNITS));
      atomicAdd(&sums[theirNodes[c] * 4u], units.x);
      atomicAdd(&sums[theirNodes[c] * 4u + 1u], units.y);
      atomicAdd(&sums[theirNodes[c] * 4u + 2u], units.z);
    }
  }
  if (touched) {
    grains[i] = p;
  }
}
