// Локальный сервер бота (пока включён Mac): node bot/local.mjs
// Ключ берётся из .env и нигде не печатается.
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { reply } from "./logic.mjs"

const env = Object.fromEntries(
  readFileSync(fileURLToPath(new URL("../.env", import.meta.url)), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
)
const api = (method, body) =>
  fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body || {}),
  }).then((r) => r.json())

await api("deleteWebhook", { drop_pending_updates: false })
console.log("Бот @csdoublegame слушает сообщения. Остановить: Ctrl+C")
let offset = 0
for (;;) {
  try {
    const r = await api("getUpdates", { offset, timeout: 50, allowed_updates: ["message"] })
    for (const u of r.result || []) {
      offset = u.update_id + 1
      const out = reply(u)
      if (!out) continue
      for (const msg of out) await api("sendMessage", msg)
      console.log(new Date().toLocaleTimeString(), "ответил:", (u.message?.text || "").slice(0, 20))
    }
  } catch (e) {
    console.log("сеть:", e.message)
    await new Promise((r) => setTimeout(r, 3000))
  }
}
