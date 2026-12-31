// Joints between two bodies, or a body and the world (decision 136): added after bodies.wgsl by
// body-passes.ts in a world that has some. bodies-joints-none.wgsl stands for it in the others.
//
// Two bodies can move beside each other in six ways: three moves and three turns. A joint says
// how each is held: locked, held between two ends, driven, or free. So there is one joint here,
// and what the kinds differ in is which directions they hold, and which one is left free:
//
//   BALL      holds the three moves; the turns are free, or within a cone, with a twist
//   DISTANCE  holds one move, along the line between its two points; the length is what is free
//   HINGE     holds the three moves and two turns; the turn about its axis is free
//   SLIDER    holds the three turns and two moves; the move along its axis is free
//   FIXED     holds all six
//
// What is free is one number, `value`: an angle, a move, a length. It can have two ends, and a
// drive: a motor, friction (a motor that wants no speed, with little force) or a spring.
//
// Each held direction is a rule, solved as the contacts are (AVBD): a force that is stiffness ×
// how wrong the rule is + what it remembers, in the 6 equations of each of its two bodies. A
// contact only pushes; a joint pulls as well. And a joint is worked out anew from where its two
// bodies are in each round, not from how it was when the substep began, since a wheel or a link
// turns a lot in one.
//
// Here `error` is always how far A is beyond B: a force above 0 takes A back and B on.

/** How a joint is told, and what it remembers: 256 bytes. */
struct Joint {
  a: u32, // its two bodies: A is NONE for the world. A row with no B holds no joint
  b: u32,
  nextA: u32, // the next joint of body A, and of body B: see `Joints`
  nextB: u32,
  // Its point on each body and, below, its own axes on each, as that body sees them. In a row
  // just written, state FRESH, they are in the world: `prepareJoints` turns them, once.
  atA: vec3f,
  kind: u32,
  atB: vec3f,
  flags: u32,
  turnA: vec4f,
  turnB: vec4f,
  low: f32, // the two ends of what is free: an angle in radians, or meters
  high: f32,
  cone: f32, // how far the axis of a ball can lean, in radians
  drive: u32, // NO_DRIVE, MOTOR or SPRING
  speed: f32, // a motor's: radians or meters a second; 0 for friction
  goesTo: f32, // where a motor goes, or what a spring rests at
  most: f32, // the most a motor pushes: newtons, or newton meters for a turn
  damping: f32, // a spring's, as a ratio
  frequency: f32, // how many times a second a spring swings
  breakForce: f32, // it breaks past this many newtons
  breakTorque: f32, // or this many newton meters
  state: u32, // FRESH, LIVE or BROKEN
  // From here on what the GPU keeps.
  force: vec3f, // of the three moves, along the directions of `heldBy`
  value: f32, // what is free, as the last substep left it: turns are counted past a whole one
  stiffness: vec3f,
  leastMove: f32, // the least stiff a move is held: the lighter of its bodies ÷ substep²
  goal: vec3f, // how wrong each rule was when the substep began, as much of it as is left for later
  aim: f32, // where a motor should have `value` by now; for friction, where it holds it
  torque: vec3f, // of the three turns
  driveStiffness: f32,
  stiffnessTurn: vec3f,
  driveGoal: f32, // where the drive wants `value` at the end of this substep
  goalTurn: vec3f,
  // Above 0, its bodies do not sleep: a motor has somewhere to go, or the joint has just broken.
  running: f32,
  driven: vec3f, // the force of the drive: for a ball three numbers, for the rest the first
  spare1: f32,
  leastTurn: vec3f, // the same as leastMove for each of the three turns
  spare2: f32,
}

// How many bodies there is room for: body-passes.ts writes it here.
const JOINT_BODIES = 1u;
struct Joints {
  // For each body, its first joint and how many it has: from there each joint says the next. And
  // in the third place, one after the other, the bodies that have some.
  first: array<vec4u, JOINT_BODIES>,
  rows: array<Joint>,
}
// To read, in the passes over the bodies; and to write, in those over the joints.
@group(3) @binding(0) var<storage, read> jointsNow: Joints;
@group(3) @binding(0) var<storage, read_write> joints: Joints;

const BALL_JOINT = 0u;
const DISTANCE = 1u;
const HINGE = 2u;
const SLIDER = 3u;
const FIXED = 4u;

const NO_DRIVE = 0u;
const MOTOR = 1u;
const SPRING = 2u;

const FRESH = 0u;
const LIVE_JOINT = 1u;
const BROKEN = 2u;

// Substeps for which a joint that broke tells its two bodies to wake: more than a step has.
const WAKES_FOR = 32.0;

// The flags of a joint: its two bodies can touch each other; its motor goes to `goesTo`, and not
// on and on. The others ask for something as it is in this moment, and are taken away once they
// had it: the two ends where `value` is now; its spring at rest there; its point on A at the
// center of A for a DISTANCE, of B for the others; its point on B at the center of B.
const TOUCHES = 1u;
const GOES_TO = 2u;
const AS_LONG = 4u;
const RESTS_HERE = 8u;
const FROM_CENTER = 16u;
const TO_CENTER = 32u;

// The share of a gap left for later in each substep: a contact leaves 0.99, so that what
// overlaps is not thrown apart; a joint that opened can close ten times as fast (chapter 203).
const JOINT_ALPHA = 0.9;
// And how much of the force it remembers it begins a substep with, α γ as for a contact: with a
// larger share than that of the gap a heavy chain swung higher than it was let go from.
const JOINT_KEEPS = 0.8991;
const TURN = 6.283185307;

/** Where a body is, or the world. */
struct Pose {
  at: vec3f,
  turn: vec4f,
}
fn poseOf(j: u32) -> Pose {
  if (j == NONE) {
    return Pose(vec3f(), STILL);
  }
  return Pose(bodies[j].position, bodies[j].turn);
}
/** Where it was when the substep began. */
fn poseBefore(j: u32) -> Pose {
  if (j == NONE) {
    return Pose(vec3f(), STILL);
  }
  return Pose(starts[j].position, starts[j].turn);
}

/** What a joint holds, with its bodies in two places: its directions, and how far each is off. */
struct Held {
  ways: mat3x3f, // the three directions of the moves, as A sees them, in the world
  off: vec3f, // how far A's point is from B's along each
  turns: mat3x3f, // the three directions of the turns
  lean: vec3f, // how far A is turned from B about each
  armA: vec3f, // from the center of each body to where the joint pulls it
  armB: vec3f,
  value: f32, // what is free
}

/** The same angle, a whole number of turns away, that is nearest to 0. */
fn nearestTurn(angle: f32) -> f32 {
  return angle - TURN * round(angle / TURN);
}

fn heldBy(joint: Joint, a: Pose, b: Pose) -> Held {
  var held: Held;
  let armA = rotate(a.turn, joint.atA);
  held.armB = rotate(b.turn, joint.atB);
  // the two centers first: far from the origin, what they have in common goes away whole
  let gap = (a.at - b.at) + (armA - held.armB);
  if (joint.kind == DISTANCE) {
    let far = length(gap);
    held.armA = armA;
    held.ways = directions(select(UP, gap / max(far, 1e-9), far > 1e-6));
    held.off = vec3f(far, 0, 0);
    held.value = far;
    return held;
  }
  // A's directions move with A: both bodies are pulled at B's point, so that the two pulls are on
  // one line also when the points are apart, as in a slider
  held.armA = armA - gap;
  let frame = multiply(a.turn, joint.turnA);
  let axes = axesOf(frame);
  // the first is turned around: `value` is how far B is beyond A, as who made the joint sees it
  held.ways = mat3x3f(-axes[0], axes[1], axes[2]);
  held.off = gap * held.ways;
  let other = multiply(b.turn, joint.turnB);
  if (joint.kind == SLIDER || joint.kind == FIXED) {
    held.turns = axes;
    held.lean = toRotation(multiply(frame, conjugate(other))) * axes;
    held.value = select(0.0, held.off.x, joint.kind == SLIDER);
    return held;
  }
  // How far B is turned about the axis from A. Of the turn between the two it is the part about
  // that axis, and what it was before says how many whole turns there are.
  let between = multiply(conjugate(frame), other);
  let angle = 2 * atan2(between.x, between.w);
  held.value = joint.value + nearestTurn(angle - joint.value);
  let axisB = rotate(other, vec3f(1, 0, 0));
  // 0 when the two axes agree, and it does not care how far one has turned about it
  let bend = cross(axisB, axes[0]);
  if (joint.kind == HINGE) {
    held.turns = held.ways;
    held.lean = vec3f(held.value, dot(bend, axes[1]), dot(bend, axes[2]));
    return held;
  }
  // A ball: the twist about the middle of the two axes, and the angle between them.
  let agree = dot(axisB, axes[0]);
  let sine = length(bend);
  held.turns = mat3x3f((axes[0] + axisB) / -max(1 + agree, 0.1), bend / max(sine, 1e-6), vec3f());
  held.lean = vec3f(held.value, atan2(sine, agree), 0);
  return held;
}

/**
 * A rule with two ends: its force, how stiff it is now, and how wrong. Between the ends it is
 * free; past one it pushes back, one way only. With the two ends in one place, it is locked.
 */
fn between(value: f32, low: f32, high: f32, stiffness: f32, kept: f32, goal: f32) -> vec3f {
  let over = value - high;
  let under = value - low;
  let upper = abs(over) < abs(under);
  let wrong = select(under, over, upper) - goal;
  let force = stiffness * wrong + kept;
  if (low >= high) {
    return vec3f(force, stiffness, wrong);
  }
  let pushes = select(min(force, 0.0), max(force, 0.0), upper);
  return vec3f(pushes, select(0.0, stiffness, pushes != 0), wrong);
}

/** What a joint does to A, and with the sign turned to B, along the directions of `Held`. */
struct Pull {
  force: vec3f,
  stiffness: vec3f,
  torque: vec3f,
  stiffnessTurn: vec3f,
  wrong: vec3f, // how wrong each rule is, less what is left for later
  wrongTurn: vec3f,
  driven: vec3f, // the drive: for a ball about the axes of the world, else along what is free
  driveStiffness: f32,
  driveWrong: f32,
}

/** `slid`: for a ball with friction, how far A turned from B since the substep began. */
fn pullOf(joint: Joint, held: Held, slid: vec3f) -> Pull {
  var pull: Pull;
  let moves = held.off - joint.goal;
  if (joint.kind == DISTANCE || joint.kind == SLIDER) {
    let one = between(held.value, joint.low, joint.high, joint.stiffness.x, joint.force.x, joint.goal.x);
    pull.force.x = one.x;
    pull.stiffness.x = one.y;
    pull.wrong.x = one.z;
  } else {
    pull.force.x = joint.stiffness.x * moves.x + joint.force.x;
    pull.stiffness.x = joint.stiffness.x;
    pull.wrong.x = moves.x;
  }
  if (joint.kind != DISTANCE) {
    pull.force = vec3f(pull.force.x, joint.stiffness.yz * moves.yz + joint.force.yz);
    pull.stiffness = vec3f(pull.stiffness.x, joint.stiffness.yz);
    pull.wrong = vec3f(pull.wrong.x, moves.yz);
    let turns = held.lean - joint.goalTurn;
    if (joint.kind == HINGE || joint.kind == BALL_JOINT) {
      let one = between(held.value, joint.low, joint.high, joint.stiffnessTurn.x, joint.torque.x, joint.goalTurn.x);
      pull.torque.x = one.x;
      pull.stiffnessTurn.x = one.y;
      pull.wrongTurn.x = one.z;
    }
    if (joint.kind == BALL_JOINT) {
      let lean = joint.stiffnessTurn.y * (turns.y - joint.cone) + joint.torque.y;
      pull.torque.y = max(lean, 0);
      pull.stiffnessTurn.y = select(0.0, joint.stiffnessTurn.y, lean > 0);
      pull.wrongTurn.y = turns.y - joint.cone;
    } else if (joint.kind == HINGE) {
      pull.torque = vec3f(pull.torque.x, joint.stiffnessTurn.yz * turns.yz + joint.torque.yz);
      pull.stiffnessTurn = vec3f(pull.stiffnessTurn.x, joint.stiffnessTurn.yz);
      pull.wrongTurn = vec3f(pull.wrongTurn.x, turns.yz);
    } else {
      pull.torque = joint.stiffnessTurn * turns + joint.torque;
      pull.stiffnessTurn = joint.stiffnessTurn;
      pull.wrongTurn = turns;
    }
  }
  if (joint.drive != NO_DRIVE) {
    pull.driveStiffness = joint.driveStiffness;
    if (joint.kind == BALL_JOINT) {
      let push = joint.driveStiffness * slid + joint.driven;
      pull.driven = push * min(1, joint.most / max(length(push), 1e-9));
      pull.driveWrong = length(slid);
    } else {
      pull.driveWrong = held.value - joint.driveGoal;
      let push = joint.driveStiffness * pull.driveWrong + joint.driven.x;
      pull.driven.x = clamp(push, -joint.most, joint.most);
    }
  }
  if (joint.kind == DISTANCE) {
    // A line that is pulled holds its ends across too: to go aside they must turn the pull.
    let across = max(pull.force.x + pull.driven.x, 0) / max(held.value, 0.001);
    pull.stiffness = vec3f(pull.stiffness.x, across, across);
  }
  return pull;
}

/** How far A has turned from B since the substep began: for the friction of a ball. */
fn slidOf(joint: Joint) -> vec3f {
  if (joint.kind != BALL_JOINT || joint.drive == NO_DRIVE) {
    return vec3f();
  }
  var slid = -turnedOf(joint.b);
  if (joint.a != NONE) {
    slid += turnedOf(joint.a);
  }
  return slid;
}

/** Whether the drive of a joint moves its bodies along its first way, and does not turn them. */
fn drivesMove(kind: u32) -> bool {
  return kind == DISTANCE || kind == SLIDER;
}

/**
 * The pull that turns with the arm (geometric stiffness): a link that leans under a load is
 * turned back by it, a stiffness no spring makes. As AVBD's authors take it, a diagonal: how long
 * each column of its matrix is.
 */
fn turningPull(force: vec3f, arm: vec3f) -> vec3f {
  let whole = (outer(force, arm) + outer(arm, force)) * 0.5;
  let less = dot(force, arm);
  return vec3f(
    length(whole[0] - vec3f(less, 0, 0)),
    length(whole[1] - vec3f(0, less, 0)),
    length(whole[2] - vec3f(0, 0, less)),
  );
}

/** What the joints of a body add to its 6 equations: see `solve`. */
fn jointsOn(i: u32) -> System {
  var sum: System;
  let list = jointsNow.first[i];
  var k = list.x;
  for (var n = 0u; n < list.y; n++) {
    let joint = jointsNow.rows[k];
    let isA = joint.a == i;
    k = select(joint.nextB, joint.nextA, isA);
    if (joint.state != LIVE_JOINT) {
      continue;
    }
    let held = heldBy(joint, poseOf(joint.a), poseOf(joint.b));
    var pull = pullOf(joint, held, slidOf(joint));
    let side = select(-1.0, 1.0, isA);
    let arm = select(held.armB, held.armA, isA);
    if (drivesMove(joint.kind)) {
      pull.force.x += pull.driven.x;
      pull.stiffness.x += pull.driveStiffness;
    } else if (joint.kind == HINGE) {
      pull.torque.x += pull.driven.x;
      pull.stiffnessTurn.x += pull.driveStiffness;
    } else if (joint.drive != NO_DRIVE) {
      // the friction of a ball, about any way
      sum.twist -= pull.driven * side;
      sum.spins += mat3x3f(vec3f(pull.driveStiffness, 0, 0), vec3f(0, pull.driveStiffness, 0), vec3f(0, 0, pull.driveStiffness));
    }
    let force = held.ways * pull.force;
    sum.pull -= force * side;
    sum.twist -= (cross(arm, force) + held.turns * pull.torque) * side;
    let levers = mat3x3f(cross(arm, held.ways[0]), cross(arm, held.ways[1]), cross(arm, held.ways[2]));
    let s = pull.stiffness;
    let stiffWays = mat3x3f(held.ways[0] * s.x, held.ways[1] * s.y, held.ways[2] * s.z);
    let stiffLevers = mat3x3f(levers[0] * s.x, levers[1] * s.y, levers[2] * s.z);
    let t = pull.stiffnessTurn;
    let stiffTurns = mat3x3f(held.turns[0] * t.x, held.turns[1] * t.y, held.turns[2] * t.z);
    sum.moves += stiffWays * transpose(held.ways);
    sum.spins += stiffLevers * transpose(levers) + stiffTurns * transpose(held.turns);
    sum.both += stiffLevers * transpose(held.ways);
    let turning = turningPull(force, arm);
    sum.spins += mat3x3f(vec3f(turning.x, 0, 0), vec3f(0, turning.y, 0), vec3f(0, 0, turning.z));
  }
  return sum;
}

/** Whether a body has joints: `solve` leaves it to `solveJoined`. */
fn hasJoints(i: u32) -> bool {
  return jointsNow.first[i].y > 0;
}

// Beside `solve`, for the bodies that have joints, a thread each. The two are apart since the code
// of the joints, compiled in `solve`, made it take twice as long also for bodies with none.
@compute @workgroup_size(64)
fn solveJoined(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= JOINT_BODIES) {
    return;
  }
  let i = jointsNow.first[id.x].z;
  if (i == NONE) {
    return; // past the last of them
  }
  if (colors[i] != pick.color) {
    return;
  }
  let body = bodies[i];
  if (body.mass == 0 || body.asleep > 0) {
    return;
  }
  settle(i, body, jointsOn(i), true);
}

/** Whether a joint keeps these two bodies from touching. */
fn joined(i: u32, j: u32) -> bool {
  let list = jointsNow.first[i];
  var k = list.x;
  for (var n = 0u; n < list.y; n++) {
    let a = jointsNow.rows[k].a;
    let b = jointsNow.rows[k].b;
    if ((a == i && b == j) || (a == j && b == i)) {
      if (jointsNow.rows[k].state != BROKEN && (jointsNow.rows[k].flags & TOUCHES) == 0) {
        return true;
      }
    }
    k = select(jointsNow.rows[k].nextB, jointsNow.rows[k].nextA, a == i);
  }
  return false;
}

/** How many bodies away the nearest one not at rest is, through the joints of a body: see `spread`. */
fn joinedAway(i: u32) -> u32 {
  var away = FAR;
  let list = jointsNow.first[i];
  var k = list.x;
  for (var n = 0u; n < list.y; n++) {
    let a = jointsNow.rows[k].a;
    let j = select(a, jointsNow.rows[k].b, a == i);
    let running = jointsNow.rows[k].running > 0;
    if (jointsNow.rows[k].state == BROKEN) {
      if (running) {
        away = 0; // it has just let go: whatever it held may fall
      }
    } else {
      if (j != NONE) {
        away = min(away, min((restBefore[j] >> 16) + 1, FAR));
      }
      // a motor with somewhere to go keeps its two bodies awake, and no one farther
      if (running) {
        away = min(away, REACH - 1);
      }
    }
    k = select(jointsNow.rows[k].nextB, jointsNow.rows[k].nextA, a == i);
  }
  return away;
}

/** Whether a body joined to this one is awake. */
fn joinedAwake(i: u32) -> bool {
  let list = jointsNow.first[i];
  var k = list.x;
  for (var n = 0u; n < list.y; n++) {
    let a = jointsNow.rows[k].a;
    let j = select(a, jointsNow.rows[k].b, a == i);
    if (j != NONE && jointsNow.rows[k].state != BROKEN && !sleepy(j)) {
      return true;
    }
    k = select(jointsNow.rows[k].nextB, jointsNow.rows[k].nextA, a == i);
  }
  return false;
}

// In the place of `color`, in a world with joints. Two joined bodies solved at one moment would
// each close the whole gap, and open it again on the other side: so no two may share a color.
// `color` starts from the least color at every step, and what one body takes changes the next:
// along a chain of twenty that goes on for ten steps. Here a body keeps the color it has unless
// one that goes before it has the same, and then takes the least that no body near it has. A
// body with more joints goes first: the hub of a wheel keeps its color, and its many spokes find
// another. body-passes.ts gives the first colors.
@compute @workgroup_size(64)
fn colorJoined(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let mine = colors[i] & COLOR;
  let around = colorsAround(i);
  if (bodies[i].mass == 0 || !around.clash) {
    newColors[i] = mine; // nothing solves it, or it is alone with its color
    return;
  }
  // It asks, and changes in a round after: two joined bodies that changed at once could take the
  // same color, and in a heap of dolls now and then a leg and its shin did, and flew off. So of
  // two that asked only one changes, and the other looks again.
  newColors[i] = mine | ASKS;
  if ((colors[i] & ASKS) == 0 || around.waits) {
    return;
  }
  let all = select((1u << params.colors) - 1, 0xffffffffu, params.colors > 31);
  var open = all & ~around.near;
  if (open == 0) {
    open = all & ~around.held; // none is left: rather one of a body it only touches
  }
  if (open == 0) {
    return;
  }
  // The least, or the next, by lot: so that two that change at once seldom take the same.
  let lot = ((i * 2654435761u + mine * 40503u) >> 8) & 1u;
  if (lot == 1 && countOneBits(open) > 1) {
    open &= open - 1; // without its lowest bit
  }
  newColors[i] = countTrailingZeros(open);
}

// Then the bodies of one color, another at each step, take a lesser one if they can: each color
// in use is a launch of its own for the few bodies that have it, and a world whose bodies spread
// over ten took twice as long as with three. Those of one color are not near each other, so
// what one takes is still free for the next.
@compute @workgroup_size(64)
fn colorLower(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) {
    return;
  }
  let mine = colors[i] & COLOR;
  newColors[i] = mine;
  if (mine != pick.color) {
    return;
  }
  let around = colorsAround(i);
  if (!around.clash) {
    newColors[i] = min(mine, countTrailingZeros(~around.near));
  }
}

// Beside its color, that a body asks for another.
const ASKS = 0x80000000u;
const COLOR = 0xffu;

struct Around {
  near: u32, // the colors of the bodies near one, a bit each
  held: u32, // those of the bodies it is joined to
  clash: bool, // whether one that goes before it has its color
  waits: bool, // whether one it is joined to, that goes before it, asks for another too
}

fn colorsAround(i: u32) -> Around {
  var around = Around(0, 0, false, false);
  let mine = colors[i] & COLOR;
  for (var s = 0u; s < LINKS; s++) {
    let j = links[i * LINKS + s];
    if (j == NONE) {
      continue;
    }
    if (bodies[j].mass > 0) {
      let its = colors[j] & COLOR;
      around.near |= 1u << its;
      around.clash = around.clash || (its == mine && goesFirst(j, i));
    }
  }
  let list = jointsNow.first[i];
  var k = list.x;
  for (var n = 0u; n < list.y; n++) {
    let a = jointsNow.rows[k].a;
    let j = select(a, jointsNow.rows[k].b, a == i);
    k = select(jointsNow.rows[k].nextB, jointsNow.rows[k].nextA, a == i);
    if (j == NONE) {
      continue;
    }
    if (bodies[j].mass > 0) {
      let its = colors[j] & COLOR;
      around.held |= 1u << its;
      around.clash = around.clash || (its == mine && goesFirst(j, i));
      around.waits = around.waits || ((colors[j] & ASKS) != 0 && lotOf(j) > lotOf(i));
    }
  }
  around.near |= around.held;
  return around;
}

/** Whether the body j keeps its color rather than i: the one with more joints, then the first. */
fn goesFirst(j: u32, i: u32) -> bool {
  let joinsJ = jointsNow.first[j].y;
  let joinsI = jointsNow.first[i].y;
  return joinsJ > joinsI || (joinsJ == joinsI && j < i);
}

/**
 * Who changes first of two joined bodies that ask for another color: by lot, since in the order of
 * the list a chain would wait for its first link, then for the second. The lot is the body's own
 * number with its bits mixed. A product alone is not enough: it goes one way along a chain whose
 * bodies are 21 places apart, and a net of 420 kept shared colors for five steps. No two are
 * alike: each line can be undone.
 */
fn lotOf(j: u32) -> u32 {
  var lot = (j ^ (j >> 16)) * 0x45d9f3bu;
  lot = (lot ^ (lot >> 16)) * 0x45d9f3bu;
  return lot ^ (lot >> 16);
}

/** Whether the solver can move a body: it has a mass and is awake. */
fn yields(j: u32) -> bool {
  if (j == NONE) {
    return false;
  }
  return bodies[j].mass > 0 && bodies[j].asleep == 0;
}

/**
 * How hard the body j is to turn about `way`, through a point `arm` from its center: a door about
 * its hinges, not about its middle. Past any other for one that nothing turns, and with no way,
 * where a ball stands straight, as about the axis it turns most easily.
 */
fn hardTo(j: u32, way: vec3f, arm: vec3f) -> f32 {
  if (j == NONE) {
    return 1e30;
  }
  let body = bodies[j];
  if (body.mass == 0) {
    return 1e30;
  }
  let moments = momentsOf(body);
  let own = rotate(conjugate(body.turn), way);
  let far = cross(arm, way);
  let about = dot(own * own, moments) + body.mass * dot(far, far);
  return max(about, min(moments.x, min(moments.y, moments.z)));
}

/** The easier of the two bodies to turn, about each direction of a joint. */
fn easierOf(joint: Joint, held: Held) -> vec3f {
  // A slider turns nothing about its point: a body of it turns about its own center.
  let share = f32(joint.kind != SLIDER);
  let a = held.armA * share;
  let b = held.armB * share;
  return vec3f(
    min(hardTo(joint.a, held.turns[0], a), hardTo(joint.b, held.turns[0], b)),
    min(hardTo(joint.a, held.turns[1], a), hardTo(joint.b, held.turns[1], b)),
    min(hardTo(joint.a, held.turns[2], a), hardTo(joint.b, held.turns[2], b)),
  );
}

/** How easily a push along what is free moves the body j: 1 / the mass, or the moment, it feels. */
fn easeOf(j: u32, kind: u32, arm: vec3f, way: vec3f) -> f32 {
  if (j == NONE) {
    return 0;
  }
  if (bodies[j].mass == 0) {
    return 0;
  }
  if (kind == HINGE) {
    return 1 / hardTo(j, way, arm);
  }
  let lever = cross(arm, way) * f32(kind == DISTANCE);
  return 1 / bodies[j].mass + dot(lever, spinFrom(j, lever));
}

// Once a substep, after `prepare`: each joint made ready. How wrong its rules are as the substep
// begins, what it keeps of the force and the stiffness it remembers, where its drive wants it.
@compute @workgroup_size(64)
fn prepareJoints(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= arrayLength(&joints.rows)) {
    return;
  }
  var joint = joints.rows[k];
  if (joint.b == NONE) {
    return;
  }
  if (joint.state == BROKEN) {
    joints.rows[k].running = max(joint.running - 1, 0);
    return;
  }
  let a = poseBefore(joint.a);
  let b = poseBefore(joint.b);
  let fresh = joint.state == FRESH;
  if (fresh) {
    // it was told in the world: from now on each body carries its own part of it
    if ((joint.flags & FROM_CENTER) != 0) {
      joint.atA = select(b.at, a.at, joint.kind == DISTANCE);
    }
    if ((joint.flags & TO_CENTER) != 0) {
      joint.atB = b.at;
    }
    joint.atA = rotate(conjugate(a.turn), joint.atA - a.at);
    joint.atB = rotate(conjugate(b.turn), joint.atB - b.at);
    joint.turnA = multiply(conjugate(a.turn), joint.turnA);
    joint.turnB = multiply(conjugate(b.turn), joint.turnB);
    joint.state = LIVE_JOINT;
    joint.value = 0;
  } else if (!yields(joint.a) && !yields(joint.b)) {
    return; // nothing to hold: both sleep, or never move
  }
  let held = heldBy(joint, a, b);
  joint.value = held.value;
  if ((joint.flags & AS_LONG) != 0) {
    joint.low = held.value;
    joint.high = held.value;
  }
  if ((joint.flags & RESTS_HERE) != 0) {
    joint.goesTo = held.value;
  }
  joint.flags &= TOUCHES | GOES_TO;
  var massA = 0.0;
  if (joint.a != NONE) {
    massA = bodies[joint.a].mass;
  }
  let h = params.h;
  joint.leastMove = START * lighterOf(massA, bodies[joint.b].mass) / (h * h);
  joint.leastTurn = START * easierOf(joint, held) / (h * h);
  joint.force *= JOINT_KEEPS;
  joint.torque *= JOINT_KEEPS;
  joint.stiffness = clamp(joint.stiffness * GAMMA, vec3f(joint.leastMove), vec3f(STIFFNESS_MAX));
  joint.stiffnessTurn = clamp(joint.stiffnessTurn * GAMMA, joint.leastTurn, vec3f(STIFFNESS_MAX));
  // What is wrong now is closed a part in each substep. A limit is wrong only past its end.
  joint.goal = held.off * JOINT_ALPHA;
  joint.goalTurn = held.lean * JOINT_ALPHA;
  let past = JOINT_ALPHA * (max(held.value - joint.high, 0) + min(held.value - joint.low, 0));
  if (drivesMove(joint.kind)) {
    joint.goal.x = past;
  } else if (joint.kind != FIXED) {
    joint.goalTurn.x = past;
    if (joint.kind == BALL_JOINT) {
      joint.goalTurn.y = JOINT_ALPHA * max(held.lean.y - joint.cone, 0);
    }
  }
  joint.running = 0;
  if (joint.drive == MOTOR) {
    // What it lost on the way it makes up a part at a time, unless it pushed as hard as it can, or
    // has just been told where to go: then it starts again from here.
    if (length(joint.driven) >= joint.most || joint.driveStiffness == 0) {
      joint.aim = held.value;
    }
    joint.driven *= JOINT_KEEPS;
    let least = select(joint.leastTurn.x, joint.leastMove, drivesMove(joint.kind));
    joint.driveStiffness = clamp(joint.driveStiffness * GAMMA, least, STIFFNESS_MAX);
    var step = joint.speed * h;
    if ((joint.flags & GOES_TO) != 0) {
      // to its place, the last bit of the way slower and slower
      joint.aim = held.value;
      step = clamp((joint.goesTo - held.value) * (1 - JOINT_ALPHA), -abs(step), abs(step));
    }
    joint.driveGoal = mix(joint.aim, held.value, JOINT_ALPHA) + step;
    joint.aim += step;
    joint.running = f32(abs(step) > 0.001 * h);
  }
  if (joint.drive == SPRING) {
    // A spring that swings so many times a second with what the joint moves, as things are now:
    // its stiffness and its damping in one, both taken where the substep ends, so that no spring
    // is too stiff for the step.
    let way = select(held.turns[0], held.ways[0], drivesMove(joint.kind));
    let ease = easeOf(joint.a, joint.kind, held.armA, way) + easeOf(joint.b, joint.kind, held.armB, way);
    let mass = 1 / max(ease, 1e-12);
    let pace = TURN * joint.frequency;
    let stiff = mass * pace * pace;
    let damp = 2 * joint.damping * mass * pace / h;
    joint.driveStiffness = stiff + damp;
    joint.driveGoal = (stiff * joint.goesTo + damp * held.value) / max(stiff + damp, 1e-12);
  }
  if (joint.drive != MOTOR) {
    joint.driven = vec3f(); // a spring remembers nothing, and what is not there pushes nothing
  }
  joints.rows[k] = joint;
}

// After each round of solves: the force each joint has come to, and more stiffness where a rule
// is still wrong.
@compute @workgroup_size(64)
fn learnJoints(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= arrayLength(&joints.rows)) {
    return;
  }
  let joint = joints.rows[k];
  if (joint.b == NONE || joint.state != LIVE_JOINT || (!yields(joint.a) && !yields(joint.b))) {
    return;
  }
  let held = heldBy(joint, poseOf(joint.a), poseOf(joint.b));
  let pull = pullOf(joint, held, slidOf(joint));
  // a turn is held in newton meters per radian: it stiffens as much slower as it began
  let turnShare = joint.leastTurn / max(joint.leastMove, 1e-9);
  let grown = joint.stiffness + BETA * abs(pull.wrong);
  let grownTurn = joint.stiffnessTurn + BETA * turnShare * abs(pull.wrongTurn);
  joints.rows[k].force = pull.force;
  joints.rows[k].torque = pull.torque;
  // a limit that does not push does not stiffen
  joints.rows[k].stiffness = min(select(joint.stiffness, grown, pull.force != vec3f()), vec3f(STIFFNESS_MAX));
  joints.rows[k].stiffnessTurn = min(select(joint.stiffnessTurn, grownTurn, pull.torque != vec3f()), vec3f(STIFFNESS_MAX));
  if (joint.drive == MOTOR) {
    joints.rows[k].driven = pull.driven;
    if (length(pull.driven) < joint.most) {
      let share = select(turnShare.x, 1.0, drivesMove(joint.kind));
      joints.rows[k].driveStiffness = min(joint.driveStiffness + BETA * share * abs(pull.driveWrong), STIFFNESS_MAX);
    }
  }
}

/** How much of its force a limit keeps, once what is free went `gone` from where it was. */
fn keptOf(force: f32, stiffness: f32, gone: f32) -> f32 {
  if (force * gone >= 0) {
    return 1;
  }
  let reach = max(abs(force) / max(stiffness, 1e-9) * SHARE, LET_GO);
  return max(1 - abs(gone) / reach, 0);
}

// The end of a substep: where what is free is now; a limit that was hit and is being left forgets its
// force, against bounce, as a contact does; and whether the joint broke.
@compute @workgroup_size(64)
fn finishJoints(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= arrayLength(&joints.rows)) {
    return;
  }
  let joint = joints.rows[k];
  if (joint.b == NONE || joint.state != LIVE_JOINT || (!yields(joint.a) && !yields(joint.b))) {
    return;
  }
  let held = heldBy(joint, poseOf(joint.a), poseOf(joint.b));
  joints.rows[k].value = held.value;
  if (joint.low < joint.high) {
    // How far it went from its end in this substep, against how far that force would push it: as
    // the contacts forget in `finish`.
    let gone = held.value - joint.value;
    if (drivesMove(joint.kind)) {
      joints.rows[k].force.x = joint.force.x * keptOf(joint.force.x, joint.stiffness.x, gone);
    } else {
      joints.rows[k].torque.x = joint.torque.x * keptOf(joint.torque.x, joint.stiffnessTurn.x, gone);
    }
  }
  // What the drive holds counts too, for the page that reads it and for breaking. A spring
  // remembers nothing from one round to the next: its force is worked out here, where it ended.
  var driven = joint.driven.x;
  if (joint.drive == SPRING) {
    driven = joint.driveStiffness * (held.value - joint.driveGoal);
    joints.rows[k].driven = vec3f(driven, 0, 0);
  }
  var force = joint.force;
  var torque = joint.torque;
  if (drivesMove(joint.kind)) {
    force.x += driven;
  } else if (joint.kind == HINGE) {
    torque.x += driven;
  }
  if (length(force) > joint.breakForce || length(torque) > joint.breakTorque) {
    joints.rows[k].state = BROKEN;
    joints.rows[k].running = WAKES_FOR;
  }
}
