import * as T from "./three.js"
import { mergeGeometries } from "./merge.js"
import { realReady, realItem } from "./weapons.js"
export const paths = [
  "01_AK",
  "02_AWP",
  "03_M9",
  "04_Butterfly",
  "05_Deagle",
  "07_Gloves",
  "10_Sidearms",
].map((n) => "art/" + n + ".jpg")
export const names = ["AK", "AWP", "M9", "Butterfly", "Deagle"]
export const pistols = ["Desert Eagle", "Glock-17", "P250", "USP-S", "Five-SeveN", "Револьвер .357", "CZ75-Auto"]
const silhouettes = [
  [
    [69, 16, 78, 10, 216, 11, 224, 35, 195, 48, 71, 49],
    [159, 44, 205, 38, 225, 101, 180, 112],
    [124, 47, 129, 69, 174, 69, 173, 64, 133, 65, 130, 47],
  ],
  [
    [26, 11, 188, 11, 204, 38, 191, 66, 28, 64],
    [145, 55, 191, 42, 214, 103, 164, 114],
  ],
  [
    [23, 143, 119, 143, 119, 165, 24, 165],
    [119, 144, 246, 142, 255, 160, 224, 174, 126, 175],
    [199, 170, 236, 164, 256, 226, 217, 233],
    [203, 142, 207, 133, 224, 133, 234, 142],
  ],
  [
    [34, 144, 214, 144, 221, 160, 200, 171, 51, 169, 46, 162, 34, 162],
    [151, 169, 193, 163, 227, 226, 180, 232],
    [151, 143, 153, 124, 163, 124, 172, 143],
  ],
  [
    [46, 263, 137, 260, 141, 292, 48, 289],
    [132, 256, 181, 256, 201, 280, 180, 302, 136, 303],
    [178, 296, 200, 284, 237, 356, 195, 365],
  ],
  [
    [26, 269, 55, 269, 55, 279, 26, 279],
    [53, 258, 181, 258, 185, 279, 132, 295, 54, 287],
    [73, 287, 101, 289, 85, 367, 63, 364],
    [128, 283, 163, 278, 176, 336, 143, 344],
    [181, 264, 234, 264, 231, 313, 219, 313, 217, 271, 182, 271],
  ],
]
export const skins = [
  "Classic",
  "Neon Storm",
  "Red Dragon",
  "Arctic",
  "Golden Onyx",
  "Toxic",
]
export const colors = [
  0xb79366, 0x44dfff, 0xe84122, 0xddeeff, 0xffb733, 0xbbee00,
]
const sheets = [
  [
    600,
    300,
    100,
    1.04,
    [
      [13, 26, 85, 26, 85, 32, 13, 30],
      [20, 11, 26, 11, 29, 29, 20, 29],
      [52, 26, 60, 16, 87, 16, 87, 24],
      [85, 13, 137, 12, 137, 37, 86, 33],
      [121, 10, 147, 10, 147, 16, 121, 16],
      [136, 16, 215, 15, 222, 22, 222, 38, 136, 38],
      [151, 37, 171, 37, 167, 57, 158, 76, 139, 94, 128, 79, 143, 62],
      [200, 37, 215, 37, 225, 71, 212, 75],
      [222, 25, 249, 27, 292, 28, 289, 64, 222, 38],
    ],
  ],
  [
    600,
    300,
    97,
    1.32,
    [
      [8, 36, 105, 36, 105, 41, 8, 41],
      [
        102, 40, 217, 40, 233, 46, 293, 41, 293, 79, 271, 79, 268, 70, 249, 70,
        224, 82, 218, 55, 201, 55, 199, 64, 163, 60, 154, 54, 102, 51,
      ],
      [174, 60, 195, 61, 194, 73, 174, 70],
      [171, 24, 197, 24, 197, 41, 171, 41],
      [
        135, 14, 151, 14, 172, 19, 213, 16, 233, 16, 233, 28, 210, 28, 173, 25,
        150, 31, 135, 31,
      ],
      [180, 7, 190, 7, 191, 18, 179, 18],
    ],
  ],
  [
    525,
    350,
    101,
    0.44,
    [
      [12, 68, 69, 56, 172, 54, 172, 80, 155, 79, 154, 85, 61, 87, 32, 81],
      [172, 36, 179, 36, 181, 93, 173, 93],
      [181, 56, 248, 56, 253, 64, 249, 81, 181, 81],
    ],
  ],
  [
    525,
    350,
    105,
    0.42,
    [
      [
        12, 64, 40, 63, 77, 55, 118, 50, 133, 55, 125, 75, 109, 72, 52, 78, 30,
        73,
      ],
      [126, 50, 242, 25, 248, 29, 245, 38, 129, 61],
      [126, 62, 246, 70, 249, 84, 129, 74],
    ],
  ],
  [
    525,
    350,
    115,
    0.34,
    [
      [27, 13, 214, 13, 223, 22, 225, 40, 191, 46, 33, 44],
      [176, 42, 209, 42, 224, 102, 185, 106],
      [133, 44, 139, 44, 139, 66, 172, 66, 172, 44, 177, 44, 177, 69, 134, 69],
    ],
  ],
]
const textures = {}
export function texture(i) {
  if (!textures[i]) {
    let t = (textures[i] = new T.TextureLoader().load(paths[i]))
    t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 8
  }
  return textures[i]
}
// Маска свечения: яркие насыщенные линии скина (неон, кислота, золото)
const glows = {}
export function glowTexture(i) {
  if (!glows[i]) {
    const c = document.createElement("canvas")
    c.width = c.height = 4
    const t = (glows[i] = new T.CanvasTexture(c))
    t.colorSpace = T.SRGBColorSpace
    const img = new Image()
    img.onload = () => {
      const w = img.width >> 1,
        h = img.height >> 1,
        g = c.getContext("2d", { willReadFrequently: true })
      c.width = w
      c.height = h
      g.drawImage(img, 0, 0, w, h)
      const d = g.getImageData(0, 0, w, h),
        a = d.data
      for (let k = 0; k < a.length; k += 4) {
        const mx = Math.max(a[k], a[k + 1], a[k + 2]),
          mn = Math.min(a[k], a[k + 1], a[k + 2]),
          sat = mx ? (mx - mn) / mx : 0,
          val = mx / 255,
          f = Math.min(1, Math.max(0, (sat - 0.45) * 3.2)) * Math.min(1, Math.max(0, (val - 0.55) * 3.5))
        a[k] *= f
        a[k + 1] *= f
        a[k + 2] *= f
      }
      g.putImageData(d, 0, 0)
      t.dispose()
      t.needsUpdate = true
    }
    img.src = paths[i]
  }
  return glows[i]
}
const GLOW = [0, 2.4, 0.5, 0, 0.9, 1.6]
// Точки хвата и дула в координатах модели (ось X вдоль оружия, дуло в -X)
export function meta(i) {
  if (i === 0) return { grip: [0.225, -0.075, 0], fore: [-0.16, -0.005, 0], muzzle: [-0.515, 0.03, 0], mag: [0.04, -0.12, 0], eject: [0.08, 0.02, 0] }
  if (i === 1) return { grip: [0.235, -0.125, 0], fore: [-0.12, -0.06, 0], muzzle: [-0.68, -0.012, 0], mag: [0.06, -0.12, 0], eject: [0.12, 0.02, 0] }
  if (i === 2) return { grip: [0.15, -0.02, 0], knife: true, tip: [-0.21, 0.0, 0] }
  if (i === 3) return { grip: [0.1, -0.005, 0], knife: true, tip: [-0.2, 0.0, 0] }
  return { grip: [0.09, -0.04, 0], fore: [0.07, -0.06, 0], muzzle: [-0.155, 0.045, 0], mag: [0.09, -0.08, 0], eject: [0.02, 0.05, 0], pistol: true }
}
export function item(i, s, lo = false) {
  if (realReady()) return realItem(i, s, lo)
  let alt = i >= 5
  if (alt) s = i - 5
  const [W, H, row, length, polys] = alt
      ? [
          560,
          373,
          124,
          0.34,
          silhouettes[s].map((poly) =>
            poly.map((v, j) => (j % 2 ? v - 124 * Math.floor(s / 2) : v)),
          ),
        ]
      : sheets[i],
    k = length / (i < 2 ? 280 : 235)
  let geos = polys.map((v, n) => {
    let shape = new T.Shape()
    for (let j = 0; j < v.length; j += 2)
      shape[j ? "lineTo" : "moveTo"](v[j], -v[j + 1])
    shape.closePath()
    let depth =
      i === 2 || i === 3 ? (n ? 13 : 3) : i >= 4 ? 24 : n === 0 ? 6 : 14
    let g = new T.ExtrudeGeometry(shape, {
      depth,
      bevelSegments: 2,
      bevelSize: 0.82,
      bevelThickness: 1.4,
    })
    let { position: p, uv } = g.attributes
    for (let j = 0; j < p.count; j++)
      uv.setXY(
        j,
        (p.getX(j) + ((s % 2) * W) / 2) / W,
        1 - (-p.getY(j) + Math.floor(s / 2) * row) / H,
      )
    g.translate(-W / 4, i < 2 ? 35 : 58, -depth / 2)
    g.scale(k, k, k)
    return g
  })
  const tex = alt ? 6 : i,
    knife = i === 2 || i === 3
  let model = new T.Mesh(
    mergeGeometries(geos),
    new T.MeshStandardMaterial({
      map: texture(tex),
      metalness: knife ? 0.55 : 0.32,
      roughness: knife ? 0.28 : 0.42,
      emissiveMap: glowTexture(tex),
      emissive: 0xffffff,
      emissiveIntensity: alt ? 0.6 : GLOW[s],
      envMapIntensity: 1.3,
    }),
  )
  model.name = alt ? pistols[i - 4] : names[i] + " " + skins[s]
  model.userData.meta = meta(i)
  return model
}
export function part(parent, c, x, y, z, w, h, d, shape = 0) {
  let g =
    shape === 1
      ? new T.SphereGeometry(0.5, 12, 9)
      : shape === 2
        ? new T.CylinderGeometry(0.48, 0.5, 1, 10)
        : new T.BoxGeometry()
  let obj = new T.Mesh(
    g,
    c.isMaterial
      ? c
      : new T.MeshStandardMaterial({ color: c, roughness: 0.72 }),
  )
  obj.position.set(x, y, z)
  obj.scale.set(w, h, d)
  parent.add(obj)
  return obj
}
export function glove(parent, s, x, y, z, size) {
  let g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  g.scale.setScalar(size)
  part(g, 0x20232c, 0, -0.06, 0.1, 0.85, 0.8, 1.28, 1)
  let m = new T.MeshStandardMaterial({ map: texture(5) })
  const palm = part(g, m, 0, 0.14, 0.1, 0.76, 0.52, 1.12, 1)
  let uv = palm.geometry.attributes.uv
  for (let j = 0; j < uv.count; j++)
    uv.setXY(
      j,
      (s % 2) * 0.5 + 0.15 + uv.getX(j) * 0.132,
      1 - (Math.floor(s / 2) + 0.15 + uv.getY(j) * 0.65) / 3,
    )
  for (let j = -1; j < 3; j++)
    part(g, 0x242530, (j - 0.5) * 0.19, 0.05, -0.4, 0.21, 0.58, 0.65, 1)
  part(g, 0x1f242e, 0, 0, 0.65, 0.86, 0.49, 0.88, 2).rotation.x = 1.57
  part(g, colors[s], 0, 0, 0.49, 0.88, 0.052, 0.9, 2).rotation.x = 1.57
  part(g, 0x354053, 0, -0.07, 1.72, 0.82, 1.95, 0.84, 2).rotation.x = 1.67
  for (let k = 0; k < 3; k++)
    part(g, 0x212435, 0, -0.08, 1 + k * 0.18, 0.86, 0.08, 0.88, 2).rotation.x =
      1.67
  return g
}
export function agent(side, s) {
  let p = new T.Group(),
    trim = side ? 0xff712d : 0x36beff,
    uniform = side ? 0x795441 : 0x354c64,
    dark = 0x202431
  p.name = side ? "Ember" : "Tide"
  for (let i of [-1, 1]) {
    let leg = new T.Group()
    leg.name = "leg" + i
    p.add(leg)
    leg.position.set(i * 0.154, 0.91, 0)
    part(leg, uniform, 0, -0.24, 0, 0.25, 0.55, 0.29, 2)
    part(leg, uniform, 0, -0.63, 0, 0.21, 0.49, 0.24, 2)
    part(leg, dark, 0, -0.49, -0.11, 0.21, 0.21, 0.12, 1)
    part(leg, dark, 0, -0.83, -0.05, 0.24, 0.17, 0.37)
    part(p, uniform, i * 0.33, 1.36, 0, 0.24, 0.42, 0.3, 1)
    part(p, trim, i * 0.333, 1.39, 0, 0.234, 0.08, 0.294, 2)
    part(p, dark, i * 0.265, 1.29, -0.21, 0.18, 0.18, 0.52, 2).rotation.x = 1.28
  }
  part(p, uniform, 0, 1.18, 0, 0.57, 0.71, 0.4, 2)
  part(p, dark, 0, 1.26, 0, 0.545, 0.49, 0.41)
  for (let j = -2; j <= 2; j++)
    part(p, uniform, j * 0.096, 1.15, -0.24, 0.086, 0.18, 0.105)
  part(p, trim, 0, 1.425, 0, 0.49, 0.065, 0.426)
  part(p, dark, 0, 1.66, 0, 0.38, 0.45, 0.385, 1)
  part(p, trim, 0, 1.699, -0.124, 0.347, 0.103, 0.176, 1)
  part(p, uniform, 0, 1.815, 0, 0.43, 0.24, 0.44, 1)
  part(p, uniform, 0, 1.765, -0.04, 0.405, 0.065, 0.477, 2)
  return p
}
