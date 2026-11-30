import type { Element, Root } from "hast"
import { visit } from "unist-util-visit"
import type { QuartzTransformerPlugin } from "../quartz/plugins/types"

export const PRINT = "print"

// FNV-1a: a picture keeps its tilt from build to build.
function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return h >>> 0
}

// A print is pasted in by hand: never straight, never by more than a couple of degrees, which a
// picture the text wraps can afford.
export function tiltOf(src: string): string {
  const h = hash(src)
  const degrees = 0.6 + ((h >>> 1) % 1000) / 1000
  return `${h & 1 ? "-" : ""}${degrees.toFixed(2)}deg`
}

// A raster picture of a text becomes a print pasted into the page: the build wraps it in a frame
// that carries the paper, the tape and the tilt, since an <img> cannot draw around itself.
// Drawings come as SVG and stay as they are.
export function framePrints(tree: Root): void {
  visit(tree, "element", (node: Element, index, parent) => {
    if (node.tagName !== "img" || index === undefined || parent?.type !== "element") return
    if ((parent as Element).tagName !== "p") return
    const src = node.properties?.src
    if (typeof src !== "string" || /\.svg($|[?#])/i.test(src)) return
    const classes = Array.isArray(node.properties.className) ? node.properties.className : []
    const float = classes.filter((c) => c === "float-right")
    node.properties.className = classes.filter((c) => c !== "float-right")
    if (!(node.properties.className as unknown[]).length) delete node.properties.className
    parent.children[index] = {
      type: "element",
      tagName: "span",
      properties: { className: [PRINT, ...float], style: `--tilt: ${tiltOf(src)}` },
      children: [node],
    }
  })
}

export const PrintFrame: QuartzTransformerPlugin = () => ({
  name: "PrintFrame",
  htmlPlugins() {
    return [() => (tree: Root) => framePrints(tree)]
  },
})
