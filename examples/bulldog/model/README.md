# The bulldog

A model made for this demo, and for it alone: no scan, no model of others.

| File | What it does |
| --- | --- |
| `sculpt.ts` | The shape, as a signed distance field: ellipsoids and tubes melted together, as in GLSL raymarching. The lips are flaps, joined to the head above and at the corner of the mouth, with a gap of 18 mm from the jaw. The page reads it too, to know what of a lip is inside the head. |
| `net.mjs`, `mesh.mjs` | The field as a mesh (surface nets). |
| `lighten.js` | In Blender, through Baku: from 146000 triangles to 35000, and no bottom. |
| `flatten.mjs` | Lays the skin flat, so that a check is 5 cm wide everywhere: cuts at the sides of the neck, at the ears and inside the lips, then as rigid as possible (ARAP). |
| `pack.mjs` | Writes `../bulldog.glb`. Each point of the skin has four numbers of its own: how much it goes with a lip, how much with the head, how much light the folds leave, and whether it is the black of the nose. |
| `make.sh` | All of them, in about a minute. |
