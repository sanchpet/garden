import type { QuartzComponent, QuartzComponentConstructor } from "../quartz/components/types"
import { FullSlug, resolveRelative, slugTag } from "../quartz/util/path"
import { plain, statusLabel } from "./bookcase"
import type { Species } from "./kinds"
import { RING, ringOf } from "./radar"
import { day } from "./radar-layout"
import { textDates } from "./stream-events"
import { publishedSlugs } from "./garden"
import { translationMark, translationMarkCss } from "./translation-mark"
import { showsLastChange } from "./last-change"
import { writingLabel, writingMinutes } from "./writing-time"

const LABELS = {
  ru: {
    tags: "Теги",
    published: "Опубликовано",
    modified: "Изменено",
    reading: "Чтение",
    writing: "Написание",
    minutes: "мин",
    author: "Автор",
    provider: "Где",
    year: "Год",
    status: "Статус",
    read: "Прочитана",
    taken: "Пройден",
    ring: "На радаре",
    since: "С",
    repo: "Репозиторий",
  },
  en: {
    tags: "Tags",
    published: "Published",
    modified: "Modified",
    reading: "Reading",
    writing: "Writing",
    minutes: "min",
    author: "Author",
    provider: "Where",
    year: "Year",
    status: "Status",
    read: "Finished",
    taken: "Finished",
    ring: "On the radar",
    since: "Since",
    repo: "Repository",
  },
}
// A course is taken, not read: its statuses get their own words.
const COURSE_STATUS: Record<string, Record<string, string>> = {
  ru: { later: "в очереди", "in-progress": "прохожу", done: "пройден" },
  en: { later: "queued", "in-progress": "taking", done: "finished" },
}
const WORDS_PER_MINUTE = 200

// Under the title: the note's annotation (`description`), then tags, last edit and reading
// time on one unframed line. Replaces the Properties table and the content-meta line.
// A catalogue card (`type: book`, `type: course`) or a radar entry (`type: tool`) may have no
// text yet: it shows its own fields instead.
export const NoteHeader = (() => {
  const Header: QuartzComponent = ({ cfg, fileData, ctx }) => {
    const fm = (fileData.frontmatter ?? {}) as Record<string, unknown>
    const text = (fileData as { text?: string }).text
    const classes = Array.isArray(fm.cssclasses) ? fm.cssclasses : []
    const is = (species: Species) => fm.type === species
    const book = is("book")
    const course = is("course")
    const tool = is("tool")
    // The race calendar (`type: races`) is drawn under the note, which may have no text of its own.
    const calendar = is("races")
    // So is the stream, and a list of one species of it.
    const stream = is("stream")
    // A note is headed by its day; an edit date and a reading time say nothing about two lines.
    const note = is("note")
    if ((!text && !book && !course && !tool && !calendar && !stream) || classes.includes("home"))
      return null

    const lang = cfg.locale.startsWith("ru") ? "ru" : "en"
    const l = LABELS[lang]
    const ring = ringOf(fm.ring)
    const finished = fm.status === "done" ? day(fm.finished, lang) || undefined : undefined
    const fields: [string, string | undefined][] = book
      ? [
          [l.author, plain(fm.author)],
          [l.year, plain(fm.year)],
          // A finished book says when instead of repeating that it is read.
          finished ? [l.read, finished] : [l.status, statusLabel(lang, fm.status)],
        ]
      : course
        ? [
            [l.author, plain(fm.author)],
            [l.provider, plain(fm.provider)],
            [l.year, plain(fm.year)],
            finished
              ? [l.taken, finished]
              : [
                  l.status,
                  typeof fm.status === "string" ? COURSE_STATUS[lang][fm.status] : undefined,
                ],
          ]
        : tool
          ? [
              [l.ring, ring && RING[lang][ring].name],
              [l.since, day(fm.since, lang) || undefined],
            ]
          : []
    const repo = tool && typeof fm.repo === "string" && /^https:\/\//.test(fm.repo) ? fm.repo : ""
    const annotation = typeof fm.description === "string" ? fm.description.trim() : ""
    const tags = Array.isArray(fm.tags) ? fm.tags.map(String) : []
    // A text is dated by its release and its editions; any other page by its last change.
    const released = is("post") || is("evergreen") ? textDates(fm) : undefined
    const dates: [string, Date | undefined][] = released
      ? [
          [l.published, released.published ? new Date(released.published) : undefined],
          [l.modified, released.revised ? new Date(released.revised) : undefined],
        ]
      : [[l.modified, showsLastChange(fm.type) ? fileData.dates?.modified : undefined]]
    const words = (text ?? "").split(/\s+/).filter(Boolean).length
    const minutes = Math.ceil(words / WORDS_PER_MINUTE)
    // A text shows the time its writing took, as logged in the vault: reading it is quick
    // because writing it was not.
    const written = released ? writingMinutes(fm.timeEntries) : 0
    const slug = fileData.slug as FullSlug
    const translated = translationMark(
      slug,
      fm.translation,
      ctx.argv.directory,
      publishedSlugs(ctx),
    )

    return (
      <div class="note-header">
        {annotation && <p class="note-annotation">{annotation}</p>}
        <dl class="note-meta">
          {fields.map(
            ([label, value]) =>
              value && (
                <div>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ),
          )}
          {repo && (
            <div>
              <dt>{l.repo}</dt>
              <dd>
                <a class="external" href={repo}>
                  {repo.replace(/^https:\/\/(www\.)?/, "")}
                </a>
              </dd>
            </div>
          )}
          {tags.length > 0 && (
            <div>
              <dt>{l.tags}</dt>
              <dd class="note-tags">
                {tags.map((tag) => (
                  <a
                    class="internal tag-link"
                    href={resolveRelative(slug, `tags/${slugTag(tag)}` as FullSlug)}
                  >
                    {tag}
                  </a>
                ))}
              </dd>
            </div>
          )}
          {dates.map(
            ([label, date]) =>
              date && (
                <div>
                  <dt>{label}</dt>
                  <dd>
                    <time datetime={date.toISOString()}>{day(date, lang)}</time>
                  </dd>
                </div>
              ),
          )}
          {minutes > 0 && !note && (
            <div>
              <dt>{l.reading}</dt>
              <dd>
                {minutes} {l.minutes}
              </dd>
            </div>
          )}
          {written > 0 && (
            <div>
              <dt>{l.writing}</dt>
              <dd>{writingLabel(written, lang)}</dd>
            </div>
          )}
        </dl>
        {translated}
      </div>
    )
  }

  Header.css = `
${translationMarkCss}
.note-annotation {
  margin: 0.75rem 0 1.25rem;
  font-family: var(--bodyFont);
  font-style: italic;
  font-size: 1.1rem;
  color: var(--darkgray);
}
.note-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 2.5rem;
  margin: 0 0 1.5rem;
  font-size: 0.9rem;
}
.note-meta dt {
  font-size: 0.7rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--gray);
}
.note-meta dd {
  margin: 0.2rem 0 0;
}
.note-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
.note-tags a.internal.tag-link {
  padding: 0 0.3rem;
  border: 1px solid var(--lightgray);
  border-radius: 3px;
  background: none;
  font-size: 0.85rem;
}
`
  return Header
}) satisfies QuartzComponentConstructor
