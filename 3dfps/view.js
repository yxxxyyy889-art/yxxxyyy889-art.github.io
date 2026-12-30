// What one sees. Takes a Field and draws it, and changes nothing in it.
import { Scene, PerspectiveCamera, WebGLRenderer, BufferGeometry, BufferAttribute, Mesh, MeshLambertMaterial, MeshBasicMaterial, ShaderMaterial, DirectionalLight, HemisphereLight, Group, Color, Vector3, Fog, PlaneGeometry, SphereGeometry, BoxGeometry, Sprite, SpriteMaterial, BackSide, ACESFilmicToneMapping, PCFShadowMap, WebGLRenderTarget, RepeatWrapping, AdditiveBlending, CylinderGeometry } from './lib/three.js'
import { World, eye } from './physics.js'
import { shapes } from './mesh.js'
import { Light, ROW } from './light.js'
import { mood } from './mood.js'
import { materials, sign, label, blob } from './textures.js'
import { Soldier, gunMesh, gunShape, armShape } from './models.js'
import { Fx } from './fx.js'
import { dice, clamp, lerp, ahead, TEAMS, turn, yawTo } from './shared.js'

const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`
const SKY = `
uniform vec3 sun, skyLow, skyTop, glow;
vec3 sky(vec3 d) { float h = max(d.y, 0.); vec3 c = mix(skyLow, skyTop, pow(h, .52)); float s = max(dot(d, sun), 0.);
  c += glow * (pow(s, 6.) * .16 + pow(s, 60.) * .3); return c; }`
// How much each surface shines: how strong, how sharp.
const SHINE = { deck: [.35, 40], plate: [.55, 46], grate: [.6, 30], panel: [.3, 34], corr: [.3, 26], paint: [.5, 60], steel: [.8, 50], rust: [.12, 12], dark: [.9, 90], vent: [.4, 30], hazard: [.4, 40], concrete: [.1, 14], snow: [.16, 10], screen: [.9, 90], scrap: [.35, 20], crate: [.08, 12], planks: [.1, 14] }
const WET = { deck: 1, plate: .8, concrete: .8, dirt: .9, gravel: .5, planks: .5, grate: .3 }

export class View {
  constructor(canvas) {
    this.canvas = canvas
    const r = this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    r.toneMapping = ACESFilmicToneMapping
    r.toneMappingExposure = 1.35
    r.shadowMap.enabled = true
    r.shadowMap.type = PCFShadowMap
    r.shadowMap.autoUpdate = false
    r.autoClear = false
    this.scene = new Scene()
    this.scene.fog = new Fog('#ffffff', 60, 420)
    this.camera = new PerspectiveCamera(75, 1, .05, 1400)
    this.own = new Scene()
    this.ownCamera = new PerspectiveCamera(54, 1, .01, 8)
    this.ratio = 1
    this.scale = 1
    this.pace = 16
    this.fov = 80
    this.people = new Map()
    this.packs = new Map()
    this.balls = new Map()
    this.shake = 0
    this.bob = 0
    this.kick = 0
    this.sway = { x: 0, y: 0 }
    this.v = new Vector3()
    this.time = 0
  }

  // What stays the same for all maps.
  setup() {
    const scene = this.scene
    this.texture = materials()
    this.light = new Light(this.renderer)
    const v = x => ({ value: x })
    this.air = { sun: v(new Vector3(0, 1, 0)), skyLow: v(new Color()), skyTop: v(new Color()), glow: v(new Color()), haze: v(new Color()), wet: v(0), lamps: v(1), lit: v(null), has: v(0), t: v(0), over: v(null), box: v(new Vector3(1, 1, 0)), cloud: v(.5) }
    this.sun = new DirectionalLight('#ffffff', 3)
    this.sun.castShadow = true
    const t = this.sun.shadow, size = Math.min(this.renderer.capabilities.maxTextureSize, matchMedia('(pointer: coarse)').matches ? 2048 : 4096)
    t.mapSize.set(size, size)
    t.bias = -.0006
    t.normalBias = .06
    this.dome_ = new HemisphereLight('#ffffff', '#888888', 3)
    scene.add(this.sun, this.sun.target, this.dome_)
    this.own.add(this.ownSun = new DirectionalLight('#ffe2b8', 2.6), this.ownDome = new HemisphereLight('#c5dcea', '#6b6f6a', 2.2))
    this.ownSun.position.set(-.5, 1, .6)
    this.skin = new MeshLambertMaterial({ vertexColors: true, emissive: '#ffffff', emissiveIntensity: .012 })
    this.surfaces = {}
    this.heavens()
    this.sea()
    this.falling()
    this.fx = new Fx(scene)
    this.blob = new MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    this.hands = new Group()
    this.own.add(this.hands)
    this.dot = new Mesh(new SphereGeometry(.0017, 8, 6), new MeshBasicMaterial({ color: '#ff3a22', toneMapped: false, depthTest: false }))
    this.dot.renderOrder = 9
    this.flashOwn = new Sprite(new SpriteMaterial({ map: this.glowMap(), blending: AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }))
    this.flashOwn.visible = false
    this.halo = new SpriteMaterial({ map: this.softMap(), blending: AdditiveBlending, depthWrite: false, transparent: true, color: '#ffe2ae', opacity: .32, fog: false })
  }

  // Puts up another map. Can be done again and again.
  async load(map) {
    if (this.map === map) return this.loading
    if (!this.skin) this.setup()
    this.map = map
    return this.loading = this.raise(map)
  }
  async raise(map) {
    const world = this.world = map.world ??= new World(map), all = shapes(map, world), scene = this.scene, air = this.air
    if (this.stage) { scene.remove(this.stage); this.stage.traverse(m => { m.geometry?.dispose(); if (m.userData.own) { m.material.map?.dispose(); m.material.dispose() } }) }
    this.baked?.target.dispose(); this.baked?.high.dispose(); this.baked?.roof.dispose()
    this.baked = null
    air.lit.value = air.over.value = null
    air.has.value = 0
    this.fx.clear()
    const keys = Object.keys(all).sort(), group = this.solid = new Group(), stage = this.stage = new Group()
    let at = 0
    for (const k of keys) {
      const s = all[k], g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(new Float32Array(s.pos), 3))
      g.setAttribute('normal', new BufferAttribute(new Float32Array(s.nor), 3))
      g.setAttribute('uv', new BufferAttribute(new Float32Array(s.uv), 2))
      g.setAttribute('color', new BufferAttribute(new Float32Array(s.col), 3))
      // Its place in the texture with the light.
      const id = new Float32Array(s.n); for (let i = 0; i < s.n; i++) id[i] = at + i
      g.setAttribute('id', new BufferAttribute(id, 1))
      at += s.n
      g.setIndex(s.idx)
      const m = new Mesh(g, this.surfaces[k] ??= this.surface(k, ...this.texture[k] || []))
      m.name = k
      m.castShadow = m.receiveShadow = k !== 'glow'
      group.add(m)
    }
    stage.add(group)
    scene.add(stage)
    this.weather(map)
    this.details(map)
    this.sheet.position.y = map.sea
    const mine = await this.light.bake(group, keys.map(k => all[k]), map, () => this.map === map)
    if (!mine) return
    this.baked = mine
    air.lit.value = mine.texture; air.has.value = 1; air.over.value = mine.roof; air.box.value.set(map.long + 8, map.wide + 8, 1)
    this.renderer.shadowMap.needsUpdate = true
  }

  weather(map) {
    const m = this.mood = mood(map), a = this.air, s = this.sun
    a.sun.value.set(...m.sun).normalize()
    a.skyLow.value.setRGB(...m.low); a.skyTop.value.setRGB(...m.top); a.haze.value.set(m.haze)
    a.glow.value.set(m.glow).multiplyScalar(Math.min(1, m.power / 3.5))
    a.wet.value = m.wet; a.lamps.value = m.lamps; a.cloud.value = m.clouds
    Object.assign(this.scene.fog, { near: m.far[0], far: m.far[1] })
    this.scene.fog.color.set(m.haze)
    s.color.set(m.glow); s.intensity = m.power
    s.position.copy(a.sun.value).multiplyScalar(130)
    this.dome_.color.set(m.above); this.dome_.groundColor.set(m.below); this.dome_.intensity = m.fill
    this.ownSun.color.set(m.glow); this.ownDome.color.set(m.above); this.ownDome.groundColor.set(m.below)
    // The shadows get as sharp as the map allows.
    const cam = s.shadow.camera, v = this.v
    s.updateMatrixWorld(); s.target.updateMatrixWorld()
    cam.position.copy(s.position); cam.lookAt(0, 0, 0); cam.updateMatrixWorld()
    const b = [1e9, 1e9, -1e9, -1e9]
    for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [map.levels[0], 8]) { v.set(x * (map.long + 2), y, z * (map.wide + 1)).applyMatrix4(cam.matrixWorldInverse); b[0] = Math.min(b[0], v.x); b[1] = Math.min(b[1], v.y); b[2] = Math.max(b[2], v.x); b[3] = Math.max(b[3], v.y) }
    Object.assign(cam, { left: b[0], bottom: b[1], right: b[2], top: b[3], near: 10, far: 260 })
    cam.updateProjectionMatrix()
    this.renderer.shadowMap.needsUpdate = true
    this.paint()
    this.drops.visible = !!m.fall
    this.drops.material.uniforms.snow.value = m.fall === 'snow' ? 1 : 0
  }

  softMap() {
    const c = document.createElement('canvas'), g = c.getContext('2d'), t = blob()
    c.width = c.height = 64
    const f = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    f.addColorStop(0, '#ffffffff'); f.addColorStop(.12, '#ffffff90'); f.addColorStop(.4, '#ffffff28'); f.addColorStop(1, '#ffffff00')
    g.fillStyle = f; g.fillRect(0, 0, 64, 64)
    t.image = c
    return t
  }

  glowMap() {
    const c = document.createElement('canvas'), g = c.getContext('2d'), b = blob()
    c.width = c.height = 128
    const f = g.createRadialGradient(64, 64, 2, 64, 64, 62)
    f.addColorStop(0, '#fff6dc'); f.addColorStop(.18, '#ffc870'); f.addColorStop(.5, '#ff8a2840'); f.addColorStop(1, '#ff700000')
    g.fillStyle = f
    g.translate(64, 64)
    for (let i = 0; i < 5; i++) { g.rotate(1.2566); g.beginPath(); g.moveTo(-9, 0); g.lineTo(0, -62); g.lineTo(9, 0); g.translate(-64, -64); g.fill(); g.translate(64, 64) }
    g.beginPath(); g.arc(0, 0, 26, 0, 7); g.translate(-64, -64); g.fill()
    b.image = c
    return b
  }

  surface(kind, map, slopes) {
    if (kind === 'glow') return new MeshBasicMaterial({ color: '#fff3d2', toneMapped: false })
    const m = new MeshLambertMaterial({ map: map || null, normalMap: slopes || null, vertexColors: true }), [strong, sharp] = SHINE[kind] || [.08, 12], wet = WET[kind] || 0, air = this.air
    if (kind === 'screen') { m.emissive = new Color('#4fc3ff'); m.emissiveIntensity = .8 }
    m.onBeforeCompile = s => {
      for (const k of ['sun', 'skyLow', 'skyTop', 'glow', 'wet', 'lamps', 'lit', 'has']) s.uniforms[k] = air[k]
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute float id; uniform highp sampler2D lit; uniform float has; varying vec3 vBake; varying vec3 vAt; varying vec3 vUp;`).replace('#include <begin_vertex>', `#include <begin_vertex>
        vBake = has > .5 ? texelFetch(lit, ivec2(int(mod(id, ${ROW}.)), int(floor(id / ${ROW}.))), 0).rgb : vec3(.6, .6, .1); vAt = position; vUp = normal;`)
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vBake, vAt, vUp; uniform float wet, lamps; ${NOISE} ${SKY}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float shine = ${strong.toFixed(3)}, sharp = ${sharp.toFixed(1)};
        ${wet ? `if (vUp.y > .9 && wet > 0.) { float open = smoothstep(.45, .8, vBake.r); float pool = smoothstep(.62 - wet * .16, .74 - wet * .1, noise(vAt.xz * .23) * .72 + noise(vAt.xz * .9) * .28) * open * ${wet.toFixed(2)}; float damp = open * wet * ${(wet * .5).toFixed(2)};
          normal = normalize(mix(normal, nonPerturbedNormal, pool)); diffuseColor.rgb *= 1. - .5 * max(pool, damp * .8); shine = mix(shine + damp * .3, 1., pool); sharp = mix(sharp, 260., pool); }` : ''}`.replace(slopes ? '' : /nonPerturbedNormal/g, slopes ? '' : 'normal')).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 eye = normalize(vViewPosition);
        float ao = min(1., vBake.g * 1.25), open = min(1., vBake.r * 1.15);
        reflectedLight.indirectDiffuse *= (.2 + .9 * open) * (.42 + .58 * ao);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1., .82, .58) * vBake.b * lamps * 2.1 * (.5 + .5 * ao);
        #if NUM_DIR_LIGHTS > 0
          vec3 hv = normalize(directLight.direction + eye); float hi = max(dot(normal, hv), 0.);
          reflectedLight.directDiffuse += directLight.color * pow(hi, sharp) * shine * (.05 + sharp * .0024) * step(0., dot(normal, directLight.direction));
        #endif
        vec3 back = inverseTransformDirection(reflect(-eye, normal), viewMatrix); float graze = pow(1. - max(dot(normal, eye), 0.), 5.);
        reflectedLight.indirectDiffuse += mix(skyLow * .4, sky(vec3(back.x, abs(back.y), back.z)), step(0., back.y)) * (.04 + .8 * graze) * shine * open * open;`)
    }
    m.customProgramCacheKey = () => kind
    return m
  }

  heavens() {
    // Painted once for each map with all its clouds, then it is only a picture.
    const target = new WebGLRenderTarget(2048, 512, { depthBuffer: false }), scene = new Scene(), cam = new PerspectiveCamera(), { sun, skyLow, skyTop, glow, cloud } = this.air
    target.texture.wrapS = RepeatWrapping
    const mat = new ShaderMaterial({ uniforms: { sun, skyLow, skyTop, glow, cloud }, vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `precision highp float; varying vec2 at; uniform float cloud; ${NOISE} ${SKY}
      float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 6; i++) { v += a * noise(p); p = p * 2.03 + 17.; a *= .5; } return v; }
      void main() { float a = at.x * 6.28318, h = at.y * at.y * 1.5708; vec3 d = vec3(sin(a) * cos(h), sin(h), cos(a) * cos(h)); vec3 c = sky(d);
        vec2 p = d.xz / (d.y + .16) * 1.5; float n = fbm(p + fbm(p * .7) * .8), k = smoothstep(cloud, cloud + .34, n) * smoothstep(.0, .14, d.y); float lit = smoothstep(.9, .4, fbm(p + sun.xz * .35));
        vec3 cloud = mix(mix(skyLow, skyTop, .45) * .82, mix(skyLow, vec3(1.), .55) * (.6 + .5 * glow), lit); c = mix(c, cloud, k * .85);
        float s = dot(d, sun); c += glow * smoothstep(.9994, .9998, s) * 2.4 * (1. - k); gl_FragColor = vec4(c, 1.); }` })
    const quad = new Mesh(new PlaneGeometry(2, 2), mat)
    quad.frustumCulled = false
    scene.add(quad)
    this.paint = () => {
    const tone = this.renderer.toneMapping
    this.renderer.toneMapping = 0
    this.renderer.setRenderTarget(target)
    this.renderer.render(scene, cam)
    this.renderer.setRenderTarget(null)
    this.renderer.toneMapping = tone
    }
    this.skyMap = target.texture
    const dome = this.dome = new Mesh(new SphereGeometry(1100, 32, 24), new ShaderMaterial({ side: BackSide, depthWrite: false, uniforms: { map: { value: target.texture } },
      vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 d; uniform sampler2D map; void main() { vec3 n = normalize(d); float h = asin(clamp(n.y, 0., 1.)) / 1.5708; float a = atan(n.x, n.z) / 6.28318;
        vec2 u = vec2(fract(a + 1.), sqrt(h)); vec3 c = textureLod(map, u, 0.).rgb; gl_FragColor = vec4(c, 1.); \n#include <colorspace_fragment>\n }` }))
    dome.renderOrder = -5
    dome.frustumCulled = false
    this.scene.add(dome)
  }

  sea() {
    const mat = this.water = new ShaderMaterial({ uniforms: { ...this.air },
      vertexShader: 'varying vec3 p; void main() { vec4 w = modelMatrix * vec4(position, 1.); p = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `precision highp float; varying vec3 p; uniform float t; uniform vec3 haze; ${NOISE} ${SKY}
      float wave(vec2 q) { return noise(q * .16 + t * vec2(.22, .13)) * 1.7 + noise(q * .43 - t * vec2(.2, .34)) * .8 + noise(q * 1.25 + t * vec2(.5, -.3)) * .3; }
      void main() { vec3 v = cameraPosition - p; float far = length(v); v /= far; vec2 q = p.xz; float e = .25 + far * .006, h = wave(q);
        vec3 n = normalize(vec3((h - wave(q + vec2(e, 0.))) / e, 1.5 + far * .012, (h - wave(q + vec2(0., e))) / e));
        float f = .03 + .97 * pow(1. - max(dot(n, v), 0.), 5.); vec3 r = reflect(-v, n); r.y = abs(r.y);
        vec3 deep = mix(vec3(.012, .085, .12), vec3(.03, .20, .23), smoothstep(1., 2.3, h)); deep *= .35 + skyLow; vec3 c = mix(deep, sky(r) * .85, clamp(f, 0., .85));
        c += glow * pow(max(dot(r, sun), 0.), 220.) * 2.4; c = mix(c, vec3(.75, .84, .86), smoothstep(2.12, 2.6, h) * .4 * smoothstep(220., 20., far));
        c = mix(c, haze, smoothstep(120., 900., far)); gl_FragColor = vec4(c, 1.); \n#include <colorspace_fragment>\n }` })
    const m = new Mesh(new PlaneGeometry(2400, 2400), mat)
    m.rotation.x = -Math.PI / 2
    m.renderOrder = -4
    this.sheet = m
    this.scene.add(m)
  }

  // Rain or snow, around the eye. The chip moves it, and lets none of it through
  // a roof, by the picture of the map from above.
  falling() {
    const n = 1500, g = new BufferGeometry(), p = new Float32Array(n * 12), c = new Float32Array(n * 8), idx = []
    for (let i = 0; i < n; i++) { const o = [Math.random(), Math.random(), Math.random()]; for (let k = 0; k < 4; k++) p.set(o, (i * 4 + k) * 3); c.set([-1, 0, 1, 0, 1, 1, -1, 1], i * 8); idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3) }
    g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('corner', new BufferAttribute(c, 2)); g.setIndex(idx)
    const { t, over, box, has, haze } = this.air
    const m = this.drops = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t, over, box, has, haze, snow: { value: 0 } },
      vertexShader: `attribute vec2 corner; uniform float t, snow, has; uniform highp sampler2D over; uniform vec3 box; varying float a; varying vec2 at;
        void main() { vec3 size = snow > .5 ? vec3(26., 16., 26.) : vec3(24., 18., 24.), go = snow > .5 ? vec3(.9, -1.7, .5) : vec3(1.4, -17., .8), s = position * size; float f = .8 + fract(position.x * 91.) * .4;
          vec3 p = s + go * t * f; if (snow > .5) p.xz += sin(t * 1.3 + position.y * 40.) * .35; p = cameraPosition + mod(p - cameraPosition, size) - size * .5;
          vec2 u = p.xz / box.xy; float roof = has > .5 && max(abs(u.x), abs(u.y)) < 1. ? 59. - textureLod(over, vec2(u.x, -u.y) * .5 + .5, 0.).r * 100. : -99.;
          vec3 v = p - cameraPosition; float d = length(v); vec3 x = normalize(cross(v, vec3(0., 1., 0.)));
          if (snow > .5) { vec3 y = normalize(cross(x, v)); p += (x * corner.x + y * (corner.y * 2. - 1.)) * .022; } else p += x * corner.x * .006 - go * corner.y * .035;
          a = (p.y < roof + .1 ? 0. : 1.) * smoothstep(12., 7., d) * smoothstep(.4, 1.6, d); at = vec2(corner.x, corner.y * 2. - 1.); gl_Position = a > 0. ? projectionMatrix * viewMatrix * vec4(p, 1.) : vec4(2., 2., 2., 1.); }`,
      fragmentShader: 'uniform float snow; uniform vec3 haze; varying float a; varying vec2 at; void main() { float k = snow > .5 ? smoothstep(1., .3, length(at)) * .9 : .34 * (1. - abs(at.x)); gl_FragColor = vec4(mix(haze, vec3(1.), .5), a * k); }' }))
    m.frustumCulled = false
    m.renderOrder = 6
    this.scene.add(m)
  }

  details(map) {
    const stage = this.stage, own = m => { m.userData.own = true; stage.add(m); return m }
    for (const s of map.signs) {
      const m = own(new Mesh(new PlaneGeometry(s.w, s.h), new MeshLambertMaterial({ map: sign(s) })))
      m.position.set(s.x, s.y, s.z)
      m.rotation.y = { n: Math.PI, s: 0, e: Math.PI / 2, w: -Math.PI / 2 }[s.face]
      m.position.addScaledVector(new Vector3(0, 0, 1).applyEuler(m.rotation), .06)
    }
    for (const l of map.lamps) { const m = new Sprite(this.halo); m.position.set(l.x, l.y + .1, l.z); m.scale.setScalar(1.5); m.renderOrder = 4; stage.add(m) }
    // Far away: other rigs and a ship, mountains, or a town.
    const haze = new Color(this.mood.haze), gray = new MeshBasicMaterial({ color: haze.clone().multiplyScalar(.8), fog: false })
    const far = (x, z, l, y = map.sea) => { const g = new Group(); for (const [a, b, c, w, h, d] of l) { const m = new Mesh(new BoxGeometry(w, h, d), gray); m.position.set(a, b, c); g.add(m) } g.position.set(x, y, z); stage.add(g); return g }
    if (map.site === 'rig') {
      const rig = [[0, 22, 0, 60, 7, 30], [-20, 9, 0, 5, 20, 5], [20, 9, 0, 5, 20, 5], [-6, 46, 0, 3, 42, 3], [-6, 34, 0, 8, 18, 8], [18, 31, 0, 18, 11, 16], [-22, 29, 0, 11, 8, 12]]
      far(-420, -560, rig); far(640, -300, rig).scale.setScalar(.8)
      far(180, 620, [[0, 4, 0, 96, 9, 14], [-36, 14, 0, 13, 13, 12], [6, 11, 0, 58, 6, 13], [-36, 24, 0, 3, 8, 3]])
    } else if (map.site === 'bridge') {
      const r = dice(map.seed + 5), peak = new MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false, emissive: haze, emissiveIntensity: .1 }), snow = new Color('#dfe8f0'), rock = new Color('#6d7780'), c = new Color()
      for (let i = 0; i < 40; i++) {
        const a = (i + r() * .7) / 40 * 6.283, near = i % 2, d = near ? 330 : 470 + r() * 90, h = near ? 50 + r() * 60 : 110 + r() * 120, g = new CylinderGeometry(3, h * (1 + r() * .4), h, 11, 7), p = g.attributes.position, ink = new Float32Array(p.count * 3), moved = new Map()
        for (let v = 0; v < p.count; v++) {
          const k = `${p.getX(v).toFixed(1)},${p.getY(v).toFixed(1)},${p.getZ(v).toFixed(1)}`, up = p.getY(v) / h + .5
          if (!moved.has(k)) moved.set(k, [(r() - .5) * h * .26 * (1.1 - up), up > .02 ? (r() - .5) * h * .13 : 0, (r() - .5) * h * .26 * (1.1 - up), r()])
          const [x, y, z, w] = moved.get(k)
          p.setXYZ(v, p.getX(v) + x, p.getY(v) + y, p.getZ(v) + z)
          c.copy(w * .5 + up > .52 ? snow : rock).lerp(haze, near ? .42 : .64).toArray(ink, v * 3)
        }
        g.setAttribute('color', new BufferAttribute(ink, 3))
        const m = own(new Mesh(g, peak)); m.position.set(Math.sin(a) * d, h / 2 - 14, Math.cos(a) * d)
      }
    } else {
      for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283, d = 210 + 90 * Math.abs(Math.sin(i * 4.1)), h = 14 + 44 * Math.abs(Math.sin(i * 2.7 + map.seed)) ** 2; far(Math.sin(a) * d, Math.cos(a) * d, [[0, h / 2, 0, 18 + 14 * Math.abs(Math.sin(i * 9)), h, 18]], 0) }
    }
  }

  resize() {
    const w = innerWidth, h = innerHeight
    this.ratio = Math.min(devicePixelRatio || 1, 2) * this.scale
    this.renderer.setPixelRatio(this.ratio)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = this.ownCamera.aspect = w / h
  }
  // Fewer pixels when a phone cannot keep up, and more again when it can.
  keepUp(ms) {
    if (ms > 200) return
    this.pace += (ms - this.pace) * .04
    this.calm = (this.calm || 0) + ms
    if (this.calm < 2500) return
    const was = this.scale
    if (this.pace > 23 && this.scale > .5) this.scale = Math.max(.5, this.scale * .85)
    else if (this.pace < 17.5 && this.scale < this.best) this.scale = Math.min(this.best, this.scale * 1.08)
    if (this.scale !== was) { this.calm = 0; this.resize() }
  }

  // A picture of a gun from the side, for the menu.
  portrait(key) {
    const w = 320, h = 92, scene = new Scene(), at = gunMesh(key, this.skin), long = -at.at.muzzle[2] + (at.at.small ? .12 : .4), cam = new PerspectiveCamera(20, w / h, .1, 20), t = new WebGLRenderTarget(w, h, { samples: 4 }), sun = new DirectionalLight('#fff0dc', 3.4)
    sun.position.set(2, 4, 3)
    scene.add(at, sun, new HemisphereLight('#dfeaf2', '#8a8f8a', 3.2))
    at.rotation.y = -Math.PI / 2
    cam.position.set((-at.at.muzzle[2] - (at.at.small ? .06 : .36)) / 2, .02, Math.max(long / 2 / Math.tan(.176) / (w / h) * 1.1, .75))
    const r = this.renderer, px = new Uint8Array(w * h * 4), c = document.createElement('canvas')
    r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(); r.render(scene, cam)
    r.readRenderTargetPixels(t, 0, 0, w, h, px)
    r.setRenderTarget(null); t.dispose()
    c.width = w; c.height = h
    const g = c.getContext('2d'), d = g.createImageData(w, h)
    // Tone and gamma are for the screen only, so here by hand, and upside down.
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4; for (let k = 0; k < 3; k++) d.data[o + k] = 255 * Math.min(1, (px[i + k] / 255) ** .4545 * 1.15); d.data[o + 3] = px[i + 3] }
    g.putImageData(d, 0, 0)
    return c
  }

  // A new match: everyone from the last one goes.
  clear() {
    for (const s of this.people.values()) this.drop(s)
    this.people.clear()
    for (const m of [...this.packs.values(), ...this.balls.values()]) this.scene.remove(m)
    this.packs.clear(); this.balls.clear()
    this.fx.clear()
    this.held = null
    if (this.ring) { this.scene.remove(this.ring); this.ring.geometry.dispose(); this.ring = null }
  }
  drop(s) { this.scene.remove(s.root, s.shade); s.skin.dispose(); if (s.name) { this.scene.remove(s.name); s.name.material.map.dispose(); s.name.material.dispose() } }

  // Each soldier has their own, with the light of where they stand.
  cloth() {
    const m = this.skin.clone(), u = m.userData = { sunny: { value: 1 }, room: { value: 1 } }
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u, { skyLow: this.air.skyLow })
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float sunny, room; uniform vec3 skyLow;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= sunny; reflectedLight.indirectDiffuse *= .42 + .58 * room; reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1., .82, .58) * (1. - room) * .32;
        float rim = pow(1. - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.), 3.); reflectedLight.indirectDiffuse += skyLow * rim * (.1 + .22 * room);`)
    }
    m.customProgramCacheKey = () => 'cloth'
    return m
  }

  person(f, p) {
    let s = this.people.get(p.id)
    if (s && s.team === p.team && s.look === p.look) return s
    if (s) this.drop(s)
    s = new Soldier(p, this.cloth())
    Object.assign(s, { team: p.team, look: p.look, gone: 0 })
    this.scene.add(s.root)
    s.shade = new Mesh(this.blobShape ??= new PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2), this.blob)
    this.scene.add(s.shade)
    if (f.rules.teams && f.me && p.team === f.me.team && p !== f.me) {
      s.name = new Sprite(new SpriteMaterial({ map: label(p.name, TEAMS[p.team].color), depthTest: false, transparent: true, sizeAttenuation: false, fog: false }))
      s.name.scale.set(.17, .0425, 1)
      s.name.renderOrder = 8
      this.scene.add(s.name)
    }
    this.people.set(p.id, s)
    return s
  }

  crew(f, k, dt) {
    for (const p of f.soldiers) {
      const s = this.person(f, p), me = p === f.me
      const x = lerp(p.ox ?? p.x, p.x, k), y = lerp(p.oy ?? p.y, p.y, k), z = lerp(p.oz ?? p.z, p.z, k)
      if (!p.life) { s.root.visible = s.shade.visible = false; if (s.name) s.name.visible = false; continue }
      s.gone = p.alive ? 0 : s.gone + dt
      s.root.visible = me ? !p.alive && !p.drowned : s.gone < 2.9 && y > this.map.drowned
      s.shade.visible = s.root.visible
      if (s.name) s.name.visible = p.alive && f.me.alive
      if (!s.root.visible) continue
      this.roomy(p)
      const u = s.skin.userData, k2 = Math.min(1, dt * 8)
      u.sunny.value += (p.sunny - u.sunny.value) * k2; u.room.value += (p.room - u.room.value) * k2
      s.hold((p.guns[p.held] || { key: 'mako' }).key)
      s.show({ x, y, z, vx: p.vx, vy: p.vy, vz: p.vz, yaw: p.yaw, pitch: p.pitch, low: p.low, ground: p.ground, alive: p.alive, climbs: p.climbs, loads: p.load > 0, runs: p.running }, dt)
      if (s.name) s.name.position.set(x, y + 2.15 - p.low * .5, z)
      if (!(this.frames % 4)) s.floor = this.world.under(x, y + .3, z, .1)
      s.shade.position.set(x, (s.floor ?? y) + .02, z)
      if (s.gone > 2.2) s.root.position.y -= (s.gone - 2.2) * .8
    }
    for (const [id, s] of this.people) if (!f.soldiers.some(p => p.id === id)) { this.drop(s); this.people.delete(id) }
  }

  // The edge of the middle, in the color of who holds it.
  zone(f) {
    const { x, z } = f.map.middle
    if (!this.ring) {
      const g = new BufferGeometry(), p = [], u = []
      const c = [[-x, -z], [x, -z], [x, z], [-x, z]], idx = []
      c.forEach((a, i) => { const b = c[(i + 1) % 4], k = i * 4; p.push(a[0], .02, a[1], b[0], .02, b[1], b[0], 2.4, b[1], a[0], 2.4, a[1]); u.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(k, k + 1, k + 2, k, k + 2, k + 3) })
      g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(u), 2)); g.setIndex(idx)
      this.ring = new Mesh(g, this.ringLook ??= new ShaderMaterial({ transparent: true, depthWrite: false, side: 2, uniforms: { t: this.air.t, ink: { value: new Color() } }, vertexShader: 'varying vec2 at; varying vec3 p; void main() { at = uv; p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 ink; uniform float t; varying vec2 at; varying vec3 p; void main() { float s = step(.5, fract((p.x + p.z) * .5 + p.y * .5 - t * .2)); float a = pow(1. - at.y, 2.6) * (.14 + .12 * s) + smoothstep(.04, .0, at.y) * .6; gl_FragColor = vec4(ink, a); }' }))
      this.ring.renderOrder = 3
      this.scene.add(this.ring)
    }
    this.ringLook.uniforms.ink.value.set(f.holds === 1 || f.holds === 2 ? TEAMS[f.holds].color : f.holds === 3 ? '#ffd54a' : '#e8eef0')
  }

  things(f, dt) {
    if (f.mode === 'hold') this.zone(f)
    const packs = f.packs.filter(k => !k.away)
    for (const k of packs) {
      let m = this.packs.get(k.id)
      if (!m) {
        m = new Group()
        const a = new Mesh(new BoxGeometry(.42, .26, .3), this.packLook ??= new MeshLambertMaterial({ color: '#5c6b3c', emissive: '#a4e05a', emissiveIntensity: .16 })), b = new Mesh(new BoxGeometry(.44, .07, .1), this.packMark ??= new MeshBasicMaterial({ color: '#f3f0dd' })), c = b.clone()
        c.rotation.y = Math.PI / 2; c.scale.x = .7
        b.position.y = c.position.y = .1
        m.add(a, b, c)
        if (k.big) { m.scale.setScalar(1.75); a.material = this.bigLook ??= new MeshLambertMaterial({ color: '#c98a2a', emissive: '#ffb84d', emissiveIntensity: .35 }) }
        this.packs.set(k.id, m)
        this.scene.add(m)
      }
      m.position.set(k.x, k.y + .35 + Math.sin(this.time * 2.6 + k.id) * .07, k.z)
      m.rotation.y = this.time * 1.4
    }
    for (const [id, m] of this.packs) if (!packs.some(k => k.id === id)) { this.scene.remove(m); this.packs.delete(id) }
    for (const n of f.nades) {
      let m = this.balls.get(n.id)
      if (!m) { m = new Mesh(this.ballShape ??= new SphereGeometry(.075, 10, 8), this.ballLook ??= new MeshLambertMaterial({ color: '#4b5a34' })); this.balls.set(n.id, m); this.scene.add(m) }
      m.position.set(n.x, n.y, n.z)
      if (Math.random() < .4) this.fx.dot({ x: n.x, y: n.y, z: n.z, r: .8, g: .8, b: .8, a: .18, size: .04, grow: .2, life: .4 })
      if (n.left < 1.2 && Math.sin(n.left * 28) > 0) this.fx.dot({ x: n.x, y: n.y + .08, z: n.z, r: 1, g: .2, b: .1, size: .13, life: .03, glow: 1 })
    }
    for (const [id, m] of this.balls) if (!f.nades.some(k => k.id === id)) { this.scene.remove(m); this.balls.delete(id) }
  }

  // The own gun, held by the own hands.
  gunner(f, p, dt, turned) {
    const key = p.guns[p.held]?.key || 'knife', at = gunShape(key), who = `${key}/${p.team}/${p.look}`
    if (this.held !== who) {
      this.held = who
      this.hands.clear()
      this.gun = gunMesh(key, this.skin)
      this.right = new Mesh(armShape(p.team, p.look, false), this.skin)
      this.left = new Mesh(armShape(p.team, p.look, true), this.skin)
      this.gun.add(this.right)
      if (at.left) this.gun.add(this.left)
      if (at.hole) { this.dot.position.set(...at.hole); this.gun.add(this.dot) }
      this.flashOwn.position.set(...at.muzzle)
      this.gun.add(this.flashOwn)
      this.hands.add(this.gun)
      this.shots = p.shots
    }
    const w = f.gun(p), speed = p.ground ? Math.hypot(p.vx, p.vz) : 0
    this.bob += dt * (speed * 1.75 + .9)
    if (p.shots !== this.shots) {
      this.shots = p.shots
      this.kick = Math.min(1.5, this.kick + (w.melee ? 0 : .55 + w.kick[0] * .3))
      if (!w.melee) { this.flashFor = .045; this.flashOwn.material.rotation = Math.random() * 6; this.flashOwn.scale.setScalar((w.pellets > 1 || w.scope ? .5 : .32) * (.8 + Math.random() * .4)) }
      this.shotFor = 0
    }
    this.shotFor = (this.shotFor || 0) + dt
    this.kick *= Math.exp(-dt * 15)
    this.swing = Math.max(0, (this.swing || 0) - dt * 3.4)
    this.flashFor = (this.flashFor || 0) - dt
    this.flashOwn.visible = this.flashFor > 0
    this.sway.x += (clamp(turned.x * 1.4, -.05, .05) - this.sway.x) * Math.min(1, dt * 12)
    this.sway.y += (clamp(turned.y * 1.4, -.05, .05) - this.sway.y) * Math.min(1, dt * 12)
    const a = p.aim * p.aim * (3 - 2 * p.aim), g = this.gun, b = (1 - a * .93), m = Math.min(1, speed / 5.2) * b
    const run = this.run = lerp(this.run || 0, p.running ? 1 : 0, Math.min(1, dt * 10)), up = clamp(p.up / w.draw, 0, 1), up2 = up * up
    const load = p.load > 0 ? 1 - p.load / w.reload : 0, dip = p.load > 0 ? Math.min(1, load * 7, (1 - load) * 6) : 0
    const narrow = innerWidth < innerHeight ? .07 : 0
    g.position.set(
      lerp(at.small ? .15 : .155, 0, a) - narrow * (1 - a) + Math.cos(this.bob) * .009 * m - this.sway.x * b * .5 - run * .04,
      lerp(at.small ? -.15 : -.165, -at.sight, a) + Math.abs(Math.sin(this.bob)) * -.011 * m + this.sway.y * b * .5 - up2 * .3 - dip * .05 - run * .06 - (p.lift || 0) * .1,
      lerp(at.small ? -.42 : -.36, -at.eye, a) + this.kick * .035)
    g.rotation.set(this.kick * .05 * (1 - a * .75) - up2 * .7 + dip * .34 - run * .3 + this.sway.y * b, this.sway.x * b + run * .75 - dip * .2, -dip * .42 + run * .1 + Math.cos(this.bob) * .012 * m)
    if (this.swing > 0) { const s = Math.sin((1 - this.swing) * Math.PI); g.position.z -= s * .26; g.position.x -= s * .15; g.position.y += s * .07; g.rotation.y += s * .7; g.rotation.x += s * .1 }
    if (at.left) {
      const l = at.left, out = load > .18 && load < .62 ? Math.sin((load - .18) / .44 * Math.PI) : 0, goes = p.load > 0 && !at.pump ? clamp(Math.min(load * 9, (1 - load) * 6), 0, 1) : 0
      const pump = at.pump && !p.load && this.shotFor > .2 && this.shotFor < .55 ? Math.sin((this.shotFor - .2) / .35 * Math.PI) * .09 : at.pump && p.load > 0 ? Math.abs(Math.sin(load * 22)) * .05 : 0
      this.left.position.set(lerp(l[0], 0, goes), lerp(l[1], -.14, goes) - out * .17, lerp(l[2], -.12, goes) + out * .1 + pump)
      if (g.mag) { g.mag.position.y = at.pump ? 0 : -out * .2; g.mag.position.z = at.pump ? pump : out * .05 }
    }
    this.dot.visible = !!at.hole && a > .55
    this.hands.visible = !(w.scope && a > .93)
    // In the shade the gun is in the shade too.
    if (!(this.frames % 6)) this.lit = this.world.ray(p.x, p.y + 1.5, p.z, ...this.air.sun.value.toArray(), 90) >= 90 ? 1 : 0
    this.ownSun.intensity += ((this.lit ? this.mood.power * .75 : .2) - this.ownSun.intensity) * Math.min(1, dt * 7)
    this.ownDome.intensity += (this.mood.fill * .8 * (.45 + .55 * this.roomy(p)) - this.ownDome.intensity) * Math.min(1, dt * 4)
  }

  // How much sky is above someone, by a few looks up. Every now and then.
  roomy(p) {
    if (p.roomAt === undefined || this.frames - p.roomAt > 14) { p.roomAt = this.frames + (Math.random() * 6 | 0); let n = 0; for (const [x, y, z] of [[0, 1, 0], [.7, .7, 0], [-.7, .7, 0], [0, .7, .7], [0, .7, -.7]]) if (this.world.ray(p.x, p.y + 1.5, p.z, x, y, z, 30) >= 30) n++; p.room = n / 5; p.sunny = this.world.ray(p.x, p.y + 1.3, p.z, ...this.air.sun.value.toArray(), 90) >= 90 ? 1 : 0 }
    return p.room
  }

  // look: { yaw, pitch } of the one who plays, k: how far between two steps.
  frame(f, look, k, dt) {
    this.frames = (this.frames || 0) + 1
    this.time += dt
    const cam = this.camera, p = f?.me
    let zoom = 1, hands = false
    this.shake *= Math.exp(-dt * 7)
    if (p && p.life && f) {
      const x = lerp(p.ox ?? p.x, p.x, k), y = lerp(p.oy ?? p.y, p.y, k), z = lerp(p.oz ?? p.z, p.z, k)
      p.lift = (p.lift || 0) * Math.exp(-dt * 13)
      if (Math.abs(p.lift) > 1) p.lift = 0
      if (p.alive) {
        hands = true
        const w = f.gun(p), a = p.aim * p.aim * (3 - 2 * p.aim), m = Math.min(1, Math.hypot(p.vx, p.vz) / 5) * (p.ground ? 1 : 0) * (1 - a)
        zoom = lerp(1, w.zoom, a)
        cam.position.set(x, y + eye(p) - p.lift + Math.sin(this.bob * 2) * .014 * m, z)
        cam.rotation.set(look.pitch + p.ky + (Math.random() - .5) * this.shake, look.yaw + p.kx + (Math.random() - .5) * this.shake, 0, 'YXZ')
        this.over = 0
        this.gunner(f, p, dt, { x: turn(this.lastYaw ?? look.yaw, look.yaw), y: look.pitch - (this.lastPitch ?? look.pitch) })
        this.lastYaw = look.yaw; this.lastPitch = look.pitch
        this.deathYaw = look.yaw
      } else {
        // From behind and above, turning to who it was.
        const by = f.find(p.killer)
        if (by && by !== p) this.deathYaw += turn(this.deathYaw, yawTo(by.x - x, by.z - z)) * Math.min(1, dt * 3)
        this.over = Math.min(1, (this.over || 0) + dt * 2)
        const [ax, , az] = ahead(this.deathYaw || 0, 0), h = Math.max(y, this.map.drowned) + 1.2, d = [-ax * .8, .6, -az * .8], far = Math.max(.3, this.world.ray(x, h, z, ...d, 3.6 * this.over + .4) - .25)
        cam.position.set(x + d[0] * far, h + d[1] * far, z + d[2] * far)
        cam.rotation.set(-.42, this.deathYaw || 0, 0, 'YXZ')
      }
    } else {
      // Behind the menu: around the map.
      const a = this.time * .035 + 2.2, m = this.map
      cam.position.set(Math.sin(a) * (m.long * .82 + 8), 17 + Math.sin(a * 2.3) * 4, Math.cos(a) * (m.wide * .8 + (m.site === 'bridge' ? 4 : 14)))
      cam.lookAt(0, m.site === 'bridge' ? -1 : 2, 0)
    }
    // Wide screens are measured by their height, narrow ones by their width.
    const base = this.fov * Math.PI / 180, asp = cam.aspect, tall = 2 * Math.atan(Math.tan(base / 2) / Math.max(asp, .62) / (asp > 1.78 ? 1 : 1))
    cam.fov = 2 * Math.atan(Math.tan(Math.min(tall, 1.75) / 2) / zoom) * 180 / Math.PI
    cam.updateProjectionMatrix()
    this.ownCamera.fov = innerWidth < innerHeight ? 68 : 52
    this.ownCamera.updateProjectionMatrix()
    this.dome.position.copy(cam.position)
    this.air.t.value = this.time
    if (this.map.flare) this.fx.flare(...this.map.flare, dt)
    if (f) { this.crew(f, k, dt); this.things(f, dt) }
    this.fx.frame(dt, cam.position)
    const r = this.renderer
    r.clear()
    r.render(this.scene, cam)
    if (hands) { r.clearDepth(); r.render(this.own, this.ownCamera) }
  }

  // Something happened in the field.
  event(f, e) {
    const fx = this.fx
    if (e.e === 'shot') {
      const p = f.find(e.p), me = p === f.me, s = this.people.get(e.p)
      let from = e.o
      if (me) { const a = f.gun(p).scope && p.aim > .9; const r = ahead(p.yaw - Math.PI / 2, 0); from = a ? e.o : [e.o[0] + r[0] * .12 * (1 - p.aim), e.o[1] - .1, e.o[2] + r[2] * .12 * (1 - p.aim)] }
      else if (s?.gun && s.root.visible) { const m = s.muzzle(this.v); from = [m.x, m.y, m.z]; fx.flash(m.x, m.y, m.z, e.w === 'breaker' || e.w === 'longline' ? 1.7 : 1) }
      for (const [x, y, z, kind] of e.h) {
        fx.ray(from, [x, y, z], me)
        if (kind === 2) fx.blood(x, y, z)
        if (kind === 1) {
          const d = [x - e.o[0], y - e.o[1], z - e.o[2]], l = Math.hypot(...d), o = {}
          this.world.ray(e.o[0], e.o[1], e.o[2], d[0] / l, d[1] / l, d[2] / l, l + .3, o)
          if (o.box) { fx.spark(x, y, z, o.nx, o.ny, o.nz, e.h.length > 3 ? 2 : 5); fx.mark(x, y, z, o.nx, o.ny, o.nz) }
        }
      }
    } else if (e.e === 'stab') { if (e.p === f.me?.id) this.swing = 1 }
    else if (e.e === 'boom') { fx.boom(e.x, e.y, e.z); const d = this.camera.position.distanceTo(this.v.set(e.x, e.y, e.z)); this.shake = Math.max(this.shake, .09 * (1 - d / 24)) }
    else if (e.e === 'splash') fx.splash(e.x, this.map.sea, e.z)
    else if (e.e === 'hurt' && e.p === f.me?.id) this.shake = Math.max(this.shake, .018)
  }

  // Where a point of the world is on the screen, or null.
  spot(x, y, z) {
    const v = this.v.set(x, y, z).project(this.camera)
    return v.z > 1 ? null : { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }
  }
}
