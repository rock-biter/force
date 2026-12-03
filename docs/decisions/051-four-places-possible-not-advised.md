# 051 · Four places per cell: possible, not advised

*Accepted · December 3, 2026 · The user, after reading the rules of chapter 042 against 43 devices ([chapter 082](../logbook/082-forty-three-devices.md))*

**Decision:** we will keep the grid with 4 places per cell as a way a project can choose, and advise against it in general: it loses particles when a cell crowds, and it holds particles of one size only.

## Why

[Decision 024](./024-cells-in-a-hashed-table.md) set it aside: a pile under pressure loses particles, and it cannot use wide cells. With sizes the cells are as wide as the largest particle ([decision 023](./023-cells-as-wide-as-the-reach.md)), and more than 4 small ones fit in one. On 41 models it is slower than the best way with 100 000 particles on all of them, by 4.3× at the median. With 10 000 it is faster on 25 of 41, by 0.83× at the median and 0.39× on NVIDIA GPUs ([chapter 082](../logbook/082-forty-three-devices.md)). The user: it may be handy for other things.

## Not chosen

- **Dropping it:** a small scene of particles of one size runs faster with it on most devices, and it may serve other uses.
- **The default for small scenes:** a particle that is lost is a wrong result, not a slow one.

## Consequences

- Its shaders stay, in [contact-cost](../../examples/contact-cost/main.ts) and the benchmark page; the live page no longer runs it. The advice says "possible, not advised".
- What it could serve besides the cells of the particles is still to see.

## Revisit if

A use where losing a particle does not matter, or a way of filing the cells that never loses one.
