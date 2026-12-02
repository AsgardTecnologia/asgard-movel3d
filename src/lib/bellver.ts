/*
 * Bellver (A.Yoshii, Gleba Palhano, Londrina/PR): os dados da página /ayoshi/bellver.
 * - Textos, ficha e imagens: www.ayoshii.com.br/empreendimentos/bellver.
 * - 360 do decorado: tourvirtual360.com.br/ayoshii/bellver (3DVista). As faces do cubo de cada ponto
 *   foram montadas a 1536 px e ficam em public/ayoshii/bellver/tour/<slug>/{f,b,l,r,u,d}.jpg.
 * - O que a página não diz (altura do prédio, tamanho do terreno) é estimado e aparece como "≈".
 */
import tour from '../data/bellverTour'

export const BASE = `${import.meta.env.BASE_URL}ayoshii/bellver`

/** Foto em tamanho de prévia (cards, ~1000 px) ou grande (tela cheia e RA, ~2560 px). */
export const foto = (nome: string, tamanho: 'p' | 'g' = 'g') => `${BASE}/${nome}-${tamanho}.${tamanho === 'p' ? 'webp' : 'jpg'}`
export const logo = `${BASE}/logo-g.webp`

const medidas: Record<string, number[]> = tour.fotos
/** Largura / altura da foto original. */
export const proporcao = (nome: string) => {
  const [w, h] = medidas[nome] ?? [16, 9]
  return w / h
}

export const ficha = {
  nome: 'Bellver',
  construtora: 'A.Yoshii',
  status: 'Lançamento',
  entrega: 'Outubro de 2028',
  endereco: 'R. Antônio Pisicchio, 99',
  bairro: 'Gleba Palhano',
  cidade: 'Londrina/PR',
  mapa: 'https://maps.app.goo.gl/oDYBKyq5zbP82jAE7',
  andares: 26,
  porAndar: 4,
  areas: [129, 136],
  suites: 3,
  vagas: 2,
  telefone: '4020-4122',
  whatsapp: '554340204122',
  site: 'https://www.ayoshii.com.br/empreendimentos/bellver',
  tour: 'https://tourvirtual360.com.br/ayoshii/bellver/',
}

/*
 * Volume do prédio (m), para a maquete e o "tamanho real". Andar-tipo de 4 apartamentos de ~13 × 12 m (sem varanda)
 * pelas cotas da planta: torre de ~26 × 24 m, esbelta como na foto aérea. Pé-direito de piso a piso de 3,06 m;
 * térreo de pé-direito duplo (lobby e embasamento) e coroa alta.
 */
export const predio = {
  terreo: 6,
  pisoAPiso: 3.06,
  coroa: 6,
  largura: 26,
  profundidade: 24,
  terreno: { largura: 60, profundidade: 52 },
}
export const alturaPredio = predio.terreo + ficha.andares * predio.pisoAPiso + predio.coroa

export type Planta = {
  id: string
  nome: string
  area: number
  descricao: string
  /** Tamanho real (m) da imagem recortada `planta-x-ra.png`, pela escala das cotas. */
  largura: number
  profundidade: number
}

export const plantas: Planta[] = [
  {
    id: 'planta-a',
    nome: 'Planta A',
    area: 129,
    descricao: 'Decorado · 3 suítes, living integrado e varanda gourmet',
    largura: 13.75,
    profundidade: 12.72,
  },
  {
    id: 'planta-b',
    nome: 'Planta B',
    area: 136,
    descricao: '3 suítes, living amplo e varanda gourmet com ilha',
    largura: 15.26,
    profundidade: 12.98,
  },
]

/** `ponto3d`: onde o espaço fica no lazer em 3D (src/lib/bellverCena.ts). */
export type Lazer = { id: string; nome: string; resumo: string; ponto3d: string }

/** As fotos da área de lazer (ordem da galeria do site). */
export const lazer: Lazer[] = [
  { id: 'piscina', nome: 'Piscina', resumo: 'Piscina externa com deck e solário', ponto3d: 'piscina' },
  { id: 'piscina-indoor', nome: 'Piscina indoor', resumo: 'Piscina coberta, aquecida o ano todo', ponto3d: 'indoor' },
  { id: 'salao-festas', nome: 'Social Gourmet', resumo: 'Salão de festas com cozinha gourmet', ponto3d: 'salao' },
  { id: 'terraco-festas', nome: 'Terraço de festas', resumo: 'Extensão ao ar livre do salão', ponto3d: 'terraco' },
  { id: 'garden-gourmet', nome: 'Garden Gourmet', resumo: 'Churrasqueira em meio ao jardim', ponto3d: 'gourmet' },
  { id: 'garden-gourmet-2', nome: 'Garden Gourmet · interno', resumo: 'O espaço gourmet visto por dentro', ponto3d: 'gourmet' },
  { id: 'sports-bar', nome: 'Sports Bar', resumo: 'Bar com telões e mesa de jogos', ponto3d: 'sports' },
  { id: 'fitness', nome: 'Fitness', resumo: 'Academia equipada', ponto3d: 'fitness' },
  { id: 'brinquedoteca', nome: 'Kids Club', resumo: 'Brinquedoteca para os pequenos', ponto3d: 'kids' },
  { id: 'playground', nome: 'Play', resumo: 'Playground ao ar livre', ponto3d: 'play' },
  { id: 'quadra', nome: 'Quadra poliesportiva', resumo: 'Quadra para futebol, vôlei e basquete', ponto3d: 'quadra' },
]

/** Os 12 itens de lazer e serviço listados no site. */
export const areasComuns = [
  'Piscina',
  'Piscina indoor',
  'Social Gourmet',
  'Garden Gourmet',
  'Sports Bar',
  'Fitness',
  'Kids Club',
  'Play',
  'Quadra poliesportiva',
  'Bike Stop',
  'Delivery',
  'Mercado autônomo',
]

export const diferenciais: { titulo: string; itens: string[] }[] = [
  {
    titulo: 'Suíte master',
    itens: [
      'Piso laminado no quarto',
      'Persiana de enrolar motorizada',
      'Bancada em mármore com cubas duplas',
      'Ducha dupla entregue instalada',
      'Infra para ar-condicionado K7',
    ],
  },
  {
    titulo: 'Living e varanda',
    itens: [
      'Porcelanato no piso',
      'Infra para ar-condicionado K7 (4 vias)',
      'Churrasqueira a carvão na varanda',
      'Esquadria entre varanda e living',
    ],
  },
  {
    titulo: 'Suítes 1 e 2',
    itens: ['Piso laminado', 'Persiana motorizada', 'Bancada em mármore', 'Ducha entregue instalada'],
  },
  {
    titulo: 'Geral',
    itens: [
      'Medição individual de água, gás e energia',
      'Forro em gesso liso',
      'Laje técnica privativa',
      'Tailor Made: personalize ainda na planta',
    ],
  },
]

export const decorado = Array.from({ length: 11 }, (_, i) => `decorado/${String(i + 1).padStart(2, '0')}`)

// --- 360 do decorado -------------------------------------------------------------

export type Ponto360 = {
  slug: string
  rotulo: string
  /** Para onde a câmera abre (graus; positivo = à direita, 0 = a face da frente). */
  yaw: number
  /** Passagens para os pontos vizinhos, na direção (yaw) em que ficam. */
  adj: { alvo: string; yaw: number }[]
}

export const pontos360 = tour.tour as Ponto360[]
export const ponto360 = (slug?: string | null) => pontos360.find((p) => p.slug === slug)
export const facesCubo = (slug: string) => `${BASE}/tour/${slug}`
/** O ponto de entrada do tour (o mesmo do site da A.Yoshii). */
export const pontoInicial = 'entrada'

/** Um ponto por cômodo, na ordem de uma visita, para a lista de cômodos. */
export const comodos = (() => {
  const ordem = [
    'Entrada',
    'Hall',
    'Living',
    'Varanda Gourmet',
    'Cozinha',
    'Despensa',
    'Área de Serviço',
    'Circulação',
    'Suíte Master',
    'Banho Suíte Master',
    'Suíte 1',
    'Banho Suíte 1',
    'Suíte 2',
    'Banho Suíte 2',
  ]
  return ordem
    .map((rotulo) => pontos360.find((p) => p.rotulo === rotulo))
    .filter((p): p is Ponto360 => !!p)
})()

// --- Rota ----------------------------------------------------------------------------

export type Experiencia = 'predio' | 'apartamento' | 'decorado' | 'lazer' | 'planta'

/** /ayoshi/bellver (e /ayoshii/bellver, ou #/ayoshi/bellver). */
export const ehRotaBellver = () =>
  /^\/ayoshii?\/bellver\/?$/i.test(window.location.pathname) || /^#\/ayoshii?\/bellver/i.test(window.location.hash)

/** O que abrir ao chegar (`?ver=decorado&item=living-1`), para o QR code abrir no mesmo lugar. */
export function lerPedido(): { ver?: Experiencia; item?: string } {
  const p = new URLSearchParams(window.location.search)
  const ver = p.get('ver')
  return {
    ver: ver === 'predio' || ver === 'apartamento' || ver === 'decorado' || ver === 'lazer' || ver === 'planta' ? ver : undefined,
    item: p.get('item') ?? undefined,
  }
}

export function gravarPedido(ver?: Experiencia, item?: string) {
  const url = new URL(window.location.href)
  url.searchParams.delete('ver')
  url.searchParams.delete('item')
  if (ver) url.searchParams.set('ver', ver)
  if (ver && item) url.searchParams.set('item', item)
  history.replaceState(history.state, '', url)
}
