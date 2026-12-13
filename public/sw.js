// Офлайн-кэш PWA. При изменении файлов игры увеличивай VERSION.
const VERSION = "sirocco-edfc5e702c"
const FILES = [
  "./",
  "180.png",
  "192.png",
  "512-maskable.png",
  "512.png",
  "art/01_AK.jpg",
  "art/02_AWP.jpg",
  "art/03_M9.jpg",
  "art/04_Butterfly.jpg",
  "art/05_Deagle.jpg",
  "art/07_Gloves.jpg",
  "art/10_Sidearms.jpg",
  "assets/models/barrel_03.glb",
  "assets/models/ceramic_vase_01.glb",
  "assets/models/ceramic_vase_02.glb",
  "assets/models/outdoor_table_chair_set_01.glb",
  "assets/models/painted_wooden_bench.glb",
  "assets/models/planter_pot_clay.glb",
  "assets/models/potted_plant_04.glb",
  "assets/models/street_lamp_02.glb",
  "assets/models/wooden_crate_01.glb",
  "assets/sky.hdr",
  "assets/sky.jpg",
  "assets/soldier.glb",
  "assets/tex/blue_painted_planks/d.webp",
  "assets/tex/blue_painted_planks/n.webp",
  "assets/tex/blue_painted_planks/r.webp",
  "assets/tex/brown_planks_09/d.webp",
  "assets/tex/brown_planks_09/n.webp",
  "assets/tex/brown_planks_09/r.webp",
  "assets/tex/clay_roof_tiles_02/d.webp",
  "assets/tex/clay_roof_tiles_02/n.webp",
  "assets/tex/clay_roof_tiles_02/r.webp",
  "assets/tex/cobblestone_pavement/d.webp",
  "assets/tex/cobblestone_pavement/n.webp",
  "assets/tex/cobblestone_pavement/r.webp",
  "assets/tex/painted_plaster_wall/d.webp",
  "assets/tex/painted_plaster_wall/n.webp",
  "assets/tex/painted_plaster_wall/r.webp",
  "assets/tex/plastered_stone_wall/d.webp",
  "assets/tex/plastered_stone_wall/n.webp",
  "assets/tex/plastered_stone_wall/r.webp",
  "assets/tex/rustic_stone_wall/d.webp",
  "assets/tex/rustic_stone_wall/n.webp",
  "assets/tex/rustic_stone_wall/r.webp",
  "assets/tex/rusty_metal_02/d.webp",
  "assets/tex/rusty_metal_02/n.webp",
  "assets/tex/rusty_metal_02/r.webp",
  "assets/tex/white_stucco_02/d.webp",
  "assets/tex/white_stucco_02/n.webp",
  "assets/tex/white_stucco_02/r.webp",
  "assets/weapons/ak.glb",
  "assets/weapons/awp.glb",
  "assets/weapons/butterfly.glb",
  "assets/weapons/deagle.glb",
  "assets/weapons/m9.glb",
  "audio.js",
  "audio/big0.wav",
  "audio/big1.wav",
  "audio/gun_ak0.m4a",
  "audio/gun_ak1.m4a",
  "audio/gun_awp0.m4a",
  "audio/gun_awp1.m4a",
  "audio/gun_heavy0.m4a",
  "audio/gun_heavy1.m4a",
  "audio/gun_pistol0.m4a",
  "audio/gun_pistol1.m4a",
  "audio/gun_revolver0.m4a",
  "audio/gun_revolver1.m4a",
  "audio/gun_silent0.m4a",
  "audio/gun_silent1.m4a",
  "audio/gun_smg0.m4a",
  "audio/gun_smg1.m4a",
  "audio/knife2.m4a",
  "audio/knife5.m4a",
  "audio/knife9.m4a",
  "audio/mid0.wav",
  "audio/mid1.wav",
  "audio/nade_bounce.m4a",
  "audio/nade_flash0.m4a",
  "audio/nade_flash1.m4a",
  "audio/nade_hiss.m4a",
  "audio/nade_pin.m4a",
  "audio/nade_pop.m4a",
  "audio/reload_pistol.m4a",
  "audio/reload_rifle.m4a",
  "audio/short0.wav",
  "audio/short1.wav",
  "audio/step0.wav",
  "audio/step1.wav",
  "audio/step2.wav",
  "audio/step3.wav",
  "character.js",
  "city.js",
  "effects.js",
  "fonts/RussoOne-Regular.ttf",
  "game.js",
  "game.webmanifest",
  "index.html",
  "lib/jsm/GLTFLoader.js",
  "lib/jsm/RGBELoader.js",
  "lib/jsm/RoundedBoxGeometry.js",
  "lib/jsm/SkeletonUtils.js",
  "lib/jsm/meshopt_decoder.module.js",
  "lib/peerjs.min.js",
  "map.json",
  "merge.js",
  "models.js",
  "net.js",
  "post.js",
  "sim.js",
  "style.css",
  "textures.js",
  "three.js",
  "weapons.js",
]
self.addEventListener("install", (e) => {
  self.skipWaiting()
  // кэшируем по одному: если какой-то файл не скачался, остальные всё равно сохранятся
  e.waitUntil(caches.open(VERSION).then((c) => Promise.allSettled(FILES.map((f) => c.add(f)))))
})
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("sirocco-") && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
)
// Сначала сеть (свежая версия сразу), без сети или при долгом ответе — из кэша
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url)
  if (u.origin !== location.origin || e.request.method !== "GET") return
  e.respondWith(
    (async () => {
      const cache = await caches.open(VERSION)
      const net = fetch(e.request)
        .then((res) => {
          if (res.ok) cache.put(e.request, res.clone())
          return res
        })
        .catch(() => null)
      const timeout = new Promise((r) => setTimeout(() => r(null), 4000))
      const fresh = await Promise.race([net, timeout])
      if (fresh) return fresh
      const cached = await cache.match(e.request, { ignoreSearch: true })
      return cached || (await net) || Response.error()
    })(),
  )
})
