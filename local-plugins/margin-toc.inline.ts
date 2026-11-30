// The written-out contents stand level with the first paragraph of the text, not with the title:
// the reader meets them where reading starts. The paragraph moves as fonts and pictures arrive,
// so the place is measured again whenever the article changes size. Without the script the
// list stays level with the title.
document.addEventListener("nav", () => {
  const nav = document.querySelector<HTMLElement>(".center nav.margin-toc")
  const article = document.querySelector<HTMLElement>(".center article")
  if (!nav || !article) return
  const first = () =>
    article.querySelector<HTMLElement>("p.dropcap") ??
    [...article.querySelectorAll<HTMLElement>(".markdown-preview-view > p")].find((p) =>
      p.textContent?.trim(),
    )
  const place = () => {
    const p = first()
    const box = nav.offsetParent as HTMLElement | null
    if (!p || !box) return
    const top = p.getBoundingClientRect().top - box.getBoundingClientRect().top
    nav.style.top = `${Math.round(top)}px`
  }
  place()
  const observer = new ResizeObserver(place)
  observer.observe(article)
  window.addCleanup(() => observer.disconnect())
})
