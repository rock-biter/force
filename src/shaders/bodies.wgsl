// Rigid bodies that fall on walls and on each other, solved by AVBD (Augmented Vertex Block
// Descent) on the GPU, as docs/topics/coupling-trial.mjs does on the CPU (chapter 086).
//
// A body is a block of 6 numbers to find, 3 to move and 3 to turn. At each substep it starts from
// where it would go by its speed and gravity alone; then, a few times over, it sums what pulls it
// back there and what each of its contacts pushes, and solves a system of 6 equations for the move
// and the turn that balance them. Each contact remembers, from substep to substep, its force
// (lambda) and how stiff it has become.
//
// A contact is three rules, as in AVBD's own demo (avbd-demo3d, manifold.cpp). Along its normal,
// the two must not overlap. Along the two directions across it, they must not slide: the two are
// held together, with a force that, taken as one vector across the contact, is at most the
// friction times the push along the normal (a cone, not a limit for each direction: see
// `contactForce`), and beyond that it slides. While it holds, the contact keeps the two points
// that stuck together (static friction).
//
// Two bodies that touch cannot be solved at the same moment: each would move as if the other
// stood still. So every body has a color, different from those of the bodies near it, and each
// color is solved in a launch of its own, where a body reads its neighbours and none of them
// moves. A step is these passes, each a launch over all bodies. Once a step:
//
//   mark      says which bodies have moved, by more than 2 mm, since their contacts were found
//   clear     empties the grid of cells; this one is a launch over the cells
//   fill      writes the body in its cell
//   link      finds the bodies near it, in its cell and the 26 around: LINKS at most, each kept in
//             its place from step to step. Before who sleeps is decided: a body that comes fast
//             is then a neighbour of what it will reach in this step, and wakes it in time
//   tire      counts for how many steps each body has been calm, slow enough to be at rest
//   spread    a few times: how many neighbours away the nearest body not at rest is, so that
//             one body that moves keeps awake, or wakes, those around it
//   doze      a body at rest with none such near sleeps: it stays where it is, as if it were
//             the ground, and the passes of the substeps leave it alone
//   color     twice: the smallest color no neighbour of a lower number has. There are only so
//             many colors: a body that finds none free takes the last, and is then solved at
//             the same moment as a neighbour, each from where the other was (as webphysics does)
//   find      finds the points of contact with the walls and with each neighbour of a higher
//             number, which is the one that keeps the contacts of the pair: two boxes by
//             separating axes, face against face cut to shape, or edge against edge; a ball or a
//             capsule by the points of its core nearest the other. Two bodies that have not
//             moved keep the contacts they had, as three-avbd does: in a pile at rest that is
//             almost every pair
//   gather    lists, for each body, the sets of contacts it is part of
//
// Then at each substep:
//
//   begin     keeps where the body starts, and moves it on to its first guess; a kinematic
//             body goes on by the speed it was given
//   shove     where there are particles: the body takes what they pushed it by
//   prepare   makes each contact ready: where its points are now, what it remembers
//   solve     once for each color, a few times over: the system of 6 equations
//   learn     after each round of solves: what each contact has learned
//   finish    the new speed, from how far the body moved and turned; and a contact whose two
//             points are moving apart forgets the force it remembered, against bounce
//
// And where bodies bounce (decision 095), one more, and more for `finish` to do:
//
//   finish    also marks the contacts that bounce, those that pushed in this substep and whose
//             points were meeting fast when it began, and sums for each body what their kicks
//             would do
//   bounce    a body that was hit goes back to the speed it had before, and takes the kicks of
//             its contacts: along the normal, to part at a share of the speed of meeting, and
//             across it, for friction
//
// Neighbours and points of contact were found at every substep at first: once a step is a third
// of that work, and a pair that will meet within the step is found by its speed.
//
// With particles, the first step after the bodies are written anew begins with `uncover` and
// `cover`, and every step ends with them: the second grid, where a particle finds the bodies near
// it, as they are now.
//
// Still simple: a cell holds PLACES bodies and no more, and a body LINKS neighbours. With 8
// neighbours a body in a pile had no place left for some it
// touched, and sank into them: almost every deep overlap was such a pair.

struct Params {
  h: f32, // the time of a substep, in seconds
  walls: u32, // how many walls there are, the ground among them (decision 084): see `planes`
  count: u32,
  cells: u32, // how many cells the table has: a power of 2
  // How many sets of contacts with a ground with hills each body has, after those of the walls
  // (decision 106): GROUNDS, or 0 in a world with no such ground, in its lowest 8 bits. Above
  // them, two flags for the step after the ground was given other heights: 0x100, its contacts
  // are found again for every body (decision 108); 0x200, it moves to those heights from the
  // ones before, and carries what lies on it (decision 110). Read through `groundSets` and
  // `groundMoving`.
  grounds: u32,
  step: f32, // the time of a whole step, in seconds
  colors: u32, // how many colors there are
  sleepAfter: u32, // steps of calm after which a body sleeps; 0: never
  coverCells: u32, // how many cells the table of `cover` has: a power of 2
  grain: f32, // meters: how near a body a particle can be and still touch it
  // More than 0, a soft landing (decision 073): the push of the particles stops a body, and does
  // not send it back.
  // See `shove`.
  soft: f32,
  // How much a ball resists rolling: the part of what presses it on what it touches that brakes
  // its turning, at its radius. 0: a ball on a floor rolls for ever.
  rolling: f32,
  // Gravity (decision 078): how many sources there are, and two sets of four numbers for each.
  // See gravity.wgsl, which is added after this text.
  sourceCount: u32,
  // The largest bounce any two materials have (decision 095). 0: nothing bounces, the contacts
  // are not looked at for it, and the pass `bounce` is not run. The bounce of each pair is in
  // `materials`.
  restitution: f32,
  sources: array<vec4f, 16>,
  // The walls: a normal of length 1 that points to where the bodies are, and in w the constant of
  // the plane as three.js has it, so that a point p is on it where dot(normal, p) + w = 0.
  planes: array<vec4f, WALLS>,
  // The material of each wall, as its row in `materials`: wall w is wallRows[w / 4][w % 4].
  // After the walls, in place WALLS, that of a ground with hills.
  wallRows: array<vec4u, 2>,
}

// The table of pairs of materials (decision 097): for the materials of rows a and b, in place
// a × MATERIALS + b, the friction between them in x and their bounce in y. The CPU fills it,
// the same for a with b and b with a; a shader only reads the place of a pair. A uniform, so
// not one of the 8 storage buffers a shader can have (decision 052).
struct Materials {
  pairs: array<vec4f, 1024>, // MATERIALS × MATERIALS
}

// 96 bytes: six sets of four numbers. The page draws from the first two and the last two.
struct Body {
  position: vec3f, // of its center, in meters
  mass: f32, // in kg; 0 for a body that never moves
  turn: vec4f, // a quaternion, x y z w
  velocity: vec3f, // in m/s
  fall: f32, // its velocity upward, against the way things fall, one substep ago
  spin: vec3f, // how fast it turns, in radians a second, around the direction of the vector
  moved: f32, // 1 if it has moved since its contacts were last found, 2 if it is another body since: see mark
  half: vec3f, // its half sizes, in meters; for a ball, its radius three times; for a capsule, those of the box around it
  asleep: f32, // 0 awake; 1 asleep next to a body that is awake; 2 asleep among the asleep
  shape: f32, // BOX, BALL or CAPSULE; for a hull, HULL plus the place where it starts in `hulls`
  row: f32, // its material, as a row of the table `materials` (decision 100): 0 is the world's own
  // 1 for a body that is kinematic (decision 069): who uses the engine says where it goes, as a speed for
  // the step, and nothing in the simulation moves it or stops it. The others feel it as a body
  // that moves and never gives way. Its mass is 0, as for one that never moves.
  kinematic: f32,
  gravityScale: f32, // what gravity is multiplied by for this body: 1 as it is, 0 none
}

// The shapes a body can have: a box; a ball, which touches everything at one point; a capsule, a
// segment with a radius around it, which touches at one point or two (decision 092).
const BOX = 0.0;
const BALL = 1.0;
const CAPSULE = 2.0;
// A convex hull (decision 114): the shape of a body is this plus the texel where its hull starts
// in the texture `hulls`. Many bodies can have one hull. `half` is then half the sizes of the box
// around it. Where a hull has no code of its own yet, it is met as that box.
const HULL = 3.0;
// Whether the world has a hull: body-passes.ts writes `true` here for one that has, so that a
// world of crates compiles and runs none of the code of hulls.
const HULLS = false;
// Whether the world has a body made of several parts (decision 118): body-passes.ts writes
// `true` here for one that has. The shape of such a body is below 0: −1 less the texel where
// its compound starts in the texture of the hulls.
const COMPOUNDS = false;
// How many texels wide the texture of the hulls is: as in hull.ts.
const HULL_WIDE = 256u;
// Texels a hull starts with before its vertices: its counts, its moments, and the middle and the
// half sizes of the box that holds it tightly.
const HULL_HEAD = 4u;
// Meters: vertices of a hull this near the level of its deepest one lie on the same thing.
const HULL_LEVEL = 0.01;
// The key of the first contact a ball or a capsule has with another body; a capsule's second is
// one more.
const BALL_KEY = 0x10000000u;

// Where a body was when the substep began, and where it would go alone.
struct Start {
  position: vec3f,
  // Whether a particle that moves touched the body in the last substep (grains.wgsl): 1 for one
  // that creeps, 2 for one that moves for real. Not a part of where the body starts: it is
  // here because here four bytes were free.
  stirred: f32,
  turn: vec4f,
  alone: vec3f,
  // How many particles touched the body in the last substep it was awake (grains.wgsl): what
  // held it up when it fell asleep. Here too because four bytes were free.
  held: f32,
  turnAlone: vec4f,
}

// One point of contact between a body A and a body B, or a wall as B. Its three numbers are
// along the normal from B to A, then along the two directions across it. 64 bytes, so that a
// pass reads one stretch of memory for each: most of what a step costs is reading contacts. The
// two points are kept as each body sees them, and turned into the world when needed.
struct Contact {
  localA: vec3f, // A's point as A sees it
  key: u32, // which point of the pair it is; its highest bit, HELD: it did not slide one substep ago
  localB: vec3f, // B's point as B sees it; for a wall, the point itself
  goalNormal: f32, // how wrong its rule along the normal was when the substep began, less what is left for later
  stiffness: vec3f,
  goalAcross: f32, // the same for the first rule across
  force: vec3f, // what it remembers
  goalAcross2: f32, // and for the second
}

// The contacts of a body with one neighbour, or with a wall: their normal, and where they
// are in the list of all contacts.
struct Set {
  normal: vec3f,
  count: u32,
  first: u32,
  // For a set with a ground with hills that moves (decision 110): how far the ground under the
  // body goes along the normal in this step, in meters; 0 for any other set, and for a ground
  // that stays. The passes of a substep take the ground for a thing that moves that far, a part
  // in each substep, as they take a kinematic body.
  lift: f32,
  // What the materials of the two are to each other: their friction in x, their bounce in y.
  // Read from the table of pairs once a step, when the set is written (`find`), so that the
  // passes of a substep, which read the set anyway, read nothing more for it.
  mix: vec2f,
}

// Where a body was when its contacts were last found.
struct Anchor {
  position: vec3f,
  turn: vec4f,
}

struct Pick {
  color: u32, // the color this launch solves
}

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> bodies: array<Body>;
@group(0) @binding(2) var<storage, read_write> starts: array<Start>;
// The bodies near each body: LINKS numbers each, NONE where there is none. Then, as many numbers
// again for each body: the sets of contacts it is part of with its neighbours, its own and
// theirs, only those that have contacts, one after the other and NONE after the last. Written
// once a step, so that the passes of each substep go through a short list and not all the places.
@group(0) @binding(3) var<storage, read_write> links: array<u32>;
// Each body has SLOTS sets of contacts: one for each link, used when the neighbour has a higher
// number, then one for each wall, then one for each slope of a ground with hills it touches. The contacts themselves are in one list for all bodies,
// each set a run of it: a body takes as many places as it has contacts, and no more.
@group(0) @binding(4) var<storage, read_write> sets: array<Set>;
@group(0) @binding(5) var<storage, read_write> contacts: array<Contact>;
@group(0) @binding(6) var<uniform> materials: Materials;
// The hulls, one after another, four floats a texel: a texture, since a shader has no storage
// buffer to spare (decision 114). A hull that starts at texel s: in s how many vertices, faces
// and edges it has, and how many corners its faces have in all; in s + 1 its moments of inertia
// for 1 kg; in s + 2 and s + 3 the middle and the half sizes of the box that holds it tightly,
// as the hull sees it; then its vertices, the planes of its faces, for each face where its corners start
// and how many they are, the corners of the faces four a texel, and its edges, each as its two
// ends and its two faces.
@group(0) @binding(7) var hulls: texture_2d<f32>;
@group(1) @binding(0) var<storage, read> colors: array<u32>;
@group(1) @binding(1) var<storage, read_write> newColors: array<u32>;
@group(2) @binding(0) var<uniform> pick: Pick;
// For `tire`, `spread` and `doze`, in the place of the colors: for how many steps each body has
// been calm, and how near a body not at rest is. Twice, as the colors: read from one, written in
// the other.
@group(1) @binding(0) var<storage, read> restBefore: array<u32>;
@group(1) @binding(1) var<storage, read_write> restNow: array<u32>;
// For `uncover` and `cover`, in the place of the colors: a second grid, of small cells, for the
// particles that meet the bodies (grains.wgsl). A body is written in every cell its box reaches
// into, so that a particle reads the one cell it is in and finds every body it may touch. Each
// cell is how many bodies asked for a place, then COVER_PLACES bodies.
@group(1) @binding(0) var<storage, read_write> coverCells: array<atomic<u32>>;
// For `shove`, in the place of the colors: what the particles that touched a body in this
// substep pushed it by (grains.wgsl), 8 whole numbers for each body. Many particles add to the
// same body at once, and only whole numbers can be added by many threads: so the pushes are kept
// in units of 1 / PUSH_UNITS. First three: the sum of the pushes, each along its normal. Next
// three: the sum of how each would turn the body, its arm × the push. Then whether a particle
// that moves touches it, 1 for one that creeps and 2 for one that moves for real. The last: how
// many particles touch it, counted before they push.
@group(1) @binding(0) var<storage, read_write> pushes: array<atomic<i32>>;
// For `finish` and `bounce`, in the place of the colors: for each body, what a kick of 1 at every
// one of its contacts that bounce would add to its speed and to its spin, summed, and how many
// such contacts it has.
struct Hit {
  shift: vec3f,
  count: f32,
  turn: vec3f,
}
@group(1) @binding(0) var<storage, read_write> hits: array<Hit>;
// For `mark` alone, in the place of the colors.
@group(1) @binding(0) var<storage, read_write> anchors: array<Anchor>;
// The grid: space cut into cells of CELL meters, kept in a table where a cell's place comes from
// its three whole coordinates (a hash), so the world has no walls. Each cell is PLACES + 1
// numbers: how many bodies asked for a place, then the bodies that got one. Many threads write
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
const WALLS = 6u; // walls a world can have, the ground among them
const MATERIALS = 32u; // materials a world can have: the table of pairs has a place for each two
const GROUNDS = 4u; // slopes of a ground with hills a body can touch: a set of contacts each
// LINKS, the walls and the slopes of the ground: the set of wall w is LINKS + w, and that of
// the slope t is LINKS + WALLS + t
const SLOTS = 30u;
const POINTS = 8u; // contacts a set can have
// While the edges of a mesh are tried against one part of a body of several parts
// (bodies-compounds.wgsl): which part, or none; where it is in its body; how it is turned
// there. Each thread has its own.
var<private> partTried: u32 = 0xffffffffu;
var<private> partAt: vec3f;
var<private> partTurn: vec4f;
const NONE = 0xffffffffu;
const HELD = 0x80000000u; // in a contact's key: the contact is stuck
const LIVE = 0x40000000u; // in a contact's key: it bounces in this substep (see `finish`)
const CELL = 2.2; // meters: no smaller than how far apart two bodies that may touch in a step can be
const PUSH_UNITS = 100000.0; // as in grains.wgsl
const COVER = 0.6; // meters: the side of a cell of the second grid, as in grains.wgsl
const COVER_PLACES = 16u; // bodies a cell of it can hold, as in body-passes.ts
const COVER_SIDE = 16; // cells along each axis a body covers at most: a body up to 9.6 m wide
const PLACES = 63u; // bodies a cell can hold
const STIRRED = 0x80000000u; // in a cell's count: a body in it has moved

const ALPHA = 0.99; // the share of an overlap already there that is left for later. With 0.95,
// right for our particles (chapter 084), more bodies bounced off a pile and it ended less still
const GAMMA = 0.999; // how much of what a contact remembers is kept
const BETA = 1e6; // how fast a contact stiffens, for each meter still wrong
const STIFFNESS_MIN = 1.0;
const STIFFNESS_MAX = 1e10;
const TOUCHING = 0.001; // meters: two points nearer than this along the normal are touching
const SHARE = 0.2; // the share of how far a contact's force would push two things apart that is enough, once they part by it, for the contact to forget the force
const LET_GO = 0.0002; // meters: the least of that, for a contact that holds almost nothing // meters: a contact whose points part by this much in a substep forgets its force
const CALM = 0.03; // m/s: a body slower than this, at its center and at its corners, is calm
const SAME = 0.002; // meters: a body that moved less than this since its contacts were found has not moved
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
fn contactForce(stiffness: vec3f, wrong: vec3f, kept: vec3f, friction: f32) -> vec4f {
  var force = stiffness * wrong + kept;
  force.x = min(force.x, 0);
  let most = abs(force.x) * friction;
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

/** Whether a shape is a ball or a capsule: a core with a radius around it. */
fn isRound(shape: f32) -> bool {
  return shape == BALL || shape == CAPSULE;
}

/** A texel of the texture of the hulls, by its number. */
fn hullTexel(k: u32) -> vec4f {
  return textureLoad(hulls, vec2u(k % HULL_WIDE, k / HULL_WIDE), 0);
}

/** Where the compound of a shape below 0 starts in the texture. */
fn compoundOf(shape: f32) -> u32 {
  return u32(-shape - 1.0);
}

/** Where the hull of a shape starts in the texture. */
fn hullOf(shape: f32) -> u32 {
  return u32(shape - HULL);
}

/**
 * How hard a body is to turn about each of its own axes, in kg m²: a box of its half sizes; a
 * solid ball, 2/5 of its mass times its radius squared; a capsule, as a cylinder and two half
 * balls, each of its share of the mass; a hull, what was worked out for it when it was made.
 */
fn momentsOf(body: Body) -> vec3f {
  if (HULLS && body.shape >= HULL) {
    return body.mass * hullTexel(hullOf(body.shape) + 1).xyz;
  }
  if (COMPOUNDS && body.shape < 0) {
    return body.mass * hullTexel(compoundOf(body.shape) + 1).xyz;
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
 * From the center of the body j to its point of a contact, as the substep began: for a box the
 * point it keeps, turned as the box was; for a ball or a capsule the point of its core it keeps,
 * turned, and then a radius along `toOther`, whatever way the body has turned about its core. So
 * a ball or a capsule that rolls is always held at the point under it, and not at one that has
 * turned away. NONE is a wall.
 */
fn armOf(j: u32, turn: vec4f, local: vec3f, toOther: vec3f, key: u32, isA: bool) -> vec3f {
  if (j != NONE) {
    if (isRound(bodies[j].shape)) {
      return rotate(turn, local) + toOther * bodies[j].half.x;
    }
    // A body made of several parts, touched at a part that is a ball or a capsule: the point it
    // keeps is of that part's core, and the arm goes a radius on toward the other, as for a
    // ball. Kept at a point of its surface, which turns with the body, the push of what is
    // under a ball that rolls would turn it faster. The key of the contact says which part,
    // and whether it is round (bodies-compounds.wgsl).
    if (COMPOUNDS && bodies[j].shape < 0) {
      let rounded = (key >> select(21u, 20u, isA)) & 1u;
      if (rounded == 1u) {
        let part = (key >> select(26u, 22u, isA)) & 15u;
        let radius = hullTexel(compoundOf(bodies[j].shape) + HULL_HEAD + 3u * part + 2u).x;
        return rotate(turn, local) + toOther * radius;
      }
    }
  }
  return rotate(turn, local);
}

/**
 * How hard a capsule of this mass, radius and straight length is to turn about its own axes: the
 * cylinder as a cylinder, and each half ball about its flat side, 2/5 of its mass times the radius
 * squared, moved out to where it sits. The same in meeting.wgsl.
 */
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

/** The lighter of two masses, for a new contact: one that never moves, a mass of 0, does not count. */
fn lighterOf(a: f32, b: f32) -> f32 {
  if (a == 0 || b == 0) {
    return max(a, b);
  }
  return min(a, b);
}

/** How a body is pulled, in m/s²: gravity where it is, times its own scale. */
fn gravityOn(body: Body) -> vec3f {
  return gravityAt(body.position) * body.gravityScale;
}

/** Which way a pull makes things fall, as a unit vector: down the Y axis where there is none. */
fn downOf(gravity: vec3f) -> vec3f {
  let strength = length(gravity);
  return select(vec3f(0, -1, 0), gravity / strength, strength > 0.000001);
}

/** How far the body j has moved since the substep began. */
fn movedOf(j: u32) -> vec3f {
  return bodies[j].position - starts[j].position;
}

/** How far the body j has turned since the substep began, as a rotation vector. */
fn turnedOf(j: u32) -> vec3f {
  return turned(bodies[j].turn, starts[j].turn);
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

/** How near two bodies must be to get a contact: the margin, and how far they close in a step. */
fn reachOf(i: u32, j: u32) -> f32 {
  return MARGIN + distance(bodies[i].velocity, bodies[j].velocity) * params.step + sweepOf(i) + sweepOf(j);
}

/**
 * How far the farthest corner of a kinematic body goes in a step by turning: the end of a blade can
 * be fast where its center stands still. 0 for the others.
 */
fn sweepOf(i: u32) -> f32 {
  return select(0.0, length(bodies[i].spin) * length(bodies[i].half) * params.step, bodies[i].kinematic > 0);
}

/** Whether the bodies i and j are near enough to touch within this step. */
fn near(i: u32, j: u32) -> bool {
  // Two that nothing moves have nothing to say to each other. Their contacts would take places in
  // the list, and with many of them side by side the bodies that do fall would find none left.
  if (bodies[i].mass == 0 && bodies[j].mass == 0) {
    return false;
  }
  // First each as a ball around its corners, which costs little and rules out most; then the
  // boxes themselves, so that a body's few places for neighbours go to those that may touch it.
  let reach = reachOf(i, j);
  let balls = length(bodies[i].half) + length(bodies[j].half) + reach;
  if (distance(bodies[i].position, bodies[j].position) >= balls) {
    return false;
  }
  // A hull is not in the middle of the box around it, since a body is where its center of mass
  // is: a cone's is a quarter of the way up. So for a hull the box that holds it tightly, which
  // the hull keeps with where its middle is.
  var middleI = bodies[i].position;
  var halfI = bodies[i].half;
  var middleJ = bodies[j].position;
  var halfJ = bodies[j].half;
  if (HULLS && bodies[i].shape >= HULL) {
    let start = hullOf(bodies[i].shape);
    middleI += rotate(bodies[i].turn, hullTexel(start + 2).xyz);
    halfI = hullTexel(start + 3).xyz;
  }
  if (HULLS && bodies[j].shape >= HULL) {
    let start = hullOf(bodies[j].shape);
    middleJ += rotate(bodies[j].turn, hullTexel(start + 2).xyz);
    halfJ = hullTexel(start + 3).xyz;
  }
  // and so for a body made of several parts, which keeps its box in the same two texels
  if (COMPOUNDS && bodies[i].shape < 0) {
    let start = compoundOf(bodies[i].shape);
    middleI += rotate(bodies[i].turn, hullTexel(start + 2).xyz);
    halfI = hullTexel(start + 3).xyz;
  }
  if (COMPOUNDS && bodies[j].shape < 0) {
    let start = compoundOf(bodies[j].shape);
    middleJ += rotate(bodies[j].turn, hullTexel(start + 2).xyz);
    halfJ = hullTexel(start + 3).xyz;
  }
  let between = meet(
    middleI, axesOf(bodies[i].turn), halfI,
    middleJ, axesOf(bodies[j].turn), halfJ,
  );
  if (between.apart >= reach) {
    return false;
  }
  // The boxes may touch: for a hull, one more look, which costs a read for each of its faces.
  if (HULLS && bodies[i].shape >= HULL) {
    if (pastFace(i, middleJ, axesOf(bodies[j].turn), halfJ, reach)) {
      return false;
    }
  }
  if (HULLS && bodies[j].shape >= HULL) {
    if (pastFace(j, middleI, axesOf(bodies[i].turn), halfI, reach)) {
      return false;
    }
  }
  return true;
}

/**
 * Whether a box lies whole past one of the faces of the hull of body i, by more than `reach`:
 * then the two cannot touch, though the boxes around them do. A box around a cone is mostly air.
 */
fn pastFace(i: u32, middle: vec3f, axes: mat3x3f, half: vec3f, reach: f32) -> bool {
  let start = hullOf(bodies[i].shape);
  let head = vec4u(hullTexel(start));
  let planes = start + HULL_HEAD + head.x;
  // the box as the hull sees it: its middle, and its three axes
  let back = conjugate(bodies[i].turn);
  let center = rotate(back, middle - bodies[i].position);
  let x = rotate(back, axes[0]) * half.x;
  let y = rotate(back, axes[1]) * half.y;
  let z = rotate(back, axes[2]) * half.z;
  for (var f = 0u; f < head.y; f++) {
    let plane = hullTexel(planes + f);
    // the corner of the box nearest the face, along its normal
    let nearest = dot(plane.xyz, center) - abs(dot(plane.xyz, x)) - abs(dot(plane.xyz, y)) - abs(dot(plane.xyz, z));
    if (nearest - plane.w > reach) {
      return true;
    }
  }
  return false;
}

/**
 * A cell's three whole coordinates mixed into one number, for its place in a table: each times a
 * large odd number, and the three added. They were joined with XOR once, as the usual spatial hash
 * has it: then a cell and the cell mirrored through the origin on two axes, (1, 1, 1) and
 * (-1, -1, 1), got the same number, since negating two odd products leaves their XOR as it was.
 * Four cells around the middle of a scene shared one place, and a body past its places was lost
 * to them (chapter 133). Added, no two cells of a block 17 cells a side share a place in a table of
 * 16 384, nor of a block 11 a side in one of 2048. The same in meeting.wgsl.
 */
fn mixed(coords: vec3i) -> u32 {
  return u32(coords.x) * 73856093u + u32(coords.y) * 19349663u + u32(coords.z) * 83492791u;
}

/** The cell a point is in, as its place in the table. */
fn cellOf(coords: vec3i) -> u32 {
  return (mixed(coords) & (params.cells - 1)) * (PLACES + 1);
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
  var body = bodies[i];
  // A kinematic body goes on by the speed it was given, and by nothing else: its neighbours see how
  // far it has moved in this substep, as they do of any other.
  if (body.kinematic > 0) {
    starts[i] = Start(body.position, 0, body.turn, body.position, 0, body.turn);
    bodies[i].position = body.position + body.velocity * params.h;
    bodies[i].turn = turnBy(body.turn, body.spin * params.h);
    return;
  }
  if (body.asleep > 0) {
    return; // where it starts is where it is: doze wrote it
  }
  var start: Start;
  start.position = body.position;
  start.turn = body.turn;
  start.alone = body.position;
  start.held = starts[i].held;
  start.turnAlone = body.turn;
  if (body.mass > 0) {
    let h = params.h;
    let gravity = gravityOn(body);
    let down = downOf(gravity);
    start.alone = body.position + body.velocity * h + gravity * (h * h);
    start.turnAlone = turnBy(body.turn, body.spin * h);
    // The first guess: with as much of gravity as it fell by one substep ago, so a body at rest
    // starts from where it is (VBD, section 3.7).
    let fell = clamp((dot(body.velocity, down) + body.fall) / h / max(length(gravity), 0.000001), 0, 1);
    bodies[i].position = body.position + body.velocity * h + gravity * (fell * h * h);
    bodies[i].turn = start.turnAlone;
  }
  starts[i] = start;
}

// Once a step, first: whether the body has moved or turned since its contacts were last found,
// by more than SAME at its farthest corner. If it has, they will be found again now, and where it
// is now is kept to compare with later; if not, it keeps them, and what it is compared with stays,
// so that many small moves add up.
@compute @workgroup_size(64)
fn mark(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let body = bodies[i];
  let was = anchors[i];
  // Nothing kept: the row was written anew, by a body added, placed or made again, or its shape
  // changed (`forget` in body-passes.ts). It is then another body to the contacts the row had.
  let anew = dot(was.turn, was.turn) < 0.5;
  var moved = anew;
  if (!moved) {
    let swept = length(turned(body.turn, was.turn)) * length(body.half);
    moved = distance(body.position, was.position) + swept > SAME;
  }
  bodies[i].moved = select(f32(moved), 2.0, anew);
  if (moved) {
    anchors[i] = Anchor(body.position, body.turn);
  }
}

/** A cell of the second grid, as its place in the table. */
fn coverOf(coords: vec3i) -> u32 {
  return (mixed(coords) & (params.coverCells - 1)) * (COVER_PLACES + 1);
}

// This one is a launch over the cells of the second grid.
@compute @workgroup_size(64)
fn uncover(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < params.coverCells) {
    atomicStore(&coverCells[id.x * (COVER_PLACES + 1)], 0u);
  }
}

// At the end of a step: the body writes itself in every cell that a box around it, straight
// along the axes of the world and a particle wider, reaches into.
@compute @workgroup_size(64)
fn cover(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let body = bodies[i];
  let axes = axesOf(body.turn);
  var reach = abs(axes[0]) * body.half.x + abs(axes[1]) * body.half.y + abs(axes[2]) * body.half.z + params.grain;
  // A kinematic body is where it is told, however fast: it covers as far as it will go in the
  // step that comes, so that a particle in its way finds it before it arrives.
  if (body.kinematic > 0) {
    reach += length(body.velocity) * params.step + sweepOf(i);
  }
  let low = vec3i(floor((body.position - reach) / COVER));
  let high = min(vec3i(floor((body.position + reach) / COVER)), low + COVER_SIDE - 1);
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

// Sleep. A heap at rest is most of a scene and needs no solving: nothing in it changes. A body
// sleeps when it has been calm for params.sleepAfter steps and no body that has not is within a
// few neighbours of it. So one body that stirs keeps awake, or wakes, those around it, a few
// bodies farther at every step, and not a whole heap of thousands for one that trembles.
//
// Each body keeps two numbers in one: in the low half, for how many steps it has been calm; in
// the high half, how many neighbours away the nearest body that is not at rest is, FAR if none
// was found. `tire` counts the steps and starts the second number, 0 or FAR; `spread`, a few
// times, takes the least of the neighbours' and adds one.
const FAR = 0xffffu;
const REACH = 7u; // neighbours away a body that moves is felt: as many as the times `spread` runs
const BRISK = 0.3; // m/s: above this a body is moving for real, below it is only creeping

@compute @workgroup_size(64)
fn tire(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let body = bodies[i];
  // So is a body that a moving particle touches: the particles under a body asleep hold it up,
  // and when they go the body must wake and fall, not hang where it was.
  let stirred = starts[i].stirred;
  // A kinematic body on its way is moving for real however slow it is: what lies on it goes with it,
  // and asleep would be left behind, as a crate was on a platform slower than 3 cm/s (chapter 207).
  let told = body.kinematic > 0 && dot(body.velocity, body.velocity) + dot(body.spin, body.spin) > 0;
  let calm = !told && stirred == 0 && length(body.velocity) < CALM && length(body.spin) * length(body.half) < CALM;
  let steps = select(0u, min((restBefore[i] & 0xffffu) + 1, 0xffffu), calm);
  // At rest: nothing to tell. Moving for real: it counts as 0 away from itself, and is felt
  // REACH neighbours far. Only creeping, as bodies in a large pile do for a long time: it starts
  // one short of REACH, and keeps awake itself and the bodies next to it, no farther.
  let brisk = told || stirred > 1 || length(body.velocity) > BRISK || length(body.spin) * length(body.half) > BRISK;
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
  away = min(away, joinedAway(i)); // and through its joints, where the world has some
  restNow[i] = (restBefore[i] & 0xffffu) | (away << 16);
}

/** Whether a body sleeps: no body that is not at rest is near enough to matter. */
fn sleepy(i: u32) -> bool {
  return params.sleepAfter > 0 && (restBefore[i] >> 16) > REACH;
}

// A body asleep has no speed, and where a substep would begin is where it is: to its neighbours
// it is something that does not move.
@compute @workgroup_size(64)
fn doze(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  var asleep = 0.0;
  // A kinematic body never sleeps: sleep would take away the speed it was given.
  if (sleepy(i) && bodies[i].kinematic == 0) {
    asleep = 2.0;
    for (var s = 0u; s < LINKS; s++) {
      let j = links[i * LINKS + s];
      if (j != NONE && !sleepy(j)) {
        asleep = 1.0;
      }
    }
    if (joinedAwake(i)) {
      asleep = 1.0;
    }
    let body = bodies[i];
    bodies[i].velocity = vec3f();
    bodies[i].spin = vec3f();
    bodies[i].fall = 0;
    starts[i] = Start(body.position, 0, body.turn, body.position, starts[i].held, body.turn);
  }
  bodies[i].asleep = asleep;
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
  let cell = cellOf(vec3i(floor(bodies[i].position / CELL)));
  // The ticket machine of chapter 024: the count before the addition is this body's place.
  let place = atomicAdd(&cells[cell], 1u) & ~STIRRED;
  if (bodies[i].moved > 0) {
    atomicOr(&cells[cell], STIRRED); // a body that moved is in this cell
  }
  if (place < PLACES) {
    atomicStore(&cells[cell + 1 + place], i);
  } // one body too many stays out of the grid, and no body finds it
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
    // Two bodies that have not moved are as near as they were: no need to look.
    if (list[s] != NONE && (bodies[i].moved > 0 || bodies[list[s]].moved > 0) && (!near(i, list[s]) || joined(i, list[s]))) {
      list[s] = NONE;
      clearSet(i * SLOTS + s);
    }
  }
  // Then the bodies of its cell and of the 26 around it. Two cells may share a place in the
  // table, and then a body is met twice: the second time it is already in the list.
  let home = vec3i(floor(bodies[i].position / CELL));
  let stirred = bodies[i].moved > 0;
  for (var around = 0; around < 27; around++) {
    let cell = cellOf(home + vec3i(around % 3, (around / 3) % 3, around / 9) - 1);
    // A body that has not moved can only get a new neighbour from one that has: it skips the
    // cells where nothing moved, and in the others the bodies that did not.
    let head = atomicLoad(&cells[cell]);
    if (!stirred && (head & STIRRED) == 0) {
      continue;
    }
    let held = min(head & ~STIRRED, PLACES);
    for (var place = 0u; place < held; place++) {
      let j = atomicLoad(&cells[cell + 1 + place]);
      if (j == i || (!stirred && bodies[j].moved == 0) || !near(i, j)) {
        continue;
      }
      if (joined(i, j)) {
        continue; // a joint holds the two, and keeps them from touching (bodies-joints.wgsl)
      }
      // A neighbour has one place in the list. But with a body made of several parts the two
      // can push each other along several directions, each a set of its own (decision 118): so
      // the body of the lower number, which keeps the sets of the pair, keeps four places.
      var want = 1u;
      if (COMPOUNDS && i < j && (bodies[i].shape < 0 || bodies[j].shape < 0)) {
        want = 4u;
      }
      var have = 0u;
      for (var s = 0u; s < LINKS; s++) {
        have += u32(list[s] == j);
      }
      for (var s = 0u; s < LINKS; s++) {
        if (have < want && list[s] == NONE) {
          list[s] = j;
          clearSet(i * SLOTS + s);
          have++;
        }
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
 * now, each as its own body sees it. A contact that was in the set one step ago, known by its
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
  // What the set held one step ago is of no use if either body is another since, or of another
  // shape (`mark`): a contact that kept its two points would hold the corners of the shape of
  // before, and a box that grew into the ground would stay in it.
  let i = block / SLOTS;
  let place = block % SLOTS;
  var anew = bodies[i].moved > 1;
  if (place < LINKS) {
    let j = links[i * LINKS + place];
    if (j != NONE) {
      anew = anew || bodies[j].moved > 1;
    }
  }
  let olds = select(old.count, 0u, anew);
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
    for (var o = 0u; o < olds; o++) {
      if ((oldContacts[old.first + o].key & ~(HELD | LIVE)) != (*keys)[k]) {
        continue;
      }
      let before = oldContacts[old.first + o];
      contact.force = before.force;
      contact.stiffness = before.stiffness;
      if ((before.key & HELD) != 0 && !fresh) {
        contact.key = before.key & ~LIVE;
        contact.localA = before.localA;
        contact.localB = before.localB;
      }
    }
    contacts[first + k] = contact;
  }
  sets[block] = Set(normal, count, first, 0.0, mixOfSet(block));
}

/** Whether a set can stay as it was one step ago: it was found then, and neither body has moved. */
fn unmoved(block: u32, i: u32, j: u32) -> bool {
  if (bodies[i].moved > 0 || oldSets[block].first == NONE) {
    return false;
  }
  return j == NONE || bodies[j].moved == 0;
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
  sets[block] = Set(old.normal, count, first, 0.0, mixOfSet(block));
}

// Balls and capsules (decision 092). A capsule is a segment with a radius around it: every point
// within the radius of its core, a segment along its own y axis. A ball is a capsule whose core is
// a point. So both meet anything the same way: find the point of their core nearest the other,
// then do as for a ball, a radius out from it. The point of a round body that a contact keeps is
// the point of its core, as the body sees it: the radius is added toward the other when the
// contact is used (armOf).

const PARALLEL = 0.995; // two cores this near one direction, about 6 degrees, lie side by side
const GOLDEN = 0.618033989; // the golden ratio less 1: see roundBox
const STEPS = 24u; // narrowings of roundBox's search: the range left is 0.618^24, a 100 000th
const FACING = 0.9; // a face this near straight at a capsule's core, about 25 degrees, may have it lie along it

// The normal of the contacts two bodies have, from B to A, and how many there are.
struct Found {
  normal: vec3f,
  total: u32,
}

/** Half the length of the core of the body j: a capsule's, 0 for a ball. */
fn coreOf(j: u32) -> f32 {
  return select(0.0, bodies[j].half.y - bodies[j].half.x, bodies[j].shape == CAPSULE);
}

/**
 * Where two segments, p + s d and q + t e for s and t from 0 to 1, pass nearest each other: s and
 * t. The line between the two points is at right angles to both, which gives s; a point past the
 * end of its segment is brought back to the end, and the other found again, as for two edges of
 * boxes. A segment of length 0 is a point; two parallel ones take s at 0.
 */
fn nearestOnSegments(p: vec3f, d: vec3f, q: vec3f, e: vec3f) -> vec2f {
  let dd = dot(d, d);
  let ee = dot(e, e);
  let r = p - q;
  if (dd < 1e-12 && ee < 1e-12) {
    return vec2f(0);
  }
  if (dd < 1e-12) {
    return vec2f(0, clamp(dot(r, e) / ee, 0.0, 1.0));
  }
  let rd = dot(r, d);
  if (ee < 1e-12) {
    return vec2f(clamp(-rd / dd, 0.0, 1.0), 0);
  }
  let de = dot(d, e);
  let re = dot(r, e);
  let across = dd * ee - de * de; // 0 for two parallel segments
  var s = 0.0;
  if (across > 0.000001 * dd * ee) {
    s = clamp((de * re - rd * ee) / across, 0.0, 1.0);
  }
  var t = (de * s + re) / ee;
  if (t < 0) {
    t = 0;
    s = clamp(-rd / dd, 0.0, 1.0);
  } else if (t > 1) {
    t = 1;
    s = clamp((de - rd) / dd, 0.0, 1.0);
  }
  return vec2f(s, t);
}

/** How far a point is from a box of half sizes `half` around the origin: less than 0 inside. */
fn boxDistance(p: vec3f, half: vec3f) -> f32 {
  let past = abs(p) - half;
  return length(max(past, vec3f(0))) + min(max(past.x, max(past.y, past.z)), 0.0);
}

/**
 * The contacts of two round bodies, i as A and j as B: the nearest points of their cores, a
 * radius out from each. Two capsules that lie side by side touch along a stretch: a contact at
 * each end of it, or they would rock on one point.
 */
fn roundPair(
  i: u32,
  j: u32,
  reach: f32,
  keys: ptr<function, array<u32, POINTS>>,
  pointsA: ptr<function, array<vec3f, POINTS>>,
  pointsB: ptr<function, array<vec3f, POINTS>>,
) -> Found {
  let ca = bodies[i].position;
  let cb = bodies[j].position;
  let coreA = coreOf(i);
  let coreB = coreOf(j);
  let axisA = rotate(bodies[i].turn, UP);
  let axisB = rotate(bodies[j].turn, UP);
  let p = ca - axisA * coreA;
  let d = axisA * (2 * coreA);
  let q = cb - axisB * coreB;
  let e = axisB * (2 * coreB);
  let st = nearestOnSegments(p, d, q, e);
  let between = (p + d * st.x) - (q + e * st.y);
  let far = length(between);
  var normal = UP;
  if (far > 0.000001) {
    normal = between / far;
  } else {
    // Cores that cross: at right angles to both, on the side of A's center.
    let both = cross(axisA, axisB);
    if (length(both) > 0.001) {
      normal = normalize(both) * side(dot(ca - cb, both));
    }
  }
  // Each point as how far along its core, from its center: u for A, v for B.
  var u = vec2f(st.x * 2 * coreA - coreA);
  var v = vec2f(st.y * 2 * coreB - coreB);
  var count = 1u;
  if (coreA > 0 && coreB > 0 && abs(dot(axisA, axisB)) > PARALLEL) {
    // Side by side: the stretch of A's core between B's two ends, as seen along A's core.
    let one = dot(q - ca, axisA);
    let two = dot(q + e - ca, axisA);
    let low = max(-coreA, min(one, two));
    let high = min(coreA, max(one, two));
    if (high - low > 0.001) {
      u = vec2f(low, high);
      count = 2u;
      for (var k = 0u; k < 2; k++) {
        let t = clamp(dot(ca + axisA * u[k] - q, e) / dot(e, e), 0.0, 1.0);
        v[k] = t * 2 * coreB - coreB;
      }
    }
  }
  var total = 0u;
  for (var k = 0u; k < count; k++) {
    let apart = dot((ca + axisA * u[k]) - (cb + axisB * v[k]), normal) - bodies[i].half.x - bodies[j].half.x;
    if (apart <= reach) {
      (*keys)[total] = BALL_KEY + k;
      (*pointsA)[total] = vec3f(0, u[k], 0);
      (*pointsB)[total] = vec3f(0, v[k], 0);
      total++;
    }
  }
  return Found(normal, total);
}

/**
 * The contacts of a round body and a box, as the box sees things. First the point of the core
 * that goes deepest into the box, or comes nearest it. The distance from a box along a straight
 * line falls and then rises, so its least is found by narrowing a range, keeping each time the
 * part where it is smaller, a fixed number of times so that every thread does the same work: a
 * search by the golden ratio. A ball's core is a point, with nothing to search. Then, for a
 * capsule that lies along a face, the stretch of its core over it: a contact at each end.
 * three-avbd's capsules do these two things too (wgsl-capsule.ts, read at 615bfc6); written here
 * in our own way.
 */
fn roundBox(
  rounded: u32,
  box: u32,
  roundIsA: bool,
  reach: f32,
  keys: ptr<function, array<u32, POINTS>>,
  pointsA: ptr<function, array<vec3f, POINTS>>,
  pointsB: ptr<function, array<vec3f, POINTS>>,
) -> Found {
  let core = coreOf(rounded);
  let radius = bodies[rounded].half.x;
  let half = bodies[box].half;
  let turn = bodies[box].turn;
  let back = conjugate(turn);
  let center = rotate(back, bodies[rounded].position - bodies[box].position);
  let axis = rotate(back, rotate(bodies[rounded].turn, UP));
  let p = center - axis * core;
  let d = axis * (2 * core);
  var low = 0.0;
  var high = 1.0;
  for (var k = 0u; k < select(STEPS, 0u, core == 0); k++) {
    let one = high - (high - low) * GOLDEN;
    let two = low + (high - low) * GOLDEN;
    if (boxDistance(p + d * one, half) < boxDistance(p + d * two, half)) {
      high = two;
    } else {
      low = one;
    }
  }
  let t = (low + high) / 2;
  let point = p + d * t;
  var nearest = clamp(point, -half, half);
  var out = point - nearest;
  var far = length(out);
  if (far > 0.000001) {
    out = out / far;
  } else {
    // Inside the box: out by the face it is least deep under.
    let depth = half - abs(point);
    var least = 2u;
    if (depth.x <= depth.y && depth.x <= depth.z) {
      least = 0u;
    } else if (depth.y <= depth.z) {
      least = 1u;
    }
    out = vec3f(f32(least == 0u), f32(least == 1u), f32(least == 2u)) * side(point[least]);
    far = -depth[least];
    nearest = point - out * far;
  }
  // The face that looks most toward the core. If it looks almost straight at it, a capsule may
  // lie along it: then the stretch of the core over the face, between its four sides, gives a
  // contact at each end, each straight over the face, as a box's corners over a face do. The
  // nearest point alone is not enough: on a capsule that lies flat it is often at the edge of the
  // face, and the rest of the capsule, with no contact, would sink in.
  var face = 0u;
  if (abs(out.y) > abs(out.x)) {
    face = 1u;
  }
  if (abs(out.z) > abs(out[face])) {
    face = 2u;
  }
  let facing = vec3f(f32(face == 0u), f32(face == 1u), f32(face == 2u)) * side(out[face]);
  var ts = vec2f(t);
  var count = 1u;
  if (core > 0 && abs(out[face]) > FACING) {
    var first = 0.0;
    var last = 1.0;
    for (var a = 0u; a < 3; a++) {
      if (a == face) {
        continue;
      }
      if (abs(d[a]) < 0.000000001) {
        if (abs(p[a]) > half[a]) {
          last = -1.0; // the core runs beside the face, never over it
        }
        continue;
      }
      let one = (-half[a] - p[a]) / d[a];
      let two = (half[a] - p[a]) / d[a];
      first = max(first, min(one, two));
      last = min(last, max(one, two));
    }
    // Only if the nearest point is over the face too: a core that passes over an edge goes
    // deepest past it, where the face has no point to give.
    if (last - first > 0.001 && t > first - 0.01 && t < last + 0.01) {
      ts = vec2f(first, last);
      count = 2u;
      out = facing;
    }
  }
  var total = 0u;
  for (var k = 0u; k < count; k++) {
    let at = p + d * ts[k];
    var onBox = nearest;
    var apart = far - radius;
    if (count == 2u) {
      // Straight under the point of the core, on the face.
      let height = dot(at, facing) - half[face];
      onBox = at - facing * height;
      apart = height - radius;
    }
    if (apart <= reach) {
      let ofCore = vec3f(0, ts[k] * 2 * core - core, 0);
      (*keys)[total] = BALL_KEY + k;
      (*pointsA)[total] = select(onBox, ofCore, roundIsA);
      (*pointsB)[total] = select(ofCore, onBox, roundIsA);
      total++;
    }
  }
  let normal = rotate(turn, out); // out of the box, toward the rounded body
  return Found(select(-normal, normal, roundIsA), total);
}

// Once a step: the points of contact of a body with the walls and with each neighbour of a
// higher number, from where the bodies are now. They are kept as each body sees them, so they
// follow the bodies through the substeps of the step.
/**
 * How two boxes meet, and the points where they do, each as its own box sees it: up to 8 for
 * face against face, one for edge against edge. Gives the normal of the set, from j to i.
 */
fn boxPair(
  i: u32,
  j: u32,
  reach: f32,
  keys: ptr<function, array<u32, POINTS>>,
  pointsA: ptr<function, array<vec3f, POINTS>>,
  pointsB: ptr<function, array<vec3f, POINTS>>,
) -> Found {
  let ca = bodies[i].position;
  let qa = bodies[i].turn;
  let halfA = bodies[i].half;
  let back = conjugate(qa);
  let axesA = axesOf(qa);
  let cb = bodies[j].position;
  let qb = bodies[j].turn;
  let halfB = bodies[j].half;
  let backB = conjugate(qb);
  let axesB = axesOf(qb);
  var total = 0u;
  let met = meet(ca, axesA, halfA, cb, axesB, halfB);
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
    (*keys)[0] = (EDGES << 24) | (met.axisA << 8) | met.axisB;
    (*pointsA)[0] = rotate(back, p + alongA * s - ca);
    (*pointsB)[0] = rotate(backB, q + alongB * t - cb);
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
      (*keys)[total] = (met.kind << 24) | (axis << 16) | (above << 8) | k;
      (*pointsA)[total] = rotate(back, select(over, below, onA) - ca);
      (*pointsB)[total] = rotate(backB, select(below, over, onA) - cb);
      total++;
    }
  }
  // The normal of a set goes from B to A.
  return Found(-met.normal, total);
}

@compute @workgroup_size(64)
fn find(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let ca = bodies[i].position;
  let qa = bodies[i].turn;
  let halfA = bodies[i].half;
  let back = conjugate(qa);
  var keys: array<u32, POINTS>;
  var pointsA: array<vec3f, POINTS>;
  var pointsB: array<vec3f, POINTS>;

  // The walls (decision 084), the ground among them: each corner near one, or that will be
  // within the step, against the point of the wall under it along its normal. A set is kept from
  // the step before if the body did not move: walls never do (decision 086).
  let roundA = isRound(bodies[i].shape);
  let hullA = HULLS && bodies[i].shape >= HULL;
  let compoundA = COMPOUNDS && bodies[i].shape < 0;
  let coreA = coreOf(i);
  let axisA = rotate(qa, UP);
  for (var w = 0u; w < WALLS; w++) {
    let block = i * SLOTS + LINKS + w;
    let plane = params.planes[w];
    let normal = plane.xyz;
    let reach = MARGIN + max(-dot(bodies[i].velocity, normal), 0) * params.step;
    // A world has only so many walls; and one with no mass has nothing to do with them: a fixed
    // body stays where it is, and a kinematic one goes through them, as the hand does.
    let on = w < params.walls && bodies[i].mass > 0;
    let kept = on && unmoved(block, i, NONE);
    var total = 0u;
    for (var k = 0u; k < 8 * u32(on && !kept && !roundA && !hullA && !compoundA); k++) {
      let local = cornerOf(k, halfA);
      let corner = ca + rotate(qa, local);
      let gap = dot(normal, corner) + plane.w;
      if (gap < reach) {
        keys[total] = k;
        pointsA[total] = local;
        pointsB[total] = corner - gap * normal;
        total++;
      }
    }
    // A ball or a capsule: each end of its core, a radius from the wall, against the point of
    // the wall under it. A ball's core is a point, and has one end.
    for (var k = 0u; k < select(2u, 1u, coreA == 0) * u32(on && !kept && roundA); k++) {
      let along = select(-coreA, coreA, k == 1);
      let end = ca + axisA * along;
      let gap = dot(normal, end) + plane.w;
      if (gap - halfA.x < reach) {
        keys[total] = k;
        pointsA[total] = vec3f(0, along, 0);
        pointsB[total] = end - gap * normal;
        total++;
      }
    }
    // A hull: its vertices near the wall, as the corners of a box. A set holds POINTS of them
    // at most, so of many it keeps the deepest; then, of those about as deep, the ones that
    // lie farthest out along five directions on the wall, which are what the body stands on;
    // then, of all those near, the farthest out along two more, for a body that tips over.
    if (hullA && on && !kept) {
      let start = hullOf(bodies[i].shape);
      let vertices = u32(hullTexel(start).x);
      let along = directions(normal);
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
      for (var v = 0u; v < vertices; v++) {
        let gap = dot(normal, ca + rotate(qa, hullTexel(start + HULL_HEAD + v).xyz)) + plane.w;
        if (gap < reach && -gap > most[0]) {
          most[0] = -gap;
          chosen[0] = v;
        }
      }
      for (var v = 0u; v < vertices * u32(chosen[0] != NONE); v++) {
        let corner = ca + rotate(qa, hullTexel(start + HULL_HEAD + v).xyz);
        let gap = dot(normal, corner) + plane.w;
        if (gap >= reach) {
          continue;
        }
        let level = gap < -most[0] + HULL_LEVEL;
        for (var s = 1u; s < POINTS; s++) {
          let out = dot(corner, ways[s]);
          if (out > most[s] && (level || s >= 6)) {
            most[s] = out;
            chosen[s] = v;
          }
        }
      }
      for (var s = 0u; s < POINTS; s++) {
        var again = chosen[s] == NONE;
        for (var o = 0u; o < s; o++) {
          again = again || chosen[o] == chosen[s];
        }
        if (again) {
          continue;
        }
        let local = hullTexel(start + HULL_HEAD + chosen[s]).xyz;
        let corner = ca + rotate(qa, local);
        keys[total] = chosen[s];
        pointsA[total] = local;
        pointsB[total] = corner - (dot(normal, corner) + plane.w) * normal;
        total++;
      }
    }
    // A body made of several parts: the points of its parts (bodies-compounds.wgsl).
    if (compoundA && on && !kept) {
      total = compoundWall(i, plane, reach, &keys, &pointsA, &pointsB);
    }
    if (kept) {
      copySet(block);
    } else {
      keepSet(block, normal, total, bodies[i].mass, roundA, &keys, &pointsA, &pointsB);
    }
  }

  // A ground with hills: its slopes, as walls (bodies-ground.wgsl). Nothing in a world with none.
  findGround(i);

  // Each neighbour of a higher number: how the two boxes meet, then the points where they do.
  // The neighbours with which the pair has a hull, to do after the others, one after another
  // with none skipped between. On a GPU the threads of a group go together: done where they
  // fall among the 20 places, a thread with 3 such neighbours would wait for those of every
  // other thread at each place; gathered, it waits only while another has more than 3.
  var later: array<u32, LINKS>;
  var laters = 0u;
  for (var s = 0u; s < LINKS; s++) {
    let j = links[i * LINKS + s];
    let block = i * SLOTS + s;
    if (j == NONE || j < i) {
      sets[block] = Set(vec3f(), 0, NONE, 0.0, vec2f());
      continue;
    }
    if (unmoved(block, i, j)) {
      copySet(block);
      continue;
    }
    let roundB = isRound(bodies[j].shape);
    if (COMPOUNDS && (compoundA || bodies[j].shape < 0)) {
      // With a body made of several parts the list keeps several places for this neighbour:
      // the first does the pair and writes the sets of them all.
      var before = false;
      for (var t = 0u; t < s; t++) {
        before = before || links[i * LINKS + t] == j;
      }
      if (!before) {
        later[laters] = s;
        laters++;
      }
      continue;
    }
    if (HULLS && (hullA || bodies[j].shape >= HULL)) {
      // A pair with a hull is the costly one, and is left for after: see below.
      later[laters] = s;
      laters++;
      continue;
    }
    let reach = reachOf(i, j);
    if (roundA || roundB) {
      // A ball or a capsule, with anything: one or two points, a radius out from a core.
      var found: Found;
      if (roundA && roundB) {
        found = roundPair(i, j, reach, &keys, &pointsA, &pointsB);
      } else if (roundA) {
        found = roundBox(i, j, true, reach, &keys, &pointsA, &pointsB);
      } else {
        found = roundBox(j, i, false, reach, &keys, &pointsA, &pointsB);
      }
      keepSet(block, found.normal, found.total, lighterOf(bodies[i].mass, bodies[j].mass), true, &keys, &pointsA, &pointsB);
      continue;
    }
    let boxes = boxPair(i, j, reach, &keys, &pointsA, &pointsB);
    keepSet(block, boxes.normal, boxes.total, lighterOf(bodies[i].mass, bodies[j].mass), false, &keys, &pointsA, &pointsB);
  }
  // The pairs with a hull (bodies-hulls.wgsl): a ball or a capsule against a hull, by the point
  // of the hull nearest its core; a hull against a hull or a box, along the directions of their
  // faces and of their edges.
  for (var k = 0u; k < laters; k++) {
    let j = links[i * LINKS + later[k]];
    let block = i * SLOTS + later[k];
    let reach = reachOf(i, j);
    if (COMPOUNDS && (compoundA || bodies[j].shape < 0)) {
      compoundPair(i, j, reach);
      continue;
    }
    var found: Found;
    let rounded = roundA || isRound(bodies[j].shape);
    if (roundA) {
      found = roundHull(i, j, true, reach, &keys, &pointsA, &pointsB);
    } else if (rounded) {
      found = roundHull(j, i, false, reach, &keys, &pointsA, &pointsB);
    } else {
      found = hullPair(i, j, reach, &keys, &pointsA, &pointsB);
    }
    keepSet(block, found.normal, found.total, lighterOf(bodies[i].mass, bodies[j].mass), rounded, &keys, &pointsA, &pointsB);
  }
}

// Once a step, after the contacts are found: the sets of contacts a body is part of with its
// neighbours, as a short list. With a neighbour of a higher number the set is the body's own;
// with one of a lower number it is that neighbour's, in the place the body has in its list.
@compute @workgroup_size(64)
fn gather(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let list = arrayLength(&links) / 2 + i * LINKS;
  var found = 0u;
  for (var s = 0u; s < LINKS; s++) {
    let j = links[i * LINKS + s];
    if (j == NONE) {
      continue;
    }
    if (j < i) {
      // The sets of the pair are the other's: one in each place its list keeps for this body,
      // several with a body made of several parts.
      for (var t = 0u; t < LINKS; t++) {
        let block = j * SLOTS + t;
        if (links[j * LINKS + t] == i && sets[block].count > 0 && found < LINKS) {
          links[list + found] = block;
          found++;
        }
      }
      continue;
    }
    let block = i * SLOTS + s;
    if (sets[block].count > 0 && found < LINKS) {
      links[list + found] = block;
      found++;
    }
  }
  if (found < LINKS) {
    links[list + found] = NONE;
  }
}

/**
 * What the materials of the two things of a set of contacts are to each other: their friction
 * in x, their bounce in y. The body that keeps the set, and its neighbour in that place or,
 * past the neighbours, a wall. One read of the table of pairs, for `find`.
 */
fn mixOfSet(block: u32) -> vec2f {
  let owner = block / SLOTS;
  let place = block % SLOTS;
  var row = 0u;
  if (place < LINKS) {
    row = u32(bodies[links[owner * LINKS + place]].row);
  } else {
    // a wall, or past the walls a slope of the ground, whose material is kept after theirs
    let wall = min(place - LINKS, WALLS);
    row = params.wallRows[wall / 4u][wall % 4u];
  }
  let mine = min(u32(bodies[owner].row), MATERIALS - 1u);
  return materials.pairs[mine * MATERIALS + min(row, MATERIALS - 1u)].xy;
}

/** Whether the ground was given other heights for this step, and moves to them (decision 110). */
fn groundMoving() -> bool {
  return (params.grounds & 0x200u) != 0u;
}

/**
 * How far the wall or the ground of a set goes in a substep: nothing, but for a ground with hills
 * that moves, which goes its `lift` over the step, as much in each substep.
 */
fn groundMoved(held: Set) -> vec3f {
  return held.normal * (held.lift * params.h / params.step);
}

/** How many sets of contacts with a ground with hills a body has: GROUNDS, or 0 with none. */
fn groundSets() -> u32 {
  return params.grounds & 0xffu;
}

/**
 * The n-th set of contacts a body is part of: first its sets with the walls, then those of the
 * list `gather` made. Gives the set, NONE after the last, and the other body, NONE for a wall.
 */
fn setOf(i: u32, n: u32) -> vec2u {
  if (n < params.walls) {
    return vec2u(i * SLOTS + LINKS + n, NONE);
  }
  // then its sets with the slopes of a ground with hills, which are walls to it
  if (n < params.walls + groundSets()) {
    return vec2u(i * SLOTS + LINKS + WALLS + n - params.walls, NONE);
  }
  let block = links[arrayLength(&links) / 2 + i * LINKS + n - params.walls - groundSets()];
  if (block == NONE) {
    return vec2u(NONE, NONE);
  }
  // The set is this body's own, and the other is the neighbour in that place; or the other's.
  let owner = block / SLOTS;
  if (owner == i) {
    return vec2u(block, links[i * LINKS + block % SLOTS]);
  }
  return vec2u(block, owner);
}

/** Whether a set needs no work: the body that keeps it sleeps, and so does the other, or it is a wall. */
fn resting(asleep: f32, other: u32) -> bool {
  if (asleep == 0) {
    return false;
  }
  return other == NONE || bodies[other].asleep > 0;
}

// Once a substep, where there are particles, after they have pushed each other and the bodies: the
// body takes what they pushed it by. It moves and turns by it, and so does where it would go
// alone: the solve that follows holds the body to where the particles left it, and adds only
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
  // A particle that moves touched it: the body is told, asleep or not, and `tire` will see.
  let stirred = atomicExchange(&pushes[at + 6], 0);
  if (stirred > 0) {
    starts[i].stirred = max(starts[i].stirred, f32(stirred));
  }
  let body = bodies[i];
  // A body asleep on particles that are no longer there: a cloth let down under it, grains that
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
  // A push moves the body by push ÷ mass, and turns it by its twist over how hard it is to
  // turn, about each of its own axes.
  let moments = momentsOf(body);
  let shift = push / body.mass;
  let turn = rotate(body.turn, rotate(conjugate(body.turn), twist) / moments);
  // The push moves the body out of the particles. How much of it also becomes speed: as much as
  // stops the body going into them, and no more. A body moves from where it began the substep
  // to where it ends it, and its speed is that distance over the time: so the part of the push
  // that must not become speed is given to where it began too. Without this a body that fell on
  // particles that cannot give way, a taut net, came back up at 3 m/s and spun faster each time.
  var kept = 1.0; // the part of the push that becomes speed
  let size = length(shift);
  if (params.soft > 0 && size > 0) {
    let closing = -dot(starts[i].alone - starts[i].position, shift / size); // meters, this substep
    kept = clamp(closing / size, 0.0, 1.0);
  }
  bodies[i].position = body.position + shift;
  bodies[i].turn = turnBy(body.turn, turn);
  starts[i].position += shift * (1 - kept);
  starts[i].turn = turnBy(starts[i].turn, turn * (1 - kept));
  starts[i].alone += shift;
  starts[i].turnAlone = turnBy(starts[i].turnAlone, turn);
}

// Once a substep: each contact a body keeps, made ready for the solve. Where its two points are
// now, how wrong its rules are, and what it takes of the force and stiffness it remembers.
@compute @workgroup_size(64)
fn prepare(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let asleep = bodies[i].asleep;
  if (asleep > 1) {
    return; // nothing it touches is awake: its contacts stay as they are
  }
  let ca = starts[i].position;
  let qa = starts[i].turn;
  for (var n = 0u; n < params.walls + groundSets() + LINKS; n++) {
    let which = setOf(i, n);
    if (which.x == NONE) {
      break;
    }
    if (which.x / SLOTS != i || resting(asleep, which.y)) {
      continue; // the other body keeps this set, or both sleep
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
      let armA = armOf(i, qa, contact.localA, -held.normal, contact.key, true);
      let armB = armOf(which.y, qb, contact.localB, held.normal, contact.key, false);
      // What it remembers, a little less at every substep. We once cut the force to what the
      // stiffness takes back in 1 mm, then 1 cm, of the two moving apart, against bodies thrown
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

/** What a thing that holds a body adds to its system of 6 equations: see `solve`. */
struct System {
  moves: mat3x3f,
  spins: mat3x3f,
  both: mat3x3f, // the block across, turns by moves
  pull: vec3f,
  twist: vec3f,
}

@compute @workgroup_size(64)
fn solve(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count || colors[i] != pick.color || hasJoints(i)) {
    return;
  }
  let body = bodies[i];
  if (body.mass == 0 || body.asleep > 0) {
    return;
  }
  settle(i, body, System(), false);
}

/**
 * The 6 equations of a body, and where they send it. `tied`: what else holds it than its contacts,
 * its joints (bodies-joints.wgsl); nothing, for a body with none. `withJoints`: whether it has some.
 */
fn settle(i: u32, body: Body, tied: System, withJoints: bool) {
  let start = starts[i];
  let h2 = params.h * params.h;

  // How hard the body is to turn, in the world: its moments about its own axes, turned with it.
  let moments = momentsOf(body);
  let q0 = start.turn;
  let axes = mat3x3f(rotate(q0, vec3f(1, 0, 0)), rotate(q0, vec3f(0, 1, 0)), rotate(q0, vec3f(0, 0, 1)));
  let inertia = axes * mat3x3f(vec3f(moments.x, 0, 0), vec3f(0, moments.y, 0), vec3f(0, 0, moments.z)) * transpose(axes);

  // The system of 6 equations, as blocks of 3: `move` times the move, plus `cross` (turned over)
  // times the turn, must give `pull`; `cross` times the move, plus `spin` times the turn, must
  // give `twist`. Vectors and 3 × 3 matrices, which a GPU works on whole, and no loop over rows:
  // an array of 42 numbers with loops took most of the time of this pass. First what pulls the
  // body to where it would go alone.
  var moveBlock = mat3x3f(vec3f(body.mass / h2, 0, 0), vec3f(0, body.mass / h2, 0), vec3f(0, 0, body.mass / h2));
  var spinBlock = inertia * (1 / h2);
  var crossBlock = mat3x3f();
  var pull = (body.position - start.alone) * (-body.mass / h2);
  var twist = inertia * turned(body.turn, start.turnAlone) * (-1 / h2);

  // Then every contact: with the walls, and with each neighbour. The contacts of a pair are kept
  // by the body of the lower number, as A: with a neighbour of a lower number this body is B.
  let moved = body.position - start.position;
  let turnedBy = turned(body.turn, q0);
  for (var n = 0u; n < params.walls + groundSets() + LINKS; n++) {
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
    if (which.y == NONE) {
      movedOther = groundMoved(held);
    }
    let along = directions(held.normal);
    let friction = held.mix.x;
    for (var k = 0u; k < held.count; k++) {
      let contact = contacts[held.first + k];
      var wrong: vec3f;
      var arm: vec3f;
      var side = 1.0;
      if (isA) {
        arm = armOf(i, q0, contact.localA, -held.normal, contact.key, true);
        wrong = wrongBy(contact, along, arm, armOf(which.y, startOther, contact.localB, held.normal, contact.key, false), moved, turnedBy, movedOther, turnedOther);
      } else {
        arm = armOf(i, q0, contact.localB, held.normal, contact.key, false);
        wrong = wrongBy(contact, along, armOf(which.y, startOther, contact.localA, -held.normal, contact.key, true), arm, movedOther, turnedOther, moved, turnedBy);
        side = -1.0;
      }
      let push = contactForce(contact.stiffness, wrong, contact.force, friction);
      // A contact is made ready before the two touch, within MARGIN of each other. An open one
      // holds nothing, but its stiffness makes each move of the body smaller than it must be, and a
      // joint, that pulls harder each time it is still wrong, ended with up to two thirds more force
      // than there was to hold. So a body with joints leaves it out, unless it pushed in the round
      // before: in a pile a contact pushes in one round and not in the next, and without those,
      // towers flew apart. Bodies with no joints keep them all: with the same rule a tower of 60 took
      // longer to come to rest (chapter 206).
      let open = min(wrong.x, contact.goalNormal) > TOUCHING;
      if (withJoints && open && push.x >= 0 && contact.force.x == 0) {
        continue;
      }
      // How each rule's error grows as this body moves (`ways`) and as it turns (`levers`):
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
  moveBlock += tied.moves;
  spinBlock += tied.spins;
  crossBlock += tied.both;
  pull += tied.pull;
  twist += tied.twist;
  // Solved by blocks: the turn first, from what is left of its equations once the move is taken
  // out of them, then the move.
  let moveInverse = inverse(moveBlock);
  let left = spinBlock - crossBlock * moveInverse * transpose(crossBlock);
  let turnChange = inverse(left) * (twist - crossBlock * moveInverse * pull);
  let moveChange = moveInverse * (pull - transpose(crossBlock) * turnChange);
  bodies[i].position = body.position + moveChange;
  bodies[i].turn = turnBy(body.turn, turnChange);
}

@compute @workgroup_size(64)
fn learn(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let asleep = bodies[i].asleep;
  if (asleep > 1) {
    return;
  }
  let moved = movedOf(i);
  let turnedBy = turnedOf(i);
  for (var n = 0u; n < params.walls + groundSets() + LINKS; n++) {
    let which = setOf(i, n);
    if (which.x == NONE) {
      break;
    }
    if (which.x / SLOTS != i || resting(asleep, which.y)) {
      continue; // the other body keeps this set, or both sleep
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
    if (which.y == NONE) {
      movedOther = groundMoved(held);
    }
    let along = directions(held.normal);
    let friction = held.mix.x;
    for (var k = 0u; k < held.count; k++) {
      let at = held.first + k;
      let contact = contacts[at];
      // Its force, and more stiffness where a rule is still wrong.
      let armA = armOf(i, starts[i].turn, contact.localA, -held.normal, contact.key, true);
      let armB = armOf(which.y, startOther, contact.localB, held.normal, contact.key, false);
      let wrong = wrongBy(contact, along, armA, armB, moved, turnedBy, movedOther, turnedOther);
      let push = contactForce(contact.stiffness, wrong, contact.force, friction);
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

// The last pass of a substep: the new speed of a body, from how far it moved and turned. And a
// rule against bounce. A contact that stopped a body, or a column of them, remembers the force it
// took, many times their weight, and at the next substeps pushes with it still: the bodies leave
// again, each a little faster than the one below, as if on a spring. So a contact whose two
// points were touching when the substep began, and end it moving apart, forgets its force. How
// much depends on how far they parted, against how far that force could push them, force ÷
// stiffness: all of it at a fifth of that, less below, so that a tower breathing under its own
// weight forgets almost nothing. A fixed distance would not do: half a millimeter stopped the
// bounce of a tower of 30 and let one of 60 sink by more than a meter. Our own rule.
@compute @workgroup_size(64)
fn finish(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  // Where bodies bounce (decision 095), this pass also marks the contacts that do, for `bounce`:
  // see there. A body that does not move has then its part too: it may keep such a contact.
  let bounces = params.restitution > 0;
  let still = bodies[i].mass == 0 || bodies[i].asleep > 0;
  var mine = Hit(vec3f(), 0, vec3f());
  if (bodies[i].asleep > 1 || (still && !bounces)) {
    if (bounces) {
      hits[i] = mine; // nothing it touches is awake
    }
    return;
  }
  let moved = movedOf(i);
  let turnedBy = turnedOf(i);
  if (!still) {
    bodies[i].fall = -dot(bodies[i].velocity, downOf(gravityOn(bodies[i])));
    bodies[i].velocity = moved / params.h;
    bodies[i].spin = turnedBy / params.h;
  }

  // The contacts this body keeps: with the walls, and with its neighbours of a higher number.
  let q0 = starts[i].turn;
  var pressed = 0.0;
  for (var n = 0u; n < params.walls + groundSets() + LINKS; n++) {
    let which = setOf(i, n);
    if (which.x == NONE) {
      break;
    }
    let held = sets[which.x];
    // How hard this body is pressed on what it touches, in newtons: every set it is part of.
    for (var k = 0u; k < held.count; k++) {
      pressed += max(-contacts[held.first + k].force.x, 0);
    }
    // The contacts that bounce: those that pushed in this substep and whose points were meeting
    // fast when it began. The body that keeps a contact marks it LIVE; both its bodies count
    // it, and sum what a kick of 1 there would do to them. Two slow bodies have none: their
    // contacts are not read for it, and keep the mark they had, which `bounce` does not read.
    // A is the body that keeps the set, B the other, or a wall.
    let isA = which.x / SLOTS == i;
    let a = select(which.y, i, isA);
    let b = select(i, which.y, isA);
    var marks = false;
    var pair: Pair;
    if (bounces && held.mix.y > 0) {
      pair = pairOf(a, b, held.mix);
      marks = !slow(pair, a, b);
    }
    if (marks) {
      var turnB = STILL;
      if (b != NONE) {
        turnB = starts[b].turn;
      }
      for (var k = 0u; k < held.count; k++) {
        let at = held.first + k;
        // A number at a time: the body that keeps the contact writes its key in this same pass.
        // One that did not push does not bounce, and its points need not be found.
        var live = false;
        var armA = vec3f();
        var armB = vec3f();
        if (contacts[at].force.x < 0) {
          armA = armOf(a, starts[a].turn, contacts[at].localA, -held.normal, contacts[at].key, true);
          armB = armOf(b, turnB, contacts[at].localB, held.normal, contacts[at].key, false);
          // Its force is not touched below when it was meeting fast, so both bodies read the same.
          live = meetingOf(pair, held.normal, armA, armB, max(contacts[at].goalNormal, 0)).y > 0;
        }
        if (isA) {
          let key = contacts[at].key;
          if (((key & LIVE) != 0) != live) {
            contacts[at].key = (key & ~LIVE) | select(0u, LIVE, live);
          }
        }
        if (live) {
          mine.count += 1;
          if (!still) {
            let way = held.normal * select(-1.0, 1.0, isA);
            mine.shift += way / bodies[i].mass;
            mine.turn += spinFrom(i, cross(select(armB, armA, isA), way));
          }
        }
      }
    }
    if (which.x / SLOTS != i || still) {
      continue;
    }
    var movedOther = vec3f();
    var turnedOther = vec3f();
    var startOther = STILL;
    if (which.y != NONE) {
      movedOther = movedOf(which.y);
      turnedOther = turnedOf(which.y);
      startOther = starts[which.y].turn;
    } else {
      movedOther = groundMoved(held);
    }
    for (var k = 0u; k < held.count; k++) {
      let at = held.first + k;
      let contact = contacts[at];
      // A ground that moves has gone on by a part of its way in this substep: its point of the
      // contact goes with it, so that the next substep finds it where the ground is then.
      if (which.y == NONE && held.lift != 0) {
        contacts[at].localB = contact.localB + movedOther;
      }
      if (contact.goalNormal > TOUCHING || contact.force.x == 0) {
        continue;
      }
      // One that bounces keeps its force until `bounce` takes it away.
      if (marks && (contact.key & LIVE) != 0) {
        continue;
      }
      // How far this body's point went from the other's along the normal, in this substep.
      let gained = moved + cross(turnedBy, armOf(i, q0, contact.localA, -held.normal, contact.key, true)) - movedOther - cross(turnedOther, armOf(which.y, startOther, contact.localB, held.normal, contact.key, false));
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
  // A capsule rolls only about its core: only that part of its spin is braked, against how hard
  // it is to turn about it.
  if (bounces) {
    hits[i] = mine;
  }
  if (still) {
    return;
  }
  let body = bodies[i];
  if (body.shape == BALL && params.rolling > 0 && pressed > 0) {
    let fast = length(body.spin);
    if (fast > 0) {
      let radius = body.half.x;
      let slower = params.rolling * pressed * radius / (0.4 * body.mass * radius * radius) * params.h;
      bodies[i].spin = body.spin * max(1 - slower / fast, 0);
    }
  }
  if (body.shape == CAPSULE && params.rolling > 0 && pressed > 0) {
    let axis = rotate(body.turn, UP);
    let along = dot(body.spin, axis);
    if (along != 0) {
      let slower = params.rolling * pressed * body.half.x / momentsOf(body).y * params.h;
      bodies[i].spin = body.spin + axis * (side(along) * max(abs(along) - slower, 0) - along);
    }
  }
  // A body made of several parts can roll too, a dumbbell on its two balls. It is braked about
  // each of its own axes, against how hard it is to turn about that axis, with the smallest of
  // its half sizes as the radius it rolls on: for a dumbbell, that of its balls.
  if (COMPOUNDS && body.shape < 0 && params.rolling > 0 && pressed > 0) {
    let radius = min(body.half.x, min(body.half.y, body.half.z));
    let own = rotate(conjugate(body.turn), body.spin);
    let slower = params.rolling * pressed * radius / momentsOf(body) * params.h;
    bodies[i].spin = rotate(body.turn, sign(own) * max(abs(own) - slower, vec3f(0)));
  }
}

// ---- bounce (decision 095) ------------------------------------------------------------------
//
// The solver moves bodies and reads their speed from how far they moved: a body that hits the
// floor is moved onto it, and what speed is left is no bounce. So `finish` and a pass after it give
// the bounce on speeds, as engines do, and as Müller and others do after a solver on positions
// (2020, section 3.6). Measured on the CPU first: docs/topics/restitution.mjs, chapter 135.
//
// A contact bounces if it pushed in this substep and its two points were meeting faster than a
// threshold when it began: twice the speed gravity adds in a substep, so that nothing at rest
// hops. A body with such a contact goes back to the speed it had when the substep began, with
// what gravity adds: what the solver made of the hit, in three rounds, is no ground to build on,
// and a kick added to it made energy. From there each contact gives a kick, a sudden change of
// speed, equal and opposite on its two bodies: along the normal, so that the points part at
// `restitution` × the speed they met with; and across it, for the friction the solver's speeds
// held and that went with them.
//
// The kicks of all contacts are worked out at once, each from the speeds before any, and summed.
// Four corners of a box that lands flat all ask for the same change: so each kick is first made
// smaller by how much the others, kicking as hard, would move its own points (`less`). That takes
// what a kick of 1 at every contact of a body would do to it, summed: `finish` makes it, and
// `bounce` reads it. Our own rule.
//
// Both bodies of a contact work out its kick, each for itself, from the same numbers in the same
// order: nothing is read that another thread writes. The body that keeps a contact marks it
// LIVE in `finish`; in `bounce` it makes it forget its force, which would push again.

/** Whether a kick can move the body j: it has a mass and is awake. NONE is a wall. */
fn gives(j: u32) -> bool {
  if (j == NONE) {
    return false;
  }
  return bodies[j].mass > 0 && bodies[j].asleep == 0;
}

/** How the body j is pulled, read a number at a time: `bounce` writes other numbers of its row. */
fn pullOn(j: u32) -> vec3f {
  if (!gives(j)) {
    return vec3f();
  }
  return gravityAt(bodies[j].position) * bodies[j].gravityScale;
}

/** A torque on the body j, made into a change of spin: divided by how hard it is to turn. */
fn spinFrom(j: u32, torque: vec3f) -> vec3f {
  let q = starts[j].turn;
  let body = Body(vec3f(), bodies[j].mass, q, vec3f(), 0, vec3f(), 0, bodies[j].half, 0, bodies[j].shape, 0, 0, 0);
  return rotate(q, rotate(conjugate(q), torque) / momentsOf(body));
}

/** How easily the body j gives at a point `arm` from its center, pushed along `way`: 0 if it does not. */
fn givesAt(j: u32, arm: vec3f, way: vec3f) -> f32 {
  if (!gives(j)) {
    return 0;
  }
  let lever = cross(arm, way);
  return 1 / bodies[j].mass + dot(lever, spinFrom(j, lever));
}

/** The speed and the spin of a body: see `before` and `again`. */
struct Speeds {
  shift: vec3f,
  turn: vec3f,
}

/**
 * The speeds the body j had when the substep began, with what gravity adds in a substep: where
 * it would have gone alone, over the time. A kinematic body has the speeds it was given.
 */
fn again(j: u32) -> Speeds {
  if (j == NONE) {
    return Speeds(vec3f(), vec3f());
  }
  if (!gives(j)) {
    if (bodies[j].kinematic > 0) {
      return Speeds(bodies[j].velocity, bodies[j].spin);
    }
    return Speeds(vec3f(), vec3f());
  }
  let start = starts[j];
  return Speeds((start.alone - start.position) / params.h, turned(start.turnAlone, start.turn) / params.h);
}

/** How fast a point of a body moves, `arm` from its center. */
fn pointSpeed(speeds: Speeds, arm: vec3f) -> vec3f {
  return speeds.shift + cross(speeds.turn, arm);
}

/**
 * Two bodies that touch, as the substep began: their speeds then, before gravity; how fast
 * gravity brings them together, as a vector; and the speed of meeting under which nothing
 * bounces, twice what gravity adds in a substep. Worked out once for all their contacts.
 */
struct Pair {
  before: Speeds,
  beforeB: Speeds,
  pull: vec3f,
  threshold: f32,
  mix: vec2f, // what their materials are to each other: the friction, and the bounce
}

fn pairOf(a: u32, b: u32, mix: vec2f) -> Pair {
  let h = params.h;
  let pullA = pullOn(a);
  let pullB = pullOn(b);
  var before = again(a);
  before.shift -= pullA * h;
  var beforeB = again(b);
  beforeB.shift -= pullB * h;
  let threshold = 2 * h * max(length(pullA), length(pullB));
  return Pair(before, beforeB, pullA - pullB, threshold, mix);
}

/** The most any point of a body with these speeds can be moving at, in m/s. NONE is a wall. */
fn swiftness(speeds: Speeds, j: u32) -> f32 {
  if (j == NONE) {
    return 0;
  }
  return length(speeds.shift) + length(speeds.turn) * length(bodies[j].half);
}

/**
 * Whether two bodies were both too slow for any contact of theirs to bounce: most pairs of a
 * pile at rest, whose contacts are then not read for it.
 */
fn slow(pair: Pair, a: u32, b: u32) -> bool {
  return swiftness(pair.before, a) + swiftness(pair.beforeB, b) < 0.25 * pair.threshold;
}

/**
 * How fast the two points of a contact were meeting when the substep began, along its normal:
 * negative, they neared. With what gravity adds over the gap there still was between them, so
 * that it is the speed they truly hit with. Then whether that is fast enough to bounce: in y,
 * 1 if it is. Fast enough with what gravity adds, and a quarter of that without: so that two
 * bodies both slower than that have nothing that bounces (`slow`).
 */
fn meetingOf(pair: Pair, normal: vec3f, armA: vec3f, armB: vec3f, gap: f32) -> vec2f {
  let raw = dot(normal, pointSpeed(pair.before, armA) - pointSpeed(pair.beforeB, armB));
  var meeting = raw;
  if (meeting < 0 && gap > 0) {
    meeting = -sqrt(max(meeting * meeting - 2 * dot(normal, pair.pull) * gap, 0));
  }
  // It bounces if the speed it would part with is over the threshold: a bounce slower than that
  // is not one, and in a pile it would only make contacts forget the weight they hold.
  let parting = -meeting * pair.mix.y;
  return vec2f(meeting, f32(parting > pair.threshold && raw < -0.25 * pair.threshold));
}

@compute @workgroup_size(64)
fn bounce(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  // Most bodies have no contact that bounces: one number read, and nothing more.
  if (hits[i].count == 0) {
    return;
  }
  let moves = gives(i);
  var speeds = again(i);
  for (var n = 0u; n < params.walls + groundSets() + LINKS; n++) {
    let which = setOf(i, n);
    if (which.x == NONE) {
      break;
    }
    let isA = which.x / SLOTS == i;
    let a = select(which.y, i, isA);
    let b = select(i, which.y, isA);
    var turnB = STILL;
    if (b != NONE) {
      turnB = starts[b].turn;
    }
    // The sets `finish` did not mark: what marks their contacts have are old.
    let held = sets[which.x];
    if (held.mix.y <= 0) {
      continue; // a pair that does not bounce
    }
    let pair = pairOf(a, b, held.mix);
    if (slow(pair, a, b)) {
      continue;
    }
    let normal = held.normal;
    for (var k = 0u; k < held.count; k++) {
      let at = held.first + k;
      if ((contacts[at].key & LIVE) == 0) {
        continue;
      }
      if (moves) {
        let armA = armOf(a, starts[a].turn, contacts[at].localA, -normal, contacts[at].key, true);
        let armB = armOf(b, turnB, contacts[at].localB, normal, contacts[at].key, false);
        let meeting = meetingOf(pair, normal, armA, armB, max(contacts[at].goalNormal, 0)).x;
        // The speeds the kicks start from: a body that was hit, those from before; one that
        // was not, those the solver gave it, which nothing changes in this pass.
        var speedsA = again(a);
        if (gives(a) && hits[a].count == 0) {
          speedsA = Speeds(bodies[a].velocity, bodies[a].spin);
        }
        var speedsB = again(b);
        if (gives(b)) {
          if (hits[b].count == 0) {
            speedsB = Speeds(bodies[b].velocity, bodies[b].spin);
          }
        }
        var apart = pointSpeed(speedsA, armA) - pointSpeed(speedsB, armB);
        // How much a kick of 1 here parts the two points, and how much a kick of 1 at every
        // contact of the two bodies would.
        let give = givesAt(a, armA, normal) + givesAt(b, armB, normal);
        var all = 0.0;
        if (gives(a)) {
          all += dot(normal, hits[a].shift) + dot(cross(armA, normal), hits[a].turn);
        }
        if (gives(b)) {
          all -= dot(normal, hits[b].shift) + dot(cross(armB, normal), hits[b].turn);
        }
        let less = give / max(all, give);
        let along = (-pair.mix.y * meeting - dot(normal, apart)) / give * less;
        var kick = normal * along;
        // Friction: how the two points slide once this kick is given, stopped by a kick across
        // the normal of at most the friction times the one along it.
        if (gives(a)) {
          apart += kick / bodies[a].mass + cross(spinFrom(a, cross(armA, kick)), armA);
        }
        if (gives(b)) {
          apart += kick / bodies[b].mass + cross(spinFrom(b, cross(armB, kick)), armB);
        }
        let across = apart - normal * dot(apart, normal);
        let fast = length(across);
        if (fast > 0.000001 && pair.mix.x > 0) {
          let back = -across / fast;
          let giveBack = givesAt(a, armA, back) + givesAt(b, armB, back);
          kick += back * min(fast / giveBack * less, pair.mix.x * max(along, 0));
        }
        // B takes the same kick the other way.
        kick *= select(-1.0, 1.0, isA);
        speeds.shift += kick / bodies[i].mass;
        speeds.turn += spinFrom(i, cross(select(armB, armA, isA), kick));
      }
      if (isA) {
        contacts[at].force = vec3f(); // or at the next substep it would push again
      }
    }
  }
  if (moves) {
    bodies[i].velocity = speeds.shift;
    bodies[i].spin = speeds.turn;
  }
}
