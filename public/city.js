// Окружение «Старый порт»: оригинальная карта из map.json.
// Фотограмметрические PBR-текстуры и модели Poly Haven (CC0),
// HDR-небо с освещением по изображению (IBL), солнце берётся из HDRI.
import * as T from "./three.js"
import { mergeGeometries } from "./merge.js"
// копия геометрии с обычными float-атрибутами (сжатые meshopt-модели хранят их в int8/int16)
function floatGeometry(src) {
  const g = new T.BufferGeometry()
  for (const [name, a] of Object.entries(src.attributes)) {
    const n = a.count,
      k = a.itemSize,
      arr = new Float32Array(n * k),
      get = [a.getX, a.getY, a.getZ, a.getW]
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) arr[i * k + j] = get[j].call(a, i)
    g.setAttribute(name, new T.BufferAttribute(arr, k))
  }
  if (src.index) g.setIndex(Array.from(src.index.array))
  return g
}
import { GLTFLoader } from "./lib/jsm/GLTFLoader.js"
import { RGBELoader } from "./lib/jsm/RGBELoader.js"
import { MeshoptDecoder } from "./lib/jsm/meshopt_decoder.module.js"
import * as TX from "./textures.js"
import { ENTER, WALL_T, FLOOR2, houseBoxes, houseSides, houseOpenings, twoFloors } from "./sim.js"

export const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const tl = new T.TextureLoader()

async function pbr(name, { tile = 3, color = 0xffffff, normal = 1, rough = 1, metal = 0, env = 0.7 } = {}) {
  const [d, n, r] = await Promise.all(["d", "n", "r"].map((k) => tl.loadAsync("assets/tex/" + name + "/" + k + ".webp")))
  d.colorSpace = T.SRGBColorSpace
  for (const t of [d, n, r]) {
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = 8
  }
  const m = new T.MeshStandardMaterial({
    map: d,
    normalMap: n,
    roughnessMap: r,
    roughness: rough,
    metalness: metal,
    color,
    normalScale: new T.Vector2(normal, normal),
    vertexColors: true,
    envMapIntensity: env,
  })
  m.userData.tile = tile
  return m
}
const clone = (m, o) => {
  const c = m.clone()
  Object.assign(c, o)
  if (o.color !== undefined) c.color = new T.Color(o.color)
  c.userData.tile = o.tile ?? m.userData.tile
  return c
}

// Направление на солнце: самый яркий пиксель HDRI
function sunFromHDR(tex) {
  const { data, width, height } = tex.image
  let best = 0,
    bi = 0
  for (let i = 0; i < width * height; i++) {
    const l = data[i * 4] * 0.2126 + data[i * 4 + 1] * 0.7152 + data[i * 4 + 2] * 0.0722
    if (l > best) {
      best = l
      bi = i
    }
  }
  const u = ((bi % width) + 0.5) / width,
    v = (Math.floor(bi / width) + 0.5) / height,
    lon = (u - 0.5) * Math.PI * 2,
    lat = (0.5 - v) * Math.PI
  // соответствие развёртке three.js (equirect)
  return new T.Vector3(-Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)).normalize()
}

export async function build(scene, walls, renderer, opts = {}) {
  const hi = opts.quality !== 0
  let seed = 731
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const batches = new Map()
  const report = opts.progress || (() => {})

  // --- небо и свет по изображению
  const [hdr, skyJpg] = await Promise.all([
    new RGBELoader().setDataType(T.FloatType).loadAsync("assets/sky.hdr"),
    tl.loadAsync("assets/sky.jpg"),
  ])
  hdr.mapping = T.EquirectangularReflectionMapping
  const SUN = sunFromHDR(hdr)
  if (SUN.y < 0.25) SUN.y = 0.25
  SUN.normalize()
  const pmrem = new T.PMREMGenerator(renderer)
  const env = pmrem.fromEquirectangular(hdr).texture
  hdr.dispose()
  skyJpg.colorSpace = T.SRGBColorSpace
  skyJpg.mapping = T.EquirectangularReflectionMapping
  scene.background = skyJpg
  scene.backgroundIntensity = 1.35
  scene.environment = env
  report(30)

  // --- материалы
  const [plaster, stucco, stoneWall, cobble, shutter, planks, roof, rust, plasterStone] = await Promise.all([
    pbr("painted_plaster_wall", { tile: 3 }),
    pbr("white_stucco_02", { tile: 2.5 }),
    pbr("rustic_stone_wall", { tile: 2.2, normal: 1.4 }),
    pbr("cobblestone_pavement", { tile: 2.2, normal: 1.3, env: 0.5 }),
    pbr("blue_painted_planks", { tile: 1.4 }),
    pbr("brown_planks_09", { tile: 1.6 }),
    pbr("clay_roof_tiles_02", { tile: 2, normal: 1.3 }),
    pbr("rusty_metal_02", { tile: 2, metal: 0.6 }),
    pbr("plastered_stone_wall", { tile: 3 }),
  ])
  report(55)
  const paint = [0xfff3e2, 0xf6dcb8, 0xffe9d6, 0xf3c8a4, 0xd9ebe8].map((c, i) => clone(i === 3 ? plasterStone : plaster, { color: c })),
    cream = clone(stucco, { color: 0xfff6e8 }),
    shutterG = clone(shutter, { color: 0xb8e0c0 }),
    door = clone(planks, { color: 0xc89a6a }),
    iron = new T.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.5, metalness: 0.8, vertexColors: true }),
    glass = new T.MeshStandardMaterial({ color: 0x0e161c, roughness: 0.03, metalness: 0.9, envMapIntensity: 1.8, vertexColors: true }),
    lit = new T.MeshStandardMaterial({ color: 0x221509, emissive: 0xffa95a, emissiveIntensity: 0.75, roughness: 0.3, vertexColors: true }),
    bulb = new T.MeshBasicMaterial({ color: new T.Color(5, 3.4, 1.7), vertexColors: true }),
    beacon = new T.MeshBasicMaterial({ color: new T.Color(12, 9, 5), vertexColors: true }),
    white = clone(stucco, { color: 0xffffff }),
    red = clone(stucco, { color: 0xc8402e }),
    trunk = clone(planks, { color: 0x9a8268, tile: 1 }),
    cypress = new T.MeshStandardMaterial({ color: 0x33502a, roughness: 1, vertexColors: true }),
    flowerR = new T.MeshStandardMaterial({ color: 0xd8283a, roughness: 0.7, vertexColors: true }),
    flowerW = new T.MeshStandardMaterial({ color: 0xf4f0ea, roughness: 0.7, vertexColors: true }),
    flowerP = new T.MeshStandardMaterial({ color: 0xe86aa8, roughness: 0.7, vertexColors: true }),
    leaf = new T.MeshStandardMaterial({ color: 0x3f6b2a, roughness: 0.9, vertexColors: true })

  function add(g, m, x, y, z, rx = 0, ry = 0, rz = 0, ao = true) {
    g.rotateZ(rz)
    g.rotateX(rx)
    g.rotateY(ry)
    g.translate(x, y, z)
    if (g.index) g = g.toNonIndexed()
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k)
    const p = g.attributes.position,
      col = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const yy = p.getY(i),
        k = ao ? 0.38 + 0.62 * Math.pow(Math.min(1, Math.max(0, yy) / 1.6), 0.55) : 1
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k
    }
    g.setAttribute("color", new T.BufferAttribute(col, 3))
    if (!batches.has(m)) batches.set(m, [])
    batches.get(m).push(g)
  }
  // коробка с UV в метрах мира (текстуры не растягиваются)
  function box(m, x, y, z, w, h, d, angle = 0, tilt = 0, ao = true) {
    const g = new T.BoxGeometry(w, h, d),
      u = g.attributes.uv,
      p = g.attributes.position,
      k = 1 / (m.userData?.tile || 3),
      ox = rand() * 7,
      oy = rand() * 7
    for (let j = 0; j < u.count; j++) {
      const f = Math.floor(j / 8)
      u.setXY(j, (f === 0 ? p.getZ(j) : p.getX(j)) * k + ox, (f === 1 ? p.getZ(j) : p.getY(j) + y) * k + (f === 1 ? oy : 0))
    }
    add(g, m, x, y, z, 0, angle, tilt, ao)
  }

  box(cobble, 0, -0.1, 0, 120, 0.2, 120, 0, 0, false)
  const inside = (x, z) => Math.abs(x) < 17.6 && Math.abs(z) < 21.6
  const crates = []

  // --- дома
  // дом, в который можно войти: стены с проёмами, окна без стёкол, пол, потолок
  function enterable(b, idx) {
    const [x, z, w, d, h] = b,
      wall = paint[idx % 5],
      WT = WALL_T
    const two = twoFloors(h)
    for (const [bx, bz, bw, bd, top, y0 = 0, kind] of houseBoxes(b)) {
      if (kind === "step") {
        // деревянная ступень: проступь из досок, под ней каменная кладка
        box(planks, bx, top - 0.03, bz, bw, 0.06, bd + 0.02, 0, 0, false)
        box(stoneWall, bx, (top - 0.06) / 2, bz, bw - 0.02, top - 0.06, bd, 0, 0, true)
      } else if (kind === "slab") {
        // перекрытие: сверху пол из досок, снизу светлый потолок
        box(planks, bx, top - 0.02, bz, bw, 0.04, bd, 0, 0, false)
        box(cream, bx, (top - 0.04 + y0) / 2, bz, bw, top - 0.04 - y0, bd, 0, 0, false)
      } else if (y0 >= h - 0.3) box(cream, bx, (top + y0) / 2, bz, bw + 0.3, top - y0, bd + 0.3)
      else box(wall, bx, (top + y0) / 2, bz, bw, top - y0, bd, 0, 0, y0 < 0.5)
    }
    box(cream, x, h + 0.08, z, w + 0.4, 0.16, d + 0.4)
    box(planks, x, 0.012, z, w - 2 * WT, 0.025, d - 2 * WT, 0, 0, false)
    // лампы: под потолком верхнего этажа и под перекрытием (если оно есть)
    for (const ly of two ? [h, FLOOR2 - 0.2] : [h]) {
      box(iron, x, ly - 0.45, z, 0.04, 0.3, 0.04, 0, 0, false)
      add(new T.SphereGeometry(0.12, 12, 8), bulb, x, ly - 0.65, z)
    }
    // перила вдоль лестницы со стороны комнаты
    if (two) {
      const st = houseBoxes(b).filter((q) => q[6] === "step"),
        first = st[0],
        last = st[st.length - 1],
        sxIn = x > 0 ? -1 : 1,
        rx = first[0] - (sxIn * first[2]) / 2 + sxIn * 0.05
      for (const q of [first, st[5], last]) box(iron, rx, q[4] + 0.45, q[1], 0.05, 0.9, 0.05, 0, 0, false)
      const dz = last[1] - first[1],
        dy = last[4] - first[4],
        len = Math.hypot(dz, dy)
      // наклонный поручень: повёрнут вокруг оси X по уклону лестницы
      const g = new T.BoxGeometry(0.06, 0.06, len)
      add(g, iron, rx, (first[4] + last[4]) / 2 + 0.9, (first[1] + last[1]) / 2, -Math.atan2(dy, dz), 0, 0, false)
    }
    for (const sd of houseSides(b)) {
      const outer = sd.fixed + (sd.out * WT) / 2,
        at = (m, along, y, dn, W, H, D) => {
          const nc = outer + sd.out * dn
          if (sd.along === "x") box(m, x + along, y, nc, W, H, D)
          else box(m, nc, y, z + along, D, H, W)
        }
      for (const o of houseOpenings(sd.len, sd.door, twoFloors(h), sd.stair)) {
        const yc = (o.y0 + o.y1) / 2,
          hh = o.y1 - o.y0
        // наличники вокруг проёма
        at(o.door ? stoneWall : cream, o.c, o.y1 + 0.07, 0.03, o.w + 0.28, 0.14, 0.08)
        for (const k of [-1, 1]) at(o.door ? stoneWall : cream, o.c + k * (o.w / 2 + 0.07), yc, 0.03, 0.14, hh, 0.08)
        if (!o.door) {
          at(stoneWall, o.c, o.y0 - 0.04, 0.1, o.w + 0.3, 0.08, 0.26)
          // открытые ставни у стены
          for (const k of [-1, 1]) at(idx % 3 === 2 ? shutterG : shutter, o.c + k * (o.w / 2 + 0.38), yc, 0.04, o.w / 2, hh - 0.04, 0.04)
        } else {
          at(stoneWall, o.c, 0.06, 0.2, o.w + 0.4, 0.12, 0.4)
          at(iron, o.c + o.w / 2 + 0.35, 2.3, 0.12, 0.05, 0.3, 0.2)
          at(bulb, o.c + o.w / 2 + 0.35, 2.08, 0.22, 0.12, 0.16, 0.12)
        }
      }
    }
    interiors.push([x, z, w, d, h, idx])
  }
  const interiors = []
  function home([x, z, w, d, h], idx) {
    if (ENTER.includes(idx)) return enterable([x, z, w, d, h], idx)
    if (h < 3) {
      crates.push([x, z, w, d, h, idx])
      return
    }
    const wall = paint[idx % 5]
    box(wall, x, h / 2, z, w, h, d)
    box(cream, x, h - 0.15, z, w + 0.3, 0.3, d + 0.3)
    box(cream, x, h - 0.42, z, w + 0.12, 0.12, d + 0.12)
    box(stoneWall, x, 0.4, z, w + 0.08, 0.8, d + 0.08)
    const boundary = !inside(x, z) || w > 30 || d > 30
    // каменные углы
    if (!boundary)
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          for (let yy = 0.9; yy < h - 0.5; yy += 0.7) {
            const big = Math.round(yy / 0.7) % 2
            box(stoneWall, x + sx * (w / 2 - (big ? 0.18 : 0.12) + 0.03), yy + 0.3, z + sz * (d / 2 - (big ? 0.12 : 0.18) + 0.03), big ? 0.42 : 0.3, 0.6, big ? 0.3 : 0.42)
          }
    if (boundary) {
      const long = w > d,
        L = long ? w : d,
        s = long ? Math.sign(-z) : Math.sign(-x),
        g = new T.BoxGeometry(long ? L + 1 : 1.8, 0.14, long ? 1.8 : L + 1),
        u = g.attributes.uv,
        p = g.attributes.position
      for (let j = 0; j < u.count; j++) u.setXY(j, (long ? p.getX(j) : p.getZ(j)) / 2, (long ? p.getZ(j) : p.getX(j)) / 2)
      add(g, roof, long ? x : x + s * 0.65, h + 0.3, long ? z + s * 0.65 : z, long ? s * 0.38 : 0, 0, long ? 0 : -s * 0.38)
    }
    for (let j = 0; j < 4; j++) {
      const a = (j * Math.PI) / 2,
        b = j % 2 ? d : w,
        depth = j % 2 ? w : d,
        nx = Math.sin(a),
        nz = Math.cos(a)
      if (!inside(x + nx * (depth / 2 + 0.3), z + nz * (depth / 2 + 0.3))) continue
      const face = (m, u, y, v, Wd, H, D) => box(m, x + Math.cos(a) * u + nx * (depth / 2 + v), y, z - Math.sin(a) * u + nz * (depth / 2 + v), Wd, H, D, a)
      for (let k = 1; k <= b / 2.2; k++) {
        const u = k * 2.2 - b / 2 - 1.1,
          y = h - 1.75,
          r = rand(),
          sh = idx % 3 === 2 ? shutterG : shutter
        if (Math.abs(u) > b / 2 - 0.8) continue
        if (h > 4) {
          // рама → стекло на 1 см впереди → переплёт → ставни: без совпадающих плоскостей
          face(cream, u, y, 0.02, 1.22, 1.72, 0.12)
          face(r < 0.2 ? lit : glass, u, y, 0.065, 0.96, 1.46, 0.05)
          face(cream, u, y, 0.1, 0.05, 1.46, 0.03)
          face(cream, u, y + 0.2, 0.1, 0.96, 0.05, 0.03)
          if (r > 0.45) for (const s of [-1, 1]) face(sh, u + s * 0.25, y, 0.145, 0.47, 1.42, 0.05)
          else for (const s of [-1, 1]) face(sh, u + s * 0.865, y, 0.035, 0.49, 1.42, 0.05)
          face(stoneWall, u, y - 0.84, 0.16, 1.4, 0.1, 0.36)
          if (r > 0.3 && r < 0.62) {
            // ящик с цветами под окном
            face(planks, u, y - 0.68, 0.3, 1.1, 0.22, 0.26)
            for (let f = -0.45; f <= 0.46; f += 0.15) face(rand() < 0.5 ? flowerR : rand() < 0.5 ? flowerW : flowerP, u + f, y - 0.5, 0.3 + (rand() - 0.5) * 0.1, 0.12, 0.12, 0.12)
            face(leaf, u, y - 0.55, 0.3, 1.05, 0.08, 0.22)
          }
          if (r > 0.78) {
            face(stoneWall, u, y - 0.86, 0.45, 1.9, 0.12, 0.9)
            for (let q = -0.85; q <= 0.86; q += 0.17) face(iron, u + q, y - 0.42, 0.86, 0.025, 0.8, 0.025)
            face(iron, u, y - 0.02, 0.86, 1.75, 0.04, 0.05)
          }
        }
        if (k % 3 === 1) {
          face(stoneWall, u, 1.3, 0.03, 1.9, 2.6, 0.14)
          face(idx % 2 ? shutter : door, u, 1.18, 0.08, 1.45, 2.36, 0.08)
          face(iron, u + 0.55, 1.15, 0.14, 0.05, 0.16, 0.05)
          face(stoneWall, u, 0.07, 0.3, 1.9, 0.14, 0.5)
          if (r > 0.82) signs.push([x + Math.cos(a) * u + nx * (depth / 2 + 0.09), 3.05, z - Math.sin(a) * u + nz * (depth / 2 + 0.09), a])
          if (r < 0.55) awnings.push([x + Math.cos(a) * u + nx * (depth / 2 + 0.6), 2.85, z - Math.sin(a) * u + nz * (depth / 2 + 0.6), a, idx])
          face(iron, u + 1.12, 2.3, 0.15, 0.05, 0.32, 0.22)
          face(bulb, u + 1.12, 2.08, 0.27, 0.13, 0.17, 0.13)
        } else if (k % 3 === 2 && h > 4 && r > 0.4) face(iron, u + 1, h / 2, 0.09, 0.08, h, 0.08)
      }
    }
    if (idx > 3 && !boundary) {
      box(paint[2], x, h + 0.55, z, 2.4, 1.1, 2.4)
      const dome = new T.SphereGeometry(1.15, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)
      add(dome, idx % 2 ? shutter : cream, x, h + 1.08, z)
      box(iron, x, h + 2.5, z, 0.05, 0.9, 0.05)
      add(new T.SphereGeometry(0.09, 8, 6), bulb, x, h + 2.95, z)
    }
  }
  const awnings = [],
    signs = []
  walls.forEach(home)
  // вывески над дверями
  const signWords = ["КАФЕ", "РЫБА", "ПОРТ", "ХЛЕБ", "ЛАВКА", "ВИНО"]
  signs.forEach(([sx, sy, sz, a], k) => {
    const m = new T.Mesh(new T.PlaneGeometry(1.5, 0.42), new T.MeshStandardMaterial({ map: signTex(signWords[k % signWords.length], k), roughness: 0.7 }))
    m.position.set(sx, sy, sz)
    m.rotation.y = a
    m.castShadow = true
    scene.add(m)
  })
  report(65)

  // тенты над дверями
  for (const [x, y, z, a, idx] of awnings) {
    const g = new T.PlaneGeometry(2.1, 1.2, 1, 4),
      p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(((p.getY(i) + 0.6) / 1.2) * Math.PI) * 0.08)
    g.rotateX(-Math.PI / 2 + 0.35)
    const m = awningMats[idx % awningMats.length]
    add(g, m, x, y, z, 0, a, 0, false)
  }

  // --- дальние дома с черепичными крышами
  for (let k = 0; k < 44; k++) {
    const a = k * 2.4,
      r = 32 + rand() * 7,
      h = 7 + rand() * 9,
      x = Math.sin(a) * r,
      z = Math.cos(a) * r,
      ry = Math.atan2(x, z)
    box(paint[k % 5], x, h / 2, z, 6, h, 6, ry)
    box(cream, x, h, z, 6.3, 0.3, 6.3, ry)
    // окна на стороне, обращённой к арене
    for (let fy = 1.6; fy < h - 1; fy += 2.6)
      for (const fx of [-1.5, 1.5]) {
        const lx = x - Math.sin(ry) * 3.02 + Math.cos(ry) * fx,
          lz = z - Math.cos(ry) * 3.02 - Math.sin(ry) * fx
        box(rand() < 0.25 ? lit : glass, lx, fy, lz, 0.9, 1.3, 0.07, ry)
        box(shutter, lx + Math.cos(ry) * 0.62, fy, lz - Math.sin(ry) * 0.62, 0.32, 1.3, 0.05, ry)
        box(shutter, lx - Math.cos(ry) * 0.62, fy, lz + Math.sin(ry) * 0.62, 0.32, 1.3, 0.05, ry)
      }
    if (k % 3 === 0) add(new T.SphereGeometry(2.4, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), k % 2 ? shutter : cream, x, h, z)
    else {
      const g = new T.ConeGeometry(4.6, 2.6, 4, 1),
        u = g.attributes.uv,
        p = g.attributes.position
      for (let j = 0; j < u.count; j++) u.setXY(j, (p.getX(j) + p.getZ(j)) / 2, p.getY(j) / 1.3)
      add(g, roof, x, h + 1.45, z, 0, Math.PI / 4 + ry)
    }
  }

  // --- маяк, краны, мачты
  {
    const lx = -40,
      lz = -52
    for (let s = 0; s < 8; s++) add(new T.CylinderGeometry(2.44 - s * 0.16, 2.6 - s * 0.16, 3.6, 24), s % 2 ? red : white, lx, 1.8 + s * 3.6, lz)
    add(new T.CylinderGeometry(2.1, 2.1, 0.3, 24), iron, lx, 29, lz)
    add(new T.CylinderGeometry(1.2, 1.2, 2.2, 16), glass, lx, 30.3, lz)
    add(new T.SphereGeometry(0.55, 12, 8), beacon, lx, 30.3, lz)
    add(new T.ConeGeometry(1.5, 1.4, 16), red, lx, 32.1, lz)
  }
  for (const [cx, cz, ry] of [
    [48, -44, 0.6],
    [60, -26, 0.9],
    [-58, 34, 2.4],
  ]) {
    for (const s of [-1, 1])
      for (const t of [-1, 1]) box(rust, cx + Math.cos(ry) * s * 3 + Math.sin(ry) * t * 3, 10, cz - Math.sin(ry) * s * 3 + Math.cos(ry) * t * 3, 0.6, 20, 0.6, ry, 0, false)
    box(rust, cx, 20.5, cz, 7.2, 1.2, 7.2, ry, 0, false)
    box(iron, cx, 23, cz, 3, 4, 3.5, ry, 0, false)
    box(rust, cx + Math.cos(ry) * 10, 22.5, cz - Math.sin(ry) * 10, 26, 0.9, 1.2, ry, 0, false)
    add(new T.SphereGeometry(0.3, 8, 6), bulb, cx - Math.cos(ry) * 6, 27.2, cz + Math.sin(ry) * 6)
  }
  for (let k = 0; k < 6; k++) {
    const x = 30 + k * 7,
      z = 46 + (k % 2) * 6
    box(planks, x, 12, z, 0.35, 24, 0.35, 0, 0, false)
    box(planks, x, 18, z, 6, 0.25, 0.25, 0.3, 0, false)
  }

  // --- пальмы и кипарисы
  const fr = TX.frond()
  const frondMat = new T.MeshStandardMaterial({ map: fr, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.85, vertexColors: true })
  for (const [x, z, hgt] of [
    [-20, 8, 10],
    [20, -12, 11],
    [-12, 24, 9],
    [11, -24, 10],
    [20, 8, 9],
    [-20, -16, 11],
    [-24, -2, 12],
    [24, 2, 10],
  ]) {
    let px = x,
      pz = z
    const lean = rand() * 6.28
    for (let s = 0; s < 8; s++) {
      const y = (s + 0.5) * (hgt / 8),
        off = Math.pow(s / 8, 2) * 1.3
      add(new T.CylinderGeometry(0.19 - s * 0.008, 0.24 - s * 0.008, hgt / 8 + 0.05, 10), trunk, x + Math.cos(lean) * off, y, z + Math.sin(lean) * off)
      px = x + Math.cos(lean) * off
      pz = z + Math.sin(lean) * off
    }
    for (let j = 0; j < 13; j++) {
      const a = (j / 13) * 6.28 + rand() * 0.3,
        g = new T.PlaneGeometry(1.3, 4.4, 1, 8),
        p = g.attributes.position
      for (let i = 0; i < p.count; i++) {
        const t = (p.getY(i) + 2.2) / 4.4
        p.setZ(i, -t * t * 2)
      }
      g.translate(0, 2.2, 0)
      g.rotateX(-1.15 - rand() * 0.45)
      add(g, frondMat, px, hgt, pz, 0, a, 0, false)
    }
  }
  for (let k = 0; k < 10; k++) {
    const a = k * 0.63 + 0.3,
      r = 27 + (k % 3),
      x = Math.sin(a) * r * 0.85,
      z = Math.cos(a) * r
    if (Math.abs(x) < 19 && Math.abs(z) < 23) continue
    add(new T.SphereGeometry(1, 12, 12).scale(1, 4.5, 1), cypress, x, 4.5, z)
  }

  // --- склейка по материалам
  for (const [m, list] of batches) {
    const mesh = new T.Mesh(mergeGeometries(list), m)
    mesh.castShadow = m !== cobble && m !== bulb && m !== beacon
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    scene.add(mesh)
  }
  report(75)

  // --- модели: ящики-укрытия и детали улицы
  const load = (n) => gltf.loadAsync("assets/models/" + n + ".glb").then((g) => g.scene)
  const [crateM, barrel, plant, pot, vase1, vase2, bench, cafe, lamp] = await Promise.all(
    ["wooden_crate_01", "barrel_03", "potted_plant_04", "planter_pot_clay", "ceramic_vase_01", "ceramic_vase_02", "painted_wooden_bench", "outdoor_table_chair_set_01", "street_lamp_02"].map(load),
  )
  report(88)
  const props = [],
    propObjs = [] // все неподвижные модели — в конце склеим по материалам
  const sizeOf = (o) => new T.Box3().setFromObject(o).getSize(new T.Vector3())
  function place(src, x, z, ry = 0, scale = 1, collide = 0, y = 0) {
    const o = src.clone()
    o.scale.setScalar(scale)
    o.rotation.y = ry
    o.position.set(x, y, z)
    o.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = c.receiveShadow = true
        if (c.material) c.material.envMapIntensity = 0.8
      }
    })
    scene.add(o)
    propObjs.push(o)
    if (collide) props.push(y ? [x, z, collide, collide, y + 1, y] : [x, z, collide, collide, 1])
    return o
  }
  // ящики заполняют ровно коробку коллизии из карты
  const cs = sizeOf(crateM),
    crateBase = new T.Box3().setFromObject(crateM)
  for (const [x, z, w, d, h] of crates) {
    const nx = Math.max(1, Math.round(w / 2)),
      nz = Math.max(1, Math.round(d / 2)),
      cw = w / nx,
      cd = d / nz
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const o = crateM.clone(),
          rot = (i + j) % 2 ? Math.PI / 2 : 0
        o.scale.set((rot ? cd : cw) / cs.x, h / cs.y, (rot ? cw : cd) / cs.z)
        o.rotation.y = rot
        o.position.set(x - w / 2 + cw * (i + 0.5), -crateBase.min.y * (h / cs.y), z - d / 2 + cd * (j + 0.5))
        o.traverse((c) => c.isMesh && (c.castShadow = c.receiveShadow = true))
        scene.add(o)
        propObjs.push(o)
      }
  }
  // детали — симметрично для честной игры
  const sym = (fn) => {
    fn(1)
    fn(-1)
  }
  sym((s) => {
    place(barrel, s * -16.9, s * -20.9, 0.3, 1, 0.75)
    place(barrel, s * -16.1, s * -20.95, 1.2, 1, 0.75)
    place(barrel, s * -16.95, s * -20.1, 2.1, 1, 0.75)
    place(barrel, s * 16.9, s * -4.6, 0.6, 1, 0.75)
    place(vase1, s * -3.2, s * 21.1, 0, 1.25, 0.5)
    place(vase2, s * 3.2, s * 21.1, 0, 1.25, 0.5)
    place(plant, s * -4.2, s * 21.05, 0, 1.4, 0.6)
    place(plant, s * 4.2, s * 21.05, 0, 1.4, 0.6)
    place(pot, s * -16.95, s * 12.5, 0, 1.3, 0.55)
    place(pot, s * -16.95, s * 13.5, 1, 1.1, 0.5)
    place(bench, s * 9.5, s * 21.05, s > 0 ? Math.PI : 0, 1, 0)
    props.push([s * 9.5, s * 21.05, 1.6, 0.5, 1])
    place(lamp, s * -17.25, s * -9, s > 0 ? Math.PI / 2 : -Math.PI / 2, 1, 0.3)
    place(lamp, s * 17.25, s * 15, s > 0 ? -Math.PI / 2 : Math.PI / 2, 1, 0.3)
    place(cafe, s * 14.6, s * 18.6, 0.4, 1, 0)
    props.push([s * 14.6, s * 18.6, 1.6, 1.6, 1])
  })

  // --- мебель внутри домов (в углах, проходы свободны)
  for (const [x, z, w, d, h] of interiors) {
    const ix = w / 2 - WALL_T - 0.75,
      iz = d / 2 - WALL_T - 0.75,
      s = x > 0 ? 1 : -1 // наружная сторона дома; у внутренней — лестница
    place(cafe, x + s * ix, z - iz, 0.3, 0.9, 0)
    props.push([x + s * ix, z - iz, 1.3, 1.3, 1])
    place(plant, x + s * (ix + 0.15), z + iz + 0.15, 0, 1.2, 0.55)
    if (twoFloors(h)) {
      // второй этаж: бочка и ваза в углах подальше от лестницы
      place(barrel, x + s * (ix + 0.1), z + iz + 0.1, 0.5, 1, 0.75, FLOOR2)
      place(vase1, x + s * (ix + 0.2), z - iz - 0.2, 0, 1.1, 0.45, FLOOR2)
    } else {
      place(barrel, x - s * (ix + 0.1), z + iz + 0.1, 0.5, 1, 0.75)
      place(vase1, x - s * (ix + 0.2), z - iz - 0.2, 0, 1.1, 0.45)
    }
  }
  // ящики, бочки, вазы и мебель неподвижны: склеиваем их по материалам —
  // вместо ~150 отдельных отрисовок за кадр остаётся пара десятков
  {
    const groups = new Map()
    for (const o of propObjs) {
      o.updateMatrixWorld(true)
      o.traverse((c) => {
        if (!c.isMesh || Array.isArray(c.material)) return
        const g = floatGeometry(c.geometry).applyMatrix4(c.matrixWorld),
          key = c.material.uuid + "|" + Object.keys(g.attributes).sort().join(",") + "|" + !!g.index
        if (!groups.has(key)) groups.set(key, { m: c.material, list: [] })
        groups.get(key).list.push(g)
      })
      scene.remove(o)
    }
    for (const { m, list } of groups.values()) {
      const geo = mergeGeometries(list)
      if (!geo) continue
      geo.computeBoundingSphere()
      const mesh = new T.Mesh(geo, m)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.matrixAutoUpdate = false
      scene.add(mesh)
    }
  }
  // --- затенение у стен
  {
    const n = 1024,
      c = document.createElement("canvas")
    c.width = c.height = n
    const g = c.getContext("2d")
    g.translate(n / 2, n / 2)
    g.scale(n / 50, n / 50)
    g.fillStyle = "rgba(30,18,8,.6)"
    g.shadowColor = "rgba(30,18,8,.85)"
    g.shadowBlur = 26
    for (const [x, z, w, d] of walls) g.fillRect(x - w / 2, z - d / 2, w, d)
    for (const [x, z, w, d, , y0] of props) if (!y0) g.fillRect(x - w / 2, z - d / 2, w, d)
    const t = new T.CanvasTexture(c)
    t.colorSpace = T.SRGBColorSpace
    const o = new T.Mesh(
      new T.PlaneGeometry(50, 50),
      new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    )
    o.rotation.x = -Math.PI / 2
    o.position.y = 0.004
    scene.add(o)
  }

  const flags = makeFlags(rand)
  scene.add(flags.mesh)
  const laundry = makeLaundry(rand)
  scene.add(laundry.mesh)
  const dust = makeDust(hi ? 420 : 160)
  scene.add(dust)
  const gulls = makeGulls()
  scene.add(gulls.group)

  scene.fog = new T.FogExp2(0xd8dfe6, 0.0075)
  const hemi = new T.HemisphereLight(0xdfeaff, 0xb08a66, 0.25)
  scene.add(hemi)
  const sun = new T.DirectionalLight(0xfff0dc, 3.4)
  sun.position.copy(SUN).multiplyScalar(45)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -33, right: 33, top: 33, bottom: -33, near: 1, far: 120 })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.04
  sun.shadow.bias = -0.0004
  scene.add(sun, sun.target)
  report(95)

  return {
    sun,
    env,
    props,
    update(t) {
      flags.uniforms.time.value = t
      laundry.uniforms.time.value = t
      dust.material.uniforms.time.value = t
      gulls.update(t)
    },
  }
}

const awningMats = [
  ["#c8452a", "#f3e6cf"],
  ["#2f6f98", "#f3e6cf"],
  ["#3f7a52", "#efe2c8"],
].map(([a, b]) => new T.MeshStandardMaterial({ map: TX.stripes(a, b), roughness: 0.9, side: T.DoubleSide, vertexColors: true }))

function makeFlags(rand) {
  const pos = [],
    sway = [],
    col = [],
    palette = [
      [0.12, 0.38, 0.6],
      [0.8, 0.25, 0.12],
      [0.95, 0.88, 0.75],
      [0.95, 0.68, 0.15],
      [0.25, 0.55, 0.38],
    ]
  const ropes = []
  for (const z of [-9, 9]) ropes.push([-17.5, z, 17.5, z, 6, 4.3])
  for (const x of [-11, 11]) ropes.push([x, -21.5, x, -15, 6, 4.8], [x, 15, x, 21.5, 6, 4.8])
  for (const [x0, z0, x1, z1, top, mid] of ropes) {
    const L = Math.hypot(x1 - x0, z1 - z0),
      n = Math.floor(L / 0.8),
      yAt = (t) => top - (top - mid) * 4 * t * (1 - t),
      P = (t) => [x0 + (x1 - x0) * t, yAt(t), z0 + (z1 - z0) * t]
    for (let i = 0; i < n; i++) {
      const a = P((i + 0.1) / n),
        b = P((i + 0.9) / n),
        c = P((i + 0.5) / n)
      c[1] -= 0.55
      pos.push(...a, ...b, ...c)
      sway.push(0, 0, 1)
      const p = palette[Math.floor(rand() * palette.length)]
      for (let k = 0; k < 3; k++) col.push(...p)
    }
    for (let i = 0; i < 24; i++) {
      const A = P(i / 24),
        B = P((i + 1) / 24)
      pos.push(...A, ...B, B[0], B[1] - 0.03, B[2])
      sway.push(0, 0, 0)
      for (let k = 0; k < 3; k++) col.push(0.12, 0.1, 0.09)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3))
  g.setAttribute("sway", new T.Float32BufferAttribute(sway, 1))
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  const uniforms = { time: { value: 0 } }
  const m = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.9 })
  m.onBeforeCompile = (s) => {
    s.uniforms.time = uniforms.time
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float sway;uniform float time;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ntransformed.x+=sway*sin(time*3.1+position.z*1.7+position.x*.9)*.12;transformed.z+=sway*cos(time*2.3+position.x*1.3)*.16;",
      )
  }
  return { mesh: new T.Mesh(g, m), uniforms }
}

// бельё на верёвках между домами
function makeLaundry(rand) {
  const pos = [],
    sway = [],
    col = [],
    cloth = [
      [0.95, 0.95, 0.92],
      [0.2, 0.45, 0.75],
      [0.85, 0.3, 0.25],
      [0.95, 0.82, 0.35],
      [0.35, 0.6, 0.45],
      [0.9, 0.6, 0.7],
    ]
  const lines = [
    [-17.4, 17, -11.6, 17, 4.3],
    [17.4, -17, 11.6, -17, 4.3],
    [-4.4, 19.5, -4.4, 16.2, 4.6],
    [4.4, -19.5, 4.4, -16.2, 4.6],
    [-14, -2.6, -17.4, -2.6, 3.9],
    [14, 2.6, 17.4, 2.6, 3.9],
  ]
  const quad = (a, b, c, d, sw, cc) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d)
    sway.push(sw[0], sw[1], sw[2], sw[0], sw[2], sw[3])
    for (let k = 0; k < 6; k++) col.push(...cc)
  }
  for (const [x0, z0, x1, z1, y] of lines) {
    const L = Math.hypot(x1 - x0, z1 - z0),
      ux = (x1 - x0) / L,
      uz = (z1 - z0) / L
    let t = 0.4
    while (t < L - 0.6) {
      const w = 0.45 + rand() * 0.5,
        h = 0.5 + rand() * 0.55,
        sag = Math.sin((t / L) * Math.PI) * 0.35,
        cx = x0 + ux * t,
        cz = z0 + uz * t,
        top = y - sag
      quad([cx, top, cz], [cx + ux * w, top, cz + uz * w], [cx + ux * w, top - h, cz + uz * w], [cx, top - h, cz], [0, 0, h, h], cloth[Math.floor(rand() * cloth.length)])
      t += w + 0.15 + rand() * 0.3
    }
    // верёвка
    for (let i = 0; i < 16; i++) {
      const ta = (i / 16) * L,
        tb = ((i + 1) / 16) * L,
        ya = y - Math.sin((ta / L) * Math.PI) * 0.35,
        yb = y - Math.sin((tb / L) * Math.PI) * 0.35
      quad([x0 + ux * ta, ya, z0 + uz * ta], [x0 + ux * tb, yb, z0 + uz * tb], [x0 + ux * tb, yb - 0.02, z0 + uz * tb], [x0 + ux * ta, ya - 0.02, z0 + uz * ta], [0, 0, 0, 0], [0.15, 0.13, 0.11])
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3))
  g.setAttribute("sway", new T.Float32BufferAttribute(sway, 1))
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  const uniforms = { time: { value: 0 } }
  const m = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.95 })
  m.onBeforeCompile = (s) => {
    s.uniforms.time = uniforms.time
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float sway;uniform float time;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nfloat ph=time*2.2+position.x*.8+position.z*.6;transformed.x+=sway*sin(ph)*.14;transformed.z+=sway*cos(ph*1.3)*.18;",
      )
  }
  const mesh = new T.Mesh(g, m)
  mesh.castShadow = true
  return { mesh, uniforms }
}

// вывеска: доска с надписью
function signTex(word, k) {
  const c = document.createElement("canvas")
  c.width = 512
  c.height = 144
  const g = c.getContext("2d"),
    bg = ["#2f5f7a", "#7a2f2a", "#3f6a45", "#6b5232", "#2a3a5a", "#7a5a2a"][k % 6]
  g.fillStyle = bg
  g.fillRect(0, 0, 512, 144)
  for (let i = 0; i < 900; i++) {
    g.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.07)"
    g.fillRect(Math.random() * 512, Math.random() * 144, 2 + Math.random() * 30, 1 + Math.random() * 3)
  }
  g.strokeStyle = "#e9d9b8"
  g.lineWidth = 8
  g.strokeRect(10, 10, 492, 124)
  g.fillStyle = "#f3e6c8"
  g.font = "bold 86px Georgia, serif"
  g.textAlign = "center"
  g.textBaseline = "middle"
  g.fillText(word, 256, 78)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function makeDust(n) {
  const pos = new Float32Array(n * 3),
    ph = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    pos[i * 3] = Math.random() * 34 - 17
    pos[i * 3 + 1] = Math.random() * 5 + 0.2
    pos[i * 3 + 2] = Math.random() * 42 - 21
    ph[i] = Math.random() * 100
  }
  const g = new T.BufferGeometry()
  g.setAttribute("position", new T.BufferAttribute(pos, 3))
  g.setAttribute("phase", new T.BufferAttribute(ph, 1))
  const m = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { time: { value: 0 }, scale: { value: 300 } },
    vertexShader: `attribute float phase;uniform float time;uniform float scale;varying float a;
void main(){vec3 p=position;float t=time*.12+phase;
p+=vec3(sin(t*1.3)*.8+time*.15,sin(t*.7)*.35,cos(t)*.8);
p.x=mod(p.x+17.,34.)-17.;
vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
gl_PointSize=scale*.03/-mv.z;a=smoothstep(26.,4.,-mv.z)*(.5+.5*sin(t*3.));}`,
    fragmentShader: `varying float a;void main(){vec2 c=gl_PointCoord-.5;float d=1.-smoothstep(.1,.5,length(c));gl_FragColor=vec4(vec3(1.,.9,.7)*d*a*.4,1.);}`,
  })
  const pts = new T.Points(g, m)
  pts.frustumCulled = false
  return pts
}

function makeGulls() {
  const group = new T.Group(),
    birds = [],
    mat = new T.MeshStandardMaterial({ color: 0xf4f4f0, side: T.DoubleSide, roughness: 0.8 })
  for (let i = 0; i < 7; i++) {
    const b = new T.Group()
    b.add(new T.Mesh(new T.SphereGeometry(0.18, 6, 5).scale(1, 0.8, 2.4), mat))
    const wings = []
    for (const s of [-1, 1]) {
      const g = new T.BufferGeometry()
      g.setAttribute("position", new T.Float32BufferAttribute([0, 0, -0.2, 0, 0, 0.25, s * 1.1, 0, 0.1], 3))
      g.computeVertexNormals()
      const w = new T.Mesh(g, mat)
      b.add(w)
      wings.push(w)
    }
    group.add(b)
    birds.push({ b, wings, r: 14 + i * 4, h: 24 + (i % 3) * 5, sp: 0.08 + (i % 4) * 0.02, ph: i * 1.7, cx: (i % 2 ? 1 : -1) * 6, cz: i % 3 ? -10 : 12 })
  }
  return {
    group,
    update(t) {
      for (const q of birds) {
        const a = t * q.sp + q.ph
        q.b.position.set(q.cx + Math.cos(a) * q.r, q.h + Math.sin(a * 2.3) * 1.5, q.cz + Math.sin(a) * q.r)
        q.b.rotation.y = -a
        const f = Math.sin(t * 7 + q.ph) * 0.5 * (0.5 + 0.5 * Math.sin(t * 0.7 + q.ph))
        q.wings[0].rotation.z = -f
        q.wings[1].rotation.z = f
      }
    },
  }
}
