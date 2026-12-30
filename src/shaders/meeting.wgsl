// Our particles meet the bodies (decision 053). After the rounds of pushes between particles, each
// particle that is in a body, or nearer to it than its radius, is pushed out of it, along the
// shortest way out of the body's box; and the body is pushed back.
//
// The two share the overlap by lightness. A particle's is 1 ÷ its mass. A body's, at the point
// it is touched and along the push, is 1 ÷ its mass plus how easily that push turns it, more
// the farther the point is from its center (Müller and others 2020, as chapter 086 tried it). A
// body touched by N particles in a substep meets each as a copy of itself N times lighter, and
// moves by the average of what its copies moved: with one copy as heavy as the body each
// particle would push it as if it were alone, and all together too far. So there are two passes:
// `count`, where each particle only says which bodies it touches, and `main`, where it pushes.
//
// Many particles push the same body at once, so its pushes are summed with atomic additions,
// which only whole numbers have: in units of 1 / PUSH_UNITS. The body takes them in the pass
// `shove` of bodies.wgsl.
//
// A particle finds the bodies near it in the second grid of bodies.wgsl, where each body is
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
  // µ between a particle and a body, 0 for none; below 0: the one of their two materials, in
  // the table of pairs (decision 102)
  friction: f32,
  // More than 0: a particle of a cloth leaves a body along the cloth's normal, on the side of
  // the cloth the body's center is not on, and not by the shortest way out of the body.
  byNormal: f32,
  // Then it meets the body as far from its center as half the thickness of the cloth's surface,
  // in meters, and not a radius: the body lies on the cloth, not above it. 0: a radius.
  clothHalf: f32,
  present: u32, // how many particles are in the world: the first rows (decision 087)
  // The row of the material all the particles are of, in the table of pairs; below 0: each has
  // its own, in the last of its properties (decision 101).
  material: i32,
  // The gravity that is the same everywhere, in m/s²: for the speed a particle meets a body with.
  fall: vec3f,
  // A particle bounces off a body it meets faster than this, in m/s, by the bounce of their two
  // materials (decision 103); 0, and none does.
  threshold: f32,
}

// As in bodies.wgsl: 96 bytes.
struct Body {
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
@group(0) @binding(2) var<storage, read> bodies: array<Body>;
@group(0) @binding(3) var<storage, read> cover: array<u32>;
// What the particles push each body by: see `pushes` in bodies.wgsl.
@group(0) @binding(4) var<storage, read_write> pushes: array<atomic<i32>>;
// Where each particle was when the substep began.
@group(0) @binding(5) var<storage, read> began: array<vec4f>;

// The normal of the cloth at each of its particles, two places each (normals.wgsl): zero for a
// loose particle, and where no cloth has a surface.
@group(0) @binding(6) var<storage, read> normals: array<vec4f>;

// What each particle is, four numbers: the last is its material, as the rounds read it
// (decision 101). Read only where `grains.material` is below 0.
@group(0) @binding(7) var<storage, read> properties: array<vec4f>;

// The table of pairs of materials, as in bodies.wgsl: x is µ between the two.
struct Materials {
  pairs: array<vec4f, 1024>, // MATERIALS × MATERIALS
}
@group(0) @binding(8) var<uniform> materials: Materials;
const MATERIALS = 32u;

const COVER = 0.6; // meters: the side of a cell, as in bodies.wgsl
const COVER_PLACES = 16u; // bodies a cell can hold: a particle does not see one past them
const PUSH_UNITS = 100000.0; // as in bodies.wgsl

// A body's shape, as in bodies.wgsl: a box, a ball, or a capsule (decision 092).
const BOX = 0.0;
const BALL = 1.0;
const CAPSULE = 2.0;
// A convex hull (decision 114): this plus the texel where it starts in the texture `hulls`.
const HULL = 3.0;
// Whether the world has a hull: particle-pipelines.ts writes `true` here for one that has. In a
// world with none nothing below reads the texture, which is then one row of nothing.
const HULLS = false;
// Whether the world has a body made of several parts (decision 118): its shape is below 0, −1
// less the texel where it starts in the same texture.
const COMPOUNDS = false;
const HULL_WIDE = 256u; // texels across the texture of the hulls, as in bodies.wgsl
const HULL_HEAD = 4u; // texels a hull starts with before its vertices
// The hulls, as bodies.wgsl has them: a hull that starts at texel s has in s how many vertices
// and faces it has, in s + 1 its moments for 1 kg, and after its vertices the planes of its
// faces.
@group(1) @binding(0) var hulls: texture_2d<f32>;

/** A texel of the texture of the hulls, by its number. */
fn hullTexel(k: u32) -> vec4f {
  return textureLoad(hulls, vec2u(k % HULL_WIDE, k / HULL_WIDE), 0);
}

/**
 * How a point stands to a hull, as the hull sees it: in xyz the way out, in w how far out the
 * point is, below 0 inside. By the planes of its faces alone: the face the point is farthest
 * over, or least deep under. Right over a face; near an edge or a corner the hull is taken as
 * what its planes enclose a hair wider, sharp where a true distance would be round, which for
 * a particle is a few parts of its radius. One read a face: a particle meets many bodies.
 */
fn outOfHull(shape: f32, local: vec3f) -> vec4f {
  let start = u32(shape - HULL);
  let head = vec4u(hullTexel(start));
  let planes = start + HULL_HEAD + head.x;
  var best = vec4f(0, 1, 0, -1e30);
  for (var f = 0u; f < head.y; f++) {
    let plane = hullTexel(planes + f);
    let high = dot(plane.xyz, local) - plane.w;
    if (high > best.w) {
      best = vec4f(plane.xyz, high);
    }
  }
  return best;
}

/**
 * How a point stands to a part of a compound, as the part sees it: in xyz the way out, in w how
 * far out the point is, below 0 inside. A box, a ball or a capsule by its true distance, a hull
 * by its planes.
 */
fn outOfPart(shape: f32, half: vec3f, p: vec3f) -> vec4f {
  if (shape >= HULL) {
    return outOfHull(shape, p);
  }
  if (shape == BALL || shape == CAPSULE) {
    let core = half.y - half.x;
    let away = p - vec3f(0, clamp(p.y, -core, core), 0);
    let far = length(away);
    return vec4f(select(vec3f(0, 1, 0), away / far, far > 0.000001), far - half.x);
  }
  let past = max(abs(p) - half, vec3f(0));
  let outside = length(past);
  if (outside > 0.000001) {
    return vec4f(sign(p) * past / outside, outside);
  }
  // inside the box: out through the face it is least deep under
  let depth = half - abs(p);
  if (depth.x <= depth.y && depth.x <= depth.z) {
    return vec4f(sign(p.x), 0, 0, -depth.x);
  }
  if (depth.y <= depth.z) {
    return vec4f(0, sign(p.y), 0, -depth.y);
  }
  return vec4f(0, 0, sign(p.z), -depth.z);
}

fn rotateBy(q: vec4f, v: vec3f) -> vec3f {
  return v + 2 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

/**
 * How a point stands to part k of a body made of several parts, as the body sees it. Three
 * texels a part, after the four the compound starts with: where the part is and its shape, how
 * it is turned, its half sizes.
 */
fn outOfOnePart(shape: f32, local: vec3f, k: u32) -> vec4f {
  let at = u32(-shape - 1.0) + HULL_HEAD + 3 * k;
  let place = hullTexel(at);
  let turn = hullTexel(at + 1);
  let back = vec4f(-turn.xyz, turn.w);
  let one = outOfPart(place.w, hullTexel(at + 2).xyz, rotateBy(back, local - place.xyz));
  return vec4f(rotateBy(turn, one.xyz), one.w);
}

/** How many parts a body made of several parts has. */
fn partsOf(shape: f32) -> u32 {
  return u32(hullTexel(u32(-shape - 1.0)).x);
}

/** How a point stands to a body made of several parts: to the part it is deepest in, or nearest. */
fn outOfCompound(shape: f32, local: vec3f) -> vec4f {
  var best = vec4f(0, 1, 0, 1e30);
  for (var k = 0u; k < partsOf(shape); k++) {
    let one = outOfOnePart(shape, local, k);
    if (one.w < best.w) {
      best = one;
    }
  }
  return best;
}

/** How hard a capsule is to turn about its own axes: as capsuleMoments in bodies.wgsl. */
fn capsuleMoments(mass: f32, radius: f32, length: f32) -> vec3f {
  let r2 = radius * radius;
  let cylinder = 3.14159265 * r2 * length;
  let ends = 4.18879020 * r2 * radius; // 4/3 π r³: the two half balls together
  let massOfCylinder = mass * cylinder / (cylinder + ends);
  let massOfEnds = mass - massOfCylinder;
  let along = massOfCylinder * r2 / 2 + massOfEnds * 0.4 * r2;
  let across = massOfCylinder * (length * length / 12 + r2 / 4) + massOfEnds * (0.4 * r2 + length * length / 4 + 0.375 * length * radius);
  return vec3f(across, along, across);
}

/** How hard a body is to turn about each of its own axes: as momentsOf in bodies.wgsl. */
fn momentsOf(body: Body) -> vec3f {
  if (HULLS && body.shape >= HULL) {
    return body.mass * hullTexel(u32(body.shape - HULL) + 1).xyz;
  }
  if (COMPOUNDS && body.shape < 0) {
    return body.mass * hullTexel(u32(-body.shape - 1.0) + 1).xyz;
  }
  if (body.shape == BALL) {
    return vec3f(0.4 * body.mass * body.half.x * body.half.x);
  }
  if (body.shape == CAPSULE) {
    return capsuleMoments(body.mass, body.half.x, 2 * (body.half.y - body.half.x));
  }
  let sizes = body.half * body.half;
  return body.mass / 3 * vec3f(sizes.y + sizes.z, sizes.x + sizes.z, sizes.x + sizes.y);
}

/**
 * The point of a ball's or a capsule's core nearest a point it sees at `local`: a ball's center,
 * or the point of a capsule's segment, along its y axis, that is nearest.
 */
fn coreNear(local: vec3f, body: Body) -> vec3f {
  let core = select(0.0, body.half.y - body.half.x, body.shape == CAPSULE);
  return vec3f(0, clamp(local.y, -core, core), 0);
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
  // as coverOf in bodies.wgsl: each coordinate times a large odd number, the three added
  let coords = vec3i(floor(point / COVER));
  let mixed = u32(coords.x) * 73856093u + u32(coords.y) * 19349663u + u32(coords.z) * 83492791u;
  return (mixed & (grains.cells - 1)) * (COVER_PLACES + 1);
}

// Whether these passes are for the points of the soft bodies, in the place of the particles:
// soft-pipelines.ts writes `true` here, and what each point keeps of a body it is near.
const SOFT = false;
/** How much the way out of a body is against the way into its own for a point to turn it down. */
const FAR_SIDE = -0.3;
/** m/s: how fast, at most, two that are that deep in each other are taken apart. */
const APART = 3.0;
/** The radius of a particle, before what a cloth says of it. */
fn radiusOf(i: u32) -> f32 {
  return grains.radius;
}
/** How much of that radius is only to look a little farther than the thing reaches. */
fn beyondOf(i: u32) -> f32 {
  return 0.0;
}
/** Keeps a body a point is near: nothing, for particles, which are pushed here and now. */
fn keepNear(i: u32, j: u32, normal: vec3f, gap: f32, arm: vec3f, light: f32, carried: vec3f, friction: f32, most: f32) {
}
fn forgetNear(i: u32) {
}
/** The way out of its own soft body at a point of its surface: soft-place.wgsl packs it there. */
fn outwardOf(i: u32) -> vec3f {
  let bits = u32(began[i].w);
  let e = vec2f(f32(bits & 4095u), f32(bits >> 12u)) / 2047.5 - 1;
  var n = vec3f(e, 1 - abs(e.x) - abs(e.y));
  if (n.z < 0) {
    n = vec3f((1 - abs(n.yx)) * select(vec2f(-1), vec2f(1), n.xy >= vec2f(0)), n.z);
  }
  return normalize(n);
}
/**
 * From a place in a body, or just past its far face, along `way` through the body and out of it:
 * in xyz the way out of the face it comes to, in w how deep the place is under that face; 0 or
 * less if it came to none. Each go is as long as the nearest face is far, as a ray marched in a
 * field of distances. `reach`: how far past the body it may start.
 */
fn alongOut(body: Body, part: u32, local: vec3f, way: vec3f, reach: f32) -> vec4f {
  var gone = 0.0;
  var out = outOfPiece(body, part, local);
  for (var go = 0; go < 6 && out.w >= -0.002; go++) {
    gone += max(out.w, 0.004);
    if (gone > reach) {
      return vec4f();
    }
    out = outOfPiece(body, part, local + way * gone);
  }
  for (var go = 0; go < 24 && out.w < -0.002; go++) {
    gone += max(-out.w, 0.004);
    out = outOfPiece(body, part, local + way * gone);
  }
  return vec4f(out.xyz, dot(out.xyz, way) * gone);
}
/** How a point stands to a body, or to one part of a body made of several. */
fn outOfPiece(body: Body, part: u32, local: vec3f) -> vec4f {
  if (COMPOUNDS && body.shape < 0) {
    return outOfOnePart(body.shape, local, part);
  }
  return outOfPart(body.shape, body.half, local);
}

/**
 * The rigid body that holds a point of a soft one (`pin`), which the point does not meet: it is in
 * that body, or beside it, by intent. soft-pipelines.ts writes how it is read, for the soft bodies.
 */
fn holderOf(i: u32) -> u32 {
  return 0xffffffffu;
}

// First each particle tells the bodies it touches that it does: one more for each.
@compute @workgroup_size(64)
fn count(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= grains.present) {
    return;
  }
  let p = positions[i]; // one that never moves presses on a body too
  let gone = distance(p.xyz, began[i].xyz); // how far it has moved in this substep
  var radius = radiusOf(i);
  if (grains.byNormal > 0 && grains.clothHalf > 0 && dot(normals[2 * i].xyz, normals[2 * i].xyz) > 0) {
    radius = grains.clothHalf; // a particle of a cloth with a surface
  }
  let cell = cellOf(p.xyz);
  let held = min(cover[cell], COVER_PLACES);
  for (var k = 0u; k < held; k++) {
    let j = cover[cell + 1 + k];
    if (SOFT && j == holderOf(i)) {
      continue;
    }
    let local = rotate(conjugate(bodies[j].turn), p.xyz - bodies[j].position);
    let half = bodies[j].half;
    // how far from the body: from the nearest point of a box, or from a ball's or a capsule's
    // surface, a radius from its core
    var far = distance(local, clamp(local, -half, half));
    if (bodies[j].shape == BALL || bodies[j].shape == CAPSULE) {
      far = length(local - coreNear(local, bodies[j])) - half.x;
    }
    if (HULLS && bodies[j].shape >= HULL) {
      far = outOfHull(bodies[j].shape, local).w;
    }
    if (COMPOUNDS && bodies[j].shape < 0) {
      far = outOfCompound(bodies[j].shape, local).w;
    }
    if (far < radius - 0.9 * beyondOf(i)) {
      atomicAdd(&pushes[j * 8 + 7], 1);
      // A body asleep is held up by the particles under it, and hit by those that fall on it:
      // one that moves tells the body, which will then wake (`tire` in bodies.wgsl).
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
  if (i >= grains.present) {
    return;
  }
  var p = positions[i];
  var radius = radiusOf(i);
  if (grains.byNormal > 0 && grains.clothHalf > 0 && dot(normals[2 * i].xyz, normals[2 * i].xyz) > 0) {
    radius = grains.clothHalf; // a particle of a cloth with a surface
  }
  var clothNormal = vec3f(0);
  if (grains.byNormal > 0) {
    clothNormal = normals[2 * i].xyz;
  }
  // The particle's material: the one of all, or its own, which a particle out of the world
  // keeps as −material − 1.
  var material = u32(max(grains.material, 0));
  if (grains.material < 0) {
    let w = properties[i].w;
    material = min(u32(select(w, -w - 1.0, w < 0.0)), MATERIALS - 1u);
    if (SOFT) {
      material = u32(w) % MATERIALS;
    }
  }
  if (SOFT) {
    forgetNear(i);
  }
  // Below 0, the particle bounced off no body; or the part of the substep that had gone by when
  // it did.
  var bouncedAt = -1.0;
  let cell = cellOf(p.xyz);
  let held = min(cover[cell], COVER_PLACES);
  for (var k = 0u; k < held; k++) {
    let j = cover[cell + 1 + k];
    if (SOFT && j == holderOf(i)) {
      continue;
    }
    let body = bodies[j];
    // A body made of several parts is met part by part: a particle in the corner of a cup is
    // pushed out of its bottom and of its side in the same substep (decision 129).
    var parts = 1u;
    if (COMPOUNDS && body.shape < 0) {
      parts = partsOf(body.shape);
    }
    for (var part = 0u; part < parts; part++) {
      // The particle as the body sees it, and the point of the body nearest to it.
      let local = rotate(conjugate(body.turn), p.xyz - body.position);
      var nearest = clamp(local, -body.half, body.half);
      let away = local - nearest;
      let far = length(away);
      let ofCloth = dot(clothNormal, clothNormal) > 0;
      let reach = body.half + vec3f(radius);
      // A ball or a capsule: as a ball around the point of its core nearest the particle.
      let rounded = body.shape == BALL || body.shape == CAPSULE;
      let core = select(vec3f(0), coreNear(local, body), rounded);
      let fromCore = local - core;
      let fromCenter = length(fromCore);
      let both = body.half.x + radius; // a ball: the two radii
      if (rounded && fromCenter >= both) {
        continue; // clear of the ball
      }
      // A hull: by the planes of its faces, for a particle of a cloth too.
      // A body made of several parts: by this part of it.
      let parted = COMPOUNDS && body.shape < 0;
      let hulled = (HULLS && body.shape >= HULL) || parted;
      var fromHull = vec4f();
      if (hulled) {
        if (parted) {
          fromHull = outOfOnePart(body.shape, local, part);
        } else {
          fromHull = outOfHull(body.shape, local);
        }
        if (fromHull.w >= radius) {
          continue; // clear of the hull
        }
      }
      let boxed = !rounded && !hulled;
      if (boxed && ((!ofCloth && far >= radius) || (ofCloth && any(abs(local) >= reach)))) {
        continue; // clear of the body
      }
      // The way out, as the body sees it, and how far the particle is in.
      var out = away / max(far, 0.000001);
      var overlap = radius - far;
      if (rounded) {
        // A ball: straight away from its center. A particle of a cloth, along the cloth's normal
        // on the side the ball's center is not on, as far as it takes to leave the ball. A
        // capsule: the same from the point of its core nearest the particle.
        out = select(vec3f(0, 1, 0), fromCore / fromCenter, fromCenter > 0.000001);
        overlap = both - fromCenter;
        if (ofCloth) {
          let side = select(-1.0, 1.0, dot(p.xyz - body.position, clothNormal) >= 0);
          out = rotate(conjugate(body.turn), clothNormal * side);
          let along = dot(fromCore, out);
          overlap = -along + sqrt(max(along * along - fromCenter * fromCenter + both * both, 0));
        }
        nearest = core + out * body.half.x;
      } else if (hulled) {
        // out along the face it is farthest over, or least deep under
        out = fromHull.xyz;
        overlap = radius - fromHull.w;
        nearest = local - out * fromHull.w;
      } else if (ofCloth) {
        // Along the cloth's normal, away from the body's center: as far as it takes to leave the
        // body's box, grown by the particle's radius.
        let side = select(-1.0, 1.0, dot(p.xyz - body.position, clothNormal) >= 0);
        out = rotate(conjugate(body.turn), clothNormal * side);
        overlap = 1000000.0;
        for (var a = 0; a < 3; a++) {
          if (abs(out[a]) > 0.000001) {
            overlap = min(overlap, (reach[a] * sign(out[a]) - local[a]) / out[a]);
          }
        }
      } else if (far <= 0.000001) {
        // Inside the box: out through the face it is least deep under.
        let depth = body.half - abs(local);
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
      let normal = rotate(body.turn, out);
      let arm = rotate(body.turn, nearest);
      // The body's lightness at that point, along that push: none if it never moves, or sleeps. For a
      // soft body it is as light asleep as awake: see `weigh` in soft-probes.wgsl.
      var lightness = 0.0;
      let lever = cross(arm, normal);
      if (body.mass > 0 && (SOFT || body.asleep == 0)) {
        let moments = momentsOf(body);
        let turned = rotate(body.turn, rotate(conjugate(body.turn), lever) / moments);
        let copies = f32(max(atomicLoad(&pushes[j * 8 + 7]), 1));
        lightness = copies * (1 / body.mass + dot(lever, turned));
      }
      // How hard the two are pushed apart: the particle moves by it times its own lightness.
      if (p.w + lightness == 0) {
        continue; // neither of the two can give way
      }
      // The two materials, the particle's and the body's: x is µ between them, y their bounce.
      let pair = materials.pairs[material * MATERIALS + min(u32(body.row), MATERIALS - 1u)];
      if (SOFT) {
        let carried = (body.velocity + cross(body.spin, arm)) * grains.h;
        // The shortest way out can be the far side of the body: a crate that comes at 20 m/s is
        // past half of itself when the points are asked, and the surface went over it and closed
        // behind it. A point goes back into its own body, never out of it: where the shortest way
        // is the other one, it goes through the crate, to the side it came in by. No faster than
        // the two were coming together and a little more, or a crate that began inside a ball
        // would be shot out of it.
        let skin = radius - beyondOf(i);
        let inward = rotate(conjugate(body.turn), -outwardOf(i));
        if (dot(out, inward) < FAR_SIDE) {
          let through = alongOut(body, part, local, inward, 2 * radius);
          if (through.w > 0) {
            let back = rotate(body.turn, through.xyz);
            let coming = max(dot(carried - (began[i].xyz - p.xyz), back), 0);
            let most = min(properties[i].y, coming + APART * grains.h);
            keepNear(i, j, back, through.w + skin + dot(p.xyz, back), arm, lightness, carried, pair.x, most);
            continue;
          }
        }
        let deep = overlap - beyondOf(i);
        keepNear(i, j, normal, deep + dot(p.xyz, normal), arm, lightness, carried, pair.x, properties[i].y);
        continue;
      }
      // The bounce (decision 103). The speeds of the particles are worked out later, from how far
      // each has moved in the substep: so a particle that bounces is put where the speed it
      // leaves with would have taken it from where it began. It is measured against the point of
      // the body it touches; it leaves that point at e × the speed it met it with, the two
      // sharing the change by lightness, and across the way out friction takes at most µ times
      // that change. The body gets back what the particle got, as for a push.
      if (grains.threshold > 0 && pair.y > 0 && p.w > 0 && !ofCloth) {
        let carried = body.velocity + cross(body.spin, arm);
        let came = (p.xyz - began[i].xyz) / grains.h - carried;
        let coming = dot(came, normal);
        // How fast the two met: `came` has all that gravity adds in a substep, and the particle
        // met the body before its end. So the speed it began with, and what gravity adds over
        // the gap there was: what it moved toward the body, less how deep it ended in it.
        let pull = max(-dot(grains.fall, normal), 0);
        let first = min(coming + pull * grains.h, 0);
        let gap = max(-coming * grains.h - overlap, 0);
        let meeting = sqrt(first * first + 2 * pull * gap);
        if (meeting > grains.threshold && pair.y * meeting > grains.threshold) {
          let kick = (pair.y * meeting - coming) * p.w / (p.w + lightness);
          var leaves = came + normal * kick;
          let across = leaves - normal * dot(leaves, normal);
          let slip = length(across);
          if (slip > 0.0000001 && grains.friction != 0) {
            let grip = select(grains.friction, pair.x, grains.friction < 0);
            leaves -= across * (min(grip * kick, slip) / slip);
          }
          let there = began[i].xyz + (carried + leaves) * grains.h;
          let got = (there - p.xyz) / p.w;
          p = vec4f(there, p.w);
          bouncedAt = clamp(gap / max(-coming * grains.h, 0.0000001), 0, 1);
          if (lightness > 0) {
            let units = vec3i(round(-got * PUSH_UNITS));
            let twists = vec3i(round(cross(arm, -got) * PUSH_UNITS));
            atomicAdd(&pushes[j * 8], units.x);
            atomicAdd(&pushes[j * 8 + 1], units.y);
            atomicAdd(&pushes[j * 8 + 2], units.z);
            atomicAdd(&pushes[j * 8 + 3], twists.x);
            atomicAdd(&pushes[j * 8 + 4], twists.y);
            atomicAdd(&pushes[j * 8 + 5], twists.z);
          }
          continue;
        }
      }
      let push = overlap / (p.w + lightness);
      var moved = normal * (push * p.w); // the particle, in meters
      var given = normal * -push; // and what the body gets, to divide by its mass
      var twist = lever * -push;
      // Friction, as between two particles (decision 020): how far the particle slid in this substep
      // over the point of the body it touches, which moves and turns with the body. Of the part of
      // that slide across the way out, the contact takes back all if it is shorter than µ × overlap,
      // and µ × overlap of it otherwise. The two share it by lightness, as they do the overlap.
      // µ of the two materials, the particle's and the body's (decision 102).
      var mu = grains.friction;
      if (mu < 0) {
        mu = pair.x;
      }
      if (mu > 0) {
        let carried = (body.velocity + cross(body.spin, arm)) * grains.h;
        let slide = p.xyz - began[i].xyz - carried;
        let across = slide - normal * dot(slide, normal);
        let far = length(across);
        if (far > 0.0000001) {
          let back = -across / far;
          let leverBack = cross(arm, back);
          var lightBack = 0.0;
          if (lightness > 0) {
            let moments = momentsOf(body);
            let turned = rotate(body.turn, rotate(conjugate(body.turn), leverBack) / moments);
            let copies = f32(max(atomicLoad(&pushes[j * 8 + 7]), 1));
            lightBack = copies * (1 / body.mass + dot(leverBack, turned));
          }
          let rub = min(mu * overlap, far) / max(p.w + lightBack, 0.000001);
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
  }
  if (SOFT) {
    return; // it only keeps what it is near: soft-meet.wgsl pushes
  }
  // No particle leaves the box of the particles: a body lying on the floor would push a particle
  // caught under it down through the floor. Kept on the floor, it stays in the body, which then
  // rests on it.
  // A height below 0 says there is no floor either: a page where gravity pulls toward a point.
  let room = grains.half - radius;
  let low = select(radius, -room, grains.height < 0);
  p = vec4f(clamp(p.xyz, vec3f(-room, low, -room), vec3f(room, abs(grains.height) - radius, room)), p.w);
  // A particle that bounced is not where it should be, but where its new speed is read from: it
  // says so in the place of its lightness, which `finish` does not read here, as −1 − the part of
  // the substep that had gone by. `finish` then puts it where it is.
  if (bouncedAt >= 0) {
    p.w = -1 - bouncedAt;
  }
  positions[i] = p;
}
