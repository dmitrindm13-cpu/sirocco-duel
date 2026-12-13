// Визуальные эффекты: частицы, вспышки, трассеры, следы от пуль, гильзы.
import * as T from "./three.js"

function spriteTex(draw, n = 64) {
  const c = document.createElement("canvas")
  c.width = c.height = n
  draw(c.getContext("2d"), n)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  return t
}
const softTex = spriteTex((g, n) => {
  const r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2)
  r.addColorStop(0, "rgba(255,255,255,1)")
  r.addColorStop(0.35, "rgba(255,255,255,.55)")
  r.addColorStop(1, "rgba(255,255,255,0)")
  g.fillStyle = r
  g.fillRect(0, 0, n, n)
})
const smokeTex = spriteTex((g, n) => {
  for (let i = 0; i < 26; i++) {
    const x = n / 2 + (Math.random() - 0.5) * n * 0.45,
      y = n / 2 + (Math.random() - 0.5) * n * 0.45,
      rr = n * (0.12 + Math.random() * 0.18),
      r = g.createRadialGradient(x, y, 0, x, y, rr)
    r.addColorStop(0, "rgba(255,255,255,.28)")
    r.addColorStop(1, "rgba(255,255,255,0)")
    g.fillStyle = r
    g.fillRect(0, 0, n, n)
  }
}, 128)
// плотный клуб дыма для гранаты
const denseSmokeTex = spriteTex((g, n) => {
  for (let i = 0; i < 40; i++) {
    const x = n / 2 + (Math.random() - 0.5) * n * 0.5,
      y = n / 2 + (Math.random() - 0.5) * n * 0.5,
      rr = n * (0.14 + Math.random() * 0.2),
      r = g.createRadialGradient(x, y, 0, x, y, rr),
      v = 200 + Math.floor(Math.random() * 55)
    r.addColorStop(0, "rgba(" + v + "," + v + "," + v + ",.55)")
    r.addColorStop(0.6, "rgba(" + v + "," + v + "," + v + ",.25)")
    r.addColorStop(1, "rgba(" + v + "," + v + "," + v + ",0)")
    g.fillStyle = r
    g.fillRect(0, 0, n, n)
  }
}, 128)
export const flashTex = spriteTex((g, n) => {
  g.translate(n / 2, n / 2)
  const r = g.createRadialGradient(0, 0, 0, 0, 0, n / 2)
  r.addColorStop(0, "rgba(255,255,240,1)")
  r.addColorStop(0.25, "rgba(255,210,120,.9)")
  r.addColorStop(1, "rgba(255,120,20,0)")
  g.fillStyle = r
  for (let k = 0; k < 7; k++) {
    g.rotate((Math.PI * 2) / 7)
    g.beginPath()
    g.moveTo(0, -n * 0.06)
    g.lineTo(n * (0.32 + Math.random() * 0.18), 0)
    g.lineTo(0, n * 0.06)
    g.fill()
  }
  g.beginPath()
  g.arc(0, 0, n * 0.17, 0, 7)
  g.fill()
}, 128)
const holeTex = spriteTex((g, n) => {
  const r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2)
  r.addColorStop(0, "rgba(10,6,4,1)")
  r.addColorStop(0.22, "rgba(20,12,6,.95)")
  r.addColorStop(0.4, "rgba(60,40,25,.6)")
  r.addColorStop(1, "rgba(60,40,25,0)")
  g.fillStyle = r
  g.fillRect(0, 0, n, n)
})
const splatTex = spriteTex((g, n) => {
  g.fillStyle = "rgba(110,8,10,.9)"
  for (let i = 0; i < 14; i++) {
    g.beginPath()
    g.arc(n / 2 + (Math.random() - 0.5) * n * 0.6, n / 2 + (Math.random() - 0.5) * n * 0.6, n * (0.04 + Math.random() * 0.12), 0, 7)
    g.fill()
  }
}, 128)

const PVERT = `attribute float size;attribute vec4 rgba;attribute float spin;uniform float scale;varying vec4 vC;varying float vS;
void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=min(size*scale/max(.05,-mv.z),256.);vC=rgba;vS=spin;}`
const PFRAG = `uniform sampler2D map;varying vec4 vC;varying float vS;
void main(){vec2 p=gl_PointCoord-.5;float c=cos(vS),s=sin(vS);p=mat2(c,-s,s,c)*p+.5;vec4 t=texture2D(map,p);gl_FragColor=vec4(vC.rgb*t.rgb,vC.a*t.a);}`

class Particles {
  constructor(n, tex, additive) {
    this.n = n
    this.pos = new Float32Array(n * 3)
    this.rgba = new Float32Array(n * 4)
    this.size = new Float32Array(n)
    this.spin = new Float32Array(n)
    this.p = Array.from({ length: n }, () => ({ life: 0, max: 1, v: new T.Vector3(), c: [1, 1, 1, 1], s0: 0, s1: 0, g: 0, drag: 0, rot: 0, vr: 0 }))
    const g = new T.BufferGeometry()
    this.attrs = {
      position: new T.BufferAttribute(this.pos, 3),
      rgba: new T.BufferAttribute(this.rgba, 4),
      size: new T.BufferAttribute(this.size, 1),
      spin: new T.BufferAttribute(this.spin, 1),
    }
    for (const k in this.attrs) {
      this.attrs[k].setUsage(T.DynamicDrawUsage)
      g.setAttribute(k, this.attrs[k])
    }
    this.mat = new T.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 500 } },
      vertexShader: PVERT,
      fragmentShader: PFRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? T.AdditiveBlending : T.NormalBlending,
    })
    this.points = new T.Points(g, this.mat)
    this.points.frustumCulled = false
    this.points.renderOrder = additive ? 3 : 2
    this.i = 0
  }
  spawn(x, y, z, vx, vy, vz, o) {
    const k = this.i++ % this.n,
      p = this.p[k]
    this.pos[k * 3] = x
    this.pos[k * 3 + 1] = y
    this.pos[k * 3 + 2] = z
    p.v.set(vx, vy, vz)
    p.life = p.max = o.life
    p.c = o.color
    p.s0 = o.size
    p.s1 = o.grow ?? o.size
    p.g = o.gravity ?? 0
    p.drag = o.drag ?? 0
    p.rot = Math.random() * 6.28
    p.vr = (Math.random() - 0.5) * (o.spin ?? 1)
  }
  update(dt) {
    for (let k = 0; k < this.n; k++) {
      const p = this.p[k]
      if (p.life <= 0) {
        this.rgba[k * 4 + 3] = 0
        this.size[k] = 0
        continue
      }
      p.life -= dt
      const t = 1 - p.life / p.max
      p.v.y -= p.g * dt
      p.v.multiplyScalar(Math.max(0, 1 - p.drag * dt))
      this.pos[k * 3] += p.v.x * dt
      this.pos[k * 3 + 1] += p.v.y * dt
      this.pos[k * 3 + 2] += p.v.z * dt
      if (this.pos[k * 3 + 1] < 0.01 && p.g > 0) {
        this.pos[k * 3 + 1] = 0.01
        p.v.set(p.v.x * 0.3, 0, p.v.z * 0.3)
      }
      p.rot += p.vr * dt
      this.spin[k] = p.rot
      this.size[k] = p.s0 + (p.s1 - p.s0) * t
      const fade = p.life <= 0 ? 0 : Math.min(1, (1 - t) * 2.2)
      this.rgba[k * 4] = p.c[0]
      this.rgba[k * 4 + 1] = p.c[1]
      this.rgba[k * 4 + 2] = p.c[2]
      this.rgba[k * 4 + 3] = p.c[3] * fade
    }
    for (const k in this.attrs) this.attrs[k].needsUpdate = true
  }
}

export function effects(scene, overlay) {
  const glowP = new Particles(220, softTex, true),
    smokeP = new Particles(160, smokeTex, false)
  scene.add(glowP.points, smokeP.points)

  // трассеры
  const tracerMat = new T.MeshBasicMaterial({ color: new T.Color(2.2, 1.6, 0.8), transparent: true, blending: T.AdditiveBlending, depthWrite: false })
  const tracers = Array.from({ length: 8 }, () => {
    const m = new T.Mesh(new T.CylinderGeometry(0.012, 0.006, 1, 5, 1, true).rotateX(Math.PI / 2), tracerMat.clone())
    m.visible = false
    m.frustumCulled = false
    scene.add(m)
    return { m, life: 0, from: new T.Vector3(), to: new T.Vector3() }
  })
  let tracerI = 0

  // следы от пуль
  const decalGeo = new T.PlaneGeometry(1, 1),
    holeMat = new T.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
    splatMat = new T.MeshBasicMaterial({ map: splatTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })
  const decals = Array.from({ length: 60 }, () => {
    const m = new T.Mesh(decalGeo, holeMat)
    m.visible = false
    scene.add(m)
    return m
  })
  let decalI = 0
  function decal(p, n, size, mat) {
    const m = decals[decalI++ % decals.length]
    m.material = mat
    m.position.copy(p).addScaledVector(n, 0.012)
    m.lookAt(_a.copy(m.position).add(n))
    m.rotateZ(Math.random() * 6.28)
    m.scale.setScalar(size)
    m.visible = true
  }

  // гильзы
  const brass = new T.MeshStandardMaterial({ color: 0xd8a842, metalness: 0.9, roughness: 0.3 })
  const shells = Array.from({ length: 10 }, () => {
    const m = new T.Mesh(new T.CylinderGeometry(0.006, 0.006, 0.026, 6), brass)
    m.visible = false
    overlay.add(m)
    return { m, v: new T.Vector3(), life: 0, w: new T.Vector3() }
  })
  let shellI = 0

  const _a = new T.Vector3()
  const rnd = (a) => (Math.random() - 0.5) * a

  return {
    glowP,
    smokeP,
    setScale(px) {
      glowP.mat.uniforms.scale.value = px
      smokeP.mat.uniforms.scale.value = px
    },
    // дым и искры у дула (в мире)
    muzzle(p, dir, big) {
      for (let i = 0; i < (big ? 5 : 3); i++)
        glowP.spawn(p.x, p.y, p.z, dir.x * 3 + rnd(1.5), dir.y * 3 + rnd(1.5), dir.z * 3 + rnd(1.5), { life: 0.06 + Math.random() * 0.05, size: big ? 0.5 : 0.3, grow: 0.05, color: [4, 2.6, 1.2, 1] })
      for (let i = 0; i < 2; i++)
        smokeP.spawn(p.x, p.y, p.z, dir.x * 1.2 + rnd(0.4), 0.4 + rnd(0.3), dir.z * 1.2 + rnd(0.4), { life: 0.9, size: 0.12, grow: 0.7, color: [0.85, 0.82, 0.78, 0.35], drag: 2.5 })
    },
    tracer(from, to) {
      const t = tracers[tracerI++ % tracers.length]
      t.from.copy(from)
      t.to.copy(to)
      t.life = 1
      t.m.visible = true
    },
    // попадание в стену/землю: искры, пыль, след
    impact(p, n, color = [0.8, 0.7, 0.55]) {
      for (let i = 0; i < 7; i++)
        glowP.spawn(p.x, p.y, p.z, n.x * 3 + rnd(5), n.y * 3 + Math.random() * 3, n.z * 3 + rnd(5), { life: 0.25 + Math.random() * 0.2, size: 0.05, color: [5, 3, 1.2, 1], gravity: 12 })
      for (let i = 0; i < 4; i++)
        smokeP.spawn(p.x, p.y, p.z, n.x * 1.5 + rnd(0.8), n.y * 1.5 + rnd(0.8) + 0.3, n.z * 1.5 + rnd(0.8), { life: 1.1 + Math.random() * 0.6, size: 0.15, grow: 0.9, color: [...color, 0.55], drag: 3, gravity: -0.2 })
      for (let i = 0; i < 4; i++)
        smokeP.spawn(p.x, p.y, p.z, n.x * 2 + rnd(3), n.y * 2 + Math.random() * 2, n.z * 2 + rnd(3), { life: 0.6, size: 0.04, color: [0.35, 0.28, 0.2, 1], gravity: 10 })
      decal(p, n, 0.16 + Math.random() * 0.05, holeMat)
    },
    // попадание в игрока
    hit(p, dir, blood, head) {
      if (blood) {
        for (let i = 0; i < (head ? 16 : 10); i++)
          smokeP.spawn(p.x, p.y, p.z, dir.x * 2 + rnd(2.5), rnd(2) + 0.8, dir.z * 2 + rnd(2.5), { life: 0.5 + Math.random() * 0.4, size: 0.06 + Math.random() * 0.08, grow: 0.2, color: [0.5, 0.02, 0.03, 0.9], gravity: 6, drag: 1.5 })
        for (let i = 0; i < 3; i++)
          smokeP.spawn(p.x, p.y, p.z, dir.x + rnd(1), rnd(0.5), dir.z + rnd(1), { life: 0.7, size: 0.2, grow: 0.7, color: [0.55, 0.05, 0.05, 0.45], drag: 4 })
        _a.set(p.x + dir.x * 0.8 + rnd(0.5), 0, p.z + dir.z * 0.8 + rnd(0.5))
        decal(_a, new T.Vector3(0, 1, 0), 0.6 + Math.random() * 0.5, splatMat)
      } else {
        for (let i = 0; i < 12; i++)
          glowP.spawn(p.x, p.y, p.z, rnd(5), rnd(5) + 1, rnd(5), { life: 0.3, size: 0.07, color: head ? [5, 4, 0.8, 1] : [3, 3.5, 4.5, 1], gravity: 6 })
      }
    },
    // гильза (координаты камеры)
    shell(p, big) {
      const s = shells[shellI++ % shells.length]
      s.m.position.copy(p)
      s.m.scale.setScalar(big ? 1.4 : 1)
      s.v.set(0.9 + Math.random() * 0.4, 0.9 + Math.random() * 0.3, 0.2 + Math.random() * 0.2)
      s.w.set(rnd(30), rnd(30), rnd(30))
      s.life = 0.55
      s.m.visible = true
    },
    update(dt, cam) {
      glowP.update(dt)
      smokeP.update(dt)
      for (const t of tracers) {
        if (!t.m.visible) continue
        t.life -= dt * 14
        if (t.life <= 0) {
          t.m.visible = false
          continue
        }
        // короткий трассер летит от дула к цели
        const k = 1 - t.life,
          a = _a.lerpVectors(t.from, t.to, Math.max(0, k - 0.25)),
          b = new T.Vector3().lerpVectors(t.from, t.to, Math.min(1, k + 0.12)),
          len = a.distanceTo(b)
        t.m.position.lerpVectors(a, b, 0.5)
        t.m.lookAt(b)
        t.m.scale.set(1, 1, Math.max(0.01, len))
        t.m.material.opacity = Math.min(1, t.life * 2)
      }
      for (const s of shells) {
        if (!s.m.visible) continue
        s.life -= dt
        s.v.y -= 6 * dt
        s.m.position.addScaledVector(s.v, dt)
        s.m.rotation.x += s.w.x * dt
        s.m.rotation.y += s.w.y * dt
        s.m.rotation.z += s.w.z * dt
        if (s.life <= 0) s.m.visible = false
      }
    },
  }
}

// Облако дымовой гранаты: объёмные слои-билборды, плотно закрывают обзор
export class SmokeCloud {
  constructor(scene, x, y, z) {
    this.group = new T.Group()
    this.group.position.set(x, y || 0, z)
    this.parts = []
    this.mat = new T.MeshBasicMaterial({ map: denseSmokeTex, color: 0xb9bdc2, transparent: true, depthWrite: false, opacity: 0, fog: true })
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * 6.28,
        r = Math.sqrt(Math.random()),
        m = new T.Mesh(new T.PlaneGeometry(1, 1), this.mat.clone())
      m.userData = { a, r, h: 0.3 + Math.random() * 2.4, s: 2.4 + Math.random() * 1.6, spin: (Math.random() - 0.5) * 0.3 }
      this.group.add(m)
      this.parts.push(m)
    }
    scene.add(this.group)
    this.scene = scene
  }
  // age — секунды с момента взрыва, left — сколько осталось
  update(age, left, cam) {
    const grow = Math.min(1, age / 1.6),
      R = 0.6 + 2.8 * grow,
      fade = Math.min(1, left / 2.5) * Math.min(1, age / 0.4)
    for (const m of this.parts) {
      const u = m.userData
      m.position.set(Math.cos(u.a + age * 0.03) * u.r * R, u.h * (0.5 + 0.5 * grow) + Math.sin(age * 0.4 + u.a) * 0.08, Math.sin(u.a + age * 0.03) * u.r * R)
      m.quaternion.copy(cam.quaternion)
      m.rotateZ(u.a + age * u.spin)
      m.scale.setScalar(u.s * (0.5 + 0.5 * grow))
      m.material.opacity = 0.95 * fade
    }
    this.radius = R
    this.fade = fade
  }
  dispose() {
    this.scene.remove(this.group)
    for (const m of this.parts) {
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}

// Граната в полёте
export function grenadeMesh(type) {
  const g = new T.Group(),
    body = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 0.11, 12), new T.MeshStandardMaterial({ color: type ? 0x50565c : 0x5d6a4a, metalness: 0.6, roughness: 0.4 })),
    top = new T.Mesh(new T.CylinderGeometry(0.018, 0.024, 0.03, 10), new T.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.9, roughness: 0.3 })),
    band = new T.Mesh(new T.CylinderGeometry(0.036, 0.036, 0.018, 12), new T.MeshStandardMaterial({ color: type ? 0xf2d64b : 0xe6e6e6, roughness: 0.6 }))
  top.position.y = 0.068
  band.position.y = 0.02
  g.add(body, top, band)
  g.traverse((o) => o.isMesh && (o.castShadow = true))
  return g
}

// Вспышка у дула для рук от первого лица
export function viewFlash() {
  const g = new T.Group(),
    m = new T.MeshBasicMaterial({ map: flashTex, color: new T.Color(3.5, 2.6, 1.6), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })
  for (let i = 0; i < 3; i++) {
    const pivot = new T.Group(),
      p = new T.Mesh(new T.PlaneGeometry(0.34, 0.15), m)
    pivot.rotation.z = (i * Math.PI) / 3
    p.rotation.y = Math.PI / 2
    p.position.z = -0.13
    pivot.add(p)
    g.add(pivot)
  }
  const front = new T.Mesh(new T.PlaneGeometry(0.14, 0.14), m)
  g.add(front)
  g.visible = false
  g.userData.front = front
  return g
}
