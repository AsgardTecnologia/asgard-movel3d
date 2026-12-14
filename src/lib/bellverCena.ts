/*
 * O Bellver em 3D de verdade (não foto): o apartamento da Planta A e a área de lazer, modelados em
 * metros, com paredes, portas, janelas, pisos, forro e móveis, para andar por dentro (primeira pessoa),
 * ver como maquete e levar para a RA.
 *
 * Paredes: os cômodos são pintados numa grade de 5 cm; onde dois cômodos de "grupos" diferentes se
 * encontram (ou um cômodo encontra o lado de fora) nasce uma parede, centrada na divisa. Assim os cantos
 * fecham sozinhos e as paredes não se repetem. Portas, janelas e vidros são vãos nessas divisas.
 * Cada face da parede leva o revestimento do cômodo para onde está virada (pintura, porcelanato do banho,
 * fachada). As peças com o mesmo material são fundidas: poucas malhas, leve no celular.
 *
 * Medidas: Planta A pelas cotas da planta do site (3,22 / 3,28 / 4,09 / 6,62 ...), ± 10 cm.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buscarPeca } from '../data/pecas'
import { porta } from './bellverMoveis'
import { criarPeca } from './pecas3d'
import { projetarUV } from './texturas'
import { foto, fotosCarregadas, texturaFotoNaCor } from './texturasFoto'

// --- Tipos -------------------------------------------------------------------------------

/** Retângulo na planta, em metros: x0, z0, x1, z1 (x para a direita, z para baixo, como vista de cima). */
export type Rect = [number, number, number, number]

export type Revest =
  | 'pintura'
  | 'fachada'
  | 'banho'
  | 'gourmet'
  | 'piso-social'
  | 'piso-quarto'
  | 'piso-banho'
  | 'piso-varanda'
  | 'piso-externo'
  | 'teto'
  | 'concreto'
  | 'rodape'
  | 'vidro'
  | 'aluminio'
  | 'porta'
  | 'madeira'
  | 'grama'
  | 'areia'
  | 'quadra'
  | 'metal-preto'
  | 'plastico-amarelo'
  | 'plastico-verde'
  | 'feltro'
  | 'borracha'
  | 'luz'
  | 'tecido-terracota'
  | 'tecido-claro'
  | 'madeira-clara'
  | 'marmore'
  | 'couro'
  | 'tv'
  | 'inox'
  | 'piso-borracha'
  | 'piso-pedra'
  | 'piso-deck'
  | 'pintura-bege'
  | 'freijo'
  | 'linho'
  | 'manta-caramelo'
  | 'manta-verde'
  | 'salvia'
  | 'grafite'
  | 'fume'
  | 'led'
  | 'pedra-preta'
  | 'concreto-claro'
  | 'louca'
  | 'arte'
  | 'cortina'
  | 'tronco'
  | 'espelho'
  | 'tapete'
  | 'folha'
  | 'livro'

export type Comodo = {
  id: string
  nome: string
  rects: Rect[]
  piso: Revest
  /** Cômodos do mesmo grupo não têm parede entre si (living + cozinha + hall, suíte + closet). */
  grupo: string
  /** Revestimento das paredes por dentro (padrão: pintura). */
  parede?: Revest
  /** Área externa (varanda): para fora, guarda-corpo de vidro em vez de parede. */
  externo?: boolean
  /** Sem forro (área aberta). */
  semTeto?: boolean
  /** O piso é feito à parte (com recorte, como o da piscina coberta). */
  semPiso?: boolean
}

/** Vão numa divisa: `eixo` 'z' = parede que corre em x, na linha z = pos; 'x' = parede em z, na linha x = pos. */
export type Vao = { eixo: 'x' | 'z'; pos: number; de: number; ate: number; tipo: 'porta' | 'janela' | 'vidro'; base?: number; topo?: number }

export type Movel = {
  slug: string
  x: number
  z: number
  /** Graus, horário visto de cima (0 = frente para +z / para baixo na planta). */
  giro?: number
  /** Medidas em cm (padrão: as do catálogo). */
  l?: number
  p?: number
  a?: number
  /** Altura da base, em m. */
  elev?: number
  cores?: Record<string, string>
}

export type DefPlanta = {
  comodos: Comodo[]
  vaos: Vao[]
  moveis: Movel[]
  peDireito: number
}

export type Ponto = {
  id: string
  nome: string
  x: number
  z: number
  yaw: number
  /** Graus; negativo olha para baixo. */
  pitch?: number
  /** O que tem de especial ali (diferenciais do site), mostrado ao entrar no cômodo. */
  info?: string
  /** Centro do cômodo (m): para saber em que cômodo a pessoa está. Padrão: o próprio ponto. */
  cx?: number
  cz?: number
}

export type Cena3D = {
  grupo: THREE.Group
  /** Forro e lajes: some na vista de maquete (de cima). */
  teto: THREE.Object3D[]
  /** Piso virtual: some na RA da câmera (vale o piso de verdade). */
  piso?: THREE.Object3D[]
  /** Imagem da planta para o minimapa (cobre larg × prof metros, centrada na origem). */
  mapa?: { url: string; larg: number; prof: number }
  pontos: Ponto[]
  /**
   * Dá para ficar em pé ali (dentro, sem parede num raio de `RAIO`)? Só paredes, vidros, guarda-corpos e a
   * água da piscina barram: móveis e objetos no chão não (a pessoa passa por cima, e eles somem enquanto
   * ela está sobre eles; ver `esconderPisados`).
   */
  pode: (x: number, z: number) => boolean
  centro: THREE.Vector3
  raio: number
  /** Direção de onde vem o sol (para a sombra). */
  sol: THREE.Vector3
  externo: boolean
  /** Seção das paredes na altura do corte da planta 3D (`CORTE_PLANTA`), em planta: x0, z0, x1, z1. */
  secao?: Rect[]
}

/**
 * Altura (m) em que a planta 3D corta as paredes: logo abaixo das vergas das portas (2,10 m), para as
 * portas aparecerem inteiras (com a maçaneta no meio) e o vão não ficar tampado pela verga.
 */
export const CORTE_PLANTA = 2.08

// --- Materiais ---------------------------------------------------------------------------

const FOTOS: Partial<Record<Revest, [string, string]>> = {
  'tecido-terracota': ['movel-tecido', '#a5532f'],
  'tecido-claro': ['movel-tecido', '#e4ddd0'],
  'madeira-clara': ['movel-madeira', '#b98b5f'],
  marmore: ['movel-marmore', '#ebe8e2'],
  'piso-pedra': ['parede-pedra', '#b8afa2'],
  'piso-deck': ['piso-ladrilho', '#d4d0ca'],
  'pintura-bege': ['parede-lisa', '#d9c9b0'],
  freijo: ['movel-madeira', '#a0704a'],
  linho: ['movel-tecido', '#f3f0ea'],
  'manta-caramelo': ['movel-tecido', '#b3743b'],
  'manta-verde': ['movel-tecido', '#9aa58a'],
  // Tapete de lã cinza-claro (o do living na planta e nas fotos do decorado).
  tapete: ['movel-tecido', '#bdb8b0'],
  'concreto-claro': ['parede-cimento', '#bdb8b0'],
  'pedra-preta': ['parede-marmore', '#2e2e30'],
  fachada: ['parede-lisa', '#e9e5dd'],
  banho: ['parede-marmore', '#e6e1d8'],
  gourmet: ['parede-pedra', '#cfc5b6'],
  'piso-quarto': ['piso-madeira', '#a57a52'],
  'piso-banho': ['piso-ladrilho', '#cbc5bb'],
  'piso-varanda': ['piso-cimento', '#b3aca2'],
  'piso-externo': ['piso-ladrilho', '#d6cfc3'],
  teto: ['teto', '#f7f5f0'],
  concreto: ['parede-cimento', '#bfb9b0'],
  madeira: ['movel-madeira', '#8a6243'],
  grama: ['grama', '#5f8a3c'],
}

const cacheMat = new Map<Revest, THREE.Material>()

/**
 * Porcelanato grande e claro do decorado (living, cozinha, circulação): placas de 1,20 m com junta fina
 * e um leve nublado, como nas fotos. Feito em código (nada para baixar), UV em metros.
 */
function texturaPorcelanato() {
  const lado = 1024
  const c = document.createElement('canvas')
  c.width = c.height = lado
  const g = c.getContext('2d')!
  g.fillStyle = '#dcd8d1'
  g.fillRect(0, 0, lado, lado)
  // Nublado suave (manchas grandes, quase imperceptíveis), repetível nas bordas.
  let semente = 7
  const rnd = () => ((semente = (semente * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 260; i++) {
    const x = rnd() * lado
    const y = rnd() * lado
    const r = 40 + rnd() * 160
    const claro = rnd() > 0.5
    for (const [dx, dy] of [[0, 0], [lado, 0], [-lado, 0], [0, lado], [0, -lado]]) {
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r)
      gr.addColorStop(0, claro ? 'rgba(255,255,255,0.05)' : 'rgba(120,110,100,0.045)')
      gr.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = gr
      g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2)
    }
  }
  // Pontinhos finos do porcelanato.
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(90,85,80,0.12)'
    g.fillRect(rnd() * lado, rnd() * lado, 1.4, 1.4)
  }
  // Junta (2 mm numa placa de 1,20 m) nas bordas: vira a grade ao repetir.
  g.fillStyle = 'rgba(150,143,134,0.9)'
  g.fillRect(0, 0, lado, 2)
  g.fillRect(0, 0, 2, lado)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.setScalar(1 / 1.2)
  t.anisotropy = 8
  return t
}

/**
 * Couro conhaque (poltronas, cadeira da escrivaninha): manchas suaves de patina na cor e o grão "flor"
 * (pequenas células irregulares) no relevo. Feito em código, repete a cada 25 cm (UV em metros).
 */
function texturasCouro() {
  const lado = 512
  let semente = 11
  const rnd = () => ((semente = (semente * 16807) % 2147483647) / 2147483647)
  const cor = document.createElement('canvas')
  cor.width = cor.height = lado
  const c = cor.getContext('2d')!
  c.fillStyle = '#9a5a2c'
  c.fillRect(0, 0, lado, lado)
  for (let i = 0; i < 140; i++) {
    const x = rnd() * lado
    const y = rnd() * lado
    const r = 30 + rnd() * 110
    const claro = rnd() > 0.45
    for (const [dx, dy] of [[0, 0], [lado, 0], [-lado, 0], [0, lado], [0, -lado]]) {
      const gr = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r)
      gr.addColorStop(0, claro ? 'rgba(200,130,70,0.13)' : 'rgba(60,28,10,0.16)')
      gr.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = gr
      c.fillRect(x + dx - r, y + dy - r, r * 2, r * 2)
    }
  }
  // Grão: células claras com borda escura (vira relevo de "pedrinhas" no bump).
  const rel = document.createElement('canvas')
  rel.width = rel.height = lado
  const b = rel.getContext('2d')!
  b.fillStyle = '#5a5a5a'
  b.fillRect(0, 0, lado, lado)
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * lado
    const y = rnd() * lado
    const r = 2.5 + rnd() * 4
    for (const [dx, dy] of [[0, 0], [lado, 0], [-lado, 0], [0, lado], [0, -lado]]) {
      if (x + dx < -r || x + dx > lado + r || y + dy < -r || y + dy > lado + r) continue
      const gr = b.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r)
      gr.addColorStop(0, 'rgba(255,255,255,0.55)')
      gr.addColorStop(0.7, 'rgba(160,160,160,0.25)')
      gr.addColorStop(1, 'rgba(0,0,0,0.0)')
      b.fillStyle = gr
      b.fillRect(x + dx - r, y + dy - r, r * 2, r * 2)
    }
  }
  // O grão também aparece de leve na cor (poros mais escuros).
  c.globalAlpha = 0.18
  c.globalCompositeOperation = 'multiply'
  c.drawImage(rel, 0, 0)
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
  const tex = (cv: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(cv)
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.setScalar(1 / 0.25)
    t.anisotropy = 8
    return t
  }
  return { mapa: tex(cor, true), relevo: tex(rel, false) }
}

/** Estofados e roupa de cama: brilho de fibra (sheen) na borda, como tecido de verdade sob a luz. */
const TECIDOS: Revest[] = ['tecido-terracota', 'tecido-claro', 'linho', 'manta-caramelo', 'manta-verde', 'tapete']

export function material(r: Revest): THREE.Material {
  const pronto = cacheMat.get(r)
  if (pronto) return pronto
  let m: THREE.Material
  if (r === 'couro') {
    const { mapa, relevo } = texturasCouro()
    const mp = new THREE.MeshPhysicalMaterial({
      map: mapa,
      bumpMap: relevo,
      bumpScale: 0.6,
      roughness: 0.48,
      clearcoat: 0.25,
      clearcoatRoughness: 0.45,
      sheen: 0.4,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color('#d9a273'),
    })
    mp.name = r
    cacheMat.set(r, mp)
    return mp
  }
  if (r === 'piso-social') {
    // Polido: reflete de leve as janelas e os spots, como o porcelanato das fotos.
    const mp = new THREE.MeshPhysicalMaterial({ map: texturaPorcelanato(), roughness: 0.32, clearcoat: 0.45, clearcoatRoughness: 0.12 })
    mp.name = r
    cacheMat.set(r, mp)
    return mp
  }
  if (r === 'pintura') {
    // Pintura acetinada lisa, branco quente (sem a textura de reboco).
    const mp = new THREE.MeshStandardMaterial({ color: '#efebe4', roughness: 0.88 })
    mp.name = r
    cacheMat.set(r, mp)
    return mp
  }
  const f = FOTOS[r]
  const comFoto = f ? texturaFotoNaCor(f[0], f[1]) : null
  if (comFoto) {
    const mp = new THREE.MeshPhysicalMaterial({
      map: comFoto.mapa,
      normalMap: comFoto.foto.normal,
      roughnessMap: comFoto.foto.aspereza,
      roughness: comFoto.foto.config.aspereza,
    })
    mp.normalScale.setScalar(comFoto.foto.config.relevo)
    if (TECIDOS.includes(r)) {
      mp.sheen = 1
      mp.sheenRoughness = 0.6
      mp.sheenColor.set(f![1]).lerp(new THREE.Color('#ffffff'), 0.3)
      mp.roughness = 1
    }
    // Marcenaria com verniz acetinado: um reflexo fraco e largo por cima dos veios.
    if (r === 'freijo' || r === 'madeira-clara' || r === 'madeira') {
      mp.clearcoat = 0.35
      mp.clearcoatRoughness = 0.38
    }
    if (r === 'marmore') {
      mp.clearcoat = 0.9
      mp.clearcoatRoughness = 0.08
    }
    if (r === 'banho' || r === 'piso-banho') {
      mp.clearcoat = 0.8
      mp.clearcoatRoughness = 0.1
    }
    // O forro recebe pouca luz direta: um leve brilho próprio o mantém branco (como com as sancas acesas).
    if (r === 'teto') {
      mp.emissive.set('#fff8ee')
      mp.emissiveIntensity = 0.2
    }
    m = mp
  } else {
    const cores: Partial<Record<Revest, [string, number, number?]>> = {
      rodape: ['#f4f2ee', 0.5],
      aluminio: ['#3b3b3d', 0.35, 0.7],
      porta: ['#f1efea', 0.32],
      areia: ['#dcc89f', 1],
      quadra: ['#3f7d5a', 0.9],
      'metal-preto': ['#242424', 0.4, 0.6],
      'plastico-amarelo': ['#e8b13a', 0.45],
      'plastico-verde': ['#5f9e5a', 0.45],
      feltro: ['#2f6b4a', 0.95],
      borracha: ['#2b2b2b', 0.9],
      couro: ['#a5602d', 0.45],
      salvia: ['#8f9b82', 0.55],
      grafite: ['#55585c', 0.6],
      louca: ['#f7f7f5', 0.15],
      arte: ['#ffffff', 0.8],
      tronco: ['#5a4232', 0.9],
      folha: ['#4d6a3c', 0.65],
      livro: ['#d8cdb8', 0.85],
      tv: ['#0c0c0e', 0.15, 0.3],
      inox: ['#c4c7ca', 0.3, 0.9],
      'piso-borracha': ['#3a3b3d', 0.95],
    }
    const [cor, rug, met] = cores[r] ?? [f?.[1] ?? '#cccccc', 0.8]
    m = new THREE.MeshStandardMaterial({ color: cor, roughness: rug, metalness: met ?? 0 })
    // Laca acetinada (marcenaria sálvia, grafite e branca) e louça esmaltada: verniz por cima da cor.
    const verniz: Partial<Record<Revest, [number, number]>> = { salvia: [0.5, 0.3], grafite: [0.4, 0.3], rodape: [0.35, 0.25], louca: [1, 0.05], tv: [1, 0.03] }
    const vz = verniz[r]
    if (vz) m = new THREE.MeshPhysicalMaterial({ color: cor, roughness: rug, metalness: met ?? 0, clearcoat: vz[0], clearcoatRoughness: vz[1] })
    // Folhas: as duas faces visíveis (folha fina e curvada), com um leve brilho de cera.
    if (r === 'folha') m = new THREE.MeshPhysicalMaterial({ color: cor, roughness: 0.55, side: THREE.DoubleSide, sheen: 0.5, sheenColor: new THREE.Color('#9fbf7a'), sheenRoughness: 0.4 })
  }
  if (r === 'vidro')
    m = new THREE.MeshPhysicalMaterial({ color: '#cfe0e4', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.18, depthWrite: false })
  if (r === 'luz') m = new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#fff4e0', emissiveIntensity: 1.6 })
  if (r === 'led') m = new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#ffd9a0', emissiveIntensity: 2.2 })
  // Espelho: metal liso, mas não 100% (só o reflexo do ambiente deixava a face quase preta onde o ambiente
  // gerado é escuro); um pouco da cor clara própria faz ele ler como espelho num banheiro claro.
  if (r === 'espelho') m = new THREE.MeshStandardMaterial({ color: '#dde3e5', metalness: 0.75, roughness: 0.06, envMapIntensity: 1.6 })
  if (r === 'fume')
    m = new THREE.MeshPhysicalMaterial({ color: '#2a2d30', roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.55, depthWrite: false })
  if (r === 'cortina')
    m = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 1, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
  m.name = r
  cacheMat.set(r, m)
  return m
}

/** Baixa as fotos dos revestimentos (e das peças) antes de montar: a cena já nasce com elas. */
export async function prepararFotos() {
  for (const f of Object.values(FOTOS)) foto(f![0])
  for (const n of ['movel-madeira', 'movel-tecido', 'movel-marmore', 'movel-cimento', 'movel-pedra', 'movel-tijolo']) foto(n)
  await fotosCarregadas()
}

// --- Montagem por material -----------------------------------------------------------------

/** Faces da caixa do three.js, na ordem dos grupos: +x, -x, +y, -y, +z, -z. */
export type Faces = [Revest, Revest, Revest, Revest, Revest, Revest]
export const todas = (r: Revest): Faces => [r, r, r, r, r, r]

export class Obra {
  private baldes = new Map<Revest, THREE.BufferGeometry[]>()
  private baldesTeto = new Map<Revest, THREE.BufferGeometry[]>()
  /** Caixas que barram o passo (só paredes, vidros e guarda-corpos), em planta: x0, z0, x1, z1. */
  obstaculos: Rect[] = []
  /** Caixas cortadas pelo plano da planta 3D (paredes, vidros), em planta: a tampa cinza do corte. */
  secao: Rect[] = []
  /** Áreas que barram o passo com o contorno exato (a água das piscinas), em planta. */
  poligonos: [number, number][][] = []
  /** Peças prontas (portas) que entram no grupo na montagem. */
  pecas: THREE.Object3D[] = []
  /**
   * Recorte em planta (x0, z0, x1, z1): só o que está dentro entra na cena. Caixas que cruzam a borda são
   * cortadas nela; peças soltas entram ou não pelo centro. Para montar um ambiente sozinho.
   */
  recorte: Rect | null = null

  /** O ponto (x, z) está dentro do recorte (ou não há recorte)? */
  dentro(x: number, z: number) {
    const r = this.recorte
    return !r || (x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3])
  }

  /** Caixa alinhada aos eixos, de `a` a `b` (mundo, metros), cada face com seu revestimento. */
  caixa(ax: number, ay: number, az: number, bx: number, by: number, bz: number, faces: Faces, opcoes: { teto?: boolean; barra?: boolean } = {}) {
    const r = this.recorte
    if (r) {
      ax = Math.max(ax, r[0])
      az = Math.max(az, r[1])
      bx = Math.min(bx, r[2])
      bz = Math.min(bz, r[3])
    }
    const w = bx - ax
    const h = by - ay
    const d = bz - az
    if (w <= 0.001 || h <= 0.001 || d <= 0.001) return
    const g = new THREE.BoxGeometry(w, h, d).translate(ax + w / 2, ay + h / 2, az + d / 2).toNonIndexed()
    const pos = g.getAttribute('position')
    const nor = g.getAttribute('normal')
    g.groups.forEach((grupo, i) => {
      const parte = new THREE.BufferGeometry()
      const fatia = (attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) =>
        new THREE.BufferAttribute(new Float32Array((attr.array as Float32Array).slice(grupo.start * 3, (grupo.start + grupo.count) * 3)), 3)
      parte.setAttribute('position', fatia(pos))
      parte.setAttribute('normal', fatia(nor))
      projetarUV(parte)
      const destino = opcoes.teto ? this.baldesTeto : this.baldes
      const lista = destino.get(faces[i]) ?? []
      lista.push(parte)
      destino.set(faces[i], lista)
    })
    g.dispose()
    if (opcoes.barra) this.obstaculos.push([ax, az, bx, bz])
    if (!opcoes.teto && ay < CORTE_PLANTA && by > CORTE_PLANTA) this.secao.push([ax, az, bx, bz])
  }

  geometria(r: Revest, g: THREE.BufferGeometry, teto = false) {
    if (this.recorte) {
      g.computeBoundingBox()
      const c = g.boundingBox!.getCenter(new THREE.Vector3())
      if (!this.dentro(c.x, c.z)) return
    }
    const baldes = teto ? this.baldesTeto : this.baldes
    const lista = baldes.get(r) ?? []
    const limpa = g.index ? g.toNonIndexed() : g
    for (const n of Object.keys(limpa.attributes)) if (!['position', 'normal', 'uv'].includes(n)) limpa.deleteAttribute(n)
    if (!limpa.getAttribute('uv')) projetarUV(limpa)
    lista.push(limpa)
    baldes.set(r, lista)
  }

  montar(grupo: THREE.Group, teto: THREE.Object3D[]) {
    for (const p of this.pecas) grupo.add(p)
    for (const [baldes, ehTeto] of [
      [this.baldes, false],
      [this.baldesTeto, true],
    ] as const) {
      for (const [r, lista] of baldes) {
        const m = new THREE.Mesh(mergeGeometries(lista), material(r))
        m.name = `${ehTeto ? 'teto-' : ''}${r}`
        m.castShadow = r !== 'vidro' && r !== 'luz'
        m.receiveShadow = r !== 'vidro' && r !== 'luz'
        grupo.add(m)
        if (ehTeto) teto.push(m)
      }
    }
  }
}

// --- Planta -> paredes, pisos, forro -------------------------------------------------------

const CEL = 0.05
const ESP_INT = 0.12
const ESP_EXT = 0.2

/**
 * Monta uma planta (cômodos, vãos, móveis), deslocada de (dx, dz). Devolve o teste de "dentro" (está
 * num cômodo) para a caminhada.
 */
export function montarPlanta(obra: Obra, grupo: THREE.Group, def: DefPlanta, dx = 0, dz = 0) {
  const { comodos, vaos, peDireito: H } = def
  const xs = comodos.flatMap((c) => c.rects.flatMap((r) => [r[0], r[2]]))
  const zs = comodos.flatMap((c) => c.rects.flatMap((r) => [r[1], r[3]]))
  const ox = Math.min(...xs) - CEL * 2
  const oz = Math.min(...zs) - CEL * 2
  const nx = Math.ceil((Math.max(...xs) - ox) / CEL) + 3
  const nz = Math.ceil((Math.max(...zs) - oz) / CEL) + 3
  const id = new Int16Array(nx * nz).fill(-1)
  comodos.forEach((c, k) => {
    for (const [x0, z0, x1, z1] of c.rects)
      for (let j = 0; j < nz; j++) {
        const z = oz + (j + 0.5) * CEL
        if (z < z0 || z > z1) continue
        for (let i = 0; i < nx; i++) {
          const x = ox + (i + 0.5) * CEL
          if (x >= x0 && x <= x1) id[j * nx + i] = k
        }
      }
  })
  const grupoDe = (k: number) => (k < 0 ? 'fora' : comodos[k].grupo)
  const revestDe = (k: number): Revest => (k < 0 ? 'fachada' : comodos[k].externo ? 'fachada' : (comodos[k].parede ?? 'pintura'))

  // Pisos e forro: retângulos do mesmo cômodo (varredura gulosa na grade).
  const visto = new Uint8Array(nx * nz)
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = id[j * nx + i]
      if (k < 0 || visto[j * nx + i]) continue
      let w = 1
      while (i + w < nx && id[j * nx + i + w] === k && !visto[j * nx + i + w]) w++
      let h = 1
      linhas: while (j + h < nz) {
        for (let t = 0; t < w; t++) if (id[(j + h) * nx + i + t] !== k || visto[(j + h) * nx + i + t]) break linhas
        h++
      }
      for (let a = 0; a < h; a++) for (let b = 0; b < w; b++) visto[(j + a) * nx + i + b] = 1
      const x0 = ox + i * CEL + dx
      const z0 = oz + j * CEL + dz
      const x1 = x0 + w * CEL
      const z1 = z0 + h * CEL
      const c = comodos[k]
      const piso = c.piso
      if (!c.semPiso) obra.caixa(x0, -0.15, z0, x1, 0, z1, ['concreto', 'concreto', piso, 'concreto', 'concreto', 'concreto'])
      if (!c.semTeto && !c.externo) obra.caixa(x0, H, z0, x1, H + 0.12, z1, ['concreto', 'concreto', 'concreto', 'teto', 'concreto', 'concreto'], { teto: true })
      if (c.externo) obra.caixa(x0, H + 0.06, z0, x1, H + 0.2, z1, ['fachada', 'fachada', 'concreto', 'teto', 'fachada', 'fachada'], { teto: true })
    }

  // Spots no forro: um a cada ~1,6 m no maior retângulo de cada cômodo.
  for (const c of comodos) {
    if (c.semTeto) continue
    const [x0, z0, x1, z1] = c.rects[0]
    const nxl = Math.max(1, Math.round((x1 - x0) / 1.6))
    const nzl = Math.max(1, Math.round((z1 - z0) / 1.6))
    for (let a = 0; a < nxl; a++)
      for (let b = 0; b < nzl; b++) {
        const x = x0 + ((a + 0.5) * (x1 - x0)) / nxl + dx
        const z = z0 + ((b + 0.5) * (z1 - z0)) / nzl + dz
        const altura = c.externo ? H + 0.06 : H
        const disco = new THREE.CylinderGeometry(0.045, 0.045, 0.01, 20).translate(x, altura - 0.005, z)
        obra.geometria('luz', disco, true)
      }
  }

  // Paredes: divisas entre grupos diferentes, nas duas direções.
  type Corrida = { eixo: 'x' | 'z'; linha: number; de: number; ate: number; a: number; b: number }
  const corridas: Corrida[] = []
  // Paredes que correm em x (divisa entre a linha j-1 e j).
  for (let j = 1; j < nz; j++) {
    let ini = -1
    let pa = 0
    let pb = 0
    for (let i = 0; i <= nx; i++) {
      const a = i < nx ? id[(j - 1) * nx + i] : -2
      const b = i < nx ? id[j * nx + i] : -2
      const parede = i < nx && grupoDe(a) !== grupoDe(b)
      if (ini >= 0 && (!parede || a !== pa || b !== pb)) {
        corridas.push({ eixo: 'z', linha: oz + j * CEL, de: ox + ini * CEL, ate: ox + i * CEL, a: pa, b: pb })
        ini = -1
      }
      if (parede && ini < 0) {
        ini = i
        pa = a
        pb = b
      }
    }
  }
  // Paredes que correm em z (divisa entre a coluna i-1 e i).
  for (let i = 1; i < nx; i++) {
    let ini = -1
    let pa = 0
    let pb = 0
    for (let j = 0; j <= nz; j++) {
      const a = j < nz ? id[j * nx + i - 1] : -2
      const b = j < nz ? id[j * nx + i] : -2
      const parede = j < nz && grupoDe(a) !== grupoDe(b)
      if (ini >= 0 && (!parede || a !== pa || b !== pb)) {
        corridas.push({ eixo: 'x', linha: ox + i * CEL, de: oz + ini * CEL, ate: oz + j * CEL, a: pa, b: pb })
        ini = -1
      }
      if (parede && ini < 0) {
        ini = j
        pa = a
        pb = b
      }
    }
  }

  for (const c of corridas) {
    const externoA = c.a >= 0 && comodos[c.a].externo
    const externoB = c.b >= 0 && comodos[c.b].externo
    const fora = c.a < 0 || c.b < 0
    const guardaCorpo = fora && (externoA || externoB)
    const t = fora ? ESP_EXT : ESP_INT
    // Revestimento de cada lado: 'a' fica no lado negativo do eixo da linha.
    const ladoA = revestDe(c.a)
    const ladoB = revestDe(c.b)
    const meus = vaos.filter((v) => v.eixo === c.eixo && Math.abs(v.pos - c.linha) < 0.04 && v.ate > c.de && v.de < c.ate)
    // Pedaços: [de, ate, vão?]
    const cortes = [c.de, c.ate, ...meus.flatMap((v) => [Math.max(c.de, v.de), Math.min(c.ate, v.ate)])].sort((p, q) => p - q)
    for (let k = 0; k < cortes.length - 1; k++) {
      const s0 = cortes[k]
      const s1 = cortes[k + 1]
      if (s1 - s0 < 0.01) continue
      const meio = (s0 + s1) / 2
      const vao = meus.find((v) => meio > v.de && meio < v.ate)
      // Nas pontas da corrida, a parede avança meia espessura e fecha o canto.
      const e0 = s0 === c.de ? t / 2 : 0
      const e1 = s1 === c.ate ? t / 2 : 0
      const peca = (y0: number, y1: number, faces: Faces, barra: boolean, ext = true) =>
        c.eixo === 'z'
          ? obra.caixa(s0 - (ext ? e0 : 0) + dx, y0, c.linha - t / 2 + dz, s1 + (ext ? e1 : 0) + dx, y1, c.linha + t / 2 + dz, faces, { barra })
          : obra.caixa(c.linha - t / 2 + dx, y0, s0 - (ext ? e0 : 0) + dz, c.linha + t / 2 + dx, y1, s1 + (ext ? e1 : 0) + dz, faces, { barra })
      // Faces: no eixo 'z' (parede em x), +z é o lado b; no eixo 'x' (parede em z), +x é o lado b.
      const faces: Faces =
        c.eixo === 'z' ? ['pintura', 'pintura', 'pintura', 'pintura', ladoB, ladoA] : [ladoB, ladoA, 'pintura', 'pintura', 'pintura', 'pintura']
      if (guardaCorpo) {
        // Guarda-corpo de vidro com mureta e corrimão.
        peca(0, 0.12, todas('fachada'), true)
        const v0 = c.eixo === 'z' ? [s0 + dx, 0.12, c.linha - 0.01 + dz, s1 + dx, 1.08, c.linha + 0.01 + dz] : [c.linha - 0.01 + dx, 0.12, s0 + dz, c.linha + 0.01 + dx, 1.08, s1 + dz]
        obra.caixa(v0[0], v0[1], v0[2], v0[3], v0[4], v0[5], todas('vidro'), { barra: true })
        peca(1.08, 1.12, todas('aluminio'), false)
        continue
      }
      if (!vao) {
        peca(0, H, faces, true)
        // Rodapé dos dois lados (só para dentro).
        for (const lado of [-1, 1]) {
          const k2 = lado < 0 ? c.a : c.b
          if (k2 < 0 || comodos[k2].externo) continue
          const off = lado * (t / 2 + 0.006)
          if (c.eixo === 'z') obra.caixa(s0 + dx, 0, c.linha + off - 0.006 + dz, s1 + dx, 0.07, c.linha + off + 0.006 + dz, todas('rodape'))
          else obra.caixa(c.linha + off - 0.006 + dx, 0, s0 + dz, c.linha + off + 0.006 + dx, 0.07, s1 + dz, todas('rodape'))
        }
        continue
      }
      const base = vao.base ?? (vao.tipo === 'janela' ? 1 : 0)
      const topo = vao.topo ?? (vao.tipo === 'porta' ? 2.1 : 2.3)
      if (base > 0) peca(0, base, faces, base > 0.3, false)
      peca(topo, H, faces, false, false)
      montarVao(obra, c, vao, s0, s1, base, topo, t, dx, dz)
    }
  }

  colocarMoveis(
    grupo,
    def.moveis.filter((m) => obra.dentro(m.x + dx, m.z + dz)),
    dx,
    dz,
  )

  return (x: number, z: number) => {
    const i = Math.floor((x - dx - ox) / CEL)
    const j = Math.floor((z - dz - oz) / CEL)
    return i >= 0 && j >= 0 && i < nx && j < nz && id[j * nx + i] >= 0
  }
}

/** Os móveis do catálogo de peças (src/data/pecas.ts), nas posições da planta. */
export function colocarMoveis(grupo: THREE.Group, moveis: Movel[], dx = 0, dz = 0) {
  for (const m of moveis) {
    const peca = buscarPeca(m.slug)
    if (!peca) continue
    const med = { l: m.l ?? peca.medidas.l, p: m.p ?? peca.medidas.p, a: m.a ?? peca.medidas.a }
    const obj = criarPeca(m.slug, med, m.cores)
    obj.position.set(m.x + dx, m.elev ?? 0, m.z + dz)
    obj.rotation.y = (-(m.giro ?? 0) * Math.PI) / 180
    // Para trocar as cores na VR (a peça é remontada com as partes escolhidas).
    obj.userData.movel = { slug: m.slug, med, cores: { ...(m.cores ?? {}) } }
    obj.updateMatrixWorld(true)
    obj.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true
        o.receiveShadow = true
      }
    })
    grupo.add(obj)
    // Móvel no chão: não barra o passo; some quando a pessoa está sobre ele.
    if (!peca.rasteira && m.slug !== 'tapete' && !peca.naParede && (m.elev ?? 0) < 1.2 && !SEMPRE_VISIVEIS.has(m.slug)) marcarPisavel(obj)
  }
}

/** Peças altas e vazadas (dá para ficar embaixo): nunca somem. */
const SEMPRE_VISIVEIS = new Set(['guarda-sol', 'arvore', 'poste', 'pendente', 'luminaria-piso'])

/**
 * Marca um objeto no chão como "pisável": a caixa dele em planta (coordenadas da cena) fica em
 * `userData.pisavel` e vai junto nas cópias (`clone()` copia o userData).
 */
export function marcarPisavel(obj: THREE.Object3D) {
  obj.updateMatrixWorld(true)
  const b = new THREE.Box3().setFromObject(obj)
  if (b.isEmpty() || b.max.y < 0.12) return
  obj.userData.pisavel = [b.min.x, b.min.z, b.max.x, b.max.z] satisfies Rect
}

export type Pisavel = { o: THREE.Object3D; r: Rect }

/** Os objetos pisáveis de uma cena (ou de uma cópia dela). */
export function pisaveis(raiz: THREE.Object3D): Pisavel[] {
  const lista: Pisavel[] = []
  raiz.traverse((o) => {
    const r = o.userData.pisavel as Rect | undefined
    if (r) lista.push({ o, r })
  })
  return lista
}

/** Folga em volta do móvel: some um pouco antes de a câmera encostar nele (sem ver o "miolo"). */
const FOLGA_PISADO = 0.18

/**
 * Some com os móveis em que a pessoa está "dentro" (x, z em coordenadas da cena) e devolve os outros.
 * Sem posição (maquete, saída da RA): todos voltam.
 */
export function esconderPisados(lista: Pisavel[], x?: number, z?: number) {
  for (const { o, r } of lista) {
    const dentro = x != null && z != null && x > r[0] - FOLGA_PISADO && x < r[2] + FOLGA_PISADO && z > r[1] - FOLGA_PISADO && z < r[3] + FOLGA_PISADO
    if (o.visible === dentro) o.visible = !dentro
  }
}

/** Preenche um vão: porta (batente + folha aberta), janela ou porta de vidro (caixilhos + vidro). */
function montarVao(
  obra: Obra,
  c: { eixo: 'x' | 'z'; linha: number; a: number; b: number },
  vao: Vao,
  s0: number,
  s1: number,
  base: number,
  topo: number,
  t: number,
  dx: number,
  dz: number,
) {
  // Caixa no sistema da parede: u ao longo dela, w atravessando (espessura).
  const caixa = (u0: number, y0: number, w0: number, u1: number, y1: number, w1: number, r: Revest, barra = false) =>
    c.eixo === 'z'
      ? obra.caixa(u0 + dx, y0, c.linha + w0 + dz, u1 + dx, y1, c.linha + w1 + dz, todas(r), { barra })
      : obra.caixa(c.linha + w0 + dx, y0, u0 + dz, c.linha + w1 + dx, y1, u1 + dz, todas(r), { barra })
  if (vao.tipo === 'porta') {
    // Porta completa (bellverMoveis): abre para o lado de um cômodo (b, ou a se b é o lado de fora).
    const lado: 1 | -1 = c.b >= 0 ? 1 : -1
    const { peca, folha } = porta(s1 - s0, t, topo, c.eixo === 'z' ? lado : ((-lado) as 1 | -1), false)
    if (c.eixo === 'z') peca.position.set(s0 + dx, 0, c.linha + dz)
    else {
      peca.position.set(c.linha + dx, 0, s0 + dz)
      peca.rotation.y = -Math.PI / 2
    }
    // Fora do recorte (ambiente montado sozinho), a porta não entra.
    if (obra.dentro(peca.position.x, peca.position.z)) obra.pecas.push(peca)
    void folha
    return
  }
  // Janela / porta de vidro: moldura, montantes a cada ~1,2 m e o vidro no meio da parede.
  const f = 0.05
  caixa(s0, base, -0.04, s1, base + f, 0.04, 'aluminio')
  caixa(s0, topo - f, -0.04, s1, topo, 0.04, 'aluminio')
  const n = Math.max(1, Math.round((s1 - s0) / 1.2))
  for (let k = 0; k <= n; k++) {
    const u = s0 + ((s1 - s0) * k) / n
    caixa(Math.max(s0, u - f / 2), base, -0.04, Math.min(s1, u + f / 2), topo, 0.04, 'aluminio')
  }
  // Porta de vidro de correr: o painel do meio fica aberto (dá para passar).
  if (vao.tipo === 'vidro' && base === 0 && s1 - s0 > 2) {
    const meio = (s0 + s1) / 2
    caixa(s0, base + f, -0.006, meio - 0.6, topo - f, 0.006, 'vidro', true)
    caixa(meio + 0.6, base + f, -0.006, s1, topo - f, 0.006, 'vidro', true)
    caixa(meio - 0.6, base, -0.03, meio + 0.6, base + 0.01, 0.03, 'aluminio')
    return
  }
  caixa(s0, base + f, -0.006, s1, topo - f, 0.006, 'vidro', true)
}

/** Raio do "corpo" na caminhada: não encosta na parede. */
export const RAIO = 0.16

/**
 * Garante que cada ponto de partida esteja num lugar livre: se caiu sobre um móvel ou a folha de uma
 * porta, vai para o lugar livre mais perto (anéis de 10 cm até 1,5 m). Ninguém começa travado.
 */
export function pontosLivres(pontos: Ponto[], pode: (x: number, z: number) => boolean) {
  return pontos.map((p) => {
    if (pode(p.x, p.z)) return p
    for (let r = 0.1; r <= 1.5; r += 0.1)
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2
        const x = p.x + Math.cos(a) * r
        const z = p.z + Math.sin(a) * r
        if (pode(x, z)) return { ...p, x, z }
      }
    return p
  })
}

export function teste(dentro: (x: number, z: number) => boolean, obstaculos: Rect[], poligonos: [number, number][][] = []) {
  return (x: number, z: number) => {
    if (!dentro(x, z)) return false
    for (const [x0, z0, x1, z1] of obstaculos) if (x > x0 - RAIO && x < x1 + RAIO && z > z0 - RAIO && z < z1 + RAIO) return false
    for (const p of poligonos) if (dentroPoligono(p, x, z)) return false
    return true
  }
}

/** Ponto dentro do polígono (par-ímpar). */
function dentroPoligono(p: [number, number][], x: number, z: number) {
  let dentro = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i]
    const [xj, zj] = p[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) dentro = !dentro
  }
  return dentro
}

// --- Área de lazer ---------------------------------------------------------------------------
