// The model of the bulldog, step 1: the skin as a mesh of about 73000 quads, for Blender. Run by make.sh.

import { mkdirSync, writeFileSync } from 'node:fs'
import { net } from './net.mjs'
import { skin } from './sculpt.ts'

mkdirSync('work', { recursive: true })
const { points, quads } = net(skin, [-0.85, -1.1, -0.75], [0.85, 0.75, 0.8], 0.012)
writeFileSync('work/skin.points', points)
writeFileSync('work/skin.quads', quads)
console.log(`skin: ${points.length / 3} points, ${quads.length / 4} quads`)
