# 052 · Room to spare in every shader

*Accepted · December 3, 2026 · The user, after counting the buffers AVBD would need ([chapter 084](../logbook/084-a-particle-that-jumps-to-balance.md))*

**Decision:** we will keep every shader within the 8 storage buffers a device gives by default, as [decision 032](./032-a-buffer-of-particle-properties.md) says, and leave room to spare: before a shader takes one more buffer, we first put data that is read together into one buffer, or split the shader in two.

## Why

The round of pushes, with the particles in order, already reads 8: the positions before and after, the counts and starts of the cells, the planes, the levels, the positions when the substep began, the properties. The surface of a cloth had to move the planes to a uniform to fit its normals ([chapter 077](../logbook/077-the-surface-of-a-cloth.md)). Much is still to come and may want a buffer: normals for cloths, friction for each material and between two, springs that remember, soft bodies, fluids. By our count a particle solving itself as in AVBD would read 8 to 10; webphysics, an AVBD engine on WebGPU, reads 9 in its main shader and asks the device for 10, "Chrome only for now". The more room, the more of these fit.

## Not chosen

- **Asking the device for 10:** it works on our Mac; on phones we do not know.
- **A buffer for each kind of data:** the simplest to read, and the first to run out.

## Consequences

- Data that is read together shares a buffer: several `vec4` per particle in one buffer, a count and its list in one, constraints of different kinds in one, with a field that says which.
- Splitting a shader costs a dispatch, and a trip through memory for what the two halves pass each other.
- Which limits real devices give is for a new series of benchmarks, once our design has its hypotheses.

## Revisit if

The devices we aim at all give more than 8 storage buffers to a shader.
