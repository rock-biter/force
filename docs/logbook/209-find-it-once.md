# 209 · Find It Once

*January 2, 2027 · 3 min read*

**In short:** The mannequin of the last chapter took almost five seconds to open. We made its files seven times smaller, and it took as long as before: the time went elsewhere. Now, on the same Mac, it opens in about one.

## The story

**What we wanted.** The [mannequin with soft parts](./208-drawn-with-the-weight-in-it.md) had grown: it now comes in three sizes, each with a model of its own. The user asked for files as small as they could be, and then asked a good question: besides the download, what does the loading time depend on?

**Smaller files.** One size was 1,445 KB: the model, and a grid of numbers that says how far each place is from the hard part of the chest, which tells the page what flesh to hold. Three things made it 193 KB:

- **Fewer digits.** A position was three numbers of 32 bits. With 16 bits each, the skin moves by 0.025 mm at most, which nobody sees. This is called *quantization*.
- **Half a body.** The model is the same in a mirror, so the file has the positions of one half, and the page makes the other.
- **A packer that knows meshes.** Points near each other in a mesh have numbers near each other. [Meshopt](https://github.com/zeux/meshoptimizer) stores the small differences between them, and gzip, which knows nothing of meshes, then packs the result further.

The closed surface that the physics uses kept all its digits: after unpacking it is the same, bit by bit. The grid was rounded, by 0.005 mm at most. And the page's code did not grow, 467 KB with gzip where it was 479, since the unpacker took the place of a larger loader.

**And the time?** The same. This is where they go in one try, 4.6 seconds on our Mac M1, with the files read from the same computer, so with almost no download in them:

| what | seconds |
| --- | --- |
| the page and the GPU start | 0.1 |
| the model is read and unpacked | 0.2 |
| **the shape with no weight is looked for** (see below) | **3.9** |
| the engine gets ready | 0.1 |
| the flesh settles, and the skin that is drawn is tied to it | 0.3 |

The third line is the search of the last chapter. A model is drawn with gravity already in it, so the page looks for the shape that, once it hangs, becomes the drawn one: it lets the flesh hang for 2.5 simulated seconds, corrects, and does it again, up to ten times.

**The same answer, each time.** For one model and one stiffness, every visitor's GPU was looking for the same shape, but for the small differences between one GPU and another. So now a script of ours looks for it once, and we keep the answer: how far each point is from where it is drawn, rounded to a hundredth of a millimeter. It is 11 to 21 KB a size. The search needs the engine, and the engine needs WebGPU, so the script opens a Chrome with no window and lets it work there.

| | before | now |
| --- | --- | --- |
| the page opens, in several tries | 4.5 to 5.2 s | 0.7 to 1.0 s |
| files of the first size, now with the answer | 1,445 KB | 208 KB |

Who moves the stiffness slider still waits for a search, since that answer is not in a file.

**A mistake on the way.** To check that the scripts make the same files again, we ran only the last one for each size. Two files of three came out different. The compression was not at fault: an earlier script prepares the body of each size, and without it all three were made from the body of the largest. Comparing the files showed it at once.

**Later the same day** we went back to two things left open. The search had stopped on a round worse than one before it: for the largest size, 7.4 mm off where it had been at 3.8. Now it keeps its best round. And Meshopt advises putting the triangles and the points in a better order before packing, neighbours close to each other: the first size, answer included, went from 208 to 180 KB, with the same triangles.

## What we take away

- Measure where the time goes before making something faster. The smaller files help who has a slow connection; they did nothing for the wait on our Mac.
- If a slow computation gives everybody the same answer, do it once and send the answer.
- Know who reads a number before taking digits from it: an eye forgives 0.025 mm, and the surface that the physics uses we left as it was.
- A file that a script makes can be checked: make it again, and compare.

## Open questions

- With much damping the two soft parts sometimes go into each other and stay caught, as the user saw. The page is back to a damping of 0.5, but the slider goes higher. We shook the mannequin 36 times, at three dampings, and it did not happen to us.
- We measured on one Mac, with no network in between. On a phone we measured nothing.

## Sources

- [meshoptimizer](https://github.com/zeux/meshoptimizer), and [its guide for JavaScript](https://github.com/zeux/meshoptimizer/blob/master/js/README.md), A. Kapoulkine: how the packing is done, and in which order. Read in part.
- The code: [the packer](../../examples/mannequin/model/pack.mjs), [the unpacker](../../examples/mannequin/load.ts), [the search done once](../../examples/mannequin/model/rest.mjs) and [its answer read](../../examples/mannequin/rest.ts).

## Next step

Demos and projects, to see how far the engine goes.
