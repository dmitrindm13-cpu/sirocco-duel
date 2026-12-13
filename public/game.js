// SIROCCO — главный модуль: рендер, управление, сеть, интерфейс.
import * as T from "./three.js"
import { build } from "./city.js"
import { item, names, skins, pistols } from "./models.js"
import { Character, Viewmodel, loadSoldier } from "./character.js"
import { loadWeapons } from "./weapons.js"
import { effects, viewFlash, SmokeCloud, grenadeMesh } from "./effects.js"
import { sound } from "./audio.js"
import { Post } from "./post.js"
import { ARMS, normConfig, expandMap, clear3, setWalls, slide, STATS, isKnife, speedOf, EYE, CROUCH_EYE, LEAN, eyeOf, clear as lineClear, WIN } from "./sim.js"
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
for (const e of dialog.querySelectorAll("input,select")) {
  if (localStorage[e.id] != null) e.value = localStorage[e.id]
  e.addEventListener("input", () => {
    localStorage[e.id] = e.value
    settings()
  })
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
  const coarse = matchMedia("(pointer: coarse)").matches
  ROT = coarse && innerHeight > innerWidth
  document.body.classList.toggle("rot", ROT)
  const st = document.documentElement.style
  st.setProperty("--aw", W() + "px")
  st.setProperty("--ah", H() + "px")
  st.setProperty("--vw", W() / 100 + "px")
  st.setProperty("--vh", H() / 100 + "px")
  document.body.classList.toggle("short", H() <= 420)
}
layout()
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
  remote = null,
  remoteSide = -1
const me = { x: 0, z: 19, y: 0, vy: 0, vx: 0, vz: 0, crouch: false, eye: EYE, air: false, lean: 0 },
  snaps = [],
  look = { yaw: 0, pitch: 0, dyaw: 0, dpitch: 0 }
let Q = 1,
  FPS = 60,
  FOV = 72,
  frameNo = 0,
  lastGap = -1,
  lastFog = -1,
  lastBlind = -1
let clockOff = null,
  killSeen = null,
  cfg = normConfig()
function readConfig() {
  return normConfig({ mode: $("cfgMode").value, arms: $("cfgArms").value, win: +$("cfgWin").value, nades: $("cfgNades").checked })
}
// показываем в панели только разрешённое режимом оружие
function applyArms() {
  const allow = ARMS[cfg.arms] || ARMS.all
  ;[...$("inventory").children].forEach((b, k) => {
    const w = k === 4 ? 4 : k
    b.hidden = k < 5 ? !(k === 4 ? allow.some((x) => x >= 4) : allow.includes(w)) : !cfg.nades
  })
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
  ping = { t: 0, x: 0, z: 0 },
  moving = false,
  inGame = false,
  bannerTimer = 0,
  toastTimer = 0
$("name").value = localStorage.name || ""
for (const id of ["cfgMode", "cfgArms", "cfgWin"]) {
  if (localStorage[id]) $(id).value = localStorage[id]
  $(id).addEventListener("change", () => (localStorage[id] = $(id).value))
}
if (localStorage.cfgNades) $("cfgNades").checked = localStorage.cfgNades === "1"
$("cfgNades").addEventListener("change", () => (localStorage.cfgNades = $("cfgNades").checked ? "1" : "0"))

function settings() {
  const q = quality()
  // разрешение: на экранах Retina не рисуем в полные 2×, это тяжело для видеокарты
  renderer.setPixelRatio(Math.min(devicePixelRatio, [0.75, 1.1, 1.6][q]))
  post.setSamples([0, 2, 4][q])
  Q = q
  FPS = val("fps")
  FOV = val("fov")
  layout()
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
  handCam.updateProjectionMatrix()
  document.body.style.setProperty("--s", val("size") / 100)
  document.body.style.setProperty("--cross", $("color").value)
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
      dialog.showModal()
    }),
)
$("done").onclick = () => dialog.close()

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
  $("hudEdit").addEventListener("pointerdown", (e) => {
    if (e.target.closest(".bar")) return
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
    if (!drag) return
    const pp = P(e),
      x = Math.max(3, Math.min(97, (pp.x / W()) * 100 + drag.dx)),
      y = Math.max(5, Math.min(95, (pp.y / H()) * 100 + drag.dy))
    hudSave(drag.id, { x, y })
    $(drag.id).classList.add("sel")
  })
  $("hudEdit").addEventListener("pointerup", () => (drag = null))
  $("hudSize").addEventListener("input", () => {
    if (!hudSel) return
    hudSave(hudSel, { s: $("hudSize").value / 100 })
    $(hudSel).classList.add("sel")
  })
  $("hudReset").onclick = () => {
    localStorage.removeItem("hudLayout")
    applyLayout()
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
    b.onclick = () => fn(i)
    $(id).append(b)
  })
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
  showcase()
})
buttons(
  "swatches",
  skins.map(() => ""),
  (i) => {
    skin = i
    localStorage.skin = i
    showcase()
    if (inGame) equip(gun === 4 + selected ? 4 : Math.min(gun, 4), true)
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
pistols.forEach((v) => $("pistol").add(new Option(v, v)))
$("pistol").onchange = () => {
  selected = $("pistol").selectedIndex
  localStorage.pistol = selected
  choice = 4
  showcase()
}
$("picks").append($("pistol"))
buttons("inventory", [...names, "Дым", "Слеп"], (i) => equip(i))
;[...$("inventory").children].slice(5).forEach((b) => {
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
function equip(i, force = false) {
  // 5 — дымовая, 6 — слеповая: граната в руку
  if (i === 5 || i === 6) {
    const t = i - 5,
      mine = state?.players[side]
    if (!mine || !(mine.nades?.[t] > 0) || throwT >= 0) return
    nadeSel = t
    zoom = false
    $("zoom").classList.remove("on")
    active("inventory", i)
    vm.setWeapon("g" + t, skin, side)
    sound.pin()
    $("gunName").textContent = t ? "Слеповая" : "Дымовая"
    $("ammoNum").textContent = mine.nades[t]
    $("ammoMax").textContent = ""
    return
  }
  if (throwT >= 0) return
  if (i === 4) i += selected
  // режим матча может запрещать оружие
  const allow = ARMS[cfg.arms] || ARMS.all
  if (!allow.includes(i)) {
    if (!force) return
    i = allow[0] === 4 ? 4 + selected : allow[0]
  }
  if (i === gun && !force && nadeSel < 0) return
  nadeSel = -1
  gun = i
  zoom = false
  $("zoom").classList.remove("on")
  active("inventory", Math.min(4, i))
  vm.setWeapon(i, skin, side)
  if (!force) sound.draw(isKnife(i))
  $("gunName").textContent = i >= 4 ? pistols[i - 4] : names[i]
  $("aim").classList.toggle("knife", isKnife(i))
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
    enterGame()
  } else if (e.type === "guest") {
    toast(e.rejoin ? "Соперник вернулся" : "Соперник в игре!")
  } else if (e.type === "lost") {
    $("net").hidden = false
  } else if (e.type === "back") {
    $("net").hidden = true
  } else if (e.type === "left") {
    toast("Соперник вышел")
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
  $("wait").hidden = !net?.isHost
  $("net").hidden = true
  equip(0, true)
  vm.t.draw = 0
  clockOff = null
  snaps.length = 0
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
  if (remote) {
    world.remove(remote.root)
    remote.dispose()
    remote = null
  }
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
const link = () => location.origin + location.pathname + "?join=" + code
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(link())
    $("copy").textContent = "Скопировано ✓"
  } catch {
    prompt("Ссылка на матч", link())
  }
}
$("share").onclick = async () => {
  const text = "Заходи в дуэль SIROCCO! Код комнаты: " + code
  const tg = window.Telegram?.WebApp
  if (tg?.initData) {
    // ссылка на бота: он пришлёт другу кнопку «Войти в комнату»
    const url = "https://t.me/" + BOT + "?start=" + code
    tg.openTelegramLink("https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(text))
    return
  }
  if (navigator.share) {
    try {
      await navigator.share({ title: "SIROCCO", text, url: link() })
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
tgReady.then((tg) => {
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
function onShot(shooter, p, target, targetOld) {
  const mine = shooter === side,
    w = p.weapon,
    knife = isKnife(w),
    hitTarget = !!(target && targetOld && target.hp < targetOld.hp)
  const sl = (p.lean || 0) * LEAN,
    eye = mine ? V(me.x + Math.cos(p.yaw) * sl, me.y + me.eye, me.z - Math.sin(p.yaw) * sl) : V(p.x + Math.cos(p.yaw) * sl, (p.y || 0) + eyeOf(p), p.z - Math.sin(p.yaw) * sl),
    dir = dirOf(p.yaw, p.pitch, _d.clone())
  let end
  if (hitTarget) {
    const t = Math.max(0.3, (target.x - eye.x) * -Math.sin(p.yaw) + (target.z - eye.z) * -Math.cos(p.yaw))
    end = eye.clone().addScaledVector(dir, t / Math.max(0.2, Math.cos(p.pitch)))
    const head = end.y > (target.y || 0) + (target.crouch ? 0.95 : 1.45)
    fx.hit(end, dir, $("blood").selectedIndex === 0, head)
  } else if (!knife) {
    const r = raycast(eye, dir)
    end = eye.clone().addScaledVector(dir, r.t)
    if (r.n) fx.impact(end, r.n, r.n.y > 0.5 ? [0.78, 0.66, 0.5] : [0.85, 0.75, 0.62])
  }
  if (mine) {
    vm.shoot()
    camKick = Math.min(1.4, camKick + (w === 1 ? 1.4 : knife ? 0.2 : 0.55))
    sound.shot(w, 0.85, 0, 0)
    if (!knife) {
      vflash.visible = true
      vflash.rotation.z = Math.random() * 6.28
      vflash.scale.setScalar(w === 1 ? 1.5 : w >= 4 ? 0.8 : 1.1)
      setTimeout(() => (vflash.visible = false), 45)
      const e = vm.ejectWorld(_o)
      if (e) fx.shell(e, w < 2)
      flashLight.position.set(me.x, EYE + 0.1, me.z).addScaledVector(dir, 0.8)
      flashLight.intensity = 14
      // трассер из точки чуть справа-снизу от камеры
      if (end && Math.random() < (w === 0 || w === 10 ? 0.5 : 1)) {
        const from = cam.position.clone().addScaledVector(dir, 0.7)
        from.addScaledVector(V(Math.cos(look.yaw), 0, -Math.sin(look.yaw)), 0.12).y -= 0.12
        fx.tracer(from, end)
      }
    }
  } else {
    const { pan, d } = panOf(p.x, p.z)
    sound.shot(w, 1 / (1 + d * 0.085), pan, d)
    if (remote) {
      remote.kick = 1
      if (!knife) {
        const m = remote.muzzleWorld(_m)
        fx.muzzle(m, dir, w === 1)
        flashLight.position.copy(m)
        flashLight.intensity = 10
        if (end) fx.tracer(m, end)
      }
    }
    ping = { t: performance.now(), x: p.x, z: p.z }
  }
}
const ZONE = { head: "ГОЛОВА", chest: "ГРУДЬ", belly: "ЖИВОТ", arm: "РУКА", legs: "НОГИ" }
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
const tag = document.createElement("div")
tag.className = "tag"
$("labels").append(tag)

function onState(s) {
  const prev = state
  state = s
  const mine = s.players[side],
    other = s.players[1 - side]
  if (!mine) return
  const old = prev?.players[side],
    oldO = prev?.players[1 - side]
  if (other) {
    // снимки движения по часам отправителя: плавно, без ступенек
    const now = performance.now(),
      last = snaps[snaps.length - 1]
    if (!other.ts || !last || other.ts !== last.ts) {
      const est = now - (other.ts || now)
      // соперник перезашёл (часы сбросились) — пересчитываем поправку
      if (clockOff == null || Math.abs(est - clockOff) > 400) {
        clockOff = est
        snaps.length = 0
      } else clockOff = Math.min(est, clockOff + 1)
      if (!last || Math.hypot(last.x - other.x, last.z - other.z) > 3) snaps.length = 0
      snaps.push({ ts: other.ts, t: other.ts ? other.ts + clockOff : now, x: other.x, z: other.z, y: other.y || 0, yaw: other.yaw, pitch: other.pitch, lean: other.lean || 0 })
      while (snaps.length > 40) snaps.shift()
    }
  } else snaps.length = 0
  if (s.cfg && JSON.stringify(s.cfg) !== JSON.stringify(cfg)) {
    cfg = s.cfg
    applyArms()
  }
  // новый раунд или возрождение — встаём на точку появления
  if (s.round !== round || !old || (mine.life || 0) !== (old.life || 0)) {
    const first = round === -1
    round = s.round
    me.x = mine.x
    me.z = mine.z
    me.y = me.vy = 0
    me.air = false
    look.yaw = mine.yaw
    look.pitch = 0
    resetInput()
    nadeSel = -1
    equip(ARMS[cfg.arms][0], true)
    vm.t.draw = 0
    if (remote && (s.round !== round || !old)) remote.first = true
    if (old && (mine.life || 0) !== (old.life || 0)) {
      banner("В БОЙ!", "", "win", 900)
      heal = 1
    }
    if (!first && other) heal = 1
  } else if (Math.hypot(mine.x - me.x, mine.z - me.z) > 1.6) {
    me.x = mine.x
    me.z = mine.z
  }
  if (old && mine.seq > old.seq) onShot(side, mine, other, oldO)
  if (other && oldO && other.seq > oldO.seq) onShot(1 - side, other, mine, old)
  if (old && mine.hits > old.hits && other && oldO) hitmarker(mine.heads > old.heads, oldO.hp - other.hp, other, mine.zone)
  // гранаты: события (броски, отскоки, взрывы) и ослепление
  if (lastEv < 0) lastEv = s.ev?.length ? s.ev[s.ev.length - 1].seq : 0
  for (const e of s.ev || []) {
    if (e.seq <= lastEv) continue
    lastEv = e.seq
    const pp = e.x !== undefined ? panOf(e.x, e.z) : { pan: 0, d: 0 }
    if (e.k === "throw") {
      if (e.side !== side) sound.throwNade()
    } else if (e.k === "bounce") sound.bounce(Math.max(0.05, 0.7 - pp.d / 30), pp.pan)
    else if (e.k === "smoke") sound.smokePop(Math.max(0.1, 1 - pp.d / 40), pp.pan)
    else if (e.k === "flash") {
      flashLight.position.set(e.x, e.y + 0.3, e.z)
      flashLight.intensity = 260
      for (let i = 0; i < 24; i++)
        fx.glowP.spawn(e.x, e.y, e.z, (Math.random() - 0.5) * 8, Math.random() * 5, (Math.random() - 0.5) * 8, { life: 0.35, size: 0.12, color: [6, 6, 5, 1], gravity: 6 })
    }
  }
  if (mine.blind && (!old?.blind || mine.blind[0] !== old.blind[0])) {
    blindAmt = mine.blind[1]
    blindDur = mine.blind[2]
    blindT = blindDur
    const e = (s.ev || []).filter((x) => x.k === "flash").pop()
    sound.flashbang(1, e ? panOf(e.x, e.z).pan : 0, blindAmt)
  } else if ((s.ev || []).some((e) => e.k === "flash" && e.seq > (prev?.ev?.slice(-1)[0]?.seq ?? Infinity))) {
    const e = (s.ev || []).filter((x) => x.k === "flash").pop(),
      pp = panOf(e.x, e.z)
    sound.flashbang(Math.max(0.15, 1 - pp.d / 35), pp.pan, 0)
  }
  syncNades(s)
  if (old && mine.hp < old.hp) {
    hurt = Math.min(1, hurt + (old.hp - mine.hp) / 60 + 0.25)
    haptic("heavy")
    shake = 0.5
    sound.hurt()
    if (other) {
      const a = Math.atan2(other.x - me.x, other.z - me.z),
        rel = a - (look.yaw + Math.PI)
      const el = $("dmgdir")
      el.style.transform = "rotate(" + -rel + "rad)"
      el.style.transition = "none"
      el.style.opacity = 1
      void el.offsetWidth
      el.style.transition = "opacity 1.2s"
      el.style.opacity = 0
    }
    if (mine.hp <= 0) banner("ТЫ ПОВЕРЖЕН", cfg.mode === "dm" ? "возрождение…" : "", "lose", cfg.mode === "dm" ? 1500 : 0)
  }
  if (mine.reloading && !old?.reloading) {
    reloadStart = performance.now()
    sound.reload(mine.weapon, STATS[mine.weapon][3])
  }
  if (old && mine.ammo === 0 && !mine.reloading && fire && STATS[gun][2] && performance.now() % 400 < 30) sound.dry()
  // соперник вошёл / вышел
  if (other && !oldO) {
    $("wait").hidden = true
    toast((other.name || "Соперник") + " в игре!")
  }
  if (!other && oldO) {
    $("wait").hidden = !net?.isHost
    banner("СОПЕРНИК ВЫШЕЛ", "ждём возвращения", "", 2500)
  }
  // бой насмерть: сообщение об убийстве
  for (const e of s.ev || [])
    if (e.k === "kill" && e.seq > (killSeen ?? Infinity)) {
      if (e.by === side) {
        banner("+1", mine.score + " / " + cfg.win, "win", 900)
        sound.hitmark(true)
      }
    }
  killSeen = (s.ev || []).reduce((m, e) => Math.max(m, e.seq), killSeen ?? 0)
  // раунды
  if (other) {
    if (s.winner >= 0 && (!prev || prev.winner < 0)) {
      const won = s.winner === side,
        match = s.players[s.winner].score >= cfg.win
      if (match) {
        banner(won ? "ПОБЕДА!" : "ПОРАЖЕНИЕ", (won ? "Ты выиграл матч " : "Матч проигран ") + mine.score + " : " + other.score, won ? "win" : "lose", 4800)
        sound.sting(won)
        haptic(won ? "win" : "lose")
        if (won) confetti()
      } else {
        banner(won ? "РАУНД ТВОЙ" : "РАУНД ПРОИГРАН", mine.score + " : " + other.score, won ? "win" : "lose", 2300)
        sound.sting(won)
      }
    } else if (s.winner < 0 && s.wait !== prev?.wait) {
      if (s.wait > 0) {
        banner(String(s.wait), cfg.mode === "dm" ? "БОЙ НАСМЕРТЬ · ДО " + cfg.win : "РАУНД " + roundNo(s), "", 0)
        sound.beep(false)
      } else if (prev && prev.wait > 0) {
        banner("БОЙ!", cfg.mode === "dm" ? "" : "РАУНД " + roundNo(s), "win", 800)
        sound.beep(true)
      }
    }
  }
  hud(s, mine, other)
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
  for (const [x, z, age, left] of s.smokes || []) {
    const key = x.toFixed(1) + ":" + z.toFixed(1)
    keys.add(key)
    let c = smokeClouds.get(key)
    if (!c) {
      c = new SmokeCloud(world, x, 0, z)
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
    equip(5 + type)
    if (nadeSel !== type) return
    setTimeout(() => throwNade(), 250)
    return
  }
  const mine = state?.players[side]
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
const roundNo = (s) => (s.players[0]?.score || 0) + (s.players[1]?.score || 0) + 1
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
  if (cfg.mode === "dm" || W > 10) {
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
function hud(s, mine, other) {
  ;[...$("inventory").children].slice(5).forEach((el, k) => {
    const n = mine.nades?.[k] ?? 0
    let i = el.querySelector("i")
    if (!i) {
      el.textContent = k ? "Слеп" : "Дым"
      el.append((i = document.createElement("i")))
    }
    i.textContent = n
    el.classList.toggle("empty", !n)
  })
  const p0 = s.players[0],
    p1 = s.players[1]
  pips("p0", p0?.score || 0)
  pips("p1", p1?.score || 0)
  $("n0").textContent = p0 ? p0.name || "Прилив" : "—"
  $("n1").textContent = p1 ? p1.name || "Искра" : "—"
  $("round").textContent = !other ? "РАЗМИНКА" : cfg.mode === "dm" ? "НАСМЕРТЬ" : "РАУНД " + roundNo(s)
  $("hpNum").textContent = mine.hp
  $("hpBar").style.width = mine.hp + "%"
  $("hp").classList.toggle("low", mine.hp <= 30)
  if (nadeSel >= 0) return
  const cap = STATS[mine.weapon][2]
  $("ammoNum").textContent = mine.reloading ? "…" : cap ? mine.ammo : "∞"
  $("ammoMax").textContent = cap ? "/ " + cap : ""
}

// ---------- управление
function touch(id, start, move, end) {
  const el = $(id)
  let pid = null
  el.addEventListener("pointerdown", (e) => {
    if (pid !== null) return
    pid = e.pointerId
    el.setPointerCapture(pid)
    start(e)
  })
  el.addEventListener("pointermove", (e) => pid === e.pointerId && move(e))
  const stop = (e) => {
    if (pid === e.pointerId) {
      pid = null
      end(e)
    }
  }
  el.addEventListener("lostpointercapture", stop)
  el.addEventListener("pointercancel", stop)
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
const solidAt = (x, z) => solids.some(([a, b, w, d, , y0 = 0]) => y0 < 1.8 && Math.abs(x - a) < w / 2 + 0.12 && Math.abs(z - b) < d / 2 + 0.12)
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
function interp(at) {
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
function turn(dx, dy) {
  const f = val("sens") * 0.00085 * (zoom ? (gun === 1 ? 0.3 : 0.6) : 1)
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
    begin(e)
    if (e.pointerType === "mouse" && !document.pointerLockElement) {
      $("look").requestPointerLock?.()?.catch?.(() => {})
    }
  },
  drag,
  () => {},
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
  drag,
  () => {
    fire = false
    $("shoot").classList.remove("on")
  },
)
$("zoom").onclick = () => {
  if (isKnife(gun)) return
  zoom = !zoom
  $("zoom").classList.toggle("on", zoom)
}
$("refill").onclick = () => reloadSeq++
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
  if (e.code === "KeyG") throwNade(1)
  if (e.code === "KeyV") throwNade(0)
  if (e.code === "Space") {
    jumpReq = true
    e.preventDefault()
  }
  if (+e.key > 0 && +e.key <= 7) equip(+e.key - 1)
  if (e.code === "KeyF" && nadeSel >= 0) throwNade()
})
window.addEventListener("keyup", (e) => (keys[e.code] = 0))
function resetInput() {
  keys = {}
  crouchOn = false
  $("crouch")?.classList.remove("on")
  pulse = 0
  fire = zoom = false
  $("zoom").classList.remove("on")
  $("shoot").classList.remove("on")
  center()
}
window.addEventListener("blur", resetInput)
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
    yaw: +look.yaw.toFixed(4),
    pitch: +look.pitch.toFixed(4),
    weapon: gun,
    y: +me.y.toFixed(3),
    crouch: me.crouch,
    lean: +me.lean.toFixed(2),
    smokeN: nadeN[0],
    flashN: nadeN[1],
    ts: Math.round(performance.now()),
    fire: nadeSel < 0 && (fire || !!keys.KeyF || performance.now() < pulse),
    reload: reloadSeq,
    round,
  })
}, 30)

// ---------- радар
const radar = $("radar").getContext("2d")
function drawRadar(mine) {
  const k = 3.9,
    W = 160,
    H = 190
  radar.clearRect(0, 0, W, H)
  radar.save()
  radar.translate(W / 2, H / 2)
  if (side) radar.rotate(Math.PI)
  radar.fillStyle = "rgba(255,236,200,.55)"
  for (const [x, z, w, d, , y0 = 0] of solids) if (y0 < 1) radar.fillRect((x - w / 2) * k, (z - d / 2) * k, w * k, d * k)
  if (performance.now() - ping.t < 1300) {
    radar.fillStyle = "rgba(255,70,50," + (1 - (performance.now() - ping.t) / 1300) + ")"
    radar.beginPath()
    radar.arc(ping.x * k, ping.z * k, 5, 0, 7)
    radar.fill()
  }
  radar.translate(me.x * k, me.z * k)
  radar.rotate(-look.yaw)
  radar.fillStyle = side ? "#ff8a40" : "#47dcff"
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
const tmp = V(),
  proj = V()
function frame(t) {
  requestAnimationFrame(frame)
  if (t - last < 1000 / FPS - 1.5) return
  frameNo++
  if (Q === 2 && frameNo % 3 === 0) renderer.shadowMap.needsUpdate = true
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
      const w = handCam.aspect * 1.041,
        scale = Math.min(w * 0.47, 1.14) / [0.88, 1.2, 0.36, 0.34, 0.3][choice]
      hero.scale.setScalar(scale)
      hero.position.set(w * 0.2, 0.08 + 0.012 * Math.sin(time * 2), -1)
      hero.rotation.set(0.1, 0.25 * Math.sin(0.6 * time), 0.12)
    }
  } else {
    const mine = state.players[side],
      other = state.players[1 - side],
      alive = mine.hp > 0,
      live = alive && state.winner < 0 && (!other || state.wait === 0)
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
        sp = speedOf(gun) * (zoom ? (gun === 1 ? 0.5 : 0.7) : 1) * (me.crouch ? 0.45 : 1),
        // инерция: плавный разгон и торможение (~0.12 с)
        k = Math.min(1, dt * (me.air ? 2 : 11))
      me.vx += (dx * sp - me.vx) * k
      me.vz += (dz * sp - me.vz) * k
      const ox = me.x,
        oz = me.z
      ;[me.x, me.z] = slide(me.x, me.z, me.x + me.vx * dt, me.z + me.vz * dt)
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
    if (me.air || me.y > 0) {
      me.vy -= 16 * dt
      me.y += me.vy * dt
      if (me.y <= 0) {
        me.y = 0
        me.vy = 0
        if (me.air) {
          sound.land(0.45)
          camKick = Math.max(camKick, 0.35)
          land = 1
        }
        me.air = false
      }
    }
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
    if (moving && !me.air && t - lastStep > (zoom || me.crouch ? 520 : 340)) {
      sound.step(0.3 + Math.random() * 0.1, (Math.random() - 0.5) * 0.2)
      lastStep = t
    }
    // камера
    camKick = Math.max(0, camKick - dt * 6)
    shake = Math.max(0, shake - dt * 2.5)
    hurt = Math.max(0, hurt - dt * 0.9)
    heal = Math.max(0, heal - dt * 1.5)
    const bob = moving ? Math.sin(t * 0.0105) * 0.035 : 0,
      deathDrop = alive ? 0 : 1.05
    const lx = Math.cos(look.yaw) * me.lean * LEAN,
      lz = -Math.sin(look.yaw) * me.lean * LEAN
    cam.position.set(me.x + lx + (Math.random() - 0.5) * shake * 0.05, me.y + me.eye + (me.air ? 0 : bob) - deathDrop - land * 0.08 - Math.abs(me.lean) * 0.07, me.z + lz)
    cam.rotation.set(
      look.pitch + camKick * 0.02 + (alive ? 0 : 0.25),
      look.yaw + (Math.random() - 0.5) * shake * 0.03,
      (moving ? Math.sin(t * 0.00525) * 0.006 : alive ? 0 : 0.35) - me.lean * 0.16,
    )
    if (zoom && !isKnife(gun)) {
      fov = gun === 1 ? 20 : 52
      scope = gun === 1 ? 1 : 0
    }
    // соперник
    if (other) {
      if (!remote || remoteSide !== 1 - side) {
        if (remote) {
          world.remove(remote.root)
          remote.dispose()
        }
        remote = new Character(1 - side)
        remoteSide = 1 - side
        remote.root.traverse((o) => (o.castShadow = quality() === 2 && o.isMesh))
        world.add(remote.root)
      }
      remote.root.visible = true
      const ip = interp(performance.now() - 110) || other
      remote.update(other, dt, time, tmp.set(ip.x, ip.y || 0, ip.z), ip.yaw, ip.pitch, ip.lean || 0)
      // шаги соперника
      const rs = remote.vel.length()
      if (rs > 1 && t - lastRemoteStep > 340) {
        const { pan, d } = panOf(other.x, other.z)
        if (d < 18) sound.step(0.5 * (1 - d / 18), pan)
        lastRemoteStep = t
      }
      // имя над головой — только если видно
      const dx = other.x - me.x,
        dz = other.z - me.z,
        dist = Math.hypot(dx, dz)
      proj.set(other.x, 2.12, other.z).project(cam)
      const inSmoke = [...smokeClouds.values()].some((c) => {
        const t = Math.max(0, Math.min(1, ((c.x - me.x) * dx + (c.z - me.z) * dz) / (dist * dist || 1))),
          px = me.x + dx * t - c.x,
          pz = me.z + dz * t - c.z
        return c.fade > 0.3 && Math.hypot(px, pz) < (c.radius || 0) * 0.85
      })
      const visible = !inSmoke && other.hp > 0 && proj.z < 1 && Math.abs(proj.x) < 1.1 && Math.abs(proj.y) < 1.1 && dist > 1 && clear3(me.x, me.y + me.eye, me.z, dx / dist, dz / dist, ((other.y || 0) + 1.7 - me.y - me.eye) / dist, dist)
      tag.style.display = visible ? "" : "none"
      if (visible) {
        tag.textContent = other.name || (1 - side ? "Искра" : "Прилив")
        tag.style.left = ((proj.x + 1) / 2) * W() + "px"
        tag.style.top = ((1 - proj.y) / 2) * H() + "px"
        tag.style.color = 1 - side ? "#ffb48a" : "#8fe6ff"
      }
    } else {
      if (remote) remote.root.visible = false
      tag.style.display = "none"
    }
    // руки
    const rl = mine.reloading ? Math.min(1, (performance.now() - reloadStart) / 1000 / STATS[mine.weapon][3]) : -1
    vm.group.visible = scope === 0
    if (throwT >= 0) throwT += dt
    vm.update({ dt, time, moving, reload: nadeSel >= 0 ? -1 : rl, zoom: zoom && !isKnife(gun) && nadeSel < 0, dyaw: look.dyaw, dpitch: look.dpitch, dead: !alive, throwT })
    look.dyaw *= 0.5
    look.dpitch *= 0.5
    // прицел
    const spread = 6 + (moving ? 6 : 0) + camKick * 10 + (zoom ? -3 : 0)
    const gap = Math.round(spread)
    if (gap !== lastGap) {
      lastGap = gap
      document.body.style.setProperty("--gap", gap + "px")
    }
    $("aim").classList.toggle("hidden", scope > 0 || !alive)
    drawRadar(mine)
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
    fog = Math.max(fog, c.fade * Math.min(1, Math.max(0, (c.radius * 0.95 - d) / 1.2)) * (cam.position.y < 3.2 ? 1 : 0))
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
  cam.fov += (fov - cam.fov) * Math.min(1, dt * 18)
  cam.updateProjectionMatrix()
  fx.setScale(renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360)))
  fx.update(dt, cam)
  // отрисовка
  const u = post.final.uniforms
  u.hurt.value = Math.min(0.85, hurt * 0.8 + (state && state.players[side]?.hp <= 30 && state.players[side]?.hp > 0 ? 0.18 + 0.12 * Math.sin(time * 6) : 0))
  u.heal.value = heal
  u.scope.value = scope
  u.exposure.value = 0.95
  u.bloom.value = quality() === 2 ? 0.75 : 0.6
  if (quality() > 0) {
    post.begin()
    renderer.render(world, cam)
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
}
await step("Почти готово…", 95)
renderer.compile(world, cam)
// заранее собираем шейдеры оружия и скинов, чтобы не было фризов при первом выстреле
setTimeout(async () => {
  const tmp = new T.Group()
  for (let i = 0; i < 5; i++) tmp.add(item(i, skin))
  tmp.position.set(0, -50, 0)
  world.add(tmp)
  try {
    await (renderer.compileAsync ? renderer.compileAsync(world, cam) : renderer.compile(world, cam))
  } catch {}
  world.remove(tmp)
}, 1500)
requestAnimationFrame(frame)
$("home").hidden = false
$("loader").classList.add("out")
setTimeout(() => $("loader").remove(), 700)
window.__sirocco = { get net() { return net }, sound, throwNade, dbg: () => ({ snaps, clockOff, now: performance.now() }), world, cam, state: () => state, me, look, vm, renderer, equip, onShot, ticker, get remote() { return remote }, set fire(v) { fire = v }, reload: () => reloadSeq++, zoom: (v) => (zoom = v) }

if ("serviceWorker" in navigator && !["localhost", "127.0.0.1"].includes(location.hostname))
  navigator.serviceWorker.register("sw.js").catch(() => {})
// пришла новая версия — перезагружаемся, если не идёт матч
if ("serviceWorker" in navigator) {
  let reloaded = false
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!inGame && !reloaded && navigator.serviceWorker.controller) {
      reloaded = true
      location.reload()
    }
  })
}
