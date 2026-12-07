// The documentation: the pages of docs/manual/, written in markdown, shown one at a time with the
// table of contents on the left, in groups, and a search over every page. A page's address is its
// file's name: docs/manual/a-step.md is #a-step. A new page shows up here by itself.
//
// A link alone on its line, to a demo's folder and with the title "demo", becomes the demo itself;
// with the title "live", one of the small examples of docs/live/ (docs/manual/FORMAT.md). Both
// start only when clicked: a page that ran every WebGPU scene it shows would be slow.

import { marked } from 'marked'
import { chapterOf, fixLinks } from '../links.js'
import { REPO } from '../repo.js'

const files = import.meta.glob<string>('../../docs/manual/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
})
const figures = import.meta.glob<string>('../../docs/manual/figures/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** The groups of the table of contents, in their order. */
const GROUPS = [
  'Start',
  'Rendering',
  'How the engine works',
  'Rigid body shapes',
  'API',
  'For agents',
]

interface Page {
  slug: string
  title: string
  group: string
  order: number
  /** The markdown, without its front block. */
  text: string
  /** Plain words, for the search: the headings, and the text. */
  headings: string[]
  words: string
}

/** The block at the top of a page: `key: value` lines between two `---`. */
function frontOf(text: string): { fields: Record<string, string>; body: string } {
  const match = text.match(/^---\n([\s\S]*?)\n---\n/)
  if (!match) return { fields: {}, body: text }
  const fields: Record<string, string> = {}
  for (const line of match[1].split('\n')) {
    const at = line.indexOf(':')
    if (at > 0) fields[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return { fields, body: text.slice(match[0].length) }
}

/** Markdown as plain words: what a search reads. */
const plain = (markdown: string) =>
  markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#*_`>|-]/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()

const pages: Page[] = Object.entries(files)
  .filter(([key]) => !key.endsWith('/FORMAT.md'))
  .map(([key, raw]) => {
    const slug = key.split('/').at(-1)?.replace(/\.md$/, '') ?? key
    const { fields, body } = frontOf(raw)
    return {
      slug,
      title: fields.title ?? slug,
      group: fields.group ?? 'Start',
      order: Number(fields.order ?? 99),
      text: body,
      headings: [...body.matchAll(/^#{2,3} (.+)$/gm)].map((m) => m[1]),
      words: plain(body),
    }
  })
  .sort(
    (a, b) =>
      (GROUPS.indexOf(a.group) + 1 || 99) - (GROUPS.indexOf(b.group) + 1 || 99) ||
      a.order - b.order,
  )

const bySlug = new Map(pages.map((page) => [page.slug, page]))
const article = document.querySelector<HTMLElement>('.docs-page article') as HTMLElement
const pager = document.querySelector<HTMLElement>('.docs-pager') as HTMLElement
const groups = document.querySelector<HTMLElement>('.docs-groups') as HTMLElement
const search = document.querySelector<HTMLInputElement>('.docs-search') as HTMLInputElement
const results = document.querySelector<HTMLOListElement>('.docs-results') as HTMLOListElement
const toggle = document.querySelector<HTMLButtonElement>('.docs-toggle') as HTMLButtonElement

// ---- the table of contents ------------------------------------------------------------------

for (const group of GROUPS) {
  const inGroup = pages.filter((page) => page.group === group)
  if (!inGroup.length) continue
  const title = document.createElement('h2')
  title.textContent = group
  const list = document.createElement('ul')
  for (const page of inGroup) {
    const item = document.createElement('li')
    const link = document.createElement('a')
    link.href = `#${page.slug}`
    link.textContent = page.title
    link.dataset.slug = page.slug
    item.append(link)
    list.append(item)
  }
  groups.append(title, list)
}

// On a narrow screen the table of contents is folded away, behind a button.
toggle.addEventListener('click', () => {
  const open = !document.body.classList.contains('toc-open')
  document.body.classList.toggle('toc-open', open)
  toggle.setAttribute('aria-expanded', String(open))
})

// ---- the search -----------------------------------------------------------------------------

/** Pages that hold every word asked, the best first: a word in the title counts most. */
function find(query: string): { page: Page; around: string }[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return pages
    .map((page) => {
      const title = page.title.toLowerCase()
      const headings = page.headings.join(' ').toLowerCase()
      let score = 0
      for (const word of words) {
        if (!page.words.includes(word) && !title.includes(word)) return { page, score: 0, at: -1 }
        score += (title.includes(word) ? 10 : 0) + (headings.includes(word) ? 4 : 0) + 1
      }
      return { page, score, at: page.words.indexOf(words[0]) }
    })
    .filter((found) => found.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ page, at }) => ({
      page,
      around: at < 0 ? '' : `…${page.words.slice(Math.max(0, at - 40), at + 80)}…`,
    }))
}

search.addEventListener('input', () => {
  const found = find(search.value)
  results.replaceChildren()
  results.hidden = !search.value.trim()
  groups.hidden = !results.hidden
  if (!search.value.trim()) return
  if (!found.length) {
    const none = document.createElement('li')
    none.className = 'none'
    none.textContent = 'nothing found'
    results.append(none)
    return
  }
  for (const { page, around } of found) {
    const item = document.createElement('li')
    const link = document.createElement('a')
    link.href = `#${page.slug}`
    link.textContent = page.title
    const snippet = document.createElement('p')
    snippet.textContent = around
    item.append(link, snippet)
    results.append(item)
  }
})
search.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') results.querySelector('a')?.click()
  if (event.key === 'Escape') {
    search.value = ''
    search.dispatchEvent(new Event('input'))
  }
})

// ---- a page ---------------------------------------------------------------------------------

/**
 * What of the repo has a page on the site, by its path from the root of the repo: a page of the
 * manual opens here, a chapter on the logbook's page, a demo or a live example as itself.
 */
const onSite = (path: string, hash: string): string | undefined => {
  const slug = path.match(/^docs\/manual\/([^/]+)\.md$/)?.[1]
  if (slug && bySlug.has(slug)) return `#${slug}${hash ? `/${hash.slice(1)}` : ''}`
  const chapter = chapterOf(path)
  if (chapter) return `../logbook/#${chapter}`
  const live = path.match(/^examples\/docs\/live\/([^/]+)\/?$/)?.[1]
  if (live) return `./live/${live}/`
  const demo = path.match(/^examples\/([^/]+)\/?$/)?.[1]
  return demo ? `../${demo}/` : undefined
}

/**
 * A demo or a live example in the page, in place of the paragraph that links it: its picture, or
 * a plain frame, until a click starts it in a frame of its own.
 */
function embed(paragraph: HTMLElement, link: HTMLAnchorElement, kind: string): void {
  const address = link.getAttribute('href') ?? ''
  if (!/^\.\.?\//.test(address)) return // not a page of the site
  const box = document.createElement('figure')
  box.className = `docs-embed ${kind}`
  const start = document.createElement('button')
  start.type = 'button'
  start.textContent = `▶ ${link.textContent}`
  const demo = kind === 'demo' ? address.match(/^\.\.\/([^/]+)\/$/)?.[1] : undefined
  if (demo) box.style.backgroundImage = `url(../shots/${demo}.jpg)`
  const caption = document.createElement('figcaption')
  const open = document.createElement('a')
  open.href = address
  open.target = '_blank'
  open.rel = 'noopener'
  open.textContent = 'open in its own page ↗'
  caption.append(`${kind === 'demo' ? 'Demo' : 'Live example'}: ${link.textContent} · `, open)
  start.addEventListener('click', () => {
    const frame = document.createElement('iframe')
    frame.src = address
    frame.title = link.textContent ?? kind
    frame.allow = 'fullscreen'
    start.replaceWith(frame)
    box.classList.add('running')
  })
  box.append(start)
  paragraph.replaceWith(box, caption)
}

/**
 * A name for a heading, to link to it, as GitHub makes it: "The order of the passes" gives
 * "the-order-of-the-passes", "Drawing with three.js" gives "drawing-with-threejs".
 */
const anchorOf = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^\w\- ]+/g, '')
    .replace(/ /g, '-')

let highlighter: Promise<(code: string) => string> | undefined
/** TypeScript colored as in an editor, on the paper of the site: Shiki, loaded once, when needed. */
function colors(): Promise<(code: string) => string> {
  highlighter ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
      import('shiki/core'),
      import('shiki/engine/javascript'),
    ])
    const shiki = await createHighlighterCore({
      themes: [import('shiki/themes/vitesse-light.mjs')],
      langs: [import('shiki/langs/typescript.mjs')],
      engine: createJavaScriptRegexEngine(),
    })
    return (code: string) => shiki.codeToHtml(code, { lang: 'typescript', theme: 'vitesse-light' })
  })()
  return highlighter
}

async function show(slug: string, heading = ''): Promise<void> {
  const page = bySlug.get(slug) ?? pages[0]
  if (!page) return
  document.title = `FORCE docs: ${page.title}`
  const file = `docs/manual/${page.slug}.md`
  // The pages are ours, written in this repo: their HTML can go in as it is.
  article.innerHTML = `<h1>${page.title}</h1>${await marked.parse(page.text)}`
  for (const image of article.querySelectorAll('img')) {
    const src = image.getAttribute('src') ?? ''
    const url = figures[`../../docs/manual/${src.replace(/^\.\//, '')}`]
    if (url) image.src = url
  }
  for (const heading of article.querySelectorAll('h2, h3')) {
    heading.id = anchorOf(heading.textContent ?? '')
  }
  // a link to a heading of this page: the address of the page comes first, then the heading
  for (const link of article.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
    link.setAttribute('href', `#${page.slug}/${(link.getAttribute('href') ?? '').slice(1)}`)
  }
  fixLinks(article, file, onSite)
  // a demo or a live example, alone in its paragraph
  for (const link of article.querySelectorAll<HTMLAnchorElement>('p > a[title]')) {
    const kind = link.title
    const paragraph = link.parentElement as HTMLElement
    if ((kind === 'demo' || kind === 'live') && paragraph.childNodes.length === 1) {
      embed(paragraph, link, kind)
    }
  }
  // the next page and the one before, and the file on GitHub
  const at = pages.indexOf(page)
  pager.replaceChildren()
  for (const [other, label] of [
    [pages[at - 1], '← '],
    [pages[at + 1], ''],
  ] as const) {
    const link = document.createElement('a')
    if (other) {
      link.href = `#${other.slug}`
      link.textContent = label ? `${label}${other.title}` : `${other.title} →`
    }
    pager.append(link)
  }
  const edit = document.createElement('a')
  edit.href = `${REPO}/blob/main/${file}`
  edit.target = '_blank'
  edit.rel = 'noopener'
  edit.className = 'docs-edit'
  edit.textContent = 'this page on GitHub ↗'
  pager.append(edit)
  // the page in the table of contents
  for (const link of groups.querySelectorAll<HTMLAnchorElement>('a')) {
    link.classList.toggle('here', link.dataset.slug === page.slug)
  }
  document.body.classList.remove('toc-open')
  toggle.setAttribute('aria-expanded', 'false')
  // the top of the page, or the heading asked for
  const target = heading && document.getElementById(heading)
  if (target) target.scrollIntoView()
  else window.scrollTo(0, 0)
  // the code, colored once the page is there
  const blocks = [...article.querySelectorAll<HTMLElement>('pre > code')]
  if (blocks.length) {
    // With no colors the code stays as it is, plain: the next page tries again.
    const paint = await colors().catch(() => {
      highlighter = undefined
      return undefined
    })
    if (!paint) return
    if (location.hash && location.hash.slice(1).split('/')[0] !== page.slug) return // another page meanwhile
    for (const code of blocks) {
      const language = code.className.match(/language-(\w+)/)?.[1]
      if (language && !['ts', 'js', 'typescript', 'javascript'].includes(language)) continue
      const box = document.createElement('div')
      box.innerHTML = paint(code.textContent ?? '')
      // the paper of the page shows through, not the theme's own background
      for (const pre of box.querySelectorAll('pre')) pre.style.removeProperty('background-color')
      code.parentElement?.replaceWith(...box.childNodes)
    }
  }
}

/** `#a-step` is a page, `#a-step/the-substeps` a heading of it. */
const route = () => {
  const [slug, heading] = decodeURIComponent(location.hash.slice(1)).split('/')
  return show(slug || pages[0]?.slug || '', heading)
}
window.addEventListener('hashchange', route)
await route()
