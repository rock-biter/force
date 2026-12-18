# How a page of the manual is written

The manual is the documentation of the package `force-gpu` for whoever uses it. Its pages are the
markdown files of this folder; the website shows them at `/docs/`, with the table of contents on
the left (`examples/docs/`). This file is not a page: it says how to write one.

## The reader

Knows JavaScript and three.js well, maybe GLSL. Is new to physics engines and to WebGPU. Wants to
use the engine, and to understand it enough to set it right.

## A page

- One markdown file, its name the page's address: `a-step.md` is `/docs/#a-step`.
- It starts with a block that says its title, its group in the table of contents and its place in
  the group:

  ```
  ---
  title: A step, from start to end
  group: How the engine works
  order: 2
  ---
  ```

  The groups, in this order: `Start`, `Rendering`, `How the engine works`, `Rigid body shapes`,
  `API`, `For agents`. `Rendering` has one page for what any renderer reads, then a page for each
  library. `Rigid body shapes` has a page for each shape a rigid body can have: how it is given, how heavy and
  how hard to turn it is, how it meets the others, how it is drawn.
- Then the text, with `##` headings: no `#` heading, the title is shown from the block.
- English. Short sentences, plain words. The idea with a concrete example first, the technical name
  after. Every number with its unit: meters, seconds, kilograms.
- Code in fenced blocks marked `ts` or `js`, complete enough to run where it says so; a shader in a
  block marked `wgsl`.
- What the engine does is said only when the code shows it. What is not known yet is said as such.

## Links

- To another page: `[the step](./a-step.md)`; to a heading of it, as GitHub names headings:
  `[substeps](./a-step.md#substeps)`. A heading of the same page: `[below](#substeps)`. The
  website shows them as `#a-step/substeps`.
- To a decision or a chapter of the logbook: `[decision 081](../decisions/081-a-world-is-filled-then-started.md)`.
  The website opens those on GitHub, or on its own logbook page.
- To a demo, shown in the page: a link alone on its line, to the demo's folder, with the title
  `"demo"`. On GitHub it is a plain link; on the website it becomes the demo, started by a click:

  ```
  [A net of ropes](../../examples/rope-net/ "demo")
  ```

- To a small live example, with a few settings to try, the same with the title `"live"`. The live
  examples are in `examples/docs/live/<name>/`:

  ```
  [A rope's give](../../examples/docs/live/rope-give/ "live")
  ```

## Figures

SVG files in `figures/`, shown with `![what it shows](./figures/name.svg)`. Drawn by hand to explain
one idea each, and kept plain:

- `viewBox` 640 wide, any height; no width or height attributes, so they scale.
- A `<title>` first, saying what the figure shows (the linter asks for it), then a background of
  paper `#f2f1ec` as the first thing drawn (a `rect` of the whole viewBox). Lines and text in ink
  `#16161a`, secondary text and guides in grey `#85857f`.
- Particles filled light blue `#4ea3ff`, what the figure is about in red `#d1495b`.
- Text in `font-family="ui-monospace, Menlo, monospace"`, 12 or 13 px, never as paths.
- No scripts, no external files, no fonts to load.
