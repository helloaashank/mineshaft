#!/usr/bin/env node
// Generate assets/gui/icons.png: original HUD sprite sheet (hearts, food, armor, breath, XP bar, crosshair).
// The 256x256 sheet layout follows the positions used by src/react/*Bar.css, Crosshair.css and XPBar.module.css.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'assets', 'gui', 'icons.png')
const SIZE = 256
const rgba = new Uint8Array(SIZE * SIZE * 4)

const crcTable = (() => {
    const table = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
        let c = n
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
        table[n] = c >>> 0
    }
    return table
})()
const crc32 = (buffer) => {
    let crc = 0xffffffff
    for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)
    return (crc ^ 0xffffffff) >>> 0
}
const pngChunk = (type, data) => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const typeBuffer = Buffer.from(type, 'ascii')
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])))
    return Buffer.concat([length, typeBuffer, data, crc])
}
const encodePng = (width, height, data) => {
    const header = Buffer.alloc(13)
    header.writeUInt32BE(width, 0)
    header.writeUInt32BE(height, 4)
    header[8] = 8
    header[9] = 6
    const stride = width * 4 + 1
    const raw = Buffer.alloc(stride * height)
    for (let y = 0; y < height; y++) {
        raw[y * stride] = 0
        Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(raw, y * stride + 1)
    }
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        pngChunk('IHDR', header),
        pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
        pngChunk('IEND', Buffer.alloc(0)),
    ])
}

const setPx = (x, y, col) => {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return
    const i = (y * SIZE + x) * 4
    rgba[i] = col[0]
    rgba[i + 1] = col[1]
    rgba[i + 2] = col[2]
    rgba[i + 3] = col[3] ?? 255
}

const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)]
const blend = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
const lightenPal = (pal, t = 0.62) => Object.fromEntries(Object.entries(pal).map(([k, v]) => [k, blend(v, [255, 255, 255], t)]))
const darkenPal = (pal, t = 0.16) => Object.fromEntries(Object.entries(pal).map(([k, v]) => [k, blend(v, [0, 0, 0], t)]))

/** Draw a 9x9 (or smaller) sprite from a '#' mask with automatic 1px outline, highlight and shade pixels. */
const drawIcon = (ox, oy, rows, pal, { clip, highlights = [[1, 1], [2, 1], [1, 2]], shades = [] } = {}) => {
    const inMask = (x, y) => y >= 0 && y < rows.length && x >= 0 && (rows[y][x] === '#')
    for (let y = 0; y < rows.length; y++) {
        for (let x = 0; x < rows[y].length; x++) {
            if (rows[y][x] !== '#') continue
            if (clip && !clip(x)) continue
            let outline = false
            for (let dy = -1; dy <= 1 && !outline; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (!dx && !dy) continue
                    if (!inMask(x + dx, y + dy)) { outline = true; break }
                }
            }
            let col
            if (outline) col = pal.outline
            else if (highlights.some(([hx, hy]) => hx === x && hy === y)) col = pal.highlight
            else if (shades.some(([sx, sy]) => sx === x && sy === y)) col = pal.shade
            else col = pal.fill
            setPx(ox + x, oy + y, col)
        }
    }
}

// --- palettes ---
const PAL = {
    red: { outline: hex('#2b0606'), fill: hex('#e01f1f'), highlight: hex('#ff9a9a'), shade: hex('#a11212') },
    poison: { outline: hex('#24330a'), fill: hex('#a8c81e'), highlight: hex('#d9f06a'), shade: hex('#759110') },
    wither: { outline: hex('#050505'), fill: hex('#2f2f2f'), highlight: hex('#6a6a6a'), shade: hex('#101010') },
    absorb: { outline: hex('#46290a'), fill: hex('#f2a51c'), highlight: hex('#ffe684'), shade: hex('#b96f08') },
    empty: { outline: hex('#121212'), fill: hex('#3c3c3c'), highlight: hex('#585858'), shade: hex('#2a2a2a') },
    meat: { outline: hex('#3a1f0a'), fill: hex('#c96f2f'), highlight: hex('#f0b070'), shade: hex('#8a3f16') },
    meatPoison: { outline: hex('#22300a'), fill: hex('#8fae24'), highlight: hex('#c8e062'), shade: hex('#5c7a12') },
    meatWither: { outline: hex('#0a0a0a'), fill: hex('#3a3a3a'), highlight: hex('#7a7a7a'), shade: hex('#181818') },
    armor: { outline: hex('#2e2e2e'), fill: hex('#d6d6d6'), highlight: hex('#ffffff'), shade: hex('#8e8e8e') },
    bubble: { outline: hex('#10306b'), fill: hex('#3b8bf0'), highlight: hex('#d6f0ff'), shade: hex('#2669cd') },
}

// --- sprites (9x9 masks) ---
const HEART = [
    '.###.###.',
    '#########',
    '#########',
    '#########',
    '#########',
    '.#######.',
    '..#####..',
    '...###...',
    '....#....',
]
const HEART_HIGHLIGHTS = [[1, 1], [2, 1], [1, 2]]
const HEART_SHADES = [[7, 3], [6, 4], [4, 4], [5, 4], [4, 5], [5, 5], [6, 5], [4, 6], [5, 6], [4, 7]]
const drawHeart = (x, y, pal, half = false) => drawIcon(x, y, HEART, pal, {
    clip: half ? (cx) => cx <= 4 : undefined,
    highlights: HEART_HIGHLIGHTS,
    shades: HEART_SHADES,
})

const MEAT = [
    '..####...',
    '.######..',
    '########.',
    '########.',
    '.#######.',
    '..#####..',
    '...###...',
    '....#....',
    '.........',
]
const MEAT_HIGHLIGHTS = [[2, 1], [3, 1], [2, 2]]
const MEAT_SHADES = [[5, 2], [6, 2], [4, 3], [5, 3], [6, 3], [4, 4], [5, 4], [3, 5], [4, 5], [4, 6]]
const BONE = [[6, 6], [6, 7], [7, 7], [7, 8], [8, 7], [8, 8]]
const drawMeat = (x, y, pal, half = false) => {
    drawIcon(x, y, MEAT, pal, {
        clip: half ? (cx) => cx <= 4 : undefined,
        highlights: MEAT_HIGHLIGHTS,
        shades: MEAT_SHADES,
    })
    const bone = hex('#f2e8cf')
    const boneShade = hex('#d8c8a0')
    for (const [bx, by] of BONE) setPx(x + bx, y + by, bone)
    setPx(x + 8, y + 8, boneShade)
}

const ARMOR = [
    '###...###',
    '#########',
    '#########',
    '.#######.',
    '.#######.',
    '.#######.',
    '..#####..',
    '..#####..',
    '..#####..',
]
const ARMOR_SHADES = [[7, 2], [6, 3], [7, 3], [5, 5], [6, 6], [5, 6], [4, 7], [5, 7], [4, 8], [5, 8]]
const drawArmor = (x, y, variant) => {
    if (variant === 'empty') {
        drawIcon(x, y, ARMOR, PAL.armor && PAL.empty, { highlights: [], shades: ARMOR_SHADES })
    } else if (variant === 'full') {
        drawIcon(x, y, ARMOR, PAL.armor, { highlights: [[1, 1], [2, 1], [1, 2]], shades: ARMOR_SHADES })
    } else {
        // half: left half armor, right half empty container
        drawIcon(x, y, ARMOR, PAL.armor, { clip: (cx) => cx <= 4, highlights: [[1, 1], [2, 1], [1, 2]], shades: ARMOR_SHADES })
        drawIcon(x, y, ARMOR, PAL.empty, { clip: (cx) => cx > 4, highlights: [], shades: ARMOR_SHADES })
    }
}

const BUBBLE = [
    '...###...',
    '.#######.',
    '#########',
    '#########',
    '#########',
    '#########',
    '#########',
    '.#######.',
    '...###...',
]
const BUBBLE_HIGHLIGHTS = [[2, 2], [3, 2], [4, 2], [2, 3], [2, 4]]
const BUBBLE_SHADES = [[6, 3], [7, 4], [6, 5], [5, 6], [5, 7]]
const drawBubble = (x, y, variant) => {
    if (variant === 'full') {
        drawIcon(x, y, BUBBLE, PAL.bubble, { highlights: BUBBLE_HIGHLIGHTS, shades: BUBBLE_SHADES })
    } else if (variant === 'half') {
        drawIcon(x, y, BUBBLE, PAL.bubble, { clip: (cx) => cx <= 4, highlights: BUBBLE_HIGHLIGHTS, shades: BUBBLE_SHADES })
        drawIcon(x, y, BUBBLE, PAL.empty, { clip: (cx) => cx > 4, highlights: [], shades: BUBBLE_SHADES })
    } else {
        drawIcon(x, y, BUBBLE, PAL.empty, { highlights: [], shades: BUBBLE_SHADES })
    }
}

// --- health bar: empty container + 4 kinds x (half, full, flash half, flash full) at y=0 and hardcore y=45 ---
const heartKinds = [PAL.red, PAL.poison, PAL.wither, PAL.absorb]
for (const hardcore of [false, true]) {
    const rowY = hardcore ? 45 : 0
    drawHeart(16, rowY, PAL.empty)
    heartKinds.forEach((basePal, kind) => {
        const pal = hardcore ? darkenPal(basePal) : basePal
        const flash = lightenPal(pal)
        const xHalf = 43 + 36 * kind
        const xFull = 52 + 36 * kind
        drawHeart(xHalf, rowY, pal, true)
        drawHeart(xFull, rowY, pal)
        drawHeart(xHalf + 18, rowY, flash, true)
        drawHeart(xFull + 18, rowY, flash)
    })
}

// --- food bar at y=27 (normal, poisoned, withered; no hardcore variant used) ---
const foodKinds = [PAL.meat, PAL.meatPoison, PAL.meatWither]
drawMeat(16, 27, PAL.empty)
foodKinds.forEach((basePal, kind) => {
    const flash = lightenPal(basePal)
    const xHalf = 43 + 36 * kind
    const xFull = 52 + 36 * kind
    drawMeat(xHalf, 27, basePal, true)
    drawMeat(xFull, 27, basePal)
    drawMeat(xHalf + 18, 27, flash, true)
    drawMeat(xFull + 18, 27, flash)
})

// --- armor bar at y=9 (16 empty, 25 half, 34 full) ---
drawArmor(16, 9, 'empty')
drawArmor(25, 9, 'half')
drawArmor(34, 9, 'full')

// --- breath bar at y=18 (16 full, 25 half, 34 empty) ---
drawBubble(16, 18, 'full')
drawBubble(25, 18, 'half')
drawBubble(34, 18, 'empty')

// --- XP bar: background at y=64, filled part at y=69, 182x5 each ---
const xpBgRow = [hex('#0a0a0a'), hex('#2f3430'), hex('#2f3430'), hex('#2f3430'), hex('#0a0a0a')]
for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 182; x++) {
        const col = x === 0 || x === 181 ? hex('#0a0a0a') : xpBgRow[y]
        setPx(x, 64 + y, col)
    }
}
const xpFillRow = [hex('#b6ff5c'), hex('#7fe024'), hex('#63c914'), hex('#4ba50c'), hex('#3b8508')]
for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 182; x++) {
        setPx(x, 69 + y, xpFillRow[y])
    }
}

// --- crosshair at (0,0): 15x15 white cross with a faint dark halo ---
const crossHalo = [0, 0, 0, 70]
const crossWhite = [255, 255, 255, 235]
for (let i = 0; i < 15; i++) {
    for (const [hx, hy] of [[6, i], [8, i], [i, 6], [i, 8]]) {
        if (hx === 7 || hy === 7) continue
        setPx(hx, hy, crossHalo)
    }
}
for (let i = 0; i < 15; i++) {
    setPx(i, 7, crossWhite)
    setPx(7, i, crossWhite)
}

fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, encodePng(SIZE, SIZE, rgba))
console.log(`wrote ${path.relative(ROOT, OUT)}`)
