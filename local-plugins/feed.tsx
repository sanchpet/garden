import type { BuildCtx } from "../quartz/util/ctx"
import type { QuartzEmitterPlugin } from "../quartz/plugins/types"
import { write } from "../quartz/plugins/emitters/helpers"
import type { FullSlug } from "../quartz/util/path"
import { LANGUAGES, languageOf } from "./languages"
import {
  blocksHtml,
  blocksText,
  buildFeed,
  entryOf,
  FEED_STYLESHEET,
  firstImage,
  pageUrl,
  renderFeed,
  type Entry,
} from "./feed-atom"
import { feedNote } from "./feed-note"
import { FEED_SCRIPT, feedScript } from "./feed-copy"
import { feedCss } from "./feed-style"
import { publishedSlugs } from "./garden"
import { plainText, siteText } from "./site-texts"
import { feedLine, originalOf, translationOf } from "./translation"
import { textFontFaces } from "./fonts"

// publish.yaml greps the build log for this to report what the feed could not take as written.
export const FEED_PROBLEM_MARK = "garden: feed problem"

// What the site publishes, as a contract for readers and for the poster in publish.yaml:
// one Atom feed per language, holding texts only (posts, evergreen texts, notes), not the
// catalogue events of the stream. An entry's id is the
// text's address, so a new edition of a text moves `updated` and makes no new entry.
export const PublicationFeed: QuartzEmitterPlugin = () => ({
  name: "PublicationFeed",
  async *emit(ctx, content) {
    const { baseUrl, pageTitle } = ctx.cfg.configuration
    const site = { base: `https://${baseUrl}`, title: pageTitle, author: pageTitle }
    const entries: Entry[] = []
    for (const [tree, file] of content) {
      // Notes only: tag and folder listings are virtual pages with no source file.
      if (!file.data.filePath?.endsWith(".md")) continue
      const slug = file.data.slug!
      const frontmatter = (file.data.frontmatter ?? {}) as Record<string, unknown>
      // Only a note is posted as its own text, and there its paragraphs must survive.
      const note = frontmatter.type === "note"
      const text = note ? blocksText(tree) : undefined
      const html = note ? blocksHtml(tree, pageUrl(site.base, slug)) : undefined
      const image = note ? firstImage(tree) : undefined
      const { entry, warnings } = entryOf(
        {
          slug,
          lang: languageOf(slug),
          frontmatter,
          text,
          html,
          image,
          translated: translatedLine(slug, frontmatter.translation, ctx, site.base),
        },
        site.base,
      )
      for (const warning of warnings) console.warn(`${FEED_PROBLEM_MARK}: ${warning}`)
      if (entry) entries.push(entry)
    }
    for (const lang of LANGUAGES) {
      yield write({
        ctx,
        slug: `${lang}/feed` as FullSlug,
        ext: ".xml",
        content: renderFeed({
          ...buildFeed(entries, lang, site),
          note: feedNote(siteText(ctx.argv.directory, lang, "feed"), lang),
        }),
      })
    }
    yield write({
      ctx,
      slug: FEED_STYLESHEET.slice(1).replace(/\.css$/, "") as FullSlug,
      ext: ".css",
      content: feedCss(textFontFaces()),
    })
    yield write({
      ctx,
      slug: FEED_SCRIPT.slice(1).replace(/\.js$/, "") as FullSlug,
      ext: ".js",
      content: feedScript(),
    })
  },
  externalResources: (ctx) => ({
    additionalHead: [
      (pageData) => (
        <link
          rel="alternate"
          type="application/atom+xml"
          title={ctx.cfg.configuration.pageTitle}
          href={`/${languageOf(pageData.slug) ?? LANGUAGES[0]}/feed.xml`}
        />
      ),
    ],
  }),
})

function translatedLine(
  slug: string,
  value: unknown,
  ctx: BuildCtx,
  base: string,
): string | undefined {
  const kind = translationOf(value)
  const lang = languageOf(slug)
  if (!kind || !lang) return undefined
  const original = originalOf(slug, publishedSlugs(ctx))
  const own = siteText(ctx.argv.directory, lang, `translation ${kind}`)
  return feedLine(lang, kind, original && pageUrl(base, original), own && plainText(own))
}
