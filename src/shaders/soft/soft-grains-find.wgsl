// What soft bodies each particle is near, asked once a substep: soft-find.wgsl, for the grains of
// sand, the ropes and the cloths. A particle is a ball of its own radius, and meets the surface
// the body is drawn with.

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> grains: array<vec4f>;
@group(0) @binding(2) var<storage, read> nodes: array<vec4f>;
@group(0) @binding(3) var<storage, read> cubes: array<Cube>;
@group(0) @binding(4) var<storage, read> softs: array<Soft>;
@group(0) @binding(5) var<storage, read> grid: array<u32>;
@group(0) @binding(6) var<storage, read_write> contacts: array<Contact>;
@group(0) @binding(7) var<storage, read_write> sums: array<atomic<i32>>;
@group(0) @binding(8) var fields: texture_3d<f32>;
@group(0) @binding(9) var smooth_: sampler;
struct Materials {
  pairs: array<vec4f, 1024>,
}
@group(0) @binding(10) var<uniform> materials: Materials;
@group(0) @binding(11) var<storage, read> properties: array<vec4f>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.grains) {
    return;
  }
  let p = grains[i].xyz;
  var radius = params.grain;
  var row = params.grainRow;
  if (radius <= 0.0) {
    radius = properties[i].x;
    let w = properties[i].w;
    row = min(u32(select(w, -w - 1.0, w < 0.0)), 31u);
  }
  let found = nearAt(p, radius, vec3f(0.0), NOTHING, vec3f(0.0));
  for (var k = 0; k < BODIES; k++) {
    var near: Near;
    near.body = found.body[k];
    if (near.body != FOUND_NONE) {
      near = tetAt(near.body, found.cube[k], p);
    }
    var contact = Contact(vec3f(0.0), NOTHING, 0u, 0.0, 0.0, 0.0);
    let side = softs[min(near.body, params.bodies - 1u)].side;
    if (near.body != FOUND_NONE && near.least > -1.0 - radius / side) {
      let deep = deepIn(near, radius, vec3f(0.0));
      if (deep.w > 0.0) {
        contact = Contact(
          near.weights.xyz,
          near.at,
          packWay(deep.xyz),
          deep.w,
          materials.pairs[row * 32u + u32(softs[near.body].row)].x,
          0.0,
        );
        let cube = near.at / 8u;
        let tet = TETS[oddOf(placeIn(cubes[cube].place)) * 5u + near.at % 8u];
        for (var c = 0u; c < 4u; c++) {
          atomicAdd(&sums[cubes[cube].corners[tet[c]] * 4u + 3u], shareOf(near.weights[c]));
        }
      }
    }
    contacts[i * u32(BODIES) + u32(k)] = contact;
  }
}
