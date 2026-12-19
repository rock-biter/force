// What a particle touches under it, asked once a substep (decision 128), in a world with a mesh.
// The levels, the rounds and finish all want to know where a sphere touches the mesh, and a
// ground with hills if there is one: asked each time, a particle on a mesh walked its tree five
// times a substep (chapter 185). Between those
// five a particle moves by a part of its radius, and the answer hardly changes. So this pass
// asks once, before the levels, a little farther than the particle reaches, and keeps each touch
// as a plane: the way out, and where along it the surface is. The others read the planes
// (kept.wgsl) and work out how deep they are in each from where they are by then.
//
// Four texels a particle, a plane each: the way out in xyz and the offset in w, as the walls
// are said. The way out is twice as long for a touch with a mesh, which may be of another
// material than the hills. A place with no plane has an offset far below everything.
//
// A plane says well where a surface is for a sphere that moves a little in front of it. Not for
// one whose center is behind a face: it will be moved a long way, and around a ridge the planes
// of its two faces would put it higher than the ridge does. A particle dropped on a ridge left
// it at twice the speed. So such a particle keeps no plane, and a first offset far above
// everything: the others then ask again each time, as they did before. They are few.
//
// KEPT_WIDE and the function `askRadius` are written before this code by who compiles it.

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> positions: array<vec4f>;
@group(0) @binding(2) var kept: texture_storage_2d<rgba32float, write>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.present) {
    return;
  }
  let p = positions[i].xyz;
  // farther than it reaches, by as much as the pushes of a substep may move it
  // and by 2 mm at least: the levels ask what is within 1 mm of a particle, however small it is
  let own = askRadius(i);
  let radius = max(own * (1.0 + KEPT_REACH), own + 0.002);
  // but the face beside a seam speaks only to a sphere that reaches it (touch.wgsl)
  realRadius = own;
  var touches = underTouches(p, radius);
  let at = vec2u((i % KEPT_WIDE) * 4u, i / KEPT_WIDE);
  // deeper in a touch than the sphere is wide: its center is behind that surface
  var behind = false;
  for (var k = 0u; k < touches.count; k++) {
    behind = behind || touches.list[k].overlap > radius;
  }
  if (behind) {
    textureStore(kept, at, vec4f(0.0, 0.0, 0.0, -KEPT_NONE));
    return;
  }
  for (var k = 0u; k < touches.count; k++) {
    let touch = touches.list[k];
    // the surface is where a sphere of this radius would only touch it
    let offset = dot(p, touch.normal) - radius + touch.overlap;
    let mesh = (touches.mesh & (1u << k)) != 0u;
    textureStore(kept, at + vec2u(k, 0u), vec4f(touch.normal * select(1.0, 2.0, mesh), offset));
  }
  // after the last plane, a place with none: what is after it is not read
  if (touches.count < 4u) {
    textureStore(kept, at + vec2u(touches.count, 0u), vec4f(0.0, 0.0, 0.0, KEPT_NONE));
  }
}
