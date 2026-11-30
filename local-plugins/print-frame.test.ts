import assert from "node:assert"
import { describe, test } from "node:test"
import type { Element, Root } from "hast"
import { PRINT, framePrints, tiltOf } from "./print-frame"

const img = (src: string, className?: string[]): Element => ({
  type: "element",
  tagName: "img",
  properties: { src, alt: "", ...(className ? { className } : {}) },
  children: [],
})
const p = (...children: Element[]): Element => ({
  type: "element",
  tagName: "p",
  properties: {},
  children,
})
const root = (...children: Element[]): Root => ({ type: "root", children })

describe("framePrints", () => {
  test("a picture in a paragraph is framed as a print, the float moving to the frame", () => {
    const picture = img("../media/a.jpg", ["float-right"])
    const para = p(picture)
    framePrints(root(para))
    const frame = para.children[0] as Element
    assert.strictEqual(frame.tagName, "span")
    assert.deepStrictEqual(frame.properties.className, [PRINT, "float-right"])
    assert.strictEqual(frame.properties.style, `--tilt: ${tiltOf("../media/a.jpg")}`)
    assert.strictEqual(frame.children[0], picture)
    assert.strictEqual(picture.properties.className, undefined)
  })

  test("a drawing and a picture outside a paragraph stay as they are", () => {
    const drawing = p(img("../media/d.svg"))
    const loose = img("../media/a.jpg")
    framePrints(root(drawing, loose))
    assert.strictEqual((drawing.children[0] as Element).tagName, "img")
  })
})

describe("tiltOf", () => {
  test("a tilt is the same on every build, between 0.6 and 1.6 degrees either way", () => {
    assert.strictEqual(tiltOf("a.jpg"), tiltOf("a.jpg"))
    for (const src of ["a.jpg", "b.jpg", "c.png", "d.webp", "e.jpg"]) {
      const deg = Math.abs(parseFloat(tiltOf(src)))
      assert.ok(deg >= 0.6 && deg <= 1.6, `${src}: ${tiltOf(src)}`)
    }
  })
})
