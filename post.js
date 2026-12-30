// The camera side of the picture: haze, glow, sun rays, speed blur and colour grading.
// The scene is drawn in high range colour first, then turned into the final image here.
import * as THREE from './vendor/three.min.js';
import { SKY } from './sky.js';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
export function createPost(renderer, sky, { light = false } = {}) {
  const half = { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter };
  // 32 bits per pixel instead of 64. It has no alpha and no negative colours, and the scene needs neither.
  const main = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, samples: 2, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const down = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(4, 4, half)), up = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(4, 4, half)), rays = new THREE.WebGLRenderTarget(4, 4, half);
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), stage = new THREE.Scene();
  quad.frustumCulled = false; stage.add(quad);
  const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: 'varying vec2 vUv;\n' + fragmentShader, depthTest: false, depthWrite: false });
  const v2 = () => ({ value: new THREE.Vector2() });

  const bright = pass(`uniform sampler2D map, deep; uniform vec2 px;
    void main() { vec3 c = vec3( 0.0 ); for ( int i = 0; i < 4; i ++ ) { vec2 o = vec2( i % 2, i / 2 ) * 2.0 - 1.0; c += min( texture2D( map, vUv + o * px ).rgb, vec3( 12.0 ) ); } c *= 0.25;
      float l = max( c.r, max( c.g, c.b ) ); gl_FragColor = vec4( c * smoothstep( 0.85, 2.4, l ), step( 0.99999, texture2D( deep, vUv ).r ) ); }`, { map: { value: null }, deep: { value: null }, px: v2() });
  const shrink = pass(`uniform sampler2D map; uniform vec2 px; void main() { vec4 c = texture2D( map, vUv ) * 4.0; for ( int i = 0; i < 4; i ++ ) { vec2 o = vec2( i % 2, i / 2 ) * 2.0 - 1.0; c += texture2D( map, vUv + o * px ); } gl_FragColor = c / 8.0; }`, { map: { value: null }, px: v2() });
  const grow = pass(`uniform sampler2D map, add; uniform vec2 px; void main() { vec3 c = vec3( 0.0 );
      for ( int i = 0; i < 4; i ++ ) { vec2 o = vec2( i % 2, i / 2 ) * 2.0 - 1.0; c += 2.0 * texture2D( map, vUv + o * px * 0.5 ).rgb; }
      c += texture2D( map, vUv + vec2( px.x, 0.0 ) ).rgb + texture2D( map, vUv - vec2( px.x, 0.0 ) ).rgb + texture2D( map, vUv + vec2( 0.0, px.y ) ).rgb + texture2D( map, vUv - vec2( 0.0, px.y ) ).rgb;
      gl_FragColor = vec4( c / 12.0 * 0.85 + texture2D( add, vUv ).rgb, 1.0 ); }`, { map: { value: null }, add: { value: null }, px: v2() });
  const beam = pass(`uniform sampler2D map; uniform vec2 sunAt; uniform vec3 tint; uniform float power, aspect;
    void main() { vec2 step_ = ( sunAt - vUv ) / 18.0; vec2 p = vUv + step_ * fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5 ); float a = 0.0, k = 1.0;
      for ( int i = 0; i < 16; i ++ ) { a += texture2D( map, clamp( p, 0.001, 0.999 ) ).a * k; k *= 0.94; p += step_; }
      float d = length( ( vUv - sunAt ) * vec2( aspect, 1.0 ) ); gl_FragColor = vec4( tint * a / 11.0 * power * exp( - d * 1.9 ), 1.0 ); }`, { map: { value: null }, sunAt: v2(), tint: { value: new THREE.Color() }, power: { value: 0 }, aspect: { value: 1 } });
  const final = pass(`
    uniform sampler2D map, deep, glow, beams; uniform mat4 lensBack, camWorld; uniform vec3 camAt, shadowTint, lightTint; uniform vec2 nearFar;
    uniform float haze, exposure, saturation, contrast, blur, aspect, wet, edges; uniform vec2 px; ${SKY}
    // Edge smoothing in this pass (FXAA). Bright colours are squeezed first, or the sun would win every average.
    vec3 squeezed( vec2 p ) { vec3 c = min( texture2D( map, p ).rgb, vec3( 12.0 ) ); return c / ( 1.0 + max( c.r, max( c.g, c.b ) ) ); }
    float light_( vec3 c ) { return sqrt( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ); }
    vec3 smoothEdges( vec3 raw ) {
      float m = light_( raw / ( 1.0 + max( raw.r, max( raw.g, raw.b ) ) ) ), nw = light_( squeezed( vUv + vec2( - 1.0, 1.0 ) * px ) ), ne = light_( squeezed( vUv + px ) ), sw = light_( squeezed( vUv - px ) ), se = light_( squeezed( vUv + vec2( 1.0, - 1.0 ) * px ) );
      float lo = min( m, min( min( nw, ne ), min( sw, se ) ) ), hi = max( m, max( max( nw, ne ), max( sw, se ) ) );
      if ( hi - lo < max( 0.03, hi * 0.1 ) ) return raw;
      vec2 d = vec2( ( sw + se ) - ( nw + ne ), ( nw + sw ) - ( ne + se ) );
      d = clamp( d / ( min( abs( d.x ), abs( d.y ) ) + max( ( nw + ne + sw + se ) * 0.03125, 0.0078125 ) ), - 8.0, 8.0 ) * px;
      vec3 a = 0.5 * ( squeezed( vUv - d / 6.0 ) + squeezed( vUv + d / 6.0 ) ), b = a * 0.5 + 0.25 * ( squeezed( vUv - d * 0.5 ) + squeezed( vUv + d * 0.5 ) );
      float l = light_( b ); if ( l < lo || l > hi ) b = a;
      return b / max( 0.05, 1.0 - max( b.r, max( b.g, b.b ) ) );
    }
    vec3 film( vec3 c ) { // the ACES film curve
      c = mat3( 0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 ) * c;
      c = ( c * ( c + 0.0245786 ) - 0.000090537 ) / ( c * ( 0.983729 * c + 0.4329510 ) + 0.238081 );
      return clamp( mat3( 1.60475, - 0.10208, - 0.00327, - 0.53108, 1.10813, - 0.07276, - 0.07367, - 0.00605, 1.07602 ) * c, 0.0, 1.0 ); }
    void main() {
      vec2 off = vUv - 0.5; float r = length( off * vec2( aspect, 1.0 ) / max( 1.0, aspect * 0.6 ) );
      vec3 c = texture2D( map, vUv ).rgb; if ( edges > 0.5 ) c = smoothEdges( c );
      float smear = blur * smoothstep( 0.24, 0.85, r );
      if ( smear > 0.002 ) { float j = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5 ); for ( int i = 1; i < 6; i ++ ) c += min( texture2D( map, vUv - off * smear * ( float( i ) - j ) / 5.0 ).rgb, vec3( 8.0 ) ); c /= 6.0; }
      float z = texture2D( deep, vUv ).r; vec4 eye = lensBack * vec4( vUv * 2.0 - 1.0, 1.0, 1.0 ); vec3 dir = eye.xyz / eye.w;
      float viewZ = ( nearFar.x * nearFar.y ) / ( ( nearFar.y - nearFar.x ) * z - nearFar.y ); vec3 ray = mat3( camWorld ) * ( dir / dir.z ); // ray for viewZ = 1
      vec3 spot = ray * viewZ; float far = length( spot ); vec3 way = normalize( - ray );
      if ( z < 0.99999 ) {
        way = spot / far; float high = max( 0.0, camAt.y + spot.y );
        float k = 1.0 - exp( - pow( far * haze, 1.25 ) * mix( 1.0, exp( - high / 150.0 ), 0.75 ) );
        c = mix( c, skyBase( normalize( vec3( way.x, max( way.y, 0.0 ) + 0.03, way.z ) ) ) * 0.92, clamp( k, 0.0, 1.0 ) );
      }
      c += texture2D( glow, vUv ).rgb * 0.24 + texture2D( beams, vUv ).rgb;
      c = film( c * exposure * 1.55 );
      c = pow( c, vec3( 1.0 / 2.2 ) );
      // Grading: cool shadows, warm highlights, then contrast and colour strength
      float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
      c *= mix( shadowTint, vec3( 1.0 ), smoothstep( 0.0, 0.5, l ) ) * mix( vec3( 1.0 ), lightTint, smoothstep( 0.45, 1.0, l ) );
      c = mix( vec3( 0.46 ), c, contrast ); l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); c = mix( vec3( l ), c, saturation );
      c = mix( c, c * vec3( 0.55, 0.85, 1.0 ) + vec3( 0.0, 0.06, 0.1 ), wet );
      c *= 1.0 - 0.3 * smoothstep( 0.45, 1.05, r );
      c += ( skyHash( gl_FragCoord.xy + fract( clock ) * 61.0 ) - 0.5 ) / 160.0;
      gl_FragColor = vec4( c, 1.0 ); }`, {
    ...sky.uniforms, map: { value: null }, deep: { value: null }, glow: { value: null }, beams: { value: null }, lensBack: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() }, camAt: { value: new THREE.Vector3() },
    shadowTint: { value: new THREE.Color() }, lightTint: { value: new THREE.Color() }, nearFar: v2(), haze: { value: 0 }, exposure: { value: 1 }, saturation: { value: 1 }, contrast: { value: 1 }, blur: { value: 0 }, aspect: { value: 1 }, wet: { value: 0 }, edges: { value: 0 }, px: v2(),
  });
  const run = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(stage, flat); };
  const probe = new THREE.Vector3();
  let chosen = null, rayed = true;
  return {
    main, final,
    // 0 smooths edges in the final pass, 2 or 4 smooths them while drawing, null is the usual 2
    smoothing(n) { chosen = n; this.size(main.width, main.height, this.ratio); },
    ratio: 1,
    size(w, h, ratio = 1) {
      this.ratio = ratio; main.samples = chosen ?? 2; main.dispose();
      final.uniforms.edges.value = main.samples ? 0 : 1; final.uniforms.px.value.set(1 / w, 1 / h);
      main.setSize(w, h);
      down.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2)))); up.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2)))); rays.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
    },
    render(scene, camera, { blur = 0, wet = 0 } = {}) {
      const u = final.uniforms, t = sky.time;
      renderer.setRenderTarget(main); renderer.render(scene, camera);
      const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      bright.uniforms.map.value = main.texture; bright.uniforms.deep.value = main.depthTexture; bright.uniforms.px.value.set(1 / main.width, 1 / main.height); run(bright, down[0]);
      for (let i = 1; i < 4; i++) { shrink.uniforms.map.value = down[i - 1].texture; shrink.uniforms.px.value.set(1 / down[i - 1].width, 1 / down[i - 1].height); run(shrink, down[i]); }
      for (let i = 2; i >= 0; i--) { const from = i === 2 ? down[3] : up[i + 1]; grow.uniforms.map.value = from.texture; grow.uniforms.add.value = down[i].texture; grow.uniforms.px.value.set(1 / from.width, 1 / from.height); run(grow, up[i]); }
      probe.copy(sky.uniforms.sunDir.value).multiplyScalar(1000).add(camera.position).project(camera);
      const facing = camera.getWorldDirection(new THREE.Vector3()).dot(sky.uniforms.sunDir.value), b = beam.uniforms;
      b.map.value = down[0].texture; b.sunAt.value.set(probe.x * 0.5 + 0.5, probe.y * 0.5 + 0.5); b.tint.value.copy(t.sun); b.aspect.value = camera.aspect;
      b.power.value = light ? 0 : 0.55 * THREE.MathUtils.smoothstep(facing, 0.25, 0.7);
      if (b.power.value > 0 || rayed) run(beam, rays); // once more at zero, so the old rays are wiped
      rayed = b.power.value > 0;
      u.map.value = main.texture; u.deep.value = main.depthTexture; u.glow.value = up[0].texture; u.beams.value = rays.texture;
      u.lensBack.value.copy(camera.projectionMatrixInverse); u.camWorld.value.copy(camera.matrixWorld); u.camAt.value.copy(camera.position); u.nearFar.value.set(camera.near, camera.far);
      u.shadowTint.value.copy(t.shadows); u.lightTint.value.copy(t.lights); u.haze.value = t.haze; u.exposure.value = t.exposure; u.saturation.value = t.saturation; u.contrast.value = t.contrast;
      u.blur.value = blur; u.wet.value = wet; u.aspect.value = camera.aspect;
      run(final, null);
      renderer.shadowMap.autoUpdate = auto;
    },
  };
}
