// «Мозг» тестового бота: ищет врага в прямой видимости, целится с задержкой
// и неточностью, уворачивается стрейфом, без врага — ходит по карте.
const EYE = 1.5
export function brain({ i, gun, walls }) {
  const { slide, clear3, blocked, STATS, speedOf } = walls
  const b = { i, gun, id: -1, s: null, x: 0, z: 0, yaw: 0, pitch: 0, round: -1, life: -1, wp: null, strafe: 1, strafeT: 0, seen: 0, reload: 0, smokeN: 0, flashN: 0, crouch: false, stuck: 0, jump: 0, y: 0, vy: 0 }
  const enemyOf = (s, me, p) => p && p.id !== me.id && (s.cfg.mode === "dm" || p.side !== me.side)
  const viable = (s) => {
    const ps = s.players.filter(Boolean)
    return s.cfg.mode === "dm" ? ps.length >= 2 : ps.some((p) => p.side === 0) && ps.some((p) => p.side === 1)
  }
  function waypoint(s, me) {
    // идём к ближайшему врагу с разбросом, иначе — в случайную свободную точку
    const foes = s.players.filter((p) => enemyOf(s, me, p) && p.hp > 0)
    for (let k = 0; k < 40; k++) {
      let x, z
      if (foes.length && Math.random() < 0.7) {
        const f = foes[Math.floor(Math.random() * foes.length)]
        x = f.x + (Math.random() - 0.5) * 12
        z = f.z + (Math.random() - 0.5) * 12
      } else {
        x = (Math.random() - 0.5) * 32
        z = (Math.random() - 0.5) * 40
      }
      if (Math.abs(x) < 17 && Math.abs(z) < 21 && !blocked(x, z)) return [x, z]
    }
    return [b.x, b.z]
  }
  b.step = (dt, now) => {
    const s = b.s
    if (!s || b.id < 0) return null
    const me = s.players[b.id]
    if (!me) return null
    if (s.round !== b.round || (me.life || 0) !== b.life) {
      b.round = s.round
      b.life = me.life || 0
      b.x = me.x
      b.z = me.z
      b.yaw = me.yaw
      b.wp = null
    }
    // хост поправил позицию (упёрлись в бочку и т.п.)
    if (Math.hypot(me.x - b.x, me.z - b.z) > 1.2) {
      b.stuck += dt
      if (b.stuck > 0.4) {
        b.x = me.x
        b.z = me.z
        b.wp = null
        b.stuck = 0
      }
    } else b.stuck = 0
    const live = me.hp > 0 && s.winner === -1 && (!viable(s) || s.wait === 0)
    let fire = false
    if (live) {
      let best = null
      for (const p of s.players) {
        if (!enemyOf(s, me, p) || p.hp <= 0 || p.spec) continue
        const dx = p.x - b.x,
          dz = p.z - b.z,
          d = Math.hypot(dx, dz) || 0.01,
          ty = (p.y || 0) + (p.crouch ? 0.9 : 1.25)
        if (d < 45 && clear3(b.x, EYE, b.z, dx / d, dz / d, (ty - EYE) / d, d) && (!best || d < best.d)) best = { p, dx, dz, d, ty }
      }
      let mx = 0,
        mz = 0
      if (best) {
        if (!b.seen) b.seen = now
        const want = Math.atan2(-best.dx, -best.dz),
          wantP = Math.atan((best.ty - EYE) / best.d),
          wobble = 0.045 * Math.sin(now * 2.7 + i * 1.3)
        let dy = want + wobble - b.yaw
        dy = Math.atan2(Math.sin(dy), Math.cos(dy))
        b.yaw += dy * Math.min(1, dt * 6)
        b.pitch += (wantP - b.pitch) * Math.min(1, dt * 6)
        // как живой игрок: остановился — очередь — уворот в сторону — снова очередь
        b.strafeT -= dt
        if (b.strafeT <= 0) {
          b.phase = b.phase === "shoot" ? "dodge" : "shoot"
          b.strafeT = b.phase === "shoot" ? 0.45 + Math.random() * 0.5 : 0.3 + Math.random() * 0.5
          if (b.phase === "dodge") b.strafe = Math.random() < 0.5 ? 1 : -1
          if (b.phase === "dodge" && Math.random() < 0.15) b.jump = 1
        }
        const still = b.phase === "shoot"
        fire = now - b.seen > 0.4 && Math.abs(dy) < 0.05 && (still || best.d < 7)
        b.ads = b.gun === 1 && still
        mx = still ? 0 : Math.cos(b.yaw) * b.strafe
        mz = still ? 0 : -Math.sin(b.yaw) * b.strafe
        if (!still && best.d > 15) {
          mx += -Math.sin(b.yaw) * 0.8
          mz += -Math.cos(b.yaw) * 0.8
        }
        b.crouch = still && i % 3 === 0 && best.d > 10
        if (s.cfg.nades && me.nades?.[1] > 0 && best.d > 9 && Math.random() < 0.003) b.flashN++
        if (s.cfg.nades && me.nades?.[0] > 0 && best.d > 12 && Math.random() < 0.002) b.smokeN++
      } else {
        b.seen = 0
        b.crouch = false
        b.ads = false
        if (!b.wp || Math.hypot(b.wp[0] - b.x, b.wp[1] - b.z) < 1.2) b.wp = waypoint(s, me)
        const dx = b.wp[0] - b.x,
          dz = b.wp[1] - b.z,
          d = Math.hypot(dx, dz) || 1
        mx = dx / d
        mz = dz / d
        let dy = Math.atan2(-dx, -dz) - b.yaw
        dy = Math.atan2(Math.sin(dy), Math.cos(dy))
        b.yaw += dy * Math.min(1, dt * 5)
        b.pitch *= 0.9
      }
      const ml = Math.hypot(mx, mz)
      if (ml > 0.01) {
        const sp = speedOf(b.gun) * (b.crouch ? 0.45 : 1) * 0.92,
          ox = b.x,
          oz = b.z
        ;[b.x, b.z] = slide(b.x, b.z, b.x + (mx / ml) * sp * dt, b.z + (mz / ml) * sp * dt)
        if (Math.hypot(b.x - ox, b.z - oz) < sp * dt * 0.3) {
          b.wp = null
          b.strafe = -b.strafe
        }
      }
      // прыжок
      if (b.jump && b.y === 0) {
        b.vy = 4.3
        b.jump = 0
      }
      if (b.y > 0 || b.vy > 0) {
        b.vy -= 16 * dt
        b.y = Math.max(0, b.y + b.vy * dt)
        if (b.y === 0) b.vy = 0
      }
      if (me.ammo === 0 && STATS[me.weapon][2] && !me.reloading) b.reload++
    }
    return { x: +b.x.toFixed(3), z: +b.z.toFixed(3), yaw: +b.yaw.toFixed(4), pitch: +b.pitch.toFixed(4), weapon: b.gun, ads: !!b.ads, y: +b.y.toFixed(3), crouch: b.crouch, lean: 0, smokeN: b.smokeN, flashN: b.flashN, ts: Math.round(performance.now()), fire, reload: b.reload, round: s.round }
  }
  return b
}
