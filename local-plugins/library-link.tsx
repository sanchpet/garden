import type {
  QuartzComponent,
  QuartzComponentConstructor,
  QuartzComponentProps,
} from "../quartz/components/types"
import { FullSlug, resolveRelative } from "../quartz/util/path"
import { CREAM, darken, HEX, INK, luminance, PALETTE } from "./bookcase/colours"
import { plain, withoutLanguage } from "./bookcase/shelving"
import { hashPath } from "./bookcase/geometry"
import { f, outline, seeded, wobble } from "./hand"
import { languageOf } from "./languages"

// A book card leads back to the library: a run of its shelf beside the logo, and an ex-libris
// plate where the owner's text ends. Courses are not books, so they get neither.
const WORDS = {
  ru: { to: "в библиотеку", owner: "из библиотеки sanchpet" },
  en: { to: "to the library", owner: "from sanchpet's library" },
}

const isBook = (file: { frontmatter?: unknown }) =>
  (file.frontmatter as Record<string, unknown> | undefined)?.type === "book"

// The spine colour the bookcase gives a card: its own `spine`, or one of the eight markers by path.
export function spineColour(slug: string, spine: unknown): string {
  return typeof spine === "string" && HEX.test(spine)
    ? spine
    : PALETTE[hashPath(withoutLanguage(slug)) % PALETTE.length]
}

interface HastNode {
  type: string
  tagName?: string
  value?: string
  children?: HastNode[]
}
const words = (node: HastNode): string =>
  node.type === "text" ? (node.value ?? "") : (node.children ?? []).map(words).join("")
// Whether the card's own text says anything: a paragraph or list item with words in it.
function hasProse(node: unknown): boolean {
  const n = node as HastNode
  if (n.type === "element" && (n.tagName === "p" || n.tagName === "li"))
    return words(n).trim() !== ""
  return (n.children ?? []).some(hasProse)
}

const unit = (key: string) => (hashPath(key) % 1000) / 1000

// The card's neighbours on its run of shelf, sorted as the bookcase sorts them.
function neighbours(props: QuartzComponentProps, around = 3) {
  const slug = props.fileData.slug as string
  const lang = languageOf(slug) ?? "ru"
  const byBook = new Map<string, (typeof props.allFiles)[number]>()
  for (const file of props.allFiles) {
    const s = file.slug as string | undefined
    if (!s || !isBook(file)) continue
    const key = withoutLanguage(s)
    if (!byBook.has(key) || languageOf(s) === lang) byBook.set(key, file)
  }
  const field = (file: (typeof props.allFiles)[number], name: string) =>
    plain((file.frontmatter as Record<string, unknown> | undefined)?.[name]) ?? ""
  const sorted = [...byBook.values()].sort(
    (a, b) =>
      field(a, "category").localeCompare(field(b, "category")) ||
      field(a, "author").localeCompare(field(b, "author")),
  )
  const at = Math.max(
    0,
    sorted.findIndex((file) => withoutLanguage(file.slug as string) === withoutLanguage(slug)),
  )
  const from = Math.max(0, Math.min(at - around, sorted.length - (2 * around + 1)))
  return sorted.slice(from, from + 2 * around + 1).map((file) => ({
    slug: file.slug as string,
    colour: spineColour(file.slug as string, (file.frontmatter as Record<string, unknown>)?.spine),
    current: withoutLanguage(file.slug as string) === withoutLanguage(slug),
  }))
}

// A run of the shelf this card stands on, drawn small, the card's own book pulled up
// by its head; next to it, in the hand, where the run leads.
function ShelfRun({ books }: { books: ReturnType<typeof neighbours> }) {
  const base = 47
  let x = 3
  const spines = books.map((book) => {
    const w = 9 + Math.round(unit(`${book.slug}#w`) * 6)
    const h = 27 + Math.round(unit(`${book.slug}#h`) * 13)
    const rnd = seeded(hashPath(book.slug))
    const at = x
    x += w + 0.6
    const top = base - h
    const contour = darken(book.colour, 0.55)
    const letters = luminance(book.colour) > 0.55 ? INK : CREAM
    const face = outline(
      rnd,
      [
        [at, top],
        [at + w, top],
        [at + w, base],
        [at, base],
      ],
      0.45,
    )
    const band = (y: number) => wobble(rnd, [at + 1.4, y], [at + w - 1.4, y], 0.25)
    return (
      <g class={book.current ? "library-run-own" : undefined}>
        <path d={face} fill={book.colour} stroke={contour} stroke-width="1.1" />
        <path
          d={`${band(top + 4)}${band(base - 5)}`}
          fill="none"
          stroke={letters}
          stroke-width="0.8"
          opacity="0.7"
        />
      </g>
    )
  })
  const width = x + 3
  const rnd = seeded(hashPath("library-run"))
  return (
    <svg
      class="library-run"
      viewBox={`0 0 ${f(width)} 52`}
      width={f(width)}
      height="52"
      aria-hidden="true"
    >
      {spines.filter((_, i) => !books[i].current)}
      <path
        d={`${wobble(rnd, [0, base], [width, base], 0.4)}${wobble(rnd, [1, base + 3.6], [width - 1, base + 3.6], 0.4)}`}
        fill="none"
        stroke="currentColor"
        stroke-width="1.3"
        stroke-linecap="round"
      />
      {spines.filter((_, i) => books[i].current)}
    </svg>
  )
}

// A pencil arrow, drawn, so the link has no glyph standing in for an icon.
function Arrow() {
  const rnd = seeded(hashPath("library-arrow"))
  return (
    <svg class="library-arrow" viewBox="0 0 30 12" width="30" height="12" aria-hidden="true">
      <path
        d={`${wobble(rnd, [1, 6.5], [27, 6], 0.6)}${wobble(rnd, [20, 1.5], [28, 6], 0.3)}${wobble(rnd, [28, 6], [20.5, 10.5], 0.3)}`}
        fill="none"
        stroke="currentColor"
        stroke-width="1.4"
        stroke-linecap="round"
      />
    </svg>
  )
}

// The plate's mark: the case itself in three strokes of ink, as a bookplate would carry it.
function CaseMark() {
  const rnd = seeded(hashPath("library-plate"))
  const shelf = (y: number) => wobble(rnd, [3, y], [37, y], 0.35)
  const books = [
    [5, 7, 4, 10],
    [9.5, 6, 3.5, 11],
    [13.5, 8.5, 4.5, 8.5],
    [21, 19, 3.5, 11],
    [25, 21, 4, 9],
    [29.5, 20, 3, 10],
    [7, 33, 4, 9],
    [11.5, 32, 3.5, 10],
    [24, 33, 5, 9],
  ]
  return (
    <svg class="library-case" viewBox="0 0 40 46" width="40" height="46" aria-hidden="true">
      <path
        d={`${outline(
          rnd,
          [
            [2, 2],
            [38, 2],
            [38, 44],
            [2, 44],
          ],
          0.5,
        )}${shelf(17)}${shelf(30.5)}`}
        fill="none"
        stroke={INK}
        stroke-width="1.3"
      />
      {books.map(([x, y, w, h]) => (
        <path
          d={outline(
            rnd,
            [
              [x, y],
              [x + w, y],
              [x + w, y + h],
              [x, y + h],
            ],
            0.3,
          )}
          fill="none"
          stroke={INK}
          stroke-width="0.9"
        />
      ))}
    </svg>
  )
}

export const LibraryLink = ((opts: { position: "header" | "end" }) => {
  const Link: QuartzComponent = (props) => {
    if (!isBook(props.fileData)) return null
    // A plate closes a text; under three fields it would only repeat the shelf beside the logo.
    if (opts.position === "end" && !hasProse(props.tree)) return null
    const slug = props.fileData.slug as FullSlug
    const lang = languageOf(slug) ?? "ru"
    const w = WORDS[lang]
    const href = resolveRelative(slug, `${lang}/library/index` as FullSlug)
    if (opts.position === "header")
      return (
        <a class="internal library-crumb" href={href} data-no-popover="true">
          <ShelfRun books={neighbours(props)} />
          <span class="library-crumb-words">
            {w.to}
            <Arrow />
          </span>
        </a>
      )
    return (
      <div class="library-plate-end">
        <p class="library-plate-row">
          <a class="internal library-plate" href={href} data-no-popover="true">
            <CaseMark />
            <span class="library-plate-words">
              <span class="library-plate-title">Ex libris</span>
              <span class="library-plate-note">
                {w.owner}
                <Arrow />
              </span>
            </span>
          </a>
        </p>
        <hr />
      </div>
    )
  }

  Link.css = `
/* The run of shelf beside the logo, on the logo's centre line. */
.page-header header > .home-logo:has(+ a.library-crumb) {
  margin-right: 0;
}
.page-header header > a.internal.library-crumb {
  order: -1;
  margin-right: auto;
}
a.internal.library-crumb {
  display: inline-flex;
  align-items: flex-end;
  gap: 0.6rem;
  padding: 0;
  background: none;
  color: var(--darkgray);
  text-decoration: none;
  font-family: Caveat, cursive;
  font-weight: 700;
  font-size: 1.3rem;
  line-height: 1;
}
.library-run { overflow: visible; }
.page-header header > .home-logo {
  flex-shrink: 0;
}
.library-run-own {
  transform: translateY(-9px);
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}
.library-crumb-words {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding-bottom: 0.3rem;
}
.library-arrow {
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}
a.library-crumb:hover, a.library-crumb:focus-visible { color: var(--secondary); }
a.library-crumb:hover .library-run-own,
a.library-crumb:focus-visible .library-run-own { transform: translateY(-17px); }
a.library-crumb:hover .library-arrow,
a.library-crumb:focus-visible .library-arrow,
a.library-plate:hover .library-arrow,
a.library-plate:focus-visible .library-arrow { transform: translateX(4px); }

/* The ex-libris plate, paper in both themes, closes the text: the page's closing rule moves
   from above it to below it. */
.center > hr:has(+ .page-footer > .library-plate-end:first-child) { display: none; }
.page-footer:has(> .library-plate-end:first-child) { margin-top: 0; }
.library-plate-row { margin: 2.5rem 0 0; }
.library-plate-end > hr { margin: 2rem 0 0.5rem; }
a.internal.library-plate {
  display: inline-flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.55rem 0.95rem 0.55rem 0.7rem;
  border: 1.5px solid var(--darkgray);
  border-radius: 3px 5px 4px 6px;
  background: ${CREAM};
  color: #2b2b2b;
  text-decoration: none;
  transform: rotate(-0.8deg);
  transition: transform 0.18s ease-out;
}
a.library-plate:hover, a.library-plate:focus-visible { transform: rotate(0deg) scale(1.02); }
.library-plate-words { display: grid; gap: 0.1rem; line-height: 1; }
.library-plate-title {
  font-family: Caveat, cursive;
  font-weight: 700;
  font-size: 1.55rem;
  color: #2b2b2b;
}
.library-plate-note {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-family: Caveat, cursive;
  font-weight: 700;
  font-size: 1.05rem;
  color: #6b6459;
}

/* A phone's header row has no room for the words: the shelf stays, smaller, and the words stay
   for screen readers as the link's name. */
@media (max-width: 600px) {
  .library-run {
    width: auto;
    height: 40px;
  }
  .library-crumb-words {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}
@media (prefers-reduced-motion: reduce) {
  .library-run-own, .library-arrow, a.internal.library-plate { transition: none; }
}
`
  return Link
}) satisfies QuartzComponentConstructor<{ position: "header" | "end" }>
