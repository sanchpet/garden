import type { QuartzComponent, QuartzComponentConstructor } from "../quartz/components/types"
import { FullSlug } from "../quartz/util/path"
import { hasContents, type TocEntry } from "./dash-toc-logic"
import { languageOf, type Language } from "./languages"
// @ts-ignore
import script from "./margin-toc.inline"

const LABEL: Record<Language, string> = { ru: "Оглавление", en: "Contents" }

// The dashes say where the reader is but not what the text holds. At the top of the note the
// same contents stand written out in the left margin, level with the first paragraph
// (margin-toc.inline.ts), and scroll away with the opening; the dashes stay for navigation
// further down. Same margin, same breakpoint.
export const MarginToc = (() => {
  const Toc: QuartzComponent = ({ fileData }) => {
    const toc = fileData.toc as TocEntry[] | undefined
    if (!hasContents(toc)) return null
    const lang = languageOf(fileData.slug as FullSlug) ?? "en"
    return (
      <nav class="margin-toc" aria-label={LABEL[lang]}>
        <p class="margin-toc-label">{LABEL[lang]}</p>
        <ol>
          {toc.map((entry) => (
            <li class={`depth-${Math.min(entry.depth, 2)}`}>
              <a href={`#${entry.slug}`} data-no-popover>
                {entry.text}
              </a>
            </li>
          ))}
        </ol>
      </nav>
    )
  }

  Toc.afterDOMLoaded = script
  Toc.css = `
nav.margin-toc {
  display: none;
}
@media (min-width: 1201px) {
  .page[data-frame="default"] > #quartz-body > .center {
    position: relative;
  }
  /* Right edge clear of the dash strip, which sits against the text and swells rightwards. */
  .center nav.margin-toc {
    display: block;
    /* Without the script no top: it keeps its place in the flow, level with the title. Above the
       left sidebar, which is sticky over this margin and would take its clicks. */
    position: absolute;
    z-index: 2;
    right: calc(100% + 4.5rem);
    width: 14rem;
    text-align: right;
  }
  .popover nav.margin-toc {
    display: none;
  }
}
nav.margin-toc .margin-toc-label {
  margin: 0 0 0.6rem;
  font-family: "Caveat", cursive;
  font-weight: 700;
  font-size: 1.45rem;
  line-height: 1;
  color: var(--darkgray);
}
nav.margin-toc ol {
  margin: 0;
  padding: 0;
  list-style: none;
}
nav.margin-toc li {
  margin: 0 0 0.45rem;
  font-size: 0.92rem;
  line-height: 1.3;
  text-wrap: balance;
}
nav.margin-toc li.depth-1 {
  font-size: 0.85rem;
}
nav.margin-toc li.depth-2 {
  font-size: 0.8rem;
}
nav.margin-toc a {
  font-weight: 400;
  color: var(--darkgray);
  text-decoration: none;
  background: none;
}
nav.margin-toc li.depth-0 a {
  font-weight: 500;
  color: var(--dark);
}
nav.margin-toc a:hover,
nav.margin-toc a:focus-visible {
  color: var(--secondary);
}
@media print {
  nav.margin-toc {
    display: none;
  }
}
`
  return Toc
}) satisfies QuartzComponentConstructor
