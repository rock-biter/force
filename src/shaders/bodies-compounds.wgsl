// How a body made of several parts meets things (decision 118): added to bodies.wgsl in a world
// that has one, and bodies-compounds-none.wgsl in one that has none.
//
// A compound is kept in the texture of the hulls: where it starts, how many parts it has; then
// its moments for 1 kg; the middle and the half sizes of the box that holds it tightly; then
// three texels a part: where the part is and its shape, how it is turned, its half sizes, all as
// the compound sees them.
//
// To meet another body, each part is written as a body of its own in a row that is this
// thread's alone, after the rows of the bodies, and tried as any body is. What two parts find
// is one direction and some points. A compound can touch one neighbour along several
// directions, a ball in a cup along three: so the points are gathered by direction, in up to
// COMPOUND_SETS sets, each in one of the places the list of neighbours keeps for that neighbour.

const COMPOUND_SETS = 4u; // directions two bodies can push each other along, one of them a compound
const COMPOUND_ALIKE = 0.966; // two directions this near, 15 degrees, are one
const COMPOUND_TRIED = 24u; // points a direction gathers from the parts, of which POINTS are kept

struct Part {
  position: vec3f,
  shape: f32,
  turn: vec4f,
  half: vec3f,
}

fn partOf(start: u32, k: u32) -> Part {
  let at = start + HULL_HEAD + 3 * k;
  let first = hullTexel(at);
  return Part(first.xyz, first.w, hullTexel(at + 1), hullTexel(at + 2).xyz);
}

/** How many parts body i has: 1 for a body that is not a compound, itself. */
fn partsOf(i: u32) -> u32 {
  if (bodies[i].shape >= 0) {
    return 1u;
  }
  return u32(hullTexel(compoundOf(bodies[i].shape)).x);
}

/**
 * The row to try part k of body i as: the body's own row if it is not a compound; or the row
 * `spare`, where the part is written as a body, where it is in the world and turned as it is.
 */
fn stage(spare: u32, i: u32, k: u32) -> u32 {
  if (bodies[i].shape >= 0) {
    return i;
  }
  let part = partOf(compoundOf(bodies[i].shape), k);
  var body = bodies[i];
  body.position = bodies[i].position + rotate(bodies[i].turn, part.position);
  body.turn = multiply(bodies[i].turn, part.turn);
  body.half = part.half;
  body.shape = part.shape;
  bodies[spare] = body;
  return spare;
}

/** How two bodies that are not compounds meet: by their shapes. The normal goes from b to a. */
fn partsMeet(
  a: u32,
  b: u32,
  reach: f32,
  keys: ptr<function, array<u32, POINTS>>,
  pointsA: ptr<function, array<vec3f, POINTS>>,
  pointsB: ptr<function, array<vec3f, POINTS>>,
) -> Found {
  let roundA = isRound(bodies[a].shape);
  let roundB = isRound(bodies[b].shape);
  let hullA = bodies[a].shape >= HULL;
  let hullB = bodies[b].shape >= HULL;
  if (roundA && roundB) {
    return roundPair(a, b, reach, keys, pointsA, pointsB);
  }
  if (roundA) {
    if (hullB) {
      return roundHull(a, b, true, reach, keys, pointsA, pointsB);
    }
    return roundBox(a, b, true, reach, keys, pointsA, pointsB);
  }
  if (roundB) {
    if (hullA) {
      return roundHull(b, a, false, reach, keys, pointsA, pointsB);
    }
    return roundBox(b, a, false, reach, keys, pointsA, pointsB);
  }
  if (hullA || hullB) {
    return hullPair(a, b, reach, keys, pointsA, pointsB);
  }
  return boxPair(a, b, reach, keys, pointsA, pointsB);
}

/**
 * A point of contact a part found, as the body the part belongs to sees it. A part that is a
 * ball or a capsule gives a point of its core, and it is kept so: the key of the contact says
 * that the part is round, and `armOf` goes a radius on from it, as for a ball. A body that is
 * not a compound keeps the point as it is.
 */
fn onBody(i: u32, row: u32, local: vec3f) -> vec3f {
  if (row == i) {
    return local;
  }
  let world = bodies[row].position + rotate(bodies[row].turn, local);
  return rotate(conjugate(bodies[i].turn), world - bodies[i].position);
}

/** The radius to count from a point a part keeps: that of a round part of a compound, or 0. */
fn roundPart(i: u32, row: u32) -> f32 {
  return select(0.0, bodies[row].half.x, row != i && isRound(bodies[row].shape));
}

/**
 * The contacts of body i with its neighbour j, one of the two at least a compound: every part
 * of one against every part of the other, and what they find gathered by direction into the
 * sets of the places the list of i keeps for j.
 */
fn compoundPair(i: u32, j: u32, reach: f32) {
  let room = arrayLength(&bodies) / 3;
  let spareA = room + 2 * i;
  let spareB = spareA + 1;
  var normals: array<vec3f, COMPOUND_SETS>;
  var counts: array<u32, COMPOUND_SETS>;
  // what the parts find, for each direction: more than a set holds, the four legs of a table
  // on a floor give 16, so that those kept can be chosen among them all
  var allKeys: array<u32, 96>; // COMPOUND_SETS × COMPOUND_TRIED
  var allA: array<vec3f, 96>;
  var allB: array<vec3f, 96>;
  var allGaps: array<f32, 96>;
  var groups = 0u;
  var keys: array<u32, POINTS>;
  var pointsA: array<vec3f, POINTS>;
  var pointsB: array<vec3f, POINTS>;
  let partsA = partsOf(i);
  let partsB = partsOf(j);
  for (var a = 0u; a < partsA; a++) {
    let rowA = stage(spareA, i, a);
    // a part far from the whole of the other body meets none of its parts
    let whole = length(bodies[rowA].half) + length(bodies[j].half) + reach;
    if (distance(bodies[rowA].position, bodies[j].position) > whole) {
      continue;
    }
    for (var b = 0u; b < partsB; b++) {
      let rowB = stage(spareB, j, b);
      let both = length(bodies[rowA].half) + length(bodies[rowB].half) + reach;
      if (distance(bodies[rowA].position, bodies[rowB].position) > both) {
        continue;
      }
      let found = partsMeet(rowA, rowB, reach, &keys, &pointsA, &pointsB);
      if (found.total == 0) {
        continue;
      }
      // The set of this direction: one that pushes about the same way, or a new one; with no
      // place left for a new one, the one that pushes most nearly the same way.
      var g = 0u;
      var most = -2.0;
      for (var k = 0u; k < groups; k++) {
        let alike = dot(normals[k], found.normal);
        if (alike > most) {
          most = alike;
          g = k;
        }
      }
      if (most < COMPOUND_ALIKE && groups < COMPOUND_SETS) {
        g = groups;
        groups++;
        normals[g] = found.normal;
      }
      for (var p = 0u; p < found.total; p++) {
        if (counts[g] >= COMPOUND_TRIED) {
          break;
        }
        let at = g * COMPOUND_TRIED + counts[g];
        // The key: what the point was to the two parts, in its low 20 bits; whether A's part is
        // round, and B's; which part of A, and of B. Known again by it at the next step, and
        // read by `armOf`.
        let radiusA = roundPart(i, rowA);
        let radiusB = roundPart(j, rowB);
        allKeys[at] = ((keys[p] ^ (keys[p] >> 20)) & 0xfffffu) | (u32(radiusA > 0) << 20) | (u32(radiusB > 0) << 21) | ((a & 15u) << 22) | ((b & 15u) << 26);
        allA[at] = onBody(i, rowA, pointsA[p]);
        allB[at] = onBody(j, rowB, pointsB[p]);
        // how far apart the two points are along the direction: below 0, one in the other
        let worldA = bodies[i].position + rotate(bodies[i].turn, allA[at]);
        let worldB = bodies[j].position + rotate(bodies[j].turn, allB[at]);
        var apart = dot(found.normal, worldA - worldB) - radiusA - radiusB;
        // a body that is a ball or a capsule keeps a point of its core too: its surface is a radius nearer
        apart -= select(0.0, bodies[i].half.x, isRound(bodies[i].shape)) + select(0.0, bodies[j].half.x, isRound(bodies[j].shape));
        allGaps[at] = apart;
        counts[g]++;
      }
    }
  }
  // Each set in one of the places the list keeps for this neighbour, in order. Of the points a
  // direction gathered, POINTS at most: the deepest, then of those about as deep the farthest
  // out along five directions across it, then two more of any depth, as a hull on a wall.
  var g = 0u;
  for (var s = 0u; s < LINKS; s++) {
    if (links[i * LINKS + s] != j) {
      continue;
    }
    let group = min(g, COMPOUND_SETS - 1);
    let tried = select(0u, counts[group], g < groups);
    let first = group * COMPOUND_TRIED;
    let along = directions(rotate(conjugate(bodies[i].turn), normals[group]));
    var chosen: array<u32, POINTS>;
    var most: array<f32, POINTS>;
    var ways: array<vec3f, POINTS>;
    for (var k = 0u; k < POINTS; k++) {
      chosen[k] = NONE;
      most[k] = -1e30;
      let angle = 0.3 + f32(k) * 1.2566371 + select(0.0, 0.6, k >= 6);
      ways[k] = along[1] * cos(angle) + along[2] * sin(angle);
    }
    for (var p = 0u; p < tried; p++) {
      if (-allGaps[first + p] > most[0]) {
        most[0] = -allGaps[first + p];
        chosen[0] = p;
      }
    }
    for (var p = 0u; p < tried; p++) {
      let level = allGaps[first + p] < -most[0] + HULL_LEVEL;
      for (var k = 1u; k < POINTS; k++) {
        let out = dot(allA[first + p], ways[k]);
        if (out > most[k] && (level || k >= 6)) {
          most[k] = out;
          chosen[k] = p;
        }
      }
    }
    var total = 0u;
    for (var k = 0u; k < POINTS; k++) {
      var again = chosen[k] == NONE;
      for (var o = 0u; o < k; o++) {
        again = again || chosen[o] == chosen[k];
      }
      if (again) {
        continue;
      }
      keys[total] = allKeys[first + chosen[k]];
      pointsA[total] = allA[first + chosen[k]];
      pointsB[total] = allB[first + chosen[k]];
      total++;
    }
    // a contact of a compound keeps its force and not the two points that held, as a ball's
    keepSet(i * SLOTS + s, normals[group], total, lighterOf(bodies[i].mass, bodies[j].mass), true, &keys, &pointsA, &pointsB);
    g++;
  }
}

/** How many points part `part` of a compound can touch a wall with: corners, ends of a core, or vertices. */
fn wallPoints(part: Part) -> u32 {
  if (part.shape >= HULL) {
    return min(u32(hullTexel(hullOf(part.shape)).x), HULL_WIDE);
  }
  if (part.shape == BALL) {
    return 1u;
  }
  return select(8u, 2u, part.shape == CAPSULE);
}

/**
 * Point k of a part, in the world: a corner of a box, a vertex of a hull, or for a ball or a
 * capsule an end of its core moved a radius toward the wall.
 */
fn wallPoint(i: u32, part: Part, k: u32, normal: vec3f) -> vec3f {
  var local = cornerOf(k, part.half);
  if (part.shape >= HULL) {
    local = hullTexel(hullOf(part.shape) + HULL_HEAD + k).xyz;
  } else if (isRound(part.shape)) {
    let core = part.half.y - part.half.x;
    local = vec3f(0, select(-core, core, k == 1), 0);
  }
  var world = bodies[i].position + rotate(bodies[i].turn, part.position + rotate(part.turn, local));
  if (isRound(part.shape)) {
    world -= normal * part.half.x;
  }
  return world;
}

/**
 * The points a compound touches a wall with: of all the points of its parts that are near the
 * wall, the deepest, then of those about as deep the farthest out along five directions on the
 * wall, then two more of any depth, as a hull on a wall. Gives how many.
 */
fn compoundWall(
  i: u32,
  plane: vec4f,
  reach: f32,
  keys: ptr<function, array<u32, POINTS>>,
  pointsA: ptr<function, array<vec3f, POINTS>>,
  pointsB: ptr<function, array<vec3f, POINTS>>,
) -> u32 {
  let start = compoundOf(bodies[i].shape);
  let parts = u32(hullTexel(start).x);
  let along = directions(plane.xyz);
  var chosen: array<u32, POINTS>;
  var most: array<f32, POINTS>;
  var ways: array<vec3f, POINTS>;
  for (var s = 0u; s < POINTS; s++) {
    chosen[s] = NONE;
    most[s] = -1e30;
    let angle = 0.3 + f32(s) * 1.2566371 + select(0.0, 0.6, s >= 6);
    ways[s] = along[1] * cos(angle) + along[2] * sin(angle);
  }
  for (var a = 0u; a < parts; a++) {
    let part = partOf(start, a);
    for (var k = 0u; k < wallPoints(part); k++) {
      let gap = dot(plane.xyz, wallPoint(i, part, k, plane.xyz)) + plane.w;
      if (gap < reach && -gap > most[0]) {
        most[0] = -gap;
        chosen[0] = a * 64 + k;
      }
    }
  }
  for (var a = 0u; a < parts * u32(chosen[0] != NONE); a++) {
    let part = partOf(start, a);
    for (var k = 0u; k < wallPoints(part); k++) {
      let point = wallPoint(i, part, k, plane.xyz);
      let gap = dot(plane.xyz, point) + plane.w;
      if (gap >= reach) {
        continue;
      }
      let level = gap < -most[0] + HULL_LEVEL;
      for (var s = 1u; s < POINTS; s++) {
        let out = dot(point, ways[s]);
        if (out > most[s] && (level || s >= 6)) {
          most[s] = out;
          chosen[s] = a * 64 + k;
        }
      }
    }
  }
  var total = 0u;
  for (var s = 0u; s < POINTS; s++) {
    var again = chosen[s] == NONE;
    for (var o = 0u; o < s; o++) {
      again = again || chosen[o] == chosen[s];
    }
    if (again) {
      continue;
    }
    let part = partOf(start, chosen[s] / 64);
    var point = wallPoint(i, part, chosen[s] % 64, plane.xyz);
    // a round part keeps the end of its core, a radius from the wall, and its key says so
    let radius = select(0.0, part.half.x, isRound(part.shape));
    point += plane.xyz * radius;
    (*keys)[total] = (chosen[s] % 64) | (u32(radius > 0) << 20) | ((chosen[s] / 64) << 22);
    (*pointsA)[total] = rotate(conjugate(bodies[i].turn), point - bodies[i].position);
    (*pointsB)[total] = point - (dot(plane.xyz, point) + plane.w) * plane.xyz;
    total++;
  }
  return total;
}

const GAPS = 128u; // points of a compound whose gap is kept between the two rounds of `compoundLowest`

/**
 * For a ground with hills: 8 points of a compound to try against the ground, as a box gives its
 * 8 corners. Of all the points of its parts, the one farthest under the ground or nearest over
 * it (`groundGap`), then of those about as near the farthest out along five directions on the
 * level, then two more wherever they are; a ball or a
 * capsule part is chosen by the point of its surface under each end of its core, and gives
 * that end with its radius. Each as the body sees it, with a number to know it by; one taken
 * twice has NONE the second time.
 */
fn compoundLowest(
  i: u32,
  locals: ptr<function, array<vec3f, 8>>,
  names: ptr<function, array<u32, 8>>,
  radii: ptr<function, array<f32, 8>>,
) {
  let start = compoundOf(bodies[i].shape);
  let parts = u32(hullTexel(start).x);
  var chosen: array<u32, 8>;
  var most: array<f32, 8>;
  var ways: array<vec3f, 8>;
  for (var s = 0u; s < 8u; s++) {
    chosen[s] = 0u;
    most[s] = -1e30;
    let angle = 0.3 + f32(s) * 1.2566371 + select(0.0, 0.6, s >= 6);
    ways[s] = vec3f(cos(angle), 0.0, sin(angle));
  }
  // how far each point is over what is under it, asked once: the first GAPS of them are kept
  var gaps: array<f32, GAPS>;
  var n = 0u;
  for (var a = 0u; a < parts; a++) {
    let part = partOf(start, a);
    for (var k = 0u; k < wallPoints(part); k++) {
      let height = groundGap(wallPoint(i, part, k, UP), bodies[i].position);
      if (n < GAPS) {
        gaps[n] = height;
      }
      n++;
      if (-height > most[0]) {
        most[0] = -height;
        chosen[0] = a * 64 + k;
      }
    }
  }
  n = 0u;
  for (var a = 0u; a < parts; a++) {
    let part = partOf(start, a);
    for (var k = 0u; k < wallPoints(part); k++) {
      let point = wallPoint(i, part, k, UP);
      var gap = 0.0;
      if (n < GAPS) {
        gap = gaps[n];
      } else {
        gap = groundGap(point, bodies[i].position);
      }
      n++;
      let level = gap < -most[0] + HULL_LEVEL;
      for (var s = 1u; s < 8u; s++) {
        let out = dot(point, ways[s]);
        if (out > most[s] && (level || s >= 6)) {
          most[s] = out;
          chosen[s] = a * 64 + k;
        }
      }
    }
  }
  for (var s = 0u; s < 8u; s++) {
    var twice = false;
    for (var o = 0u; o < s; o++) {
      twice = twice || chosen[o] == chosen[s];
    }
    let part = partOf(start, chosen[s] / 64);
    var point = wallPoint(i, part, chosen[s] % 64, UP);
    // a round part gives the end of its core and its radius: its key says so, for `armOf`
    let radius = select(0.0, part.half.x, isRound(part.shape));
    point += UP * radius;
    let key = (chosen[s] % 64) | (u32(radius > 0) << 20) | ((chosen[s] / 64) << 22);
    (*names)[s] = select(key, NONE, twice);
    (*radii)[s] = radius;
    (*locals)[s] = rotate(conjugate(bodies[i].turn), point - bodies[i].position);
  }
}

// The edges of a mesh that does not move against a body of several parts (decision 127): each
// part that is a box or a hull is tried as a body of that shape is, where the part is in the
// world. What it finds is a point of the part, as the part sees it: `keepSpread` writes it as
// the body sees it, told here which part it is.
fn compoundEdges(
  i: u32,
  reach: f32,
  normals: ptr<function, array<vec3f, GROUNDS>>,
  counts: ptr<function, array<u32, GROUNDS>>,
  lifts: ptr<function, array<f32, GROUNDS>>,
  ofMesh: ptr<function, array<u32, GROUNDS>>,
  setKeys: ptr<function, array<array<u32, POINTS>, GROUNDS>>,
  setA: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
  setB: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
) {
  let start = compoundOf(bodies[i].shape);
  let parts = u32(hullTexel(start).x);
  for (var k = 0u; k < parts; k++) {
    let part = partOf(start, k);
    if (isRound(part.shape)) {
      continue; // a ball or a capsule meets edges by its core, with the body's points
    }
    partTried = k;
    partAt = part.position;
    partTurn = part.turn;
    let position = bodies[i].position + rotate(bodies[i].turn, part.position);
    meshEdges(part.shape, HULLS && part.shape >= HULL, position, axesOf(multiply(bodies[i].turn, part.turn)),
      part.half, reach, normals, counts, lifts, ofMesh, setKeys, setA, setB);
  }
  partTried = 0xffffffffu;
}

/**
 * The ridges of a ground with hills against each part that is a box, as `compoundEdges` does
 * with the edges of a mesh.
 */
fn compoundRidges(
  i: u32,
  reach: f32,
  normals: ptr<function, array<vec3f, GROUNDS>>,
  counts: ptr<function, array<u32, GROUNDS>>,
  lifts: ptr<function, array<f32, GROUNDS>>,
  ofMesh: ptr<function, array<u32, GROUNDS>>,
  setKeys: ptr<function, array<array<u32, POINTS>, GROUNDS>>,
  setA: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
  setB: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
) {
  let start = compoundOf(bodies[i].shape);
  let parts = u32(hullTexel(start).x);
  for (var k = 0u; k < parts; k++) {
    let part = partOf(start, k);
    if (part.shape != 0.0) {
      continue; // only a box: a hull has no ridges under it either, when it is a body
    }
    partTried = k;
    partAt = part.position;
    partTurn = part.turn;
    let position = bodies[i].position + rotate(bodies[i].turn, part.position);
    hillRidges(position, axesOf(multiply(bodies[i].turn, part.turn)), part.half, reach,
      normals, counts, lifts, ofMesh, setKeys, setA, setB);
  }
  partTried = 0xffffffffu;
}
