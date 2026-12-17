// How a convex hull meets another hull, or a box (decision 114): added to bodies.wgsl in a world
// that has a hull, and bodies-hulls-none.wgsl in one that has none.
//
// The two are tried along the directions of their faces and of the pairs of their edges, as two
// boxes are along 15: the one along which they are least far in, or farthest apart, is how they
// meet. Then a face of one is cut along the outline of a face of the other, or two edges give
// the one point where they pass nearest. A box is taken for a hull too: the cube of half side 1
// that the texture of the hulls begins with, stretched to the box's half sizes.
//
// Most pairs of edges are skipped by a quick test on the four faces around them: two edges can be
// what touches only if, on the ball of all directions, the arc between the normals of the faces
// of one crosses the arc between those of the other, turned about. From the talk of Dirk
// Gregorius, "The Separating Axis Test between Convex Polyhedra" (GDC 2013), as three-avbd uses
// it; studied there, and written here in our own way.

const HULL_VERTICES = 32u; // the most a hull has, as in hull.ts
const HULL_FACES = 60u; // the most faces 32 vertices can make
const HULL_EDGES = 90u; // and the most edges
const HULL_CUT = 64u; // corners an outline can have while it is cut
const HULL_PAST = 64u; // two numbers a vertex: a bit for each face of the other solid

// The lists of a pair are spread over three functions, hullPair, edgesMeet and facesMeet: a
// function may hold 8192 bytes of variables and no more, by the rules of the language, and
// Safari refuses one that holds more.

// A box or a hull, as one thing: where its lists start in the texture, and for a box its half
// sizes, which stretch the cube there.
struct Solid {
  start: u32,
  scale: vec3f,
  box: bool,
  vertices: u32,
  faces: u32,
  edges: u32,
  planes: u32, // where the planes of its faces start in the texture
  loops: u32, // where, for each face, the place and the number of its corners
  corners: u32, // where the corners of its faces, four a texel
  sides: u32, // where its edges
}

fn solidOf(j: u32) -> Solid {
  var solid: Solid;
  solid.box = bodies[j].shape < HULL;
  solid.start = select(hullOf(bodies[j].shape), 0u, solid.box);
  solid.scale = select(vec3f(1), bodies[j].half, solid.box);
  let head = vec4u(hullTexel(solid.start));
  solid.vertices = min(head.x, HULL_VERTICES);
  solid.faces = min(head.y, HULL_FACES);
  solid.edges = min(head.z, HULL_EDGES);
  solid.planes = solid.start + HULL_HEAD + head.x;
  solid.loops = solid.planes + head.y;
  solid.corners = solid.loops + head.y;
  solid.sides = solid.corners + (head.w + 3) / 4;
  return solid;
}

/** The plane of face f of a solid, as the solid sees it: its normal, and how far out it is. */
fn planeOf(solid: Solid, f: u32) -> vec4f {
  let plane = hullTexel(solid.planes + f);
  // a box: the face of the cube, as far out as the box reaches that way
  return vec4f(plane.xyz, select(plane.w, dot(abs(plane.xyz), solid.scale), solid.box));
}

/** Corner k of face f of a solid, as the number of a vertex. */
fn cornerAt(solid: Solid, first: u32, k: u32) -> u32 {
  let place = first + k;
  return u32(hullTexel(solid.corners + place / 4)[place % 4]);
}

/** An edge as one number: its two ends and its two faces, 8 bits each. */
fn packEdge(edge: vec4u) -> u32 {
  return edge.x | (edge.y << 8) | (edge.z << 16) | (edge.w << 24);
}

// How an edge of A and an edge of B meet: how far apart along the direction at right angles to
// both, that direction, out of A, and the two edges as packEdge writes them.
struct EdgesMet {
  apart: f32,
  axis: vec3f,
  edgeA: u32,
  edgeB: u32,
}

/**
 * The pair of edges, one of A and one of B, that are farthest apart, or least far in: all as A
 * sees it, with B's center at `offset`.
 */
fn edgesMeet(
  a: Solid,
  b: Solid,
  offset: vec3f,
  va: ptr<function, array<vec3f, HULL_VERTICES>>,
  vb: ptr<function, array<vec3f, HULL_VERTICES>>,
  pa: ptr<function, array<vec4f, HULL_FACES>>,
  pb: ptr<function, array<vec4f, HULL_FACES>>,
  pastA: ptr<function, array<u32, HULL_PAST>>,
  pastB: ptr<function, array<u32, HULL_PAST>>,
) -> EdgesMet {
  // Only the edges that look at the other solid and are near it are tried: one whose two faces
  // both look away from where the other is cannot be what touches it, nor one that is farther
  // from it than two things that touch within the step can be. Each solid's edges are sifted into a
  // short list first, since what a pair costs is how many times the loops below go round:
  // leaving a round early saves nothing on a GPU, where the threads of a group go together.
  let toB = normalize(offset + vec3f(0, 1e-9, 0));
  var ea: array<u32, HULL_EDGES>;
  var eb: array<u32, HULL_EDGES>;
  var turnB: array<vec3f, HULL_EDGES>;
  var edgesA = 0u;
  for (var e = 0u; e < a.edges; e++) {
    let edge = vec4u(hullTexel(a.sides + e));
    // not an edge whose two ends are both past one face of B by more than the reach: the whole
    // edge is then that far from B, and cannot be what touches it
    let far = ((*pastA)[2 * edge.x] & (*pastA)[2 * edge.y]) | ((*pastA)[2 * edge.x + 1] & (*pastA)[2 * edge.y + 1]);
    if (far == 0 && max(dot((*pa)[edge.z].xyz, toB), dot((*pa)[edge.w].xyz, toB)) > 0) {
      ea[edgesA] = packEdge(edge);
      edgesA++;
    }
  }
  var edgesB = 0u;
  for (var e = 0u; e < b.edges; e++) {
    let edge = vec4u(hullTexel(b.sides + e));
    let far = ((*pastB)[2 * edge.x] & (*pastB)[2 * edge.y]) | ((*pastB)[2 * edge.x + 1] & (*pastB)[2 * edge.y + 1]);
    if (far == 0 && min(dot((*pb)[edge.z].xyz, toB), dot((*pb)[edge.w].xyz, toB)) < 0) {
      eb[edgesB] = packEdge(edge);
      // B's two faces are taken turned about, as they are on what is left of A when B is taken
      // away: the direction that turns one into the other is then the same as for B itself
      turnB[edgesB] = cross((*pb)[edge.w].xyz, (*pb)[edge.z].xyz);
      edgesB++;
    }
  }
  var met: EdgesMet;
  met.apart = -1e30;
  for (var x = 0u; x < edgesA; x++) {
    let tail = (*va)[ea[x] & 0xff];
    let alongA = (*va)[(ea[x] >> 8) & 0xff] - tail;
    let left = (*pa)[(ea[x] >> 16) & 0xff].xyz;
    let right = (*pa)[ea[x] >> 24].xyz;
    let turnA = cross(right, left);
    for (var y = 0u; y < edgesB; y++) {
      // the arc of B's two faces must cross the plane of A's arc, and the other way round
      let c = -(*pb)[(eb[y] >> 16) & 0xff].xyz;
      let d = -(*pb)[eb[y] >> 24].xyz;
      let cba = dot(c, turnA);
      if (cba * dot(d, turnA) >= 0) {
        continue;
      }
      let bdc = dot(right, turnB[y]);
      if (dot(left, turnB[y]) * bdc >= 0 || cba * bdc <= 0) {
        continue; // the two arcs do not cross: these edges cannot be what touches
      }
      let tailB = (*vb)[eb[y] & 0xff];
      let alongB = (*vb)[(eb[y] >> 8) & 0xff] - tailB;
      var axis = cross(alongA, alongB);
      let size = length(axis);
      if (size < 0.001 * length(alongA) * length(alongB)) {
        continue; // almost along one line: no direction between them
      }
      // out of A: its center is where A's vertices are measured from
      axis *= side(dot(axis, tail)) / size;
      let apart = dot(axis, tailB - tail);
      if (apart > met.apart) {
        met = EdgesMet(apart, axis, ea[x], eb[y]);
      }
    }
  }
  return met;
}

/**
 * Face against face: the points where the face `face` of the solid below, whose plane is
 * `plane`, meets the solid above. All as A sees it; `onA` says that A is the one below. Writes
 * up to POINTS points, each as its own body sees it, and gives how many.
 */
fn facesMeet(
  i: u32,
  j: u32,
  below: Solid,
  above: Solid,
  onA: bool,
  face: u32,
  plane: vec4f,
  reach: f32,
  va: ptr<function, array<vec3f, HULL_VERTICES>>,
  vb: ptr<function, array<vec3f, HULL_VERTICES>>,
  pa: ptr<function, array<vec4f, HULL_FACES>>,
  pb: ptr<function, array<vec4f, HULL_FACES>>,
  keys: ptr<function, array<u32, POINTS>>,
  pointsA: ptr<function, array<vec3f, POINTS>>,
  pointsB: ptr<function, array<vec3f, POINTS>>,
) -> u32 {
  // The vertex of the solid above that is deepest in the face below: what touches first.
  var deepest = 0u;
  var depth = 1e30;
  for (var v = 0u; v < above.vertices; v++) {
    let high = dot(plane.xyz, select((*va)[v], (*vb)[v], onA));
    if (high < depth) {
      depth = high;
      deepest = v;
    }
  }
  // Of the faces of the solid above that have that vertex, the one that looks down most.
  let lowestPoint = select((*va)[deepest], (*vb)[deepest], onA);
  var looks = 1e30;
  var facing = 0u;
  for (var f = 0u; f < above.faces; f++) {
    // A face has a vertex if the vertex lies on its plane: on a convex solid nothing else of
    // it does. So no list of corners is read to know.
    let other = select((*pa)[f], (*pb)[f], onA);
    let has = abs(dot(other.xyz, lowestPoint) - other.w) < 0.0001;
    if (has && dot(other.xyz, plane.xyz) < looks) {
      looks = dot(other.xyz, plane.xyz);
      facing = f;
    }
  }
  // The outline being cut, twice: each side of the face below reads one half and writes the
  // other, so nothing is copied. For each corner a number that says which corner it is, to
  // know it again at the next step.
  var corners: array<vec3f, 128>;
  var names: array<u32, 128>;
  let loopAbove = vec4u(hullTexel(above.loops + facing));
  var count = min(loopAbove.y, HULL_VERTICES);
  for (var k = 0u; k < count; k++) {
    let v = cornerAt(above, loopAbove.x, k);
    corners[k] = select((*va)[v], (*vb)[v], onA);
    names[k] = v;
  }
  // the outline of the face below, corner after corner, and the wall that stands on each of its
  // sides, looking out of it
  let loopBelow = vec4u(hullTexel(below.loops + face));
  let sides = min(loopBelow.y, HULL_VERTICES);
  var rim: array<vec3f, HULL_VERTICES>;
  var outs: array<vec3f, HULL_VERTICES>;
  for (var s = 0u; s < sides; s++) {
    let v = cornerAt(below, loopBelow.x, s);
    rim[s] = select((*vb)[v], (*va)[v], onA);
  }
  for (var s = 0u; s < sides; s++) {
    outs[s] = cross(rim[(s + 1) % sides] - rim[s], plane.xyz);
  }
  var base = 0u; // where the outline is now: the first half or the second
  for (var s = 0u; s < sides; s++) {
    let here = rim[s];
    let out = outs[s];
    let to = HULL_CUT - base;
    var kept = 0u;
    for (var k = 0u; k < count; k++) {
      let p = corners[base + k];
      let q = corners[base + (k + 1) % count];
      let past = dot(out, p - here); // above 0: outside
      let pastNext = dot(out, q - here);
      if (past <= 0 && kept < HULL_CUT) {
        corners[to + kept] = p;
        names[to + kept] = names[base + k];
        kept++;
      }
      if ((past <= 0) != (pastNext <= 0) && kept < HULL_CUT) {
        corners[to + kept] = mix(p, q, past / (past - pastNext));
        // a corner made here: named by this side, and by the corner the cut edge started from
        names[to + kept] = ((s + 1) << 8) | (names[base + k] & 0xff);
        kept++;
      }
    }
    base = to;
    count = kept;
  }
  // A vertex of the solid above that is in the face below, under its plane and within its
  // outline, is a point of contact too, though it is not on the face that was cut: a corner
  // where three faces meet goes in point first.
  // which vertices the outline has already: a bit each, since a hull has 32 at most
  var held = 0u;
  for (var k = 0u; k < count; k++) {
    let name = names[base + k];
    held |= u32(name < 32u) << (name & 31u);
  }
  for (var v = 0u; v < above.vertices; v++) {
    let p = select((*va)[v], (*vb)[v], onA);
    var skip = dot(plane.xyz, p) - plane.w >= 0 || (held & (1u << v)) != 0;
    for (var s = 0u; s < sides * u32(!skip); s++) {
      skip = skip || dot(outs[s], p - rim[s]) > 0;
    }
    if (!skip && count < HULL_CUT) {
      corners[base + count] = p;
      names[base + count] = v;
      count++;
    }
  }
  // And if nothing is left near the face, the deepest vertex alone: just past a side of a
  // narrow face, the cut holds nothing, and the two would go through each other.
  var any = false;
  for (var k = 0u; k < count; k++) {
    any = any || dot(plane.xyz, corners[base + k]) - plane.w <= reach;
  }
  if (!any) {
    corners[base] = select((*va)[deepest], (*vb)[deepest], onA);
    names[base] = deepest;
    count = 1u;
  }

  // Of the corners left, those near enough to the face below; of many, the deepest, then those
  // about as deep that lie farthest out along five directions on the face, then two more of any
  // depth: as a hull on a wall.
  let along = directions(plane.xyz);
  var chosen: array<u32, POINTS>;
  var most: array<f32, POINTS>;
  var ways: array<vec3f, POINTS>;
  for (var s = 0u; s < POINTS; s++) {
    chosen[s] = NONE;
    most[s] = -1e30;
    // five directions a fifth of a round apart, then two more between them
    let angle = 0.3 + f32(s) * 1.2566371 + select(0.0, 0.6, s >= 6);
    ways[s] = along[1] * cos(angle) + along[2] * sin(angle);
  }
  for (var k = 0u; k < count; k++) {
    let high = dot(plane.xyz, corners[base + k]) - plane.w;
    if (high <= reach && -high > most[0]) {
      most[0] = -high;
      chosen[0] = k;
    }
  }
  for (var k = 0u; k < count * u32(chosen[0] != NONE); k++) {
    let high = dot(plane.xyz, corners[base + k]) - plane.w;
    if (high > reach) {
      continue;
    }
    let level = high < -most[0] + HULL_LEVEL;
    for (var s = 1u; s < POINTS; s++) {
      let far = dot(corners[base + k], ways[s]);
      if (far > most[s] && (level || s >= 6)) {
        most[s] = far;
        chosen[s] = k;
      }
    }
  }
  let qa = bodies[i].turn;
  let backB = conjugate(bodies[j].turn);
  var total = 0u;
  for (var s = 0u; s < POINTS; s++) {
    var again = chosen[s] == NONE;
    for (var o = 0u; o < s; o++) {
      again = again || chosen[o] == chosen[s];
    }
    if (again) {
      continue;
    }
    let over = corners[base + chosen[s]];
    let under = over - plane.xyz * (dot(plane.xyz, over) - plane.w);
    let onOne = select(over, under, onA); // A's point: on its own face if A is below
    let onOther = select(under, over, onA);
    // A vertex of the solid above is known by its number alone, whatever face of the one below
    // it lies on: on a shape of many narrow faces that face changes at every step, and the
    // contact must be known again. A corner made by the cut is known by the face too.
    let name = names[base + chosen[s]];
    (*keys)[total] = (select(FACE_B, FACE_A, onA) << 24) | select(face << 16, 0u, name < 256) | name;
    (*pointsA)[total] = onOne;
    (*pointsB)[total] = rotate(backB, rotate(qa, onOther) + bodies[i].position - bodies[j].position);
    total++;
  }
  return total;
}

/**
 * Finds how body i and body j meet, when one of them at least is a hull and neither is round,
 * and writes the points where they do: up to POINTS, each as its own body sees it. Gives the
 * normal of the set, from j to i, and how many points.
 */
fn hullPair(
  i: u32,
  j: u32,
  reach: f32,
  keys: ptr<function, array<u32, POINTS>>,
  pointsA: ptr<function, array<vec3f, POINTS>>,
  pointsB: ptr<function, array<vec3f, POINTS>>,
) -> Found {
  let a = solidOf(i);
  let b = solidOf(j);
  let qa = bodies[i].turn;
  let qb = bodies[j].turn;
  let back = conjugate(qa);
  // All as A sees it: B's turn, and where B's center is.
  let turnB = multiply(back, qb);
  let offset = rotate(back, bodies[j].position - bodies[i].position);

  var va: array<vec3f, HULL_VERTICES>;
  var vb: array<vec3f, HULL_VERTICES>;
  var pa: array<vec4f, HULL_FACES>;
  var pb: array<vec4f, HULL_FACES>;
  for (var v = 0u; v < a.vertices; v++) {
    va[v] = hullTexel(a.start + HULL_HEAD + v).xyz * a.scale;
  }
  for (var v = 0u; v < b.vertices; v++) {
    vb[v] = offset + rotate(turnB, hullTexel(b.start + HULL_HEAD + v).xyz * b.scale);
  }
  for (var f = 0u; f < a.faces; f++) {
    pa[f] = planeOf(a, f);
  }
  for (var f = 0u; f < b.faces; f++) {
    let plane = planeOf(b, f);
    let normal = rotate(turnB, plane.xyz);
    pb[f] = vec4f(normal, plane.w + dot(normal, offset));
  }

  // The faces of A: how far B's nearest vertex is over each. Then those of B over A's vertices.
  // On the way, for each vertex, the faces of the other solid it is past by more than `reach`,
  // a bit for each face in two numbers: what `edgesMeet` needs to leave out the edges that are
  // far from the other solid.
  var pastA: array<u32, HULL_PAST>;
  var pastB: array<u32, HULL_PAST>;
  var apartA = -1e30;
  var faceA = 0u;
  for (var f = 0u; f < a.faces; f++) {
    var lowest = 1e30;
    for (var v = 0u; v < b.vertices; v++) {
      let high = dot(pa[f].xyz, vb[v]) - pa[f].w;
      lowest = min(lowest, high);
      pastB[2 * v + (f >> 5)] |= u32(high > reach) << (f & 31);
    }
    if (lowest > apartA) {
      apartA = lowest;
      faceA = f;
    }
  }
  var apartB = -1e30;
  var faceB = 0u;
  for (var f = 0u; f < b.faces; f++) {
    var lowest = 1e30;
    for (var v = 0u; v < a.vertices; v++) {
      let high = dot(pb[f].xyz, va[v]) - pb[f].w;
      lowest = min(lowest, high);
      pastA[2 * v + (f >> 5)] |= u32(high > reach) << (f & 31);
    }
    if (lowest > apartB) {
      apartB = lowest;
      faceB = f;
    }
  }
  var found: Found;
  if (max(apartA, apartB) > reach) {
    return found; // a face has them too far apart to touch within the step
  }
  // The edges: one of A against one of B.
  let edges = edgesMeet(a, b, offset, &va, &vb, &pa, &pb, &pastA, &pastB);
  if (edges.apart > reach) {
    return found;
  }

  // A face gives several points and a steady contact, an edge one: edge against edge only when
  // the edges are clearly what touches, by more than a centimeter, as for two boxes.
  if (edges.apart > max(apartA, apartB) + 0.01) {
    let p = va[edges.edgeA & 0xff];
    let d = va[(edges.edgeA >> 8) & 0xff] - p;
    let q = vb[edges.edgeB & 0xff];
    let e = vb[(edges.edgeB >> 8) & 0xff] - q;
    let at = nearestOnSegments(p, d, q, e);
    let onB = q + e * at.y;
    // known by the ends of the two edges: 5 bits each, a hull has 32 vertices at most
    let nameA = (edges.edgeA & 0x1f) | ((edges.edgeA >> 3) & 0x3e0);
    let nameB = (edges.edgeB & 0x1f) | ((edges.edgeB >> 3) & 0x3e0);
    (*keys)[0] = (EDGES << 24) | (nameA << 10) | nameB;
    (*pointsA)[0] = p + d * at.x;
    (*pointsB)[0] = rotate(conjugate(qb), rotate(qa, onB) + bodies[i].position - bodies[j].position);
    found.normal = -rotate(qa, edges.axis);
    found.total = 1u;
    return found;
  }

  // Face against face. The solid whose face it is lies below; of the other, a face that looks
  // down at it is cut along each side of the face below. A's face unless B's is clearly the
  // one, by a millimeter: two faces that lie flat on each other are as far in along both, and
  // the choice must not flip from a step to the next.
  if (apartA >= apartB - 0.001) {
    found.total = facesMeet(i, j, a, b, true, faceA, pa[faceA], reach, &va, &vb, &pa, &pb, keys, pointsA, pointsB);
    // the plane below looks out of its solid: out of A toward B here, and the normal of a set
    // goes from B to A
    found.normal = -rotate(qa, pa[faceA].xyz);
  } else {
    found.total = facesMeet(i, j, b, a, false, faceB, pb[faceB], reach, &va, &vb, &pa, &pb, keys, pointsA, pointsB);
    found.normal = rotate(qa, pb[faceB].xyz);
  }
  return found;
}

const HULL_CORNERS = 192u; // corners the faces of a hull have in all, at most: 60 faces of 3

// The point of a hull nearest a point: where it is, how far, the way out of the hull there,
// and the face it is on or under.
struct NearHull {
  point: vec3f,
  gap: f32, // below 0 for a point inside the hull
  out: vec3f,
  face: u32,
}

/**
 * The point of a hull nearest `p`, all as the hull sees it. Outside, it lies on a face that
 * looks at the point: straight under it, or on the rim of the face if that is past a side.
 * Inside, the point is brought out through the face it is least deep under.
 */
fn nearHull(
  p: vec3f,
  faces: u32,
  verts: ptr<function, array<vec3f, HULL_VERTICES>>,
  planes: ptr<function, array<vec4f, HULL_FACES>>,
  rings: ptr<function, array<vec2u, HULL_FACES>>,
  corners: ptr<function, array<u32, HULL_CORNERS>>,
) -> NearHull {
  var inside: NearHull;
  inside.gap = -1e30;
  var outside: NearHull;
  outside.gap = 1e30;
  for (var f = 0u; f < faces; f++) {
    let plane = (*planes)[f];
    let high = dot(plane.xyz, p) - plane.w;
    if (high > inside.gap) {
      inside = NearHull(p - plane.xyz * high, high, plane.xyz, f);
    }
    // The point straight under p on the face; or, past a side of it, the nearest on its rim.
    var best = p - plane.xyz * high;
    var least = 1e30;
    var past = false;
    let ring = (*rings)[f];
    for (var k = 0u; k < ring.y; k++) {
      let here = (*verts)[(*corners)[ring.x + k]];
      let along = (*verts)[(*corners)[ring.x + (k + 1) % ring.y]] - here;
      if (dot(cross(along, plane.xyz), p - here) > 0) {
        past = true;
        let on = here + along * clamp(dot(p - here, along) / dot(along, along), 0.0, 1.0);
        let far = distance(p, on);
        if (far < least) {
          least = far;
          best = on;
        }
      }
    }
    let far = select(high, least, past);
    if (high > 0 && far < outside.gap) {
      outside = NearHull(best, far, plane.xyz, f);
    }
  }
  if (inside.gap <= 0) {
    return inside;
  }
  if (outside.gap > 0.000001) {
    outside.out = (p - outside.point) / outside.gap;
  }
  return outside;
}

/**
 * How a ball or a capsule meets a hull: the point of its core nearest the hull, or deepest in
 * it. A capsule that lies along a face of
 * the hull gets a contact at each end of the stretch of its core over that face. Gives the
 * normal of the set, from B to A, and how many points.
 */
fn roundHull(
  rounded: u32,
  hulled: u32,
  roundIsA: bool,
  reach: f32,
  keys: ptr<function, array<u32, POINTS>>,
  pointsA: ptr<function, array<vec3f, POINTS>>,
  pointsB: ptr<function, array<vec3f, POINTS>>,
) -> Found {
  let solid = solidOf(hulled);
  var verts: array<vec3f, HULL_VERTICES>;
  var planes: array<vec4f, HULL_FACES>;
  var rings: array<vec2u, HULL_FACES>;
  var corners: array<u32, HULL_CORNERS>;
  for (var v = 0u; v < solid.vertices; v++) {
    verts[v] = hullTexel(solid.start + HULL_HEAD + v).xyz;
  }
  var all = 0u;
  for (var f = 0u; f < solid.faces; f++) {
    planes[f] = hullTexel(solid.planes + f);
    let ring = vec4u(hullTexel(solid.loops + f));
    rings[f] = vec2u(ring.x, min(ring.y, HULL_VERTICES));
    all = max(all, ring.x + ring.y);
  }
  all = min(all, HULL_CORNERS);
  for (var k = 0u; k < all; k += 4) {
    let four = vec4u(hullTexel(solid.corners + k / 4));
    corners[k] = four.x;
    corners[min(k + 1, HULL_CORNERS - 1)] = four.y;
    corners[min(k + 2, HULL_CORNERS - 1)] = four.z;
    corners[min(k + 3, HULL_CORNERS - 1)] = four.w;
  }

  let core = coreOf(rounded);
  let radius = bodies[rounded].half.x;
  let turn = bodies[hulled].turn;
  let back = conjugate(turn);
  let center = rotate(back, bodies[rounded].position - bodies[hulled].position);
  let axis = rotate(back, rotate(bodies[rounded].turn, UP));
  let p = center - axis * core;
  let d = axis * (2 * core);
  // Where along the core it is nearest the hull. Outside the hull, the two nearest points are
  // an end of the core and a point of the hull, or a point of the core and a point of an edge
  // of the hull: so the two ends are tried, and the core against each edge. And its middle, for
  // a core that goes through the hull with both ends out, where the deepest point is between.
  var t = 0.0;
  if (core > 0) {
    var least = nearHull(p, solid.faces, &verts, &planes, &rings, &corners).gap;
    for (var k = 1u; k < 3u; k++) {
      let at = f32(k) * 0.5;
      let gap = nearHull(p + d * at, solid.faces, &verts, &planes, &rings, &corners).gap;
      if (gap < least) {
        least = gap;
        t = at;
      }
    }
    for (var e = 0u; e < solid.edges * u32(least > 0); e++) {
      let edge = vec4u(hullTexel(solid.sides + e));
      let tail = verts[edge.x];
      let along = verts[edge.y] - tail;
      let at = nearestOnSegments(p, d, tail, along);
      let gap = distance(p + d * at.x, tail + along * at.y);
      if (gap < least) {
        least = gap;
        t = at.x;
      }
    }
  }
  let near = nearHull(p + d * t, solid.faces, &verts, &planes, &rings, &corners);
  var out = near.out;

  // A capsule along a face that looks almost straight at it: the stretch of its core over the
  // face, between the sides of the face, gives a contact at each end.
  let facing = planes[near.face];
  var ts = vec2f(t);
  var count = 1u;
  if (core > 0 && dot(out, facing.xyz) > FACING) {
    var first = 0.0;
    var last = 1.0;
    let ring = rings[near.face];
    for (var k = 0u; k < ring.y; k++) {
      let here = verts[corners[ring.x + k]];
      let side = cross(verts[corners[ring.x + (k + 1) % ring.y]] - here, facing.xyz);
      // how far past this side the core is at its start, and how fast it goes past it
      let start = dot(side, p - here);
      let speed = dot(side, d);
      if (abs(speed) < 0.000000001) {
        if (start > 0) {
          last = -1.0; // the core runs beside the face, never over it
        }
      } else if (speed > 0) {
        last = min(last, -start / speed);
      } else {
        first = max(first, -start / speed);
      }
    }
    if (last - first > 0.001 && t > first - 0.01 && t < last + 0.01) {
      ts = vec2f(first, last);
      count = 2u;
      out = facing.xyz;
    }
  }
  var total = 0u;
  for (var k = 0u; k < count; k++) {
    let at = p + d * ts[k];
    var onHull = near.point;
    var apart = near.gap - radius;
    if (count == 2u) {
      // straight under the point of the core, on the face
      let height = dot(at, facing.xyz) - facing.w;
      onHull = at - facing.xyz * height;
      apart = height - radius;
    }
    if (apart <= reach) {
      let ofCore = vec3f(0, ts[k] * 2 * core - core, 0);
      (*keys)[total] = BALL_KEY + k;
      (*pointsA)[total] = select(onHull, ofCore, roundIsA);
      (*pointsB)[total] = select(ofCore, onHull, roundIsA);
      total++;
    }
  }
  let normal = rotate(turn, out); // out of the hull, toward the rounded body
  return Found(select(-normal, normal, roundIsA), total);
}
