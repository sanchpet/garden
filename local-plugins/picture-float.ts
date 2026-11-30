import type { Image, Root } from "mdast"
import { visit } from "unist-util-visit"
import type { QuartzTransformerPlugin } from "../quartz/plugins/types"

export const FLOAT_RIGHT = "float-right"

// `![[picture|caption|right|220]]`: Obsidian and Quartz both take what follows the last `|` as the
// size and the rest as alt, so the marker reaches both as the alt's last segment. The vault's
// snippet floats on the same alt; here the marker becomes a class and leaves the alt.
const MARKER = /(?:^|\|)right$/

type Props = { alt?: unknown; className?: unknown }

export function floatPicture(node: Image): void {
  const props = (node.data as { hProperties?: Props } | undefined)?.hProperties
  if (typeof props?.alt !== "string" || !MARKER.test(props.alt)) return
  props.alt = props.alt.replace(MARKER, "")
  const classes = Array.isArray(props.className) ? props.className : []
  props.className = [...classes, FLOAT_RIGHT]
}

export const PictureFloat: QuartzTransformerPlugin = () => ({
  name: "PictureFloat",
  markdownPlugins() {
    return [() => (tree: Root) => visit(tree, "image", floatPicture)]
  },
})
