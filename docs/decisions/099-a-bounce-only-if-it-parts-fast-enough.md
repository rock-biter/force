# 099 · A bounce only if it parts fast enough

*Accepted · December 14, 2026 · The user, on Claude's proposal after a heap of crates that never came to rest on the GPU ([chapter 136](../logbook/136-a-heap-that-would-not-rest.md)). Changes the threshold of [095](./095-bodies-bounce-in-a-pass-on-speeds.md)*

**Decision:** we will let a contact bounce only if the speed it would part with, the restitution times the speed of meeting, is more than twice the speed gravity adds in a substep; and only if its two points were meeting at a quarter of that at least when the substep began, before what gravity adds over the gap between them.

## Why

Decision 095 set the threshold on the speed of meeting. On the GPU a heap of 4096 crates then never came to rest, even with a restitution of 0.000001: after 25 s, 2183 crates still moved faster than 2.7 cm/s, against 11 with no bounce. Inside a heap contacts meet faster than 0.11 m/s all the time. Each one fired: its body went back to the speed it had before, and the contact forgot the force it remembered, which in a heap is the weight of all that lies on it. The bounce it got for that was nothing. With the threshold on the speed of parting, a bounce that would leave slower than the threshold is not given at all: the same heap rests with 0.5 as with none, 3 to 21 crates still moving, and a step costs the same, 13 ms.

The second rule is there for the cost. Two bodies both slower than a quarter of the threshold have then no contact that bounces, and the pass does not read their contacts: in a heap at rest, almost every pair.

## Not chosen

- **The threshold on the speed of meeting,** as decision 095 and as Müller and others: the heap that never rests.
- **A fixed threshold,** 1 m/s as Box2D and Jolt: it would have hidden the fault, not cured it, and the user wants thresholds tied to the step.
- **Keeping the force of a contact that bounces:** a ball then comes back 61% too high ([chapter 135](../logbook/135-a-bounce-worked-out-from-before-the-hit.md)).

## Consequences

- With a restitution near 0 nothing bounces and nothing changes: no step between none and a little.
- The less a world bounces, the sooner things stop bouncing: with 0.5 a ball's last bounce is from 2.4 mm, with 0.2 from 1.5 cm.
- What was measured for decision 095 holds: a ball, a box dropped flat, towers and two balls give the same numbers.

## Still open

With 0.8 the heap of 4096 was still moving after 25 s in two runs of four, and after 60 s in one of two.

## Revisit if

A heap with a high restitution has to rest sooner: then a contact that carries weight may need to keep a part of its force.
