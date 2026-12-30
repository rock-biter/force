// The shaders of the soft bodies that hold their shape (decision 132), compiled once for a world
// that has one.

import { underOf } from './particle-pipelines.js'
import gravityCode from './shaders/gravity.wgsl?raw'
import meetingCode from './shaders/meeting.wgsl?raw'
import blocksCode from './shaders/particles/book-blocks.wgsl?raw'
import endsCode from './shaders/particles/book-ends.wgsl?raw'
import scanCode from './shaders/particles/book-scan.wgsl?raw'
import applyCode from './shaders/soft/soft-apply.wgsl?raw'
import carryCode from './shaders/soft/soft-carry.wgsl?raw'
import commonCode from './shaders/soft/soft-common.wgsl?raw'
import drawCode from './shaders/soft/soft-draw.wgsl?raw'
import fileCode from './shaders/soft/soft-file.wgsl?raw'
import findCode from './shaders/soft/soft-find.wgsl?raw'
import finishCode from './shaders/soft/soft-finish.wgsl?raw'
import grabCode from './shaders/soft/soft-grab.wgsl?raw'
import grainsFindCode from './shaders/soft/soft-grains-find.wgsl?raw'
import grainsMeetCode from './shaders/soft/soft-grains-meet.wgsl?raw'
import materialCode from './shaders/soft/soft-material.wgsl?raw'
import meetCode from './shaders/soft/soft-meet.wgsl?raw'
import nearCode from './shaders/soft/soft-near.wgsl?raw'
import placeCode from './shaders/soft/soft-place.wgsl?raw'
import predictCode from './shaders/soft/soft-predict.wgsl?raw'
import probesCode from './shaders/soft/soft-probes.wgsl?raw'
import turnCode from './shaders/soft/soft-turn.wgsl?raw'
import wholeCode from './shaders/soft/soft-whole.wgsl?raw'

export interface SoftPipelinesOptions {
  /** A ground with hills, a mesh that does not move: the points of the bodies meet them. */
  hills: boolean
  mesh: boolean
  /** Convex hulls and bodies of several parts among the rigid ones. */
  hulls: boolean
  compounds: boolean
  /** How many planes there are: the floor and the walls. */
  walls: number
  /** Whether a rigid body holds a part of a soft one. */
  carries: boolean
}

export async function makeSoftPipelines(device: GPUDevice, options: SoftPipelinesOptions) {
  const { hills, mesh, hulls, compounds, walls, carries } = options
  const under = hills || mesh
  /** Contacts a point keeps with what does not move: three walls at a corner, or two slopes more. */
  const stills = Math.min(walls + (under ? 2 : 0), 3)
  /** And with those, two soft bodies. */
  const places = 2 + stills
  const make = (code: string, entryPoint = 'main') =>
    device.createComputePipelineAsync({
      label: `force-gpu soft ${entryPoint}`,
      layout: 'auto',
      compute: { module: device.createShaderModule({ code }), entryPoint },
    })
  const own = (code: string, entryPoint?: string) => make(commonCode + code, entryPoint)
  const head =
    `const PLACES = ${places}u;\nconst UNDER = ${under};\n` +
    `const STILLS = ${stills}u;\nconst STILLS_ROOM = ${Math.max(stills, 1)};\n`
  // The passes that find the bodies near a particle, made to find those near a point of a soft
  // body: with a radius of its own, and what is found kept for the small steps.
  const swap = (code: string, from: string, to: string) => {
    if (!code.includes(from)) throw new Error(`meeting.wgsl has no longer: ${from}`)
    return code.replace(from, to)
  }
  const rigid = commonCode.slice(
    commonCode.indexOf('struct Rigid {'),
    commonCode.indexOf('const RIGIDS'),
  )
  const meeting = [
    ['const SOFT = false;', 'const SOFT = true;'],
    // next to the material, as MATERIALS × (the number of the body + 1)
    ['  return 0xffffffffu;\n', '  return u32(properties[i].w) / MATERIALS - 1u;\n'],
    ['  return grains.radius;\n', '  return properties[i].x;\n'],
    ['  return 0.0;\n', '  return properties[i].z;\n'],
    ['const HULLS = false;', `const HULLS = ${hulls};`],
    ['const COMPOUNDS = false;', `const COMPOUNDS = ${compounds};`],
    [
      '@group(0) @binding(6) var<storage, read> normals: array<vec4f>;',
      `var<private> normals: array<vec4f, 2>; // of a cloth: there is none
${rigid}
@group(0) @binding(9) var<storage, read_write> rigids: array<Rigid>;
const RIGIDS = 2u;
const NOBODY = 0xffffffffu;
var<private> kept: u32;`,
    ],
    [
      'gap: f32, arm: vec3f, light: f32, carried: vec3f, friction: f32, most: f32) {\n}',
      `gap: f32, arm: vec3f, light: f32, carried: vec3f, friction: f32, most: f32) {
  if (kept < RIGIDS) {
    rigids[i * RIGIDS + kept] =
      Rigid(normal, gap, arm, light, carried, j, vec3f(0.0), friction, most, 0.0, 0.0, 0.0);
    kept++;
  }
}`,
    ],
    [
      'fn forgetNear(i: u32) {\n}',
      `fn forgetNear(i: u32) {
  kept = 0u;
  for (var k = 0u; k < RIGIDS; k++) {
    rigids[i * RIGIDS + k].body = NOBODY;
  }
}`,
    ],
  ].reduce((code, [from, to]) => swap(code, from, to), meetingCode)
  const moments = meetingCode.slice(
    meetingCode.indexOf('/** How hard a capsule is to turn'),
    meetingCode.indexOf("/**\n * The point of a ball's or a capsule's core nearest"),
  )
  const probes =
    commonCode +
    `const HULLS = ${hulls};\nconst COMPOUNDS = ${compounds};\n` +
    nearCode +
    probesCode +
    moments
  const place = commonCode + head + placeCode
  const carry = `${commonCode}const HULLS = ${hulls};\nconst COMPOUNDS = ${compounds};\n${carryCode}${moments}`
  const whole = commonCode + turnCode + wholeCode
  const pipelines = {
    predict: own(gravityCode + predictCode),
    ahead: own(gravityCode + predictCode, 'ahead'),
    grab: own(grabCode),
    material: own(materialCode),
    wholes: make(whole, 'find'),
    pull: make(whole, 'pull'),
    count: own(fileCode, 'count'),
    blocks: make(blocksCode),
    scan: make(scanCode),
    ends: make(endsCode),
    fill: own(fileCode, 'fill'),
    find: own(head + underOf({ hills, mesh }) + nearCode + findCode),
    meet: own(head + meetCode),
    apply: own(applyCode),
    clear: own(applyCode, 'clear'),
    finish: own(gravityCode + finishCode),
    late: own(gravityCode + finishCode, 'late'),
    last: own(gravityCode + finishCode, 'last'),
    draw: own(drawCode),
    grainsFind: own(nearCode + grainsFindCode),
    grainsMeet: own(grainsMeetCode),
    place: make(place, 'place'),
    tally: make(place, 'tally'),
    shove: make(place, 'shove'),
    touch: make(meeting, 'count'),
    probesFind: make(probes, 'find'),
    probesWeigh: make(probes, 'weigh'),
    probesPush: make(probes, 'push'),
    probesShove: make(probes, 'shove'),
    near: make(meeting),
    // only in a world where a rigid body holds a part of a soft one (decision 135)
    ...(carries && {
      carryLeap: make(carry, 'leap'),
      carryBegin: make(carry, 'begin'),
      carryPlace: make(carry, 'place'),
      carryGather: make(carry, 'gather'),
      carryGive: make(carry, 'give'),
      carryFollow: make(carry, 'follow'),
    }),
  }
  // all compiled at once: the names, then what each came to
  const made = await Promise.all(Object.values(pipelines))
  const kit = Object.fromEntries(Object.keys(pipelines).map((name, k) => [name, made[k]])) as {
    [name in keyof typeof pipelines]: GPUComputePipeline
  }
  return {
    ...kit,
    places,
    hills,
    mesh,
  }
}
export type SoftPipelines = Awaited<ReturnType<typeof makeSoftPipelines>>
