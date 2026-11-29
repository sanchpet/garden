import { FullSlug, resolveRelative } from "../quartz/util/path"
import { languageOf } from "./languages"
import { plainText, siteText } from "./site-texts"
import { markOf, originalOf, translationOf } from "./translation"

// Under the fields of a translated page: what kind of translation it is, a link to the original,
// and the language note the switch shows, folded. Nothing for an unknown value or the owner's text.
export function translationMark(
  slug: FullSlug,
  value: unknown,
  contentDir: string,
  published: Set<string>,
) {
  const kind = translationOf(value)
  const lang = languageOf(slug)
  if (!kind || !lang) return null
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
              {mark.original}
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
