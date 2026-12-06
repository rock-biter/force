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
// moves. A step is these passes, each a launch over all crates. Once a step:
//
//   mark      says which crates have moved, by more than 2 mm, since their contacts were found
//   tire      counts for how many steps each crate has been calm, slow enough to be at rest
//   spread    a few times: how many neighbours away the nearest crate not at rest is, so that
//             one crate that moves keeps awake, or wakes, those around it
//   doze      a crate at rest with none such near sleeps: it stays where it is, as if it were
//             the ground, and the passes of the substeps leave it alone
//   clear     empties the grid of cells; this one is a launch over the cells
//   fill      writes the crate in its cell
//   link      finds the crates near it, in its cell and the 26 around: LINKS at most, each kept in
//             its place from step to step
//   color     twice: the smallest color no neighbour of a lower number has. There are only so
//             many colors: a crate that finds none free takes the last, and is then solved at
//             the same moment as a neighbour, each from where the other was (as webphysics does)
//   find      finds the points of contact with the floor and with each neighbour of a higher
//             number, which is the one that keeps the contacts of the pair: by separating axes,
//             face against face cut to shape, or edge against edge. Two crates that have not
//             moved keep the contacts they had, as three-avbd does: in a pile at rest that is
//             almost every pair
//   gather    lists, for each crate, the sets of contacts it is part of
//
// Then at each substep:
//
//   begin     keeps where the crate starts, and moves it on to its first guess; a crate the
//             ball under the pointer is in gets its push first
//   shove     where there are particles: the crate takes what they pushed it by
//   prepare   makes each contact ready: where its points are now, what it remembers
//   solve     once for each color, a few times over: the system of 6 equations
//   learn     after each round of solves: what each contact has learned
//   finish    the new speed, from how far the crate moved and turned; and a contact whose two
//             points are moving apart forgets the force it remembered, against bounce
//
// Neighbours and points of contact were found at every substep at first: once a step is a third
// of that work, and a pair that will meet within the step is found by its speed.
//
// Still simple: a cell holds PLACES crates and no more, a crate LINKS neighbours, and one
// friction serves all. With 8 neighbours a crate in a pile had no place left for some it
// touched, and sank into them: almost every deep overlap was such a pair.

struct Params {
  h: f32, // the time of a substep, in seconds
  gravity: f32, // in m/s², along −y
  count: u32,
  cells: u32, // how many cells the table has: a power of 2
  friction: f32, // one for all, until materials have a table (decision 055)
  step: f32, // the time of a whole step, in seconds
  colors: u32, // how many colors there are
  sleepAfter: u32, // steps of calm after which a crate sleeps; 0: never
  ball: vec4f, // the ball under the pointer: its center, and in w its radius, 0 for no ball
  coverCells: u32, // how many cells the table of `cover` has: a power of 2
  grain: f32, // meters: how near a crate a particle can be and still touch it
  // More than 0, a trial: the push of the particles stops a crate, and does not send it back.
  // See `shove`.
  soft: f32,
  // How much a ball resists rolling: the part of what presses it on what it touches that brakes
  // its turning, at its radius. 0: a ball on a floor rolls for ever.
  rolling: f32,
  // A gravity that pulls toward a point and not down: the point, and in w more than 0 if it is
  // on. Then there is no floor.
  well: vec4f,
}

// 96 bytes: six sets of four numbers. The page draws from the first two and the last two.
struct Crate {
  position: vec3f, // of its center, in meters
  mass: f32, // in kg; 0 for a crate that never moves
  turn: vec4f, // a quaternion, x y z w
  velocity: vec3f, // in m/s
  fall: f32, // its velocity upward, against the way things fall, one substep ago
  spin: vec3f, // how fast it turns, in radians a second, around the direction of the vector
  moved: f32, // 1 if it has moved since its contacts were last found: see mark
  half: vec3f, // its half sizes, in meters; for a ball, its radius three times
  asleep: f32, // 0 awake; 1 asleep next to a crate that is awake; 2 asleep among the asleep
  shape: f32, // BOX or BALL
  row: f32, // its row in the table of materials (decision 055): not read yet
  // A trial. 1 for a body that is kinematic: who uses the engine says where it goes, as a speed for
  // the step, and nothing in the simulation moves it or stops it. The others feel it as a body
  // that moves and never gives way. Its mass is 0, as for one that never moves.
  kinematic: f32,
  free: f32,
}

// The shapes a body can have. A crate is a box; a ball touches everything at one point.
const BOX = 0.0;
const BALL = 1.0;
const BALL_KEY = 0x10000000u; // the key of the one contact a ball has with another body

// Where a crate was when the substep began, and where it would go alone.
struct Start {
  position: vec3f,
  // Whether a particle that moves touched the crate in the last substep (grains.wgsl): 1 for one
  // that creeps, 2 for one that moves for real. Not a part of where the crate starts: it is
  // here because here four bytes were free.
  stirred: f32,
  turn: vec4f,
  alone: vec3f,
  // How many particles touched the crate in the last substep it was awake (grains.wgsl): what
  // held it up when it fell asleep. Here too because four bytes were free.
  held: f32,
  turnAlone: vec4f,
}

// One point of contact between a crate A and a crate B, or the floor as B. Its three numbers are
// along the normal from B to A, then along the two directions across it. 64 bytes, so that a
// pass reads one stretch of memory for each: most of what a step costs is reading contacts. The
// two points are kept as each crate sees them, and turned into the world when needed.
struct Contact {
  localA: vec3f, // A's point as A sees it
  key: u32, // which point of the pair it is; its highest bit, HELD: it did not slide one substep ago
  localB: vec3f, // B's point as B sees it; for the floor, the point itself
  goalNormal: f32, // how wrong its rule along the normal was when the substep began, less what is left for later
  stiffness: vec3f,
  goalAcross: f32, // the same for the first rule across
  force: vec3f, // what it remembers
  goalAcross2: f32, // and for the second
}

// The contacts of a crate with one neighbour, or with the floor: their normal, and where they
// are in the list of all contacts.
struct Set {
  normal: vec3f,
  count: u32,
  first: u32,
}

// Where a crate was when its contacts were last found.
struct Anchor {
  position: vec3f,
  turn: vec4f,
}

struct Pick {
  color: u32, // the color this launch solves
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> crates: array<Crate>;
@group(0) @binding(2) var<storage, read_write> starts: array<Start>;
// The crates near each crate: LINKS numbers each, NONE where there is none. Then, as many numbers
// again for each crate: the sets of contacts it is part of with its neighbours, its own and
// theirs, only those that have contacts, one after the other and NONE after the last. Written
// once a step, so that the passes of each substep go through a short list and not all the places.
@group(0) @binding(3) var<storage, read_write> links: array<u32>;
// Each crate has SLOTS sets of contacts: one for each link, used when the neighbour has a higher
// number, and a last one for the floor. The contacts themselves are in one list for all crates,
// each set a run of it: a crate takes as many places as it has contacts, and no more.
@group(0) @binding(4) var<storage, read_write> sets: array<Set>;
@group(0) @binding(5) var<storage, read_write> contacts: array<Contact>;
@group(1) @binding(0) var<storage, read> colors: array<u32>;
@group(1) @binding(1) var<storage, read_write> newColors: array<u32>;
@group(2) @binding(0) var<uniform> pick: Pick;
// For `tire`, `spread` and `doze`, in the place of the colors: for how many steps each crate has
// been calm, and how near a crate not at rest is. Twice, as the colors: read from one, written in
// the other.
@group(1) @binding(0) var<storage, read> restBefore: array<u32>;
@group(1) @binding(1) var<storage, read_write> restNow: array<u32>;
// For `uncover` and `cover`, in the place of the colors: a second grid, of small cells, for the
// particles that meet the crates (grains.wgsl). A crate is written in every cell its box reaches
// into, so that a particle reads the one cell it is in and finds every crate it may touch. Each
// cell is how many crates asked for a place, then COVER_PLACES crates.
@group(1) @binding(0) var<storage, read_write> coverCells: array<atomic<u32>>;
// For `shove`, in the place of the colors: what the particles that touched a crate in this
// substep pushed it by (grains.wgsl), 8 whole numbers for each crate. Many particles add to the
// same crate at once, and only whole numbers can be added by many threads: so the pushes are kept
// in units of 1 / PUSH_UNITS. First three: the sum of the pushes, each along its normal. Next
// three: the sum of how each would turn the crate, its arm × the push. Then whether a particle
// that moves touches it, 1 for one that creeps and 2 for one that moves for real. The last: how
// many particles touch it, counted before they push.
@group(1) @binding(0) var<storage, read_write> pushes: array<atomic<i32>>;
// For `mark` alone, in the place of the colors.
@group(1) @binding(0) var<storage, read_write> anchors: array<Anchor>;
// The grid: space cut into cells of CELL meters, kept in a table where a cell's place comes from
// its three whole coordinates (a hash), so the world has no walls. Each cell is PLACES + 1
// numbers: how many crates asked for a place, then the crates that got one. Many threads write
// the same cell, so only atomic functions may touch it. Only clear, fill and link use it, with a
// layout of their own where it takes the place of the colors: no pass needs both.
@group(1) @binding(0) var<storage, read_write> cells: array<atomic<u32>>;
// How many places of the list of contacts are taken: many threads take theirs at once.
@group(1) @binding(1) var<storage, read_write> used: array<atomic<u32>>;
// The sets and the contacts of one step ago, for `find`: the list is written anew at every step,
// in a second pair of buffers, and a contact found again takes what it remembered from the old.
@group(1) @binding(2) var<storage, read> oldSets: array<Set>;
@group(1) @binding(3) var<storage, read> oldContacts: array<Contact>;

const LINKS = 20u;
const SLOTS = 21u; // LINKS and the floor
const FLOOR = 20u; // the slot of the floor
const POINTS = 8u; // contacts a set can have
const NONE = 0xffffffffu;
const HELD = 0x80000000u; // in a contact's key: the contact is stuck
const CELL = 2.2; // meters: no smaller than how far apart two crates that may touch in a step can be
const PUSH_UNITS = 100000.0; // as in grains.wgsl
const COVER = 0.6; // meters: the side of a cell of the second grid, as in grains.wgsl
const COVER_PLACES = 8u; // crates a cell of it can hold
const PLACES = 63u; // crates a cell can hold
const STIRRED = 0x80000000u; // in a cell's count: a crate in it has moved

const ALPHA = 0.99; // the share of an overlap already there that is left for later. With 0.95,
// right for our particles (chapter 084), more crates bounced off a pile and it ended less still
const GAMMA = 0.999; // how much of what a contact remembers is kept
const BETA = 1e6; // how fast a contact stiffens, for each meter still wrong
const STIFFNESS_MIN = 1.0;
const STIFFNESS_MAX = 1e10;
const TOUCHING = 0.001; // meters: two points nearer than this along the normal are touching
const SHARE = 0.2; // the share of how far a contact's force would push two things apart that is enough, once they part by it, for the contact to forget the force
const LET_GO = 0.0002; // meters: the least of that, for a contact that holds almost nothing // meters: a contact whose points part by this much in a substep forgets its force
const BALL_SUBSTEPS = 6.0; // substeps in which the ball pushes a crate out of itself
const BALL_FASTEST = 6.0; // m/s: the most speed its push gives
const CALM = 0.03; // m/s: a crate slower than this, at its center and at its corners, is calm
const SAME = 0.002; // meters: a crate that moved less than this since its contacts were found has not moved
const MARGIN = 0.1; // two things this near, in meters, have a contact
const STUCK = 0.00001; // a contact that slid less than this, in meters, is stuck
const START = 1.0; // the share of mass ÷ substep² a new contact's stiffness starts from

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
 * the substep began; armA and armB go from each center to its point, as they were then.
 */
fn wrongBy(contact: Contact, along: mat3x3f, armA: vec3f, armB: vec3f, movedA: vec3f, turnedA: vec3f, movedB: vec3f, turnedB: vec3f) -> vec3f {
  let apart = movedA + cross(turnedA, armA) - movedB - cross(turnedB, armB);
  return vec3f(contact.goalNormal, contact.goalAcross, contact.goalAcross2) + apart * along;
}

/**
 * How hard a body is to turn about each of its own axes, in kg m²: a box of its half sizes, or a
 * solid ball, 2/5 of its mass times its radius squared.
 */
fn momentsOf(body: Crate) -> vec3f {
  if (body.shape == BALL) {
    return vec3f(0.4 * body.mass * body.half.x * body.half.x);
  }
  let sizes = body.half * body.half;
  return body.mass / 3 * vec3f(sizes.y + sizes.z, sizes.x + sizes.z, sizes.x + sizes.y);
}

/**
 * From the center of the body j to its point of a contact, as the substep began: for a box the
 * point it keeps, turned as the box was; for a ball the point of it that looks at the other
 * body, a radius along `toOther`, whatever way the ball has turned. So a ball that rolls is
 * always held at the point under it, and not at one that has turned away. NONE is the floor.
 */
fn armOf(j: u32, turn: vec4f, local: vec3f, toOther: vec3f) -> vec3f {
  if (j != NONE) {
    if (crates[j].shape == BALL) {
      return toOther * crates[j].half.x;
    }
  }
  return rotate(turn, local);
}

/** The lighter of two masses, for a new contact: one that never moves, a mass of 0, does not count. */
fn lighterOf(a: f32, b: f32) -> f32 {
  if (a == 0 || b == 0) {
    return max(a, b);
  }
  return min(a, b);
}

/** Which way things fall at a point, as a unit vector: down, or toward the well. */
fn downAt(point: vec3f) -> vec3f {
  if (params.well.w > 0) {
    let toward = params.well.xyz - point;
    let far = length(toward);
    return select(vec3f(0, -1, 0), toward / far, far > 0.0001);
  }
  return vec3f(0, -1, 0);
}

/** How far the crate j has moved since the substep began. */
fn movedOf(j: u32) -> vec3f {
  return crates[j].position - starts[j].position;
}

/** How far the crate j has turned since the substep began, as a rotation vector. */
fn turnedOf(j: u32) -> vec3f {
  return turned(crates[j].turn, starts[j].turn);
}

/** The three axes of a box turned by q. */
fn axesOf(q: vec4f) -> mat3x3f {
  return mat3x3f(rotate(q, vec3f(1, 0, 0)), rotate(q, vec3f(0, 1, 0)), rotate(q, vec3f(0, 0, 1)));
}

// How two boxes meet: the test of the separating axes, as books on collision give it. If two
// boxes do not touch, there is a direction along which a gap shows between them, and it is one
// of 15: the 3 axes of the faces of each, and the 9 made by an edge of one and an edge of the
// other. Along each we measure how far apart the boxes are (negative: they overlap). The
// direction where they are farthest apart, or overlap least, says how they touch: on a face of
// A, on a face of B, or edge against edge.
//
// We work as A sees things: B's center and B's axes written along A's own axes, so that A's box
// is straight and most of the sums are a few products. Studied in avbd-demo3d (collide.cpp, by
// Chris Giles) and in three-avbd, and written here in our own way.
struct Meeting {
  normal: vec3f, // along that direction, from A to B
  apart: f32, // how far apart along it
  kind: u32, // FACE_A, FACE_B or EDGES
  axisA: u32, // which of A's three axes: of the face, or of the edge
  axisB: u32,
}

const FACE_A = 0u;
const FACE_B = 1u;
const EDGES = 2u;

/** 1, or −1 for a negative number: never 0, so a direction always has a side. */
fn side(x: f32) -> f32 {
  return select(-1.0, 1.0, x >= 0);
}

fn meet(ca: vec3f, axesA: mat3x3f, halfA: vec3f, cb: vec3f, axesB: mat3x3f, halfB: vec3f) -> Meeting {
  // B as A sees it: `offset` is where its center is, `lies[j]` is its axis j, both along A's axes.
  // `spread` is `lies` without signs: how much room an axis of one takes along an axis of the other.
  let offset = (cb - ca) * axesA;
  let lies = transpose(axesA) * axesB;
  let spread = mat3x3f(abs(lies[0]), abs(lies[1]), abs(lies[2]));

  // The faces: along an axis of A, B reaches as far as its three half sizes spread along it; and
  // the other way round along an axis of B.
  var faces: Meeting;
  faces.apart = -1e30;
  for (var k = 0u; k < 3; k++) {
    let roomOfB = halfB.x * spread[0][k] + halfB.y * spread[1][k] + halfB.z * spread[2][k];
    let gapA = abs(offset[k]) - halfA[k] - roomOfB;
    if (gapA > faces.apart) {
      faces = Meeting(axesA[k] * side(offset[k]), gapA, FACE_A, k, 0);
    }
    let along = dot(offset, lies[k]);
    let gapB = abs(along) - dot(halfA, spread[k]) - halfB[k];
    if (gapB > faces.apart) {
      faces = Meeting(axesB[k] * side(along), gapB, FACE_B, 0, k);
    }
  }

  // The edges: the direction at right angles to edge i of A and edge j of B. Its length is the
  // sine of the angle between the two, so two edges almost along the same line make none.
  var edges: Meeting;
  edges.apart = -1e30;
  for (var k = 0u; k < 9; k++) {
    let i = k / 3;
    let j = k % 3;
    let i1 = (i + 1) % 3;
    let i2 = (i + 2) % 3;
    let j1 = (j + 1) % 3;
    let j2 = (j + 2) % 3;
    let sine = sqrt(max(1 - lies[j][i] * lies[j][i], 0));
    if (sine < 0.001) {
      continue;
    }
    let along = offset[i2] * lies[j][i1] - offset[i1] * lies[j][i2];
    let roomOfA = halfA[i1] * spread[j][i2] + halfA[i2] * spread[j][i1];
    let roomOfB = halfB[j1] * spread[j2][i] + halfB[j2] * spread[j1][i];
    let gap = (abs(along) - roomOfA - roomOfB) / sine;
    if (gap > edges.apart) {
      edges = Meeting(cross(axesA[i], axesB[j]) * (side(along) / sine), gap, EDGES, i, j);
    }
  }
  // A face gives several points and a steady contact, an edge one point: edge against edge only
  // when the edges are clearly what touches, by more than a centimeter.
  if (edges.apart > faces.apart + 0.01) {
    return edges;
  }
  return faces;
}

/** How near two crates must be to get a contact: the margin, and how far they close in a step. */
fn reachOf(i: u32, j: u32) -> f32 {
  return MARGIN + distance(crates[i].velocity, crates[j].velocity) * params.step;
}

/** Whether the crates i and j are near enough to touch within this step. */
fn near(i: u32, j: u32) -> bool {
  // First each as a ball around its corners, which costs little and rules out most; then the
  // boxes themselves, so that a crate's few places for neighbours go to those that may touch it.
  let reach = reachOf(i, j);
  let balls = length(crates[i].half) + length(crates[j].half) + reach;
  if (distance(crates[i].position, crates[j].position) >= balls) {
    return false;
  }
  let between = meet(
    crates[i].position, axesOf(crates[i].turn), crates[i].half,
    crates[j].position, axesOf(crates[j].turn), crates[j].half,
  );
  return between.apart < reach;
}

/** The cell a point is in, as its place in the table. */
fn cellOf(coords: vec3i) -> u32 {
  let mixed = (u32(coords.x) * 73856093u) ^ (u32(coords.y) * 19349663u) ^ (u32(coords.z) * 83492791u);
  return (mixed & (params.cells - 1)) * (PLACES + 1);
}

/** Forgets every contact of a set. */
fn clearSet(block: u32) {
  sets[block].count = 0;
  sets[block].first = NONE; // never found: not to be kept as it is
}

@compute @workgroup_size(64)
fn begin(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  var body = crates[i];
  // A kinematic body goes on by the speed it was given, and by nothing else: its neighbours see how
  // far it has moved in this substep, as they do of any other.
  if (body.kinematic > 0) {
    starts[i] = Start(body.position, 0, body.turn, body.position, 0, body.turn);
    crates[i].position = body.position + body.velocity * params.h;
    return;
  }
  if (body.asleep > 0) {
    return; // where it starts is where it is: doze wrote it
  }
  // The ball pushes a crate it is in out of itself, not at once but in a few substeps: a push
  // at the point of the crate nearest to the ball's center, as large as it takes for the crate
  // to leave at that pace, which moves it and turns it. The ball itself gives way to nothing.
  let touch = ballTouch(body.position, body.turn, body.half, body.shape);
  if (touch.w > 0 && body.mass > 0) {
    let pace = min(touch.w / (params.h * BALL_SUBSTEPS), BALL_FASTEST);
    let lacking = pace - dot(body.velocity, touch.xyz);
    if (lacking > 0) {
      let push = touch.xyz * (lacking * body.mass); // an impulse, in kg m/s
      let arm = params.ball.xyz + touch.xyz * (params.ball.w - touch.w) - body.position;
      let moments = momentsOf(body);
      let back = conjugate(body.turn);
      body.velocity += push / body.mass;
      body.spin += rotate(body.turn, rotate(back, cross(arm, push)) / moments);
      crates[i].velocity = body.velocity;
      crates[i].spin = body.spin;
    }
  }
  var start: Start;
  start.position = body.position;
  start.turn = body.turn;
  start.alone = body.position;
  start.held = starts[i].held;
  start.turnAlone = body.turn;
  if (body.mass > 0) {
    let h = params.h;
    let down = downAt(body.position);
    let gravity = down * params.gravity;
    start.alone = body.position + body.velocity * h + gravity * (h * h);
    start.turnAlone = turnBy(body.turn, body.spin * h);
    // The first guess: with as much of gravity as it fell by one substep ago, so a crate at rest
    // starts from where it is (VBD, section 3.7).
    let fell = clamp((dot(body.velocity, down) + body.fall) / h / max(params.gravity, 0.000001), 0, 1);
    crates[i].position = body.position + body.velocity * h + gravity * (fell * h * h);
    crates[i].turn = start.turnAlone;
  }
  starts[i] = start;
}

// Once a step, first: whether the crate has moved or turned since its contacts were last found,
// by more than SAME at its farthest corner. If it has, they will be found again now, and where it
// is now is kept to compare with later; if not, it keeps them, and what it is compared with stays,
// so that many small moves add up.
@compute @workgroup_size(64)
fn mark(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let body = crates[i];
  let was = anchors[i];
  var moved = dot(was.turn, was.turn) < 0.5; // nothing kept yet
  if (!moved) {
    let swept = length(turned(body.turn, was.turn)) * length(body.half);
    moved = distance(body.position, was.position) + swept > SAME;
  }
  crates[i].moved = f32(moved);
  if (moved) {
    anchors[i] = Anchor(body.position, body.turn);
  }
}

// The ball under the pointer: a hand on the pile. Where a crate is with respect to it: in xyz the
// way out of the ball, from its center through the point of the crate nearest to it, in the
// world; in w how deep that point is in the ball, negative if it is outside.
fn ballTouch(position: vec3f, turn: vec4f, half: vec3f, shape: f32) -> vec4f {
  if (params.ball.w == 0) {
    return vec4f(0, 1, 0, -1);
  }
  // A ball: along the line between the two centers.
  if (shape == BALL) {
    let between = position - params.ball.xyz;
    let apart = length(between);
    return vec4f(select(UP, between / apart, apart > 0), params.ball.w - (apart - half.x));
  }
  // The center of the ball as the crate sees it, and the point of the crate nearest to it.
  let center = rotate(conjugate(turn), params.ball.xyz - position);
  let nearest = clamp(center, -half, half);
  let away = nearest - center;
  let far = length(away);
  if (far > 0.0001) {
    return vec4f(rotate(turn, away / far), params.ball.w - far);
  }
  // The center is inside the crate: out through the face it is nearest to.
  let depth = half - abs(center);
  var out = vec3f(0, 0, -side(center.z));
  var least = depth.z;
  if (depth.x <= depth.y && depth.x <= depth.z) {
    out = vec3f(-side(center.x), 0, 0);
    least = depth.x;
  } else if (depth.y <= depth.z) {
    out = vec3f(0, -side(center.y), 0);
    least = depth.y;
  }
  return vec4f(rotate(turn, out), params.ball.w + least);
}

/** A cell of the second grid, as its place in the table. */
fn coverOf(coords: vec3i) -> u32 {
  let mixed = (u32(coords.x) * 73856093u) ^ (u32(coords.y) * 19349663u) ^ (u32(coords.z) * 83492791u);
  return (mixed & (params.coverCells - 1)) * (COVER_PLACES + 1);
}

// This one is a launch over the cells of the second grid.
@compute @workgroup_size(64)
fn uncover(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < params.coverCells) {
    atomicStore(&coverCells[id.x * (COVER_PLACES + 1)], 0u);
  }
}

// At the end of a step: the crate writes itself in every cell that a box around it, straight
// along the axes of the world and a particle wider, reaches into.
@compute @workgroup_size(64)
fn cover(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let body = crates[i];
  let axes = axesOf(body.turn);
  let reach = abs(axes[0]) * body.half.x + abs(axes[1]) * body.half.y + abs(axes[2]) * body.half.z + params.grain;
  let low = vec3i(floor((body.position - reach) / COVER));
  let high = min(vec3i(floor((body.position + reach) / COVER)), low + 5); // 6 cells a side at most
  for (var x = low.x; x <= high.x; x++) {
    for (var y = low.y; y <= high.y; y++) {
      for (var z = low.z; z <= high.z; z++) {
        let cell = coverOf(vec3i(x, y, z));
        let place = atomicAdd(&coverCells[cell], 1u);
        if (place < COVER_PLACES) {
          atomicStore(&coverCells[cell + 1 + place], i);
        }
      }
    }
  }
}

// Sleep. A heap at rest is most of a scene and needs no solving: nothing in it changes. A crate
// sleeps when it has been calm for params.sleepAfter steps and no crate that has not is within a
// few neighbours of it. So one crate that stirs keeps awake, or wakes, those around it, a few
// crates farther at every step, and not a whole heap of thousands for one that trembles.
//
// Each crate keeps two numbers in one: in the low half, for how many steps it has been calm; in
// the high half, how many neighbours away the nearest crate that is not at rest is, FAR if none
// was found. `tire` counts the steps and starts the second number, 0 or FAR; `spread`, a few
// times, takes the least of the neighbours' and adds one.
const FAR = 0xffffu;
const REACH = 7u; // neighbours away a crate that moves is felt: as many as the times `spread` runs
const BRISK = 0.3; // m/s: above this a crate is moving for real, below it is only creeping

@compute @workgroup_size(64)
fn tire(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let body = crates[i];
  // A crate the ball touches, or is about to, is not calm: the hand wakes what it reaches.
  let handled = ballTouch(body.position, body.turn, body.half, body.shape).w > -MARGIN;
  // So is a crate that a moving particle touches: the particles under a crate asleep hold it up,
  // and when they go the crate must wake and fall, not hang where it was.
  let stirred = starts[i].stirred;
  let calm = !handled && stirred == 0 && length(body.velocity) < CALM && length(body.spin) * length(body.half) < CALM;
  let steps = select(0u, min((restBefore[i] & 0xffffu) + 1, 0xffffu), calm);
  // At rest: nothing to tell. Moving for real: it counts as 0 away from itself, and is felt
  // REACH neighbours far. Only creeping, as crates in a large pile do for a long time: it starts
  // one short of REACH, and keeps awake itself and the crates next to it, no farther.
  let brisk = handled || stirred > 1 || length(body.velocity) > BRISK || length(body.spin) * length(body.half) > BRISK;
  var away = select(REACH - 1, 0u, brisk);
  if (steps >= params.sleepAfter) {
    away = FAR;
  }
  restNow[i] = steps | (away << 16);
}

@compute @workgroup_size(64)
fn spread(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  var away = restBefore[i] >> 16;
  for (var s = 0u; s < LINKS; s++) {
    let j = links[i * LINKS + s];
    if (j != NONE) {
      away = min(away, min((restBefore[j] >> 16) + 1, FAR));
    }
  }
  restNow[i] = (restBefore[i] & 0xffffu) | (away << 16);
}

/** Whether a crate sleeps: no crate that is not at rest is near enough to matter. */
fn sleepy(i: u32) -> bool {
  return params.sleepAfter > 0 && (restBefore[i] >> 16) > REACH;
}

// A crate asleep has no speed, and where a substep would begin is where it is: to its neighbours
// it is something that does not move.
@compute @workgroup_size(64)
fn doze(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  var asleep = 0.0;
  // A kinematic body never sleeps: sleep would take away the speed it was given.
  if (sleepy(i) && crates[i].kinematic == 0) {
    asleep = 2.0;
    for (var s = 0u; s < LINKS; s++) {
      let j = links[i * LINKS + s];
      if (j != NONE && !sleepy(j)) {
        asleep = 1.0;
      }
    }
    let body = crates[i];
    crates[i].velocity = vec3f();
    crates[i].spin = vec3f();
    crates[i].fall = 0;
    starts[i] = Start(body.position, 0, body.turn, body.position, starts[i].held, body.turn);
  }
  crates[i].asleep = asleep;
}

@compute @workgroup_size(64)
fn clear(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < params.cells) {
    atomicStore(&cells[id.x * (PLACES + 1)], 0u);
  }
  // And the list of contacts is empty again: one thread says so.
  if (id.x == 0) {
    atomicStore(&used[0], 0u);
  }
}

@compute @workgroup_size(64)
fn fill(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let cell = cellOf(vec3i(floor(crates[i].position / CELL)));
  // The ticket machine of chapter 024: the count before the addition is this crate's place.
  let place = atomicAdd(&cells[cell], 1u) & ~STIRRED;
  if (crates[i].moved > 0) {
    atomicOr(&cells[cell], STIRRED); // a crate that moved is in this cell
  }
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
    // Two crates that have not moved are as near as they were: no need to look.
    if (list[s] != NONE && (crates[i].moved > 0 || crates[list[s]].moved > 0) && !near(i, list[s])) {
      list[s] = NONE;
      clearSet(i * SLOTS + s);
    }
  }
  // Then the crates of its cell and of the 26 around it. Two cells may share a place in the
  // table, and then a crate is met twice: the second time it is already in the list.
  let home = vec3i(floor(crates[i].position / CELL));
  let stirred = crates[i].moved > 0;
  for (var around = 0; around < 27; around++) {
    let cell = cellOf(home + vec3i(around % 3, (around / 3) % 3, around / 9) - 1);
    // A crate that has not moved can only get a new neighbour from one that has: it skips the
    // cells where nothing moved, and in the others the crates that did not.
    let head = atomicLoad(&cells[cell]);
    if (!stirred && (head & STIRRED) == 0) {
      continue;
    }
    let held = min(head & ~STIRRED, PLACES);
    for (var place = 0u; place < held; place++) {
      let j = atomicLoad(&cells[cell + 1 + place]);
      if (j == i || (!stirred && crates[j].moved == 0) || !near(i, j)) {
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
  newColors[i] = min(countTrailingZeros(~used), params.colors - 1);
}

// The outline of a face of one box as it lies over a face of another: up to 8 corners, each as
// three numbers measured on the face below, how far across it, how far up it, how high over it.
struct Outline {
  corners: array<vec3f, 8>,
  count: u32,
}

/**
 * Trims an outline to one side of the face below: keeps what lies within `limit` along `axis`
 * (0 across, 1 up) on the side `way` (1 or −1). Going round the outline, a corner inside is kept,
 * and where a side crosses the limit a new corner is made there: the usual way to clip a
 * polygon, known as Sutherland and Hodgman's.
 */
fn trim(shape: Outline, axis: u32, way: f32, limit: f32) -> Outline {
  var kept: Outline;
  for (var k = 0u; k < shape.count; k++) {
    let here = shape.corners[k];
    let next = shape.corners[(k + 1) % shape.count];
    let past = way * here[axis] - limit; // above 0: outside
    let pastNext = way * next[axis] - limit;
    if (past <= 0 && kept.count < 8) {
      kept.corners[kept.count] = here;
      kept.count++;
    }
    if ((past <= 0) != (pastNext <= 0) && kept.count < 8) {
      kept.corners[kept.count] = mix(here, next, past / (past - pastNext));
      kept.count++;
    }
  }
  return kept;
}

/** The middle of the edge of a box, along its axis `axis`, that lies farthest toward `toward`. */
fn edgeMiddle(c: vec3f, axes: mat3x3f, half: vec3f, axis: u32, toward: vec3f) -> vec3f {
  let one = (axis + 1) % 3;
  let two = (axis + 2) % 3;
  return c + axes[one] * (half[one] * side(dot(toward, axes[one]))) + axes[two] * (half[two] * side(dot(toward, axes[two])));
}

/**
 * Writes a set: takes `total` places in the list of contacts and fills them with the points found
 * now, each as its own crate sees it. A contact that was in the set one step ago, known by its
 * key, keeps what it remembers, and if it was stuck the two points that held (not with a ball,
 * whose point of contact is another at every step); a new one starts soft. With no place left in the list, the set stays empty.
 */
fn keepSet(
  block: u32,
  normal: vec3f,
  total: u32,
  lighter: f32,
  fresh: bool, // with a ball: a contact keeps its force, never the two points that held
  keys: ptr<function, array<u32, POINTS>>,
  pointsA: ptr<function, array<vec3f, POINTS>>,
  pointsB: ptr<function, array<vec3f, POINTS>>,
) {
  var first = 0u;
  var count = total;
  if (total > 0) {
    first = atomicAdd(&used[0], total);
    if (first + total > arrayLength(&contacts)) {
      count = 0;
    }
  }
  let old = oldSets[block];
  for (var k = 0u; k < count; k++) {
    var contact: Contact;
    contact.key = (*keys)[k];
    contact.stiffness = vec3f(STIFFNESS_MIN);
    // A new contact starts as stiff along its normal as it takes to stop the lighter of the two
    // in one substep, mass ÷ substep², as three-avbd does: from the softest, a tower sank by a
    // seventh of its height before its contacts had stiffened.
    contact.stiffness.x = max(STIFFNESS_MIN, lighter / (params.h * params.h) * START);
    contact.localA = (*pointsA)[k];
    contact.localB = (*pointsB)[k];
    for (var o = 0u; o < old.count; o++) {
      if ((oldContacts[old.first + o].key & ~HELD) != (*keys)[k]) {
        continue;
      }
      let before = oldContacts[old.first + o];
      contact.force = before.force;
      contact.stiffness = before.stiffness;
      if ((before.key & HELD) != 0 && !fresh) {
        contact.key = before.key;
        contact.localA = before.localA;
        contact.localB = before.localB;
      }
    }
    contacts[first + k] = contact;
  }
  sets[block] = Set(normal, count, first);
}

/** Whether a set can stay as it was one step ago: it was found then, and neither crate has moved. */
fn unmoved(block: u32, i: u32, j: u32) -> bool {
  if (crates[i].moved > 0 || oldSets[block].first == NONE) {
    return false;
  }
  return j == NONE || crates[j].moved == 0;
}

/** Keeps a set as it was one step ago: its contacts copied into the new list, nothing found again. */
fn copySet(block: u32) {
  let old = oldSets[block];
  var count = old.count;
  var first = 0u;
  if (count > 0) {
    first = atomicAdd(&used[0], count);
    if (first + count > arrayLength(&contacts)) {
      count = 0;
    }
  }
  for (var k = 0u; k < count; k++) {
    contacts[first + k] = oldContacts[old.first + k];
  }
  sets[block] = Set(old.normal, count, first);
}

// Once a step: the points of contact of a crate with the floor and with each neighbour of a
// higher number, from where the crates are now. They are kept as each crate sees them, so they
// follow the crates through the substeps of the step.
@compute @workgroup_size(64)
fn find(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let ca = crates[i].position;
  let qa = crates[i].turn;
  let halfA = crates[i].half;
  let back = conjugate(qa);
  var keys: array<u32, POINTS>;
  var pointsA: array<vec3f, POINTS>;
  var pointsB: array<vec3f, POINTS>;

  // The floor: each corner near it, or that will be within the step, against the point of the
  // floor under it.
  let floorReach = MARGIN + max(-crates[i].velocity.y, 0) * params.step;
  // With a well there is no floor; and a kinematic body goes through it, as the hand does.
  let floorOn = params.well.w == 0 && crates[i].kinematic == 0;
  let floorKept = floorOn && unmoved(i * SLOTS + FLOOR, i, NONE);
  var total = 0u;
  let ballA = crates[i].shape == BALL;
  for (var k = 0u; k < 8 * u32(floorOn && !floorKept && !ballA); k++) {
    let local = cornerOf(k, halfA);
    let corner = ca + rotate(qa, local);
    if (corner.y < floorReach) {
      keys[total] = k;
      pointsA[total] = local;
      pointsB[total] = vec3f(corner.x, 0, corner.z);
      total++;
    }
  }
  // A ball: its lowest point, against the point of the floor under its center.
  if (floorOn && ballA && !floorKept && ca.y - halfA.x < floorReach) {
    keys[0] = 0u;
    pointsA[0] = rotate(back, vec3f(0, -halfA.x, 0));
    pointsB[0] = vec3f(ca.x, 0, ca.z);
    total = 1u;
  }
  if (floorKept) {
    copySet(i * SLOTS + FLOOR);
  } else {
    keepSet(i * SLOTS + FLOOR, UP, total, crates[i].mass, ballA, &keys, &pointsA, &pointsB);
  }

  // Each neighbour of a higher number: how the two boxes meet, then the points where they do.
  let axesA = axesOf(qa);
  for (var s = 0u; s < LINKS; s++) {
    let j = links[i * LINKS + s];
    let block = i * SLOTS + s;
    if (j == NONE || j < i) {
      sets[block] = Set(vec3f(), 0, NONE);
      continue;
    }
    if (unmoved(block, i, j)) {
      copySet(block);
      continue;
    }
    let cb = crates[j].position;
    let qb = crates[j].turn;
    let halfB = crates[j].half;
    let backB = conjugate(qb);
    let axesB = axesOf(qb);
    let reach = reachOf(i, j);
    let ballB = crates[j].shape == BALL;
    if (ballA || ballB) {
      // With a ball there is one point of contact. `toA` is the normal of the set, from B to A.
      var toA = UP;
      var apart = 0.0;
      total = 0u;
      if (ballA && ballB) {
        // Two balls: along the line between their centers.
        let between = ca - cb;
        let far = length(between);
        toA = select(UP, between / far, far > 0);
        apart = far - halfA.x - halfB.x;
        pointsA[0] = rotate(back, -toA * halfA.x);
        pointsB[0] = rotate(backB, toA * halfB.x);
      } else {
        // A ball and a box: the point of the box nearest to the ball's center, as the box sees
        // it. A center inside the box leaves by the face it is least deep under.
        let ballIsA = ballA;
        let center = select(rotate(back, cb - ca), rotate(backB, ca - cb), ballIsA);
        let box = select(halfA, halfB, ballIsA);
        let radius = select(halfB.x, halfA.x, ballIsA);
        var nearest = clamp(center, -box, box);
        var out = center - nearest;
        var far = length(out);
        if (far > 0.000001) {
          out = out / far;
        } else {
          let depth = box - abs(center);
          out = vec3f(0, 0, side(center.z));
          far = -depth.z;
          if (depth.x <= depth.y && depth.x <= depth.z) {
            out = vec3f(side(center.x), 0, 0);
            far = -depth.x;
          } else if (depth.y <= depth.z) {
            out = vec3f(0, side(center.y), 0);
            far = -depth.y;
          }
          nearest = center - out * far; // on that face
        }
        apart = far - radius;
        if (ballIsA) {
          toA = rotate(qb, out); // out of the box B, toward the ball A
          pointsA[0] = rotate(back, -toA * radius);
          pointsB[0] = nearest;
        } else {
          toA = -rotate(qa, out); // out of the box A is toward the ball B
          pointsA[0] = nearest;
          pointsB[0] = rotate(backB, toA * radius);
        }
      }
      if (apart <= reach) {
        keys[0] = BALL_KEY;
        total = 1u;
      }
      keepSet(block, toA, total, lighterOf(crates[i].mass, crates[j].mass), true, &keys, &pointsA, &pointsB);
      continue;
    }
    let met = meet(ca, axesA, halfA, cb, axesB, halfB);
    total = 0u;
    if (met.apart > reach) {
      // too far apart to touch within the step
    } else if (met.kind == EDGES) {
      // Edge against edge: one contact, where the two edges pass nearest each other. A point of
      // each edge is its middle plus so far along its axis, s for A and t for B. The two that
      // are nearest are joined by a line at right angles to both edges, which gives s and t; a
      // point past the end of its edge is brought back to the end, and the other found again.
      let p = edgeMiddle(ca, axesA, halfA, met.axisA, met.normal);
      let q = edgeMiddle(cb, axesB, halfB, met.axisB, -met.normal);
      let alongA = axesA[met.axisA];
      let alongB = axesB[met.axisB];
      let lean = dot(alongA, alongB);
      let a = dot(q - p, alongA);
      let b = dot(q - p, alongB);
      let lengthA = halfA[met.axisA];
      let lengthB = halfB[met.axisB];
      var s = clamp((a - lean * b) / (1 - lean * lean), -lengthA, lengthA);
      let t = clamp(lean * s - b, -lengthB, lengthB);
      s = clamp(a + lean * t, -lengthA, lengthA);
      keys[0] = (EDGES << 24) | (met.axisA << 8) | met.axisB;
      pointsA[0] = rotate(back, p + alongA * s - ca);
      pointsB[0] = rotate(backB, q + alongB * t - cb);
      total = 1u;
    } else {
      // Face against face. Take the box whose face it is as the one below, and of the other box
      // the face that looks down at it most. That face's four corners, measured on the face
      // below, are trimmed to its four sides: what is left, up to 8 corners, are the points of
      // contact, each against the point of the face below right under it.
      let onA = met.kind == FACE_A;
      var c = cb;
      var axes = axesB;
      var half = halfB;
      var axis = met.axisB;
      var normal = -met.normal; // out of the face below, toward the other box
      var cAbove = ca;
      var axesAbove = axesA;
      var halfAbove = halfA;
      if (onA) {
        c = ca;
        axes = axesA;
        half = halfA;
        axis = met.axisA;
        normal = met.normal;
        cAbove = cb;
        axesAbove = axesB;
        halfAbove = halfB;
      }
      let middle = c + normal * half[axis];
      let across = axes[(axis + 1) % 3];
      let up = axes[(axis + 2) % 3];
      // Which face of the box above looks down most: the axis most along the normal.
      let looks = normal * axesAbove;
      var above = 2u;
      if (abs(looks.x) >= abs(looks.y) && abs(looks.x) >= abs(looks.z)) {
        above = 0u;
      } else if (abs(looks.y) >= abs(looks.z)) {
        above = 1u;
      }
      let middleAbove = cAbove - axesAbove[above] * (halfAbove[above] * side(looks[above]));
      let sideOne = axesAbove[(above + 1) % 3] * halfAbove[(above + 1) % 3];
      let sideTwo = axesAbove[(above + 2) % 3] * halfAbove[(above + 2) % 3];
      var shape: Outline;
      shape.count = 4;
      for (var k = 0u; k < 4; k++) {
        // round the face: + +, − +, − −, + −
        let corner = middleAbove + sideOne * select(-1.0, 1.0, k == 0 || k == 3) + sideTwo * select(-1.0, 1.0, k < 2);
        shape.corners[k] = (corner - middle) * mat3x3f(across, up, normal);
      }
      shape = trim(shape, 0, 1, half[(axis + 1) % 3]);
      shape = trim(shape, 0, -1, half[(axis + 1) % 3]);
      shape = trim(shape, 1, 1, half[(axis + 2) % 3]);
      shape = trim(shape, 1, -1, half[(axis + 2) % 3]);
      for (var k = 0u; k < shape.count; k++) {
        let corner = shape.corners[k];
        if (corner.z > reach) {
          continue; // too high over the face to touch it within the step
        }
        let below = middle + across * corner.x + up * corner.y;
        let over = below + normal * corner.z;
        keys[total] = (met.kind << 24) | (axis << 16) | (above << 8) | k;
        pointsA[total] = rotate(back, select(over, below, onA) - ca);
        pointsB[total] = rotate(backB, select(below, over, onA) - cb);
        total++;
      }
    }
    // The normal of a set goes from B to A.
    keepSet(block, -met.normal, total, lighterOf(crates[i].mass, crates[j].mass), false, &keys, &pointsA, &pointsB);
  }
}

// Once a step, after the contacts are found: the sets of contacts a crate is part of with its
// neighbours, as a short list. With a neighbour of a higher number the set is the crate's own;
// with one of a lower number it is that neighbour's, in the place the crate has in its list.
@compute @workgroup_size(64)
fn gather(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let list = (params.count + i) * LINKS;
  var found = 0u;
  for (var s = 0u; s < LINKS; s++) {
    let j = links[i * LINKS + s];
    if (j == NONE) {
      continue;
    }
    var block = i * SLOTS + s;
    if (j < i) {
      var place = NONE;
      for (var t = 0u; t < LINKS; t++) {
        if (links[j * LINKS + t] == i) {
          place = t;
        }
      }
      if (place == NONE) {
        continue;
      }
      block = j * SLOTS + place;
    }
    if (sets[block].count > 0) {
      links[list + found] = block;
      found++;
    }
  }
  if (found < LINKS) {
    links[list + found] = NONE;
  }
}

/**
 * The n-th set of contacts a crate is part of: 0 is its set with the floor, then those of the
 * list `gather` made. Gives the set, NONE after the last, and the other crate, NONE for the floor.
 */
fn setOf(i: u32, n: u32) -> vec2u {
  if (n == 0) {
    return vec2u(i * SLOTS + FLOOR, NONE);
  }
  let block = links[(params.count + i) * LINKS + n - 1];
  if (block == NONE) {
    return vec2u(NONE, NONE);
  }
  // The set is this crate's own, and the other is the neighbour in that place; or the other's.
  let owner = block / SLOTS;
  if (owner == i) {
    return vec2u(block, links[i * LINKS + block % SLOTS]);
  }
  return vec2u(block, owner);
}

/** Whether a set needs no work: the crate that keeps it sleeps, and so does the other, or it is the floor. */
fn resting(asleep: f32, other: u32) -> bool {
  if (asleep == 0) {
    return false;
  }
  return other == NONE || crates[other].asleep > 0;
}

// Once a substep, where there are particles, after they have pushed each other and the crates: the
// crate takes what they pushed it by. It moves and turns by it, and so does where it would go
// alone: the solve that follows holds the crate to where the particles left it, and adds only
// its contacts (decision 053).
@compute @workgroup_size(64)
fn shove(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let at = i * 8;
  // Read and emptied in one go, for the next substep.
  let push = vec3f(vec3i(atomicExchange(&pushes[at], 0), atomicExchange(&pushes[at + 1], 0), atomicExchange(&pushes[at + 2], 0))) / PUSH_UNITS;
  let twist = vec3f(vec3i(atomicExchange(&pushes[at + 3], 0), atomicExchange(&pushes[at + 4], 0), atomicExchange(&pushes[at + 5], 0))) / PUSH_UNITS;
  let pushers = atomicExchange(&pushes[at + 7], 0);
  // A particle that moves touched it: the crate is told, asleep or not, and `tire` will see.
  let stirred = atomicExchange(&pushes[at + 6], 0);
  if (stirred > 0) {
    starts[i].stirred = max(starts[i].stirred, f32(stirred));
  }
  let body = crates[i];
  // A crate asleep on particles that are no longer there: a cloth let down under it, grains that
  // flowed away slowly. Fewer than half of those that held it when it fell asleep touch it: it
  // wakes, as one a moving particle touched.
  if (body.asleep > 0 && starts[i].held > 0 && f32(pushers) < 0.5 * starts[i].held) {
    starts[i].stirred = 2;
  }
  if (body.asleep == 0) {
    starts[i].held = f32(pushers);
  }
  if (pushers == 0 || body.mass == 0 || body.asleep > 0) {
    return;
  }
  // A push moves the crate by push ÷ mass, and turns it by its twist over how hard it is to
  // turn, about each of its own axes.
  let moments = momentsOf(body);
  let shift = push / body.mass;
  let turn = rotate(body.turn, rotate(conjugate(body.turn), twist) / moments);
  // The push moves the crate out of the particles. How much of it also becomes speed: as much as
  // stops the crate going into them, and no more. A crate moves from where it began the substep
  // to where it ends it, and its speed is that distance over the time: so the part of the push
  // that must not become speed is given to where it began too. Without this a crate that fell on
  // particles that cannot give way, a taut net, came back up at 3 m/s and spun faster each time.
  var kept = 1.0; // the part of the push that becomes speed
  let size = length(shift);
  if (params.soft > 0 && size > 0) {
    let closing = -dot(starts[i].alone - starts[i].position, shift / size); // meters, this substep
    kept = clamp(closing / size, 0.0, 1.0);
  }
  crates[i].position = body.position + shift;
  crates[i].turn = turnBy(body.turn, turn);
  starts[i].position += shift * (1 - kept);
  starts[i].turn = turnBy(starts[i].turn, turn * (1 - kept));
  starts[i].alone += shift;
  starts[i].turnAlone = turnBy(starts[i].turnAlone, turn);
}

// Once a substep: each contact a crate keeps, made ready for the solve. Where its two points are
// now, how wrong its rules are, and what it takes of the force and stiffness it remembers.
@compute @workgroup_size(64)
fn prepare(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let asleep = crates[i].asleep;
  if (asleep > 1) {
    return; // nothing it touches is awake: its contacts stay as they are
  }
  let ca = starts[i].position;
  let qa = starts[i].turn;
  for (var n = 0u; n <= LINKS; n++) {
    let which = setOf(i, n);
    if (which.x == NONE) {
      break;
    }
    if (which.x / SLOTS != i || resting(asleep, which.y)) {
      continue; // the other crate keeps this set, or both sleep
    }
    var cb = vec3f();
    var qb = STILL;
    if (which.y != NONE) {
      cb = starts[which.y].position;
      qb = starts[which.y].turn;
    }
    let held = sets[which.x];
    let along = directions(held.normal);
    for (var k = 0u; k < held.count; k++) {
      let at = held.first + k;
      let contact = contacts[at];
      let armA = armOf(i, qa, contact.localA, -held.normal);
      let armB = armOf(which.y, qb, contact.localB, held.normal);
      // What it remembers, a little less at every substep. We once cut the force to what the
      // stiffness takes back in 1 mm, then 1 cm, of the two moving apart, against crates thrown
      // off by a force learned in an impact: since contacts begin stiff it is not needed, and
      // towers stand a little taller without it (decision 056, withdrawn).
      let force = contact.force * ALPHA * GAMMA;
      let stiffness = clamp(contact.stiffness * GAMMA, vec3f(STIFFNESS_MIN), vec3f(STIFFNESS_MAX));
      // Only an overlap is left in part for later; a gap is no error at all. A slide always is.
      let wrong = ((ca + armA) - (cb + armB)) * along;
      contacts[at].force = force;
      contacts[at].stiffness = stiffness;
      contacts[at].goalNormal = wrong.x - ALPHA * min(wrong.x, 0);
      contacts[at].goalAcross = wrong.y * (1 - ALPHA);
      contacts[at].goalAcross2 = wrong.z * (1 - ALPHA);
    }
  }
}

@compute @workgroup_size(64)
fn solve(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count || colors[i] != pick.color) {
    return;
  }
  let body = crates[i];
  if (body.mass == 0 || body.asleep > 0) {
    return;
  }
  let start = starts[i];
  let h2 = params.h * params.h;

  // How hard the crate is to turn, in the world: its moments about its own axes, turned with it.
  let moments = momentsOf(body);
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
  for (var n = 0u; n <= LINKS; n++) {
    let which = setOf(i, n);
    if (which.x == NONE) {
      break;
    }
    let block = which.x;
    let isA = block / SLOTS == i;
    var movedOther = vec3f();
    var turnedOther = vec3f();
    var startOther = STILL; // how the other was turned when the substep began
    if (which.y != NONE) {
      movedOther = movedOf(which.y);
      turnedOther = turnedOf(which.y);
      startOther = starts[which.y].turn;
    }
    let held = sets[block];
    let along = directions(held.normal);
    for (var k = 0u; k < held.count; k++) {
      let contact = contacts[held.first + k];
      var wrong: vec3f;
      var arm: vec3f;
      var side = 1.0;
      if (isA) {
        arm = armOf(i, q0, contact.localA, -held.normal);
        wrong = wrongBy(contact, along, arm, armOf(which.y, startOther, contact.localB, held.normal), moved, turnedBy, movedOther, turnedOther);
      } else {
        arm = armOf(i, q0, contact.localB, held.normal);
        wrong = wrongBy(contact, along, armOf(which.y, startOther, contact.localA, -held.normal), arm, movedOther, turnedOther, moved, turnedBy);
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
  let asleep = crates[i].asleep;
  if (asleep > 1) {
    return;
  }
  let moved = movedOf(i);
  let turnedBy = turnedOf(i);
  for (var n = 0u; n <= LINKS; n++) {
    let which = setOf(i, n);
    if (which.x == NONE) {
      break;
    }
    if (which.x / SLOTS != i || resting(asleep, which.y)) {
      continue; // the other crate keeps this set, or both sleep
    }
    var movedOther = vec3f();
    var turnedOther = vec3f();
    var startOther = STILL; // how the other was turned when the substep began
    if (which.y != NONE) {
      movedOther = movedOf(which.y);
      turnedOther = turnedOf(which.y);
      startOther = starts[which.y].turn;
    }
    let held = sets[which.x];
    let along = directions(held.normal);
    for (var k = 0u; k < held.count; k++) {
      let at = held.first + k;
      let contact = contacts[at];
      // Its force, and more stiffness where a rule is still wrong.
      let armA = armOf(i, starts[i].turn, contact.localA, -held.normal);
      let armB = armOf(which.y, startOther, contact.localB, held.normal);
      let wrong = wrongBy(contact, along, armA, armB, moved, turnedBy, movedOther, turnedOther);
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
      let stuck = push.w > 0 && push.x < 0 && length(wrong.yz) < STUCK;
      contacts[at].key = (contact.key & ~HELD) | select(0u, HELD, stuck);
    }
  }
}

// The last pass of a substep: the new speed of a crate, from how far it moved and turned. And a
// rule against bounce. A contact that stopped a crate, or a column of them, remembers the force it
// took, many times their weight, and at the next substeps pushes with it still: the crates leave
// again, each a little faster than the one below, as if on a spring. So a contact whose two
// points were touching when the substep began, and end it moving apart, forgets its force. How
// much depends on how far they parted, against how far that force could push them, force ÷
// stiffness: all of it at a fifth of that, less below, so that a tower breathing under its own
// weight forgets almost nothing. A fixed distance would not do: half a millimeter stopped the
// bounce of a tower of 30 and let one of 60 sink by more than a meter. Our own rule.
@compute @workgroup_size(64)
fn finish(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count || crates[i].mass == 0 || crates[i].asleep > 0) {
    return;
  }
  let moved = movedOf(i);
  let turnedBy = turnedOf(i);
  crates[i].fall = -dot(crates[i].velocity, downAt(crates[i].position));
  crates[i].velocity = moved / params.h;
  crates[i].spin = turnedBy / params.h;

  // The contacts this crate keeps: with the floor, and with its neighbours of a higher number.
  let q0 = starts[i].turn;
  var pressed = 0.0;
  for (var n = 0u; n <= LINKS; n++) {
    let which = setOf(i, n);
    if (which.x == NONE) {
      break;
    }
    let held = sets[which.x];
    // How hard this body is pressed on what it touches, in newtons: every set it is part of.
    for (var k = 0u; k < held.count; k++) {
      pressed += max(-contacts[held.first + k].force.x, 0);
    }
    if (which.x / SLOTS != i) {
      continue;
    }
    var movedOther = vec3f();
    var turnedOther = vec3f();
    var startOther = STILL;
    if (which.y != NONE) {
      movedOther = movedOf(which.y);
      turnedOther = turnedOf(which.y);
      startOther = starts[which.y].turn;
    }
    for (var k = 0u; k < held.count; k++) {
      let at = held.first + k;
      let contact = contacts[at];
      if (contact.goalNormal > TOUCHING || contact.force.x == 0) {
        continue;
      }
      // How far this crate's point went from the other's along the normal, in this substep.
      let gained = moved + cross(turnedBy, armOf(i, q0, contact.localA, -held.normal)) - movedOther - cross(turnedOther, armOf(which.y, startOther, contact.localB, held.normal));
      let parted = dot(held.normal, gained);
      if (parted > 0) {
        // How far its force would push the two apart, were nothing else to hold them: parting
        // by a share of that, SHARE, is enough to forget it all.
        let reach = max(-contact.force.x / contact.stiffness.x * SHARE, LET_GO);
        contacts[at].force = contact.force * max(1 - parted / reach, 0);
      }
    }
  }
  // Rolling resistance. A ball on a floor would roll for ever: friction acts where two things
  // slide, and a ball that rolls does not slide. A real one stops, since it and the floor give a
  // little where they press. So what presses a ball brakes its turning: a torque of `rolling` ×
  // that force × its radius, against its spin, which can stop it and not turn it back. The
  // friction of the contact then slows the ball itself, by 5/7 of rolling × g on a level floor.
  let body = crates[i];
  if (body.shape == BALL && params.rolling > 0 && pressed > 0) {
    let fast = length(body.spin);
    if (fast > 0) {
      let radius = body.half.x;
      let slower = params.rolling * pressed * radius / (0.4 * body.mass * radius * radius) * params.h;
      crates[i].spin = body.spin * max(1 - slower / fast, 0);
    }
  }
}
