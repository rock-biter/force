// The showcase: projects made with FORCE, which are online on sites of their own. Two views in
// one page, as the showcase of three.js has: a grid of pictures, one for each project, and,
// once one is chosen, the project running in a frame (an <iframe>) with the list of them all in
// a column on the left.
//
// The address says which, after the #: ".../showcase/" is the grid, ".../showcase/#floating-cloth"
// is that project. So a link to a project can be shared.

import showcaseJson from './showcase.json?raw'

/** A project: a short name for the address, its title, what it is, in two lines of a card at most
 * (some 55 letters), and where it is online. */
interface Project {
  id: string
  title: string
  text: string
  url: string
  /** Who made it, when it is not us. */
  by?: string
}
const projects: Project[] = JSON.parse(showcaseJson)

const tiles = document.querySelector<HTMLElement>('.tiles')
const cards = document.querySelector<HTMLElement>('.cards')
const stage = document.querySelector<HTMLIFrameElement>('.stage')
const toggle = document.querySelector<HTMLButtonElement>('.toggle')
const now = document.querySelector<HTMLElement>('.now')
const out = document.querySelector<HTMLElement>('.out')
if (!tiles || !cards || !stage) throw new Error('the page is not as main.ts expects it')

/** The picture of a project, taken by scripts/demo-shots.mjs and kept in public/shots/showcase/. */
function pictureOf(project: Project, alt: string): HTMLImageElement {
  const picture = document.createElement('img')
  picture.src = `../shots/showcase/${project.id}.webp`
  picture.alt = alt
  picture.width = 640
  picture.height = 400
  picture.loading = 'lazy'
  return picture
}

const links = new Map<string, HTMLAnchorElement>()
for (const project of projects) {
  // In the grid, the picture alone: its title is what a screen reader says, and what shows when
  // the pointer rests on it.
  const tile = document.createElement('a')
  tile.href = `#${project.id}`
  tile.title = project.title
  tile.append(pictureOf(project, project.title))
  const square = document.createElement('li')
  square.append(tile)
  tiles.append(square)

  // In the list, a card: the picture, the title, who made it and a line about it.
  const link = document.createElement('a')
  link.className = 'project'
  link.href = `#${project.id}`
  const title = document.createElement('h2')
  title.textContent = project.title
  link.append(pictureOf(project, ''), title)
  if (project.by) {
    const by = document.createElement('p')
    by.textContent = `by ${project.by}`
    link.append(by)
  }
  const text = document.createElement('p')
  text.textContent = project.text
  link.append(text)
  const card = document.createElement('li')
  card.append(link)
  cards.append(card)
  links.set(project.id, link)
}

/** Opens or closes the list, where it is a drawer. */
function openList(open: boolean) {
  document.body.dataset.list = open ? 'open' : 'closed'
  toggle?.setAttribute('aria-expanded', String(open))
}
toggle?.addEventListener('click', () => openList(document.body.dataset.list !== 'open'))
document.querySelector('.veil')?.addEventListener('click', () => openList(false))
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') openList(false)
})

/** Puts a page in the frame. Replaced, not opened: the frame then adds nothing to the history,
 * and one step back in the browser is one step back here. */
function frame(address: string) {
  if (stage?.contentWindow) stage.contentWindow.location.replace(address)
  else if (stage) stage.src = address
}

let shown: string | undefined
/** Shows the project the address asks for, or the grid when it asks for none. */
function show(smooth: boolean) {
  const asked = decodeURIComponent(location.hash.slice(1))
  const project = projects.find((each) => each.id === asked)
  openList(false)
  if (!project) {
    document.body.dataset.view = 'grid'
    document.title = 'FORCE: showcase'
    // An empty page in the frame: the project that was there stops running.
    if (shown) frame('about:blank')
    shown = undefined
    return
  }
  document.body.dataset.view = 'project'
  if (project.id === shown) return
  shown = project.id
  for (const [id, link] of links) {
    if (id === project.id) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  links.get(project.id)?.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' })
  document.title = `FORCE: ${project.title}`
  if (now) now.textContent = project.title
  const site = document.createElement('a')
  site.href = project.url
  site.target = '_blank'
  site.rel = 'noopener'
  site.textContent = 'open on its own site ↗'
  out?.replaceChildren(site)
  frame(project.url)
}

// The way back to the grid is the address with nothing after the #. Followed as a link it would
// load the page again: the address is changed here instead, and the grid shown.
document.querySelector('.all')?.addEventListener('click', (event) => {
  event.preventDefault()
  history.pushState(null, '', location.pathname)
  show(false)
})

window.addEventListener('popstate', () => show(true))
show(false)
