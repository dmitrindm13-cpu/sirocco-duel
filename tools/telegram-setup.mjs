// Настройка Telegram-бота под Mini App: кнопка «Играть», описание, команды.
// Ключ берётся из файла .env (он не попадает в git). Запуск:
//   node tools/telegram-setup.mjs https://адрес-игры/
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

const env = Object.fromEntries(
  readFileSync(fileURLToPath(new URL("../.env", import.meta.url)), "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
)
const token = env.TELEGRAM_BOT_TOKEN
const url = process.argv[2]
if (!token) throw new Error("Нет TELEGRAM_BOT_TOKEN в .env")
if (!url || !url.startsWith("https://")) throw new Error("Укажи адрес игры (https://...)")

async function call(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  const j = await r.json()
  console.log(method, j.ok ? "ok" : "ОШИБКА: " + j.description)
  return j
}

await call("setChatMenuButton", { menu_button: { type: "web_app", text: "Играть", web_app: { url } } })
await call("setMyCommands", {
  commands: [
    { command: "play", description: "Открыть игру" },
    { command: "help", description: "Как играть" },
  ],
})
await call("setMyShortDescription", { short_description: "SIROCCO — дуэль 1 на 1 с другом. Создай комнату и отправь код." })
await call("setMyDescription", {
  description:
    "SIROCCO • Старый порт — шутер-дуэль 1 на 1.\n\nНажми «Играть», создай комнату и поделись приглашением. Друг откроет ссылку и сразу окажется в твоей комнате.\n\nРежимы: раунды, бой насмерть, только ножи, снайперы, пистолеты. Гранаты, выглядывание, присед, прыжок.",
})
