// The camera side of the picture: haze, glow, sun rays, motion blur, soft clouds of smoke and colour grading.
// The scene is drawn in high range colour first, then turned into the final image here.
import * as THREE from './vendor/three.min.js';
import { SKY_QUICK } from './surface.js';

// Resolving the depth of a smoothed picture costs more than 2 ms on integrated graphics. So everything solid also writes
// 1 / distance into the alpha of the picture, and the sky leaves 0 there. Things you can see through do not change it.
if (!THREE.ShaderChunk.opaque_fragment.includes('gl_FragCoord.w')) THREE.ShaderChunk.opaque_fragment += '\n#ifdef OPAQUE\ngl_FragColor.a = gl_FragCoord.w;\n#endif\n';
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const SHUTTER = 1 / 45; // seconds the blur of one picture covers at full strength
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
  // Reads the distance either from the alpha or from the depth picture. Both give 1 / distance, and 0 for the sky
  const NEARNESS = `
    #ifdef FAR_IN_ALPHA
      float nearness( vec4 c, vec2 p ) { return max( c.a, 0.0 ); }
      float nearness( vec2 p ) { return max( textureLod( map, p, 0.0 ).a, 0.0 ); }
    #else
      float nearness( vec2 p ) { float z = textureLod( deep, p, 0.0 ).r; return z > 0.99999 ? 0.0 : ( nearFar.y - ( nearFar.y - nearFar.x ) * z ) / ( nearFar.x * nearFar.y ); }
      float nearness( vec4 c, vec2 p ) { return nearness( p ); }
    #endif\n`;
  const gl = renderer.getContext(), blend = gl.blendFuncSeparate; let keepAlpha = false, inAlpha = false;
  gl.blendFuncSeparate = (a, b, c, d) => blend.call(gl, a, b, keepAlpha ? gl.ZERO : c, keepAlpha ? gl.ONE : d);
  // three.js remembers the blending it set last, so it has to forget it before and after
  const guard = (on) => { keepAlpha = on; renderer.state.setBlending(THREE.NoBlending); renderer.state.setBlending(THREE.NormalBlending, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, false); };
  let looked = null; // Solid things with a shader of their own that say nothing about their distance count as sky
  const sort = (scene) => { if (looked === scene) return; looked = scene; scene.traverse((o) => { const m = o.material; if (m?.isShaderMaterial && !m.transparent && !m.fragmentShader.includes('gl_FragCoord.w')) Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); }); };

  const bright = pass(`uniform sampler2D map, deep; uniform vec2 px, nearFar; ${NEARNESS}
    void main() { vec3 c = vec3( 0.0 ); for ( int i = 0; i < 4; i ++ ) { vec2 o = vec2( i % 2, i / 2 ) * 2.0 - 1.0; c += min( texture2D( map, vUv + o * px ).rgb, vec3( 12.0 ) ); } c *= 0.25;
      float l = max( c.r, max( c.g, c.b ) ); gl_FragColor = vec4( c * smoothstep( 0.85, 2.4, l ), step( nearness( vUv ), 1e-7 ) ); }`, { map: { value: null }, deep: { value: null }, px: v2(), nearFar: v2() });
  const shrink = pass(`uniform sampler2D map; uniform vec2 px; void main() { vec4 c = texture2D( map, vUv ) * 4.0; for ( int i = 0; i < 4; i ++ ) { vec2 o = vec2( i % 2, i / 2 ) * 2.0 - 1.0; c += texture2D( map, vUv + o * px ); } gl_FragColor = c / 8.0; }`, { map: { value: null }, px: v2() });
  const grow = pass(`uniform sampler2D map, add; uniform vec2 px; void main() { vec3 c = vec3( 0.0 );
      for ( int i = 0; i < 4; i ++ ) { vec2 o = vec2( i % 2, i / 2 ) * 2.0 - 1.0; c += 2.0 * texture2D( map, vUv + o * px * 0.5 ).rgb; }
      c += texture2D( map, vUv + vec2( px.x, 0.0 ) ).rgb + texture2D( map, vUv - vec2( px.x, 0.0 ) ).rgb + texture2D( map, vUv + vec2( 0.0, px.y ) ).rgb + texture2D( map, vUv - vec2( 0.0, px.y ) ).rgb;
      gl_FragColor = vec4( c / 12.0 * 0.85 + texture2D( add, vUv ).rgb, 1.0 ); }`, { map: { value: null }, add: { value: null }, px: v2() });
  const beam = pass(`uniform sampler2D map; uniform vec2 sunAt; uniform vec3 tint; uniform float power, aspect;
    void main() { vec2 step_ = ( sunAt - vUv ) / 18.0; vec2 p = vUv + step_ * fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5 ); float a = 0.0, k = 1.0;
      for ( int i = 0; i < 16; i ++ ) { a += texture2D( map, clamp( p, 0.001, 0.999 ) ).a * k; k *= 0.94; p += step_; }
      float d = length( ( vUv - sunAt ) * vec2( aspect, 1.0 ) ); gl_FragColor = vec4( tint * a / 11.0 * power * exp( - d * 1.9 ), 1.0 ); }`, { map: { value: null }, sunAt: v2(), tint: { value: new THREE.Color() }, power: { value: 0 }, aspect: { value: 1 } });
  // The colour of the haze changes slowly over the picture, so a tiny picture of it is enough
  const mist = new THREE.WebGLRenderTarget(4, 4, half);
  const misty = pass(`uniform mat4 lensBack, camWorld; ${SKY_QUICK}
    void main() { vec4 eye = lensBack * vec4( vUv * 2.0 - 1.0, 1.0, 1.0 ); vec3 way = normalize( mat3( camWorld ) * ( eye.xyz / eye.w ) );
      gl_FragColor = vec4( skyBase( normalize( vec3( way.x, max( way.y, 0.0 ) + 0.03, way.z ) ) ) * 0.92, 1.0 ); }`, { ...sky.uniforms, lensBack: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() } });
  const final = pass(`
    uniform sampler2D map, deep, glow, beams, mist; uniform mat4 lensBack, camWorld; uniform vec3 camAt, shadowTint, lightTint, lift; uniform vec2 nearFar;
    uniform sampler2D corner; uniform vec2 cornerPx; uniform float cornerOn; uniform float haze, exposure, saturation, contrast, blur, aspect, wet, edges, shutter, taps, carOn, cloudsOn; uniform vec4 carRect; uniform mat4 wasLens, carBack; uniform sampler2D clouds; uniform vec2 px; ${SKY_QUICK}
    // Edge smoothing in this pass (FXAA). Bright colours are squeezed first, or the sun would win every average.
    vec3 squeezed( vec2 p ) { vec3 c = min( textureLod( map, p, 0.0 ).rgb, vec3( 12.0 ) ); return c / ( 1.0 + max( c.r, max( c.g, c.b ) ) ); }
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
    float shaded( float far ) { vec2 p = vUv / cornerPx - 0.5, f = fract( p ); p = ( floor( p ) + 0.5 ) * cornerPx; float sum = 0.0, all = 0.0;
      for ( int i = 0; i < 4; i ++ ) { vec2 o = vec2( i % 2, i / 2 ), t = textureLod( corner, p + o * cornerPx, 0.0 ).rg, m = mix( 1.0 - f, f, o ); float w = ( m.x * m.y + 0.01 ) / ( 0.02 * far + abs( t.g - far ) ); sum += t.r * w; all += w; } return sum / all; }
    // The player's car, as a box round it. What is in the box moves with the camera and stays sharp.
    bool onCar( vec2 p, float z ) { vec3 v = vec3( ( p * 2.0 - 1.0 ) * vec2( lensBack[ 0 ][ 0 ], lensBack[ 1 ][ 1 ] ), - 1.0 ) * z; v = abs( ( carBack * vec4( v, 1.0 ) ).xyz ); return max( v.x, max( v.y, v.z ) ) < 1.0; }
    ${NEARNESS}
    bool nearCar( vec2 p ) { return carOn > 0.5 && all( greaterThan( p, carRect.xy ) ) && all( lessThan( p, carRect.zw ) ); }
    void main() {
      vec2 off = vUv - 0.5; float r = length( off * vec2( aspect, 1.0 ) / max( 1.0, aspect * 0.6 ) );
      vec4 all_ = textureLod( map, vUv, 0.0 ); float w = nearness( all_, vUv ), viewZ = - 1.0 / max( w, 1.0 / nearFar.y ); // the sky lies at the far end
      vec4 eye = lensBack * vec4( vUv * 2.0 - 1.0, 1.0, 1.0 ); vec3 dir = eye.xyz / eye.w, ray = mat3( camWorld ) * ( dir / dir.z ); // ray for viewZ = 1
      vec3 spot = ray * viewZ; float far = length( spot );
      // Motion blur: where was this spot in the last picture? The colour is spread along that way.
      vec2 path = vec2( 0.0 ); float gleam = 0.0;
      if ( shutter + blur > 0.0 && ! ( nearCar( vUv ) && onCar( vUv, - viewZ ) ) ) {
        if ( shutter > 0.0 ) { vec4 was = wasLens * vec4( spot, 1.0 ); if ( was.w > 0.05 ) path = ( vUv - ( was.xy / was.w * 0.5 + 0.5 ) ) * shutter * mix( 0.3, 1.0, smoothstep( 0.1, 0.65, r ) ); }
        if ( blur > 0.0 && r > 0.24 ) { // speed streaks: some directions from the middle are pulled further than others
          gleam = skyNoise( normalize( off ) * 21.0 + floor( clock * 14.0 ) * 3.7 ) * smoothstep( 0.4, 1.0, r ); path += off * blur * smoothstep( 0.24, 0.85, r ) * ( 0.55 + 1.6 * gleam ); }
        path *= min( 1.0, 0.085 / max( length( path * vec2( aspect, 1.0 ) ), 1e-5 ) );
      }
      vec3 c = all_.rgb;
      if ( length( path / px ) > 1.5 ) {
        float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), n = 1.0; c = min( c, vec3( 8.0 ) );
        for ( float i = 0.0; i < taps; i ++ ) { vec2 p = vUv + path * ( ( i + j ) / taps - 0.5 );
          vec4 q = textureLod( map, p, 0.0 );
          if ( nearCar( p ) && onCar( p, 1.0 / max( nearness( q, p ), 1e-4 ) ) ) continue; // the sharp car leaves no trail
          c += min( q.rgb, vec3( 8.0 ) ); n ++; }
        c *= ( 1.0 + gleam * blur * 3.0 ) / n;
      } else if ( edges > 0.5 ) c = smoothEdges( c );
      if ( w > 0.0 ) {
        if ( cornerOn > 0.5 ) c *= shaded( - viewZ );
        float high = max( 0.0, camAt.y + spot.y );
        float k = 1.0 - exp( - pow( far * haze, 1.25 ) * mix( 1.0, exp( - high / 150.0 ), 0.75 ) );
        c = mix( c, textureLod( mist, vUv, 0.0 ).rgb, clamp( k, 0.0, 1.0 ) );
      }
      if ( cloudsOn > 0.5 ) { vec4 s = textureLod( clouds, vUv, 0.0 ); c = c * ( 1.0 - s.a ) + s.rgb; }
      c += textureLod( glow, vUv, 0.0 ).rgb * 0.24 + textureLod( beams, vUv, 0.0 ).rgb;
      c = film( c * exposure * 1.55 );
      c = pow( c, vec3( 1.0 / 2.2 ) );
      // Grading: cool shadows, warm highlights, then contrast and colour strength
      float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
      c *= mix( shadowTint, vec3( 1.0 ), smoothstep( 0.0, 0.5, l ) ) * mix( vec3( 1.0 ), lightTint, smoothstep( 0.45, 1.0, l ) );
      c = mix( vec3( 0.46 ), c, contrast ); l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); c = mix( vec3( l ), c, saturation ) + lift * ( 1.0 - l );
      c = mix( c, c * vec3( 0.55, 0.85, 1.0 ) + vec3( 0.0, 0.06, 0.1 ), wet );
      c *= 1.0 - 0.24 * smoothstep( 0.45, 1.05, r );
      c += ( skyHash( gl_FragCoord.xy + fract( clock ) * 61.0 ) - 0.5 ) / 160.0;
      gl_FragColor = vec4( c, 1.0 ); }`, {
    ...sky.uniforms, map: { value: null }, deep: { value: null }, glow: { value: null }, beams: { value: null }, mist: { value: null }, lensBack: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() }, camAt: { value: new THREE.Vector3() },
    shadowTint: { value: new THREE.Color() }, lightTint: { value: new THREE.Color() }, lift: { value: new THREE.Color() }, nearFar: v2(), haze: { value: 0 }, exposure: { value: 1 }, saturation: { value: 1 }, contrast: { value: 1 }, blur: { value: 0 }, aspect: { value: 1 }, wet: { value: 0 }, edges: { value: 0 }, px: v2(), corner: { value: null }, cornerPx: v2(), cornerOn: { value: 0 },
    shutter: { value: 0 }, taps: { value: 6 }, wasLens: { value: new THREE.Matrix4() }, carOn: { value: 0 }, carBack: { value: new THREE.Matrix4() }, carRect: { value: new THREE.Vector4(0, 0, 1, 1) }, clouds: { value: null }, cloudsOn: { value: 0 },
  });
  // Soft shade in corners and under things (ambient occlusion). It is worked out from the depth picture at half size,
  // smoothed, and laid on in the final pass, where the depth decides which of the half size pixels belong to a pixel.
  const small = { depthBuffer: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, format: THREE.RGFormat, type: THREE.HalfFloatType };
  const shade = [0, 1].map(() => new THREE.WebGLRenderTarget(2, 2, small));
  const AO_U = () => ({ deep: { value: null }, nearFar: v2(), lens: v2(), px: v2(), turns: { value: 8 } });
  const corners = pass(`uniform sampler2D deep; uniform vec2 nearFar, lens, px; uniform float turns;
    float farAt( vec2 p ) { return nearFar.x * nearFar.y / ( nearFar.y - ( nearFar.y - nearFar.x ) * textureLod( deep, p, 0.0 ).r ); }
    vec3 spot( vec2 p ) { float z = farAt( p ); return vec3( ( p * 2.0 - 1.0 ) * lens * z, - z ); }
    void main() { vec3 at = spot( vUv ); float z = - at.z; if ( z > 180.0 ) { gl_FragColor = vec4( 1.0, z, 0.0, 1.0 ); return; }
      // The surface direction from the closer neighbour on each side, so it stays right at edges
      vec3 r = spot( vUv + vec2( px.x, 0.0 ) ) - at, l = at - spot( vUv - vec2( px.x, 0.0 ) ), u = spot( vUv + vec2( 0.0, px.y ) ) - at, d = at - spot( vUv - vec2( 0.0, px.y ) );
      vec3 n = normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( u.z ) < abs( d.z ) ? u : d ) );
      float reach = 0.9 + z * 0.012, wide = min( 0.12, reach / ( z * lens.y * 2.0 ) ), sum = 0.0, a = 6.2832 * fract( dot( mod( floor( gl_FragCoord.xy ), 4.0 ), vec2( 1.0, 4.0 ) ) * 0.4375 ); // 16 turns, and the smoothing covers exactly 4 by 4
      for ( float i = 0.5; i < turns; i ++ ) { float k = i / turns; vec2 o = vec2( cos( a ), sin( a ) ) * wide * k; a += 2.399963; o.x *= lens.y / lens.x;
        vec3 v = spot( vUv + o ) - at; float q = dot( v, v ); sum += max( 0.0, dot( v, n ) - 0.02 - z * 0.0015 ) / ( q + 0.02 ) * smoothstep( reach * reach * 1.6, reach * reach * 0.3, q ); }
      float ao = 1.0 / ( 1.0 + 2.6 * reach * sum / turns ); gl_FragColor = vec4( mix( ao, 1.0, smoothstep( 90.0, 180.0, z ) ), z, 0.0, 1.0 ); }`, AO_U());
  const calm = pass(`uniform sampler2D map; uniform vec2 px; void main() { vec2 c = texture2D( map, vUv ).rg; float sum = 0.0, all = 0.0;
      for ( int y = - 1; y < 3; y ++ ) for ( int x = - 1; x < 3; x ++ ) { vec2 t = texture2D( map, vUv + vec2( x, y ) * px ).rg; float w = max( 0.0, 1.0 - abs( t.g - c.g ) / ( 0.06 * c.g + 0.05 ) ) + 0.0001; sum += t.r * w; all += w; }
      gl_FragColor = vec4( sum / all, c.g, 0.0, 1.0 ); }`, { map: { value: null }, px: v2() });
  // The smoke wants a depth picture. It is small, so a small one will do
  const lowDeep = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter, format: THREE.RedFormat, type: THREE.FloatType });
  const deepen = pass(`uniform sampler2D map; uniform vec2 nearFar; void main() { float w = texture2D( map, vUv ).a; gl_FragColor = vec4( ( nearFar.y - nearFar.x * nearFar.y * w ) / ( nearFar.y - nearFar.x ), 0.0, 0.0, 1.0 ); }`, { map: { value: null }, nearFar: v2() });
  // Only for building the shaders ahead: one small sheet for each step of this file
  const steps = new THREE.Scene(), last = new THREE.Scene(); for (const m of [bright, shrink, grow, beam, misty, corners, calm, deepen]) steps.add(new THREE.Mesh(quad.geometry, m)); last.add(new THREE.Mesh(quad.geometry, final));
  const run = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(stage, flat); };
  const probe = new THREE.Vector3(), front = new THREE.Vector3();
  // Smoke and the like is drawn after the scene at half or a quarter of its size, so it can read the depth and costs few pixels
  const clouds = new THREE.WebGLRenderTarget(4, 4, half), wasClear = new THREE.Color();
  // The picture before this one, for the motion blur
  const was = new THREE.Matrix4(), wasAt = new THREE.Vector3(1e9, 0, 0), wasWay = new THREE.Vector3(), shift = new THREE.Matrix4(), box = new THREE.Matrix4(), size3 = new THREE.Vector3(), turned = new THREE.Quaternion(), lean = new THREE.Euler(0, 0, 0, 'YXZ');
  function motion(camera, blur, dt, rush, car) {
    const u = final.uniforms;
    if (dt === undefined) { u.shutter.value = 0; u.blur.value = blur; } // an older caller: blur is the pull from the middle
    else {
      const jumped = camera.position.distanceTo(wasAt) > 130 * dt + 1.5 || front.dot(wasWay) < 0.85;
      u.shutter.value = blur > 0 && !jumped ? Math.min(2, SHUTTER / Math.max(dt, 0.001)) * blur : 0; u.blur.value = 0.045 * blur * rush;
      u.wasLens.value.copy(was).multiply(shift.makeTranslation(camera.position.x, camera.position.y, camera.position.z));
    }
    was.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); wasAt.copy(camera.position); wasWay.copy(front);
    u.carOn.value = car && u.shutter.value + u.blur.value > 0 ? 1 : 0;
    if (!u.carOn.value) return;
    const tall = (car.car.tall + 0.22) / 2; // from just over the road to over the wing
    size3.set(1.12, tall, car.car.length / 2 + 0.22); turned.setFromEuler(lean.set(car.pitch, car.h, car.roll));
    box.compose(probe.set(0, tall + 0.02, 0).applyQuaternion(turned).add(car), turned, size3);
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    for (let i = 0; i < 8; i++) {
      probe.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).applyMatrix4(box).applyMatrix4(camera.matrixWorldInverse);
      if (probe.z > -0.3) { x0 = y0 = -1; x1 = y1 = 2; break; } // around the camera: anywhere
      probe.applyMatrix4(camera.projectionMatrix); x0 = Math.min(x0, probe.x * 0.5 + 0.5); x1 = Math.max(x1, probe.x * 0.5 + 0.5); y0 = Math.min(y0, probe.y * 0.5 + 0.5); y1 = Math.max(y1, probe.y * 0.5 + 0.5);
    }
    u.carRect.value.set(x0, y0, x1, y1); u.carBack.value.copy(box).invert().multiply(camera.matrixWorld);
  }
  let chosen = null, rayed = true, ao = 0, puffs = 4, still = false; // still: no motion blur on the lowest step
  return {
    main, final,
    // 0 smooths edges in the final pass, 2 or 4 smooths them while drawing, null is the usual 2
    smoothing(n) { chosen = n; this.size(main.width, main.height, this.ratio); },
    // q.samples and q.ao as in the table of quality steps. Called from menus, never while driving.
    setQuality(q) { ao = q.ao ?? 0; still = q.detail < 0.5; final.uniforms.taps.value = q.detail >= 1 ? 8 : q.detail > 0.6 ? 6 : 5; puffs = q.detail >= 1 ? 2 : 4; this.smoothing(q.samples ?? null); },
    ratio: 1,
    size(w, h, ratio = 1) {
      this.ratio = ratio; main.samples = chosen ?? 2; main.dispose();
      const alpha = main.samples > 0 && !ao; // without smoothing the depth is free, and the soft corners need the exact one
      if (alpha !== inAlpha) {
        inAlpha = alpha; main.resolveDepthBuffer = !alpha; main.texture.format = alpha ? THREE.RGBAFormat : THREE.RGBFormat; main.texture.type = alpha ? THREE.HalfFloatType : THREE.UnsignedInt101111Type; main.texture.internalFormat = null;
        for (const m of [bright, final]) { m.defines = alpha ? { FAR_IN_ALPHA: '' } : {}; m.needsUpdate = true; }
      }
      final.uniforms.edges.value = main.samples ? 0 : 1; final.uniforms.px.value.set(1 / w, 1 / h);
      main.setSize(w, h);
      down.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2)))); up.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2)))); rays.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2)); clouds.setSize(Math.max(2, Math.round(w / puffs)), Math.max(2, Math.round(h / puffs))); lowDeep.setSize(clouds.width, clouds.height); mist.setSize(Math.max(2, w >> 3), Math.max(2, h >> 3));
      const s = ao ? [Math.max(2, w >> 1), Math.max(2, h >> 1)] : [2, 2]; shade.forEach((t) => t.setSize(...s)); final.uniforms.cornerPx.value.set(1 / s[0], 1 / s[1]); final.uniforms.cornerOn.value = ao ? 1 : 0;
    },
    // Call before the shaders of a scene are built: it changes how some of them write their distance
    sort,
    // Waits in the background until the card has built every shader asked for so far, those of this file too. Then it fetches
    // what three.js would ask for at the first use. That question waits for all work of the card, which is a jolt while driving.
    async warm(most = 9000) {
      const was = renderer.getRenderTarget(), end = performance.now() + most;
      renderer.setRenderTarget(down[0]); renderer.compile(steps, flat); renderer.setRenderTarget(null); renderer.compile(last, flat); renderer.setRenderTarget(was); // the screen wants other colours than a picture
      const rest = () => new Promise((done) => setTimeout(done, 12));
      while (performance.now() < end && !renderer.info.programs.every((p) => p.isReady())) await rest();
      let from = performance.now(); // a few at a time, so the page stays alive
      for (const p of [...renderer.info.programs]) { if (p.program && p.isReady()) { p.getUniforms(); p.getAttributes(); } if (performance.now() - from > 8) { await rest(); from = performance.now(); } }
    },
    // blur: 0 to 1, the strength of the motion blur. dt: seconds since the last picture. rush: 0 to 1, adds streaks.
    // car: the sim, whose car stays sharp. particles: what createParticles returns.
    render(scene, camera, { blur = 0, wet = 0, dt, rush = 0, car = null, particles = null } = {}) {
      if (still) blur = 0;
      const u = final.uniforms, t = sky.grade;
      const alpha = renderer.getClearAlpha(); renderer.getClearColor(wasClear);
      sort(scene); renderer.setRenderTarget(main);
      if (inAlpha) { guard(true); renderer.setClearColor(wasClear, 0); }
      renderer.render(scene, camera);
      if (inAlpha) { guard(false); renderer.setClearColor(wasClear, alpha); }
      const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      if (ao) {
        const a = corners.uniforms, up_ = Math.tan((camera.fov * Math.PI) / 360); a.deep.value = main.depthTexture; a.nearFar.value.set(camera.near, camera.far); a.lens.value.set(up_ * camera.aspect, up_); a.px.value.copy(u.cornerPx.value); a.turns.value = ao > 1 ? 16 : 9;
        run(corners, shade[0]); calm.uniforms.map.value = shade[0].texture; calm.uniforms.px.value.copy(u.cornerPx.value); run(calm, shade[1]); u.corner.value = shade[1].texture;
      }
      u.cloudsOn.value = particles?.cloudy ? 1 : 0;
      if (u.cloudsOn.value) {
        if (inAlpha) { deepen.uniforms.map.value = main.texture; deepen.uniforms.nearFar.value.set(camera.near, camera.far); run(deepen, lowDeep); }
        renderer.setClearColor(0, 0); particles.look(inAlpha ? lowDeep.texture : main.depthTexture, camera, clouds); renderer.setRenderTarget(clouds); renderer.render(particles.clouds, camera);
        renderer.setClearColor(wasClear, alpha); u.clouds.value = clouds.texture;
      }
      bright.uniforms.map.value = main.texture; bright.uniforms.deep.value = main.depthTexture; bright.uniforms.nearFar.value.set(camera.near, camera.far); bright.uniforms.px.value.set(1 / main.width, 1 / main.height); run(bright, down[0]);
      for (let i = 1; i < 4; i++) { shrink.uniforms.map.value = down[i - 1].texture; shrink.uniforms.px.value.set(1 / down[i - 1].width, 1 / down[i - 1].height); run(shrink, down[i]); }
      for (let i = 2; i >= 0; i--) { const from = i === 2 ? down[3] : up[i + 1]; grow.uniforms.map.value = from.texture; grow.uniforms.add.value = down[i].texture; grow.uniforms.px.value.set(1 / from.width, 1 / from.height); run(grow, up[i]); }
      probe.copy(sky.uniforms.sunDir.value).multiplyScalar(1000).add(camera.position).project(camera);
      const facing = camera.getWorldDirection(front).dot(sky.uniforms.sunDir.value), b = beam.uniforms;
      b.map.value = down[0].texture; b.sunAt.value.set(probe.x * 0.5 + 0.5, probe.y * 0.5 + 0.5); b.tint.value.copy(t.sun); b.aspect.value = camera.aspect;
      b.power.value = light ? 0 : t.rays * THREE.MathUtils.smoothstep(facing, 0.25, 0.7);
      if (b.power.value > 0 || rayed) run(beam, rays); // once more at zero, so the old rays are wiped
      rayed = b.power.value > 0;
      misty.uniforms.lensBack.value.copy(camera.projectionMatrixInverse); misty.uniforms.camWorld.value.copy(camera.matrixWorld); run(misty, mist); u.mist.value = mist.texture;
      u.map.value = main.texture; u.deep.value = main.depthTexture; u.glow.value = up[0].texture; u.beams.value = rays.texture;
      u.lensBack.value.copy(camera.projectionMatrixInverse); u.camWorld.value.copy(camera.matrixWorld); u.camAt.value.copy(camera.position); u.nearFar.value.set(camera.near, camera.far);
      u.shadowTint.value.copy(t.shadows); u.lightTint.value.copy(t.lights); u.lift.value.copy(t.lift); u.haze.value = t.haze; u.exposure.value = t.exposure; u.saturation.value = t.saturation; u.contrast.value = t.contrast;
      motion(camera, blur, dt, rush, car); u.wet.value = wet; u.aspect.value = camera.aspect;
      run(final, null);
      renderer.shadowMap.autoUpdate = auto;
    },
  };
}
