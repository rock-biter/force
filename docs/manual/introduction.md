---
title: Introduction
group: Start
order: 1
---

FORCE is a physics engine for the web that runs on the GPU. You give it things: particles, rigid
boxes, balls and capsules, ropes, cloths, walls. At every frame it moves them on in time, as gravity and
their contacts say, and leaves where they are in GPU memory, where your renderer draws them from.

[Gravity toward a point: crates, balls and particles](../../examples/gravity-well/ "demo")

## What it simulates

- **Particles**: small spheres that push each other apart, pile up, flow and slide. A heap of a
  million of them runs on a laptop.
- **Rigid bodies**: boxes, balls and capsules that never bend, that fall, stack, roll and push.
  Capsules come in the version after 0.2.0.
- **Ropes, cloths and soft bodies**: particles joined by springs. A rope is a chain, a cloth a grid,
  a soft body any shape you give.
- **Walls and the ground**: flat planes that bound a scene.
- **Gravity**: a direction, or points that pull.

All of them meet each other: a ball rolls on a heap of particles, a cloth falls on a crate.

## How it runs

The work happens in *compute shaders*: programs that run on the GPU over thousands of particles at
once, written in WGSL, the shading language of WebGPU. They are to a physics step what a vertex
shader is to drawing: the same small program for every element, all in parallel.

The positions never leave the GPU. A renderer that uses the same GPU device, such as three.js's
`WebGPURenderer`, reads them straight from the engine's buffers, with no copy through JavaScript:
nothing has to travel between the GPU and the page at every frame.

FORCE does not draw anything itself, and needs no renderer in particular.

## Where it stands

Version 0.2.0, in early development: the API will still change without notice. The engine is
built in the open, one step at a time, and every step is told in the
[logbook](https://rock-biter.github.io/force/logbook/). What works today is what these pages describe. Every demo on the
website has a button at the bottom right that shows its code.

## These pages

- **Start**: [getting started](./getting-started.md).
- **Rendering**: [what a renderer reads](./drawing.md), whatever the library, then a page for
  each: [three.js](./render-threejs.md) for now; Babylon.js, WebGPU directly, TypeGPU and PixiJS 3D
  to come.
- **How the engine works**: what happens in [a step](./a-step.md), from the moment you call
  `world.update` to the positions your renderer reads, and how particles, contacts, springs and
  rigid bodies are solved. Read them to know which setting to change, and why.
- **API**: every class, option and method, starting from the [World](./api-world.md).
- **For agents**: a [skill](./agents.md) that teaches an AI coding agent to use the engine well.

## Requirements

A browser with WebGPU: see [where it is
available](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status). The page must be served
from HTTPS or from `localhost`: on plain HTTP, browsers give no GPU to a page.
