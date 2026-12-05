# 068 · A gentler level strength for heaps

*Accepted · December 5, 2026 · The user, who chose it by eye on the live pages ([chapter 104](../logbook/104-a-wall-and-a-ball.md))*

**Decision:** we will start the pages with a heap of loose particles at a level strength c of 0.5, set by each page; the default of [decision 028](./028-level-strength.md), 1.5, stays for every page that does not say.

## Why

The levels make the lower of two touching particles count as heavier, e^(c × difference of levels) times, so that a pile holds what is on it ([chapter 029](../logbook/029-heavy-on-light.md)). The user had reported that tall piles of particles are not stable and jump a lot, and then, moving c in the panel, saw them steadier at 0.5 than at 1.5. It is a choice by eye: no run has measured it yet.

## Not chosen

- **Changing the default to 0.5:** ropes, cloths and nets start at 1.5 too, and nobody has looked at them with 0.5.
- **Keeping 1.5 on the heaps:** what the user sees on the pages is the first test we have (fidelity first, numbers later).

## Consequences

- Five pages say `data-levels="0.5"`: the heap, the tilted box, the mixed sizes, the heaps with crates and with crates and balls. The panel still moves c.
- Two values of c live side by side, and a new page with a heap must remember to say its own.
- A weaker c holds less weight: what made 015 and 028 choose a stronger one (a heavy thing on a light pile) is to look at again on these pages.

## Still open

A measure of it: how much a tall pile moves at rest with 0.5 and with 1.5, and whether it still holds a heavy body. Whether cloths and ropes want the same.

## Revisit if

The measure disagrees with the eye, or a heavy body sinks into a heap that held it at 1.5.
