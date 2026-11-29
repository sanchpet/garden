import { LANGUAGES, languageOf, twinsOf, type Language } from "./languages"

// `translation` sits on the translated page only: `machine` is the AI's translation the owner has
// not edited, `edited` one he has. Without it the page is his own text. The original is the page
// at the same path in the other language, so the field names no language.
export const TRANSLATIONS = ["machine", "edited"] as const
export type Translation = (typeof TRANSLATIONS)[number]

export function translationOf(value: unknown): Translation | undefined {
  return TRANSLATIONS.find((kind) => kind === value)
}

// Keyed by the language of the translated page; with two languages the original is the other one.
const MARK: Record<Language, Record<Translation | "original" | "see" | "about", string>> = {
  ru: {
    machine: "Машинный перевод с английского, я его ещё не вычитывал",
    edited: "Переведено с английского с помощью ИИ, вычитано мной",
    original: "оригинал",
    see: "см. оригинал",
    about: "О двух языках сайта",
  },
  en: {
    machine: "Machine-translated from Russian, not yet edited by me",
    edited: "Translated from Russian with AI, edited by me",
    original: "original",
    see: "see original",
    about: "About the two languages",
  },
}

// The sentence is the owner's to word: a `## translation machine` / `## translation edited` section
// of `<lang>/site.md` replaces the engine's own, as the feed note does.
export function markOf(lang: Language, kind: Translation, own?: string) {
  const words = MARK[lang]
  return {
    text: own?.trim() || words[kind],
    original: words.original,
    see: words.see,
    about: words.about,
  }
}

// The home page is the owner's own text in each language: it never carries the mark.
export function isHome(slug: string): boolean {
  const lang = languageOf(slug)
  return lang !== undefined && slug === `${lang}/index`
}

// The one published page the translation was made from, if it exists.
export function originalOf(slug: string, published: Set<string>): string | undefined {
  return twinsOf(slug).find((twin) => published.has(twin))
}

// The feed's text has no links: the line names the original by its address.
export function feedLine(
  lang: Language,
  kind: Translation,
  originalUrl?: string,
  own?: string,
): string {
  const { text, original } = markOf(lang, kind, own)
  const sentence = /[.!?…]$/.test(text) ? text : `${text}.`
  return originalUrl ? `${sentence} ${capital(original)}: ${originalUrl}` : sentence
}

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

// For the build log: a value the engine does not know, or a translation with nothing to translate from.
export function translationProblems(
  pages: { slug: string; frontmatter: Record<string, unknown> }[],
): string[] {
  const slugs = new Set(pages.map((page) => page.slug))
  return pages.flatMap(({ slug, frontmatter: { translation } }) => {
    if (translation === undefined || translation === null) return []
    if (!translationOf(translation)) {
      return [`${slug}: unknown translation ${JSON.stringify(translation)}, no mark shown`]
    }
    if (!languageOf(slug)) return [`${slug}: translation set outside a language folder`]
    if (isHome(slug)) return [`${slug}: the home page is the owner's own text, no mark shown`]
    if (!originalOf(slug, slugs)) {
      const others = LANGUAGES.filter((lang) => lang !== languageOf(slug)).join("/")
      return [`${slug}: translation set but no ${others} original at the same path`]
    }
    return []
  })
}
