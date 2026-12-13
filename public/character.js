// Персонажи со скелетом (иерархия костей), руки решаются через IK,
// процедурные анимации: шаг, стрейф, прицел, отдача, перезарядка, смерть.
import * as T from "./three.js"
import * as TX from "./textures.js"
import { item, texture, colors } from "./models.js"
import { gltf } from "./city.js"
import { grenadeMesh } from "./effects.js"
import * as SkeletonUtils from "./lib/jsm/SkeletonUtils.js"
import { RoundedBoxGeometry as RB } from "./lib/jsm/RoundedBoxGeometry.js"
import { STATS, isKnife, ARSENAL } from "./sim.js"
const kindOf = (w) => ARSENAL[w]?.kind || ""
const heavyKick = (w) => ["sniper", "shotgun"].includes(kindOf(w))

const fab = TX.fabric()
const V = (x, y, z) => new T.Vector3(x, y, z)

export const TEAM = [
  { uniform: 0x16274d, vest: 0x0e131c, gear: 0x0d0f13, accent: 0x2fd6ff, boots: 0x111216, cap: 0x101a33 },
  { uniform: 0x2a2521, vest: 0x5e2f15, gear: 0x17130f, accent: 0xff6a1a, boots: 0x2a1d12, cap: 0x3a2a1c },
]
const SKIN_TONES = [0xc8906c, 0x9a6648]

function cloth(color, o = {}) {
  return new T.MeshStandardMaterial({
    color,
    roughness: 0.88,
    normalMap: fab.normalMap,
    normalScale: new T.Vector2(0.7, 0.7),
    ...o,
  })
}
function glowMat(color, k = 2.4) {
  return new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: k, roughness: 0.5 })
}
function mesh(g, m, x = 0, y = 0, z = 0, parent) {
  const o = new T.Mesh(g, m)
  o.position.set(x, y, z)
  o.castShadow = true
  if (parent) parent.add(o)
  return o
}
// сегмент-капсула между двумя точками
function seg(parent, m, a, b, r) {
  const d = new T.Vector3().subVectors(b, a),
    len = d.length(),
    g = new T.CapsuleGeometry(r, Math.max(0.001, len), 3, 7)
  const o = mesh(g, m)
  o.position.copy(a).addScaledVector(d, 0.5)
  o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize())
  parent.add(o)
  return o
}
// кость-конечность: от сустава вниз (−Y) на длину L
function limb(parent, m, r, L, x = 0, y = 0, z = 0) {
  const bone = new T.Group()
  bone.position.set(x, y, z)
  parent.add(bone)
  const g = new T.CapsuleGeometry(r, L - r * 0.6, 3, 9)
  g.translate(0, -L / 2, 0)
  mesh(g, m, 0, 0, 0, bone)
  return bone
}

// --- двухзвенный IK: плечо → локоть → запястье
const _d = V(),
  _p = V(),
  _e = V(),
  _x = V(),
  _y = V(),
  _z = V(),
  _f = V(),
  _m = new T.Matrix4()
export function solveArm(upper, fore, L1, L2, target, pole) {
  const s = upper.position
  _d.subVectors(target, s)
  const dist = Math.min(Math.max(_d.length(), 0.04), L1 + L2 - 0.001)
  _d.normalize()
  const cosA = Math.min(1, Math.max(-1, (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist))),
    a = Math.acos(cosA)
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d))
  if (_p.lengthSq() < 1e-6) _p.set(0, -1, 0)
  _p.normalize()
  _e.copy(s).addScaledVector(_d, Math.cos(a) * L1).addScaledVector(_p, Math.sin(a) * L1)
  _y.subVectors(s, _e).normalize() // локальная +Y смотрит от локтя к плечу
  _x.crossVectors(_p, _d).normalize()
  _z.crossVectors(_x, _y)
  _m.makeBasis(_x, _y, _z)
  upper.quaternion.setFromRotationMatrix(_m)
  _f.subVectors(target, _e).normalize()
  fore.rotation.set(Math.atan2(-_f.dot(_z), -_f.dot(_y)), 0, 0)
}

// --- кисть в перчатке, сжатая вокруг рукояти (ось рукояти = Y)
// Тыльная сторона +X, пальцы обхватывают через −Z. Начало координат — центр рукояти.
export function fist(skin, accent, detail = true) {
  const g = new T.Group(),
    dark = new T.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.6, normalMap: fab.normalMap }),
    back = new T.MeshStandardMaterial({ map: texture(5), roughness: 0.55 }),
    cuffM = new T.MeshStandardMaterial({ color: colors[skin], roughness: 0.5, emissive: colors[skin], emissiveIntensity: skin === 1 || skin === 5 ? 0.6 : 0.05 })
  // ладонь/тыл кисти
  const pg = new T.BoxGeometry(0.03, 0.092, 0.082, 1, 1, 1)
  const uv = pg.attributes.uv
  for (let j = 0; j < uv.count; j++) {
    const u0 = (skin % 2) * 0.5 + 0.17,
      v0 = 1 - (Math.floor(skin / 2) + 0.22) / 3
    uv.setXY(j, u0 + uv.getX(j) * 0.11, v0 - (1 - uv.getY(j)) * 0.17)
  }
  mesh(pg, [back, dark, dark, dark, dark, dark], 0.03, 0, 0.012, g)
  // пальцы
  const r = detail ? 0.0105 : 0.012
  for (let k = 0; k < 4; k++) {
    const y = 0.033 - k * 0.022,
      A = V(0.034, y, -0.026),
      B = V(0.016, y, -0.042),
      C = V(-0.01, y, -0.038),
      D = V(-0.022, y, -0.016)
    seg(g, dark, A, B, r)
    if (detail) {
      seg(g, dark, B, C, r * 0.95)
      seg(g, dark, C, D, r * 0.9)
    } else seg(g, dark, B, D, r)
  }
  // большой палец
  seg(g, dark, V(0.026, 0.032, 0.03), V(0.0, 0.05, 0.026), 0.012)
  seg(g, dark, V(0.0, 0.05, 0.026), V(-0.02, 0.042, 0.006), 0.011)
  // костяшки — защитная накладка
  mesh(new T.BoxGeometry(0.012, 0.08, 0.03), cuffM, 0.046, 0.0, -0.02, g)
  // манжета
  const cuff = mesh(new T.CylinderGeometry(0.036, 0.04, 0.05, 12), dark, 0.024, -0.062, 0.04, g)
  cuff.rotation.x = -0.75
  const strap = mesh(new T.CylinderGeometry(0.041, 0.041, 0.014, 12), cuffM, 0.024, -0.07, 0.048, g)
  strap.rotation.x = -0.75
  g.userData.wrist = V(0.024, -0.085, 0.06)
  return g
}

// ---------- Боец: скелетная модель Quaternius (CC0) с анимациями
let BASE = null
const FIX = { scale: 1, y: 0, turn: 0 }
const san = (n) => n.replace(/[\[\]\.:\/]/g, "").replace(/\s/g, "_")
const LOWER = /^(DEF-hips|DEF-thigh|DEF-shin|DEF-foot|DEF-toe|root)/
export async function loadSoldier() {
  BASE = await gltf.loadAsync("assets/soldier.glb")
  // калибровка: рост 1.86 м, ступни на земле, взгляд в −Z
  const probe = SkeletonUtils.clone(BASE.scene),
    wrap = new T.Group()
  wrap.add(probe)
  const mixer = new T.AnimationMixer(probe)
  mixer.clipAction(BASE.animations.find((a) => a.name === "Idle_Loop")).play()
  mixer.update(0)
  wrap.updateMatrixWorld(true)
  const bone = (n) => probe.getObjectByName(san(n)),
    head = bone("DEF-head").getWorldPosition(V()),
    toe = bone("DEF-toe.L").getWorldPosition(V()),
    foot = bone("DEF-foot.L").getWorldPosition(V()),
    low = Math.min(toe.y, foot.y)
  FIX.scale = 1.62 / Math.max(0.5, head.y - low)
  FIX.y = -low * FIX.scale + 0.02
  const fwd = V().subVectors(toe, foot).setY(0).normalize()
  FIX.turn = Math.PI - Math.atan2(fwd.x, fwd.z) // повернуть так, чтобы вперёд было −Z
  alignLocomotion(probe, wrap, mixer)
}
// В наборе анимаций бег/ходьба/присед записаны с корпусом, развёрнутым
// на 40–60° относительно стойки. При смешивании тело «крутилось как юла».
// Выравниваем таз каждой такой анимации по направлению стойки.
function alignLocomotion(probe, wrap, mixer) {
  mixer.stopAllAction()
  const bone = (n) => probe.getObjectByName(san(n)),
    hips = bone("DEF-hips"),
    facing = (clip) => {
      const a = mixer.clipAction(clip)
      a.reset().setEffectiveWeight(1).play()
      let sx = 0,
        sz = 0
      for (let k = 0; k < 12; k++) {
        a.time = (clip.duration * k) / 12
        mixer.update(0)
        wrap.updateMatrixWorld(true)
        const lr = bone("DEF-thigh.R").getWorldPosition(V()).sub(bone("DEF-thigh.L").getWorldPosition(V())),
          ang = Math.atan2(lr.x, lr.z)
        sx += Math.cos(ang)
        sz += Math.sin(ang)
      }
      a.stop()
      return Math.atan2(sz, sx)
    }
  const clip = (n) => BASE.animations.find((c) => c.name === n),
    ref = facing(clip("Idle_Loop")),
    P = hips.parent.getWorldQuaternion(new T.Quaternion()),
    axis = V(0, 1, 0).applyQuaternion(P.clone().invert()).normalize()
  for (const n of ["Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop", "Crouch_Idle_Loop", "Crouch_Fwd_Loop", "Jump_Loop"]) {
    const c = clip(n)
    if (!c) continue
    let d = facing(c) - ref
    d = Math.atan2(Math.sin(d), Math.cos(d))
    if (Math.abs(d) < 0.03) continue
    const C = new T.Quaternion().setFromAxisAngle(axis, -d),
      q = new T.Quaternion(),
      p = V()
    for (const t of c.tracks) {
      if (t.name === san("DEF-hips") + ".quaternion") {
        for (let i = 0; i < t.values.length; i += 4) {
          q.fromArray(t.values, i).premultiply(C).toArray(t.values, i)
        }
      } else if (t.name === san("DEF-hips") + ".position") {
        for (let i = 0; i < t.values.length; i += 3) p.fromArray(t.values, i).applyQuaternion(C).toArray(t.values, i)
      }
    }
    FIX.aligned = (FIX.aligned || []).concat([n + ":" + Math.round((d * 180) / Math.PI)])
  }
}
export const soldierFix = FIX
if (typeof window !== "undefined") window.__soldierFix = FIX
function filtered(name, re, keep) {
  const c = BASE.animations.find((a) => a.name === name).clone()
  c.tracks = c.tracks.filter((t) => re.test(t.name) === keep)
  c.name = name + (keep ? "_lo" : "_up")
  return c
}
const geoCache = {}
function teamGeometry(src, side, skeleton) {
  const key = src.uuid + side
  if (geoCache[key]) return geoCache[key]
  const g = src.clone(),
    si = g.attributes.skinIndex,
    sw = g.attributes.skinWeight,
    col = new Float32Array(si.count * 3),
    camo = new Float32Array(si.count),
    t = TEAM[side],
    C = (h) => new T.Color(h),
    uni = C(t.uniform),
    glove = C(0x1d1f23),
    boot = C(t.boots),
    mask = C(side ? 0x3a3428 : 0x15181e),
    skin = C(0xb98466)
  for (let i = 0; i < si.count; i++) {
    let best = 0,
      bw = -1
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k)
      if (w > bw) {
        bw = w
        best = si.getComponent(i, k)
      }
    }
    const n = skeleton.bones[best]?.name || ""
    let c = uni
    if (/hand|f_|thumb/.test(n)) c = glove
    else if (/foot|toe/.test(n)) c = boot
    else if (/head/.test(n)) c = side ? skin : mask
    else if (/neck/.test(n)) c = mask
    col[i * 3] = c.r
    col[i * 3 + 1] = c.g
    col[i * 3 + 2] = c.b
    camo[i] = c === uni ? 1 : 0
  }
  g.setAttribute("color", new T.BufferAttribute(col, 3))
  g.setAttribute("camo", new T.BufferAttribute(camo, 1))
  return (geoCache[key] = g)
}
// камуфляж без UV: пятна по координатам модели, только на форме
function camoMat(o) {
  const m = new T.MeshStandardMaterial(o)
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float camo;varying float vCamo;varying vec3 vObj;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCamo=camo;vObj=position;")
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying float vCamo;varying vec3 vObj;
float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
if(vCamo>.5){vec3 q=vObj*9.;float a=n3(q)*.65+n3(q*2.3)*.35,b=n3(q*1.7+7.3)*.6+n3(q*3.9)*.4;
float dark=smoothstep(.56,.6,a),light=smoothstep(.62,.66,b)*(1.-dark);
diffuseColor.rgb*=mix(1.,.5,dark)*mix(1.,1.45,light)*(.93+.14*n3(vObj*60.));}`,
      )
  }
  return m
}
const _q = new T.Quaternion(),
  _q2 = new T.Quaternion(),
  _v1 = V(),
  _v2 = V(),
  _v3 = V(),
  _v4 = V()
// поворот кости так, чтобы направление from (мир) стало to (мир)
// Микшер не перезаписывает кость, если значение анимации не изменилось (статичная поза
// прицеливания). Наши доводки (IK рук, поворот корпуса) тогда копились бы кадр за кадром —
// корпус раскручивался волчком. Перед каждым кадром возвращаем чистую позу.
class PoseGuard {
  constructor(bones) {
    this.bones = bones.filter(Boolean)
    this.q = this.bones.map((b) => b.quaternion.clone())
    this.ready = false
  }
  restore() {
    if (this.ready) this.bones.forEach((b, i) => b.quaternion.copy(this.q[i]))
  }
  save() {
    this.bones.forEach((b, i) => this.q[i].copy(b.quaternion))
    this.ready = true
  }
}
const GUARDED = ["DEF-hips", "DEF-spine.001", "DEF-spine.003", "DEF-upper_arm.L", "DEF-upper_arm.R", "DEF-forearm.L", "DEF-forearm.R", "DEF-hand.L", "DEF-hand.R"]
function rotWorld(bone, axis, angle) {
  _q.setFromAxisAngle(axis, angle)
  bone.parent.getWorldQuaternion(_q2)
  const inv = _q2.clone().invert()
  bone.quaternion.premultiply(inv.multiply(_q).multiply(_q2))
  bone.updateMatrixWorld(true)
}
function swing(bone, from, to) {
  if (from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8) return
  _q.setFromUnitVectors(from.normalize(), to.normalize())
  bone.parent.getWorldQuaternion(_q2)
  const inv = _q2.clone().invert()
  bone.quaternion.premultiply(inv.multiply(_q).multiply(_q2))
  bone.updateMatrixWorld(true)
}
// двухзвенный IK на настоящих костях (мировые координаты)
export function boneIK(upper, fore, hand, target, pole) {
  const S = upper.getWorldPosition(V()),
    E = fore.getWorldPosition(V()),
    W = hand.getWorldPosition(V()),
    L1 = S.distanceTo(E),
    L2 = E.distanceTo(W),
    d = V().subVectors(target, S),
    dist = Math.min(Math.max(d.length(), 0.05), L1 + L2 - 0.002)
  d.normalize()
  const a = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist)))),
    p = pole.clone().addScaledVector(d, -pole.dot(d))
  if (p.lengthSq() < 1e-6) p.set(0, -1, 0)
  p.normalize()
  const E2 = S.clone().addScaledVector(d, Math.cos(a) * L1).addScaledVector(p, Math.sin(a) * L1)
  swing(upper, _v1.subVectors(E, S), _v2.subVectors(E2, S))
  const E3 = fore.getWorldPosition(V()),
    W3 = hand.getWorldPosition(V())
  swing(fore, _v1.subVectors(W3, E3), _v2.subVectors(target, E3))
}

export class Character {
  constructor(side) {
    this.side = side
    const t = TEAM[side]
    this.root = new T.Group()
    this.body = new T.Group()
    this.root.add(this.body)
    const model = (this.model = SkeletonUtils.clone(BASE.scene))
    this.body.add(model)
    model.scale.setScalar(FIX.scale)
    model.position.y = FIX.y
    model.rotation.y = FIX.turn
    const accent = glowMat(t.accent, 2.4)
    model.traverse((o) => {
      if (o.isSkinnedMesh) {
        const joints = /Joint/i.test(o.material.name)
        if (!joints) o.geometry = teamGeometry(o.geometry, side, o.skeleton)
        o.material = joints
          ? new T.MeshStandardMaterial({ color: t.gear, roughness: 0.6, metalness: 0.1 })
          : camoMat({ vertexColors: true, roughness: 0.85, normalMap: fab.normalMap, normalScale: new T.Vector2(0.8, 0.8), envMapIntensity: 0.6 })
        o.castShadow = true
        o.frustumCulled = false
      }
    })
    const B = (this.B = {})
    model.traverse((o) => o.isBone && (B[o.name] = o))
    this.bone = (n) => B[san(n)]
    // тень-пятно
    this.shadow = new T.Mesh(
      new T.PlaneGeometry(1.3, 1.3),
      new T.MeshBasicMaterial({ map: TX.blob("rgba(10,6,0,.65)", "rgba(10,6,0,0)"), transparent: true, depthWrite: false }),
    )
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.position.y = 0.012
    this.root.add(this.shadow)
    this.root.updateMatrixWorld(true)
    this.gear(side, t, accent)

    // анимации: низ (ходьба) и верх (прицел) раздельно
    const mixer = (this.mixer = new T.AnimationMixer(model))
    const act = (clip, w = 0, once = false) => {
      const a = mixer.clipAction(clip)
      if (once) {
        a.setLoop(T.LoopOnce, 1)
        a.clampWhenFinished = true
      }
      a.setEffectiveWeight(w)
      a.play()
      if (once) a.stop()
      return a
    }
    const lo = (n) => filtered(n, LOWER, true),
      up = (n) => filtered(n, LOWER, false)
    this.lo = {
      idle: act(lo("Idle_Loop"), 1),
      walk: act(lo("Walk_Loop")),
      jog: act(lo("Jog_Fwd_Loop")),
      sprint: act(lo("Sprint_Loop")),
      crouch: act(lo("Crouch_Idle_Loop")),
      crouchMove: act(lo("Crouch_Fwd_Loop")),
      jump: act(lo("Jump_Loop")),
    }
    this.up = {
      aim: act(up("Pistol_Aim_Neutral"), 1),
      aimU: act(up("Pistol_Aim_Up")),
      aimD: act(up("Pistol_Aim_Down")),
      idle: act(up("Idle_Loop")),
    }
    this.once = {
      reload: act(up("Pistol_Reload"), 0, true),
      hit: act(up("Hit_Chest"), 0, true),
      head: act(up("Hit_Head"), 0, true),
      slash: act(up("Sword_Attack"), 0, true),
      death: act(BASE.animations.find((a) => a.name === "Death01"), 0, true),
    }
    this.weapon = -1
    this.vel = V()
    this.prev = V()
    this.yaw = 0
    this.pitch = 0
    this.kick = 0
    this.flinch = 0
    this.first = true
    this.dead = false
    this.wasReloading = false
    this.lastHp = 100
    this.later = []
    this.strafe = 0
  }
  gear(side, t, accent) {
    const b = this.bone,
      P = (n) => b(n).getWorldPosition(V()),
      head = P("DEF-head"),
      neck = P("DEF-neck"),
      chest = P("DEF-spine.003"),
      spine = P("DEF-spine.001"),
      hips = P("DEF-hips"),
      vest = cloth(t.vest, { roughness: 0.78 }),
      gearM = cloth(t.gear, { roughness: 0.6 }),
      lens = new T.MeshStandardMaterial({ color: 0x080c10, roughness: 0.04, metalness: 0.9, envMapIntensity: 2 })
    const at = (boneName, geo, mat, pos, rot) => {
      const m = new T.Mesh(geo, mat)
      m.position.copy(pos)
      if (rot) m.rotation.set(...rot)
      m.castShadow = true
      this.root.add(m)
      m.updateMatrixWorld(true)
      b(boneName).attach(m)
      return m
    }
    const hc = head.clone().add(V(0, 0.11, 0)),
      cy = (chest.y + spine.y) / 2
    // шлем или кепка с гарнитурой
    if (side === 0) {
      at("DEF-head", new T.SphereGeometry(0.145, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), cloth(t.cap, { roughness: 0.45 }), hc.clone().add(V(0, 0.02, 0.01)))
      at("DEF-head", new T.BoxGeometry(0.2, 0.05, 0.04), gearM, hc.clone().add(V(0, 0.07, -0.13)))
      for (const s of [-1, 1]) at("DEF-head", new T.SphereGeometry(0.034, 12, 8).scale(1, 0.75, 0.55), lens, hc.clone().add(V(s * 0.045, 0.0, -0.12)))
      at("DEF-head", new T.BoxGeometry(0.2, 0.016, 0.03), accent, hc.clone().add(V(0, 0.035, -0.115)))
      at("DEF-head", new T.BoxGeometry(0.035, 0.03, 0.06), accent, hc.clone().add(V(0.15, 0.03, 0)))
    } else {
      at("DEF-head", new T.SphereGeometry(0.128, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.8, 1.05), cloth(t.cap), hc.clone().add(V(0, 0.03, 0)))
      at("DEF-head", new T.BoxGeometry(0.17, 0.016, 0.11), cloth(t.cap), hc.clone().add(V(0, 0.035, -0.16)), [-0.15, 0, 0])
      for (const s of [-1, 1]) {
        at("DEF-head", new T.CylinderGeometry(0.052, 0.052, 0.04, 14), gearM, hc.clone().add(V(s * 0.12, -0.01, 0)), [0, 0, Math.PI / 2])
        at("DEF-head", new T.CylinderGeometry(0.022, 0.022, 0.044, 10), accent, hc.clone().add(V(s * 0.125, -0.01, 0)), [0, 0, Math.PI / 2])
        at("DEF-head", new T.SphereGeometry(0.028, 10, 8).scale(1, 0.75, 0.5), lens, hc.clone().add(V(s * 0.045, 0.0, -0.118)))
      }
      at("DEF-neck", new T.TorusGeometry(0.075, 0.032, 8, 16), cloth(0xb59a6c), neck.clone().add(V(0, 0.03, 0)), [Math.PI / 2, 0, 0])
    }
    // бронежилет, подсумки, эмблема, рация
    at("DEF-spine.003", new RB(0.42, 0.38, 0.3, 3, 0.05), vest, V(chest.x, cy + 0.02, chest.z))
    for (const x of [-0.12, 0, 0.12]) at("DEF-spine.002", new RB(0.1, 0.14, 0.065, 2, 0.02), vest, V(chest.x + x, cy - 0.11, chest.z - 0.175))
    for (const sx of [-1, 1]) at("DEF-upper_arm" + (sx < 0 ? ".L" : ".R"), new RB(0.12, 0.13, 0.13, 2, 0.04), vest, P("DEF-upper_arm" + (sx < 0 ? ".L" : ".R")).add(V(sx * 0.06, -0.03, 0)))
    at("DEF-spine.003", new T.BoxGeometry(0.11, 0.06, 0.012), accent, V(chest.x, cy + 0.08, chest.z - 0.152))
    for (const s of [-1, 1]) at("DEF-spine.003", new T.BoxGeometry(0.012, 0.26, 0.012), accent, V(chest.x + s * 0.205, cy, chest.z - 0.1))
    at("DEF-spine.003", new RB(0.28, 0.32, 0.13, 2, 0.03), gearM, V(chest.x, cy + 0.02, chest.z + 0.21))
    at("DEF-spine.003", new T.CylinderGeometry(0.008, 0.008, 0.32), gearM, V(chest.x + 0.1, cy + 0.32, chest.z + 0.22))
    // пояс и кобура
    at("DEF-hips", new T.CylinderGeometry(0.19, 0.19, 0.07, 16).scale(1, 1, 0.75), gearM, hips.clone().add(V(0, 0.08, 0)))
    for (const x of [-0.12, 0.12]) at("DEF-hips", new T.BoxGeometry(0.08, 0.09, 0.06), vest, hips.clone().add(V(x, 0.05, 0.15)))
    const thigh = P("DEF-thigh.R")
    at("DEF-thigh.R", new T.BoxGeometry(0.07, 0.16, 0.12), gearM, thigh.clone().add(V(0.1, -0.18, 0)))
  }
  setWeapon(w, skin) {
    if (this.weapon === w && this.skin === skin) return
    this.weapon = w
    this.skin = skin
    if (this.gun) {
      this.root.remove(this.gun)
      this.gun.traverse((o) => o.isMesh && !o.userData.keep && o.geometry.dispose())
    }
    const g = new T.Group(),
      model = item(w, skin, true)
    model.rotation.y = -Math.PI / 2
    model.castShadow = true
    g.add(model)
    this.meta = model.userData.meta
    const toGun = (p) => V(-p[2], p[1], p[0])
    this.gripL = toGun(this.meta.grip)
    this.foreL = this.meta.fore ? toGun(this.meta.fore) : null
    this.muzzle = this.meta.muzzle ? toGun(this.meta.muzzle) : toGun(this.meta.tip || this.meta.grip)
    this.gun = g
    this.root.add(g)
  }
  update(s, dt, t, pos, yaw = s.yaw, pitch = s.pitch, lean = 0) {
    this.lean = lean
    const r = this.root
    if (this.first) {
      r.position.copy(pos)
      this.prev.copy(pos)
      this.vel.set(0, 0, 0)
      this.first = false
    }
    // позиция уже сглажена интерполяцией снимков; скорость фильтруем
    r.position.copy(pos)
    _v1.subVectors(r.position, this.prev).divideScalar(Math.max(dt, 1e-3))
    _v1.y = 0
    if (_v1.length() > 12) _v1.set(0, 0, 0)
    this.vel.lerp(_v1, Math.min(1, dt * 7))
    this.prev.copy(r.position)
    let dy = yaw - this.yaw
    dy = Math.atan2(Math.sin(dy), Math.cos(dy))
    this.yaw += dy * Math.min(1, dt * 25)
    r.rotation.y = this.yaw
    this.pitch += (pitch - this.pitch) * Math.min(1, dt * 20)
    this.setWeapon(s.weapon, s.skin)
    const knife = isKnife(s.weapon),
      O = this.once
    // смерть
    if (s.hp <= 0 && !this.dead) {
      this.dead = true
      O.death.reset().setEffectiveWeight(1).fadeIn(0.15).play()
      for (const a of [...Object.values(this.lo), ...Object.values(this.up)]) a.fadeOut(0.15)
    } else if (s.hp > 0 && this.dead) {
      this.dead = false
      O.death.fadeOut(0.2)
      this.lo.idle.reset().fadeIn(0.2).play()
      this.up.aim.reset().fadeIn(0.2).play()
      for (const k of ["walk", "jog", "sprint", "crouch", "crouchMove", "jump"]) this.lo[k].reset().play()
      for (const k of ["aimU", "aimD", "idle"]) this.up[k].reset().play()
    }
    if (!this.dead) {
      // ноги: смешиваем ходьбу/бег по скорости
      const fx = -Math.sin(this.yaw),
        fz = -Math.cos(this.yaw),
        sp = this.vel.length(),
        fwd = this.vel.x * fx + this.vel.z * fz,
        side = this.vel.x * -fz + this.vel.z * fx,
        k = Math.min(1, sp / 1.2),
        run = Math.min(1, Math.max(0, (sp - 2) / 2.5))
      // направление (вперёд/назад) меняем с гистерезисом — без дёрганья
      if (fwd < -0.8) this.dir = -1
      else if (fwd > 0.3) this.dir = 1
      const dir = this.dir || 1
      const air = s._air ?? (pos.y || 0) > 0.08,
        cr = !!s.crouch && !air,
        L = this.lo
      this.crW = (this.crW || 0) + ((cr ? 1 : 0) - (this.crW || 0)) * Math.min(1, dt * 10)
      this.airW = (this.airW || 0) + ((air ? 1 : 0) - (this.airW || 0)) * Math.min(1, dt * 12)
      const st = (1 - this.crW) * (1 - this.airW)
      L.idle.setEffectiveWeight((1 - k) * st)
      L.walk.setEffectiveWeight(k * (1 - run) * st)
      L.jog.setEffectiveWeight(k * run * (sp > 5.2 ? 0.4 : 1) * st)
      L.sprint.setEffectiveWeight(k * run * (sp > 5.2 ? 0.6 : 0) * st)
      L.crouch.setEffectiveWeight((1 - k) * this.crW * (1 - this.airW))
      L.crouchMove.setEffectiveWeight(k * this.crW * (1 - this.airW))
      L.crouchMove.timeScale = dir * Math.max(0.6, sp / 1.8)
      L.jump.setEffectiveWeight(this.airW)
      L.walk.timeScale = dir * Math.max(0.6, sp / 1.6)
      L.jog.timeScale = dir * Math.max(0.7, sp / 4.2)
      L.sprint.timeScale = dir
      // ноги лишь слегка доворачиваются к направлению бега (раньше до 47° — «юла»)
      const want = sp > 0.8 ? Math.max(-0.3, Math.min(0.3, Math.atan2(side, Math.abs(fwd) + 0.8) * 0.45 * dir)) : 0
      this.strafe += (want - this.strafe) * Math.min(1, dt * 4)
      // верх: прицел вверх/вниз
      const p = Math.max(-1, Math.min(1, this.pitch / 0.85)),
        U = this.up
      U.idle.setEffectiveWeight(knife ? 1 : 0)
      U.aim.setEffectiveWeight(knife ? 0 : 1 - Math.abs(p))
      U.aimU.setEffectiveWeight(knife ? 0 : Math.max(0, p))
      U.aimD.setEffectiveWeight(knife ? 0 : Math.max(0, -p))
      if (s.reloading && !this.wasReloading) O.reload.reset().setEffectiveWeight(1).fadeIn(0.1).play()
      if (!s.reloading && this.wasReloading) O.reload.fadeOut(0.2)
      if (s.hp < this.lastHp) {
        const h = Math.random() < 0.5 ? O.hit : O.head
        h.reset().setEffectiveWeight(0.7).fadeIn(0.05).play()
        this.later.push([h, 0.3])
      }
      if (knife && this.kick > 0.95) {
        O.slash.reset().setEffectiveWeight(1).fadeIn(0.05).play()
        this.later.push([O.slash, 0.45])
      }
    }
    for (const l of this.later) if ((l[1] -= dt) <= 0) l[0].fadeOut(0.2)
    this.later = this.later.filter((l) => l[1] > 0)
    this.wasReloading = s.reloading
    this.lastHp = s.hp
    if (!this.guard) this.guard = new PoseGuard(GUARDED.map((n) => this.bone(n)))
    this.guard.restore()
    this.mixer.update(dt)
    this.guard.save()
    r.updateMatrixWorld(true)
    // поворот таза к направлению движения, корпус смотрит в прицел
    if (!this.dead && Math.abs(this.strafe) > 0.01) {
      rotWorld(this.bone("DEF-hips"), _v3.set(0, 1, 0), -this.strafe)
      rotWorld(this.bone("DEF-spine.001"), _v3.set(0, 1, 0), this.strafe)
    }
    // наклон корпуса при выглядывании
    if (!this.dead && Math.abs(this.lean) > 0.01) {
      const f = _v4.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
      rotWorld(this.bone("DEF-spine.001"), f, -this.lean * 0.3)
      rotWorld(this.bone("DEF-spine.003"), f, -this.lean * 0.22)
    }
    this.kick = Math.max(0, this.kick - dt * 8)
    this.placeGun(s, dt, knife)
    this.shadow.position.set(0, 0.012 - r.position.y, 0)
  }
  placeGun(s, dt, knife) {
    const g = this.gun
    if (!g) return
    const b = this.bone,
      handR = b("DEF-hand.R"),
      handL = b("DEF-hand.L"),
      chest = b("DEF-spine.003")
    // ориентация оружия: по взгляду
    const aim = _q.setFromEuler(new T.Euler(this.pitch + this.kick * 0.12, 0, 0))
    g.quaternion.copy(aim)
    if (this.dead) {
      // оружие остаётся в руке при падении
      const hw = handR.getWorldPosition(_v4)
      g.position.copy(r2l(this.root, hw))
      g.quaternion.copy(this.root.getWorldQuaternion(_q2).invert().multiply(handR.getWorldQuaternion(new T.Quaternion())))
      g.rotateX(-Math.PI / 2)
      g.position.sub(this.gripL.clone().applyQuaternion(g.quaternion))
      return
    }
    if (this.meta.pistol || knife) {
      // пистолет и нож — в правой руке из анимации
      const hw = handR.getWorldPosition(_v4),
        dirH = _v1.set(0, 1, 0).applyQuaternion(handR.getWorldQuaternion(_q2)).multiplyScalar(0.075)
      hw.add(dirH)
      const local = r2l(this.root, hw)
      g.position.copy(local).sub(this.gripL.clone().applyQuaternion(g.quaternion))
    } else {
      // винтовка у плеча, обе руки через IK
      const c = r2l(this.root, chest.getWorldPosition(_v4)),
        off = V(0.11, 0.17, -0.3).applyQuaternion(aim)
      g.position.copy(c).add(off).sub(this.gripL.clone().applyQuaternion(aim))
      g.position.z += this.kick * 0.05
      g.updateMatrixWorld(true)
      const tR = g.localToWorld(this.gripL.clone().add(V(0.02, -0.04, 0.05))),
        tL = g.localToWorld(this.foreL.clone().add(V(-0.02, -0.04, 0)))
      const pole = (sx) => V(sx * 0.7, -1, 0.3).applyQuaternion(this.root.quaternion)
      boneIK(b("DEF-upper_arm.R"), b("DEF-forearm.R"), handR, tR, pole(1))
      if (!s.reloading) boneIK(b("DEF-upper_arm.L"), b("DEF-forearm.L"), handL, tL, pole(-1))
    }
  }
  muzzleWorld(out) {
    return this.gun ? this.gun.localToWorld(out.copy(this.muzzle)) : out.copy(this.root.position).setY(1.4)
  }
  dispose() {
    this.mixer.stopAllAction()
    this.root.traverse((o) => {
      if (o.isMesh && !o.isSkinnedMesh && !o.userData.keep) o.geometry.dispose()
    })
  }
}
function r2l(root, w) {
  return root.worldToLocal(w.clone())
}

const _t = V(),
  _pole = V()

// ---------- Руки от первого лица на той же скелетной модели
const _m4 = new T.Matrix4()
// Руки от первого лица: «fps arms» (DJMaesen / bumstrum, CC BY 4.0) — перчатки, рукава, 4 сустава на палец
let ARMS = null
export async function loadArms() {
  try {
    ARMS = await gltf.loadAsync("assets/arms.glb")
  } catch (e) {
    console.warn("arms", e)
  }
}
export const armsReady = () => !!ARMS
// Хват в системе оружия (ствол −Z, верх +Y, право +X): F — от запястья к костяшкам, N — из ладони к рукояти
const GRIPS = {
  rifleR: { F: [-0.1, -0.32, -1], N: [-1, -0.05, 0.05], curl: [0.35, 1.05, 1.1, 1.1, 0.55], thumb: [-0.35, 0.25, -1] },
  rifleL: { F: [0.85, 0.05, -0.5], N: [0.2, 1, 0], curl: [0.95, 1.05, 1.1, 1.15], thumb: [-0.1, 0.25, -1] },
  pistolR: { F: [-0.08, -0.3, -1], N: [-1, -0.05, 0.05], curl: [0.3, 1.05, 1.1, 1.1], thumb: [-0.3, 0.3, -1] },
  pistolL: { F: [0.15, -0.25, -1], N: [1, 0.15, 0], curl: [0.8, 0.9, 0.95, 1.0], thumb: [0.15, 0.35, -1] },
  knifeR: { F: [0, -1, -0.15], N: [-1, 0, 0], curl: [1.05, 1.1, 1.1, 1.05, 0.6] },
  freeL: { F: [0.2, -1, -0.3], N: [1, 0, 0], curl: [0.35, 0.4, 0.45, 0.5, 0.2] },
}
const FINGERS = ["point", "middle", "ring", "pink", "thumb"]
// расцветки перчаток и рукавов (свои): перекрашиваем тёмную кожу и ткань, пальцы не трогаем
export const GLOVES = [
  ["Классика", null],
  ["Песок", 0xc9ad7a],
  ["Олива", 0x6f7d43],
  ["Кровь", 0xa3262a],
  ["Лёд", 0x9fd3ff],
  ["Ночь", 0x2b3f8f],
  ["Неон", 0x58ff7a],
  ["Розовые", 0xe06aa8],
]
function gloveMaterial(m) {
  const u = { uTint: { value: new T.Color(1, 1, 1) }, uTintAmt: { value: 0 } }
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u)
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uTint;uniform float uTintAmt;")
      .replace(
        "#include <map_fragment>",
        "#include <map_fragment>\n{float l=dot(diffuseColor.rgb,vec3(.299,.587,.114));float k=smoothstep(.2,.05,l)*uTintAmt;diffuseColor.rgb=mix(diffuseColor.rgb,uTint*(.18+l*3.5),k);}",
      )
  }
  m.customProgramCacheKey = () => "gloves"
  m.userData.tint = u
  return m
}
export class FPArms {
  constructor(side) {
    this.group = new T.Group()
    const model = (this.model = SkeletonUtils.clone(ARMS.scene))
    // модель в сантиметрах и смотрит в +Z — переводим в метры и разворачиваем к −Z
    model.scale.setScalar(0.0108)
    model.rotation.y = Math.PI
    this.group.add(model)
    model.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false
        o.material = gloveMaterial(o.material.clone())
        o.material.envMapIntensity = 0.85
        this.mat = o.material
      }
    })
    this.setGloves(Number(globalThis.localStorage?.gloves || 0))
    const B = []
    model.traverse((o) => o.isBone && B.push(o))
    const find = (p) => B.find((b) => b.name.startsWith(p))
    this.group.updateMatrixWorld(true)
    // плечи: ниже и чуть позади глаза
    const W = (b) => b.getWorldPosition(V())
    const mid = W(find("R_arm")).add(W(find("L_arm"))).multiplyScalar(0.5)
    model.position.sub(mid).add(V(0, -0.23, 0.07))
    this.group.updateMatrixWorld(true)
    this.bones = B
    this.rest = B.map((b) => b.quaternion.clone())
    this.S = {}
    for (const s of ["R", "L"]) {
      const h = find(s + "_wrist"),
        wr = W(h),
        m1 = W(find(s + "_middle1")),
        F = m1.clone().sub(wr).normalize(),
        D = W(find(s + "_pink1")).sub(W(find(s + "_point1")))
      D.addScaledVector(F, -D.dot(F)).normalize()
      const N = F.clone().cross(D).normalize()
      // ладонь — в ту сторону, куда согнуты пальцы и смотрит большой палец
      if (W(find(s + "_thumb3")).sub(wr).dot(N) < 0) N.negate()
      const qi = h.getWorldQuaternion(new T.Quaternion()).invert()
      const palm = wr.clone().lerp(m1, 0.55).addScaledVector(N, 0.024)
      const up = find(s + "_arm"),
        fo = find(s + "_elbow")
      this.S[s] = {
        upRest: up.position.clone(),
        len: W(up).distanceTo(W(fo)) + W(fo).distanceTo(wr),
        up,
        fore: find(s + "_elbow"),
        hand: h,
        F: F.clone().applyQuaternion(qi),
        N: N.clone().applyQuaternion(qi),
        grip: h.worldToLocal(palm.clone()),
        fingers: FINGERS.map((f) => [1, 2, 3, 4].map((k) => find(s + "_" + f + k))),
      }
    }
  }
  setGloves(i) {
    const c = (GLOVES[i] || GLOVES[0])[1],
      u = this.mat?.userData.tint
    if (!u) return
    u.uTintAmt.value = c == null ? 0 : 1
    if (c != null) u.uTint.value.set(c).convertSRGBToLinear()
  }
  // кисть с ориентацией (F, N) в мире, точка хвата — в pos
  place(s, pos, Fw, Nw, pole, curl, thumbW = null) {
    const S = this.S[s],
      h = S.hand
    // поворот кисти: локальные (F, N, F×N) → мировые (F, N, F×N)
    const f = Fw.clone().normalize(),
      n = Nw.clone().addScaledVector(f, -Nw.dot(f)).normalize(),
      Ml = new T.Matrix4().makeBasis(S.F, S.N, S.F.clone().cross(S.N)),
      Mw = new T.Matrix4().makeBasis(f, n, f.clone().cross(n)),
      q = new T.Quaternion().setFromRotationMatrix(Mw.multiply(Ml.transpose()))
    const sc = h.getWorldScale(_v4).x,
      wrist = pos.clone().sub(S.grip.clone().multiplyScalar(sc).applyQuaternion(q))
    // рука короче, чем нужно, — плечо (оно за кадром) подаём вперёд, чтобы кисть легла точно на место
    const sh = S.up.getWorldPosition(_v1),
      reach = S.len * 0.97,
      need = sh.distanceTo(wrist)
    if (need > reach) {
      const shift = wrist.clone().sub(sh).setLength(need - reach),
        to = sh.clone().add(shift)
      S.up.position.copy(S.up.parent.worldToLocal(to))
      S.up.updateMatrixWorld(true)
    }
    boneIK(S.up, S.fore, h, wrist, pole)
    // предплечье проворачивается вслед за кистью — запястье не скручивается «тряпкой»
    {
      const ax = h.getWorldPosition(_v1).sub(S.fore.getWorldPosition(_v2)).normalize(),
        cur = h.getWorldQuaternion(new T.Quaternion()),
        d = q.clone().multiply(cur.invert()),
        tw = d.x * ax.x + d.y * ax.y + d.z * ax.z,
        ang = 2 * Math.atan2(tw, d.w),
        a = Math.atan2(Math.sin(ang), Math.cos(ang))
      if (Math.abs(a) > 0.01) rotWorld(S.fore, ax, a * 0.75)
    }
    h.parent.getWorldQuaternion(_q2)
    h.quaternion.copy(_q2.invert().multiply(q))
    h.updateMatrixWorld(true)
    // пальцы обхватывают рукоять, как кулак: все суставы гнутся вокруг линии костяшек
    const axis = f.clone().cross(n).normalize()
    S.fingers.forEach((chain, fi) => {
      if (fi === 4) return
      const a = curl[fi]
      for (let k = 0; k < 3; k++) if (chain[k] && chain[k + 1]) rotWorld(chain[k], axis, a * [0.8, 1, 0.75][k])
    })
    // большой палец: вдоль рукояти/цевья, вперёд
    const th = S.fingers[4]
    if (th[0] && th[3]) {
      if (thumbW) {
        const from = th[3].getWorldPosition(_v1).sub(th[0].getWorldPosition(_v2))
        swing(th[0], from, thumbW.clone())
        for (let k = 1; k < 3; k++) if (th[k]) rotWorld(th[k], axis, 0.18)
      } else {
        const a = curl[4] ?? 0.5
        for (let k = 0; k < 3; k++) {
          const b = th[k],
            c = th[k + 1]
          if (!b || !c) continue
          const dir = c.getWorldPosition(_v1).sub(b.getWorldPosition(_v2)).normalize(),
            ax = dir.clone().cross(n)
          if (ax.lengthSq() > 1e-6) rotWorld(b, ax.normalize(), a * [0.35, 0.5, 0.45][k])
        }
      }
    }
  }
  solve(gun, grip, fore, mode, mag, rl, dt, exact = false) {
    this.bones.forEach((b, i) => b.quaternion.copy(this.rest[i]))
    for (const s of ["R", "L"]) this.S[s].up.position.copy(this.S[s].upRest)
    // с длинным стволом левое плечо ближе к оси — рука идёт снизу под цевьё, а не через весь экран
    if (mode === "rifle") {
      const up = this.S.L.up
      this.group.updateMatrixWorld(true)
      const w = up.getWorldPosition(_v1).add(_v2.set(0.08, -0.09, -0.12))
      up.position.copy(up.parent.worldToLocal(w))
    }
    this.group.updateMatrixWorld(true)
    const gq = gun.getWorldQuaternion(new T.Quaternion()),
      G = (v) => V(...v).applyQuaternion(gq),
      tgt = (p) => gun.localToWorld(p.clone())
    this.long = mode === "rifle"
    const R = mode === "knife" ? GRIPS.knifeR : mode === "pistol" ? GRIPS.pistolR : GRIPS.rifleR
    this.place("R", tgt(grip).add(G(mode === "rifle" ? [0, -0.006, 0.032] : [0, 0, 0])), G(R.F), G(R.N), V(0.7, -1, 0.3), R.curl, R.thumb ? G(R.thumb) : null)
    const reaching = rl > 0.12 && rl < 0.88
    if (mode === "knife" || (reaching && mode !== "knife")) {
      // свободная левая рука: опущена, во время перезарядки — к магазину и обратно
      let p = V(-0.2, -0.42, -0.12)
      if (reaching && mag) {
        const k = Math.sin(((rl - 0.12) / 0.76) * Math.PI)
        p = tgt(mag).add(V(-0.04 * k, -0.25 * k, 0.04 * k))
      }
      this.place("L", p, V(0.2, -0.3, -1), V(1, 0.2, 0), V(-0.7, -1, 0.2), GRIPS.freeL.curl)
    } else if (mode === "pistol") {
      // левая обхватывает правую снизу-слева
      const L = GRIPS.pistolL
      this.place("L", tgt(grip).add(G([-0.032, -0.02, 0.004])), G(L.F), G(L.N), V(-0.7, -1, 0.2), L.curl, G(L.thumb))
    } else {
      const L = GRIPS.rifleL
      // левая — на цевье, впереди магазина
      this.place("L", exact ? tgt(fore).add(G([-0.018, 0, 0])) : tgt(fore).add(G([-0.004, -0.01, this.long ? -0.075 : 0])), G(L.F), G(L.N), V(-0.7, -1, 0.2), L.curl, G(L.thumb))
    }
  }
}

export class FPBody {
  constructor(side) {
    const t = TEAM[side]
    this.group = new T.Group()
    const model = (this.model = SkeletonUtils.clone(BASE.scene))
    this.group.add(model)
    model.scale.setScalar(FIX.scale * 1.03)
    model.rotation.y = FIX.turn
    model.traverse((o) => {
      if (o.isSkinnedMesh) {
        const joints = /Joint/i.test(o.material.name)
        if (!joints) o.geometry = teamGeometry(o.geometry, side, o.skeleton)
        o.material = joints
          ? new T.MeshStandardMaterial({ color: t.gear, roughness: 0.55 })
          : camoMat({ vertexColors: true, color: 0x9aa1ab, roughness: 0.86, normalMap: fab.normalMap, normalScale: new T.Vector2(1, 1), envMapIntensity: 0.4 })
        o.frustumCulled = false
      }
    })
    const B = {}
    model.traverse((o) => o.isBone && (B[o.name] = o))
    this.b = (n) => B[san(n)]
    this.mixer = new T.AnimationMixer(model)
    this.mixer.clipAction(BASE.animations.find((a) => a.name === "Pistol_Aim_Neutral")).play()
    this.mixer.update(0)
    this.group.updateMatrixWorld(true)
    // глаза в начало координат камеры, корпус слегка развёрнут (стойка)
    const eye = this.b("DEF-head").getWorldPosition(V()).add(V(0, 0.08, -0.06))
    model.position.sub(eye.multiplyScalar(1))
    this.group.rotation.y = -0.34
    this.group.updateMatrixWorld(true)
    // калибровка кистей по позе «пистолет двумя руками»
    const hR = this.b("DEF-hand.R"),
      hL = this.b("DEF-hand.L"),
      gq = this.group.getWorldQuaternion(new T.Quaternion()).invert()
    this.qR = gq.clone().multiply(hR.getWorldQuaternion(new T.Quaternion()))
    this.qL = gq.clone().multiply(hL.getWorldQuaternion(new T.Quaternion()))
    const midR = hR.getWorldPosition(V()).lerp(this.b("DEF-f_middle.01.R").getWorldPosition(V()), 0.55)
    this.gR = hR.worldToLocal(midR.clone())
    const midL = hL.getWorldPosition(V()).lerp(this.b("DEF-f_middle.01.L").getWorldPosition(V()), 0.55)
    this.gL = hL.worldToLocal(midL.clone())
    this.LR = new T.Matrix4().copy(hR.matrixWorld).invert().multiply(hL.matrixWorld)
    // голову прячем
    this.b("DEF-head").scale.setScalar(0.001)
    // пальцы: запоминаем исходную позу, каждый кадр сгибаем в кулак вокруг рукояти
    this.fingers = []
    model.traverse((o) => {
      const m = o.isBone && o.name.match(/f_(index|middle|ring|pinky)0([123])([RL])$|thumb0([23])([RL])$/)
      if (m) this.fingers.push({ bone: o, rest: o.quaternion.clone(), thumb: !!m[4], side: m[3] || m[5], idx: m[1] === "index" })
    })
  }
  // сгиб пальцев: 1 — кулак, 0 — ладонь раскрыта
  grip(right, left) {
    for (const f of this.fingers) {
      const k = f.side === "R" ? right : left
      _q.setFromAxisAngle(_v4.set(1, 0, 0), (f.thumb ? 0.55 : f.idx && f.side === "R" ? 0.85 : 1.1) * k)
      f.bone.quaternion.copy(f.rest).multiply(_q)
    }
  }
  setHand(hand, q) {
    hand.parent.getWorldQuaternion(_q2)
    hand.quaternion.copy(_q2.invert().multiply(q))
    hand.updateMatrixWorld(true)
  }
  reach(upper, fore, hand, wrist, pole) {
    // слегка вытягиваем предплечье, если цель далеко (как в FPS-играх)
    const S = upper.getWorldPosition(_v1),
      E = fore.getWorldPosition(_v2),
      W = hand.getWorldPosition(_v3),
      L = S.distanceTo(E) / (upper.scale.y || 1) + E.distanceTo(W) / (fore.scale.y || 1),
      need = S.distanceTo(wrist),
      k = Math.min(1.45, Math.max(1, need / (L * 0.985)))
    fore.scale.y = k
    hand.scale.y = 1 / k
    fore.updateMatrixWorld(true)
    boneIK(upper, fore, hand, wrist, pole)
  }
  // gun — группа оружия, grip/fore — точки в её координатах
  solve(gun, grip, fore, mode, mag, rl, dt) {
    if (!this.guard) this.guard = new PoseGuard(GUARDED.slice(3).map((n) => this.b(n)))
    this.guard.restore()
    this.mixer.update(dt)
    this.guard.save()
    for (const n of ["DEF-forearm.R", "DEF-forearm.L", "DEF-hand.R", "DEF-hand.L"]) this.b(n).scale.set(1, 1, 1)
    this.b("DEF-head").scale.setScalar(0.001)
    this.group.updateMatrixWorld(true)
    const gq = gun.getWorldQuaternion(new T.Quaternion()),
      hR = this.b("DEF-hand.R"),
      hL = this.b("DEF-hand.L"),
      sc = hR.getWorldScale(_v4).x
    // правая рука на рукояти (рукоять — внутри кулака, а не под ладонью)
    const qR = gq.clone().multiply(this.qR),
      gripW = gun.localToWorld(grip.clone().add(_v1.set(0, mode === "knife" ? 0.02 : 0.045, 0))),
      wristR = gripW.clone().sub(this.gR.clone().multiplyScalar(sc).applyQuaternion(qR))
    this.reach(this.b("DEF-upper_arm.R"), this.b("DEF-forearm.R"), hR, wristR, V(0.6, -1, 0.4))
    this.setHand(hR, qR)
    // левая рука
    const upL = this.b("DEF-upper_arm.L"),
      foL = this.b("DEF-forearm.L")
    if (mode === "knife" || (rl > 0.12 && rl < 0.88)) {
      let tgt
      if (mode !== "knife" && mag) {
        const k = Math.sin(((rl - 0.12) / 0.76) * Math.PI)
        tgt = gun.localToWorld(mag.clone()).add(V(-0.05 * k, -0.32 * k, 0.05 * k))
      } else tgt = V(-0.28, -0.75, -0.05)
      this.reach(upL, foL, hL, tgt, V(-0.6, -1, 0.3))
      this.grip(1, 0.35)
    } else if (mode === "pistol") {
      this.grip(1, 1)
      // левая обхватывает правую, как в позе калибровки
      const m = _m4.copy(hR.matrixWorld).multiply(this.LR),
        p = V().setFromMatrixPosition(m),
        q = new T.Quaternion().setFromRotationMatrix(m.extractRotation(m))
      this.reach(upL, foL, hL, p, V(-0.6, -1, 0.3))
      this.setHand(hL, q.normalize())
    } else {
      // винтовка: ладонь снизу под цевьём
      const qL = gq.clone().multiply(new T.Quaternion().setFromAxisAngle(V(0, 0, 1), -1.25)).multiply(this.qL),
        foreW = gun.localToWorld(fore.clone()),
        wristL = foreW.clone().sub(this.gL.clone().multiplyScalar(sc).applyQuaternion(qL))
      this.reach(upL, foL, hL, wristL, V(-0.7, -1, 0.2))
      this.setHand(hL, qL)
      this.grip(1, 0.8)
    }
    // кисти чуть меньше — у модели они крупные
    hR.scale.multiplyScalar(0.86)
    hL.scale.multiplyScalar(0.86)
    this.group.updateMatrixWorld(true)
  }
}

// Руки и оружие от первого лица
// Коллиматорный прицел с красной точкой (для AK). Координаты — в системе оружия:
// ствол смотрит в −Z, верх крышки ствольной коробки на высоте ~0.13.
export const DOT = V(0, 0.153, 0.112)
function redDotSight() {
  const g = new T.Group(),
    metal = new T.MeshStandardMaterial({ color: 0x16181b, roughness: 0.42, metalness: 0.8 }),
    rubber = new T.MeshStandardMaterial({ color: 0x0b0c0d, roughness: 0.9 })
  // крепление на крышку
  const base = new T.Mesh(new RB(0.03, 0.012, 0.1, 2, 0.003), metal)
  base.position.set(0, 0.126, DOT.z + 0.004)
  const riser = new T.Mesh(new RB(0.022, 0.008, 0.028, 2, 0.002), metal)
  riser.position.set(0, 0.135, DOT.z + 0.002)
  // корпус-рамка вокруг стекла
  const rr = (sh, x, y, w, h, r) => {
    sh.moveTo(x + r, y)
    sh.lineTo(x + w - r, y)
    sh.quadraticCurveTo(x + w, y, x + w, y + r)
    sh.lineTo(x + w, y + h - r)
    sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
    sh.lineTo(x + r, y + h)
    sh.quadraticCurveTo(x, y + h, x, y + h - r)
    sh.lineTo(x, y + r)
    sh.quadraticCurveTo(x, y, x + r, y)
  }
  const shape = new T.Shape()
  rr(shape, -0.0185, -0.0165, 0.037, 0.033, 0.007)
  const hole = new T.Path()
  rr(hole, -0.0155, -0.0135, 0.031, 0.027, 0.005)
  shape.holes.push(hole)
  const frame = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 2, curveSegments: 6 }), metal)
  frame.position.set(0, DOT.y, DOT.z - 0.012)
  // наглазник-бленда сзади
  const hood = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: false, curveSegments: 6 }), rubber)
  hood.position.set(0, DOT.y, DOT.z + 0.019)
  // стекло с лёгким голубым напылением
  const glass = new T.Mesh(
    new T.PlaneGeometry(0.03, 0.026),
    new T.MeshPhysicalMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.14, roughness: 0.04, metalness: 0, envMapIntensity: 2, depthWrite: false }),
  )
  glass.position.set(0, DOT.y, DOT.z - 0.006)
  // регулятор яркости сбоку
  const knob = new T.Mesh(new T.CylinderGeometry(0.0065, 0.0065, 0.009, 18), metal)
  knob.rotation.z = Math.PI / 2
  knob.position.set(0.024, DOT.y - 0.002, DOT.z + 0.002)
  // красная точка (видна только при прицеливании) и её ореол
  const dot = new T.Mesh(
    new T.CircleGeometry(0.00085, 20),
    new T.MeshBasicMaterial({ color: new T.Color(6, 0.35, 0.2), toneMapped: false, transparent: true, depthTest: false }),
  )
  dot.position.set(0, DOT.y, DOT.z - 0.005)
  dot.renderOrder = 10
  const halo = new T.Mesh(
    new T.CircleGeometry(0.0028, 24),
    new T.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: "varying vec2 p;void main(){p=position.xy/0.0028;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: "varying vec2 p;void main(){float d=length(p);gl_FragColor=vec4(vec3(1.6,.12,.06)*exp(-d*d*5.),1.);}",
    }),
  )
  halo.position.copy(dot.position)
  halo.renderOrder = 9
  g.add(base, riser, frame, hood, glass, knob, dot, halo)
  g.userData.dot = [dot, halo]
  g.traverse((o) => o.isMesh && (o.userData.keep = false))
  return g
}

// Бабочка (балисонг): клинок и вторая ручка вращаются на шарнире у основания клинка.
// Ручка в кулаке неподвижна. Закрыто: клинок спрятан между ручками (a = b = π).
function balisong(g, spin, model) {
  g.updateMatrixWorld(true)
  const inv = new T.Matrix4().copy(spin.matrixWorld).invert(),
    meshes = []
  model.traverse((o) => o.isMesh && meshes.push(o))
  if (meshes.length < 2) return null
  // клинок — деталь, что торчит вперёд (−Z), ручки — назад
  const box = (o) => new T.Box3().setFromObject(o, true)
  meshes.sort((p, q) => box(p).min.z - box(q).min.z)
  const blade = meshes[0],
    handles = meshes[1]
  // делим ручки на две половинки по толщине (ось X)
  const M = new T.Matrix4().multiplyMatrices(inv, handles.matrixWorld),
    geo = handles.geometry,
    pos = geo.attributes.position,
    idx = geo.index ? geo.index.array : [...Array(pos.count).keys()],
    v = V(),
    cx = (i) => v.fromBufferAttribute(pos, i).applyMatrix4(M).x
  let xs = []
  for (let i = 0; i < pos.count; i += 7) xs.push(cx(i))
  xs.sort((a, b) => a - b)
  const mid = (xs[Math.floor(xs.length * 0.05)] + xs[Math.floor(xs.length * 0.95)]) / 2,
    A = [],
    B = []
  for (let t = 0; t < idx.length; t += 3) {
    const c = (cx(idx[t]) + cx(idx[t + 1]) + cx(idx[t + 2])) / 3
    ;(c < mid ? A : B).push(idx[t], idx[t + 1], idx[t + 2])
  }
  const half = (list) => {
    const g2 = geo.clone()
    g2.setIndex(list)
    const m = new T.Mesh(g2, handles.material)
    m.applyMatrix4(M)
    return m
  }
  const h1 = half(A),
    h2 = half(B)
  // шарнир: у основания клинка, по центру толщины
  const bb = box(blade).applyMatrix4(inv),
    hb = new T.Box3().setFromBufferAttribute(pos).applyMatrix4(M),
    P = V(mid, (hb.min.y + hb.max.y) / 2, hb.min.z + 0.01),
    pivot = new T.Group(),
    h2pivot = new T.Group()
  pivot.position.copy(P)
  // клинок в системе шарнира
  const bm = new T.Matrix4().multiplyMatrices(inv, blade.matrixWorld),
    bladeMesh = new T.Mesh(blade.geometry, blade.material)
  bladeMesh.applyMatrix4(bm)
  bladeMesh.position.sub(P)
  h2.position.sub(P)
  h2pivot.add(h2)
  pivot.add(bladeMesh, h2pivot)
  spin.remove(model)
  spin.add(h1, pivot)
  for (const m of [h1, h2]) m.userData.keep = false
  bladeMesh.userData.keep = true
  void bb
  return { pivot, h2pivot }
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x),
  ease = (x) => ((x = clamp01(x)), x * x * (3 - 2 * x)),
  span = (t, a, b) => clamp01((t - a) / (b - a)),
  TAU = Math.PI * 2

export class Viewmodel {
  constructor() {
    this.group = new T.Group()
    this.holder = new T.Group()
    this.group.add(this.holder)
    this.L1 = 0.36
    this.L2 = 0.42
    this.side = -1
    this.weapon = -1
    this.t = {
      kick: 0,
      draw: 1,
      reload: 0,
      slash: 0,
      sway: V(),
      lag: V(),
      bob: 0,
      ads: 0,
      drawT: 9,
      inspect: -1,
      slashDir: 1,
    }
    this.flash = null
    this.onCue = null // звуки трюков (щелчки бабочки и т.п.)
  }
  // осмотр оружия (трюки ножом, показать скин)
  inspect() {
    if (!this.meta || this.meta.grenade) return
    this.t.inspect = 0
    this.cues = new Set()
  }
  cue(name, at, t) {
    if (t >= at && !this.cues.has(name + at)) {
      this.cues.add(name + at)
      this.onCue?.(name)
    }
  }
  build(side) {
    if (this.arms) for (const a of this.arms) this.group.remove(a.upper)
    if (this.fp) this.group.remove(this.fp.group)
    this.arms = null
    this.fp = null
    if (ARMS) {
      this.fp = new FPArms(side)
      this.group.add(this.fp.group)
      this.side = side
      return
    }
    if (BASE) {
      this.fp = new FPBody(side)
      this.group.add(this.fp.group)
      this.side = side
      return
    }
    const t = TEAM[side],
      sleeve = cloth(t.uniform),
      gear = cloth(t.gear),
      accent = glowMat(t.accent, 1.6)
    this.arms = [-1, 1].map((s) => {
      const upper = limb(this.group, sleeve, 0.07, this.L1, s > 0 ? 0.2 : -0.13, -0.34, s > 0 ? -0.02 : -0.12)
      const fore = limb(upper, sleeve, 0.058, this.L2, 0, -this.L1, 0)
      mesh(new T.CylinderGeometry(0.06, 0.062, 0.05, 12), gear, 0, -this.L2 + 0.05, 0, fore)
      mesh(new T.BoxGeometry(0.03, 0.06, 0.012), accent, 0.03 * s, -0.12, -0.05, fore)
      return { upper, fore, s }
    })
    this.side = side
  }
  setWeapon(w, skin, side) {
    if (this.side !== side) this.build(side)
    if (this.weapon === w && this.skin === skin) return
    const changed = this.weapon !== w
    this.weapon = w
    this.skin = skin
    if (this.gun) {
      this.holder.remove(this.gun)
      this.gun.traverse((o) => o.isMesh && !o.userData.keep && o.geometry.dispose())
    }
    const nade = typeof w === "string",
      g = new T.Group(),
      model = nade ? grenadeMesh(+w[1]) : item(w, skin),
      m = nade ? { grip: [0, -0.02, 0], knife: true, grenade: true } : model.userData.meta
    if (nade) model.scale.setScalar(1.15)
    else model.rotation.y = -Math.PI / 2
    // нож крутится в пальцах вокруг точки хвата
    this.spin = null
    if (m.knife && !m.grenade) {
      const spin = new T.Group(),
        gp = V(-m.grip[2], m.grip[1], m.grip[0])
      spin.position.copy(gp)
      model.position.sub(gp)
      spin.add(model)
      g.add(spin)
      this.spin = spin
      this.bfly = w === 3 ? balisong(g, spin, model) : null
    } else {
      g.add(model)
      this.bfly = null
    }
    const toGun = (p) => V(-p[2], p[1], p[0])
    this.gripP = toGun(m.grip)
    this.foreP = m.fore ? toGun(m.fore) : null
    this.lhP = m.lh ? toGun(m.lh) : null
    const right = this.fp ? null : fist(skin, 0, true)
    if (right) {
      right.position.copy(toGun(m.grip))
      right.rotation.set(0.28, 0, 0)
      g.add(right)
    }
    let left = null
    if (m.fore && !this.fp) {
      left = fist(skin, 0, true)
      left.scale.x = -1
      if (m.pistol) {
        left.position.copy(toGun(m.fore)).add(V(-0.032, -0.012, 0.012))
        left.rotation.set(0.28, 0, 0)
      } else {
        left.position.copy(toGun(m.fore))
        left.rotation.set(Math.PI / 2 + 0.25, 0, 0.35)
      }
      g.add(left)
    }
    this.hands = [left, right]
    this.meta = m
    this.muzzle = m.muzzle ? toGun(m.muzzle) : null
    this.eject = m.eject ? toGun(m.eject) : null
    this.mag = m.mag ? toGun(m.mag) : null
    // базовая поза: рукоять в правом нижнем углу, ствол смотрит к прицелу
    const knife = !!m.knife,
      long = !nade && ["rifle", "sniper", "smg", "shotgun", "heavy"].includes(kindOf(w)),
      g0 = toGun(m.grip),
      want = m.grenade ? V(0.13, -0.13, -0.3) : knife ? V(0.14, -0.15, -0.31) : kindOf(w) === "sniper" ? V(0.14, -0.16, -0.32) : long ? V(0.13, -0.15, -0.3) : V(0.1, -0.125, -0.32),
      // громоздкие стволы (P90, M249) у бедра держим ниже и чуть дальше, чтобы не закрывали обзор
      _hip = m.hip && want.add(V(...m.hip)),
      r = m.grenade ? new T.Euler(0.2, 0.2, 0.1, "YXZ") : knife ? new T.Euler(0.45, 0.45, 0.3, "YXZ") : new T.Euler(0, 0, 0, "YXZ"),
      mz = this.muzzle
    // ствол сводится к перекрестию: длинный — почти параллельно взгляду (60 м), пистолет — на 14 м
    const conv = long ? 60 : 14
    if (!knife && mz) {
      const q = new T.Quaternion()
      for (let k = 0; k < 6; k++) {
        q.setFromEuler(r)
        const p = want.clone().sub(g0.clone().applyQuaternion(q)),
          M = p.add(mz.clone().applyQuaternion(q)),
          d = V(0, 0, -conv).sub(M).normalize()
        r.set(Math.asin(d.y), Math.atan2(-d.x, -d.z), 0, "YXZ")
      }
    }
    this.base = { p: want.clone().sub(g0.clone().applyEuler(r)), r }
    this.holder.rotation.order = "YXZ"
    // прицеливание: линия прицела точно на оси взгляда
    this.sight = null
    if (!nade && (m.sight || kindOf(w) === "rifle" || kindOf(w) === "heavy") && kindOf(w) !== "sniper") {
      // AK: коллиматор, глаз в 19 см за стеклом
      // коллиматор на крышке ствольной коробки (модель может быть масштабирована)
      const sc = model.scale.x,
        // у каждого ствола своя планка: [вдоль, высота] в метрах модели
        so = m.sight ? V(0, m.sight[1] - 0.12, m.sight[0] - DOT.z) : V(0, 0, 0)
      this.sight = redDotSight()
      this.sight.scale.setScalar(sc)
      this.sight.position.copy(so)
      g.add(this.sight)
      this.adsPos = V(-DOT.x * sc, -(DOT.y * sc + so.y), -0.24 - (DOT.z * sc + so.z))
    } else if (m.pistol) {
      // пистолет на вытянутых руках: верх мушки ровно в центре
      g.updateMatrixWorld(true)
      const bb = new T.Box3().setFromObject(model, true)
      this.adsPos = V(0, -(bb.max.y + 0.0015), -0.3 - bb.max.z)
    } else this.adsPos = long ? V(0, -0.052, -0.36 - g0.z * 0.4) : V(0, -0.066, -0.3 - g0.z)
    g.position.set(0, 0, 0)
    this.gun = g
    this.model = model
    this.holder.add(g)
    if (changed) {
      this.t.draw = 0
      this.t.drawT = 0
      this.t.inspect = -1
      this.cues = new Set()
    }
    if (this.flash) g.add(this.flash)
    if (this.flash && this.muzzle) this.flash.position.copy(this.muzzle)
  }
  attachFlash(f) {
    this.flash = f
    if (this.gun) {
      this.gun.add(f)
      if (this.muzzle) f.position.copy(this.muzzle)
    }
  }
  shoot() {
    this.t.kick = 1
    this.t.inspect = -1
    if (this.meta?.knife) {
      this.t.slash = 1
      this.t.slashDir = -this.t.slashDir
    }
  }
  // o: {dt, time, moving, speed, reload (0..1 или -1), zoom, dyaw, dpitch, dead}
  update(o) {
    const t = this.t,
      dt = o.dt
    if (!this.gun) return
    t.kick = Math.max(0, t.kick - dt * (heavyKick(this.weapon) ? 3 : 9))
    t.slash = Math.max(0, t.slash - dt * 3.2)
    t.draw = Math.min(1, t.draw + dt * 3)
    t.drawT += dt
    if (t.inspect >= 0) t.inspect += dt
    if (o.reload >= 0 || o.zoom || o.moving) t.inspect = -1
    t.ads += ((o.zoom && !this.meta.knife ? 1 : 0) - t.ads) * Math.min(1, dt * 14)
    if (this.sight) for (const d of this.sight.userData.dot) d.visible = t.ads > 0.75
    t.bob += dt * (o.moving ? 9.5 : 2)
    // инерция при повороте
    t.lag.x += (-o.dyaw * 0.9 - t.lag.x) * Math.min(1, dt * 10)
    t.lag.y += (o.dpitch * 0.9 - t.lag.y) * Math.min(1, dt * 10)
    t.lag.clampScalar(-0.09, 0.09)
    const b = this.base,
      h = this.holder,
      mv = o.moving ? 1 : 0.15,
      ads = t.ads,
      draw = 1 - Math.pow(1 - t.draw, 3),
      rl = o.reload >= 0 ? o.reload : -1,
      rk = rl >= 0 ? Math.sin(Math.min(1, rl) * Math.PI) : 0
    const bobX = Math.sin(t.bob) * 0.012 * mv * (1 - ads * 0.8),
      bobY = -Math.abs(Math.cos(t.bob)) * 0.011 * mv * (1 - ads * 0.8)
    h.position.set(
      b.p.x * (1 - ads) + this.adsPos.x * ads + bobX + t.lag.x * 0.4,
      b.p.y * (1 - ads) * (this.tall || 1) + this.adsPos.y * ads + bobY + t.lag.y * 0.3 - (1 - draw) * 0.3 - rk * 0.05 - (o.dead ? 0.5 : 0),
      b.p.z * (1 - ads) + this.adsPos.z * ads + t.kick * (this.meta.knife ? -0.06 : 0.055),
    )
    // бросок гранаты: замах назад-вверх, рывок вперёд, рука опускается
    if (o.throwT >= 0 && this.meta.grenade) {
      const k = o.throwT,
        wind = Math.sin(Math.min(1, k / 0.25) * Math.PI * 0.5) * (k < 0.25 ? 1 : Math.max(0, 1 - (k - 0.25) / 0.12)),
        push = k < 0.25 ? 0 : Math.sin(Math.min(1, (k - 0.25) / 0.2) * Math.PI)
      h.position.y += wind * 0.12 + push * 0.06 - Math.max(0, k - 0.45) * 0.8
      h.position.z += wind * 0.14 - push * 0.3
      h.position.x -= push * 0.05
    }
    this.gun.visible = !this.hideGun
    // удар ножом: взмах по дуге справа налево / слева направо, с выпадом вперёд
    let sx = 0,
      sy = 0,
      sz = 0,
      rx = 0,
      ry = 0,
      rz = 0
    if (this.meta.knife && !this.meta.grenade && t.slash > 0) {
      const p = 1 - t.slash,
        env = Math.sin(clamp01(p * 1.15) * Math.PI),
        sw = (ease(p * 1.3) - 0.5) * 2,
        d = t.slashDir
      sx = -d * sw * 0.13 * env
      sy = 0.035 * env - 0.035 * sw * d * env
      sz = -0.07 * env
      ry = d * sw * 0.85 * env
      rz = d * 0.75 * env
      rx = -0.35 * env
    }
    // осмотр
    const knife = this.meta.knife && !this.meta.grenade,
      fly = this.weapon === 3
    if (t.inspect >= 0) {
      const T0 = t.inspect,
        dur = fly ? 2.5 : knife ? 2.2 : 2.0,
        show = ease(span(T0, 0, 0.35)) - ease(span(T0, dur - 0.4, dur))
      sx -= 0.06 * show
      sy += 0.035 * show
      sz += 0.03 * show
      ry += (knife ? 0.75 : 0.95) * show
      rz -= (knife ? 0.5 : 0.35) * show
      rx += 0.2 * show
      if (!knife) rz += 0.55 * (ease(span(T0, 0.8, 1.1)) - ease(span(T0, 1.3, 1.6)))
      if (T0 > dur) t.inspect = -1
    }
    // трюки ножа в пальцах: достать и осмотр
    if (this.spin) {
      let fx = 0,
        fz = 0
      const D = t.drawT
      if (fly && this.bfly) {
        // раскрытие: клинок с ручкой вылетают вперёд, ручка делает круг и защёлкивается
        let a = Math.PI * (1 - ease(span(D, 0.08, 0.36))),
          b = Math.PI * (1 - ease(span(D, 0.33, 0.62)))
        fz += Math.sin(span(D, 0.05, 0.6) * Math.PI) * 0.45
        this.cue("flip", 0.12, D)
        this.cue("flip", 0.36, D)
        this.cue("lock", 0.62, D)
        if (t.inspect >= 0) {
          const I = t.inspect
          // закрыть — подбросить закрытым — раскрыть — показать клинок
          a += Math.PI * (ease(span(I, 0.55, 0.78)) - ease(span(I, 1.3, 1.56)))
          b += Math.PI * (ease(span(I, 0.4, 0.6)) - ease(span(I, 1.52, 1.82)))
          fx -= ease(span(I, 0.8, 1.22)) * TAU
          fz += ease(span(I, 1.9, 2.3)) * TAU
          for (const [n, at] of [["flip", 0.45], ["lock", 0.78], ["flip", 1.0], ["flip", 1.35], ["lock", 1.82], ["flip", 1.95]]) this.cue(n, at, I)
        }
        this.bfly.pivot.rotation.x = a
        this.bfly.h2pivot.rotation.x = b
      } else if (fly) {
        fx -= ease(span(D, 0.06, 0.62)) * 2 * TAU
        fz += ease(span(D, 0.12, 0.6)) * TAU
      } else {
        fz += ease(span(D, 0.08, 0.5)) * TAU
        this.cue("twirl", 0.1, D)
      }
      if (t.inspect >= 0 && !(fly && this.bfly)) {
        const I = t.inspect
        if (fly) {
          fx -= ease(span(I, 0.45, 1.2)) * 2 * TAU
          fz += ease(span(I, 0.55, 1.1)) * TAU + ease(span(I, 1.35, 1.7)) * Math.PI + ease(span(I, 1.85, 2.15)) * Math.PI
          for (const at of [0.55, 0.85, 1.15, 1.6, 2.05]) this.cue(at < 1.2 ? "flip" : "lock", at, I)
        } else {
          fz += ease(span(I, 0.5, 0.9)) * Math.PI + ease(span(I, 1.2, 1.7)) * Math.PI
          this.cue("twirl", 0.5, I)
          this.cue("twirl", 1.2, I)
        }
      }
      this.spin.rotation.set(fx, 0, fz)
    }
    h.position.x += sx
    h.position.y += sy
    h.position.z += sz
    h.rotation.set(
      b.r.x * (1 - ads) + t.kick * (heavyKick(this.weapon) ? 0.18 : 0.09) * (this.meta.knife ? 0 : 1) - (1 - draw) * 0.9 + rk * 0.35 + t.lag.y + rx,
      b.r.y * (1 - ads) + t.lag.x + ry,
      b.r.z * (1 - ads) + rk * 0.7 + t.lag.x * 0.6 + rz,
    )
    // в прицеливании плечи ниже — руки идут снизу, а не поперёк экрана
    if (this.fp) this.fp.group.position.set(0, -0.1 * ads, 0.06 * ads)
    this.group.updateMatrixWorld(true)
    if (this.fp) {
      const mode = this.meta.knife ? "knife" : this.meta.pistol ? "pistol" : "rifle"
      this.fp.solve(this.gun, this.gripP, this.lhP || this.foreP || this.gripP, mode, this.mag, rl, dt, !!this.lhP)
      return
    }
    // руки через IK
    this.arms.forEach(({ upper, fore, s }) => {
      const hand = this.hands[s > 0 ? 1 : 0]
      let tgt
      const reaching = s < 0 && rl >= 0 && rl > 0.12 && rl < 0.88
      if (hand && !reaching) {
        hand.visible = true
        tgt = hand.localToWorld(_t.copy(hand.userData.wrist))
        this.group.worldToLocal(tgt)
      } else {
        if (hand) hand.visible = false
        if (reaching && this.mag) {
          // левая рука уходит к магазину и за новым
          const k = Math.sin(((rl - 0.12) / 0.76) * Math.PI)
          tgt = this.gun.localToWorld(_t.copy(this.mag))
          this.group.worldToLocal(tgt)
          tgt.y -= k * 0.35
          tgt.x -= k * 0.1
        } else tgt = _t.set(-0.3, -0.75, -0.1)
      }
      solveArm(upper, fore, this.L1, this.L2, tgt, _pole.set(s * 0.9, -1, 0.4))
    })
  }
  muzzleWorld(out) {
    if (!this.muzzle) return null
    return this.gun.localToWorld(out.copy(this.muzzle))
  }
  ejectWorld(out) {
    if (!this.eject) return null
    return this.gun.localToWorld(out.copy(this.eject))
  }
}
