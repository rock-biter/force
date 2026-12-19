# 128 · On a mesh, what is under a particle is asked once a substep

*Accepted · December 19, 2026 · Proposed by Claude; the user chose to build it after [chapter 185](../logbook/185-five-questions-a-substep.md), and accepted it as built, with what building it changed ([chapter 187](../logbook/187-asked-once.md))*

**Decision:** in a world with a mesh, we will ask what each particle touches under it once a substep, keep the answer as at most four planes, and let the levels, the rounds and finish read the planes.

## Why

A particle asked the mesh five times a substep, and walked its tree each time ([chapter 185](../logbook/185-five-questions-a-substep.md)). Between those five it moves by a part of its radius. A pass before the levels (`kept-ask.wgsl`) asks as if the radius were 10 hundredths longer, and at least 2 mm, and writes each touch as a plane, a normal and an offset, in a texture of four texels a particle; the others read them (`kept.wgsl`). Timed with 100 000 particles of 5 cm in Chrome 160 and Safari 26.3.1 on an M1 ([chapter 187](../logbook/187-asked-once.md)): a quarter to a half less a step on four meshes in Chrome, a seventh to a third in Safari, and the same numbers as before on every scene that has one to check.

Three things are part of it, each from a fault or a measure:

- **A particle whose center is behind a face keeps no plane,** and asks each time as before: the planes of the two faces of a ridge, carried on, put it higher than the ridge does.
- **A face beside a seam answers only a sphere that reaches it,** also when asked farther (`reallyTouches` in `touch.wgsl`): its depth is measured from its plane, not from how far it is.
- **A particle clear of everything reads nothing:** outside the box around the mesh and above the hills near it.

## Not chosen

- **Planes for a ground with hills alone:** built and timed, 2 ms a step slower on two heaps and the same on a third. A world with hills and no mesh asks each time.
- **Planes in a storage buffer:** the rounds have none to spare of the 8 a shader may read on a phone ([decision 032](./032-a-buffer-of-particle-properties.md)).
- **Asking once a step:** a particle moves more than its radius in a step.
- **Keeping the triangles and not the planes:** five tests of a nearest point for each, where a plane is one product.

## Consequences

- 64 bytes more a particle, in a world with a mesh, and one pass more a substep.
- A touch that begins in the middle of a substep, with a face the longer radius did not reach, is seen at the next one.
- A touch on an edge keeps for a substep the direction it had when asked.
- In a world with hills and a mesh the hills are kept as planes too.

## Revisit if

A heap on a mesh lets particles through where it did not, a phone times it otherwise, or the cost of reading planes on the hills is understood.
