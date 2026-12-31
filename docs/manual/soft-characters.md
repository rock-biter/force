---
title: A character with soft parts
group: How the engine works
order: 13
---

A dog shakes its head, and its lips go on swinging after the head has stopped. The head follows an
animation; the lips do not, they are simulated. This page is the recipe for a character made of
both, with what the package has from 0.24.1. The dog of this demo is made with it.

[A bulldog](../../examples/bulldog/ "demo")

There are four things to do:

| | In the character | In FORCE |
| --- | --- | --- |
| 1 | the bones | `kinematic` bodies that follow the animation |
| 2 | the flesh | a `SoftBody` for each soft part, held by a bone |
| 3 | the weight | the shape the flesh has when nothing pulls at it |
| 4 | the skin | one mesh that follows the bones and the flesh |

## 1. The bones

A bone that carries flesh, or that flesh can touch, is a body that you move. The flesh cannot push it
back: the animation is followed as it is.

```ts
// `bone` is a three.js Bone, still in the pose the model was drawn in
const place = new Vector3()
const turn = new Quaternion()
const head = world.add(
  new Body({
    type: 'kinematic',
    shape: { ball: 0.12 },
    position: bone.getWorldPosition(place).toArray(),
    turn: bone.getWorldQuaternion(turn).toArray(),
  }),
)

// at every frame, after the animation and before world.update
function follow() {
  head.moveTo(bone.getWorldPosition(place).toArray())
  head.turnTo(bone.getWorldQuaternion(turn).toArray())
}
```

The shape is a simple one, a ball, a capsule or a hull, put where the bone is thick: it is not drawn.

**What the flesh rests on is another body.** The flesh does not meet the body that holds it, where it
starts inside it or within a `cell` of it. So the dog has a small ball in the skull that holds the lips, and
a jaw and a neck, kinematic too, that the lips fall on. The jaw follows the same bone as the ball.

## 2. The flesh

Cut the soft part out of the model as a closed surface, and let it go on into the bone: that hidden
piece is its *root*, and it is what holds it. `pin` takes a function that says which part is held,
and the body that holds it.

```ts
// `positions`: three numbers a point, in meters, where the model is drawn. `indices`: three a triangle
const flesh = (surface: Float32Array, damping: number) =>
  new SoftBody({
    shape: { surface: { positions: surface, indices } },
    cell: 0.05, // meters
    stiffness: 10, // kilopascals
    damping, // 0 to 1
  })
// asked for places in the flesh, in the same meters: this part is held
const held = (x: number, y: number, z: number) => y > 1.47
```

- **`cell`** is the side of the cubes that bend. Five or six of them along what hangs free are enough.
- **`stiffness`**: at 10 kPa the lips swing far, at 60 they only tremble. At 6 a lip of the dog stayed
  stuck after a hard squeeze, and we do not know why: the demo goes no lower than 8.
- **`held`** should take a little more than the bone, 2 cm more in the dog. What is held is asked at every
  round of the next section, on a surface that has moved: at the very border a place was in at one
  round and out at the next, and the search did not end.

## 3. The weight, once

A model is drawn as it stands: its soft parts hang already. Give that shape to a `SoftBody` and
gravity pulls it down a second time.

![A soft part hangs in the drawing, hangs twice if the drawing is taken as its shape at rest, and hangs as drawn from a shorter shape at rest](./figures/hangs-twice.svg)

What to give is the shape the flesh would have with no weight. Nobody knows it, but it can be found:
let the flesh hang, see how far each point ends from the drawing, move the shape at rest almost as
much the other way, and do it again.

```ts
async function atRest(drawn: Float32Array): Promise<Float32Array> {
  const rest = drawn.slice()
  const world = new World({ device }) // a world of its own: the flesh alone, held where it is
  for (let round = 0; round < 10; round++) {
    world.clear()
    const lip = world.add(flesh(rest, 0.9).pin(held)) // much damping: only where it ends counts
    await world.init()
    world.run(150) // steps: 2.5 s
    const hung = await placesOf(world, lip.skin(rest))
    let farthest = 0 // meters
    for (let i = 0; i < rest.length; i++) {
      const off = hung[i] - drawn[i]
      farthest = Math.max(farthest, Math.abs(off))
      rest[i] -= 0.8 * off // the whole of it goes too far where the flesh is soft
    }
    if (farthest < 0.001) break
  }
  world.clear()
  return rest
}

/** Where points of the flesh are now: what the vertex shader of the skin does, read back. */
async function placesOf(world: World, on: { nodes: Uint32Array; weights: Float32Array }) {
  const soft = world.softBuffer as GPUBuffer
  const usage = GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
  const copy = device.createBuffer({ size: soft.size, usage })
  const encoder = device.createCommandEncoder()
  encoder.copyBufferToBuffer(soft, 0, copy, 0, soft.size)
  device.queue.submit([encoder.finish()])
  await copy.mapAsync(GPUMapMode.READ)
  const node = new Float32Array(copy.getMappedRange()) // 16 numbers each, its place first
  const places = new Float32Array((on.nodes.length / 4) * 3)
  for (let c = 0; c < on.nodes.length; c++) {
    for (let k = 0; k < 3; k++) {
      places[Math.floor(c / 4) * 3 + k] += on.weights[c] * node[on.nodes[c] * 16 + k]
    }
  }
  copy.destroy()
  return places
}
```

That is the shape to put in the world, held by the bone:

```ts
const rest = await atRest(positions)
const lip = world.add(flesh(rest, 0.3).pin(held, head))
await world.init()
world.run(90) // 1.5 s before the first picture: it starts with no weight, and drops to where it is drawn
```

Keep the bone in the pose of the drawing until then: the flesh is held as the two stand at `init`.

At 10 kPa the lips of the dog hang 48 mm too low at the first round, then 12, 2 and 0.6 mm: two
seconds in all, on a Mac M1. The softer the flesh, the more rounds it takes: at 6 kPa they were still
4 mm off after ten. The shape found is good for one stiffness, one `cell` and one gravity: with those
settled, find it once and save it with the model.

## 4. The skin

What is seen is one mesh, as any animated character. Each point has one more number, how *soft* it is:
0 where it goes with the bones, 1 where it goes with the flesh. The vertex shader works out both
places, and takes the one between:

```wgsl
let hard = mix(on_bone(neck, p), on_bone(head, p), head_weight); // as in any skinned mesh
let n = lip_nodes;   // four nodes of the flesh and their weights, from lip.skin
let w = lip_weights;
let soft = w.x * soft_buffer[4u * n.x].xyz + w.y * soft_buffer[4u * n.y].xyz
         + w.z * soft_buffer[4u * n.z].xyz + w.w * soft_buffer[4u * n.w].xyz;
let place = mix(hard, soft, softness);
```

- **`on_bone`** is yours to write: it takes the point to where the bone sees it in the drawing (three.js
  keeps that matrix in `skeleton.boneInverses`), then turns it and moves it as the body is now, from
  [`world.bodyBuffer`](./drawing.md). In the demo it is `place`, in
  [`drawing.ts`](../../examples/bulldog/drawing.ts).
- **`soft_buffer`** is [`world.softBuffer`](./api-soft-body.md#drawing-a-mesh-on-it). With both read on the GPU,
  the bones and the flesh are always of the same moment.
- **No seam.** Let the softness go from 0 to 1 little by little, starting where the flesh is held: there the
  two places are the same. Farther on they part, and the skin between is stretched, as at an elbow.
- **The points given to `lip.skin` are those with no weight.** Move the points of the skin in the rounds
  of section 3 together with the surface, as the demo does.
- **The normals too.** The one of the model belongs to the flesh that hangs. How to undo that is in
  the demo's [`main.ts`](../../examples/bulldog/main.ts), `skinOn`.

## What it costs, and where it stops

The two lips of the dog, 1428 nodes, with a jaw, a neck, a pane of glass and two arms to meet, take
about 4 ms a step in Chrome on a Mac M1 and 5.6 in Safari, with no drawing. Not tried on a phone.

- Pressed by the glass, the skin goes into it by 5.5 mm as it arrives and 4.3 after, in cells of 50 mm.
- A soft body has one stiffness everywhere: no harder muscle inside, no skin that pulls more than what
  is under it.
- The dog has two bones, moved by formulas. A skeleton of three.js with an animation was tried in a
  small test of the code above, not yet on a whole character.
