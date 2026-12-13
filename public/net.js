// Сеть без своего сервера: телефоны соединяются напрямую (WebRTC).
// Для «знакомства» используется бесплатный брокер PeerJS, дальше
// весь трафик идёт напрямую между устройствами в одной Wi-Fi сети.
import { Room } from "./sim.js"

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

// Хост: создаёт комнату, держит правила, рассылает состояние.
export function host({ side, skin, name, code: wanted, config, onState, onEvent }) {
  let peer,
    conn = null,
    timer = null,
    closed = false,
    me = null,
    code = wanted || newCode(),
    tries = 0,
    netTries = 0
  const room = new Room(Math.random, config)
  const api = {
    get conn() {
      return conn
    },
    room,
    get code() {
      return code
    },
    isHost: true,
    send(ctrl) {
      if (me) me.control(ctrl, now(), room)
    },
    close() {
      closed = true
      timer?.()
      try {
        conn?.close()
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
  function start() {
    peer = new window.Peer(PREFIX + code, { config: ICE, debug: 0 })
    peer.on("open", () => {
      if (closed) return
      if (!me) me = room.join(side, skin, name, now())
      onEvent({ type: "open", code, side })
      if (!timer)
        timer = ticker(() => {
          const s = room.tick(now())
          onState(s)
          if (conn?.open) {
            try {
              conn.send(s)
            } catch {}
          }
        }, 20)
    })
    peer.on("connection", (c) => {
      c.on("open", () => {
        c.on("data", (m) => {
          if (!m || typeof m !== "object") return
          if (m.t === "hello") {
            if (conn && conn !== c && conn.open && !m.rejoin) {
              c.send({ t: "err", error: "В комнате уже двое." })
              setTimeout(() => c.close(), 300)
              return
            }
            // гость всегда играет за противоположную команду
            const s = 1 - side
            if (conn === c && room.players[s]) {
              c.send({ t: "welcome", code, side: s })
              return
            }
            if (conn && conn !== c) {
              const old = conn
              conn = null
              try {
                old.close()
              } catch {}
            }
            conn = c
            c._lastN = 0
            if (!room.players[s] || !m.rejoin)
              room.join(s, (m.skin | 0) % 6, String(m.name || "").slice(0, 16), now())
            c.send({ t: "welcome", code, side: s })
            onEvent({ type: "guest", name: m.name, rejoin: !!m.rejoin })
          } else if (m.t === "c" && conn === c) {
            // пакеты могут прийти не по порядку — старые отбрасываем
            if (m.n <= c._lastN) return
            c._lastN = m.n
            const p = room.players[1 - side]
            if (p) p.control(m, now(), room)
          }
        })
        c.on("close", () => {
          if (conn !== c) return
          conn = null
          // даём 8 секунд на переподключение, затем считаем что игрок ушёл
          setTimeout(() => {
            if (!conn && !closed && room.players[1 - side]) {
              room.leave(1 - side)
              onEvent({ type: "left" })
            }
          }, 8000)
          onEvent({ type: "lost" })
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
        if (conn?.open || me) return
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
      onEvent({ type: "error", error: peerError(e) })
    })
  }
  start()
  return api
}

// Гость: подключается к хосту по коду комнаты.
export function join({ code, side, skin, name, onState, onEvent }) {
  let peer,
    conn,
    closed = false,
    welcomed = false,
    lastN = 0,
    retry = 0,
    helloTimer = 0,
    ctrlN = 0
  const api = {
    code,
    isHost: false,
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
      const hello = () => c.open && c.send({ t: "hello", side, skin, name, rejoin: welcomed })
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
        onEvent({ type: first ? "open" : "back", code, side })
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
      onEvent({ type: "error", error: "Соперник пропал. Войди снова." })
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
