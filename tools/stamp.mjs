// Копирует public/ в папку публикации и ставит метку версии на все модули,
// стили и скрипты (?v=...), чтобы телефоны и Telegram сразу брали свежую версию.
// Запуск: node tools/stamp.mjs public _site <версия>
import { cpSync, readdirSync, readFileSync, writeFileSync, statSync, rmSync } from "node:fs"
import { join } from "node:path"

const [src = "public", out = "_site", ver = Date.now().toString(36)] = process.argv.slice(2)
const v = ver.slice(0, 10)
rmSync(out, { recursive: true, force: true })
cpSync(src, out, { recursive: true })

const walk = (d) =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })

let n = 0
for (const f of walk(out)) {
  if (f.endsWith(".js") && !f.endsWith("sw.js")) {
    const s = readFileSync(f, "utf8")
    const t = s.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(["'])(\.{1,2}\/[^"']+?\.js)\2/g, (m, a, q, p) => `${a}${q}${p}?v=${v}${q}`)
    if (t !== s) {
      writeFileSync(f, t)
      n++
    }
  }
}
const idx = join(out, "index.html")
let h = readFileSync(idx, "utf8")
h = h
  .replace(/(src|href)="(game\.js|style\.css|lib\/peerjs\.min\.js)"/g, `$1="$2?v=${v}"`)
  .replace("</head>", `  <meta name="app-version" content="${v}" />\n  </head>`)
writeFileSync(idx, h)
console.log("версия", v, "— помечено модулей:", n)
