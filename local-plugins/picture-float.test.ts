import assert from "node:assert"
import { describe, test } from "node:test"
import type { Image } from "mdast"
import { FLOAT_RIGHT, floatPicture } from "./picture-float"

const picture = (alt: string): Image => ({
  type: "image",
  url: "media/x.jpg",
  data: { hProperties: { alt, width: "220" } } as Image["data"],
})
const props = (node: Image) => (node.data as { hProperties: Record<string, unknown> }).hProperties

describe("floatPicture", () => {
  test("a caption ending in |right floats the picture and keeps the caption", () => {
    const node = picture("Кварцевый резонатор|right")
    floatPicture(node)
    assert.deepStrictEqual(props(node), {
      alt: "Кварцевый резонатор",
      width: "220",
      className: [FLOAT_RIGHT],
    })
  })

  test("a bare marker floats a picture without a caption", () => {
    const node = picture("right")
    floatPicture(node)
    assert.strictEqual(props(node).alt, "")
    assert.deepStrictEqual(props(node).className, [FLOAT_RIGHT])
  })

  test("a caption that merely ends in the word is left alone", () => {
    for (const alt of ["Turn right", "Кварцевый резонатор", "right|left"]) {
      const node = picture(alt)
      floatPicture(node)
      assert.strictEqual(props(node).alt, alt)
      assert.strictEqual(props(node).className, undefined)
    }
  })
})
