/*
 * Área de lazer do Bellver em 3D, montada a partir das perspectivas do site (piscina, piscina indoor,
 * Social Gourmet, Garden Gourmet, Sports Bar, Fitness, Kids Club, Play, quadra, terraço de festas):
 * formas, materiais e móveis de cada espaço copiados das imagens.
 *
 * Em metros, frente (piscina) para +z. Pavilhão de 42 × 9 m no fundo (z de -16 a -7), com os espaços
 * internos lado a lado e fachada de vidro para o deck. Cada espaço é uma cena à parte; o que só ele tem
 * fica em src/lib/lazer/<id>.ts (aqui, o chão, o pavilhão, o paisagismo e a cerca em volta).
 */
import * as THREE from 'three'
import { assarLuz } from './assarLuz'
import { carregarModelosDe } from './bellverMoveis'
import {
  colocarMoveis,
  montarPlanta,
  Obra,
  pisaveis,
  pontosLivres,
  prepararFotos,
  teste,
  todas,
  type Cena3D,
  type DefPlanta,
  type Movel,
  type Ponto,
  type Rect,
  type Vao,
} from './bellverCena'
import { espacos, L, P, PAV_X, PAV_Z, pisoComFuros, type Ctx, type Detalhe } from './lazer/comum'
import fitness from './lazer/fitness'
import gourmet from './lazer/gourmet'
import indoor from './lazer/indoor'
import kids from './lazer/kids'
import piscina from './lazer/piscina'
import play from './lazer/play'
import quadra from './lazer/quadra'
import salao from './lazer/salao'
import sports from './lazer/sports'
import terraco from './lazer/terraco'

const detalhes: Record<IdAmbiente, Detalhe> = {
  piscina,
  indoor,
  salao,
  gourmet,
  sports,
  fitness,
  kids,
  terraco,
  play,
  quadra,
}

// --- Pavilhão -----------------------------------------------------------------------------------------

/** Vãos padrão de um espaço do pavilhão: vidro para o deck com porta no meio. */
const vaosPadrao = ([a, b]: readonly [number, number]): Vao[] => {
  const m = (a + b) / 2
  return [
    {
      eixo: 'z',
      pos: 9,
      de: a + 0.35,
      ate: m - 0.7,
      tipo: 'vidro',
      base: 0,
      topo: 2.9,
    },
    { eixo: 'z', pos: 9, de: m - 0.7, ate: m + 0.7, tipo: 'porta', topo: 2.4 },
    {
      eixo: 'z',
      pos: 9,
      de: m + 0.7,
      ate: b - 0.35,
      tipo: 'vidro',
      base: 0,
      topo: 2.9,
    },
  ]
}

function pavilhao(id: IdAmbiente): DefPlanta {
  const proprio = detalhes[id].vaos
  return {
    peDireito: 3.2,
    comodos: [
      {
        id: 'salao',
        nome: 'Social Gourmet',
        rects: [[0, 0, 8, 9]],
        piso: 'piso-social',
        grupo: 'salao',
      },
      {
        id: 'gourmet',
        nome: 'Garden Gourmet',
        rects: [[8, 0, 15, 9]],
        piso: 'piso-social',
        grupo: 'gourmet',
      },
      {
        id: 'sports',
        nome: 'Sports Bar',
        rects: [[15, 0, 22, 9]],
        piso: 'piso-quarto',
        grupo: 'sports',
      },
      {
        id: 'fitness',
        nome: 'Fitness',
        rects: [[22, 0, 29, 9]],
        piso: 'piso-borracha',
        grupo: 'fitness',
      },
      {
        id: 'kids',
        nome: 'Kids Club',
        rects: [[29, 0, 35, 9]],
        piso: 'piso-quarto',
        grupo: 'kids',
      },
      {
        id: 'indoor',
        nome: 'Piscina indoor',
        rects: [[35, 0, 42, 9]],
        piso: 'piso-externo',
        grupo: 'indoor',
        semPiso: true,
      },
    ],
    vaos: [
      ...Object.entries(espacos).flatMap(([k, r]) => (k === id && proprio ? proprio : vaosPadrao(r))),
      // Portas entre os espaços.
      ...[8, 15, 22, 29, 35].map((x) => ({
        eixo: 'x' as const,
        pos: x,
        de: 6.6,
        ate: 7.8,
        tipo: 'porta' as const,
        topo: 2.4,
      })),
      // Janelas altas no fundo (fitness) e vidro na ponta (piscina indoor), se o espaço não disse outros.
      ...(id === 'fitness' && proprio
        ? []
        : [
            {
              eixo: 'z' as const,
              pos: 0,
              de: 22.5,
              ate: 28.5,
              tipo: 'janela' as const,
              base: 1.9,
              topo: 2.8,
            },
          ]),
      ...(id === 'indoor' && proprio
        ? []
        : [
            {
              eixo: 'x' as const,
              pos: 42,
              de: 1,
              ate: 8,
              tipo: 'vidro' as const,
              base: 0,
              topo: 2.9,
            },
          ]),
    ],
    moveis: [],
  }
}

// --- Ambientes ----------------------------------------------------------------------------------------------

export type IdAmbiente = 'piscina' | 'salao' | 'gourmet' | 'sports' | 'fitness' | 'kids' | 'indoor' | 'terraco' | 'play' | 'quadra'

type Ambiente = {
  id: IdAmbiente
  nome: string
  info: string
  /** Só isto entra na cena (planta, m). */
  recorte: Rect
  /** Espaço do pavilhão (fechado): o recorte inclui um pedaço do deck em frente ao vidro. */
  interno: boolean
  /** Onde a pessoa chega e para onde olha (graus, positivo = à direita). */
  x: number
  z: number
  yaw: number
}

/** Recorte de um espaço do pavilhão: as paredes dele e 2,2 m de deck à frente do vidro. */
const doPavilhao = ([a, b]: readonly [number, number]): Rect => [PAV_X + a - 0.12, PAV_Z - 0.3, PAV_X + b + 0.12, PAV_Z + 9 + 2.2]

/**
 * Cada espaço do lazer é uma cena à parte, só com ele (sem os vizinhos em volta): no projeto eles não
 * ficam lado a lado como no modelo de trabalho, e ver tudo junto dava a impressão errada.
 */
export const ambientesLazer: Ambiente[] = [
  {
    id: 'piscina',
    nome: 'Piscina',
    info: 'Piscina externa com deck, cabanas, solário e guarda-sóis.',
    recorte: [-20.6, 0, 2.6, 13.8],
    interno: false,
    x: -9,
    z: 12.6,
    yaw: 0,
  },
  {
    id: 'salao',
    nome: 'Social Gourmet',
    info: 'Salão de festas com cozinha completa.',
    recorte: doPavilhao(espacos.salao),
    interno: true,
    x: PAV_X + 4,
    z: PAV_Z + 8.3,
    yaw: 0,
  },
  {
    id: 'gourmet',
    nome: 'Garden Gourmet',
    info: 'Ilha, mesas e parede de pedra.',
    recorte: doPavilhao(espacos.gourmet),
    interno: true,
    x: PAV_X + 11.5,
    z: PAV_Z + 8.4,
    yaw: 0,
  },
  {
    id: 'sports',
    nome: 'Sports Bar',
    info: 'Bilhar, TV e cozinha.',
    recorte: doPavilhao(espacos.sports),
    interno: true,
    x: PAV_X + 18.5,
    z: PAV_Z + 8.4,
    yaw: -20,
  },
  {
    id: 'fitness',
    nome: 'Fitness',
    info: 'Academia equipada, de frente para o jardim.',
    recorte: doPavilhao(espacos.fitness),
    interno: true,
    x: PAV_X + 25.5,
    z: PAV_Z + 5.0,
    yaw: 180,
  },
  {
    id: 'kids',
    nome: 'Kids Club',
    info: 'Brinquedoteca para os pequenos.',
    recorte: doPavilhao(espacos.kids),
    interno: true,
    x: PAV_X + 32,
    z: PAV_Z + 8.4,
    yaw: 0,
  },
  {
    id: 'indoor',
    nome: 'Piscina indoor',
    info: 'Piscina coberta.',
    recorte: doPavilhao(espacos.indoor),
    interno: true,
    x: PAV_X + 41.3,
    z: PAV_Z + 8.4,
    yaw: -10,
  },
  {
    id: 'terraco',
    nome: 'Terraço de festas',
    info: 'Terraço de festas ao ar livre.',
    recorte: [-22, -6.9, -10.5, 0.4],
    interno: false,
    x: -13.5,
    z: -1.5,
    yaw: -60,
  },
  {
    id: 'play',
    nome: 'Play',
    info: 'Play com torre e escorregador.',
    recorte: [2.4, 5.4, 10.5, 16.4],
    interno: false,
    x: 6.5,
    z: 15.2,
    yaw: 0,
  },
  {
    id: 'quadra',
    nome: 'Quadra',
    info: 'Quadra poliesportiva.',
    recorte: [10.6, -1.2, 21, 16.6],
    interno: false,
    x: 15.5,
    z: 15.6,
    yaw: 0,
  },
]

export const ambienteLazer = (id?: string) => ambientesLazer.find((a) => a.id === id) ?? ambientesLazer[0]

/** Interseção de dois retângulos (null se não se tocam). */
function cruzar(a: Rect, b: Rect): Rect | null {
  const r: Rect = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]
  return r[2] - r[0] > 0.01 && r[3] - r[1] > 0.01 ? r : null
}

// --- Montagem ---------------------------------------------------------------------------------------------

/** Um espaço do lazer, sozinho: só o que está no recorte dele, num gramado fechado por cerca viva. */
export async function montarLazer(id: IdAmbiente = 'piscina'): Promise<Cena3D> {
  const amb = ambienteLazer(id)
  const det = detalhes[amb.id]
  await Promise.all([prepararFotos(), carregarModelosDe(det.modelos ?? [])])
  const R = det.recorte ?? amb.recorte
  const grupo = new THREE.Group()
  grupo.name = 'Bellver - ' + amb.nome
  const obra = new Obra()
  obra.recorte = R
  const moveis: Movel[] = []
  const ctx: Ctx = {
    grupo,
    obra,
    moveis,
    em: (x, z) => [PAV_X + x, PAV_Z + z] as const,
  }

  // Piscinas primeiro (só a do ambiente): os pisos em volta levam o recorte delas.
  const furos = det.furos?.(ctx) ?? []
  // Chão: gramado em volta do ambiente, deck de porcelanato claro (com o recorte da piscina).
  const M = 10
  pisoComFuros(grupo, [R[0] - M, R[1] - M, R[2] + M, R[3] + M], furos, 'grama', -0.02)
  const deck = cruzar([-21, -7, 3, 15.5], R)
  if (deck) pisoComFuros(grupo, deck, furos, 'piso-deck', 0.005)
  const pisoIndoor = cruzar([PAV_X + 35, PAV_Z, PAV_X + 42, PAV_Z + 9], R)
  if (pisoIndoor) pisoComFuros(grupo, pisoIndoor, furos, 'piso-externo', 0.005)
  obra.caixa(3, -0.02, -7, 21, 0, -6, todas('piso-deck'))
  obra.caixa(3, -0.02, 0.4, 10, 0, 15.5, todas('piso-deck'))
  for (const [ax, az, bx, bz] of [
    [-L, -P, L, -P + 0.2],
    [-L, -P, -L + 0.2, P],
    [L - 0.2, -P, L, P],
  ] as Rect[])
    obra.caixa(ax, 0, az, bx, 2.4, bz, todas('fachada'), { barra: true })

  // Pavilhão com os espaços internos (as paredes; o que tem dentro vem do espaço).
  const dentroPav = montarPlanta(obra, grupo, pavilhao(amb.id), PAV_X, PAV_Z)
  det.montar(ctx)

  // Paisagismo
  const arvores: [number, number][] = [
    [-19.5, -2.5],
    [-20, 15.5],
    [-12, 16],
    [-4, 16],
    [2, 16],
    [20.5, -4],
    [9.8, -2],
    [-1.5, 0.9],
  ]
  for (const [x, z] of arvores) moveis.push({ slug: 'arvore', x, z, a: 480 })
  for (const x of [-17, -13, -9, -5, -1]) moveis.push({ slug: 'arbusto', x, z: 15.6, l: 150 })
  for (const x of [-19, -6, 3.2]) moveis.push({ slug: 'poste', x, z: -6.6 })
  colocarMoveis(
    grupo,
    moveis.filter((m) => obra.dentro(m.x, m.z)),
  )

  // Cerca viva na borda do ambiente (no pavilhão, só em volta do deck da frente): fecha o espaço.
  obra.recorte = null
  const E = 0.5
  const A = 1.15
  const cerca = (ax: number, az: number, bx: number, bz: number) => obra.caixa(ax, 0, az, bx, A, bz, todas('grama'), { barra: true })
  const zFrente = amb.interno ? PAV_Z + 9 : R[1]
  cerca(R[0], R[3] - E, R[2], R[3])
  cerca(R[0], zFrente, R[0] + E, R[3])
  cerca(R[2] - E, zFrente, R[2], R[3])
  if (!amb.interno) cerca(R[0], R[1], R[2], R[1] + E)

  const teto: THREE.Object3D[] = []
  obra.montar(grupo, teto)
  assarLuz(grupo, pisaveis(grupo).map((p) => p.o), teto)
  const dentro = (x: number, z: number) => x > R[0] + 0.3 && x < R[2] - 0.3 && z > R[1] + 0.3 && z < R[3] - 0.3
  const passo = teste(dentro, obra.obstaculos, obra.poligonos)
  const pav = (x: number, z: number) => x > PAV_X - 0.1 && x < PAV_X + 42.1 && z > PAV_Z - 0.1 && z < PAV_Z + 9.1
  const pode = (x: number, z: number) => (!pav(x, z) || dentroPav(x, z)) && passo(x, z)
  const ponto: Ponto = {
    id: amb.id,
    nome: amb.nome,
    x: amb.x,
    z: amb.z,
    yaw: amb.yaw,
    info: amb.info,
    ...det.ponto,
  }
  return {
    grupo,
    teto,
    pontos: pontosLivres([ponto], pode),
    pode,
    centro: new THREE.Vector3((R[0] + R[2]) / 2, 0, (R[1] + R[3]) / 2),
    raio: Math.hypot(R[2] - R[0], R[3] - R[1]) / 2 + 2,
    sol: new THREE.Vector3(0.45, 0.8, 0.5).normalize(),
    externo: true,
  }
}
