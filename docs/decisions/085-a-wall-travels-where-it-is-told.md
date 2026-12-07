# 085 · A wall travels where it is told

*Withdrawn · December 7, 2026 · Proposed by Claude after a wall that moved sank into the crates it pressed ([chapter 122](../logbook/122-walls-that-bodies-meet.md)); the user chose walls that do not move: [decision 086](./086-walls-stay-where-they-are.md)*

**Decision:** we will take a change to the fields of a wall as where the wall must be after the next steps, as `moveTo` is for a kinematic body ([decision 069](./069-three-kinds-of-bodies.md)): the wall travels there during those steps, a little in each substep, and pushes what it meets at the speed that takes it there. A wall that slides along itself is the same wall: only its moves across itself, nearer or farther and turning, count, and it does not carry what lies on it sideways. When a world starts, its walls are where their fields say, with no travel. The particles meet walls as they do now.

## Why

A wall that moved sank into a pile it pressed: 36 cm at 60 cm/s, where a kinematic slab went 26 mm ([chapter 122](../logbook/122-walls-that-bodies-meet.md)). The cause is how a contact is solved. Of an overlap already there when a substep begins, the solver leaves 99% for later (`ALPHA` in bodies.wgsl), so that bodies that start inside each other part slowly and are not thrown. A wall put in its new place between two steps is found already inside the crates, an old overlap, and they leave it at a millimeter or so a substep. A kinematic body moves during the substep: the overlap it makes there is new, and solved at once. A wall that travels in the same way pushes as the slab did. It keeps the way of moving a wall the user has, changing its fields, and gives it the meaning the moves of the box that tilts already have.

## Not chosen

- **A speed given with the wall,** `new Wall({ normal, constant, velocity })`: the user would say twice where the wall goes, as a place and as a speed, and the two could disagree.
- **A second command to jump,** as `place` is for a body: a wall that jumps into a pile is what failed. Kept for later, if a scene needs it.
- **Solving an old overlap of a wall faster than one between bodies:** a wall that jumped far would throw what it lands in.

## Consequences

- The shader of the bodies needs to know, in each substep, how far through the step it is, to put each wall at its place then: a count of substeps it keeps itself.
- The walls of the step before and those of this one go to the GPU together: twice the numbers of the walls in the params.
- A wall told to go far in one step goes there at a high speed, and pushes as hard.

## Still open

Whether the particles need the same: measured when this is built. A wall that carries what lies on it, as a conveyor belt.

## Revisit if

A scene needs a wall that jumps.
