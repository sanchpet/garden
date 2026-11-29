import test, { describe } from "node:test"
import assert from "node:assert"
import { assetPaths, fromAnotherBuild } from "./util"

type Attrs = Record<string, string>
// A head as the check sees it: only what the selector would return.
const head = (...els: Attrs[]) =>
  ({
    querySelectorAll: () => els.map((a) => ({ getAttribute: (k: string) => a[k] ?? null })),
  }) as unknown as ParentNode

const build = (css: string, js: string) =>
  head({ href: `../../index-${css}.css` }, { src: `../../postscript-${js}.js` })

describe("fromAnotherBuild", () => {
  const loaded = assetPaths(build("aaaa1111", "bbbb2222"), "https://sanch.pet/ru/library/x")

  test("a page of the same build, from a shallower path, is swapped in place", () => {
    const next = head({ href: "../index-aaaa1111.css" }, { src: "../postscript-bbbb2222.js" })
    assert.equal(fromAnotherBuild(loaded, next, new URL("https://sanch.pet/ru/")), false)
  })

  test("a page whose stylesheet hash changed is loaded in full", () => {
    const next = build("cccc3333", "bbbb2222")
    assert.equal(fromAnotherBuild(loaded, next, new URL("https://sanch.pet/en/library/y")), true)
  })

  test("a page whose script hash changed is loaded in full", () => {
    const next = build("aaaa1111", "dddd4444")
    assert.equal(fromAnotherBuild(loaded, next, new URL("https://sanch.pet/en/library/y")), true)
  })

  test("resolves the loaded head against the address it came from", () => {
    const fromRoot = assetPaths(head({ href: "./index-aaaa1111.css" }), "https://sanch.pet/")
    assert.deepEqual([...fromRoot], ["/index-aaaa1111.css"])
  })
})
