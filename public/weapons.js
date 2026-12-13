// Реалистичное оружие: 3D-модели Sketchfab (CC-BY, авторы в assets/CREDITS.txt).
// Модели приводятся к общему виду: длина вдоль X, дуло в −X, верх +Y.
// Скины (Neon Storm, Red Dragon, Arctic, Golden Onyx, Toxic) — узоры в шейдере.
import * as T from "./three.js"
import { gltf } from "./city.js"

const PI = Math.PI
const SPEC = {
  ak: { len: 0.88, rot: [0, 0, 0] },
  awp: { len: 1.2, rot: [0, -PI / 2, 0] },
  m9: { len: 0.31, rot: [0, -PI / 2, 0] },
  butterfly: { len: 0.3, quat: [0.10751, 0.65095, -0.61379, -0.43355] },
  deagle: { len: 0.27, rot: [0, -PI / 2, 0] },
  // TastyTony (CC BY 4.0): дуло в +X — разворачиваем
  usp: { len: 0.194, rot: [0, PI, 0] },
  glock: { len: 0.204, rot: [0, PI, 0] }, // TastyTony (CC BY 4.0)
  p250: { len: 0.198, rot: [0, -PI / 2, 0] }, // GoldbergR (CC BY 4.0)
  fiveseven: { len: 0.208, rot: [0, PI, 0] },
  revolver: { len: 0.22, rot: [0, PI, 0] },
  cz75: { len: 0.207, rot: [0, PI, 0] },
  m4: { len: 0.84, rot: [0, PI, 0] },
  mp5: { len: 0.68, rot: [0, PI, 0] },
  p90: { len: 0.46, rot: [0, PI, 0] },
  uzi: { len: 0.47, rot: [0, PI, 0] },
  remington: { len: 1.0, rot: [0, PI, 0] }, // milinam2002 (CC BY 4.0)
  scout: { len: 1.0, rot: [0, PI, 0] },
  m249: { len: 1.04, rot: [0, PI, 0] },
}
// Точки в координатах модели (метры): рукоять, цевьё, дуло, магазин, окно выброса
export const REAL_META = {
  // lh — где левая рука обхватывает цевьё (по геометрии модели)
  0: { grip: [0.203, -0.026, 0], fore: [-0.074, 0.038, 0], lh: [-0.15, 0.066, -0.008], muzzle: [-0.445, 0.058, 0], mag: [0.03, -0.03, 0], eject: [0.08, 0.054, 0], len: 0.88 },
  1: { grip: [0.31, -0.062, 0], fore: [-0.127, -0.03, 0], muzzle: [-0.61, 0.03, 0], mag: [0.16, -0.08, 0], eject: [0.23, 0.039, 0], len: 1.2 },
  2: { grip: [0.085, -0.003, 0], knife: true, tip: [-0.153, 0, 0], len: 0.31 },
  3: { grip: [0.075, 0, 0], knife: true, tip: [-0.15, 0, 0], len: 0.3 },
  4: { grip: [0.068, -0.035, 0], fore: [0.062, -0.045, 0], muzzle: [-0.137, 0.06, 0], mag: [0.068, -0.07, 0], eject: [0.041, 0.049, 0], pistol: true, len: 0.27 },
  5: { grip: [0.062, -0.028, 0], fore: [0.056, -0.042, 0], muzzle: [-0.102, 0.05, 0], mag: [0.068, -0.05, 0], eject: [-0.005, 0.06, 0], pistol: true, len: 0.204 },
  6: { grip: [0.068, -0.028, 0], fore: [0.062, -0.042, 0], muzzle: [-0.099, 0.05, 0], mag: [0.07, -0.05, 0], eject: [-0.005, 0.058, 0], pistol: true, len: 0.198 },
  7: { grip: [0.064, -0.026, 0], fore: [0.058, -0.04, 0], muzzle: [-0.232, 0.045, 0], mag: [0.068, -0.045, 0], eject: [-0.01, 0.058, 0], pistol: true, len: 0.194, silencer: [-0.098, 0.045, 0] },
  8: { grip: [0.07, -0.03, 0], fore: [0.064, -0.044, 0], muzzle: [-0.105, 0.049, 0], mag: [0.074, -0.05, 0], eject: [-0.01, 0.062, 0], pistol: true, len: 0.208 },
  9: { grip: [0.075, -0.031, 0], fore: [0.067, -0.049, 0], muzzle: [-0.111, 0.052, 0], mag: [0.075, -0.039, 0], pistol: true, len: 0.22 },
  10: { grip: [0.068, -0.03, 0], fore: [0.062, -0.044, 0], muzzle: [-0.104, 0.048, 0], mag: [0.072, -0.05, 0], eject: [-0.01, 0.06, 0], pistol: true, len: 0.207 },
  12: { grip: [0.068, -0.032, 0], fore: [-0.195, 0.077, 0], lh: [-0.195, 0.077, 0], muzzle: [-0.339, 0.072, 0], mag: [-0.108, -0.046, 0], eject: [-0.043, 0.085, 0], len: 0.68, sight: [0.06, 0.128] },
  13: { grip: [-0.0386, -0.0635, 0], fore: [-0.1362, -0.0672, 0], lh: [-0.1362, -0.0672, 0], muzzle: [-0.2291, 0.0193, 0], mag: [0.092, 0.0644, 0], eject: [0.046, -0.046, 0], len: 0.46, sight: [-0.0736, 0.1638], hip: [0.015, -0.04, -0.06] },
  14: { grip: [0.058, -0.008, 0], fore: [-0.09, 0.051, 0], lh: [-0.09, 0.051, 0], muzzle: [-0.234, 0.0735, 0], mag: [0.05, -0.09, 0], eject: [0.02, 0.09, 0], len: 0.47, sight: [0.16, 0.128] },
  15: { grip: [0.188, 0.008, 0], fore: [-0.232, 0.034, 0], lh: [-0.232, 0.034, 0], muzzle: [-0.498, 0.072, 0], mag: [0.11, 0.0, 0], eject: [0.08, 0.06, 0], len: 1.0, sight: [0.05, 0.093] },
  16: { grip: [0.232, -0.048, 0], fore: [-0.16, 0.0, 0], lh: [-0.16, 0.0, 0], muzzle: [-0.498, 0.035, 0], mag: [0.064, -0.02, 0], eject: [0.1, 0.04, 0], len: 1.0 },
  17: { grip: [0.196, -0.06, 0], fore: [-0.133, 0.017, 0], lh: [-0.133, 0.017, 0], muzzle: [-0.518, 0.058, 0], mag: [0.046, -0.086, 0], eject: [0.05, 0.08, 0], len: 1.04, sight: [0.23, 0.122], hip: [0.02, -0.04, -0.05] },
  11: { grip: [0.17, -0.032, 0], fore: [-0.13, 0.05, 0], lh: [-0.13, 0.05, 0], muzzle: [-0.42, 0.048, 0], mag: [0.03, -0.05, 0], eject: [0.06, 0.06, 0], len: 0.84, sight: [0.135, 0.118] },
}
const FILE = { 0: "ak", 1: "awp", 2: "m9", 3: "butterfly", 4: "deagle", 5: "glock", 6: "p250", 7: "usp", 8: "fiveseven", 9: "revolver", 10: "cz75", 11: "m4", 12: "mp5", 13: "p90", 14: "uzi", 15: "remington", 16: "scout", 17: "m249" }
// отделка дополнительных пистолетов на базе одной модели
const PISTOL = [null, { tint: 0x2a2c30, scale: 0.86 }, { tint: 0x8a7a5a, scale: 1.05 }, { tint: 0x1b1d20, scale: 0.92 }, { tint: 0xc0c4c8, scale: 0.97 }, { tint: 0x5a4030, scale: 1.0 }, { tint: 0x30343a, scale: 0.9 }]

const templates = {}
export const realReady = () => ["ak", "awp", "m9", "butterfly", "deagle"].every((k) => templates[k])

// модели с костями (движущиеся магазин и затвор) → обычные, в исходной позе
function bakeSkins(scene) {
  scene.updateMatrixWorld(true)
  const list = []
  scene.traverse((o) => o.isSkinnedMesh && list.push(o))
  for (const o of list) {
    o.skeleton.update()
    const pos = o.geometry.attributes.position,
      a = new Float32Array(pos.count * 3),
      v = new T.Vector3()
    for (let i = 0; i < pos.count; i++) {
      o.getVertexPosition(i, v)
      a.set([v.x, v.y, v.z], i * 3)
    }
    const geo = o.geometry.clone()
    geo.setAttribute("position", new T.BufferAttribute(a, 3))
    geo.deleteAttribute("skinIndex")
    geo.deleteAttribute("skinWeight")
    geo.computeVertexNormals()
    geo.computeBoundingBox()
    geo.computeBoundingSphere()
    const m = new T.Mesh(geo, o.material)
    m.name = o.name
    m.position.copy(o.position)
    m.quaternion.copy(o.quaternion)
    m.scale.copy(o.scale)
    o.parent.add(m)
    o.parent.remove(o)
  }
}
// тяжёлые модели в руках у других игроков рисуем упрощёнными (assets/weapons/lo):
// издалека это несколько пикселей, а треугольников было по 10–22 тысячи
const LO = new Set(["ak", "awp", "deagle", "m4", "m249"])
export const lowTemplates = {}
export async function loadWeapons() {
  await Promise.all(
    Object.entries(SPEC).map(async ([name, s]) => {
      const g = await gltf.loadAsync("assets/weapons/" + name + ".glb")
      const fit = build(g.scene, s)
      templates[name] = fit.wrap
      if (LO.has(name))
        gltf
          .loadAsync("assets/weapons/lo/" + name + ".glb")
          .then((lo) => (lowTemplates[name] = build(lo.scene, s, fit).wrap))
          .catch(() => {})
    }),
  )
}
// модель → оружие нужной длины, дуло в −X; fit — взять масштаб и центр полной модели
function build(inner, s, fit) {
  {
      bakeSkins(inner)
      const root = new T.Group()
      root.add(inner)
      if (s.quat) inner.quaternion.fromArray(s.quat)
      else inner.rotation.set(...s.rot)
      root.updateMatrixWorld(true)
      let b = new T.Box3().setFromObject(root)
      const k = fit ? fit.k : s.len / b.getSize(new T.Vector3()).x
      root.scale.setScalar(k)
      root.updateMatrixWorld(true)
      b = new T.Box3().setFromObject(root)
      const c = fit ? fit.c : b.getCenter(new T.Vector3())
      root.position.sub(c)
      // лишние детали (патрон рядом с пистолетом и т.п.)
      const drop = []
      inner.traverse((o) => o.isMesh && /cartridge|bullet/i.test(o.material?.name || "") && drop.push(o))
      drop.forEach((o) => o.parent.remove(o))
      const wrap = new T.Group()
      wrap.add(root)
      wrap.updateMatrixWorld(true)
      const inv = new T.Matrix4().copy(wrap.matrixWorld).invert()
      wrap.traverse((o) => {
        if (o.isMesh) {
          o.userData.keep = true // геометрия общая — не удалять
          o.userData.local = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld).toArray() // меш → метры оружия
          o.castShadow = true
        }
      })
      return { wrap, k, c }
  }
}

const SKIN_GLSL = `
uniform mat4 uLocal;uniform float uSkin;varying vec3 vWP;
`
const SKIN_FRAG = `
float h3s(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3s(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(h3s(i),h3s(i+vec3(1,0,0)),f.x),mix(h3s(i+vec3(0,1,0)),h3s(i+vec3(1,1,0)),f.x),f.y),
mix(mix(h3s(i+vec3(0,0,1)),h3s(i+vec3(1,0,1)),f.x),mix(h3s(i+vec3(0,1,1)),h3s(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbs(vec3 p){return n3s(p)*.55+n3s(p*2.1)*.3+n3s(p*4.3)*.15;}
float ridge(vec3 p,float w){float n=fbs(p);return 1.-smoothstep(0.,w,abs(n-.5));}
`

function skinMaterial(m, skin, local, tint) {
  const mat = m.clone()
  mat.envMapIntensity = 1.2
  if (tint) mat.color = new T.Color(tint)
  if (!skin || /lens|glass/i.test(m.name)) return mat
  // краска скина полуматовая: без глянца она не «светится» отражением неба
  mat.envMapIntensity = 0.7
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uLocal = { value: local }
    sh.uniforms.uSkin = { value: skin }
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\n" + SKIN_GLSL)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWP=(uLocal*vec4(position,1.)).xyz;")
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n" + SKIN_GLSL + SKIN_FRAG)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec3 P=vWP*1.;float lum=dot(diffuseColor.rgb,vec3(.3,.59,.11));
// краска поверх настоящей текстуры: детали и потёртости сохраняются; ярче задуманного цвет не становится
float det=min(1.,.45+lum*1.1);
vec3 skinEm=vec3(0.);
if(uSkin<1.5){ // Neon Storm — фиолетово-бирюзовая гидропечать
  vec3 c=mix(vec3(.34,.07,.6),vec3(.04,.55,.72),smoothstep(.35,.7,fbs(P*4.)));
  c=mix(c,vec3(.08,.03,.14),smoothstep(.55,.75,fbs(P*9.+4.)));
  diffuseColor.rgb=c*det;
  skinEm=mix(vec3(.6,.15,1.),vec3(.1,.8,1.),fbs(P*3.))*ridge(P*5.,.012)*.22;
}else if(uSkin<2.5){ // Red Dragon — красная чешуя
  float sc=fbs(P*11.);diffuseColor.rgb=mix(vec3(.08,.02,.02),vec3(.62,.07,.05),smoothstep(.42,.62,sc))*det;
  skinEm=vec3(1.,.25,.05)*ridge(P*5.,.012)*.12;
}else if(uSkin<3.5){ // Arctic — зимний камуфляж
  float a=fbs(P*8.),b=fbs(P*15.+7.);vec3 c=mix(vec3(.85,.9,.97),vec3(.45,.56,.7),step(.55,a));c=mix(c,vec3(.2,.26,.36),step(.66,b));
  diffuseColor.rgb=c*min(1.,.4+lum*1.1);
}else if(uSkin<4.5){ // Golden Onyx — чёрный камень с золотыми прожилками
  float r=clamp(ridge(P*5.,.02)+ridge(P*9.+2.,.014)*.6,0.,1.);diffuseColor.rgb=mix(vec3(.03,.03,.035)*det,vec3(.95,.68,.24)*min(1.,.6+lum*.6),r);
  skinEm=vec3(1.,.6,.15)*r*.06;
}else{ // Toxic — чёрно-кислотные полосы
  float st=step(.55,fract((P.x*1.2+P.y)*9.))*step(.35,fbs(P*5.));diffuseColor.rgb=mix(vec3(.05,.06,.04)*det,vec3(.5,.9,.06)*det,st);
  skinEm=vec3(.5,1.,.05)*st*.08;
}`,
      )
      // своё свечение у скинов выключено: на телефоне оно выглядело как засвеченное оружие
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=skinEm*0.;")
    sh.fragmentShader = sh.fragmentShader.replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=max(roughnessFactor," + (skin === 4 ? ".45" : ".62") + ");")
    if (skin === 4) {
      sh.fragmentShader = sh.fragmentShader.replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor=max(metalnessFactor,.65);")
    }
  }
  mat.customProgramCacheKey = () => "skin" + skin
  return mat
}

// пока у нового оружия нет своей модели — берём похожую (масштаб и отделка свои)
const STAND_IN = {
  11: { base: 0, tint: 0x2b2e33, scale: 0.97 }, // M4A1
  12: { base: 0, tint: 0x1e2024, scale: 0.72 }, // MP5
  13: { base: 0, tint: 0x3a3f36, scale: 0.68 }, // P90
  14: { base: 0, tint: 0x26282c, scale: 0.55 }, // UZI
  15: { base: 1, tint: 0x4a3a2a, scale: 0.82 }, // Remington 870
  16: { base: 1, tint: 0x3d4a35, scale: 0.9 }, // Steyr Scout
  17: { base: 0, tint: 0x30332f, scale: 1.18 }, // M249
}
// i — номер оружия в арсенале, s — скин (0..5)
export function realItem(i, s, lo = false) {
  const own = FILE[i] && templates[FILE[i]],
    st = own ? null : STAND_IN[i],
    base = own ? i : st ? st.base : i >= 5 ? 4 : i,
    tpl = (lo && lowTemplates[FILE[base]]) || templates[FILE[base]],
    obj = tpl.clone(true),
    fin = own ? null : st || (i >= 5 ? PISTOL[i - 4] : null)
  obj.traverse((o) => {
    if (o.isMesh) {
      const local = new T.Matrix4().fromArray(o.userData.local)
      o.material = Array.isArray(o.material)
        ? o.material.map((m) => skinMaterial(m, fin ? 0 : s, local, fin?.tint))
        : skinMaterial(o.material, fin ? 0 : s, local, fin?.tint)
      o.castShadow = true
    }
  })
  if (fin) obj.scale.setScalar(fin.scale)
  // глушитель USP-S
  if (i === 7 && own) {
    const sil = new T.Mesh(new T.CylinderGeometry(0.0145, 0.0145, 0.135, 24), new T.MeshStandardMaterial({ color: 0x18191b, roughness: 0.55, metalness: 0.6 }))
    sil.rotation.z = Math.PI / 2
    const [sx, sy] = REAL_META[7].silencer
    sil.position.set(sx - 0.0675, sy, 0)
    obj.add(sil)
  }
  const m = { ...REAL_META[base] }
  if (fin) for (const k of ["grip", "fore", "lh", "muzzle", "mag", "eject"]) if (m[k]) m[k] = m[k].map((v) => v * fin.scale)
  obj.userData.meta = m
  obj.userData.real = true
  return obj
}
