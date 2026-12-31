// The hall of the garage: a bright room with soft light bands and a shiny floor. The chosen car stands in it.
// It also takes the small pictures of the cars. It has its own scene and its own way to the screen.
import * as THREE from './vendor/three.min.js';

export function createHall(renderer) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.3, 80), stand = new THREE.Group(), room = new THREE.Group();
  scene.background = new THREE.Color('#c4ccd6'); scene.add(stand, room);
  // The light in the room, used for reflections: a pale box with long bright bands in the ceiling
  const box = new THREE.Scene(), glow = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide });
  box.add(new THREE.Mesh(new THREE.BoxGeometry(24, 9, 24), glow('#8996a8', 0.42)));
  for (const x of [-6, -2, 2, 6]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 19), glow("#ffffff", 5)); m.rotation.x = Math.PI / 2; m.position.set(x, 4.3, 0); box.add(m); }
  for (const x of [-11.8, 11.8]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(20, 0.8), glow('#dfe9ff', 4)); m.rotation.y = Math.PI / 2; m.position.set(x, 1.2, 0); box.add(m); }
  const under = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), glow('#59616d', 0.5)); under.rotation.x = Math.PI / 2; under.position.y = -1.5; box.add(under);
  const maker = new THREE.PMREMGenerator(renderer), env = maker.fromScene(box, 0.02).texture; maker.dispose();
  const sun = new THREE.DirectionalLight('#ffffff', 1.4); sun.position.set(3, 8, 4); scene.add(sun, new THREE.HemisphereLight('#ffffff', '#98a2b0', 1.1));

  // Walls and bands as one picture painted in a shader, so there are no seams
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(17, 17, 9, 48, 1, true), new THREE.ShaderMaterial({ side: THREE.BackSide,
    vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `varying vec3 vAt; void main() { float y = vAt.y + 4.5, a = atan( vAt.x, vAt.z );
      vec3 c = mix( vec3( 0.40, 0.46, 0.55 ), vec3( 0.80, 0.85, 0.92 ), smoothstep( 0.0, 5.5, y ) );
      float s = y - 3.1 - 0.75 * sin( a * 2.0 + 0.6 ); c += vec3( 1.0, 1.05, 1.15 ) * ( smoothstep( 0.09, 0.05, abs( s ) ) + 0.35 * exp( - abs( s ) * 3.0 ) );
      float t = y - 5.0 - 0.6 * sin( a * 2.0 + 1.3 ); c += vec3( 0.8, 0.86, 1.0 ) * ( smoothstep( 0.05, 0.02, abs( t ) ) + 0.2 * exp( - abs( t ) * 4.0 ) );
      gl_FragColor = vec4( c, 1.0 ); }` }));
  wall.position.y = 4.5; room.add(wall);
  const roof = new THREE.Mesh(new THREE.CircleGeometry(17, 48), new THREE.MeshBasicMaterial({ color: '#e6ecf4' })); roof.rotation.x = Math.PI / 2; roof.position.y = 8.9; room.add(roof);
  // The floor lets the mirrored car shine through and darkens under the real one
  const floor = new THREE.Mesh(new THREE.CircleGeometry(17, 64), new THREE.ShaderMaterial({ transparent: true, depthWrite: true,
    vertexShader: 'varying vec3 vAt; varying vec3 vWay; void main() { vAt = ( modelMatrix * vec4( position, 1.0 ) ).xyz; vWay = cameraPosition - vAt; gl_Position = projectionMatrix * viewMatrix * vec4( vAt, 1.0 ); }',
    uniforms: { size: { value: new THREE.Vector2(0.95, 2.3) }, turn: { value: 0 } },
    fragmentShader: `varying vec3 vAt; varying vec3 vWay; uniform vec2 size; uniform float turn; void main() {
      float c = cos( turn ), s = sin( turn ); vec2 p = abs( vec2( vAt.x * c - vAt.z * s, vAt.x * s + vAt.z * c ) );
      float dark = 1.0 - 0.72 * exp( - length( max( p - size * 0.86, 0.0 ) ) * 4.2 ), up = normalize( vWay ).y, r = length( vAt.xz );
      vec2 g = abs( fract( vAt.xz / 3.0 ) - 0.5 ) * 3.0; float joint = smoothstep( 1.485, 1.497, max( g.x, g.y ) );
      vec3 base = mix( vec3( 0.36, 0.41, 0.49 ), vec3( 0.55, 0.61, 0.70 ), smoothstep( 2.0, 15.0, r ) ) * ( 1.0 - 0.18 * joint );
      gl_FragColor = vec4( base * dark, mix( 0.62, 0.9, smoothstep( 0.05, 0.6, up ) ) ); }` }));
  floor.rotation.x = -Math.PI / 2; room.add(floor);

  // From the drawn light to the screen
  const target = new THREE.WebGLRenderTarget(2, 2, { samples: 4, type: THREE.HalfFloatType });
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, uniforms: { map: { value: target.texture } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: `uniform sampler2D map; varying vec2 vUv; void main() { vec3 c = texture2D( map, vUv ).rgb * 0.95; c = clamp( ( c * ( 2.51 * c + 0.03 ) ) / ( c * ( 2.43 * c + 0.59 ) + 0.14 ), 0.0, 1.0 );
      c = pow( c, vec3( 1.0 / 2.2 ) ); c *= 1.0 - 0.16 * smoothstep( 0.4, 0.95, length( vUv - 0.5 ) ); gl_FragColor = vec4( c, 1.0 ); }` })), paper = new THREE.Scene(); paper.add(sheet);
  const size = new THREE.Vector2(); let angle = 3.75, spin = 0, inside = null, before = null, zoom = 1;
  const wears = (o, f) => o.traverse((m) => { if (m.isMesh) for (const x of [m.material].flat()) if (x.envMap !== undefined && x.envMap !== null) f(x); });
  function show(w, h, screen) {
    if (target.width !== w || target.height !== h) target.setSize(w, h);
    const clear = renderer.autoClear; renderer.autoClear = false;
    stand.rotation.y = angle; floor.material.uniforms.turn.value = angle; camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setRenderTarget(target); renderer.setClearColor('#c4ccd6', 1); renderer.clear();
    const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    stand.scale.y = -1; floor.visible = false; scene.background.set('#aab4c1'); renderer.render(scene, camera); // the reflection first
    stand.scale.y = 1; floor.visible = true; renderer.clearDepth(); const back = scene.background; scene.background = null; wall.visible = true; renderer.render(scene, camera); scene.background = back;
    renderer.shadowMap.autoUpdate = auto; renderer.autoClear = true;
    renderer.setRenderTarget(screen); renderer.render(paper, flat); renderer.autoClear = clear;
  }
  return {
    scene, camera, stand, env,
    get open() { return !!inside; },
    // Takes the car out of the world and brings it back
    enter(model, spec, drop = 0) {
      if (inside) this.leave();
      inside = model; before = { parent: model.parent, envs: new Map(), y: model.position.y, seen: model.visible };
      wears(model, (m) => { before.envs.set(m, m.envMap); m.envMap = env; }); stand.add(model); model.position.y = drop; model.visible = true;
      floor.material.uniforms.size.value.set(0.95, spec.length / 2);
    },
    lift(y) { if (inside) inside.position.y = y; },
    leave() { if (!inside) return; for (const [m, e] of before.envs) m.envMap = e; inside.position.y = before.y; inside.visible = before.seen; if (before.parent) before.parent.add(inside); else inside.removeFromParent(); inside = null; },
    turn(d) { angle += d; spin = d * 40; },
    draw(dt, spec, still) {
      spin *= Math.exp(-4 * dt); angle += (spin + (still ? 0 : 0.05)) * dt; if (Math.abs(spin) < 0.001) spin = 0;
      const wide = innerWidth / innerHeight; zoom = wide < 1 ? 2.1 : wide < 1.5 ? 1.2 : 1; const r = (7.7 + (spec.length - 4.6) * 1.5 + Math.max(0, spec.tall - 1.9) * 7) * zoom, up = 1.45 + (spec.tall - 1.3) * 0.5;
      camera.fov = 30; const aside = wide < 1 ? 0 : -0.35; camera.position.set(aside, up, r); camera.lookAt(aside, wide < 1 ? 1.1 : 0.62 + (spec.tall - 1.3) * 0.35, 0);
      renderer.getDrawingBufferSize(size); show(size.x, size.y, null);
    },
    // A picture of the car for the tiles, as an ordinary canvas
    snapshot(spec, canvas, { turn = 3.75, near = 1 } = {}) {
      const old = angle, w = canvas.width, h = canvas.height, r = (10.5 + (spec.length - 4.6) * 1.5 + Math.max(0, spec.tall - 1.9) * 7) / near; angle = turn;
      camera.fov = 30; camera.position.set(0, 1.5, r); camera.lookAt(0, 0.62 + (spec.tall - 1.3) * 0.4, 0);
      const out = new THREE.WebGLRenderTarget(w, h); show(w, h, out);
      const px = new Uint8Array(w * h * 4); renderer.readRenderTargetPixels(out, 0, 0, w, h, px); out.dispose(); angle = old; renderer.setRenderTarget(null);
      const pic = new ImageData(w, h); for (let y = 0; y < h; y++) pic.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      canvas.getContext('2d').putImageData(pic, 0, 0);
    },
  };
}
