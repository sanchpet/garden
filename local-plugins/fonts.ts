import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import type { QuartzComponent, QuartzComponentConstructor } from "../quartz/components/types"
import { Fragment, h } from "preact"
import type { QuartzEmitterPlugin } from "../quartz/plugins/types"
import type { QuartzPluginData } from "../quartz/plugins/vfile"
import { FilePath, joinSegments } from "../quartz/util/path"
import { languageOf } from "./languages"

// The text fonts are served by the site itself, not by Google Fonts: a page must not depend on
// a third-party host to be read. The @font-face rules come from the fontsource packages, cut to
// the scripts the texts use; a script's -ext subset comes with it.
const SCRIPTS = ["latin", "cyrillic"]
const OUT = "static/fonts"

// A served font's name carries its content hash, like Quartz's CSS and JS, so the server can mark
// it immutable: a returning reader never asks for it again, and a changed file is a new address.
const names = new Map<string, string>()
export function hashedName(file: string): string {
  let name = names.get(file)
  if (!name) {
    const hash = createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 8)
    const ext = path.extname(file)
    name = `${path.basename(file, ext)}-${hash}${ext}`
    names.set(file, name)
  }
  return name
}

export const fontUrl = (file: string) => `/${OUT}/${hashedName(file)}`

const LITERATA = path.join("brand", "out", "fonts")
// The hand faces, cut by brand/build.sh.
export const CAVEAT = path.join("brand", "out", "caveat.woff2")
export const NEUCHA = path.join("brand", "out", "neucha.woff2")

// `files`: where the served files come from when they are not fontsource's own; `weight`: their
// font-weight range, when they differ from fontsource's.
type Source = { dir: string; css: string[]; family: string; files?: string; weight?: string }
const SOURCES: Source[] = [
  // The opsz files carry both axes, so headings and body text get their optical sizes.
  {
    dir: "node_modules/@fontsource-variable/literata",
    css: ["opsz.css", "opsz-italic.css"],
    family: "Literata",
    // brand/build.sh cuts the axes to what the site sets, weights 400-700 and optical sizes from
    // 12: a quarter to a third of each file.
    files: LITERATA,
    weight: "400 700",
  },
  {
    dir: "node_modules/@fontsource/ibm-plex-mono",
    css: ["400.css", "600.css"],
    family: "IBM Plex Mono",
  },
]

const FACE = /\/\* ([\w-]+) \*\/\s*@font-face \{([^}]*)\}/g

// The @font-face rules of one fontsource stylesheet for SCRIPTS, under `family` and, if given,
// with `weight` as their range, with their files at /static/fonts under the names `rename`
// gives; also the fontsource names of those files.
export function faces(
  css: string,
  family: string,
  weight?: string,
  rename: (file: string) => string = (file) => file,
): { css: string; files: string[] } {
  const out: string[] = []
  const files: string[] = []
  for (const [, name, body] of css.matchAll(FACE)) {
    if (!SCRIPTS.some((script) => name.includes(`-${script}-`))) continue
    const file = /url\(\.\/files\/([^)]+)\)/.exec(body)?.[1]
    if (!file) continue
    files.push(file)
    let rule = body
      .replace(/font-family: [^;]+;/, `font-family: "${family}";`)
      .replace(`./files/${file}`, `/${OUT}/${rename(file)}`)
      // fontsource lists a WOFF copy after the WOFF2; every browser that reads the rule takes the
      // WOFF2, and the copy is not served.
      .replace(/, url\(\.\/files\/[^)]+\.woff\) format\('woff'\)/, "")
    if (weight) rule = rule.replace(/font-weight: [^;]+;/, `font-weight: ${weight};`)
    out.push(`@font-face {${rule}}`)
  }
  return { css: out.join("\n"), files }
}

function load() {
  const css: string[] = []
  const files: string[] = []
  for (const source of SOURCES) {
    for (const sheet of source.css) {
      const sheetCss = fs.readFileSync(path.join(source.dir, sheet), "utf8")
      const dir = source.files ?? path.join(source.dir, "files")
      const found = faces(sheetCss, source.family, source.weight, (file) =>
        hashedName(path.join(dir, file)),
      )
      css.push(found.css)
      files.push(...found.files.map((file) => path.join(dir, file)))
    }
  }
  return { css: css.join("\n"), files }
}

export const SiteFonts: QuartzEmitterPlugin = () => ({
  name: "SiteFonts",
  async *emit(ctx) {
    for (const file of [...load().files, CAVEAT, NEUCHA]) {
      const out = joinSegments(ctx.argv.output, OUT, hashedName(file)) as FilePath
      await fs.promises.mkdir(path.dirname(out), { recursive: true })
      await fs.promises.copyFile(file, out)
      yield out
    }
  },
  async *partialEmit() {},
  externalResources: () => ({
    additionalHead: [
      (page: QuartzPluginData) => h(Fragment, null, preloads(page)),
      () =>
        h("script", {
          "data-persist": "true",
          dangerouslySetInnerHTML: { __html: DEADLINE_SCRIPT },
        }),
    ],
  }),
})

// The roman text faces, which every page of a language sets from its first line. They are asked
// for with the stylesheet and held back from the first paint until they arrive (at most 3 s, then
// the fallback below): with swap, a page drawn in the fallback rewrapped a line or two when they
// came. The rest wait for the text to need them and swap in.
const ROMAN = {
  latin: "literata-latin-opsz-normal.woff2",
  cyrillic: "literata-cyrillic-opsz-normal.woff2",
}

const romanUrl = (file: string) => fontUrl(path.join(LITERATA, file))

export function preloads(page: Pick<QuartzPluginData, "slug">) {
  const files = [ROMAN.latin]
  if (languageOf(page.slug) === "ru") files.push(ROMAN.cyrillic)
  return files.map((file) =>
    h("link", {
      rel: "preload",
      href: romanUrl(file),
      as: "font",
      type: "font/woff2",
      crossOrigin: "",
    }),
  )
}

export function holdRoman(css: string): string {
  return css.replace(/@font-face \{[^}]*\}/g, (rule) =>
    Object.values(ROMAN).some((file) => rule.includes(`url(${romanUrl(file)})`))
      ? rule.replace("font-display: swap;", "font-display: block;")
      : rule,
  )
}

// Until a web font arrives the page is drawn in a local face; where its width and line height
// differ, the page jumps on the swap. These faces take the room the web fonts will take:
// brand/src/fallback_metrics.py computes the overrides by setting the texts in the shipped
// files and in the local faces. Times New Roman is on macOS, iOS and Windows, and Liberation
// Serif and Tinos on Linux and ChromeOS share its widths; Android has none of them, and its
// Noto Serif gets a family of its own. A face whose local() finds nothing fails, and the browser
// goes on to the next family in the stack.
type Metrics = { size: number; ascent: number; descent: number; lineGap: number }
type Fallback = { family: string; local: string[]; weight: string; style: string; range?: string }
const CYRILLIC_RANGE = "U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116"

export const SERIF_FALLBACK = '"Literata Fallback", "Literata Fallback Android", serif'

// A local() name picks one face, so the bold and italic faces name their own files: a family
// name there would match the regular glyphs and break the widths.
type Faces = { normal: string[]; bold: string[]; italic: string[] }
type Fitted = { normal: Metrics; bold: Metrics; italic: Metrics }
const TIMES: Faces = {
  normal: [
    "Times New Roman",
    "TimesNewRomanPSMT",
    "Liberation Serif",
    "LiberationSerif",
    "Tinos",
    "Tinos-Regular",
  ],
  bold: [
    "Times New Roman Bold",
    "TimesNewRomanPS-BoldMT",
    "Liberation Serif Bold",
    "LiberationSerif-Bold",
    "Tinos Bold",
    "Tinos-Bold",
  ],
  italic: [
    "Times New Roman Italic",
    "TimesNewRomanPS-ItalicMT",
    "Liberation Serif Italic",
    "LiberationSerif-Italic",
    "Tinos Italic",
    "Tinos-Italic",
  ],
}
// Android's serif family (frameworks/base data/fonts/fonts.xml), static files.
const NOTO_SERIF: Faces = {
  normal: ["Noto Serif", "NotoSerif", "NotoSerif-Regular"],
  bold: ["Noto Serif Bold", "NotoSerif-Bold"],
  italic: ["Noto Serif Italic", "NotoSerif-Italic"],
}

function literataFallbacks(
  family: string,
  faces: Faces,
  latin: Fitted,
  cyrillic: Fitted,
): [Fallback, Metrics][] {
  const styles = [
    ["normal", "400", "normal"],
    ["bold", "500 900", "normal"],
    ["italic", "400 900", "italic"],
  ] as const
  const out: [Fallback, Metrics][] = []
  for (const [fitted, range] of [
    [latin, undefined],
    // Declared after the Latin faces, so they are checked first for the letters in their range.
    [cyrillic, CYRILLIC_RANGE],
  ] as const) {
    for (const [name, weight, style] of styles) {
      out.push([{ family, local: faces[name], weight, style, range }, fitted[name]])
    }
  }
  return out
}

const FALLBACKS: [Fallback, Metrics][] = [
  ...literataFallbacks(
    "Literata Fallback",
    TIMES,
    {
      normal: { size: 117.11, ascent: 100.51, descent: 26.3, lineGap: 0 },
      bold: { size: 114.44, ascent: 102.85, descent: 26.91, lineGap: 0 },
      italic: { size: 110.01, ascent: 106.99, descent: 28.0, lineGap: 0 },
    },
    {
      normal: { size: 118.3, ascent: 99.49, descent: 26.03, lineGap: 0 },
      bold: { size: 114.5, ascent: 102.79, descent: 26.9, lineGap: 0 },
      italic: { size: 109.56, ascent: 107.43, descent: 28.11, lineGap: 0 },
    },
  ),
  ...literataFallbacks(
    "Literata Fallback Android",
    NOTO_SERIF,
    {
      normal: { size: 98.55, ascent: 119.43, descent: 31.25, lineGap: 0 },
      bold: { size: 96.28, ascent: 122.25, descent: 31.99, lineGap: 0 },
      italic: { size: 95.21, ascent: 123.63, descent: 32.35, lineGap: 0 },
    },
    {
      normal: { size: 98.39, ascent: 119.63, descent: 31.3, lineGap: 0 },
      bold: { size: 96.97, ascent: 121.38, descent: 31.76, lineGap: 0 },
      italic: { size: 92.23, ascent: 127.61, descent: 33.39, lineGap: 0 },
    },
  ),
  // Courier New, its Linux twins and Android's Droid Sans Mono all set 0.6 em per character.
  [
    {
      family: "IBM Plex Mono Fallback",
      local: [
        "Courier New",
        "CourierNewPSMT",
        "Liberation Mono",
        "LiberationMono",
        "Cousine",
        "Cousine-Regular",
        "Droid Sans Mono",
        "DroidSansMono",
      ],
      weight: "400 700",
      style: "normal",
    },
    { size: 99.98, ascent: 102.52, descent: 27.5, lineGap: 0 },
  ],
]

export function fallbackFaces(): string {
  const rules = FALLBACKS.map(([face, m]) => {
    const src = face.local.map((name) => `local("${name}")`).join(", ")
    const range = face.range ? ` unicode-range: ${face.range};` : ""
    return `@font-face { font-family: "${face.family}"; src: ${src}; font-weight: ${face.weight}; font-style: ${face.style}; size-adjust: ${m.size}%; ascent-override: ${m.ascent}%; descent-override: ${m.descent}%; line-gap-override: ${m.lineGap}%;${range} }`
  })
  return rules.join("\n")
}

// The hand faces, for every stylesheet that sets them: the page bundle, the drawn objects, the feed.
export function caveatFace(): string {
  return `@font-face {
  font-family: "Caveat";
  src: url("${fontUrl(CAVEAT)}") format("woff2");
  font-weight: 400 700;
  font-display: swap;
}`
}

export function neuchaFace(): string {
  return `@font-face {
  font-family: "Neucha";
  src: url("${fontUrl(NEUCHA)}") format("woff2");
  font-weight: 400;
  font-display: swap;
}`
}

// The same rules for a stylesheet outside the pages, such as the feed's.
export function textFontFaces(): string {
  return load().css
}

// On a slow first visit the text would wait up to the browser's 3 s for the roman faces. A second
// after the first frame the page gives up on them: `font-late` sets the text in the fallback,
// which the hidden text is already laid out in, so nothing moves, and the late font is not
// swapped into this page. The next page in the session gets it, from the cache. The script
// persists across SPA navigations, which do not rerun head scripts. Without JS, the 3 s hold.
export const DEADLINE_MS = 1000
export const DEADLINE_SCRIPT = `(() => {
  const fonts = document.fonts
  if (!fonts || !fonts.check) return
  const root = document.documentElement
  const spec = "1em Literata"
  const sample = () => (root.lang.startsWith("ru") ? "aя" : "a")
  const ready = () => fonts.check(spec, sample())
  requestAnimationFrame(() =>
    setTimeout(() => {
      if (ready()) return
      root.classList.add("font-late")
      fonts.load(spec, sample())
    }, ${DEADLINE_MS}),
  )
  // Quartz also fires nav once when its router starts, which on a slow link can come after the
  // deadline; only a navigation, announced by prenav, may bring the font back.
  let moving = false
  document.addEventListener("prenav", () => (moving = true))
  document.addEventListener("nav", () => {
    if (!moving) return
    if (!root.classList.contains("font-late")) return
    if (ready()) root.classList.remove("font-late")
    else fonts.load(spec, sample())
  })
})()`

const LITERATA_VARS = [
  "--titleFont",
  "--headerFont",
  "--bodyFont",
  "--font-text",
  "--font-interface",
  "--h1-font",
  "--h2-font",
  "--h3-font",
  "--h4-font",
  "--h5-font",
  "--h6-font",
]

// The fonts plugin sets the variables in its own, later layer; the important flag is what lets
// this rule, in the component layer, win over it.
export function lateRule(): string {
  const vars = LITERATA_VARS.map((name) => `${name}: ${SERIF_FALLBACK} !important;`).join(" ")
  return `:root.font-late { ${vars} }`
}

export const SiteFontFaces = (() => {
  const Faces: QuartzComponent = () => null
  Faces.css = `${holdRoman(load().css)}\n${fallbackFaces()}\n${lateRule()}`
  return Faces
}) satisfies QuartzComponentConstructor
