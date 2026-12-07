# 128 · The Code Behind Each Demo

*December 7, 2026 · 3 min read*

**In short:** Every demo with a code file of its own now has a button at the bottom right that shows that code, colored, on black. The panel of settings scrolls when it is taller than the window, and ends above the button. Along the way: a faster ball under the pointer, and a decision for after the release, soft bodies made of the particles and springs one chooses.

## The story

**Why a button.** The demos are written as someone who installs `force-gpu` would write them, a `main.ts` next to each page ([decision 077](../decisions/077-demos-as-a-user-would-write-them.md)). What is not physics, as the three.js scene or the ball under the pointer, is shared in `examples/kit`. That code is the best documentation the engine has today, but to read it one had to go to GitHub and find the folder. The user asked for it on the page itself, before the next version goes on npm.

**What it does.** A small file of the kit, `view-code.ts`, loaded by every demo page, adds a button, `</> code`. Pressed, it opens a window over the demo. The window shows the page's `main.ts` colored as in an editor, with a link to the same file on GitHub and a button that copies it. It is an HTML `<dialog>`: Esc closes it, and while it is open the demo under it hears no pointer. A click on the darkened page around it closes it too.

**Nothing to pay until it is pressed.** The colors come from *Shiki*, a library that colors code as VS Code does, with VS Code's own grammars and themes. It reads the grammar of TypeScript and paints each word as a theme says, here `vitesse-black`, on pure black. Shiki and the grammar weigh about 83 KB compressed, and a demo's code a few more. None of it is loaded with the page. Vite, which builds the site, can turn each demo's `main.ts` into a separate file of text, fetched only when asked (`import.meta.glob` with `?raw`). The page itself carries 1.7 KB more: the button, and where each code is.

**Pages that wait.** Ten demos still run on `heap-lab`, the old page shared by the demos of cloths and nets, and have no `main.ts` of their own. Their pages load the same file, which finds no code and adds no button. When one of them moves to the package, its button appears by itself. The comparison of methods, `compare`, has its own `main.ts` and its button, though it runs in plain JavaScript.

**The panel.** The panel of settings at the top right comes from a library, tweakpane, and grows with its folders: on the page of the curtains it is 1074 pixels tall, more than many screens. Now it scrolls, and stops 56 pixels above the bottom of the window, where the button is. We checked it in Chrome with no window, driven by a script, at 1200 × 800, 1200 × 420 and 1200 × 300 pixels, and at the size of a phone, 390 × 844: the panel never covers the button.

**Two snags.** The project installs its packages with pnpm, which keeps them in `node_modules` as links; npm, asked to install Shiki, stopped on those links. With pnpm it went in. The commands of the project, `npm run …`, work the same with either. And the types of Shiki use `Symbol.dispose`, newer than the JavaScript our type check is set for. One line in `tsconfig.json` adds its description, `ESNext.Disposable`, to the `lib` option.

**A faster ball.** The ball that follows the pointer, in the demos on the package, lagged behind it. At every step, a 60th of a second, it covers a part of the way to the pointer, up to a top speed. The kit had taken both from the old page of the crates: a fifth of the way, at most 8 m/s. The pages of `heap-lab` also went a fifth of the way, but up to 30 m/s. Now every demo on the package moves it as the demo "gravity toward a point" already did, which the user found right: half of the way at each step, up to 30 m/s.

**A decision for later.** The user asked whether a rope can hang from a cloth, as the fringes of a carpet. Not yet: each rope and cloth has its own springs, and no spring joins two. The user had done it by hand in *floating-cloth*, a project of their own built on FORCE and shown on the site. Each fringe is a rope whose first particle is tied by a spring to a particle of the border. A second spring, from the particle of the row inside to that same first particle, keeps it from folding back onto the carpet. There, fringes and carpet are one *body*. The engine gives each particle the number of the rope or cloth it belongs to. Two particles that went through each other are pushed back to the side they came from, but not inside one body ([decision 088](../decisions/088-ropes-and-cloths-choose-the-shaders-for-sizes.md)). So a fringe that went through the carpet can come back.

[Decision 089](../decisions/089-a-soft-body-of-ones-own-and-ties.md), accepted, gives the engine two things:
- a `SoftBody`, made of the particles and springs one gives it;
- `world.tie`, a spring between two particles of two things.

Whether two things tied together become one body is still open, to try on a carpet that falls on its fringes. It will be a chapter of its own, after the release: first, every demo on the package.

## What we take away

- The code of a demo, on its page, is documentation that cannot fall out of date.
- What only a click needs is loaded on the click.
- A ball that lags behind the pointer makes a demo feel slow, whatever the engine does.

## Next step

The curtains over a heap on the package: the first of the ten demos left on `heap-lab`.
