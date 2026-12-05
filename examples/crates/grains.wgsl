// Our particles meet the crates (decision 053). After the rounds of pushes between particles, each
// particle that is in a crate, or nearer to it than its radius, is pushed out of it, along the
// shortest way out of the crate's box; and the crate is pushed back.
//
// The two share the overlap by lightness. A particle's is 1 ÷ its mass. A crate's, at the point
// it is touched and along the push, is 1 ÷ its mass plus how easily that push turns it, more
// the farther the point is from its center (Müller and others 2020, as chapter 086 tried it). A
// crate touched by N particles in a substep meets each as a copy of itself N times lighter, and
// moves by the average of what its copies moved: with one copy as heavy as the crate each
// particle would push it as if it were alone, and all together too far. So there are two passes:
// `count`, where each particle only says which crates it touches, and `main`, where it pushes.
//
// Many particles push the same crate at once, so its pushes are summed with atomic additions,
// which only whole numbers have: in units of 1 / PUSH_UNITS. The crate takes them in the pass
// `shove` of crates.wgsl.
//
// A particle finds the crates near it in the second grid of crates.wgsl, where each crate is
// written in every cell its box reaches into: one cell to read, the one the particle is in.
// A pass of its own, not a part of the round of pushes, which already reads 8 storage buffers
// (decision 052).

struct Grains {
  cells: u32, // how many cells the table of the second grid has: a power of 2
  radius: f32, // of a particle, in meters
  half: f32, // half the side of the box the particles are in, in meters
  height: f32, // and how tall it is; below 0: as tall, and with no floor
  creeps: f32, // meters: a particle that moves more than this in a substep is not at rest
  moves: f32, // and more than this, it moves for real
  h: f32, // seconds in a substep
  friction: f32, // µ between a particle and a crate, 0 for none
  // More than 0: a particle of a cloth leaves a crate along the cloth's normal, on the side of
  // the cloth the crate's center is not on, and not by the shortest way out of the crate.
  byNormal: f32,
  // Then it meets the crate as far from its center as half the thickness of the cloth's surface,
  // in meters, and not a radius: the crate lies on the cloth, not above it. 0: a radius.
  clothHalf: f32,
}

// As in crates.wgsl: 96 bytes.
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
  shape: f32,
  row: f32,
  free: vec2f,
}

@group(0) @binding(0) var<uniform> grains: Grains;
// Where the rounds left the particles: xyz, and 1 / mass in w, 0 for one that never moves.
@group(0) @binding(1) var<storage, read_write> positions: array<vec4f>;
@group(0) @binding(2) var<storage, read> crates: array<Crate>;
@group(0) @binding(3) var<storage, read> cover: array<u32>;
// What the particles push each crate by: see `pushes` in crates.wgsl.
@group(0) @binding(4) var<storage, read_write> pushes: array<atomic<i32>>;
// Where each particle was when the substep began.
@group(0) @binding(5) var<storage, read> began: array<vec4f>;

// Two trials of a cloth that must hold a crate: the panel of a page with a net and crates, or
// ?meet= in its address.
// What each particle is: x its radius, on a page with sizes.
@group(0) @binding(6) var<storage, read> properties: array<vec4f>;
// The normal of the cloth at each of its particles, two places each (net-surface/normals.wgsl):
// zero for a loose particle, and on a page with no surface.
@group(0) @binding(7) var<storage, read> normals: array<vec4f>;
// ?meet=radii: a particle meets a crate with its own radius, not the largest of the page.
const OWN_RADIUS = false;

const COVER = 0.6; // meters: the side of a cell, as in crates.wgsl
const COVER_PLACES = 8u; // crates a cell can hold
const PUSH_UNITS = 100000.0; // as in crates.wgsl

const BALL = 1.0; // a body's shape, as in crates.wgsl: a ball, not a box

/** How hard a body is to turn about each of its own axes: as momentsOf in crates.wgsl. */
fn momentsOf(body: Crate) -> vec3f {
  if (body.shape == BALL) {
    return vec3f(0.4 * body.mass * body.half.x * body.half.x);
  }
  let sizes = body.half * body.half;
  return body.mass / 3 * vec3f(sizes.y + sizes.z, sizes.x + sizes.z, sizes.x + sizes.y);
}

fn conjugate(q: vec4f) -> vec4f {
  return vec4f(-q.xyz, q.w);
}

/** The vector v turned by the quaternion q. */
fn rotate(q: vec4f, v: vec3f) -> vec3f {
  return v + 2 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

/** The cell of the second grid a point is in, as its place in the table. */
fn cellOf(point: vec3f) -> u32 {
  let coords = vec3i(floor(point / COVER));
  let mixed = (u32(coords.x) * 73856093u) ^ (u32(coords.y) * 19349663u) ^ (u32(coords.z) * 83492791u);
  return (mixed & (grains.cells - 1)) * (COVER_PLACES + 1);
}

// First each particle tells the crates it touches that it does: one more for each.
@compute @workgroup_size(64)
fn count(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&positions)) {
    return;
  }
  let p = positions[i]; // one that never moves presses on a crate too
  let gone = distance(p.xyz, began[i].xyz); // how far it has moved in this substep
  var radius = grains.radius;
  if (OWN_RADIUS) {
    radius = properties[i].x;
  }
  if (grains.byNormal > 0 && grains.clothHalf > 0 && dot(normals[2 * i].xyz, normals[2 * i].xyz) > 0) {
    radius = grains.clothHalf; // a particle of a cloth with a surface
  }
  let cell = cellOf(p.xyz);
  let held = min(cover[cell], COVER_PLACES);
  for (var k = 0u; k < held; k++) {
    let j = cover[cell + 1 + k];
    let local = rotate(conjugate(crates[j].turn), p.xyz - crates[j].position);
    let half = crates[j].half;
    // how far from the body: from a ball's surface, or from the nearest point of a box
    var far = distance(local, clamp(local, -half, half));
    if (crates[j].shape == BALL) {
      far = length(local) - half.x;
    }
    if (far < radius) {
      atomicAdd(&pushes[j * 8 + 7], 1);
      // A crate asleep is held up by the particles under it, and hit by those that fall on it:
      // one that moves tells the crate, which will then wake (`tire` in crates.wgsl).
      if (gone > grains.creeps) {
        atomicMax(&pushes[j * 8 + 6], select(1, 2, gone > grains.moves));
      }
    }
  }
}

// Then they push each other.
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&positions)) {
    return;
  }
  var p = positions[i];
  var radius = grains.radius;
  if (OWN_RADIUS) {
    radius = properties[i].x;
  }
  if (grains.byNormal > 0 && grains.clothHalf > 0 && dot(normals[2 * i].xyz, normals[2 * i].xyz) > 0) {
    radius = grains.clothHalf; // a particle of a cloth with a surface
  }
  var clothNormal = vec3f(0);
  if (grains.byNormal > 0) {
    clothNormal = normals[2 * i].xyz;
  }
  let cell = cellOf(p.xyz);
  let held = min(cover[cell], COVER_PLACES);
  for (var k = 0u; k < held; k++) {
    let j = cover[cell + 1 + k];
    let crate_ = crates[j];
    // The particle as the crate sees it, and the point of the crate nearest to it.
    let local = rotate(conjugate(crate_.turn), p.xyz - crate_.position);
    var nearest = clamp(local, -crate_.half, crate_.half);
    let away = local - nearest;
    let far = length(away);
    let ofCloth = dot(clothNormal, clothNormal) > 0;
    let reach = crate_.half + vec3f(radius);
    let ball = crate_.shape == BALL;
    let fromCenter = length(local);
    let both = crate_.half.x + radius; // a ball: the two radii
    if (ball && fromCenter >= both) {
      continue; // clear of the ball
    }
    if (!ball && ((!ofCloth && far >= radius) || (ofCloth && any(abs(local) >= reach)))) {
      continue; // clear of the crate
    }
    // The way out, as the crate sees it, and how far the particle is in.
    var out = away / max(far, 0.000001);
    var overlap = radius - far;
    if (ball) {
      // A ball: straight away from its center. A particle of a cloth, along the cloth's normal
      // on the side the ball's center is not on, as far as it takes to leave the ball.
      out = select(vec3f(0, 1, 0), local / fromCenter, fromCenter > 0.000001);
      overlap = both - fromCenter;
      if (ofCloth) {
        let side = select(-1.0, 1.0, dot(p.xyz - crate_.position, clothNormal) >= 0);
        out = rotate(conjugate(crate_.turn), clothNormal * side);
        let along = dot(local, out);
        overlap = -along + sqrt(max(along * along - fromCenter * fromCenter + both * both, 0));
      }
      nearest = out * crate_.half.x;
    } else if (ofCloth) {
      // Along the cloth's normal, away from the crate's center: as far as it takes to leave the
      // crate's box, grown by the particle's radius.
      let side = select(-1.0, 1.0, dot(p.xyz - crate_.position, clothNormal) >= 0);
      out = rotate(conjugate(crate_.turn), clothNormal * side);
      overlap = 1000000.0;
      for (var a = 0; a < 3; a++) {
        if (abs(out[a]) > 0.000001) {
          overlap = min(overlap, (reach[a] * sign(out[a]) - local[a]) / out[a]);
        }
      }
    } else if (far <= 0.000001) {
      // Inside the box: out through the face it is least deep under.
      let depth = crate_.half - abs(local);
      out = vec3f(0, 0, sign(local.z));
      overlap = depth.z + radius;
      if (depth.x <= depth.y && depth.x <= depth.z) {
        out = vec3f(sign(local.x), 0, 0);
        overlap = depth.x + radius;
      } else if (depth.y <= depth.z) {
        out = vec3f(0, sign(local.y), 0);
        overlap = depth.y + radius;
      }
    }
    let normal = rotate(crate_.turn, out);
    let arm = rotate(crate_.turn, nearest);
    // The crate's lightness at that point, along that push: none if it never moves, or sleeps.
    var lightness = 0.0;
    let lever = cross(arm, normal);
    if (crate_.mass > 0 && crate_.asleep == 0) {
      let moments = momentsOf(crate_);
      let turned = rotate(crate_.turn, rotate(conjugate(crate_.turn), lever) / moments);
      let copies = f32(max(atomicLoad(&pushes[j * 8 + 7]), 1));
      lightness = copies * (1 / crate_.mass + dot(lever, turned));
    }
    // How hard the two are pushed apart: the particle moves by it times its own lightness.
    if (p.w + lightness == 0) {
      continue; // neither of the two can give way
    }
    let push = overlap / (p.w + lightness);
    var moved = normal * (push * p.w); // the particle, in meters
    var given = normal * -push; // and what the crate gets, to divide by its mass
    var twist = lever * -push;
    // Friction, as between two particles (decision 020): how far the particle slid in this substep
    // over the point of the crate it touches, which moves and turns with the crate. Of the part of
    // that slide across the way out, the contact takes back all if it is shorter than µ × overlap,
    // and µ × overlap of it otherwise. The two share it by lightness, as they do the overlap.
    if (grains.friction > 0) {
      let carried = (crate_.velocity + cross(crate_.spin, arm)) * grains.h;
      let slide = p.xyz - began[i].xyz - carried;
      let across = slide - normal * dot(slide, normal);
      let far = length(across);
      if (far > 0.0000001) {
        let back = -across / far;
        let leverBack = cross(arm, back);
        var lightBack = 0.0;
        if (lightness > 0) {
          let moments = momentsOf(crate_);
          let turned = rotate(crate_.turn, rotate(conjugate(crate_.turn), leverBack) / moments);
          let copies = f32(max(atomicLoad(&pushes[j * 8 + 7]), 1));
          lightBack = copies * (1 / crate_.mass + dot(leverBack, turned));
        }
        let rub = min(grains.friction * overlap, far) / max(p.w + lightBack, 0.000001);
        moved += back * (rub * p.w);
        given -= back * rub;
        twist -= leverBack * rub;
      }
    }
    p = vec4f(p.xyz + moved, p.w);
    if (lightness > 0) {
      let units = vec3i(round(given * PUSH_UNITS));
      let twists = vec3i(round(twist * PUSH_UNITS));
      atomicAdd(&pushes[j * 8], units.x);
      atomicAdd(&pushes[j * 8 + 1], units.y);
      atomicAdd(&pushes[j * 8 + 2], units.z);
      atomicAdd(&pushes[j * 8 + 3], twists.x);
      atomicAdd(&pushes[j * 8 + 4], twists.y);
      atomicAdd(&pushes[j * 8 + 5], twists.z);
    }
  }
  // No particle leaves the box of the particles: a crate lying on the floor would push a particle
  // caught under it down through the floor. Kept on the floor, it stays in the crate, which then
  // rests on it.
  // A height below 0 says there is no floor either: a page where gravity pulls toward a point.
  let room = grains.half - radius;
  let low = select(radius, -room, grains.height < 0);
  p = vec4f(clamp(p.xyz, vec3f(-room, low, -room), vec3f(room, abs(grains.height) - radius, room)), p.w);
  positions[i] = p;
}
