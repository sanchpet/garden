import { FullSlug, resolveRelative } from "../quartz/util/path"
import { languageOf } from "./languages"
import { plainText, siteText } from "./site-texts"
import { isHome, markOf, originalOf, translationOf } from "./translation"

// A slip of paper stuck to a translated page: what kind of translation it is, a link to the
// original, and the language note the switch shows, folded. Nothing for an unknown value, the
// owner's text, or the home page.
export function translationMark(
  slug: FullSlug,
  value: unknown,
  contentDir: string,
  published: Set<string>,
) {
  const kind = translationOf(value)
  const lang = languageOf(slug)
  if (!kind || !lang || isHome(slug)) return null
  const own = siteText(contentDir, lang, `translation ${kind}`)
  const mark = markOf(lang, kind, own && plainText(own))
  const original = originalOf(slug, published)
  const note = siteText(contentDir, lang, "language")
  return (
    <aside class="translation-mark" lang={lang}>
      <p>
        {mark.text}
        {original && (
          <span class="to-original">
            {" · "}
            <a
              class="internal"
              href={resolveRelative(slug, original as FullSlug)}
              hreflang={languageOf(original)}
            >
              {mark.see}
            </a>
          </span>
        )}
      </p>
      {note && (
        <details>
          <summary>{mark.about}</summary>
          <p>{plainText(note)}</p>
        </details>
      )}
    </aside>
  )
}

export const translationMarkCss = `
/* A translation carries a slip of paper taped to the page: cream with ink in both themes, like
   every paper object, a hand-cut edge, tilted a little. In the column under the fields; in the
   left margin above the contents where there is one. */
.translation-mark {
  position: relative;
  width: fit-content;
  max-width: min(100%, 20rem);
  margin: 0.4rem 0 1.75rem 0.15rem;
  padding: 0.8rem 0.95rem 0.55rem;
  border: 1.5px solid var(--darkgray);
  border-radius: 3px 5px 4px 6px;
  background: #f5ecdc;
  color: #2b2b2b;
  transform: rotate(-1.2deg);
  transition:
    transform 160ms cubic-bezier(0.2, 0, 0, 1),
    box-shadow 160ms ease-out;
}
/* A strip of tape over the top edge, translucent so the cut of the slip shows through it. */
.translation-mark::before {
  content: "";
  position: absolute;
  top: -0.6rem;
  left: 50%;
  width: 3.6rem;
  height: 1.1rem;
  background: rgb(227 217 196 / 0.82);
  box-shadow: inset 0 0 0 1px rgb(107 100 89 / 0.18);
  transform: translateX(-50%) rotate(3deg);
  pointer-events: none;
}
/* Ink on paper: the base sets every paragraph in the theme's text colour. */
.translation-mark p {
  color: #2b2b2b;
}
.translation-mark > p {
  margin: 0;
  font-family: "Caveat", cursive;
  font-weight: 700;
  font-size: 1.1rem;
  line-height: 1.15;
}
.translation-mark a.internal {
  padding: 0;
  background: none;
  color: #1e3959;
}
.translation-mark a.internal:hover {
  color: #8c2f39;
}
.translation-mark .to-original {
  white-space: nowrap;
}
.translation-mark summary {
  width: fit-content;
  margin-top: 0.3rem;
  font-family: "Caveat", cursive;
  font-weight: 700;
  font-size: 1rem;
  color: #6b6459;
  cursor: pointer;
}
.translation-mark summary:hover,
.translation-mark details[open] summary {
  color: #1e3959;
}
.translation-mark summary:focus-visible {
  outline: 2px solid #1e3959;
  outline-offset: 2px;
  border-radius: 2px;
}
.translation-mark details > p {
  margin: 0.35rem 0 0.2rem;
  font-family: var(--bodyFont);
  font-size: 0.85rem;
  line-height: 1.45;
}
/* Opened, the slip is lifted off the page: it straightens and floats over what lies below. */
.translation-mark:has(details[open]) {
  z-index: 60;
  transform: rotate(0deg);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
}
/* Where the left margin exists the slip is stuck there, level with the top of the page and
   right against the text, so it scrolls away with the article; the contents start below it.
   Only on a page: in a link preview it stays in the column. */
@media (min-width: 1201px) {
  .page-header:has(.translation-mark) {
    position: relative;
  }
  .page-header .translation-mark {
    position: absolute;
    top: 0.25rem;
    right: calc(100% + 1.6rem);
    width: 12.5rem;
    max-width: none;
    margin: 0;
    /* The left sidebar is a sticky layer (z-index 1) as tall as the contents: without this the
       slip sits under it and takes no click. Below the docked contents and their veil (50). */
    z-index: 2;
  }
  .page:has(.page-header .translation-mark) nav.dash-toc {
    margin-top: max(clamp(3rem, 20vh, 11rem), 9.5rem);
  }
}
@media (prefers-reduced-motion: reduce) {
  .translation-mark {
    transition: none;
  }
}
@media print {
  .translation-mark {
    transform: none;
  }
}
`
