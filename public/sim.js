// Правила дуэли. Работают на телефоне, который создал комнату (хост).
// Порт server.py: те же оружие, урон, раунды до 5 побед.
// Новое: хедшоты, движение считается у игрока и проверяется хостом.

// [интервал, урон, магазин, перезарядка]
export const STATS = [
  [0.113, 27, 24, 1.6], // 0 AK
  [1.1, 100, 5, 2], // 1 AWP
  [0.38, 55, 0, 0], // 2 M9
  [0.31, 45, 0, 0], // 3 Butterfly
  [0.25, 41, 9, 1.2], // 4 Deagle
  [0.19, 27, 14, 1.2], // 5 Compact
  [0.31, 50, 8, 1.5], // 6 Heavy
  [0.22, 30, 12, 1.2], // 7 Silent
  [0.2, 34, 13, 1.25], // 8 Competition
  [0.45, 64, 6, 1.7], // 9 Revolver
  [0.1, 19, 18, 1.45], // 10 Machine
]
export const WIN = 5
// Режимы матча
export const MODES = {
  rounds: "Раунды",
  dm: "Бой насмерть",
}
export const ARMS = {
  all: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  knives: [2, 3],
  snipers: [1, 2, 3],
  pistols: [4, 5, 6, 7, 8, 9, 10, 2, 3],
}
export const defaultConfig = () => ({ mode: "rounds", arms: "all", win: 5, nades: true })
export function normConfig(c = {}) {
  const d = defaultConfig()
  return {
    mode: MODES[c.mode] ? c.mode : d.mode,
    arms: ARMS[c.arms] ? c.arms : d.arms,
    win: Math.max(1, Math.min(50, c.win | 0 || d.win)),
    nades: c.nades !== false,
  }
}
// точки возрождения для боя насмерть
export const SPAWNS = [
  [0, 19, Math.PI * 0],
  [0, -19, Math.PI],
  [-14, 19, 0],
  [14, -19, Math.PI],
  [-15.5, -10, Math.PI / 2],
  [15.5, 10, -Math.PI / 2],
  [-6, -18.5, Math.PI],
  [6, 18.5, 0],
  [-3, 9.5, 0],
  [3, -9.5, Math.PI],
  [-14.5, 8.5, -Math.PI / 2],
  [14.5, -8.5, Math.PI / 2],
]
export const EYE = 1.5
export const HEAD = 1.45 // выше этой высоты — голова
export const TOP = 1.91
export const RADIUS = 0.35
export const isKnife = (w) => w === 2 || w === 3
export const CROUCH_EYE = 1.05
export const LEAN = 0.42
export const eyeOf = (p) => (p.crouch ? CROUCH_EYE : EYE)
export const speedOf = (w) => (isKnife(w) ? 5.8 : 4.6)

let walls = []
export function setWalls(w) {
  walls = w
}

// Коробки карты: [x, z, ширина, глубина, верх, низ=0]
export function blocked(x, z) {
  for (const [a, b, w, d, , y0] of walls)
    if ((y0 || 0) < 1.8 && Math.abs(x - a) < w / 2 + RADIUS && Math.abs(z - b) < d / 2 + RADIUS)
      return true
  return false
}

// Луч в 3D: от (x, y, z) по горизонтали (dx, dz), высота меняется на slope за метр.
// Учитывает высоту коробок: можно стрелять в окно и над ящиком.
export function clear3(x, y, z, dx, dz, slope, t) {
  for (const [a, b, w, d, h, y0 = 0] of walls) {
    const ix = 1 / (dx || 1e-10),
      iz = 1 / (dz || 1e-10)
    let u = (a - w / 2 - x) * ix,
      v = (a + w / 2 - x) * ix,
      s0 = (b - d / 2 - z) * iz,
      r = (b + d / 2 - z) * iz
    if (u > v) [u, v] = [v, u]
    if (s0 > r) [s0, r] = [r, s0]
    let lo = Math.max(0, u, s0),
      hi = Math.min(t, v, r)
    if (lo >= hi) continue
    if (Math.abs(slope) < 1e-6) {
      if (y < y0 || y > h) continue
    } else {
      let ya = (y0 - y) / slope,
        yb = (h - y) / slope
      if (ya > yb) [ya, yb] = [yb, ya]
      lo = Math.max(lo, ya)
      hi = Math.min(hi, yb)
    }
    if (lo < hi) return false
  }
  return true
}

// Дома, в которые можно зайти (индексы в map.json), — полые, с дверями и окнами
export const ENTER = [4, 5, 9, 10]
export const WALL_T = 0.3
export function houseOpenings(len, door) {
  const o = []
  if (door) {
    o.push({ c: 0, w: 1.5, y0: 0, y1: 2.4, door: true })
    if (len >= 6) for (const k of [-1, 1]) o.push({ c: k * (len / 2 - 1.25), w: 0.95, y0: 1.0, y1: 2.15 })
  } else {
    o.push({ c: 0, w: 1.3, y0: 1.0, y1: 2.15 })
  }
  return o
}
export function houseSides([x, z, w, d]) {
  const T = WALL_T,
    doorsOnZ = w >= d
  return [
    { along: "x", fixed: z - d / 2 + T / 2, len: w, door: doorsOnZ, out: -1 },
    { along: "x", fixed: z + d / 2 - T / 2, len: w, door: doorsOnZ, out: 1 },
    { along: "z", fixed: x - w / 2 + T / 2, len: d, door: !doorsOnZ, out: -1 },
    { along: "z", fixed: x + w / 2 - T / 2, len: d, door: !doorsOnZ, out: 1 },
  ]
}
export function houseBoxes(b) {
  const [x, z, w, d, h] = b,
    T = WALL_T,
    out = []
  for (const sd of houseSides(b)) {
    const half = sd.len / 2,
      a0 = sd.along === "z" ? -half + T : -half,
      a1 = sd.along === "z" ? half - T : half,
      put = (s0, s1, y0, y1) => {
        if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return
        const m = (s0 + s1) / 2,
          L = s1 - s0
        out.push(sd.along === "x" ? [x + m, sd.fixed, L, T, y1, y0] : [sd.fixed, z + m, T, L, y1, y0])
      }
    let cur = a0
    for (const o of houseOpenings(sd.len, sd.door).sort((p, q) => p.c - q.c)) {
      const s0 = o.c - o.w / 2,
        s1 = o.c + o.w / 2
      put(cur, s0, 0, h)
      put(s0, s1, 0, o.y0)
      put(s0, s1, o.y1, h)
      cur = s1
    }
    put(cur, a1, 0, h)
  }
  out.push([x, z, w, d, h, h - 0.25]) // крыша
  return out
}
export function expandMap(map) {
  const out = []
  map.forEach((b, i) => (ENTER.includes(i) ? out.push(...houseBoxes(b)) : out.push(b)))
  return out
}

// Есть ли прямая видимость по горизонтали на расстояние t
export function clear(x, z, dx, dz, t) {
  for (const [a, b, w, d] of walls) {
    const ix = 1 / (dx || 1e-10),
      iz = 1 / (dz || 1e-10)
    let u = (a - w / 2 - x) * ix,
      v = (a + w / 2 - x) * ix,
      s = (b - d / 2 - z) * iz,
      r = (b + d / 2 - z) * iz
    if (u > v) [u, v] = [v, u]
    if (s > r) [s, r] = [r, s]
    if (Math.max(0, u, s) < Math.min(t, v, r)) return false
  }
  return true
}

// Сдвиг с учётом стен (скольжение вдоль препятствий)
export function slide(x, z, nx, nz) {
  if (!blocked(nx, z)) x = nx
  if (!blocked(x, nz)) z = nz
  return [x, z]
}

export function spawn(side) {
  return { x: 0, z: 19 * (1 - 2 * side), yaw: Math.PI * side }
}

export class Player {
  constructor(side, skin, name = "") {
    this.side = side
    this.skin = skin
    this.name = name
    this.score = 0
    this.seq = 0 // число выстрелов
    this.hits = 0 // число попаданий
    this.heads = 0 // число хедшотов
    this.reloads = 0
    this.lastReloadReq = 0
    this.reset()
  }
  reset() {
    const s = spawn(this.side)
    this.x = s.x
    this.z = s.z
    this.yaw = s.yaw
    this.pitch = 0
    this.y = 0
    this.crouch = false
    this.hp = 100
    this.fire = false
    this.weapon = 0
    this.ammo = STATS.map((s) => s[2])
    this.reload = 0
    this.delay = 0
    this.moved = 0
    const cfg = this.cfg || defaultConfig()
    this.nades = cfg.nades ? [1, 1] : [0, 0] // [дымовая, слеповая] на раунд
    this.weapon = ARMS[cfg.arms][0]
    this.respawnAt = 0
    this.blindUntil = 0
  }
  control(m, now, room) {
    const num = (v, lim, d = 0) => {
      v = Number(v)
      return Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : d
    }
    this.yaw = num(m.yaw, 1e5, this.yaw)
    this.pitch = num(m.pitch, 1.4, 0)
    this.fire = !!m.fire
    this.crouch = !!m.crouch
    this.lean = num(m.lean, 1, 0)
    this.ts = num(m.ts, 1e12, 0)
    this.y = num(m.y, 1.6, 0)
    if (this.y < 0) this.y = 0
    const i = m.weapon | 0
    if (i >= 0 && i < STATS.length && this.weapon !== i && ARMS[(this.cfg || defaultConfig()).arms].includes(i)) {
      this.weapon = i
      this.delay = Math.max(this.delay, now + 0.22)
      this.reload = 0
    }
    // гранаты: счётчики бросков от игрока
    for (const [k, type] of [
      ["smokeN", 0],
      ["flashN", 1],
    ]) {
      const n = m[k] | 0
      if (n > (this["last" + k] || 0)) {
        this["last" + k] = n
        if (this.nades[type] > 0 && this.hp > 0 && (room.live(now) || !room.players[1 - this.side])) {
          this.nades[type]--
          room.throwNade(this, type, now)
        }
      }
    }
    const r = m.reload | 0
    if (r > this.lastReloadReq) {
      this.lastReloadReq = r
      this.refill(now)
    }
    // Движение: позицию считает сам игрок, хост проверяет стены и скорость
    const alone = !room.players[1 - this.side]
    if ((room.live(now) || alone) && m.round === room.round && this.hp > 0) {
      const x = num(m.x, 30, this.x),
        z = num(m.z, 30, this.z),
        dt = Math.min(0.5, now - (this.moved || now)),
        max = speedOf(this.weapon) * 1.25 * dt + 0.6
      if (Math.hypot(x - this.x, z - this.z) <= max && !blocked(x, z)) {
        this.x = x
        this.z = z
      }
    }
    this.moved = now
  }
  refill(now) {
    const i = this.weapon,
      cap = STATS[i][2]
    if (cap && !this.reload && this.ammo[i] < cap) {
      this.reload = now + STATS[i][3]
      this.reloads++
    }
  }
  update(now) {
    if (this.reload && now >= this.reload) {
      this.ammo[this.weapon] = STATS[this.weapon][2]
      this.reload = 0
    }
  }
  // Возвращает урон по сопернику (0 если мимо)
  shoot(q, now) {
    if (!this.fire || this.delay > now || this.reload || this.hp <= 0) return 0
    const i = this.weapon,
      [rate, points, cap] = STATS[i]
    if (cap && !this.ammo[i]) {
      this.refill(now)
      return 0
    }
    this.seq++
    this.delay = now + rate
    if (cap) this.ammo[i]--
    if (!q || q.hp <= 0) return 0
    const dx = -Math.sin(this.yaw),
      dz = -Math.cos(this.yaw),
      // выглядывание: глаз стрелка и корпус цели смещаются вбок
      sl = (this.lean || 0) * LEAN,
      tl = (q.lean || 0) * LEAN * 0.8,
      ex = this.x + Math.cos(this.yaw) * sl,
      ez = this.z - Math.sin(this.yaw) * sl,
      x = q.x + Math.cos(q.yaw) * tl - ex,
      z = q.z - Math.sin(q.yaw) * tl - ez,
      t = dx * x + dz * z,
      side = Math.abs(x * dz - z * dx),
      y = this.y + eyeOf(this) + Math.tan(this.pitch) * t,
      range = cap ? 70 : 2,
      base = q.y || 0,
      top = base + (q.crouch ? 1.35 : TOP),
      head = base + (q.crouch ? 0.95 : HEAD)
    if (!(t > 0 && t < range && clear3(ex, this.y + eyeOf(this), ez, dx, dz, Math.tan(this.pitch), t))) return 0
    // урон по частям тела: голова ×2.5, живот ×1.25, грудь ×1, руки и ноги ×0.75
    let dmg = 0,
      zone = ""
    const c = q.crouch ? 0.7 : 1,
      rel = y - base
    if (y > head && y < top && side < 0.3) {
      zone = "head"
      this.heads++
    } else if (y > base && y <= head + 0.05 && side < 0.405) {
      if (rel < 0.85 * c) zone = "legs"
      else if (side > 0.25) zone = "arm"
      else if (rel < 1.1 * c) zone = "belly"
      else zone = "chest"
    }
    if (!zone) return 0
    const mult = isKnife(i) ? 1 : { head: 2.5, belly: 1.25, chest: 1, arm: 0.75, legs: 0.75 }[zone]
    dmg = Math.round(points * mult)
    this.zone = zone
    this.hits++
    q.hp = Math.max(0, q.hp - dmg)
    return dmg
  }
  state() {
    return {
      x: +this.x.toFixed(3),
      z: +this.z.toFixed(3),
      yaw: +this.yaw.toFixed(3),
      pitch: +this.pitch.toFixed(3),
      y: +this.y.toFixed(3),
      crouch: this.crouch,
      lean: +(this.lean || 0).toFixed(2),
      ts: Math.round(this.ts || 0),
      hp: this.hp,
      score: this.score,
      weapon: this.weapon,
      life: this.life || 0,
      respawn: this.hp <= 0 && this.respawnAt ? 1 : 0,
      skin: this.skin,
      seq: this.seq,
      hits: this.hits,
      heads: this.heads,
      ammo: this.ammo[this.weapon],
      reloading: !!this.reload,
      name: this.name,
      zone: this.zone || "",
      nades: this.nades,
      blind: this.blindSeq ? [this.blindSeq, +this.blindAmt.toFixed(2), +this.blindDur.toFixed(2)] : null,
    }
  }
}

export class Room {
  constructor(rand = Math.random, cfg) {
    this.cfg = normConfig(cfg)
    this.players = [null, null]
    this.start = 0
    this.winner = -1
    this.round = 1
    this.tickNo = 0
    this.rand = rand
    this.nadesInAir = []
    this.smokes = []
    this.events = []
    this.evSeq = 0
    this.nadeId = 0
    this.lastTick = 0
  }
  event(e) {
    e.seq = ++this.evSeq
    this.events.push(e)
    if (this.events.length > 12) this.events.shift()
  }
  throwNade(p, type, now) {
    const pitch = p.pitch + 0.12,
      dx = -Math.sin(p.yaw) * Math.cos(pitch),
      dy = Math.sin(pitch),
      dz = -Math.cos(p.yaw) * Math.cos(pitch),
      sp = 13
    const ey = p.y + eyeOf(p)
    this.nadesInAir.push({
      id: ++this.nadeId,
      type,
      x: p.x + dx * 0.4,
      y: ey - 0.1,
      z: p.z + dz * 0.4,
      vx: dx * sp,
      vy: dy * sp + 2,
      vz: dz * sp,
      fuse: now + (type ? 1.5 : 1.7),
      owner: p.side,
    })
    this.event({ k: "throw", type, side: p.side })
  }
  stepNades(now, dt) {
    const inWall = (x, y, z) => {
      for (const [a, b, w, d, h, y0 = 0] of walls) if (Math.abs(x - a) < w / 2 + 0.06 && Math.abs(z - b) < d / 2 + 0.06 && y < h && y > y0) return true
      return false
    }
    for (const g of this.nadesInAir) {
      const steps = 3,
        h = dt / steps
      for (let k = 0; k < steps; k++) {
        g.vy -= 16 * h
        let nx = g.x + g.vx * h,
          ny = g.y + g.vy * h,
          nz = g.z + g.vz * h,
          bounced = false
        if (inWall(nx, g.y, g.z)) {
          g.vx *= -0.45
          nx = g.x
          bounced = true
        }
        if (inWall(nx, g.y, nz)) {
          g.vz *= -0.45
          nz = g.z
          bounced = true
        }
        if (inWall(nx, ny, nz) && g.vy < 0) {
          // упала на крышу ящика
          g.vy *= -0.3
          g.vx *= 0.6
          g.vz *= 0.6
          ny = g.y
          bounced = true
        }
        if (ny < 0.06) {
          ny = 0.06
          if (g.vy < -1.2) bounced = true
          g.vy = -g.vy * 0.32
          g.vx *= 0.62
          g.vz *= 0.62
        }
        g.x = Math.max(-40, Math.min(40, nx))
        g.y = ny
        g.z = Math.max(-40, Math.min(40, nz))
        if (bounced && now - (g.lastBounce || 0) > 0.12) {
          g.lastBounce = now
          this.event({ k: "bounce", x: g.x, y: g.y, z: g.z })
        }
      }
      if (now >= g.fuse) {
        g.done = true
        if (g.type === 0) {
          this.smokes.push({ x: g.x, z: g.z, y: g.y, start: now, until: now + 15 })
          this.event({ k: "smoke", x: g.x, y: g.y, z: g.z })
        } else {
          this.event({ k: "flash", x: g.x, y: g.y, z: g.z })
          for (const q of this.players) {
            if (!q || q.hp <= 0) continue
            const ey = q.y + eyeOf(q),
              tx = g.x - q.x,
              tz = g.z - q.z,
              ty = g.y - ey,
              dist = Math.hypot(tx, ty, tz),
              flat = Math.hypot(tx, tz) || 1e-3
            if (dist > 24 || !clear3(q.x, ey, q.z, tx / flat, tz / flat, ty / flat, flat - 0.1)) continue
            const fx = -Math.sin(q.yaw) * Math.cos(q.pitch),
              fy = Math.sin(q.pitch),
              fz = -Math.cos(q.yaw) * Math.cos(q.pitch),
              dot = (fx * tx + fy * ty + fz * tz) / dist,
              face = Math.max(0, Math.min(1, (dot + 0.25) / 1.15)),
              amt = Math.max(0, 1 - dist / 24) * (0.25 + 0.75 * face) * (q.side === g.owner ? 0.3 : 1)
            if (amt < 0.05) continue
            q.blindSeq = (q.blindSeq || 0) + 1
            q.blindAmt = amt
            q.blindDur = 0.6 + 4 * amt
            q.blindUntil = now + q.blindDur
          }
        }
      }
    }
    this.nadesInAir = this.nadesInAir.filter((g) => !g.done)
    this.smokes = this.smokes.filter((s) => now < s.until)
  }
  live(now) {
    return !!(this.players[0] && this.players[1]) && now >= this.start && this.winner < 0
  }
  join(side, skin, name, now) {
    const p = new Player(side, skin, name)
    p.cfg = this.cfg
    p.reset()
    this.players[side] = p
    const other = this.players[1 - side]
    if (other) {
      other.reset()
      other.score = 0
    }
    this.winner = -1
    this.round++
    this.start = now + 3
    return p
  }
  leave(side) {
    this.players[side] = null
    const other = this.players[1 - side]
    if (other) {
      other.reset()
      other.score = 0
    }
    this.winner = -1
    this.round++
    this.start = 0
  }
  respawn(a, enemy) {
    let best = SPAWNS[0],
      bd = -1
    for (const sp of SPAWNS) {
      if (blocked(sp[0], sp[1])) continue
      const d = enemy && enemy.hp > 0 ? Math.hypot(sp[0] - enemy.x, sp[1] - enemy.z) + this.rand() * 4 : this.rand() * 10
      if (d > bd) {
        bd = d
        best = sp
      }
    }
    const score = a.score
    a.reset()
    a.score = score
    a.x = best[0]
    a.z = best[1]
    a.yaw = best[2]
    a.life = (a.life || 0) + 1
  }
  tick(now) {
    const p = this.players
    this.tickNo++
    if (p[0] && p[1] && now >= this.start) {
      if (this.winner >= 0) {
        if (p[this.winner].score >= this.cfg.win || this.cfg.mode === "dm") for (const a of p) a.score = 0
        for (const a of p) a.reset()
        this.nadesInAir = []
        this.smokes = []
        this.winner = -1
        this.round++
        this.start = now + 2
      } else if (this.cfg.mode === "dm") {
        // бой насмерть: убитый сразу возрождается в случайной точке
        for (const a of p) {
          a.update(now)
          if (a.hp <= 0 && a.respawnAt && now >= a.respawnAt) this.respawn(a, p[1 - a.side])
        }
        const order = this.rand() < 0.5 ? [0, 1] : [1, 0]
        for (const i of order) {
          const q = p[1 - i],
            was = q.hp
          p[i].shoot(q, now)
          if (was > 0 && q.hp <= 0) {
            p[i].score++
            q.respawnAt = now + 1.6
            this.event({ k: "kill", by: i })
            if (p[i].score >= this.cfg.win) {
              this.winner = i
              this.start = now + 5
            }
          }
        }
      } else {
        for (const a of p) a.update(now)
        const order = this.rand() < 0.5 ? [0, 1] : [1, 0]
        for (const i of order) {
          p[i].shoot(p[1 - i], now)
          if (!p[1 - i].hp) {
            this.winner = i
            p[i].score++
            this.start = now + (p[i].score >= this.cfg.win ? 5 : 2.5)
            break
          }
        }
      }
    }
    const dt = Math.min(0.1, now - (this.lastTick || now))
    this.lastTick = now
    this.stepNades(now, dt)
    // пока соперника нет — можно разминаться: стрелять по стенам
    const solo = p[0] ? (p[1] ? null : p[0]) : p[1]
    if (solo) {
      solo.update(now)
      solo.shoot(null, now)
    }
    return {
      t: "s",
      n: this.tickNo,
      players: p.map((a) => (a ? a.state() : null)),
      wait: Math.max(0, Math.ceil(this.start - now)),
      winner: this.winner,
      round: this.round,
      cfg: this.cfg,
      nades: this.nadesInAir.map((g) => [g.id, g.type, +g.x.toFixed(2), +g.y.toFixed(2), +g.z.toFixed(2)]),
      smokes: this.smokes.map((s) => [+s.x.toFixed(2), +s.z.toFixed(2), +(now - s.start).toFixed(2), +(s.until - now).toFixed(2)]),
      ev: this.events,
    }
  }
}
