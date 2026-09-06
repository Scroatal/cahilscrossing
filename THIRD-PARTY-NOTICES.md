# Third-party notices

## Water simulation: jeantimex/threejs-water

Source: <https://github.com/jeantimex/threejs-water> (main, consulted 2026-09-05).

`src/water.js` adapts the GPU ping-pong height/velocity render-target approach in
`src/Water.ts`, the four-neighbour discrete Laplacian update from
`src/shaders/WaveSimulation.frag`, and the cosine-shaped disturbance from
`src/shaders/WaterRipple.frag`. Surface-normal derivatives follow the same
heightfield principle as `src/shaders/WaterNormal.frag` and are evaluated directly
in the river surface shader.

The local adaptation uses a rectangular river domain, bounded fixed simulation
steps, half-float targets, absorbing boundaries, and fish/crocodile disturbances.
It does **not** port the source project's pool geometry, pool raytracing,
underwater refraction, caustics, object-volume displacement, or buoyancy system.
Visible river reflections use the Three.js Water addon, combined with locally
generated current normals, muddy colour, shallow causeway foam, and the adapted
interactive ripple simulation. This is a real-time heightfield approximation,
not a full fluid dynamics simulation.

### MIT License

Original work Copyright (c) 2011 Evan Wallace

Modified work Copyright (c) 2026 Yong Su

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Three.js

The renderer, math, geometry, sky and planar Water addon are provided by Three.js
under the MIT licence. Copyright (c) 2010-2026 three.js authors. The complete
upstream licence is included in `node_modules/three/LICENSE` when installed.

## Scenery and models

All prototype vegetation, vehicles, animals, fishing equipment, signs and terrain
are generated locally in code. No reference photograph has been redistributed.
The setting is a stylised reconstruction inspired by Cahills Crossing, not a
surveyed or exact reproduction. Victoria Bitter / VB is a real third-party brand;
the prototype has no affiliation or endorsement and uses no supplied brand logo.
