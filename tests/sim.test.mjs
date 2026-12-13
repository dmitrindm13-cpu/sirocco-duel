// node --test tests/
import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  Room,
  setWalls,
  blocked,
  clear,
  spawn,
  STATS,
  WIN,
} from "../public/sim.js"

setWalls(JSON.parse(readFileSync(new URL("../public/map.json", import.meta.url))))

function duel() {
  const room = new Room(() => 0.1)
  const a = room.join(0, 1, "A", 0)
  const b = room.join(1, 0, "B", 0)
  return { room, a, b }
}

test("укрытия блокируют выстрел", () => {
  const { room, a, b } = duel()
  assert.ok(blocked(0, 0))
  assert.equal(clear(0, 19, 0, -1, 38), false)
  a.weapon = 0
  a.fire = true
  room.tick(4)
  assert.equal(b.hp, 100)
  assert.equal(a.ammo[0], 29)
})

test("матч до пяти побед и сброс", () => {
  const { room, a, b } = duel()
  for (let n = 0; n < WIN; n++) {
    const now = 20 * n + 10
    a.x = b.x = 0
    a.z = 9
    b.z = 6
    a.yaw = 0
    a.pitch = 0
    a.weapon = 4
    a.fire = true
    for (const t of [0, 0.3, 0.6]) room.tick(now + t)
    assert.equal(b.hp, 0)
    assert.equal(a.score, n + 1)
    assert.equal(room.winner, 0)
    room.tick(now + 7)
    assert.equal(b.hp, 100)
  }
  assert.equal(a.score, 0)
})

test("хедшот наносит больше урона", () => {
  const { room, a, b } = duel()
  a.x = b.x = 0
  a.z = 9
  b.z = 6
  a.weapon = 4
  a.fire = true
  a.yaw = 0
  a.pitch = Math.atan(0.2 / 3) // на 3 м выше на 0.2 → голова
  room.tick(10)
  assert.equal(b.hp, 0)
  assert.equal(a.heads, 1)
})

test("промах мимо силуэта", () => {
  const { room, a, b } = duel()
  a.x = 0
  b.x = 0.6
  a.z = 9
  b.z = 6
  a.weapon = 4
  a.fire = true
  room.tick(10)
  assert.equal(b.hp, 100)
  assert.equal(a.seq, 1)
})

test("перезарядка", () => {
  const { a } = duel()
  a.weapon = 4
  a.ammo[4] = 0
  a.refill(1)
  a.update(2)
  assert.equal(a.ammo[4], 0)
  a.update(3.2)
  assert.equal(a.ammo[4], STATS[4][2])
})

test("движение: стены и скорость проверяются хостом", () => {
  const { room, a } = duel()
  const now = 10
  room.tick(now)
  // нормальный шаг принимается
  a.moved = now
  a.control({ x: 0, z: 18.8, yaw: 0, pitch: 0, weapon: 0, round: room.round }, now + 0.05, room)
  assert.equal(a.z, 18.8)
  // телепорт отклоняется
  a.control({ x: 0, z: 5, yaw: 0, pitch: 0, weapon: 0, round: room.round }, now + 0.1, room)
  assert.equal(a.z, 18.8)
  // в стену нельзя
  assert.ok(blocked(0, 22))
  // чужой раунд игнорируется
  a.control({ x: 0, z: 18.6, yaw: 0, pitch: 0, weapon: 0, round: room.round + 1 }, now + 0.15, room)
  assert.equal(a.z, 18.8)
})

test("точки появления свободны и не дают выйти за карту", () => {
  for (const side of [0, 1]) {
    const s = spawn(side)
    assert.equal(blocked(s.x, s.z), false)
    assert.equal(blocked(0, s.z + (side ? -3.2 : 3.2)), true)
  }
})

test("выход соперника сбрасывает счёт", () => {
  const { room, a, b } = duel()
  a.score = 3
  room.leave(1)
  assert.equal(a.score, 0)
  assert.equal(room.players[1], null)
  const s = room.tick(20)
  assert.equal(s.players[1], null)
})

test("присед: выстрел на уровне головы стоящего проходит над сидящим", () => {
  const { room, a, b } = duel()
  a.x = b.x = 0
  a.z = 9
  b.z = 6
  a.weapon = 4
  a.fire = true
  a.yaw = 0
  a.pitch = Math.atan(0.2 / 3)
  b.crouch = true
  room.tick(10)
  assert.equal(b.hp, 100)
})

test("выглядывание сдвигает корпус цели вбок", () => {
  const { room, a, b } = duel()
  a.x = 0
  b.x = 0.5
  a.z = 9
  b.z = 6
  b.yaw = Math.PI
  a.weapon = 4
  a.fire = true
  room.tick(10)
  assert.equal(b.hp, 100)
  b.lean = 1 // смотрит на +z, выглядывает вправо → смещение в −x
  a.delay = 0
  room.tick(11)
  assert.ok(b.hp < 100)
})

test("урон по частям тела", () => {
  const shot = (aimY) => {
    const { room, a, b } = duel()
    a.x = b.x = 0
    a.z = 9
    b.z = 6
    a.weapon = 0 // AK, 27
    a.fire = true
    a.yaw = 0
    a.pitch = Math.atan((aimY - 1.5) / 3)
    room.tick(10)
    return [100 - b.hp, a.zone]
  }
  assert.deepEqual(shot(1.7), [68, "head"])
  assert.deepEqual(shot(1.3), [27, "chest"])
  assert.deepEqual(shot(0.95), [34, "belly"])
  assert.deepEqual(shot(0.5), [20, "legs"])
})

test("гранаты: одна дымовая и одна слеповая на раунд, слеповая ослепляет", () => {
  const { room, a, b } = duel()
  room.tick(10)
  a.x = 0
  a.z = 9
  b.x = 0
  b.z = 4
  a.yaw = 0
  a.pitch = -0.1
  b.yaw = Math.PI // смотрит на a
  b.pitch = 0
  a.nades = [1, 1] // куплены
  a.control({ x: 0, z: 9, yaw: 0, pitch: -0.1, weapon: 0, round: room.round, flashN: 1 }, 10.01, room)
  assert.equal(a.nades[1], 0)
  assert.equal(room.nadesInAir.length, 1)
  a.control({ x: 0, z: 9, yaw: 0, pitch: -0.1, weapon: 0, round: room.round, flashN: 2 }, 10.02, room)
  assert.equal(room.nadesInAir.length, 1) // второй нет
  for (let t = 10.04; t < 12; t += 0.02) room.tick(t)
  assert.equal(room.nadesInAir.length, 0)
  assert.ok(b.blindSeq >= 1 && b.blindAmt > 0.3)
  a.control({ x: 0, z: 9, yaw: 0, pitch: 0, weapon: 0, round: room.round, flashN: 2, smokeN: 1 }, 12.02, room)
  for (let t = 12.04; t < 14.5; t += 0.02) room.tick(t)
  assert.equal(room.smokes.length, 1)
})

test("бой насмерть: возрождение и победа по лимиту", async () => {
  const { Room: R } = await import("../public/sim.js")
  const room = new R(() => 0.1, { mode: "dm", win: 2 })
  const a = room.join(0, 0, "A", 0)
  const b = room.join(1, 0, "B", 0)
  for (let n = 0; n < 2; n++) {
    const t = 10 + n * 5
    room.tick(t)
    a.x = b.x = 0
    a.z = 9
    b.z = 6
    a.yaw = 0
    a.pitch = Math.atan(0.2 / 3)
    a.weapon = 1 // AWP
    a.delay = 0
    a.fire = true
    room.tick(t + 0.02)
    a.fire = false
    assert.equal(b.hp, 0)
    assert.equal(a.score, n + 1)
    room.tick(t + 2)
    if (n === 0) {
      assert.equal(b.hp, 100) // возродился, раунд не начинался заново
      assert.equal(b.life, 1)
      assert.equal(room.winner, -1)
    }
  }
  assert.equal(room.winner, 0)
})

test("режим «только ножи» не даёт взять автомат", async () => {
  const { Room: R } = await import("../public/sim.js")
  const room = new R(() => 0.1, { arms: "knives" })
  const a = room.join(0, 0, "A", 0)
  room.join(1, 0, "B", 0)
  assert.equal(a.weapon, 2)
  a.control({ x: a.x, z: a.z, yaw: 0, pitch: 0, weapon: 0, round: room.round }, 5, room)
  assert.equal(a.weapon, 2)
  a.control({ x: a.x, z: a.z, yaw: 0, pitch: 0, weapon: 3, round: room.round }, 5.1, room)
  assert.equal(a.weapon, 3)
})

test("дома: можно войти в дверь, окно простреливается, подоконник — нет", async () => {
  const m = await import("../public/sim.js")
  const map = JSON.parse(readFileSync(new URL("../public/map.json", import.meta.url)))
  m.setWalls(m.expandMap(map))
  const [x, z, w, d] = map[9] // дом D: −11, 2, 6×5
  assert.equal(m.blocked(x, z), false) // внутри свободно
  // дверь на стороне x (дом шире по x → двери на сторонах z): проход через центр
  assert.equal(m.blocked(x, z - d / 2), false)
  // окно на боковой стене: луч на высоте 1.5 проходит, на высоте 0.5 — нет
  assert.equal(m.clear3(x - w / 2 - 2, 1.5, z, 1, 0, 0, 4), true)
  assert.equal(m.clear3(x - w / 2 - 2, 0.5, z, 1, 0, 0, 4), false)
  m.setWalls(map)
})

// ---------- до 6 игроков
async function squad(mode = "rounds", n = 6, win = 5) {
  const m = await import("../public/sim.js")
  const room = new m.Room(() => 0.3, { mode, win })
  const ps = []
  for (let i = 0; i < n; i++) ps.push(room.join(room.pickSide(i % 2), 0, "P" + i, 0, room.free()))
  return { room, ps, m }
}
// ставит стрелка a в 3 м перед целью b и стреляет
function aimAt(a, b, room, now, head = false) {
  b.x = a.x = 0
  b.z = 6
  a.z = 9
  a.yaw = 0
  a.pitch = head ? Math.atan(0.2 / 3) : 0
  a.weapon = 1 // AWP
  a.delay = 0
  a.fire = true
  room.tick(now)
  a.fire = false
}

test("6 игроков: команды 3 на 3, седьмому места нет", async () => {
  const { room, ps } = await squad()
  assert.deepEqual(ps.map((p) => p.side), [0, 1, 0, 1, 0, 1])
  assert.deepEqual(ps.map((p) => p.id), [0, 1, 2, 3, 4, 5])
  assert.equal(room.free(), -1)
  // все стоят на разных точках своей базы
  const spots = new Set(ps.map((p) => p.x + ":" + p.z))
  assert.equal(spots.size, 6)
  for (const p of ps) assert.equal(p.z, p.side ? -19 : 19)
})

test("пуля попадает в ближайшего врага, своих не ранит", async () => {
  const { room, ps } = await squad()
  room.tick(5)
  const [a, b, c, d] = ps // a, c — команда 0; b, d — команда 1
  for (const p of ps) p.x = 40 // убираем остальных с линии
  a.x = b.x = c.x = d.x = 0
  a.z = 9
  c.z = 8 // свой — прямо перед стрелком
  b.z = 6 // ближний враг
  d.z = 4 // дальний враг
  a.yaw = 0
  a.pitch = 0
  a.weapon = 4
  a.fire = true
  room.tick(5.1)
  assert.equal(c.hp, 100)
  assert.ok(b.hp < 100)
  assert.equal(d.hp, 100)
  assert.equal(a.hitTo, b.id)
})

test("раунд кончается, когда выбита вся команда", async () => {
  const { room, ps } = await squad("rounds", 4)
  room.tick(5)
  const [a, b, , d] = ps
  aimAt(a, b, room, 5.1, true)
  assert.equal(b.hp, 0)
  assert.equal(room.winner, -1) // у команды 1 ещё жив d
  aimAt(a, d, room, 6.5, true)
  assert.equal(d.hp, 0)
  assert.equal(room.winner, 0)
  assert.deepEqual(room.teams, [1, 0])
  assert.equal(a.score, 2) // два убийства
  room.tick(10)
  assert.ok(ps.every((p) => p.hp === 100)) // новый раунд, все живы
})

test("командный бой: возрождение и победа по убийствам команды", async () => {
  const { room, ps } = await squad("tdm", 4, 2)
  room.tick(5)
  const [a, b, c, d] = ps
  aimAt(a, b, room, 5.1, true)
  assert.equal(room.teams[0], 1)
  room.tick(7)
  assert.equal(b.hp, 100) // возродился
  aimAt(c, d, room, 8, true)
  assert.equal(room.teams[0], 2)
  assert.equal(room.winner, 0)
})

test("каждый за себя: бьют все по всем", async () => {
  const { room, ps } = await squad("dm", 3, 1)
  room.tick(5)
  const [a, , c] = ps
  assert.equal(a.side, c.side) // одна команда по цвету, но всё равно враги
  aimAt(a, c, room, 5.1, true)
  assert.equal(c.hp, 0)
  assert.equal(room.winner, a.id)
})

test("зашёл посреди раунда — ждёт следующего", async () => {
  const { room, ps } = await squad("rounds", 2)
  room.tick(5)
  const late = room.join(room.pickSide(0), 0, "L", 6, room.free())
  assert.equal(late.hp, 0)
  assert.equal(late.spec, true)
  const [a, b] = ps
  const foe = late.side === b.side ? b : a
  const shooter = foe === b ? a : b
  aimAt(shooter, foe, room, 6.2, true)
  assert.notEqual(room.winner, -1)
  room.tick(10)
  assert.equal(late.hp, 100)
  assert.equal(late.spec, false)
})

test("ушёл игрок — команды выравниваются, без соперников — разминка", async () => {
  const { room, ps } = await squad("rounds", 4)
  room.leave(1)
  room.leave(3) // в команде 1 никого — 2 на 0
  assert.equal(room.count(0), 1)
  assert.equal(room.count(1), 1)
  assert.ok(room.viable())
  room.leave(0)
  assert.equal(room.viable(), false)
  assert.equal(room.start, 0)
})

test("своя слеповая перед собой ослепляет, отвернулся — почти нет", async () => {
  const m = await import("../public/sim.js")
  const blindOf = (turn) => {
    const room = new m.Room(() => 0.5)
    const a = room.join(0, 0, "A", 0)
    room.join(1, 0, "B", 0)
    room.tick(5)
    a.x = 0
    a.z = 9
    a.yaw = 0
    a.pitch = -0.1
    a.nades = [1, 1]
    a.control({ x: 0, z: 9, yaw: 0, pitch: -0.1, weapon: 0, round: room.round, flashN: 1 }, 5.01, room)
    a.yaw = turn
    for (let t = 5.04; t < 7; t += 0.02) room.tick(t)
    return a.blindAmt || 0
  }
  assert.ok(blindOf(0) > 0.6) // смотрит на вспышку
  assert.ok(blindOf(Math.PI) < 0.25) // отвернулся
})

test("разброс: стоя точно, на бегу и в прыжке — мимо, AWP без прицела неточен", async () => {
  const { spreadOf } = await import("../public/sim.js")
  assert.ok(spreadOf(0, {}) < 0.006)
  assert.ok(spreadOf(0, { spd: 4.6 }) > 0.04)
  assert.ok(spreadOf(0, { air: true }) > 0.1)
  assert.ok(spreadOf(0, { crouch: true }) < spreadOf(0, {}))
  assert.ok(spreadOf(1, { ads: true }) < 0.001)
  assert.ok(spreadOf(1, {}) > 0.05)
  assert.equal(spreadOf(2, { spd: 5 }), 0) // нож
})

test("очередь из AK разлетается сильнее одиночного", async () => {
  const m = await import("../public/sim.js")
  let r = 0
  const room = new m.Room(() => ((r = (r * 9301 + 49297) % 233280), r / 233280))
  const a = room.join(0, 0, "A", 0)
  room.join(1, 0, "B", 0)
  room.tick(5)
  a.fire = true
  const offs = []
  for (let k = 0; k < 15; k++) {
    a.delay = 0
    room.tick(5.1 + k * 0.1)
    offs.push(Math.hypot(...a.sd))
  }
  const first = offs[0],
    late = offs.slice(8).reduce((x, y) => x + y, 0) / 7
  assert.ok(first < 0.005)
  assert.ok(late > first * 2)
})

test("компенсация задержки: попадание туда, где цель была на экране стрелка", async () => {
  const m = await import("../public/sim.js")
  const room = new m.Room(() => 0.5)
  const a = room.join(0, 0, "A", 0)
  const b = room.join(1, 0, "B", 0)
  room.tick(5)
  a.x = 0
  a.z = 9
  a.yaw = 0
  a.pitch = 0
  a.weapon = 1
  a.ads = true
  // b стоял в прицеле, а потом за 0.2 с ушёл на 2 м в сторону
  b.x = 0
  b.z = 5
  for (let t = 5.02; t <= 5.2; t += 0.02) room.tick(t)
  b.x = 2
  for (let t = 5.22; t <= 5.4; t += 0.02) room.tick(t)
  a.lag = 0.3 // стрелок видел b ещё на старом месте
  a.delay = 0
  a.fire = true
  room.tick(5.42)
  assert.ok(b.hp < 100)
})

test("нож в спину убивает сразу, в лицо — нет", async () => {
  const m = await import("../public/sim.js")
  const hit = (yawB) => {
    const room = new m.Room(() => 0.5)
    const a = room.join(0, 0, "A", 0)
    const b = room.join(1, 0, "B", 0)
    room.tick(5)
    a.x = b.x = 0
    a.z = 7.2
    b.z = 6
    a.yaw = 0
    a.pitch = Math.atan(-0.2 / 1.2)
    b.yaw = yawB
    a.weapon = 2
    a.delay = 0
    a.fire = true
    room.tick(5.1)
    return b.hp
  }
  assert.equal(hit(0), 0) // b смотрит от a (−z) — удар в спину
  assert.ok(hit(Math.PI) > 0) // b смотрит на a
})


// ---------- закупка и деньги
function ecoDuel() {
  return import("../public/sim.js").then((m) => {
    const room = new m.Room(() => 0.5)
    const a = room.join(0, 0, "A", 0)
    const b = room.join(1, 0, "B", 0)
    return { m, room, a, b }
  })
}
let buyN = 0
const buy = (p, id, room, now) => p.control({ x: p.x, z: p.z, yaw: p.yaw, pitch: 0, weapon: p.weapon, round: room.round, buyN: ++buyN, buy: id }, now, room)

test("старт: $800, пистолет команды и нож, AK не по карману", async () => {
  const { room, a, b } = await ecoDuel()
  assert.equal(a.money, 800)
  assert.equal(a.secondary, 5) // Glock у «Прилива»
  assert.equal(b.secondary, 7) // USP-S у «Искры»
  assert.equal(a.weapon, 5)
  room.tick(1)
  buy(a, 0, room, 1)
  assert.equal(a.primary, -1)
  assert.equal(a.money, 800)
  buy(a, 4, room, 1.1) // Desert Eagle $700
  assert.equal(a.secondary, 4)
  assert.equal(a.money, 100)
  assert.equal(a.weapon, 4)
})

test("закупка только первые 15 секунд раунда", async () => {
  const { room, a } = await ecoDuel()
  room.tick(4) // раунд начался в 3
  buy(a, 102, room, 4)
  assert.equal(a.nades[0], 1)
  room.tick(19)
  buy(a, 103, room, 19)
  assert.equal(a.nades[1], 0)
  assert.equal(a.money, 500)
})

test("награда за убийство и деньги за раунд, выживший сохраняет оружие", async () => {
  const { room, a, b } = await ecoDuel()
  room.tick(4)
  a.money = 5000
  buy(a, 0, room, 4) // AK
  assert.equal(a.money, 2300)
  a.x = b.x = 0
  a.z = 9
  b.z = 6
  a.yaw = 0
  a.pitch = Math.atan(0.2 / 3)
  a.delay = 0
  a.fire = true
  for (const t of [5, 5.15, 5.3]) room.tick(t)
  a.fire = false
  assert.equal(b.hp, 0)
  // +300 за убийство из AK, +3250 за раунд
  assert.equal(a.money, 2300 + 300 + 3250)
  assert.equal(b.money, 800 + 1400)
  room.tick(9) // новый раунд
  assert.equal(a.primary, 0)
  assert.equal(a.weapon, 0)
  assert.equal(b.primary, -1)
})

test("броня снижает урон, шлем бережёт голову", async () => {
  const shot = async (armor, helmet, head) => {
    const { room, a, b } = await ecoDuel()
    room.tick(4)
    b.armor = armor
    b.helmet = helmet
    a.x = b.x = 0
    a.z = 9
    b.z = 6
    a.weapon = 0
    a.yaw = 0
    a.pitch = head ? Math.atan(0.2 / 3) : Math.atan(-0.2 / 3) // голова или грудь
    a.fire = true
    room.tick(5)
    return 100 - b.hp
  }
  assert.equal(await shot(0, 0, false), 27)
  assert.ok((await shot(1, 0, false)) < 27)
  assert.equal(await shot(1, 0, true), 68) // голова без шлема
  assert.ok((await shot(1, 1, true)) < 68)
})

test("дробовик: картечь вблизи убивает, издалека — слабо", async () => {
  const hit = async (dist) => {
    const { room, a, b } = await ecoDuel()
    room.tick(4)
    a.x = b.x = 0
    b.z = 9 - dist
    a.z = 9
    a.primary = 15
    a.weapon = 15
    a.yaw = 0
    a.pitch = 0
    a.ads = true
    a.fire = true
    room.tick(5)
    return 100 - b.hp
  }
  assert.ok((await hit(3)) >= 100)
  assert.ok((await hit(14)) < 60)
})

test("в командном бою покупки бесплатны в любой момент", async () => {
  const m = await import("../public/sim.js")
  const room = new m.Room(() => 0.5, { mode: "tdm" })
  const a = room.join(0, 0, "A", 0)
  room.join(1, 0, "B", 0)
  room.tick(40)
  assert.equal(a.primary, 0) // сразу с AK
  buy(a, 1, room, 40)
  assert.equal(a.primary, 1)
  assert.equal(a.weapon, 1)
  assert.equal(room.buyLeft(40), -1)
})
