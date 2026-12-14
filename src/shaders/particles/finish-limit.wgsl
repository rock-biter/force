// Step 5, with a speed limit: as contact-cost/finish.wgsl, the velocity is how far each particle
// moved in this substep and its new position is where the rounds left it. Then the speed is cut to
// `speedLimit`, in m/s, as NVIDIA FleX's maxSpeed does. The page sets it to one radius per substep,
// so that no particle is predicted to move more than its radius in the next one, the cause of the
// splashes of chapter 032 (chapter 033). 0 is no limit. Only the speed is cut, not the position.
//
// Before the limit, the drag (chapter 065): a brake on every particle, against its speed, like air.
// `drag` is in 1 / seconds: with 1, a particle left alone loses about two thirds of its speed in a
// second. It is what makes a rope stop swinging: a spring's own damping only brakes changes of
// its length. 0 is none.
//
// Last, rest (decision 064). The rounds never put a particle of a pile back exactly where it was:
// what is left over, a little at each substep and each time another way, makes it wander, and a
// pile never comes to rest. So a particle that in this substep moved less than `still` × g × h²
// stays where it was, with no speed, as Macklin and others freeze theirs (2014, 4.5). g × h² is
// how far gravity alone moves a particle from rest in a substep: one that moved less is held by
// something. `still` is a part of it, 0 for none; the page sets it from the friction.

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> velocities: array<vec4f>;
@group(0) @binding(3) var<storage, read> predicted: array<vec4f>;
struct Finish {
  speedLimit: f32, // m/s, 0 for none
  drag: f32,       // 1 / s, 0 for none
  still: f32,      // the part of g × h² under which a particle stays where it was, 0 for none
  // The same for a particle of a cloth or a rope, when more than 0: a trial. A net under crates
  // at rest kept moving as in a wind, its springs never quite agreeing, and stopped with 0.6.
  stillBody: f32,
  // The same for each material (decision 101), from its own friction: material m is
  // stills[m / 4][m % 4]. Read in the place of `still` when `byMaterial` is 1, where particles
  // have a material each.
  stills: array<vec4f, 8>,
  byMaterial: u32,
}
// What each particle is: z its body, 0 for a loose one; w its material, or −material − 1 for
// one that is not in the world. Read only with `stillBody` or `byMaterial`.
@group(0) @binding(5) var<storage, read> properties: array<vec4f>;
@group(0) @binding(4) var<uniform> finish: Finish;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.present) {
    return;
  }
  let x = positions[i];
  if (x.w == 0.0) {
    return;
  }
  let p = predicted[i];
  var part = finish.still;
  if (finish.byMaterial == 1u) {
    let w = properties[i].w;
    let material = min(u32(select(w, -w - 1.0, w < 0.0)), 31u);
    part = finish.stills[material / 4u][material % 4u];
  }
  if (finish.stillBody > 0.0) {
    if (properties[i].z != 0.0) {
      part = finish.stillBody;
    }
  }
  let least = part * length(gravityAt(x.xyz)) * params.step * params.step;
  if (distance(p.xyz, x.xyz) < least) {
    velocities[i] = vec4f(0.0);
    return;
  }
  var v = (p.xyz - x.xyz) / params.step;
  // the brake for the length of a substep, in the form that cannot turn a speed around
  v /= 1.0 + finish.drag * params.step;
  let speed = length(v);
  if (finish.speedLimit > 0.0 && speed > finish.speedLimit) {
    v *= finish.speedLimit / speed;
  }
  velocities[i] = vec4f(v, 0.0);
  // its own mass again: a tether may have marked it as one that never moves (tethers.wgsl)
  positions[i] = vec4f(p.xyz, x.w);
}
