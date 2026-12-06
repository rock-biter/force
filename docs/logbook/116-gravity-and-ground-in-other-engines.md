# 116 · Gravity and Ground in Other Engines

*December 6, 2026 · 3 min read*

**In short:** Before giving FORCE more than one kind of gravity and a ground one adds by hand, we read how six engines let their users say the two. Gravity is one vector in five of them; gravity toward a point we found only in Godot, in regions that add up. And in no page we read does a new world come with a ground: one adds it, as a plane, a grid of heights or a mesh of triangles.

## The story

**Why now.** The user, who is building FORCE with us, asked for two things. Gravity: a vector by default, and other kinds as classes one can add, starting with a pull toward a point, several at once. And the ground: never there unless one adds it, with a class that makes a flat floor at height 0 when given no numbers, and room for hills later. Today a FORCE world has that flat floor always, and one cannot take it away. Then, before we built any of it: let us see what the others do. We read the pages of their manuals, through another program that opens a page and answers questions from it; some pages were long and came back in part, and we say where.

**One vector.** In Rapier, Jolt, Box2D, PhysX and Unity, the gravity of a world is one vector, given when the world is made or set after. For Godot we did not open the page that says it. Box2D says it "has no up-vector defined": down is wherever gravity points. Two of them warn of the same trap. A body at rest *sleeps*: the engine stops working it out until something touches it. Rapier and PhysX say that a change of gravity does not wake the sleeping bodies: one has to wake them by hand. We had seen it coming for a gravity that moves, and our plan is to wake them all.

**A number for each body.** All six let one body feel gravity differently. Rapier, Box2D and Godot have a *gravity scale*, a number that multiplies the world's gravity for that body: 0 is none, 2 is twice; in Rapier a negative one turns it upside down. Jolt has the same, as a gravity factor. PhysX and Unity have a switch, gravity on or off for a body. FORCE has nothing like it: an idea noted on our map of topics, not for now. For Unity we go by a summary of one page.

**Toward a point.** Rapier's manual says that other gravities are for the user to make, by pushing each body with a force at every step, and PhysX suggests the same: set gravity to zero, and apply your own. In Jolt and Box2D we found nothing built in either, in the part of the pages we read; for Unity we did not look. Godot is the one where we found it. An `Area3D` is a region of space that changes gravity for what is inside it. It can pull along a direction or toward a point; the pull is constant, or falls with the square of the distance: one gives a strength and the distance at which the pull has that strength, and at twice that distance it is a quarter. And several regions combine by priority. Each says one of five things: nothing, or one of four mixes of two choices: add to what the regions before gave, or take its place; and let the regions after count, or not. The world's own gravity comes last.

**What it tells us.** Our plan is close to Godot's, with two differences. Our sources would act on the whole world, not in a region: simpler, and a pull that falls with distance does a region's work. And ours would only add up, with no priority and no "takes the place of": one rule in place of five. The falling with distance, which the user had named as an idea, has a known shape to copy when we want it.

**No ground by default.** In none of the pages we read does a new world have a ground, though only Rapier's shows it: its first example adds one by hand, a thin box. What one adds comes in three kinds, each a shape given to a *static* body, one that never moves.

- **A plane with no end.** Jolt, PhysX and Godot have it; in Rapier's JavaScript manual we did not find it. Jolt and PhysX allow it only on bodies that the simulation does not move.
- **A grid of heights**, for hills: a number for each point of a grid, two triangles for each square. All of Rapier, Jolt, PhysX and Godot have it, each with its own way to say size and scale. It cannot make a cave or an overhang; in Godot a height written as NaN, not a number, is a hole. Godot says it is faster than a mesh and much slower than simple shapes; Jolt wants it on static bodies only.
- **A mesh of triangles**, for any shape. Godot calls it its slowest shape, and hollow: a surface with nothing inside, even when it closes. For static bodies. Godot warns that small fast bodies go through it, and Rapier that its guard against fast bodies going through things does not cover meshes, nor grids of heights.

**What it tells us, again.** The user's plan is what we found wherever we looked: a ground is a thing one adds. And it suggests an order: the plane first, which FORCE has, though not yet as a thing to add; then the grid of heights, which four of the six have and Godot says is cheaper than a mesh; a mesh last, if ever.

## What we take away

- One vector for gravity is the rule; more than that is left to the user in Rapier and PhysX, by their own word, and built in only in Godot, of what we read.
- A gravity that changes must wake what sleeps: two engines say so, and leave it to the user.
- In no page we read does a new world have a ground.
- For hills, a grid of heights before a mesh: cheaper, and enough until one wants caves.

## Open questions

- A number for each body that scales gravity: whether FORCE wants it.
- Box2D's and Jolt's long pages came back in part: what we say they lack, we did not find, which is less than "it is not there".
- How a particle and a body would meet a grid of heights on the GPU: not looked at.

## Sources

- Rapier, JavaScript guide: [Rigid-bodies](https://rapier.rs/docs/user_guides/javascript/rigid_bodies), [Colliders](https://rapier.rs/docs/user_guides/javascript/colliders), [Getting started](https://rapier.rs/docs/user_guides/javascript/getting_started_js).
- Godot: [Area3D](https://docs.godotengine.org/en/stable/classes/class_area3d.html), [RigidBody3D](https://docs.godotengine.org/en/stable/classes/class_rigidbody3d.html), [HeightMapShape3D](https://docs.godotengine.org/en/stable/classes/class_heightmapshape3d.html), [WorldBoundaryShape3D](https://docs.godotengine.org/en/stable/classes/class_worldboundaryshape3d.html), [ConcavePolygonShape3D](https://docs.godotengine.org/en/stable/classes/class_concavepolygonshape3d.html).
- Jolt: [PhysicsSystem](https://jrouwe.github.io/JoltPhysics/class_physics_system.html), [MotionProperties](https://jrouwe.github.io/JoltPhysics/class_motion_properties.html), [PlaneShape](https://jrouwe.github.io/JoltPhysics/class_plane_shape.html), [HeightFieldShapeSettings](https://jrouwe.github.io/JoltPhysics/class_height_field_shape_settings.html).
- PhysX 5.4.1: [Rigid Body Dynamics](https://nvidia-omniverse.github.io/PhysX/physx/5.4.1/docs/RigidBodyDynamics.html), [Geometry](https://nvidia-omniverse.github.io/PhysX/physx/5.4.1/docs/Geometry.html).
- Box2D: [Simulation](https://box2d.org/documentation/md_simulation.html), read in part. Unity: [Physics.gravity](https://docs.unity3d.com/ScriptReference/Physics-gravity.html), as a summary.

## Next step

The decisions on gravity and on the ground, then gravity in the shaders.
