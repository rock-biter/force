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
// each met as a sphere (`groundTouches`). A box is not met yet, and falls through.

const CORE_POINTS = 5u; // points along the core of a capsule that are tried, at most

/** The sets of contacts of a body with the ground, written anew: GROUNDS of them, some empty. */
fn findGround(i: u32) {
  let body = bodies[i];
  let first = i * SLOTS + LINKS + WALLS;
  // A body that has not moved keeps them as they were one step ago: the ground never does.
  if (unmoved(first, i, NONE)) {
    for (var t = 0u; t < GROUNDS; t++) {
      copySet(first + t);
    }
    return;
  }
  var normals: array<vec3f, GROUNDS>;
  var counts: array<u32, GROUNDS>;
  var setKeys: array<array<u32, POINTS>, GROUNDS>;
  var setA: array<array<vec3f, POINTS>, GROUNDS>;
  var setB: array<array<vec3f, POINTS>, GROUNDS>;
  // A slope keeps the place it had one step ago, and so what its contacts remember: the places
  // begin with the normals they had.
  for (var t = 0u; t < GROUNDS; t++) {
    let old = oldSets[first + t];
    counts[t] = 0u;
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
      var touches = groundTouches(point, radius + reach);
      for (var m = 0u; m < touches.count; m++) {
        let touch = touches.list[m];
        // the place of this slope: the one with its normal; or one never used; or one whose
        // slope is touched no more
        var place = GROUNDS;
        for (var t = 0u; t < GROUNDS; t++) {
          if (place == GROUNDS && dot(normals[t], touch.normal) > GROUND_SAME) {
            place = t;
          }
        }
        for (var t = 0u; t < GROUNDS; t++) {
          if (place == GROUNDS && dot(normals[t], normals[t]) < 0.5) {
            place = t;
          }
        }
        for (var t = 0u; t < GROUNDS; t++) {
          if (place == GROUNDS && counts[t] == 0u) {
            place = t;
          }
        }
        if (place == GROUNDS || counts[place] >= POINTS) {
          continue;
        }
        let n = counts[place];
        normals[place] = touch.normal;
        setKeys[place][n] = k;
        setA[place][n] = vec3f(0.0, along, 0.0);
        // the point of the ground under this point of the core, along the way out: how far the
        // core is from the ground there, which is less than 0 for one that is under it
        setB[place][n] = point - touch.normal * (radius + reach - touch.overlap);
        counts[place] = n + 1u;
      }
    }
  }
  for (var t = 0u; t < GROUNDS; t++) {
    var keys = setKeys[t];
    var pointsA = setA[t];
    var pointsB = setB[t];
    keepSet(first + t, normals[t], counts[t], body.mass, true, &keys, &pointsA, &pointsB);
  }
}
