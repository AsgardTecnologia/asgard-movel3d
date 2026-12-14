import * as THREE from 'three'

/**
 * Revestimentos fotografados (Poly Haven, CC0; arquivos em `public/texturas`): cor, relevo e rugosidade de material
 * de verdade. A foto é retingida na cor escolhida pela pessoa, mantendo o desenho (veios, rejunte, poros), então a
 * paleta do editor continua valendo. Enquanto a foto carrega, a cena usa o desenho gerado em código.
 */
type Config = {
  /** Lado da foto, em metros. */
  metros: number
  /** Quanto o claro/escuro da foto aparece na cor escolhida (1 = como na foto). */
  contraste: number
  /** Força do relevo. */
  relevo: number
  /** Multiplica a rugosidade da foto (< 1 deixa mais polido). */
  aspereza: number
  /** Pasta da foto em `public/texturas`, quando é a mesma de outro revestimento (padrão: o próprio nome). */
  pasta?: string
  /**
   * Mantém as cores da foto (fios de grama verdes, amarelados e secos) e só leva a média até a cor escolhida,
   * em vez de pintar tudo num tom só.
   */
  natural?: boolean
}

const CONFIG: Record<string, Config> = {
  'piso-madeira': { metros: 1.7, contraste: 1, relevo: 1, aspereza: 0.85 },
  'piso-marmore': { metros: 2, contraste: 1, relevo: 0.4, aspereza: 0.45 },
  'piso-ladrilho': { metros: 1.9, contraste: 0.9, relevo: 1, aspereza: 0.8 },
  'piso-cimento': { metros: 2, contraste: 0.8, relevo: 0.8, aspereza: 1 },
  'parede-tijolinho': { metros: 1, contraste: 1, relevo: 1.4, aspereza: 1 },
  'parede-pedra': { metros: 2, contraste: 1, relevo: 1.4, aspereza: 1 },
  'parede-azulejo': { metros: 1.27, contraste: 0.8, relevo: 0.8, aspereza: 0.4 },
  'parede-marmore': { metros: 1.5, contraste: 1, relevo: 0.3, aspereza: 0.4 },
  'parede-cimento': { metros: 2, contraste: 0.7, relevo: 0.8, aspereza: 1 },
  'parede-lisa': { metros: 1, contraste: 0.18, relevo: 0.35, aspereza: 1 },
  // Teto: o mesmo reboco pintado, mais apagado.
  teto: { metros: 1.2, contraste: 0.1, relevo: 0.25, aspereza: 1, pasta: 'parede-lisa' },
  grama: { metros: 1.6, contraste: 1, relevo: 1.1, aspereza: 1, natural: true },
  // Laje da fachada: seixo rolado claro sobre a impermeabilização (ambientCG Gravel023).
  // Casca de árvore (ambientCG Bark012, sem o musgo verde).
  casca: { metros: 0.8, contraste: 1, relevo: 1.6, aspereza: 1, natural: true },
  'laje-seixo': { metros: 1.5, contraste: 1, relevo: 1.3, aspereza: 1, natural: true },
  // Acabamentos das peças de ambientação (marcenaria, estofados, alvenaria).
  'movel-madeira': { metros: 1.83, contraste: 0.9, relevo: 0.5, aspereza: 0.75 },
  'movel-tecido': { metros: 0.27, contraste: 0.55, relevo: 0.9, aspereza: 1 },
  'movel-marmore': { metros: 1.5, contraste: 1, relevo: 0.25, aspereza: 0.35, pasta: 'parede-marmore' },
  'movel-cimento': { metros: 2, contraste: 0.7, relevo: 0.7, aspereza: 1, pasta: 'parede-cimento' },
  'movel-tijolo': { metros: 1, contraste: 1, relevo: 1.4, aspereza: 1, pasta: 'parede-tijolinho' },
  'movel-pedra': { metros: 2, contraste: 1, relevo: 1.4, aspereza: 1, pasta: 'parede-pedra' },
}

export type Foto = {
  nome: string
  config: Config
  cor: HTMLImageElement
  /** Luminância média da foto, para retingir sem mudar o brilho geral. */
  media: number
  /** Média de cada canal (r, g, b), para as fotos de cor natural. */
  mediaRgb: [number, number, number]
  normal: THREE.Texture
  aspereza: THREE.Texture
}

const fotos = new Map<string, Foto | 'carregando' | 'erro'>()
const ouvintes = new Set<() => void>()

/** Avisa quando uma foto termina de carregar (a cena troca o desenho pela foto). */
export function aoCarregarFoto(f: () => void) {
  ouvintes.add(f)
  return () => void ouvintes.delete(f)
}

const base = `${import.meta.env.BASE_URL}texturas/`

const imagem = (url: string) =>
  new Promise<HTMLImageElement>((ok, falha) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => ok(img)
    img.onerror = falha
    img.src = url
  })

function medias(img: HTMLImageElement) {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0, 64, 64)
  const d = g.getImageData(0, 0, 64, 64).data
  const rgb: [number, number, number] = [0, 0, 0]
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) rgb[k] += d[i + k]
  const n = d.length / 4
  const mediaRgb = rgb.map((v) => v / n) as [number, number, number]
  return { media: mediaRgb[0] * 0.299 + mediaRgb[1] * 0.587 + mediaRgb[2] * 0.114, mediaRgb }
}

async function carregar(nome: string) {
  const config = CONFIG[nome]
  const pasta = config.pasta ?? nome
  const [cor, normal, aspereza] = await Promise.all(['cor', 'normal', 'aspereza'].map((m) => imagem(`${base}${pasta}/${m}.jpg`)))
  const tex = (img: HTMLImageElement) => {
    const t = new THREE.Texture(img)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.NoColorSpace
    t.repeat.setScalar(1 / config.metros)
    t.needsUpdate = true
    return t
  }
  return { nome, config, cor, ...medias(cor), normal: tex(normal), aspereza: tex(aspereza) } satisfies Foto
}

/** A foto do revestimento, se já carregou; na primeira chamada começa a carregar. */
export function foto(nome: string): Foto | null {
  if (!CONFIG[nome]) return null
  const f = fotos.get(nome)
  if (f && typeof f === 'object') return f
  if (!f) {
    fotos.set(nome, 'carregando')
    const carga = carregar(nome)
      .then((pronta) => {
        fotos.set(nome, pronta)
        for (const o of ouvintes) o()
      })
      .catch(() => fotos.set(nome, 'erro'))
      .finally(() => pendentes.delete(carga))
    pendentes.add(carga)
  }
  return null
}

const pendentes = new Set<Promise<unknown>>()

/** Há foto sendo baixada agora. */
export const carregandoFotos = () => pendentes.size > 0

/** Termina quando todas as fotos pedidas até agora (e as pedidas enquanto isso) terminaram de carregar. */
export async function fotosCarregadas() {
  while (pendentes.size) await Promise.all([...pendentes])
}

const tingidas = new Map<string, HTMLCanvasElement>()

/** A foto retingida na cor escolhida: claro e escuro da foto, na cor da pessoa. */
export function fotoNaCor(f: Foto, cor: string, lado = 1024) {
  const chave = `${f.nome}${cor}${lado}`
  const pronta = tingidas.get(chave)
  if (pronta) return pronta
  const c = document.createElement('canvas')
  c.width = c.height = lado
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(f.cor, 0, 0, lado, lado)
  const img = g.getImageData(0, 0, lado, lado)
  const d = img.data
  const [r0, g0, b0] = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16))
  const k = f.config.contraste
  if (f.config.natural) {
    // Cada canal escalado para a média cair na cor escolhida: a variação de tom da foto continua.
    const [fr, fg, fb] = [r0, g0, b0].map((c, j) => c / Math.max(1, f.mediaRgb[j]))
    for (let i = 0; i < d.length; i += 4) {
      d[i] = Math.min(255, d[i] * fr)
      d[i + 1] = Math.min(255, d[i + 1] * fg)
      d[i + 2] = Math.min(255, d[i + 2] * fb)
    }
    g.putImageData(img, 0, 0)
    tingidas.set(chave, c)
    return c
  }
  for (let i = 0; i < d.length; i += 4) {
    const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114
    const fator = Math.max(0.15, 1 + (lum / f.media - 1) * k)
    d[i] = Math.min(255, r0 * fator)
    d[i + 1] = Math.min(255, g0 * fator)
    d[i + 2] = Math.min(255, b0 * fator)
  }
  g.putImageData(img, 0, 0)
  tingidas.set(chave, c)
  return c
}

const texturasTingidas = new Map<string, THREE.CanvasTexture>()

/**
 * Foto retingida pronta para o three.js (repetida a cada `config.metros`, para UV em metros), guardada
 * e compartilhada entre as peças. Null enquanto a foto não carregou.
 */
export function texturaFotoNaCor(nome: string, cor: string, lado = 1024) {
  const f = foto(nome)
  if (!f) return null
  const chave = `${nome}${cor}${lado}`
  let t = texturasTingidas.get(chave)
  if (!t) {
    t = new THREE.CanvasTexture(fotoNaCor(f, cor, lado))
    t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.setScalar(1 / f.config.metros)
    t.anisotropy = 8
    texturasTingidas.set(chave, t)
  }
  f.normal.anisotropy = f.aspereza.anisotropy = 8
  return { foto: f, mapa: t }
}

const recortes = new Map<string, THREE.Texture | 'carregando' | 'erro'>()

/**
 * Ramo de folhas fotografadas, recortado (PNG com transparência, em tons de cinza: a cor vem do material).
 * Null enquanto carrega; quando chega, avisa como as outras fotos.
 */
export function texturaFolhagem(nome: 'ramo' | 'ramo-miudo') {
  const r = recortes.get(nome)
  if (r && typeof r === 'object') return r
  if (!r) {
    recortes.set(nome, 'carregando')
    const carga = imagem(`${base}folhagem/${nome}.png`)
      .then((img) => {
        const t = new THREE.Texture(img)
        t.colorSpace = THREE.SRGBColorSpace
        t.anisotropy = 4
        t.needsUpdate = true
        recortes.set(nome, t)
        for (const o of ouvintes) o()
      })
      .catch(() => recortes.set(nome, 'erro'))
      .finally(() => pendentes.delete(carga))
    pendentes.add(carga)
  }
  return null
}

/** Começa a baixar as fotos já (antes de alguém abrir um ambiente). */
export function precarregarFotos() {
  for (const nome of Object.keys(CONFIG)) foto(nome)
}
