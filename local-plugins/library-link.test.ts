import assert from "node:assert"
import test, { describe } from "node:test"
import { h } from "preact"
import { render } from "preact-render-to-string"
import type { QuartzComponentProps } from "../quartz/components/types"
import { LibraryLink } from "./library-link"

const Header = LibraryLink({ position: "header" })
const End = LibraryLink({ position: "end" })

const prose = {
  type: "root",
  children: [
    { type: "element", tagName: "p", children: [{ type: "text", value: "A note on the book." }] },
  ],
}
// What a card with only its scaffolding renders: empty headings and no paragraph.
const bare = {
  type: "root",
  children: [{ type: "element", tagName: "h2", children: [{ type: "text", value: "Notes" }] }],
}

function page(slug: string, type: string, tree: unknown = prose, Component = Header) {
  const card = { slug, frontmatter: { type } }
  const allFiles = [card, { slug: "ru/library/other", frontmatter: { type: "book" } }]
  return render(h(Component, { fileData: card, allFiles, tree } as unknown as QuartzComponentProps))
}

describe("library link", () => {
  test("a book card has the shelf in the header, leading to the library of its language", () => {
    const html = page("ru/library/misbehaving", "book")
    assert.match(html, /class="internal library-crumb" href="\.\.\/\.\.\/ru\/library\/"/)
    const en = page("en/library/deep-work", "book")
    assert.match(en, /href="\.\.\/\.\.\/en\/library\/"/)
  })

  test("the shelf is named by its words, which a phone hides only from the eye", () => {
    assert.match(page("ru/library/misbehaving", "book"), /library-crumb-words">в библиотеку/)
    assert.match(page("en/library/deep-work", "book"), /library-crumb-words">to the library/)
    const css = String(Header.css)
    assert.match(css, /clip-path: inset\(50%\)/)
    assert.doesNotMatch(css, /library-crumb-words[^}]*display: none/)
  })

  test("a course or any other page has neither the shelf nor the plate", () => {
    for (const type of ["course", "post", "tool"]) {
      assert.strictEqual(page("ru/courses/kleppmann", type), "")
      assert.strictEqual(page("ru/courses/kleppmann", type, prose, End), "")
    }
  })

  test("the plate closes a card whose text has prose, and only such a card", () => {
    assert.match(page("ru/library/misbehaving", "book", prose, End), /library-plate"/)
    assert.strictEqual(page("ru/library/deep-work", "book", bare, End), "")
    const blank = {
      type: "root",
      children: [{ type: "element", tagName: "p", children: [{ type: "text", value: "  " }] }],
    }
    assert.strictEqual(page("ru/library/deep-work", "book", blank, End), "")
  })
})
