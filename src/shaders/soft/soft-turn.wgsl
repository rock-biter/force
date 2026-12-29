// The rotation nearest to a matrix A, given by its columns: shared by the regions and the wholes of
// the soft bodies that hold their shape (decision 132).

fn turnBy(q: vec4f, v: vec3f) -> vec3f {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

// Searched from `base`, the answer of the pass before, in three goes. Each go turns the axes
// toward the columns of A. How far: a step of Newton, which from near lands on the answer almost
// at once, where A lets it; else the step of Müller, Bender, Chentanez and Macklin (2016), which
// covers two thirds of the way at best but is safe whatever A is, also for a region pressed flat
// or turned inside out. With that step alone the answer stayed 4% of a turn behind a body that
// spins, and the pull toward a goal that lags took a body's spin away in a few seconds.
fn nearestTurn(base: vec4f, a0: vec3f, a1: vec3f, a2: vec3f) -> vec4f {
  var q = base;
  for (var go = 0; go < 3; go++) {
    let r0 = turnBy(q, vec3f(1.0, 0.0, 0.0));
    let r1 = turnBy(q, vec3f(0.0, 1.0, 0.0));
    let r2 = turnBy(q, vec3f(0.0, 0.0, 1.0));
    // B = Rᵀ A: what is left of A once the turn so far is taken out; a stretch if the turn is right
    let b0 = vec3f(dot(r0, a0), dot(r1, a0), dot(r2, a0)); // its columns
    let b1 = vec3f(dot(r0, a1), dot(r1, a1), dot(r2, a1));
    let b2 = vec3f(dot(r0, a2), dot(r1, a2), dot(r2, a2));
    let trace = b0.x + b1.y + b2.z;
    // how much it still turns, in the axes of the turn so far
    let twist = vec3f(b1.z - b2.y, b2.x - b0.z, b0.y - b1.x);
    // Newton: twist = H omega, with H = trace × 1 − the symmetric part of B
    let h00 = trace - b0.x;
    let h11 = trace - b1.y;
    let h22 = trace - b2.z;
    let h01 = -0.5 * (b1.x + b0.y);
    let h02 = -0.5 * (b2.x + b0.z);
    let h12 = -0.5 * (b2.y + b1.z);
    let c0 = vec3f(h11 * h22 - h12 * h12, h02 * h12 - h01 * h22, h01 * h12 - h02 * h11);
    let det = h00 * c0.x + h01 * c0.y + h02 * c0.z;
    var omega = twist / (abs(trace) + 1e-9);
    // only where H curves the right way on every side, and well away from flat
    let scale = abs(trace) + 1e-9;
    let sure = h00 > 0.05 * scale && h00 * h11 - h01 * h01 > 0.0025 * scale * scale;
    if (sure && det > 0.000125 * scale * scale * scale) {
      let c1 = vec3f(c0.y, h00 * h22 - h02 * h02, h01 * h02 - h00 * h12);
      let c2 = vec3f(c0.z, c1.z, h00 * h11 - h01 * h01);
      let step = (c0 * twist.x + c1 * twist.y + c2 * twist.z) / det;
      if (dot(step, step) < 0.25) {
        omega = step;
      }
    }
    let angle = length(omega);
    if (angle < 1e-9) {
      break;
    }
    // in the axes of the turn so far: the new turn is the old one, then this
    let half = 0.5 * angle;
    let by = vec4f(omega * (sin(half) / angle), cos(half));
    q = normalize(vec4f(
      q.w * by.xyz + by.w * q.xyz + cross(q.xyz, by.xyz),
      q.w * by.w - dot(q.xyz, by.xyz),
    ));
  }
  return q;
}
