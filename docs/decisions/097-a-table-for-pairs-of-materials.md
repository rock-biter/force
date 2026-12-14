# 097 · A table for pairs of materials

*Accepted · December 14, 2026 · The user, on Claude's proposal after the ways to give a bounce were measured on the CPU ([chapter 135](../logbook/135-a-bounce-worked-out-from-before-the-hit.md)). Settles what [055](./055-a-row-for-each-material.md) left open*

**Decision:** we will keep the friction and the bounce of two things that touch in a small table with a place for every pair of materials, held in the uniform of [decision 055](./055-a-row-for-each-material.md). The CPU fills it with a rule that mixes the numbers of the two materials; who uses the engine can give another rule, or the numbers of one pair.

## Why

Friction is not a number of one material but of a pair. We fitted five rules to 31 measured pairs of 15 real materials ([friction-mixing.mjs](../topics/friction-mixing.mjs)): the best was off by 0.06 on average and the worst by 0.17, on frictions of about 0.5; copper on glass is 0.68 and no rule answered less than 1.0. Box2D and Jolt let a function of the user decide for each pair, and cannon-es keeps a list of pairs. A GPU cannot call a function, but it can read a table that a function filled: one read for a pair, in the place of two rows and a rule worked out for every contact.

## Not chosen

- **A rule in the shader,** reading the rows of the two materials: one rule for all, written in the shader's code, and no pair can be an exception.
- **Rules to pick from, with an order of which wins,** as PhysX and Rapier: the same limits, and more to explain.

## Consequences

- Few materials: the table grows with their number squared. 16 or 32, against the 2048 rows of decision 055.
- Any pair can have its own numbers: ice on steel, rubber on glass.
- A change to a material or to the rule fills the table again on the CPU and writes it: cheap, but not for every frame.
- Three frictions of today, between particles, between bodies, and between a particle and a body, become one table.

## Still open

How many materials, 16 or 32. Whether a row of decision 055, a material and a kind of body together, holds the number of its material in this table. What reading the table costs in the round of pushes: not measured. The words of the API. How many, what the row holds and the words: settled by [100](./100-thirty-two-materials-and-how-they-are-given.md).

## Revisit if

A scene needs more materials than the table has, or the read slows the round of pushes.
