// What each point of the surface of the soft bodies is near, asked once a substep: other soft
// bodies, another part of its own, a ground with hills, a mesh. Asked where everything is as the
// substep begins, with how far the two come to each other in it: asked where they would be at the
// end, two bodies that had just been pushed apart were not found near, and went into each other
// one step in two. Each is kept as a plane, and the
// passes after this one, soft-meet.wgsl, only read planes. Each node is told how much its contacts
// weigh on it: they then share its mass, so that many at once do not push it too far.

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> points: array<Point>;
@group(0) @binding(2) var<storage, read> nodes: array<vec4f>;  // where the substep begins
@group(0) @binding(3) var<storage, read> cubes: array<Cube>;
@group(0) @binding(4) var<storage, read> softs: array<Soft>;
@group(0) @binding(5) var<storage, read> grid: array<u32>;
@group(0) @binding(6) var<storage, read_write> contacts: array<Contact>;
@group(0) @binding(7) var<storage, read_write> sums: array<atomic<i32>>; // x, y, z, and the weights of its contacts
@group(0) @binding(8) var fields: texture_3d<f32>;
@group(0) @binding(9) var smooth_: sampler;
@group(0) @binding(11) var<storage, read> ahead: array<vec4f>; // where each would be at its end
struct Materials {
  pairs: array<vec4f, 1024>,
}
@group(0) @binding(10) var<uniform> materials: Materials;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.points) {
    return;
  }
  let point = points[i];
  let soft = softs[point.body];
  var p = vec3f(0.0);
  var goes = vec3f(0.0); // how far it goes in the substep
  var back = vec3f(0.0); // the way into its own body
  for (var k = 0u; k < 4u; k++) {
    p += nodes[point.nodes[k]].xyz * point.weights[k];
    goes += (ahead[point.nodes[k]].xyz - nodes[point.nodes[k]].xyz) * point.weights[k];
    back -= nodes[point.nodes[k]].xyz * point.outward[k];
  }
  back /= max(length(back), 1e-6);
  let radius = soft.skin;
  let margin = NEAR * soft.side; // the pushes may bring together what is this far apart
  let first = i * PLACES;
  var own = 0; // how many contacts this point has
  let found = nearAt(p, radius + margin, goes, point.body, point.rest);
  for (var k = 0; k < BODIES; k++) {
    var near: Near;
    near.body = found.body[k];
    if (near.body != FOUND_NONE) {
      near = tetAt(near.body, found.cube[k], p);
      // Its own body, a few cubes away: a fold, if another part of it is here. But a point that
      // goes fast looks far, and finds the cubes beside its own, which say of it only where it is.
      if (near.body == point.body && distance(restOf(near), point.rest) < 1.5 * soft.side) {
        near.body = FOUND_NONE;
      }
    }
    var contact = Contact(vec3f(0.0), NOTHING, 0u, 0.0, 0.0, 0.0);
    // so far out of the tetrahedron that the line it is prolonged by says nothing
    if (near.body != FOUND_NONE && near.least > -1.0) {
      let deep = deepIn(near, radius, back);
      let cube = near.at / 8u;
      let tet = TETS[oddOf(placeIn(cubes[cube].place)) * 5u + near.at % 8u];
      var apart = goes; // how far it goes seen from the other body
      for (var c = 0u; c < 4u; c++) {
        let node = cubes[cube].corners[tet[c]];
        apart -= (ahead[node].xyz - nodes[node].xyz) * near.weights[c];
      }
      let coming = max(-dot(apart, deep.xyz), 0.0);
      if (deep.w + coming > -margin) {
        contact = Contact(
          near.weights.xyz,
          near.at,
          packWay(deep.xyz),
          min(deep.w, 0.5 * soft.side),
          materials.pairs[u32(soft.row) * 32u + u32(softs[near.body].row)].x,
          0.0,
        );
        if (deep.w + coming > -0.02 * soft.side) {
          own++;
          for (var c = 0u; c < 4u; c++) {
            atomicAdd(&sums[cubes[cube].corners[tet[c]] * 4u + 3u], shareOf(near.weights[c]));
          }
        }
      }
    }
    contacts[first + u32(k)] = contact;
  }
  if (STILLS > 0u) {
    // what does not move: the floor and the walls, a ground with hills, a mesh
    var kept = 0u;
    for (var k = 0u; k < params.planeCount && kept < STILLS; k++) {
      let plane = params.planes[k];
      let deep = radius - (dot(p, plane.xyz) - plane.w) + max(-dot(goes, plane.xyz), 0.0);
      if (deep > -margin) {
        let mu = materials.pairs[u32(soft.row) * 32u + ((params.wallRows >> (5u * k)) & 31u)].x;
        contacts[first + 2u + kept] = still(plane.xyz, plane.w + radius, mu);
        kept++;
        own += select(0, 1, deep > -0.02 * soft.side);
      }
    }
    if (UNDER) {
      // a ground with hills and a mesh: asked farther than the point reaches, so that a point that
      // went through a face in this substep is put back
      let ask = radius + 0.5 * soft.side;
      if (!underClear(p, ask)) {
        realRadius = radius;
        let touches = underTouches(p, ask);
        for (var k = 0u; k < touches.count && kept < STILLS; k++) {
          let touch = touches.list[k];
          let deep = touch.overlap - (ask - radius);
          let coming = max(-dot(goes, touch.normal), 0.0);
          if (deep + coming > -margin) {
            let mu = materials.pairs[u32(soft.row) * 32u + underRow(touches, k)].x;
            contacts[first + 2u + kept] = still(touch.normal, deep + dot(p, touch.normal), mu);
            kept++;
            own += select(0, 1, deep + coming > -0.02 * soft.side);
          }
        }
      }
    }
    for (; kept < STILLS; kept++) {
      contacts[first + 2u + kept].at = NOTHING;
    }
  }
  if (own > 0) {
    for (var k = 0u; k < 4u; k++) {
      atomicAdd(&sums[point.nodes[k] * 4u + 3u], own * shareOf(point.weights[k]));
    }
  }
}

/** A contact with a plane that stays: `far` is how far along its normal a point just touches it. */
fn still(normal: vec3f, far: f32, friction: f32) -> Contact {
  return Contact(vec3f(0.0), STILL, packWay(normal), far, friction, 0.0);
}
