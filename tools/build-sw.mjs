// Обновляет список офлайн-кэша и версию в public/sw.js.
// Запуск: node tools/build-sw.mjs (после любых изменений в public/)
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs"
import { createHash } from "node:crypto"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
const root = fileURLToPath(new URL("../public/", import.meta.url))
const skip = /(^|\/)(sw\.js|export\.html|exporter\.js|icon\.svg|.*\.txt|\.DS_Store)$/
const files = []
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f)
    if (statSync(p).isDirectory()) walk(p)
    else {
      const r = relative(root, p)
      if (!skip.test(r)) files.push(r)
    }
  }
}
walk(root)
files.sort()
const h = createHash("sha1")
for (const f of files) h.update(f).update(readFileSync(join(root, f)))
const version = "sirocco-" + h.digest("hex").slice(0, 10)
let sw = readFileSync(join(root, "sw.js"), "utf8")
sw = sw.replace(/const VERSION = "[^"]*"/, `const VERSION = "${version}"`)
sw = sw.replace(/const FILES = \[[\s\S]*?\n\]/, "const FILES = [\n  \"./\",\n" + files.map((f) => `  ${JSON.stringify(f)},`).join("\n") + "\n]")
writeFileSync(join(root, "sw.js"), sw)
console.log(version, files.length, "files")
