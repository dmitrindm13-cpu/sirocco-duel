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
  a.fire = true
  room.tick(4)
  assert.equal(b.hp, 100)
  assert.equal(a.ammo[0], 23)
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
  a.update(3)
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
