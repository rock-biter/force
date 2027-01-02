import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import typegpu from 'unplugin-typegpu/vite'
import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite'

const root = fileURLToPath(new URL('.', import.meta.url))

// The pages of the site: the home page, every folder here that has an index.html of its own, and
// the small live examples of the documentation, in docs/live/<name>/.
const pagesIn = (folder: string) =>
  existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && existsSync(`${folder}${entry.name}/index.html`))
        .map((entry) => `${folder}${entry.name}/index.html`)
    : []
const pages = [...pagesIn(root), ...pagesIn(`${root}docs/live/`)]

/** Where the site is online, from package.json: "https://<user>.github.io/force/". */
const SITE: string = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).homepage

/**
 * Adds to every page what they all share: the icon of the tab, and the tags a social network or a
 * chat reads to draw the preview of a link (Open Graph). A page only writes its own <title> and
 * <meta name="description">: the rest is worked out from those two.
 */
function sharedHead(): Plugin {
  return {
    name: 'force:shared-head',
    transformIndexHtml(html, context) {
      // "/topic-map/index.html" when building, "/topic-map/" in the dev server: keep the folder.
      const folder = context.path.replace(/^\/|index\.html$/g, '')
      const toRoot = '../'.repeat(folder.split('/').filter(Boolean).length) || './'

      const title = html.match(/<title>([^<]*)<\/title>/)?.[1] ?? 'FORCE'
      const description = html.match(/<meta\s+name="description"\s+content="([^"]*)"/)?.[1]

      // A preview is drawn by another site, far from this page: it needs full addresses.
      const mannequin = folder === 'mannequin/'
      const preview: Record<string, string> = {
        'og:type': 'website',
        'og:site_name': 'FORCE',
        'og:title': title,
        ...(description ? { 'og:description': description } : {}),
        'og:url': SITE + folder,
        'og:image': SITE + (mannequin ? 'og-mannequin.jpg' : 'og.jpg'),
        'og:image:width': '1200',
        'og:image:height': '675',
        'og:image:alt': mannequin
          ? 'FORCE soft-body mannequin demo with a checkered 3D torso'
          : 'FORCE, GPU physics engine: a cube of blue particles collapsing onto a grid',
      }

      const tags: HtmlTagDescriptor[] = [
        {
          tag: 'link',
          attrs: { rel: 'icon', type: 'image/svg+xml', href: `${toRoot}favicon.svg` },
        },
        ...Object.entries(preview).map(([property, content]) => ({
          tag: 'meta',
          attrs: { property, content },
        })),
        // X shows the picture large, over the title, only when asked.
        { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
      ]
      return tags.map((tag) => ({ ...tag, injectTo: 'head' as const }))
    },
  }
}

/** Where the repo's files are served as they are: "https://raw.githubusercontent.com/<owner>/<repo>/main/". */
const RAW: string = `${JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  .repository.url.replace(/^git\+/, '')
  .replace(/\.git$/, '')
  .replace('github.com', 'raw.githubusercontent.com')}/main/`

/**
 * For AI agents (llmstxt.org): `llms.txt`, the pages of the manual by group, each with the address
 * of its markdown, and the agents' skill; `llms-full.txt`, every page in one file. Written from
 * docs/manual/ at every build, so they never lag behind the pages.
 */
function forAgents(): Plugin {
  const GROUPS = [
    'Start',
    'Rendering',
    'How the engine works',
    'Rigid body shapes',
    'API',
    'For agents',
  ]
  return {
    name: 'force:for-agents',
    apply: 'build',
    generateBundle() {
      const folder = fileURLToPath(new URL('../docs/manual/', import.meta.url))
      const pages = readdirSync(folder)
        .filter((name) => name.endsWith('.md') && name !== 'FORMAT.md')
        .map((name) => {
          const text = readFileSync(`${folder}${name}`, 'utf8')
          const field = (key: string) => text.match(new RegExp(`^${key}: (.+)$`, 'm'))?.[1]
          return {
            name,
            title: field('title') ?? name,
            group: field('group') ?? 'Start',
            order: Number(field('order') ?? 99),
            body: text.replace(/^---\n[\s\S]*?\n---\n/, ''),
          }
        })
        .sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || a.order - b.order)
      const list = GROUPS.map((group) => {
        const inGroup = pages.filter((page) => page.group === group)
        return inGroup.length
          ? `## ${group}\n\n${inGroup.map((page) => `- [${page.title}](${RAW}docs/manual/${page.name})`).join('\n')}\n`
          : ''
      })
        .filter(Boolean)
        .join('\n')
      const head =
        '# FORCE\n\n> A GPU-first physics engine for the web, built on WebGPU: the npm package force-gpu.' +
        ` Documentation for people: ${SITE}docs/\n\n`
      this.emitFile({
        type: 'asset',
        fileName: 'llms.txt',
        source: `${head}${list}\n## Skill\n\n- [force-gpu](${RAW}skills/force-gpu/SKILL.md): how an agent writes code with the engine\n`,
      })
      this.emitFile({
        type: 'asset',
        fileName: 'llms-full.txt',
        source: head + pages.map((page) => `# ${page.title}\n\n${page.body.trim()}\n`).join('\n'),
      })
    },
  }
}

// Examples import 'force-gpu' like real users do, but resolve it to the source for live reload.
export default defineConfig({
  // Relative addresses: the built site works at the root of a domain and inside a folder, such as
  // "<user>.github.io/force/", without knowing which.
  base: './',
  plugins: [
    sharedHead(),
    forAgents(),
    // TypeGPU's shaders are functions of TypeScript marked 'use gpu', and this plugin is what
    // turns them into WGSL: only the example of docs/manual/render-typegpu.md has any.
    typegpu({ include: [/\/docs\/live\/render-typegpu\//] }),
  ],
  resolve: {
    alias: { 'force-gpu': fileURLToPath(new URL('../src/index.ts', import.meta.url)) },
  },
  server: {
    fs: { allow: ['..'] },
    // `npm run dev:phone` (scripts/dev-phone.mjs) gives a certificate, and the server is on https:
    // a phone on the same Wi-Fi then gets WebGPU, which a page on http does not.
    https:
      process.env.FORCE_HTTPS_KEY && process.env.FORCE_HTTPS_CERT
        ? {
            key: readFileSync(process.env.FORCE_HTTPS_KEY),
            cert: readFileSync(process.env.FORCE_HTTPS_CERT),
          }
        : undefined,
  },
  build: {
    outDir: '../_site',
    emptyOutDir: true,
    rolldownOptions: { input: [`${root}index.html`, ...pages] },
  },
})
