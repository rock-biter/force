// Rigid crates that fall on a floor and on each other, solved by AVBD (Augmented Vertex Block
// Descent) on the GPU, as docs/topics/coupling-trial.mjs does on the CPU (chapter 086). A trial.
//
// A crate is a block of 6 numbers to find, 3 to move and 3 to turn. At each substep it starts from
// where it would go by its speed and gravity alone; then, a few times over, it sums what pulls it
// back there and what each of its contacts pushes, and solves a system of 6 equations for the move
// and the turn that balance them. Each contact remembers, from substep to substep, its force
// (lambda) and how stiff it has become.
//
// A contact is three rules, as in AVBD's own demo (avbd-demo3d, manifold.cpp). Along its normal,
// the two must not overlap. Along the two directions across it, they must not slide: each is held
// with a force of at most the friction times the push along the normal, and beyond that it slides.
// While it holds, the contact keeps the two points that stuck together (static friction).
//
// Two crates that touch cannot be solved at the same moment: each would move as if the other
// stood still. So every crate has a color, different from those of the crates near it, and each
// color is solved in a launch of its own, where a crate reads its neighbours and none of them
// moves. A substep is these passes, each a launch over all crates:
//
//   begin     keeps where the crate starts, and moves it on to its first guess
//   clear     empties the grid of cells; this one is a launch over the cells
//   fill      writes the crate in its cell
//   link      finds the crates near it, in its cell and the 26 around: 8 at most, each kept in
//             its place from substep to substep
//   color     twice: the smallest color no neighbour of a lower number has
//   manifold  finds the points of contact with the floor and with each neighbour of a higher
//             number, which is the one that keeps the contacts of the pair
//   solve     once for each color, a few times over: the system of 6 equations
//   learn     after each round of solves: what each contact has learned
//   finish    the new speed, from how far the crate moved and turned
//
// Still simple: a pair of crates touches only face to corner (no edge against edge), a cell
// holds PLACES crates and no more, and one friction serves all.

struct Params {
  h: f32, // the time of a substep, in seconds
  gravity: f32, // in m/s², along −y
  count: u32,
  cells: u32, // how many cells the table has: a power of 2
  friction: f32, // one for all, until materials have a table (decision 055)
}

// 80 bytes: five sets of four numbers. The page draws from the first two and the last.
struct Crate {
  position: vec3f, // of its center, in meters
  mass: f32, // in kg; 0 for a crate that never moves
  turn: vec4f, // a quaternion, x y z w
  velocity: vec3f, // in m/s
  fall: f32, // its velocity along y one substep ago
  spin: vec3f, // how fast it turns, in radians a second, around the direction of the vector
  spare: f32,
  half: vec3f, // its half sizes, in meters
  spare2: f32,
}

// Where a crate was when the substep began, and where it would go alone.
struct Start {
  position: vec3f,
  turn: vec4f,
  alone: vec3f,
  turnAlone: vec4f,
}

// One point of contact between a crate A and a crate B, or the floor as B. Its three numbers are
// along the normal from B to A, then along the two directions across it.
struct Contact {
  force: vec3f, // what it remembers
  stuck: f32, // 1 if it did not slide one substep ago
  stiffness: vec3f, // x is 0: no contact
  armA: vec3f, // from A's center to its point, in the world, when the substep began
  armB: vec3f, // the same for B; for the floor, the point itself
  goal: vec3f, // how wrong each rule was when the substep began, less what is left for later
  localA: vec3f, // A's point as A sees it, kept while it is stuck
  localB: vec3f,
}

struct Pick {
  color: u32, // the color this launch solves
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> crates: array<Crate>;
@group(0) @binding(2) var<storage, read_write> starts: array<Start>;
// The crates near each crate: LINKS numbers each, NONE where there is none.
@group(0) @binding(3) var<storage, read_write> links: array<u32>;
// Each crate has SLOTS sets of contacts: one for each link, used when the neighbour has a higher
// number, and a last one for the floor. A set is its normal and POINTS contacts: the 8 corners of
// A against B, then the 8 corners of B against A. The w of the normal says which of them are
// contacts now, a bit each, as a whole number: so a pass reads only those.
@group(0) @binding(4) var<storage, read_write> normals: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> contacts: array<Contact>;
@group(1) @binding(0) var<storage, read> colors: array<u32>;
@group(1) @binding(1) var<storage, read_write> newColors: array<u32>;
@group(2) @binding(0) var<uniform> pick: Pick;
// The grid: space cut into cells of CELL meters, kept in a table where a cell's place comes from
// its three whole coordinates (a hash), so the world has no walls. Each cell is PLACES + 1
// numbers: how many crates asked for a place, then the crates that got one. Many threads write
// the same cell, so only atomic functions may touch it. Only clear, fill and link use it, with a
// layout of their own where it takes the place of the colors: no pass needs both.
@group(1) @binding(0) var<storage, read_write> cells: array<atomic<u32>>;

const LINKS = 8u;
const SLOTS = 9u; // LINKS and the floor
const FLOOR = 8u; // the slot of the floor
const POINTS = 16u;
const NONE = 0xffffffffu;
const CELL = 1.7; // meters: no smaller than how far apart two crates that touch can be
const PLACES = 63u; // crates a cell can hold

const ALPHA = 0.95; // the share of an overlap already there that is left for later
const GAMMA = 0.999; // how much of what a contact remembers is kept
const BETA = 1e6; // how fast a contact stiffens, for each meter still wrong
const STIFFNESS_MIN = 1.0;
const STIFFNESS_MAX = 1e10;
const MARGIN = 0.1; // two things this near, in meters, have a contact
const STUCK = 0.00001; // a contact that slid less than this, in meters, is stuck
const SLACK = 0.001; // meters: see makeContact
const OVER = 0.001; // a corner this far outside a face, in meters, is still over it

const UP = vec3f(0, 1, 0);
const STILL = vec4f(0, 0, 0, 1); // the quaternion of no turn

fn multiply(a: vec4f, b: vec4f) -> vec4f {
  return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}

fn conjugate(q: vec4f) -> vec4f {
  return vec4f(-q.xyz, q.w);
}

/** The vector v turned by the quaternion q. */
fn rotate(q: vec4f, v: vec3f) -> vec3f {
  return v + 2 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

/** The quaternion of a rotation vector: its direction is the axis, its length the angle. */
fn fromRotation(t: vec3f) -> vec4f {
  let angle = length(t);
  if (angle < 1e-6) {
    return normalize(vec4f(t / 2, 1));
  }
  return vec4f(t * (sin(angle / 2) / angle), cos(angle / 2));
}

/** The rotation vector of a quaternion. */
fn toRotation(q: vec4f) -> vec3f {
  let side = select(1.0, -1.0, q.w < 0);
  let v = q.xyz * side;
  let s = length(v);
  if (s < 1e-6) {
    return v * 2;
  }
  return v * (2 * atan2(s, q.w * side) / s);
}

/** Turns q by the rotation vector t, given in the world. */
fn turnBy(q: vec4f, t: vec3f) -> vec4f {
  return normalize(multiply(fromRotation(t), q));
}

/** How far q has turned from q0, as a rotation vector in the world. */
fn turned(q: vec4f, q0: vec4f) -> vec3f {
  return toRotation(multiply(q, conjugate(q0)));
}

/** The inverse of a 3 × 3 matrix, from the cross products of its columns. */
fn inverse(m: mat3x3f) -> mat3x3f {
  let a = cross(m[1], m[2]);
  let b = cross(m[2], m[0]);
  let c = cross(m[0], m[1]);
  return transpose(mat3x3f(a, b, c)) * (1 / dot(m[0], a));
}

/** The matrix a bᵀ. */
fn outer(a: vec3f, b: vec3f) -> mat3x3f {
  return mat3x3f(a * b.x, a * b.y, a * b.z);
}

/** The corner k of a box, from its center, before it is turned: 0 to 7. */
fn cornerOf(k: u32, half: vec3f) -> vec3f {
  return (vec3f(vec3u(k & 1, (k >> 1) & 1, (k >> 2) & 1)) * 2 - 1) * half;
}

/** The three directions of a contact: its normal, and two across it. */
fn directions(normal: vec3f) -> mat3x3f {
  let other = select(vec3f(1, 0, 0), UP, abs(normal.y) < 0.9);
  let across = normalize(cross(normal, other));
  return mat3x3f(normal, across, cross(normal, across));
}

/**
 * The force of a contact, from how wrong each of its three rules is: B only pushes A away, and
 * holds it across with at most the friction times that push. In w, 1 if it holds.
 */
fn contactForce(stiffness: vec3f, wrong: vec3f, kept: vec3f) -> vec4f {
  var force = stiffness * wrong + kept;
  force.x = min(force.x, 0);
  let most = abs(force.x) * params.friction;
  let across = length(force.yz);
  if (across > most && across > 0) {
    force = vec3f(force.x, force.yz * (most / across));
  }
  return vec4f(force, f32(across <= most));
}

/**
 * How wrong the three rules of a contact are, once A and B have moved and turned this far since
 * the substep began.
 */
fn wrongBy(contact: Contact, along: mat3x3f, movedA: vec3f, turnedA: vec3f, movedB: vec3f, turnedB: vec3f) -> vec3f {
  let apart = movedA + cross(turnedA, contact.armA) - movedB - cross(turnedB, contact.armB);
  return contact.goal + apart * along;
}

/** How far the crate j has moved since the substep began. */
fn movedOf(j: u32) -> vec3f {
  return crates[j].position - starts[j].position;
}

/** How far the crate j has turned since the substep began, as a rotation vector. */
fn turnedOf(j: u32) -> vec3f {
  return turned(crates[j].turn, starts[j].turn);
}

/** How far a box of these axes and half sizes reaches along n. */
fn extent(axes: mat3x3f, half: vec3f, n: vec3f) -> f32 {
  return dot(abs(n * axes), half);
}

/** The three axes of a box turned by q. */
fn axesOf(q: vec4f) -> mat3x3f {
  return mat3x3f(rotate(q, vec3f(1, 0, 0)), rotate(q, vec3f(0, 1, 0)), rotate(q, vec3f(0, 0, 1)));
}

/**
 * Two boxes, A and B: the axis of a face, of either, along which they overlap least, from B to
 * A, and in w how far apart they are along it (negative: they overlap). A simpler form of what
 * engines do with their separating axes: no edge against edge.
 */
fn separation(ca: vec3f, axesA: mat3x3f, halfA: vec3f, cb: vec3f, axesB: mat3x3f, halfB: vec3f) -> vec4f {
  let between = ca - cb;
  var n = vec3f();
  var least = -1e30;
  for (var a = 0u; a < 6; a++) {
    var axis = axesB[a % 3];
    if (a >= 3) {
      axis = axesA[a - 3];
    }
    if (dot(axis, between) < 0) {
      axis = -axis;
    }
    let apart = dot(axis, between) - extent(axesA, halfA, axis) - extent(axesB, halfB, axis);
    if (apart > least) {
      least = apart;
      n = axis;
    }
  }
  return vec4f(n, least);
}

/** Whether the crates i and j were near enough to touch when the substep began. */
fn near(i: u32, j: u32) -> bool {
  // First each as a ball around its corners, which costs little and rules out most; then the
  // boxes themselves, so that a crate's few places for neighbours go to those that may touch it.
  let reach = length(crates[i].half) + length(crates[j].half) + MARGIN;
  if (distance(starts[i].position, starts[j].position) >= reach) {
    return false;
  }
  let between = separation(
    starts[i].position, axesOf(starts[i].turn), crates[i].half,
    starts[j].position, axesOf(starts[j].turn), crates[j].half,
  );
  return between.w < MARGIN;
}

/** The cell a point is in, as its place in the table. */
fn cellOf(coords: vec3i) -> u32 {
  let mixed = (u32(coords.x) * 73856093u) ^ (u32(coords.y) * 19349663u) ^ (u32(coords.z) * 83492791u);
  return (mixed & (params.cells - 1)) * (PLACES + 1);
}

/** Forgets every contact of a set. */
fn clearSet(block: u32) {
  normals[block] = vec4f();
  for (var k = 0u; k < POINTS; k++) {
    contacts[block * POINTS + k].stiffness = vec3f();
  }
}

@compute @workgroup_size(64)
fn begin(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let body = crates[i];
  var start: Start;
  start.position = body.position;
  start.turn = body.turn;
  start.alone = body.position;
  start.turnAlone = body.turn;
  if (body.mass > 0) {
    let h = params.h;
    let gravity = vec3f(0, -params.gravity, 0);
    start.alone = body.position + body.velocity * h + gravity * (h * h);
    start.turnAlone = turnBy(body.turn, body.spin * h);
    // The first guess: with as much of gravity as it fell by one substep ago, so a crate at rest
    // starts from where it is (VBD, section 3.7).
    let fell = clamp(-(body.velocity.y - body.fall) / h / params.gravity, 0, 1);
    crates[i].position = body.position + body.velocity * h + gravity * (fell * h * h);
    crates[i].turn = start.turnAlone;
  }
  starts[i] = start;
}

@compute @workgroup_size(64)
fn clear(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < params.cells) {
    atomicStore(&cells[id.x * (PLACES + 1)], 0u);
  }
}

@compute @workgroup_size(64)
fn fill(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let cell = cellOf(vec3i(floor(starts[i].position / CELL)));
  // The ticket machine of chapter 024: the count before the addition is this crate's place.
  let place = atomicAdd(&cells[cell], 1u);
  if (place < PLACES) {
    atomicStore(&cells[cell + 1 + place], i);
  } // one crate too many stays out of the grid, and no crate finds it
}

@compute @workgroup_size(64)
fn link(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  // Who was near and still is keeps its place, and with it what its contacts remember.
  var list: array<u32, LINKS>;
  for (var s = 0u; s < LINKS; s++) {
    list[s] = links[i * LINKS + s];
    if (list[s] != NONE && !near(i, list[s])) {
      list[s] = NONE;
      clearSet(i * SLOTS + s);
    }
  }
  // Then the crates of its cell and of the 26 around it. Two cells may share a place in the
  // table, and then a crate is met twice: the second time it is already in the list.
  let home = vec3i(floor(starts[i].position / CELL));
  for (var around = 0; around < 27; around++) {
    let cell = cellOf(home + vec3i(around % 3, (around / 3) % 3, around / 9) - 1);
    let held = min(atomicLoad(&cells[cell]), PLACES);
    for (var place = 0u; place < held; place++) {
      let j = atomicLoad(&cells[cell + 1 + place]);
      if (j == i || !near(i, j)) {
        continue;
      }
      var has = false;
      var free = LINKS;
      for (var s = 0u; s < LINKS; s++) {
        has = has || list[s] == j;
        if (list[s] == NONE && free == LINKS) {
          free = s;
        }
      }
      if (!has && free < LINKS) {
        list[free] = j;
        clearSet(i * SLOTS + free);
      }
    }
  }
  for (var s = 0u; s < LINKS; s++) {
    links[i * LINKS + s] = list[s];
  }
}

@compute @workgroup_size(64)
fn color(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  // The colors its neighbours of a lower number have, one bit each; then the first bit not set.
  var used = 0u;
  for (var s = 0u; s < LINKS; s++) {
    let j = links[i * LINKS + s];
    if (j != NONE && j < i) {
      used |= 1u << colors[j];
    }
  }
  newColors[i] = countTrailingZeros(~used);
}

/**
 * A contact between A at (ca, qa) and B at (cb, qb), with its points found now, armA and armB
 * from the centers; `old` is what was in its place one substep ago.
 */
fn makeContact(old: Contact, along: mat3x3f, ca: vec3f, qa: vec4f, cb: vec3f, qb: vec4f, armA: vec3f, armB: vec3f) -> Contact {
  var contact: Contact;
  contact.armA = armA;
  contact.armB = armB;
  contact.stiffness = vec3f(STIFFNESS_MIN);
  if (old.stiffness.x > 0) {
    contact.force = old.force * ALPHA * GAMMA;
    contact.stiffness = clamp(old.stiffness * GAMMA, vec3f(STIFFNESS_MIN), vec3f(STIFFNESS_MAX));
    // A force learned in an impact is of no use once the impact is over, and with a contact
    // still soft it would throw the crate away: keep no more force than the contact's stiffness
    // takes back in SLACK of gap. A crate at rest keeps all of its own. Our own rule.
    let most = contact.stiffness.x * SLACK;
    let size = length(contact.force);
    if (size > most) {
      contact.force *= most / size;
    }
    if (old.stuck > 0) {
      // Still stuck: the two points that held, wherever the crates are now.
      contact.armA = rotate(qa, old.localA);
      contact.armB = rotate(qb, old.localB);
    }
  }
  contact.localA = rotate(conjugate(qa), contact.armA);
  contact.localB = rotate(conjugate(qb), contact.armB);
  // Only an overlap is left in part for later; a gap is no error at all. A slide always is.
  let wrong = ((ca + contact.armA) - (cb + contact.armB)) * along;
  contact.goal = vec3f(wrong.x - ALPHA * min(wrong.x, 0), wrong.yz * (1 - ALPHA));
  return contact;
}

/** Whether the point p lies over the face that a box at (c, q) turns along ±n. */
fn overFace(half: vec3f, c: vec3f, q: vec4f, n: vec3f, p: vec3f) -> bool {
  let l = abs(rotate(conjugate(q), p - c));
  let facing = abs(rotate(conjugate(q), n));
  let room = half + OVER;
  if (facing.x >= facing.y && facing.x >= facing.z) {
    return l.y <= room.y && l.z <= room.z;
  }
  if (facing.y >= facing.z) {
    return l.x <= room.x && l.z <= room.z;
  }
  return l.x <= room.x && l.y <= room.y;
}

@compute @workgroup_size(64)
fn manifold(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let ca = starts[i].position;
  let qa = starts[i].turn;
  let halfA = crates[i].half;

  // The floor: each corner near it, against the point of the floor under it.
  let floorSet = i * SLOTS + FLOOR;
  let floorAlong = directions(UP);
  var floorPoints = 0u;
  for (var k = 0u; k < 8; k++) {
    let at = floorSet * POINTS + k;
    let arm = rotate(qa, cornerOf(k, halfA));
    let corner = ca + arm;
    if (corner.y >= MARGIN) {
      contacts[at].stiffness = vec3f();
      continue;
    }
    contacts[at] = makeContact(contacts[at], floorAlong, ca, qa, vec3f(), STILL, arm, vec3f(corner.x, 0, corner.z));
    floorPoints |= 1u << k;
  }
  normals[floorSet] = vec4f(UP, f32(floorPoints));

  // Each neighbour of a higher number: the axis along which the two overlap least, from B to A,
  // then the corners of each near the other's face across that axis.
  let axesA = axesOf(qa);
  for (var s = 0u; s < LINKS; s++) {
    let j = links[i * LINKS + s];
    if (j == NONE || j < i) {
      continue;
    }
    let block = i * SLOTS + s;
    let cb = starts[j].position;
    let qb = starts[j].turn;
    let halfB = crates[j].half;
    let axesB = axesOf(qb);
    let found = separation(ca, axesA, halfA, cb, axesB, halfB);
    let n = found.xyz;
    let least = found.w;
    let touching = least <= MARGIN;
    var points = 0u;
    let along = directions(n);
    let faceB = dot(n, cb) + extent(axesB, halfB, n); // B's face toward A: n · p = faceB
    let faceA = dot(n, ca) - extent(axesA, halfA, n); // A's face toward B
    for (var k = 0u; k < 8; k++) {
      // A's corner against B's face
      let at = block * POINTS + k;
      let p = ca + rotate(qa, cornerOf(k, halfA));
      let gap = dot(n, p) - faceB;
      if (touching && gap < MARGIN && overFace(halfB, cb, qb, n, p)) {
        contacts[at] = makeContact(contacts[at], along, ca, qa, cb, qb, p - ca, p - n * gap - cb);
        points |= 1u << k;
      } else {
        contacts[at].stiffness = vec3f();
      }
      // B's corner against A's face
      let atB = at + 8;
      let pB = cb + rotate(qb, cornerOf(k, halfB));
      let gapB = faceA - dot(n, pB);
      if (touching && gapB < MARGIN && overFace(halfA, ca, qa, n, pB)) {
        contacts[atB] = makeContact(contacts[atB], along, ca, qa, cb, qb, pB + n * gapB - ca, pB - cb);
        points |= 1u << (k + 8);
      } else {
        contacts[atB].stiffness = vec3f();
      }
    }
    normals[block] = vec4f(n, f32(points));
  }
}

@compute @workgroup_size(64)
fn solve(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count || colors[i] != pick.color) {
    return;
  }
  let body = crates[i];
  if (body.mass == 0) {
    return;
  }
  let start = starts[i];
  let h2 = params.h * params.h;

  // How hard the crate is to turn, in the world: its moments about its own axes, turned with it.
  let sizes = body.half * body.half;
  let moments = body.mass / 3 * vec3f(sizes.y + sizes.z, sizes.x + sizes.z, sizes.x + sizes.y);
  let q0 = start.turn;
  let axes = mat3x3f(rotate(q0, vec3f(1, 0, 0)), rotate(q0, vec3f(0, 1, 0)), rotate(q0, vec3f(0, 0, 1)));
  let inertia = axes * mat3x3f(vec3f(moments.x, 0, 0), vec3f(0, moments.y, 0), vec3f(0, 0, moments.z)) * transpose(axes);

  // The system of 6 equations, as blocks of 3: `move` times the move, plus `cross` (turned over)
  // times the turn, must give `pull`; `cross` times the move, plus `spin` times the turn, must
  // give `twist`. Vectors and 3 × 3 matrices, which a GPU works on whole, and no loop over rows:
  // an array of 42 numbers with loops took most of the time of this pass. First what pulls the
  // crate to where it would go alone.
  var moveBlock = mat3x3f(vec3f(body.mass / h2, 0, 0), vec3f(0, body.mass / h2, 0), vec3f(0, 0, body.mass / h2));
  var spinBlock = inertia * (1 / h2);
  var crossBlock = mat3x3f();
  var pull = (body.position - start.alone) * (-body.mass / h2);
  var twist = inertia * turned(body.turn, start.turnAlone) * (-1 / h2);

  // Then every contact: with the floor, and with each neighbour. The contacts of a pair are kept
  // by the crate of the lower number, as A: with a neighbour of a lower number this crate is B.
  let moved = body.position - start.position;
  let turnedBy = turned(body.turn, q0);
  for (var s = 0u; s < SLOTS; s++) {
    var block = i * SLOTS + s;
    var isA = true;
    var movedOther = vec3f();
    var turnedOther = vec3f();
    if (s != FLOOR) {
      let j = links[i * LINKS + s];
      if (j == NONE) {
        continue;
      }
      if (j < i) {
        // Its place among the neighbours of j.
        var place = LINKS;
        for (var t = 0u; t < LINKS; t++) {
          if (links[j * LINKS + t] == i) {
            place = t;
          }
        }
        if (place == LINKS) {
          continue;
        }
        block = j * SLOTS + place;
        isA = false;
      }
      movedOther = movedOf(j);
      turnedOther = turnedOf(j);
    }
    let normal = normals[block];
    if (normal.w == 0) {
      continue;
    }
    let along = directions(normal.xyz);
    // Only the points that are contacts now: the bits of normal.w, from the lowest.
    for (var points = u32(normal.w); points != 0; points &= points - 1) {
      let contact = contacts[block * POINTS + countTrailingZeros(points)];
      var wrong: vec3f;
      var arm: vec3f;
      var side = 1.0;
      if (isA) {
        wrong = wrongBy(contact, along, moved, turnedBy, movedOther, turnedOther);
        arm = contact.armA;
      } else {
        wrong = wrongBy(contact, along, movedOther, turnedOther, moved, turnedBy);
        arm = contact.armB;
        side = -1.0;
      }
      let push = contactForce(contact.stiffness, wrong, contact.force);
      // How each rule's error grows as this crate moves (`ways`) and as it turns (`levers`):
      // a column for each rule. Each adds its push to the right side and its stiffness to the left.
      let ways = mat3x3f(along[0] * side, along[1] * side, along[2] * side);
      let levers = mat3x3f(cross(arm, ways[0]), cross(arm, ways[1]), cross(arm, ways[2]));
      let k = contact.stiffness;
      let stiffWays = mat3x3f(ways[0] * k.x, ways[1] * k.y, ways[2] * k.z);
      let stiffLevers = mat3x3f(levers[0] * k.x, levers[1] * k.y, levers[2] * k.z);
      pull -= ways * push.xyz;
      twist -= levers * push.xyz;
      moveBlock += stiffWays * transpose(ways);
      spinBlock += stiffLevers * transpose(levers);
      crossBlock += stiffLevers * transpose(ways);
    }
  }
  // Solved by blocks: the turn first, from what is left of its equations once the move is taken
  // out of them, then the move.
  let moveInverse = inverse(moveBlock);
  let left = spinBlock - crossBlock * moveInverse * transpose(crossBlock);
  let turnChange = inverse(left) * (twist - crossBlock * moveInverse * pull);
  let moveChange = moveInverse * (pull - transpose(crossBlock) * turnChange);
  crates[i].position = body.position + moveChange;
  crates[i].turn = turnBy(body.turn, turnChange);
}

@compute @workgroup_size(64)
fn learn(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let moved = movedOf(i);
  let turnedBy = turnedOf(i);
  for (var s = 0u; s < SLOTS; s++) {
    var movedOther = vec3f();
    var turnedOther = vec3f();
    if (s != FLOOR) {
      let j = links[i * LINKS + s];
      if (j == NONE || j < i) {
        continue;
      }
      movedOther = movedOf(j);
      turnedOther = turnedOf(j);
    }
    let block = i * SLOTS + s;
    let normal = normals[block];
    if (normal.w == 0) {
      continue;
    }
    let along = directions(normal.xyz);
    for (var points = u32(normal.w); points != 0; points &= points - 1) {
      let at = block * POINTS + countTrailingZeros(points);
      let contact = contacts[at];
      // Its force, and more stiffness where a rule is still wrong.
      let wrong = wrongBy(contact, along, moved, turnedBy, movedOther, turnedOther);
      let push = contactForce(contact.stiffness, wrong, contact.force);
      var stiffness = contact.stiffness;
      if (push.x < 0) {
        stiffness.x = min(stiffness.x + BETA * abs(wrong.x), STIFFNESS_MAX);
      }
      // It holds: stiffer across too. Stuck only if pressed and almost not slid.
      if (push.w > 0) {
        stiffness = vec3f(stiffness.x, min(stiffness.yz + BETA * abs(wrong.yz), vec2f(STIFFNESS_MAX)));
      }
      contacts[at].force = push.xyz;
      contacts[at].stiffness = stiffness;
      contacts[at].stuck = f32(push.w > 0 && push.x < 0 && length(wrong.yz) < STUCK);
    }
  }
}

@compute @workgroup_size(64)
fn finish(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count || crates[i].mass == 0) {
    return;
  }
  crates[i].fall = crates[i].velocity.y;
  crates[i].velocity = movedOf(i) / params.h;
  crates[i].spin = turnedOf(i) / params.h;
}
