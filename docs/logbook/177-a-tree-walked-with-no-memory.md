# 177 · A Tree Walked With No Memory

*December 18, 2026 · 3 min read*

**In short:** The first piece of meshes that do not move: a class `Mesh` that prepares, once and on the CPU, what a contact will need. Corners joined, the edges that really fold marked, and a tree of boxes that finds the triangles near a thing without remembering where it has been. 100 000 triangles are ready in 0.6 s. Nothing touches a mesh yet.

## The story

**Where we were.** FORCE simulates particles and rigid bodies on the GPU. [The study](./176-a-surface-with-no-inside.md) said what a *mesh*, the triangles of a room or a rock, needs before anything can collide with it, and proposed a grid to find its triangles. The user read it and chose the road every other engine takes, a tree of boxes, with the grid to compare later, and asked to build ([decision 121](../decisions/121-how-a-mesh-that-does-not-move-is-kept.md), proposed).

**Joined corners.** three.js writes a box with 24 corners, four for each face, since each face has its own normals to draw with. For colliding a box has 8: only when two triangles share the same corners does each know its neighbour. So corners in the same hundredth of a millimeter become one.

**Edges that count.** A ball rolling over the seam of two triangles that lie flat must not feel the seam. So each triangle gets three bits, one for each of its edges, set only where the surface ends, folds outward by more than 5 degrees, or is not a surface, as where three triangles meet. The test that says it best is a hinge: two triangles that share an edge, the second lifted or lowered by an angle.

| The second triangle | Does the shared edge count? |
| --- | --- |
| lowered by 3° | no: nearly flat |
| lowered by 10°, a ridge | yes |
| lifted by 10°, a valley | no: nothing reaches the bottom of a valley without touching a face first |
| lifted by 10°, met from both sides | yes: from behind, a valley is a ridge |

A box has 12 such edges and 6 seams across its faces that are not. A room seen from within has none at all: every corner of it is a valley.

**A tree, and a walk that remembers nothing.** To find the triangles near a thing among 100 000, they are put in a tree: a box around them all, cut in two halves, at the middle triangle along the longest side of that box, and again, down to four triangles or fewer. The usual way to walk a tree keeps a list of the boxes still to visit, a *stack*. A shader has no such list unless it is given a fixed one, and a tree deeper than the list cannot be walked. Bullet 3 has another way for the GPU, and we took it. The nodes are written in the order of the walk itself, parent, then all of its first child, then all of its second. Each node holds one number more: the node that comes after everything under it.

```ts
while (node < nodes) {
  if (boxIsMissed(node)) node = past[node] // jump over all that is under it
  else node += 1                           // its first child, or whatever comes next
}
```

So the walk is one number going forward, never back.

**Checked.** A knot of 6400 triangles, 300 boxes of every size thrown at it: the walk finds exactly the triangles that trying every one finds, with the tree and the corners read from the very numbers a shader will read. On another knot, every triangle is in one leaf, and inside the box of its leaf.

**What it costs.** On the Mac, a terrain of 100 000 triangles: 0.6 s to prepare, a tree 15 levels deep, 6.9 MB as a texture.

## What we take away

- What can be worked out once is worked out once: a mesh never moves, so every question about its shape is asked when it is made.
- For colliding, the corners of a mesh are places, not what a renderer draws: 8 for a box, not 24.
- A tree in the order of its walk needs no memory to be walked. It gives up one thing: choosing which child to try first.
- A valley is not an edge, unless you can stand behind it.

## Open questions

- Found by a reviewer with no context, and cured the same day: a mesh mirrored by a negative scale was inside out, and a sheet given with a front and a back had its seam counted and its border not. Not cured: two corners a few thousandths of a millimeter apart, on the two sides of a rounding, are not joined, and their seam becomes two borders.
- The walk with no memory tries boxes in a fixed order. For "the triangles in this box" that costs nothing; for "the nearest triangle" it might.
- A tree cut at the middle triangle is the simplest, not the best: how many more boxes a walk opens is not measured.
- `Mesh` is not yet given out by the package: a world does nothing with one.

## Next step

With the user: particles on a mesh, the first thing to see: the tree read in a shader, and a touch as on the hills.
