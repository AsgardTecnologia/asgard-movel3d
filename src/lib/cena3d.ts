import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { buscarMovel, type Movel } from '../data/moveis'
import { buscarPeca, type Peca } from '../data/pecas'
import { criarPeca, descartarPeca } from './pecas3d'
import { textura } from './texturas'
import { asperezaPiso, desenharPiso, tamanhoPiso } from './texturasPiso'
import { desenharPapel, tamanhoPapel } from './texturasParede'
import { desenhoReboco, mapasDeRelevo, type OpcoesRelevo } from './relevo'
import { aoCarregarFoto, carregandoFotos, foto, fotoNaCor, fotosCarregadas, texturaFotoNaCor, type Foto } from './texturasFoto'
import { placasComGrama, ripadoFoto } from './texturasCompostas'
import { assarSuperficies } from './assarFachada'

/** Relevo e brilho de cada revestimento de parede. */
const relevoPapel: Record<string, OpcoesRelevo> = {
  lisa: { forca: 0.18, aspereza: 0.9, variacao: 0.1, suavizar: 0.6 },
  linho: { forca: 0.5, aspereza: 0.95, variacao: 0.1 },
  listras: { forca: 0.15, aspereza: 0.85, variacao: 0.2 },
  losangos: { forca: 0.25, aspereza: 0.85, variacao: 0.2 },
  tijolinho: { forca: 2.6, aspereza: 0.9, variacao: 0.3, suavizar: 1.5 },
  ripado: { forca: 2, aspereza: 0.6, variacao: 0.5, suavizar: 1 },
  pedra: { forca: 3, aspereza: 0.88, variacao: 0.3, suavizar: 1.5 },
  marmore: { forca: 0.12, aspereza: 0.14, variacao: 0.2 },
  azulejo: { forca: 0.7, aspereza: 0.16, variacao: 1.2, suavizar: 1 },
  cimento: { forca: 0.7, aspereza: 0.82, variacao: 0.3, suavizar: 2 },
}

/** Relevo e brilho de cada piso. */
const relevoPiso: Record<string, OpcoesRelevo> = {
  madeira: { forca: 1.1, aspereza: 0.5, variacao: 0.6, suavizar: 0.8 },
  porcelanato: { forca: 0.6, aspereza: 0.22, variacao: 1.4, suavizar: 1 },
  marmore: { forca: 0.15, aspereza: 0.12, variacao: 0.4 },
  ladrilho: { forca: 1, aspereza: 0.4, variacao: 0.8, suavizar: 1 },
  cimento: { forca: 0.8, aspereza: 0.7, variacao: 0.4, suavizar: 2 },
  carpete: { forca: 1.6, aspereza: 1, variacao: 0, suavizar: 0.4 },
}

import {
  ALTURA_PORTA,
  alturaDaParede,
  coresPorta,
  papelDaParede,
  AREA_USO,
  areasPortas,
  cabeNasParedes,
  caixa,
  dentro,
  dentroDaPegada,
  escalar,
  geometria,
  normalExterna,
  pontoNaParede,
  situacao,
  coresSituacao,
  corDaParede,
  soma,
  sub,
  comprimento,
  type Acabamento,
  type Geometria,
  type Item,
  type Pegada,
  type Planta,
  type Ponto,
  type Situacao,
} from './ambiente'

/** A cena trabalha em metros; a planta, em centímetros. */
const M = 0.01
const ESPESSURA = 12
const RODAPE = 12
/** Na fachada, até onde as peças podem ir além da casa (cm): dentro do gramado, que vai 12 m além. */
const ALCANCE_TERRENO = 900
/** Recuo da calçada em volta da casa, na fachada (cm). */
const CALCADA = 160
const FUNDO = '#e4ddd2'
/** Tom médio do gramado (a foto mantém a variação dos fios em volta dele). */
const COR_GRAMA = '#778e50'
const CEU = '#dfe5e2'

/** '3d': casa de bonecas vista de cima. 'dentro': na altura dos olhos, como quem está no cômodo. */
export type Modo = '3d' | 'planta' | 'dentro'

/** Altura dos olhos na vista de dentro (cm). */
const OLHOS = 160
/** Distância mínima da câmera às paredes ao andar (cm). */
const FOLGA_ANDAR = 25

/** Céu (em cima), horizonte e chão lá fora, visto pelas janelas na vista de dentro. */
function criarCeu() {
  const c = document.createElement('canvas')
  c.width = 16
  c.height = 256
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, 0, 256)
  grad.addColorStop(0, '#8fb3d6')
  grad.addColorStop(0.42, '#d7e3ea')
  grad.addColorStop(0.5, '#eef0ea')
  grad.addColorStop(0.53, '#b9bf9f')
  grad.addColorStop(1, '#7f8d63')
  g.fillStyle = grad
  g.fillRect(0, 0, 16, 256)
  const t = new THREE.CanvasTexture(c)
  t.mapping = THREE.EquirectangularReflectionMapping
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Celular e tablet: sem oclusão de ambiente, para não pesar. */
const leve = () => window.matchMedia('(pointer: coarse)').matches

/** Brilho e verniz de cada piso: porcelanato e mármore polidos refletem o ambiente; madeira tem verniz acetinado. */
const vernizPiso: Record<string, { clearcoat: number; aspereza: number }> = {
  madeira: { clearcoat: 0.3, aspereza: 0.28 },
  porcelanato: { clearcoat: 0.7, aspereza: 0.06 },
  marmore: { clearcoat: 0.85, aspereza: 0.04 },
  ladrilho: { clearcoat: 0.35, aspereza: 0.15 },
  cimento: { clearcoat: 0.18, aspereza: 0.35 },
  carpete: { clearcoat: 0, aspereza: 1 },
}

/** Revestimentos que dispensam rodapé (a peça já vai até o chão). */
const semRodape = new Set(['azulejo', 'marmore', 'pedra', 'tijolinho'])

/** Altura e espessura do rodapé e da moldura de teto (cm). */
const ALTURA_RODAPE = 8
const ESPESSURA_RODAPE = 1.5

const BASE = import.meta.env.BASE_URL
/** Força da luz do HDR (o arquivo vem em valores físicos, bem mais forte que o estúdio gerado). */
const INTENSIDADE_HDR = 0.35

/** Luz de ambiente fotografada (interior com janelas, Poly Haven CC0), para os reflexos de verdade. */
let ambienteHdr: Promise<THREE.DataTexture> | null = null
const carregarAmbiente = () => (ambienteHdr ??= new HDRLoader().setDataType(THREE.HalfFloatType).loadAsync(`${BASE}ambiente/interior.hdr`))

/** Paisagem vista pelas janelas na vista de dentro (Poly Haven CC0). */
let paisagem: Promise<THREE.Texture> | null = null
const carregarPaisagem = () =>
  (paisagem ??= new THREE.TextureLoader().loadAsync(`${BASE}ambiente/paisagem.jpg`).then((t) => {
    t.mapping = THREE.EquirectangularReflectionMapping
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }))

/** Perfil da moldura de teto (sanca de gesso), em metros: x entra no cômodo, y desce do teto. */
function perfilMoldura() {
  const s = new THREE.Shape()
  s.moveTo(0, 0)
  s.lineTo(0, -0.075)
  s.lineTo(0.008, -0.075)
  s.lineTo(0.008, -0.062)
  // Curva côncava (meia-cana) até o teto.
  s.quadraticCurveTo(0.012, -0.018, 0.05, -0.012)
  s.lineTo(0.058, -0.012)
  s.lineTo(0.058, 0)
  s.lineTo(0, 0)
  return s
}

type Callbacks = {
  aoSelecionar: (id: string | null) => void
  /** Fim de um arraste: grava as novas posições (com desfazer), inclusive do que estava em cima do móvel. */
  aoMover: (mudancas: Record<string, { x: number; y: number; elevacao: number }>) => void
  /** Lugar livre encontrado para um móvel recém-adicionado (sem desfazer). */
  aoPosicionar: (id: string, x: number, y: number) => void
  aoSituacoes: (s: Record<string, Situacao>) => void
  /** Toque (sem arrastar) numa parede. */
  aoTocarParede: (parede: number) => void
  /** Toque (sem arrastar) no piso. */
  aoTocarPiso?: () => void
}

type Objeto = {
  item: Item
  /** Móvel do catálogo (.glb) ou peça de ambientação (montada no 3D). */
  movel: Movel | null
  peca: Peca | null
  /** Medidas e cores com que a peça foi montada: mudou, monta de novo. */
  assinatura: string
  /** Termina quando o modelo está na cena (para fotografar o ambiente pronto). */
  carga: Promise<void>
  grupo: THREE.Group
  modelo: THREE.Object3D | null
  /** Caixa invisível do tamanho do móvel: o toque testa nela, não nas milhares de faces do modelo. */
  toque: THREE.Mesh | null
  meia: { l: number; p: number } | null
  altura: number
  piso: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  borda: THREE.LineLoop<THREE.BufferGeometry, THREE.LineBasicMaterial>
  folga: THREE.LineLoop<THREE.BufferGeometry, THREE.LineDashedMaterial>
}

type TrechoParede = {
  malha: THREE.Mesh
  parede: number
  normal: THREE.Vector2
  centro: THREE.Vector2
  altura: number
  verga: boolean
}

/** Batentes, folhas e caixilhos: somem junto com a verga quando a parede abaixa. */
type Detalhe = { obj: THREE.Object3D; normal: THREE.Vector2; centro: THREE.Vector2 }

/** Contorno afastado `d` cm para fora (beiral da laje, calçada). */
function expandir(pts: Ponto[], d: number, sentido: 1 | -1): Ponto[] {
  const n = pts.length
  return pts.map((p, i) => {
    const n1 = normalExterna(pts[(i - 1 + n) % n], p, sentido)
    const n2 = normalExterna(p, pts[(i + 1) % n], sentido)
    const k = 1 + n1.x * n2.x + n1.y * n2.y
    if (k < 0.2) return soma(p, escalar(n2, d))
    return soma(p, escalar({ x: n1.x + n2.x, y: n1.y + n2.y }, d / k))
  })
}

type Manchas = { seca: string; verde: string; chave: string }
const MANCHAS_GRAMA: Manchas = { seca: 'vec3(1.14, 1.04, 0.78)', verde: 'vec3(0.84, 0.98, 0.9)', chave: 'grama' }
/** Seixo do telhado: partes mais sujas (poeira, limo seco) e mais lavadas pela chuva. */
const MANCHAS_SEIXO: Manchas = { seca: 'vec3(0.9, 0.87, 0.8)', verde: 'vec3(1.05, 1.05, 1.04)', chave: 'seixo' }

/**
 * Gramado sem a repetição da foto aparecendo: mistura a foto com ela mesma em outra escala e girada, trocando de
 * uma para a outra em manchas grandes (ruído de baixa frequência calculado no shader).
 */
function semRepeticao<T extends THREE.MeshStandardMaterial>(m: T, manchas: Manchas = MANCHAS_GRAMA) {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
float ruidoGrama(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
  float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
  float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
  float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  vec2 uvB = mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 0.73 + vec2(0.37, 0.61);
  float n = ruidoGrama(vMapUv * 0.35) * 0.65 + ruidoGrama(vMapUv * 1.1 + 7.0) * 0.35;
  vec4 corMapa = mix(texture2D(map, vMapUv), texture2D(map, uvB), smoothstep(0.3, 0.7, n));
  // Manchas mais secas e mais verdes, bem grandes, e um sombreado médio (gramado de verdade não é um tapete).
  float seca = smoothstep(0.2, 0.8, ruidoGrama(vMapUv * 0.12 + 3.0));
  corMapa.rgb *= mix(${manchas.seca}, ${manchas.verde}, seca);
  corMapa.rgb *= 0.9 + 0.2 * ruidoGrama(vMapUv * 0.5 + 11.0);
  diffuseColor *= corMapa;
#endif`,
      )
  }
  m.customProgramCacheKey = () => `sem-repeticao-${manchas.chave}`
  return m
}

/**
 * Parede de fora com o desgaste de casa de verdade (só na fachada, `uSujeira` = 1): respingo de terra e chuva no pé
 * da parede, escorridos leves embaixo da laje e manchas grandes de tom. Calculado no shader pela posição no mundo.
 */
function comSujeira(m: THREE.MeshStandardMaterial) {
  const sujeira = { value: 0 }
  const topo = { value: 3 }
  m.userData.sujeira = sujeira
  m.userData.topo = topo
  m.onBeforeCompile = (s) => {
    s.uniforms.uSujeira = sujeira
    s.uniforms.uTopo = topo
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMundo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uSujeira;
uniform float uTopo;
varying vec3 vMundo;
float ruidoParede(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
  float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
  float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
  float d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
if (uSujeira > 0.0) {
  float u = vMundo.x + vMundo.z;
  float h = vMundo.y;
  // Respingo no pé da parede: faixa irregular de 20 a 45 cm, mais forte rente ao chão.
  float altura = 0.2 + 0.25 * ruidoParede(vec2(u * 2.3, 0.0)) + 0.08 * ruidoParede(vec2(u * 17.0, 3.0));
  float pe = 1.0 - smoothstep(0.0, altura, h);
  pe *= 0.55 + 0.45 * ruidoParede(vec2(u * 9.0, h * 14.0));
  // Escorridos finos descendo da laje.
  float faixa = smoothstep(0.55, 0.9, ruidoParede(vec2(u * 7.0, 0.5)));
  float escorre = faixa * smoothstep(uTopo - 1.4, uTopo, h) * (0.6 + 0.4 * ruidoParede(vec2(u * 30.0, h * 2.0)));
  // Manchas grandes (sol e chuva não pegam igual na parede inteira).
  float mancha = ruidoParede(vec2(u * 0.6, h * 0.9)) - 0.5;
  vec3 terra = vec3(0.72, 0.66, 0.58);
  diffuseColor.rgb *= mix(vec3(1.0), terra, clamp(pe * 0.55 + escorre * 0.18, 0.0, 1.0) * uSujeira);
  diffuseColor.rgb *= 1.0 - mancha * 0.07 * uSujeira;
}`,
      )
  }
  m.customProgramCacheKey = () => 'parede-sujeira'
  return m
}

const formaDe = (pts: Ponto[]) => new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x * M, -p.y * M)))

/**
 * Vidro de verdade (transmissão: refrata o que está atrás e reflete o ambiente nas bordas, pelo Fresnel).
 * No celular, a transmissão custaria uma renderização a mais: vidro transparente simples.
 */
const materialVidro = new THREE.MeshPhysicalMaterial({
  color: '#f4fbfb',
  roughness: 0.02,
  metalness: 0,
  ior: 1.5,
  side: THREE.DoubleSide,
  ...(leve() ? { transparent: true, opacity: 0.18, depthWrite: false } : { transmission: 1, thickness: 0.006 }),
})
/** Peitoril de granito claro, polido. */
const materialPeitoril = new THREE.MeshPhysicalMaterial({ color: '#dcd6cb', roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.1 })
/** Ferragens em inox escovado. */
const materialMacaneta = new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.22, metalness: 1 })

// Mesmo decodificador Draco que o model-viewer usa na página do produto.
const carregador = new GLTFLoader()
  .setDRACOLoader(new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/'))
  .setMeshoptDecoder(MeshoptDecoder)
const cacheModelos = new Map<string, Promise<GLTF>>()
const carregar = (src: string) => {
  if (!cacheModelos.has(src)) cacheModelos.set(src, carregador.loadAsync(src))
  return cacheModelos.get(src)!
}

type Original = { cor: THREE.Color; mapa: THREE.Texture | null }

/** Mesma regra do visualizador do produto: 'tingir' mantém a textura, 'trocar' substitui a cor. */
function aplicarCor(modelo: THREE.Object3D, movel: Movel, indice: number) {
  const config = movel.modelo!
  const cor = movel.cores[indice] ?? movel.cores[0]
  modelo.traverse((o) => {
    const malha = o as THREE.Mesh
    if (!malha.isMesh) return
    for (const m of [malha.material].flat() as THREE.MeshStandardMaterial[]) {
      if (!config.materiais.includes(m.name) || !m.color) continue
      const original = (m.userData.original ??= { cor: m.color.clone(), mapa: m.map } as Original) as Original
      if (indice === 0) {
        m.color.copy(original.cor)
        m.map = original.mapa
      } else {
        m.color.set(cor.fator ?? cor.hex)
        m.map = config.modo === 'tingir' ? original.mapa : null
      }
      m.needsUpdate = true
    }
  })
}

/**
 * UV em metros (em vez de 0 a 1 por face), para o papel de parede sair em tamanho real em qualquer trecho.
 * `base` sobe o desenho dos trechos acima das portas, para emendar com o resto da parede.
 */
function uvEmMetros(caixa: THREE.BoxGeometry, l: number, h: number, e: number, base: number) {
  const uv = caixa.getAttribute('uv')
  // Faces da BoxGeometry, 4 vértices cada: +x, -x, +y, -y, +z, -z.
  const faces = [
    [e, h, base],
    [e, h, base],
    [l, e, 0],
    [l, e, 0],
    [l, h, base],
    [l, h, base],
  ]
  faces.forEach(([su, sv, dv], f) => {
    for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv + dv)
  })
}

const retangulo = (l: number, p: number) =>
  new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-l, 0, -p),
    new THREE.Vector3(l, 0, -p),
    new THREE.Vector3(l, 0, p),
    new THREE.Vector3(-l, 0, p),
  ])

export class CenaAmbiente {
  private renderer: THREE.WebGLRenderer
  private cena = new THREE.Scene()
  private camera3d = new THREE.PerspectiveCamera(40, 1, 0.05, 200)
  private cameraPlanta = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 200)
  private controles3d: OrbitControls
  private controlesPlanta: OrbitControls
  private cameraDentro = new THREE.PerspectiveCamera(70, 1, 0.03, 200)
  private controlesDentro: OrbitControls
  /** Para onde a câmera anda na vista de dentro (a cada quadro chega um pouco mais perto). */
  private caminhada: { de: THREE.Vector3; ate: THREE.Vector3 } | null = null
  private teclas = new Set<string>()
  private interior = new THREE.Group()
  private ceu = criarCeu()
  private fundo = new THREE.Color(FUNDO)
  private composer: EffectComposer | null = null
  private passeRender: RenderPass | null = null
  private passeAO: GTAOPass | null = null
  private modo: Modo = '3d'
  private comodo = new THREE.Group()
  private trechos: TrechoParede[] = []
  private detalhes: Detalhe[] = []
  private malhaPiso: THREE.Mesh | null = null
  // Alumínio pintado (acetinado) nas esquadrias; laca semibrilho na porta.
  private materialEsquadria = new THREE.MeshPhysicalMaterial({ color: '#232325', roughness: 0.35, metalness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.3 })
  private materialPorta = new THREE.MeshPhysicalMaterial({ color: '#f1efea', roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35 })
  private materialRodape = new THREE.MeshPhysicalMaterial({ color: '#f5f3ee', roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.3 })
  private materialTeto = new THREE.MeshStandardMaterial({ color: '#f4f2ee', roughness: 0.95, side: THREE.DoubleSide })
  /** Rodapés de cada parede (somem quando a parede ganha azulejo, pedra...). */
  private rodapes = new Map<number, THREE.Mesh[]>()
  /** Janelas do cômodo: cada uma vira uma luz de dia entrando no cômodo, na vista de dentro. */
  private janelasLuz: { centro: THREE.Vector3; dentro: THREE.Vector3; l: number; h: number }[] = []
  private paisagem: THREE.Texture | null = null
  /** Luz de ambiente: estúdio gerado (enquanto carrega), interior fotografado (HDR) e a paisagem de fora. */
  private envEstudio: THREE.Texture | null = null
  private envInterior: THREE.Texture | null = null
  private envExterior: THREE.Texture | null = null
  /** Laje da fachada: concreto em cima, platibanda rebocada e pintada nas bordas (grupos da ExtrudeGeometry). */
  private materialLaje = semRepeticao(new THREE.MeshStandardMaterial({ color: '#b5b0a6', roughness: 0.95 }), MANCHAS_SEIXO)
  private materialPlatibanda = new THREE.MeshStandardMaterial({ color: '#efede8', roughness: 0.95 })
  private materialGrama = semRepeticao(new THREE.MeshStandardMaterial({ map: textura('grama', '#5f7f3e'), roughness: 1, vertexColors: true }))
  private sol: THREE.DirectionalLight
  private objetos = new Map<string, Objeto>()
  private geo: Geometria | null = null
  private planta: Planta | null = null
  private portas: Ponto[][] = []
  private selecionado: string | null = null
  private mostrarFolga = false
  private situacoes: Record<string, Situacao> = {}
  private raio = new THREE.Raycaster()
  private chao = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  private arraste: {
    id: string
    desvio: THREE.Vector3
    moveu: boolean
    /** Objetos apoiados no móvel arrastado, que vão junto. */
    carona: { o: Objeto; dx: number; dy: number; dz: number }[]
  } | null = null
  private toque: { x: number; y: number } | null = null
  private observador: ResizeObserver
  private materialPiso = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide })
  private materialTopo = new THREE.MeshStandardMaterial({ color: '#6f675e', roughness: 0.9 })
  private materiaisParede = new Map<number, THREE.MeshStandardMaterial>()
  private texturasPapel = new Map<string, THREE.CanvasTexture>()
  private acabamento: Acabamento | null = null
  private pisoAtual = ''
  private pisoComFoto = false
  /** O piso atual são as placas com grama da fachada (mapas guardados em `texturasCompostas`). */
  private pisoPlacas = false
  /** Quando uma foto de revestimento chega, troca o desenho pela foto. */
  private pararDeOuvirFotos = aoCarregarFoto(() => {
    // Várias fotos chegam quase juntas: remonta uma vez só.
    clearTimeout(this.esperaFotos)
    this.esperaFotos = window.setTimeout(() => {
      if (!this.vivo) return
      if (this.acabamento) this.definirAcabamento(this.acabamento)
      this.revestirGramaETeto()
      for (const o of this.objetos.values()) if (o.peca) this.montarPeca(o, o.peca)
      this.marcar(true)
    }, 60)
  })
  private esperaFotos = 0
  private paredeDestacada: number | null = null
  private vivo = true
  private container: HTMLElement
  private rotulo: HTMLElement | null
  private cb: Callbacks

  constructor(container: HTMLElement, rotulo: HTMLElement | null, cb: Callbacks) {
    this.container = container
    this.rotulo = rotulo
    this.cb = cb

    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    // Acima de 1,5× a diferença quase não aparece e o custo por pixel dobra.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.renderer.shadowMap.enabled = true
    // A sombra só é refeita quando algo muda de lugar (ver `marcar`), não a cada quadro.
    this.renderer.shadowMap.autoUpdate = false
    // PCF (o three.js troca o PCFSoft por ele no primeiro quadro, o que invalidaria os shaders pré-compilados).
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.toneMappingExposure = 0.85
    // Em produção, não lê o log de cada shader (essa leitura espera a compilação terminar e trava a página).
    this.renderer.debug.checkShaderErrors = !import.meta.env.PROD
    this.renderer.domElement.style.display = 'block'
    container.appendChild(this.renderer.domElement)

    this.cena.background = this.fundo
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.envEstudio = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
    // Enquanto as fotos do ambiente carregam, vale o estúdio gerado acima.
    this.aplicarAmbiente()
    carregarAmbiente()
      .then((hdr) => {
        if (!this.vivo) return
        const gerador = new THREE.PMREMGenerator(this.renderer)
        this.envInterior = gerador.fromEquirectangular(hdr).texture
        gerador.dispose()
        this.aplicarAmbiente()
      })
      .catch(() => {})
    carregarPaisagem()
      .then((t) => {
        if (!this.vivo) return
        this.paisagem = t
        // A mesma paisagem ilumina e é refletida nas áreas externas (vidro e água refletem o céu, não uma sala).
        const gerador = new THREE.PMREMGenerator(this.renderer)
        this.envExterior = gerador.fromEquirectangular(t).texture
        gerador.dispose()
        this.aplicarFundo()
        this.aplicarAmbiente()
      })
      .catch(() => {})
    RectAreaLightUniformsLib.init()
    this.revestirGramaETeto()

    this.cena.add(new THREE.HemisphereLight('#ffffff', '#cfc5b6', 0.35))
    this.sol = new THREE.DirectionalLight('#fff3e2', 1.6)
    this.sol.castShadow = true
    this.sol.shadow.mapSize.setScalar(2048)
    this.sol.shadow.bias = -0.0004
    this.sol.shadow.normalBias = 0.02
    this.sol.shadow.radius = 4
    this.cena.add(this.sol, this.sol.target, this.comodo)

    // O arraste dos móveis escuta antes dos controles, para desligá-los quando o toque cai num móvel.
    const el = this.renderer.domElement
    el.addEventListener('pointerdown', this.aoPressionar)
    el.addEventListener('pointermove', this.aoMoverPonteiro)
    el.addEventListener('pointerup', this.aoSoltar)
    el.addEventListener('pointercancel', this.aoSoltar)

    this.controles3d = new OrbitControls(this.camera3d, el)
    this.controles3d.enableDamping = true
    this.controles3d.maxPolarAngle = Math.PI / 2 - 0.08
    this.controles3d.minDistance = 1
    this.controles3d.maxDistance = 40

    this.cameraPlanta.up.set(0, 0, -1)
    this.controlesPlanta = new OrbitControls(this.cameraPlanta, el)
    this.controlesPlanta.enableRotate = false
    this.controlesPlanta.enableDamping = true
    this.controlesPlanta.screenSpacePanning = true
    this.controlesPlanta.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
    this.controlesPlanta.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN }
    this.controlesPlanta.enabled = false

    // Vista de dentro: a câmera fica parada e gira em volta de si (alvo colado à frente dela).
    this.controlesDentro = new OrbitControls(this.cameraDentro, el)
    this.controlesDentro.enableDamping = true
    this.controlesDentro.dampingFactor = 0.12
    this.controlesDentro.enableZoom = false
    this.controlesDentro.enablePan = false
    this.controlesDentro.rotateSpeed = -0.35
    this.controlesDentro.minPolarAngle = 0.35
    this.controlesDentro.maxPolarAngle = Math.PI - 0.5
    this.controlesDentro.enabled = false
    el.addEventListener('dblclick', this.aoToqueDuplo)
    el.addEventListener('wheel', this.aoRolar, { passive: false })
    window.addEventListener('keydown', this.aoTecla)
    window.addEventListener('keyup', this.aoTecla)

    if (!leve()) {
      // Oclusão de ambiente: sombra suave nos cantos e embaixo dos móveis.
      const alvo = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType })
      this.composer = new EffectComposer(this.renderer, alvo)
      this.passeRender = new RenderPass(this.cena, this.camera3d)
      this.passeAO = new GTAOPass(this.cena, this.camera3d, 1, 1)
      this.passeAO.output = GTAOPass.OUTPUT.Default
      this.passeAO.blendIntensity = 0.9
      this.passeAO.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 12, distanceFallOff: 1 })
      this.passeAO.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 })
      // Folhas recortadas (alphaTest): o passe de normais do GTAO desenharia o quadrado inteiro de cada ramo e
      // apagaria a sombra de contato da parede atrás dele (contorno claro em volta dos arbustos). Ficam de fora.
      const passe = this.passeAO as unknown as { _overrideVisibility: () => void; _visibilityCache: THREE.Object3D[] }
      const ocultarLinhas = passe._overrideVisibility.bind(passe)
      passe._overrideVisibility = () => {
        ocultarLinhas()
        this.cena.traverse((o) => {
          const m = o as THREE.Mesh
          if (m.isMesh && m.visible && !Array.isArray(m.material) && m.material.alphaTest > 0) {
            m.visible = false
            passe._visibilityCache.push(m)
          }
        })
      }
      this.composer.addPass(this.passeRender)
      this.composer.addPass(this.passeAO)
      this.composer.addPass(new OutputPass())
    }

    this.observador = new ResizeObserver(() => this.redimensionar())
    this.observador.observe(container)
    this.redimensionar()
    this.renderer.setAnimationLoop(this.quadro)
  }

  // --- Planta ----------------------------------------------------------------

  definirPlanta(planta: Planta) {
    const mudouForma = JSON.stringify(planta) !== JSON.stringify(this.planta)
    if (!mudouForma) return
    const primeira = !this.planta
    this.planta = planta
    this.geo = geometria(planta.cantos)
    this.portas = areasPortas(planta, this.geo)
    this.construirComodo()
    // O piso da fachada (placas com grama) depende da planta.
    if (this.acabamento) this.definirAcabamento(this.acabamento)
    if (primeira) this.centralizar()
    this.atualizarSituacoes()
  }

  private construirComodo() {
    const { geo, planta } = this
    if (!geo || !planta) return
    this.comodo.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) m.geometry.dispose()
    })
    this.comodo.clear()
    this.trechos = []
    this.detalhes = []
    this.rodapes.clear()
    this.janelasLuz = []
    const fachada = !!planta.fachada
    this.fundo.set(fachada || planta.grama ? CEU : FUNDO)
    // Vista de fora, a casa por dentro é escura: o vidro mostra mais o reflexo do céu do que o piso lá dentro.
    materialVidro.color.set(fachada ? '#98a3a4' : '#f4fbfb')
    this.aplicarFundo()

    // Na fachada o piso vira a calçada em volta da casa.
    const contornoPiso = fachada ? expandir(geo.contorno, CALCADA, geo.sentido) : geo.contorno
    const piso = new THREE.Mesh(new THREE.ShapeGeometry(formaDe(contornoPiso)), this.materialPiso)
    piso.rotation.x = -Math.PI / 2
    piso.receiveShadow = true
    this.comodo.add(piso)
    this.malhaPiso = piso
    // Na RA da fachada, a luz é assada nestas superfícies (ver assarFachada.ts).
    piso.userData.assar = true

    if (fachada || planta.grama) {
      const c = caixa(geo.contorno)
      const lado = (Math.max(c.largura, c.altura) + 2400) * M
      const grama = new THREE.Mesh(new THREE.PlaneGeometry(lado, lado, 64, 64), this.materialGrama)
      grama.geometry.attributes.uv.array.forEach((_, i, uv) => ((uv as Float32Array)[i] *= lado))
      // Manchas grandes de tom (partes mais secas, mais verdes): gramado de verdade não é um tapete uniforme.
      const pos = grama.geometry.getAttribute('position')
      const cores = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const y = pos.getY(i)
        const n = 0.5 * Math.sin(x * 0.31 + 1.7) * Math.sin(y * 0.27 + 0.4) + 0.3 * Math.sin(x * 0.83 - y * 0.61 + 2.1) + 0.2 * Math.sin(x * 1.9 + y * 1.4)
        const k = 0.88 + n * 0.14
        cores.set([k * (1 + n * 0.06), k, k * (1 - n * 0.08)], i * 3)
      }
      grama.geometry.setAttribute('color', new THREE.BufferAttribute(cores, 3))
      grama.rotation.x = -Math.PI / 2
      grama.position.set((c.x + c.largura / 2) * M, -0.004, (c.y + c.altura / 2) * M)
      grama.receiveShadow = true
      // "Chão infinito" em volta: fica fora da RA (lá o chão é o de verdade).
      grama.userData.helper = true
      this.comodo.add(grama)
    }

    if (fachada) {
      const laje = new THREE.Mesh(
        new THREE.ExtrudeGeometry(formaDe(expandir(geo.contorno, 45, geo.sentido)), { depth: 0.22, bevelEnabled: false }),
        [this.materialLaje, this.materialPlatibanda],
      )
      // Tampas da extrusão: a de baixo (beiral, visto da calçada) é rebocada, só a de cima leva o seixo.
      const lajeGeo = laje.geometry as THREE.ExtrudeGeometry
      const tampas = lajeGeo.groups.find((gr) => gr.materialIndex === 0)
      if (tampas) {
        const metade = tampas.count / 2
        lajeGeo.groups = lajeGeo.groups.filter((gr) => gr !== tampas)
        lajeGeo.addGroup(tampas.start, metade, 1)
        lajeGeo.addGroup(tampas.start + metade, metade, 0)
      }
      laje.rotation.x = -Math.PI / 2
      laje.position.y = planta.peDireito * M
      laje.castShadow = true
      laje.receiveShadow = true
      laje.userData.assar = true
      this.comodo.add(laje)
    }

    const trecho = (
      parede: number,
      a: Ponto,
      b: Ponto,
      normal: Ponto,
      base: number,
      altura: number,
      centro: Ponto,
      verga = false,
    ) => {
      const lado = this.materialParede(parede)
      const materiais = [lado, lado, this.materialTopo, lado, lado, lado]
      const vetor = sub(b, a)
      const l = comprimento(vetor)
      if (l < 1 || altura < 1) return
      // Estende metade da espessura nas pontas para fechar as quinas.
      const caixa = new THREE.BoxGeometry((l + ESPESSURA) * M, altura * M, ESPESSURA * M)
      uvEmMetros(caixa, (l + ESPESSURA) * M, altura * M, ESPESSURA * M, base * M)
      const malha = new THREE.Mesh(caixa, materiais)
      const meio = soma(escalar(soma(a, b), 0.5), escalar(normal, ESPESSURA / 2))
      malha.position.set(meio.x * M, (base + altura / 2) * M, meio.y * M)
      malha.rotation.y = -Math.atan2(vetor.y, vetor.x)
      malha.castShadow = true
      malha.receiveShadow = true
      malha.userData.parede = parede
      // A vista de cima baixa (ou esconde) a parede: a RA volta com ela inteira, desta altura.
      malha.userData.casinha = true
      malha.userData.y = malha.position.y
      // Face de fora (+z ou -z da caixa, conforme o giro): na RA, vista de fora, leva parede lisa em vez do
      // revestimento de dentro. Na fachada, o de fora é o próprio revestimento.
      if (!fachada) malha.userData.faceExterna = -vetor.y * normal.x + vetor.x * normal.y > 0 ? 4 : 5
      this.comodo.add(malha)
      // Rodapé na face de dentro (a de fora é a fachada).
      if (base === 0 && !fachada && altura > ALTURA_RODAPE * 2) {
        const rodape = new THREE.Mesh(
          new RoundedBoxGeometry((l + ESPESSURA_RODAPE * 2) * M, ALTURA_RODAPE * M, ESPESSURA_RODAPE * M, 2, 0.002),
          this.materialRodape,
        )
        const c = soma(escalar(soma(a, b), 0.5), escalar(normal, -ESPESSURA_RODAPE / 2))
        rodape.position.set(c.x * M, (ALTURA_RODAPE / 2) * M, c.y * M)
        rodape.rotation.y = malha.rotation.y
        rodape.receiveShadow = true
        this.comodo.add(rodape)
        if (!this.rodapes.has(parede)) this.rodapes.set(parede, [])
        this.rodapes.get(parede)!.push(rodape)
      }
      this.trechos.push({
        malha,
        parede,
        normal: new THREE.Vector2(normal.x, normal.y),
        centro: new THREE.Vector2(centro.x * M, centro.y * M),
        altura,
        verga,
      })
    }

    geo.paredes.forEach((p, i) => {
      const h = alturaDaParede(planta, i)
      if (h < 1) return
      const dir = escalar(sub(p.b, p.a), 1 / (p.comprimento || 1))
      const centro = escalar(soma(p.inicio, p.fim), 0.5)
      const distancia = (t: number) => comprimento(sub(pontoNaParede(p, t), p.a))
      // Vãos de portas e janelas desta parede, em cm a partir de `a`.
      const vaos = [
        ...planta.portas
          .filter((pt) => pt.parede === i)
          .map((pt) => ({ c: distancia(pt.t), l: pt.largura, base: 0, topo: Math.min(h, pt.altura ?? ALTURA_PORTA), porta: true })),
        ...planta.janelas
          .filter((j) => j.parede === i)
          .map((j) => ({ c: distancia(j.t), l: j.largura, base: Math.min(j.peitoril, h - 10), topo: Math.min(h, j.peitoril + j.altura), porta: false })),
      ].sort((x, y) => x.c - x.l / 2 - (y.c - y.l / 2))

      let cursor = comprimento(sub(p.inicio, p.a))
      const fim = comprimento(sub(p.fim, p.a))
      const ponto = (d: number) => soma(p.a, escalar(dir, d))
      for (const v of vaos) {
        const de = Math.max(cursor, v.c - v.l / 2)
        const ate = Math.min(fim, v.c + v.l / 2)
        if (ate - de < 10) continue
        trecho(i, ponto(cursor), ponto(de), p.normal, 0, h, centro)
        if (v.base > 0) trecho(i, ponto(de), ponto(ate), p.normal, 0, v.base, centro)
        if (v.topo < h) trecho(i, ponto(de), ponto(ate), p.normal, v.topo, h - v.topo, centro, true)
        this.criarVao(ponto(de), ponto(ate), p.normal, centro, v.base, v.topo, v.porta)
        cursor = ate
      }
      trecho(i, ponto(cursor), ponto(fim), p.normal, 0, h, centro)
    })

    geo.arcos.forEach((arco, j) => {
      const h = alturaDaParede(planta, geo.cantosArco[j])
      for (let k = 0; k < arco.length - 1; k++) {
        const n = normalExterna(arco[k], arco[k + 1], geo.sentido)
        trecho(geo.cantosArco[j], arco[k], arco[k + 1], n, 0, h, escalar(soma(arco[k], arco[k + 1]), 0.5))
      }
    })

    this.construirInterior()
    this.atualizarRodapes()
    this.aplicarAmbiente()

    // Sombra do sol cobrindo o cômodo inteiro.
    const c = caixa(geo.contorno)
    const centro = new THREE.Vector3((c.x + c.largura / 2) * M, 0, (c.y + c.altura / 2) * M)
    const raio = (Math.hypot(c.largura, c.altura) / 2 + (fachada ? CALCADA + 300 : 0)) * M + 1
    this.sol.position.copy(centro).add(new THREE.Vector3(raio * 0.6, raio * 1.6, raio * 0.9))
    this.sol.target.position.copy(centro)
    Object.assign(this.sol.shadow.camera, { left: -raio, right: raio, top: raio, bottom: -raio, far: raio * 5 })
    this.sol.shadow.camera.updateProjectionMatrix()
  }

  /**
   * Teto de gesso com moldura (sanca), spots embutidos, luz quente e a luz do dia entrando pelas janelas.
   * Só na vista de dentro (de cima, o teto esconderia o cômodo).
   */
  private construirInterior() {
    const { geo, planta } = this
    if (!geo || !planta) return
    this.interior.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) m.geometry.dispose()
    })
    this.interior.clear()
    this.comodo.add(this.interior)
    // Teto, spots e luzes só existem na vista de dentro: a RA leva o cômodo aberto, como a vista 3D.
    this.interior.userData.helper = true
    this.interior.visible = this.modo === 'dentro'
    const h = planta.peDireito * M
    // Área aberta (gourmet com paredes faltando) fica sem teto: o céu aparece por cima.
    const aberto = planta.grama && !planta.fachada
    if (!aberto) {
      const teto = new THREE.Mesh(new THREE.ShapeGeometry(formaDe(geo.contorno)), this.materialTeto)
      teto.rotation.x = -Math.PI / 2
      teto.position.y = h
      teto.receiveShadow = true
      // A laje segura o sol: ele só entra pelas janelas, desenhando a luz delas no chão.
      teto.castShadow = true
      this.interior.add(teto)

      // Moldura de teto ao longo das paredes inteiras (as mais baixas que o pé-direito ficam sem).
      const perfil = perfilMoldura()
      geo.paredes.forEach((p, i) => {
        if (alturaDaParede(planta, i) < planta.peDireito) return
        const vetor = sub(p.fim, p.inicio)
        const l = comprimento(vetor)
        if (l < 5) return
        const forma = new THREE.ExtrudeGeometry(perfil, { depth: (l + 12) * M, bevelEnabled: false, curveSegments: 6 })
        forma.translate(0, 0, (-(l + 12) / 2) * M)
        const moldura = new THREE.Mesh(forma, this.materialRodape)
        const meio = escalar(soma(p.inicio, p.fim), 0.5)
        moldura.position.set(meio.x * M, h, meio.y * M)
        // x do perfil aponta para dentro do cômodo (contra a normal), y para cima e z corre ao longo da parede.
        const paraDentro = new THREE.Vector3(-p.normal.x, 0, -p.normal.y).normalize()
        const cima = new THREE.Vector3(0, 1, 0)
        moldura.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(paraDentro, cima, paraDentro.clone().cross(cima)))
        moldura.receiveShadow = true
        this.interior.add(moldura)
      })
    }
    const c = caixa(geo.contorno)
    const passo = 150
    const luzes: Ponto[] = []
    for (let x = c.x + passo / 2; x < c.x + c.largura; x += passo)
      for (let y = c.y + passo / 2; y < c.y + c.altura; y += passo) if (dentro({ x, y }, geo.contorno)) luzes.push({ x, y })
    if (!aberto) {
      // Spot embutido: aro branco rente ao teto e a lente acesa um pouco recuada.
      const aro = new THREE.MeshStandardMaterial({ color: '#f6f5f2', roughness: 0.35, metalness: 0.1 })
      const lente = new THREE.MeshStandardMaterial({ color: '#fff8ea', emissive: '#ffe7bf', emissiveIntensity: 3 })
      const geoAro = new THREE.TorusGeometry(0.048, 0.008, 8, 32).rotateX(Math.PI / 2)
      const geoLente = new THREE.CircleGeometry(0.042, 32).rotateX(Math.PI / 2)
      for (const p of luzes) {
        const anel = new THREE.Mesh(geoAro, aro)
        anel.position.set(p.x * M, h - 0.002, p.y * M)
        const disco = new THREE.Mesh(geoLente, lente)
        disco.position.set(p.x * M, h - 0.004, p.y * M)
        this.interior.add(anel, disco)
      }
    }
    // Poucas luzes de verdade (cada uma custa): uma a cada ~12 m², até duas.
    const n = Math.min(2, Math.max(1, Math.round((c.largura * c.altura) / 150000)))
    const escolhidas = luzes.filter((_, i) => i % Math.max(1, Math.floor(luzes.length / n)) === 0).slice(0, n)
    for (const p of escolhidas) {
      const luz = new THREE.PointLight('#ffe2b8', aberto ? 0 : 5, 12, 1.5)
      luz.position.set(p.x * M, h - 0.25, p.y * M)
      this.interior.add(luz)
    }
    // A laje tapa o sol: uma luz larga no centro do teto, apontada para baixo, desenha a sombra dos móveis
    // no chão (embaixo da mesa, do sofá, do rack), que é o que mais "assenta" as peças no cômodo.
    if (!aberto) {
      const cx = (c.x + c.largura / 2) * M
      const cy = (c.y + c.altura / 2) * M
      const raio = Math.hypot(c.largura, c.altura) * M * 0.5
      const spot = new THREE.SpotLight('#fff0dc', 10, 0, Math.min(1.35, Math.atan(raio / Math.max(0.5, h - 0.1))), 1, 1.2)
      spot.position.set(cx, h - 0.05, cy)
      spot.target.position.set(cx, 0, cy)
      spot.castShadow = true
      spot.shadow.mapSize.setScalar(2048)
      spot.shadow.bias = -0.0008
      spot.shadow.normalBias = 0.02
      spot.shadow.radius = 10
      spot.shadow.blurSamples = 16
      spot.shadow.camera.near = 0.05
      this.interior.add(spot, spot.target)
    }
    // Luz do dia: um painel de luz fria e suave em cada janela, virado para dentro (até três, as maiores).
    if (!aberto)
      for (const j of [...this.janelasLuz].sort((x, y) => y.l * y.h - x.l * x.h).slice(0, 3)) {
        const luz = new THREE.RectAreaLight('#eef3ff', 3.2, j.l, j.h)
        luz.position.copy(j.centro)
        luz.lookAt(j.dentro)
        this.interior.add(luz)
      }
  }

  /**
   * Fundo da cena: a paisagem fotografada pelas janelas (vista de dentro) e em volta das áreas externas
   * (fachada, gourmet); o fundo neutro de estúdio nos cômodos vistos de cima e na planta.
   */
  private aplicarFundo() {
    const fora = !!(this.planta?.fachada || this.planta?.grama)
    const paisagem = this.paisagem && (this.modo === 'dentro' || (this.modo === '3d' && fora)) ? this.paisagem : null
    this.cena.background = paisagem ?? (this.modo === 'dentro' ? this.ceu : this.fundo)
    // A foto vem com o brilho "de tela"; a cena, com exposição de interior: compensa para o dia lá fora não parecer fim de tarde.
    this.cena.backgroundIntensity = paisagem ? 1.7 : 1
  }

  /** Luz de ambiente (e reflexos) conforme o lugar: a paisagem nas áreas externas, o interior fotografado nos cômodos. */
  private aplicarAmbiente() {
    const fora = !!(this.planta?.fachada || this.planta?.grama)
    const env = (fora && this.envExterior) || this.envInterior || this.envEstudio
    this.cena.environment = env
    this.cena.environmentIntensity = env === this.envEstudio ? 0.4 : env === this.envExterior ? 0.65 : INTENSIDADE_HDR
    for (const o of this.objetos.values()) if (o.modelo) this.reflexos(o.modelo)
    this.marcar()
  }

  /**
   * Espelhos e água refletem o ambiente com mais força que o resto (o three.js usa a mesma força da cena para
   * todos, a não ser que o material tenha o próprio `envMap`). Marcados nas peças com `userData.reflexo`.
   */
  private reflexos(obj: THREE.Object3D) {
    const env = this.cena.environment
    const trocar: THREE.Mesh[] = []
    obj.traverse((n) => {
      const malha = n as THREE.Mesh
      if (!malha.isMesh) return
      // Espelho de verdade (renderiza a cena refletida), menos no celular.
      if (malha.userData.espelho && !leve()) {
        trocar.push(malha)
        return
      }
      const lista = [malha.material].flat() as THREE.MeshStandardMaterial[]
      const novos = lista.map((m) => {
        const forca = m.userData?.reflexo as number | undefined
        if (forca == null) return m
        // O material do espelho é compartilhado entre peças (e com as miniaturas): cada cena usa uma cópia.
        const c = m.userData.daCena ? m : m.clone()
        c.userData.daCena = true
        if (c.envMap !== env) {
          c.envMap = env
          c.needsUpdate = true
        }
        c.envMapIntensity = this.cena.environmentIntensity * forca
        return c
      })
      malha.material = Array.isArray(malha.material) ? novos : novos[0]
    })
    for (const malha of trocar) {
      const caixaEsp = new THREE.Box3().setFromBufferAttribute(malha.geometry.getAttribute('position') as THREE.BufferAttribute)
      const tam = caixaEsp.getSize(new THREE.Vector3())
      const px = 900 / Math.max(tam.x, tam.y)
      const espelho = new Reflector(malha.geometry, {
        clipBias: 0.003,
        textureWidth: Math.round(tam.x * px),
        textureHeight: Math.round(tam.y * px),
        color: 0xd9dcdc,
        multisample: 4,
      })
      espelho.position.copy(malha.position)
      espelho.quaternion.copy(malha.quaternion)
      espelho.scale.copy(malha.scale)
      espelho.userData.reflector = true
      malha.parent!.add(espelho)
      malha.removeFromParent()
    }
  }

  /** Libera o que os espelhos de verdade alocaram (a textura do reflexo). */
  private liberarReflexos(obj: THREE.Object3D) {
    obj.traverse((n) => {
      if (n.userData.reflector) (n as Reflector).getRenderTarget().dispose()
    })
  }

  /** Rodapé só nas paredes pintadas ou com papel (azulejo, pedra, mármore e tijolinho vão até o chão). */
  private atualizarRodapes() {
    for (const [parede, lista] of this.rodapes) {
      const papel = this.acabamento ? papelDaParede(this.acabamento, parede) : 'lisa'
      for (const r of lista) r.visible = !semRodape.has(papel)
    }
  }

  /** Grama e teto com a foto do material, quando já carregou. */
  private revestirGramaETeto() {
    const grama = texturaFotoNaCor('grama', COR_GRAMA)
    if (grama && this.materialGrama.map !== grama.mapa) {
      // A grama usa UV em metros (ver `construirComodo`).
      this.materialGrama.map = grama.mapa
      this.materialGrama.normalMap = grama.foto.normal
      // Grama é fosca: sem mapa de brilho (ele deixava pontos brilhando como água de longe, nas placas de vídeo
      // de verdade) e com o relevo contido, que de longe vira cintilação.
      this.materialGrama.roughnessMap = null
      this.materialGrama.roughness = 1
      this.materialGrama.envMapIntensity = 0.55
      this.materialGrama.normalScale.setScalar(0.7)
      this.materialGrama.color.set('#ffffff')
      this.materialGrama.needsUpdate = true
    }
    // Laje da fachada: seixo rolado em cima (telhado plano impermeabilizado) e reboco pintado na platibanda
    // (UV da extrusão já em metros).
    const seixo = texturaFotoNaCor('laje-seixo', '#b3aea4')
    if (seixo && this.materialLaje.map !== seixo.mapa) {
      Object.assign(this.materialLaje, { map: seixo.mapa, normalMap: seixo.foto.normal, roughnessMap: seixo.foto.aspereza })
      this.materialLaje.normalScale.setScalar(seixo.foto.config.relevo)
      this.materialLaje.color.set('#ffffff')
      this.materialLaje.needsUpdate = true
    }
    const reboco = texturaFotoNaCor('parede-lisa', '#efede8', 512)
    if (reboco && this.materialPlatibanda.map !== reboco.mapa) {
      Object.assign(this.materialPlatibanda, { map: reboco.mapa, normalMap: reboco.foto.normal, roughnessMap: reboco.foto.aspereza })
      this.materialPlatibanda.normalScale.setScalar(reboco.foto.config.relevo)
      this.materialPlatibanda.color.set('#ffffff')
      this.materialPlatibanda.needsUpdate = true
    }
    const teto = texturaFotoNaCor('teto', '#f4f2ee', 512)
    if (teto && this.materialTeto.map !== teto.mapa) {
      this.materialTeto.map = teto.mapa
      this.materialTeto.normalMap = teto.foto.normal
      this.materialTeto.normalScale.setScalar(teto.foto.config.relevo)
      this.materialTeto.color.set('#ffffff')
      this.materialTeto.needsUpdate = true
    }
  }

  /**
   * Porta (batente, guarnições, folha com dobradiças e maçaneta de alavanca) ou janela de correr (marco,
   * folhas com perfil próprio em trilhos diferentes, vidro, guarnições e peitoril de pedra) no vão de `a` a `b`.
   */
  private criarVao(a: Ponto, b: Ponto, normal: Ponto, centro: Ponto, base: number, topo: number, porta: boolean) {
    const vetor = sub(b, a)
    const l = comprimento(vetor) * M
    const h = (topo - base) * M
    const e = ESPESSURA * M
    const g = new THREE.Group()
    const meio = soma(escalar(soma(a, b), 0.5), escalar(normal, ESPESSURA / 2))
    g.position.set(meio.x * M, base * M, meio.y * M)
    g.rotation.y = -Math.atan2(vetor.y, vetor.x)
    const peca = (w: number, alt: number, d: number, mat: THREE.Material, x: number, y: number, z = 0, raio = 0.0015) => {
      const r = Math.min(raio, Math.min(w, alt, d) / 2 - 0.0002)
      const geo = r > 0.0004 ? new RoundedBoxGeometry(w, alt, d, 2, r) : new THREE.BoxGeometry(w, alt, d)
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, y + alt / 2, z)
      m.castShadow = mat !== materialVidro
      m.receiveShadow = true
      g.add(m)
      return m
    }
    const peca3 = (geo: THREE.BufferGeometry, x: number, y: number, z: number, deitado = true) => {
      const m = new THREE.Mesh(geo, materialMacaneta)
      if (deitado) m.rotation.x = Math.PI / 2
      m.position.set(x, y, z)
      m.castShadow = true
      g.add(m)
      return m
    }
    const perfil = 0.05
    const quadro = porta ? this.materialPorta : this.materialEsquadria
    // Guarnições (alizares) nas duas faces da parede, cobrindo a emenda do batente/marco com a parede.
    const alizar = 0.07
    const espAlizar = 0.012
    const guarnicao = porta ? this.materialPorta : this.materialRodape
    const y0 = base > 0 ? -alizar : 0
    // Lado de fora da parede no eixo z do grupo (+1 ou -1): janela só leva guarnição por dentro.
    const ang = Math.atan2(vetor.y, vetor.x)
    const fora = Math.sign(-normal.x * Math.sin(ang) + normal.y * Math.cos(ang)) || 1
    for (const lado of porta ? [-1, 1] : [-fora]) {
      const z = lado * (e / 2 + espAlizar / 2)
      peca(alizar, h + alizar - y0, espAlizar, guarnicao, -l / 2 - alizar / 2 + 0.01, y0, z, 0.003)
      peca(alizar, h + alizar - y0, espAlizar, guarnicao, l / 2 + alizar / 2 - 0.01, y0, z, 0.003)
      peca(l + alizar * 2 - 0.02, alizar, espAlizar, guarnicao, 0, h, z, 0.003)
      if (base > 0) peca(l + alizar * 2 - 0.02, alizar, espAlizar, guarnicao, 0, -alizar, z, 0.003)
    }
    if (porta) {
      // Batente cobrindo a espessura da parede.
      peca(perfil, h, e + 0.01, quadro, -l / 2 + perfil / 2, 0)
      peca(perfil, h, e + 0.01, quadro, l / 2 - perfil / 2, 0)
      peca(l, perfil, e + 0.01, quadro, 0, h - perfil)
      const folga = 0.004
      peca(l - perfil * 2 - folga * 2, h - perfil - folga * 2, 0.035, this.materialPorta, 0, folga, 0, 0.003)
      // Dobradiças do lado oposto à maçaneta.
      for (const y of [0.2, h / 2, h - perfil - 0.25]) peca(0.012, 0.09, 0.03, materialMacaneta, -l / 2 + perfil + 0.002, y, 0, 0.002)
      // Roseta, alavanca e espelho da fechadura nas duas faces.
      const xm = l / 2 - perfil - 0.065
      const f = 0.0175
      for (const lado of [-1, 1]) {
        peca3(new THREE.CylinderGeometry(0.026, 0.028, 0.008, 32), xm, 1.02, lado * (f + 0.004))
        peca3(new THREE.CylinderGeometry(0.009, 0.009, 0.05, 16), xm, 1.02, lado * (f + 0.03))
        peca3(new RoundedBoxGeometry(0.13, 0.018, 0.016, 3, 0.007), xm - 0.055, 1.02, lado * (f + 0.052), false)
        peca3(new THREE.CylinderGeometry(0.014, 0.014, 0.006, 24), xm, 0.9, lado * (f + 0.003))
      }
    } else {
      // Marco de alumínio no meio da parede (o resto da espessura é o requadro, no material da parede).
      const fundo = 0.09
      const pm = perfil * 0.6
      peca(pm, h, fundo, quadro, -l / 2 + pm / 2, 0)
      peca(pm, h, fundo, quadro, l / 2 - pm / 2, 0)
      peca(l, pm, fundo, quadro, 0, h - pm)
      peca(l, pm, fundo, quadro, 0, 0)
      // Peitoril de pedra, saindo um pouco para dentro e para fora.
      if (base > 0) peca(l + 0.1, 0.025, e + 0.07, materialPeitoril, 0, -0.025, 0, 0.004)
      // Folhas de correr (uma a cada ~1 m), cada uma com seu perfil, alternando os trilhos.
      const folhas = Math.max(2, Math.round(l / 1))
      const vaoL = l - pm * 2
      const vaoH = h - pm * 2
      const sobre = 0.04
      const fl = vaoL / folhas + sobre
      const pf = 0.04
      for (let i = 0; i < folhas; i++) {
        const x = -vaoL / 2 + fl / 2 + (i * (vaoL - fl)) / (folhas - 1)
        const lado = i % 2 ? -1 : 1
        const z = lado * 0.018
        peca(pf, vaoH, 0.03, quadro, x - fl / 2 + pf / 2, pm, z, 0.002)
        peca(pf, vaoH, 0.03, quadro, x + fl / 2 - pf / 2, pm, z, 0.002)
        peca(fl, pf, 0.03, quadro, x, pm, z, 0.002)
        peca(fl, pf, 0.03, quadro, x, pm + vaoH - pf, z, 0.002)
        peca(fl - pf * 2 + 0.01, vaoH - pf * 2 + 0.01, 0.006, materialVidro, x, pm + pf - 0.005, z, 0)
        // Puxador no perfil de fora da folha.
        peca(0.012, 0.12, 0.012, materialMacaneta, x - lado * (fl / 2 - pf / 2), pm + vaoH / 2 - 0.06, z + lado * 0.021, 0.004)
      }
      // Luz do dia entrando por esta janela (vista de dentro).
      const c = escalar(soma(a, b), 0.5)
      const yMeio = ((base + topo) / 2) * M
      this.janelasLuz.push({
        centro: new THREE.Vector3((c.x - normal.x * 2) * M, yMeio, (c.y - normal.y * 2) * M),
        dentro: new THREE.Vector3((c.x - normal.x * 100) * M, yMeio, (c.y - normal.y * 100) * M),
        l,
        h,
      })
    }
    g.userData.casinha = true
    this.comodo.add(g)
    this.detalhes.push({ obj: g, normal: new THREE.Vector2(normal.x, normal.y), centro: new THREE.Vector2(centro.x * M, centro.y * M) })
  }

  // --- Acabamento -------------------------------------------------------------

  private materialParede(parede: number) {
    let m = this.materiaisParede.get(parede)
    if (!m) {
      m = comSujeira(new THREE.MeshStandardMaterial({ roughness: 0.95, emissive: '#c06a3f', emissiveIntensity: 0 }))
      // O realce da parede escolhida (emissive) é marcação de interface: a RA leva sem ele.
      m.userData.realce = true
      this.materiaisParede.set(parede, m)
      this.pintarParede(parede)
    }
    return m
  }

  private pintarParede(parede: number) {
    const m = this.materiaisParede.get(parede)
    if (!m) return
    const cor = this.acabamento ? corDaParede(this.acabamento, parede) : '#f3eee6'
    const papel = this.acabamento ? papelDaParede(this.acabamento, parede) : 'lisa'
    // Revestimento fotografado (quando já carregou), senão o desenhado em código. O ripado é montado com a foto da madeira.
    const composta = papel === 'ripado' ? ripadoFoto(cor) : null
    const f = composta ? null : foto(`parede-${papel}`)
    const mapa = composta ? composta.mapa : f ? this.texturaFoto(f, cor) : papel === 'lisa' ? null : this.texturaPapel(papel, cor)
    // O papel já vem desenhado na cor da parede.
    m.color.set(mapa ? '#ffffff' : cor)
    if (m.map !== mapa) {
      if (!m.map !== !mapa) m.needsUpdate = true
      m.map = mapa
    }
    let normal: THREE.Texture
    let rugosidade: THREE.Texture
    if (composta) {
      normal = composta.normal
      rugosidade = composta.rugosidade
      m.normalScale.setScalar(composta.relevo)
      m.roughness = composta.aspereza
    } else if (f) {
      normal = f.normal
      rugosidade = f.aspereza
      normal.anisotropy = rugosidade.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
      m.normalScale.setScalar(f.config.relevo)
      m.roughness = f.config.aspereza
    } else {
      // Relevo e brilho tirados do desenho (a pintura lisa ganha o granulado do rolo).
      const fonte = mapa ? (mapa.image as HTMLCanvasElement) : desenhoReboco()
      const relevo = mapasDeRelevo(fonte, relevoPapel[papel] ?? relevoPapel.lisa)
      const repete = mapa ? mapa.repeat.x : 1 / 0.6
      relevo.normal.repeat.setScalar(repete)
      relevo.rugosidade.repeat.setScalar(repete)
      normal = relevo.normal
      rugosidade = relevo.rugosidade
      m.normalScale.setScalar(1)
      m.roughness = 1
    }
    if (m.normalMap !== normal || m.roughnessMap !== rugosidade) {
      m.normalMap = normal
      m.roughnessMap = rugosidade
      m.bumpMap = null
      m.needsUpdate = true
    }
    m.emissiveIntensity = parede === this.paredeDestacada ? 0.28 : 0
    m.userData.sujeira.value = this.planta?.fachada ? 1 : 0
    m.userData.topo.value = (this.planta?.peDireito ?? 300) * M
  }

  /** Foto do revestimento retingida na cor (guardada junto com os papéis, e liberada do mesmo jeito). */
  private texturaFoto(f: Foto, cor: string) {
    const chave = `foto${f.cor.src}${cor}`
    let t = this.texturasPapel.get(chave)
    if (!t) {
      t = new THREE.CanvasTexture(fotoNaCor(f, cor))
      t.colorSpace = THREE.SRGBColorSpace
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.setScalar(1 / f.config.metros)
      t.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
      this.texturasPapel.set(chave, t)
    }
    return t
  }

  private texturaPapel(papel: Acabamento['papel'], cor: string) {
    const chave = `${papel}${cor}`
    let t = this.texturasPapel.get(chave)
    if (!t) {
      t = new THREE.CanvasTexture(desenharPapel(papel, cor))
      t.colorSpace = THREE.SRGBColorSpace
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.setScalar(1 / tamanhoPapel[papel])
      t.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
      this.texturasPapel.set(chave, t)
    }
    return t
  }

  definirAcabamento(a: Acabamento) {
    this.marcar()
    this.acabamento = a
    for (const parede of this.materiaisParede.keys()) this.pintarParede(parede)
    // Libera os papéis que nenhuma parede usa mais.
    const emUso = new Set([...this.materiaisParede.values()].map((m) => m.map))
    // (As montadas a partir das fotos ficam guardadas em `texturasCompostas`, fora desta lista.)
    for (const [chave, t] of this.texturasPapel)
      if (!emUso.has(t)) {
        t.dispose()
        this.texturasPapel.delete(chave)
      }

    this.atualizarRodapes()
    this.materialEsquadria.color.set(a.esquadrias)
    const porta = coresPorta.find((c) => c.hex === a.portas)
    // Madeira fotografada (veio vertical, na escala real da folha da porta), senão o desenho.
    const madeiraFoto = porta?.textura === 'madeira' ? texturaFotoNaCor('movel-madeira', a.portas) : null
    const madeira = madeiraFoto?.mapa ?? (porta?.textura ? textura(porta.textura, a.portas) : null)
    this.materialPorta.color.set(madeira ? '#ffffff' : a.portas)
    const veio = madeiraFoto?.foto.normal ?? null
    if (this.materialPorta.map !== madeira || this.materialPorta.normalMap !== veio) {
      this.materialPorta.map = madeira
      this.materialPorta.normalMap = veio
      this.materialPorta.normalScale.setScalar(0.6)
      this.materialPorta.needsUpdate = true
    }

    // Na fachada, o cimento vira placas de concreto com grama nas juntas.
    const placas = this.planta?.fachada && a.piso === 'cimento' ? placasComGrama(a.corPiso, COR_GRAMA) : null
    const fp = foto(`piso-${a.piso}`)
    const piso = `${a.piso}${a.corPiso}${fp ? 'foto' : ''}${placas ? 'placas' : ''}`
    if (piso === this.pisoAtual) return
    this.pisoAtual = piso
    // Libera os mapas do piso anterior. Os das fotos e das placas são compartilhados: só os gerados aqui.
    if (!this.pisoPlacas) this.materialPiso.map?.dispose()
    if (!this.pisoComFoto && !this.pisoPlacas) {
      this.materialPiso.normalMap?.dispose()
      this.materialPiso.roughnessMap?.dispose()
    }
    this.pisoPlacas = !!placas
    this.pisoComFoto = !!fp
    if (placas) {
      Object.assign(this.materialPiso, { map: placas.mapa, normalMap: placas.normal, roughnessMap: placas.rugosidade, roughness: placas.aspereza })
      this.materialPiso.normalScale.setScalar(placas.relevo)
      this.materialPiso.color.set('#ffffff')
      this.materialPiso.clearcoat = 0
      this.materialPiso.sheen = 0
      this.materialPiso.needsUpdate = true
      return
    }
    const mapaPiso = new THREE.CanvasTexture(fp ? fotoNaCor(fp, a.corPiso) : desenharPiso(a.piso, a.corPiso))
    mapaPiso.colorSpace = THREE.SRGBColorSpace
    mapaPiso.wrapS = mapaPiso.wrapT = THREE.RepeatWrapping
    mapaPiso.repeat.setScalar(1 / (fp ? fp.config.metros : tamanhoPiso[a.piso]))
    mapaPiso.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    this.materialPiso.map = mapaPiso
    if (fp) {
      fp.normal.anisotropy = fp.aspereza.anisotropy = mapaPiso.anisotropy
      this.materialPiso.normalMap = fp.normal
      this.materialPiso.roughnessMap = fp.aspereza
      this.materialPiso.normalScale.setScalar(fp.config.relevo)
      this.materialPiso.roughness = fp.config.aspereza
    } else {
      const relevoP = mapasDeRelevo(mapaPiso.image as HTMLCanvasElement, relevoPiso[a.piso] ?? { forca: 0.5, aspereza: asperezaPiso[a.piso] })
      relevoP.normal.repeat.copy(mapaPiso.repeat)
      relevoP.rugosidade.repeat.copy(mapaPiso.repeat)
      relevoP.normal.anisotropy = relevoP.rugosidade.anisotropy = mapaPiso.anisotropy
      this.materialPiso.normalMap = relevoP.normal
      this.materialPiso.roughnessMap = relevoP.rugosidade
      this.materialPiso.normalScale.setScalar(1)
      this.materialPiso.roughness = 1
    }
    // Verniz/polimento por cima: o piso polido reflete o ambiente e as janelas.
    const verniz = vernizPiso[a.piso] ?? vernizPiso.cimento
    this.materialPiso.clearcoat = verniz.clearcoat
    this.materialPiso.clearcoatRoughness = verniz.aspereza
    this.materialPiso.sheen = a.piso === 'carpete' ? 1 : 0
    this.materialPiso.sheenRoughness = 0.8
    this.materialPiso.sheenColor.set(a.corPiso).lerp(new THREE.Color('#ffffff'), 0.3)
    this.materialPiso.needsUpdate = true
  }

  /** Realça a parede que está sendo pintada. */
  destacarParede(parede: number | null) {
    this.marcar()
    const antes = this.paredeDestacada
    this.paredeDestacada = parede
    if (antes != null) this.pintarParede(antes)
    if (parede != null) this.pintarParede(parede)
  }

  // --- Móveis ----------------------------------------------------------------

  definirItens(itens: Item[]) {
    const ids = new Set(itens.map((i) => i.id))
    for (const [id, o] of this.objetos) {
      if (ids.has(id)) continue
      this.cena.remove(o.grupo)
      this.objetos.delete(id)
      if (this.selecionado === id) this.selecionar(null)
    }

    for (const item of itens) {
      const movel = buscarMovel(item.slug) ?? null
      const peca = movel ? null : (buscarPeca(item.slug) ?? null)
      if (!movel?.modelo && !peca) continue
      let o = this.objetos.get(item.id)
      if (!o) {
        o = this.criarObjeto(item, movel, peca)
        this.objetos.set(item.id, o)
      }
      const corMudou = o.item.cor !== item.cor
      o.item = item
      if (corMudou && o.modelo && movel) aplicarCor(o.modelo, movel, item.cor)
      if (peca && o.assinatura !== assinaturaPeca(item)) this.montarPeca(o, peca)
      const arrastado = this.arraste && (this.arraste.id === item.id || this.arraste.carona.some((c) => c.o === o))
      if (!arrastado && item.x != null && item.y != null) o.grupo.position.set(item.x * M, (item.elevacao ?? 0) * M, item.y * M)
      o.grupo.rotation.y = (-item.giro * Math.PI) / 180
      o.grupo.visible = item.x != null
      // Girar perto da parede (ou encolher o cômodo) pode deixar o móvel atravessando: empurra para dentro.
      if (!arrastado && item.x != null) this.encaixar(o)
    }
    this.atualizarSituacoes()
  }

  private criarObjeto(item: Item, movel: Movel | null, peca: Peca | null): Objeto {
    const grupo = new THREE.Group()
    grupo.userData.id = item.id
    grupo.visible = false
    const piso = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false }),
    )
    piso.position.y = 0.004
    piso.userData.id = item.id
    const borda = new THREE.LineLoop(retangulo(0.5, 0.5), new THREE.LineBasicMaterial())
    const folga = new THREE.LineLoop(retangulo(0.5, 0.5), new THREE.LineDashedMaterial({ dashSize: 0.08, gapSize: 0.06 }))
    borda.position.y = folga.position.y = 0.006
    piso.userData.helper = borda.userData.helper = folga.userData.helper = true
    grupo.add(piso, borda, folga)
    this.cena.add(grupo)

    const o: Objeto = {
      item,
      movel,
      peca,
      assinatura: '',
      carga: Promise.resolve(),
      grupo,
      modelo: null,
      toque: null,
      meia: null,
      altura: 0,
      piso,
      borda,
      folga,
    }

    if (peca) {
      this.montarPeca(o, peca)
      return o
    }

    o.carga = carregar(movel!.modelo!.src)
      .then((gltf) => {
        if (!this.vivo || this.objetos.get(item.id) !== o) return
        const modelo = gltf.scene.clone(true)
        modelo.traverse((n) => {
          const malha = n as THREE.Mesh
          if (!malha.isMesh) return
          malha.material = Array.isArray(malha.material) ? malha.material.map((m) => m.clone()) : malha.material.clone()
          malha.castShadow = true
          malha.receiveShadow = true
        })
        const box = new THREE.Box3().setFromObject(modelo)
        const tam = box.getSize(new THREE.Vector3())
        const centro = box.getCenter(new THREE.Vector3())
        modelo.position.set(-centro.x, -box.min.y, -centro.z)
        aplicarCor(modelo, movel!, o.item.cor)
        this.instalarModelo(o, modelo, tam)
      })
      .catch(() => {})
    return o
  }

  /** Monta (ou remonta, quando mudam medidas e cores) uma peça de ambientação. */
  private montarPeca(o: Objeto, peca: Peca) {
    const medidas = o.item.medidas ?? peca.medidas
    o.assinatura = assinaturaPeca(o.item)
    if (o.modelo) {
      o.grupo.remove(o.modelo)
      this.liberarReflexos(o.modelo)
      descartarPeca(o.modelo)
    }
    if (o.toque) {
      o.grupo.remove(o.toque)
      o.toque.geometry.dispose()
    }
    const modelo = criarPeca(peca.slug, medidas, o.item.cores)
    this.instalarModelo(o, modelo, new THREE.Vector3(medidas.l * M, Math.max(medidas.a, 2) * M, medidas.p * M))
  }

  /** Põe o modelo no grupo com a caixa de toque, a marcação no chão e um lugar livre, se ainda não tem. */
  private instalarModelo(o: Objeto, modelo: THREE.Object3D, tam: THREE.Vector3) {
    const { grupo, piso, borda, folga, item } = o
    const toque = new THREE.Mesh(new THREE.BoxGeometry(tam.x, tam.y, tam.z), new THREE.MeshBasicMaterial({ visible: false }))
    toque.position.y = tam.y / 2
    toque.userData.id = item.id
    toque.userData.helper = true
    // Quadros e TVs somem junto com a parede baixada na vista de cima: na RA, sempre à mostra.
    modelo.userData.casinha = true
    grupo.add(modelo, toque)
    this.reflexos(modelo)
    o.modelo = modelo
    o.toque = toque
    o.meia = { l: tam.x / M / 2, p: tam.z / M / 2 }
    o.altura = tam.y

    piso.scale.set(tam.x, 1, tam.z)
    borda.geometry.dispose()
    borda.geometry = retangulo(tam.x / 2, tam.z / 2)
    folga.geometry.dispose()
    folga.geometry = retangulo(tam.x / 2 + AREA_USO * M, tam.z / 2 + AREA_USO * M)
    folga.computeLineDistances()

    if (o.item.x == null || o.item.y == null) {
      const lugar = this.acharLugar(o)
      grupo.position.set(lugar.x * M, (o.item.elevacao ?? 0) * M, lugar.y * M)
      this.cb.aoPosicionar(item.id, lugar.x, lugar.y)
    } else {
      // A peça montada na hora chega aqui antes de `definirItens` posicionar o grupo.
      grupo.position.set(o.item.x * M, (o.item.elevacao ?? 0) * M, o.item.y * M)
      grupo.rotation.y = (-o.item.giro * Math.PI) / 180
      this.encaixar(o)
    }
    grupo.visible = true
    this.atualizarSituacoes()
  }

  private pegada(o: Objeto, x = o.grupo.position.x / M, y = o.grupo.position.z / M): Pegada | null {
    if (!o.meia) return null
    const base = o.grupo.position.y / M
    const rasteira = !!o.peca?.rasteira
    // Peças rasteiras (tapete, deck, piscina) não "batem" nos móveis em cima delas.
    const topo = rasteira ? base + 0.5 : base + o.altura / M
    return { x, y, meiaL: o.meia.l, meiaP: o.meia.p, giro: o.item.giro, base, topo, rasteira }
  }

  /** O móvel cabe entre as paredes em (x, y). Antes de o modelo carregar não há medida para testar. */
  private cabe(o: Objeto, x: number, y: number) {
    const p = this.pegada(o, x, y)
    if (!p || !this.geo) return true
    // Na fachada as paredes não limitam, mas a peça não sai do terreno (senão fica voando além do gramado).
    if (this.planta?.fachada) {
      const c = caixa(this.geo.contorno)
      const r = Math.max(p.meiaL, p.meiaP)
      return x - r >= c.x - ALCANCE_TERRENO && x + r <= c.x + c.largura + ALCANCE_TERRENO && y - r >= c.y - ALCANCE_TERRENO && y + r <= c.y + c.altura + ALCANCE_TERRENO
    }
    return cabeNasParedes(p, this.geo)
  }

  /** Anda de `de` em direção a `para` até onde as paredes deixam (`de` precisa caber). */
  private ateAParede(o: Objeto, de: Ponto, para: Ponto): Ponto {
    const ponto = (t: number) => ({ x: de.x + (para.x - de.x) * t, y: de.y + (para.y - de.y) * t })
    if (this.cabe(o, para.x, para.y)) return para
    let [ok, bate] = [0, 1]
    for (let i = 0; i < 14; i++) {
      const t = (ok + bate) / 2
      const p = ponto(t)
      if (this.cabe(o, p.x, p.y)) ok = t
      else bate = t
    }
    return ponto(ok)
  }

  /**
   * Destino do arraste sem atravessar parede: vai em linha reta até encostar e depois desliza
   * rente à parede no eixo que ainda tem espaço. Fora do cômodo (planta encolhida), anda livre.
   */
  private limitar(o: Objeto, de: Ponto, para: Ponto): Ponto {
    if (!this.cabe(o, de.x, de.y)) return para
    let p = this.ateAParede(o, de, para)
    p = this.ateAParede(o, p, { x: para.x, y: p.y })
    return this.ateAParede(o, p, { x: p.x, y: para.y })
  }

  /** Se o móvel atravessa uma parede, leva para o lugar mais próximo onde ele cabe inteiro. */
  private encaixar(o: Objeto) {
    const x = o.grupo.position.x / M
    const y = o.grupo.position.z / M
    if (this.cabe(o, x, y)) return
    const mover = (p: Ponto) => {
      o.grupo.position.x = p.x * M
      o.grupo.position.z = p.y * M
      this.cb.aoPosicionar(o.item.id, p.x, p.y)
    }
    // Fachada: peça que ficou fora do terreno (salva antes deste limite) volta para a beira dele.
    if (this.planta?.fachada && this.geo && o.meia) {
      const c = caixa(this.geo.contorno)
      const r = Math.max(o.meia.l, o.meia.p)
      const preso = (v: number, a: number, b: number) => Math.round(Math.min(b + ALCANCE_TERRENO - r, Math.max(a - ALCANCE_TERRENO + r, v)))
      return mover({ x: preso(x, c.x, c.x + c.largura), y: preso(y, c.y, c.y + c.altura) })
    }
    // Começa de 1 cm: o arraste para rente à parede e o arredondamento ao salvar pode passar um pouquinho.
    for (let r = 1; r <= 150; r += r < 5 ? 1 : 5) {
      const passos = Math.max(8, Math.round((2 * Math.PI * r) / 5))
      for (let i = 0; i < passos; i++) {
        const a = (i / passos) * 2 * Math.PI
        const p = { x: Math.round(x + Math.cos(a) * r), y: Math.round(y + Math.sin(a) * r) }
        if (this.cabe(o, p.x, p.y)) return mover(p)
      }
    }
    // Longe demais do cômodo: procura um lugar do zero.
    const lugar = this.acharLugar(o)
    if (this.cabe(o, lugar.x, lugar.y)) mover(lugar)
  }

  /** Altura (cm) onde o móvel fica se for solto em (x, y): no tampo do apoio mais alto embaixo dele, ou no chão. */
  private alturaDeApoio(o: Objeto, x: number, y: number, ignorar: Objeto[]) {
    const minha = o.meia ? o.meia.l * o.meia.p : 0
    let altura = 0
    for (const apoio of this.objetos.values()) {
      const serveDeApoio = apoio.movel?.modelo?.apoio || apoio.peca?.apoio
      if (apoio === o || ignorar.includes(apoio) || !serveDeApoio || !apoio.grupo.visible) continue
      const p = this.pegada(apoio)
      // Só apoia o que é menor que o tampo (uma mesa não sobe em cima de uma mesinha).
      if (p && p.meiaL * p.meiaP > minha && dentroDaPegada({ x, y }, p)) altura = Math.max(altura, p.topo)
    }
    return altura
  }

  /** Procura, a partir do centro do cômodo, o primeiro lugar onde o móvel cabe com folga. */
  private acharLugar(o: Objeto): Ponto {
    const geo = this.geo!
    const c = caixa(geo.contorno)
    const centro = { x: c.x + c.largura / 2, y: c.y + c.altura / 2 }
    const outras = this.pegadasExceto(o.item.id)
    const candidatos: Ponto[] = []
    // Na fachada, as peças vão do lado de fora da casa.
    const fora = !!this.planta?.fachada
    const m = fora ? CALCADA + 200 : 0
    for (let x = c.x - m; x <= c.x + c.largura + m; x += 15)
      for (let y = c.y - m; y <= c.y + c.altura + m; y += 15)
        if (dentro({ x, y }, geo.contorno) !== fora) candidatos.push({ x, y })
    candidatos.sort((a, b) => comprimento(sub(a, centro)) - comprimento(sub(b, centro)))
    let apertado: Ponto | null = null
    for (const p of candidatos) {
      const s = situacao(this.pegada(o, p.x, p.y)!, outras, geo, this.portas, fora)
      if (s === 'livre') return p
      if (s === 'apertado') apertado ??= p
    }
    return apertado ?? candidatos[0] ?? centro
  }

  private pegadasExceto(id: string) {
    return [...this.objetos.values()]
      .filter((o) => o.item.id !== id && o.grupo.visible)
      .map((o) => this.pegada(o))
      .filter((p): p is Pegada => !!p)
  }

  private atualizarSituacoes() {
    // Toda mudança nos móveis e na planta passa por aqui: redesenha e refaz a sombra.
    this.marcar(true)
    if (!this.geo) return
    const novas: Record<string, Situacao> = {}
    for (const o of this.objetos.values()) {
      const p = this.pegada(o)
      if (!p || !o.grupo.visible) continue
      const s = situacao(p, this.pegadasExceto(o.item.id), this.geo, this.portas, !!this.planta?.fachada)
      novas[o.item.id] = s
      const cor = new THREE.Color(coresSituacao[s])
      const ativo = o.item.id === this.selecionado
      // A marcação no chão só aparece no móvel escolhido ou com a área de uso ligada (o ambiente pronto fica limpo).
      const marcar = ativo || this.mostrarFolga
      o.piso.material.color.copy(cor)
      o.piso.material.opacity = marcar ? (ativo ? 0.38 : 0.2) : 0
      o.borda.visible = marcar
      o.borda.material.color.copy(cor)
      o.folga.material.color.copy(cor)
      o.folga.visible = marcar && p.base <= 0 && !p.rasteira
    }
    if (JSON.stringify(novas) !== JSON.stringify(this.situacoes)) {
      this.situacoes = novas
      this.cb.aoSituacoes(novas)
    }
  }

  selecionar(id: string | null) {
    if (this.selecionado === id) return
    this.selecionado = id
    this.situacoes = {}
    this.atualizarSituacoes()
  }

  definirAreaUso(mostrar: boolean) {
    this.mostrarFolga = mostrar
    this.situacoes = {}
    this.atualizarSituacoes()
  }

  // --- Câmera ----------------------------------------------------------------

  definirModo(modo: Modo) {
    this.modo = modo
    this.controles3d.enabled = modo === '3d'
    this.controlesPlanta.enabled = modo === 'planta'
    this.controlesDentro.enabled = modo === 'dentro'
    this.interior.visible = modo === 'dentro'
    this.aplicarFundo()
    this.caminhada = null
    this.marcar(true)
    this.centralizar()
  }

  get modoAtual() {
    return this.modo
  }

  private get camera() {
    return this.modo === '3d' ? this.camera3d : this.modo === 'dentro' ? this.cameraDentro : this.cameraPlanta
  }

  private get controles() {
    return this.modo === '3d' ? this.controles3d : this.modo === 'dentro' ? this.controlesDentro : this.controlesPlanta
  }

  /** Põe a câmera no ponto de vista do ambiente (ou num canto, olhando para o meio). */
  private entrar() {
    const { geo, planta } = this
    if (!geo || !planta) return
    const c = caixa(geo.contorno)
    const meio = { x: c.x + c.largura / 2, y: c.y + c.altura / 2 }
    let de = planta.vista?.de ?? { x: c.x + c.largura * 0.86, y: c.y + c.altura * 0.88 }
    if (!dentro(de, geo.contorno)) de = meio
    const para = planta.vista?.para ?? { ...meio, h: 110 }
    const olhos = Math.min(OLHOS, planta.peDireito - 30)
    this.cameraDentro.position.set(de.x * M, olhos * M, de.y * M)
    // O alvo fica a 1 cm, na direção do ponto de interesse: a câmera gira em volta de si mesma.
    const dir = new THREE.Vector3(para.x * M, ((para as { h?: number }).h ?? 110) * M, para.y * M).sub(this.cameraDentro.position).normalize()
    this.controlesDentro.target.copy(this.cameraDentro.position).addScaledVector(dir, 0.01)
    this.controlesDentro.update()
  }

  /** Anda na vista de dentro: `frente` e `lado` em metros, relativos para onde a câmera olha. */
  andar(frente: number, lado = 0) {
    if (this.modo !== 'dentro') return
    const olhar = new THREE.Vector3().subVectors(this.controlesDentro.target, this.cameraDentro.position).setY(0).normalize()
    const direita = new THREE.Vector3(-olhar.z, 0, olhar.x)
    const ate = (this.caminhada?.ate ?? this.cameraDentro.position).clone().addScaledVector(olhar, frente).addScaledVector(direita, lado)
    this.caminharAte(ate)
  }

  private caminharAte(ate: THREE.Vector3) {
    const geo = this.geo
    if (!geo) return
    const p = { x: ate.x / M, y: ate.z / M }
    // Não atravessa parede: o destino precisa estar dentro, longe das paredes.
    const longe = geo.paredes.every((w) => {
      const ab = sub(w.b, w.a)
      const t = Math.max(0, Math.min(1, ((p.x - w.a.x) * ab.x + (p.y - w.a.y) * ab.y) / (w.comprimento ** 2 || 1)))
      return comprimento(sub(p, soma(w.a, escalar(ab, t)))) > FOLGA_ANDAR
    })
    if (!this.planta?.fachada && (!dentro(p, geo.contorno) || !longe)) return
    this.caminhada = { de: this.cameraDentro.position.clone(), ate: ate.setY(this.cameraDentro.position.y) }
  }

  private aoToqueDuplo = (e: MouseEvent) => {
    if (this.modo !== 'dentro') return
    const ponto = this.pontoNoChao(e as PointerEvent)
    if (!ponto) return
    // Para um pouco antes do ponto tocado, para não ficar em cima do que está lá.
    const cam = this.cameraDentro.position
    const dir = new THREE.Vector3(ponto.x - cam.x, 0, ponto.z - cam.z)
    const dist = Math.max(0, dir.length() - 0.5)
    this.caminharAte(cam.clone().addScaledVector(dir.normalize(), dist))
  }

  private aoRolar = (e: WheelEvent) => {
    if (this.modo !== 'dentro') return
    e.preventDefault()
    this.andar(-Math.sign(e.deltaY) * 0.35)
  }

  private aoTecla = (e: KeyboardEvent) => {
    const alvo = e.target as HTMLElement | null
    if (this.modo !== 'dentro' || alvo?.closest('input, textarea, select')) return
    const k = e.key.toLowerCase()
    if (!['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) return
    e.preventDefault()
    if (e.type === 'keydown') this.teclas.add(k)
    else this.teclas.delete(k)
  }

  /** A cada quadro: teclas pressionadas e a caminhada até o destino. */
  private moverDentro() {
    if (this.modo !== 'dentro') return
    const t = this.teclas
    const frente = (t.has('w') || t.has('arrowup') ? 1 : 0) - (t.has('s') || t.has('arrowdown') ? 1 : 0)
    const lado = (t.has('d') || t.has('arrowright') ? 1 : 0) - (t.has('a') || t.has('arrowleft') ? 1 : 0)
    if (frente || lado) this.andar(frente * 0.06, lado * 0.06)
    const c = this.caminhada
    if (!c) return
    const cam = this.cameraDentro.position
    const passo = new THREE.Vector3().subVectors(c.ate, cam).multiplyScalar(0.14)
    cam.add(passo)
    this.controlesDentro.target.add(passo)
    if (passo.lengthSq() < 1e-7) this.caminhada = null
  }

  centralizar() {
    this.marcar(true)
    if (!this.geo || !this.planta) return
    const c = caixa(this.geo.contorno)
    const alvo = new THREE.Vector3((c.x + c.largura / 2) * M, 0, (c.y + c.altura / 2) * M)
    const { width, height } = this.renderer.domElement
    const aspecto = width / Math.max(1, height)

    if (this.modo === 'dentro') return this.entrar()
    if (this.modo === '3d') {
      const fachada = !!this.planta.fachada
      // Esfera que envolve o cômodo inteiro, com as paredes do fundo de pé.
      const raio = Math.hypot(Math.hypot(c.largura, c.altura) / 2, this.planta.peDireito * 0.55) * M
      const fovV = THREE.MathUtils.degToRad(this.camera3d.fov) / 2
      const fov = Math.min(fovV, Math.atan(Math.tan(fovV) * aspecto))
      const dist = (raio / Math.sin(fov)) * (fachada ? 0.95 : 1.02)
      // A fachada é vista de frente e mais de baixo, como quem chega pela rua.
      const dir = (fachada ? new THREE.Vector3(0.45, 0.32, 1) : new THREE.Vector3(0.55, 0.85, 1)).normalize()
      this.camera3d.position.copy(alvo).addScaledVector(dir, dist)
      this.controles3d.target.copy(alvo).setY(this.planta.peDireito * M * (fachada ? 0.45 : 0.15))
      this.controles3d.update()
    } else {
      const meiaA = Math.max((c.altura / 2) * M, ((c.largura / 2) * M) / aspecto) * 1.18
      Object.assign(this.cameraPlanta, { left: -meiaA * aspecto, right: meiaA * aspecto, top: meiaA, bottom: -meiaA, zoom: 1 })
      this.cameraPlanta.position.copy(alvo).setY(30)
      this.controlesPlanta.target.copy(alvo)
      this.cameraPlanta.updateProjectionMatrix()
      this.controlesPlanta.update()
    }
  }

  private redimensionar() {
    const { clientWidth: l, clientHeight: a } = this.container
    if (!l || !a) return
    this.marcar()
    const primeira = this.renderer.domElement.width === 300 && this.renderer.domElement.height === 150
    this.renderer.setSize(l, a)
    const px = this.renderer.getPixelRatio()
    this.composer?.setPixelRatio(px)
    this.composer?.setSize(l, a)
    this.camera3d.aspect = l / a
    this.camera3d.updateProjectionMatrix()
    this.cameraDentro.aspect = l / a
    this.cameraDentro.updateProjectionMatrix()
    const meiaA = (this.cameraPlanta.top - this.cameraPlanta.bottom) / 2
    Object.assign(this.cameraPlanta, { left: (-meiaA * l) / a, right: (meiaA * l) / a })
    this.cameraPlanta.updateProjectionMatrix()
    if (primeira) this.centralizar()
  }

  // --- Ponteiro --------------------------------------------------------------

  private raioDe(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    this.raio.setFromCamera(ndc, this.camera)
    return this.raio
  }

  private moveis(e: PointerEvent) {
    const alvos = [...this.objetos.values()].filter((o) => o.grupo.visible).flatMap((o) => [o.piso, ...(o.toque ? [o.toque] : [])])
    const acerto = this.raioDe(e).intersectObjects(alvos, false)[0]
    return (acerto?.object.userData.id as string | undefined) ?? null
  }

  private pontoNoChao(e: PointerEvent) {
    return this.raioDe(e).ray.intersectPlane(this.chao, new THREE.Vector3())
  }

  /** Móveis travados: arrastar sempre gira/move a vista, mesmo começando em cima de um móvel. */
  private travado = false

  travarMoveis(travar: boolean) {
    this.travado = travar
    if (travar && this.arraste) this.aoSoltar(new PointerEvent('pointerup'))
  }

  private aoPressionar = (e: PointerEvent) => {
    if (!e.isPrimary) return
    this.toque = { x: e.clientX, y: e.clientY }
    if (this.travado) return
    const id = this.moveis(e)
    if (!id) return
    const o = this.objetos.get(id)!
    const ponto = this.pontoNoChao(e)
    if (!ponto) return
    this.controles.enabled = false
    this.renderer.domElement.setPointerCapture(e.pointerId)
    // O que está apoiado em cima deste móvel vai junto.
    const minha = this.pegada(o)
    const carona = [...this.objetos.values()]
      .filter((c) => {
        const p = c !== o && minha && this.pegada(c)
        return !!p && !!minha && p.base > 0 && Math.abs(p.base - minha.topo) < 2 && dentroDaPegada(p, minha)
      })
      .map((c) => ({
        o: c,
        dx: c.grupo.position.x - o.grupo.position.x,
        dy: c.grupo.position.y - o.grupo.position.y,
        dz: c.grupo.position.z - o.grupo.position.z,
      }))
    this.arraste = { id, desvio: o.grupo.position.clone().sub(ponto), moveu: false, carona }
    this.selecionar(id)
    this.cb.aoSelecionar(id)
  }

  private aoMoverPonteiro = (e: PointerEvent) => {
    const a = this.arraste
    if (!a) {
      if (e.pointerType === 'mouse' && !e.buttons) this.renderer.domElement.style.cursor = this.moveis(e) ? 'grab' : ''
      return
    }
    if (!a.moveu && this.toque && Math.hypot(e.clientX - this.toque.x, e.clientY - this.toque.y) < 4) return
    a.moveu = true
    this.renderer.domElement.style.cursor = 'grabbing'
    const ponto = this.pontoNoChao(e)
    if (!ponto) return
    const o = this.objetos.get(a.id)!
    const destino = this.limitar(
      o,
      { x: o.grupo.position.x / M, y: o.grupo.position.z / M },
      { x: (ponto.x + a.desvio.x) / M, y: (ponto.z + a.desvio.z) / M },
    )
    const x = destino.x * M
    const z = destino.y * M
    const y = this.alturaDeApoio(o, destino.x, destino.y, a.carona.map((c) => c.o)) * M
    o.grupo.position.set(x, y, z)
    for (const c of a.carona) c.o.grupo.position.set(x + c.dx, y + c.dy, z + c.dz)
    this.atualizarSituacoes()
  }

  private aoSoltar = (e: PointerEvent) => {
    const a = this.arraste
    this.arraste = null
    this.controles.enabled = true
    if (a) {
      this.renderer.domElement.style.cursor = ''
      if (a.moveu) {
        const posicao = (m: Objeto) => ({
          x: Math.round(m.grupo.position.x / M),
          y: Math.round(m.grupo.position.z / M),
          elevacao: Math.round(m.grupo.position.y / M),
        })
        const o = this.objetos.get(a.id)!
        this.cb.aoMover(Object.fromEntries([o, ...a.carona.map((c) => c.o)].map((m) => [m.item.id, posicao(m)])))
      }
    } else if (this.toque && Math.hypot(e.clientX - this.toque.x, e.clientY - this.toque.y) < 4) {
      // Com os móveis travados, um toque (sem arrastar) num móvel ainda o seleciona.
      const tocado = this.travado ? this.moveis(e) : null
      if (tocado) {
        this.selecionar(tocado)
        this.cb.aoSelecionar(tocado)
        this.toque = null
        return
      }
      // Toque no fundo, sem girar: tira a seleção. Se foi numa parede, avisa (para pintar).
      this.selecionar(null)
      this.cb.aoSelecionar(null)
      const paredes = this.trechos.filter((t) => t.malha.visible).map((t) => t.malha)
      const acerto = this.raioDe(e).intersectObjects(paredes, false)[0]
      if (acerto) this.cb.aoTocarParede(acerto.object.userData.parede as number)
      else if (this.malhaPiso && this.raioDe(e).intersectObject(this.malhaPiso, false).length) this.cb.aoTocarPiso?.()
    }
    this.toque = null
  }

  // --- Quadro ----------------------------------------------------------------

  private sujo = true
  /** Carregando: a cena só começa a ser desenhada depois de `carregado` (ou `exibir`). */
  private aquecendo = true
  /** Último quadro desenhado sem oclusão de ambiente: falta o quadro "bonito" quando parar. */
  private faltaAO = false
  private ultimoMovimento = 0
  private chaveCasinha = ''

  /** Pede um novo quadro; `sombras`: algo mudou de lugar e o mapa de sombra precisa ser refeito. */
  private marcar(sombras = false) {
    this.sujo = true
    if (sombras) this.renderer.shadowMap.needsUpdate = true
  }

  /**
   * Só desenha quando algo muda. Em movimento (girar, andar, arrastar), desenha sem a oclusão de
   * ambiente, que é a parte cara; quando a câmera para, um quadro com ela.
   */
  private quadro = () => {
    // Enquanto carrega, não desenha: o primeiro quadro compilaria todos os shaders de uma vez e travaria a página.
    if (this.aquecendo) return
    this.moverDentro()
    const agora = performance.now()
    if (this.controles.update() || this.caminhada || this.arraste?.moveu) {
      this.sujo = true
      this.ultimoMovimento = agora
    }
    const parado = agora - this.ultimoMovimento > 200
    if (parado && this.faltaAO) this.sujo = true
    if (!this.sujo) return
    this.sujo = false
    this.paredesDeCasinha()
    this.posicionarRotulo()
    this.desenhar(parado)
  }

  /** Com oclusão de ambiente nas vistas em perspectiva; a planta (ortográfica) vai direto. */
  private desenhar(comAO = true) {
    const camera = this.camera
    const ao = this.composer && this.passeRender && this.passeAO && camera !== this.cameraPlanta
    if (ao && comAO) {
      this.passeRender!.camera = camera
      this.passeAO!.camera = camera
      this.composer!.render()
    } else this.renderer.render(this.cena, camera)
    this.faltaAO = !!ao && !comAO
  }

  /** Abaixa as paredes viradas para a câmera, como numa casinha de bonecas, para ver o cômodo por dentro. */
  private paredesDeCasinha() {
    const cam = new THREE.Vector2(this.camera3d.position.x, this.camera3d.position.z)
    const casinha = this.modo === '3d' && !this.planta?.fachada
    const baixas = new Set<number>()
    for (const d of this.detalhes) d.obj.visible = !(casinha && d.normal.dot(cam.clone().sub(d.centro)) > 0)
    for (const t of this.trechos) {
      const baixa = casinha && t.normal.dot(cam.clone().sub(t.centro)) > 0
      if (baixa) baixas.add(t.parede)
      if (t.verga) {
        t.malha.visible = !baixa
        continue
      }
      const altura = baixa ? Math.min(RODAPE, t.altura) : t.altura
      t.malha.scale.y = altura / t.altura
      t.malha.position.y = (altura / 2) * M
    }
    this.pecasDeParede(baixas)
    const chave = [...baixas].sort().join(',') + this.modo
    if (chave !== this.chaveCasinha) {
      this.chaveCasinha = chave
      this.renderer.shadowMap.needsUpdate = true
    }
  }

  /** Quadros, TVs e cortinas vão junto com a parede em que estão encostados. */
  private pecasDeParede(baixas: Set<number>) {
    if (!this.geo) return
    for (const o of this.objetos.values()) {
      if (!o.peca?.naParede || !o.modelo) continue
      const p = { x: o.grupo.position.x / M, y: o.grupo.position.z / M }
      let perto = -1
      let menor = Infinity
      this.geo.paredes.forEach((w, i) => {
        const ab = sub(w.b, w.a)
        const t = Math.max(0, Math.min(1, ((p.x - w.a.x) * ab.x + (p.y - w.a.y) * ab.y) / (w.comprimento ** 2 || 1)))
        const d = comprimento(sub(p, soma(w.a, escalar(ab, t))))
        if (d < menor) [menor, perto] = [d, i]
      })
      o.modelo.visible = !(baixas.has(perto) && menor < 40)
    }
  }

  private posicionarRotulo() {
    if (!this.rotulo) return
    const o = this.selecionado ? this.objetos.get(this.selecionado) : null
    if (!o?.modelo || !o.grupo.visible) {
      this.rotulo.style.visibility = 'hidden'
      return
    }
    const p = o.grupo.position.clone().setY(o.grupo.position.y + o.altura + 0.12).project(this.camera)
    const { clientWidth: l, clientHeight: a } = this.container
    this.rotulo.style.visibility = p.z < 1 ? 'visible' : 'hidden'
    this.rotulo.style.transform = `translate(${((p.x + 1) / 2) * l}px, ${((1 - p.y) / 2) * a}px) translate(-50%, -100%)`
  }

  /** Espera todos os modelos entrarem na cena. */
  async pronto() {
    await Promise.all([...this.objetos.values()].map((o) => o.carga))
  }

  /**
   * Termina quando o ambiente está 100% pronto para ser visto: modelos na cena, fotos dos revestimentos e
   * acabamentos já aplicadas, luz de ambiente e paisagem carregadas e shaders compilados (senão o primeiro
   * giro da câmera engasga compilando).
   */
  async carregado() {
    await Promise.all([carregarAmbiente().catch(() => {}), carregarPaisagem().catch(() => {})])
    for (let i = 0; i < 6 && this.vivo; i++) {
      await this.pronto()
      await fotosCarregadas()
      // As fotos que chegam remontam as peças logo depois (ver `pararDeOuvirFotos`), e isso pode pedir outras.
      await new Promise((r) => setTimeout(r, 150))
      if (!carregandoFotos()) break
    }
    if (!this.vivo) return
    try {
      // Compila em paralelo (sem travar a página) as duas montagens de luz: vista de dentro (teto, spots e luz
      // das janelas) e de fora. Assim trocar de vista depois também não engasga.
      // No computador, parada, a cena é desenhada no buffer do pós-processamento (e o vidro, no da transmissão),
      // sem tone mapping; em movimento, direto na tela. Cada caso muda o shader: compila os dois, senão o primeiro
      // quadro de cada um recompila tudo de novo.
      const alvos = this.composer ? [this.composer.readBuffer, null] : [null]
      const dentro = this.interior.visible
      for (const v of [!dentro, dentro])
        for (const alvo of alvos) {
          this.interior.visible = v
          this.renderer.setRenderTarget(alvo)
          await this.renderer.compileAsync(this.cena, this.camera)
        }
      this.interior.visible = dentro
      this.renderer.setRenderTarget(null)
    } catch {
      // Sem compilação assíncrona: compila no primeiro quadro.
    } finally {
      this.exibir()
    }
    // Os primeiros quadros (com e sem oclusão de ambiente, e o mapa de sombra) ainda compilam alguns shaders
    // próprios do pós-processamento: desenha já, por trás da tela de carregamento, para a cena aparecer pronta.
    this.paredesDeCasinha()
    this.desenhar(false)
    this.desenhar(true)
    this.marcar(true)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  }

  /** Volta a desenhar (fim do carregamento, ou desistência de esperar por ele). */
  exibir() {
    this.aquecendo = false
    this.marcar(true)
  }

  /** Foto da vista atual (JPEG), sem a seleção. */
  capturar(qualidade = 0.9) {
    const antes = this.selecionado
    this.selecionar(null)
    if (this.rotulo) this.rotulo.style.visibility = 'hidden'
    this.paredesDeCasinha()
    this.desenhar()
    const url = this.renderer.domElement.toDataURL('image/jpeg', qualidade)
    this.selecionar(antes)
    return url
  }

  // --- Realidade aumentada -----------------------------------------------------

  /**
   * Andares (níveis) do ambiente, em metros. A planta de hoje tem um nível só; com mais de um, a RA
   * pergunta qual mostrar e leva só ele, com o piso dele em y = 0.
   */
  andares(): Andar[] {
    if (!this.planta) return []
    return [{ nome: 'Térreo', base: 0, altura: this.planta.peDireito * M }]
  }

  /**
   * Cópia do ambiente para a RA: piso, paredes e móveis como estão na tela (posição, giro, cor e
   * acabamento), sem nenhuma marcação de interface e sem os efeitos da câmera (paredes baixadas na vista
   * de cima voltam inteiras). Em metros, centralizada em x/z e com o piso do andar em y = 0.
   * Nada da cena da tela é alterado: a cópia compartilha geometrias e materiais, só lendo deles.
   */
  async montarParaRA(andar = 0, { semCorPorVertice = false } = {}): Promise<THREE.Group> {
    // Espera os modelos (um que falhou fica de fora, sem travar a RA) e as fotos dos revestimentos.
    await Promise.allSettled([...this.objetos.values()].map((o) => o.carga))
    await fotosCarregadas().catch(() => {})
    const niveis = this.andares()
    const nivel = niveis[andar] ?? niveis[0] ?? { nome: '', base: 0, altura: Infinity }

    const raiz = new THREE.Group()
    const trocas: Trocas = { materiais: new Map(), texturas: new Map(), semCorPorVertice }
    const comodo = copiarParaRA(this.comodo, trocas)
    if (comodo) raiz.add(comodo)
    for (const o of this.objetos.values()) {
      if (!o.grupo.visible || !o.modelo) continue
      const copia = copiarParaRA(o.grupo, trocas)
      if (copia) raiz.add(copia)
    }
    // Some o que está escondido de verdade (rodapé sob azulejo, móvel sem lugar): não entra na conta da caixa.
    const escondidos: THREE.Object3D[] = []
    raiz.traverse((n) => {
      if (!n.visible) escondidos.push(n)
    })
    for (const n of escondidos) n.removeFromParent()
    raiz.updateMatrixWorld(true)

    // Com mais de um andar, só o escolhido: o que começa dentro da faixa de altura dele.
    if (niveis.length > 1)
      for (const filho of [...raiz.children]) {
        const min = new THREE.Box3().setFromObject(filho).min.y
        if (min < nivel.base - 0.05 || min >= nivel.base + nivel.altura - 0.05) filho.removeFromParent()
      }

    // Fachada: gramado em volta da calçada e a luz do sol e do céu assada nas superfícies (na RA quem ilumina
    // é o celular, com luz de estúdio: sem isso a casa vira maquete).
    if (this.planta?.fachada && this.geo) {
      const gramado = this.gramadoParaRA(this.geo, trocas)
      if (gramado) raiz.add(gramado)
      const alvos: THREE.Mesh[] = []
      raiz.traverse((n) => {
        if ((n as THREE.Mesh).isMesh && n.userData.assar) alvos.push(n as THREE.Mesh)
      })
      const daTela = new Map([...trocas.materiais].map(([tela, ra]) => [ra, tela]))
      try {
        assarSuperficies(this.renderer, raiz, alvos, (m) => daTela.get(m) ?? m, leve() ? 3072 : 4096)
      } catch (e) {
        // Sem a luz assada a RA continua funcionando (como antes).
        console.warn('Luz assada da RA falhou', e)
      }
    }
    raiz.traverse((n) => delete n.userData.assar)

    const c = new THREE.Box3().setFromObject(raiz)
    raiz.position.set(-(c.min.x + c.max.x) / 2, -nivel.base, -(c.min.z + c.max.z) / 2)
    const embrulho = new THREE.Group()
    embrulho.name = 'ambiente'
    embrulho.add(raiz)
    embrulho.updateMatrixWorld(true)
    return embrulho
  }

  /**
   * Gramado da RA: uma faixa de ~2,6 m em volta da calçada, com a borda irregular (canteiro), para a casa não
   * ficar solta em cima do chão de verdade. Na tela o gramado é "infinito" e não vai para a RA.
   */
  private gramadoParaRA(geo: Geometria, trocas: Trocas) {
    // Sem a foto da grama ainda, fica sem o gramado (a RA espera as fotos antes; é só por garantia).
    if (!texturaFotoNaCor('grama', COR_GRAMA)) return null
    const calcada = expandir(geo.contorno, CALCADA, geo.sentido)
    const c = caixa(calcada)
    const cx = c.x + c.largura / 2
    const cy = c.y + c.altura / 2
    const a = c.largura / 2 + 260
    const b = c.altura / 2 + 260
    const borda: Ponto[] = []
    for (let i = 0; i < 160; i++) {
      const t = (i / 160) * Math.PI * 2
      const [co, se] = [Math.cos(t), Math.sin(t)]
      // Retângulo de cantos bem arredondados (superelipse), com a borda ondulando um pouco.
      const r = (Math.abs(co) ** 6 / a ** 6 + Math.abs(se) ** 6 / b ** 6) ** (-1 / 6)
      const onda = 1 + 0.03 * Math.sin(t * 5 + 1) + 0.02 * Math.sin(t * 13 + 2)
      borda.push({ x: cx + co * r * onda, y: cy + se * r * onda })
    }
    const forma = formaDe(borda)
    forma.holes.push(new THREE.Path(formaDe(calcada).getPoints()))
    const malha = new THREE.Mesh(new THREE.ShapeGeometry(forma), materialParaRA(this.materialGrama, trocas))
    malha.rotation.x = -Math.PI / 2
    malha.position.y = -0.003
    malha.receiveShadow = true
    malha.userData.assar = true
    return malha
  }

  destruir() {
    this.vivo = false
    this.renderer.setAnimationLoop(null)
    this.observador.disconnect()
    this.pararDeOuvirFotos()
    this.controles3d.dispose()
    this.controlesPlanta.dispose()
    const el = this.renderer.domElement
    el.removeEventListener('pointerdown', this.aoPressionar)
    el.removeEventListener('pointermove', this.aoMoverPonteiro)
    el.removeEventListener('pointerup', this.aoSoltar)
    el.removeEventListener('pointercancel', this.aoSoltar)
    el.removeEventListener('dblclick', this.aoToqueDuplo)
    el.removeEventListener('wheel', this.aoRolar)
    window.removeEventListener('keydown', this.aoTecla)
    window.removeEventListener('keyup', this.aoTecla)
    this.controlesDentro.dispose()
    this.composer?.dispose()
    this.passeAO?.dispose()
    this.texturasPapel.forEach((t) => t.dispose())
    for (const o of this.objetos.values())
      if (o.peca && o.modelo) {
        this.liberarReflexos(o.modelo)
        descartarPeca(o.modelo)
      }
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    el.remove()
  }
}

const assinaturaPeca = (i: Item) => JSON.stringify([i.medidas, i.cores])

/** Um nível do ambiente, em metros: onde fica o piso dele e a altura até o próximo. */
export type Andar = { nome: string; base: number; altura: number }

/** Espelho na RA: o de verdade (Reflector) renderiza a cena da tela e não exporta; vira metal polido. */
const materialEspelhoRA = new THREE.MeshStandardMaterial({ color: '#d9dcdc', metalness: 1, roughness: 0.04 })

const slotsDeTextura = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap'] as const

/**
 * Material que exporta bem para glTF (e vira USDZ no iPhone): MeshStandard/MeshPhysical, sem o realce
 * de seleção, sem vidro por transmissão (o Quick Look não tem: vira vidro transparente simples) e sem
 * textura que ainda não carregou.
 */
function materialParaRA(m: THREE.Material, trocas: Trocas): THREE.Material {
  const pronto = trocas.materiais.get(m)
  if (pronto) return pronto
  let novo: THREE.MeshStandardMaterial
  const padrao = m as THREE.MeshStandardMaterial
  if (padrao.isMeshStandardMaterial) {
    const fisico = m as THREE.MeshPhysicalMaterial
    const realce = padrao.userData.realce && padrao.emissiveIntensity > 0
    const vidro = fisico.isMeshPhysicalMaterial && fisico.transmission > 0
    // Cópia sempre: as texturas trocam pela versão em JPEG (o material da tela fica como está).
    novo = padrao.clone()
    if (realce) novo.emissiveIntensity = 0
    if (vidro) Object.assign(novo, { transmission: 0, transparent: true, opacity: 0.18, depthWrite: false })
  } else {
    // Básico, Lambert, Phong...: o que der para aproveitar (cor, textura, transparência).
    const o = m as THREE.MeshBasicMaterial
    novo = new THREE.MeshStandardMaterial({
      name: m.name,
      color: o.color ?? '#ffffff',
      map: o.map ?? null,
      transparent: m.transparent,
      opacity: m.opacity,
      side: m.side,
      roughness: 0.8,
    })
  }
  const comAlfa = novo.transparent || novo.alphaTest > 0
  for (const k of slotsDeTextura) {
    const t = novo[k]
    if (!t) continue
    if (!t.image) novo[k] = null
    // Só a cor de um material com transparência (e o alphaMap) precisam do canal alfa do PNG.
    else if (!(k === 'alphaMap' || (k === 'map' && comAlfa))) novo[k] = texturaJPEG(t, trocas)
  }
  // Só aspereza, sem metal: o GLTFExporter monta uma textura metal+aspereza nova para CADA material (dezenas de
  // cópias da mesma imagem, ~0,5 MB cada). Com metal 0 o canal de metal não conta (é multiplicado por 0):
  // usar a própria aspereza nos dois faz o arquivo levar essa imagem uma vez só, com a mesma aparência.
  if (novo.roughnessMap && !novo.metalnessMap && novo.metalness === 0) novo.metalnessMap = novo.roughnessMap
  trocas.materiais.set(m, novo)
  return novo
}

/**
 * A mesma textura, marcada para ir ao arquivo em JPEG. O GLTFExporter grava em PNG o que não diz o formato
 * (todos os pisos e revestimentos desenhados em canvas): um PNG de 1024 px tem 1 a 2 MB; o JPEG, 10x menos.
 */
function texturaJPEG(t: THREE.Texture, trocas: Trocas) {
  if (t.userData.mimeType === 'image/jpeg') return t
  let c = trocas.texturas.get(t)
  if (!c) {
    // Compartilha a imagem (source) com a original: nada é desenhado de novo.
    c = t.clone()
    c.userData = { ...t.userData, mimeType: 'image/jpeg' }
    trocas.texturas.set(t, c)
  }
  return c
}

/** O que já foi convertido nesta exportação: cada original vira uma cópia só (o arquivo não repete texturas). */
type Trocas = {
  materiais: Map<THREE.Material, THREE.Material>
  texturas: Map<THREE.Texture, THREE.Texture>
  /** iPhone: o Quick Look ignora a cor por vértice quando a malha tem material (ver `semCorDeVertice`). */
  semCorPorVertice: boolean
}

/**
 * Tira a cor por vértice da cópia e põe a média dela na cor do material. No iPhone, o USDZ leva a cor dos
 * vértices como `displayColor`, que o Quick Look ignora quando há material: os móveis do catálogo que têm
 * a cor (ou a sombra de cantos) nos vértices apareciam brancos. A média chega perto do que se vê.
 */
function semCorDeVertice(malha: THREE.Mesh, materiais: THREE.Material[]) {
  const geo = malha.geometry
  const cor = geo.getAttribute('color')
  if (!cor) return materiais
  const media = new THREE.Color(0, 0, 0)
  const n = cor.count
  for (let i = 0; i < n; i++) {
    media.r += cor.getX(i) / n
    media.g += cor.getY(i) / n
    media.b += cor.getZ(i) / n
  }
  // Geometria nova com os mesmos atributos (sem copiar nada), menos a cor.
  const nova = new THREE.BufferGeometry()
  nova.setIndex(geo.index)
  for (const [nome, atributo] of Object.entries(geo.attributes)) if (nome !== 'color') nova.setAttribute(nome, atributo)
  for (const g of geo.groups) nova.addGroup(g.start, g.count, g.materialIndex)
  nova.boundingBox = geo.boundingBox
  nova.boundingSphere = geo.boundingSphere
  malha.geometry = nova
  return materiais.map((m) => {
    const padrao = m as THREE.MeshStandardMaterial
    if (!m.vertexColors || !padrao.color) return m
    const c = padrao.clone()
    c.vertexColors = false
    c.color.multiply(media)
    return c
  })
}

/** Face de fora das paredes na RA: reboco liso claro. */
const materialExternoRA = new THREE.MeshStandardMaterial({ color: '#ece8e1', roughness: 0.92 })

/**
 * Cópia (clone) de `obj` e filhos para a RA, sem marcações de interface (`userData.helper`), luzes e
 * câmeras, desfazendo a vista de cima (paredes baixadas ou escondidas voltam inteiras).
 */
function copiarParaRA(obj: THREE.Object3D, trocas: Trocas): THREE.Object3D | null {
  const dados = obj.userData
  if (dados.helper || (obj as THREE.Light).isLight || (obj as THREE.Camera).isCamera) return null
  const malha = obj as THREE.Mesh
  let copia: THREE.Object3D
  if (dados.reflector) {
    copia = new THREE.Mesh(malha.geometry, materialEspelhoRA)
    copia.position.copy(obj.position)
    copia.quaternion.copy(obj.quaternion)
    copia.scale.copy(obj.scale)
  } else {
    // Sem os filhos: vêm um a um, filtrados.
    copia = obj.clone(false)
  }
  // O userData iria para o arquivo como "extras".
  // Só a marca das superfícies que levam a luz assada (paredes, piso, laje), tirada depois de assar.
  copia.userData = dados.assar || dados.parede != null ? { assar: true } : {}
  copia.name = obj.name
  if (dados.casinha) {
    copia.visible = true
    if (typeof dados.y === 'number') {
      copia.scale.y = 1
      copia.position.y = dados.y
    }
  }
  const copiaMalha = copia as THREE.Mesh
  if (copiaMalha.isMesh) {
    const lista = [copiaMalha.material].flat()
    // Malha invisível de propósito (caixa de toque): fora.
    if (lista.every((m) => !m.visible)) return null
    let novos = lista.map((m) => materialParaRA(m, trocas))
    if (trocas.semCorPorVertice) novos = semCorDeVertice(copiaMalha, novos)
    // Face de fora e as pontas (quinas e batentes dos vãos): reboco liso, sem o revestimento de dentro.
    if (typeof dados.faceExterna === 'number' && novos.length === 6)
      for (const i of [0, 1, dados.faceExterna]) novos[i] = materialExternoRA
    copiaMalha.material = Array.isArray(copiaMalha.material) ? novos : novos[0]
  }
  for (const filho of obj.children) {
    const c = copiarParaRA(filho, trocas)
    if (c) copia.add(c)
  }
  return copia
}
