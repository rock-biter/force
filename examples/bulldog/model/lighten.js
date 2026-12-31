// The model of the bulldog, step 2, in Blender through Baku: fewer triangles where the skin is smooth,
// and no bottom. Not a module of the page: `ba script` runs it, and `ba`, `D`, `C`, `bulk`, `fs` and
// `params` are its own.

await ba.session.reset({ width: 640, height: 640, fps: 24 })
const bytes = (n, T) => {
  const b = fs.read_bytes(n)
  return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))
}
const got = bytes('work/skin.points', Float32Array),
  face_vertices = bytes('work/skin.quads', Int32Array)
const positions = new Float32Array(got.length)
for (let i = 0; i < got.length; i += 3) positions.set([got[i], -got[i + 2], got[i + 1]], i) // y up to z up
const made = D.objects.new('Skin', D.meshes.new('Skin'))
C.scene.collection.objects.link(made)
await bulk.mesh_upload({
  object: 'Skin',
  positions,
  face_vertices,
  face_sizes: new Int32Array(face_vertices.length / 4).fill(4),
})
const ob = D.objects.get('Skin')
C.view_layer.objects.active = ob
for (const o of D.objects) o.select_set(o.name === 'Skin')
const mod = ob.modifiers.new('less', 'DECIMATE')
mod.ratio = params.tris / (ob.data.polygons.length * 2)
bpy.ops.object.modifier_apply({ modifier: 'less' })
const me = ob.data
// what is cut flat below goes away: it is not seen
bpy.ops.object.mode_set({ mode: 'EDIT' })
bpy.ops.mesh.select_all({ action: 'DESELECT' })
bpy.ops.object.mode_set({ mode: 'OBJECT' })
let gone = 0
for (const p of me.polygons)
  if (p.center.z < params.floor + 0.006 && p.normal.z < -0.7) {
    p.select = true
    gone++
  }
bpy.ops.object.mode_set({ mode: 'EDIT' })
bpy.ops.mesh.delete({ type: 'FACE' })
bpy.ops.object.mode_set({ mode: 'OBJECT' })
ob.modifiers.new('tri', 'TRIANGULATE')
bpy.ops.object.modifier_apply({ modifier: 'tri' })
const m = ob.data
const pos = new Float32Array(m.vertices.length * 3)
m.vertices.foreach_get('co', pos)
const vi = new Int32Array(m.loops.length)
m.loops.foreach_get('vertex_index', vi)
fs.write_bytes('work/light.points', pos)
fs.write_bytes('work/light.triangles', vi)
console.log(
  `${m.vertices.length} points, ${m.polygons.length} triangles, ${gone} faces taken off below`,
)
