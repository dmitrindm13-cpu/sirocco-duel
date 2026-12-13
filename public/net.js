// Сеть без своего сервера: телефоны соединяются напрямую (WebRTC).
// Для «знакомства» используется бесплатный брокер PeerJS, дальше
// весь трафик идёт напрямую между устройствами в одной Wi-Fi сети.
import { Room } from "./sim.js"
import { Bots } from "./ai.js"

const PREFIX = "sirocco-duel-v3-"
const ICE = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
  ],
}
const now = () => performance.now() / 1000

// Таймер в отдельном потоке: не засыпает, когда вкладка на заднем плане
export function ticker(fn, ms) {
  try {
    const url = URL.createObjectURL(new Blob(["setInterval(()=>postMessage(0)," + ms + ")"], { type: "text/javascript" }))
    const w = new Worker(url)
    w.onmessage = fn
    return () => w.terminate()
  } catch {
    const id = setInterval(fn, ms)
    return () => clearInterval(id)
  }
}

function newCode() {
  return String(1000 + Math.floor(Math.random() * 9000))
}

function peerError(e) {
  const t = e?.type || ""
  if (t === "peer-unavailable") return "Нет такой комнаты. Проверь код."
  if (t === "network" || t === "server-error" || t === "socket-error")
    return "Нет связи с интернетом. Проверь Wi-Fi."
  if (t === "browser-incompatible") return "Браузер не поддерживает игру по сети."
  return "Ошибка связи: " + (e?.message || t || "неизвестно")
}

// Хост: создаёт комнату, держит правила, рассылает состояние всем гостям (до 5).
export function host({ side, skin, name, knife, code: wanted, config, onState, onEvent }) {
  let peer,
    timer = null,
    closed = false,
    me = null,
    code = wanted || newCode(),
    tries = 0,
    netTries = 0,
    tickN = 0
  const room = new Room(Math.random, config),
    ai = new Bots(room, room.cfg.bots), // умные боты (если включены)
    conns = new Map(), // соединение → номер игрока
    byPid = new Map() // постоянный id гостя → номер игрока (для переподключения)
  const api = {
    get conn() {
      return [...conns.keys()].find((c) => c.open) || null
    },
    get conns() {
      return conns
    },
    room,
    id: 0,
    get code() {
      return code
    },
    isHost: true,
    send(ctrl) {
      if (me) me.control(ctrl, now(), room)
    },
    // включить/выключить ботов или сменить их уровень прямо в комнате
    setBots(level) {
      ai.setLevel(level, now())
    },
    get bots() {
      return ai.level
    },
    get ai() {
      return ai
    },
    close() {
      closed = true
      timer?.()
      for (const c of conns.keys())
        try {
          c.close()
        } catch {}
      try {
        peer?.destroy()
      } catch {}
    },
    // после возвращения из фона
    wake() {
      if (peer && peer.disconnected && !peer.destroyed) peer.reconnect()
    },
  }
  const sentAt = new Map() // номер состояния → когда отправили (для замера пинга)
  function broadcast(s) {
    const open = [...conns.keys()].filter((c) => c.open)
    // много гостей — шлём 25 раз в секунду, чтобы не забить канал
    if (open.length > 2 && tickN % 2) return
    sentAt.set(s.n, now())
    if (sentAt.size > 300) sentAt.delete(sentAt.keys().next().value)
    for (const c of open)
      try {
        c.send(s)
      } catch {}
  }
  function start() {
    peer = new window.Peer(PREFIX + code, { config: ICE, debug: 0 })
    peer.on("open", () => {
      if (closed) return
      if (!me) {
        me = room.join(side, skin, name, now(), 0, knife)
        ai.fill(now())
      }
      // хост видит гостей с задержкой плавности 0.11 с
      me.lag = 0.11
      api.id = me.id
      onEvent({ type: "open", code, side: me.side, id: me.id })
      if (!timer)
        timer = ticker(() => {
          tickN++
          ai.step(now())
          const s = room.tick(now())
          onState(s)
          broadcast(s)
        }, 20)
    })
    peer.on("connection", (c) => {
      c.on("open", () => {
        c.on("data", (m) => {
          if (!m || typeof m !== "object") return
          if (m.t === "hello") {
            const pid = String(m.pid || c.peer).slice(0, 64)
            let id = byPid.get(pid)
            // тот же игрок переподключился — возвращаем на его место
            if (id !== undefined && room.players[id]) {
              for (const [o, oid] of conns)
                if (oid === id && o !== c) {
                  conns.delete(o)
                  try {
                    o.close()
                  } catch {}
                }
              const back = conns.get(c) !== id
              conns.set(c, id)
              c._lastN = 0
              c.send({ t: "welcome", code, side: room.players[id].side, id })
              if (back) onEvent({ type: "guest", name: room.players[id].name, rejoin: true })
              return
            }
            // живой игрок важнее бота: если мест нет, бот уступает
            ai.makeRoom(m.side | 0)
            const slot = room.free()
            if (slot < 0) {
              c.send({ t: "err", error: "Комната заполнена: уже 6 из 6." })
              setTimeout(() => c.close(), 300)
              return
            }
            const p = room.join(room.pickSide(m.side | 0), (m.skin | 0) % 6, String(m.name || "").slice(0, 16), now(), slot, m.knife | 0)
            byPid.set(pid, p.id)
            conns.set(c, p.id)
            c._lastN = 0
            c.send({ t: "welcome", code, side: p.side, id: p.id })
            ai.fill(now())
            onEvent({ type: "guest", name: m.name, rejoin: false })
          } else if (m.t === "c") {
            const id = conns.get(c)
            if (id === undefined) return
            // пакеты могут прийти не по порядку — старые отбрасываем
            if (m.n <= c._lastN) return
            c._lastN = m.n
            const p = room.players[id]
            if (!p) return
            // пинг: сколько прошло с отправки состояния, которое гость уже видел
            if (m.sn && sentAt.has(m.sn)) {
              const r = now() - sentAt.get(m.sn)
              c._rtt = (c._rtt || []).concat(r).slice(-25)
              p.lag = Math.min(0.4, Math.min(...c._rtt) + 0.11)
            }
            p.control(m, now(), room)
          }
        })
        c.on("close", () => {
          const id = conns.get(c)
          if (id === undefined) return
          conns.delete(c)
          // даём 8 секунд на переподключение, затем считаем что игрок ушёл
          setTimeout(() => {
            if (closed || [...conns.values()].includes(id) || !room.players[id]) return
            const who = room.players[id].name
            room.leave(id)
            ai.fill(now())
            for (const [pid, v] of byPid) if (v === id) byPid.delete(pid)
            onEvent({ type: "left", name: who })
          }, 8000)
          onEvent({ type: "lost", id })
        })
      })
    })
    peer.on("disconnected", () => {
      if (!closed) setTimeout(() => !closed && !peer.destroyed && peer.reconnect(), 1000)
    })
    peer.on("error", (e) => {
      if (closed) return
      if (e.type === "unavailable-id" && tries++ < 5) {
        // код занят — пробуем другой (или тот же после переподключения)
        try {
          peer.destroy()
        } catch {}
        if (!wanted || tries > 2) code = newCode()
        setTimeout(start, wanted ? 1500 : 50)
        return
      }
      if (e.type === "network" || e.type === "server-error" || e.type === "socket-error") {
        // брокер недоступен: если игра уже идёт напрямую — не мешаем
        if (conns.size || me) return
        // короткий сбой связи с брокером — пробуем ещё раз
        if (netTries++ < 4) {
          try {
            peer.destroy()
          } catch {}
          onEvent({ type: "status", text: "Связь с сервером… попытка " + (netTries + 1) })
          setTimeout(() => !closed && start(), 1200 * netTries)
          return
        }
      }
      // гость ушёл с концами — это не ошибка комнаты
      if (e.type === "peer-unavailable") return
      onEvent({ type: "error", error: peerError(e) })
    })
  }
  start()
  return api
}

// постоянный id игрока в этой вкладке: по нему хост узнаёт вернувшегося
function playerId() {
  try {
    let v = sessionStorage.siroccoPid
    if (!v) sessionStorage.siroccoPid = v = (crypto.randomUUID?.() || String(Math.random())).slice(0, 36)
    return v
  } catch {
    return String(Math.random())
  }
}

// Гость: подключается к хосту по коду комнаты.
export function join({ code, side, skin, name, knife, pid: fixedPid, onState, onEvent }) {
  let peer,
    conn,
    closed = false,
    welcomed = false,
    lastN = 0,
    retry = 0,
    helloTimer = 0,
    ctrlN = 0,
    myId = -1
  const pid = fixedPid || playerId()
  const api = {
    code,
    isHost: false,
    get id() {
      return myId
    },
    get conn() {
      return conn
    },
    get stats() {
      return { welcomed, lastN, retry }
    },
    send(ctrl) {
      if (conn?.open && welcomed) {
        ctrl.t = "c"
        ctrl.n = ++ctrlN
        ctrl.sn = lastN
        try {
          conn.send(ctrl)
        } catch {}
      }
    },
    close() {
      closed = true
      clearInterval(helloTimer)
      try {
        conn?.close()
      } catch {}
      try {
        peer?.destroy()
      } catch {}
    },
    wake() {
      if (!closed && (!conn || !conn.open)) reconnect()
    },
  }
  function connect() {
    conn = peer.connect(PREFIX + code, { serialization: "json", reliable: false })
    const c = conn
    const fail = setTimeout(() => {
      if (!c.open && !closed && conn === c) {
        if (welcomed) reconnect()
        else onEvent({ type: "error", error: "Комната не отвечает. Проверь код и Wi-Fi." })
      }
    }, 12000)
    c.on("open", () => {
      clearTimeout(fail)
      const hello = () => c.open && c.send({ t: "hello", side, skin, name, knife, pid, rejoin: welcomed })
      hello()
      clearInterval(helloTimer)
      helloTimer = setInterval(() => (welcomed && retry === 0 ? clearInterval(helloTimer) : hello()), 1000)
    })
    c.on("data", (m) => {
      if (!m || typeof m !== "object") return
      if (m.t === "err") {
        closed = true
        onEvent({ type: "error", error: m.error })
      } else if (m.t === "welcome") {
        const first = !welcomed
        welcomed = true
        retry = 0
        lastN = 0
        clearInterval(helloTimer)
        side = m.side
        myId = m.id ?? side
        onEvent({ type: first ? "open" : "back", code, side, id: myId })
      } else if (m.t === "s") {
        if (m.n <= lastN && lastN - m.n < 500) return // устаревший пакет
        lastN = m.n
        onState(m)
      }
    })
    c.on("close", () => {
      if (!closed && conn === c) reconnect()
    })
  }
  function reconnect() {
    if (closed) return
    if (!welcomed) {
      onEvent({ type: "error", error: "Связь прервана. Войди снова." })
      return
    }
    if (++retry > 12) {
      onEvent({ type: "error", error: "Хост комнаты пропал. Войди снова." })
      return
    }
    onEvent({ type: "lost" })
    setTimeout(() => {
      if (closed) return
      if (peer.disconnected) peer.reconnect()
      connect()
    }, 1200)
  }
  let netTries = 0
  function onError(e) {
    if (closed) return
    if (welcomed && (e.type === "network" || e.type === "server-error" || e.type === "socket-error" || e.type === "peer-unavailable")) {
      if (e.type === "peer-unavailable") reconnect()
      return
    }
    if (!welcomed && (e.type === "network" || e.type === "server-error" || e.type === "socket-error") && netTries++ < 4) {
      try {
        peer.destroy()
      } catch {}
      onEvent({ type: "status", text: "Связь с сервером… попытка " + (netTries + 1) })
      setTimeout(() => {
        if (closed) return
        peer = makePeer()
      }, 1200 * netTries)
      return
    }
    closed = true
    onEvent({ type: "error", error: peerError(e) })
  }
  function makePeer() {
    const p = new window.Peer({ config: ICE, debug: 0 })
    p.on("open", () => !closed && connect())
    p.on("disconnected", () => {
      if (!closed) setTimeout(() => !closed && !p.destroyed && p.disconnected && p.reconnect(), 1000)
    })
    p.on("error", onError)
    return p
  }
  peer = makePeer()
  return api
}
