// Values and shader code for light that every material shares: night, wet ground, rain, headlights, shadow ranges.
// surface.js, car-finish.js and the grass in scenery.js all call addLight, so a change here reaches everything.
import * as THREE from './vendor/three.min.js';

export const light = {
  night: { value: 0 },    // 0 by day, 1 at night. Windows and lamps glow with it.
  wetness: { value: 0 },  // 0 dry, 1 soaked ground
  rainfall: { value: 0 }, // 0 none, 1 heavy rain
  headOn: { value: 0 },   // brightness of the player's headlights, 0 is off
  headAt: { value: new THREE.Vector3() },           // middle between both lamps, world metres
  headDir: { value: new THREE.Vector3(0, 0, -1) },  // where they point, world, length 1
};
export const LIGHT_HEAD = 'uniform float night, wetness, rainfall, headOn; uniform vec3 headAt, headDir;\n';
// Call this last in onBeforeCompile of a lit material.
export function addLight(shader) {
  Object.assign(shader.uniforms, light);
  shader.fragmentShader = LIGHT_HEAD + shader.fragmentShader;
}
