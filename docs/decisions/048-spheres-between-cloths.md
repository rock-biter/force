# 048 · Spheres between cloths, the normal under grains

*Accepted · November 30, 2026 · The user, after trying the mixes on the page ([chapter 078](../logbook/078-a-surface-for-each-cloth.md))*

**Decision:** we will push two cloths apart with their spheres, between centers, and keep the push along the blended normal ([decision 047](./047-pushed-by-the-surface.md)) for a cloth that holds up loose particles, with a finer net added where it helps.

## Why

Decision 047 left two cloths on each other open: with the normal on both, 6 thin cloths held and 12 tangled. On [the page of the net that catches cloths](../../examples/net-cloths/index.html) the user found a pile with the normal on every cloth not stable. Spheres are the most stable way we have between cloths, above all when many cloths collide and are moved and pushed by other things. Under loose particles it is the other way round: spheres are an egg tray, and the blended normal is the best and stable way.

## Not chosen

- **The normal between every two cloths:** not stable in a pile, for a cause we have not found.
- **The normal on the cloth that carries and spheres on the cloths it carries, as a rule:** it works on that one page, a net held by its corners under 8 cloths. We do not know that it works in every case, so it stays a mix one can try, not what the engine promises.
- **A finer net alone under grains:** enough in decision 047, but see below.

## Consequences

- Each cloth has a switch of its own for the normal, and it is off unless the cloth holds up loose particles. It costs no buffer: the fourth number of each cloth in the table [normals.wgsl](../../src/shaders/particles/normals.wgsl) reads, and a cloth with the switch off gets a normal of zero length, which [the round](../../src/shaders/particles/round-cells-surface.wgsl) reads as "spheres".
- Two cloths keep what they had: spheres, each keeping its side ([decision 046](./046-the-side-kept.md)), with the holes between particles that come with them.
- A finer net under grains has a price besides its particles: the user saw the cloth become more elastic and yielding. Seen on the page, not measured.
- A cloth that holds up both grains and other cloths has no answer yet.

## Still open

- Why cloths with the normal tangle on each other.
- Where the mix of the page, normal below and spheres above, holds and where it does not.
- Why a finer net yields more, and whether its springs can be set to make up for it.

## Revisit if

The cause of the tangle is found, or a scene needs a cloth that carries grains and cloths at once.
