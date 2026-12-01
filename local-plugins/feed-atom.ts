// The publication feed as plain data and the Atom 1.0 text made from it. Nothing here reads
// the clock, git or the file system: unchanged texts must give a byte-identical feed, since
// consumers treat a changed entry as an event.

import { FEED_SCRIPT } from "./feed-copy"
import { isText } from "./kinds"
import type { Language } from "./languages"

export type Page = {
  slug: string
  lang?: string
  frontmatter: Record<string, unknown>
  // The page's text without markup, paragraphs apart; a note has no other title.
  text?: string
  // A note's text as HTML (blocksHtml): what its entry carries when no announcement is written.
  html?: string
  // The first picture of a note's body, its `src` as rendered: relative to the page.
  image?: string
  // A translation's mark (translation.ts), said after the description: the feed has no header.
  translated?: string
}

export type Entry = {
  lang: string
  id: string
  title: string
  published: string
  updated: string
  summary?: string
  // The author's own announcement of the text; a consumer posts it in place of the title.
  content?: string
  // How `content` is written: plain text, or a note's own HTML (blocksHtml).
  contentType?: "text" | "html"
  categories: string[]
  related: string[]
  // The species of the text (`post`, `evergreen`, `note`): a consumer may treat them differently.
  kind: string
  // A note's picture, absolute: the poster attaches it to the message.
  image?: string
  // The day it came out, as the site shows it: the author's own calendar day, not UTC's.
  day: string
}

export type Feed = {
  id: string
  home: string
  lang: string
  title: string
  author: string
  entries: Entry[]
  // XHTML paragraphs (feed-note.ts) a browser shows above the list.
  note?: string
}

// Marks the category that names an entry's species; the ones without a scheme are channels.
export const KIND_SCHEME = "https://sanch.pet/ns/kind"

// Atom requires feed-level `updated`; an empty feed gets a fixed one rather than the build time.
const EPOCH = "1970-01-01T00:00:00Z"

export function pageUrl(base: string, slug: string): string {
  return `${base}/${encodeURI(slug.replace(/(^|\/)index$/, "$1"))}`
}

// RFC 3339 in UTC. A value without an offset is read as UTC, not as the build machine's zone.
export function timestamp(value: unknown): string | undefined {
  let date: Date
  if (value instanceof Date) {
    date = value
  } else if (typeof value === "string" && value.trim()) {
    const text = value.trim()
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      date = new Date(`${text}T00:00:00Z`)
    } else {
      const zoned = /(Z|[+-]\d{2}:?\d{2})$/i.test(text)
      date = new Date(zoned ? text : `${text.replace(" ", "T")}Z`)
    }
  } else {
    return undefined
  }
  if (isNaN(date.getTime())) return undefined
  return date.toISOString().replace(/\.\d{3}Z$/, "Z")
}

// A date-only value is that day. A value with a time keeps the day it was written with when
// it arrives as a string; YAML turns an unquoted one into a Date, which only knows UTC.
export function dayOf(value: unknown): string | undefined {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value.trim())) {
    return value.trim().slice(0, 10)
  }
  return timestamp(value)?.slice(0, 10)
}

// "21 Nov" in a row, "21 November 2026" as the heading of a note's own page.
export function formatDay(day: string, lang: Language, style: "short" | "long"): string {
  const text = new Date(`${day}T00:00:00Z`).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", {
    day: "numeric",
    month: style,
    year: style === "long" ? "numeric" : undefined,
    timeZone: "UTC",
  })
  return text.replace(/\s*г\.$/, "")
}

function text(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined
  return String(value).trim() || undefined
}

// A scalar is a list of one; YAML reads a bare `2024` as a number.
function list(value: unknown): string[] {
  const items = Array.isArray(value) ? value : [value]
  return [...new Set(items.flatMap((item) => text(item) ?? []))]
}

function isAbsent(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && !value.trim())
}

// By code unit, not by locale: the order must not depend on the build machine.
function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

// The first words of a note, for the places that need a title: the feed, the browser tab.
export function excerpt(body: string, limit = 80): string {
  const line = body.replace(/\s+/g, " ").trim()
  if (line.length <= limit) return line
  const cut = line.slice(0, limit)
  const space = cut.lastIndexOf(" ")
  return (space > limit / 2 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?…—–-]+$/, "") + "…"
}

type Node = { type: string; tagName?: string; value?: string; children?: Node[] }

const BLOCKS = new Set([
  "p",
  "blockquote",
  "pre",
  "ul",
  "ol",
  "table",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
])

function inline(node: Node): string {
  // A newline in the markup is a space to the reader; only a break element ends the line.
  if (node.type === "text") return (node.value ?? "").replace(/\s+/g, " ")
  if (node.tagName === "br") return "\n"
  return (node.children ?? []).map(inline).join("")
}

// A rendered body as plain text that keeps its shape: a blank line between paragraphs, a
// line break where the author broke the line, a list item on a line of its own.
export function blocksText(root: Node): string {
  const blocks: string[] = []
  const walk = (node: Node) => {
    if (node.tagName === "ul" || node.tagName === "ol") {
      const items = (node.children ?? []).filter((child) => child.tagName === "li")
      blocks.push(items.map((item) => `— ${inline(item).trim()}`).join("\n"))
    } else if (node.tagName && BLOCKS.has(node.tagName)) {
      blocks.push(inline(node))
    } else if (node.children) {
      node.children.forEach(walk)
    } else if (node.type === "text") {
      blocks.push(node.value ?? "")
    }
  }
  walk(root)
  return blocks
    .map((block) =>
      block
        .split("\n")
        .map((line) => line.replace(/[ \t]+/g, " ").trim())
        .join("\n")
        .trim(),
    )
    .filter(Boolean)
    .join("\n\n")
}

type Element = Node & { properties?: Record<string, unknown> }

// The marks a note keeps in the feed, and so in Telegram: the poster maps each of them to one
// Telegram takes. Any other element keeps only its text.
const MARKS: Record<string, string> = {
  strong: "strong",
  b: "strong",
  em: "em",
  i: "em",
  code: "code",
  del: "s",
  s: "s",
}
const SAFE_LINK = /^(https?:|mailto:)/i
const SILENT = new Set(["svg", "img", "script", "style", "button"])

function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

function plain(node: Node): string {
  if (node.type === "text") return node.value ?? ""
  if (node.tagName && SILENT.has(node.tagName)) return ""
  return (node.children ?? []).map(plain).join("")
}

function inlineHtml(node: Element, page: string): string {
  if (node.type === "text") return escapeText((node.value ?? "").replace(/\s+/g, " "))
  if (node.tagName === "br") return "\n"
  if (node.tagName && SILENT.has(node.tagName)) return ""
  const inner = (node.children ?? []).map((child) => inlineHtml(child, page)).join("")
  const mark = node.tagName ? MARKS[node.tagName] : undefined
  if (mark) return inner.trim() ? `<${mark}>${inner}</${mark}>` : inner
  if (node.tagName === "a" && typeof node.properties?.href === "string") {
    let href: string
    try {
      href = new URL(node.properties.href, page).href
    } catch {
      return inner
    }
    if (SAFE_LINK.test(href) && inner.trim())
      return `<a href="${escapeText(href).replace(/"/g, "&quot;")}">${inner}</a>`
  }
  return inner
}

function tidy(html: string): string {
  return html
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .trim()
}

// A rendered note as the HTML its feed entry carries: the shape of `blocksText`, plus the
// marks above, quotations and code blocks. Links are made absolute against the note's page.
export function blocksHtml(root: Element, page: string): string {
  const out: string[] = []
  const walk = (node: Element, into: string[]) => {
    const tag = node.tagName
    if (tag && SILENT.has(tag)) return
    if (tag === "pre") {
      const code = plain(node).replace(/\n+$/, "")
      if (code.trim()) into.push(`<pre>${escapeText(code)}</pre>`)
    } else if (tag === "blockquote") {
      const inner: string[] = []
      for (const child of node.children ?? []) walk(child, inner)
      if (inner.length) into.push(`<blockquote>${inner.join("")}</blockquote>`)
    } else if (tag === "ul" || tag === "ol") {
      const items = (node.children ?? [])
        .filter((child) => child.tagName === "li")
        .map((item) => tidy(inlineHtml(item, page)))
        .filter(Boolean)
      if (items.length) into.push(`<${tag}>${items.map((i) => `<li>${i}</li>`).join("")}</${tag}>`)
    } else if (tag && /^h[1-6]$/.test(tag)) {
      const inner = tidy(inlineHtml(node, page))
      if (inner) into.push(`<p><strong>${inner}</strong></p>`)
    } else if (tag && BLOCKS.has(tag)) {
      const inner = tidy(inlineHtml(node, page))
      if (inner) into.push(`<p>${inner}</p>`)
    } else if (node.children) {
      for (const child of node.children) walk(child, into)
    } else if (node.type === "text") {
      const inner = tidy(escapeText(node.value ?? ""))
      if (inner) into.push(`<p>${inner}</p>`)
    }
  }
  walk(root, out)
  return out.join("")
}

// The `src` of the first picture in a rendered body, in document order.
export function firstImage(root: Element): string | undefined {
  if (root.tagName === "img" && typeof root.properties?.src === "string" && root.properties.src)
    return root.properties.src
  for (const child of root.children ?? []) {
    const found = firstImage(child)
    if (found) return found
  }
  return undefined
}

const IMAGE_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
}

// Only the formats Telegram takes as a photo; anything else is no picture to a consumer.
export function imageType(url: string): string | undefined {
  const ext = /\.([a-z0-9]+)$/i.exec(new URL(url).pathname)?.[1]?.toLowerCase()
  return ext ? IMAGE_TYPES[ext] : undefined
}

export function isPublication(page: Page): boolean {
  const { type, draft } = page.frontmatter
  return isText(type) && draft !== true && draft !== "true"
}

// No entry: the page is not a publication, or cannot be one as written. The warnings say what
// in a publication's frontmatter was not usable, whether or not it cost the entry.
export function entryOf(page: Page, base: string): { entry?: Entry; warnings: string[] } {
  if (!isPublication(page)) return { warnings: [] }
  const fm = page.frontmatter
  const warnings: string[] = []
  const date = (field: string) => {
    const value = timestamp(fm[field])
    if (!value && !isAbsent(fm[field])) {
      warnings.push(`${page.slug}: ${field} is not a date: ${JSON.stringify(fm[field])}`)
    }
    return value
  }
  const [ownPublished, created, revised] = ["published", "created", "revised"].map(date)
  const published = ownPublished ?? created
  if (!page.lang) warnings.push(`${page.slug} left out: not in a language folder`)
  if (!published) warnings.push(`${page.slug} left out: no published or created date`)
  if (!page.lang || !published) return { warnings }
  // A note has no title and needs no announcement written for it: it is one.
  const note = fm.type === "note" ? text(page.text) : undefined
  const id = pageUrl(base, page.slug)
  const image = fm.type === "note" && page.image ? new URL(page.image, id).href : undefined
  const entry: Entry = {
    lang: page.lang,
    id,
    title: (note && excerpt(note)) ?? text(fm.title) ?? page.slug,
    published,
    // A revision dated before the release is a typo, not a way to predate it.
    updated: revised && revised > published ? revised : published,
    summary:
      [text(fm.description), text(page.translated)].filter(Boolean).join("\n\n") || undefined,
    ...noteContent(text(fm.announce), note && text(page.html), note),
    categories: list(fm.channels),
    related: list(fm.link).filter((href) => /^https?:\/\//.test(href)),
    kind: String(fm.type),
    day: dayOf(fm.published ?? fm.created) ?? published.slice(0, 10),
  }
  if (image && imageType(image)) entry.image = image
  else if (image) warnings.push(`${page.slug}: the picture is not JPEG, PNG, WebP or GIF: ${image}`)
  return { entry, warnings }
}

// The announcement written for a note wins; without one the note is its own, with its marks.
function noteContent(
  announce: string | undefined,
  html: string | undefined,
  plain: string | undefined,
): Pick<Entry, "content" | "contentType"> {
  if (announce) return { content: announce }
  if (html) return { content: html, contentType: "html" }
  return plain ? { content: plain } : {}
}

export function buildFeed(
  entries: Entry[],
  lang: string,
  site: { base: string; title: string; author: string },
): Feed {
  return {
    id: `${site.base}/${lang}/feed.xml`,
    home: `${site.base}/${lang}/`,
    lang,
    title: site.title,
    author: site.author,
    entries: entries
      .filter((entry) => entry.lang === lang)
      .sort((a, b) => compare(b.published, a.published) || compare(a.id, b.id)),
  }
}

// Also drops the control characters XML 1.0 has no way to carry, escaped or not.
export function escapeXml(value: string): string {
  return value
    .replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
}

// Atom carries no markup a browser would link, so each entry also holds one line of XHTML: the
// browser draws it as the list, feed readers skip it as foreign markup (RFC 4287, 6.4). A note
// has no title, and the first words of its text would only repeat it; its address names it.
function row(entry: Entry): string {
  const x = escapeXml
  const note = entry.kind === "note"
  const label = note ? decodeURI(new URL(entry.id).pathname.split("/").pop()!) : entry.title
  const date = formatDay(entry.day, entry.lang as Language, "long")
  return `<h:a class="${note ? "row note" : "row"}" href="${x(entry.id)}"><h:span>${x(label)}</h:span> <h:time datetime="${entry.day}">${x(date)}</h:time></h:a>`
}

function renderEntry(entry: Entry): string {
  const x = escapeXml
  const lines = [
    `<title>${x(entry.title)}</title>`,
    `<id>${x(entry.id)}</id>`,
    `<link rel="alternate" type="text/html" href="${x(entry.id)}"/>`,
    ...entry.related.map((href) => `<link rel="related" href="${x(href)}"/>`),
    ...(entry.image
      ? [`<link rel="enclosure" type="${imageType(entry.image)}" href="${x(entry.image)}"/>`]
      : []),
    `<published>${entry.published}</published>`,
    `<updated>${entry.updated}</updated>`,
  ]
  if (entry.summary) lines.push(`<summary type="text">${x(entry.summary)}</summary>`)
  if (entry.content)
    lines.push(`<content type="${entry.contentType ?? "text"}">${x(entry.content)}</content>`)
  lines.push(...entry.categories.map((term) => `<category term="${x(term)}"/>`))
  lines.push(`<category scheme="${KIND_SCHEME}" term="${x(entry.kind)}"/>`)
  lines.push(row(entry))
  return `  <entry>\n${lines.map((line) => `    ${line}`).join("\n")}\n  </entry>\n`
}

// A browser that opens the feed shows it with this stylesheet; feed readers ignore it.
export const FEED_STYLESHEET = "/static/feed.css"

const SUBSCRIBE: Record<string, string> = { ru: "подписка", en: "subscribe" }

// The label and the note on what the feed is for; the note says where the address is, and the
// script copies a command from it on a click.
function subscribe(feed: Feed): string {
  const x = escapeXml
  const label = SUBSCRIBE[feed.lang] ?? SUBSCRIBE.en
  return `  <h:div class="subscribe"><h:p class="label">${x(label)}</h:p>${feed.note ?? ""}<h:script src="${FEED_SCRIPT}" defer="defer"></h:script></h:div>
`
}

// The feed also carries XHTML for the browser: a viewport, so a phone does not lay it out at
// desktop width, and the rows below.
const XHTML = "http://www.w3.org/1999/xhtml"

export function renderFeed(feed: Feed): string {
  const x = escapeXml
  const updated = feed.entries.reduce((max, e) => (e.updated > max ? e.updated : max), EPOCH)
  return `<?xml version="1.0" encoding="utf-8"?>
<?xml-stylesheet type="text/css" href="${FEED_STYLESHEET}"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:h="${XHTML}" xml:lang="${x(feed.lang)}">
  <h:meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>${x(feed.title)}</title>
  <id>${x(feed.id)}</id>
  <link rel="self" type="application/atom+xml" href="${x(feed.id)}"/>
  <link rel="alternate" type="text/html" href="${x(feed.home)}"/>
  <updated>${updated}</updated>
  <author>
    <name>${x(feed.author)}</name>
  </author>
${subscribe(feed)}${feed.entries.map(renderEntry).join("")}</feed>
`
}
