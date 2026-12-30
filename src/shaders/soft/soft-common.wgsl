// Shared by the shaders of the soft bodies that hold their shape (decision 132).
//
// A body is a lattice of cubes that covers it. The corners of the cubes, its nodes, are all that
// moves. What is inside a cube is carried by the four nodes of the tetrahedron it is in, one of
// the five a cube is cut into: a point of the body is Σ weight × node. The points of its surface
// are kept so, and a mesh drawn on it is too.

// A substep of the world is cut again for the soft bodies, in small steps of their own: many
// small steps of one pass hold a stiff material where one step of many passes trembles (Macklin
// and others, 2019, "Small Steps in Physics Simulation").

struct Params {
  h: f32,           // seconds in a small step
  width: f32,       // meters: the side of a cell of the grid the cubes are filed in
  reach: f32,       // meters: how far around itself a cube is filed, at least
  slots: u32,       // cells the table of the grid has: a power of 2
  nodes: u32,
  cubes: u32,
  points: u32,
  planeCount: u32,  // the floor and the walls
  wallRows: u32,    // the row of the material of each wall, 5 bits each
  speed: f32,       // how many cubes far a node can go in a substep, at most
  drag: f32,        // 1 / s, 0 for none
  sourceCount: u32, // gravity: see gravity.wgsl
  sources: array<vec4f, 16>,
  planes: array<vec4f, 6>, // a normal, and how far the plane is along it
  // the part of g × h² under which a node stays where it was, for each material: see
  // particles/finish-limit.wgsl
  stills: array<vec4f, 8>,
  grain: f32,       // the radius of the particles, where they have one for all; 0: each its own
  grainRow: u32,    // and their material
  grains: u32,      // how many particles are in the world
  bodies: u32,
  whole: f32,       // seconds in a substep of the world
  steps: f32,       // small steps in it
  spare0: f32,
  spare1: f32,
}

/** A body: what is the same for all of it. */
struct Soft {
  low: vec3f,      // where the first corner of its lattice is, in the body at rest
  side: f32,       // how wide a cube is, in meters
  sizes: vec3f,    // half the sizes of a box, or the radius of a ball
  kind: f32,       // its distance: 0 of a ball, 1 of a box, 2 read from the texture of fields
  fieldLow: vec3f, // where the first texel of its field is, in the body at rest
  texel: f32,      // meters between two texels
  fieldAt: vec3f,  // and in the texture
  skin: f32,       // the radius of the small ball at each point of its surface
  fieldMany: vec3f,
  row: f32,        // its material, as its row in the table of pairs
  mu: f32,         // the stiffness of its shape, in pascals
  lambda: f32,     // and of its volume
  damping: f32,    // how much of a change of its deformation is taken back in a substep
  firm: f32,       // how much of the way to where the whole body would have it a node goes
  first: u32,      // the first of its nodes
  count: u32,      // and how many
  held: u32,       // 1 if a part of it is held (`pin`), by the world or by a rigid body
  spare1: u32,
}

/** How the rigid body that holds a soft one goes in this substep: all 0 where none does. */
struct Drift {
  velocity: vec3f, // m/s
  spare0: f32,
  spin: vec3f,     // radians a second
  spare1: f32,
  center: vec4f,
}

/** Whether a rigid body holds a node: its body, in `rests`, is then a half more than its number. */
fn carriedNode(body: f32) -> bool {
  return fract(body) > 0.25;
}

/** A cube of a lattice. */
struct Cube {
  corners: array<u32, 8>, // its nodes: x first, then y, then z
  place: u32,             // where it is in the lattice: 10 bits for each of x, y and z
  body: u32,
  fill: f32,              // how much of it is full, 0 to 1
  // its lowest bit: 1 if it is near the surface, and only those are looked for. The others: the
  // rigid body that holds one of its corners (`pin`), plus 1; 0 for none
  outer: u32,
  low: vec4f,             // the box around it as the substep begins; w: how far its corners go
  high: vec4f,
}

/** A point of a surface. */
struct Point {
  nodes: vec4u,   // the four nodes that carry it
  weights: vec4f, // and how much of each
  rest: vec3f,    // where it is in the body at rest
  body: u32,
  outward: vec4f, // Σ of these × the nodes: one meter out of the surface there
}

/** Something found near, for the length of a substep: a plane that stays, or that a cube carries. */
struct Contact {
  weights: vec3f, // of the first three nodes of the tetrahedron; the fourth is what is left of 1
  at: u32,        // the cube × 8 + the tetrahedron; NOTHING for no contact, STILL for a plane that stays
  normal: u32,    // the way out, packed
  gap: f32,       // how deep it is where the two meet: see `soft-meet.wgsl`
  friction: f32,  // µ between the two materials
  spare: f32,
}
const NEAR = 0.1; // cubes: how far apart two things still are when they are found near

/** A rigid body, as in bodies.wgsl. */
struct Body {
  position: vec3f,
  mass: f32, // in kg, with what it holds of the soft ones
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

/** Where a point of a surface meets a rigid body, for the length of a substep. */
struct Rigid {
  normal: vec3f,   // the way out of the body
  gap: f32,        // as in a contact: how deep a point is, less where it is along the normal
  arm: vec3f,      // from the center of the body to where it is touched
  light: f32,      // how easily the body is moved there, as one of so many copies of it
  carried: vec3f,  // how far that place of the body goes in the substep
  body: u32,       // NOTHING for no contact
  impulse: vec3f,  // what the point pushed the body by so far in the substep, in kg × m
  friction: f32,
  most: f32,       // how deep it is taken to be, at most, shared out over the small steps
  spare0: f32,
  spare1: f32,
  spare2: f32,
}
const RIGIDS = 2u; // so many rigid bodies at once, for a point
const NOTHING = 0xffffffffu;
const STILL = 0xfffffffeu;

const TETS = array<vec4u, 10>(
  vec4u(0u, 1u, 2u, 4u), vec4u(1u, 3u, 2u, 7u), vec4u(1u, 5u, 7u, 4u), vec4u(2u, 7u, 6u, 4u),
  vec4u(1u, 2u, 4u, 7u),
  vec4u(0u, 1u, 3u, 5u), vec4u(0u, 3u, 2u, 6u), vec4u(0u, 5u, 6u, 4u), vec4u(3u, 5u, 7u, 6u),
  vec4u(0u, 3u, 6u, 5u),
);

fn placeIn(bits: u32) -> vec3u {
  return vec3u(bits & 1023u, (bits >> 10u) & 1023u, bits >> 20u);
}
/** 1 for a cube cut the other way: every other one. */
fn oddOf(place: vec3u) -> u32 {
  return (place.x + place.y + place.z) & 1u;
}
fn cornerOf(c: u32) -> vec3f {
  return vec3f(f32(c & 1u), f32((c >> 1u) & 1u), f32(c >> 2u));
}

/** A direction in 32 bits: the octahedron of Cigolle and others (2014), 16 bits each way. */
fn packWay(n: vec3f) -> u32 {
  let flat = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
  let folded = (1.0 - abs(flat.yx)) * select(vec2f(-1.0), vec2f(1.0), flat >= vec2f(0.0));
  return pack2x16snorm(select(flat, folded, n.z < 0.0));
}
fn unpackWay(bits: u32) -> vec3f {
  let e = unpack2x16snorm(bits);
  var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  if (n.z < 0.0) {
    n = vec3f((1.0 - abs(n.yx)) * select(vec2f(-1.0), vec2f(1.0), n.xy >= vec2f(0.0)), n.z);
  }
  return normalize(n);
}

/** The place of a cell of the grid in a table of so many: a power of 2. */
fn slotIn(cell: vec3i, slots: u32) -> u32 {
  let mixed = u32(cell.x) * 73856093u + u32(cell.y) * 19349663u + u32(cell.z) * 83492791u;
  return (mixed ^ (mixed >> 15u)) & (slots - 1u);
}

const UNITS = 1000000.0; // the moves of the nodes are added up in micrometers
const SHARES = 4096.0;   // and the weights of the contacts on a node, in so many parts of 1

/** How much of a node's weight a contact is, in the units they are added up in. */
fn shareOf(weight: f32) -> i32 {
  return i32(round(abs(weight) * SHARES));
}
/**
 * How light a node is for one of its contacts, times the weight of that contact on it: `all` is
 * the sum of the weights of all its contacts, this one too.
 */
fn lightFor(light: f32, weight: f32, all: i32) -> f32 {
  return light * abs(weight) * max(f32(all) / SHARES, abs(weight));
}
