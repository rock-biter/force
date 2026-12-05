// A trial: a cloth that cannot stretch away from where it is held, by long range attachments
// (Kim, Chentanez and Müller, 2012). ?tether=1.05 in the address of a page with a net.
//
// A net held by its 4 corners, loaded with something heavy, stretches without end: its springs
// pass the pull from particle to particle, a little at each round, and never get to the corners.
// A tether goes straight there: each particle of the net may be no farther from each held corner
// than the two were when the net was made, times `slack`. Inside that distance it is free; beyond,
// it is put back on the sphere around the corner. A rule on one side only: it never pushes.
//
// A particle that a tether stopped is taut: it cannot give way any more. It is marked as one that
// never moves for the rest of the substep, a 1 / mass of 0, so that what presses on it, a crate,
// takes the whole push (crates/grains.wgsl). The end of the substep gives it its mass back.
//
// Run once per substep, after the springs and before the rounds of pushes, which then push what
// lies on the net away from where the tethers left it. A particle knows its
// place in the net from its name, and finds a corner by its name in the register, as
// normals.wgsl does.

struct Tethers {
  pitch: f32, // meters between two neighbours of the net, when it was made
  slack: f32, // how much longer than that a tether is: 1.05 is 5% more
}

@group(0) @binding(0) var<uniform> tethers: Tethers;
@group(0) @binding(1) var<storage, read> properties: array<vec4f>; // y: the name, z: the body
@group(0) @binding(2) var<storage, read> rowOf: array<u32>;
@group(0) @binding(3) var<storage, read_write> predicted: array<vec4f>;
@group(0) @binding(4) var<storage, read> nets: array<vec4u>; // first, columns, rows, surface on

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x;
  if (row >= arrayLength(&properties)) {
    return;
  }
  let kind = properties[row];
  let me = predicted[row];
  if (kind.z == 0.0 || me.w == 0.0) {
    return; // a loose particle, or one that is held
  }
  let net = nets[u32(kind.z) - 1];
  let k = u32(kind.y) - net.x;
  let place = vec2f(f32(k % net.y), f32(k / net.y));
  var p = me.xyz;
  var taut = false;
  // Twice round the corners: putting it back on one sphere can take it out of another.
  for (var turn = 0; turn < 2; turn++) {
    for (var c = 0u; c < 4u; c++) {
      let corner = vec2u((c % 2u) * (net.y - 1), (c / 2u) * (net.z - 1));
      let held = predicted[rowOf[net.x + corner.x + corner.y * net.y]];
      if (held.w != 0.0) {
        continue; // this corner is not held
      }
      let most = tethers.pitch * tethers.slack * distance(place, vec2f(corner));
      let away = p - held.xyz;
      let far = length(away);
      if (far > most) {
        p = held.xyz + away * (most / far);
        taut = true;
      }
    }
  }
  if (taut) {
    predicted[row] = vec4f(p, 0.0);
  }
}
