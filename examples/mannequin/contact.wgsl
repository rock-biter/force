// The solver moves the two volumes. Their common skin also follows the rigid
// chest near the root, so those triangles need a separate contact test.
struct Binding {
  local: vec4f, // rigid position in body coordinates, and softness
  nodes: vec4u,
  weights: vec4f,
  vertex: u32,
}
struct Frame {
  across: vec3f, // left in body coordinates
  row: u32,
  split: u32, // first point on the right
}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> bindings: array<Binding>;
@group(0) @binding(2) var<storage, read> bodies: array<vec4f>;
@group(0) @binding(3) var<storage, read> nodes: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> points: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> shift: array<f32>;

// Evaluate the same blend as overFlesh, in the moving frame of the chest.
@compute @workgroup_size(64)
fn place(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&bindings)) { return; }
  let b = bindings[i];
  var p = vec3f(0);
  for (var k = 0u; k < 4u; k++) {
    p += nodes[4u * b.nodes[k]].xyz * b.weights[k];
  }
  p -= bodies[frame.row].xyz;
  let q = bodies[frame.row + 1u];
  p += 2.0 * cross(q.xyz, cross(q.xyz, p) - q.w * p);
  points[i] = vec4f(mix(b.local.xyz, p, b.local.w), b.local.w);
}

// Compare nearby patches across the fold. Each point takes its share of
// the overlap according to its mobility. Both can move past the sternum.
// The allowance falls off quadratically with distance along the patch:
// it covers the spaces between samples of the 6 mm skin mesh.
@compute @workgroup_size(64)
fn separate(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let count = arrayLength(&points);
  if (i >= count) { return; }
  let left = i < frame.split;
  let first = select(0u, frame.split, left);
  let end = select(frame.split, count, left);
  let side = select(-1.0, 1.0, left);
  let p = points[i];
  var push = 0.0;
  for (var j = first; j < end; j++) {
    let other = points[j];
    let d = p.xyz - other.xyz;
    let x = dot(d, frame.across);
    let tangent = max(dot(d, d) - x*x, 0.0);
    let overlap = 0.0015 - side*x - 30.0*tangent;
    push = max(push, overlap * p.w / (p.w + other.w));
  }
  shift[bindings[i].vertex] = side * push;
}
