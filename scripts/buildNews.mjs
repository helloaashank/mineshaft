// Builds the static news section from markdown posts in ./content/news.
// Output: dist/news.html, dist/news/<category>.html, dist/news/<slug>.html, dist/feed.xml, dist/sitemap.xml
import fs from 'fs'
import path from 'path'
import { remark } from 'remark'

const POSTS_DIR = './content/news'
const OUT_DIR = './dist/news'
const SITE = '__SITE_URL__'
const SITE_NAME = 'Mineshaft'

const CATEGORIES = [
    { slug: 'releases', name: 'Release News', title: 'Minecraft Release News', desc: 'New Minecraft versions, snapshots, betas, and what changed. Plain English, no hype.' },
    { slug: 'mojang', name: 'Mojang News', title: 'Mojang News', desc: 'Official words from Mojang Studios: events, updates, and the direction of the game.' },
    { slug: 'classic', name: 'Classic Minecraft', title: 'Classic Minecraft', desc: 'Old versions, old worlds, and the history of the game from Classic to today.' },
]
const categoryBySlug = new Map(CATEGORIES.map(c => [c.slug, c]))

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function formatDate(iso) {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${iso}`)
    return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`
}

function formatRfc822(iso) {
    return new Date(iso).toUTCString()
}

function parseFrontmatter(src) {
    const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
    if (!m) return { data: {}, body: src }
    const data = {}
    for (const line of m[1].split(/\r?\n/)) {
        const mm = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
        if (!mm) continue
        let value = mm[2].trim()
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1)
        data[mm[1]] = value
    }
    return { data, body: src.slice(m[0].length) }
}

// remark core has no GFM tables, so turn simple pipe tables into raw HTML blocks first.
function convertTables(body) {
    const lines = body.split(/\r?\n/)
    const out = []
    const isRow = line => line.trim().startsWith('|') && line.includes('|', line.indexOf('|') + 1)
    const isDivider = line => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line)
    const cells = line => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim())
    for (let i = 0; i < lines.length; i++) {
        if (isRow(lines[i]) && i + 1 < lines.length && isDivider(lines[i + 1])) {
            const head = cells(lines[i])
            const aligns = cells(lines[i + 1]).map(c => c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left')
            let j = i + 2
            const rows = []
            while (j < lines.length && isRow(lines[j])) {
                rows.push(cells(lines[j]))
                j++
            }
            const html = [`<div class="table-wrap"><table>`, `<thead><tr>${head.map((h, k) => `<th align="${aligns[k] ?? 'left'}">${escapeHtml(h)}</th>`).join('')}</tr></thead>`, `<tbody>`, ...rows.map(r => `<tr>${r.map((c, k) => `<td align="${aligns[k] ?? 'left'}">${escapeHtml(c)}</td>`).join('')}</tr>`), `</tbody></table></div>`].join('\n')
            out.push('', html, '')
            i = j - 1
            continue
        }
        out.push(lines[i])
    }
    return out.join('\n')
}

function slugifyHeading(text) {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

function renderMarkdown(body) {
    const tree = remark().parse(body)
    const toc = []
    const usedIds = new Set()

    const children = (node, ctx) => (node.children ?? []).map(child => renderNode(child, ctx)).join('')

    function renderNode(node, ctx) {
        switch (node.type) {
            case 'root': return children(node, ctx)
            case 'heading': {
                const depth = Math.min(Math.max(node.depth ?? 2, 2), 4)
                let attrs = ''
                if (depth === 2) {
                    const text = plainText(node)
                    let id = slugifyHeading(text) || 'section'
                    while (usedIds.has(id)) id += '-1'
                    usedIds.add(id)
                    toc.push({ id, text })
                    attrs = ` id="${escapeHtml(id)}"`
                }
                return `<h${depth}${attrs}>${children(node, ctx)}</h${depth}>\n`
            }
            case 'paragraph': return `<p>${children(node, ctx)}</p>\n`
            case 'text': return escapeHtml(node.value)
            case 'strong': return `<strong>${children(node, ctx)}</strong>`
            case 'emphasis': return `<em>${children(node, ctx)}</em>`
            case 'delete': return `<del>${children(node, ctx)}</del>`
            case 'inlineCode': return `<code>${escapeHtml(node.value)}</code>`
            case 'break': return '<br>'
            case 'link': {
                const title = node.title ? ` title="${escapeHtml(node.title)}"` : ''
                const external = /^https?:\/\//.test(node.url) ? ' rel="noopener"' : ''
                return `<a href="${escapeHtml(node.url)}"${title}${external}>${children(node, ctx)}</a>`
            }
            case 'image': {
                const title = node.title ? ` title="${escapeHtml(node.title)}"` : ''
                return `<img src="${escapeHtml(node.url)}" alt="${escapeHtml(node.alt ?? '')}"${title} loading="lazy">`
            }
            case 'list': {
                const tag = node.ordered ? 'ol' : 'ul'
                const start = node.ordered && node.start && node.start !== 1 ? ` start="${node.start}"` : ''
                return `<${tag}${start}>\n${children(node, ctx)}</${tag}>\n`
            }
            case 'listItem': {
                const kids = node.children ?? []
                if (kids.length === 1 && kids[0].type === 'paragraph') return `<li>${children(kids[0], ctx)}</li>\n`
                return `<li>${children(node, ctx)}</li>\n`
            }
            case 'blockquote': return `<div class="callout">${children(node, ctx)}</div>\n`
            case 'code': {
                const lang = node.lang ? ` class="language-${escapeHtml(node.lang)}"` : ''
                return `<pre><code${lang}>${escapeHtml(node.value)}</code></pre>\n`
            }
            case 'thematicBreak': return '<hr>\n'
            case 'html': return `${node.value}\n`
            case 'table': {
                const rows = node.children ?? []
                if (rows.length === 0) return ''
                const head = rows[0]
                const rest = rows.slice(1)
                const cell = (c, tag) => `<${tag} align="${escapeHtml(c.align ?? 'left')}">${children(c, ctx)}</${tag}>`
                return `<div class="table-wrap"><table>\n<thead><tr>${(head.children ?? []).map(c => cell(c, 'th')).join('')}</tr></thead>\n<tbody>\n${rest.map(r => `<tr>${(r.children ?? []).map(c => cell(c, 'td')).join('')}</tr>`).join('\n')}\n</tbody></table></div>\n`
            }
            default:
                if (node.children) return children(node, ctx)
                if (typeof node.value === 'string') return escapeHtml(node.value)
                return ''
        }
    }

    function plainText(node) {
        if (typeof node.value === 'string') return node.value
        return (node.children ?? []).map(plainText).join('')
    }

    return { html: renderNode(tree, {}), toc }
}

function loadPosts() {
    if (!fs.existsSync(POSTS_DIR)) return []
    const posts = []
    for (const file of fs.readdirSync(POSTS_DIR)) {
        if (!file.endsWith('.md')) continue
        const src = fs.readFileSync(path.join(POSTS_DIR, file), 'utf8')
        const { data, body } = parseFrontmatter(src)
        if (String(data.draft).toLowerCase() === 'true') continue
        const slug = data.slug || file.replace(/\.md$/, '')
        const category = categoryBySlug.get(data.category)
        if (!data.title) throw new Error(`News post ${file} has no title`)
        if (!data.description) throw new Error(`News post ${file} has no description`)
        if (!data.date) throw new Error(`News post ${file} has no date`)
        if (!category) throw new Error(`News post ${file} has unknown category "${data.category}"`)
        if (CATEGORIES.some(c => c.slug === slug)) throw new Error(`News post ${file} slug "${slug}" is a category URL; pick another slug`)
        const { html, toc } = renderMarkdown(convertTables(body))
        const words = body.replace(/[#>*`\-|]/g, ' ').split(/\s+/).filter(Boolean).length
        posts.push({
            slug,
            title: data.title,
            description: data.description,
            date: data.date,
            category,
            image: data.image || '/img/hero.jpg',
            imageAlt: data.imageAlt || '',
            author: data.author || 'Mineshaft Team',
            tags: (data.tags || '').split(',').map(t => t.trim()).filter(Boolean),
            readMinutes: Math.max(1, Math.round(words / 200)),
            html,
            toc,
        })
    }
    posts.sort((a, b) => new Date(b.date) - new Date(a.date) || a.title.localeCompare(b.title))
    return posts
}

const NAV_ITEMS = [
    { href: '/how-to-play', label: 'How to Play' },
    { href: '/crafting', label: 'Crafting' },
    { href: '/mobs', label: 'Mobs' },
    { href: '/biomes', label: 'Biomes' },
    { href: '/news', label: 'News & Guides', navClass: 'nav-news active' },
]

function siteHeader() {
    const nav = NAV_ITEMS.map(i => `<a href="${i.href}"${i.navClass ? ` class="${i.navClass}"` : ''}>${i.label}</a>`).join('\n                ')
    return `<header class="site-header">
        <div class="header-inner">
            <a class="brand" href="/"><img src="/favicon.png" alt="" width="32" height="32">Mineshaft</a>
            <nav class="nav" aria-label="Main">
                ${nav}
            </nav>
            <a class="btn btn-play" href="/play">Play Free</a>
        </div>
    </header>`
}

function siteFooter() {
    const links = [{ href: '/play', label: 'Play' }, ...NAV_ITEMS].map(i => `<a href="${i.href}">${i.label}</a>`).join('\n                ')
    return `<footer>
        <div class="footer-inner">
            <span>Mineshaft — a free voxel game in your browser.</span>
            <nav aria-label="Footer">
                ${links}
            </nav>
        </div>
    </footer>`
}

function ctaBand() {
    return `<section class="cta-band">
        <div class="cta-band-inner">
            <div>
                <h2>Ready to start digging?</h2>
                <p>Open the game and create your first world. No download, no sign-up.</p>
            </div>
            <a class="btn" href="/play">Play Mineshaft Free</a>
        </div>
    </section>`
}

function head({ title, description, urlPath, image, type, jsonLd }) {
    const url = `${SITE}${urlPath}`
    const imageUrl = image.startsWith('http') ? image : `${SITE}${image}`
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link rel="icon" href="/favicon.png">
    <link rel="stylesheet" href="/theme.css">
    <link rel="alternate" type="application/rss+xml" title="Mineshaft News" href="${SITE}/feed.xml">
    <title>${escapeHtml(title)}</title>
    <link rel="canonical" href="${url}">
    <meta name="description" content="${escapeHtml(description)}">
    <meta name="robots" content="index, follow">
    <meta name="theme-color" content="#3fbf7f">
    <meta property="og:title" content="${escapeHtml(title)}">
    <meta property="og:type" content="${type}">
    <meta property="og:url" content="${url}">
    <meta property="og:description" content="${escapeHtml(description)}">
    <meta property="og:image" content="${imageUrl}">
    <meta property="og:site_name" content="${SITE_NAME}">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${escapeHtml(title)}">
    <meta name="twitter:description" content="${escapeHtml(description)}">
    <meta name="twitter:image" content="${imageUrl}">
${jsonLd.map(j => `    <script type="application/ld+json">\n      ${JSON.stringify(j)}\n    </script>`).join('\n')}
</head>`
}

function breadcrumbs(items) {
    return {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: `${SITE}${it.path}` })),
    }
}

function badge(category) {
    return `<a class="badge badge-${category.slug}" href="/news/${category.slug}">${category.name}</a>`
}

function postCard(post) {
    return `<article class="card post-card">
                <a class="post-thumb" href="/news/${post.slug}" tabindex="-1" aria-hidden="true"><img src="${post.image}" alt="${escapeHtml(post.imageAlt)}" loading="lazy"></a>
                <div class="post-card-body">
                    <div class="post-meta">${badge(post.category)}<time datetime="${post.date}">${formatDate(post.date)}</time><span>${post.readMinutes} min read</span></div>
                    <h2 class="post-card-title"><a href="/news/${post.slug}">${escapeHtml(post.title)}</a></h2>
                    <p>${escapeHtml(post.description)}</p>
                    <a class="read-more" href="/news/${post.slug}">Read the post →</a>
                </div>
            </article>`
}

function filterNav(activeSlug) {
    const links = [{ slug: '', href: '/news', name: 'All posts' }, ...CATEGORIES.map(c => ({ slug: c.slug, href: `/news/${c.slug}`, name: c.name }))]
    return `<nav class="filter-nav" aria-label="News categories">${links.map(l => `<a href="${l.href}"${l.slug === activeSlug ? ' class="active"' : ''}>${l.name}</a>`).join('')}</nav>`
}

function newsSidebar({ latest, activeCategory }) {
    const cats = CATEGORIES.map(c => `<a href="/news/${c.slug}">${c.name}</a>`).join('\n                ')
    return `<aside class="sidebar">
            <nav class="card links-card" aria-label="News categories">
                <div class="toc-title">Categories</div>
                <a href="/news">All posts</a>
                ${cats}
            </nav>
            <div class="card play-card">
                <div class="play-card-title">Play Mineshaft</div>
                <p>Free in your browser. No download.</p>
                <a class="btn" href="/play">Play now</a>
            </div>
            <nav class="card links-card" aria-label="Guides">
                <div class="toc-title">Guides</div>
                <a href="/how-to-play">How to play</a>
                <a href="/crafting">Crafting recipes</a>
                <a href="/mobs">Mobs and drops</a>
                <a href="/biomes">Biomes and resources</a>
            </nav>
        </aside>`
}

function renderListing({ posts, category }) {
    const activeSlug = category ? category.slug : ''
    const title = category ? category.title : 'Mineshaft News — Minecraft Releases, Mojang News, and Classic Content'
    const description = category
        ? category.desc
        : 'Minecraft release news, Mojang news, and classic Minecraft history. Short, clear posts with no hype. Play a free voxel game in your browser too.'
    const h1 = category ? category.title : 'News & Updates'
    const eyebrow = category ? category.name : 'News'
    const lead = category
        ? category.desc
        : 'Minecraft release news, Mojang announcements, and stories from the old days of the game. New posts are added as the game changes.'
    const urlPath = category ? `/news/${category.slug}` : '/news'
    const shown = category ? posts.filter(p => p.category.slug === category.slug) : posts
    const jsonLd = [
        {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: h1,
            url: `${SITE}${urlPath}`,
            description,
            isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${SITE}/` },
        },
        category
            ? breadcrumbs([{ name: 'Home', path: '/' }, { name: 'News', path: '/news' }, { name: category.name, path: urlPath }])
            : breadcrumbs([{ name: 'Home', path: '/' }, { name: 'News', path: '/news' }]),
    ]
    const list = shown.length
        ? shown.map(postCard).join('\n            ')
        : `<div class="card"><p>No posts here yet. Check back soon.</p></div>`

    return `${head({ title, description, urlPath, image: category ? '/img/biomes.jpg' : '/img/biomes.jpg', type: 'website', jsonLd })}
<body class="site">
    ${siteHeader()}

    <section class="hero hero-listing">
        <img class="hero-bg" src="/img/biomes.jpg" alt="A wide panorama of blocky voxel biomes at sunset" width="1568" height="672">
        <div class="hero-inner">
            <span class="eyebrow">${eyebrow}</span>
            <h1>${escapeHtml(h1)}</h1>
            <p class="lead">${escapeHtml(lead)}</p>
        </div>
    </section>

    <div class="layout">
        <main class="content">
            ${filterNav(activeSlug)}
            <div class="post-list">
            ${list}
            </div>
        </main>
        ${newsSidebar({ latest: posts })}
    </div>

    ${ctaBand()}
    ${siteFooter()}
</body>
</html>
`
}

function renderPost(post, posts) {
    const urlPath = `/news/${post.slug}`
    const title = `${post.title} — Mineshaft News`
    const jsonLd = [
        {
            '@context': 'https://schema.org',
            '@type': 'BlogPosting',
            headline: post.title,
            description: post.description,
            url: `${SITE}${urlPath}`,
            mainEntityOfPage: `${SITE}${urlPath}`,
            image: post.image.startsWith('http') ? post.image : `${SITE}${post.image}`,
            datePublished: post.date,
            dateModified: post.date,
            articleSection: post.category.name,
            keywords: post.tags.join(', '),
            author: { '@type': 'Organization', name: post.author },
            publisher: { '@type': 'Organization', name: SITE_NAME },
        },
        breadcrumbs([
            { name: 'Home', path: '/' },
            { name: 'News', path: '/news' },
            { name: post.category.name, path: `/news/${post.category.slug}` },
            { name: post.title, path: urlPath },
        ]),
    ]
    const related = posts.filter(p => p.category.slug === post.category.slug && p.slug !== post.slug).slice(0, 3)
    const relatedLinks = (related.length ? related : posts.filter(p => p.slug !== post.slug).slice(0, 3))
        .map(p => `<a href="/news/${p.slug}">${escapeHtml(p.title)}</a>`).join('\n                ')
    const tocHtml = post.toc.length >= 2
        ? `<nav class="card toc" aria-label="On this page">
                <div class="toc-title">On this page</div>
                <ul>
                    ${post.toc.map(t => `<li><a href="#${t.id}">${escapeHtml(t.text)}</a></li>`).join('\n                    ')}
                </ul>
            </nav>`
        : ''
    const tags = post.tags.length ? `<p class="post-tags"><span class="toc-title">Tags</span>${post.tags.map(t => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</p>` : ''

    return `${head({ title, description: post.description, urlPath, image: post.image, type: 'article', jsonLd })}
<body class="site">
    ${siteHeader()}

    <section class="hero hero-post">
        <img class="hero-bg" src="${post.image}" alt="${escapeHtml(post.imageAlt)}" width="1568" height="672">
        <div class="hero-inner">
            <span class="eyebrow">${post.category.name}</span>
            <h1>${escapeHtml(post.title)}</h1>
            <p class="lead">${escapeHtml(post.description)}</p>
            <div class="hero-meta"><span>By ${escapeHtml(post.author)}</span><span><time datetime="${post.date}">${formatDate(post.date)}</time></span><span>${post.readMinutes} min read</span></div>
        </div>
    </section>

    <div class="layout">
        <main class="content post-body">
            <article>
${post.html}            </article>
            ${tags}
            <p class="post-back"><a href="/news">← All news posts</a></p>
        </main>

        <aside class="sidebar">
            ${tocHtml}
            <div class="card play-card">
                <div class="play-card-title">Play Mineshaft</div>
                <p>Free in your browser. No download.</p>
                <a class="btn" href="/play">Play now</a>
            </div>
            <nav class="card links-card" aria-label="More posts">
                <div class="toc-title">More posts</div>
                ${relatedLinks}
            </nav>
        </aside>
    </div>

    ${ctaBand()}
    ${siteFooter()}
</body>
</html>
`
}

function buildFeed(posts) {
    const items = posts.map(p => `    <item>
      <title>${escapeHtml(p.title)}</title>
      <link>${SITE}/news/${p.slug}</link>
      <guid isPermaLink="true">${SITE}/news/${p.slug}</guid>
      <description>${escapeHtml(p.description)}</description>
      <category>${escapeHtml(p.category.name)}</category>
      <pubDate>${formatRfc822(p.date)}</pubDate>
    </item>`).join('\n')
    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Mineshaft News</title>
    <link>${SITE}/news</link>
    <description>Minecraft release news, Mojang news, and classic Minecraft content.</description>
    <language>en</language>
${items}
  </channel>
</rss>
`
}

function updateSitemap(posts) {
    const sitemapFile = './dist/sitemap.xml'
    if (!fs.existsSync(sitemapFile)) return
    // Start from the base sitemap on every run, so a rebuild never adds entries twice.
    let out = fs.readFileSync('./assets/sitemap.xml', 'utf8')
    const entries = [
        { loc: `${SITE}/news`, changefreq: 'daily', priority: '0.7' },
        ...CATEGORIES.map(c => ({ loc: `${SITE}/news/${c.slug}`, changefreq: 'weekly', priority: '0.6' })),
        ...posts.map(p => ({ loc: `${SITE}/news/${p.slug}`, changefreq: 'monthly', priority: '0.6' })),
    ]
    const xml = entries.map(e => `  <url>\n    <loc>${e.loc}</loc>\n    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority}</priority>\n  </url>`).join('\n')
    out = out.replace('</urlset>', `${xml}\n</urlset>`)
    fs.writeFileSync(sitemapFile, out, 'utf8')
}

export function buildNews() {
    const posts = loadPosts()
    fs.mkdirSync(OUT_DIR, { recursive: true })
    fs.writeFileSync('./dist/news.html', renderListing({ posts, category: null }), 'utf8')
    for (const category of CATEGORIES) {
        fs.writeFileSync(path.join(OUT_DIR, `${category.slug}.html`), renderListing({ posts, category }), 'utf8')
    }
    for (const post of posts) {
        fs.writeFileSync(path.join(OUT_DIR, `${post.slug}.html`), renderPost(post, posts), 'utf8')
    }
    fs.writeFileSync('./dist/feed.xml', buildFeed(posts), 'utf8')
    updateSitemap(posts)
    console.log(`News: ${posts.length} posts, ${CATEGORIES.length} categories`)
}

if (import.meta.url === `file://${process.argv[1]}`) {
    buildNews()
}
