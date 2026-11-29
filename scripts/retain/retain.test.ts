import assert from "node:assert"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test, { describe } from "node:test"
import { MANIFEST, RETAIN_DAYS, retain } from "./retain"

function tree(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "retain-"))
  for (const [name, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), data)
  }
  return dir
}

const has = (dir: string, name: string) => fs.existsSync(path.join(dir, name))
const manifest = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), "utf8"))

describe("retain", () => {
  test("a hashed file the new build dropped is kept with its sidecars and dated", () => {
    const previous = tree({
      "static/fonts/literata-latin-0123abcd.woff2": "old font",
      "static/fonts/literata-latin-0123abcd.woff2.etag": '"a"',
      "index-0123abcd.css": "old css",
      "index-0123abcd.css.br": "br",
      "index-0123abcd.css.etag": '"b"',
      "index-0123abcd.css.br.etag": '"c"',
      "static/vendor/mermaid/chunks/flow-XyZ.mjs": "chunk",
      "static/vendor/mermaid/chunks/flow-XyZ.mjs.br": "chunk br",
      "static/vendor/mermaid/chunks/flow-XyZ.mjs.etag": '"d"',
    })
    const next = tree({ "index-89abcdef.css": "new css" })
    const result = retain(previous, next, "2026-11-29")
    for (const name of [
      "static/fonts/literata-latin-0123abcd.woff2",
      "static/fonts/literata-latin-0123abcd.woff2.etag",
      "index-0123abcd.css",
      "index-0123abcd.css.br",
      "index-0123abcd.css.etag",
      "index-0123abcd.css.br.etag",
      "static/vendor/mermaid/chunks/flow-XyZ.mjs",
      "static/vendor/mermaid/chunks/flow-XyZ.mjs.br",
      "static/vendor/mermaid/chunks/flow-XyZ.mjs.etag",
    ]) {
      assert.ok(has(next, name), name)
      assert.strictEqual(
        fs.readFileSync(path.join(next, name), "utf8"),
        fs.readFileSync(path.join(previous, name), "utf8"),
      )
    }
    assert.strictEqual(result.kept.length, 3)
    assert.deepStrictEqual(manifest(next), {
      "index-0123abcd.css": "2026-11-29",
      "static/fonts/literata-latin-0123abcd.woff2": "2026-11-29",
      "static/vendor/mermaid/chunks/flow-XyZ.mjs": "2026-11-29",
    })
  })

  test("pages, data and unhashed files always come from the new build only", () => {
    const previous = tree({
      "ru/old-page.html": "<p>",
      "static/contentIndex.json": "{}",
      "sitemap.xml": "<urlset>",
      "ru/feed.xml": "<feed>",
      "static/fonts/caveat.woff2": "unhashed",
      "static/covers/media/x.webp": "cover",
      "static/vendor/pixi.min.js": "lib",
      "static/app-0123abcd.json": "hash but not css/js",
      "static/fonts/sub/x-0123abcd.woff2": "outside the font folder",
    })
    const next = tree({ "index.html": "<p>" })
    assert.deepStrictEqual(retain(previous, next, "2026-11-29").kept, [])
    assert.deepStrictEqual(
      fs.readdirSync(next, { recursive: true }).sort(),
      [MANIFEST, "index.html"].sort(),
    )
  })

  test("a file the new build ships again is not overwritten and leaves the list", () => {
    const previous = tree({
      "index-0123abcd.css": "old bytes",
      [MANIFEST]: JSON.stringify({ "index-0123abcd.css": "2026-11-25" }),
    })
    const next = tree({ "index-0123abcd.css": "new bytes" })
    retain(previous, next, "2026-11-29")
    assert.strictEqual(fs.readFileSync(path.join(next, "index-0123abcd.css"), "utf8"), "new bytes")
    assert.deepStrictEqual(manifest(next), {})
  })

  test(`a kept file keeps its first date and expires ${RETAIN_DAYS} days after it dropped out`, () => {
    const previous = tree({
      "a-0000000a.js": "a",
      "b-0000000b.js": "b",
      [MANIFEST]: JSON.stringify({ "a-0000000a.js": "2026-11-23", "b-0000000b.js": "2026-11-22" }),
    })
    const next = tree({})
    const result = retain(previous, next, "2026-11-29")
    assert.deepStrictEqual(result.kept, ["a-0000000a.js"])
    assert.deepStrictEqual(result.expired, ["b-0000000b.js"])
    assert.ok(!has(next, "b-0000000b.js"))
    assert.deepStrictEqual(manifest(next), { "a-0000000a.js": "2026-11-23" })
  })

  test("a page from either build finds every asset it names in the new tree", () => {
    const page = (css: string, font: string) =>
      `<link href="../${css}"><style>@font-face{src:url(/static/fonts/${font})}</style>`
    const first = tree({
      "ru/index.html": page("index-1111aaaa.css", "lit-1111aaaa.woff2"),
      "index-1111aaaa.css": "1",
      "static/fonts/lit-1111aaaa.woff2": "1",
    })
    const second = tree({
      "ru/index.html": page("index-2222bbbb.css", "lit-2222bbbb.woff2"),
      "index-2222bbbb.css": "2",
      "static/fonts/lit-2222bbbb.woff2": "2",
    })
    const oldHtml = fs.readFileSync(path.join(first, "ru/index.html"), "utf8")
    retain(first, second, "2026-11-29")
    for (const html of [oldHtml, fs.readFileSync(path.join(second, "ru/index.html"), "utf8")]) {
      const refs = [...html.matchAll(/(?:\.\.\/|\/)([\w/.-]+-[0-9a-f]{8}\.(?:css|woff2))/g)]
      assert.strictEqual(refs.length, 2)
      for (const [, ref] of refs) assert.ok(has(second, ref), ref)
    }
  })

  test("a first publication or a broken list starts clean", () => {
    const next = tree({ "index.html": "" })
    assert.deepStrictEqual(retain(path.join(next, "missing"), next, "2026-11-29").kept, [])
    const previous = tree({ "a-0000000a.js": "a", [MANIFEST]: "not json" })
    retain(previous, next, "2026-11-29")
    assert.deepStrictEqual(manifest(next), { "a-0000000a.js": "2026-11-29" })
  })

  test("the list is sorted, so the same publication writes the same bytes", () => {
    const files = { "z-0000000f.js": "z", "a-0000000a.js": "a", "m/m-0000000e.css": "m" }
    const one = tree({})
    const two = tree({})
    retain(tree(files), one, "2026-11-29")
    retain(tree(files), two, "2026-11-29")
    const bytes = fs.readFileSync(path.join(one, MANIFEST), "utf8")
    assert.strictEqual(bytes, fs.readFileSync(path.join(two, MANIFEST), "utf8"))
    assert.deepStrictEqual(Object.keys(JSON.parse(bytes)), [
      "a-0000000a.js",
      "m/m-0000000e.css",
      "z-0000000f.js",
    ])
  })
})
