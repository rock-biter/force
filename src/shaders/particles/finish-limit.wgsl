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
//
// A ground with hills (decisions 104 to 106) is met in the rounds, as the walls are. Here it is
// one more wall to bounce off, and what was under it and was pushed back up loses the speed
// that push would read as.
//
// And the bounce off the floor and the walls (decision 103). The rounds leave a particle that hit
// a wall lying on it: nothing bounces. So a particle that in this substep would have gone into a
// wall, and was coming at it faster than a threshold, leaves with the speed it came with, turned
// around and times e, the bounce of its material and the wall's; and across the wall it loses to
// friction at most µ times what the wall gave it. As for rigid bodies (decisions 095 and 099):
// the threshold is twice the speed gravity adds in a substep, and the bounce counts only if the
// speed it gives is over it too, so that nothing at rest hops.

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
  // The row of the material all the particles are of; below 0, each has its own, and a radius
  // of its own, in its properties.
  material: i32,
  wallRows: u32, // the row of the material of each wall, 5 bits each
  bounce: f32,   // the largest bounce of any two materials: 0, and nothing bounces
}
// What each particle is: z its body, 0 for a loose one; w its material, or −material − 1 for
// one that is not in the world. Read only with `stillBody` or `byMaterial`.
@group(0) @binding(5) var<storage, read> properties: array<vec4f>;
@group(0) @binding(4) var<uniform> finish: Finish;
// The floor and the walls: a normal and how far the plane is along it, `params.planeCount` of them.
@group(0) @binding(6) var<uniform> planes: array<vec4f, 6>;
// The table of pairs of materials, as in bodies.wgsl: x is µ between the two, y their bounce.
struct Materials {
  pairs: array<vec4f, 1024>, // MATERIALS × MATERIALS
}
@group(0) @binding(7) var<uniform> materials: Materials;
const MATERIALS = 32u;

/**
 * The speed a particle leaves the walls with: `came`, the speed it had when the substep began
 * with what gravity adds in one, where it bounces off none, and `left`, what the rounds left it,
 * where it bounces off none.
 */
fn bounced(i: u32, x: vec3f, came: vec3f, left: vec3f) -> vec3f {
  var material = u32(max(finish.material, 0));
  var radius = params.radius;
  if (finish.material < 0) {
    let own = properties[i];
    radius = own.x;
    material = min(u32(select(own.w, -own.w - 1.0, own.w < 0.0)), MATERIALS - 1u);
  }
  let pull = gravityAt(x);
  let threshold = 2.0 * params.step * length(pull);
  var v = came;
  var any = false;
  // A ground with hills is one wall more: the plane of the triangle the particle was over when
  // the substep began (decision 106), where it was over the ground.
  let under = groundUnder(x);
  let slopes = u32(dot(under.xyz, under.xyz) > 0.0);
  for (var k = 0u; k < params.planeCount + slopes; k++) {
    var plane = under;
    var wallRow = groundRow();
    if (k < params.planeCount) {
      plane = planes[k];
      wallRow = (finish.wallRows >> (5u * k)) & 31u;
    }
    let coming = dot(v, plane.xyz);
    // how far from the wall it was when the substep began
    let gap = max(dot(x, plane.xyz) - plane.w - radius, 0.0);
    if (coming >= 0.0 || gap + coming * params.step > 0.0) {
      continue; // it would not have reached this wall
    }
    let pair = materials.pairs[material * MATERIALS + wallRow];
    // How fast it met the wall: the speed it began with, and what gravity adds over the gap.
    let began = min(coming - dot(pull, plane.xyz) * params.step, 0.0);
    let meeting = sqrt(began * began + 2.0 * max(-dot(pull, plane.xyz), 0.0) * gap);
    if (meeting <= threshold || pair.y * meeting <= threshold) {
      continue;
    }
    let kick = pair.y * meeting - coming;
    v += plane.xyz * kick;
    let across = v - plane.xyz * dot(v, plane.xyz);
    let slip = length(across);
    if (slip > 0.0) {
      v -= across * (min(pair.x * kick, slip) / slip);
    }
    any = true;
  }
  if (any) {
    return v;
  }
  return left;
}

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
  // Less than 0 in the place of the lightness: the particle bounced off a rigid body
  // (meeting.wgsl), after that part of the substep, less 1.
  let offBody = p.w < 0.0;
  if (distance(p.xyz, x.xyz) < least && !offBody) {
    velocities[i] = vec4f(0.0);
    return;
  }
  var v = (p.xyz - x.xyz) / params.step;
  // It was put where its new speed would have taken it from where it began. It is where it went
  // with the old one until it hit, and with the new one from then on.
  var place = p.xyz;
  if (offBody) {
    place -= (v - velocities[i].xyz) * ((-p.w - 1.0) * params.step);
  }
  if (finish.bounce > 0.0) {
    v = bounced(i, x.xyz, velocities[i].xyz, v);
  }
  // A particle that began the substep under a ground with hills was put back on it (decision
  // 106): that is a place given, not a way travelled, and the speed it would read as is not kept.
  if (!groundClear(x.xyz, 0.0)) {
    let sunk = groundDepth(x.xyz);
    if (sunk.w > 0.0) {
      v -= sunk.xyz * max(dot(v, sunk.xyz), 0.0);
    }
  }
  // the brake for the length of a substep, in the form that cannot turn a speed around
  v /= 1.0 + finish.drag * params.step;
  let speed = length(v);
  if (finish.speedLimit > 0.0 && speed > finish.speedLimit) {
    v *= finish.speedLimit / speed;
  }
  velocities[i] = vec4f(v, 0.0);
  // Last, nothing ends inside a ground with hills. The rounds share a push among all that
  // touch a particle, so one under a heap is left a little in the ground: here it is put out of
  // each slope it is in, whole, as the level floor does for a particle under a body
  // (meeting.wgsl). After the speed is read: this is a place, not a way travelled.
  var radius = params.radius;
  if (finish.material < 0) {
    radius = properties[i].x;
  }
  var touches = keptTouches(i, place, radius);
  let reached = place;
  for (var k = 0u; k < touches.count; k++) {
    let touch = touches.list[k];
    // less what the slopes before this one already moved it along this way out
    place += touch.normal * max(touch.overlap - dot(place - reached, touch.normal), 0.0);
  }
  // its own mass again: a tether may have marked it as one that never moves (tethers.wgsl)
  positions[i] = vec4f(place, x.w);
}
