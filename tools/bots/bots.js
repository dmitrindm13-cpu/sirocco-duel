// Боты-тестеры: настоящие сетевые игроки, бегают, уворачиваются и стреляют.
// Открыть: bots.html?code=1234&n=5
import { join, ticker } from "./net.js"
import { setWalls, expandMap, slide, clear3, blocked, STATS, speedOf } from "./sim.js"
import { brain } from "./brain.js"

const map = await (await fetch("map.json")).json()
setWalls(expandMap(map))
const qs = new URLSearchParams(location.search),
  code = qs.get("code"),
  n = +(qs.get("n") || 5),
  start = +(qs.get("start") || 0)
const names = ["Марк", "Тимур", "Лёха", "Саня", "Дэн", "Влад"],
  guns = (qs.get("guns") || "0,4,0,1,0,0").split(",").map(Number)
const bots = []
for (let i = start; i < start + n; i++) {
  const b = brain({ i, gun: guns[i % 6], walls: { slide, clear3, blocked, STATS, speedOf } })
  b.net = join({
    code,
    side: i % 2,
    skin: i % 6,
    name: names[i % 6],
    pid: "bot-" + i + "-" + Math.random().toString(36).slice(2),
    onState: (s) => (b.s = s),
    onEvent: (e) => {
      if (e.type === "open" || e.type === "back") b.id = e.id
      if (e.type === "error") b.error = e.error
    },
  })
  bots.push(b)
  await new Promise((r) => setTimeout(r, 700))
}
let last = performance.now()
ticker(() => {
  const now = performance.now(),
    dt = Math.min(0.1, (now - last) / 1000)
  last = now
  for (const b of bots) {
    const c = b.step(dt, now / 1000)
    if (c) b.net.send(c)
  }
}, 30)
setInterval(() => {
  document.getElementById("rows").innerHTML = bots
    .map((b) => {
      const p = b.s?.players[b.id]
      return `<tr class="t${p?.side}"><td>${b.name || b.i}</td><td>${b.id}</td><td>${p ? ["Прилив", "Искра"][p.side] : ""}</td><td>${p?.hp ?? ""}</td><td>${p?.score ?? ""}</td><td>${p?.deaths ?? ""}</td><td>${p?.seq ?? ""}</td><td>${b.error || ""}</td></tr>`
    })
    .join("")
  const s = bots[0]?.s
  if (s) document.getElementById("log").textContent = `Раунд ${s.round} · счёт ${s.teams?.join(" : ")} · победитель ${s.winner} · отсчёт ${s.wait}`
}, 300)
window.__bots = bots
