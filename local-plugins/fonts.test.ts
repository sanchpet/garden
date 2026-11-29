import assert from "node:assert"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test, { describe } from "node:test"
import vm from "node:vm"
import { render } from "preact-render-to-string"
import { feedCss } from "./feed-style"
import {
  caveatFace,
  DEADLINE_MS,
  DEADLINE_SCRIPT,
  faces,
  fallbackFaces,
  hashedName,
  holdRoman,
  lateRule,
  neuchaFace,
  preloads,
  SiteFonts,
  SERIF_FALLBACK,
  SiteFontFaces,
  textFontFaces,
} from "./fonts"
import { GardenStyles } from "./garden-styles"

const HASHED = /-[0-9a-f]{8}\.woff2$/
const unhash = (name: string) => name.replace(/-[0-9a-f]{8}(\.woff2)$/, "$1")

const face = (name: string, range: string) => `/* ${name} */
@font-face {
  font-family: 'Literata Variable';
  font-style: normal;
  font-display: swap;
  font-weight: 200 900;
  src: url(./files/${name}.woff2) format('woff2-variations');
  unicode-range: ${range};
}
`

describe("font faces", () => {
  test("Latin and Cyrillic with their -ext subsets, under the site's family name, from /static/fonts", () => {
    const css = [
      face("literata-cyrillic-ext-opsz-normal", "U+0460-052F"),
      face("literata-greek-opsz-normal", "U+0370-03FF"),
      face("literata-latin-opsz-normal", "U+0000-00FF"),
    ].join("\n")
    const found = faces(css, "Literata")
    assert.deepStrictEqual(found.files, [
      "literata-cyrillic-ext-opsz-normal.woff2",
      "literata-latin-opsz-normal.woff2",
    ])
    assert.ok(!found.css.includes("greek"))
    assert.ok(!found.css.includes("Literata Variable"))
    assert.match(found.css, /font-family: "Literata";/)
    assert.match(found.css, /url\(\/static\/fonts\/literata-latin-opsz-normal\.woff2\)/)
    assert.match(found.css, /unicode-range: U\+0460-052F;/)
  })

  test("a weight range replaces fontsource's", () => {
    const found = faces(face("literata-latin-opsz-normal", "U+0000-00FF"), "Literata", "400 900")
    assert.match(found.css, /font-weight: 400 900;/)
    assert.ok(!found.css.includes("200 900"))
  })

  test("fontsource's WOFF copy is not linked, only the WOFF2 the site serves", () => {
    const withWoff = face("ibm-plex-mono-latin-400-normal", "U+0000-00FF").replace(
      "format('woff2-variations');",
      "format('woff2'), url(./files/ibm-plex-mono-latin-400-normal.woff) format('woff');",
    )
    const found = faces(withWoff, "IBM Plex Mono")
    assert.doesNotMatch(found.css, /\.woff\)/)
    assert.match(
      found.css,
      /url\(\/static\/fonts\/ibm-plex-mono-latin-400-normal\.woff2\) format\('woff2'\);/,
    )
    assert.doesNotMatch(textFontFaces(), /\.woff\)/)
  })

  // The rules must claim the weights the cut files hold: a range wider than the file makes the
  // browser pick this face for weights it no longer has.
  test("Literata's weight range is the one brand/build.sh cuts the files to", () => {
    const cut = /"wght": \((\d+), (\d+)\)/.exec(
      fs.readFileSync("brand/src/crop_weight.py", "utf8"),
    )!
    const literata = textFontFaces()
      .match(/@font-face \{[^}]*\}/g)!
      .filter((rule) => rule.includes('"Literata"'))
    assert.ok(literata.length > 0)
    for (const rule of literata) assert.match(rule, new RegExp(`font-weight: ${cut[1]} ${cut[2]};`))
  })

  // The served Literata files are fontsource's, cut by brand/build.sh: after a fontsource bump the
  // set of files must still match, or the site would link files it does not have.
  test("brand/out/fonts holds exactly the Literata files the faces link", () => {
    const dir = "node_modules/@fontsource-variable/literata"
    const linked = ["opsz.css", "opsz-italic.css"].flatMap(
      (sheet) => faces(fs.readFileSync(`${dir}/${sheet}`, "utf8"), "Literata").files,
    )
    assert.deepStrictEqual([...linked].sort(), fs.readdirSync("brand/out/fonts").sort())
  })
})

describe("fallback faces", () => {
  const css = fallbackFaces()
  const rules = css.split("\n").filter((rule) => rule.startsWith("@font-face"))

  test("each takes a local face and the web font's room", () => {
    assert.ok(rules.length > 0)
    for (const rule of rules) {
      assert.match(rule, /src: local\("[^"]+"\)/)
      for (const descriptor of [
        "size-adjust",
        "ascent-override",
        "descent-override",
        "line-gap-override",
      ]) {
        assert.match(rule, new RegExp(`${descriptor}: [\\d.]+%;`))
      }
    }
  })

  const family = (name: string) => rules.filter((rule) => rule.includes(`font-family: "${name}";`))

  // A later face is checked first where ranges overlap, so the Cyrillic ones must follow the Latin.
  test("in each family the Cyrillic faces come after the unranged ones", () => {
    for (const name of ["Literata Fallback", "Literata Fallback Android"]) {
      const literata = family(name)
      const firstRanged = literata.findIndex((rule) => rule.includes("unicode-range"))
      assert.ok(firstRanged > 0, name)
      assert.ok(
        literata.slice(firstRanged).every((rule) => rule.includes("unicode-range")),
        name,
      )
    }
  })

  test("Linux takes the Times faces under their metric twins; Android has a family of its own", () => {
    const times = family("Literata Fallback")
    assert.ok(times.some((rule) => rule.includes('local("LiberationSerif-Bold")')))
    assert.ok(times.some((rule) => rule.includes('local("Tinos Italic")')))
    const android = family("Literata Fallback Android")
    assert.strictEqual(android.length, 6)
    assert.ok(android.some((rule) => rule.includes('local("NotoSerif-Bold")')))
    const mono = family("IBM Plex Mono Fallback").join("\n")
    assert.match(mono, /local\("DroidSansMono"\)/)
  })

  // local() picks a single face: a family name on a bold or italic face would bring the regular
  // glyphs and their widths.
  test("bold and italic faces name only their own files", () => {
    const regularNames = /local\("(Times New Roman|Liberation Serif|Tinos|Noto Serif|NotoSerif)"\)/
    for (const rule of rules.filter((rule) =>
      /font-weight: 500 900|font-style: italic/.test(rule),
    )) {
      assert.doesNotMatch(rule, regularNames, rule)
    }
  })

  // quartz-fonts writes the stacks into --bodyFont and the heading rules; quartz.config.yaml sets them.
  test("the configured stacks put the fallbacks between the web font and the generic family", () => {
    const config = fs.readFileSync("quartz.config.yaml", "utf8")
    const fonts = config.slice(config.indexOf("@quartz-community/quartz-fonts"))
    for (const role of ["header", "body", "interface"]) {
      assert.ok(fonts.includes(`${role}: '"Literata", ${SERIF_FALLBACK}'`), role)
    }
    assert.match(fonts, /code: '"IBM Plex Mono", "IBM Plex Mono Fallback", monospace'/)
  })
})

describe("late font", () => {
  // The hidden text is laid out in the stack's next family; the late rule must name exactly that
  // rest of the stack, or giving up on the font would move the text.
  test("the late rule sets every Literata variable to the rest of the stack, over the fonts layer", () => {
    const rule = lateRule()
    assert.match(rule, /^:root\.font-late \{/)
    for (const name of ["--bodyFont", "--headerFont", "--titleFont", "--font-text", "--h1-font"]) {
      assert.ok(rule.includes(`${name}: ${SERIF_FALLBACK} !important;`), name)
    }
    assert.ok(SiteFontFaces().css?.includes(rule))
  })

  // A browser with a clock, frames, the font set and Quartz's nav event.
  function page(opts: { lang?: string; fonts?: boolean; loaded?: boolean } = {}) {
    const classes = new Set<string>()
    const listeners: Record<string, Array<() => void>> = { nav: [], prenav: [] }
    const timers: Array<{ at: number; fn: () => void }> = []
    const frames: Array<() => void> = []
    let now = 0
    let loaded = opts.loaded ?? false
    const asked: string[] = []
    const checked: string[] = []
    const root = {
      lang: opts.lang ?? "ru",
      classList: {
        add: (c: string) => classes.add(c),
        remove: (c: string) => classes.delete(c),
        contains: (c: string) => classes.has(c),
      },
    }
    const document: Record<string, unknown> = {
      documentElement: root,
      addEventListener: (type: string, fn: () => void) => listeners[type]?.push(fn),
    }
    if (opts.fonts !== false) {
      document.fonts = {
        check: (spec: string, text: string) => {
          checked.push(`${spec}|${text}`)
          return loaded
        },
        load: (spec: string, text: string) => asked.push(`${spec}|${text}`),
      }
    }
    vm.runInContext(
      DEADLINE_SCRIPT,
      vm.createContext({
        document,
        requestAnimationFrame: (fn: () => void) => frames.push(fn),
        setTimeout: (fn: () => void, ms: number) => timers.push({ at: now + ms, fn }),
      }),
    )
    return {
      late: () => classes.has("font-late"),
      frame: () => frames.splice(0).forEach((fn) => fn()),
      advance: (ms: number) => {
        now += ms
        for (const t of timers.filter((t) => t.at <= now)) {
          timers.splice(timers.indexOf(t), 1)
          t.fn()
        }
      },
      arrive: () => (loaded = true),
      nav: (lang?: string) => {
        listeners.prenav.forEach((fn) => fn())
        if (lang) root.lang = lang
        listeners.nav.forEach((fn) => fn())
      },
      // Quartz's router announces the page it starts on with nav alone.
      routerStart: () => listeners.nav.forEach((fn) => fn()),
      asked,
      checked,
    }
  }

  test("a font missing at the deadline sets the page in the fallback and keeps loading it", () => {
    const p = page()
    p.frame()
    p.advance(DEADLINE_MS - 1)
    assert.ok(!p.late())
    p.advance(1)
    assert.ok(p.late())
    assert.deepStrictEqual(p.asked, ["1em Literata|aя"])
  })

  test("the clock starts at the first frame, not when the script runs", () => {
    const p = page()
    p.advance(DEADLINE_MS * 5)
    assert.ok(!p.late())
  })

  test("a font in time leaves the page alone", () => {
    const p = page()
    p.frame()
    p.arrive()
    p.advance(DEADLINE_MS)
    assert.ok(!p.late())
  })

  test("a font arriving after the deadline stays out of the page, and comes with the next one", () => {
    const p = page()
    p.frame()
    p.advance(DEADLINE_MS)
    p.arrive()
    p.advance(DEADLINE_MS * 3)
    assert.ok(p.late())
    p.nav()
    assert.ok(!p.late())
  })

  test("a navigation before the font arrives keeps the fallback and asks for the font again", () => {
    const p = page({ lang: "en" })
    p.frame()
    p.advance(DEADLINE_MS)
    assert.deepStrictEqual(p.checked, ["1em Literata|a"])
    p.nav("ru")
    assert.ok(p.late())
    assert.deepStrictEqual(p.asked, ["1em Literata|a", "1em Literata|aя"])
  })

  test("the router starting after the deadline does not swap the font into the page", () => {
    const p = page()
    p.frame()
    p.advance(DEADLINE_MS)
    p.arrive()
    p.routerStart()
    assert.ok(p.late())
    p.nav()
    assert.ok(!p.late())
  })

  test("a navigation on a page in its font changes nothing", () => {
    const p = page({ loaded: true })
    p.nav()
    assert.ok(!p.late())
    assert.deepStrictEqual(p.checked, [])
  })

  test("without the font loading API the script does nothing", () => {
    const p = page({ fonts: false })
    p.frame()
    p.advance(DEADLINE_MS)
    assert.ok(!p.late())
  })

  test("the script persists across navigations", () => {
    const items = SiteFonts().externalResources?.({} as never)?.additionalHead ?? []
    const html = items
      .map((item) => render(typeof item === "function" ? item({ slug: "ru/x" } as never) : item))
      .join("")
    assert.match(html, /<script data-persist="true">\(\(\) =>/)
  })
})

describe("preloads", () => {
  const head = (slug: string) =>
    preloads({ slug: slug as never })
      .map((link) => render(link))
      .join("")

  test("every page asks for the Latin roman face, a Russian one for the Cyrillic too", () => {
    assert.match(head("en/colophon"), /literata-latin-opsz-normal-[0-9a-f]{8}\.woff2/)
    assert.doesNotMatch(head("en/colophon"), /cyrillic/)
    assert.match(head("ru/colophon"), /literata-cyrillic-opsz-normal-[0-9a-f]{8}\.woff2/)
  })

  // A font preload without crossorigin is fetched twice: fonts are requested in CORS mode.
  test("each is a CORS font preload of a file the site serves", () => {
    const files = fs.readdirSync("brand/out/fonts")
    for (const link of preloads({ slug: "ru/a" as never })) {
      const html = render(link)
      assert.match(html, /rel="preload"/)
      assert.match(html, /as="font"/)
      assert.match(html, /crossorigin/)
      const name = /fonts\/([^"]+)"/.exec(html)![1]
      assert.match(name, HASHED)
      assert.ok(files.includes(unhash(name)))
    }
  })
})

describe("holding the roman faces", () => {
  const rules = holdRoman(textFontFaces()).match(/@font-face \{[^}]*\}/g)!

  test("only the preloaded faces wait for their files, the rest swap in", () => {
    const held = rules.filter((rule) => rule.includes("font-display: block;"))
    assert.deepStrictEqual(held.map((rule) => unhash(/fonts\/([^)]+)\)/.exec(rule)![1])).sort(), [
      "literata-cyrillic-opsz-normal.woff2",
      "literata-latin-opsz-normal.woff2",
    ])
    assert.ok(rules.filter((rule) => rule.includes("font-display: swap;")).length > 0)
  })

  // The feed's stylesheet loads none of them ahead, so it keeps swap everywhere.
  test("the feed's faces are left as fontsource writes them", () => {
    assert.doesNotMatch(textFontFaces(), /font-display: block/)
  })
})

describe("hashed font files", () => {
  test("a file's name carries the hash of its bytes", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fonts-"))
    const write = (name: string, bytes: string) => {
      fs.writeFileSync(path.join(dir, name), bytes)
      return hashedName(path.join(dir, name))
    }
    const a = write("face.woff2", "one")
    assert.match(a, /^face-[0-9a-f]{8}\.woff2$/)
    assert.strictEqual(write("same.woff2", "one").slice(-14), a.slice(-14))
    assert.notStrictEqual(write("other.woff2", "two").slice(-14), a.slice(-14))
  })

  // A preload that names another URL than the stylesheet's is fetched for nothing, and the font
  // is fetched again: they must agree to the byte.
  test("each preload asks for a URL the page's stylesheet uses", () => {
    const css = SiteFontFaces().css!
    for (const slug of ["ru/a", "en/a"]) {
      for (const link of preloads({ slug: slug as never })) {
        const href = /href="([^"]+)"/.exec(render(link))![1]
        assert.ok(css.includes(`url(${href})`), href)
      }
    }
  })

  // Every stylesheet that sets a served font points at a hashed file the build writes.
  test("every font URL in the site's stylesheets is hashed and emitted", async () => {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "site-"))
    const ctx = { argv: { output: out } } as never
    const emitted: string[] = []
    for await (const file of SiteFonts().emit!(ctx, [], {} as never) as AsyncIterable<string>) {
      emitted.push(path.basename(file))
    }
    const sheets = [
      SiteFontFaces().css!,
      GardenStyles().css!,
      feedCss(textFontFaces()),
      caveatFace(),
      neuchaFace(),
    ].join("\n")
    const urls = [...sheets.matchAll(/url\("?([^)"]+\.woff2)"?\)/g)].map((m) => m[1])
    assert.ok(urls.length > 0)
    for (const url of urls) {
      assert.match(url, /^\/static\/fonts\//, url)
      assert.match(url, HASHED, url)
      assert.ok(emitted.includes(path.basename(url)), url)
    }
    for (const name of emitted) assert.match(name, HASHED)
    assert.ok(emitted.some((name) => name.startsWith("caveat-")))
    assert.ok(emitted.some((name) => name.startsWith("neucha-")))
  })

  // A font written into a stylesheet by hand would keep an address the build no longer serves.
  test("no stylesheet names a font file by hand", () => {
    for (const name of fs.readdirSync("local-plugins")) {
      if (!/\.tsx?$/.test(name) || name.endsWith(".test.ts")) continue
      const source = fs.readFileSync(path.join("local-plugins", name), "utf8")
      assert.doesNotMatch(source, /url\(["']?\/static\/[^)]*\.woff2/, name)
    }
  })
})
