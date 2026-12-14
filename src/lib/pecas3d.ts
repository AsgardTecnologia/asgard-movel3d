import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buscarPeca, coresPadrao, type Medidas, type Peca } from '../data/pecas'
import type { OpcaoCor } from './ambiente'
import { desenhoReboco, mapasDeRelevo } from './relevo'
import { asperezaTextura, projetarUV, textura } from './texturas'
import { texturaFolhagem, texturaFotoNaCor } from './texturasFoto'

/**
 * Peças de ambientação montadas com formas simples. Unidades em metros, chão em y = 0,
 * centro em x/z = 0 e frente para +Z (como os .glb do catálogo).
 */

type Mat = THREE.Material
type Construtor = (g: THREE.Group, m: Medidas, mat: (parte: string) => Mat, r: () => number) => void

const sorteio = (semente: number) => () => {
  semente = (semente * 16807) % 2147483647
  return (semente - 1) / 2147483646
}

// --- Materiais fixos ---------------------------------------------------------------

/** Materiais lisos reaproveitados entre peças (livros, roupas, sapatos repetem as mesmas cores). */
const padroes = new Map<string, THREE.MeshStandardMaterial>()
const padrao = (cor: string, aspereza = 0.6, metal = 0) => {
  const chave = `${cor}${aspereza}${metal}`
  let m = padroes.get(chave)
  if (!m) padroes.set(chave, (m = new THREE.MeshStandardMaterial({ color: cor, roughness: aspereza, metalness: metal })))
  return m
}

const fixos = {
  vidro: new THREE.MeshPhysicalMaterial({
    color: '#d8eaec',
    roughness: 0.05,
    metalness: 0,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
  // Sem câmera de reflexo (custaria uma renderização a mais): o espelho reflete a luz de ambiente da cena.
  // Prata polida: reflete o ambiente fotografado (HDR) da cena.
  espelho: Object.assign(new THREE.MeshStandardMaterial({ color: '#eef1f2', roughness: 0.02, metalness: 1 }), { userData: { reflexo: 4 } }),
  preto: padrao('#161616', 0.45),
  vidroPreto: padrao('#0d0f12', 0.12, 0.3),
  inox: padrao('#c4c8cc', 0.3, 0.85),
  cromado: padrao('#dfe3e6', 0.08, 1),
  branco: padrao('#f4f3ef', 0.3),
  colchao: padrao('#f1eee8', 0.9),
  luz: new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffd58a', emissiveIntensity: 1.6 }),
  brasa: new THREE.MeshStandardMaterial({ color: '#2a1a12', emissive: '#a8381a', emissiveIntensity: 0.5, roughness: 1 }),
  terra: padrao('#3b2b20', 1),
  tronco: padrao('#5b4331', 0.95),
}

/**
 * Material físico de cada acabamento: tecido com brilho aveludado, laca e pedra polida com verniz,
 * madeira, tijolo e pedra com relevo tirado do próprio desenho, metal refletindo o ambiente.
 */
const acabamentoDe = (op: OpcaoCor, forcarTextura?: OpcaoCor['textura']) => {
  const tipo = forcarTextura ?? op.textura
  // Foto do material (madeira, tecido, pedra...) retingida na cor, quando já carregou; senão o desenho.
  const nomeFoto = tipo ? fotoDoTipo[tipo] : undefined
  const comFoto = nomeFoto ? texturaFotoNaCor(nomeFoto, op.hex, tipo === 'tecido' ? 512 : 1024) : null
  const mapa = comFoto ? comFoto.mapa : tipo ? textura(tipo, op.hex) : null
  const m = new THREE.MeshPhysicalMaterial({
    color: tipo ? '#ffffff' : op.hex,
    map: mapa,
    // Metal escovado: reflete o ambiente sem virar espelho (espelho puro sai escuro de alguns ângulos).
    roughness: op.metal ? 0.34 : ((tipo && asperezaTextura[tipo]) ?? 0.5),
    metalness: op.metal ? 0.8 : 0,
  })
  if (comFoto) {
    const { foto: f } = comFoto
    m.normalMap = f.normal
    m.normalScale.setScalar(f.config.relevo)
    m.roughnessMap = f.aspereza
    m.roughness = f.config.aspereza
  }
  if (tipo === 'tecido') {
    m.sheen = 1
    m.sheenRoughness = 0.6
    m.sheenColor = new THREE.Color(op.hex).lerp(new THREE.Color('#ffffff'), 0.35)
    m.roughness = comFoto ? 1 : 0.95
    m.specularIntensity = 0.3
  } else if (tipo === 'granito' || tipo === 'marmore') {
    m.clearcoat = 0.9
    m.clearcoatRoughness = 0.08
  } else if (tipo === 'madeira' || tipo === 'ripado' || tipo === 'tijolo' || tipo === 'pedra' || tipo === 'cimento') {
    if (!comFoto && tipo !== 'cimento') {
      m.bumpMap = mapa
      m.bumpScale = tipo === 'madeira' ? 0.6 : 2
    }
    // Madeira envernizada (verniz acetinado por cima do poro); alvenaria fosca.
    m.clearcoat = tipo === 'madeira' ? 0.35 : 0
    m.clearcoatRoughness = 0.38
    if (!comFoto) m.roughness = tipo === 'madeira' ? 0.55 : 0.9
  } else if (!tipo && !op.metal) {
    // Marcenaria lisa: laca acetinada, com o granulado fino da pintura.
    m.clearcoat = 0.4
    m.clearcoatRoughness = 0.3
    m.roughness = 0.45
    m.normalMap = granuladoLaca()
    m.normalScale.setScalar(0.15)
  } else if (op.metal) {
    // Metal escovado: riscos finos num sentido.
    // A rugosidade final é este valor vezes o mapa (média ~0,48).
    m.roughnessMap = escovado()
    m.roughness = 0.72
  }
  return m
}

/** Casca fotografada no tronco e nos galhos (o cilindro marrom liso entregava a árvore de mentira). */
let casca: THREE.MeshStandardMaterial | null = null
function cascaMat(): THREE.Material {
  const t = texturaFotoNaCor('casca', '#6b5b4c', 512)
  if (!t) return fixos.tronco
  if (casca?.map?.source !== t.mapa.source) {
    // UV do cilindro: a volta inteira em u e a altura em v. Repete mais na altura (casca alongada).
    const rep = (x: THREE.Texture) => {
      const c = x.clone()
      c.repeat.set(1, 3.5)
      c.needsUpdate = true
      return c
    }
    casca = new THREE.MeshStandardMaterial({ map: rep(t.mapa), normalMap: rep(t.foto.normal), roughnessMap: rep(t.foto.aspereza), roughness: 1 })
    casca.normalScale.setScalar(t.foto.config.relevo)
  }
  return casca
}

/** Foto usada por cada tipo de acabamento das peças (em `public/texturas`). */
const fotoDoTipo: Partial<Record<NonNullable<OpcaoCor['textura']>, string>> = {
  madeira: 'movel-madeira',
  tecido: 'movel-tecido',
  marmore: 'movel-marmore',
  cimento: 'movel-cimento',
  tijolo: 'movel-tijolo',
  pedra: 'movel-pedra',
}

let laca: THREE.Texture | null = null
/** Granulado bem fino de pintura (a laca lisa não parece plástico de brinquedo). */
function granuladoLaca() {
  if (!laca) {
    laca = mapasDeRelevo(desenhoReboco(), { forca: 0.25, aspereza: 0.4, suavizar: 0.8 }).normal
    laca.repeat.setScalar(1 / 0.4)
  }
  return laca
}

let riscos: THREE.CanvasTexture | null = null
/** Rugosidade de metal escovado: riscos horizontais claros e escuros. */
function escovado() {
  if (riscos) return riscos
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#7a7a7a'
  g.fillRect(0, 0, 256, 256)
  const r = sorteio(31)
  for (let k = 0; k < 900; k++) {
    const v = Math.round(90 + r() * 90)
    g.fillStyle = `rgba(${v},${v},${v},0.35)`
    g.fillRect(r() * 256 - 60, r() * 256, 40 + r() * 160, 0.6 + r())
  }
  riscos = new THREE.CanvasTexture(c)
  riscos.wrapS = riscos.wrapT = THREE.RepeatWrapping
  riscos.repeat.setScalar(1 / 0.3)
  return riscos
}

/** Tom mais claro (t > 0) ou mais escuro (t < 0) de um material. */
const variante = (m: Mat, t: number) => {
  const c = (m as THREE.MeshStandardMaterial).clone()
  if (t > 0) c.color.lerp(new THREE.Color('#ffffff'), t)
  else c.color.multiplyScalar(1 + t)
  return c
}

// --- Formas ------------------------------------------------------------------

const malha = (g: THREE.Object3D, geo: THREE.BufferGeometry, mat: Mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(projetarUV(geo), mat)
  m.position.set(x, y, z)
  m.castShadow = !(mat as THREE.MeshPhysicalMaterial).transparent
  m.receiveShadow = true
  g.add(m)
  return m
}

/** Caixa com a base em `y`, levemente arredondada. */
const caixa = (g: THREE.Object3D, l: number, a: number, p: number, mat: Mat, x = 0, y = 0, z = 0, raio = 0.004) => {
  const r = Math.min(raio, Math.min(l, a, p) / 2 - 0.0005)
  const geo = r > 0.0008 ? new RoundedBoxGeometry(l, a, p, 2, r) : new THREE.BoxGeometry(l, a, p)
  return malha(g, geo, mat, x, y + a / 2, z)
}

const cilindro = (g: THREE.Object3D, rTopo: number, rBase: number, a: number, mat: Mat, x = 0, y = 0, z = 0, lados = 28) =>
  malha(g, new THREE.CylinderGeometry(rTopo, rBase, a, lados), mat, x, y + a / 2, z)

/** Cilindro deitado (eixo em x ou z) com o centro em (x, y, z): barras, braços, botões. */
function deitado(g: THREE.Object3D, rTopo: number, rBase: number, comp: number, mat: Mat, x: number, y: number, z: number, lados = 28, eixo: 'x' | 'z' = 'x') {
  const m = malha(g, new THREE.CylinderGeometry(rTopo, rBase, comp, lados), mat, x, y, z)
  if (eixo === 'x') m.rotation.x = Math.PI / 2
  else m.rotation.z = Math.PI / 2
  return m
}

const esfera = (g: THREE.Object3D, raio: number, mat: Mat, x = 0, y = 0, z = 0) =>
  malha(g, new THREE.IcosahedronGeometry(raio, 1), mat, x, y, z)

/** Frentes de porta lado a lado em `[x0, x1]`, com puxador. */
function frentes(
  g: THREE.Group,
  x0: number,
  x1: number,
  y0: number,
  a: number,
  z: number,
  mat: Mat,
  n = Math.max(1, Math.round((x1 - x0) / 0.45)),
  puxador: 'cima' | 'baixo' | 'lado' | 'cava' = 'cima',
) {
  const folga = 0.003
  const l = (x1 - x0) / n
  for (let i = 0; i < n; i++) {
    const cx = x0 + l * (i + 0.5)
    caixa(g, l - folga, a - folga, 0.018, mat, cx, y0 + folga / 2, z + 0.009, 0.002)
    if (puxador === 'cava') continue
    const lado = i % 2 ? -1 : 1
    if (puxador === 'lado') caixa(g, 0.012, Math.min(0.3, a * 0.4), 0.02, fixos.inox, cx - lado * (l / 2 - 0.04), y0 + a / 2 - 0.1, z + 0.025, 0.004)
    else caixa(g, Math.min(0.14, l * 0.5), 0.012, 0.02, fixos.inox, cx, puxador === 'cima' ? y0 + a - 0.05 : y0 + 0.04, z + 0.025, 0.004)
  }
}

/** Gavetas empilhadas em `[y0, y0 + a]`. */
function gavetas(g: THREE.Group, l: number, y0: number, a: number, z: number, mat: Mat, n: number, x = 0) {
  const h = a / n
  for (let i = 0; i < n; i++) {
    caixa(g, l - 0.004, h - 0.004, 0.018, mat, x, y0 + h * i + 0.002, z + 0.009, 0.002)
    caixa(g, Math.min(0.16, l * 0.4), 0.012, 0.02, fixos.inox, x, y0 + h * i + h - 0.05, z + 0.025, 0.004)
  }
}

/** Balcão: rodapé recuado, corpo e tampo. Devolve a altura do tampo. */
function balcao(g: THREE.Group, l: number, p: number, a: number, mat: (p: string) => Mat) {
  const rodape = 0.1
  const tampo = 0.03
  caixa(g, l - 0.04, rodape, p - 0.1, fixos.preto, 0, 0, -0.04, 0)
  caixa(g, l, a - rodape - tampo, p - 0.04, mat('corpo'), 0, rodape, -0.02, 0.002)
  caixa(g, l + 0.004, tampo, p, mat('tampo'), 0, a - tampo, 0, 0.003)
  return { rodape, frente: p / 2 - 0.04, altura: a - rodape - tampo }
}

function torneira(g: THREE.Group, x: number, y: number, z: number, alta = 0.28) {
  cilindro(g, 0.014, 0.018, alta, fixos.cromado, x, y, z)
  const bico = malha(g, new THREE.CylinderGeometry(0.011, 0.011, 0.18, 16), fixos.cromado, x, y + alta - 0.01, z + 0.09)
  bico.rotation.x = Math.PI / 2
}

function cuba(g: THREE.Group, x: number, y: number, z: number, l: number, p: number) {
  caixa(g, l + 0.02, 0.004, p + 0.02, fixos.inox, x, y, z, 0.001)
  caixa(g, l, 0.002, p, padrao('#8e9296', 0.35, 0.8), x, y + 0.004, z, 0.001)
}

/**
 * Face refletora de um espelho, virada para +Z: a cena troca por um reflexo de verdade (ver `reflexos` em
 * cena3d). Fica fora da fusão de malhas para continuar uma peça plana separada.
 */
function superficieEspelho(g: THREE.Object3D, geo: THREE.BufferGeometry, x: number, y: number, z: number) {
  const m = new THREE.Mesh(geo, fixos.espelho)
  m.position.set(x, y, z)
  m.userData.espelho = true
  g.add(m)
  return m
}

// --- Peças -------------------------------------------------------------------

const construtores: Record<string, Construtor> = {
  bancada(g, { l, p, a }, mat) {
    const b = balcao(g, l, p, a, mat)
    frentes(g, -l / 2, l / 2, b.rodape, b.altura, b.frente, mat('corpo'))
  },

  'bancada-pia'(g, { l, p, a }, mat) {
    const b = balcao(g, l, p, a, mat)
    frentes(g, -l / 2, l / 2, b.rodape, b.altura, b.frente, mat('corpo'))
    const x = l > 1.2 ? -l / 4 + 0.1 : 0
    cuba(g, x, a, 0.02, Math.min(0.6, l - 0.2), 0.4)
    torneira(g, x, a, -p / 2 + 0.07)
  },

  'bancada-cooktop'(g, { l, p, a }, mat) {
    const b = balcao(g, l, p, a, mat)
    const forno = 0.6
    caixa(g, forno, 0.56, 0.02, fixos.vidroPreto, 0, b.rodape + b.altura - 0.62, b.frente + 0.01, 0.004)
    caixa(g, 0.5, 0.015, 0.03, fixos.inox, 0, b.rodape + b.altura - 0.1, b.frente + 0.035, 0.005)
    caixa(g, forno, 0.09, 0.02, mat('corpo'), 0, b.rodape + b.altura - 0.09, b.frente + 0.01, 0.002)
    if (l > forno + 0.1) {
      frentes(g, -l / 2, -forno / 2, b.rodape, b.altura, b.frente, mat('corpo'), 1)
      frentes(g, forno / 2, l / 2, b.rodape, b.altura, b.frente, mat('corpo'), 1)
    }
    caixa(g, 0.6, 0.006, 0.5, fixos.vidroPreto, 0, a, 0, 0.002)
    const queimadores = [
      [-0.15, -0.12, 0.08],
      [0.15, -0.12, 0.06],
      [-0.15, 0.12, 0.06],
      [0.15, 0.12, 0.08],
    ]
    for (const [x, z, r] of queimadores) {
      const anel = malha(g, new THREE.TorusGeometry(r, 0.004, 6, 32), padrao('#6b6e72', 0.4, 0.6), x, a + 0.007, z)
      anel.rotation.x = Math.PI / 2
    }
  },

  'armario-aereo'(g, { l, p, a }, mat) {
    caixa(g, l, a, p - 0.02, mat('corpo'), 0, 0, -0.01, 0.002)
    frentes(g, -l / 2, l / 2, 0, a, p / 2 - 0.02, mat('corpo'), undefined, 'baixo')
  },

  'armario-alto'(g, { l, p, a }, mat) {
    caixa(g, l, a, p - 0.02, mat('corpo'), 0, 0, -0.01, 0.002)
    const n = Math.max(1, Math.round(l / 0.5))
    frentes(g, -l / 2, l / 2, 0.08, 0.85, p / 2 - 0.02, mat('corpo'), n, 'cima')
    frentes(g, -l / 2, l / 2, 0.93, a - 0.93, p / 2 - 0.02, mat('corpo'), n, 'baixo')
  },

  geladeira(g, { l, p, a }, mat) {
    const m = mat('metal')
    caixa(g, l, a, p - 0.04, m, 0, 0, -0.02, 0.02)
    const frente = p / 2 - 0.04
    const freezer = a * 0.3
    caixa(g, l - 0.006, a - freezer - 0.01, 0.04, m, 0, 0.01, frente + 0.02, 0.012)
    caixa(g, l - 0.006, freezer - 0.012, 0.04, m, 0, a - freezer + 0.004, frente + 0.02, 0.012)
    caixa(g, 0.02, 0.42, 0.03, fixos.preto, l / 2 - 0.06, a - freezer - 0.5, frente + 0.055, 0.008)
    caixa(g, 0.02, freezer * 0.6, 0.03, fixos.preto, l / 2 - 0.06, a - freezer * 0.8, frente + 0.055, 0.008)
  },

  coifa(g, { l, p, a }, mat) {
    const m = mat('metal')
    caixa(g, l, 0.06, p, m, 0, 0, 0, 0.004)
    caixa(g, l * 0.62, 0.18, p * 0.65, m, 0, 0.06, -p * 0.17, 0.01)
    caixa(g, 0.28, a - 0.24, 0.25, m, 0, 0.24, -p / 2 + 0.125, 0.004)
    caixa(g, l - 0.06, 0.004, p - 0.06, fixos.luz, 0, -0.002, 0, 0)
  },

  ilha(g, { l, p, a }, mat) {
    const balanco = Math.min(0.3, p * 0.3)
    caixa(g, l - 0.06, 0.1, p - balanco - 0.08, fixos.preto, 0, 0, -balanco / 2, 0)
    caixa(g, l, a - 0.14, p - balanco, mat('corpo'), 0, 0.1, -balanco / 2, 0.002)
    frentes(g, -l / 2, l / 2, 0.1, a - 0.14, -(p / 2) - 0.018 + 0.0001, mat('corpo'), undefined, 'cava')
    caixa(g, l, 0.04, p, mat('tampo'), 0, a - 0.04, 0, 0.004)
  },

  banqueta(g, { l, a }, mat) {
    const r = l / 2
    malha(g, new THREE.CylinderGeometry(r, r * 0.95, 0.05, 32), mat('assento'), 0, a - 0.025, 0)
    for (let i = 0; i < 4; i++) {
      const ang = Math.PI / 4 + (i * Math.PI) / 2
      const perna = cilindro(g, 0.012, 0.012, a - 0.05, mat('metal'), Math.cos(ang) * r * 0.62, 0, Math.sin(ang) * r * 0.62, 10)
      perna.rotation.z = Math.cos(ang) * -0.06
      perna.rotation.x = Math.sin(ang) * 0.06
    }
    const aro = malha(g, new THREE.TorusGeometry(r * 0.66, 0.008, 6, 32), mat('metal'), 0, 0.28, 0)
    aro.rotation.x = Math.PI / 2
  },

  'vaso-sanitario'(g, { l, p }, mat) {
    const m = mat('louca')
    const perfil = (pts: number[][]) => pts.map(([x, y]) => new THREE.Vector2(x, y))
    const largura = l / 0.38
    // Bacia torneada: pé estreito, bojo abrindo até a borda, achatada nos lados como as de verdade.
    const bacia = malha(
      g,
      new THREE.LatheGeometry(perfil([[0, 0], [0.105, 0], [0.11, 0.02], [0.112, 0.12], [0.135, 0.25], [0.168, 0.34], [0.178, 0.375], [0.172, 0.385], [0, 0.385]]), 48),
      m,
      0,
      0,
      0.07,
    )
    bacia.scale.set(largura * 0.95, 1, 1.32)
    // Assento e tampa fechada, com a borda arredondada.
    const tampa = malha(g, new THREE.CylinderGeometry(0.178, 0.182, 0.028, 48), m, 0, 0.4, 0.075)
    tampa.scale.set(largura * 0.95, 1, 1.3)
    const borda = malha(g, new THREE.TorusGeometry(0.18, 0.012, 10, 48).rotateX(Math.PI / 2), m, 0, 0.4, 0.075)
    borda.scale.set(largura * 0.95, 1, 1.3)
    // Caixa acoplada com tampa e botão duplo.
    caixa(g, l - 0.02, 0.36, 0.16, m, 0, 0.39, -p / 2 + 0.09, 0.04)
    caixa(g, l, 0.025, 0.18, m, 0, 0.75, -p / 2 + 0.09, 0.012)
    cilindro(g, 0.028, 0.028, 0.008, fixos.cromado, 0, 0.775, -p / 2 + 0.09, 32)
    caixa(g, 0.002, 0.004, 0.05, padrao('#9a9ea2', 0.3, 0.8), 0, 0.782, -p / 2 + 0.09, 0)
  },

  gabinete(g, { l, p, a }, mat) {
    const y0 = 0.32
    caixa(g, l, a - y0 - 0.02, p - 0.02, mat('corpo'), 0, y0, -0.01, 0.002)
    gavetas(g, l, y0, a - y0 - 0.02, p / 2 - 0.02, mat('corpo'), 1)
    caixa(g, l, 0.02, p, mat('tampo'), 0, a - 0.02, 0, 0.002)
    const loucaDupla = (mat('louca') as THREE.MeshStandardMaterial).clone()
    loucaDupla.side = THREE.DoubleSide
    const bacia = malha(g, new THREE.SphereGeometry(0.19, 32, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), loucaDupla, 0, a + 0.13, 0.03)
    bacia.scale.y = 0.7
    malha(g, new THREE.TorusGeometry(0.19, 0.008, 8, 40), mat('louca'), 0, a + 0.13, 0.03).rotation.x = Math.PI / 2
    torneira(g, 0, a, -p / 2 + 0.06, 0.32)
  },

  espelho(g, { l, a, p }, mat) {
    caixa(g, l, a, p, mat('moldura'), 0, 0, 0, 0.003)
    caixa(g, l - 0.03, a - 0.03, 0.004, fixos.espelho, 0, 0.015, p / 2, 0)
    superficieEspelho(g, new THREE.PlaneGeometry(l - 0.03, a - 0.03), 0, a / 2, p / 2 + 0.0025)
  },

  'espelho-redondo'(g, { l, p }, mat) {
    const r = l / 2
    malha(g, new THREE.CylinderGeometry(r, r, p, 64), mat('moldura'), 0, r, 0).rotation.x = Math.PI / 2
    malha(g, new THREE.CylinderGeometry(r - 0.015, r - 0.015, 0.004, 64), fixos.espelho, 0, r, p / 2).rotation.x = Math.PI / 2
    superficieEspelho(g, new THREE.CircleGeometry(r - 0.015, 64), 0, r, p / 2 + 0.0025)
  },

  box(g, { l, p, a }, mat) {
    const m = mat('metal')
    caixa(g, l, 0.04, p, fixos.branco, 0, 0, 0, 0.006)
    caixa(g, 0.12, 0.004, 0.02, padrao('#8a8d90', 0.4, 0.7), 0, 0.04, 0.1, 0)
    const h = a - 0.06
    // Vidro na frente e do lado esquerdo; atrás e à direita ficam as paredes.
    caixa(g, l - 0.02, h, 0.008, fixos.vidro, 0, 0.05, p / 2 - 0.01, 0)
    caixa(g, 0.008, h, p - 0.02, fixos.vidro, -l / 2 + 0.01, 0.05, 0, 0)
    caixa(g, l, 0.02, 0.02, m, 0, a - 0.02, p / 2 - 0.01, 0)
    caixa(g, 0.02, 0.02, p, m, -l / 2 + 0.01, a - 0.02, 0, 0)
    caixa(g, 0.02, h, 0.02, m, -l / 2 + 0.01, 0.04, p / 2 - 0.01, 0)
    caixa(g, 0.015, 0.25, 0.025, m, l * 0.1, 0.95, p / 2 + 0.008, 0.005)
    // Chuveiro de teto saindo da parede do fundo.
    caixa(g, 0.02, 0.02, 0.32, m, l / 4, a - 0.12, -p / 2 + 0.16, 0.008)
    malha(g, new THREE.CylinderGeometry(0.11, 0.11, 0.012, 32), m, l / 4, a - 0.13, -p / 2 + 0.32)
    deitado(g, 0.035, 0.035, 0.02, m, l / 4, 1.06, -p / 2 + 0.01, 28, 'x')
  },

  banheira(g, { l, p, a }, mat) {
    const m = mat('louca')
    caixa(g, l, a, p, m, 0, 0, 0, 0.05)
    caixa(g, l - 0.14, 0.006, p - 0.14, variante(m, -0.08), 0, a - 0.003, 0, 0.04)
    caixa(g, l - 0.18, 0.004, p - 0.18, padrao('#bfdde2', 0.05), 0, a - 0.002, 0, 0.04)
    torneira(g, -l / 2 + 0.05, a, 0, 0.16)
  },

  'maquina-lavar'(g, { l, p, a }, mat) {
    const m = mat('metal')
    caixa(g, l, a, p, m, 0, 0, 0, 0.015)
    caixa(g, l - 0.04, 0.09, 0.006, variante(m, -0.15), 0, a - 0.11, p / 2, 0.003)
    deitado(g, 0.025, 0.025, 0.02, fixos.cromado, l / 2 - 0.08, a - 0.055, p / 2 + 0.002, 28, 'x')
    malha(g, new THREE.TorusGeometry(0.17, 0.028, 12, 48), fixos.cromado, 0, a * 0.42, p / 2 + 0.01)
    malha(g, new THREE.CylinderGeometry(0.15, 0.15, 0.01, 48), fixos.vidroPreto, 0, a * 0.42, p / 2 + 0.008).rotation.x = Math.PI / 2
  },

  secadora(g, m, mat, r) {
    construtores['maquina-lavar'](g, m, mat, r)
  },

  tanque(g, { l, p, a }, mat) {
    const m = mat('louca')
    caixa(g, l, 0.3, p, m, 0, a - 0.3, 0, 0.02)
    caixa(g, l - 0.08, 0.004, p - 0.12, variante(m, -0.12), 0, a - 0.002, 0.02, 0.02)
    caixa(g, 0.18, a - 0.3, 0.14, m, 0, 0, -p / 2 + 0.12, 0.02)
    torneira(g, 0, a, -p / 2 + 0.04, 0.22)
  },

  cesto(g, { l, a }, mat) {
    const m = mat('cesto')
    cilindro(g, l / 2, l / 2.4, a, m)
    esfera(g, l / 2.3, fixos.colchao, 0, a - 0.02, 0).scale.y = 0.35
  },

  churrasqueira(g, { l, p, a }, mat) {
    const alv = mat('alvenaria')
    const base = 0.9
    caixa(g, l, base, p, alv, 0, 0, 0, 0.004)
    // Vão da lenha, com algumas toras.
    caixa(g, l - 0.24, 0.42, 0.02, fixos.preto, 0, 0.12, p / 2 - 0.009, 0)
    for (let i = 0; i < 5; i++) {
      const tora = malha(g, new THREE.CylinderGeometry(0.045, 0.045, p - 0.2, 10), fixos.tronco, -0.22 + i * 0.11, 0.17 + (i % 2) * 0.08, 0)
      tora.rotation.x = Math.PI / 2
    }
    caixa(g, l + 0.04, 0.04, p + 0.04, mat('tampo'), 0, base, 0, 0.003)
    const y = base + 0.04
    const coluna = 0.18
    caixa(g, coluna, 0.6, p, alv, -l / 2 + coluna / 2, y, 0, 0.003)
    caixa(g, coluna, 0.6, p, alv, l / 2 - coluna / 2, y, 0, 0.003)
    caixa(g, l - coluna * 2, 0.6, 0.06, alv, 0, y, -p / 2 + 0.03, 0)
    caixa(g, l - coluna * 2, 0.12, p - 0.08, fixos.brasa, 0, y, 0.02, 0)
    for (let i = 0; i < 9; i++) {
      const espeto = malha(g, new THREE.CylinderGeometry(0.004, 0.004, l - coluna * 2, 6), fixos.inox, 0, y + 0.28, -p / 2 + 0.1 + i * ((p - 0.16) / 8))
      espeto.rotation.z = Math.PI / 2
    }
    const topo = y + 0.6
    caixa(g, l + 0.04, 0.3, p + 0.04, alv, 0, topo, 0, 0.004)
    caixa(g, l * 0.7, 0.22, p * 0.75, alv, 0, topo + 0.3, -p * 0.1, 0.004)
    caixa(g, 0.36, Math.max(0.2, a - topo - 0.52), 0.36, alv, 0, topo + 0.52, -p / 2 + 0.22, 0.003)
  },

  piscina(g, { l, p }, mat) {
    const b = 0.3
    const borda = mat('borda')
    caixa(g, l, 0.05, b, borda, 0, 0, -p / 2 + b / 2, 0.006)
    caixa(g, l, 0.05, b, borda, 0, 0, p / 2 - b / 2, 0.006)
    caixa(g, b, 0.05, p - 2 * b, borda, -l / 2 + b / 2, 0, 0, 0.006)
    caixa(g, b, 0.05, p - 2 * b, borda, l / 2 - b / 2, 0, 0, 0.006)
    const agua = mat('agua').userData.hex as string
    const fundo = acabamentoDe({ nome: '', hex: agua }, 'pastilha')
    const pastilha = caixa(g, l - 2 * b, 0.004, p - 2 * b, fundo, 0, 0.004, 0, 0)
    pastilha.castShadow = false
    // Lâmina d'água: ondulação leve que quebra o reflexo do céu e deixa ver a pastilha do fundo.
    const espelho = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(agua).lerp(new THREE.Color('#0d4a5a'), 0.25),
      roughness: 0.02,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      normalMap: ondasAgua(),
      normalScale: new THREE.Vector2(0.6, 0.6),
      clearcoatNormalMap: ondasAgua(),
      clearcoatNormalScale: new THREE.Vector2(0.8, 0.8),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
    espelho.userData.reflexo = 1.6
    malha(g, new THREE.PlaneGeometry(l - 2 * b, p - 2 * b).rotateX(-Math.PI / 2), espelho, 0, 0.03, 0).castShadow = false
    // Escada de inox numa das bordas.
    for (const dx of [-0.25, 0.25]) {
      const tubo = malha(g, new THREE.TorusGeometry(0.16, 0.014, 8, 20, Math.PI), fixos.cromado, l / 2 - b - 0.6 + dx, 0.05, p / 2 - b - 0.02)
      tubo.rotation.y = Math.PI / 2
    }
  },

  espreguicadeira(g, { l, p }, mat) {
    const e = mat('estrutura')
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      caixa(g, 0.05, 0.2, 0.05, e, (x * (l - 0.08)) / 2, 0, (z * (p - 0.1)) / 2, 0.004)
    caixa(g, l, 0.06, p, e, 0, 0.2, 0, 0.006)
    const assento = p * 0.62
    estofado(g, l - 0.04, 0.07, assento, mat('tecido'), 0, 0.26, p / 2 - assento / 2, 0.03, 0.012)
    const encosto = p - assento - 0.02
    const ang = 0.75
    const z0 = p / 2 - assento
    const peca = caixa(g, l - 0.04, 0.07, encosto, mat('tecido'), 0, 0, 0, 0.03)
    peca.rotation.x = ang
    peca.position.set(0, 0.3 + (encosto / 2) * Math.sin(ang), z0 - (encosto / 2) * Math.cos(ang))
  },

  'guarda-sol'(g, { l, a }, mat) {
    cilindro(g, 0.22, 0.25, 0.06, fixos.preto)
    cilindro(g, 0.02, 0.02, a - 0.05, mat('estrutura'), 0, 0.05, 0, 12)
    const lona = malha(g, new THREE.ConeGeometry(l / 2, 0.5, 8, 1, true), mat('tecido'), 0, a - 0.3, 0)
    ;(lona.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide
  },

  deck(g, { l, p, a }, mat) {
    const ripas = acabamentoDe({ nome: '', hex: mat('madeira').userData.hex as string }, 'ripado')
    caixa(g, l, a, p, ripas, 0, 0, 0, 0.003).castShadow = false
  },

  mesa(g, { l, p, a }, mat) {
    caixa(g, l, 0.04, p, mat('tampo'), 0, a - 0.04, 0, 0.006)
    const pe = mat('metal')
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      caixa(g, 0.05, a - 0.04, 0.05, pe, x * (l / 2 - 0.1), 0, z * (p / 2 - 0.1), 0.004)
    caixa(g, l - 0.25, 0.08, p - 0.25, pe, 0, a - 0.12, 0, 0.003)
  },

  cadeira(g, { l, p, a }, mat) {
    const e = mat('estrutura')
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      caixa(g, 0.03, 0.44, 0.03, e, x * (l / 2 - 0.03), 0, z * (p / 2 - 0.04), 0.003)
    caixa(g, l, 0.03, p - 0.04, e, 0, 0.42, 0, 0.004)
    estofado(g, l - 0.04, 0.05, p - 0.1, mat('tecido'), 0, 0.45, 0.02, 0.022, 0.012)
    for (const x of [-1, 1]) caixa(g, 0.03, a - 0.45, 0.03, e, x * (l / 2 - 0.03), 0.45, -p / 2 + 0.04, 0.003)
    caixa(g, l, 0.2, 0.025, e, 0, a - 0.22, -p / 2 + 0.04, 0.006)
  },

  sofa(g, { l, p, a }, mat) {
    const t = mat('tecido')
    const braco = 0.18
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      cilindro(g, 0.02, 0.012, 0.1, mat('pes'), x * (l / 2 - 0.08), 0, z * (p / 2 - 0.08), 14)
    // Base, braços e encosto fixo: estofado firme, quase sem estufar.
    estofado(g, l, 0.2, p, t, 0, 0.1, 0, 0.03, 0.004)
    for (const lado of [-1, 1]) estofado(g, braco, 0.52, p, t, lado * (l / 2 - braco / 2), 0.1, 0, 0.07, 0.012)
    estofado(g, l - braco * 2 + 0.02, a - 0.3, 0.17, t, 0, 0.3, -p / 2 + 0.085, 0.05, 0.008)
    const n = l > 1.9 ? 3 : 2
    const lc = (l - braco * 2) / n
    for (let i = 0; i < n; i++) {
      const x = -l / 2 + braco + lc * (i + 0.5)
      // Assento e almofada do encosto, cheios no meio e afundando nas costuras.
      estofado(g, lc - 0.008, 0.15, p - 0.26, t, x, 0.3, 0.11, 0.055, 0.028)
      const enc = estofado(g, lc - 0.016, 0.44, 0.17, variante(t, 0.04), x, 0.4, -p / 2 + 0.255, 0.075, 0.03)
      enc.rotation.x = -0.13
    }
    // Almofadas soltas nos cantos, em linho e num tom mais escuro do tecido.
    const linho = acabamentoDe({ nome: '', hex: '#e9e2d4', textura: 'tecido' })
    const escura = variante(t, -0.35)
    for (const [lado, mat, giro] of [
      [-1, linho, 0.25],
      [1, escura, -0.2],
      [-0.62, escura, 0.12],
    ] as const) {
      const a2 = almofada(g, 0.42, mat, (lado * (l - braco * 2)) / 2 + -lado * 0.25, 0.49, -p / 2 + 0.4)
      a2.rotation.set(-0.25, giro, lado * 0.05)
    }
  },

  'mesa-centro'(g, { l, p, a }, mat) {
    caixa(g, l, 0.035, p, mat('tampo'), 0, a - 0.035, 0, 0.01)
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      cilindro(g, 0.014, 0.014, a - 0.035, mat('metal'), x * (l / 2 - 0.07), 0, z * (p / 2 - 0.07), 12)
    caixa(g, l - 0.1, 0.02, p - 0.1, mat('tampo'), 0, 0.12, 0, 0.006)
  },

  rack(g, { l, p, a }, mat) {
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      cilindro(g, 0.015, 0.015, 0.1, fixos.preto, x * (l / 2 - 0.06), 0, z * (p / 2 - 0.06), 10)
    caixa(g, l, a - 0.1, p - 0.02, mat('corpo'), 0, 0.1, -0.01, 0.004)
    frentes(g, -l / 2 + 0.01, l / 2 - 0.01, 0.12, a - 0.14, p / 2 - 0.02, mat('corpo'), Math.max(2, Math.round(l / 0.45)), 'cava')
    for (let i = 1; i < Math.max(2, Math.round(l / 0.45)); i++)
      caixa(g, 0.004, a - 0.16, 0.004, fixos.preto, -l / 2 + (l / Math.max(2, Math.round(l / 0.45))) * i, 0.13, p / 2, 0)
  },

  tv(g, { l, p, a }, mat) {
    caixa(g, l, a, p * 0.5, mat('metal'), 0, 0, -p / 4, 0.004)
    caixa(g, l - 0.012, a - 0.012, 0.004, fixos.vidroPreto, 0, 0.006, 0.001, 0)
    caixa(g, l * 0.6, a * 0.55, p * 0.5, fixos.preto, 0, a * 0.2, -p / 2 + 0.01, 0)
  },

  estante(g, { l, p, a }, mat, r) {
    const m = mat('corpo')
    const e = 0.022
    caixa(g, e, a, p, m, -l / 2 + e / 2, 0, 0, 0)
    caixa(g, e, a, p, m, l / 2 - e / 2, 0, 0, 0)
    caixa(g, l, 0.008, p * 0.9, variante(m, -0.15), 0, 0, -p / 2 + p * 0.45, 0)
    caixa(g, l - 2 * e, 0.008, 0.008, m, 0, 0, 0, 0)
    const n = Math.max(2, Math.round(a / 0.36))
    const vao = (a - e) / n
    const cores = ['#b0603a', '#2d3a2e', '#d8c6a9', '#44566b', '#efece6', '#8a9a7b', '#2b2b2d', '#c9a043']
    for (let i = 0; i <= n; i++) {
      const y = i * vao
      caixa(g, l - 2 * e, e, p, m, 0, Math.min(y, a - e), 0, 0)
      if (i === n) break
      // Livros, caixas e vasos nas prateleiras.
      let x = -l / 2 + e + 0.03
      const fim = l / 2 - e - 0.03
      while (x < fim - 0.05) {
        const tipo = r()
        if (tipo < 0.6) {
          const qtd = 3 + Math.floor(r() * 7)
          for (let k = 0; k < qtd && x < fim - 0.03; k++) {
            const lw = 0.02 + r() * 0.025
            const h = Math.min(vao - 0.05, 0.18 + r() * 0.1)
            caixa(g, lw, h, p * 0.7, padrao(cores[Math.floor(r() * cores.length)], 0.8), x + lw / 2, y + e, 0, 0.002)
            x += lw + 0.002
          }
        } else if (tipo < 0.8) {
          const raio = 0.04 + r() * 0.03
          cilindro(g, raio * 0.8, raio, Math.min(vao - 0.06, 0.12 + r() * 0.12), padrao(cores[Math.floor(r() * cores.length)], 0.4), x + raio, y + e, 0, 20)
          x += raio * 2
        }
        x += 0.04 + r() * 0.12
      }
    }
  },

  tapete(g, { l, p }, mat) {
    const t = mat('tecido')
    caixa(g, l, 0.008, p, t, 0, 0, 0, 0).castShadow = false
    const faixa = variante(t, -0.25)
    const f = Math.min(0.08, l * 0.05)
    for (const [w, d, x, z] of [
      [l - 0.16, f, 0, -p / 2 + 0.12],
      [l - 0.16, f, 0, p / 2 - 0.12],
      [f, p - 0.24, -l / 2 + 0.12, 0],
      [f, p - 0.24, l / 2 - 0.12, 0],
    ])
      caixa(g, w, 0.002, d, faixa, x, 0.008, z, 0).castShadow = false
  },

  cortina(g, { l, a }, mat) {
    const geo = new THREE.PlaneGeometry(l, a - 0.05, Math.max(24, Math.round(l * 40)), 1)
    const pos = geo.getAttribute('position')
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) / 0.11) * Math.PI) * 0.03)
    geo.computeVertexNormals()
    const t = (mat('tecido') as THREE.MeshStandardMaterial).clone()
    t.side = THREE.DoubleSide
    malha(g, geo, t, 0, (a - 0.05) / 2, 0)
    malha(g, new THREE.CylinderGeometry(0.012, 0.012, l + 0.16, 12), fixos.preto, 0, a - 0.03, -0.02).rotation.z = Math.PI / 2
  },

  puff(g, { l, a }, mat) {
    cilindro(g, l / 2, l / 2, a - 0.03, mat('tecido'), 0, 0, 0, 36)
    esfera(g, l / 2, mat('tecido'), 0, a - 0.05, 0).scale.set(1, 0.12, 1)
  },

  'cama-casal'(g, { l, p, a }, mat, r) {
    const e = mat('estrutura')
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      caixa(g, 0.06, 0.1, 0.06, e, x * (l / 2 - 0.06), 0, z * (p / 2 - 0.08), 0.005)
    caixa(g, l, 0.25, p - 0.06, e, 0, 0.1, 0.03, 0.01)
    caixa(g, l + 0.08, a, 0.06, e, 0, 0, -p / 2 + 0.03, 0.012)
    // Colchão com tampo levemente abaulado.
    estofado(g, l - 0.04, 0.24, p - 0.12, fixos.colchao, 0, 0.35, 0.04, 0.05, 0.012)
    const roupa = mat('roupa')
    const dupla = (m: Mat) => {
      const c = (m as THREE.MeshStandardMaterial).clone()
      c.side = THREE.DoubleSide
      return c
    }
    // Edredom cobrindo dois terços do colchão, caindo pelos lados e pelos pés, e o lençol dobrado por cima.
    const topo = 0.605
    const frente = p / 2 - 0.02
    const comp = p * 0.66
    malha(g, geoManta(l - 0.02, comp, 0.3, r), dupla(roupa), 0, topo, frente - comp / 2)
    const dobra = 0.26
    malha(g, geoManta(l - 0.01, dobra, 0.12, r, false), dupla(variante(roupa, 0.32)), 0, topo + 0.012, frente - comp + dobra / 2)
    // Travesseiros deitados e encostados na cabeceira, e almofadas na frente deles.
    for (const x of [-1, 1]) {
      const trav = almofada(g, l / 2 - 0.1, fixos.colchao, (x * l) / 4, 0.68, -p / 2 + 0.3, 0.17, 0.46)
      trav.rotation.set(-Math.PI / 2 + 0.42, 0, x * 0.03)
      almofada(g, 0.44, variante(roupa, -0.15), (x * l) / 5, 0.8, -p / 2 + 0.5).rotation.set(-0.45, x * 0.1, x * 0.04)
    }
    almofada(g, 0.36, variante(roupa, 0.25), 0, 0.76, -p / 2 + 0.6, 0.14).rotation.set(-0.4, 0, 0)
  },

  'criado-mudo'(g, { l, p, a }, mat) {
    caixa(g, l, a - 0.12, p - 0.02, mat('corpo'), 0, 0.12, -0.01, 0.004)
    gavetas(g, l - 0.02, 0.14, a - 0.16, p / 2 - 0.02, mat('corpo'), 2)
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      cilindro(g, 0.012, 0.01, 0.12, fixos.preto, x * (l / 2 - 0.04), 0, z * (p / 2 - 0.05), 10)
  },

  'guarda-roupa'(g, { l, p, a }, mat) {
    caixa(g, l, a, p - 0.02, mat('corpo'), 0, 0, -0.01, 0.003)
    frentes(g, -l / 2, l / 2, 0.02, a - 0.04, p / 2 - 0.02, mat('corpo'), Math.max(2, Math.round(l / 0.5)), 'lado')
  },

  closet(g, { l, p, a }, mat, r) {
    const m = mat('corpo')
    const e = 0.022
    caixa(g, e, a, p, m, -l / 2 + e / 2, 0, 0, 0)
    caixa(g, e, a, p, m, l / 2 - e / 2, 0, 0, 0)
    caixa(g, l, a, 0.01, variante(m, -0.1), 0, 0, -p / 2 + 0.005, 0)
    caixa(g, l, e, p, m, 0, a - e, 0, 0)
    // Gavetas embaixo, cabideiro no meio, prateleira com caixas em cima.
    caixa(g, l - 2 * e, 0.45, p - 0.02, m, 0, 0, 0.01, 0)
    gavetas(g, l - 2 * e, 0.02, 0.43, p / 2, m, 2)
    const prat = a - 0.38
    caixa(g, l - 2 * e, e, p, m, 0, prat, 0, 0)
    for (let x = -l / 2 + 0.06; x < l / 2 - 0.2; x += 0.24 + r() * 0.1)
      caixa(g, 0.2, 0.22, p * 0.7, padrao(['#d9d1c3', '#efece6', '#b5895c', '#9a9894'][Math.floor(r() * 4)], 0.8), x + 0.1, prat + e, 0, 0.01)
    const barra = malha(g, new THREE.CylinderGeometry(0.012, 0.012, l - 2 * e, 12), fixos.cromado, 0, prat - 0.06, 0)
    barra.rotation.z = Math.PI / 2
    const roupas = ['#2b2b2d', '#efece6', '#44566b', '#b0603a', '#d8c6a9', '#6f7d5c', '#c9a043', '#9a9894', '#d8b1a4', '#1f2a44']
    for (let x = -l / 2 + e + 0.04; x < l / 2 - e - 0.03; x += 0.035 + r() * 0.03) {
      const comp = 0.55 + r() * 0.5
      const peca = malha(g, geoRoupa(comp, p * 0.72, r), tecidoRoupa(roupas[Math.floor(r() * roupas.length)]), x, prat - 0.075, 0)
      peca.rotation.set((r() - 0.5) * 0.04, (r() - 0.5) * 0.12, (r() - 0.5) * 0.05)
      // Cabide: gancho na barra e ombreiras.
      const gancho = malha(g, new THREE.TorusGeometry(0.014, 0.0022, 6, 14, Math.PI * 1.3), fixos.cromado, x, prat - 0.06, 0.008)
      gancho.rotation.set(0, Math.PI / 2, Math.PI * 0.85)
    }
  },

  sapateira(g, { l, p, a }, mat, r) {
    const m = mat('corpo')
    const e = 0.022
    caixa(g, e, a, p, m, -l / 2 + e / 2, 0, 0, 0)
    caixa(g, e, a, p, m, l / 2 - e / 2, 0, 0, 0)
    caixa(g, l, a, 0.01, variante(m, -0.1), 0, 0, -p / 2 + 0.005, 0)
    const n = Math.max(2, Math.round(a / 0.22))
    const sapatos = ['#2b2b2d', '#6e3520', '#efece6', '#a8622f', '#44566b', '#b5643e']
    for (let i = 0; i <= n; i++) {
      const y = Math.min((a - e) * (i / n), a - e)
      caixa(g, l - 2 * e, e, p, m, 0, y, 0, 0)
      if (i === n) break
      for (let x = -l / 2 + 0.08; x < l / 2 - 0.08; x += 0.2) {
        const c = padrao(sapatos[Math.floor(r() * sapatos.length)], 0.5)
        for (const dx of [-0.035, 0.035]) caixa(g, 0.06, 0.08, 0.24, c, x + dx + 0.04, y + e, 0.02, 0.025)
      }
    }
  },

  'ilha-closet'(g, { l, p, a }, mat) {
    const m = mat('corpo')
    caixa(g, l, a - 0.03, p, m, 0, 0, 0, 0.003)
    for (const lado of [1, -1]) {
      const n = Math.max(2, Math.round(l / 0.5))
      for (let i = 0; i < n; i++) {
        const lw = l / n
        const g2 = new THREE.Group()
        gavetas(g2, lw, 0.02, a - 0.06, 0, m, 3, -l / 2 + lw * (i + 0.5))
        g2.position.z = (lado * p) / 2
        if (lado < 0) g2.rotation.y = Math.PI
        g.add(g2)
      }
    }
    caixa(g, l, 0.012, p, fixos.vidro, 0, a - 0.03, 0, 0)
  },

  'espelho-chao'(g, { l, p, a }, mat) {
    const grupo = new THREE.Group()
    caixa(grupo, l, a, p * 0.5, mat('moldura'), 0, 0, 0, 0.004)
    caixa(grupo, l - 0.04, a - 0.04, 0.004, fixos.espelho, 0, 0.02, p * 0.25, 0)
    superficieEspelho(grupo, new THREE.PlaneGeometry(l - 0.04, a - 0.04), 0, a / 2, p * 0.25 + 0.0025)
    grupo.rotation.x = -0.06
    grupo.position.z = p * 0.2
    g.add(grupo)
  },

  escrivaninha(g, { l, p, a }, mat) {
    caixa(g, l, 0.03, p, mat('corpo'), 0, a - 0.03, 0, 0.004)
    const pe = mat('metal')
    for (const x of [-1, 1]) {
      const px = x * (l / 2 - 0.05)
      caixa(g, 0.03, a - 0.03, 0.03, pe, px, 0, -p / 2 + 0.06, 0.003)
      caixa(g, 0.03, a - 0.03, 0.03, pe, px, 0, p / 2 - 0.06, 0.003)
      caixa(g, 0.03, 0.03, p - 0.12, pe, px, a - 0.06, 0, 0.003)
    }
    caixa(g, l - 0.1, 0.03, 0.03, pe, 0, a - 0.06, -p / 2 + 0.06, 0.003)
  },

  quadro(g, { l, a, p }, mat) {
    caixa(g, l, a, p, mat('moldura'), 0, 0, 0, 0.002)
    const arte = mat('arte') as THREE.MeshStandardMaterial
    const tela = new THREE.MeshStandardMaterial({ map: obraDeArte('#' + arte.color.getHexString()), roughness: 0.85 })
    malha(g, new THREE.PlaneGeometry(l - 0.05, a - 0.05), tela, 0, a / 2, p / 2 + 0.001)
  },

  pendente(g, { l, a }, mat) {
    const r = l / 2
    const cupula = malha(g, new THREE.SphereGeometry(r, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat('metal'), 0, 0, 0)
    cupula.material = (mat('metal') as THREE.MeshStandardMaterial).clone()
    ;(cupula.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide
    // Luminária acesa não faz mancha escura embaixo dela.
    cupula.castShadow = false
    esfera(g, 0.045, fixos.luz, 0, 0.04, 0).castShadow = false
    cilindro(g, 0.003, 0.003, a - r, fixos.preto, 0, r, 0, 6).castShadow = false
    const dentroCupula = new THREE.Mesh(
      new THREE.SphereGeometry(r * 0.97, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#fff4e0', emissive: '#ffd9a0', emissiveIntensity: 0.6, side: THREE.BackSide }),
    )
    g.add(dentroCupula)
  },

  'luminaria-piso'(g, { l, a }, mat) {
    cilindro(g, l / 2 - 0.04, l / 2, 0.025, mat('metal'))
    cilindro(g, 0.01, 0.01, a - 0.3, mat('metal'), 0, 0.025, 0, 10)
    const cup = malha(g, new THREE.CylinderGeometry(l / 2 - 0.08, l / 2, 0.28, 32, 1, true), mat('tecido'), 0, a - 0.14, 0)
    cup.material = (mat('tecido') as THREE.MeshStandardMaterial).clone()
    const cm = cup.material as THREE.MeshStandardMaterial
    cm.side = THREE.DoubleSide
    cm.emissive = new THREE.Color('#ffcf8a')
    cm.emissiveIntensity = 0.25
    esfera(g, 0.04, fixos.luz, 0, a - 0.17, 0).castShadow = false
  },

  planta(g, { l, a }, mat, r) {
    const altVaso = Math.min(0.45, a * 0.33)
    // Vaso fosco (cimento/fibra pintado), sem o brilho de plástico.
    const vaso = (mat('vaso') as THREE.MeshStandardMaterial).clone()
    vaso.roughness = Math.max(vaso.roughness, 0.82)
    vaso.metalness = 0
    if (vaso instanceof THREE.MeshPhysicalMaterial) vaso.clearcoat = 0
    cilindro(g, l * 0.3, l * 0.22, altVaso, vaso, 0, 0, 0, 32)
    malha(g, new THREE.TorusGeometry(l * 0.3, 0.008, 8, 40), vaso, 0, altVaso, 0).rotation.x = Math.PI / 2
    // Terra logo acima da tampa do vaso (antes ficava escondida embaixo dela, e aparecia o vaso no lugar).
    cilindro(g, l * 0.29, l * 0.29, 0.01, fixos.terra, 0, altVaso - 0.004, 0, 32)
    folhas(g, mat('folhas'), r, l / 2, altVaso, a)
  },

  arvore(g, { l, a }, mat, r) {
    const tronco = cilindro(g, 0.07, 0.14, a * 0.55, cascaMat(), 0, 0, 0, 16)
    tronco.rotation.z = 0.04
    for (let i = 0; i < 3; i++) {
      const galho = cilindro(g, 0.025, 0.05, a * 0.22, cascaMat(), 0, a * (0.38 + i * 0.07), 0, 8)
      galho.rotation.set((r() - 0.5) * 1.2, 0, (r() - 0.5) * 1.4)
    }
    copa(g, mat('folhas'), r, l / 2, a * 0.42, a, 11)
  },

  arbusto(g, { l, p, a }, mat, r) {
    const f = mat('folhas')
    const ramos = [ramoMat(f, 0, true), ramoMat(f, 0.15, true), ramoMat(f, -0.2, true)]
    const n = Math.max(1, Math.round(l / 0.5))
    for (let i = 0; i < n; i++) {
      const x = -l / 2 + (l / n) * (i + 0.5)
      for (let k = 0; k < 3; k++) {
        // Tufos de tamanhos diferentes, encavalados: lê como uma massa plantada, não uma fileira de bolas iguais.
        const raio = Math.min(a, p, l / n) * (0.4 + r() * 0.32)
        const cx = x + (r() - 0.5) * (l / n) * 0.7
        const cy = raio * 0.75 + r() * 0.1
        const cz = (r() - 0.5) * p * 0.3
        tufo(g, raio * 0.58, folhagemMat(f, -0.72), cx, cy, cz, r)
        ramagem(g, ramos[k % ramos.length], r, cx, cy, cz, raio, raio * 0.8, raio, 5)
      }
    }
  },

  jardineira(g, m, mat, r) {
    const h = m.a * 0.55
    caixa(g, m.l, h, m.p, mat('alvenaria'), 0, 0, 0, 0.004)
    caixa(g, m.l - 0.06, 0.01, m.p - 0.06, fixos.terra, 0, h, 0, 0)
    const g2 = new THREE.Group()
    construtores.arbusto(g2, { l: m.l - 0.1, p: m.p - 0.08, a: m.a - h }, mat, r)
    g2.position.y = h - 0.05
    g.add(g2)
  },

  livros(g, { l, p, a }, mat, r) {
    const base = mat('capa')
    const tons = [0, -0.35, 0.45, -0.15, 0.25]
    let y = 0
    let i = 0
    while (y < a - 0.015) {
      const h = Math.min(a - y, 0.022 + r() * 0.02)
      const w = l * (0.78 + r() * 0.22)
      const d = p * (0.8 + r() * 0.2)
      const livro = new THREE.Group()
      caixa(livro, w, h, d, variante(base, tons[i % tons.length]), 0, 0, 0, 0.002)
      // Miolo de papel aparecendo na frente.
      caixa(livro, w - 0.01, h - 0.006, 0.004, padrao('#f1ece0', 0.9), -0.003, 0.003, d / 2 - 0.001, 0)
      livro.position.y = y
      livro.rotation.y = (r() - 0.5) * 0.3
      g.add(livro)
      y += h
      i++
    }
  },

  'vasos-decor'(g, { l, p, a }, mat) {
    const m = mat('vaso')
    const perfil = (pts: number[][]) => pts.map(([x, y]) => new THREE.Vector2(x, y))
    // Vaso alto e bojudo, garrafa fina e um baixo, em tons diferentes.
    malha(g, new THREE.LatheGeometry(perfil([[0, 0], [0.05, 0], [0.065, 0.06], [0.07, 0.13], [0.05, 0.2], [0.025, 0.24], [0.028, a * 0.85]]), 32), m, -l / 4, 0, 0)
    malha(g, new THREE.LatheGeometry(perfil([[0, 0], [0.035, 0], [0.04, 0.08], [0.015, 0.16], [0.013, a]]), 24), variante(m, 0.35), l / 6, 0, -p / 6)
    malha(g, new THREE.LatheGeometry(perfil([[0, 0], [0.045, 0], [0.06, 0.05], [0.055, 0.1], [0.04, 0.11]]), 28), variante(m, -0.3), l / 3, 0, p / 5)
    // Galhos secos no vaso alto.
    for (let k = 0; k < 4; k++) {
      const galho = cilindro(g, 0.002, 0.003, a * 0.9, fixos.tronco, -l / 4, a * 0.5, 0, 5)
      galho.rotation.set((k - 1.5) * 0.12, 0, (k % 2 ? 1 : -1) * 0.15)
    }
  },

  'bandeja-decor'(g, { l, p }, mat) {
    const m = mat('metal')
    caixa(g, l, 0.006, p, m, 0, 0, 0, 0.003)
    for (const [w, d, x, z] of [
      [l, 0.006, 0, -p / 2],
      [l, 0.006, 0, p / 2],
      [0.006, p, -l / 2, 0],
      [0.006, p, l / 2, 0],
    ])
      caixa(g, w, 0.02, d, m, x, 0, z, 0)
    // Vela em copo e difusor com varetas.
    cilindro(g, 0.04, 0.036, 0.09, padrao('#2b2b2d', 0.3), -l / 4, 0.006, 0, 24)
    cilindro(g, 0.034, 0.034, 0.06, padrao('#efe8da', 0.8), -l / 4, 0.03, 0, 24)
    esfera(g, 0.006, fixos.luz, -l / 4, 0.1, 0).castShadow = false
    cilindro(g, 0.025, 0.03, 0.09, fixos.vidro, l / 5, 0.006, 0, 20)
    for (let k = 0; k < 5; k++) {
      const v = cilindro(g, 0.0015, 0.0015, 0.2, fixos.tronco, l / 5, 0.07, 0, 4)
      v.rotation.set(Math.sin(k * 1.3) * 0.2, 0, Math.cos(k * 1.7) * 0.2)
    }
  },

  prateleira(g, { l, p, a }, mat, r) {
    const m = mat('corpo')
    caixa(g, l, 0.03, p, m, 0, 0, 0, 0.003)
    // Livros em pé e deitados, e um vasinho com folhagem.
    const cores = ['#b0603a', '#2d3a2e', '#d8c6a9', '#44566b', '#efece6', '#8a9a7b']
    let x = -l / 2 + 0.06
    for (let k = 0; k < 6; k++) {
      const w = 0.022 + r() * 0.012
      caixa(g, w, 0.17 + r() * 0.08, p * 0.75, padrao(cores[k], 0.8), x, 0.03, 0, 0.002)
      x += w + 0.002
    }
    for (let k = 0; k < 3; k++) caixa(g, 0.18, 0.025, p * 0.7, padrao(cores[(k + 2) % 6], 0.8), l / 2 - 0.15, 0.03 + k * 0.025, 0, 0.002)
    if (l > 0.6) {
      cilindro(g, 0.045, 0.035, 0.1, padrao('#efece6', 0.4), 0, 0.03, 0, 24)
      folhas(g, padrao('#4f6b3a', 0.7), r, 0.08, 0.12, Math.max(0.2, a))
    }
  },

  arandela(g, { l, p, a }, mat) {
    const m = mat('metal')
    caixa(g, 0.07, 0.12, 0.012, m, 0, a / 2 - 0.06, -p / 2 + 0.006, 0.003)
    deitado(g, 0.006, 0.006, p * 0.6, m, 0, a / 2, -p / 4, 8, 'x')
    const cm = padrao('#efe8da', 0.9).clone()
    cm.side = THREE.DoubleSide
    cm.emissive = new THREE.Color('#ffcf8a')
    cm.emissiveIntensity = 0.35
    malha(g, new THREE.CylinderGeometry(l / 2 - 0.02, l / 2, a * 0.55, 28, 1, true), cm, 0, a / 2, p / 4)
    esfera(g, 0.025, fixos.luz, 0, a / 2, p / 4).castShadow = false
  },

  almofadas(g, { l }, mat) {
    const t = mat('tecido')
    const n = Math.max(1, Math.round(l / 0.45))
    for (let i = 0; i < n; i++) {
      const x = -l / 2 + (l / n) * (i + 0.5)
      const al = almofada(g, 0.4, variante(t, i % 2 ? -0.2 : 0.15), x, 0.2, 0)
      al.rotation.set(-0.15, (i - (n - 1) / 2) * 0.12, (i % 2 ? 1 : -1) * 0.06)
    }
  },

  fruteira(g, { l, a }, mat, r) {
    const perfil = [[0, 0], [l * 0.2, 0], [l * 0.4, a * 0.4], [l * 0.5, a * 0.75]].map(([x, y]) => new THREE.Vector2(x, y))
    const tm = (mat('tigela') as THREE.MeshStandardMaterial).clone()
    tm.side = THREE.DoubleSide
    malha(g, new THREE.LatheGeometry(perfil, 40), tm)
    const frutas = ['#c8382b', '#e0a32e', '#7fa33a', '#d9552a', '#c8382b', '#e8cf4a']
    for (let k = 0; k < 7; k++) {
      const ang = k * 2.4
      const d = k === 0 ? 0 : l * 0.22
      esfera(g, 0.035 + r() * 0.01, padrao(frutas[k % frutas.length], 0.45), Math.cos(ang) * d, a * 0.55 + (k === 0 ? 0.05 : 0), Math.sin(ang) * d)
    }
  },

  utensilios(g, { l, p, a }, mat) {
    // Tábua encostada na parede, potes de vidro com tampa de madeira, garrafa de azeite e moedor.
    const madeira = mat('tabua')
    caixa(g, l * 0.45, a * 0.95, 0.018, madeira, -l / 4, 0, -p / 2 + 0.03, 0.01).rotation.x = -0.12
    for (const [x, h] of [
      [0.02, 0.2],
      [0.12, 0.15],
    ]) {
      cilindro(g, 0.045, 0.045, h, fixos.vidro, x, 0, 0.02, 24)
      cilindro(g, 0.04, 0.04, h * 0.7, padrao(h > 0.18 ? '#e8dcc0' : '#8a5a33', 0.9), x, 0.005, 0.02, 20)
      cilindro(g, 0.047, 0.047, 0.025, madeira, x, h, 0.02, 24)
    }
    cilindro(g, 0.028, 0.03, 0.2, padrao('#5c6b2a', 0.15, 0.1), l / 2 - 0.06, 0, -0.02, 20)
    cilindro(g, 0.012, 0.012, 0.06, padrao('#5c6b2a', 0.15, 0.1), l / 2 - 0.06, 0.2, -0.02, 12)
    cilindro(g, 0.02, 0.022, 0.16, fixos.preto, l / 2 - 0.12, 0, 0.06, 16)
  },

  toalheiro(g, { l, p, a }, mat) {
    const m = mat('metal')
    for (const x of [-1, 1]) {
      caixa(g, 0.02, 0.05, 0.02, m, x * (l / 2 - 0.01), a - 0.05, -p / 2 + 0.01, 0.004)
      deitado(g, 0.008, 0.008, p * 0.6, m, x * (l / 2 - 0.01), a - 0.025, -p / 4, 10, 'x')
    }
    deitado(g, 0.009, 0.009, l, m, 0, a - 0.025, p / 4 - 0.01, 12, 'z')
    // Toalha dobrada ao meio sobre a barra.
    const t = mat('tecido')
    const toalha = l * 0.75
    caixa(g, toalha, a - 0.04, 0.012, t, 0, 0, p / 4 - 0.022, 0.006)
    caixa(g, toalha, a * 0.75, 0.012, variante(t, -0.08), 0, a * 0.25 - 0.03, p / 4 + 0.004, 0.006)
    caixa(g, toalha * 0.98, 0.025, 0.04, t, 0, a - 0.035, p / 4 - 0.01, 0.012)
  },

  'kit-banho'(g, { l, p }, mat) {
    const m = mat('louca')
    caixa(g, l, 0.012, p, m, 0, 0, 0, 0.005)
    cilindro(g, 0.03, 0.032, 0.14, m, -l / 4, 0.012, 0, 24)
    cilindro(g, 0.006, 0.006, 0.03, fixos.cromado, -l / 4, 0.152, 0, 10)
    caixa(g, 0.02, 0.008, 0.008, fixos.cromado, -l / 4 + 0.012, 0.172, 0, 0.002)
    cilindro(g, 0.028, 0.03, 0.09, variante(m, -0.2), l / 4, 0.012, 0, 24)
    for (let k = 0; k < 4; k++) cilindro(g, 0.0015, 0.0015, 0.08, fixos.cromado, l / 4 - 0.015 + k * 0.01, 0.1, 0, 4).castShadow = false
  },

  'banco-peseira'(g, { l, p, a }, mat) {
    const e = mat('estrutura')
    for (const [x, z] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      cilindro(g, 0.014, 0.018, a - 0.12, e, x * (l / 2 - 0.05), 0, z * (p / 2 - 0.05), 12)
    caixa(g, l, 0.03, p, e, 0, a - 0.14, 0, 0.004)
    estofado(g, l - 0.01, 0.11, p - 0.01, mat('tecido'), 0, a - 0.11, 0, 0.035, 0.015)
  },

  poste(g, { l, a }, mat) {
    cilindro(g, l / 2, l / 2, 0.04, mat('metal'))
    caixa(g, 0.06, a - 0.12, 0.06, mat('metal'), 0, 0.04, 0, 0.003)
    caixa(g, 0.1, 0.1, 0.1, fixos.luz, 0, a - 0.12, 0, 0.004).castShadow = false
    caixa(g, 0.14, 0.02, 0.14, mat('metal'), 0, a - 0.02, 0, 0.003)
  },
}

/**
 * Roupa pendurada vista de lado: ombros caídos, gola, barra um pouco aberta e bordas macias (extrusão
 * com chanfro). O contorno fica no plano y-z, com o topo (cabide) em y = 0.
 */
function geoRoupa(comp: number, largura: number, r: () => number) {
  const h = largura / 2
  const ombro = 0.06 + r() * 0.03
  const abre = (r() - 0.2) * 0.04
  const s = new THREE.Shape()
  s.moveTo(-0.035, 0)
  s.quadraticCurveTo(-h * 0.6, -0.01, -h, -ombro)
  s.lineTo(-h - abre * 0.4, -comp * 0.5)
  s.lineTo(-h - abre, -comp)
  s.quadraticCurveTo(0, -comp - 0.012, h + abre, -comp)
  s.lineTo(h + abre * 0.4, -comp * 0.5)
  s.lineTo(h, -ombro)
  s.quadraticCurveTo(h * 0.6, -0.01, 0.035, 0)
  s.quadraticCurveTo(0, -0.025, -0.035, 0)
  const esp = 0.006 + r() * 0.006
  const geo = new THREE.ExtrudeGeometry(s, { depth: esp, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 2, curveSegments: 6 })
  geo.translate(0, 0, -esp / 2)
  geo.rotateY(Math.PI / 2)
  geo.deleteAttribute('uv')
  return geo
}

/** Tecido das roupas (foto quando já carregou), guardado junto dos materiais fixos para não ser liberado. */
function tecidoRoupa(cor: string) {
  const foto = texturaFotoNaCor('movel-tecido', cor, 512)
  const chave = `roupa${cor}${foto ? 'f' : ''}`
  let m = padroes.get(chave)
  if (!m) {
    const t = acabamentoDe({ nome: '', hex: cor, textura: 'tecido' })
    // Tecido de roupa: trama bem mais fina que a de estofado.
    if (t.map && foto) {
      t.map = t.map.clone()
      t.map.repeat.multiplyScalar(2.2)
      t.map.needsUpdate = true
    }
    padroes.set(chave, (m = t))
  }
  return m
}

/** Folhagem num tom próximo da cor escolhida, com um leve brilho de folha. */
function folhagemMat(base: Mat, t: number) {
  const m = variante(base, t) as THREE.MeshStandardMaterial
  // Miolo da copa: fosco (sem brilho de plástico), a sombra entre as folhas.
  m.roughness = 1
  // Quase sem reflexo do céu: o miolo aparecendo entre as folhas não pode brilhar como bola de plástico.
  m.envMapIntensity = 0.12
  m.side = THREE.DoubleSide
  return m
}

/** Tufo de folhas: esfera irregular e macia (sem facetas). */
function tufo(g: THREE.Group, raio: number, mat: Mat, x: number, y: number, z: number, r: () => number) {
  let geo: THREE.BufferGeometry = new THREE.IcosahedronGeometry(raio, 3)
  geo.deleteAttribute('uv')
  geo = mergeVertices(geo)
  const pos = geo.getAttribute('position')
  const [f1, f2, f3] = [r() * 6, r() * 6, r() * 6]
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i)
    const n = v.clone().normalize()
    const k = 1 + 0.11 * Math.sin(n.x * 7 + f1) * Math.sin(n.y * 6 + f2) + 0.07 * Math.sin(n.z * 11 + f3)
    v.multiplyScalar(k)
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  geo.computeVertexNormals()
  const m = malha(g, geo, mat, x, y, z)
  m.scale.y = 0.85
  return m
}

/** Copa de árvore: vários tufos em tons próximos. */
function copa(g: THREE.Group, base: Mat, r: () => number, raio: number, y0: number, y1: number, n: number) {
  const meio = (y0 + y1) / 2
  const altura = y1 - y0
  const folhas = [ramoMat(base, -0.05), ramoMat(base, 0.12), ramoMat(base, -0.22)]
  for (let i = 0; i < n; i++) {
    const ang = r() * Math.PI * 2
    const d = r() * raio * 0.55
    const tam = Math.min(raio * (0.38 + r() * 0.28), altura * 0.4)
    const y = Math.min(meio + (r() - 0.5) * altura * 0.5, y1 - tam * 0.7)
    const x = Math.cos(ang) * d
    const z = Math.sin(ang) * d
    // Miolo escuro (sombra dentro da copa) coberto por ramos de folhas recortadas.
    tufo(g, tam * 0.45, folhagemMat(base, -0.6), x, y, z, r)
    ramagem(g, folhas[i % folhas.length], r, x, y, z, tam, tam * 0.85, tam, 3.2)
  }
}

let spriteRamo: THREE.CanvasTexture | null = null
/** Ramo de folhas recortado (fundo transparente), em tons de cinza: a cor vem do material. */
function texturaRamo() {
  if (spriteRamo) return spriteRamo
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const r = sorteio(5)
  for (let k = 0; k < 42; k++) {
    const ang = r() * Math.PI * 2
    const dist = Math.sqrt(r()) * 85
    const comp = 30 + r() * 24
    const larg = comp * 0.4
    const v = Math.round(140 + r() * 115)
    g.save()
    g.translate(128 + Math.cos(ang) * dist, 128 + Math.sin(ang) * dist)
    g.rotate(ang + Math.PI / 2 + (r() - 0.5) * 1.2)
    g.fillStyle = `rgb(${v},${v},${v})`
    g.beginPath()
    g.moveTo(0, 0)
    g.quadraticCurveTo(larg, comp * 0.45, 0, comp)
    g.quadraticCurveTo(-larg, comp * 0.45, 0, 0)
    g.fill()
    g.strokeStyle = 'rgba(0,0,0,0.22)'
    g.lineWidth = 1.2
    g.beginPath()
    g.moveTo(0, 2)
    g.lineTo(0, comp - 4)
    g.stroke()
    g.restore()
  }
  spriteRamo = new THREE.CanvasTexture(c)
  spriteRamo.colorSpace = THREE.SRGBColorSpace
  spriteRamo.anisotropy = 4
  return spriteRamo
}

/**
 * Material dos ramos: folhas recortadas por transparência (sem ordenar), na cor escolhida para as folhas.
 * Folhas fotografadas quando a foto já chegou (`miudo`: folhinhas de buxinho, para arbustos); senão, o desenho.
 */
function ramoMat(base: Mat, t: number, miudo = false) {
  // Variação de tom puxando para o verde-amarelado das pontas novas (clarear para o branco deixava as folhas
  // com cara de empoeiradas).
  const cor = (base as THREE.MeshStandardMaterial).color.clone()
  if (t > 0) cor.lerp(new THREE.Color('#9fb455'), t)
  else cor.multiplyScalar(1 + t)
  const m = new THREE.MeshStandardMaterial({
    color: cor,
    map: texturaFolhagem(miudo ? 'ramo-miudo' : 'ramo') ?? texturaRamo(),
    alphaTest: 0.5,
    // Sombra de dentro da copa/arbusto pintada em cada ramo (ver `ramagem`).
    vertexColors: true,
    // Fosco e com pouco reflexo do céu: o ramo visto de lado (na borda da copa) não fica com contorno branco.
    roughness: 1,
    envMapIntensity: 0.35,
  })
  m.shadowSide = THREE.DoubleSide
  return m
}

/**
 * Ramos espalhados na casca de um elipsoide, virados para fora (com inclinação aleatória). As normais
 * apontam para fora do volume, então a copa inteira recebe luz como uma massa macia, sem parecer escamas.
 */
function ramagem(g: THREE.Group, mat: Mat, r: () => number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, densidade = 1.6) {
  const area = 4 * Math.PI * ((rx + ry + rz) / 3) ** 2
  const tam = Math.max(0.12, Math.min(0.45, ((rx + ry + rz) / 3) * 0.55))
  const n = Math.max(14, Math.min(240, Math.round((area / (tam * tam)) * densidade)))
  const geos: THREE.BufferGeometry[] = []
  const tons: number[] = []
  const fora = new THREE.Vector3()
  const centro = new THREE.Vector3(cx, cy, cz)
  for (let i = 0; i < n; i++) {
    fora.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1)
    if (fora.lengthSq() < 0.01) continue
    fora.normalize()
    const casca = 0.7 + r() * 0.35
    const p = new THREE.PlaneGeometry(tam * (0.75 + r() * 0.5), tam * (0.75 + r() * 0.5))
    // Vira o ramo para fora, com um giro e uma inclinação qualquer.
    const olhar = fora.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.3, r() - 0.5).multiplyScalar(1.1)).normalize()
    p.rotateZ(r() * Math.PI * 2)
    p.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), olhar))
    p.translate(cx + fora.x * rx * casca, cy + fora.y * ry * casca, cz + fora.z * rz * casca)
    geos.push(p)
    // Ramo mais para dentro ou embaixo fica na sombra das outras folhas; cada um com um tom levemente próprio.
    const dentro = THREE.MathUtils.smoothstep(casca, 0.7, 1.05)
    const embaixo = THREE.MathUtils.smoothstep(fora.y, -0.9, 0.7)
    tons.push((0.5 + 0.5 * embaixo) * (0.75 + 0.25 * dentro) * (0.88 + r() * 0.24))
  }
  const geo = mergeGeometries(geos)
  geos.forEach((x) => x.dispose())
  if (!geo) return
  const pos = geo.getAttribute('position')
  const nor = geo.getAttribute('normal')
  const v = new THREE.Vector3()
  const cores = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).sub(centro)
    v.set(v.x / rx, v.y / ry + 0.35, v.z / rz).normalize()
    nor.setXYZ(i, v.x, v.y, v.z)
    // 4 vértices por ramo; a sombra puxa um pouco para o azul-esverdeado, o sol fica mais quente.
    const k = tons[Math.floor(i / 4)] ?? 1
    cores.set([k * (0.92 + 0.08 * k), k, k * (1.04 - 0.08 * k)], i * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cores, 3))
  const m = new THREE.Mesh(geo, mat)
  m.castShadow = true
  m.receiveShadow = true
  g.add(m)
}

let ondas: THREE.Texture | null = null
/** Ondulação da água: relevo suave tirado de manchas desfocadas. */
function ondasAgua() {
  if (ondas) return ondas
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#808080'
  g.fillRect(0, 0, 256, 256)
  const r = sorteio(19)
  for (let k = 0; k < 160; k++) {
    const v = Math.round(60 + r() * 140)
    g.fillStyle = `rgba(${v},${v},${v},0.35)`
    g.beginPath()
    g.ellipse(r() * 256, r() * 256, 6 + r() * 26, 4 + r() * 14, r() * Math.PI, 0, Math.PI * 2)
    g.fill()
  }
  ondas = mapasDeRelevo(c, { forca: 1.4, aspereza: 0.05, suavizar: 6 }).normal
  ondas.repeat.setScalar(1 / 1.6)
  return ondas
}

let desenhoFolha: { mapa: THREE.CanvasTexture; normal: THREE.Texture } | null = null
/**
 * Textura da folha longa (dracena, iúca): nervura central clara, nervuras paralelas finas, base mais pálida
 * e amarelada, ponta mais escura e a borda com um filete claro. Em tons quase neutros: o verde vem do material.
 */
function texturaFolhaLonga() {
  if (desenhoFolha) return desenhoFolha
  const W = 128
  const H = 512
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  // Ao longo da folha (v = 0 na base, embaixo do canvas): base clara amarelada, ponta mais escura.
  const ao = g.createLinearGradient(0, H, 0, 0)
  ao.addColorStop(0, '#e9ecc4')
  ao.addColorStop(0.18, '#cfd8b0')
  ao.addColorStop(0.6, '#b9c4a6')
  ao.addColorStop(1, '#9fab90')
  g.fillStyle = ao
  g.fillRect(0, 0, W, H)
  // Nervuras paralelas.
  const r = sorteio(19)
  for (let k = 0; k < 22; k++) {
    const x = (k / 22) * W + r() * 2
    g.strokeStyle = `rgba(${r() < 0.5 ? '255,255,235' : '40,55,30'},${0.06 + r() * 0.08})`
    g.lineWidth = 1 + r() * 1.5
    g.beginPath()
    g.moveTo(x, H)
    g.lineTo(W / 2 + (x - W / 2) * 0.35, 0)
    g.stroke()
  }
  // Manchas e riscos leves (folha de verdade não é lisa de fábrica).
  for (let k = 0; k < 140; k++) {
    g.fillStyle = `rgba(${r() < 0.6 ? '60,70,40' : '235,235,200'},${0.03 + r() * 0.07})`
    g.beginPath()
    g.ellipse(r() * W, r() * H, 1 + r() * 4, 3 + r() * 16, 0, 0, Math.PI * 2)
    g.fill()
  }
  // Nervura central e o filete claro da borda.
  const meio = g.createLinearGradient(W / 2 - 6, 0, W / 2 + 6, 0)
  meio.addColorStop(0, 'rgba(240,245,210,0)')
  meio.addColorStop(0.5, 'rgba(240,245,210,0.55)')
  meio.addColorStop(1, 'rgba(240,245,210,0)')
  g.fillStyle = meio
  g.fillRect(W / 2 - 6, 0, 12, H)
  g.fillStyle = 'rgba(230,236,190,0.35)'
  g.fillRect(0, 0, 3, H)
  g.fillRect(W - 3, 0, 3, H)
  const mapa = new THREE.CanvasTexture(c)
  mapa.colorSpace = THREE.SRGBColorSpace
  mapa.anisotropy = 8
  const normal = mapasDeRelevo(c, { forca: 0.8, aspereza: 0.5, suavizar: 1 }).normal
  normal.repeat.set(1, 1)
  desenhoFolha = { mapa, normal }
  return desenhoFolha
}

/**
 * Folha longa de verdade: faixa subdividida que afina até a ponta, dobrada em V na nervura, subindo e depois
 * arqueando para fora com o peso (a ponta cai), com uma leve torção. Comprimento no +Y antes de girar.
 * UV: u na largura, v no comprimento (para a textura da folha).
 */
function geometriaFolha(comp: number, larg: number, arco = 0.5, torcao = 0) {
  const SEG = 18
  const geo = new THREE.PlaneGeometry(1, 1, 2, SEG)
  const pos = geo.getAttribute('position')
  const cores = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) * 2 // -1..1
    const t = pos.getY(i) + 0.5 // 0 base .. 1 ponta
    // Largura: estreita na base, cheia no primeiro terço, afinando até a ponta.
    const w = larg * Math.min(1, 0.35 + t * 3) * Math.pow(1 - t, 0.65)
    // Caminho da folha: sobe e arqueia para fora (z), a ponta caindo.
    const ang = arco * t * t * 1.6
    const y = comp * (t - arco * 0.45 * t * t * t)
    const z = comp * arco * 0.55 * t * t
    // Dobra em V na nervura e torção ao longo do comprimento.
    const dobra = Math.abs(u) * w * 0.35
    const giro = torcao * t
    const x = u * w * Math.cos(giro)
    pos.setXYZ(i, x, y - dobra * Math.sin(ang) * 0.3, z - dobra * Math.cos(ang) + u * w * Math.sin(giro))
    // Base da folha na sombra das outras, ponta no sol.
    const k = 0.55 + 0.45 * Math.min(1, t * 1.6)
    cores.set([k, k, k], i * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cores, 3))
  geo.computeVertexNormals()
  return geo
}

const folhasLongas = new Map<string, THREE.MeshStandardMaterial>()
/** Material da folha longa: um pouco acetinado (folha de dracena tem brilho), as duas faces, com nervuras. */
function folhaLongaMat(base: Mat, t: number) {
  const cor = (base as THREE.MeshStandardMaterial).color.clone()
  if (t > 0) cor.lerp(new THREE.Color('#a9bb5c'), t)
  else cor.multiplyScalar(1 + t)
  const chave = cor.getHexString()
  let m = folhasLongas.get(chave)
  if (!m) {
    const tex = texturaFolhaLonga()
    m = new THREE.MeshStandardMaterial({
      color: cor,
      map: tex.mapa,
      normalMap: tex.normal,
      roughness: 0.55,
      envMapIntensity: 0.5,
      vertexColors: true,
      side: THREE.DoubleSide,
    })
    m.normalScale.setScalar(0.5)
    folhasLongas.set(chave, m)
  }
  return m
}

/** Planta de folhas longas saindo do vaso: as de dentro mais em pé, as de fora arqueando e caindo. */
function folhas(g: THREE.Group, base: Mat, r: () => number, raio: number, y0: number, y1: number) {
  const altura = y1 - y0
  const n = Math.round(30 + altura * 22)
  const tons = [-0.3, -0.15, 0, 0.12, 0.25]
  for (let i = 0; i < n; i++) {
    // 0 = miolo (folha nova, curta e em pé) .. 1 = de fora (longa, aberta e caída).
    const fora = Math.sqrt(r())
    const comp = altura * (0.5 + fora * 0.45 + (r() - 0.5) * 0.2)
    const larg = Math.min(raio * 0.22, comp * 0.075) * (0.8 + r() * 0.4)
    const arco = 0.15 + fora * 0.75 + r() * 0.15
    const geo = geometriaFolha(comp, larg, arco, (r() - 0.5) * 1.2)
    const folha = new THREE.Mesh(geo, folhaLongaMat(base, tons[Math.floor(r() * tons.length)] + (1 - fora) * 0.1))
    folha.castShadow = true
    folha.receiveShadow = true
    const ang = r() * Math.PI * 2
    const abertura = 0.05 + fora * 0.55 + r() * 0.12
    folha.position.set(Math.cos(ang) * raio * 0.06, y0 + r() * altura * 0.06, Math.sin(ang) * raio * 0.06)
    // A folha arqueia para +z (local): gira para o +z apontar para fora do centro.
    folha.rotation.set(0, Math.PI / 2 - ang, 0, 'YXZ')
    folha.rotateX(abertura)
    g.add(folha)
  }
}

/**
 * Caixa arredondada subdividida por igual (a RoundedBoxGeometry só tem vértices nas quinas, então não dá
 * para estufar o meio das faces). Sem UV nem normais: quem usa deforma e depois recalcula.
 */
function caixaMacia(l: number, a: number, p: number, raio: number) {
  const r = Math.max(0.002, Math.min(raio, Math.min(l, a, p) / 2 - 0.0005))
  const QUINA = 4
  const segs = (L: number) => QUINA * 2 + Math.min(14, Math.max(1, Math.ceil((L - 2 * r) / 0.07)))
  const [nx, ny, nz] = [segs(l), segs(a), segs(p)]
  let geo: THREE.BufferGeometry = new THREE.BoxGeometry(1, 1, 1, nx, ny, nz)
  geo.deleteAttribute('uv')
  geo.deleteAttribute('normal')
  geo = mergeVertices(geo)
  // Quatro divisões na faixa da quina, o resto igual no meio.
  const eixo = (c: number, n: number, L: number) => {
    const i = Math.round((c + 0.5) * n)
    const meio = L / 2 - r
    if (i <= QUINA) return -L / 2 + (r * i) / QUINA
    if (i >= n - QUINA) return L / 2 - (r * (n - i)) / QUINA
    return -meio + ((2 * meio) * (i - QUINA)) / (n - 2 * QUINA)
  }
  const pos = geo.getAttribute('position')
  const v = new THREE.Vector3()
  const dentro = new THREE.Vector3()
  const meia = new THREE.Vector3(l / 2 - r, a / 2 - r, p / 2 - r)
  for (let i = 0; i < pos.count; i++) {
    v.set(eixo(pos.getX(i), nx, l), eixo(pos.getY(i), ny, a), eixo(pos.getZ(i), nz, p))
    // Arredonda: o ponto vai para a superfície da "caixa inflada" de raio r em volta do miolo.
    dentro.copy(v).clamp(meia.clone().negate(), meia)
    const d = v.clone().sub(dentro)
    if (d.lengthSq() > 1e-12) v.copy(dentro).add(d.setLength(r))
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  return geo
}

/**
 * Estofado com a base em `y`: espuma sob tecido, cantos bem redondos e o tampo e a frente estufados no meio
 * (presos nas costuras). `estufa` em metros.
 */
function estofado(g: THREE.Group, l: number, a: number, p: number, mat: Mat, x = 0, y = 0, z = 0, raio = 0.04, estufa = 0.02) {
  const geo = caixaMacia(l, a, p, raio)
  const pos = geo.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const py = pos.getY(i)
    const pz = pos.getZ(i)
    const u = Math.min(1, Math.abs(px / (l / 2)))
    const v = py / (a / 2)
    const w = pz / (p / 2)
    const k = 1 - u ** 2
    const topo = Math.max(0, v) ** 3 * k * (1 - w * w)
    const frente = Math.max(0, w) ** 3 * k * (1 - v * v)
    pos.setXYZ(i, px, py + estufa * topo, pz + estufa * 0.7 * frente)
  }
  geo.computeVertexNormals()
  return malha(g, geo, mat, x, y + a / 2, z)
}

/** Almofada de verdade: cheia no meio, fina e beliscada nas pontas, com os lados levemente côncavos. */
function almofada(g: THREE.Group, lado: number, mat: Mat, x: number, y: number, z: number, espessura = 0.16, altura = lado) {
  const geo = caixaMacia(lado, altura, espessura, espessura / 2)
  const pos = geo.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const py = pos.getY(i)
    const u = px / (lado / 2)
    const v = py / (altura / 2)
    const cheio = Math.sqrt(Math.max(0, (1 - u ** 4) * (1 - v ** 4)))
    pos.setXYZ(i, px * (1 - 0.07 * v * v), py * (1 - 0.07 * u * u), pos.getZ(i) * (0.18 + 0.82 * cheio))
  }
  geo.computeVertexNormals()
  return malha(g, geo, mat, x, y, z)
}

/**
 * Manta (edredom) caindo pelos lados e pela frente de um colchão `l` × `p`: plano subdividido, dobrado
 * nas bordas com um raio macio, com rugas leves no tampo e ondas na parte que cai. Topo em y = 0.
 */
function geoManta(l: number, p: number, queda: number, r: () => number, frente = true) {
  const W = l + 2 * queda
  const D = p + (frente ? queda : 0)
  const geo = new THREE.PlaneGeometry(W, D, Math.round(W * 40), Math.round(D * 40)).rotateX(-Math.PI / 2)
  if (frente) geo.translate(0, 0, queda / 2)
  const pos = geo.getAttribute('position')
  const R = 0.05
  const [f1, f2, f3] = [r() * 6, r() * 6, r() * 6]
  // Distância percorrida além da borda vira (avanço, queda) ao longo de um quarto de círculo e depois reto.
  const dobra = (s: number) => {
    if (s <= 0) return [s, 0]
    const arco = (R * Math.PI) / 2
    if (s <= arco) return [R * Math.sin(s / R), R * (1 - Math.cos(s / R))]
    return [R, R + s - arco]
  }
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const sx = Math.abs(x) - l / 2
    const sz = z - p / 2
    const [ax, qx] = dobra(sx)
    const [az, qz] = dobra(sz)
    const cai = Math.max(qx, qz)
    const nx = sx > 0 ? Math.sign(x) * (l / 2 + ax) : x
    const nz = sz > 0 ? p / 2 + az : z
    // Rugas no tampo; na parte que cai, ondas que crescem para baixo.
    const ruga = 0.006 * Math.sin(x * 9 + f1) * Math.sin(z * 7 + f2) + 0.003 * Math.sin((x + z) * 23 + f3)
    const onda = Math.min(1, cai / 0.25) * 0.018
    pos.setXYZ(
      i,
      nx + (sx > 0 ? Math.sign(x) * onda * Math.sin(z * 12 + f2) : 0),
      -cai + ruga * Math.max(0, 1 - cai / 0.03),
      nz + (sz > 0 ? onda * Math.sin(x * 11 + f3) : 0),
    )
  }
  geo.computeVertexNormals()
  return geo
}

/**
 * Junta as malhas da peça que usam o mesmo material numa só: um closet com cem roupas vira
 * uns poucos desenhos para a placa de vídeo, em vez de centenas.
 */
function fundir(g: THREE.Group) {
  g.updateMatrixWorld(true)
  const grupos = new Map<string, { mat: Mat; sombra: boolean; geos: THREE.BufferGeometry[] }>()
  const espelhos: THREE.Mesh[] = []
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || Array.isArray(m.material)) return
    if (m.userData.espelho) {
      espelhos.push(m)
      return
    }
    let geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
    // Cor por vértice só fica quando o material usa (a sombra de dentro dos ramos de folhas).
    const manter = ['position', 'normal', 'uv', ...((m.material as THREE.MeshStandardMaterial).vertexColors ? ['color'] : [])]
    for (const nome of Object.keys(geo.attributes)) if (!manter.includes(nome)) geo.deleteAttribute(nome)
    if (!geo.getAttribute('uv')) geo = projetarUV(geo)
    geo.applyMatrix4(m.matrixWorld)
    const chave = `${m.material.uuid}${m.castShadow}`
    if (!grupos.has(chave)) grupos.set(chave, { mat: m.material, sombra: m.castShadow, geos: [] })
    grupos.get(chave)!.geos.push(geo)
    m.geometry.dispose()
  })
  g.clear()
  for (const { mat, sombra, geos } of grupos.values()) {
    const geo = mergeGeometries(geos)
    geos.forEach((x) => x.dispose())
    if (!geo) continue
    const m = new THREE.Mesh(geo, mat)
    m.castShadow = sombra
    m.receiveShadow = true
    g.add(m)
  }
  for (const e of espelhos) {
    e.matrixWorld.decompose(e.position, e.quaternion, e.scale)
    g.add(e)
  }
}

const obras = new Map<string, THREE.CanvasTexture>()
/** Pintura abstrata nos tons da cor escolhida. */
function obraDeArte(cor: string) {
  if (obras.has(cor)) return obras.get(cor)!
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const g = c.getContext('2d')!
  const base = new THREE.Color(cor)
  const tom = (t: number) => '#' + base.clone().lerp(new THREE.Color(t > 0 ? '#ffffff' : '#000000'), Math.abs(t)).getHexString()
  g.fillStyle = '#efe9df'
  g.fillRect(0, 0, 256, 256)
  g.fillStyle = tom(0.55)
  g.fillRect(0, 150, 256, 106)
  g.fillStyle = cor
  g.beginPath()
  g.arc(150, 120, 62, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = tom(-0.35)
  g.beginPath()
  g.moveTo(30, 256)
  g.quadraticCurveTo(70, 90, 120, 256)
  g.fill()
  g.strokeStyle = tom(-0.5)
  g.lineWidth = 3
  g.beginPath()
  g.moveTo(180, 40)
  g.bezierCurveTo(230, 90, 160, 160, 220, 230)
  g.stroke()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  obras.set(cor, t)
  return t
}

// --- Montagem ----------------------------------------------------------------

/** Acabamento de uma parte: a opção da paleta com aquele hex, ou uma cor livre no mesmo tipo de textura. */
function materialDaParte(peca: Peca, parte: string, hex: string | undefined) {
  const pt = peca.partes.find((p) => p.id === parte)
  if (!pt) return padrao(hex ?? '#cccccc')
  const cor = hex ?? pt.cores[0].hex
  const opcao = pt.cores.find((c) => c.hex === cor)
  const mesmaTextura = pt.cores.every((c) => c.textura === pt.cores[0].textura) ? pt.cores[0].textura : undefined
  const m = acabamentoDe(opcao ?? { nome: '', hex: cor, textura: mesmaTextura, metal: pt.cores[0].metal })
  m.userData.hex = cor
  return m
}

/** Monta a peça nas medidas (cm) e cores escolhidas. */
export function criarPeca(slug: string, medidas: Medidas, cores: Record<string, string> = {}) {
  const peca = buscarPeca(slug)
  const g = new THREE.Group()
  if (!peca) return g
  const m = { l: medidas.l / 100, p: medidas.p / 100, a: medidas.a / 100 }
  const materiais = new Map<string, Mat>()
  const mat = (parte: string) => {
    if (!materiais.has(parte)) materiais.set(parte, materialDaParte(peca, parte, cores[parte]))
    return materiais.get(parte)!
  }
  const semente = [...slug].reduce((s, c) => s + c.charCodeAt(0), 0) * 97 + Math.round(medidas.l)
  construtores[slug]?.(g, m, mat, sorteio(semente))
  fundir(g)
  return g
}

/** Libera geometrias e materiais próprios da peça (as texturas ficam no cache). */
export function descartarPeca(obj: THREE.Object3D) {
  const fixosSet = new Set<Mat>([...Object.values(fixos), ...padroes.values(), ...folhasLongas.values(), ...(casca ? [casca] : [])])
  obj.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.geometry.dispose()
    for (const mat of [m.material].flat()) if (!fixosSet.has(mat)) mat.dispose()
  })
}

// --- Miniaturas --------------------------------------------------------------

let estudio: { renderer: THREE.WebGLRenderer; cena: THREE.Scene; camera: THREE.PerspectiveCamera } | null = null
const miniaturas = new Map<string, string>()

/** A miniatura, se já foi gerada (sem gerar agora). */
export const miniaturaGuardada = (slug: string) => miniaturas.get(slug)

/** Foto da peça para o catálogo do editor, renderizada uma vez e guardada. */
export async function miniaturaPeca(slug: string) {
  if (miniaturas.has(slug)) return miniaturas.get(slug)!
  const peca = buscarPeca(slug)
  if (!peca) return ''
  if (!estudio) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setSize(240, 240)
    // Em produção, não espera o log de cada shader (trava a página).
    renderer.debug.checkShaderErrors = !import.meta.env.PROD
    renderer.toneMapping = THREE.NeutralToneMapping
    const cena = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    cena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    cena.environmentIntensity = 0.5
    cena.add(new THREE.HemisphereLight('#ffffff', '#cfc5b6', 1.1))
    const sol = new THREE.DirectionalLight('#fff6ea', 1.6)
    sol.position.set(2, 4, 3)
    cena.add(sol)
    estudio = { renderer, cena, camera: new THREE.PerspectiveCamera(30, 1, 0.01, 100) }
  }
  const { renderer, cena, camera } = estudio
  const obj = criarPeca(slug, peca.medidas, coresPadrao(peca))
  cena.add(obj)
  const box = new THREE.Box3().setFromObject(obj)
  const centro = box.getCenter(new THREE.Vector3())
  const raio = box.getSize(new THREE.Vector3()).length() / 2
  const plano = peca.rasteira
  const dir = plano ? new THREE.Vector3(0.4, 1.4, 1).normalize() : new THREE.Vector3(0.7, 0.45, 1).normalize()
  camera.position.copy(centro).addScaledVector(dir, (raio / Math.sin(THREE.MathUtils.degToRad(15))) * 0.92)
  camera.lookAt(centro)
  // Compila os shaders em paralelo antes de desenhar: sem isso, cada peça nova travaria a página um instante.
  try {
    await renderer.compileAsync(cena, camera)
  } catch {
    // Sem compilação assíncrona: compila ao desenhar.
  }
  renderer.render(cena, camera)
  const url = renderer.domElement.toDataURL('image/png')
  cena.remove(obj)
  descartarPeca(obj)
  miniaturas.set(slug, url)
  return url
}
