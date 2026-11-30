import assert from "node:assert"
import { describe, test } from "node:test"
import sharp from "sharp"
import { plan, print } from "./prints"

const note = (fm: string, body = "") => `---\n${fm}\n---\n\n${body}\n`

describe("plan", () => {
  test("a text's pictures and cover are printed, a PNG becomes a JPEG and its links follow", () => {
    const files = ["media/a.png", "media/b.jpg", "media/c.jpg", "ru/post.md"]
    const notes = new Map([
      [
        "ru/post.md",
        note('type: post\ncover: "[[c.jpg]]"', "![[a.png|Кварц|right|260]]\n\n![[b.jpg]]"),
      ],
    ])
    const { prints, texts } = plan(files, notes)
    assert.deepStrictEqual(
      [...prints],
      [
        ["media/a.png", "media/a.jpg"],
        ["media/b.jpg", "media/b.jpg"],
        ["media/c.jpg", "media/c.jpg"],
      ],
    )
    assert.strictEqual(
      texts.get("ru/post.md"),
      note('type: post\ncover: "[[c.jpg]]"', "![[a.jpg|Кварц|right|260]]\n\n![[b.jpg]]"),
    )
  })

  test("the colour marker keeps a picture in colour and leaves the alt", () => {
    const files = ["media/a.png", "ru/post.md"]
    const notes = new Map([["ru/post.md", note("type: post", "![[a.png|Схема|color|right]]")]])
    const { prints, texts } = plan(files, notes)
    assert.strictEqual(prints.size, 0)
    assert.strictEqual(texts.get("ru/post.md"), note("type: post", "![[a.png|Схема|right]]"))
  })

  test("cover-color keeps the cover, a book keeps its cover, a drawing is never printed", () => {
    const files = ["media/c.jpg", "media/book.jpg", "media/d.svg", "ru/a.md", "ru/library/b.md"]
    const notes = new Map([
      ["ru/a.md", note('type: post\ncover: "[[c.jpg]]"\ncover-color: true', "![[d.svg]]")],
      ["ru/library/b.md", note('type: book\ncover: "[[book.jpg]]"')],
    ])
    const { prints, texts } = plan(files, notes)
    assert.strictEqual(prints.size, 0)
    assert.strictEqual(texts.size, 0)
  })

  test("a picture asked in colour anywhere stays in colour everywhere", () => {
    const files = ["media/a.jpg", "ru/x.md", "ru/y.md"]
    const notes = new Map([
      ["ru/x.md", note("type: post", "![[a.jpg]]")],
      ["ru/y.md", note("type: post", "![[a.jpg|color]]")],
    ])
    assert.strictEqual(plan(files, notes).prints.size, 0)
  })

  test("a JPEG of the same name is not overwritten by a PNG's print", () => {
    const files = ["media/a.png", "media/a.jpg", "ru/x.md"]
    const notes = new Map([["ru/x.md", note("type: post", "![[a.png]]")]])
    assert.deepStrictEqual([...plan(files, notes).prints], [["media/a.png", "media/a-print.jpg"]])
  })
})

describe("print", () => {
  test("the print is a grey JPEG of the same size, with the same grain on every build", async () => {
    const red = await sharp({
      create: { width: 120, height: 80, channels: 3, background: "#c03020" },
    })
      .png()
      .toBuffer()
    const one = await print(red, "media/a.png")
    const two = await print(red, "media/a.png")
    assert.ok(one.equals(two))
    const meta = await sharp(one).metadata()
    assert.deepStrictEqual(
      [meta.format, meta.width, meta.height, meta.channels],
      ["jpeg", 120, 80, 1],
    )
    const data = await sharp(one).raw().toBuffer()
    assert.ok(new Set(data).size > 5, "grain varies the flat colour")
  })
})
