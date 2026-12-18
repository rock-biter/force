---
title: Skills for AI agents
group: For agents
order: 1
---

An AI coding agent, such as Claude Code, Codex or Cursor, writes code with a library from what it
knows of it. FORCE is young and changes often, so what an agent learned elsewhere is likely wrong
or missing. A *skill* is a short file of instructions that the agent reads when the task calls for
it: what the library is, the shape of every program, the rules that break a scene when missed, and
where to look for the rest.

FORCE has one: [`skills/force-gpu/SKILL.md`](../../skills/force-gpu/SKILL.md), in the repository.
The npm package carries it too, from 0.2.1.

## What the skill says

- The shape of every program: a device, a world, things added, `await world.init()`,
  `world.update(seconds)` at every frame.
- The rules that most often break a scene: one device for the world and the renderer; fill, then
  start; what can enter after the start; the radius that belongs to a world; units and the layout
  of the data; hulls and compounds given before the start; held particles that stay where they
  start.
- A section for each kind of thing: rigid bodies and their shapes, walls and the ground with
  hills, particles, ropes, cloths and soft bodies, materials and gravity.
- How to draw from the GPU buffers with three.js, and the layout of a rigid body in its buffer.
- What to change when a scene looks wrong.
- The API at a glance, and where the full manual is.

## Give it to your agent

**Claude Code** reads skills from `.claude/skills/` in your project, or from `~/.claude/skills/` for
all of them. Take the file from the repository:

```sh
mkdir -p .claude/skills/force-gpu
curl -o .claude/skills/force-gpu/SKILL.md https://raw.githubusercontent.com/rock-biter/force/main/skills/force-gpu/SKILL.md
```

or, with version 0.2.1 or later of the package, from the package itself:

```sh
mkdir -p .claude/skills
cp -r node_modules/force-gpu/skills/force-gpu .claude/skills/
```

The agent then uses it by itself whenever a task involves FORCE, and you can call it by name,
`/force-gpu`.

**Other agents** that read skills in the same format take the same folder: see where yours looks
for them. One that reads an `AGENTS.md` file can be pointed to it with a line such as:

```md
For code that uses force-gpu, follow .claude/skills/force-gpu/SKILL.md.
```

## The manual, for agents

This manual is written in markdown, and an agent can read it as it is:

- [llms.txt](https://rock-biter.github.io/force/llms.txt): every page of the manual by group, each
  with the address of its markdown, as [llmstxt.org](https://llmstxt.org) proposes.
- [llms-full.txt](https://rock-biter.github.io/force/llms-full.txt): every page in one file, for an
  agent that wants the whole manual at once.

Both are written again from the pages at every update of the website, so they never fall behind.

## The code of the demos

Every demo of the website is written with the package as a user would, one file each, and has a
button at the bottom right that shows it. For an agent, those files are worked examples:
[`examples/<demo>/main.ts`](https://github.com/rock-biter/force/tree/main/examples) on GitHub.
