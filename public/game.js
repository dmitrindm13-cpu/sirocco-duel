// SIROCCO — главный модуль: рендер, управление, сеть, интерфейс.
import * as T from "./three.js"
import { build } from "./city.js"
import { item, names, skins, pistols } from "./models.js"
import { Character, Viewmodel, loadSoldier, loadArms, GLOVES } from "./character.js"
import { loadWeapons } from "./weapons.js"
import { effects, viewFlash, SmokeCloud, grenadeMesh } from "./effects.js"
import { sound } from "./audio.js"
import { Post } from "./post.js"
import { ARMS, normConfig, expandMap, clear3, setWalls, slide, groundAt, ceilingAt, STEP, STATS, isKnife, speedOf, EYE, CROUCH_EYE, LEAN, eyeOf, clear as lineClear, WIN, spreadOf, bloomStep, coolBloom, ARSENAL, SHOP, GEAR, MONEY } from "./sim.js"
import { host, join, ticker } from "./net.js"

const $ = (id) => document.getElementById(id),
  dialog = document.querySelector("dialog"),
  V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const step = (text, pct) =>
  new Promise((r) => {
    $("loadText").textContent = text
    $("loadBar").style.width = pct + "%"
    setTimeout(r, 30)
  })

// ---------- настройки
if (!localStorage.fixAutoEco) {
  if (localStorage.quality === "Эконом") localStorage.quality = "Баланс"
  localStorage.fixAutoEco = "1"
}
for (const e of dialog.querySelectorAll("input,select")) {
  if (localStorage[e.id] != null) e.value = localStorage[e.id]
  e.addEventListener("input", () => {
    localStorage[e.id] = e.value
    settings()
  })
}
// прицел по умолчанию и быстрые цвета
const CROSS = { gap: 3, dyn: true },
  CROSS_DEF = { xStyle: "cross", color: "#aaff3c", xLen: 8, xThick: 2, xGap: 3, xAlpha: 100, xOutline: "1", xDyn: "1" }
for (const c of ["#aaff3c", "#00ffd5", "#ffffff", "#ff3b3b", "#ffe14d", "#ff5cf0"]) {
  const b = document.createElement("button")
  b.type = "button"
  b.style.background = c
  b.onclick = () => {
    $("color").value = c
    localStorage.color = c
    settings()
  }
  $("xSwatches").append(b)
}
$("xReset").onclick = () => {
  for (const [k, v] of Object.entries(CROSS_DEF)) {
    $(k).value = v
    localStorage[k] = v
  }
  settings()
}
const val = (id) => Number($(id).value),
  quality = () => $("quality").selectedIndex

// ---------- Telegram Mini App
const BOT = "csdoublegame"
const tgReady = (async () => {
  const inTg = /tgWebApp/.test(location.hash + location.search) || window.TelegramWebviewProxy || window.external?.notify
  if (!inTg) return null
  await new Promise((r) => {
    const sc = document.createElement("script")
    sc.src = "https://telegram.org/js/telegram-web-app.js"
    sc.onload = sc.onerror = r
    document.head.append(sc)
    setTimeout(r, 4000)
  })
  const w = window.Telegram?.WebApp
  if (!w?.initData && !w?.platform) return null
  try {
    w.ready()
    w.expand()
    w.disableVerticalSwipes?.() // свайп вниз не сворачивает и не закрывает игру
    w.enableClosingConfirmation?.() // при закрытии Telegram спросит «Точно закрыть?»
    w.setHeaderColor?.("#0b1118")
    w.setBackgroundColor?.("#0b1118")
    // полный экран; ориентацию не фиксируем — альбомный вид даёт сама игра
    if (w.isVersionAtLeast?.("8.0")) w.requestFullscreen?.()
  } catch {}
  return w
})()
const haptic = (kind) => {
  try {
    const h = window.Telegram?.WebApp?.HapticFeedback
    if (!h) return
    if (kind === "win" || kind === "lose") h.notificationOccurred(kind === "win" ? "success" : "error")
    else h.impactOccurred(kind)
  } catch {}
}

// ---------- альбомная раскладка всегда
// Если телефон держат вертикально или включена блокировка поворота —
// поворачиваем всю игру на 90° кодом. W()/H() — размеры игры, P(e) — касание в её координатах.
let ROT = false
const W = () => (ROT ? innerHeight : innerWidth),
  H = () => (ROT ? innerWidth : innerHeight),
  P = (e) => (ROT ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY })
function layout() {
  // сенсорный экран: по поддержке касаний (на iPad и в Telegram «pointer: coarse» бывает ложным)
  const coarse = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0 || "ontouchstart" in window
  ROT = coarse && innerHeight > innerWidth
  // зона обзора действует на сенсорных экранах; мышью можно крутить где угодно
  document.body.classList.toggle("coarse", coarse)
  document.body.classList.toggle("rot", ROT)
  const st = document.documentElement.style
  st.setProperty("--aw", W() + "px")
  st.setProperty("--ah", H() + "px")
  st.setProperty("--vw", W() / 100 + "px")
  st.setProperty("--vh", H() / 100 + "px")
  document.body.classList.toggle("short", H() <= 420)
  // планшет (iPad 4:3 и похожие): экран «кваднее» телефона — меню шире, настройки матча в две строки
  document.body.classList.toggle("tab", W() / H() < 1.6)
}
layout()
// iPad и другие «квадратные» экраны (4:3): держим горизонтальный обзор как на 16:9.
// Иначе по бокам видно меньше, чем на телефоне, а руки с оружием занимают пол-экрана.
const fovK = () => Math.min(1.5, Math.max(1, 16 / 9 / (W() / H())))
const widen = (f) => Math.min(Math.max(f, 100), (Math.atan(Math.tan((f * Math.PI) / 360) * fovK()) * 360) / Math.PI)
// центр элемента в координатах игры
function centerOf(el) {
  const r = el.getBoundingClientRect(),
    sx = r.left + r.width / 2,
    sy = r.top + r.height / 2
  return ROT ? { x: sy, y: innerWidth - sx, size: r.height } : { x: sx, y: sy, size: r.width }
}

// ---------- рендер
const renderer = new T.WebGLRenderer({
  canvas: $("world"),
  antialias: false,
  powerPreference: "high-performance",
  stencil: false,
})
renderer.autoClear = false
renderer.toneMapping = T.ACESFilmicToneMapping
renderer.toneMappingExposure = 0.72
renderer.shadowMap.type = T.PCFSoftShadowMap
renderer.shadowMap.autoUpdate = false
const post = new Post(renderer)
const world = new T.Scene(),
  overlay = new T.Scene(),
  cam = new T.PerspectiveCamera(72, 1, 0.05, 500),
  handCam = new T.PerspectiveCamera(54, 1, 0.01, 10)
cam.rotation.order = "YXZ"

await step("Строим старый порт…", 8)
const walls = await (await fetch("map.json")).json()
const [city] = await Promise.all([
  build(world, walls, renderer, { quality: quality(), progress: (p) => ($("loadBar").style.width = 8 + p * 0.8 + "%") }),
  loadSoldier(),
  loadArms(),
  loadWeapons().catch((e) => console.warn("weapons", e)),
])
// стены карты + коллизии деталей улицы (бочки, лавки и т.п.)
const solids = [...expandMap(walls), ...city.props]
setWalls(solids)
overlay.environment = city.env
await step("Оружие и бойцы…", 90)
// свет для рук и оружия
{
  const key = new T.DirectionalLight(0xfff0dc, 1.9)
  key.position.set(-0.6, 1, 0.5)
  const rim = new T.DirectionalLight(0x9fd0ff, 0.8)
  rim.position.set(1, 0.4, -1)
  overlay.add(key, rim, new T.HemisphereLight(0xfff4e8, 0x6a5a48, 0.35))
}
const vm = new Viewmodel(),
  vflash = viewFlash(),
  hero = new T.Group()
overlay.add(vm.group, hero)
vm.attachFlash(vflash)
vm.onCue = (n) => sound.knifeTrick?.(n)
const fx = effects(world, overlay)
const flashLight = new T.PointLight(0xffa850, 0, 9, 1.8)
world.add(flashLight)

let skin = Number(localStorage.skin ?? 1),
  selected = Number(localStorage.pistol || 0),
  choice = 0,
  side = Number(localStorage.side || 0),
  gun = 0,
  net = null,
  state = null,
  round = -1,
  code = "",
  myId = 0,
  specId = -1,
  deadT = 0
const me = { x: 0, z: 19, y: 0, vy: 0, vx: 0, vz: 0, crouch: false, eye: EYE, air: false, lean: 0 },
  look = { yaw: 0, pitch: 0, dyaw: 0, dpitch: 0 },
  // другие бойцы: id → { ch: Character, side, snaps, clockOff, tag, step }
  others = new Map()
// плавающее разрешение: только если устройство не успевает рисовать.
// Ограничение экрана (30 кадров в энергосбережении или во встроенном браузере) — не перегрузка:
// тогда кадры ровные и не медленнее самого быстрого кадра, разрешение не трогаем.
let BASE_PR = 1
// lite: 0 — всё включено, 1 — без сглаживания, 2 — ещё и без свечения (для старых планшетов)
const DYN = { k: 1, n: 0, sum: 0, min: 1e9, slow: 0, lite: 0, calm: 0 }
// сколько миллисекунд процессора уходит на кадр: логика и команды отрисовки
const PERF = { logic: 0, draw: 0 }
function dynRes(ms, fps) {
  DYN.sum += ms
  DYN.n++
  DYN.min = Math.min(DYN.min, ms)
  if (DYN.n < 60) return
  const avg = DYN.sum / DYN.n,
    target = 1000 / fps,
    cap = Math.max(target, DYN.min * 0.98),
    // режим энергосбережения iPhone держит ровно 30 кадров — это не тормоза
    lowPower = Math.abs(DYN.min - 1000 / 30) < 1.5 && avg < 35,
    // кадры скачут — или даже самые быстрые заметно медленнее нужной частоты (слабый планшет)
    over = avg > cap * 1.28 || (DYN.min > target * 1.3 && !lowPower)
  DYN.n = DYN.sum = 0
  DYN.min = 1e9
  let k = DYN.k
  // разрешение уже минимальное, а кадры всё равно медленные — выключаем самое дорогое
  if (over && k <= 0.65 && DYN.lite < 2) {
    DYN.lite++
    DYN.calm = 0
    post.setSamples(0)
    post.skipBloom = DYN.lite >= 2
    return
  }
  // вниз — сразу, вверх — только после ~3 секунд ровных кадров (без «качелей» резкости)
  DYN.fast = !over && avg < cap * 1.1 ? (DYN.fast || 0) + 1 : 0
  if (over) k = Math.max(0.65, k - 0.1)
  else if (DYN.fast >= 3) {
    k = Math.min(1, k + 0.05)
    DYN.fast = 0
  }
  // долго всё летает на полном разрешении — возвращаем эффекты по одному
  DYN.calm = k >= 1 && avg < cap * 1.05 ? DYN.calm + 1 : 0
  if (DYN.lite && DYN.calm >= 10) {
    DYN.lite--
    DYN.calm = 0
    post.skipBloom = DYN.lite >= 2
    if (!DYN.lite) post.setSamples(Math.min([0, 2, 4][Q], document.body.classList.contains("coarse") ? 2 : 4))
  }
  if (Math.abs(k - DYN.k) > 0.001) {
    DYN.k = k
    renderer.setPixelRatio(Math.max(0.6, BASE_PR * k))
    renderer.setSize(W(), H(), false)
    post.setSize(renderer.domElement.width, renderer.domElement.height)
  }
}
let Q = 1,
  FPS = 60,
  FOV = 72,
  frameNo = 0,
  lastGap = -1,
  lastAimOff = 0,
  lastFog = -1,
  lastBlind = -1
let cfg = normConfig()
// отдача: пули уходят вверх и в стороны по рисунку ствола, после очереди возвращаются.
// Экран при этом почти стоит на месте (VIEW_KICK — доля отдачи, видимая камере).
const recoil = { p: 0, y: 0, n: 0, last: 0, bloom: 0, rezoom: 0 },
  VIEW_KICK = 0.5,
  RECOIL_SCALE = 0.7,
  // резкий толчок камеры на каждый выстрел (радианы), потом она сама возвращается
  PUNCH = { rifle: 0.016, heavy: 0.02, smg: 0.011, pistol: 0.022, sniper: 0.055, shotgun: 0.06 },
  punch = { p: 0, y: 0 }
function kickView(w) {
  if (isKnife(w)) return
  const now = performance.now()
  if (now - recoil.last > 350) recoil.n = 0
  recoil.bloom = coolBloom(recoil.bloom, (now - recoil.last) / 1000) + bloomStep(w)
  recoil.n++
  recoil.last = now
  const n = recoil.n
  let v, h
  if (w === 0) {
    // AK: первый выстрел почти без увода, дальше подъём, потом качает влево-вправо
    v = n === 1 ? 0.007 : n < 10 ? 0.0165 : 0.0045
    h = n < 6 ? (Math.random() - 0.5) * 0.004 : 0.012 * Math.sin(n * 0.55) + (Math.random() - 0.5) * 0.005
  } else if (SNIPER(w)) {
    v = 0.08
    h = (Math.random() - 0.5) * 0.02
    // AWP: после выстрела прицел слетает, после перезарядки затвора — снова в оптику
    if (zoom) {
      zoom = false
      recoil.rezoom = now + ARSENAL[w].rate * 745
    }
    if (w === 16) v = 0.06
  } else if (w === 11 || w === 17) {
    // M4 — мягче AK; M249 — тяжёлый, ведёт вверх дольше и сильнее качает
    const lmg = w === 17
    v = n === 1 ? 0.006 : n < (lmg ? 12 : 10) ? (lmg ? 0.015 : 0.0135) : lmg ? 0.006 : 0.004
    h = n < 5 ? (Math.random() - 0.5) * 0.004 : (lmg ? 0.015 : 0.009) * Math.sin(n * 0.5) + (Math.random() - 0.5) * 0.005
  } else if (ARSENAL[w]?.kind === "smg") {
    // ПП: отдача слабая, но очередь «дрожит» (UZI — сильнее всех)
    const j = w === 14 ? 1.35 : w === 13 ? 0.85 : 1
    v = (n === 1 ? 0.005 : n < 8 ? 0.0085 : 0.003) * j
    h = (0.006 * Math.sin(n * 0.8) + (Math.random() - 0.5) * 0.007) * j
  } else if (w === 15) {
    // помповое ружьё: сильный толчок вверх
    v = 0.075
    h = (Math.random() - 0.5) * 0.02
  } else if (w === 10) {
    v = n === 1 ? 0.008 : 0.0115
    h = (Math.random() - 0.5) * 0.009
  } else {
    v = { 4: 0.055, 5: 0.022, 6: 0.042, 7: 0.014, 8: 0.02, 9: 0.065 }[w] || 0.03
    h = (Math.random() - 0.5) * v * 0.4
  }
  const k = RECOIL_SCALE * (zoom ? 0.8 : 1) * (me.crouch ? 0.85 : 1)
  recoil.p = Math.min(0.34, recoil.p + v * k)
  recoil.y += h * k
}
const TEAM_NAME = ["ПРИЛИВ", "ИСКРА"],
  TEAM_COLOR = ["#8fe6ff", "#ffb48a"],
  GUN_NAME = ARSENAL.map((w) => w.name)
const SNIPER = (w) => ARSENAL[w]?.kind === "sniper"
const enemyOf = (p) => p && p.id !== myId && (cfg.mode === "dm" || p.side !== side)
function viableNow(s) {
  const ps = s.players.filter(Boolean)
  return cfg.mode === "dm" ? ps.length >= 2 : ps.some((p) => p.side === 0) && ps.some((p) => p.side === 1)
}
function readConfig() {
  return normConfig({ mode: $("cfgMode").value, arms: $("cfgArms").value, win: +$("cfgWin").value, nades: $("cfgNades").checked, bots: +$("cfgBots").value })
}
// панель оружия: основное, пистолет, нож, дымовая, слеповая — что есть у игрока
function applyArms() {
  updateSlots(state?.players[myId])
}
function updateSlots(mine) {
  const b = [...$("inventory").children]
  if (!mine || b.length < 5) return
  const label = (el, t) => el.firstChild?.nodeType === 3 ? (el.firstChild.textContent = t) : (el.textContent = t)
  label(b[0], mine.primary >= 0 ? ARSENAL[mine.primary].name : "")
  b[0].hidden = !(mine.primary >= 0)
  label(b[1], mine.secondary >= 0 ? ARSENAL[mine.secondary].name : "")
  b[1].hidden = !(mine.secondary >= 0)
  label(b[2], ARSENAL[mine.knife ?? 2].name)
  b[3].hidden = !cfg.nades || !(mine.nades?.[0] > 0)
  b[4].hidden = !cfg.nades || !(mine.nades?.[1] > 0)
  markSlot()
}
const nadeN = [0, 0],
  smokeClouds = new Map(),
  nadeMeshes = new Map()
let lastEv = -1,
  blindT = 0,
  blindDur = 0,
  blindAmt = 0
let mx = 0,
  mz = 0,
  fire = false,
  pulse = 0,
  zoom = false,
  reloadSeq = 0,
  keys = {},
  shake = 0,
  camKick = 0,
  hurt = 0,
  heal = 0,
  lastStep = 0,
  lastRemoteStep = 0,
  reloadStart = 0,
  specNext = false,
  moving = false,
  inGame = false,
  updateReady = false, // новая версия скачана, применим после выхода из матча
  bannerTimer = 0,
  toastTimer = 0
$("name").value = localStorage.name || ""
for (const id of ["cfgMode", "cfgArms", "cfgWin", "cfgBots"]) {
  if (localStorage[id]) $(id).value = localStorage[id]
  $(id).addEventListener("change", () => (localStorage[id] = $(id).value))
}
if (localStorage.cfgNades) $("cfgNades").checked = localStorage.cfgNades === "1"
$("cfgNades").addEventListener("change", () => (localStorage.cfgNades = $("cfgNades").checked ? "1" : "0"))

function settings() {
  const q = quality()
  layout()
  const touch = document.body.classList.contains("coarse")
  // разрешение: на экранах Retina не рисуем в полные 2×, это тяжело для видеокарты.
  // На телефонах и планшетах ещё и бюджет пикселей: у iPad экран вдвое больше, чем у iPhone,
  // а видеокарта часто слабее — рисуем примерно столько же пикселей, сколько на телефоне
  BASE_PR = Math.min(devicePixelRatio, [0.75, 1.1, 1.6][q], touch ? Math.sqrt(([0.3, 0.62, 1.15][q] * 1e6) / (W() * H())) : 9)
  renderer.setPixelRatio(Math.max(0.6, BASE_PR * DYN.k))
  // сглаживание: на телефоне не больше 2× (4× на мобильной видеокарте почти не видно, а греет);
  // слабое устройство не тянет даже на минимальном разрешении — сглаживание выключается само
  post.setSamples(DYN.lite > 0 ? 0 : Math.min([0, 2, 4][q], touch ? 2 : 4))
  Q = q
  FPS = val("fps")
  FOV = val("fov")
  renderer.setSize(W(), H(), false)
  const enabled = q !== 0
  if (renderer.shadowMap.enabled !== enabled) {
    renderer.shadowMap.enabled = enabled
    world.traverse((o) => o.material && (o.material.needsUpdate = true))
  }
  renderer.shadowMap.autoUpdate = false // тени города статичны; на «Высокой» обновляем 20 раз в секунду
  renderer.shadowMap.needsUpdate = true
  city.sun.shadow.mapSize.set(q === 2 ? 2048 : 1536, q === 2 ? 2048 : 1536)
  if (city.sun.shadow.map) {
    city.sun.shadow.map.dispose()
    city.sun.shadow.map = null
  }
  const w = renderer.domElement.width,
    h = renderer.domElement.height
  post.setSize(w, h)
  handCam.aspect = cam.aspect = W() / H()
  handCam.fov = widen(54)
  handCam.updateProjectionMatrix()
  vm.tall = fovK()
  document.body.style.setProperty("--s", val("size") / 100)
  // прицел: цвет, форма, размеры
  const bs = document.body.style
  bs.setProperty("--cross", $("color").value)
  bs.setProperty("--cl", val("xLen") + "px")
  bs.setProperty("--ct", val("xThick") + "px")
  bs.setProperty("--co", val("xAlpha") / 100)
  CROSS.gap = val("xGap")
  CROSS.dyn = $("xDyn").value === "1"
  for (const el of [$("aim"), document.querySelector(".aimbox")]) {
    el.classList.remove("x-cross", "x-crossdot", "x-dot", "x-circle", "x-t")
    el.classList.add("x-" + $("xStyle").value)
    el.classList.toggle("outline", $("xOutline").value === "1")
  }
  document.querySelector(".aimbox").style.setProperty("--gap", CROSS.gap + 2 + "px")
  lastGap = -1
  sound.setVolume(val("vol") / 100)
  $("fpsMeter").hidden = $("showfps").selectedIndex === 0
}
window.addEventListener("resize", () => setTimeout(settings, 50))
window.addEventListener("orientationchange", () => setTimeout(settings, 250))
settings()

document.querySelectorAll(".gear").forEach(
  (e) =>
    (e.onclick = () => {
      resetInput()
      if (document.pointerLockElement) document.exitPointerLock()
      // хост может включить или выключить ботов прямо в комнате
      $("roomBotsRow").hidden = !(inGame && net?.isHost)
      if (net?.isHost) $("roomBots").value = String(net.bots || 0)
      dialog.showModal()
    }),
)
$("roomBots").addEventListener("change", () => {
  const v = +$("roomBots").value
  net?.setBots?.(v)
  $("cfgBots").value = String(v)
  localStorage.cfgBots = String(v)
})
$("done").onclick = () => dialog.close()
// версия игры и принудительное обновление (сброс офлайн-кэша)
$("appVer").textContent = document.querySelector("meta[name=app-version]")?.content || "локальная"
$("update").onclick = async () => {
  $("update").textContent = "Обновляем…"
  try {
    for (const r of (await navigator.serviceWorker?.getRegistrations?.()) || []) await r.unregister()
    for (const k of (await caches?.keys?.()) || []) await caches.delete(k)
  } catch {}
  location.replace(location.pathname + "?r=" + Date.now() + location.hash)
}

// ---------- раскладка кнопок: перетаскивание и размер
const HUD = ["joy", "shoot", "zoom", "refill", "jump", "crouch", "leanL", "leanR", "inventory"]
function applyLayout() {
  const L = JSON.parse(localStorage.hudLayout || "{}")
  for (const id of HUD) {
    const el = $(id),
      c = L[id]
    el.classList.add("editable")
    if (!c) {
      el.style.left = el.style.top = el.style.right = el.style.bottom = el.style.transform = ""
      continue
    }
    el.style.left = c.x + "%"
    el.style.top = c.y + "%"
    el.style.right = el.style.bottom = "auto"
    el.style.transform = "translate(-50%,-50%) scale(" + c.s + ")"
  }
}
applyLayout()
// зона обзора: где палец поворачивает камеру (в процентах экрана)
const ZONE_DEF = { x0: 42, x1: 100, y0: 0, y1: 100 }
function lookZone() {
  try {
    return { ...ZONE_DEF, ...JSON.parse(localStorage.lookZone || "{}") }
  } catch {
    return { ...ZONE_DEF }
  }
}
function applyZone() {
  const z = lookZone(),
    st = document.body.style
  for (const k of ["x0", "x1", "y0", "y1"]) st.setProperty("--lz-" + k, z[k] + "%")
}
applyZone()
let hudSel = null,
  hudWasHidden = false
function hudCenter(el) {
  const c = centerOf(el)
  return { x: (c.x / W()) * 100, y: (c.y / H()) * 100 }
}
$("editHud").onclick = () => {
  dialog.close()
  hudWasHidden = $("game").hidden
  $("game").hidden = false
  document.body.classList.add("hud-editing")
  $("hudEdit").hidden = false
  hudSel = null
}
function hudSave(id, patch) {
  const L = JSON.parse(localStorage.hudLayout || "{}"),
    el = $(id)
  if (!L[id]) L[id] = { ...hudCenter(el), s: 1 }
  Object.assign(L[id], patch)
  localStorage.hudLayout = JSON.stringify(L)
  applyLayout()
}
{
  let drag = null
  let edge = null
  $("hudEdit").addEventListener("pointerdown", (e) => {
    if (e.target.closest(".bar")) return
    // тянем край зоны обзора
    if (e.target.dataset?.edge) {
      edge = e.target.dataset.edge
      $("hudEdit").setPointerCapture(e.pointerId)
      $("hudSel").textContent = "Зона обзора: тяни край"
      return
    }
    const hit = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.closest?.(".editable"))
    const el = hit?.closest(".editable")
    document.querySelectorAll(".editable.sel").forEach((x) => x.classList.remove("sel"))
    if (!el) {
      hudSel = null
      $("hudSel").textContent = "Нажми на кнопку и перетащи"
      return
    }
    hudSel = el.id
    el.classList.add("sel")
    const L = JSON.parse(localStorage.hudLayout || "{}")
    $("hudSize").value = Math.round((L[el.id]?.s || 1) * 100)
    $("hudSel").textContent = "Выбрано: " + (el.getAttribute("aria-label") || ({ joy: "Джойстик", inventory: "Оружие" })[el.id] || el.id)
    const c = hudCenter(el)
    const pp = P(e)
    drag = { id: el.id, dx: c.x - (pp.x / W()) * 100, dy: c.y - (pp.y / H()) * 100 }
    $("hudEdit").setPointerCapture(e.pointerId)
  })
  $("hudEdit").addEventListener("pointermove", (e) => {
    if (edge) {
      const pp = P(e),
        z = lookZone(),
        v = edge[0] === "x" ? (pp.x / W()) * 100 : (pp.y / H()) * 100
      if (edge === "x0") z.x0 = Math.max(0, Math.min(z.x1 - 20, v))
      if (edge === "x1") z.x1 = Math.min(100, Math.max(z.x0 + 20, v))
      if (edge === "y0") z.y0 = Math.max(0, Math.min(z.y1 - 20, v))
      if (edge === "y1") z.y1 = Math.min(100, Math.max(z.y0 + 20, v))
      for (const k in z) z[k] = Math.round(z[k])
      localStorage.lookZone = JSON.stringify(z)
      applyZone()
      return
    }
    if (!drag) return
    const pp = P(e),
      x = Math.max(3, Math.min(97, (pp.x / W()) * 100 + drag.dx)),
      y = Math.max(5, Math.min(95, (pp.y / H()) * 100 + drag.dy))
    hudSave(drag.id, { x, y })
    $(drag.id).classList.add("sel")
  })
  $("hudEdit").addEventListener("pointerup", () => (drag = edge = null))
  const resize = () => {
    if (!hudSel) {
      $("hudSel").textContent = "Сначала нажми на кнопку, потом меняй размер"
      return
    }
    hudSave(hudSel, { s: $("hudSize").value / 100 })
    $(hudSel).classList.add("sel")
  }
  $("hudSize").addEventListener("input", resize)
  $("hudSize").addEventListener("change", resize)
  $("hudReset").onclick = () => {
    localStorage.removeItem("hudLayout")
    localStorage.removeItem("lookZone")
    applyLayout()
    applyZone()
    document.querySelectorAll(".editable.sel").forEach((x) => x.classList.remove("sel"))
    hudSel = null
    $("hudSel").textContent = "Кнопки на местах по умолчанию"
  }
  $("hudDone").onclick = () => {
    $("hudEdit").hidden = true
    document.body.classList.remove("hud-editing")
    document.querySelectorAll(".editable.sel").forEach((x) => x.classList.remove("sel"))
    if (hudWasHidden && !inGame) $("game").hidden = true
  }
}

// ---------- меню: выбор оружия и скина
function buttons(id, labels, fn) {
  labels.forEach((v, i) => {
    const b = document.createElement("button")
    b.textContent = v
    // в бою — сразу по касанию: «клик» браузер не засчитывает, если на экране лежат другие пальцы
    if (id === "inventory") press(b, () => fn(i))
    else b.onclick = () => fn(i)
    $(id).append(b)
  })
}
// кнопка, которая срабатывает сразу при касании и не мешает другим пальцам
function press(el, fn) {
  el.addEventListener("pointerdown", (e) => {
    if (document.body.classList.contains("hud-editing")) return
    e.preventDefault()
    e.stopPropagation()
    fn(e)
  })
  el.addEventListener("click", (e) => e.preventDefault())
}
const active = (id, n) => [...$(id).children].forEach((b, i) => b.classList.toggle("active", i === n))
function clearGroup(group) {
  group.traverse((o) => {
    if (o.isMesh) {
      if (!o.userData.keep) o.geometry.dispose()
      o.material.dispose?.()
    }
  })
  group.clear()
}
function showcase() {
  clearGroup(hero)
  hero.add(item(choice === 4 ? 4 + selected : choice, skin))
  $("pistol").value = pistols[selected]
  $("inventory").children[4].textContent = pistols[selected]
  $("title").innerHTML =
    choice === 4 && selected ? pistols[selected] : names[choice] + " <span>" + skins[skin] + "</span>"
  active("picks", choice)
  active("swatches", skin)
}
buttons("picks", names.slice(0, 4), (i) => {
  choice = i
  if (i === 2 || i === 3) localStorage.knife = i // нож, с которым выходишь в бой
  showcase()
})
buttons(
  "swatches",
  skins.map(() => ""),
  (i) => {
    skin = i
    localStorage.skin = i
    showcase()
    if (inGame) equip(gun, true)
  },
)
;[...$("swatches").children].forEach((b, i) => {
  b.setAttribute("aria-label", skins[i])
  b.style.background = [
    "linear-gradient(125deg,#989a98,#482719)",
    "linear-gradient(140deg,#240c43,#bf31ff 43%,#22daff 53%,#172742)",
    "linear-gradient(130deg,#470716,#fb4322,#ffb528)",
    "linear-gradient(140deg,#f2fcff,#6687af)",
    "linear-gradient(120deg,#15181c,#ffbd3d,#18171a)",
    "linear-gradient(135deg,#2d3913,#c6ff00)",
  ][i]
})
// перчатки: свои расцветки
GLOVES.forEach(([name, c], i) => {
  const b = document.createElement("button")
  b.type = "button"
  b.setAttribute("aria-label", name)
  b.style.background = c == null ? "linear-gradient(135deg,#1b1c1e,#3a3b3d 60%,#c79a73)" : "linear-gradient(135deg,#" + c.toString(16).padStart(6, "0") + ",#1b1c1e 75%,#c79a73)"
  b.onclick = () => {
    localStorage.gloves = i
    pickGloves()
  }
  $("gloves").append(b)
})
function pickGloves() {
  const i = Number(localStorage.gloves || 0)
  active("gloves", i)
  $("glovesTitle").querySelector("span").textContent = GLOVES[i]?.[0] || ""
  vm.fp?.setGloves?.(i)
}
pickGloves()
pistols.forEach((v) => $("pistol").add(new Option(v, v)))
$("pistol").onchange = () => {
  selected = $("pistol").selectedIndex
  localStorage.pistol = selected
  choice = 4
  showcase()
}
$("picks").append($("pistol"))
buttons("inventory", ["", "", "Нож", "Дым", "Слеп"], (n) => equipSlot(n))
;[...$("inventory").children].slice(3).forEach((b) => {
  b.classList.add("nade")
  b.append(document.createElement("i"))
})
showcase()

function team(i) {
  side = i
  localStorage.side = i
  $("tide").classList.toggle("active", !i)
  $("ember").classList.toggle("active", !!i)
}
team(side)
$("tide").onclick = () => team(0)
$("ember").onclick = () => team(1)
$("name").oninput = () => (localStorage.name = $("name").value.trim())

// ---------- оружие в руках
let nadeSel = -1,
  throwT = -1,
  prevGun = 0
// граната в руку: 0 — дымовая, 1 — слеповая
function selectNade(t) {
  const mine = state?.players[myId]
  if (!mine || !(mine.nades?.[t] > 0) || throwT >= 0) return
  nadeSel = t
  zoom = false
  $("zoom").classList.remove("on")
  markSlot()
  vm.setWeapon("g" + t, skin, side)
  sound.pin()
  $("gunName").textContent = t ? "Слеповая" : "Дымовая"
  $("ammoNum").textContent = mine.nades[t]
  $("ammoMax").textContent = ""
}
const bestGun = (m) => (m.primary >= 0 ? m.primary : m.secondary >= 0 ? m.secondary : m.knife ?? 2)
const owns = (m, i) => !!m && (isKnife(i) || i === m.primary || i === m.secondary)
function markSlot() {
  const m = state?.players[myId]
  active("inventory", nadeSel >= 0 ? 3 + nadeSel : !m ? -1 : gun === m.primary ? 0 : gun === m.secondary ? 1 : isKnife(gun) ? 2 : -1)
}
// слот панели: 0 основное, 1 пистолет, 2 нож, 3 дымовая, 4 слеповая
function equipSlot(n) {
  const m = state?.players[myId]
  if (!m) return
  if (n >= 3) return selectNade(n - 3)
  const id = n === 0 ? m.primary : n === 1 ? m.secondary : m.knife ?? 2
  if (id == null || id < 0) return
  equip(id)
}
function equip(i, force = false) {
  if (throwT >= 0) return
  // то же оружие ещё раз — осмотр (трюки ножом, показать скин)
  if (i === gun && !force && nadeSel < 0) {
    vm.inspect()
    return
  }
  nadeSel = -1
  gun = i
  zoom = false
  $("zoom").classList.remove("on")
  markSlot()
  vm.setWeapon(i, skin, side)
  if (!force) sound.draw(isKnife(i), i)
  $("gunName").textContent = ARSENAL[i]?.name || ""
  $("aim").classList.toggle("knife", isKnife(i))
}

// ---------- закупка
let buyN = 0,
  buyQ = [],
  buyCur = null
function floatMoney(sum) {
  const el = document.createElement("div")
  el.className = "dmg"
  el.style.color = "#8dff8a"
  el.style.left = "calc(var(--safe-l) + 60px)"
  el.textContent = "+$" + sum
  el.style.position = "absolute"
  el.style.bottom = "calc(var(--vh, 1vh) * 13 + 60px)"
  el.style.transition = "transform 1.2s, opacity 1.2s"
  $("game").append(el)
  requestAnimationFrame(() => {
    el.style.transform = "translateY(-40px)"
    el.style.opacity = 0
  })
  setTimeout(() => el.remove(), 1300)
}
function buildShop() {
  const box = $("shopCats")
  box.innerHTML = ""
  for (const [title, list] of SHOP) {
    const sec = document.createElement("section"),
      h = document.createElement("h4")
    h.textContent = title
    sec.append(h)
    for (const id of list) {
      const it = ARSENAL[id] || GEAR.find((g) => g.id === id),
        b = document.createElement("button")
      b.type = "button"
      b.dataset.id = id
      b.innerHTML = "<span></span><small></small>"
      b.firstChild.textContent = it.name
      // покупка — по короткому касанию без сдвига (сдвиг — это листание)
      b.buy = () => {
        if (b.classList.contains("no")) return
        buyQ.push(id)
        sound.hitmark?.(false)
        haptic("light")
      }
      b.addEventListener("click", (e) => e.preventDefault())
      sec.append(b)
    }
    box.append(sec)
  }
}
buildShop()
// листаем закупку пальцем сами: в любом повороте экрана и даже если палец лёг на кнопку
{
  const box = $("shopCats")
  let drag = null
  box.addEventListener("pointerdown", (e) => {
    if (drag) return
    const p = P(e)
    drag = { id: e.pointerId, x: p.x, y: p.y, top: box.scrollTop, left: box.scrollLeft, moved: false, btn: e.target.closest("button") }
    e.stopPropagation()
  })
  box.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const p = P(e),
      dx = p.x - drag.x,
      dy = p.y - drag.y
    if (!drag.moved && Math.hypot(dx, dy) > 9) drag.moved = true
    if (drag.moved) {
      box.scrollTop = drag.top - dy
      box.scrollLeft = drag.left - dx
    }
  })
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const d = drag
    drag = null
    if (e.type === "pointerup" && !d.moved && d.btn) d.btn.buy?.()
  }
  box.addEventListener("pointerup", end)
  box.addEventListener("pointercancel", end)
}
function canBuy() {
  return !!state && (state.buy === -1 || state.buy > 0) && (state.players[myId]?.hp || 0) > 0
}
function toggleShop(force) {
  const open = force ?? $("shop").hidden
  if (open && !canBuy()) return
  $("shop").hidden = !open
  if (open) {
    resetInput()
    refreshShop()
  }
}
// по касанию: на iPhone «клик» в бою не доходит
press($("shopBtn"), () => toggleShop())
press($("shopClose"), () => toggleShop(false))
// цены, деньги, что уже есть, что запрещено режимом
function refreshShop() {
  const m = state?.players[myId]
  if (!m) return
  const free = state.buy === -1,
    allow = ARMS[cfg.arms] || ARMS.all
  $("shopMoney").textContent = free ? "бесплатно" : "$ " + m.money
  $("shopLeft").textContent = free ? "в этом режиме всё бесплатно" : state.buy > 0 ? "осталось " + Math.ceil(state.buy) + " с" : "закупка закрыта"
  for (const b of $("shopCats").querySelectorAll("button")) {
    const id = +b.dataset.id,
      w = ARSENAL[id],
      g = GEAR.find((x) => x.id === id),
      own = w ? m.primary === id || m.secondary === id : (id === 100 && m.armor >= 1) || (id === 101 && m.armor === 2) || (id === 102 && m.nades?.[0] > 0) || (id === 103 && m.nades?.[1] > 0)
    let price = w ? w.price : g.price
    if (id === 101 && m.armor === 1) price = 350
    const banned = (w && !allow.includes(id)) || (!w && id >= 102 && !cfg.nades),
      poor = !free && m.money < price
    b.querySelector("small").textContent = banned ? "запрещено режимом" : own ? "есть" : free ? "$0" : "$" + price
    b.classList.toggle("own", own)
    b.classList.toggle("no", banned || own || poor)
  }
}

// ---------- сеть
function myName() {
  return $("name").value.trim() || (side ? "Искра" : "Прилив")
}
function connect(room) {
  if (net) return
  sound.unlock()
  $("error").className = ""
  $("error").textContent = room ? "Подключаемся к комнате " + room + "…" : "Создаём комнату…"
  if (!window.Peer) {
    $("error").textContent = "Сетевой модуль не загрузился. Проверь интернет."
    return
  }
  const opts = {
    side,
    skin,
    knife: Number(localStorage.knife || 2),
    name: myName(),
    code: room,
    config: readConfig(),
    onState,
    onEvent,
  }
  net = room ? join(opts) : host(opts)
}
function onEvent(e) {
  if (e.type === "open") {
    code = e.code
    side = e.side
    myId = e.id ?? 0
    enterGame()
  } else if (e.type === "guest") {
    if (e.rejoin) toast((e.name || "Игрок") + " вернулся")
  } else if (e.type === "lost") {
    // у хоста отвалился гость — ждём его; у гостя пропал хост — значок связи
    if (!net?.isHost) $("net").hidden = false
  } else if (e.type === "back") {
    $("net").hidden = true
    if (e.id !== undefined) myId = e.id
  } else if (e.type === "left") {
    // сообщение покажет общий список игроков
  } else if (e.type === "status") {
    $("error").textContent = e.text
  } else if (e.type === "error") {
    exit(e.error)
  }
}
function enterGame() {
  inGame = true
  try {
    const bb = window.Telegram?.WebApp?.BackButton
    if (bb) {
      bb.offClick?.(tgBack)
      bb.onClick(tgBack)
      bb.show()
    }
  } catch {}
  state = null
  round = -1
  $("home").hidden = true
  $("game").hidden = false
  $("roomCode").textContent = code
  $("roomChip").textContent = "Комната " + code + " · позвать"
  $("wait").dataset.closed = "0"
  $("wait").hidden = !net?.isHost
  $("net").hidden = true
  equip(Number(localStorage.knife || 2), true)
  vm.t.draw = 0
  clearOthers()
  $("feed").innerHTML = ""
  sound.ambience(true)
  wake(true)
  try {
    if (!matchMedia("(display-mode: standalone)").matches && document.documentElement.requestFullscreen && matchMedia("(pointer: coarse)").matches)
      document.documentElement.requestFullscreen().then(() => screen.orientation?.lock?.("landscape")).catch(() => {})
  } catch {}
}
function tgBack() {
  if (inGame && confirm("Выйти из матча в меню?")) exit()
}
function exit(message = "") {
  if (updateReady) return location.reload()
  try {
    window.Telegram?.WebApp?.BackButton?.hide()
  } catch {}
  if (net) {
    net.close()
    net = null
  }
  inGame = false
  state = null
  code = ""
  resetInput()
  if (document.pointerLockElement) document.exitPointerLock()
  $("game").hidden = true
  $("home").hidden = false
  $("error").className = ""
  $("error").textContent = message
  clearOthers()
  $("board").hidden = true
  sound.ambience(false)
  wake(false)
  post.final.uniforms.scope.value = 0
  history.replaceState(null, "", location.pathname)
}
$("create").onclick = () => connect("")
$("quit").onclick = () => exit()
document.querySelector("form").onsubmit = (e) => {
  e.preventDefault()
  const c = $("code").value.replace(/\D/g, "")
  if (c.length !== 4) {
    $("error").textContent = "Код — это 4 цифры"
    return
  }
  connect(c)
}
const SITE = "https://dmitrindm13-cpu.github.io/sirocco-duel/",
  link = () => (location.hostname.endsWith("github.io") ? location.origin + location.pathname : SITE) + "?join=" + code
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(link())
    $("copy").textContent = "Скопировано ✓"
  } catch {
    prompt("Ссылка на матч", link())
  }
}
$("share").onclick = async () => {
  // прямая ссылка на игру: открывается в браузере или в установленном приложении, бот не нужен
  const url = link(),
    text = "Заходи в бой SIROCCO! Комната " + code + " — жми ссылку и сразу попадёшь в игру:"
  const tg = window.Telegram?.WebApp
  if (tg?.initData) {
    tg.openTelegramLink("https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(text))
    return
  }
  if (navigator.share) {
    try {
      await navigator.share({ title: "SIROCCO", text, url })
    } catch {}
  } else $("copy").onclick()
}
const params = new URLSearchParams(location.search)
if (params.has("join")) {
  $("code").value = params.get("join").replace(/\D/g, "").slice(0, 4)
  // по приглашению — сразу в комнату
  if ($("code").value.length === 4)
    setTimeout(() => {
      if (!net && !inGame) {
        $("error").textContent = "Подключаемся к комнате " + $("code").value + "…"
        connect($("code").value)
      }
    }, 600)
}
// ---------- установка на телефон
let installEvt = null
const standalone = () => matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches || navigator.standalone === true,
  UA = navigator.userAgent,
  isIOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
  inAppBrowser = /FBAN|FBAV|Instagram|Line\/|VKClient|; wv\)/i.test(UA)
const tgHome = () => {
  const tg = window.Telegram?.WebApp
  return !!(tg?.initData && tg.isVersionAtLeast?.("8.0") && tg.addToHomeScreen)
}
function installUI() {
  $("install").hidden = standalone() || !(installEvt || isIOS || tgHome() || inAppBrowser || matchMedia("(pointer: coarse)").matches)
  if (window.Telegram?.WebApp?.initData) $("install").textContent = isIOS ? "📲 Открыть в Safari и установить" : "📲 Открыть в Chrome и установить"
}
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault()
  installEvt = e
  installUI()
})
addEventListener("appinstalled", () => {
  installEvt = null
  $("install").hidden = true
})
function installHelp() {
  const steps = isIOS
    ? /CriOS|FxiOS|EdgiOS/.test(UA) || inAppBrowser
      ? ["Скопируй ссылку и открой её в Safari.", "Нажми «Поделиться» — квадрат со стрелкой вверх.", "Выбери «На экран „Домой“» и нажми «Добавить»."]
      : ["Нажми «Поделиться» — квадрат со стрелкой вверх внизу экрана.", "Прокрути и выбери «На экран „Домой“».", "Нажми «Добавить» — игра появится на экране, как приложение."]
    : inAppBrowser
      ? ["Нажми ⋮ вверху и выбери «Открыть в браузере» (Chrome).", "В Chrome нажми ⋮ → «Установить приложение»."]
      : ["Открой меню браузера ⋮ (три точки).", "Выбери «Установить приложение» или «Добавить на главный экран».", "Подтверди — игра появится на экране, как приложение."]
  $("installSteps").innerHTML = steps.map((t) => "<li>" + t + "</li>").join("")
  $("installHelp").hidden = false
}
$("install").onclick = async () => {
  sound.unlock()
  // из Telegram — открываем игру в обычном браузере: оттуда ставится настоящее приложение, а не ярлык Telegram
  const tg = window.Telegram?.WebApp
  if (tg?.initData) {
    tg.openLink(SITE + "?install=1")
    return
  }
  if (installEvt) {
    installEvt.prompt()
    const r = await installEvt.userChoice.catch(() => null)
    if (r?.outcome === "accepted") $("install").hidden = true
    installEvt = null
    return
  }
  installHelp()
}
$("installClose").onclick = () => ($("installHelp").hidden = true)
$("installCopy").onclick = async () => {
  const url = location.origin + location.pathname
  try {
    await navigator.clipboard.writeText(url)
    $("installCopy").textContent = "Скопировано ✓"
  } catch {
    prompt("Ссылка на игру", url)
  }
}
installUI()
// пришли из Telegram по кнопке «Установить» — сразу показываем, как поставить
if (new URLSearchParams(location.search).has("install") && !standalone() && !window.Telegram?.WebApp?.initData) setTimeout(() => (installEvt ? $("install").click() : installHelp()), 1200)
// в Telegram сохраняем настройки ещё и в его облаке — его браузер иногда стирает локальные данные
tgReady.then((tg) => {
  const cs = tg?.CloudStorage
  if (!cs || !tg.isVersionAtLeast?.("6.9")) return
  const keys = () => Object.keys(localStorage).filter((k) => /^[A-Za-z0-9_-]{1,64}$/.test(k) && k !== "siroccoPid")
  const sync = () => {
    const snap = {}
    for (const k of keys()) snap[k] = localStorage[k]
    setInterval(() => {
      for (const k of keys()) {
        const v = localStorage[k]
        if (snap[k] !== v && v.length <= 4000) {
          snap[k] = v
          try {
            cs.setItem(k, v)
          } catch {}
        }
      }
    }, 3000)
  }
  try {
    cs.getKeys((err, list) => {
      if (err || !list?.length) return sync()
      cs.getItems(list, (e2, vals) => {
        let changed = false
        for (const k of list)
          if (vals?.[k] != null && localStorage[k] == null) {
            localStorage[k] = vals[k]
            changed = true
          }
        if (changed) {
          for (const e of dialog.querySelectorAll("input,select")) if (localStorage[e.id] != null) e.value = localStorage[e.id]
          applyLayout()
          applyZone()
          settings()
          pickGloves()
        }
        sync()
      })
    })
  } catch {}
})
tgReady.then((tg) => {
  if (tg) {
    installUI()
  }

  if (!tg) return
  document.body.classList.add("tg")
  const u = tg.initDataUnsafe?.user
  if (u && !$("name").value) $("name").value = (u.first_name || u.username || "").slice(0, 14)
  const sp = (tg.initDataUnsafe?.start_param || "").replace(/\D/g, "").slice(0, 4)
  if (sp.length === 4) {
    $("code").value = sp
    $("error").textContent = "Приглашение в комнату " + sp + " — жми «Войти»"
  }
})

// ---------- игровые события
function toast(text) {
  $("toast").textContent = text
  $("toast").classList.add("show")
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2200)
}
function banner(big, small = "", cls = "", ms = 1600) {
  const b = $("bannerBig")
  b.textContent = big
  b.className = cls
  void b.offsetWidth
  b.style.animation = "none"
  void b.offsetWidth
  b.style.animation = ""
  $("bannerSmall").textContent = small
  $("banner").classList.add("show")
  clearTimeout(bannerTimer)
  if (ms) bannerTimer = setTimeout(() => $("banner").classList.remove("show"), ms)
}
const dirOf = (yaw, pitch, out = V()) => out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
// луч по стенам карты (с реальной высотой) и земле
function raycast(o, d, max = 70) {
  let best = max,
    n = null
  if (d.y < -1e-4) {
    const t = -o.y / d.y
    if (t < best) {
      best = t
      n = V(0, 1, 0)
    }
  }
  for (const [x, z, w, dd, h, y0 = 0] of solids) {
    const mn = [x - w / 2, y0, z - dd / 2],
      mxx = [x + w / 2, h, z + dd / 2],
      oo = [o.x, o.y, o.z],
      di = [d.x, d.y, d.z]
    let t0 = 0,
      t1 = best,
      axis = -1,
      sgn = 0
    let ok = true
    for (let k = 0; k < 3; k++) {
      if (Math.abs(di[k]) < 1e-9) {
        if (oo[k] < mn[k] || oo[k] > mxx[k]) {
          ok = false
          break
        }
        continue
      }
      let a = (mn[k] - oo[k]) / di[k],
        b = (mxx[k] - oo[k]) / di[k],
        s = -1
      if (a > b) {
        ;[a, b] = [b, a]
        s = 1
      }
      if (a > t0) {
        t0 = a
        axis = k
        sgn = s
      }
      t1 = Math.min(t1, b)
      if (t0 > t1) {
        ok = false
        break
      }
    }
    if (ok && axis >= 0 && t0 < best) {
      best = t0
      n = V(axis === 0 ? sgn : 0, axis === 1 ? sgn : 0, axis === 2 ? sgn : 0)
    }
  }
  return { t: best, n }
}
const panOf = (x, z) => {
  const dx = x - me.x,
    dz = z - me.z,
    d = Math.hypot(dx, dz)
  return { pan: (0.85 * (dx * Math.cos(look.yaw) - dz * Math.sin(look.yaw))) / (d || 1), d }
}
const _m = V(),
  _d = V(),
  _o = V()
// выстрел бойца id: трассер, вспышка, звук, попадание по цели target (или null)
function onShot(id, p, target) {
  const mine = id === myId,
    w = p.weapon,
    knife = isKnife(w),
    o = others.get(id)
  const sl = (p.lean || 0) * LEAN,
    eye = mine ? V(me.x + Math.cos(p.yaw) * sl, me.y + me.eye, me.z - Math.sin(p.yaw) * sl) : V(p.x + Math.cos(p.yaw) * sl, (p.y || 0) + eyeOf(p), p.z - Math.sin(p.yaw) * sl),
    sd = p.sd || [0, 0],
    dir = dirOf(p.yaw + sd[0], p.pitch + sd[1], _d.clone())
  let end
  if (target) {
    const t = Math.max(0.3, (target.x - eye.x) * dir.x + (target.z - eye.z) * dir.z) / Math.max(0.2, Math.hypot(dir.x, dir.z))
    end = eye.clone().addScaledVector(dir, t)
    const head = end.y > (target.y || 0) + (target.crouch ? 0.95 : 1.45)
    fx.hit(end, dir, $("blood").selectedIndex === 0, head)
    if (knife) sound.knifeHit(mine ? 0.8 : 0.6, mine ? 0 : panOf(p.x, p.z).pan)
  } else if (!knife) {
    const r = raycast(eye, dir)
    end = eye.clone().addScaledVector(dir, r.t)
    if (r.n) fx.impact(end, r.n, r.n.y > 0.5 ? [0.78, 0.66, 0.5] : [0.85, 0.75, 0.62])
  }
  if (mine) {
    vm.shoot()
    kickView(w)
    camKick = Math.min(1, camKick + (knife ? 0.2 : 0.35))
    if (!knife) {
      // мощные стволы бьют сильнее: Desert Eagle и револьвер — как маленькая винтовка
      const k = (PUNCH[ARSENAL[w]?.kind] || 0.015) * (w === 4 || w === 9 ? 1.8 : 1) * (zoom ? 0.6 : 1) * (me.crouch ? 0.8 : 1)
      punch.p = Math.min(0.12, punch.p + k)
      punch.y += (Math.random() - 0.5) * k * 0.6
    }
    sound.shot(w, 0.85, 0, 0)
    if (!knife) {
      vflash.visible = true
      vflash.rotation.z = Math.random() * 6.28
      vflash.scale.setScalar(SNIPER(w) || w === 15 ? 1.5 : ARSENAL[w]?.kind === "pistol" ? 0.8 : 1.1)
      setTimeout(() => (vflash.visible = false), 45)
      const e = vm.ejectWorld(_o)
      if (e) fx.shell(e, w < 2)
      flashLight.position.set(me.x, EYE + 0.1, me.z).addScaledVector(dir, 0.8)
      flashLight.intensity = 14
      // трассер из точки чуть справа-снизу от камеры
      // трассер — только на дальних выстрелах: вблизи он выглядел бы светящейся палкой у лица
      if (end && cam.position.distanceTo(end) > 6 && Math.random() < (w === 0 || w === 10 ? 0.5 : 1)) {
        const from = cam.position.clone().addScaledVector(dir, 0.7)
        from.addScaledVector(V(Math.cos(look.yaw), 0, -Math.sin(look.yaw)), 0.12).y -= 0.12
        fx.tracer(from, end)
      }
    }
  } else {
    const { pan, d } = panOf(p.x, p.z)
    sound.shot(w, 1 / (1 + d * 0.085), pan, d)
    if (o?.ch) {
      o.ch.kick = 1
      if (!knife) {
        const m = o.ch.muzzleWorld(_m)
        fx.muzzle(m, dir, SNIPER(w))
        flashLight.position.copy(m)
        flashLight.intensity = 10
        if (end) fx.tracer(m, end)
      }
    }
    if (enemyOf(p)) pings.set(id, { t: performance.now(), x: p.x, z: p.z })
  }
}
const ZONE = { head: "ГОЛОВА", chest: "ГРУДЬ", belly: "ЖИВОТ", arm: "РУКА", legs: "НОГИ", back: "В СПИНУ" }
function hitmarker(head, dmg, other, zone) {
  haptic(head ? "medium" : "light")
  const h = $("hitmark")
  h.className = ""
  void h.offsetWidth
  h.className = "on" + (head ? " head" : "")
  sound.hitmark(head)
  if (other) floatLabel(V(other.x, (other.y || 0) + (head ? 1.95 : 1.6), other.z), (ZONE[zone] ? ZONE[zone] + " " : "") + dmg, "dmg" + (head ? " head" : ""), 0.9)
}
// всплывающие цифры урона
const labels = []
function floatLabel(pos, text, cls, life) {
  const el = document.createElement("div")
  el.className = cls
  el.textContent = text
  $("labels").append(el)
  labels.push({ el, pos: pos.clone(), life, max: life, vx: (Math.random() - 0.5) * 0.6 })
}
function clearOthers() {
  for (const o of others.values()) dropOther(o)
  others.clear()
  pings.clear()
}
function dropOther(o) {
  if (o.ch) {
    world.remove(o.ch.root)
    o.ch.dispose()
  }
  o.tag.remove()
}
const pings = new Map()
// снимки движения бойца по часам отправителя: плавно, без ступенек
function track(o, p) {
  const now = performance.now(),
    last = o.snaps[o.snaps.length - 1]
  if (p.ts && last && p.ts === last.ts) return
  const est = now - (p.ts || now)
  // игрок перезашёл (часы сбросились) — пересчитываем поправку
  if (o.clockOff == null || Math.abs(est - o.clockOff) > 400) {
    o.clockOff = est
    o.snaps.length = 0
  } else o.clockOff = Math.min(est, o.clockOff + 1)
  if (!last || Math.hypot(last.x - p.x, last.z - p.z) > 3) o.snaps.length = 0
  o.snaps.push({ ts: p.ts, t: p.ts ? p.ts + o.clockOff : now, x: p.x, z: p.z, y: p.y || 0, yaw: p.yaw, pitch: p.pitch, lean: p.lean || 0 })
  while (o.snaps.length > 40) o.snaps.shift()
}
// лента убийств справа сверху
function feed(e, s) {
  const by = s.players[e.by],
    to = s.players[e.to],
    el = document.createElement("div"),
    nm = (p, id) => {
      const b = document.createElement("b")
      b.textContent = p ? p.name || TEAM_NAME[p.side] : "?"
      b.style.color = p ? TEAM_COLOR[p.side] : ""
      if (id === myId) b.className = "me"
      return b
    }
  const w = document.createElement("span")
  w.textContent = " " + (GUN_NAME[e.w] || "") + (e.head ? " ✜ " : " ")
  el.append(nm(by, e.by), w, nm(to, e.to))
  if (e.by === myId || e.to === myId) el.className = "mine"
  $("feed").prepend(el)
  while ($("feed").children.length > 5) $("feed").lastChild.remove()
  setTimeout(() => el.classList.add("out"), 5000)
  setTimeout(() => el.remove(), 5600)
}

function onState(s) {
  const prev = state
  state = s
  const mine = s.players[myId]
  if (!mine) return
  const old = prev?.players[myId]
  if (mine.side !== side) {
    // хост перевёл в другую команду (кто-то вышел)
    side = mine.side
    equip(gun, true)
    if (old) toast("Ты теперь в команде " + TEAM_NAME[side])
  }
  if (s.cfg && JSON.stringify(s.cfg) !== JSON.stringify(cfg)) {
    cfg = s.cfg
    applyArms()
  }
  // снаряжение изменилось: купил, потерял, новый раунд
  if (!old || old.primary !== mine.primary || old.secondary !== mine.secondary || old.knife !== mine.knife || String(old.nades) !== String(mine.nades)) {
    updateSlots(mine)
    // только что купил оружие — сразу в руки (сами выбираем, что держать: свой пакет
    // с прежним стволом иначе успевал вернуть пистолет раньше, чем приходило состояние)
    if (old && mine.hp > 0) {
      if (mine.primary !== old.primary && mine.primary >= 0) equip(mine.primary, true)
      else if (mine.secondary !== old.secondary && mine.secondary >= 0) equip(mine.secondary, true)
    }
  }
  if (nadeSel < 0 && throwT < 0 && !owns(mine, gun)) equip(bestGun(mine), true)
  // деньги
  if (old && mine.money > old.money) {
    const el = $("money")
    el.classList.remove("up")
    void el.offsetWidth
    el.classList.add("up")
    if (mine.money - old.money >= 100) floatMoney(mine.money - old.money)
  }
  // остальные бойцы: появились, ушли, двигаются
  for (const p of s.players) {
    if (!p || p.id === myId) continue
    let o = others.get(p.id)
    if (!o) {
      const tg = document.createElement("div")
      tg.className = "tag"
      $("labels").append(tg)
      o = { ch: null, side: p.side, snaps: [], clockOff: null, tag: tg, step: 0 }
      others.set(p.id, o)
      if (prev) toast((p.name || TEAM_NAME[p.side]) + " в игре!")
    }
    track(o, p)
  }
  for (const [id, o] of others)
    if (!s.players[id]) {
      dropOther(o)
      others.delete(id)
      const was = prev?.players[id]
      toast((was?.name || "Игрок") + " вышел")
    }
  const live = viableNow(s)
  $("wait").hidden = live || !inGame ? true : $("wait").dataset.closed === "1"
  // новый раунд или возрождение — встаём на точку появления
  if (s.round !== round || !old || (mine.life || 0) !== (old.life || 0)) {
    const first = round === -1,
      newRound = s.round !== round
    round = s.round
    me.x = mine.x
    me.z = mine.z
    me.y = me.vy = 0
    me.ys = 0
    me.fallFrom = null
    me.air = false
    look.yaw = mine.yaw
    look.pitch = 0
    resetInput()
    nadeSel = -1
    equip(bestGun(mine), true)
    vm.t.draw = 0
    specId = -1
    if (newRound || !old) for (const o of others.values()) if (o.ch) o.ch.first = true
    if (old && (mine.life || 0) !== (old.life || 0)) {
      banner("В БОЙ!", "", "win", 900)
      heal = 1
    }
    if (!first && live) heal = 1
    if (newRound && !first) $("board").hidden = true
  } else if (Math.hypot(mine.x - me.x, mine.z - me.z) > 1.6) {
    me.x = mine.x
    me.z = mine.z
  }
  // выстрелы и попадания всех бойцов
  let attacker = null
  for (const p of s.players) {
    if (!p) continue
    const was = prev?.players[p.id]
    if (!was || p.seq <= was.seq) continue
    const target = p.hits > was.hits ? s.players[p.hitTo] : null
    onShot(p.id, p, target)
    if (target && p.hitTo === myId) attacker = p
  }
  if (old && mine.hits > old.hits) {
    const t = s.players[mine.hitTo]
    hitmarker(mine.heads > old.heads, mine.hitDmg, t, mine.zone)
  }
  // события: гранаты, убийства
  if (lastEv < 0) lastEv = s.ev?.length ? s.ev[s.ev.length - 1].seq : 0
  for (const e of s.ev || []) {
    if (e.seq <= lastEv) continue
    lastEv = e.seq
    const pp = e.x !== undefined ? panOf(e.x, e.z) : { pan: 0, d: 0 }
    if (e.k === "throw") {
      if (e.by !== myId) sound.throwNade()
    } else if (e.k === "bounce") sound.bounce(Math.max(0.05, 0.7 - pp.d / 30), pp.pan)
    else if (e.k === "smoke") sound.smokePop(Math.max(0.1, 1 - pp.d / 40), pp.pan)
    else if (e.k === "flash") {
      flashLight.position.set(e.x, e.y + 0.3, e.z)
      flashLight.intensity = 260
      for (let i = 0; i < 24; i++)
        fx.glowP.spawn(e.x, e.y, e.z, (Math.random() - 0.5) * 8, Math.random() * 5, (Math.random() - 0.5) * 8, { life: 0.35, size: 0.12, color: [6, 6, 5, 1], gravity: 6 })
      if (!(mine.blind && (!old?.blind || mine.blind[0] !== old.blind[0]))) sound.flashbang(Math.max(0.15, 1 - pp.d / 35), pp.pan, 0)
    } else if (e.k === "kill") {
      feed(e, s)
      if (e.by === myId) {
        banner(e.head ? "ХЕДШОТ!" : "+1", cfg.mode === "rounds" ? "" : mine.score + " / " + cfg.win, "win", 900)
        sound.hitmark(true)
        haptic("medium")
      }
      if (e.to === myId) {
        const k = s.players[e.by]
        banner("ТЫ ПОВЕРЖЕН", (k ? (k.name || TEAM_NAME[k.side]) + " · " : "") + (GUN_NAME[e.w] || "") + (cfg.mode === "rounds" ? "" : " · возрождение…"), "lose", cfg.mode === "rounds" ? 2200 : 1500)
        deadT = 0
      }
    }
  }
  if (mine.blind && (!old?.blind || mine.blind[0] !== old.blind[0])) {
    blindAmt = mine.blind[1]
    blindDur = mine.blind[2]
    blindT = blindDur
    const e = (s.ev || []).filter((x) => x.k === "flash").pop()
    sound.flashbang(1, e ? panOf(e.x, e.z).pan : 0, blindAmt)
  }
  syncNades(s)
  if (old && mine.hp < old.hp) {
    hurt = Math.min(1, hurt + (old.hp - mine.hp) / 60 + 0.25)
    haptic("heavy")
    shake = 0.5
    sound.hurt()
    if (attacker) {
      const a = Math.atan2(attacker.x - me.x, attacker.z - me.z),
        rel = a - (look.yaw + Math.PI)
      const el = $("dmgdir")
      el.style.transform = "rotate(" + -rel + "rad)"
      el.style.transition = "none"
      el.style.opacity = 1
      void el.offsetWidth
      el.style.transition = "opacity 1.2s"
      el.style.opacity = 0
    }
  }
  if (mine.reloading && !old?.reloading) {
    reloadStart = performance.now()
    sound.reload(mine.weapon, STATS[mine.weapon][3])
  }
  if (old && mine.ammo === 0 && !mine.reloading && fire && STATS[gun][2] && performance.now() % 400 < 30) sound.dry()
  if (mine.spec && !old?.spec) banner("ЖДЁШЬ РАУНДА", "бой уже идёт — войдёшь в следующем", "", 2600)
  // итог раунда и матча
  if (live && s.winner !== -1 && (!prev || prev.winner === -1)) {
    const ffa = cfg.mode === "dm",
      w = s.winner,
      won = ffa ? w === myId : w === side,
      draw = w === -2,
      my = s.teams[side],
      their = s.teams[1 - side],
      over = ffa || cfg.mode === "tdm" || (w >= 0 && s.teams[w] >= cfg.win)
    if (over) {
      const champ = ffa ? s.players[w] : null
      banner(
        won ? "ПОБЕДА!" : "ПОРАЖЕНИЕ",
        ffa ? (won ? "Ты лучший: " + mine.score + " убийств" : "Победил " + (champ?.name || "соперник")) : (won ? "Ваша команда выиграла " : "Матч проигран ") + my + " : " + their,
        won ? "win" : "lose",
        4800,
      )
      sound.sting(won)
      haptic(won ? "win" : "lose")
      if (won) confetti()
      showBoard(s)
    } else {
      banner(draw ? "НИЧЬЯ" : won ? "РАУНД ВАШ" : "РАУНД ПРОИГРАН", my + " : " + their, draw ? "" : won ? "win" : "lose", 2300)
      sound.sting(won)
    }
  } else if (live && s.winner === -1 && s.wait !== prev?.wait) {
    const sub = cfg.mode === "dm" ? "КАЖДЫЙ ЗА СЕБЯ · ДО " + cfg.win : cfg.mode === "tdm" ? "КОМАНДНЫЙ БОЙ · ДО " + cfg.win : "РАУНД " + roundNo(s)
    if (s.wait > 0) {
      banner(String(s.wait), sub, "", 0)
      sound.beep(false)
    } else if (prev && prev.wait > 0) {
      banner("БОЙ!", cfg.mode === "rounds" ? "РАУНД " + roundNo(s) : "", "win", 800)
      sound.beep(true)
    }
  }
  if (!$("board").hidden) fillBoard(s)
  hud(s, mine, live)
}
// таблица игроков: убийства и смерти
function fillBoard(s) {
  const rows = s.players.filter(Boolean).sort((a, b) => (cfg.mode === "dm" ? 0 : a.side - b.side) || b.score - a.score || a.deaths - b.deaths)
  const html = rows
    .map(
      (p) =>
        '<tr class="' + (p.id === myId ? "me" : "") + (p.hp <= 0 ? " dead" : "") + '"><td style="color:' + TEAM_COLOR[p.side] + '">' + (cfg.mode === "dm" ? "" : TEAM_NAME[p.side][0] + " · ") + "</td><td>" + escapeHtml(p.name || TEAM_NAME[p.side]) + "</td><td>" + p.score + "</td><td>" + p.deaths + "</td></tr>",
    )
    .join("")
  const t = $("board").querySelector("tbody")
  if (t.innerHTML !== html) t.innerHTML = html
}
const escapeHtml = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
function showBoard(s) {
  fillBoard(s)
  $("board").hidden = false
}
// гранаты в полёте и облака дыма из состояния хоста
function syncNades(s) {
  const seen = new Set()
  for (const [id, type, x, y, z] of s.nades || []) {
    seen.add(id)
    let m = nadeMeshes.get(id)
    if (!m) {
      m = grenadeMesh(type)
      m.position.set(x, y, z)
      world.add(m)
      nadeMeshes.set(id, m)
    }
    m.userData.to = V(x, y, z)
  }
  for (const [id, m] of nadeMeshes)
    if (!seen.has(id)) {
      world.remove(m)
      nadeMeshes.delete(id)
    }
  const keys = new Set()
  for (const [x, z, age, left, fy = 0] of s.smokes || []) {
    const key = x.toFixed(1) + ":" + z.toFixed(1)
    keys.add(key)
    let c = smokeClouds.get(key)
    if (!c) {
      c = new SmokeCloud(world, x, fy, z)
      smokeClouds.set(key, c)
    }
    c.age = age
    c.left = left
    c.x = x
    c.z = z
  }
  for (const [k, c] of smokeClouds)
    if (!keys.has(k)) {
      c.dispose()
      smokeClouds.delete(k)
    }
}
// бросок: замах → граната вылетает → снова оружие
function throwNade(type) {
  if (type !== undefined && nadeSel !== type) {
    selectNade(type)
    if (nadeSel !== type) return
    setTimeout(() => throwNade(), 250)
    return
  }
  const mine = state?.players[myId]
  if (nadeSel < 0 || throwT >= 0 || !mine || !(mine.nades?.[nadeSel] > 0) || mine.hp <= 0) return
  throwT = 0
  const t = nadeSel
  sound.throwNade()
  setTimeout(() => {
    nadeN[t]++
    vm.hideGun = true
  }, 260)
  setTimeout(() => {
    throwT = -1
    vm.hideGun = false
    nadeSel = -1
    equip(gun, true)
    vm.t.draw = 0
  }, 650)
}
const roundNo = (s) => (s.teams?.[0] || 0) + (s.teams?.[1] || 0) + 1
function confetti() {
  const c = cam.position.clone().addScaledVector(dirOf(look.yaw, 0.25), 6)
  for (let i = 0; i < 120; i++) {
    const col = [
      [4, 3, 0.6, 1],
      [0.6, 3, 4, 1],
      [4, 1.2, 0.5, 1],
      [2, 4, 1, 1],
    ][i % 4]
    fx.glowP.spawn(c.x, c.y, c.z, (Math.random() - 0.5) * 10, Math.random() * 7 + 2, (Math.random() - 0.5) * 10, { life: 1.8 + Math.random(), size: 0.09, color: col, gravity: 5, drag: 0.8 })
  }
}
function pips(id, n) {
  const el = $(id),
    W = cfg.win
  // много очков (бой насмерть) — показываем числом
  if (cfg.mode !== "rounds" || W > 10) {
    if (el.dataset.num !== "1") {
      el.innerHTML = ""
      el.dataset.num = "1"
    }
    el.textContent = n + "/" + W
    return
  }
  if (el.dataset.num === "1" || el.children.length !== W) {
    el.innerHTML = ""
    el.dataset.num = ""
    for (let i = 0; i < W; i++) el.append(document.createElement("i"))
  }
  ;[...el.children].forEach((p, i) => p.classList.toggle("on", id === "p0" ? i < n : W - 1 - i < n))
}
function hud(s, mine, live) {
  ;[...$("inventory").children].slice(3).forEach((el, k) => {
    const n = mine.nades?.[k] ?? 0
    let i = el.querySelector("i")
    if (!i) {
      el.textContent = k ? "Слеп" : "Дым"
      el.append((i = document.createElement("i")))
    }
    i.textContent = n
    el.classList.toggle("empty", !n)
  })
  const ffa = cfg.mode === "dm",
    ps = s.players.filter(Boolean)
  // живые бойцы команды: ●●○
  const dots = (t) =>
    ps
      .filter((p) => p.side === t)
      .map((p) => (p.hp > 0 && !p.spec ? "●" : "○"))
      .join("")
  if (ffa) {
    const best = ps.filter((p) => p.id !== myId).sort((x, y) => y.score - x.score)[0]
    pips("p0", mine.score)
    pips("p1", best?.score || 0)
    setText("n0", "ТЫ")
    setText("n1", best ? best.name || "Соперник" : "—")
  } else {
    pips("p0", s.teams?.[0] || 0)
    pips("p1", s.teams?.[1] || 0)
    setText("n0", TEAM_NAME[0] + " " + dots(0))
    setText("n1", dots(1) + " " + TEAM_NAME[1])
  }
  setText("round", !live ? "РАЗМИНКА · " + ps.length + "/6" : ffa ? "КАЖДЫЙ ЗА СЕБЯ" : cfg.mode === "tdm" ? "КОМАНДНЫЙ БОЙ" : "РАУНД " + roundNo(s))
  const eco = s.buy !== -1 && cfg.mode === "rounds" && live
  $("money").hidden = !eco
  if (eco) setText("money", "$ " + mine.money)
  const buyable = canBuy()
  $("shopBtn").hidden = !buyable || !$("shop").hidden
  if (buyable) setText("shopTime", s.buy > 0 ? Math.ceil(s.buy) + " с" : "")
  if (!$("shop").hidden) {
    if (!buyable) $("shop").hidden = true
    else refreshShop()
  }
  setText("hpNum", mine.hp)
  if ($("hpBar").dataset.v !== String(mine.hp)) {
    $("hpBar").dataset.v = mine.hp
    $("hpBar").style.width = mine.hp + "%"
  }
  $("hp").classList.toggle("low", mine.hp <= 30)
  if (nadeSel >= 0) return
  const cap = STATS[mine.weapon][2]
  setText("ammoNum", mine.reloading ? "…" : cap ? mine.ammo : "∞")
  setText("ammoMax", cap ? "/ " + cap : "")
}
// меняем текст только если он другой — без лишней перерисовки страницы
function setText(id, v) {
  const el = $(id)
  v = String(v)
  if (el.textContent !== v) el.textContent = v
}

// ---------- управление
function touch(id, start, move, end) {
  const el = $(id)
  let pid = null
  el.addEventListener("pointerdown", (e) => {
    // прошлый палец мог «потеряться» (система не прислала отпускание) — новый палец главнее
    if (pid !== null && pid !== e.pointerId) {
      const old = pid
      pid = null
      try {
        el.releasePointerCapture(old)
      } catch {}
      end({ pointerId: old })
    }
    pid = e.pointerId
    try {
      el.setPointerCapture(pid)
    } catch {}
    start(e)
  })
  el.addEventListener("pointermove", (e) => pid === e.pointerId && move(e))
  const stop = (e) => {
    if (pid === e.pointerId) {
      pid = null
      end(e)
    }
  }
  for (const t of ["pointerup", "lostpointercapture", "pointercancel"]) el.addEventListener(t, stop)
  window.addEventListener("pointerup", stop)
  window.addEventListener("pointercancel", stop)
}
function stick(e) {
  const c = centerOf($("joy")),
    pp = P(e),
    x = pp.x - c.x,
    z = pp.y - c.y,
    f = Math.max(c.size * 0.36, Math.hypot(x, z))
  mx = x / f
  mz = z / f
  $("joy").firstElementChild.style.transform = "translate(" + mx * 70 + "%," + mz * 70 + "%)"
}
function center() {
  mx = mz = 0
  $("joy").firstElementChild.style.transform = ""
}
touch("joy", stick, stick, center)
let jumpReq = false,
  crouchOn = false,
  land = 0,
  leanBtn = 0
const solidAt = (x, z) => solids.some(([a, b, w, d, h, y0 = 0]) => y0 < me.y + 1.8 && h > me.y + STEP && Math.abs(x - a) < w / 2 + 0.12 && Math.abs(z - b) < d / 2 + 0.12)
for (const [id, v] of [
  ["leanL", -1],
  ["leanR", 1],
]) {
  const el = $(id)
  el.addEventListener("pointerdown", (e) => {
    e.stopPropagation()
    el.setPointerCapture(e.pointerId)
    leanBtn = v
    el.classList.add("on")
  })
  const up = () => {
    if (leanBtn === v) leanBtn = 0
    el.classList.remove("on")
  }
  el.addEventListener("lostpointercapture", up)
  el.addEventListener("pointercancel", up)
}
$("jump").addEventListener("pointerdown", (e) => {
  e.stopPropagation()
  jumpReq = true
  crouchOn = false
  $("crouch").classList.remove("on")
})
$("crouch").addEventListener("pointerdown", (e) => {
  e.stopPropagation()
  crouchOn = !crouchOn
  $("crouch").classList.toggle("on", crouchOn)
})
// плавное движение соперника: интерполяция между снимками
function interp(snaps, at) {
  if (snaps.length < 2) return snaps[snaps.length - 1]
  let i = snaps.length - 1
  while (i > 0 && snaps[i - 1].t > at) i--
  const a = snaps[Math.max(0, i - 1)],
    b = snaps[i]
  if (at >= b.t) return b
  const k = Math.max(0, Math.min(1, (at - a.t) / Math.max(1, b.t - a.t)))
  let dy = b.yaw - a.yaw
  dy = Math.atan2(Math.sin(dy), Math.cos(dy))
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, y: (a.y || 0) + ((b.y || 0) - (a.y || 0)) * k, yaw: a.yaw + dy * k, pitch: a.pitch + (b.pitch - a.pitch) * k, lean: a.lean + (b.lean - a.lean) * k }
}
const lastPoint = new Map()
const begin = (e) => {
  const pp = P(e)
  lastPoint.set(e.pointerId, [pp.x, pp.y])
}
function inLookZone(e) {
  const pp = P(e),
    z = lookZone(),
    x = (pp.x / W()) * 100,
    y = (pp.y / H()) * 100
  return x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1
}
// поворот камеры кнопкой огня: по умолчанию выключен (включается в настройках)
function shootLooks(e) {
  if (e?.pointerType === "mouse") return true
  if ($("fireLook").value !== "1") return false
  const c = centerOf($("shoot")),
    z = lookZone(),
    x = (c.x / W()) * 100,
    y = (c.y / H()) * 100
  return x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1
}
function turn(dx, dy) {
  const f = val("sens") * 0.00085 * (zoom ? (SNIPER(gun) ? 0.3 : 0.6) : 1)
  look.yaw -= dx * f
  look.pitch = T.MathUtils.clamp(look.pitch - dy * f, -1.3, 1.3)
  look.dyaw += dx * f
  look.dpitch += dy * f
}
function drag(e) {
  const l = lastPoint.get(e.pointerId)
  if (!l) return begin(e)
  const pp = P(e)
  turn(pp.x - l[0], pp.y - l[1])
  begin(e)
}
touch(
  "look",
  (e) => {
    // палец вне зоны обзора (мёртвая зона) — камеру не трогаем
    if (e.pointerType !== "mouse" && !inLookZone(e)) {
      lastPoint.delete(e.pointerId)
      return
    }
    begin(e)
    // погиб — нажатие переключает, за кем смотреть
    if (state?.players[myId]?.hp <= 0) specNext = true
    if (e.pointerType === "mouse" && !document.pointerLockElement) {
      $("look").requestPointerLock?.()?.catch?.(() => {})
    }
  },
  (e) => (e.pointerType === "mouse" || lastPoint.has(e.pointerId)) && drag(e),
  (e) => lastPoint.delete(e.pointerId),
)
touch(
  "shoot",
  (e) => {
    begin(e)
    fire = true
    pulse = performance.now() + 60
    if (nadeSel >= 0) throwNade()
    $("shoot").classList.add("on")
  },
  // кнопка огня поворачивает камеру, только если она стоит в зоне обзора
  (e) => shootLooks(e) && drag(e),
  () => {
    fire = false
    $("shoot").classList.remove("on")
  },
)
press($("zoom"), () => {
  if (isKnife(gun)) return
  zoom = !zoom
  $("zoom").classList.toggle("on", zoom)
})
press($("refill"), () => reloadSeq++)
// мышь (захват курсора на компьютере)
document.addEventListener("mousemove", (e) => {
  if (document.pointerLockElement && inGame) turn(e.movementX, e.movementY)
})
document.addEventListener("mousedown", (e) => {
  if (!document.pointerLockElement || !inGame) return
  if (e.button === 0) {
    fire = true
    pulse = performance.now() + 60
    if (nadeSel >= 0) throwNade()
  }
  if (e.button === 2 && !isKnife(gun)) {
    zoom = !zoom
    $("zoom").classList.toggle("on", zoom)
  }
})
document.addEventListener("mouseup", (e) => e.button === 0 && (fire = false))
document.addEventListener("contextmenu", (e) => inGame && e.preventDefault())
window.addEventListener("keydown", (e) => {
  if (!inGame || dialog.open || e.target.tagName === "INPUT") return
  keys[e.code] = 1
  if (e.code === "KeyR") reloadSeq++
  if (e.code === "KeyT") vm.inspect()
  if (e.code === "Tab") {
    e.preventDefault()
    if (state) showBoard(state)
  }
  if (e.code === "KeyG") throwNade(1)
  if (e.code === "KeyV") throwNade(0)
  if (e.code === "Space") {
    jumpReq = true
    e.preventDefault()
  }
  if (+e.key >= 1 && +e.key <= 5) equipSlot(+e.key - 1)
  if (e.code === "KeyB") toggleShop()
  if (e.code === "KeyF" && nadeSel >= 0) throwNade()
})
window.addEventListener("keyup", (e) => {
  keys[e.code] = 0
  if (e.code === "Tab") $("board").hidden = true
})
// счёт сверху — показать/скрыть таблицу игроков
$("scorebar").addEventListener("click", () => {
  if (!state) return
  if ($("board").hidden) showBoard(state)
  else $("board").hidden = true
})
$("board").addEventListener("click", () => ($("board").hidden = true))
// позвать ещё друзей посреди игры
$("roomChip").onclick = () => {
  $("wait").dataset.closed = "0"
  $("wait").hidden = false
}
$("waitClose").onclick = () => {
  $("wait").dataset.closed = "1"
  $("wait").hidden = true
}
function resetInput() {
  keys = {}
  recoil.p = recoil.y = recoil.n = recoil.bloom = recoil.rezoom = punch.p = punch.y = 0
  crouchOn = false
  $("crouch")?.classList.remove("on")
  pulse = 0
  fire = zoom = false
  $("zoom").classList.remove("on")
  $("shoot").classList.remove("on")
  center()
}
window.addEventListener("blur", resetInput)
{
  const calm = (e) => {
    // редактор кнопок и панели должны получать обычные касания (ползунки, «Готово»)
    if (!inGame || document.body.classList.contains("hud-editing") || e.target.closest?.("#hudEdit, #wait, dialog, #board, #installHelp, #shop, .gear, #quit, #roomChip, #scorebar, input, select, label")) return
    if (e.cancelable) e.preventDefault()
  }
  for (const t of ["touchstart", "touchmove", "touchend", "gesturestart", "gesturechange"]) document.addEventListener(t, calm, { passive: false })
}
let lock = null
async function wake(on) {
  try {
    if (on && navigator.wakeLock && !lock) lock = await navigator.wakeLock.request("screen")
    if (!on && lock) {
      lock.release()
      lock = null
    }
  } catch {}
}
document.addEventListener("visibilitychange", () => {
  resetInput()
  if (document.hidden) sound.suspend()
  else {
    if (inGame) {
      sound.unlock()
      net?.wake()
      lock = null
      wake(true)
    }
  }
})
document.addEventListener("pointerdown", () => sound.ready && sound.unlock(), { once: false, passive: true })

// отправка управления хосту
ticker(() => {
  if (!net || !state) return
  net.send({
    x: +me.x.toFixed(3),
    z: +me.z.toFixed(3),
    yaw: +(look.yaw + recoil.y).toFixed(4),
    pitch: +Math.max(-1.35, Math.min(1.35, look.pitch + recoil.p)).toFixed(4),
    ads: zoom && !isKnife(gun),
    weapon: gun,
    y: +me.y.toFixed(3),
    crouch: me.crouch,
    lean: +me.lean.toFixed(2),
    smokeN: nadeN[0],
    flashN: nadeN[1],
    ts: Math.round(performance.now()),
    fire: nadeSel < 0 && $("shop").hidden && (fire || !!keys.KeyF || performance.now() < pulse),
    reload: reloadSeq,
    ...buyPacket(),
    round,
  })
}, 30)

// заказ из магазина: каждый шлём ~0.15 с (пакеты могут теряться), потом следующий
function buyPacket() {
  const now = performance.now()
  if ((!buyCur || now - buyCur.t > 150) && buyQ.length) buyCur = { id: buyQ.shift(), n: ++buyN, t: now }
  return buyCur ? { buy: buyCur.id, buyN: buyCur.n } : {}
}

// ---------- радар
const radar = $("radar").getContext("2d")
let radarBase = null
function drawRadar(mine) {
  const k = 3.9,
    W = 160,
    H = 190
  radar.clearRect(0, 0, W, H)
  radar.save()
  radar.translate(W / 2, H / 2)
  if (side) radar.rotate(Math.PI)
  if (!radarBase) {
    radarBase = document.createElement("canvas")
    radarBase.width = 400
    radarBase.height = 400
    const c = radarBase.getContext("2d")
    c.translate(200, 200)
    c.fillStyle = "rgba(255,236,200,.55)"
    for (const [x, z, w, d, , y0 = 0] of solids) if (y0 < 1) c.fillRect((x - w / 2) * k, (z - d / 2) * k, w * k, d * k)
  }
  radar.drawImage(radarBase, -200, -200)
  // свои видны всегда, враги — когда стреляют
  for (const [id, o] of others) {
    const p = state.players[id]
    if (!p || p.hp <= 0 || p.spec || enemyOf(p) || !o.ip) continue
    radar.fillStyle = TEAM_COLOR[p.side]
    radar.beginPath()
    radar.arc(o.ip.x * k, o.ip.z * k, 4, 0, 7)
    radar.fill()
  }
  for (const [id, pg] of pings) {
    const age = performance.now() - pg.t
    if (age > 1300) {
      pings.delete(id)
      continue
    }
    radar.fillStyle = "rgba(255,70,50," + (1 - age / 1300) + ")"
    radar.beginPath()
    radar.arc(pg.x * k, pg.z * k, 5, 0, 7)
    radar.fill()
  }
  radar.translate(me.x * k, me.z * k)
  radar.rotate(-look.yaw)
  radar.fillStyle = "#fff"
  radar.beginPath()
  radar.moveTo(0, -9)
  radar.lineTo(6, 7)
  radar.lineTo(0, 3)
  radar.lineTo(-6, 7)
  radar.fill()
  radar.restore()
}

// ---------- кадр
let last = 0,
  fpsT = 0,
  fpsN = 0
const frustum = new T.Frustum(),
  _pm = new T.Matrix4(),
  _sphere = new T.Sphere(V(), 1.4)
const tmp = V(),
  proj = V()
function frame(t) {
  requestAnimationFrame(frame)
  // меню — 30 кадров, бой — по настройке, на телефоне не больше 60 (меньше нагрев)
  const touch = document.body.classList.contains("coarse"),
    cap = !inGame ? 30 : touch ? Math.min(FPS, 60) : FPS
  if (t - last < 1000 / cap - 1.5) return
  const f0 = performance.now()
  frameNo++
  if (last && t - last < 250) dynRes(t - last, cap)
  // тени города статичны; на «Высокой» на компьютере ещё и тени бойцов (на телефоне у них своя мягкая тень —
  // перерисовывать всю карту теней 20 раз в секунду там слишком дорого и греет)
  if (Q === 2 && !touch && frameNo % 3 === 0) renderer.shadowMap.needsUpdate = true
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016),
    time = t / 1000
  last = t
  fpsN++
  if (t - fpsT > 500) {
    $("fpsMeter").textContent = Math.round((fpsN * 1000) / (t - fpsT)) + " FPS"
    fpsT = t
    fpsN = 0
  }
  city.update(time, dt)
  hero.visible = !inGame
  vm.group.visible = inGame
  let fov = FOV,
    scope = 0
  if (!inGame || !state) {
    // камера меню медленно плывёт над площадью
    cam.position.set(-2 + Math.sin(time * 0.07) * 1.2, 2.1 + Math.sin(time * 0.11) * 0.15, 16.8)
    cam.rotation.set(0.06, -0.42 + 0.06 * Math.sin(time * 0.05), 0)
    fov = 62
    if (!inGame) {
      const w = handCam.aspect * 2 * Math.tan((handCam.fov * Math.PI) / 360),
        scale = Math.min(w * 0.47, 1.14) / [0.88, 1.2, 0.36, 0.34, 0.3][choice]
      hero.scale.setScalar(scale)
      hero.position.set(w * 0.2, 0.08 + 0.012 * Math.sin(time * 2), -1)
      hero.rotation.set(0.1, 0.25 * Math.sin(0.6 * time), 0.12)
    }
  } else {
    const mine = state.players[myId],
      alive = mine.hp > 0,
      live = alive && state.winner === -1 && (!viableNow(state) || state.wait === 0)
    deadT = alive ? 0 : deadT + dt
    // движение (считаем у себя — без задержек)
    let ix = mx + (keys.KeyD || 0) - (keys.KeyA || 0),
      iz = mz + (keys.KeyS || 0) - (keys.KeyW || 0)
    const len = Math.hypot(ix, iz)
    if (len > 1) {
      ix /= len
      iz /= len
    }
    moving = live && len > 0.12
    me.crouch = live && (crouchOn || !!keys.KeyC || !!keys.ControlLeft) && !me.air
    if (live) {
      const c = Math.cos(look.yaw),
        s = Math.sin(look.yaw),
        dx = c * ix + s * iz,
        dz = -s * ix + c * iz,
        sp = speedOf(gun) * (zoom ? (SNIPER(gun) ? 0.5 : 0.7) : 1) * (me.crouch ? 0.45 : 1),
        // инерция: плавный разгон и торможение (~0.12 с)
        k = Math.min(1, dt * (me.air ? 2 : 11))
      me.vx += (dx * sp - me.vx) * k
      me.vz += (dz * sp - me.vz) * k
      const ox = me.x,
        oz = me.z
      ;[me.x, me.z] = slide(me.x, me.z, me.x + me.vx * dt, me.z + me.vz * dt, me.y)
      // упёрлись в стену — гасим скорость по этой оси
      if (Math.abs(me.x - ox) < Math.abs(me.vx * dt) * 0.5) me.vx = 0
      if (Math.abs(me.z - oz) < Math.abs(me.vz * dt) * 0.5) me.vz = 0
      // прыжок
      if (jumpReq && !me.air) {
        me.vy = 4.3
        me.air = true
        sound.jump()
      }
    }
    else me.vx = me.vz = 0
    jumpReq = false
    // пол под ногами: ступени лестницы — шагом, с края второго этажа — падаем
    const floor = groundAt(me.x, me.z, me.y)
    if (!me.air) {
      if (floor >= me.y - STEP) me.y = floor
      else {
        me.air = true
        me.vy = 0
      }
    }
    if (me.air) {
      me.vy -= 16 * dt
      me.y += me.vy * dt
      // перекрытие над головой: в прыжке не проходим сквозь потолок
      const ceil = ceilingAt(me.x, me.z, me.y - me.vy * dt)
      if (me.vy > 0 && me.y + 1.85 > ceil) {
        me.y = ceil - 1.85
        me.vy = 0
      }
      if (me.vy <= 0 && me.y <= floor) {
        const drop = me.fallFrom != null ? me.fallFrom - floor : 0
        me.y = floor
        me.vy = 0
        sound.land(drop > 1.5 ? 0.75 : 0.45)
        camKick = Math.max(camKick, drop > 1.5 ? 0.8 : 0.35)
        land = drop > 1.5 ? 1.6 : 1
        me.air = false
      }
    }
    me.fallFrom = me.air ? Math.max(me.fallFrom ?? me.y, me.y) : null
    // камера по ступеням поднимается плавно, а не рывками
    me.ys = me.air || Math.abs(me.y - (me.ys ?? me.y)) > 0.8 ? me.y : me.ys + (me.y - me.ys) * Math.min(1, dt * 16)
    me.eye += ((me.crouch ? CROUCH_EYE : EYE) - me.eye) * Math.min(1, dt * 14)
    // выглядывание: не даём камере зайти в стену
    let lt = live ? (leanBtn || (keys.KeyE ? 1 : 0) - (keys.KeyQ ? 1 : 0)) : 0
    if (lt) {
      const rx = Math.cos(look.yaw),
        rz = -Math.sin(look.yaw)
      while (Math.abs(lt) > 0.05 && solidAt(me.x + rx * lt * LEAN * 1.25, me.z + rz * lt * LEAN * 1.25)) lt *= 0.7
    }
    me.lean += (lt - me.lean) * Math.min(1, dt * 9)
    land = Math.max(0, land - dt * 5)
    // шаги по пройденному пути: длина шага растёт со скоростью, присед — бесшумно
    {
      const v = Math.hypot(me.vx, me.vz)
      if (!me.air && v > 0.6) {
        me.stride = (me.stride || 0) + v * dt
        const len = 0.75 + v * 0.17
        if (me.stride > len) {
          me.stride = 0
          me.foot = -(me.foot || 1)
          if (!me.crouch) sound.step((v > 3.5 ? 0.3 : 0.18) * (0.9 + Math.random() * 0.2), me.foot * 0.12, 0.95 + Math.random() * 0.1)
        }
      } else me.stride = 0.5
    }
    // камера
    camKick = Math.max(0, camKick - dt * 6)
    {
      const k = Math.min(1, dt * 11)
      punch.p -= punch.p * k
      punch.y -= punch.y * k
    }
    shake = Math.max(0, shake - dt * 2.5)
    hurt = Math.max(0, hurt - dt * 0.9)
    heal = Math.max(0, heal - dt * 1.5)
    const bob = moving ? Math.sin(t * 0.0105) * 0.035 : 0,
      deathDrop = alive ? 0 : 1.05
    const lx = Math.cos(look.yaw) * me.lean * LEAN,
      lz = -Math.sin(look.yaw) * me.lean * LEAN
    cam.position.set(me.x + lx + (Math.random() - 0.5) * shake * 0.05, (me.ys ?? me.y) + me.eye + (me.air ? 0 : bob) - deathDrop - land * 0.08 - Math.abs(me.lean) * 0.07, me.z + lz)
    // отдача возвращается, когда перестаёшь стрелять
    if (performance.now() - recoil.last > 120) {
      const k = Math.min(1, dt * 5.5)
      recoil.p -= recoil.p * k
      recoil.y -= recoil.y * k
    }
    if (recoil.rezoom && performance.now() > recoil.rezoom) {
      recoil.rezoom = 0
      if (SNIPER(gun) && alive && nadeSel < 0) zoom = true
    }
    cam.rotation.set(
      look.pitch + recoil.p * VIEW_KICK + punch.p + camKick * 0.006 + (alive ? 0 : 0.25),
      look.yaw + recoil.y * VIEW_KICK + punch.y + (Math.random() - 0.5) * shake * 0.03,
      (moving ? Math.sin(t * 0.00525) * 0.006 : alive ? 0 : 0.35) - me.lean * 0.16,
    )
    if (zoom && !isKnife(gun) && alive) {
      // снайперки — оптика, автоматы и ПП — коллиматор с приближением, пистолеты — мушка
      const kd = ARSENAL[gun]?.kind
      fov = SNIPER(gun) ? (gun === 16 ? 26 : 20) : kd === "rifle" || kd === "heavy" ? 46 : kd === "smg" || kd === "shotgun" ? 52 : 58
      scope = SNIPER(gun) ? 1 : 0
    }
    // погиб в раунде — смотрим за живым товарищем (нажатие — следующий)
    let watch = null
    if (!alive && cfg.mode === "rounds" && deadT > 1.8) {
      const living = state.players.filter((p) => p && p.id !== myId && p.hp > 0 && !p.spec && others.get(p.id)?.snaps.length),
        mates = living.filter((p) => p.side === side),
        pool = mates.length ? mates : living
      if (pool.length) {
        let i = pool.findIndex((p) => p.id === specId)
        if (i < 0 || specNext) i = (i + 1) % pool.length
        specNext = false
        specId = pool[i].id
        watch = others.get(specId)
        const ip = interp(watch.snaps, performance.now() - 110),
          fx_ = -Math.sin(ip.yaw),
          fz_ = -Math.cos(ip.yaw),
          ey = (ip.y || 0) + 1.8
        let back = 2.6
        while (back > 0.6 && !clear3(ip.x, ey, ip.z, -fx_, -fz_, 0, back + 0.3)) back -= 0.25
        cam.position.set(ip.x - fx_ * back + Math.cos(ip.yaw) * 0.4, ey + 0.25, ip.z - fz_ * back - Math.sin(ip.yaw) * 0.4)
        cam.rotation.set(ip.pitch * 0.8 - 0.1, ip.yaw, 0)
        const p = state.players[specId]
        setText("specInfo", "НАБЛЮДЕНИЕ · " + (p.name || TEAM_NAME[p.side]) + " · " + p.hp + " HP · нажми — следующий")
      }
    }
    $("specInfo").hidden = !watch
    // остальные бойцы
    cam.updateMatrixWorld()
    frustum.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
    for (const [id, o] of others) {
      const p = state.players[id]
      if (!p) continue
      if (!o.ch || o.side !== p.side) {
        if (o.ch) {
          world.remove(o.ch.root)
          o.ch.dispose()
        }
        o.ch = new Character(p.side)
        o.side = p.side
        // на телефоне карта теней не обновляется — иначе тень бойца «застыла» бы на земле
        o.ch.root.traverse((m) => (m.castShadow = quality() === 2 && m.isMesh && !document.body.classList.contains("coarse")))
        world.add(o.ch.root)
      }
      o.ch.root.visible = !p.spec
      if (p.spec) {
        o.tag.style.display = "none"
        o.tagShow = false
        continue
      }
      const ip = interp(o.snaps, performance.now() - 110) || p
      // скорость — по снимкам (для шагов), даже если боец за кадром
      const vNow = o.ip ? Math.hypot(ip.x - o.ip.x, ip.z - o.ip.z) / Math.max(dt, 1e-3) : 0
      o.v = (o.v || 0) + (Math.min(8, vNow) - (o.v || 0)) * Math.min(1, dt * 7)
      o.ip = ip
      // за кадром анимацию не считаем — меньше нагрев
      _sphere.center.set(ip.x, (ip.y || 0) + 1, ip.z)
      // в воздухе ли боец: сравниваем с полом под ним (на втором этаже он не «летит»)
      const above = (ip.y || 0) - groundAt(ip.x, ip.z, ip.y || 0)
      p._air = above > 0.08
      if (frustum.intersectsSphere(_sphere)) {
        o.ch.root.visible = true
        o.ch.update(p, dt, time, tmp.set(ip.x, ip.y || 0, ip.z), ip.yaw, ip.pitch, ip.lean || 0)
      } else {
        o.ch.root.visible = false
        o.ch.first = true
      }
      // шаги чужих: по пройденному пути; шагом и в приседе — не слышно (как в CS)
      {
        const v = o.v
        if (v > 2.6 && !p.crouch && above < 0.05) {
          o.stride = (o.stride || 0) + v * dt
          if (o.stride > 0.75 + v * 0.17) {
            o.stride = 0
            const { pan, d } = panOf(ip.x, ip.z)
            if (d < 22) sound.step(0.42 * Math.pow(1 - d / 22, 1.6), pan, 0.95 + Math.random() * 0.1)
          }
        } else o.stride = 0
      }
      // имя над головой: своих видно всегда, врагов — только в прямой видимости
      const enemy = enemyOf(p),
        cx = cam.position.x,
        cz = cam.position.z,
        cy = cam.position.y,
        dx = ip.x - cx,
        dz = ip.z - cz,
        dist = Math.hypot(dx, dz)
      proj.set(ip.x, (ip.y || 0) + 2.12, ip.z).project(cam)
      // ники только у своих: противника ничто не подсвечивает
      const show = !enemy && p.hp > 0 && proj.z < 1 && Math.abs(proj.x) < 1.1 && Math.abs(proj.y) < 1.1 && dist > 1 && o !== watch
      if (o.tagShow !== show) {
        o.tagShow = show
        o.tag.style.display = show ? "" : "none"
      }
      if (show) {
        const txt = (enemy ? "" : "▼ ") + (p.name || TEAM_NAME[p.side])
        if (o.tag.textContent !== txt) o.tag.textContent = txt
        // сдвиг через transform: браузер не пересчитывает разметку страницы каждый кадр
        const tx = Math.round(((proj.x + 1) / 2) * W()),
          ty = Math.round(((1 - proj.y) / 2) * H())
        if (o.tagX !== tx || o.tagY !== ty) {
          o.tagX = tx
          o.tagY = ty
          o.tag.style.transform = "translate(" + tx + "px," + ty + "px) translate(-50%,-100%)"
        }
        if (o.tagSide !== p.side) {
          o.tagSide = p.side
          o.tag.style.left = o.tag.style.top = "0"
          o.tag.style.color = TEAM_COLOR[p.side]
          o.tag.classList.toggle("mate", !enemy)
        }
      }
    }
    // руки
    const rl = mine.reloading ? Math.min(1, (performance.now() - reloadStart) / 1000 / STATS[mine.weapon][3]) : -1
    vm.group.visible = scope === 0 && !watch
    if (throwT >= 0) throwT += dt
    vm.update({ dt, time, moving, reload: nadeSel >= 0 ? -1 : rl, zoom: zoom && !isKnife(gun) && nadeSel < 0, dyaw: look.dyaw, dpitch: look.dpitch, dead: !alive, throwT })
    look.dyaw *= 0.5
    look.dpitch *= 0.5
    // прицел
    const cone = spreadOf(gun, {
        spd: Math.hypot(me.vx, me.vz),
        air: me.air,
        crouch: me.crouch,
        ads: zoom,
        bloom: coolBloom(recoil.bloom, (performance.now() - recoil.last) / 1000),
      }),
      gap = Math.round(Math.min(90, CROSS.gap + (CROSS.dyn ? (Math.tan(cone) / Math.tan((cam.fov * Math.PI) / 360)) * (H() / 2) : 0)))
    if (gap !== lastGap) {
      lastGap = gap
      document.body.style.setProperty("--gap", gap + "px")
    }
    // перекрестие показывает, куда летят пули с учётом отдачи
    {
      const f = (H() / 2) / Math.tan((cam.fov * Math.PI) / 360),
        ay = Math.round(-Math.tan(recoil.p * (1 - VIEW_KICK) - punch.p) * f),
        ax = Math.round(-Math.tan(recoil.y * (1 - VIEW_KICK) - punch.y) * f),
        key = ax * 10000 + ay
      if (key !== lastAimOff) {
        lastAimOff = key
        $("aim").style.translate = ax + "px " + ay + "px"
      }
    }
    // в прицеле (красная точка, мушка) перекрестие не нужно
    $("aim").classList.toggle("hidden", scope > 0 || !alive || !!watch || (vm.t.ads > 0.6 && !isKnife(gun)))
    // миникарта — 20 раз в секунду, глазу хватает
    if (frameNo % 3 === 0) drawRadar(mine)
  }
  // гранаты и дым
  for (const m of nadeMeshes.values()) {
    if (m.userData.to) m.position.lerp(m.userData.to, Math.min(1, dt * 20))
    m.rotation.x += dt * 9
    m.rotation.z += dt * 5
  }
  let fog = 0
  for (const c of smokeClouds.values()) {
    c.age += dt
    c.left -= dt
    c.update(c.age, c.left, cam)
    const d = Math.hypot(cam.position.x - c.x, cam.position.z - c.z)
    fog = Math.max(fog, c.fade * Math.min(1, Math.max(0, (c.radius * 0.95 - d) / 1.2)) * (cam.position.y - c.group.position.y < 3.2 && cam.position.y > c.group.position.y - 0.3 ? 1 : 0))
  }
  const fogR = Math.round(fog * 50) / 50
  if (fogR !== lastFog) {
    lastFog = fogR
    $("smokeFog").style.opacity = fogR
  }
  blindT = Math.max(0, blindT - dt)
  const bl = blindDur ? Math.min(1, (blindT / blindDur) * 1.6) * Math.min(1, blindAmt * 1.4) : 0
  const blR = Math.round(bl * 50) / 50
  if (blR !== lastBlind) {
    lastBlind = blR
    $("blind").style.opacity = blR
  }
  // всплывающие подписи
  for (let i = labels.length - 1; i >= 0; i--) {
    const l = labels[i]
    l.life -= dt
    l.pos.y += dt * 0.9
    l.pos.x += l.vx * dt
    proj.copy(l.pos).project(cam)
    if (l.life <= 0 || proj.z > 1) {
      l.el.remove()
      labels.splice(i, 1)
      continue
    }
    l.el.style.left = ((proj.x + 1) / 2) * W() + "px"
    l.el.style.top = ((1 - proj.y) / 2) * H() + "px"
    l.el.style.opacity = Math.min(1, (l.life / l.max) * 2)
  }
  flashLight.intensity = Math.max(0, flashLight.intensity - dt * 160)
  fov = widen(fov)
  cam.fov += (fov - cam.fov) * Math.min(1, dt * 18)
  cam.updateProjectionMatrix()
  fx.setScale(renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360)))
  fx.update(dt, cam)
  // отрисовка
  const u = post.final.uniforms
  const myHp = state?.players[myId]?.hp ?? 100
  u.hurt.value = Math.min(0.85, hurt * 0.8 + (inGame && myHp <= 30 && myHp > 0 ? 0.18 + 0.12 * Math.sin(time * 6) : 0))
  u.heal.value = heal
  u.scope.value = scope
  u.exposure.value = 0.95
  u.bloom.value = post.skipBloom ? 0 : quality() === 2 ? 0.75 : 0.6
  const d0 = performance.now()
  PERF.logic = PERF.logic * 0.95 + (d0 - f0) * 0.05
  if (quality() > 0) {
    post.begin()
    renderer.render(world, cam)
    post.bloomPass()
    renderer.clearDepth()
    renderer.render(overlay, handCam)
    post.end()
  } else {
    renderer.setRenderTarget(null)
    renderer.clear()
    renderer.render(world, cam)
    renderer.clearDepth()
    renderer.render(overlay, handCam)
  }
  PERF.draw = PERF.draw * 0.95 + (performance.now() - d0) * 0.05
}
await step("Почти готово…", 95)
renderer.compile(world, cam)
// заранее собираем шейдеры оружия и скинов, чтобы не было фризов при первом выстреле
// и все текстуры сразу грузим в видеокарту — иначе дом «фризит», когда впервые попадает в кадр
{
  const texs = new Set()
  for (const sc of [world, overlay])
    sc.traverse((o) => {
      for (const m of o.material ? [].concat(o.material) : []) for (const k in m) if (m[k]?.isTexture) texs.add(m[k])
    })
  for (const tx of texs)
    try {
      renderer.initTexture(tx)
    } catch {}
}
setTimeout(async () => {
  const tmp = new T.Group()
  for (let i = 0; i < 5; i++) tmp.add(item(i, skin))
  tmp.add(grenadeMesh(0), grenadeMesh(1))
  // бойцы обеих команд и облако дыма — их шейдеры тоже собираем заранее
  const chars = [new Character(0), new Character(1)]
  for (const c of chars) tmp.add(c.root)
  tmp.position.set(0, -50, 0)
  world.add(tmp)
  const smoke = new SmokeCloud(world, 0, 0, -400)
  try {
    await (renderer.compileAsync ? renderer.compileAsync(world, cam) : renderer.compile(world, cam))
    await (renderer.compileAsync ? renderer.compileAsync(overlay, handCam) : renderer.compile(overlay, handCam))
  } catch {}
  world.remove(tmp)
  smoke.dispose()
  for (const c of chars) c.dispose()
}, 1500)
requestAnimationFrame(frame)
$("home").hidden = false
$("loader").classList.add("out")
setTimeout(() => $("loader").remove(), 700)
window.__sirocco = { get net() { return net }, PERF, DYN, post, overlay, handCam, quality, recoil, punch, sound, throwNade, dbg: () => ({ others, myId, now: performance.now() }), world, cam, state: () => state, me, look, vm, renderer, equip, onShot, ticker, others, get myId() { return myId }, set fire(v) { fire = v }, reload: () => reloadSeq++, zoom: (v) => (zoom = v) }

if ("serviceWorker" in navigator && !["localhost", "127.0.0.1"].includes(location.hostname))
  navigator.serviceWorker.register("sw.js").catch(() => {})
// пришла новая версия — перезагружаемся в меню; в бою — после выхода из матча
if ("serviceWorker" in navigator) {
  let reloaded = false
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloaded || !navigator.serviceWorker.controller) return
    if (!inGame) {
      reloaded = true
      location.reload()
    } else if (!updateReady) {
      updateReady = true
      toast("Новая версия скачана — применится после выхода в меню")
    }
  })
  // вернулись в игру из фона — проверяем, нет ли новой версии
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {})
  })
}
