// Офлайн-кэш PWA. При изменении файлов игры увеличивай VERSION.
const VERSION = "sirocco-90682b83c0"
const FILES = [
  "./",
  "180.png",
  "192.png",
  "512-maskable.png",
  "512.png",
  "arsenal.js",
  "art/01_AK.jpg",
  "art/02_AWP.jpg",
  "art/03_M9.jpg",
  "art/04_Butterfly.jpg",
  "art/05_Deagle.jpg",
  "art/07_Gloves.jpg",
  "art/10_Sidearms.jpg",
  "assets/arms.glb",
  "assets/logo.jpg",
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
  "assets/splash.jpg",
  "assets/splash.webp",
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
  "assets/weapons/cz75.glb",
  "assets/weapons/deagle.glb",
  "assets/weapons/fiveseven.glb",
  "assets/weapons/glock.glb",
  "assets/weapons/m249.glb",
  "assets/weapons/m4.glb",
  "assets/weapons/m9.glb",
  "assets/weapons/mp5.glb",
  "assets/weapons/p250.glb",
  "assets/weapons/p90.glb",
  "assets/weapons/remington.glb",
  "assets/weapons/revolver.glb",
  "assets/weapons/scout.glb",
  "assets/weapons/usp.glb",
  "assets/weapons/uzi.glb",
  "audio.js",
  "audio/bf_flip0.m4a",
  "audio/bf_flip1.m4a",
  "audio/bf_flip2.m4a",
  "audio/bf_flip3.m4a",
  "audio/bf_lock0.m4a",
  "audio/bf_lock1.m4a",
  "audio/bf_lock2.m4a",
  "audio/foot0.m4a",
  "audio/foot1.m4a",
  "audio/foot2.m4a",
  "audio/foot3.m4a",
  "audio/foot4.m4a",
  "audio/foot5.m4a",
  "audio/gun_ak.m4a",
  "audio/gun_awp.m4a",
  "audio/gun_deagle.m4a",
  "audio/gun_heavy.m4a",
  "audio/gun_pistol.m4a",
  "audio/gun_revolver.m4a",
  "audio/gun_silent.m4a",
  "audio/gun_smg.m4a",
  "audio/kn_draw.m4a",
  "audio/kn_hit.m4a",
  "audio/kn_slash0.m4a",
  "audio/kn_slash1.m4a",
  "audio/kn_slash2.m4a",
  "audio/nade_bounce.m4a",
  "audio/nade_flash0.m4a",
  "audio/nade_flash1.m4a",
  "audio/nade_hiss.m4a",
  "audio/nade_pin.m4a",
  "audio/nade_pop.m4a",
  "audio/rl_ak_bolt.m4a",
  "audio/rl_ak_in.m4a",
  "audio/rl_ak_out.m4a",
  "audio/rl_awp_back.m4a",
  "audio/rl_awp_fwd.m4a",
  "audio/rl_p_in.m4a",
  "audio/rl_p_out.m4a",
  "audio/rl_p_slide.m4a",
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
