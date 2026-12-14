# 055 · A row for each material

*Accepted · December 4, 2026 · The user, on Claude's proposal, before the first trial of rigid bodies on a GPU ([chapter 087](../logbook/087-a-row-for-each-material.md)). Settles points left open by [032](./032-a-buffer-of-particle-properties.md) and [054](./054-the-user-chooses-how-each-body-is-solved.md)*

**Decision:** we will keep in the fourth property of a particle the number of a row in a small table of materials, held in a uniform, with rows of 32 bytes. A particle's four properties hold only what differs from one particle to the next; what many particles share goes in a row of the table.

## Why

A particle has four properties: its radius, its name, its body, and one still free ([decisions 032](./032-a-buffer-of-particle-properties.md), [038](./038-the-name-is-a-property.md), [046](./046-the-side-kept.md)). Decision 054 wanted the free one for the kind of a body, how it is solved, and the user wants a friction for each material: two numbers for one place, and we do not know yet what rigid and soft bodies will ask for. A table is like a palette of colors: each particle holds the number of a row, and the row holds everything many particles share. A uniform, a small read-only buffer, is not one of a shader's 8 storage buffers ([decision 052](./052-room-to-spare-in-every-shader.md)): a shader gets 12 uniforms as well, of 64 KiB each by default. A row may mix floats and whole numbers, and must take a multiple of 16 bytes. A new field costs no buffer and no memory per particle: with a million particles four more properties are 16 MB, the whole table at most 64 KiB.

## Not chosen

- **Four more properties per particle,** in the same buffer: it stays possible, since decision 052 lets several sets of four numbers per particle share a buffer, for what really differs from particle to particle. Not for what a thousand particles share.
- **The friction and the kind packed in the bits of one number,** as the engine webphysics packs friction, shape and collision groups: no bits left for a third thing, and nothing promises that a shader copies the bits of a float untouched ([decision 038](./038-the-name-is-a-property.md)).
- **A table with a row for each body,** read through the body's number: bodies may be many thousands, so it would be a storage buffer, in the round of pushes, the shader that pushes touching particles apart, which already reads 8.
- **Rows of 16 bytes:** twice as many rows, but only four numbers each, and two are taken already.

## Consequences

- The four properties of a particle are full: radius, name, body, row.
- A row holds eight numbers. The first two are the friction and the kind of body of decision 054; six are free. Candidates: how much a material bounces, and collision groups, which say which bodies may touch which.
- 2048 rows at most, 512 in compatibility mode, the restricted WebGPU for older devices, where a uniform is 16 KiB. The table's length is written in the shader's code.
- A row is a material and a kind together: the same wood solved in two ways takes two rows. A scene where thousands of bodies each have their own friction runs out of rows.
- Row 0 is the default, so a particle whose fourth property is 0 behaves as today.
- For each pair of particles that touch, the shader reads two rows of the table, one for each. What that costs is not measured yet.

## Still open

How the frictions of two materials that touch become one: webphysics takes `sqrt(a * b)`. Settled by [097](./097-a-table-for-pairs-of-materials.md) and [098](./098-how-two-materials-mix-by-default.md). What the six free numbers become. The fourth property turned out to be taken by then: [101](./101-materials-for-particles.md) puts the material and whether the particle is in the world in the one number.

## Revisit if

A scene needs more rows than the table has, the two reads measurably slow the round of pushes, or a property turns out to differ from particle to particle.
