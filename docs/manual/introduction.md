---
title: Introduction
group: Start
order: 1
---

FORCE is a physics engine for the web that runs on the GPU. A *physics engine* is the part of a
game that makes things fall, bump, slide and stack: you say what is in the scene, and at every
frame it works out where each thing has moved. FORCE does that work on the graphics card, with
WebGPU, so it can move many more things at once than JavaScript could. You give it particles,
rigid bodies, ropes, cloths, walls and a ground; it leaves where they are in GPU memory, where your
renderer draws them from.

[Gravity toward a point: crates, balls and particles](../../examples/gravity-well/ "demo")

## What it simulates

- **Particles**: small spheres that push each other apart, pile up, flow and slide, as sand or
  grain. 100 000 of them take about 14 ms a step on a Mac M1; a million run, at 3 frames a second.
- **Rigid bodies**: things that never bend, that fall, stack, roll and push: boxes, balls,
  capsules, convex hulls (any shape with no dent: a stone, a cone) and bodies of several parts (a
  table, a hammer).
- **Ropes and cloths**: particles joined by springs, a chain and a grid, or any net you lay out.
- **Soft bodies**, from 0.23.0: jellies, rubber balls, toys from a 3D model. Each is a piece of a
  rubber-like material that bends, bulges where it is pressed and comes back to its shape.
- **Walls and the ground**: flat planes that bound a scene, and a ground that can have hills and
  change while the world runs.
- **Gravity**: a direction, or points that pull.

All of them meet each other: a ball rolls on a heap of particles, a cloth falls on a crate. Each
thing can be made of a *material*, which says how much it grips and how much it bounces.

## How it runs

The work happens in *compute shaders*: programs that run on the GPU over thousands of particles at
once, written in WGSL, the shading language of WebGPU. They are to a physics step what a vertex
shader is to drawing: the same small program for every element, all in parallel.

The positions never leave the GPU. A renderer that uses the same GPU device, such as three.js's
`WebGPURenderer`, reads them straight from the engine's buffers, with no copy through JavaScript:
nothing has to travel between the GPU and the page at every frame.

FORCE does not draw anything itself, and needs no renderer in particular.

## Where it stands

Version 0.24.1, in early development: the API will still change without notice. The engine is
built in the open, one step at a time, and every step is told in the
[logbook](https://rock-biter.github.io/force/logbook/). What works today is what these pages describe. Every demo on the
website has a button at the bottom right that shows its code.

## These pages

- **Start**: [getting started](./getting-started.md).
- **Rendering**: [what a renderer reads](./drawing.md), whatever the library, then a page for
  each: [three.js](./render-threejs.md), [WebGPU with no library](./render-webgpu.md),
  [Babylon.js](./render-babylonjs.md), [vgpu](./render-vgpu.md), [TypeGPU](./render-typegpu.md)
  and [PixiJS 3D](./render-pixijs-3d.md).
- **How the engine works**: what happens in [a step](./a-step.md), from the moment you call
  `world.update` to the positions your renderer reads, and how particles, contacts, springs, rigid
  bodies and [joints](./joints.md) are solved. Read them to know which setting to change, and why. The
  last one is a recipe: [a character with soft parts](./soft-characters.md).
- **Rigid body shapes**: a page for each shape a body can have, from the [box](./shape-box.md) to
  [bodies of several parts](./shape-compound.md): how it is given, how it meets the others, how it
  is drawn.
- **API**: every class, option and method, starting from the [World](./api-world.md).
- **For agents**: a [skill](./agents.md) that teaches an AI coding agent to use the engine well.

## Requirements

A browser with WebGPU: see [where it is
available](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status). The page must be served
from HTTPS or from `localhost`: on plain HTTP, browsers give no GPU to a page.
