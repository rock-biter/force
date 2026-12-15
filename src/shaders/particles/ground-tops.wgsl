// For each point of the grid of a ground with hills, the highest of the points two rows and two
// columns around it, written in a second texture (decision 108): what ground.wgsl reads to tell
// a particle that it is above everything near it. Run once each time the heights are given.
//
// A compute shader writes a texture through a storage texture: `textureStore`, one texel at a
// place, as `textureLoad` reads one. A launch is over squares of 8 × 8 texels.

@group(0) @binding(0) var heights: texture_2d<f32>;
@group(0) @binding(1) var tops: texture_storage_2d<r32float, write>;

const REACH = 2; // points each way: as far as the squares a particle is tried against go

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(heights));
  let at = vec2i(id.xy);
  if (at.x >= size.x || at.y >= size.y) {
    return;
  }
  var top = -1e30;
  for (var y = -REACH; y <= REACH; y++) {
    for (var x = -REACH; x <= REACH; x++) {
      top = max(top, textureLoad(heights, clamp(at + vec2i(x, y), vec2i(0), size - 1), 0).r);
    }
  }
  textureStore(tops, at, vec4f(top, 0.0, 0.0, 0.0));
}
