/*
 * As cenas 3D do Bellver, em metros (1 unidade = 1 m), usadas na tela (three.js) e na RA
 * (GLB no <model-viewer>: WebXR / Scene Viewer no Android, Quick Look no iPhone).
 * - `criarPredio`: o prédio (térreo de lazer, 26 andares de 4 apartamentos, coroa), no terreno com rua e jardins.
 * - `criarCubo360`: um ponto do tour 360 como um "cômodo" de 3 m em volta da pessoa.
 * - `criarTelaCurva`: uma foto da área de lazer numa tela curva em tamanho real, à volta da pessoa.
 * - `criarPlantaNoPiso`: a planta em escala 1:1 deitada no chão, para andar por ela.
 * Foto em superfície: cor preta + emissivo com a foto. Fica igual à imagem com qualquer luz (inclusive
 * a do Quick Look, que não lê o "unlit" do glTF).
 */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { alturaPredio, facesCubo, foto, predio, ficha, type Planta, BASE, proporcao } from './bellver'

const carregador = new THREE.TextureLoader()

async function textura(url: string, mime: 'image/jpeg' | 'image/png' = 'image/jpeg') {
  const t = await carregador.loadAsync(url)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  // O GLTFExporter regrava a imagem: JPEG fica muito mais leve que o PNG padrão dele.
  t.userData.mimeType = mime
  return t
}

const materialFoto = (t: THREE.Texture, transparente = false) =>
  new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xffffff,
    emissiveMap: t,
    // O mapa também vai, para o alfa (planta recortada) e para quem ignora o emissivo.
    map: t,
    roughness: 1,
    metalness: 0,
    alphaTest: transparente ? 0.5 : 0,
    transparent: false,
  })

// --- Prédio ------------------------------------------------------------------------

const cores = {
  branco: new THREE.MeshStandardMaterial({ color: 0xeee8de, roughness: 0.62 }),
  cinza: new THREE.MeshStandardMaterial({ color: 0x969a9f, roughness: 0.75 }),
  creme: new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.7 }),
  concreto: new THREE.MeshStandardMaterial({ color: 0xd9d3c8, roughness: 0.9 }),
  vidro: new THREE.MeshStandardMaterial({ color: 0x33434c, roughness: 0.08, metalness: 0.6 }),
  grafite: new THREE.MeshStandardMaterial({ color: 0x575b60, roughness: 0.7 }),
  madeiraQuente: new THREE.MeshStandardMaterial({ color: 0xa8774c, roughness: 0.6 }),
  /** Texturas da torre (`texturasTorre`): parede branca com janelas, faixa grafite, portas das varandas. */
  janelas: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.05 }),
  faixa: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
  portas: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0.25 }),
  guardaCorpo: new THREE.MeshStandardMaterial({
    color: 0x7f9099,
    roughness: 0.05,
    metalness: 0.2,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
  aluminio: new THREE.MeshStandardMaterial({ color: 0x3a3c3e, roughness: 0.35, metalness: 0.7 }),
  corrimao: new THREE.MeshStandardMaterial({ color: 0xd8d6d0, roughness: 0.4, metalness: 0.5 }),
  bronze: new THREE.MeshStandardMaterial({ color: 0x7d5d44, roughness: 0.45, metalness: 0.25 }),
  terracota: new THREE.MeshStandardMaterial({ color: 0xb0623a, roughness: 0.55, metalness: 0.1 }),
  piso: new THREE.MeshStandardMaterial({ color: 0xcfc7b9, roughness: 0.95 }),
  deck: new THREE.MeshStandardMaterial({ color: 0xd8d2c8, roughness: 0.85 }),
  pedra: new THREE.MeshStandardMaterial({ color: 0xf2f0ec, roughness: 0.6 }),
  grama: new THREE.MeshStandardMaterial({ color: 0x5f8a3c, roughness: 1 }),
  cerca: new THREE.MeshStandardMaterial({ color: 0x3f6b2e, roughness: 1, flatShading: true }),
  // Água e faixas ficam a milímetros do piso: o deslocamento de profundidade evita que pisquem de longe.
  agua: new THREE.MeshStandardMaterial({ color: 0x2f8fc4, roughness: 0.05, metalness: 0.15, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  quadra: new THREE.MeshStandardMaterial({ color: 0x4f8a63, roughness: 0.9 }),
  asfalto: new THREE.MeshStandardMaterial({ color: 0x4d5052, roughness: 1 }),
  pintura: new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  tronco: new THREE.MeshStandardMaterial({ color: 0x6b4f37, roughness: 1 }),
  folha: new THREE.MeshStandardMaterial({ color: 0x4d7a3a, roughness: 1 }),
  folhaClara: new THREE.MeshStandardMaterial({ color: 0x6f9447, roughness: 1 }),
  lona: new THREE.MeshStandardMaterial({ color: 0x5a4a3c, roughness: 0.9, side: THREE.DoubleSide }),
  verde: new THREE.MeshStandardMaterial({ color: 0x66744a, roughness: 0.8 }),
  carroBranco: new THREE.MeshStandardMaterial({ color: 0xe9e9e6, roughness: 0.3, metalness: 0.4 }),
  carroPrata: new THREE.MeshStandardMaterial({ color: 0x9a9da0, roughness: 0.3, metalness: 0.6 }),
  carroEscuro: new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.3, metalness: 0.5 }),
  pneu: new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.9 }),
}
type Cor = keyof typeof cores

/** As texturas da torre: 8 colunas (cada trecho da fachada usa uma) × 13 andares (repetidas na altura). */
const COLUNAS_TEXTURA = 8
const ANDARES_TEXTURA = 13

let texturasProntas = false

/** Uma textura de colunas × andares; `celula` desenha um andar de uma coluna. */
function texturaGrade(celula: (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rnd: () => number) => void, semente: number) {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 1024
  const g = c.getContext('2d')!
  const w = c.width / COLUNAS_TEXTURA
  const h = c.height / ANDARES_TEXTURA
  let s = semente
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  for (let a = 0; a < ANDARES_TEXTURA; a++) for (let b = 0; b < COLUNAS_TEXTURA; b++) celula(g, b * w, a * h, w, h, rnd)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  t.userData.mimeType = 'image/jpeg'
  return t
}

/** Vidro: luz acesa (quente) ou o reflexo do céu (azulado, claro em cima). */
function vidro(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rnd: () => number, acesa: number) {
  const gr = g.createLinearGradient(0, y, 0, y + h)
  if (rnd() < acesa) {
    gr.addColorStop(0, '#ffe3b8')
    gr.addColorStop(1, '#e8a764')
  } else {
    const k = 0.9 + rnd() * 0.2
    gr.addColorStop(0, `rgb(${150 * k},${170 * k},${188 * k})`)
    gr.addColorStop(1, `rgb(${56 * k},${68 * k},${82 * k})`)
  }
  g.fillStyle = gr
  g.fillRect(x, y, w, h)
  if (rnd() < 0.25) {
    g.fillStyle = 'rgba(238,230,214,0.6)'
    g.fillRect(x, y, w, h * (0.2 + rnd() * 0.5))
  }
}

/**
 * Parede branca com uma janela por andar, faixa grafite com fresta de janela, e as portas de vidro das
 * varandas (três folhas, algumas com luz acesa, como na perspectiva ao entardecer).
 */
function texturasTorre() {
  if (texturasProntas) return
  texturasProntas = true
  cores.janelas.map = texturaGrade((g, x, y, w, h, rnd) => {
    g.fillStyle = '#ece6dc'
    g.fillRect(x, y, w, h)
    const jw = w * 0.36
    const jh = h * 0.6
    const jx = x + (w - jw) / 2
    const jy = y + h * 0.16
    vidro(g, jx, jy, jw, jh, rnd, 0.3)
    g.strokeStyle = '#3b3d40'
    g.lineWidth = 3
    g.strokeRect(jx, jy, jw, jh)
    g.fillRect(jx + jw / 2 - 1, jy, 2, jh)
    g.fillStyle = 'rgba(0,0,0,0.08)'
    g.fillRect(jx - 3, jy + jh, jw + 6, 3)
  }, 7)
  cores.faixa.map = texturaGrade((g, x, y, w, h, rnd) => {
    g.fillStyle = '#878b90'
    g.fillRect(x, y, w, h)
    if (rnd() < 0.7) {
      vidro(g, x + w * 0.38, y + h * 0.18, w * 0.24, h * 0.58, rnd, 0.35)
      g.strokeStyle = '#3b3d40'
      g.lineWidth = 2
      g.strokeRect(x + w * 0.38, y + h * 0.18, w * 0.24, h * 0.58)
    }
  }, 13)
  cores.portas.map = texturaGrade((g, x, y, w, h, rnd) => {
    g.fillStyle = '#d8d4ce'
    g.fillRect(x, y, w, h)
    const px = x + w * 0.05
    const pw = w * 0.9
    const py = y + h * 0.1
    const ph = h * 0.88
    vidro(g, px, py, pw, ph, rnd, 0.45)
    g.fillStyle = '#34363a'
    g.fillRect(px, py, pw, 3)
    for (let k = 0; k <= 3; k++) g.fillRect(px + (k * pw) / 3 - 1.5, py, 3, ph)
  }, 29)
  for (const m of [cores.janelas, cores.faixa, cores.portas]) m.needsUpdate = true
}

/** Junta as peças por material: poucas malhas, GLB leve e rápido no celular. */
class Montagem {
  private partes = new Map<Cor, THREE.BufferGeometry[]>()

  add(cor: Cor, g: THREE.BufferGeometry) {
    // Todas sem índice e só com posição/normal/uv: o mergeGeometries exige os mesmos atributos.
    const limpa = (g.index ? g.toNonIndexed() : g) as THREE.BufferGeometry
    for (const nome of Object.keys(limpa.attributes)) if (!['position', 'normal', 'uv'].includes(nome)) limpa.deleteAttribute(nome)
    const lista = this.partes.get(cor) ?? []
    lista.push(limpa)
    this.partes.set(cor, lista)
  }

  caixa(cor: Cor, w: number, h: number, d: number, x: number, y: number, z: number) {
    this.add(cor, new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z))
  }

  grupo(nome: string) {
    const g = new THREE.Group()
    g.name = nome
    for (const [cor, lista] of this.partes) {
      const m = new THREE.Mesh(mergeGeometries(lista), cores[cor])
      m.name = cor
      m.castShadow = !['guardaCorpo', 'agua', 'pintura', 'janelas', 'faixa', 'portas'].includes(cor)
      m.receiveShadow = true
      g.add(m)
    }
    return g
  }
}

/** Fita vertical ao longo de uma linha no chão (x, z), de y0 até y0 + h: guarda-corpo que segue uma curva. */
function fita(linha: THREE.Vector2[], y0: number, h: number) {
  const pos: number[] = []
  const uv: number[] = []
  let s = 0
  for (let i = 0; i < linha.length - 1; i++) {
    const a = linha[i]
    const b = linha[i + 1]
    const d = a.distanceTo(b)
    if (d < 1e-4) continue
    pos.push(a.x, y0, a.y, b.x, y0, b.y, b.x, y0 + h, b.y, a.x, y0, a.y, b.x, y0 + h, b.y, a.x, y0 + h, a.y)
    uv.push(s, 0, s + d, 0, s + d, 1, s, 0, s + d, 1, s, 1)
    s += d
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

/** Retângulo de cantos arredondados, centrado, como `THREE.Shape` para deitar (`deitada`). */
function formaArredondada(l: number, p: number, r: number) {
  const s = new THREE.Shape()
  const x0 = -l / 2
  const y0 = -p / 2
  s.moveTo(x0 + r, y0)
  s.lineTo(x0 + l - r, y0)
  s.quadraticCurveTo(x0 + l, y0, x0 + l, y0 + r)
  s.lineTo(x0 + l, y0 + p - r)
  s.quadraticCurveTo(x0 + l, y0 + p, x0 + l - r, y0 + p)
  s.lineTo(x0 + r, y0 + p)
  s.quadraticCurveTo(x0, y0 + p, x0, y0 + p - r)
  s.lineTo(x0, y0 + r)
  s.quadraticCurveTo(x0, y0, x0 + r, y0)
  return s
}

/** Extrusão vertical de uma forma deitada no chão (x, -z), de y0 até y0 + h. */
const deitada = (s: THREE.Shape, h: number, y0: number, curvas = 12) =>
  new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: curvas }).rotateX(-Math.PI / 2).translate(0, y0, 0)

/** Altura da base de maquete (m na escala real: 5 m = 3,3 cm na maquete 1:150). */
export const ALTURA_BASE = 5

/**
 * O prédio no terreno, em metros, com a frente (rua) para +z. A base fica em y = 0 e o centro da torre
 * em x = z = 0. `escala`: 1 = tamanho real; 1/150 = maquete de mesa.
 *
 * Pela perspectiva do site: torre esbelta clara com faixas verticais em grafite, varandas de laje branca
 * curva no meio da frente e dos fundos, colunas de janelas nas pontas e nas laterais, coroa em grafite com
 * arremate branco; embasamento claro com lobby de vidro, marquise de madeira, garagem e o lazer (piscina
 * em "V", gramado, guarda-sóis) na cobertura.
 *
 * `maquete`: põe o conjunto sobre uma base de madeira com filete dourado e a plaqueta, como uma maquete
 * de stand. O conjunto sobe ALTURA_BASE; a base se chama "base-maquete" e o prédio "Bellver".
 */
export function criarPredio(escala = 1, maquete = false) {
  texturasTorre()
  const m = new Montagem()
  const { terreo, pisoAPiso, coroa, terreno } = predio
  const TL = terreno.largura
  const TP = terreno.profundidade

  // Terreno, calçada, meio-fio e rua com faixas.
  m.caixa('piso', TL, 0.3, TP, 0, 0, 0)
  m.caixa('grama', TL, 0.32, 2, 0, 0, TP / 2 - 1)
  m.caixa('piso', TL + 6, 0.15, 4, 0, 0, TP / 2 + 2)
  m.caixa('concreto', TL + 6, 0.17, 0.18, 0, 0, TP / 2 + 4)
  m.caixa('asfalto', TL + 6, 0.06, 10, 0, 0, TP / 2 + 9)
  for (let x = -TL / 2; x < TL / 2 + 3; x += 6) m.caixa('pintura', 3, 0.065, 0.15, x, 0, TP / 2 + 9)
  // Faixa de pedestres em frente à entrada.
  for (let k = -3; k <= 3; k++) m.caixa('pintura', 0.5, 0.065, 7, k * 1.1, 0, TP / 2 + 9)
  m.caixa('grama', 5, 0.32, TP - 2, -TL / 2 + 2.5, 0, -1)
  m.caixa('grama', 5, 0.32, TP - 2, TL / 2 - 2.5, 0, -1)
  // Cerca viva nas laterais e muro dos fundos.
  m.caixa('cerca', 1.1, 1.6, TP - 4, -TL / 2 + 0.6, 0.3, -1.5)
  m.caixa('cerca', 1.1, 1.6, TP - 4, TL / 2 - 0.6, 0.3, -1.5)
  m.caixa('concreto', TL, 2.4, 0.3, 0, 0.3, -TP / 2 + 0.15)

  // Carros estacionados na rua: dão a noção de escala.
  const carros: [number, Cor][] = [
    [-20, 'carroBranco'],
    [-13.5, 'carroEscuro'],
    [11, 'carroPrata'],
    [18, 'carroBranco'],
  ]
  for (const [x, cor] of carros) {
    const z = TP / 2 + 5.6
    m.add(cor, new RoundedBoxGeometry(4.3, 0.75, 1.8, 2, 0.18).translate(x, 0.06 + 0.25 + 0.375, z))
    m.add('vidro', new RoundedBoxGeometry(2.3, 0.6, 1.62, 2, 0.15).translate(x - 0.2, 0.06 + 1.0 + 0.25, z))
    for (const dx of [-1.35, 1.35])
      for (const dz of [-0.82, 0.82])
        m.add('pneu', new THREE.CylinderGeometry(0.33, 0.33, 0.22, 14).rotateX(Math.PI / 2).translate(x + dx, 0.06 + 0.33, z + dz))
  }

  // Embasamento, como nas perspectivas: volume claro de cantos arredondados; na frente, o lobby de vidro
  // em pé-direito duplo, o painel vazado de ripas de madeira à esquerda, o volume revestido de madeira com
  // a marquise branca curva e colunas redondas à direita; no alto, a grande faixa branca curva em balanço
  // e o terraço-jardim com guarda-corpo de vidro.
  const base = 0.3
  const topo = base + terreo
  const PL = 46
  const PP = 40
  const PZ = 4
  const RAIO = 8
  const FR = PZ + PP / 2
  const em = (g: THREE.BufferGeometry) => g.translate(0, 0, PZ)
  const hl = terreo - 1.4
  m.add('concreto', em(deitada(formaArredondada(PL - 1.2, PP - 1.2, RAIO - 0.6), hl, base, 20)))
  // Lobby de vidro com caixilhos escuros (montantes e travessas).
  const [lx0, lx1] = [-7.2, 1.6]
  m.caixa('vidro', lx1 - lx0, hl, 0.3, (lx0 + lx1) / 2, base, FR - 0.45)
  for (let k = 0; k <= 7; k++) m.caixa('aluminio', 0.09, hl, 0.14, lx0 + (k * (lx1 - lx0)) / 7, base, FR - 0.25)
  for (const y of [0, 2.9, hl - 0.09]) m.caixa('aluminio', lx1 - lx0, 0.09, 0.14, (lx0 + lx1) / 2, base + y, FR - 0.25)
  // Painel de ripas verticais (madeira) à esquerda, sobre um fundo escuro.
  m.caixa('grafite', 5.6, terreo + 0.6, 0.1, -10.3, base, FR - 0.5)
  for (let x = -12.9; x <= -7.7; x += 0.3) m.caixa('madeiraQuente', 0.13, terreo + 0.6, 0.24, x, base, FR - 0.3)
  // À direita: volume revestido de madeira, marquise branca curva, colunas redondas e o portão.
  m.caixa('madeiraQuente', 20, 4, 0.2, 12.2, base, FR - 0.5)
  m.add('branco', deitada(formaArredondada(21, 4.6, 2.2), 0.45, base + 4, 14).translate(12.4, 0, FR + 1.6))
  for (const x of [5.5, 11.5, 17.5]) m.add('branco', new THREE.CylinderGeometry(0.2, 0.2, 4, 18).translate(x, base + 2, FR + 3.2))
  m.caixa('bronze', 4.6, 3.2, 0.1, 18.5, base, FR - 0.35)
  // Escada larga da entrada e jardineiras baixas.
  for (let k = 0; k < 3; k++) m.caixa('pedra', 7, 0.15 * (3 - k), 0.4, -2.8, 0.3, FR + 1.6 - k * 0.4)
  for (const [x, l] of [
    [-17.5, 9],
    [-10, 4],
  ] as const)
    m.caixa('verde', l, 0.5, 1.6, x, 0.3, FR + 1.2)
  // A faixa branca curva no alto, em balanço sobre o lobby, e o terraço por cima.
  const faixa = formaArredondada(PL + 3, PP + 3, RAIO + 1.5)
  faixa.holes.push(formaArredondada(PL - 1.4, PP - 1.4, RAIO - 0.7))
  m.add('branco', em(deitada(faixa, 1.5, topo - 1.4, 28)))
  m.add('deck', em(deitada(formaArredondada(PL - 1.3, PP - 1.3, RAIO - 0.65), 0.2, topo - 0.2, 20)))
  // Guarda-corpo de vidro em volta do terraço e jardineiras com arbustos na beirada da frente.
  const contorno = formaArredondada(PL + 2.4, PP + 2.4, RAIO + 1.2)
    .getPoints(10)
    .map((p) => new THREE.Vector2(p.x, -p.y + PZ))
  m.add('guardaCorpo', fita(contorno, topo + 0.1, 1.05))
  m.add('aluminio', fita(contorno, topo + 1.13, 0.05))
  for (let x = -19; x <= 19; x += 2.4) {
    m.caixa('verde', 2.2, 0.55, 1.1, x, topo, FR + 0.4)
    m.add(Math.round(x / 2.4) % 2 ? 'folha' : 'folhaClara', new THREE.IcosahedronGeometry(0.75, 1).scale(1.4, 0.6, 0.8).translate(x, topo + 0.85, FR + 0.4))
  }
  // Cobertura do embasamento: gramados, a piscina em "V" na frente da torre, espreguiçadeiras,
  // guarda-sóis quadrados, árvores e arbustos.
  const yc = topo
  m.add('grama', em(deitada(formaArredondada(PL - 3.2, PP - 3.2, RAIO - 1.6), 0.08, yc, 20)).translate(0, 0.005, 0))
  // Deck claro em volta da piscina e o caminho até a torre.
  m.caixa('deck', 19, 0.1, 9.4, -5.5, yc, 19)
  m.caixa('deck', 6, 0.1, 6, 6, yc, 16.5)
  const v: [number, number][] = [
    [-6.5, -2.65],
    [6.45, -2.65],
    [4.35, 2.5],
    [-0.45, 1.45],
    [-5.35, 2.65],
  ]
  const [px, pz] = [-6, 19]
  const piscina = new THREE.Shape(v.map(([x, z]) => new THREE.Vector2(x, -z)))
  const borda = new THREE.Shape(v.map(([x, z]) => new THREE.Vector2(x * 1.07, -z * 1.16)))
  borda.holes.push(new THREE.Path(v.map(([x, z]) => new THREE.Vector2(x, -z))))
  m.add('pedra', deitada(borda, 0.05, yc + 0.1).translate(px, 0, pz))
  m.add('agua', new THREE.ShapeGeometry(piscina).rotateX(-Math.PI / 2).translate(px, yc + 0.105, pz))
  for (const z of [17.2, 18.1, 19.9, 20.8]) {
    m.caixa('verde', 1.9, 0.32, 0.62, 4.6, yc + 0.1, z)
    m.add('verde', new THREE.BoxGeometry(0.7, 0.06, 0.62).rotateZ(-0.7).translate(5.75, yc + 0.1 + 0.55, z))
  }
  for (const [x, z] of [
    [8.6, 17.4],
    [8.6, 21.2],
  ]) {
    m.add('aluminio', new THREE.CylinderGeometry(0.04, 0.04, 2.4, 8).translate(x, yc + 1.3, z))
    m.add('lona', new THREE.ConeGeometry(1.6, 0.55, 4, 1, true).rotateY(Math.PI / 4).translate(x, yc + 2.45, z))
  }
  // Árvores e arbustos na cobertura (laterais e frente direita).
  const arvoresTeto: [number, number, number][] = [
    [14, 18, 0.7], [18.5, 15, 0.65], [17.5, 20.5, 0.7], [-19, 8, 0.6], [-19, -2, 0.65], [19, 6, 0.6], [19, -4, 0.65], [-19, 18, 0.6],
  ]
  // Árvores no térreo: calçada da frente e laterais.
  const arvoresChao: [number, number, number][] = [
    [-27, 25, 0.9], [-24, 25, 0.8], [24, 25, 0.8], [27, 25, 0.9],
    [-27.5, 12, 1], [-27.5, 0, 0.9], [-27.5, -12, 1.1], [27.5, -10, 1], [27.5, 2, 0.9], [27.5, 14, 1],
  ]
  const tufos: [number, number, number, number][] = [
    [0, 3.6, 0, 1.6],
    [0.9, 3.2, 0.4, 1.15],
    [-0.8, 3.3, -0.5, 1.2],
    [0.2, 4.4, -0.3, 1.05],
  ]
  const arvore = (x: number, y: number, z: number, k: number, i: number) => {
    m.add('tronco', new THREE.CylinderGeometry(0.14 * k, 0.22 * k, 3 * k, 7).translate(x, y + 1.5 * k, z))
    tufos.forEach(([dx, dy, dz, r], j) =>
      m.add((i + j) % 3 === 0 ? 'folhaClara' : 'folha', new THREE.IcosahedronGeometry(r * k, 1).translate(x + dx * k, y + dy * k, z + dz * k)),
    )
  }
  arvoresTeto.forEach(([x, z, k], i) => arvore(x, yc + 0.08, z, k, i))
  arvoresChao.forEach(([x, z, k], i) => arvore(x, 0.3, z, k, i + 1))
  for (const [x, z] of [
    [-12, 14.6], [-8, 14.6], [-4, 14.6], [12, 14.6], [16, 14.6], [-20, 13], [20, 11],
  ])
    m.add('folha', new THREE.IcosahedronGeometry(0.7, 1).scale(1.5, 0.7, 1).translate(x, yc + 0.5, z))

  // Quadra nos fundos, no térreo.
  m.caixa('quadra', 15, 0.36, 8.5, TL / 2 - 12, 0, -TP / 2 + 5.4)
  m.caixa('pintura', 14, 0.37, 0.08, TL / 2 - 12, 0, -TP / 2 + 5.4)
  m.caixa('branco', 15, 3.2, 0.08, TL / 2 - 12, 0.36, -TP / 2 + 1.1)

  // Torre, como nas perspectivas e na maquete do stand: UM volume só, esbelto. Nas laterais, um rasgo
  // fundo em cinza no meio (é ele que, de longe, dá a impressão de duas lâminas). Moldura cinza nas pontas,
  // colunas de parede clara com janelas, faixa cinza com janela estreita e, na frente e nos fundos, as varandas: laje branca de borda em onda (a onda
  // corre pela fachada e muda andar a andar), guarda-corpo de vidro e portas de vidro recuadas. Coroa
  // cinza com arremate branco.
  const y0 = topo
  const REC = 0.5 // recuo das faixas cinza e das portas das varandas
  const BAL = 1.5 // balanço médio das varandas
  const AMP = 0.75 // amplitude da onda
  const FENDA = 1.8 // profundidade do rasgo das laterais
  type Tipo = 'moldura' | 'janelas' | 'faixa' | 'fenda' | 'varanda'
  type Trecho = { tipo: Tipo; l: number }
  const tr = (...lista: [Tipo, number][]): Trecho[] => lista.map(([tipo, l]) => ({ tipo, l }))
  let coluna = 0
  /** Plano com a textura de uma coluna (u: uma coluna da textura; v: um andar por linha). */
  const painel = (largura: number, h: number) => {
    const g = new THREE.PlaneGeometry(largura, h)
    const uv = g.getAttribute('uv')
    const c = coluna++ % COLUNAS_TEXTURA
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (c + uv.getX(i)) / COLUNAS_TEXTURA, (uv.getY(i) * h) / (ANDARES_TEXTURA * pisoAPiso))
    return g
  }
  /**
   * Uma face de uma lâmina: os trechos lado a lado (u de -L/2 a L/2), montados com a face em +z a `meia`
   * do centro, depois girados (`rot`) e levados ao centro da lâmina (cx, cz).
   */
  const face = (trechos: Trecho[], meia: number, rot: number, cx: number, cz: number, andares: number) => {
    const h = andares * pisoAPiso
    const com = (cor: Cor, g: THREE.BufferGeometry) => m.add(cor, g.rotateY(rot).translate(cx, 0, cz))
    const total = trechos.reduce((s, t) => s + t.l, 0)
    let u = -total / 2
    let ua = Infinity
    let ub = -Infinity
    for (const t of trechos) {
      const c = u + t.l / 2
      if (t.tipo === 'moldura') {
        com('cinza', new THREE.BoxGeometry(t.l, h, REC + 0.4).translate(c, y0 + h / 2, meia + 0.4 - (REC + 0.4) / 2))
      } else if (t.tipo === 'janelas') {
        // Uma janela por coluna de ~3,4 m (a textura não estica).
        const n = Math.max(1, Math.round(t.l / 3.4))
        com('branco', new THREE.BoxGeometry(t.l, h, REC).translate(c, y0 + h / 2, meia - REC / 2))
        for (let k = 0; k < n; k++) com('janelas', painel(t.l / n, h).translate(u + (k + 0.5) * (t.l / n), y0 + h / 2, meia + 0.005))
        // A linha de cada laje: faixa branca saliente (continua a das varandas).
        for (let i = 1; i <= andares; i++) com('branco', new THREE.BoxGeometry(t.l, 0.3, 0.3).translate(c, y0 + i * pisoAPiso - 0.15, meia + 0.15))
      } else if (t.tipo === 'faixa') {
        com('faixa', painel(t.l, h).translate(c, y0 + h / 2, meia - REC + 0.012))
      } else if (t.tipo === 'fenda') {
        // Rasgo fundo: fundo cinza com janelas estreitas e as duas paredes laterais do rasgo.
        com('faixa', painel(t.l, h).translate(c, y0 + h / 2, meia - FENDA))
        for (const x of [u + 0.05, u + t.l - 0.05]) com('cinza', new THREE.BoxGeometry(0.1, h, FENDA - REC).translate(x, y0 + h / 2, meia - (FENDA + REC) / 2))
      } else {
        com('portas', painel(t.l, h).translate(c, y0 + h / 2, meia - REC + 0.012))
        ua = Math.min(ua, u)
        ub = Math.max(ub, u + t.l)
      }
      u += t.l
    }
    if (ua > ub) return
    // Varandas: uma laje por andar, de ponta a ponta do trecho das varandas, com a borda em onda.
    const L = ub - ua
    const N = 28
    for (let i = 0; i < andares; i++) {
      const y = y0 + i * pisoAPiso
      const fase = i * 0.42
      const borda = (s: number) => {
        const env = THREE.MathUtils.smoothstep(Math.min(s, 1 - s), 0, 0.07)
        return REC + 0.3 + env * (BAL - 0.3 + AMP * Math.sin(2 * Math.PI * s + fase))
      }
      const pts: THREE.Vector2[] = [new THREE.Vector2(ua - 0.02, 0), new THREE.Vector2(ub + 0.02, 0)]
      for (let k = N; k >= 0; k--) pts.push(new THREE.Vector2(ua + (k / N) * L, -borda(k / N)))
      com('branco', deitada(new THREE.Shape(pts), 0.38, y - 0.19, 2).translate(0, 0, meia - REC))
      if (i === 0) continue // a do primeiro nível é o terraço
      // Guarda-corpo de vidro e o perfil escuro em cima, seguindo a onda (um pouco para dentro da borda).
      const linha: THREE.Vector2[] = []
      for (let k = 0; k <= N; k++) linha.push(new THREE.Vector2(ua + (k / N) * L, meia - REC + borda(k / N) - 0.08))
      com('guardaCorpo', fita(linha, y + 0.15, 1.0))
      com('aluminio', fita(linha, y + 1.13, 0.05))
    }
  }
  /** A torre: núcleo, as quatro faces e a coroa (faixa cinza com arremate branco). Devolve o topo. */
  const lamina = (cx: number, cz: number, L: number, P: number, andares: number, frente: Trecho[], fundos: Trecho[], lado: Trecho[]) => {
    const h = andares * pisoAPiso
    // O núcleo fica atrás do fundo dos rasgos das laterais (que ficam à vista).
    m.caixa('cinza', L - 2 * FENDA, h, P - 2 * REC + 0.02, cx, y0, cz)
    face(frente, P / 2, 0, cx, cz, andares)
    face(fundos, P / 2, Math.PI, cx, cz, andares)
    face(lado, L / 2, Math.PI / 2, cx, cz, andares)
    face([...lado].reverse(), L / 2, -Math.PI / 2, cx, cz, andares)
    const yt = y0 + h
    m.caixa('cinza', L + 0.8, coroa - 1.6, P + 0.8, cx, yt, cz)
    m.add('branco', deitada(formaArredondada(L + 1.2, P + 1.2, 0.5), 0.55, yt + coroa - 1.6, 6).translate(cx, 0, cz))
    return yt + coroa - 1.05
  }
  // A torre, com a frente (varandas) para a rua.
  const topoT = lamina(
    0,
    1.5,
    24,
    20,
    ficha.andares,
    tr(['moldura', 1.2], ['janelas', 3.4], ['varanda', 6.8], ['faixa', 1.2], ['varanda', 6.8], ['janelas', 3.4], ['moldura', 1.2]),
    tr(['moldura', 1.2], ['janelas', 3.4], ['varanda', 6.8], ['faixa', 1.2], ['varanda', 6.8], ['janelas', 3.4], ['moldura', 1.2]),
    tr(['moldura', 0.9], ['janelas', 3.4], ['faixa', 0.8], ['janelas', 3.6], ['fenda', 2.6], ['janelas', 3.6], ['faixa', 0.8], ['janelas', 3.4], ['moldura', 0.9]),
  )
  // Casa de máquinas recuada no alto.
  m.caixa('cinza', 7, 2.4, 5, 0, topoT, 1.5)
  const g = m.grupo('Bellver')
  if (!maquete) {
    g.scale.setScalar(escala)
    return g
  }
  const raiz = new THREE.Group()
  raiz.name = 'Bellver - maquete'
  g.position.y = ALTURA_BASE
  raiz.add(baseMaquete(), g)
  raiz.scale.setScalar(escala)
  return raiz
}

/** Lado e fundo da base de maquete (terreno + rua, com margem), em metros da escala real. */
const BASE_MAQUETE = { largura: predio.terreno.largura + 12, z0: -predio.terreno.profundidade / 2 - 6, z1: predio.terreno.profundidade / 2 + 20 }

/**
 * Base de maquete de stand: bandeja de madeira escura com cantos arredondados, filete dourado no topo e a
 * plaqueta de latão com o nome na frente.
 */
function baseMaquete() {
  const g = new THREE.Group()
  g.name = 'base-maquete'
  const { largura: L, z0, z1 } = BASE_MAQUETE
  const P = z1 - z0
  const cz = (z0 + z1) / 2
  const madeira = new THREE.MeshPhysicalMaterial({ color: 0x2a221d, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 })
  const latao = new THREE.MeshStandardMaterial({ color: 0xb8925a, roughness: 0.3, metalness: 0.85 })
  const corpo = new THREE.Mesh(
    new THREE.ExtrudeGeometry(formaArredondada(L, P, 3), { depth: ALTURA_BASE - 0.8, bevelEnabled: true, bevelThickness: 0.4, bevelSize: 0.4, bevelSegments: 3, curveSegments: 16 })
      .rotateX(-Math.PI / 2)
      .translate(0, 0.4, cz),
    madeira,
  )
  corpo.name = 'base-madeira'
  corpo.castShadow = corpo.receiveShadow = true
  // Tampo (feltro cinza-claro, onde o terreno está "colado") e o filete de latão em volta.
  const tampo = new THREE.Mesh(
    deitada(formaArredondada(L - 1.2, P - 1.2, 2.4), 0.04, ALTURA_BASE).translate(0, 0, cz),
    new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.95 }),
  )
  tampo.name = 'base-tampo'
  tampo.receiveShadow = true
  const anel = formaArredondada(L + 0.9, P + 0.9, 3.45)
  anel.holes.push(formaArredondada(L - 1.2, P - 1.2, 2.4))
  const filete = new THREE.Mesh(deitada(anel, 0.35, ALTURA_BASE - 0.3, 16).translate(0, 0, cz), latao)
  filete.name = 'base-filete'
  // Plaqueta na frente.
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 160
  const ctx = c.getContext('2d')!
  const gr = ctx.createLinearGradient(0, 0, c.width, c.height)
  gr.addColorStop(0, '#c9a56c')
  gr.addColorStop(0.5, '#e3c693')
  gr.addColorStop(1, '#a9844f')
  ctx.fillStyle = gr
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.strokeStyle = 'rgba(60,40,20,0.55)'
  ctx.lineWidth = 4
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20)
  ctx.fillStyle = '#2a1f14'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '600 64px Georgia, "Times New Roman", serif'
  ctx.fillText('B E L L V E R', c.width / 2, 66)
  ctx.font = '500 26px Arial, sans-serif'
  ctx.fillText('A.YOSHII  ·  GLEBA PALHANO  ·  LONDRINA', c.width / 2, 120)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  t.userData.mimeType = 'image/jpeg'
  const placa = new THREE.Mesh(new THREE.PlaneGeometry(22, 22 * (160 / 1024)), new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0.6 }))
  placa.name = 'base-placa'
  placa.position.set(0, ALTURA_BASE / 2 + 0.2, z1 + 0.42)
  g.add(corpo, tampo, filete, placa)
  return g
}

/** Altura total do modelo do prédio (m, escala 1), do chão ao topo do quadro da coroa. */
export const alturaTotal = () => alturaPredio + 0.3 + 2.2

/** Lado maior da base de maquete (terreno, rua e margem; m, escala 1): o que precisa caber na superfície. */
export const ladoTerreno = () => Math.max(BASE_MAQUETE.largura, BASE_MAQUETE.z1 - BASE_MAQUETE.z0)

// --- 360 ----------------------------------------------------------------------------

/** Face do cubo: posição e giro do plano (vira para dentro). Frente = -z, como a câmera do three.js. */
const FACES: { f: string; pos: [number, number, number]; rot: [number, number, number] }[] = [
  { f: 'f', pos: [0, 0, -1], rot: [0, 0, 0] },
  { f: 'r', pos: [1, 0, 0], rot: [0, -Math.PI / 2, 0] },
  { f: 'b', pos: [0, 0, 1], rot: [0, Math.PI, 0] },
  { f: 'l', pos: [-1, 0, 0], rot: [0, Math.PI / 2, 0] },
  { f: 'u', pos: [0, 1, 0], rot: [Math.PI / 2, 0, 0] },
  { f: 'd', pos: [0, -1, 0], rot: [-Math.PI / 2, 0, 0] },
]

/** Altura do olho no 360: o centro do cubo. Com lado 2× isso, o chão do cubo fica no chão de verdade. */
export const OLHO = 1.5

/**
 * Um ponto do tour como cubo de lado 2·OLHO, com o chão em y = 0 e o centro na altura do olho.
 * `yaw` gira o cubo para que a vista de abertura fique para a frente (-z).
 */
export async function criarCubo360(slug: string, yaw = 0) {
  const lado = OLHO * 2
  const g = new THREE.Group()
  g.name = `360-${slug}`
  const texturas = await Promise.all(FACES.map(({ f }) => textura(`${facesCubo(slug)}/${f}.jpg`)))
  FACES.forEach(({ f, pos, rot }, i) => {
    // Um fio maior que o cubo: as faces se sobrepõem e a costura não aparece.
    const plano = new THREE.Mesh(new THREE.PlaneGeometry(lado * 1.002, lado * 1.002), materialFoto(texturas[i]))
    plano.name = f
    plano.position.set(pos[0] * (lado / 2), OLHO + pos[1] * (lado / 2), pos[2] * (lado / 2))
    plano.rotation.set(rot[0], rot[1], rot[2])
    g.add(plano)
  })
  g.rotation.y = THREE.MathUtils.degToRad(yaw)
  return g
}

// --- Tela curva (área de lazer) -------------------------------------------------------

export const RAIO_TELA = 3.2
const ARCO_TELA = THREE.MathUtils.degToRad(130)

/** Altura da tela curva: a foto inteira, sem cortar nem esticar. */
export const alturaTela = (nome: string) => (RAIO_TELA * ARCO_TELA) / proporcao(nome)

/** A foto numa faixa de cilindro, virada para o centro (onde a pessoa fica), à frente (-z). */
export async function criarTelaCurva(nome: string) {
  const t = await textura(foto(nome))
  const h = alturaTela(nome)
  const SEG = 48
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= SEG; i++) {
    const u = i / SEG
    const a = -ARCO_TELA / 2 + u * ARCO_TELA
    const x = RAIO_TELA * Math.sin(a)
    const z = -RAIO_TELA * Math.cos(a)
    pos.push(x, 0, z, x, h, z)
    uv.push(u, 0, u, 1)
  }
  for (let i = 0; i < SEG; i++) {
    const a = i * 2
    idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()

  const g = new THREE.Group()
  g.name = `lazer-${nome}`
  const tela = new THREE.Mesh(geo, materialFoto(t))
  tela.name = 'tela'
  g.add(tela)
  // "Fique aqui": o ponto do chão de onde a foto fica na perspectiva certa.
  const marca = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.36, 48).rotateX(-Math.PI / 2).translate(0, 0.005, 0),
    new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff }),
  )
  marca.name = 'fique-aqui'
  g.add(marca)
  return g
}

// --- Planta no piso -------------------------------------------------------------------

export async function criarPlantaNoPiso(p: Planta) {
  const t = await textura(`${BASE}/${p.id}-ra.png`, 'image/png')
  const plano = new THREE.Mesh(
    new THREE.PlaneGeometry(p.largura, p.profundidade).rotateX(-Math.PI / 2).translate(0, 0.01, 0),
    materialFoto(t, true),
  )
  plano.name = p.id
  const g = new THREE.Group()
  g.name = `planta-${p.id}`
  g.add(plano)
  return g
}

// --- GLB -----------------------------------------------------------------------------

/** O objeto como GLB binário em memória, para o <model-viewer>. */
export async function paraGLB(objeto: THREE.Object3D, maxTextura = 2048) {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js')
  // Texturas sem transparência vão em JPEG (o padrão do exportador é PNG: arquivo várias vezes maior).
  objeto.traverse((o) => {
    const mats = (o as THREE.Mesh).isMesh ? [(o as THREE.Mesh).material].flat() : []
    for (const m of mats) {
      const usaAlfa = m.transparent || m.alphaTest > 0
      for (const v of Object.values(m)) if (v instanceof THREE.Texture && !v.userData.mimeType && !usaAlfa) v.userData.mimeType = 'image/jpeg'
    }
  })
  const glb = await new GLTFExporter().parseAsync(objeto, { binary: true, maxTextureSize: maxTextura })
  return new Blob([glb as ArrayBuffer], { type: 'model/gltf-binary' })
}
