// What one sees. Takes a Field and draws it, and changes nothing in it.
import { Scene, PerspectiveCamera, WebGLRenderer, BufferGeometry, BufferAttribute, Mesh, MeshLambertMaterial, MeshBasicMaterial, ShaderMaterial, DirectionalLight, HemisphereLight, Group, Color, Vector3, Fog, PlaneGeometry, SphereGeometry, BoxGeometry, Sprite, SpriteMaterial, BackSide, ACESFilmicToneMapping, PCFShadowMap, WebGLRenderTarget, RepeatWrapping, AdditiveBlending } from './lib/three.js'
import { World, eye } from './physics.js'
import { shapes, print } from './mesh.js'
import { materials, helipad, sign, label, blob } from './textures.js'
import { Soldier, gunMesh, gunShape, armShape } from './models.js'
import { Fx } from './fx.js'
import { clamp, lerp, ahead, TEAMS, turn, yawTo } from './shared.js'

const SUN = new Vector3(-.62, .6, .5).normalize(), HAZE = '#b7cdd6'
const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`
const SKY = `
vec3 sky(vec3 d) { float h = max(d.y, 0.); vec3 c = mix(vec3(.60, .74, .80), vec3(.13, .34, .60), pow(h, .52)); float s = max(dot(d, sun), 0.);
  c += vec3(1., .72, .42) * (pow(s, 6.) * .16 + pow(s, 60.) * .3); return c; }`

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
    this.scene.fog = new Fog(HAZE, 60, 420)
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

  async load(map) {
    const world = this.world = new World(map), all = shapes(map, world), scene = this.scene
    this.map = map
    const texture = materials()
    let light = null
    try {
      const r = await fetch(new URL('./oilrig.light', import.meta.url))
      if (r.ok) light = new Uint8Array(await r.arrayBuffer())
      if (light && new DataView(light.buffer).getInt32(0) !== print(all)) { console.warn('oilrig.light is from another map, run tools/bake.mjs'); light = null }
    } catch { }
    let at = 4
    this.solid = new Group()
    for (const k of Object.keys(all).sort()) {
      const s = all[k], g = new BufferGeometry(), bake = new Uint8Array(s.n * 2)
      if (light) bake.set(light.subarray(at, at + s.n * 2)); else for (let i = 0; i < s.n; i++) { bake[i * 2] = 170; bake[i * 2 + 1] = 20 }
      at += s.n * 2
      g.setAttribute('position', new BufferAttribute(new Float32Array(s.pos), 3))
      g.setAttribute('normal', new BufferAttribute(new Float32Array(s.nor), 3))
      g.setAttribute('uv', new BufferAttribute(new Float32Array(s.uv), 2))
      g.setAttribute('color', new BufferAttribute(new Float32Array(s.col), 3))
      g.setAttribute('bake', new BufferAttribute(bake, 2, true))
      g.setIndex(s.idx)
      const m = new Mesh(g, this.surface(k, texture[k]?.[0]))
      m.castShadow = m.receiveShadow = k !== 'glow'
      this.solid.add(m)
    }
    scene.add(this.solid)

    const sun = new DirectionalLight('#ffe4c0', 3.5), t = sun.shadow
    sun.position.copy(SUN).multiplyScalar(120)
    sun.castShadow = true
    const size = Math.min(this.renderer.capabilities.maxTextureSize, matchMedia('(pointer: coarse)').matches ? 2048 : 4096)
    t.mapSize.set(size, size)
    Object.assign(t.camera, { left: -64, right: 64, top: 46, bottom: -46, near: 10, far: 240 })
    t.bias = -.0006
    t.normalBias = .06
    scene.add(sun, sun.target, new HemisphereLight('#c9dcea', '#7f8784', 3.3))
    this.renderer.shadowMap.needsUpdate = true

    this.own.add(this.ownSun = new DirectionalLight('#ffe2b8', 2.6), new HemisphereLight('#c5dcea', '#6b6f6a', 2.2))
    this.ownSun.position.set(-.5, 1, .6)
    this.skin = new MeshLambertMaterial({ vertexColors: true, emissive: '#ffffff', emissiveIntensity: .012 })
    this.heavens()
    this.sea()
    this.details(map)
    this.fx = new Fx(scene)
    this.blob = new MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    this.hands = new Group()
    this.own.add(this.hands)
    this.dot = new Mesh(new SphereGeometry(.0017, 8, 6), new MeshBasicMaterial({ color: '#ff3a22', toneMapped: false, depthTest: false }))
    this.dot.renderOrder = 9
    this.flashOwn = new Sprite(new SpriteMaterial({ map: this.glowMap(), blending: AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }))
    this.flashOwn.visible = false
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

  surface(kind, map) {
    if (kind === 'glow') return new MeshBasicMaterial({ color: '#fff3d2', toneMapped: false })
    const m = new MeshLambertMaterial({ map: map || null, vertexColors: true })
    if (kind === 'screen') { m.emissive = new Color('#4fc3ff'); m.emissiveIntensity = .8 }
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 bake; varying vec2 vBake;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBake = bake;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vBake;').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= .2 + .95 * vBake.x * (.6 + .4 * vBake.x);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1., .84, .62) * vBake.y * 3.6;`)
    }
    return m
  }

  heavens() {
    // Painted once with all its clouds, then it is only a picture.
    const target = new WebGLRenderTarget(2048, 512, { depthBuffer: false }), scene = new Scene(), cam = new PerspectiveCamera()
    target.texture.wrapS = RepeatWrapping
    const mat = new ShaderMaterial({ uniforms: { sun: { value: SUN } }, vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `precision highp float; varying vec2 at; uniform vec3 sun; ${NOISE} ${SKY}
      float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 6; i++) { v += a * noise(p); p = p * 2.03 + 17.; a *= .5; } return v; }
      void main() { float a = at.x * 6.28318, h = at.y * at.y * 1.5708; vec3 d = vec3(sin(a) * cos(h), sin(h), cos(a) * cos(h)); vec3 c = sky(d);
        vec2 p = d.xz / (d.y + .16) * 1.5; float n = fbm(p + fbm(p * .7) * .8), k = smoothstep(.46, .8, n) * smoothstep(.0, .14, d.y); float lit = smoothstep(.9, .4, fbm(p + sun.xz * .35));
        vec3 cloud = mix(vec3(.50, .57, .64), vec3(1., .95, .88), lit); c = mix(c, cloud, k * .85);
        float s = dot(d, sun); c += vec3(1., .9, .7) * smoothstep(.9994, .9998, s) * 2.; gl_FragColor = vec4(c, 1.); }` })
    const quad = new Mesh(new PlaneGeometry(2, 2), mat)
    quad.frustumCulled = false
    scene.add(quad)
    const tone = this.renderer.toneMapping
    this.renderer.setRenderTarget(target)
    this.renderer.render(scene, cam)
    this.renderer.setRenderTarget(null)
    this.renderer.toneMapping = tone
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
    const mat = this.water = new ShaderMaterial({ uniforms: { t: { value: 0 }, sun: { value: SUN }, haze: { value: new Color(HAZE) } },
      vertexShader: 'varying vec3 p; void main() { vec4 w = modelMatrix * vec4(position, 1.); p = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `precision highp float; varying vec3 p; uniform float t; uniform vec3 sun, haze; ${NOISE} ${SKY}
      float wave(vec2 q) { return noise(q * .16 + t * vec2(.22, .13)) * 1.7 + noise(q * .43 - t * vec2(.2, .34)) * .8 + noise(q * 1.25 + t * vec2(.5, -.3)) * .3; }
      void main() { vec3 v = cameraPosition - p; float far = length(v); v /= far; vec2 q = p.xz; float e = .25 + far * .006, h = wave(q);
        vec3 n = normalize(vec3((h - wave(q + vec2(e, 0.))) / e, 1.5 + far * .012, (h - wave(q + vec2(0., e))) / e));
        float f = .03 + .97 * pow(1. - max(dot(n, v), 0.), 5.); vec3 r = reflect(-v, n); r.y = abs(r.y);
        vec3 deep = mix(vec3(.012, .085, .12), vec3(.03, .20, .23), smoothstep(1., 2.3, h)); vec3 c = mix(deep, sky(r) * .85, clamp(f, 0., .85));
        c += vec3(1., .8, .5) * pow(max(dot(r, sun), 0.), 220.) * 2.4; c = mix(c, vec3(.75, .84, .86), smoothstep(2.12, 2.6, h) * .4 * smoothstep(220., 20., far));
        c = mix(c, vec3(.60, .74, .80), smoothstep(120., 1000., far)); gl_FragColor = vec4(c, 1.); \n#include <colorspace_fragment>\n }` })
    const m = new Mesh(new PlaneGeometry(2400, 2400), mat)
    m.rotation.x = -Math.PI / 2
    m.position.y = this.map.sea
    m.renderOrder = -4
    this.scene.add(m)
  }

  details(map) {
    for (const s of map.signs) {
      const m = new Mesh(new PlaneGeometry(s.w, s.h), new MeshLambertMaterial({ map: sign(s) }))
      m.position.set(s.x, s.y, s.z)
      m.rotation.y = { n: Math.PI, s: 0, e: Math.PI / 2, w: -Math.PI / 2 }[s.face]
      m.position.addScaledVector(new Vector3(0, 0, 1).applyEuler(m.rotation), .06)
      this.scene.add(m)
    }
    const pad = new Mesh(new PlaneGeometry(11, 11), new MeshLambertMaterial({ map: helipad(), transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, depthWrite: false }))
    pad.rotation.x = -Math.PI / 2
    pad.position.set(35, 4.01, 23.4)
    pad.receiveShadow = true
    this.scene.add(pad)
    // Others far away, and a ship.
    const gray = new MeshBasicMaterial({ color: '#8fa9b5', fog: false }), far = (x, z, l) => { const g = new Group(); for (const [a, b, c, w, h, d] of l) { const m = new Mesh(new BoxGeometry(w, h, d), gray); m.position.set(a, b, c); g.add(m) } g.position.set(x, map.sea, z); this.scene.add(g); return g }
    const rig = [[0, 22, 0, 60, 7, 30], [-20, 9, 0, 5, 20, 5], [20, 9, 0, 5, 20, 5], [-6, 46, 0, 3, 42, 3], [-6, 34, 0, 8, 18, 8], [18, 31, 0, 18, 11, 16], [-22, 29, 0, 11, 8, 12]]
    far(-420, -560, rig); far(640, -300, rig).scale.setScalar(.8)
    this.ship = far(180, 620, [[0, 4, 0, 96, 9, 14], [-36, 14, 0, 13, 13, 12], [6, 11, 0, 58, 6, 13], [-36, 24, 0, 3, 8, 3]])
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
  }
  drop(s) { this.scene.remove(s.root, s.shade); if (s.name) { this.scene.remove(s.name); s.name.material.map.dispose(); s.name.material.dispose() } }

  person(f, p) {
    let s = this.people.get(p.id)
    if (s && s.team === p.team && s.look === p.look) return s
    if (s) this.drop(s)
    s = new Soldier(p, this.skin)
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
      s.hold((p.guns[p.held] || { key: 'mako' }).key)
      s.show({ x, y, z, vx: p.vx, vy: p.vy, vz: p.vz, yaw: p.yaw, pitch: p.pitch, low: p.low, ground: p.ground, alive: p.alive, climbs: p.climbs, loads: p.load > 0, runs: p.running }, dt)
      if (s.name) s.name.position.set(x, y + 2.15 - p.low * .5, z)
      if (!(this.frames % 4)) s.floor = this.world.under(x, y + .3, z, .1)
      s.shade.position.set(x, (s.floor ?? y) + .02, z)
      if (s.gone > 2.2) s.root.position.y -= (s.gone - 2.2) * .8
    }
    for (const [id, s] of this.people) if (!f.soldiers.some(p => p.id === id)) { this.drop(s); this.people.delete(id) }
  }

  things(f, dt) {
    for (const k of f.packs) {
      let m = this.packs.get(k.id)
      if (!m) {
        m = new Group()
        const a = new Mesh(new BoxGeometry(.42, .26, .3), this.packLook ??= new MeshLambertMaterial({ color: '#5c6b3c', emissive: '#a4e05a', emissiveIntensity: .16 })), b = new Mesh(new BoxGeometry(.44, .07, .1), this.packMark ??= new MeshBasicMaterial({ color: '#f3f0dd' })), c = b.clone()
        c.rotation.y = Math.PI / 2; c.scale.x = .7
        b.position.y = c.position.y = .1
        m.add(a, b, c)
        this.packs.set(k.id, m)
        this.scene.add(m)
      }
      m.position.set(k.x, k.y + .35 + Math.sin(this.time * 2.6 + k.id) * .07, k.z)
      m.rotation.y = this.time * 1.4
    }
    for (const [id, m] of this.packs) if (!f.packs.some(k => k.id === id)) { this.scene.remove(m); this.packs.delete(id) }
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
    if (!(this.frames % 6)) this.lit = this.world.ray(p.x, p.y + 1.5, p.z, SUN.x, SUN.y, SUN.z, 90) >= 90 ? 1 : 0
    this.ownSun.intensity += ((this.lit ? 2.7 : .35) - this.ownSun.intensity) * Math.min(1, dt * 7)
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
      // Behind the menu: around the rig.
      const a = this.time * .035 + 2.2
      cam.position.set(Math.sin(a) * 74, 15 + Math.sin(a * 2.3) * 5, Math.cos(a) * 52)
      cam.lookAt(0, 4.5, 0)
    }
    // Wide screens are measured by their height, narrow ones by their width.
    const base = this.fov * Math.PI / 180, asp = cam.aspect, tall = 2 * Math.atan(Math.tan(base / 2) / Math.max(asp, .62) / (asp > 1.78 ? 1 : 1))
    cam.fov = 2 * Math.atan(Math.tan(Math.min(tall, 1.75) / 2) / zoom) * 180 / Math.PI
    cam.updateProjectionMatrix()
    this.ownCamera.fov = innerWidth < innerHeight ? 68 : 52
    this.ownCamera.updateProjectionMatrix()
    this.dome.position.copy(cam.position)
    this.water.uniforms.t.value = this.time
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
