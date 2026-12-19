// A world with no mesh: bodies-mesh.wgsl with nothing to find.

fn meshEdges(
  shape: f32,
  hulled: bool,
  position: vec3f,
  axes: mat3x3f,
  half: vec3f,
  reach: f32,
  normals: ptr<function, array<vec3f, GROUNDS>>,
  counts: ptr<function, array<u32, GROUNDS>>,
  lifts: ptr<function, array<f32, GROUNDS>>,
  ofMesh: ptr<function, array<u32, GROUNDS>>,
  setKeys: ptr<function, array<array<u32, POINTS>, GROUNDS>>,
  setA: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
  setB: ptr<function, array<array<vec3f, POINTS>, GROUNDS>>,
) {
}
