// Our particles meet the crates: a first slice, one way only. After the rounds of pushes between
// particles, each particle that is in a crate, or nearer to it than its radius, is pushed out of
// it, along the shortest way out of the crate's box. The crate feels nothing yet.
//
// A particle finds the crates near it in the second grid of crates.wgsl, where each crate is
// written in every cell its box reaches into: one cell to read, the one the particle is in.
// A pass of its own, not a part of the round of pushes, which already reads 8 storage buffers
// (decision 052).

struct Grains {
  cells: u32, // how many cells the table of the second grid has: a power of 2
  radius: f32, // of a particle, in meters
}

// As in crates.wgsl: 80 bytes.
struct Crate {
  position: vec3f,
  mass: f32,
  turn: vec4f,
  velocity: vec3f,
  fall: f32,
  spin: vec3f,
  moved: f32,
  half: vec3f,
  asleep: f32,
}

@group(0) @binding(0) var<uniform> grains: Grains;
// Where the rounds left the particles: xyz, and 1 / mass in w, 0 for one that never moves.
@group(0) @binding(1) var<storage, read_write> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read> crates: array<Crate>;
@group(0) @binding(3) var<storage, read> cover: array<u32>;

const COVER = 0.6; // meters: the side of a cell, as in crates.wgsl
const COVER_PLACES = 8u; // crates a cell can hold

fn conjugate(q: vec4f) -> vec4f {
  return vec4f(-q.xyz, q.w);
}

/** The vector v turned by the quaternion q. */
fn rotate(q: vec4f, v: vec3f) -> vec3f {
  return v + 2 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&positions)) {
    return;
  }
  var p = positions[i];
  if (p.w == 0) {
    return;
  }
  let coords = vec3i(floor(p.xyz / COVER));
  let mixed = (u32(coords.x) * 73856093u) ^ (u32(coords.y) * 19349663u) ^ (u32(coords.z) * 83492791u);
  let cell = (mixed & (grains.cells - 1)) * (COVER_PLACES + 1);
  let held = min(cover[cell], COVER_PLACES);
  for (var k = 0u; k < held; k++) {
    let crate_ = crates[cover[cell + 1 + k]];
    // The particle as the crate sees it, and the point of the crate nearest to it.
    let local = rotate(conjugate(crate_.turn), p.xyz - crate_.position);
    let nearest = clamp(local, -crate_.half, crate_.half);
    let away = local - nearest;
    let far = length(away);
    if (far >= grains.radius) {
      continue; // clear of the crate
    }
    if (far > 0.000001) {
      // Outside the box, nearer than a radius: out along the line from the nearest point.
      p = vec4f(p.xyz + rotate(crate_.turn, away / far) * (grains.radius - far), p.w);
      continue;
    }
    // Inside the box: out through the face it is least deep under.
    let depth = crate_.half - abs(local);
    var out = vec3f(0, 0, sign(local.z));
    var least = depth.z;
    if (depth.x <= depth.y && depth.x <= depth.z) {
      out = vec3f(sign(local.x), 0, 0);
      least = depth.x;
    } else if (depth.y <= depth.z) {
      out = vec3f(0, sign(local.y), 0);
      least = depth.y;
    }
    p = vec4f(p.xyz + rotate(crate_.turn, out) * (least + grains.radius), p.w);
  }
  positions[i] = p;
}
