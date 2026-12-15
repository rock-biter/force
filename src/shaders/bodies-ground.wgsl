// Rigid bodies on a ground with hills (decisions 104 to 106). Added to bodies.wgsl, after
// particles/ground.wgsl, in a world whose ground has heights; bodies-ground-none.wgsl is added
// in the others.
//
// To a body the ground is a few walls more, GROUNDS of them, one for each slope it touches: a
// set of contacts with one normal, kept after the sets of the walls. So the passes of a substep
// solve them as they solve a wall, with the friction and the bounce of the two materials, and
// know nothing of triangles.
//
// A ball is a point with its radius around it, a capsule a segment: the point, or so many
// points along the segment that two of them are never farther apart than the capsule is wide,
// each met as a sphere (`groundTouches`).
//
// A box touches the ground in two ways. With its corners: each of the 8 is met as a sphere of no
// radius, which is all a box needs on a level ground, on a slope, in a valley. And with its
// faces, where the ground comes up into one between its corners, as a box astride a ridge:
// every edge of the ground that is a ridge is cut to the part of it inside the box, and the two
// ends of that part push the face of the box they are nearest to.

// The heights the ground had before it was given those it has now: read only in a step where it
// moves from the ones to the others (`groundMoving`), to know how far.
@group(2) @binding(4) var groundBefore: texture_2d<f32>;

// How far the ground rises under a point in this step, in meters: what it is now less what it
// was, at the point of the grid nearest. 0 for a ground that stays.
fn groundRise(point: vec3f) -> f32 {
  if (!groundMoving()) {
    return 0.0;
  }
  let at = (point.xz - ground.origin) / ground.cell;
  let near = clamp(vec2i(round(at)), vec2i(0), vec2i(ground.size) - 1);
  return textureLoad(heights, near, 0).r - textureLoad(groundBefore, near, 0).r;
}

const CORE_POINTS = 5u; // points along the core of a capsule that are tried, at most
const BOX_SPAN = 8;     // squares along x and along z under a box whose ridges are tried, at most
const RIDGE_KEYS = 16u; // the keys of a box's contacts with ridges begin here, after its corners

// The place, among the sets a body has for the ground, of a slope with this way out: the one
// that has it already; or one never used; or one whose slope is touched no more. GROUNDS if
// there is none.
fn slopePlace(normals: array<vec3f, GROUNDS>, counts: array<u32, GROUNDS>, normal: vec3f) -> u32 {
  var ways = normals;
  var taken = counts;
  var place = GROUNDS;
  for (var t = 0u; t < GROUNDS; t++) {
    if (place == GROUNDS && dot(ways[t], normal) > GROUND_SAME) {
      place = t;
    }
  }
  for (var t = 0u; t < GROUNDS; t++) {
    if (place == GROUNDS && dot(ways[t], ways[t]) < 0.5) {
      place = t;
    }
  }
  for (var t = 0u; t < GROUNDS; t++) {
    if (place == GROUNDS && taken[t] == 0u) {
      place = t;
    }
  }
  return place;
}

/** The sets of contacts of a body with the ground, written anew: GROUNDS of them, some empty. */
fn findGround(i: u32) {
  let body = bodies[i];
  let first = i * SLOTS + LINKS + WALLS;
  // A body that has not moved keeps them as they were one step ago, unless the ground was
  // given other heights since (decision 108): the higher bits of `grounds` say so.
  if ((params.grounds >> 8u) == 0u && unmoved(first, i, NONE)) {
    for (var t = 0u; t < GROUNDS; t++) {
      copySet(first + t);
    }
    return;
  }
  var normals: array<vec3f, GROUNDS>;
  var counts: array<u32, GROUNDS>;
  // how far each slope goes along its normal in this step: more than 0 only for a ground that moves
  var lifts: array<f32, GROUNDS>;
  var setKeys: array<array<u32, POINTS>, GROUNDS>;
  var setA: array<array<vec3f, POINTS>, GROUNDS>;
  var setB: array<array<vec3f, POINTS>, GROUNDS>;
  // A slope keeps the place it had one step ago, and so what its contacts remember: the places
  // begin with the normals they had.
  for (var t = 0u; t < GROUNDS; t++) {
    let old = oldSets[first + t];
    counts[t] = 0u;
    lifts[t] = 0.0;
    normals[t] = vec3f(0.0);
    if (old.first != NONE && old.count > 0u) {
      normals[t] = old.normal;
    }
  }
  if (body.shape != BOX && body.kinematic == 0) {
    let radius = body.half.x;
    let core = coreOf(i);
    let axis = rotate(body.turn, UP);
    // as near as a wall is found: a margin, and how far the body goes in a step
    let reach = MARGIN + length(body.velocity) * params.step;
    var points = 1u;
    if (core > 0.0) {
      points = clamp(u32(ceil(core / radius)) + 1u, 2u, CORE_POINTS);
    }
    for (var k = 0u; k < points; k++) {
      var along = 0.0;
      if (points > 1u) {
        along = core * (2.0 * f32(k) / f32(points - 1u) - 1.0);
      }
      let point = body.position + axis * along;
      // a body can be wider than a square of the ground: more squares, and no short way out
      var touches = groundTouchesIn(point, radius + reach, GROUND_SPAN_WIDE);
      for (var m = 0u; m < touches.count; m++) {
        let touch = touches.list[m];
        let place = slopePlace(normals, counts, touch.normal);
        if (place == GROUNDS || counts[place] >= POINTS) {
          continue;
        }
        let n = counts[place];
        normals[place] = touch.normal;
        if (n == 0u) {
          lifts[place] = groundRise(point) * touch.normal.y;
        }
        setKeys[place][n] = k;
        setA[place][n] = vec3f(0.0, along, 0.0);
        // the point of the ground under this point of the core, along the way out: how far the
        // core is from the ground there, which is less than 0 for one that is under it. For a
        // ground that moves, where that point was before the ground went its way of this step.
        setB[place][n] = point - touch.normal * (radius + reach - touch.overlap + lifts[place]);
        counts[place] = n + 1u;
      }
    }
  }
  if (body.shape == BOX && body.kinematic == 0) {
    let axes = axesOf(body.turn);
    let reach = MARGIN + length(body.velocity) * params.step;
    // Its corners, each a sphere of no radius: within `reach` of the ground, or under it.
    for (var k = 0u; k < 8u; k++) {
      let local = cornerOf(k, body.half);
      let corner = body.position + rotate(body.turn, local);
      var touches = groundTouches(corner, reach);
      for (var m = 0u; m < touches.count; m++) {
        let touch = touches.list[m];
        let place = slopePlace(normals, counts, touch.normal);
        if (place == GROUNDS || counts[place] >= POINTS) {
          continue;
        }
        let n = counts[place];
        normals[place] = touch.normal;
        if (n == 0u) {
          lifts[place] = groundRise(corner) * touch.normal.y;
        }
        setKeys[place][n] = k;
        setA[place][n] = local;
        setB[place][n] = corner - touch.normal * (reach - touch.overlap + lifts[place]);
        counts[place] = n + 1u;
      }
    }
    // The ridges of the ground under it. The squares its shadow falls on, and for each the three
    // edges of its triangle a b d: with those of the squares around, every edge once.
    let spread = abs(axes[0]) * body.half.x + abs(axes[1]) * body.half.y + abs(axes[2]) * body.half.z + reach;
    let lowest = body.position.y - spread.y;
    let low = max(vec2i(floor((body.position.xz - spread.xz - ground.origin) / ground.cell)), vec2i(0));
    let far = vec2i(floor((body.position.xz + spread.xz - ground.origin) / ground.cell));
    let high = min(min(far, vec2i(ground.size) - 2), low + BOX_SPAN - 1);
    let room = body.half + reach;
    for (var row = low.y; row <= high.y; row++) {
      for (var column = low.x; column <= high.x; column++) {
        let square = vec2i(column, row);
        let a = groundPoint(square);
        let b = groundPoint(square + vec2i(0, 1));
        let d = groundPoint(square + vec2i(1, 0));
        if (lowest > max(a.y, max(b.y, d.y))) {
          continue; // the box is wholly above this triangle
        }
        let normal = normalize(cross(b - a, d - a));
        var ends = array<vec3f, 4>(a, b, d, a);
        var beyond = array<vec2i, 3>(square + vec2i(-1, 1), square + vec2i(1, 1), square + vec2i(1, -1));
        for (var e = 0u; e < 3u; e++) {
          if (!ridge(normal, ends[e], ends[e + 1u], beyond[e])) {
            continue;
          }
          // The edge as the box sees it, and the part of it inside the box grown by `reach`:
          // from s to t along it, cut by each pair of faces in turn.
          let start = (ends[e] - body.position) * axes;
          let along = (ends[e + 1u] - body.position) * axes - start;
          var s = 0.0;
          var t = 1.0;
          for (var axis = 0u; axis < 3u; axis++) {
            if (abs(along[axis]) < 0.000001) {
              if (abs(start[axis]) > room[axis]) {
                s = 2.0; // it runs beside the box, outside these two faces
              }
            } else {
              let one = (-room[axis] - start[axis]) / along[axis];
              let two = (room[axis] - start[axis]) / along[axis];
              s = max(s, min(one, two));
              t = min(t, max(one, two));
            }
          }
          if (s > t) {
            continue;
          }
          // The face of the box this part of the edge is under: the one its middle is least far
          // inside, or farthest outside.
          let middle = abs(start + along * ((s + t) / 2.0)) - body.half;
          var axis = 2u;
          if (middle.x >= middle.y && middle.x >= middle.z) {
            axis = 0u;
          } else if (middle.y >= middle.z) {
            axis = 1u;
          }
          // Only what is right under that face touches it: the edge is cut again, to the face
          // itself along its two sides, with no `reach`.
          for (var other = 0u; other < 3u; other++) {
            if (other == axis || abs(along[other]) < 0.000001) {
              continue;
            }
            let one = (-body.half[other] - start[other]) / along[other];
            let two = (body.half[other] - start[other]) / along[other];
            s = max(s, min(one, two));
            t = min(t, max(one, two));
          }
          if (s > t) {
            continue;
          }
          var points = 2u;
          if (t - s < 0.0001) {
            points = 1u;
          }
          for (var end = 0u; end < points; end++) {
            let q = start + along * select(s, t, end == 1u);
            if (abs(q[axis]) - body.half[axis] > reach) {
              continue;
            }
            let way = side(q[axis]);
            let out = -axes[axis] * way; // from the ground to the box, through that face
            let place = slopePlace(normals, counts, out);
            if (place == GROUNDS || counts[place] >= POINTS) {
              continue;
            }
            var onFace = q;
            onFace[axis] = way * body.half[axis];
            let n = counts[place];
            let world = body.position + axes * q;
            if (n == 0u) {
              lifts[place] = groundRise(world) * out.y;
            }
            normals[place] = out;
            let edge = (u32(column) + u32(row) * ground.size.x) * 8u + e * 2u + end;
            setKeys[place][n] = RIDGE_KEYS + (edge & 0x0fffffffu);
            setA[place][n] = onFace;
            setB[place][n] = world - out * lifts[place];
            counts[place] = n + 1u;
          }
        }
      }
    }
  }
  for (var t = 0u; t < GROUNDS; t++) {
    var keys = setKeys[t];
    var pointsA = setA[t];
    var pointsB = setB[t];
    // a round body's contact keeps its force and never the two points that held, as with a wall
    keepSet(first + t, normals[t], counts[t], body.mass, body.shape != BOX, &keys, &pointsA, &pointsB);
    sets[first + t].lift = lifts[t];
  }
}
