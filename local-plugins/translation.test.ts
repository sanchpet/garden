import test, { describe } from "node:test"
import assert from "node:assert"
import fs from "fs"
import os from "os"
import path from "path"
import { render } from "preact-render-to-string"
import type { FullSlug } from "../quartz/util/path"
import { entryOf } from "./feed-atom"
import { translationMark, translationMarkCss } from "./translation-mark"
import { contentProblems } from "./sources-index"
import { feedLine, markOf, translationOf, translationProblems } from "./translation"

const content = fs.mkdtempSync(path.join(os.tmpdir(), "translation-"))
const put = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(content, file)), { recursive: true })
  fs.writeFileSync(path.join(content, file), text)
}
put("en/site.md", "## language\n\nThe site is **bilingual**.\n")
put(
  "ru/site.md",
  "## language\n\nСайт двуязычный.\n\n## translation edited\n\nПеревёл и *вычитал*\n",
)

const published = new Set(["ru/library/misbehaving", "en/library/misbehaving", "en/solo"])
const html = (slug: string, value: unknown, dir = content) =>
  (() => {
    const mark = translationMark(slug as FullSlug, value, dir, published)
    return mark ? render(mark) : ""
  })()

describe("the translation field", () => {
  test("knows two values and nothing else", () => {
    assert.strictEqual(translationOf("machine"), "machine")
    assert.strictEqual(translationOf("edited"), "edited")
    for (const value of ["Machine", "ai", true, "", undefined, ["machine"]]) {
      assert.strictEqual(translationOf(value), undefined)
    }
  })

  test("each value and language has its own sentence, named after the other language", () => {
    assert.match(markOf("en", "machine").text, /^Machine-translated from Russian, not yet edited/)
    assert.match(markOf("en", "edited").text, /^Translated from Russian with AI, edited by me/)
    assert.match(markOf("ru", "machine").text, /^Машинный перевод с английского/)
    assert.match(markOf("ru", "edited").text, /^Переведено с английского с помощью ИИ, вычитано/)
  })

  test("the owner's own wording replaces the engine's, a blank one does not", () => {
    assert.strictEqual(markOf("en", "machine", "  My words ").text, "My words")
    assert.match(markOf("en", "machine", "  ").text, /^Machine-translated/)
  })
})

describe("the mark under the title", () => {
  test("a machine translation says so and links to the original", () => {
    const out = html("en/library/misbehaving", "machine")
    assert.match(out, /Machine-translated from Russian, not yet edited by me/)
    assert.match(
      out,
      /<a class="internal" href="\.\.\/\.\.\/ru\/library\/misbehaving" hreflang="ru">see original<\/a>/,
    )
    assert.match(html("ru/library/misbehaving", "machine"), />см\. оригинал<\/a>/)
  })

  test("the folded note is the switch's language note, as plain text", () => {
    const out = html("en/library/misbehaving", "edited")
    assert.match(
      out,
      /<details><summary>About the two languages<\/summary><p>The site is bilingual\.<\/p><\/details>/,
    )
  })

  test("a site.md section words the sentence", () => {
    const out = html("ru/library/misbehaving", "edited")
    assert.match(out, /Перевёл и вычитал/)
    assert.doesNotMatch(out, /Переведено с английского/)
  })

  test("without an original there is no link, without a language note no fold", () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "translation-empty-"))
    const out = html("en/solo", "machine", empty)
    assert.match(out, /Machine-translated/)
    assert.doesNotMatch(out, /<a /)
    assert.doesNotMatch(out, /<details/)
  })

  test("the home page never carries it: its text is the owner's own", () => {
    const home = new Set([...published, "ru/index", "en/index"])
    assert.strictEqual(translationMark("en/index" as FullSlug, "machine", content, home), null)
  })

  test("an unknown value, no value, or a page outside the language folders shows nothing", () => {
    assert.strictEqual(html("en/library/misbehaving", "ai"), "")
    assert.strictEqual(html("en/library/misbehaving", undefined), "")
    assert.strictEqual(html("misbehaving", "machine"), "")
  })
})

describe("the slip", () => {
  const css = translationMarkCss
  const wide = css.slice(css.indexOf("@media (min-width: 1201px)"))
  const margin = wide.slice(0, wide.indexOf("\n}\n") + 3)

  test("is paper: cream with ink in both themes, not the page's ground", () => {
    assert.match(css, /\.translation-mark \{[^}]*background: #f5ecdc;[^}]*color: #2b2b2b;/)
    assert.match(css, /\.translation-mark p \{\s*color: #2b2b2b;/)
  })

  test("moves into the left margin only where the margin exists, and only on a page", () => {
    assert.ok(margin.length > 30, "a wide-screen block")
    assert.match(
      margin,
      /\.page-header \.translation-mark \{[^}]*position: absolute;[^}]*right: calc\(100% \+/,
    )
    assert.doesNotMatch(css.replace(margin, ""), /position: absolute;\s*top: 0\.25rem/)
  })

  // In the margin the slip lies over the left sidebar's box, a sticky layer as tall as the
  // contents: under it the link and the fold take no click (seen live on pages with contents).
  test("in the margin it sits above the left sidebar and below the docked contents", () => {
    const base = fs.readFileSync(
      path.join(import.meta.dirname, "../quartz/styles/base.scss"),
      "utf8",
    )
    const sidebar = Number(/\.sidebar\.left \{\s*z-index: (\d+);/.exec(base)?.[1])
    const toc = fs.readFileSync(path.join(import.meta.dirname, "dash-toc.tsx"), "utf8")
    const docked = Number(
      /\.sidebar\.left:has\(nav\.dash-toc\.docked\) \{\s*z-index: (\d+);/.exec(toc)?.[1],
    )
    const slip = Number(/\.page-header \.translation-mark \{[^}]*z-index: (\d+);/.exec(margin)?.[1])
    assert.ok(sidebar > 0 && docked > 0, "both layers found")
    assert.ok(slip > sidebar, `slip ${slip} over sidebar ${sidebar}`)
    assert.ok(slip < docked, `slip ${slip} under the docked contents ${docked}`)
  })

  test("scrolls away with the article: never sticky or fixed", () => {
    assert.doesNotMatch(css, /position: (sticky|fixed)/)
  })

  test("the contents start below it on a page that carries it", () => {
    assert.match(
      margin,
      /\.page:has\(\.page-header \.translation-mark\) nav\.dash-toc \{\s*margin-top: max\(clamp\(3rem, 20vh, 11rem\), 9\.5rem\);/,
    )
  })
})

describe("the build log", () => {
  const page = (slug: string, translation?: unknown) => ({
    slug,
    frontmatter: translation === undefined ? {} : { translation },
  })

  test("a known value with its original is fine", () => {
    assert.deepStrictEqual(
      translationProblems([page("ru/a"), page("en/a", "machine"), page("en/b")]),
      [],
    )
  })

  test("an unknown value is reported", () => {
    assert.deepStrictEqual(translationProblems([page("ru/a"), page("en/a", "ai")]), [
      'en/a: unknown translation "ai", no mark shown',
    ])
  })

  test("a translation with no original is reported", () => {
    assert.deepStrictEqual(translationProblems([page("en/a", "edited")]), [
      "en/a: translation set but no ru original at the same path",
    ])
  })

  test("a translation on the home page is reported, not shown", () => {
    assert.deepStrictEqual(translationProblems([page("ru/index"), page("en/index", "machine")]), [
      "en/index: the home page is the owner's own text, no mark shown",
    ])
  })

  test("a translation outside the language folders is reported", () => {
    assert.deepStrictEqual(translationProblems([page("a", "machine")]), [
      "a: translation set outside a language folder",
    ])
  })

  test("the content problems of the build carry them", () => {
    assert.ok(
      contentProblems([page("en/a", "ai")]).includes(
        'en/a: unknown translation "ai", no mark shown',
      ),
    )
  })
})

describe("the feed", () => {
  test("the line names the original by its address", () => {
    assert.strictEqual(
      feedLine("en", "machine", "https://sanch.pet/ru/a"),
      "Machine-translated from Russian, not yet edited by me. Original: https://sanch.pet/ru/a",
    )
    assert.strictEqual(
      feedLine("ru", "edited"),
      "Переведено с английского с помощью ИИ, вычитано мной.",
    )
    assert.strictEqual(feedLine("en", "edited", undefined, "Mine!"), "Mine!")
  })

  test("an entry says it after its description, or alone", () => {
    const fm = { type: "post", created: "2026-11-01", title: "T" }
    const with_ = entryOf(
      { slug: "en/a", lang: "en", frontmatter: { ...fm, description: "D." }, translated: "Line." },
      "https://sanch.pet",
    ).entry
    assert.strictEqual(with_?.summary, "D.\n\nLine.")
    const alone = entryOf(
      { slug: "en/a", lang: "en", frontmatter: fm, translated: "Line." },
      "https://sanch.pet",
    ).entry
    assert.strictEqual(alone?.summary, "Line.")
    const neither = entryOf(
      { slug: "en/a", lang: "en", frontmatter: fm },
      "https://sanch.pet",
    ).entry
    assert.strictEqual(neither?.summary, undefined)
  })
})
