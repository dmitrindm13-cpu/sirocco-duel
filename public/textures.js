// Процедурные PBR-текстуры: цвет + карта нормалей, всё бесшовное.
import * as T from "./three.js"

let seed = 1337
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
export function reseed(s) {
  seed = s
}

function hash(x, y, s) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
// бесшовный value-noise: период p клеток
function vnoise(x, y, p, s) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi,
    ux = fx * fx * (3 - 2 * fx),
    uy = fy * fy * (3 - 2 * fy),
    x0 = ((xi % p) + p) % p,
    y0 = ((yi % p) + p) % p,
    x1 = (x0 + 1) % p,
    y1 = (y0 + 1) % p,
    a = hash(x0, y0, s),
    b = hash(x1, y0, s),
    c = hash(x0, y1, s),
    d = hash(x1, y1, s)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}
export function fbm(u, v, base, oct, s) {
  let sum = 0,
    amp = 0.5,
    f = base
  for (let o = 0; o < oct; o++) {
    sum += amp * vnoise(u * f, v * f, f, s + o * 17)
    f *= 2
    amp *= 0.5
  }
  return sum / (1 - Math.pow(0.5, oct))
}

function canvas(n) {
  const c = document.createElement("canvas")
  c.width = c.height = n
  return c
}

// height (Float32Array n*n) → карта нормалей
function normalTexture(height, n, strength) {
  const c = canvas(n),
    ctx = c.getContext("2d"),
    img = ctx.createImageData(n, n),
    d = img.data
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const l = height[y * n + ((x - 1 + n) % n)],
        r = height[y * n + ((x + 1) % n)],
        u = height[((y - 1 + n) % n) * n + x],
        dn = height[((y + 1) % n) * n + x]
      let nx = (l - r) * strength,
        ny = (dn - u) * strength,
        nz = 1
      const len = Math.hypot(nx, ny, nz)
      const i = (y * n + x) * 4
      d[i] = (nx / len) * 127.5 + 127.5
      d[i + 1] = (ny / len) * 127.5 + 127.5
      d[i + 2] = (nz / len) * 127.5 + 127.5
      d[i + 3] = 255
    }
  ctx.putImageData(img, 0, 0)
  const t = new T.CanvasTexture(c)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.anisotropy = 4
  return t
}
function colorTexture(rgb, n) {
  const c = canvas(n),
    ctx = c.getContext("2d"),
    img = ctx.createImageData(n, n)
  img.data.set(rgb)
  ctx.putImageData(img, 0, 0)
  const t = new T.CanvasTexture(c)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 8
  t.userData.canvas = c
  return t
}
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v)

// Генерирует текстуру: fn(u,v) → [r,g,b,height]
function make(n, fn, strength) {
  const h = new Float32Array(n * n),
    rgb = new Uint8ClampedArray(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const o = fn(x / n, y / n, x, y),
        i = y * n + x
      rgb[i * 4] = clamp(o[0])
      rgb[i * 4 + 1] = clamp(o[1])
      rgb[i * 4 + 2] = clamp(o[2])
      rgb[i * 4 + 3] = 255
      h[i] = o[3]
    }
  return { map: colorTexture(rgb, n), normalMap: normalTexture(h, n, strength) }
}

// Штукатурка (светлая, тонируется цветом материала)
export function plaster(n = 512) {
  return make(
    n,
    (u, v) => {
      const big = fbm(u, v, 3, 4, 11),
        mid = fbm(u, v, 12, 3, 23),
        fine = hash((u * n) | 0, (v * n) | 0, 5),
        stain = Math.max(0, fbm(u, v, 2, 3, 41) - 0.52) * 2.2,
        crack = Math.abs(fbm(u, v, 5, 4, 77) - 0.5) < 0.012 ? 1 : 0,
        k = 236 - stain * 70 - big * 22 + fine * 10 - crack * 60
      return [k, k * 0.985, k * 0.955, mid * 0.6 + fine * 0.12 + big * 0.5 - crack * 0.6]
    },
    5.5,
  )
}

// Брусчатка из плит разного размера
export function pavement(n = 512) {
  const rows = 8,
    cells = []
  reseed(91)
  for (let r = 0; r < rows; r++) {
    let x = rnd() * 0.2
    const list = []
    while (x < 1 + 0.2) {
      const w = 0.09 + rnd() * 0.09
      list.push([x, w, 0.82 + rnd() * 0.32, rnd()])
      x += w
    }
    cells.push(list)
  }
  return make(
    n,
    (u, v) => {
      const r = Math.floor(v * rows),
        fy = v * rows - r,
        list = cells[r]
      let cell = list[list.length - 1],
        fx = 0
      for (const c of list) {
        const a = (((u - c[0]) % 1) + 1) % 1
        if (a < c[1]) {
          cell = c
          fx = a / c[1]
          break
        }
      }
      const edge = Math.min(fx, 1 - fx) * cell[1] * rows,
        ey = Math.min(fy, 1 - fy),
        e = Math.min(edge * 0.55, ey),
        bevel = Math.min(1, e / 0.12),
        grain = fbm(u, v, 24, 3, 3),
        spots = fbm(u, v, 6, 3, 9),
        sandy = 1 - bevel,
        tone = cell[2] * (0.82 + grain * 0.3 - Math.max(0, spots - 0.6) * 0.5)
      const r0 = 196 * tone,
        g0 = 172 * tone,
        b0 = 138 * tone
      // песок в швах
      const R = r0 * bevel + 205 * sandy,
        G = g0 * bevel + 178 * sandy,
        B = b0 * bevel + 132 * sandy
      return [R, G, B, Math.sqrt(bevel) * 0.9 + grain * 0.25]
    },
    7,
  )
}

// Доски (ящики, двери)
export function wood(n = 512) {
  const planks = 8
  return make(
    n,
    (u, v) => {
      const p = Math.floor(v * planks),
        fy = v * planks - p,
        shift = hash(p, 3, 1),
        g = fbm(u * 0.25 + shift, fy * 0.08 + p * 0.37, 8, 4, 5 + p),
        ring = Math.sin((g * 18 + fy * 2) * Math.PI) * 0.5 + 0.5,
        gap = fy < 0.05 || fy > 0.95 ? 1 : 0,
        knot = Math.max(0, 1 - Math.hypot(((u + shift) % 0.5) * 2 - 0.5, (fy - 0.5) * 0.8) * 6),
        tone = 0.78 + hash(p, 7, 2) * 0.32,
        k = (0.72 + ring * 0.2 - knot * 0.3) * tone * (gap ? 0.35 : 1)
      return [158 * k, 104 * k, 64 * k, gap ? 0 : 0.7 + ring * 0.12 - knot * 0.2]
    },
    6,
  )
}

// Черепица (крыши дальних домов)
export function tiles(n = 256) {
  return make(
    n,
    (u, v) => {
      const rows = 8,
        r = Math.floor(v * rows),
        fy = v * rows - r,
        cols = 8,
        cu = u * cols + (r % 2) * 0.5,
        fx = cu - Math.floor(cu),
        arch = Math.sin(fx * Math.PI),
        shade = 0.55 + 0.45 * arch * (0.6 + 0.4 * fy),
        tone = 0.85 + hash(Math.floor(cu), r, 4) * 0.25
      return [190 * shade * tone, 88 * shade * tone, 54 * shade * tone, arch * 0.8 + fy * 0.3]
    },
    5,
  )
}

// Ткань (униформа)
export function fabric(n = 128) {
  return make(
    n,
    (u, v, x, y) => {
      const w = ((x >> 1) + (y >> 1)) % 2,
        g = fbm(u, v, 16, 2, 8),
        k = 200 + w * 30 + g * 25
      return [k, k, k, w * 0.5 + g * 0.3]
    },
    3,
  )
}

// Металл (бочки, трубы)
export function metal(n = 256) {
  return make(
    n,
    (u, v) => {
      const streak = fbm(u * 0.1, v * 6, 8, 3, 4),
        rust = Math.max(0, fbm(u, v, 4, 4, 13) - 0.55) * 3,
        k = 150 + streak * 60
      return [
        k * (1 - rust) + 140 * rust,
        k * (1 - rust) + 70 * rust,
        k * (1 - rust) + 35 * rust,
        streak * 0.3 + rust * 0.5,
      ]
    },
    3,
  )
}

// Фасад дальних домов: окна, часть светится
export function facade(n = 256) {
  const c = canvas(n),
    g = c.getContext("2d"),
    e = canvas(n),
    ge = e.getContext("2d")
  reseed(5)
  g.fillStyle = "#e9dcc6"
  g.fillRect(0, 0, n, n)
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = rnd() < 0.5 ? "rgba(255,250,235,.08)" : "rgba(90,60,30,.06)"
    g.fillRect(rnd() * n, rnd() * n, 2 + rnd() * 14, 2 + rnd() * 14)
  }
  ge.fillStyle = "#000"
  ge.fillRect(0, 0, n, n)
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 2; i++) {
      const x = 40 + i * 128,
        y = 36 + j * 128,
        w = 48,
        h = 70
      g.fillStyle = "#7a5a3a"
      g.fillRect(x - 6, y - 6, w + 12, h + 12)
      const lit = rnd() < 0.3
      g.fillStyle = lit ? "#ffcf86" : "#1d2a33"
      g.fillRect(x, y, w, h)
      g.fillStyle = "#2a6b80"
      g.fillRect(x - 16, y, 12, h)
      g.fillRect(x + w + 4, y, 12, h)
      g.fillStyle = "rgba(255,255,255,.18)"
      g.fillRect(x + 4, y + 4, 8, h - 8)
      if (lit) {
        ge.fillStyle = "#ffb460"
        ge.fillRect(x, y, w, h)
      }
    }
  const map = new T.CanvasTexture(c),
    emissiveMap = new T.CanvasTexture(e)
  for (const t of [map, emissiveMap]) {
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 4
  }
  return { map, emissiveMap }
}

// Полосатый тент
export function stripes(a, b, n = 64) {
  const c = canvas(n),
    g = c.getContext("2d")
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? a : b
    g.fillRect((i * n) / 8, 0, n / 8, n)
  }
  const t = new T.CanvasTexture(c)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.colorSpace = T.SRGBColorSpace
  return t
}

// Мягкое круглое пятно (частицы, тени)
export function blob(inner = "rgba(255,255,255,1)", outer = "rgba(255,255,255,0)", n = 64) {
  const c = canvas(n),
    g = c.getContext("2d"),
    gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2)
  gr.addColorStop(0, inner)
  gr.addColorStop(1, outer)
  g.fillStyle = gr
  g.fillRect(0, 0, n, n)
  return new T.CanvasTexture(c)
}

// Лист пальмы (альфа-маска)
export function frond(n = 128) {
  const c = canvas(n),
    g = c.getContext("2d")
  g.clearRect(0, 0, n, n)
  g.strokeStyle = "#5d6b2c"
  g.lineWidth = 3
  g.beginPath()
  g.moveTo(n / 2, 0)
  g.lineTo(n / 2, n)
  g.stroke()
  for (let i = 2; i < 30; i++) {
    const y = (i / 30) * n,
      len = Math.sin((i / 30) * Math.PI) * n * 0.48
    for (const s of [-1, 1]) {
      g.strokeStyle = i % 2 ? "#4f7a2a" : "#6a9334"
      g.lineWidth = 3.4
      g.beginPath()
      g.moveTo(n / 2, y)
      g.lineTo(n / 2 + s * len, y + n * 0.1)
      g.stroke()
    }
  }
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  return t
}
