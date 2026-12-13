// Умные боты. Живут на хосте рядом с правилами (sim.js): каждый тик решают, куда идти,
// куда смотреть и когда стрелять, и отдают обычный пакет управления — как живой игрок.
// Никаких поблажек: разброс, отдача очередью, броня, деньги и стены для них те же.
import { ARSENAL, GEAR, isPrimary } from "./arsenal.js"
import { mapBoxes, clear3, eyeOf, speedOf, STEP, RADIUS, STATS, isKnife } from "./sim.js"

const DEG = Math.PI / 180
const rnd = (a, b) => a + Math.random() * (b - a)
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

// уровни: react — от первого взгляда до выстрела (с), err — начальная ошибка прицела (°),
// jitter — дрожь прицела (°), track — как быстро сводит прицел, turn — скорость поворота (рад/с),
// head — доля выстрелов в голову, spray — увод очереди (° за выстрел), fov — половина угла обзора,
// hear — слышит выстрелы (м), duck — останавливается перед выстрелом, smart — укрытия, гранаты, префайр
export const LEVELS = [
  null,
  { name: "лёгкие", react: 0.62, err: 7.5, jitter: 1.7, track: 2.2, turn: 2.6, head: 0.06, spray: 0.55, fov: 55, hear: 16, duck: 0.15, smart: 0.15, tap: 0.18 },
  { name: "нормальные", react: 0.38, err: 4.8, jitter: 0.95, track: 3.2, turn: 4.2, head: 0.22, spray: 0.36, fov: 62, hear: 24, duck: 0.55, smart: 0.45, tap: 0.12 },
  { name: "сложные", react: 0.25, err: 3.0, jitter: 0.55, track: 4.4, turn: 6.5, head: 0.45, spray: 0.24, fov: 68, hear: 32, duck: 0.85, smart: 0.75, tap: 0.08 },
  { name: "профи", react: 0.17, err: 1.9, jitter: 0.32, track: 5.6, turn: 9, head: 0.68, spray: 0.15, fov: 72, hear: 40, duck: 1, smart: 1, tap: 0.05 },
]
const NAMES = ["Гриша", "Вова", "Костя", "Рома", "Стас", "Женя", "Артём", "Олег", "Паша", "Игорь", "Миша", "Денис", "Влад", "Федя"]

// ---------- карта путей: клетки 0.5 м на каждом «полу» (земля, ступени, второй этаж)
const CELL = 0.5,
  X0 = -17.5,
  Z0 = -21.5,
  NX = 71,
  NZ = 87,
  TILE = 2
let NAV = null,
  NAV_SRC = null
// быстрые копии blocked/groundAt из sim.js: коробки разложены по плиткам 2×2 м
function grid(boxes) {
  const tiles = new Map()
  for (const b of boxes) {
    const [a, c, w, d] = b,
      i0 = Math.floor((a - w / 2 - 0.6) / TILE),
      i1 = Math.floor((a + w / 2 + 0.6) / TILE),
      j0 = Math.floor((c - d / 2 - 0.6) / TILE),
      j1 = Math.floor((c + d / 2 + 0.6) / TILE)
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const k = i * 1000 + j
        if (!tiles.has(k)) tiles.set(k, [])
        tiles.get(k).push(b)
      }
  }
  const at = (x, z) => tiles.get(Math.floor(x / TILE) * 1000 + Math.floor(z / TILE)) || []
  return {
    blocked(x, z, y = 0) {
      for (const [a, b, w, d, h, y0 = 0] of at(x, z))
        if (y0 < y + 1.8 && h > y + STEP && Math.abs(x - a) < w / 2 + RADIUS && Math.abs(z - b) < d / 2 + RADIUS) return true
      return false
    },
    ground(x, z, y = 0) {
      let g = 0
      for (const [a, b, w, d, h] of at(x, z)) if (h > g && h <= y + STEP + 1e-3 && Math.abs(x - a) < w / 2 + 0.2 && Math.abs(z - b) < d / 2 + 0.2) g = h
      return g
    },
    // точка внутри коробки на высоте y (для лучей обзора)
    solid(x, z, y) {
      for (const [a, b, w, d, h, y0 = 0] of at(x, z)) if (y >= y0 && y <= h && Math.abs(x - a) < w / 2 && Math.abs(z - b) < d / 2) return true
      return false
    },
    ceiling(x, z, y = 0) {
      let c = 99
      for (const [a, b, w, d, , y0 = 0] of at(x, z)) if (y0 > y + 1.0 && y0 < c && Math.abs(x - a) < w / 2 + 0.2 && Math.abs(z - b) < d / 2 + 0.2) c = y0
      return c
    },
    // опоры, на которых можно стоять: земля, ступени лестниц, пол второго этажа (крыши ящиков — нет)
    tops(x, z) {
      const s = [0]
      for (const [a, b, w, d, h, , kind] of at(x, z)) if ((kind === "step" || kind === "slab") && Math.abs(x - a) < w / 2 + 0.2 && Math.abs(z - b) < d / 2 + 0.2) s.push(h)
      return s
    },
  }
}
export function navMesh() {
  const boxes = mapBoxes()
  if (NAV && NAV_SRC === boxes) return NAV
  const G = grid(boxes),
    nx = [],
    nz = [],
    ny = [],
    byCell = new Map()
  for (let i = 0; i < NX; i++)
    for (let j = 0; j < NZ; j++) {
      const x = X0 + i * CELL,
        z = Z0 + j * CELL,
        seen = new Set()
      for (const h of G.tops(x, z)) {
        const g = G.ground(x, z, h)
        if (seen.has(g) || G.blocked(x, z, g)) continue
        seen.add(g)
        const k = i * NZ + j
        if (!byCell.has(k)) byCell.set(k, [])
        byCell.get(k).push(nx.length)
        nx.push(x)
        nz.push(z)
        ny.push(g)
      }
    }
  const adj = nx.map(() => []),
    DIRS = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]
  for (let id = 0; id < nx.length; id++) {
    const i = Math.round((nx[id] - X0) / CELL),
      j = Math.round((nz[id] - Z0) / CELL),
      h = ny[id]
    for (const [di, dj] of DIRS) {
      const list = byCell.get((i + di) * NZ + (j + dj))
      if (!list) continue
      // идём «пешком» мелкими шагами по тем же правилам, что игрок: ступени вверх-вниз, стены на своей высоте
      let y = h,
        ok = true
      for (let s = 1; s <= 5 && ok; s++) {
        const x = nx[id] + (di * CELL * s) / 5,
          z = nz[id] + (dj * CELL * s) / 5
        if (G.blocked(x, z, y)) ok = false
        else y = G.ground(x, z, y)
      }
      if (!ok) continue
      if (di && dj && (G.blocked(nx[id] + di * CELL, nz[id], h) || G.blocked(nx[id], nz[id] + dj * CELL, h))) continue
      let to = -1
      for (const k of list) if (Math.abs(ny[k] - y) < 0.05) to = k
      if (to < 0) continue
      adj[id].push(to, Math.hypot(di, dj) * CELL + Math.abs(y - h) * 0.6)
    }
  }
  // достижимо с точек появления — только туда боты и ходят
  const reach = new Uint8Array(nx.length),
    queue = []
  for (const [sx, sz] of [
    [0, 19],
    [0, -19],
  ]) {
    let b = -1,
      bd = 1e9
    for (let k = 0; k < nx.length; k++) {
      const d = Math.hypot(nx[k] - sx, nz[k] - sz) + ny[k] * 5
      if (d < bd) {
        bd = d
        b = k
      }
    }
    if (b >= 0 && !reach[b]) {
      reach[b] = 1
      queue.push(b)
    }
  }
  while (queue.length) {
    const id = queue.pop(),
      a = adj[id]
    for (let k = 0; k < a.length; k += 2)
      if (!reach[a[k]]) {
        reach[a[k]] = 1
        queue.push(a[k])
      }
  }
  // «точки интереса»: второй этаж (у окон), середина карты, всё остальное
  const up = [],
    mid = [],
    all = []
  for (let id = 0; id < nx.length; id++) {
    if (!reach[id] || adj[id].length < 6) continue
    all.push(id)
    if (ny[id] > 2.9) up.push(id)
    else if (Math.abs(nz[id]) < 10) mid.push(id)
  }
  NAV = { nx, nz, ny, adj, byCell, G, up, mid, all, reach, views: new Map(), windows: null }
  NAV_SRC = boxes
  return NAV
}
function nearest(N, x, z, y) {
  const i = Math.round((x - X0) / CELL),
    j = Math.round((z - Z0) / CELL)
  let best = -1,
    bd = 1e9
  for (let r = 0; r <= 4 && (best < 0 || r < 2); r++)
    for (let di = -r; di <= r; di++)
      for (let dj = -r; dj <= r; dj++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue
        for (const k of N.byCell.get((i + di) * NZ + (j + dj)) || []) {
          if (!N.reach[k]) continue
          const d = Math.hypot(N.nx[k] - x, N.nz[k] - z) + Math.abs(N.ny[k] - y) * 3
          if (d < bd) {
            bd = d
            best = k
          }
        }
      }
  return best
}
// ---------- обзор: насколько далеко видно из точки в направлении yaw (на уровне глаз)
function openDist(G, x, z, y, yaw, max = 28) {
  const sx = -Math.sin(yaw),
    sz = -Math.cos(yaw),
    ey = y + 1.5
  for (let s = 0.5; s < max; s += 0.5) if (G.solid(x + sx * s, z + sz * s, ey) || Math.abs(x + sx * s) > 18 || Math.abs(z + sz * s) > 22) return s
  return max
}
// куда «по умолчанию» смотреть: в сторону противника (в «каждый за себя» — к центру)
function enemyYaw(room, p) {
  if (room.ffa) return Math.atan2(p.x, p.z)
  return p.side ? Math.PI : 0
}
// хорошая ли позиция: длинные линии обзора в сторону противника
function viewScore(N, id, ey) {
  const key = id * 8 + Math.round(((ey % (2 * Math.PI)) + 2 * Math.PI) / (Math.PI / 4)) % 8
  if (N.views.has(key)) return N.views.get(key)
  let s = 0
  for (const o of [-0.7, -0.35, 0, 0.35, 0.7]) s += Math.min(25, openDist(N.G, N.nx[id], N.nz[id], N.ny[id], ey + o))
  N.views.set(key, s / 5)
  return s / 5
}
// места у окон второго этажа: оттуда видно далеко на улицу
function windowSpots(N) {
  if (N.windows) return N.windows
  N.windows = []
  for (const id of N.up) {
    let best = 0,
      by = 0
    for (let k = 0; k < 16; k++) {
      const yaw = (k / 16) * Math.PI * 2,
        d = openDist(N.G, N.nx[id], N.nz[id], N.ny[id], yaw, 30)
      if (d > best) {
        best = d
        by = yaw
      }
    }
    if (best > 9) N.windows.push({ id, yaw: by, d: best })
  }
  return N.windows
}
// A* по клеткам; возвращает список узлов от старта до цели
function findPath(N, from, to) {
  if (from < 0 || to < 0) return null
  const n = N.nx.length,
    g = new Float32Array(n).fill(1e9),
    came = new Int32Array(n).fill(-1),
    done = new Uint8Array(n),
    heap = [],
    hx = N.nx[to],
    hz = N.nz[to],
    push = (id, f) => {
      heap.push([f, id])
      let i = heap.length - 1
      while (i > 0) {
        const p = (i - 1) >> 1
        if (heap[p][0] <= heap[i][0]) break
        ;[heap[p], heap[i]] = [heap[i], heap[p]]
        i = p
      }
    },
    pop = () => {
      const top = heap[0],
        last = heap.pop()
      if (heap.length) {
        heap[0] = last
        let i = 0
        for (;;) {
          const l = i * 2 + 1,
            r = l + 1
          let m = i
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r
          if (m === i) break
          ;[heap[m], heap[i]] = [heap[i], heap[m]]
          i = m
        }
      }
      return top
    }
  g[from] = 0
  push(from, 0)
  let steps = 0
  while (heap.length && steps++ < 9000) {
    const [, id] = pop()
    if (done[id]) continue
    if (id === to) break
    done[id] = 1
    const a = N.adj[id]
    for (let k = 0; k < a.length; k += 2) {
      const nb = a[k],
        ng = g[id] + a[k + 1]
      if (ng < g[nb]) {
        g[nb] = ng
        came[nb] = id
        push(nb, ng + Math.hypot(N.nx[nb] - hx, N.nz[nb] - hz) + Math.abs(N.ny[nb] - N.ny[to]))
      }
    }
  }
  if (came[to] < 0 && from !== to) return null
  const out = [to]
  for (let c = to; c !== from; c = came[c]) {
    if (came[c] < 0) return null
    out.push(came[c])
  }
  return out.reverse()
}

// ---------- зрение
function smokeBlocks(room, x, y, z, tx, ty, tz, now) {
  for (const s of room.smokes) {
    const age = now - s.start
    if (age < 0.8) continue
    const r = Math.min(3.2, 1.2 + age * 1.6),
      cx = s.x,
      cy = (s.floor || 0) + 1.4,
      cz = s.z,
      dx = tx - x,
      dy = ty - y,
      dz = tz - z,
      L = dx * dx + dy * dy + dz * dz || 1e-6,
      t = Math.max(0, Math.min(1, ((cx - x) * dx + (cy - y) * dy + (cz - z) * dz) / L)),
      px = x + dx * t - cx,
      py = y + dy * t - cy,
      pz = z + dz * t - cz
    if (px * px + py * py * 0.6 + pz * pz < r * r) return true
  }
  return false
}
// видит ли бот точку (прямая линия без стен и дыма)
function sees(room, p, tx, ty, tz, now) {
  const ex = p.x,
    ey = p.y + eyeOf(p),
    ez = p.z,
    dx = tx - ex,
    dz = tz - ez,
    d = Math.hypot(dx, dz)
  if (d < 0.05) return true
  return clear3(ex, ey, ez, dx / d, dz / d, (ty - ey) / d, d - 0.05) && !smokeBlocks(room, ex, ey, ez, tx, ty, tz, now)
}

// ---------- один бот
class Brain {
  constructor(mgr, p) {
    this.mgr = mgr
    this.p = p
    this.n = 0 // счётчик пакетов
    this.buyN = 0
    this.reloadN = 0
    this.smokeN = 0
    this.flashN = 0
    this.vx = this.vz = this.vy = 0
    this.air = false
    this.reset()
  }
  get L() {
    return LEVELS[this.mgr.level] || LEVELS[2]
  }
  reset() {
    this.path = null
    this.goal = -1
    this.target = null
    this.seenAt = 0
    this.err = [0, 0]
    this.kick = 0
    this.burst = 0
    this.pauseUntil = 0
    this.tapUntil = 0
    this.strafe = Math.random() < 0.5 ? 1 : -1
    this.strafeUntil = 0
    this.know = null // где последний раз видел или слышал врага
    this.holdUntil = 0
    this.replanAt = 0
    this.stuck = 0
    this.lastPos = null
    this.buys = null
    this.turnAwayUntil = 0
    this.coverUntil = 0
    this.lastHp = 100
    // тактика на эту жизнь: часть ботов сначала занимает второй этаж у окна и держит его
    this.camp = Math.random() < 0.1 + 0.15 * (LEVELS[this.mgr.level]?.smart || 0) ? 1 : 0
    this.campUntil = 0
    this.watch = null // куда смотреть, стоя на позиции
    this.watchAt = 0
  }
  // ---- восприятие
  look(now, room) {
    const p = this.p,
      L = this.L,
      blind = now < (p.blindUntil || 0) && (p.blindAmt || 0) > 0.25,
      fx = -Math.sin(p.yaw),
      fz = -Math.cos(p.yaw),
      cosF = Math.cos(L.fov * DEG)
    let best = null
    for (const q of room.foes(p)) {
      if (!q || q.hp <= 0 || q.spec) continue
      const dx = q.x - p.x,
        dz = q.z - p.z,
        d = Math.hypot(dx, dz) || 0.01
      // слух: выстрелы и бег рядом
      if ((q.seq || 0) > (this.mgr.heardSeq.get(q.id) ?? q.seq ?? 0) && d < L.hear) this.hear(q, now, d)
      if (q.spd > 3.6 && !q.crouch && d < 9) this.hear(q, now, d)
      if (blind || d > 60) continue
      const inFov = d < 2.2 || (fx * dx + fz * dz) / d > cosF || (this.target && this.target.q === q && now - this.target.t < 1.2)
      if (!inFov) continue
      const head = (q.y || 0) + (q.crouch ? 1.15 : 1.66),
        chest = (q.y || 0) + (q.crouch ? 0.8 : 1.2)
      const vis = sees(room, p, q.x, head, q.z, now) ? head : sees(room, p, q.x, chest, q.z, now) ? chest : null
      if (vis == null) continue
      // приоритет: кто ближе и кто бьёт по нам
      const score = d - (q.id === p.lastBy && now - this.hurtAt < 3 ? 15 : 0) - (this.target?.q === q ? 6 : 0)
      if (!best || score < best.score) best = { q, d, score, vis }
    }
    return best
  }
  hear(q, now, d) {
    const k = Math.min(3, d / 8)
    this.know = { x: q.x + rnd(-k, k), z: q.z + rnd(-k, k), y: q.y || 0, t: now, id: q.id }
  }
  // ---- решения и движение
  think(now, room) {
    const p = this.p,
      L = this.L,
      dt = Math.min(0.1, now - (this.last || now))
    this.last = now
    for (const q of room.list) this.mgr.heardSeq.set(q.id, this.mgr.heardSeq.get(q.id) ?? q.seq)
    if (this.roundSeen !== room.round || this.lifeSeen !== (p.life || 0)) {
      this.roundSeen = room.round
      this.lifeSeen = p.life || 0
      this.reset()
      this.vx = this.vz = this.vy = 0
      this.air = false
    }
    const m = { n: ++this.n, round: room.round, yaw: p.yaw, pitch: p.pitch, x: p.x, z: p.z, y: p.y, fire: false, crouch: false, ads: false, lean: 0, weapon: p.weapon, reload: this.reloadN, smokeN: this.smokeN, flashN: this.flashN, buyN: this.buyN, buy: 0 }
    if (p.hp <= 0 || p.spec) return p.control(m, now, room)
    // попали по нам — знаем откуда
    if (p.hp < this.lastHp) {
      this.hurtAt = now
      const a = room.players[p.lastBy]
      if (a) this.know = { x: a.x, z: a.z, y: a.y || 0, t: now, id: a.id }
    }
    this.lastHp = p.hp
    // закупка в начале раунда
    if (room.cfg.mode === "rounds" && room.buyLeft(now) > 0) this.shop(now, room, m)
    // оружие: основное, если есть, иначе пистолет; без патронов вблизи — нож
    m.weapon = isPrimary(p.primary) ? p.primary : p.secondary >= 0 ? p.secondary : p.knife
    // магазин пуст, а враг близко — умный бот выхватывает пистолет, а не перезаряжается
    if (this.target && isPrimary(p.weapon) && p.ammo[p.weapon] === 0 && p.secondary >= 0 && p.ammo[p.secondary] > 0 && Math.random() < L.smart) m.weapon = p.secondary
    if (this.pistolUntil > now && p.secondary >= 0) m.weapon = p.secondary
    if (m.weapon === p.secondary && isPrimary(p.weapon) && this.target) this.pistolUntil = now + 3
    const w = p.weapon,
      A = ARSENAL[w],
      kind = A?.kind,
      cap = STATS[w][2],
      live = room.live(now) || !room.viable()
    // зрение: 25 раз в секунду хватает
    if (!this.seenCache || now - this.seenCache.t > 0.04) this.seenCache = { t: now, v: live ? this.look(now, room) : null }
    const seen = this.seenCache.v && this.seenCache.v.q.hp > 0 ? this.seenCache.v : null
    if (seen) {
      if (!this.target || this.target.q !== seen.q) {
        // новая цель: прицел сначала «мимо», потом сводится
        this.target = { q: seen.q, t: now, head: Math.random() < L.head }
        this.seenAt = now
        const a = Math.random() * Math.PI * 2,
          e = L.err * DEG * rnd(0.6, 1.4) * Math.min(1.6, 0.6 + seen.d / 25)
        this.err = [Math.cos(a) * e, Math.sin(a) * e * 0.6]
      } else this.target.t = now
      this.know = { x: seen.q.x, z: seen.q.z, y: seen.q.y || 0, t: now, id: seen.q.id }
    } else if (this.target && now - this.target.t > 0.6) this.target = null
    // ---- куда смотреть
    let aimYaw = p.yaw,
      aimPitch = 0,
      wantFire = false
    const ex = p.x,
      ey = p.y + eyeOf(p),
      ez = p.z
    if (seen) {
      const q = seen.q,
        lead = L.smart * 0.12,
        hy = (q.y || 0) + (this.target.head ? (q.crouch ? 1.15 : 1.66) : q.crouch ? 0.8 : 1.2),
        tx = q.x + (q.vx || 0) * lead,
        tz = q.z + (q.vz || 0) * lead,
        d = Math.hypot(tx - ex, tz - ez)
      // ошибка прицела сводится к дрожи; очередь уводит прицел вверх
      const decay = Math.exp(-dt * L.track)
      this.err[0] *= decay
      this.err[1] *= decay
      const jy = L.jitter * DEG * Math.sin(now * 3.1 + p.id),
        jp = L.jitter * DEG * 0.6 * Math.sin(now * 2.3 + p.id * 1.7)
      aimYaw = Math.atan2(-(tx - ex), -(tz - ez)) + this.err[0] + jy
      aimPitch = Math.atan2(hy - ey, d) + this.err[1] + jp + this.kick
      const settled = Math.abs(wrap(aimYaw - p.yaw)) < 0.03 + Math.atan(0.2 / Math.max(1, d)),
        ready = now - this.seenAt > L.react * rnd(0.85, 1.2)
      // дальность: дробовик — только вблизи, снайперка — со стопа и в прицел
      const range = kind === "shotgun" ? 13 : kind === "pistol" ? 30 : 60
      wantFire = ready && settled && d < range && !isKnife(w)
      if (isKnife(w)) wantFire = d < 1.9
      m.ads = kind === "sniper" && d > 5
      if (kind === "sniper" && (Math.hypot(this.vx, this.vz) > 0.6 || now - this.seenAt < L.react + 0.25)) wantFire = false
      this.engage(now, room, m, seen, d, kind, wantFire, dt)
    } else {
      this.kick *= Math.exp(-dt * 6)
      this.burst = 0
      // нет цели: смотрим туда, где враг был, или по ходу движения
      const k = this.know && now - this.know.t < 8 ? this.know : null
      const N = this.mgr.N,
        kYaw = k ? Math.atan2(-(k.x - ex), -(k.z - ez)) : 0
      if (k && openDist(N.G, p.x, p.z, p.y, kYaw, 6) > 3) {
        // смотрим туда, где был враг (если там не стена в упор)
        aimYaw = kYaw
        aimPitch = Math.atan2(k.y + 1.4 - ey, Math.hypot(k.x - ex, k.z - ez) || 1) * 0.7
      } else if (this.path) {
        // на ходу — вперёд по пути, на пару узлов дальше (а не на ближайший угол)
        const t = this.path[Math.min(this.path.length - 1, this.pi + 3)],
          dx = N.nx[t] - p.x,
          dz = N.nz[t] - p.z
        if (Math.hypot(dx, dz) > 0.6) aimYaw = Math.atan2(-dx, -dz)
      } else {
        // стоим: держим открытое направление в сторону противника, иногда меняем угол
        if (!this.watch || now > this.watchAt) {
          const ey0 = this.camp === 2 ? this.campYaw : enemyYaw(room, p),
            opts = []
          for (let i = 0; i < 16; i++) {
            const yaw = (i / 16) * Math.PI * 2,
              d = Math.min(25, openDist(N.G, p.x, p.z, p.y, yaw))
            opts.push([d * (1.2 + Math.cos(yaw - ey0)), yaw])
          }
          opts.sort((a, b) => b[0] - a[0])
          this.watch = opts[Math.floor(Math.random() * Math.min(3, opts.length))][1]
          this.watchAt = now + rnd(2.5, 5)
        }
        aimYaw = this.watch + Math.sin(now * 0.6 + p.id) * 0.12
      }
      this.roam(now, room, m, k, dt)
    }
    // отвернуться от своей слеповой
    if (now < this.turnAwayUntil) aimYaw = this.awayYaw
    // поворот с ограниченной скоростью (люди тоже не крутятся мгновенно)
    const tr = L.turn * dt * (seen ? 1 : 0.6),
      dy = wrap(aimYaw - p.yaw)
    m.yaw = p.yaw + Math.max(-tr, Math.min(tr, dy))
    m.pitch = Math.max(-1.3, Math.min(1.3, p.pitch + Math.max(-tr, Math.min(tr, aimPitch - p.pitch))))
    // стрельба: автомат — очередями, остальное — нажатиями
    if (wantFire && cap && p.ammo[w] > 0 && !p.reload && now >= this.pauseUntil) {
      if (A.auto) {
        m.fire = true
        if (now - (this.lastShotT || 0) > (A.rate || 0.1) * 0.9 && p.lastShot > (this.seenShot || 0)) {
          this.seenShot = p.lastShot
          this.lastShotT = now
          this.burst++
          this.kick += L.spray * DEG * (kind === "heavy" ? 1.3 : kind === "smg" ? 0.8 : 1)
          const d = seen ? seen.d : 20,
            len = d > 24 ? 3 : d > 12 ? 5 : 12
          if (this.burst >= len) {
            this.burst = 0
            this.pauseUntil = now + rnd(0.22, 0.4)
            this.kick *= 0.4
          }
        }
      } else if (now >= this.tapUntil) {
        m.fire = true
        this.tapUntil = now + (A.rate || 0.2) + L.tap * rnd(0.7, 1.4)
      }
    } else if (wantFire && isKnife(w)) m.fire = true
    if (!m.fire) this.kick *= Math.exp(-dt * 5)
    // перезарядка: пустой магазин — сразу, неполный — когда врагов не видно
    if (cap && !p.reload && (p.ammo[w] === 0 || (!seen && p.ammo[w] < cap * 0.4 && now - (this.know?.t || -9) > 2))) m.reload = ++this.reloadN
    this.move(now, room, m, dt)
    p.control(m, now, room)
  }
  // бой: стрейф между очередями, остановка перед выстрелом, отход за укрытие
  engage(now, room, m, seen, d, kind, wantFire, dt) {
    const p = this.p,
      L = this.L,
      q = seen.q
    let mx = 0,
      mz = 0
    const fx = -Math.sin(p.yaw),
      fz = -Math.cos(p.yaw),
      rx = Math.cos(p.yaw),
      rz = -Math.sin(p.yaw)
    // мало здоровья или пустой магазин — уходим за укрытие (умные)
    const low = p.hp < 35 || (STATS[p.weapon][2] && p.ammo[p.weapon] === 0)
    if (low && Math.random() < L.smart && d > 6 && now > this.coverUntil) {
      const c = this.cover(room, q, now)
      if (c >= 0) {
        this.setGoal(c, now)
        this.coverUntil = now + 2.5
        if (room.cfg.nades && p.nades?.[0] > 0 && d > 9 && Math.random() < L.smart * 0.5) this.throwNade(now, m, 0, q.x, q.z, q.y || 0)
      }
    }
    if (now < this.coverUntil && this.path) {
      this.follow(m, now)
      this.wish = [this.wish?.[0] || 0, this.wish?.[1] || 0, 1]
      return
    }
    // слишком далеко для оружия — подходим
    const ideal = { shotgun: 6, smg: 12, pistol: 14, rifle: 22, heavy: 22, sniper: 30, knife: 1 }[ARSENAL[p.weapon]?.kind] ?? 18
    if (d > ideal * 1.5) {
      if (now > this.replanAt) {
        this.setGoal(nearest(this.mgr.N, q.x, q.z, q.y || 0), now)
        this.replanAt = now + 0.8
      }
      if (this.path) this.follow(m, now)
      const w = this.wish || [0, 0, 1]
      mx = w[0]
      mz = w[1]
    } else if (kind === "sniper" && d < 7) {
      mx = -fx
      mz = -fz
    }
    // стрейф: умные боты замирают на выстрел (меньше разброс) и смещаются между очередями
    if (wantFire !== this.wasFire) {
      this.wasFire = wantFire
      this.stopping = wantFire && Math.random() < L.duck
    }
    const shooting = this.stopping && ARSENAL[p.weapon]?.kind !== "knife"
    if (now > this.strafeUntil) {
      this.strafe = -this.strafe
      this.strafeUntil = now + rnd(0.28, 0.7)
    }
    // стрейф только в свободную сторону: в стену не упираемся
    const G = this.mgr.N.G,
      free = (s) => !G.blocked(p.x + rx * s * 0.7, p.z + rz * s * 0.7, p.y)
    if (!free(this.strafe)) this.strafe = -this.strafe
    if (shooting) mx = mz = 0
    else if (free(this.strafe)) {
      mx += rx * this.strafe * 0.9
      mz += rz * this.strafe * 0.9
    }
    // присесть на дальней дистанции, когда держишь угол
    m.crouch = shooting && d > 16 && p.id % 2 === 0 && L.smart > 0.4
    this.wish = [mx, mz, shooting ? 0 : 1]
  }
  // укрытие: ближайшая клетка, откуда враг нас не видит
  cover(room, q, now) {
    const N = this.mgr.N,
      p = this.p,
      start = nearest(N, p.x, p.z, p.y)
    if (start < 0) return -1
    const qe = (q.y || 0) + eyeOf(q),
      seen = new Set([start]),
      queue = [start]
    let best = -1
    for (let n = 0; n < 400 && queue.length; n++) {
      const id = queue.shift(),
        x = N.nx[id],
        z = N.nz[id],
        y = N.ny[id],
        dx = x - q.x,
        dz = z - q.z,
        d = Math.hypot(dx, dz) || 0.01
      if (Math.hypot(x - p.x, z - p.z) > 1.5 && !clear3(q.x, qe, q.z, dx / d, dz / d, (y + 1.4 - qe) / d, d)) {
        best = id
        break
      }
      const a = N.adj[id]
      for (let k = 0; k < a.length; k += 2)
        if (!seen.has(a[k])) {
          seen.add(a[k])
          queue.push(a[k])
        }
    }
    return best
  }
  // без цели: идём к месту, где слышали врага, или занимаем позицию
  roam(now, room, m, k, dt) {
    const p = this.p,
      L = this.L,
      N = this.mgr.N
    // идём на второй этаж своей половины (или середины) и держим окно
    if (this.camp === 1) {
      const sgn = room.ffa ? 0 : p.side ? -1 : 1,
        ey = enemyYaw(room, p),
        // окно, из которого видно в сторону противника
        spots = windowSpots(N).filter((w) => (!sgn || N.nz[w.id] * sgn > -3) && Math.cos(w.yaw - ey) > 0.3)
      if (spots.length) {
        const w = spots[Math.floor(Math.random() * spots.length)]
        this.setGoal(w.id, now)
        this.campYaw = w.yaw
        this.camp = 2
      } else this.camp = 0
    }
    const camping = this.camp === 2 && (this.path || now < this.campUntil)
    if (this.camp === 2 && !this.path && !this.campUntil) this.campUntil = now + rnd(6, 12)
    if (k && camping && Math.hypot(k.x - p.x, k.z - p.z) > 14) k = null
    if (k && now > this.replanAt && (this.goal < 0 || Math.hypot(N.nx[this.goal] - k.x, N.nz[this.goal] - k.z) > 2.5)) {
      this.setGoal(nearest(N, k.x, k.z, k.y), now)
      this.replanAt = now + 1
      // зайти за угол со слеповой (умные)
      const d = Math.hypot(k.x - p.x, k.z - p.z)
      if (room.cfg.nades && p.nades?.[1] > 0 && d > 7 && d < 20 && Math.random() < L.smart * 0.4 && !sees(room, p, k.x, k.y + 1.4, k.z, now)) this.throwNade(now, m, 1, k.x, k.z, k.y)
    }
    if (!this.path && now > this.holdUntil && !camping) {
      // новая позиция: из нескольких случайных точек — та, откуда дальше видно в сторону противника
      const ey = enemyYaw(room, p),
        enemySide = room.ffa ? 0 : p.side ? 1 : -1
      let pick = -1,
        best = -1
      for (let t = 0; t < 14; t++) {
        const pool = Math.random() < 0.75 && N.mid.length ? N.mid : N.all,
          c = pool[Math.floor(Math.random() * pool.length)]
        if (enemySide && Math.sign(N.nz[c]) === enemySide && Math.abs(N.nz[c]) > 14) continue
        if (c === this.lastGoal || Math.hypot(N.nx[c] - p.x, N.nz[c] - p.z) < 4) continue
        const sc = viewScore(N, c, ey) * rnd(0.75, 1.25)
        if (sc > best) {
          best = sc
          pick = c
        }
      }
      if (pick >= 0) this.setGoal(pick, now)
    }
    if (this.path) this.follow(m, now)
    else this.wish = [0, 0, 0]
  }
  setGoal(id, now) {
    const N = this.mgr.N,
      p = this.p
    if (id < 0) return
    const from = nearest(N, p.x, p.z, p.y),
      path = findPath(N, from, id)
    this.lastGoal = this.goal
    this.goal = id
    this.path = path && path.length > 1 ? path : null
    this.watch = null
    this.pi = 1
    this.stuck = 0
  }
  // идём по пути: срезаем углы, где можно пройти напрямую
  follow(m, now) {
    const N = this.mgr.N,
      p = this.p,
      path = this.path
    if (!path) return
    while (this.pi < path.length - 1) {
      const a = path[this.pi]
      if (Math.hypot(N.nx[a] - p.x, N.nz[a] - p.z) < 0.4 && Math.abs(N.ny[a] - p.y) < 0.5) this.pi++
      else break
    }
    // заглянуть на пару узлов вперёд по ровному полу
    for (let k = Math.min(path.length - 1, this.pi + 4); k > this.pi; k--) {
      const b = path[k]
      if (Math.abs(N.ny[b] - p.y) > 0.05) continue
      if (this.straight(p.x, p.z, N.nx[b], N.nz[b], p.y)) {
        this.pi = k
        break
      }
    }
    const t = path[this.pi],
      dx = N.nx[t] - p.x,
      dz = N.nz[t] - p.z,
      d = Math.hypot(dx, dz)
    if (this.pi >= path.length - 1 && d < 0.45) {
      this.path = null
      this.holdUntil = now + rnd(2.5, 6)
      this.wish = [0, 0, 0]
      return
    }
    this.wish = [dx / (d || 1), dz / (d || 1), 1]
  }
  straight(x0, z0, x1, z1, y) {
    const G = this.mgr.N.G,
      d = Math.hypot(x1 - x0, z1 - z0),
      n = Math.ceil(d / 0.25)
    for (let i = 1; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n,
        z = z0 + ((z1 - z0) * i) / n
      if (G.blocked(x, z, y) || Math.abs(G.ground(x, z, y) - y) > 0.05) return false
    }
    return true
  }
  // физика как у игрока: разгон, стены, ступени, падение
  move(now, room, m, dt) {
    const p = this.p,
      G = this.mgr.N.G,
      w = this.wish || [0, 0, 0],
      live = room.live(now) || !room.viable()
    let mx = w[0],
      mz = w[1]
    const len = Math.hypot(mx, mz)
    if (len > 1) {
      mx /= len
      mz /= len
    }
    const sp = live ? speedOf(p.weapon) * (m.crouch ? 0.45 : 1) * (m.ads ? 0.55 : 1) * (w[2] === 0 && len < 0.2 ? 0 : 0.95) : 0,
      k = Math.min(1, dt * (this.air ? 2 : 11))
    this.vx += (mx * sp - this.vx) * k
    this.vz += (mz * sp - this.vz) * k
    let x = p.x,
      z = p.z,
      y = p.y
    const nx = x + this.vx * dt,
      nz = z + this.vz * dt
    if (!G.blocked(nx, z, y)) x = nx
    else this.vx = 0
    if (!G.blocked(x, nz, y)) z = nz
    else this.vz = 0
    const floor = G.ground(x, z, y)
    if (!this.air) {
      if (floor >= y - STEP) y = floor
      else {
        this.air = true
        this.vy = 0
      }
    }
    if (this.air) {
      this.vy -= 16 * dt
      y += this.vy * dt
      if (this.vy <= 0 && y <= floor) {
        y = floor
        this.vy = 0
        this.air = false
      }
    }
    // застрял — новый путь
    const moved = this.lastPos ? Math.hypot(x - this.lastPos[0], z - this.lastPos[1]) : 1
    this.lastPos = [x, z]
    if (len > 0.3 && sp > 0 && moved < sp * dt * 0.15) {
      this.stuck += dt
      if (this.stuck > 0.6) {
        this.path = null
        this.stuck = 0
        this.wish = [Math.random() - 0.5, Math.random() - 0.5, 1]
        this.replanAt = 0
        this.holdUntil = 0
      }
    } else this.stuck = Math.max(0, this.stuck - dt)
    p.vx = this.vx
    p.vz = this.vz
    m.x = +x.toFixed(3)
    m.z = +z.toFixed(3)
    m.y = +y.toFixed(3)
  }
  // граната: в сторону точки, с навесом; от слеповой — отвернуться
  throwNade(now, m, type, x, z, y) {
    const p = this.p,
      d = Math.hypot(x - p.x, z - p.z)
    p.yaw = Math.atan2(-(x - p.x), -(z - p.z))
    p.pitch = Math.min(0.7, 0.15 + d * 0.022) + Math.atan2((y || 0) - p.y, d) * 0.5
    m.yaw = p.yaw
    m.pitch = p.pitch
    if (type) {
      m.flashN = ++this.flashN
      this.turnAwayUntil = now + 1.6
      this.awayYaw = p.yaw + Math.PI
    } else m.smokeN = ++this.smokeN
  }
  // закупка: винтовка своей стороны, броня, гранаты; иногда AWP; без денег — пистолет получше
  shop(now, room, m) {
    const p = this.p
    if (!this.buys) {
      const price = (id) => (id >= 100 ? GEAR.find((g) => g.id === id)?.price : ARSENAL[id]?.price) || 99999
      let left = p.money || 0
      const q = [],
        take = (id) => {
          if (left >= price(id)) {
            q.push(id)
            left -= price(id)
            return true
          }
          return false
        }
      if (!isPrimary(p.primary)) {
        const rifle = p.side ? 11 : 0,
          mates = room.list.filter((o) => o.side === p.side && o !== p)
        if (left >= 5400 && Math.random() < 0.3 && !mates.some((o) => o.primary === 1)) take(1)
        else if (left >= price(rifle) + 650) take(rifle)
        else if (left >= 2350 + 650 && Math.random() < 0.5) take(13)
        else if (left >= 1500 + 400) take(Math.random() < 0.5 ? 12 : 14)
        else if (left >= 1050 + 300 && Math.random() < 0.25) take(15)
        else if (left >= 700 && p.secondary !== 4 && Math.random() < 0.5) take(4)
      }
      if (!p.armor) take(left >= 1000 ? 101 : 100)
      if (room.cfg.nades) {
        if (!p.nades?.[1]) take(103)
        if (!p.nades?.[0] && Math.random() < 0.6) take(102)
      }
      this.buys = q
      this.buyAt = now + rnd(0.3, 1.2)
    }
    if (this.buys.length && now >= this.buyAt) {
      m.buy = this.buys.shift()
      m.buyN = ++this.buyN
      this.buyAt = now + 0.15
    }
  }
}

// ---------- все боты комнаты
export class Bots {
  constructor(room, level = 0) {
    this.room = room
    this.level = level
    this.brains = new Map() // id игрока → мозг
    this.heardSeq = new Map()
    this.N = null
  }
  get count() {
    return this.brains.size
  }
  setLevel(level, now) {
    this.level = Math.max(0, Math.min(4, level | 0))
    this.room.cfg.bots = this.level
    this.fill(now)
  }
  // освободить место живому игроку
  makeRoom(pref = 0) {
    if (this.room.free() >= 0) return
    const side = this.room.pickSide(pref),
      bot = [...this.brains.values()].reverse().find((b) => b.p.side === side) || [...this.brains.values()].pop()
    if (bot) this.remove(bot.p.id)
  }
  remove(id) {
    this.brains.delete(id)
    this.room.leave(id, false)
  }
  add(side, now) {
    const used = new Set(this.room.list.map((p) => p.name)),
      name = "БОТ " + (NAMES.find((n) => !used.has("БОТ " + n)) || "Бот")
    const p = this.room.join(side, Math.floor(Math.random() * 6), name, now, this.room.free(), Math.random() < 0.5 ? 2 : 3)
    if (!p) return
    p.bot = true
    p.lag = 0
    this.brains.set(p.id, new Brain(this, p))
  }
  // в команде по три бойца (люди + боты), в «каждый за себя» — шестеро
  fill(now) {
    const room = this.room
    for (const id of [...this.brains.keys()]) if (!room.players[id]?.bot) this.brains.delete(id)
    if (!this.level) {
      for (const id of [...this.brains.keys()]) this.remove(id)
      return
    }
    if (!this.N) this.N = navMesh()
    const humans = room.list.filter((p) => !p.bot)
    if (room.ffa) {
      const want = Math.max(0, 6 - humans.length)
      while (this.brains.size > want) this.remove([...this.brains.keys()].pop())
      while (this.brains.size < want && room.free() >= 0) this.add(0, now)
      return
    }
    for (const side of [0, 1]) {
      const want = Math.max(0, 3 - humans.filter((p) => p.side === side).length),
        mine = () => [...this.brains.values()].filter((b) => b.p.side === side)
      while (mine().length > want) this.remove(mine().pop().p.id)
      while (mine().length < want && room.free() >= 0) this.add(side, now)
    }
  }
  step(now) {
    if (!this.level || !this.brains.size) return
    if (!this.N) this.N = navMesh()
    for (const b of this.brains.values()) {
      if (!this.room.players[b.p.id]) {
        this.brains.delete(b.p.id)
        continue
      }
      b.think(now, this.room)
    }
    for (const q of this.room.list) this.heardSeq.set(q.id, q.seq)
  }
}
// для проверок в консоли и тестов
export { findPath as __findPath }
