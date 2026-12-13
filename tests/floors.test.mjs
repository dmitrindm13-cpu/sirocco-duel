// Вторые этажи, лестницы и умные боты.  node --test tests/
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { Room, setWalls, expandMap, slide, groundAt, blocked, clear3, STEP, FLOOR2, houseUpper } from "../public/sim.js"
import { navMesh, Bots } from "../public/ai.js"

const map = JSON.parse(readFileSync(new URL("../public/map.json", import.meta.url)))
setWalls(expandMap(map))

// идём как игрок: скольжение вдоль стен, ступени — шагом, с края — падаем
function walk(x, z, y, dx, dz, steps = 200, v = 0.05) {
  for (let i = 0; i < steps; i++) {
    ;[x, z] = slide(x, z, x + dx * v, z + dz * v, y)
    y = groundAt(x, z, y)
  }
  return { x, z, y }
}

test("по лестнице можно подняться на второй этаж всех четырёх домов", () => {
  for (const i of [4, 5, 9, 10]) {
    const st = houseUpper(map[i]).filter((b) => b[6] === "step")
    assert.equal(st.length, 10)
    const first = st[0],
      last = st[st.length - 1],
      dir = Math.sign(last[1] - first[1])
    // встаём перед первой ступенью и идём вверх
    const p = walk(first[0], first[1] - dir * 0.5, 0, 0, dir, 120)
    assert.ok(p.y >= FLOOR2 - 0.01, "дом " + i + ": поднялся только до " + p.y)
  }
})

test("ступени не выше шага, под перекрытием проходит человек", () => {
  const st = houseUpper(map[4]).filter((b) => b[6] === "step")
  for (let k = 1; k < st.length; k++) assert.ok(st[k][4] - st[k - 1][4] <= STEP)
  const slab = houseUpper(map[4]).filter((b) => b[6] === "slab")
  assert.ok(slab.length >= 2)
  for (const s of slab) assert.ok(s[5] >= 2.7, "низ перекрытия выше головы")
  // на первом этаже под перекрытием не упираешься в потолок
  assert.equal(blocked(-9.5, 14, 0), false)
})

test("с края проёма падаешь вниз, со второго этажа видно улицу через окно", () => {
  // над проёмом лестницы (дом 4) пол — ступени, а не перекрытие
  const g = groundAt(-5.4, 13.6, FLOOR2)
  assert.ok(g < FLOOR2 - 0.5 && g > 0.5)
  // окно второго этажа: луч от глаз (3 + 1.5) наружу не упирается в стену
  const st = houseUpper(map[4]).filter((b) => b[6] === "slab")[0]
  assert.ok(st)
  assert.equal(clear3(-8, FLOOR2 + 1.5, 15, 0, 1, 0, 3), true)
  // а сквозь пол второго этажа стрелять нельзя: снизу вверх под 45° луч упирается в перекрытие
  assert.equal(clear3(-9.5, 1.5, 12.2, 0, 1, 1, 3), false)
})

test("карта путей ботов связная и ведёт на второй этаж", () => {
  const N = navMesh()
  assert.ok(N.nx.length > 3000)
  assert.ok(N.up.length > 100, "есть точки на втором этаже")
  const reach = N.reach.reduce((a, b) => a + b, 0)
  assert.ok(reach / N.nx.length > 0.95)
})

test("боты заполняют команды до 3×3 и уступают место живым", () => {
  const room = new Room(Math.random, { mode: "tdm", bots: 2 })
  const ai = new Bots(room, 2)
  room.join(0, 0, "Я", 0, 0)
  ai.fill(0)
  assert.equal(room.list.length, 6)
  assert.equal(room.list.filter((p) => p.side === 0).length, 3)
  // заходит живой — бот уступает
  ai.makeRoom(1)
  assert.ok(room.free() >= 0)
  const guest = room.join(room.pickSide(1), 0, "Гость", 0, room.free())
  ai.fill(0)
  assert.equal(room.list.length, 6)
  assert.ok(room.players[guest.id] && !guest.bot)
  // выключили ботов — остались только люди
  ai.setLevel(0, 0)
  assert.equal(room.list.length, 2)
})

test("боты двигаются, стреляют и убивают", () => {
  const room = new Room(Math.random, { mode: "tdm", bots: 4 })
  const ai = new Bots(room, 4)
  room.join(0, 0, "Я", 0, 0)
  room.players[0].hp = 0 // зритель не мешает
  ai.fill(0)
  const start = room.list.map((p) => [p.x, p.z])
  let kills = 0
  for (let t = 0; t < 90; t += 0.02) {
    ai.step(4 + t)
    room.tick(4 + t)
    kills = room.list.reduce((s, p) => s + (p.score || 0), 0)
    if (kills >= 2) break
  }
  const moved = room.list.filter((p, i) => p.bot && Math.hypot(p.x - start[i][0], p.z - start[i][1]) > 1).length
  assert.ok(moved >= 3, "боты сдвинулись с места")
  assert.ok(kills >= 1, "за полторы минуты кто-то кого-то убил")
})
