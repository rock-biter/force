// The heights of a ground with hills written by a shader (decision 109): for each point of the
// grid, a function of who uses the engine says how high it is, and the answer is written in the
// texture of the heights. Run before the steps of a frame, with no number passing by the CPU.
//
// The function is added after this text. It is given where the point is, x and z in meters; the
// height the point has from the numbers given with `new Ground` or `ground.update`, in a second
// texture; and the seconds of simulated time. It can read eight numbers of its own with
// `value(k)`.
//
//   fn height(place: vec2f, base: f32, time: f32) -> f32

struct GroundFrame {
  origin: vec2f, // x and z of the first height, in meters
  cell: vec2f,   // meters between two heights, along x and along z
  time: f32,     // seconds of simulated time
  values: array<vec4f, 2>, // eight numbers of who wrote the function: see `value`
}
@group(0) @binding(0) var<uniform> groundFrame: GroundFrame;
@group(0) @binding(1) var groundBase: texture_2d<f32>;
@group(0) @binding(2) var groundWritten: texture_storage_2d<r32float, write>;

/** The number k, from 0 to 7, of the eight that `ground.values` holds. */
fn value(k: u32) -> f32 {
  return groundFrame.values[k / 4u][k % 4u];
}

@compute @workgroup_size(8, 8)
fn groundMain(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(groundBase);
  if (id.x >= size.x || id.y >= size.y) {
    return;
  }
  let at = vec2i(id.xy);
  let place = groundFrame.origin + vec2f(id.xy) * groundFrame.cell;
  let high = height(place, textureLoad(groundBase, at, 0).r, groundFrame.time);
  textureStore(groundWritten, at, vec4f(high, 0.0, 0.0, 0.0));
}
