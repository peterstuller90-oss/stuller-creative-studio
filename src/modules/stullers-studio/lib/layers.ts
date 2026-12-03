/** Turns an SVG or a PSD file into separate layers (each the size of the whole document). */

export interface Layer { name: string; image: CanvasImageSource; on: boolean; preset: string }
export interface LayerDoc { width: number; height: number; layers: Layer[] }

const SKIP = new Set(['defs', 'style', 'title', 'desc', 'metadata', 'script', 'namedview', 'sodipodi:namedview'])
const drawable = (el: Element) => [...el.children].filter((c) => !SKIP.has(c.localName) && !SKIP.has(c.tagName))

/** Illustrator often wraps everything in one group: step inside until there is more than one part. */
function container(root: Element): Element {
  let el = root
  for (let i = 0; i < 5; i++) {
    const kids = drawable(el)
    if (kids.length === 1 && kids[0].localName === 'g') el = kids[0]
    else break
  }
  return el
}

const layerName = (el: Element, i: number) => {
  const raw = el.getAttribute('inkscape:label') || el.getAttribute('data-name') || el.getAttribute('id') || ''
  // Illustrator escapes characters in ids: "_x5F_" is "_", "_x2C_" is ",".
  const clean = raw.replace(/_x([0-9A-F]{2})_/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))).replace(/_/g, ' ').trim()
  return clean || `Vrstva ${i + 1}`
}

const svgImage = (text: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Vrstvu SVG sa nepodarilo vykresliť.'))
    img.src = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
  })

export async function readSvg(file: File): Promise<LayerDoc> {
  const doc = new DOMParser().parseFromString(await file.text(), 'image/svg+xml')
  const root = doc.documentElement
  if (root.localName !== 'svg') throw new Error('Toto nie je SVG súbor.')
  const vb = (root.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number)
  let width = vb.length === 4 ? vb[2] : parseFloat(root.getAttribute('width') ?? '0')
  let height = vb.length === 4 ? vb[3] : parseFloat(root.getAttribute('height') ?? '0')
  if (!width || !height) { width = 1000; height = 1000 }
  if (vb.length !== 4) root.setAttribute('viewBox', `0 0 ${width} ${height}`)
  // Big intrinsic size, so the vector stays sharp even in the 3840 px format.
  const k = 3840 / Math.max(width, height)
  root.setAttribute('width', String(Math.round(width * k)))
  root.setAttribute('height', String(Math.round(height * k)))
  root.setAttribute('preserveAspectRatio', 'xMidYMid meet')

  const parts = drawable(container(root))
  parts.forEach((p, i) => p.setAttribute('data-ss-layer', String(i)))
  const ser = new XMLSerializer()
  const layers: Layer[] = []
  for (const [i, p] of parts.entries()) {
    const clone = root.cloneNode(true) as Element
    clone.querySelectorAll('[data-ss-layer]').forEach((el) => { if (el.getAttribute('data-ss-layer') !== String(i)) el.remove() })
    layers.push({ name: layerName(p, i), image: await svgImage(ser.serializeToString(clone)), on: true, preset: 'fade' })
  }
  if (!layers.length) throw new Error('V súbore som nenašiel žiadne vrstvy.')
  return { width, height, layers }
}

interface PsdNode { name?: string; hidden?: boolean; opacity?: number; left?: number; top?: number; canvas?: HTMLCanvasElement; children?: PsdNode[] }

function paint(ctx: CanvasRenderingContext2D, node: PsdNode, alpha: number) {
  if (node.hidden) return
  const a = alpha * (node.opacity ?? 1)
  if (node.children) { for (const c of node.children) paint(ctx, c, a); return }
  if (!node.canvas) return
  ctx.globalAlpha = a
  ctx.drawImage(node.canvas, node.left ?? 0, node.top ?? 0)
  ctx.globalAlpha = 1
}

export async function readPsdFile(file: File): Promise<LayerDoc> {
  const { readPsd } = await import('ag-psd')
  const psd = readPsd(await file.arrayBuffer(), { skipThumbnail: true }) as PsdNode & { width: number; height: number }
  let top: PsdNode[] = (psd.children ?? []).filter((c) => !c.hidden)
  // One group around everything: use what is inside it.
  for (let i = 0; i < 5 && top.length === 1 && top[0].children; i++) top = top[0].children.filter((c) => !c.hidden)
  const layers: Layer[] = top.map((node, i) => {
    const c = document.createElement('canvas')
    c.width = psd.width; c.height = psd.height
    paint(c.getContext('2d')!, node, 1)
    return { name: node.name || `Vrstva ${i + 1}`, image: c, on: true, preset: 'fade' }
  })
  if (!layers.length) throw new Error('V PSD som nenašiel žiadne viditeľné vrstvy.')
  return { width: psd.width, height: psd.height, layers }
}
