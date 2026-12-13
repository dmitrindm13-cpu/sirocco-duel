// Правила боя. Работают на телефоне, который создал комнату (хост).
// До 6 игроков: две команды (до 3 на 3) или каждый за себя.
// Хедшоты, урон по частям тела, движение считается у игрока и проверяется хостом.

import { ARSENAL, GEAR, MONEY, isPrimary, isPistol, defaultPistol } from "./arsenal.js"
export { ARSENAL, GEAR, MONEY, SHOP } from "./arsenal.js"

// [интервал, урон, магазин, перезарядка] — из каталога арсенала
export const STATS = ARSENAL.map((w) => [w.rate, w.dmg, w.mag, w.reload])
export const WIN = 5
// Режимы матча
export const MODES = {
  rounds: "Раунды",
  tdm: "Командный бой",
  dm: "Каждый за себя",
}
export const MAX_PLAYERS = 6
const ids = (f) => ARSENAL.filter(f).map((w) => w.id)
export const ARMS = {
  all: ids(() => true),
  knives: [2, 3],
  snipers: ids((w) => w.kind === "sniper" || w.kind === "knife"),
  pistols: ids((w) => w.kind === "pistol" || w.kind === "knife"),
}
export const defaultConfig = () => ({ mode: "rounds", arms: "all", win: 5, nades: true })
export function normConfig(c = {}) {
  const d = defaultConfig()
  return {
    mode: MODES[c.mode] ? c.mode : d.mode,
    arms: ARMS[c.arms] ? c.arms : d.arms,
    win: Math.max(1, Math.min(50, c.win | 0 || d.win)),
    nades: c.nades !== false,
    // умные боты: 0 — без ботов, 1–4 — от лёгких до профи
    bots: Math.max(0, Math.min(4, c.bots | 0)),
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
// Разброс пуль (радианы): от бедра / в прицеле — [стоя, на бегу, в прыжке]; [рост за выстрел, предел]
const PISTOL_SPREAD = { hip: [0.006, 0.026, 0.08], ads: [0.004, 0.022, 0.08], bloom: [0.008, 0.03] }
export const SPREAD = {
  0: { hip: [0.0045, 0.05, 0.11], ads: [0.0016, 0.042, 0.11], bloom: [0.0045, 0.032] }, // AK
  1: { hip: [0.065, 0.08, 0.16], ads: [0.0008, 0.07, 0.16], bloom: [0, 0] }, // AWP: без прицела — в молоко
  4: { hip: [0.008, 0.032, 0.09], ads: [0.005, 0.028, 0.09], bloom: [0.014, 0.045] }, // Deagle
  9: { hip: [0.007, 0.03, 0.09], ads: [0.004, 0.026, 0.09], bloom: [0.014, 0.045] }, // револьвер
  10: { hip: [0.009, 0.026, 0.08], ads: [0.006, 0.022, 0.08], bloom: [0.005, 0.035] }, // CZ75-Auto
  11: { hip: [0.004, 0.045, 0.11], ads: [0.0014, 0.038, 0.11], bloom: [0.004, 0.028] }, // M4A1
  12: { hip: [0.007, 0.03, 0.09], ads: [0.004, 0.026, 0.09], bloom: [0.004, 0.03] }, // MP5
  13: { hip: [0.008, 0.032, 0.09], ads: [0.005, 0.028, 0.09], bloom: [0.0035, 0.032] }, // P90
  14: { hip: [0.01, 0.03, 0.09], ads: [0.007, 0.026, 0.09], bloom: [0.005, 0.038] }, // UZI
  15: { hip: [0.06, 0.07, 0.12], ads: [0.05, 0.065, 0.12], bloom: [0, 0] }, // Remington: картечь
  16: { hip: [0.03, 0.05, 0.12], ads: [0.0008, 0.035, 0.12], bloom: [0, 0] }, // SSG-08
  17: { hip: [0.008, 0.06, 0.12], ads: [0.005, 0.055, 0.12], bloom: [0.003, 0.04] }, // M249
}
// пробитие брони и падение урона на каждые 10 м после первых 10
const KIND = {
  rifle: { pen: 0.78, fall: 0.97 },
  smg: { pen: 0.6, fall: 0.86 },
  pistol: { pen: 0.55, fall: 0.9 },
  sniper: { pen: 0.95, fall: 0.99 },
  shotgun: { pen: 0.5, fall: 0.55 },
  heavy: { pen: 0.8, fall: 0.96 },
  knife: { pen: 0.85, fall: 1 },
}
// насколько неточен выстрел сейчас: скорость, прыжок, присед, прицел, очередь
export function spreadOf(w, { spd = 0, air = false, crouch = false, ads = false, bloom = 0 } = {}) {
  if (isKnife(w)) return 0
  const S = SPREAD[w] || PISTOL_SPREAD,
    [base, move, jump] = ads ? S.ads : S.hip,
    mv = Math.min(1, spd / (ARSENAL[w]?.speed || 4.6))
  let s = base + move * mv * mv + (air ? jump : 0) + Math.min(S.bloom[1], bloom)
  if (crouch && !air) s *= 0.72
  return s
}
export const bloomStep = (w) => (SPREAD[w] || PISTOL_SPREAD).bloom[0]
// разброс от очереди остывает только после паузы в стрельбе
export const coolBloom = (b, pause) => Math.max(0, b - Math.max(0, pause - 0.15) * 0.22)
export const CROUCH_EYE = 1.05
export const LEAN = 0.42
export const eyeOf = (p) => (p.crouch ? CROUCH_EYE : EYE)
export const speedOf = (w) => ARSENAL[w]?.speed || 4.6

let walls = []
export function setWalls(w) {
  walls = w
}
export const mapBoxes = () => walls

// Коробки карты: [x, z, ширина, глубина, верх, низ=0, вид]
// STEP — на столько можно шагнуть вверх без прыжка (ступенька, порог)
export const STEP = 0.45
// Мешает ли что-то телу игрока, стоящего на высоте y (ниже STEP — перешагнёт)
export function blocked(x, z, y = 0) {
  for (const [a, b, w, d, h, y0 = 0] of walls)
    if (y0 < y + 1.8 && h > y + STEP && Math.abs(x - a) < w / 2 + RADIUS && Math.abs(z - b) < d / 2 + RADIUS) return true
  return false
}
// На чём стоит игрок: самая высокая поверхность под ногами, на которую можно шагнуть с высоты y
export function groundAt(x, z, y = 0) {
  let g = 0
  for (const [a, b, w, d, h] of walls)
    if (h > g && h <= y + STEP + 1e-3 && Math.abs(x - a) < w / 2 + 0.2 && Math.abs(z - b) < d / 2 + 0.2) g = h
  return g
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
// второй этаж: пол на высоте FLOOR2, к нему лестница у стены, обращённой к центру карты
export const FLOOR2 = 3.0
const STAIR_N = 10,
  STAIR_RUN = 0.3,
  STAIR_W = 1.2,
  STAIR_GAP = 0.8 // от стены до первой ступени — чтобы подойти к лестнице
export const twoFloors = (h) => h >= 5.8
// проёмы стены: дверь и окна первого этажа, над ними — окна второго
// (на стене вдоль лестницы окна первого этажа нет — его закрыли бы ступени)
export function houseOpenings(len, door, two = false, stair = false) {
  const o = []
  if (door) {
    o.push({ c: 0, w: 1.5, y0: 0, y1: 2.4, door: true })
    if (len >= 6) for (const k of [-1, 1]) o.push({ c: k * (len / 2 - 1.25), w: 0.95, y0: 1.0, y1: 2.15 })
  } else if (!stair) {
    o.push({ c: 0, w: 1.3, y0: 1.0, y1: 2.15 })
  }
  if (two) {
    const up = door ? o.map((p) => p.c) : [0]
    for (const c of up) o.push({ c, w: door ? (c === 0 ? 1.5 : 0.95) : 1.3, y0: FLOOR2 + 0.9, y1: FLOOR2 + 2.0, up: true })
  }
  return o
}
export function houseSides([x, z, w, d]) {
  const T = WALL_T,
    doorsOnZ = w >= d,
    sx = x > 0 ? -1 : 1 // сторона к центру карты — там лестница
  return [
    { along: "x", fixed: z - d / 2 + T / 2, len: w, door: doorsOnZ, out: -1 },
    { along: "x", fixed: z + d / 2 - T / 2, len: w, door: doorsOnZ, out: 1 },
    { along: "z", fixed: x - w / 2 + T / 2, len: d, door: !doorsOnZ, out: -1, stair: doorsOnZ && sx === -1 },
    { along: "z", fixed: x + w / 2 - T / 2, len: d, door: !doorsOnZ, out: 1, stair: doorsOnZ && sx === 1 },
  ]
}
// перекрытие с проёмом и лестница: ступени — сплошные блоки (под лестницу не пролезть)
export function houseUpper([x, z, w, d, h]) {
  if (!twoFloors(h)) return []
  const T = WALL_T,
    sx = x > 0 ? -1 : 1,
    dir = z > 0 ? 1 : -1, // поднимаемся от края, ближнего к центру карты
    xi0 = x - w / 2 + T,
    xi1 = x + w / 2 - T,
    zi0 = z - d / 2 + T,
    zi1 = z + d / 2 - T,
    a0 = sx > 0 ? xi1 - STAIR_W : xi0,
    a1 = a0 + STAIR_W,
    z0 = (dir > 0 ? zi0 : zi1) + dir * STAIR_GAP,
    rise = FLOOR2 / STAIR_N,
    out = []
  for (let i = 1; i <= STAIR_N; i++) {
    const za = z0 + dir * (i - 1) * STAIR_RUN,
      zb = z0 + dir * i * STAIR_RUN
    out.push([(a0 + a1) / 2, (za + zb) / 2, STAIR_W, STAIR_RUN, i * rise, 0, "step"])
  }
  // проём в перекрытии над лестницей — со 2-й ступени до верха (голова не задевает край)
  const h0 = z0 + dir * STAIR_RUN,
    h1 = z0 + dir * STAIR_N * STAIR_RUN,
    hz0 = Math.min(h0, h1),
    hz1 = Math.max(h0, h1),
    slab = (x0, x1, za, zb) => x1 - x0 > 0.01 && zb - za > 0.01 && out.push([(x0 + x1) / 2, (za + zb) / 2, x1 - x0, zb - za, FLOOR2, FLOOR2 - 0.2, "slab"])
  if (sx > 0) slab(xi0, a0, zi0, zi1)
  else slab(a1, xi1, zi0, zi1)
  slab(a0, a1, zi0, hz0)
  slab(a0, a1, hz1, zi1)
  return out
}
export function houseBoxes(b) {
  const [x, z, w, d, h] = b,
    T = WALL_T,
    two = twoFloors(h),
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
    // проёмы одной колонки (дверь, окно над ней) режут стену по высоте
    const cols = new Map()
    for (const o of houseOpenings(sd.len, sd.door, two, sd.stair)) {
      const k = o.c.toFixed(3)
      if (!cols.has(k)) cols.set(k, { c: o.c, w: o.w, gaps: [] })
      cols.get(k).gaps.push([o.y0, o.y1])
    }
    let cur = a0
    for (const col of [...cols.values()].sort((p, q) => p.c - q.c)) {
      const s0 = col.c - col.w / 2,
        s1 = col.c + col.w / 2
      put(cur, s0, 0, h)
      let y = 0
      for (const [g0, g1] of col.gaps.sort((p, q) => p[0] - q[0])) {
        put(s0, s1, y, g0)
        y = g1
      }
      put(s0, s1, y, h)
      cur = s1
    }
    put(cur, a1, 0, h)
  }
  out.push(...houseUpper(b))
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

// Сдвиг с учётом стен (скольжение вдоль препятствий) на высоте y
export function slide(x, z, nx, nz, y = 0) {
  if (!blocked(nx, z, y)) x = nx
  if (!blocked(x, nz, y)) z = nz
  return [x, z]
}
// Потолок над головой: самый низкий низ коробки выше пояса (чтобы в прыжке не пройти сквозь перекрытие)
export function ceilingAt(x, z, y = 0) {
  let c = 99
  for (const [a, b, w, d, , y0 = 0] of walls)
    if (y0 > y + 1.0 && y0 < c && Math.abs(x - a) < w / 2 + 0.2 && Math.abs(z - b) < d / 2 + 0.2) c = y0
  return c
}

// Точка появления команды: k — номер бойца в команде
const SPAWN_X = [0, -2.6, 2.6, -5, 5, -1.3]
export function spawn(side, k = 0) {
  return { x: SPAWN_X[k % SPAWN_X.length], z: 19 * (1 - 2 * side), yaw: Math.PI * side }
}
const ZONE_MULT = { head: 2.5, belly: 1.25, chest: 1, arm: 0.75, legs: 0.75 }

export class Player {
  constructor(side, skin, name = "", id = side, knife = 2) {
    this.id = id
    this.side = side
    this.knife = knife === 3 ? 3 : 2
    this.money = MONEY.start
    this.skin = skin
    this.name = name
    this.score = 0 // убийства
    this.deaths = 0
    this.seq = 0 // число выстрелов
    this.hits = 0 // число попаданий
    this.heads = 0 // число хедшотов
    this.reloads = 0
    this.lastReloadReq = 0
    this.lag = 0 // на сколько секунд назад стрелок видит остальных (задержка сети + плавность)
    this.hist = [] // где был боец: [время, x, z, y, присед, наклон, поворот]
    this.reset()
  }
  // поза бойца в момент времени t (для компенсации задержки, как в CS)
  poseAt(t) {
    const h = this.hist
    if (!h.length || t >= h[h.length - 1][0]) return this
    let i = h.length - 1
    while (i > 0 && h[i - 1][0] > t) i--
    const b = h[i],
      a = h[Math.max(0, i - 1)],
      k = a === b ? 0 : Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0] || 1)))
    return { id: this.id, x: a[1] + (b[1] - a[1]) * k, z: a[2] + (b[2] - a[2]) * k, y: a[3] + (b[3] - a[3]) * k, crouch: k < 0.5 ? a[4] : b[4], lean: a[5] + (b[5] - a[5]) * k, yaw: k < 0.5 ? a[6] : b[6], hp: this.hp }
  }
  record(now) {
    this.hist.push([now, this.x, this.z, this.y, this.crouch, this.lean || 0, this.yaw])
    while (this.hist.length && now - this.hist[0][0] > 0.6) this.hist.shift()
  }
  // keep — выжил в раунде: оружие и гранаты остаются
  reset(k = 0, keep = false) {
    const s = spawn(this.side, k)
    this.x = s.x
    this.z = s.z
    this.yaw = s.yaw
    this.pitch = 0
    this.y = 0
    this.crouch = false
    this.hp = 100
    this.fire = false
    this.ammo = STATS.map((s) => s[2])
    this.reload = 0
    this.delay = 0
    this.moved = 0
    const cfg = this.cfg || defaultConfig(),
      eco = cfg.mode === "rounds",
      allow = ARMS[cfg.arms]
    if (!keep || this.primary === undefined) {
      this.armor = 0
      this.helmet = 0
      const dp = defaultPistol(this.side)
      this.secondary = allow.includes(dp) ? dp : -1
      this.primary = -1
      if (!eco) {
        // без экономики — сразу с основным оружием
        this.primary = cfg.arms === "snipers" ? 1 : cfg.arms === "all" ? 0 : -1
        if (cfg.arms === "pistols") this.secondary = 4
      }
      this.nades = eco ? [0, 0] : cfg.nades ? [1, 1] : [0, 0]
    } else if (!eco) this.nades = cfg.nades ? [1, 1] : [0, 0]
    // [дымовая, слеповая]
    this.weapon = this.primary >= 0 ? this.primary : this.secondary >= 0 ? this.secondary : this.knife
    this.respawnAt = 0
    this.blindUntil = 0
    this.spec = false // зашёл посреди раунда — ждёт следующего
    this.spd = 0 // скорость по данным движения
    this.bloom = 0 // разброс от очереди
    this.lastShot = 0
    this.ads = false
    this.sd = [0, 0]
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
    this.ads = !!m.ads
    this.lean = num(m.lean, 1, 0)
    this.ts = num(m.ts, 1e12, 0)
    this.y = num(m.y, 5, 0)
    if (this.y < 0) this.y = 0
    // покупки: счётчик заказов от игрока
    const bn = m.buyN | 0
    if (bn > (this.lastBuyN || 0)) {
      this.lastBuyN = bn
      room.buy?.(this, m.buy | 0, now)
    }
    const i = m.weapon | 0
    if (i >= 0 && i < STATS.length && this.weapon !== i && this.owns(i)) {
      this.weapon = i
      this.delay = Math.max(this.delay, now + 0.22)
      this.reload = 0
    }
    // разминка (нет соперника) или идёт бой
    const free = room.live(now) || !room.viable()
    // гранаты: счётчики бросков от игрока
    for (const [k, type] of [
      ["smokeN", 0],
      ["flashN", 1],
    ]) {
      const n = m[k] | 0
      if (n > (this["last" + k] || 0)) {
        this["last" + k] = n
        if (this.nades[type] > 0 && this.hp > 0 && free) {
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
    if (free && m.round === room.round && this.hp > 0) {
      const x = num(m.x, 30, this.x),
        z = num(m.z, 30, this.z),
        dt = Math.min(0.5, now - (this.moved || now)),
        max = speedOf(this.weapon) * 1.25 * dt + 0.6
      const d = Math.hypot(x - this.x, z - this.z)
      if (d <= max && !blocked(x, z, this.y)) {
        this.x = x
        this.z = z
        if (dt > 0.005) this.spd += (Math.min(8, d / dt) - this.spd) * Math.min(1, dt * 8)
      }
    }
    this.moved = now
  }
  owns(i) {
    return isKnife(i) || i === this.primary || i === this.secondary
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
  // Попадает ли луч взгляда в бойца q: {t — дистанция, zone} или null
  hitTest(q, yaw = this.yaw, pitch = this.pitch) {
    const i = this.weapon,
      cap = STATS[i][2],
      dx = -Math.sin(yaw),
      dz = -Math.cos(yaw),
      // выглядывание: глаз стрелка и корпус цели смещаются вбок
      sl = (this.lean || 0) * LEAN,
      tl = (q.lean || 0) * LEAN * 0.8,
      ex = this.x + Math.cos(this.yaw) * sl,
      ez = this.z - Math.sin(this.yaw) * sl,
      x = q.x + Math.cos(q.yaw) * tl - ex,
      z = q.z - Math.sin(q.yaw) * tl - ez,
      t = dx * x + dz * z,
      side = Math.abs(x * dz - z * dx),
      y = this.y + eyeOf(this) + Math.tan(pitch) * t,
      range = cap ? 70 : 2,
      base = q.y || 0,
      top = base + (q.crouch ? 1.35 : TOP),
      head = base + (q.crouch ? 0.95 : HEAD)
    if (!(t > 0 && t < range && clear3(ex, this.y + eyeOf(this), ez, dx, dz, Math.tan(pitch), t))) return null
    // части тела: голова ×2.5, живот ×1.25, грудь ×1, руки и ноги ×0.75
    let zone = ""
    const c = q.crouch ? 0.7 : 1,
      rel = y - base
    if (y > head && y < top && side < 0.3) zone = "head"
    else if (y > base && y <= head + 0.05 && side < 0.405) {
      if (rel < 0.85 * c) zone = "legs"
      else if (side > 0.25) zone = "arm"
      else if (rel < 1.1 * c) zone = "belly"
      else zone = "chest"
    }
    return zone ? { t, zone } : null
  }
  // Выстрел по ближайшему из противников на линии огня.
  // Возвращает {q, dmg, zone, was} или null.
  shoot(foes, now, rand = Math.random) {
    if (!this.fire || this.delay > now || this.reload || this.hp <= 0) return null
    const i = this.weapon,
      W = ARSENAL[i],
      [rate, points, cap] = STATS[i]
    if (cap && !this.ammo[i]) {
      this.refill(now)
      return null
    }
    this.seq++
    this.delay = now + rate
    if (cap) this.ammo[i]--
    // разброс: каждая пуля (картечина) уходит в случайную точку конуса
    if (this.spd && now - (this.moved || 0) > 0.25) this.spd = 0 // давно нет движения
    this.bloom = coolBloom(this.bloom, now - this.lastShot)
    const cone = spreadOf(i, { spd: this.spd, air: this.y > 0.05, crouch: this.crouch, ads: this.ads, bloom: this.bloom }),
      K = KIND[W.kind] || KIND.rifle,
      hits = new Map()
    let first = null
    for (let n = 0; n < (W.pellets || 1); n++) {
      const r = cone * Math.sqrt(rand()),
        a = rand() * Math.PI * 2,
        sd = [r * Math.cos(a), r * Math.sin(a)]
      if (!first) first = sd
      const yaw = this.yaw + sd[0],
        pitch = this.pitch + sd[1]
      let best = null
      for (const q of foes || []) {
        if (!q || q === this || q.hp <= 0) continue
        // цель там, где её видел стрелок (с учётом задержки), а не где она сейчас
        const pose = this.lag ? q.poseAt(now - this.lag) : q,
          h = this.hitTest(pose, yaw, pitch)
        if (h && (!best || h.t < best.t)) best = { ...h, q, pose }
      }
      if (!best) continue
      const { q, pose } = best
      let zone = best.zone,
        dmg = points * (isKnife(i) ? 1 : ZONE_MULT[zone]) * Math.pow(K.fall, Math.max(0, best.t - 10) / 10)
      // нож в спину — сразу насмерть
      if (isKnife(i)) {
        const dx = this.x - pose.x,
          dz = this.z - pose.z,
          d = Math.hypot(dx, dz) || 1
        if ((-Math.sin(pose.yaw) * dx - Math.cos(pose.yaw) * dz) / d < -0.35) {
          zone = "back"
          dmg = 150
        }
      }
      // броня гасит урон (голову — только шлем)
      if (q.armor && zone !== "back" && (zone !== "head" || q.helmet)) dmg *= K.pen
      const h = hits.get(q) || { q, dmg: 0, zone, was: q.hp }
      h.dmg += dmg
      if (zone === "head" || zone === "back") h.zone = zone
      hits.set(q, h)
    }
    this.sd = [+first[0].toFixed(4), +first[1].toFixed(4)]
    this.bloom += bloomStep(i)
    this.lastShot = now
    if (!hits.size) return null
    const out = []
    for (const h of hits.values()) {
      h.dmg = Math.round(h.dmg)
      if (h.zone === "head") this.heads++
      this.zone = h.zone
      this.hits++
      this.hitTo = h.q.id
      this.hitDmg = h.dmg
      h.q.hp = Math.max(0, h.q.hp - h.dmg)
      h.q.lastBy = this.id
      out.push(h)
    }
    return out
  }
  state() {
    return {
      id: this.id,
      side: this.side,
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
      deaths: this.deaths,
      weapon: this.weapon,
      life: this.life || 0,
      respawn: this.hp <= 0 && this.respawnAt ? 1 : 0,
      spec: this.spec ? 1 : 0,
      skin: this.skin,
      seq: this.seq,
      hits: this.hits,
      heads: this.heads,
      hitTo: this.hitTo ?? -1,
      sd: this.sd,
      hitDmg: this.hitDmg || 0,
      ammo: this.ammo[this.weapon],
      reloading: !!this.reload,
      name: this.name,
      zone: this.zone || "",
      nades: this.nades,
      money: this.money,
      primary: this.primary,
      secondary: this.secondary,
      knife: this.knife,
      armor: this.armor ? (this.helmet ? 2 : 1) : 0,
      blind: this.blindSeq ? [this.blindSeq, +this.blindAmt.toFixed(2), +this.blindDur.toFixed(2)] : null,
      bot: this.bot ? 1 : 0,
    }
  }
}

export class Room {
  constructor(rand = Math.random, cfg) {
    this.cfg = normConfig(cfg)
    this.players = new Array(MAX_PLAYERS).fill(null)
    this.teams = [0, 0] // раунды или убийства команд
    this.lossStreak = [0, 0] // поражения подряд — растёт утешительная выплата
    this.start = 0
    this.winner = -1 // команда (раунды, командный бой) или id игрока (каждый за себя); -2 — ничья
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
  get list() {
    return this.players.filter(Boolean)
  }
  get ffa() {
    return this.cfg.mode === "dm"
  }
  count(side) {
    return this.list.filter((p) => p.side === side).length
  }
  free() {
    return this.players.indexOf(null)
  }
  // в какую команду поставить нового: в меньшую, при равенстве — по желанию
  pickSide(pref = 0) {
    const a = this.count(0),
      b = this.count(1)
    return a === b ? (pref ? 1 : 0) : a < b ? 0 : 1
  }
  // можно ли начинать бой
  viable() {
    return this.ffa ? this.list.length >= 2 : this.count(0) > 0 && this.count(1) > 0
  }
  foes(p) {
    return this.list.filter((q) => q !== p && (this.ffa || q.side !== p.side))
  }
  event(e) {
    e.seq = ++this.evSeq
    this.events.push(e)
    if (this.events.length > 16) this.events.shift()
  }
  // расставляем всех по точкам своей команды
  place(p, keep = false) {
    const mates = this.list.filter((q) => q.side === p.side)
    p.reset(Math.max(0, mates.indexOf(p)), keep)
  }
  // keep — выжившие сохраняют оружие (новый раунд)
  resetAll(keep = false) {
    for (const p of this.list) this.place(p, keep && p.hp > 0 && !p.spec)
    this.nadesInAir = []
    this.smokes = []
  }
  restart(now, delay = 3) {
    for (const p of this.list) {
      p.score = 0
      p.deaths = 0
      p.money = MONEY.start
    }
    this.teams = [0, 0]
    this.lossStreak = [0, 0]
    this.resetAll()
    this.winner = -1
    this.round++
    this.start = now + delay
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
      owner: p.id,
      ownerSide: p.side,
    })
    this.event({ k: "throw", type, side: p.side, by: p.id })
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
          this.smokes.push({ x: g.x, z: g.z, y: g.y, floor: groundAt(g.x, g.z, g.y), start: now, until: now + 15 })
          this.event({ k: "smoke", x: g.x, y: g.y, z: g.z })
        } else {
          this.event({ k: "flash", x: g.x, y: g.y, z: g.z })
          for (const q of this.list) {
            if (q.hp <= 0) continue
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
              // как в жизни: слепит всех, кто смотрит, и бросившего тоже; отвернулся — слабее
              amt = Math.max(0, 1 - dist / 24) * (0.15 + 0.85 * face)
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
    return this.viable() && now >= this.start && this.winner === -1
  }
  // новый игрок; slot — номер места (по умолчанию первое свободное)
  join(side, skin, name, now, slot = this.players[side] ? this.free() : side, knife = 2) {
    if (slot < 0 || slot >= MAX_PLAYERS) return null
    const was = this.viable(),
      p = new Player(side, skin, name, slot, knife)
    p.cfg = this.cfg
    this.players[slot] = p
    this.place(p)
    if (!was && this.viable()) this.restart(now)
    else if (was) {
      if (this.cfg.mode === "rounds") {
        // посреди раунда — ждёт следующего, в отсчёте — сразу в строй
        if (now >= this.start || this.winner !== -1) {
          p.hp = 0
          p.spec = true
        }
      } else if (now >= this.start) this.respawn(p)
    }
    this.event({ k: "join", id: slot })
    return p
  }
  leave(id, balance = true) {
    const p = this.players[id]
    if (!p) return
    this.players[id] = null
    this.event({ k: "leave", id, name: p.name })
    // перекос команд (3 на 1) — переводим последнего вошедшего (ботов добавляют и убирают сами)
    if (!this.ffa && balance)
      for (let n = 0; n < 3; n++) {
        const a = this.count(0),
          b = this.count(1)
        if (Math.abs(a - b) < 2) break
        const from = a > b ? 0 : 1,
          mv = this.list.filter((q) => q.side === from).pop()
        mv.side = 1 - from
        this.event({ k: "swap", id: mv.id, side: mv.side })
      }
    if (!this.viable()) {
      // соперников не осталось — разминка
      for (const q of this.list) {
        q.score = 0
        q.deaths = 0
      }
      this.teams = [0, 0]
      this.resetAll()
      this.winner = -1
      this.round++
      this.start = 0
    }
  }
  // возрождение подальше от противников
  respawn(a) {
    const enemies = this.foes(a).filter((q) => q.hp > 0)
    let best = SPAWNS[0],
      bd = -1
    for (const sp of SPAWNS) {
      if (blocked(sp[0], sp[1])) continue
      const near = enemies.length ? Math.min(...enemies.map((q) => Math.hypot(sp[0] - q.x, sp[1] - q.z))) : 0,
        d = near + this.rand() * (enemies.length ? 4 : 10)
      if (d > bd) {
        bd = d
        best = sp
      }
    }
    const { score, deaths } = a
    a.reset()
    a.score = score
    a.deaths = deaths
    a.x = best[0]
    a.z = best[1]
    a.yaw = best[2]
    a.life = (a.life || 0) + 1
  }
  get eco() {
    return this.cfg.mode === "rounds" && this.viable()
  }
  // сколько секунд ещё можно покупать (−1 — без экономики, покупки всегда и бесплатно)
  buyLeft(now) {
    if (!this.eco) return -1
    if (this.winner !== -1) return 0
    return Math.max(0, this.start + MONEY.buyTime - now)
  }
  buy(p, id, now) {
    if (p.hp <= 0) return
    const left = this.buyLeft(now),
      free = left < 0
    if (!free && left <= 0) return
    const allow = ARMS[this.cfg.arms],
      gear = GEAR.find((g) => g.id === id),
      w = ARSENAL[id]
    let price = gear ? gear.price : w ? w.price : -1
    if (price < 0 || (w && (!allow.includes(id) || isKnife(id)))) return
    if (gear) {
      if (id === 100 && p.armor) return
      if (id === 101) {
        if (p.armor && p.helmet) return
        if (p.armor) price = 350 // шлем к уже купленному жилету
      }
      if ((id === 102 || id === 103) && (!this.cfg.nades || p.nades[id - 102] >= 1)) return
    }
    if (free) price = 0
    if (p.money < price) return
    p.money -= price
    if (w) {
      if (isPrimary(id)) p.primary = id
      else if (isPistol(id)) p.secondary = id
      p.ammo[id] = STATS[id][2]
      p.weapon = id
      p.reload = 0
      p.delay = Math.max(p.delay, now + 0.35)
    } else if (id === 100) p.armor = 1
    else if (id === 101) p.armor = p.helmet = 1
    else p.nades[id - 102]++
    this.event({ k: "buy", id: p.id, item: id })
  }
  pay(p, sum) {
    p.money = Math.max(0, Math.min(MONEY.max, p.money + sum))
  }
  kill(a, q, now) {
    a.score++
    q.deaths++
    // награда за убийство
    if (this.cfg.mode === "rounds") this.pay(a, ARSENAL[a.weapon]?.reward ?? 300)
    this.event({ k: "kill", by: a.id, to: q.id, w: a.weapon, head: a.zone === "head" ? 1 : 0 })
    if (this.cfg.mode === "rounds") return
    q.respawnAt = now + 1.6
    if (this.cfg.mode === "tdm") {
      this.teams[a.side]++
      if (this.teams[a.side] >= this.cfg.win) {
        this.winner = a.side
        this.start = now + 5
      }
    } else if (a.score >= this.cfg.win) {
      this.winner = a.id
      this.start = now + 5
    }
  }
  matchOver() {
    if (this.winner < 0) return false
    if (this.ffa) return (this.players[this.winner]?.score || 0) >= this.cfg.win
    return this.teams[this.winner] >= this.cfg.win
  }
  tick(now) {
    const ps = this.list
    this.tickNo++
    for (const a of ps) {
      a.update(now)
      a.record(now)
    }
    if (this.viable() && now >= this.start) {
      if (this.winner !== -1) {
        // пауза после раунда кончилась
        if (this.matchOver() || this.cfg.mode !== "rounds") this.restart(now, 3)
        else {
          this.resetAll(true)
          this.winner = -1
          this.round++
          this.start = now + 2
        }
      } else {
        if (this.cfg.mode !== "rounds")
          for (const a of ps) if (a.hp <= 0 && a.respawnAt && now >= a.respawnAt) this.respawn(a)
        // стреляют в случайном порядке, чтобы никто не имел преимущества
        const order = ps.slice()
        for (let i = order.length - 1; i > 0; i--) {
          const j = Math.floor(this.rand() * (i + 1))
          ;[order[i], order[j]] = [order[j], order[i]]
        }
        for (const a of order) {
          for (const h of a.shoot(this.foes(a), now, this.rand) || []) if (h.was > 0 && h.q.hp <= 0) this.kill(a, h.q, now)
          if (this.winner !== -1) break
        }
        if (this.cfg.mode === "rounds" && this.winner === -1) {
          const alive = [0, 1].map((t) => ps.some((p) => p.side === t && p.hp > 0))
          if (!alive[0] || !alive[1]) {
            const w = alive[0] ? 0 : alive[1] ? 1 : -2
            this.winner = w
            if (w >= 0) this.teams[w]++
            // деньги за раунд: победителям больше, проигравшим — утешительные, растут с серией поражений
            for (const p of ps) {
              if (w === -2) this.pay(p, MONEY.loss)
              else if (p.side === w) this.pay(p, MONEY.win)
              else this.pay(p, Math.min(MONEY.lossMax, MONEY.loss + MONEY.lossStep * this.lossStreak[p.side]))
            }
            if (w >= 0) {
              this.lossStreak[w] = 0
              this.lossStreak[1 - w] = Math.min(4, this.lossStreak[1 - w] + 1)
            }
            this.start = now + (w >= 0 && this.teams[w] >= this.cfg.win ? 5 : 2.5)
          }
        }
      }
    } else if (!this.viable()) {
      // разминка: можно пострелять по стенам
      for (const a of ps) a.shoot([], now, this.rand)
    }
    const dt = Math.min(0.1, now - (this.lastTick || now))
    this.lastTick = now
    this.stepNades(now, dt)
    return {
      t: "s",
      n: this.tickNo,
      players: this.players.map((a) => (a ? a.state() : null)),
      teams: this.teams,
      buy: +this.buyLeft(now).toFixed(1),
      wait: Math.max(0, Math.ceil(this.start - now)),
      winner: this.winner,
      round: this.round,
      cfg: this.cfg,
      nades: this.nadesInAir.map((g) => [g.id, g.type, +g.x.toFixed(2), +g.y.toFixed(2), +g.z.toFixed(2)]),
      smokes: this.smokes.map((s) => [+s.x.toFixed(2), +s.z.toFixed(2), +(now - s.start).toFixed(2), +(s.until - now).toFixed(2), +(s.floor || 0).toFixed(2)]),
      ev: this.events,
    }
  }
}
