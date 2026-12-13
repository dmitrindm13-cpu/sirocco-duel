// Ответы бота @csdoublegame. Общая логика для локального запуска и Cloudflare.
export const GAME = "https://dmitrindm13-cpu.github.io/sirocco-duel/"

// уникальный хвост ссылки — Telegram всегда открывает свежую версию игры
const fresh = (extra = "") => GAME + "?v=" + Date.now().toString(36) + extra

export function reply(update) {
  const m = update.message
  if (!m || !m.chat) return null
  const text = (m.text || "").trim(),
    name = m.from?.first_name || "боец",
    code = (text.match(/^\/start\s+(?:join_?)?(\d{4})/) || [])[1],
    keyboard = {
      keyboard: [[{ text: "🎮 Играть", web_app: { url: fresh() } }]],
      resize_keyboard: true,
      is_persistent: true,
    }
  if (code)
    return [
      {
        chat_id: m.chat.id,
        text: `⚔️ ${name}, тебя зовут на дуэль!\nКомната ${code} — жми кнопку и сразу попадёшь в бой.`,
        reply_markup: { inline_keyboard: [[{ text: `🎮 Войти в комнату ${code}`, web_app: { url: fresh("&join=" + code) } }]] },
      },
      { chat_id: m.chat.id, text: "Кнопка «🎮 Играть» теперь всегда внизу.", reply_markup: keyboard },
    ]
  if (/^\/help/.test(text))
    return [
      {
        chat_id: m.chat.id,
        text:
          "Как играть:\n1. Жми «🎮 Играть» и поверни телефон боком.\n2. «Создать комнату» → «Поделиться» — отправь приглашение другу.\n3. Друг жмёт ссылку и попадает в твою комнату.\n\nСлева джойстик, справа обзор и огонь. Прыжок, присед, выглядывание ◀ ▶, гранаты в панели оружия.",
        reply_markup: keyboard,
      },
    ]
  return [
    {
      chat_id: m.chat.id,
      text: `🎯 SIROCCO • Старый порт\n\nПривет, ${name}! Дуэль 1 на 1 с другом.\nЖми «🎮 Играть», создай комнату и отправь приглашение.`,
      reply_markup: { inline_keyboard: [[{ text: "🎮 Играть в SIROCCO", web_app: { url: fresh() } }]] },
    },
    { chat_id: m.chat.id, text: "Кнопка «🎮 Играть» всегда будет внизу 👇", reply_markup: keyboard },
  ]
}
