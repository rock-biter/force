// A button at the bottom right of a demo's page that shows its code: the main.ts next to the page,
// highlighted, on black, in a window over the demo. A page loads this file from its index.html; a
// page with no main.ts of its own gets no button.
//
// Nothing of it weighs on the page until the button is pressed: the code of every demo is a file of
// its own for the bundler (import.meta.glob with ?raw, lazily), and so is the highlighter, Shiki,
// which colors code as VS Code does, with its grammars and themes: one language, one theme.

import { REPO } from '../repo.js'

// A demo shown inside a page of the documentation, in a frame: the way back to the home page at
// its top left would lead the frame away, so the page hides it (site.css, .embedded).
if (window.top !== window.self) document.body.classList.add('embedded')

/**
 * The code of each demo, and of each live example of the documentation, as text, loaded when
 * asked: by its path from here.
 */
const sources = import.meta.glob<string>(['../*/main.ts', '../docs/live/*/main.ts'], {
  query: '?raw',
  import: 'default',
})

/**
 * The folder of this page from examples/: "ropes" for ".../force/ropes/", "docs/live/rope-give"
 * for ".../docs/live/rope-give/index.html". The code is the one whose folder ends the address.
 */
const here = location.pathname.replace(/index\.html$/, '').replace(/\/$/, '')
const folder = Object.keys(sources)
  .map((key) => key.slice('../'.length, -'/main.ts'.length))
  .filter((name) => here.endsWith(`/${name}`))
  .sort((a, b) => b.length - a.length)[0]
const load = folder ? sources[`../${folder}/main.ts`] : undefined
if (folder && load) addButton(folder, load)

function addButton(folder: string, load: () => Promise<string>): void {
  const path = `examples/${folder}/main.ts`
  const button = element('button', 'view-code', '</> code')
  button.type = 'button'
  button.title = `See ${path}`

  const dialog = element('dialog', 'code-view')
  dialog.setAttribute('aria-label', path)
  const header = element('header')
  const name = element('span', 'code-name', path)
  const github = element('a', '', 'GitHub')
  github.href = `${REPO}/blob/main/${path}`
  github.target = '_blank'
  github.rel = 'noopener'
  const copy = element('button', '', 'copy')
  copy.type = 'button'
  const close = element('button', '', '×')
  close.type = 'button'
  close.setAttribute('aria-label', 'close')
  const body = element('div', 'code-body', 'loading…')
  header.append(name, github, copy, close)
  dialog.append(header, body)
  document.body.append(button, dialog)

  let code: string | undefined
  button.addEventListener('click', async () => {
    dialog.showModal()
    if (code !== undefined) return
    try {
      code = await load()
      body.innerHTML = await highlight(code)
    } catch (error) {
      body.textContent = `The code could not be loaded: ${error}`
    }
  })
  close.addEventListener('click', () => dialog.close())
  // a click on the dark around the window closes it too
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close()
  })
  copy.addEventListener('click', async () => {
    if (code === undefined) return
    await navigator.clipboard.writeText(code)
    copy.textContent = 'copied'
    setTimeout(() => {
      copy.textContent = 'copy'
    }, 1500)
  })
}

/** The code as HTML, colored as TypeScript on a black background. */
async function highlight(code: string): Promise<string> {
  const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
    import('shiki/core'),
    import('shiki/engine/javascript'),
  ])
  const highlighter = await createHighlighterCore({
    themes: [import('shiki/themes/vitesse-black.mjs')],
    langs: [import('shiki/langs/typescript.mjs')],
    engine: createJavaScriptRegexEngine(),
  })
  return highlighter.codeToHtml(code, { lang: 'typescript', theme: 'vitesse-black' })
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag)
  if (className) made.className = className
  if (text) made.textContent = text
  return made
}
