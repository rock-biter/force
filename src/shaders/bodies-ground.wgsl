// Rigid bodies on a ground with hills (decisions 104 to 106), and on a mesh that does not move
// (decision 123). Added to bodies.wgsl, after particles/ground.wgsl and particles/mesh.wgsl or
// what stands for it, in a world that has either; bodies-ground-none.wgsl is added in the others.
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

// How far behind a face of a mesh a point of a body may be and still be put back in front of it,
// beside its radius and how far it goes in a step: more, and it is on the other side of the mesh.
const MESH_SLOP = 0.02;
const CORE_POINTS = 5u; // points along the core of a capsule that are tried, at most
const BOX_SPAN = 8;     // squares along x and along z under a box whose ridges are tried, at most
const MESH_CROSSED = 0x04000000u; // in the key of a contact: an edge of a mesh crossed by an edge of the box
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

// The slopes of the ground a body keeps contacts with, GROUNDS at most, of all those its points
// touch. First the slope each point is deepest in, the deepest of them: so that every point
// that touches the ground is held by it, as far as there are places. Then the others, while
// there is room. In a pit a capsule, or the corners of a box, are near more slopes than a body
// has places for: with the first ones found, in the order they came, some points were held by
// several slopes and others by none, and the body went through the ground. Each keeps the bit
// that says it is a face of a mesh that does not move, and not a slope of the ground.
fn slopesKept(found: ptr<function, array<Touches, 8>>, points: u32) -> Touches {
  var kept: Touches;
  kept.count = 0u;
  for (var k = 0u; k < points; k++) {
    var those = (*found)[k];
    var best = Touch(vec3f(0.0), 0.0);
    var mesh = false;
    for (var m = 0u; m < those.count; m++) {
      if (those.list[m].overlap > best.overlap) {
        best = those.list[m];
        mesh = (those.mesh & (1u << m)) != 0u;
      }
    }
    keepFrom(&kept, best, mesh);
  }
  for (var k = 0u; k < points; k++) {
    for (var m = 0u; m < (*found)[k].count; m++) {
      if (kept.count < 4u) {
        keepFrom(&kept, (*found)[k].list[m], ((*found)[k].mesh & (1u << m)) != 0u);
      }
    }
  }
  return kept;
}

// What the materials of a body and of the mesh are to each other, their friction in x and their
// bounce in y: the material of the mesh is kept after that of the ground, the last of the rows.
fn meshMix(owner: u32) -> vec2f {
  let mine = min(u32(bodies[owner].row), MATERIALS - 1u);
  return materials.pairs[mine * MATERIALS + min(params.wallRows[1].w, MATERIALS - 1u)].xy;
}

// Which of the slopes kept a touch with this way out belongs to: the first within 5° of it, or
// 4 if it is of none of them.
fn slopeOf(kept: Touches, normal: vec3f) -> u32 {
  var those = kept;
  for (var k = 0u; k < those.count; k++) {
    if (dot(those.list[k].normal, normal) > GROUND_SAME) {
      return k;
    }
  }
  return 4u;
}

// One more contact for a place: after those it has, while there is room. In a place that is
// full, the two points nearest each other are found, among its own and the new one, and one
// of the two is left out: a box on a rail cut in many short edges has more ends of edges
// under it than a place holds, and with the first ones found, all on one side of the rail,
// the box tipped off the other. `a` is the body's point, as the body sees it; `b` the
// ground's, in the world.
//
// For a part of a body of several parts, `a` comes as the part sees it and is written as the
// body does, and the key takes the part's number: bodies-compounds.wgsl says which part is
// tried, in `partTried`, `partAt` and `partTurn` of bodies.wgsl.
fn keepSpread(
  place: u32,
  name: u32,
  point: vec3f,
  b: vec3f,
  counts: ptr<function, array<u32, GROUNDS>>,
  setKeys: ptr<function, array<array<u32, POINTS>, GROUNDS>>,
  setA: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
  setB: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
) {
  var key = name;
  var a = point;
  if (partTried != 0xffffffffu) {
    a = partAt + rotate(partTurn, point);
    // the edge's number in the low bits, whether it was crossed, the part; and the bits that
    // say "a round part" left at 0 (`armOf`)
    key = (name & 0x0c0fffffu) | ((partTried & 15u) << 22u);
  }
  var at = (*counts)[place];
  if (at < POINTS) {
    (*counts)[place] = at + 1u;
  } else {
    var least = 1e30;
    for (var i = 0u; i < POINTS; i++) {
      let far = distance((*setA)[place][i], a);
      if (far < least) {
        least = far;
        at = POINTS; // the new one is one of the two nearest: it is the one left out
      }
      for (var j = 0u; j < i; j++) {
        let between = distance((*setA)[place][i], (*setA)[place][j]);
        if (between < least) {
          least = between;
          at = i;
        }
      }
    }
    if (at == POINTS) {
      return;
    }
  }
  (*setKeys)[place][at] = key;
  (*setA)[place][at] = a;
  (*setB)[place][at] = b;
}

// An edge of a mesh against an edge of a box: a crate that lands on one of its edges across a
// rail, or across the ridge of a roof. No face of the box is over the mesh's edge there, which
// goes in under one face and out under the next, and no corner touches. `start` and `along`
// are the edge as the box sees it. It gives true, and one contact, where the two edges cross.
//
// By the directions the two can be parted along (separating axes): out of each face of the box,
// and across the mesh's edge and each of the three directions of the box's edges. Along each,
// how far apart they are, less than 0 when one is in the other; the one they are least in is
// where they touch. A face wins unless an edge is clearly better, by MESH_SLOP: a crate flat on
// a table is held by its face.
fn edgeOnEdge(
  start: vec3f,
  along: vec3f,
  edge: u32,
  position: vec3f,
  axes: mat3x3f,
  half: vec3f,
  reach: f32,
  normals: ptr<function, array<vec3f, GROUNDS>>,
  counts: ptr<function, array<u32, GROUNDS>>,
  lifts: ptr<function, array<f32, GROUNDS>>,
  ofMesh: ptr<function, array<u32, GROUNDS>>,
  setKeys: ptr<function, array<array<u32, POINTS>, GROUNDS>>,
  setA: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
  setB: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
) -> bool {
  let span = length(along);
  // Out of a face: only of one the edge runs along, rising less than MESH_SLOP over the length
  // of the box. An edge that leans on a face goes in under it and out under the next, however
  // short the piece of it at hand: its line is what is measured, across the box's edges.
  let end = start + along;
  let outOf = max(min(start, end) - half, -max(start, end) - half);
  let across = 2.0 * max(half.x, max(half.y, half.z));
  var byFace = -1e30;
  for (var k = 0u; k < 3u; k++) {
    if (abs(along[k]) * across <= MESH_SLOP * span) {
      byFace = max(byFace, outOf[k]);
    }
  }
  var apart = -1e30;
  var way = vec3f(0.0); // from the box to the mesh's edge
  var which = 3u;
  for (var k = 0u; k < 3u; k++) {
    var own = vec3f(0.0);
    own[k] = 1.0;
    var over = cross(along, own);
    let size = length(over);
    if (size < 0.05 * span) {
      continue; // the two run nearly the same way: they do not cross
    }
    over /= size;
    let far = dot(over, start);
    let gap = abs(far) - dot(abs(over), half);
    if (gap > apart) {
      apart = gap;
      way = over * side(far);
      which = k;
    }
  }
  // A face holds it; or the two are too far to touch; or the line goes deep through the box,
  // and is no edge resting on an edge: the end of an edge inside a face, the top of a spike.
  let deep = 0.5 * min(half.x, min(half.y, half.z));
  if (which == 3u || apart <= byFace + MESH_SLOP || apart > reach || apart < -deep) {
    return false;
  }
  // The edge of the box nearest the mesh's: along `which`, at the corner farthest that way.
  var corner = vec3f(side(way.x), side(way.y), side(way.z)) * half;
  corner[which] = 0.0;
  // Where the two lines are nearest: u along the mesh's edge, v along the box's.
  let between = start - corner;
  let u = (along[which] * between[which] - dot(along, between)) / (span * span - along[which] * along[which]);
  let v = along[which] * u + between[which];
  if (u < 0.0 || u > 1.0 || abs(v) > half[which]) {
    // They cross beyond an end: on the next piece of the mesh's edge, which will say so, or
    // past a corner of the box, which is tried as a point. This piece pushes nothing.
    return true;
  }
  let out = -(axes * way); // from the mesh to the box
  let place = slopePlace(*normals, *counts, out);
  if (place == GROUNDS) {
    return true;
  }
  if ((*counts)[place] == 0u) {
    (*lifts)[place] = 0.0;
    (*ofMesh)[place] = 1u;
  }
  corner[which] = v;
  (*normals)[place] = out;
  keepSpread(place, RIDGE_KEYS + ((edge | MESH_CROSSED) & 0x0fffffffu), corner,
    position + axes * (start + along * u), counts, setKeys, setA, setB);
  return true;
}

// An edge of the ground under a box: a ridge of a ground with hills, or an edge that counts of a
// mesh that does not move. The part of it inside the box pushes, with its two ends, the face of
// the box it is under: where the ground comes up into a face between its corners, the corners
// touch nothing. `begin` and `finish` are its ends in the world; `edge` is a number of its own, for
// the keys of its two contacts, and `mesh` says it is of the mesh.
fn edgeOnBox(
  begin: vec3f,
  finish: vec3f,
  edge: u32,
  mesh: bool,
  position: vec3f,
  axes: mat3x3f,
  half: vec3f,
  reach: f32,
  normals: ptr<function, array<vec3f, GROUNDS>>,
  counts: ptr<function, array<u32, GROUNDS>>,
  lifts: ptr<function, array<f32, GROUNDS>>,
  ofMesh: ptr<function, array<u32, GROUNDS>>,
  setKeys: ptr<function, array<array<u32, POINTS>, GROUNDS>>,
  setA: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
  setB: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
) {
  let room = half + reach;
  // The edge as the box sees it, and the part of it inside the box grown by `reach`: from s to
  // t along it, cut by each pair of faces in turn.
  let start = (begin - position) * axes;
  let along = (finish - position) * axes - start;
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
    return;
  }
  if (mesh && edgeOnEdge(start, along, edge, position, axes, half, reach, normals, counts, lifts, ofMesh, setKeys, setA, setB)) {
    return;
  }
  // The face of the box this part of the edge is under: the one its middle is least far inside,
  // or farthest outside.
  let middle = abs(start + along * ((s + t) / 2.0)) - half;
  var axis = 2u;
  if (middle.x >= middle.y && middle.x >= middle.z) {
    axis = 0u;
  } else if (middle.y >= middle.z) {
    axis = 1u;
  }
  // Only what is right under that face touches it: the edge is cut again, to the face itself
  // along its two sides, with no `reach`. An edge of a mesh still outside that face must be
  // well within it, not along its rim: a crate that slides on a table toward the table's edge
  // has that edge ahead of its front face and level with its bottom, and the edge would stop
  // it there, where it is about to pass under the bottom (a ghost collision).
  let within = half - select(0.0, MESH_SLOP, mesh && middle[axis] > 0.0);
  for (var other = 0u; other < 3u; other++) {
    if (other == axis) {
      continue;
    }
    if (abs(along[other]) < 0.000001) {
      if (mesh && abs(start[other]) > within[other]) {
        s = 2.0; // an edge of a mesh that runs along the rim of that face, or beside it
      }
      continue;
    }
    let one = (-within[other] - start[other]) / along[other];
    let two = (within[other] - start[other]) / along[other];
    s = max(s, min(one, two));
    t = min(t, max(one, two));
  }
  if (s > t) {
    return;
  }
  var points = 2u;
  if (t - s < 0.0001) {
    points = 1u;
  }
  for (var end = 0u; end < points; end++) {
    let q = start + along * select(s, t, end == 1u);
    if (abs(q[axis]) - half[axis] > reach) {
      continue;
    }
    let way = side(q[axis]);
    let out = -axes[axis] * way; // from the ground to the box, through that face
    let place = slopePlace(*normals, *counts, out);
    // a place that is full: for the hills, nothing more; for a mesh, see `keepSpread`
    if (place == GROUNDS || (!mesh && (*counts)[place] >= POINTS)) {
      continue;
    }
    var onFace = q;
    onFace[axis] = way * half[axis];
    let world = position + axes * q;
    if ((*counts)[place] == 0u) {
      // a mesh never moves; a ground with hills may
      (*lifts)[place] = select(groundRise(world) * out.y, 0.0, mesh);
      (*ofMesh)[place] = u32(mesh);
    }
    (*normals)[place] = out;
    keepSpread(place, RIDGE_KEYS + ((edge + end) & 0x0fffffffu), onFace,
      world - out * (*lifts)[place], counts, setKeys, setA, setB);
  }
}

// The ridges of a ground with hills under a box. The squares its shadow falls on, and for each
// the three edges of its triangle a b d: with those of the squares around, every edge once.
fn hillRidges(
  position: vec3f,
  axes: mat3x3f,
  half: vec3f,
  reach: f32,
  normals: ptr<function, array<vec3f, GROUNDS>>,
  counts: ptr<function, array<u32, GROUNDS>>,
  lifts: ptr<function, array<f32, GROUNDS>>,
  ofMesh: ptr<function, array<u32, GROUNDS>>,
  setKeys: ptr<function, array<array<u32, POINTS>, GROUNDS>>,
  setA: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
  setB: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
) {
  let spread = abs(axes[0]) * half.x + abs(axes[1]) * half.y + abs(axes[2]) * half.z + reach;
  let lowest = position.y - spread.y;
  let low = max(vec2i(floor((position.xz - spread.xz - ground.origin) / ground.cell)), vec2i(0));
  let far = vec2i(floor((position.xz + spread.xz - ground.origin) / ground.cell));
  let high = min(min(far, vec2i(ground.size) - 2), low + BOX_SPAN - 1);
  // A box above all the ground under it has no ridge to try. The tops say the highest point two
  // rows and two columns around each (decision 108): every fourth point of the shadow is read.
  var above = true;
  for (var row = low.y; row <= high.y + 4; row += 4) {
    for (var column = low.x; column <= high.x + 4; column += 4) {
      let near = min(vec2i(column, row), min(high + 1, vec2i(ground.size) - 1));
      above = above && lowest > textureLoad(tops, near, 0).r;
    }
  }
  if (above) {
    return;
  }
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
        let edge = (u32(column) + u32(row) * ground.size.x) * 8u + e * 2u;
        edgeOnBox(ends[e], ends[e + 1u], edge, false, position, axes, half, reach,
          normals, counts, lifts, ofMesh, setKeys, setA, setB);
      }
    }
  }
}

// How far from a point of a compound the mesh is asked for, in meters, when its points are
// chosen: at 0.1 the question cost a beam of 16 parts as much as all the rest of its step.
const GAP_REACH = 0.03;
const GAP_FAR = 1000.0; // what the height of a point with nothing under it is counted from

/**
 * How far a point is over what is under it: over a ground with hills, along the normal of the
 * triangle there; over a mesh, from the face it is nearest to or deepest behind, within GAP_REACH
 * (`center` is of the body, which says the side of a face it is on). With neither, its height
 * from far above, so that any point with something under it comes first. A body of several
 * parts chooses its 8 points by it (decisions 129, 131): by height alone, the legs of a beam in
 * a hollow were chosen and those on the bumps were not.
 */
fn groundGap(point: vec3f, center: vec3f) -> f32 {
  var gap = GAP_FAR + point.y;
  let under = groundUnder(point);
  if (under.y > 0.0) {
    gap = dot(point, under.xyz) - under.w;
  }
  if (MESHED) {
    var touched: Touches;
    touched.count = 0u;
    touched.mesh = 0u;
    meshTouches(&touched, point, GAP_REACH, MESH_SLOP, center);
    for (var t = 0u; t < touched.count; t++) {
      gap = min(gap, GAP_REACH - touched.list[t].overlap);
    }
  }
  return gap;
}

/** The sets of contacts of a body with the ground, written anew: GROUNDS of them, some empty. */
fn findGround(i: u32) {
  let body = bodies[i];
  let first = i * SLOTS + LINKS + WALLS;
  // A body that has not moved keeps them as they were one step ago, unless the ground was
  // given other heights since (decision 108): the higher bits of `grounds` say so.
  if ((params.grounds >> 8u) == 0u && unmoved(first, i, NONE)) {
    for (var t = 0u; t < GROUNDS; t++) {
      // In a world with a mesh a set is with the ground or with the mesh, and nothing in it
      // says which: it keeps the friction and the bounce it had, and not those of the ground,
      // which `copySet` reads again. A sign on the 0 of its `lift` was tried as the mark: the
      // arithmetic of a GPU does not keep the sign of a zero.
      let before = oldSets[first + t].mix;
      copySet(first + t);
      if (MESHED) {
        sets[first + t].mix = before;
      }
    }
    return;
  }
  var normals: array<vec3f, GROUNDS>;
  var counts: array<u32, GROUNDS>;
  // how far each slope goes along its normal in this step: more than 0 only for a ground that moves
  var lifts: array<f32, GROUNDS>;
  // which of them are with a mesh that does not move: 1, and 0 for a slope of the ground
  var ofMesh: array<u32, GROUNDS>;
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
  if (isRound(body.shape) && body.kinematic == 0) {
    let radius = body.half.x;
    let core = coreOf(i);
    let axis = rotate(body.turn, UP);
    // as near as a wall is found: a margin, and how far the body goes in a step
    let reach = MARGIN + length(body.velocity) * params.step;
    var points = 1u;
    if (core > 0.0) {
      points = clamp(u32(ceil(core / radius)) + 1u, 2u, CORE_POINTS);
    }
    // What each point of the core touches, first; then the slopes that are kept (`slopesKept`).
    var found: array<Touches, 8>;
    for (var k = 0u; k < points; k++) {
      var along = 0.0;
      if (points > 1u) {
        along = core * (2.0 * f32(k) / f32(points - 1u) - 1.0);
      }
      // a body can be wider than a square of the ground: more squares, and no short way out
      var touched = groundTouchesIn(body.position + axis * along, radius + reach, GROUND_SPAN_WIDE);
      // and the faces of a mesh that does not move, with them
      meshTouches(&touched, body.position + axis * along, radius + reach, radius + reach - MARGIN + MESH_SLOP, body.position);
      found[k] = touched;
    }
    let deepest = slopesKept(&found, points);
    // A place for each slope kept, once: the one it had a step ago, or a free one. Its touches
    // all go there, with its normal: given a place each as they came, touches a few degrees
    // apart took all the places, and the last point of a capsule, under the ground, had none.
    var places: array<u32, 5>;
    var marks: array<u32, GROUNDS>;
    places[4] = GROUNDS;
    for (var j = 0u; j < 4u; j++) {
      places[j] = GROUNDS;
      if (j < deepest.count) {
        places[j] = slopePlace(normals, marks, deepest.list[j].normal);
        if (places[j] != GROUNDS) {
          normals[places[j]] = deepest.list[j].normal;
          marks[places[j]] = 1u;
          ofMesh[places[j]] = (deepest.mesh >> j) & 1u;
        }
      }
    }
    for (var k = 0u; k < points; k++) {
      var along = 0.0;
      if (points > 1u) {
        along = core * (2.0 * f32(k) / f32(points - 1u) - 1.0);
      }
      let point = body.position + axis * along;
      for (var m = 0u; m < found[k].count; m++) {
        let touch = found[k].list[m];
        let place = places[slopeOf(deepest, touch.normal)];
        if (place == GROUNDS || counts[place] >= POINTS) {
          continue;
        }
        let n = counts[place];
        if (n > 0u && setKeys[place][n - 1u] == k) {
          continue; // this point is on that slope already, by a touch a few degrees from this one
        }
        if (n == 0u) {
          // a mesh never moves
          lifts[place] = groundRise(point) * touch.normal.y * f32(1u - ofMesh[place]);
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
  if (!isRound(body.shape) && body.kinematic == 0) {
    let axes = axesOf(body.turn);
    let reach = MARGIN + length(body.velocity) * params.step;
    // Its corners, each a sphere of no radius: within `reach` of the ground, or under it. As for
    // a capsule: what each touches first, then the slopes that are kept.
    // A hull (decision 114): in the place of the corners, 8 of its vertices, each known by its
    // number. The ridges of the ground are not tried against it.
    let hulled = HULLS && body.shape >= HULL;
    var locals: array<vec3f, 8>;
    var names: array<u32, 8>;
    for (var k = 0u; k < 8u; k++) {
      locals[k] = cornerOf(k, body.half);
      names[k] = k;
    }
    if (hulled) {
      // As on a wall: the lowest vertex; then, of those about as low, the farthest out along
      // five directions on the level, which are what it stands on; then two more of any height.
      // By how high they are, not by how near the ground: a ground with hills is found after.
      let start = hullOf(body.shape);
      let vertices = u32(hullTexel(start).x);
      var chosen: array<u32, 8>;
      var most: array<f32, 8>;
      var ways: array<vec3f, 8>;
      for (var k = 0u; k < 8u; k++) {
        chosen[k] = 0u;
        most[k] = -1e30;
        let angle = 0.3 + f32(k) * 1.2566371 + select(0.0, 0.6, k >= 6);
        ways[k] = vec3f(cos(angle), 0.0, sin(angle));
      }
      for (var v = 0u; v < vertices; v++) {
        let height = rotate(body.turn, hullTexel(start + HULL_HEAD + v).xyz).y;
        if (-height > most[0]) {
          most[0] = -height;
          chosen[0] = v;
        }
      }
      for (var v = 0u; v < vertices; v++) {
        let turned = rotate(body.turn, hullTexel(start + HULL_HEAD + v).xyz);
        let level = turned.y < -most[0] + HULL_LEVEL;
        for (var k = 1u; k < 8u; k++) {
          let out = dot(turned, ways[k]);
          if (out > most[k] && (level || k >= 6)) {
            most[k] = out;
            chosen[k] = v;
          }
        }
      }
      for (var k = 0u; k < 8u; k++) {
        // a vertex taken twice counts once: the second time it has no name, and gives no contact
        var twice = false;
        for (var o = 0u; o < k; o++) {
          twice = twice || chosen[o] == chosen[k];
        }
        names[k] = select(chosen[k], NONE, twice);
        locals[k] = hullTexel(start + HULL_HEAD + chosen[k]).xyz;
      }
    }
    // A body made of several parts: 8 points of its parts (bodies-compounds.wgsl).
    let parted = COMPOUNDS && body.shape < 0;
    // A point of a part that is a ball or a capsule is of its core, with the part's radius
    // around it, as a round body's is: 0 for a corner.
    var radii: array<f32, 8>;
    if (parted) {
      compoundLowest(i, &locals, &names, &radii);
    }
    var found: array<Touches, 8>;
    for (var k = 0u; k < 8u; k++) {
      var touched = groundTouches(body.position + rotate(body.turn, locals[k]), radii[k] + reach);
      meshTouches(&touched, body.position + rotate(body.turn, locals[k]), radii[k] + reach, radii[k] + reach - MARGIN + MESH_SLOP, body.position);
      found[k] = touched;
    }
    let deepest = slopesKept(&found, 8u);
    var places: array<u32, 5>;
    var marks: array<u32, GROUNDS>;
    places[4] = GROUNDS;
    for (var j = 0u; j < 4u; j++) {
      places[j] = GROUNDS;
      if (j < deepest.count) {
        places[j] = slopePlace(normals, marks, deepest.list[j].normal);
        if (places[j] != GROUNDS) {
          normals[places[j]] = deepest.list[j].normal;
          marks[places[j]] = 1u;
          ofMesh[places[j]] = (deepest.mesh >> j) & 1u;
        }
      }
    }
    for (var k = 0u; k < 8u; k++) {
      if (names[k] == NONE) {
        continue; // a vertex of a hull taken twice
      }
      let local = locals[k];
      let corner = body.position + rotate(body.turn, local);
      for (var m = 0u; m < found[k].count; m++) {
        let touch = found[k].list[m];
        let place = places[slopeOf(deepest, touch.normal)];
        if (place == GROUNDS || counts[place] >= POINTS) {
          continue;
        }
        let n = counts[place];
        if (n > 0u && setKeys[place][n - 1u] == names[k]) {
          continue; // this corner is on that slope already, by a touch a few degrees from this one
        }
        if (n == 0u) {
          lifts[place] = groundRise(corner) * touch.normal.y * f32(1u - ofMesh[place]);
        }
        setKeys[place][n] = names[k];
        setA[place][n] = local;
        setB[place][n] = corner - touch.normal * (radii[k] + reach - touch.overlap + lifts[place]);
        counts[place] = n + 1u;
      }
    }
    // The ridges of the ground under it: under a box, and under each part of a body of several
    // parts that is a box (decision 130). None for a hull: its faces are not those of the box around it.
    if (!hulled && !parted) {
      hillRidges(body.position, axes, body.half, reach, &normals, &counts, &lifts, &ofMesh, &setKeys, &setA, &setB);
    }
    if (parted) {
      compoundRidges(i, reach, &normals, &counts, &lifts, &ofMesh, &setKeys, &setA, &setB);
    }
    // And the edges of a mesh that does not move (decision 124): those that count, each once.
    if (MESHED && !parted) {
      meshEdges(body.shape, hulled, body.position, axes, body.half, reach,
        &normals, &counts, &lifts, &ofMesh, &setKeys, &setA, &setB);
    }
    // For a body of several parts, against the faces of each part that is a box or a hull.
    if (MESHED && parted) {
      compoundEdges(i, reach, &normals, &counts, &lifts, &ofMesh, &setKeys, &setA, &setB);
    }
  }
  for (var t = 0u; t < GROUNDS; t++) {
    var keys = setKeys[t];
    var pointsA = setA[t];
    var pointsB = setB[t];
    // a round body's contact keeps its force and never the two points that held, as with a wall
    keepSet(first + t, normals[t], counts[t], body.mass, isRound(body.shape), &keys, &pointsA, &pointsB);
    sets[first + t].lift = lifts[t];
    // a face of the mesh: its own material, not the ground's
    if (ofMesh[t] == 1u && counts[t] > 0u) {
      sets[first + t].mix = meshMix(i);
    }
  }
}
