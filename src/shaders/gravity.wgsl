// Gravity (decision 078): the pulls of a few sources, added up at a point. A shader that has
// `params.sourceCount` and `params.sources` in its Params gets this text after its own. Each
// source is two sets of four numbers: the vector, or the point and its strength; then the kind,
// the range, the falloff and the radius (src/gravity.ts writes them).

const GRAVITY_POINT = 1.0; // a pull toward a point; 0 is a vector, the same everywhere
const FALLS_LINEAR = 1.0; // less in a straight line, down to nothing at the range
const FALLS_SQUARE = 2.0; // with the square of the distance, from the radius on

/** How things are pulled at a point, in m/s²: every source added up. */
fn gravityAt(point: vec3f) -> vec3f {
  var sum = vec3f();
  for (var k = 0u; k < params.sourceCount; k++) {
    let first = params.sources[2 * k];
    let second = params.sources[2 * k + 1];
    if (second.x != GRAVITY_POINT) {
      sum += first.xyz;
      continue;
    }
    let toward = first.xyz - point;
    let far = length(toward);
    // at the point itself there is no way to fall; beyond the range, no pull
    if (far < 0.0001 || far > second.y) {
      continue;
    }
    var strength = first.w;
    if (second.z == FALLS_LINEAR) {
      strength *= 1 - far / second.y;
    } else if (second.z == FALLS_SQUARE) {
      let reach = max(far, second.w);
      strength *= (second.w * second.w) / (reach * reach);
    }
    sum += toward / far * strength;
  }
  return sum;
}
