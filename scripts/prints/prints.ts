import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import sharp from "sharp"
import { parse } from "yaml"

// The site prints the pictures of its texts in black and white with grain, as a workbook would
// (DESIGN.md, Pictures). The texts keep the colour originals; this runs on the build's own
// checkout before Quartz, so the page, the cover copy, the stream thumbnails and the link
// previews all start from the same print.

const RASTER = /\.(png|jpe?g|webp)$/i
const EMBED = /!\[\[([^\]|#]+)((?:#[^\]|]*)?)((?:\|[^\]]*)?)\]\]/g
// A picture keeps its colour where a note asks: `![[picture|caption|color]]`, or `cover-color:
// true` for the cover. A book's cover stays in colour: it is how the book is found on the shelf.
const COLOR = "color"

export type Plan = {
  prints: Map<string, string> // picture path → path of its print
  texts: Map<string, string> // note path → its text with links to the prints
}

function frontmatter(text: string): Record<string, unknown> {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!m) return {}
  try {
    return (parse(m[1]) as Record<string, unknown>) ?? {}
  } catch {
    return {}
  }
}

function coverName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined
  const link = /^\s*!?\[\[([^\]|#]+)/.exec(value)
  return path.posix.basename((link ? link[1] : value).trim())
}

// Which pictures get printed, and the notes rewritten to point at the prints and to drop the
// colour marker. `files` are the paths under the texts' root; `notes` maps a note's path to its text.
export function plan(files: string[], notes: Map<string, string>): Plan {
  const byName = new Map<string, string[]>()
  for (const f of files) {
    if (!RASTER.test(f)) continue
    const name = path.posix.basename(f)
    byName.set(name, [...(byName.get(name) ?? []), f])
  }
  const wanted = new Set<string>()
  const kept = new Set<string>()
  const use = (name: string | undefined, print: boolean) => {
    const found = name ? byName.get(name) : undefined
    if (found?.length !== 1) return
    ;(print ? wanted : kept).add(found[0])
  }
  for (const text of notes.values()) {
    const fm = frontmatter(text)
    const book = fm.type === "book"
    use(coverName(fm.cover), !book && fm["cover-color"] !== true)
    for (const m of text.matchAll(EMBED)) {
      const segments = m[3].split("|").slice(1)
      use(path.posix.basename(m[1].trim()), !book && !segments.includes(COLOR))
    }
  }

  const prints = new Map<string, string>()
  const taken = new Set(files)
  for (const f of [...wanted].sort()) {
    if (kept.has(f)) continue
    let out = f.replace(RASTER, ".jpg")
    if (out !== f && taken.has(out)) out = f.replace(RASTER, "-print.jpg")
    taken.add(out)
    prints.set(f, out)
  }
  const renamed = new Map(
    [...prints].map(([from, to]) => [path.posix.basename(from), path.posix.basename(to)]),
  )

  const texts = new Map<string, string>()
  for (const [note, text] of notes) {
    let changed = text.replace(EMBED, (all, target: string, anchor: string, alias: string) => {
      const name = path.posix.basename(target.trim())
      const to = renamed.get(name)
      const segments = alias.split("|").slice(1)
      const kept = segments.filter((s) => s !== COLOR)
      if (!to && kept.length === segments.length) return all
      const link = to ? target.replace(name, to) : target
      return `![[${link}${anchor}${kept.map((s) => "|" + s).join("")}]]`
    })
    changed = changed.replace(/^(cover:\s*["']?(?:\[\[)?)([^\]"'\n|#]+)/m, (all, head, target) => {
      const name = path.posix.basename(target.trim())
      const to = renamed.get(name)
      return to ? head + target.replace(name, to) : all
    })
    if (changed !== text) texts.set(note, changed)
  }
  return { prints, texts }
}

// FNV-1a: the same picture gets the same grain on every build.
function seedOf(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return h >>> 0
}

function random(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Grain is drawn coarser than a pixel on a large picture, or it vanishes when the page shrinks it.
const GRAIN = 16
const GRAIN_CELLS = 1000

export async function print(source: Buffer, seed: string): Promise<Buffer> {
  const { data, info } = await sharp(source)
    .rotate()
    .flatten({ background: "#ffffff" })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = info
  const cell = Math.max(1, Math.round(Math.max(width, height) / GRAIN_CELLS))
  const gw = Math.ceil(width / cell)
  const gh = Math.ceil(height / cell)
  const rand = random(seedOf(seed))
  const noise = Buffer.alloc(gw * gh)
  for (let i = 0; i < noise.length; i++) {
    const n = (rand() + rand() + rand() - 1.5) / 1.5 // −1…1, peaked at 0
    noise[i] = Math.max(0, Math.min(255, Math.round(128 + n * 127)))
  }
  const grain = await sharp(noise, { raw: { width: gw, height: gh, channels: 1 } })
    .resize(width, height, { kernel: "cubic" })
    .raw()
    .toBuffer()
  const channels = info.channels
  const out = Buffer.alloc(width * height)
  for (let i = 0; i < out.length; i++) {
    const v = data[i * channels] + ((grain[i] - 128) / 127) * GRAIN
    out[i] = Math.max(0, Math.min(255, Math.round(v)))
  }
  return sharp(out, { raw: { width, height, channels: 1 } })
    .toColourspace("b-w")
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer()
}

function walk(root: string, dir = ""): string[] {
  const found: string[] = []
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue
    const rel = path.posix.join(dir, entry.name)
    if (entry.isDirectory()) found.push(...walk(root, rel))
    else found.push(rel)
  }
  return found
}

// Rewrites the texts at `root` in place: run it on a checkout made for the build, never on the
// texts themselves (cli.ts refuses a tree with changes, so git can always restore it).
// A print depends only on the picture's bytes and its path (the grain's seed). With a cache
// directory, a picture printed once is not printed again: the local preview reprints the texts
// on every edit.
async function printCached(source: Buffer, seed: string, cache?: string): Promise<Buffer> {
  if (!cache) return print(source, seed)
  const key = crypto.createHash("sha256").update(seed).update("\0").update(source).digest("hex")
  const file = path.join(cache, key + ".jpg")
  if (fs.existsSync(file)) return fs.readFileSync(file)
  const data = await print(source, seed)
  fs.mkdirSync(cache, { recursive: true })
  fs.writeFileSync(file, data)
  return data
}

export async function printTexts(root: string, cache?: string): Promise<Plan> {
  const files = walk(root)
  const notes = new Map(
    files
      .filter((f) => f.endsWith(".md"))
      .map((f) => [f, fs.readFileSync(path.join(root, f), "utf8")]),
  )
  const result = plan(files, notes)
  for (const [from, to] of result.prints) {
    const data = await printCached(fs.readFileSync(path.join(root, from)), from, cache)
    fs.writeFileSync(path.join(root, to), data)
    if (to !== from) fs.unlinkSync(path.join(root, from))
  }
  for (const [note, text] of result.texts) fs.writeFileSync(path.join(root, note), text)
  return result
}
