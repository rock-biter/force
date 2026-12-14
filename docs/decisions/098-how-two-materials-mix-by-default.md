# 098 · How two materials mix by default

*Accepted · December 14, 2026 · The user, on Claude's proposal after the ways to give a bounce were measured on the CPU ([chapter 135](../logbook/135-a-bounce-worked-out-from-before-the-hit.md))*

**Decision:** we will fill the table of pairs ([decision 097](./097-a-table-for-pairs-of-materials.md)), unless told otherwise, with the root of the product of the two frictions, and with the larger of the two bounces.

## Why

For friction, √(a × b) is what Box2D, Jolt and three-avbd do, and what someone coming from them expects; a material with no friction slides on everything. For the bounce, the larger is what Box2D and Jolt do: a rubber ball bounces on any floor, with nothing to set on the floor.

## Not chosen

- **The smaller friction,** as Godot: it fitted our table of real pairs best, off by 0.06 against 0.10. But the page the table comes from does not say who measured its values, and the gap is small next to what any rule misses. It is one line away for who wants it.
- **The average,** as PhysX and Rapier: off by 0.13, and ice on rubber would be half rubber.
- **The product,** as Bullet and cannon-es: for friction it fits as the root does, with other numbers; for the bounce, a ball would not bounce on a floor left at 0.

## Consequences

- A material alone has a friction and a bounce that mean something: what it has against itself.
- With the larger bounce, a floor cannot be made dead for everything by its own number: that takes the pair, or another rule.

## Revisit if

We find a table of measured frictions with its sources that says otherwise.
