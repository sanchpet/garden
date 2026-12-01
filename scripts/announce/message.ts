import { decodeXml, type FeedEntry } from "./feed"

// Telegram counts the limits after entity parsing, so they apply to the unescaped text.
const LIMIT = 4096
// A photo's caption: a note longer than this goes out as a message with its picture above.
export const CAPTION_LIMIT = 1024

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

// The link of a message is the page's own address; an id that is not one cannot be announced.
// With a channel it carries `src=tg<channel>`, which the site's analytics reads as the source. Not
// `ref`: Telegram strips `ref` and `utm_source` from the link of a preview card.
export function pageUrl(id: string, channel?: string): string {
  const url = new URL(id)
  if (url.protocol !== "https:") throw new Error(`not an https URL: ${id}`)
  if (channel) url.searchParams.set("src", `tg${channel}`)
  return url.href
}

// A note is posted whole, so a preview card would only repeat it: it goes out without one,
// and the way to its page is a phrase at the end instead of a bare address.
export function isNote(entry: FeedEntry): boolean {
  return entry.kind === "note"
}

const READ_ON_SITE = { ru: "Прочесть заметку на сайте", en: "Read the note on the site" }

function noteTail(entry: FeedEntry, link: string): { html: string; length: number } {
  const label = new URL(entry.id).pathname.startsWith("/en/") ? READ_ON_SITE.en : READ_ON_SITE.ru
  return { html: `<a href="${escapeHtml(link)}">${label}</a>`, length: label.length }
}

// A message as visible text and the tags around it, so it can be cut by what Telegram counts.
type Piece = { text: string } | { open: string; close: string } | { end: true }

// A note's HTML (local-plugins/feed-atom.ts, blocksHtml) in the tags Telegram takes: blocks
// apart by a blank line, list items on lines of their own, marks, links, quotations, code.
const MARKS: Record<string, string> = { strong: "b", em: "i", code: "code", s: "s" }

function notePieces(html: string): Piece[] {
  const out: Piece[] = []
  let gap = ""
  const lists: { ordered: boolean; n: number }[] = []
  const space = (value: string) => {
    if (out.length && value.length > gap.length) gap = value
  }
  const flush = () => {
    if (gap) out.push({ text: gap })
    gap = ""
  }
  const open = (tag: string, close: string) => {
    flush()
    out.push({ open: tag, close })
  }
  for (const [, closing, tag, attrs, raw] of html.matchAll(
    /<(\/?)([a-z]+)((?:\s[^>]*)?)>|([^<]+)/g,
  )) {
    if (raw !== undefined) {
      flush()
      out.push({ text: decodeXml(raw) })
    } else if (tag === "p") {
      if (closing) space("\n\n")
    } else if (tag === "blockquote" || tag === "pre") {
      if (closing) {
        out.push({ end: true })
        space("\n\n")
      } else open(`<${tag}>`, `</${tag}>`)
    } else if (tag === "ul" || tag === "ol") {
      if (closing) {
        lists.pop()
        space("\n\n")
      } else lists.push({ ordered: tag === "ol", n: 0 })
    } else if (tag === "li" && !closing) {
      const list = lists.at(-1)
      space("\n")
      flush()
      out.push({ text: list?.ordered ? `${++list.n}. ` : "— " })
    } else if (MARKS[tag]) {
      if (closing) out.push({ end: true })
      else open(`<${MARKS[tag]}>`, `</${MARKS[tag]}>`)
    } else if (tag === "a") {
      if (closing) out.push({ end: true })
      else {
        const href = /href="([^"]*)"/.exec(attrs)?.[1]
        const url = href ? decodeXml(href) : ""
        open(`<a href="${escapeHtml(url).replace(/"/g, "&quot;")}">`, "</a>")
      }
    }
  }
  return out
}

// Cuts the visible text to `room` with an ellipsis and closes the tags left open.
function render(pieces: Piece[], room: number): string {
  let out = ""
  let used = 0
  const open: string[] = []
  for (const piece of pieces) {
    if ("text" in piece) {
      if (used + piece.text.length > room) {
        out += escapeHtml(piece.text.slice(0, Math.max(0, room - used - 1)).trimEnd()) + "…"
        break
      }
      out += escapeHtml(piece.text)
      used += piece.text.length
    } else if ("open" in piece) {
      out += piece.open
      open.push(piece.close)
    } else {
      out += open.pop() ?? ""
    }
  }
  return out + open.reverse().join("")
}

// The author's announcement stands alone; without one the title does. The description is
// left out either way: the preview card under the message already shows it. A note without
// an announcement is its own text, with its marks.
export function buildText(entry: FeedEntry, link: string, limit = LIMIT): string {
  const tail = isNote(entry)
    ? noteTail(entry, link)
    : { html: escapeHtml(link), length: link.length }
  const room = limit - tail.length - 2
  const body = entry.content?.trim() ?? ""
  const head = !body
    ? `<b>${escapeHtml(entry.title.trim().slice(0, room))}</b>`
    : render(entry.contentType === "html" ? notePieces(body) : [{ text: body }], room)
  return `${head}\n\n${tail.html}`
}

// Channels are configured by their public @name.
export function messageUrl(chat: string, messageId: number): string {
  return `https://t.me/${chat.replace(/^@/, "")}/${messageId}`
}
