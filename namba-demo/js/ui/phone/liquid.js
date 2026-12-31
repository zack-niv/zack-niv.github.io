// =============================================================================
// Liquid glass panes behind DOM elements, drawn in the game's own canvas (concept, ?glass; used by ui/phone/float.js).
//
// Why not CSS: backdrop-filter over the live canvas makes iOS keep one full-resolution buffer per blurred element, and css/touch.css
// turns it off on touch after it was tied to iPhone crashes (v15). Here the finished frame is shrunk once into two small textures
// (512 and 256 px wide, about 0.6 MB together) and every pane is one instanced quad that bends and tints that copy. The words stay DOM.
// CSS cannot do the bend at the rim on an iPhone at all.
//
// The panes follow their elements' boxes once per rendered frame, so they suit things that rest or drift. A scrolling list would run
// ahead of them: give a list ONE pane behind it (the .fl-sheet).
// =============================================================================
import * as THREE from 'three';

const MAX = 16, PAD = 18;                       // panes; room round each for its shadow (CSS px)
const VERT = `
attribute vec4 aRect; attribute vec4 aRad; attribute vec4 aLook; uniform vec2 uView;
varying vec2 vP; varying vec2 vHalf; varying vec4 vRad; varying vec4 vLook; varying vec2 vPos;
void main(){ vHalf = aRect.zw * .5; vP = position.xy * (vHalf + ${PAD}.); vec2 c = aRect.xy + vHalf + vP; vPos = c; vRad = aRad; vLook = aLook;
  gl_Position = vec4(c.x / uView.x * 2. - 1., 1. - c.y / uView.y * 2., 0., 1.); }`;
const FRAG = `
precision highp float;
uniform sampler2D uTex; uniform vec2 uView; varying vec2 vP; varying vec2 vHalf; varying vec4 vRad; varying vec4 vLook; varying vec2 vPos;
float sd(vec2 p){ vec2 r = p.x > 0. ? vRad.yz : vRad.xw; float q = p.y > 0. ? r.y : r.x; vec2 a = abs(p) - vHalf + q; return min(max(a.x, a.y), 0.) + length(max(a, 0.)) - q; }
vec3 tap(vec2 p){ return texture2D(uTex, vec2(p.x / uView.x, 1. - p.y / uView.y)).rgb; }
vec3 soft(vec2 p, float r){ return tap(p) * .28 + (tap(p + vec2(r, r * .4)) + tap(p - vec2(r, r * .4)) + tap(p + vec2(-r * .4, r)) + tap(p + vec2(r * .4, -r))) * .18; }
void main(){
  float d = sd(vP), a = vLook.y;
  float sh = sd(vP - vec2(0., 5.));
  float shadow = (1. - smoothstep(-8., ${PAD - 5}., sh)) * .30;
  if (d > .75) { gl_FragColor = vec4(0., 0., 0., shadow * a); return; }
  vec2 e = vec2(.75, 0.), n = vec2(sd(vP + e.xy) - sd(vP - e.xy), sd(vP + e.yx) - sd(vP - e.yx)); n /= max(length(n), 1e-3);
  float band = min(15., min(vHalf.x, vHalf.y) * .8), t = clamp(1. + d / band, 0., 1.), lens = t * t * t;
  vec2 off = -n * lens * 26.;                                   // the rim gathers what lies further in, like the edge of a thick lens
  float r = 3.4 * vLook.z;
  vec3 g = soft(vPos + off, r), s = vec3(soft(vPos + off * 1.16, r).r, g.g, soft(vPos + off * .84, r).b);
  float l = dot(s, vec3(.299, .587, .114));
  s = mix(vec3(l), s, 1.45) * mix(.84, .50, smoothstep(.15, .85, l));       // bright streets are held down further: white words must read on the station roof too
  vec3 tint = vLook.x > .5 ? vec3(.02, .36, .92) : vec3(.10, .12, .17);
  s = mix(s, tint, vLook.x > 1.5 ? .46 : vLook.x > .5 ? .62 : vLook.w);
  float h = vP.y / vHalf.y;
  s += .055 * (1. - smoothstep(-1., .1, h)) + .035 * smoothstep(.3, 1., h);
  float rim = smoothstep(-1.9, -.5, d), key = dot(n, normalize(vec2(-.55, -.84)));
  s += rim * (.10 + .62 * pow(max(key, 0.), 1.6) + .34 * pow(max(-key, 0.), 2.4)) + lens * .07;
  if (vLook.x > 1.5) s = mix(s, vec3(.66, .84, 1.), rim * .7);              // a reply not sent yet: outlined
  float cov = 1. - smoothstep(-.6, .75, d);
  gl_FragColor = vec4(s, mix(shadow, 1., cov) * a);
}`;

export class LiquidGlass {
  constructor(engine) {
    this.engine = engine; this.ok = true; this.tried = 0;
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = {};
    for (const k of ['aRect', 'aRad', 'aLook']) { this.a[k] = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.a[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, this.a[k]); }
    const rt = (w) => { const t = new THREE.WebGLRenderTarget(w, w >> 1, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); return t; };
    this.big = rt(512); this.small = rt(256);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTex: { value: this.small.texture }, uView: { value: new THREE.Vector2() } }, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.cam = new THREE.Camera();
  }
  // panes: [{ x, y, w, h, rad: [tl, tr, br, bl], look: 0 clear | 1 sent | 2 reply, alpha, blur, dark }] in CSS px
  draw(panes) {
    const n = Math.min(MAX, panes.length); if (!n || !this.ok) return;
    const { aRect, aRad, aLook } = this.a;
    for (let i = 0; i < n; i++) {
      const p = panes[i], m = Math.min(p.w, p.h) / 2;
      aRect.setXYZW(i, p.x, p.y, p.w, p.h);
      aRad.setXYZW(i, ...p.rad.map(r => Math.min(r, m)));
      aLook.setXYZW(i, p.look, p.alpha, p.blur || 1, p.dark || .34);
    }
    aRect.needsUpdate = aRad.needsUpdate = aLook.needsUpdate = true; this.geo.instanceCount = n;
    this.mat.uniforms.uView.value.set(innerWidth, innerHeight);
    const r = this.engine.renderer, gl = r.getContext(), st = r.state, prev = r.getRenderTarget(), auto = r.autoClear;
    const fb = (t) => { const q = r.properties.get(t); if (!q.__webglFramebuffer) r.initRenderTarget(t); return r.properties.get(t).__webglFramebuffer; };
    const check = this.tried < 3; if (check) { this.tried++; for (let i = 0; i < 8 && gl.getError(); i++); }
    try {
      const A = fb(this.big), B = fb(this.small), copy = (from, w, h, to, t) => {
        st.bindFramebuffer(gl.READ_FRAMEBUFFER, from); st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, t.width, t.height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      };
      st.disable(gl.SCISSOR_TEST);
      copy(null, gl.drawingBufferWidth, gl.drawingBufferHeight, A, this.big); copy(A, this.big.width, this.big.height, B, this.small);
      r.setRenderTarget(null); st.bindFramebuffer(gl.FRAMEBUFFER, null);
      r.autoClear = false; r.render(this.scene, this.cam);
      if (check && gl.getError()) this.ok = false;             // this browser will not copy its canvas: float.js falls back to plain CSS fills
    } catch (e) { this.ok = false; console.warn('[glass]', e && e.message); }
    r.autoClear = auto; r.setRenderTarget(prev);
  }
  dispose() { this.big.dispose(); this.small.dispose(); this.mat.dispose(); this.geo.dispose(); }
}
