/*
 * Apartamento da Planta A, EXATAMENTE como na planta do site (planta-a-ra.png).
 *
 * - Piso: a própria imagem da planta, em escala real (13,75 × 12,72 m). Pisos, tapetes (o orgânico do
 *   living, o oval da suíte 2), tons de madeira e porcelanato saem idênticos à planta.
 * - Paredes, portas, janelas e vidros: traçados sobre a imagem, em pixels da planta com 1997 px de
 *   largura (1 px = 6,9 mm). Cada número abaixo é lido da planta; nada é "mais ou menos".
 * - Móveis: no lugar e no tamanho de cada peça desenhada, no estilo do decorado (fotos e tour 360):
 *   sofás orgânicos terracota, poltronas de couro com madeira, mesas redondas, mesa oval, estante de
 *   madeira do piso ao teto com TV, cadeiras pretas, ar-condicionado cassete no forro.
 */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { BASE } from './bellver'
import * as mv from './bellverMoveis'
import { assarLuz } from './assarLuz'
import {
  colocarMoveis,
  marcarPisavel,
  material,
  Obra,
  prepararFotos,
  teste,
  todas,
  pisaveis,
  pontosLivres,
  type Cena3D,
  type Faces,
  type Movel,
  type Ponto,
  type Rect,
  type Revest,
} from './bellverCena'

/** Escala da planta em uso (13,75 m em 1997 px na A; 15,26 m na B). Trocada no início de cada montagem. */
let LARG = 13.75
let PROF = 12.72
let K = LARG / 1997
let DX = -LARG / 2
let DZ = -PROF / 2
function usarEscala(larg: number, prof: number) {
  LARG = larg
  PROF = prof
  K = larg / 1997
  DX = -larg / 2
  DZ = -prof / 2
}
const m = (px: number) => px * K
/** Escala fixa da Planta B (para os valores calculados ao carregar o módulo). */
const K_B = 15.26 / 1997
const H = 2.6
const X = (px: number) => m(px) + DX
const Z = (px: number) => m(px) + DZ

// --- Traçado (px da planta) ------------------------------------------------------------------

/** Paredes inteiras (do piso ao teto). */
const paredesA: Rect[] = [
  // Banhos das suítes 1 e 2 (canto de cima, à esquerda)
  [372, 0, 405, 447],
  [405, 0, 415, 28],
  [515, 0, 910, 28],
  [405, 212, 790, 238],
  [527, 28, 537, 212],
  [527, 238, 537, 425],
  [780, 0, 806, 40],
  [780, 145, 806, 447],
  // Divisa banhos / suítes / circulação
  [405, 425, 665, 447],
  [775, 425, 905, 447],
  [1000, 425, 1345, 447],
  [1470, 425, 1500, 447],
  // Suíte 2 / banho master, topo
  [1150, 0, 1325, 28],
  [1270, 28, 1282, 425],
  [1440, 0, 1650, 70],
  // Banho master: parede baixa do box e o box com duas duchas
  [1470, 320, 1490, 425],
  [1615, 70, 1650, 320],
  [1485, 305, 1650, 325],
  // Suíte master
  [1480, 300, 1930, 338],
  [1905, 338, 1930, 450],
  [1905, 735, 1930, 885],
  [1478, 685, 1500, 885],
  [1480, 860, 1930, 885],
  // Corredor da suíte master (closet)
  [1040, 685, 1500, 700],
  [1040, 447, 1058, 470],
  [1040, 575, 1058, 700],
  // Suíte 1
  [880, 447, 905, 470],
  [880, 560, 905, 590],
  [855, 585, 905, 860],
  [385, 447, 410, 495],
  [385, 760, 410, 885],
  [385, 855, 905, 885],
  // Área de serviço
  [0, 800, 60, 830],
  [365, 800, 390, 830],
  [0, 830, 50, 1290],
  [385, 830, 405, 1120],
  [50, 975, 145, 1000],
  // Parede de baixo da cozinha e da serviço
  [0, 1268, 120, 1290],
  [235, 1268, 300, 1290],
  [390, 1268, 895, 1290],
  // Despensa, lavabo e entrada (o poço do elevador, área comum e vazio, fica de fora)
  [275, 1270, 300, 1495],
  [480, 1290, 500, 1470],
  [720, 1290, 740, 1300],
  [720, 1390, 740, 1470],
  [275, 1470, 740, 1495],
  [850, 1470, 895, 1495],
  // Living: fundo (fachada) e o pilar ao lado do vidro da varanda
  [880, 1470, 898, 1670],
  [880, 1645, 1990, 1672],
  [1480, 1495, 1505, 1670],
  // Varanda: bancada / churrasqueira
  [1765, 1490, 1785, 1610],
  [1900, 1490, 1990, 1672],
]

type Vao = { r: Rect; tipo: 'porta' | 'janela' | 'vidro' | 'guarda' | 'divisoria'; base?: number; topo?: number; folha?: 1 | -1 }

/** Vãos: portas (com batente e folha), janelas, vidros (porta de correr, box) e guarda-corpo. */
const vaosA: Vao[] = [
  { r: [780, 40, 806, 145], tipo: 'porta', folha: 1 },
  { r: [665, 425, 775, 447], tipo: 'porta', folha: 1 },
  { r: [905, 425, 1000, 447], tipo: 'porta', folha: -1 },
  { r: [1345, 425, 1470, 447], tipo: 'porta', folha: -1 },
  { r: [880, 470, 905, 560], tipo: 'porta', folha: -1 },
  { r: [1040, 470, 1058, 575], tipo: 'porta', folha: 1 }, // abre para dentro do closet (para fora, a folha fechava o corredor)
  { r: [300, 1268, 390, 1290], tipo: 'porta', folha: 1 },
  { r: [720, 1300, 740, 1390], tipo: 'porta', folha: -1 },
  { r: [740, 1470, 850, 1495], tipo: 'porta', folha: 1, topo: 2.2 },
  // Janelas
  { r: [415, 0, 515, 28], tipo: 'janela', base: 1.5, topo: 2.15 },
  { r: [910, 0, 1150, 28], tipo: 'janela', base: 0.5, topo: 2.4 },
  { r: [1325, 0, 1440, 28], tipo: 'janela', base: 1.5, topo: 2.15 },
  { r: [1905, 450, 1930, 735], tipo: 'janela', base: 0.5, topo: 2.4 },
  { r: [385, 495, 410, 760], tipo: 'janela', base: 0.5, topo: 2.4 },
  { r: [60, 800, 365, 830], tipo: 'janela', base: 1.1, topo: 2.2 },
  { r: [120, 1268, 235, 1290], tipo: 'janela', base: 1.1, topo: 2.2 },
  // Esquadria de vidro living / varanda (o painel do meio fica aberto)
  { r: [1480, 900, 1500, 1495], tipo: 'vidro' },
  // Divisória de vidro da serviço e o vidro do box do banho master
  // Esquadria entre a serviço e a laje técnica (porta de correr com moldura, como na planta).
  { r: [145, 975, 385, 1000], tipo: 'vidro' },
  { r: [1470, 75, 1485, 320], tipo: 'divisoria' },
  { r: [527, 28, 537, 212], tipo: 'divisoria' },
  // Guarda-corpo de vidro da varanda
  { r: [1905, 885, 1925, 1490], tipo: 'guarda' },
]

/** Áreas molhadas (paredes em porcelanato) e a varanda. */
const molhadasA: Rect[] = [
  [405, 28, 780, 425],
  [1282, 28, 1650, 320],
  [500, 1290, 720, 1470],
]
/** Área comum (elevador e hall do andar): fora do apartamento. */
const areaComumA: Rect[] = [
  [275, 1495, 900, 1900],
  [0, 1290, 275, 1900],
]

/** O que mostrar ao entrar em cada cômodo: os diferenciais do site da A.Yoshii. */
const infos: Record<string, string> = {
  entrada: 'Bem-vindo ao Bellver. 3 suítes, living integrado e varanda gourmet.',
  living: 'Porcelanato no piso · infraestrutura para ar-condicionado K7 (4 vias) · esquadria integrando com a varanda.',
  cozinha: 'Porcelanato no piso · infraestrutura de exaustão para coifa · integrada ao living.',
  varanda: 'Churrasqueira a carvão · porcelanato no piso · esquadria entre varanda e living.',
  suitem: 'Piso laminado · persiana de enrolar motorizada · infraestrutura para ar-condicionado K7.',
  closet: 'Closet da suíte master, com acesso direto ao quarto e ao banho.',
  bwcm: 'Bancada em mármore com cubas duplas · ducha dupla instalada · porcelanato no box e no piso.',
  suite1: 'Piso laminado · persiana motorizada · infraestrutura para ar-condicionado K7.',
  suite2: 'Piso laminado · persiana motorizada · infraestrutura para ar-condicionado K7.',
  servico: 'Medição individual de água, gás e energia · laje técnica privativa.',
  lavabo: 'Bancada em mármore · porcelanato no piso · renovador de ar.',
}

const dentroDe = (rs: Rect[], x: number, z: number) => rs.some(([a, b, c, d]) => x >= a && x <= c && z >= b && z <= d)

// --- Móveis (px da planta; giro em graus, 0 = frente para baixo na planta) -------------------------

const pecasA: Movel[] = [
  { slug: 'espelho-redondo', x: 665, z: 1466, giro: 180, elev: 1.1, l: 55 },
  { slug: 'planta', x: 1385, z: 1600, a: 80 },
  { slug: 'pendente', x: 1697, z: 1150, elev: 1.7, cores: { metal: '#2a2a2c' } },
  { slug: 'pendente', x: 1697, z: 1290, elev: 1.7, cores: { metal: '#2a2a2c' } },
]

/** Móvel do decorado (bellverMoveis.ts) posto na planta: px, giro em graus, altura da base em m. */
type Item = { f: () => THREE.Object3D; x: number; z: number; giro?: number; elev?: number; livre?: boolean }

/** Giro para a frente da peça (+z) olhar para o ponto (tx, tz). */
const olhar = (x: number, z: number, tx: number, tz: number) => (Math.atan2(-(tx - x), tz - z) * 180) / Math.PI

const itensA: Item[] = [
  // Parede de placas cimentícias atrás do sofá (fotos do living)
  {
    f: () => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(m(1478 - 1058), H, 0.015).translate(0, H / 2, 0), material('concreto-claro'))
      o.receiveShadow = true
      return o
    },
    x: 1268,
    z: 701,
    livre: true,
  },
  // Living: estante com TV, poltronas de couro, mesas de apoio, postes de luz, sofá, mesa de centro, puffs
  { f: () => mv.estanteNichos(m(1475 - 900), 2.6, 0.4), x: 1187, z: 1612, giro: 180 },
  { f: () => mv.poltronaCouro(), x: 995, z: 1470, giro: olhar(995, 1470, 1150, 1150) },
  { f: () => mv.poltronaCouro(), x: 1385, z: 1470, giro: olhar(1385, 1470, 1150, 1150) },
  { f: () => mv.mesaApoio(), x: 1070, z: 1535 },
  { f: () => mv.mesaApoio(), x: 1300, z: 1535 },
  { f: () => mv.posteLuz(), x: 912, z: 1570, livre: true },
  { f: () => mv.posteLuz(), x: 1462, z: 1570, livre: true },
  { f: () => mv.sofaModulo(m(1348 - 1048), m(845 - 715), 'tecido-terracota', ['esq']), x: 1198, z: 780 },
  { f: () => mv.sofaModulo(m(1140 - 845), m(1478 - 1338), 'tecido-terracota', ['dir']), x: 1408, z: 992, giro: 90 },
  // Canto dos sofás: mesa lateral Cone (do .skp) no lugar da mesinha preta e da planta.
  { f: () => mv.mesaCone(), x: 1413, z: 773 },
  // Almofadas (do .skp) encostadas no sofá, e o quadro Vík na parede de placas acima dele.
  // No assento (0,40 m), na frente do encosto (que ocupa os 0,34 m de trás do sofá), com o topo apoiado nele.
  { f: () => mv.almofada('almofada-botteh', 0.18), x: 1150, z: 792, elev: 0.38, giro: 6 },
  { f: () => mv.almofada('almofada-turim', 0.18), x: 1275, z: 794, elev: 0.38, giro: -6 },
  { f: () => mv.almofada('almofada-botteh', 0.18), x: 1397, z: 1068, elev: 0.38, giro: 84 },
  { f: () => mv.quadroReal('quadro-vik', 1.25, 0.85), x: 1198, z: 705, elev: 1.25, livre: true },
  { f: () => mv.mesaCentroOval(1.5, 0.62), x: 1150, z: 1100, giro: 75 },
  { f: () => mv.puff(0.55, 0.4), x: 1065, z: 1268 },
  { f: () => mv.puff(0.45, 0.34), x: 1170, z: 1290 },
  // Mesa de centro com bowl, galho e livros; plantas grandes nos cantos; trilho de spots na parede de placas.
  { f: () => mv.centroMesa(0.32), x: 1130, z: 1080, elev: 0.36 },
  { f: () => mv.livros(3, 0.32, 0.24), x: 1185, z: 1140, elev: 0.36, giro: 20 },
  { f: () => mv.vasoPlanta(1.1, 'louca'), x: 925, z: 735 },
  { f: () => mv.trilhoSpots(2.6, 5), x: 1268, z: 760, elev: H, livre: true },
  { f: () => mv.quadro(0.55, 0.7, ['#b5643e', '#e7d8c2', '#2f4b57', '#c9a043']), x: 893, z: 1560, giro: 90, elev: 1.25, livre: true },
  // Varanda gourmet
  { f: () => mv.mesaJantarOval(m(1365 - 1055), m(1760 - 1635)), x: 1697, z: 1210, giro: 90 },
  ...[1130, 1210, 1290].flatMap((z) => [
    { f: () => mv.cadeiraPreta(), x: 1598, z, giro: -90 },
    { f: () => mv.cadeiraPreta(), x: 1797, z, giro: 90 },
  ]),
  { f: () => mv.bancadaGourmet(m(1900 - 1515), 0.8, -1), x: 1707, z: 1562, giro: 180 },
  { f: () => mv.aparador(m(1815 - 1575)), x: 1695, z: 917 },
  { f: () => mv.centroMesa(0.34), x: 1697, z: 1210, elev: 0.79 },
  { f: () => mv.vasoPlanta(1.3), x: 1870, z: 920 },
  { f: () => mv.arvoreGalhos(), x: 1858, z: 1440 },
  // Cozinha e serviço
  { f: () => mv.bancadaCozinha(m(875 - 405), { cuba: m(495 - 640), cooktop: m(690 - 640), aereos: true }), x: 640, z: 928 },
  { f: () => mv.torreCozinha(m(745 - 520), 0.82, 2.4, -1), x: 632, z: 1213, giro: 180 },
  { f: () => mv.centroMesa(0.28), x: 560, z: 905, elev: 0.92 },
  // Eletros Electrolux (do .skp): chaleira no lugar do livro e torradeira entre a cuba e o cooktop.
  { f: () => mv.chaleira(), x: 780, z: 902, elev: 0.92 },
  { f: () => mv.torradeira(), x: 610, z: 900, elev: 0.92 },
  { f: () => mv.cafeteira(), x: 845, z: 895, elev: 0.92 },
  { f: () => mv.armario(m(885 - 745), 2.4, 0.65, 'madeira'), x: 815, z: 1213, giro: 180 },
  { f: () => mv.lavanderia(m(385 - 50)), x: 218, z: 1050 },
  // Laje técnica: as duas condensadoras do ar-condicionado (como na planta).
  { f: () => mv.condensadora(), x: 140, z: 856 },
  { f: () => mv.condensadora(), x: 280, z: 856 },
  // Lavabo: gabinete ripado com cuba redonda de apoio e misturador preto.
  { f: () => mv.gabinete(0.7, 'ripado', 1, false, 'redonda'), x: 665, z: 1433, giro: 180 },
  // Banhos e despensa: vasos sanitários e a estante da despensa (modelos da Tripo)
  { f: () => mv.vasoSanitario(), x: 567, z: 1388, giro: 180 },
  { f: () => mv.vasoSanitario(), x: 603, z: 120, giro: 180 },
  { f: () => mv.vasoSanitario(), x: 603, z: 290 },
  { f: () => mv.vasoSanitario(), x: 1326, z: 70 },
  { f: () => mv.despensa(1.2), x: 390, z: 1445, giro: 180 },
  // Suíte 1 (fotos: ripado grafite, manta caramelo, escrivaninha com cadeira de couro, armário fumê)
  { f: () => mv.cabeceiraRipada(m(655 - 410), 1.1, 'grafite'), x: 532, z: 450 },
  { f: () => mv.cama(m(565 - 415), 2.0), x: 490, z: 605 },
  { f: () => mv.escrivaninhaCadeira(1.0), x: 650, z: 820, giro: 180 },
  { f: () => mv.livros(2, 0.26, 0.2), x: 610, z: 835, elev: 0.76 },
  // Mesa de cabeceira Arco (do .skp) no lugar do criado-mudo; o abajur fica em cima dela.
  { f: () => mv.mesaCabeceiraArco(), x: 600, z: 490 },
  { f: () => mv.abajur(0.45), x: 600, z: 490, elev: 0.591 },
  { f: () => mv.armario(m(860 - 590), 2.45, 0.58, 'fume'), x: 812, z: 722, giro: 90 },
  // Quadro Braies 2 (do .skp) acima da cabeceira, no lugar do quadro abstrato.
  { f: () => mv.quadroReal('quadro-braies', 1.25, 0.85), x: 532, z: 451, elev: 1.3, livre: true },
  // Suíte 2 (marcenaria verde-sálvia, manta verde, arandelas redondas)
  { f: () => mv.cama(m(1255 - 1095), m(420 - 140), 'manta-verde', 'manta-verde'), x: 1175, z: 280 },
  { f: () => mv.armario(m(420 - 150), 2.45, 0.56, 'salvia'), x: 848, z: 285, giro: -90 },
  // Papel de parede Eucalipto (do .skp) na parede ao lado da cama, da janela até depois das arandelas.
  { f: () => mv.papelParede(2, H), x: 1269, z: 28 + 1 / K, giro: 90, livre: true },
  { f: () => mv.arandelasRedondas(), x: 1266, z: 200, giro: 90, elev: 1.2, livre: true },
  { f: () => mv.vasoPlanta(1.0), x: 860, z: 395 },
  { f: () => mv.quadro(0.9, 0.6, ['#9aa58a', '#e7d8c2', '#6e7b63', '#c9a57c']), x: 1266, z: 330, giro: 90, elev: 1.25, livre: true },
  // Suíte master (cabeceira ripada com criados suspensos, quadro, arandelas de braço, cortina)
  { f: () => mv.cabeceiraRipada(m(1905 - 1500), 1.15, 'freijo', 1.85), x: 1702, z: 340 },
  { f: () => mv.cama(1.85, 2.05), x: 1710, z: 490 },
  // Quadro Crimson Intersection e almofadas (do .skp) na cama, no lugar do quadro abstrato.
  { f: () => mv.quadroReal('quadro-crimson', 1.25, 0.95), x: 1710, z: 341, elev: 1.3, livre: true },
  // No colchão (0,40 m), logo na frente dos travesseiros (que vão até 0,68 m da cabeceira), deitadas sobre eles.
  { f: () => mv.almofada('almofada-botteh', 0.5), x: 1645, z: 458, elev: 0.39, giro: 6 },
  { f: () => mv.almofada('almofada-botteh', 0.5), x: 1775, z: 458, elev: 0.39, giro: -6 },
  { f: () => mv.almofada('almofada-turim', 0.4), x: 1710, z: 470, elev: 0.39 },
  { f: () => mv.abajur(0.42), x: 1545, z: 375, elev: 0.54 },
  { f: () => mv.livros(2, 0.24, 0.18), x: 1870, z: 375, elev: 0.54 },
  { f: () => mv.vasoPlanta(1.2), x: 1875, z: 815 },
  { f: () => mv.arandelaBraco(), x: 1545, z: 342, elev: 1.3, livre: true },
  { f: () => mv.arandelaBraco(), x: 1865, z: 342, elev: 1.3, livre: true },
  { f: () => mv.cortina(m(735 - 450)), x: 1898, z: 592, giro: 90, livre: true },
  { f: () => mv.armario(m(1910 - 1500), 2.5, 0.65, 'branco'), x: 1705, z: 812, giro: 180 },
  { f: () => mv.armario(m(1340 - 1060), 2.5, 0.62, 'branco'), x: 1200, z: 642, giro: 180 },
  // Banheiros: master ripado com duas cubas; os das suítes em grafite e verde-sálvia
  { f: () => mv.gabinete(m(425 - 140), 'ripado', 2), x: 1282 + 0.26 / K, z: 283, giro: -90 },
  { f: () => mv.toalhas(), x: 1300, z: 175, elev: 0.86, giro: -90 },
  { f: () => mv.centroMesa(0.16), x: 1300, z: 283, elev: 0.86 },
  { f: () => mv.toalhas('manta-caramelo'), x: 760, z: 150, elev: 0.86 },
  { f: () => mv.toalhas('manta-verde'), x: 760, z: 300, elev: 0.86 },
  { f: () => mv.gabinete(0.8, 'grafite', 1), x: 715, z: 212 - 0.26 / K, giro: 180 },
  { f: () => mv.gabinete(0.8, 'salvia', 1), x: 715, z: 238 + 0.26 / K },
]

// --- Peças do decorado feitas aqui (formas orgânicas) ---------------------------------------------

/** Sofá curvo (Planta B): módulos estofados ao longo da linha (px), assento virado para +z. */
function sofaCurvo(g: THREE.Group, linha: [number, number][]) {
  const tecido = material('tecido-claro')
  const pts = linha.map(([x, z]) => new THREE.Vector2(X(x), Z(z)))
  // Inteiriço (Tripo), na caixa da linha do encosto; sem o .glb, os módulos retos.
  const caixa = new THREE.Box2().setFromPoints(pts)
  const tam = caixa.getSize(new THREE.Vector2())
  const real = mv.sofaCurvo(tam.x, tam.y)
  if (real) {
    const c = caixa.getCenter(new THREE.Vector2())
    real.position.set(c.x, 0, c.y)
    g.add(real)
    return
  }
  const prof = 0.85
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const d = b.clone().sub(a)
    const len = d.length() + 0.12
    const ang = Math.atan2(d.y, d.x)
    // Normal para o lado do assento (a que aponta mais para +z).
    let n = new THREE.Vector2(-d.y, d.x).normalize()
    if (n.y < 0) n = n.negate()
    const meio = a.clone().add(b).multiplyScalar(0.5)
    const parte = (lz: number, ly: number, off: number, y: number) => {
      const o = new THREE.Mesh(new RoundedBoxGeometry(len, ly, lz, 4, 0.1), tecido)
      o.position.set(meio.x + n.x * off, y, meio.y + n.y * off)
      o.rotation.y = -ang
      o.castShadow = o.receiveShadow = true
      g.add(o)
    }
    parte(prof, 0.42, prof / 2, 0.21)
    parte(0.24, 0.4, 0.12, 0.6)
  }
}

function mesaRedonda(g: THREE.Group, cxp: number, czp: number, dp: number, h: number, tampo: Revest, base: Revest) {
  const r = m(dp) / 2
  const topo = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.035, 48), material(tampo))
  topo.position.set(X(cxp), h - 0.0175, Z(czp))
  const pe = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.28, r * 0.42, h - 0.035, 32), material(base))
  pe.position.set(X(cxp), (h - 0.035) / 2, Z(czp))
  for (const o of [topo, pe]) {
    o.castShadow = o.receiveShadow = true
    g.add(o)
  }
}

/** Estante de madeira do piso ao teto com nichos e a TV (como no living do decorado). */
function estante(obra: Obra, r: Rect) {
  const [x0, z0, x1, z1] = [X(r[0]), Z(r[1]), X(r[2]), Z(r[3])]
  const esp = 0.03
  // Fundo, laterais, prateleiras e montantes.
  obra.caixa(x0, 0, z1 - 0.02, x1, H, z1, todas('madeira-clara'))
  obra.caixa(x0, 0, z0, x1, 0.45, z1, todas('madeira-clara'))
  for (let k = 1; k <= 4; k++) obra.caixa(x0, 0.45 + k * 0.45, z0 + 0.02, x1, 0.45 + k * 0.45 + esp, z1, todas('madeira-clara'))
  const n = 6
  for (let k = 0; k <= n; k++) {
    const x = x0 + ((x1 - x0) * k) / n
    obra.caixa(x - esp / 2, 0.45, z0 + 0.02, x + esp / 2, H, z1, todas('madeira-clara'))
  }
  // TV de 75" no vão do meio.
  const cx = (x0 + x1) / 2
  obra.caixa(cx - 0.84, 0.95, z1 - 0.06, cx + 0.84, 1.9, z1 - 0.025, todas('tv'))
}

/** Ar-condicionado cassete no forro. */
function cassete(teto: THREE.Object3D[], grupo: THREE.Group, cxp: number, czp: number) {
  const o = mv.cassete()
  o.position.set(X(cxp), H, Z(czp))
  grupo.add(o)
  teto.push(o)
}


// --- Definições das duas plantas --------------------------------------------------------------------

type DefApto = {
  nome: string
  imagem: string
  larg: number
  prof: number
  paredes: Rect[]
  vaos: Vao[]
  molhadas: Rect[]
  areaComum: Rect[]
  /** Piso laminado (madeira): suítes e o corredor/closet da master, como na planta (px). */
  quartos: Rect[]
  /** Piso da varanda gourmet (px). */
  varanda: Rect[]
  /** Laje técnica (área externa das condensadoras): piso externo. */
  tecnica?: Rect[]
  /** Tapetes desenhados na planta (px): retângulo ou oval (centro e raios). */
  tapetes: ({ r: Rect } | { cx: number; cz: number; rx: number; rz: number })[]
  pecas: Movel[]
  cassetes: [number, number][]
  estante?: Rect
  itens: Item[]
  /** id, nome, onde a pessoa fica (px) e para onde olha (px). */
  pontos: [string, string, number, number, number, number, number?][]
  decorar: (decor: THREE.Group) => void
  /** Centro de cada cômodo (px), para saber onde a pessoa está. */
  centros: Record<string, [number, number]>
}

const plantaA: DefApto = {
  nome: 'Planta A',
  imagem: 'planta-a-ra.png',
  larg: 13.75,
  prof: 12.72,
  paredes: paredesA,
  vaos: vaosA,
  molhadas: molhadasA,
  areaComum: areaComumA,
  quartos: [
    [805, 28, 1270, 425],
    [405, 445, 880, 860],
    [1040, 445, 1500, 690],
    [1500, 335, 1915, 850],
  ],
  varanda: [[1500, 880, 1915, 1600]],
  tecnica: [[50, 830, 365, 975]],
  tapetes: [
    { cx: 1172, cz: 1190, rx: 242, rz: 335 },
    { cx: 1000, cz: 215, rx: 95, rz: 140 },
    { r: [1520, 445, 1885, 725] },
  ],
  pecas: pecasA,
  cassetes: [
    [1150, 1000],
    [1700, 560],
    [640, 660],
    [980, 250],
    [1690, 1150],
  ],
  centros: {
    entrada: [795, 1380],
    living: [1150, 1100],
    cozinha: [640, 1080],
    varanda: [1700, 1250],
    suitem: [1710, 500],
    closet: [1200, 560],
    bwcm: [1400, 200],
    suite1: [620, 650],
    suite2: [1000, 250],
    servico: [210, 1100],
    lavabo: [610, 1380],
  },
  itens: itensA,
  pontos: [
    ['entrada', 'Entrada', 960, 1430, 1450, 1000],
    ['living', 'Living', 930, 1440, 1500, 900],
    ['cozinha', 'Cozinha', 700, 1120, 640, 920, -28],
    ['varanda', 'Varanda gourmet', 1560, 1450, 1700, 1000],
    ['suitem', 'Suíte master', 1700, 735, 1710, 350],
    ['closet', 'Closet', 1080, 520, 1450, 560],
    ['bwcm', 'Banho master', 1420, 230, 1300, 290, -14],
    ['suite1', 'Suíte 1', 720, 700, 470, 470, -14],
    ['suite2', 'Suíte 2', 950, 340, 1210, 220, -12],
    ['servico', 'Área de serviço', 210, 1200, 210, 1000, -28],
    ['lavabo', 'Lavabo', 610, 1330, 640, 1450, -22],
  ],
  decorar: () => {},
}

/** Planta B (136 m²): planta-b-ra.png, 15,26 m em 1997 px (1 px = 7,6 mm). */
const plantaB: DefApto = {
  nome: 'Planta B',
  imagem: 'planta-b-ra.png',
  larg: 15.26,
  prof: 12.98,
  paredes: [
    // Banhos das suítes 1 e 2
    [340, 0, 375, 400],
    [375, 0, 385, 22],
    [470, 0, 820, 22],
    [375, 190, 720, 215],
    [718, 0, 738, 35],
    [718, 130, 738, 395],
    // Divisa banhos / suítes / circulação
    [340, 390, 605, 410],
    [705, 390, 840, 410],
    [930, 390, 1245, 410],
    [1355, 390, 1383, 410],
    // Suíte 2 / banho master, topo
    [1060, 0, 1173, 22],
    [1248, 0, 1513, 70],
    [1153, 22, 1173, 395],
    // Box com duas duchas
    [1473, 70, 1513, 295],
    [1358, 285, 1513, 300],
    // Suíte master
    [1358, 290, 1778, 320],
    [1763, 320, 1778, 410],
    [1763, 670, 1778, 815],
    [1353, 545, 1383, 815],
    [1353, 790, 1778, 815],
    // Corredor (closet)
    [953, 625, 1383, 645],
    [955, 410, 975, 440],
    [955, 525, 975, 645],
    // Suíte 1
    [805, 410, 822, 425],
    [805, 515, 822, 800],
    [345, 400, 375, 470],
    [345, 695, 375, 800],
    [345, 790, 822, 810],
    // Área de serviço
    [0, 735, 45, 760],
    [335, 735, 355, 760],
    [0, 760, 45, 1198],
    [355, 760, 375, 1030],
    [45, 890, 130, 915],
    // Parede de baixo da cozinha e da serviço
    [0, 1178, 105, 1198],
    [240, 1178, 255, 1198],
    [345, 1178, 820, 1198],
    // Despensa, lavabo e entrada (o poço do elevador, área comum e vazio, fica de fora)
    [255, 1198, 275, 1380],
    [445, 1198, 460, 1360],
    [655, 1198, 675, 1225],
    [655, 1300, 675, 1360],
    [255, 1355, 680, 1380],
    [800, 1355, 825, 1380],
    // Living: fundo e pilar do vidro
    [805, 1355, 825, 1530],
    [805, 1500, 1388, 1530],
    [1358, 1370, 1388, 1535],
    // Varanda: fundo, bancada / churrasqueira
    [1388, 1480, 1773, 1540],
    [1618, 1375, 1633, 1480],
    [1743, 1375, 1773, 1540],
  ],
  vaos: [
    { r: [718, 35, 738, 130], tipo: 'porta', folha: 1 },
    { r: [605, 390, 705, 410], tipo: 'porta', folha: 1 },
    { r: [840, 390, 930, 410], tipo: 'porta', folha: -1 },
    { r: [1245, 390, 1355, 410], tipo: 'porta', folha: -1 },
    { r: [805, 425, 822, 515], tipo: 'porta', folha: -1 },
    { r: [955, 440, 975, 525], tipo: 'porta', folha: 1 }, // abre para dentro do closet (para fora, a folha fechava o corredor)
    { r: [255, 1178, 345, 1198], tipo: 'porta', folha: 1 },
    { r: [655, 1225, 675, 1300], tipo: 'porta', folha: -1 },
    { r: [680, 1355, 800, 1380], tipo: 'porta', folha: 1, topo: 2.2 },
    // Janelas
    { r: [385, 0, 470, 22], tipo: 'janela', base: 1.5, topo: 2.15 },
    { r: [820, 0, 1060, 22], tipo: 'janela', base: 0.5, topo: 2.4 },
    { r: [1173, 0, 1248, 22], tipo: 'janela', base: 1.5, topo: 2.15 },
    { r: [1763, 410, 1778, 670], tipo: 'janela', base: 0.5, topo: 2.4 },
    { r: [345, 470, 375, 695], tipo: 'janela', base: 0.5, topo: 2.4 },
    { r: [45, 735, 335, 760], tipo: 'janela', base: 1.1, topo: 2.2 },
    { r: [105, 1178, 240, 1198], tipo: 'janela', base: 1.1, topo: 2.2 },
    // Vidro living / varanda, box e divisória da serviço
    { r: [1358, 820, 1388, 1370], tipo: 'vidro' },
    { r: [1356, 70, 1363, 285], tipo: 'divisoria' },
    { r: [488, 22, 497, 190], tipo: 'divisoria' },
    { r: [130, 895, 355, 915], tipo: 'vidro' },
    // Guarda-corpo da varanda (lado direito e canto de baixo)
    { r: [1853, 815, 1883, 1385], tipo: 'guarda' },
    { r: [1773, 1375, 1883, 1395], tipo: 'guarda' },
  ],
  molhadas: [
    [375, 22, 718, 390],
    [1173, 22, 1513, 290],
    [460, 1198, 655, 1355],
  ],
  areaComum: [
    [255, 1380, 830, 1800],
    [0, 1198, 255, 1800],
  ],
  quartos: [
    [740, 25, 1160, 390],
    [370, 410, 810, 795],
    [975, 410, 1380, 545],
    [1380, 310, 1760, 790],
  ],
  varanda: [
    [1380, 820, 1890, 1450],
    [1760, 390, 1890, 820],
  ],
  tecnica: [[45, 784, 355, 895]],
  tapetes: [
    { r: [920, 60, 1090, 330] },
    { cx: 530, cz: 550, rx: 110, rz: 110 },
    { r: [1385, 400, 1720, 690] },
    { r: [875, 1090, 1325, 1450] },
  ],
  pecas: [
    { slug: 'bancada', x: 72, z: 1060, giro: -90, l: 200, p: 42, cores: { corpo: '#f1efea', tampo: '#eceae5' } },
    { slug: 'espelho-redondo', x: 610, z: 1353, giro: 180, elev: 1.1, l: 55 },
    { slug: 'planta', x: 1330, z: 1470, a: 90 },
    { slug: 'pendente', x: 1610, z: 1000, elev: 1.7, cores: { metal: '#2a2a2c' } },
    { slug: 'pendente', x: 1610, z: 1190, elev: 1.7, cores: { metal: '#2a2a2c' } },
    { slug: 'mesa', x: 1610, z: 1095, giro: 90, l: 260, p: 88, cores: { tampo: '#ece9e4', metal: '#e9e4dc' } },
    { slug: 'jardineira', x: 1815, z: 600, giro: 90, l: 380, p: 50, a: 50, cores: { alvenaria: '#9a968f' } },
  ],
  cassetes: [
    [1120, 1000],
    [1560, 560],
    [590, 600],
    [960, 200],
    [1610, 1100],
  ],
  centros: {
    entrada: [740, 1300],
    living: [1100, 1200],
    cozinha: [600, 1000],
    varanda: [1620, 1100],
    suitem: [1560, 500],
    closet: [1170, 480],
    bwcm: [1300, 180],
    suite1: [590, 600],
    suite2: [950, 250],
    servico: [200, 1000],
    lavabo: [560, 1280],
  },
  itens: [
    // Living: estante com TV, poltrona de couro, poste de luz; jantar redondo com cadeiras estofadas claras
    { f: () => mv.estanteNichos(m(1353 - 820), 2.6, 0.36), x: 1086, z: 1478, giro: 180 },
    { f: () => mv.poltronaCouro(), x: 945, z: 1395, giro: olhar(945, 1395, 1100, 1250) },
    { f: () => mv.posteLuz(), x: 838, z: 1440, livre: true },
    ...Array.from({ length: 6 }, (_, k) => {
      const a = (k / 6) * Math.PI * 2 + Math.PI / 6
      const x = 1126 + Math.sin(a) * 125
      const z = 860 + Math.cos(a) * 125
      return { f: () => mv.cadeiraPreta('linho'), x, z, giro: olhar(x, z, 1126, 860) }
    }),
    // Varanda: mesa longa de mármore com 8 cadeiras claras, bancada gourmet, árvore de galhos
    ...[985, 1060, 1135, 1210].flatMap((z) => [
      { f: () => mv.cadeiraPreta('linho'), x: 1518, z, giro: -90 },
      { f: () => mv.cadeiraPreta('linho'), x: 1703, z, giro: 90 },
    ]),
    { f: () => mv.bancadaGourmet(m(1743 - 1388), 0.8, -1), x: 1565, z: 1442, giro: 180 },
    { f: () => mv.arvoreGalhos(), x: 1820, z: 1335 },
    // Cozinha e serviço
    { f: () => mv.bancadaCozinha(m(820 - 375), { cuba: m(460 - 597), cooktop: m(630 - 597), aereos: true }), x: 597, z: 857 },
    { f: () => mv.torreCozinha(m(700 - 480), 0.76, 2.4, -1), x: 590, z: 1137, giro: 180 },
    { f: () => mv.armario(m(825 - 700), 2.4, 0.6, 'madeira'), x: 762, z: 1137, giro: 180 },
    { f: () => mv.lavanderia(m(355 - 130)), x: 242, z: 965 },
    { f: () => mv.condensadora(), x: 140, z: 806 },
    { f: () => mv.condensadora(), x: 270, z: 806 },
    { f: () => mv.gabinete(0.7, 'ripado', 1, false, 'redonda'), x: 610, z: 1323, giro: 180 },
    // Banhos e despensa: vasos sanitários e a estante da despensa (modelos da Tripo)
    { f: () => mv.vasoSanitario(), x: 515, z: 1255 },
    { f: () => mv.vasoSanitario(), x: 550, z: 152, giro: 180 },
    { f: () => mv.vasoSanitario(), x: 550, z: 262 },
    { f: () => mv.vasoSanitario(), x: 1208, z: 72 },
    { f: () => mv.despensa(1.1), x: 355, z: 1330, giro: 180 },
    // Suíte 1
    { f: () => mv.cabeceiraRipada(m(805 - 375), 1.1, 'grafite'), x: 590, z: 788, giro: 180 },
    { f: () => mv.cama(m(520 - 380), 2.05), x: 450, z: 640, giro: 180 },
    { f: () => mv.armario(m(790 - 570), 2.45, 0.53, 'fume'), x: 740, z: 680, giro: 90 },
    // Suíte 2
    { f: () => mv.cama(1.15, 2.05, 'manta-verde', 'manta-verde'), x: 1078, z: 255, giro: 180 },
    { f: () => mv.armario(m(390 - 155), 2.45, 0.5, 'salvia'), x: 772, z: 272, giro: -90 },
    { f: () => mv.arandelasRedondas(), x: 1078, z: 386, giro: 180, elev: 1.3, livre: true },
    // Suíte master
    { f: () => mv.cabeceiraRipada(m(1763 - 1383), 1.15, 'freijo', 1.65), x: 1573, z: 322 },
    { f: () => mv.cama(1.65, 2.05), x: 1560, z: 470 },
    { f: () => mv.quadro(1.0, 0.72), x: 1560, z: 324, elev: 1.45, livre: true },
    { f: () => mv.arandelaBraco(), x: 1433, z: 324, elev: 1.3, livre: true },
    { f: () => mv.arandelaBraco(), x: 1703, z: 324, elev: 1.3, livre: true },
    { f: () => mv.cortina(m(670 - 410)), x: 1755, z: 540, giro: 90, livre: true },
    { f: () => mv.armario(m(1768 - 1378), 2.5, 0.57, 'branco'), x: 1573, z: 737, giro: 180 },
    { f: () => mv.armario(m(1373 - 973), 2.5, 0.6, 'branco'), x: 1173, z: 585, giro: 180 },
    // Banheiros
    { f: () => mv.gabinete(m(330 - 130), 'ripado', 2), x: 1173 + 0.26 / K_B, z: 230, giro: -90 },
    { f: () => mv.gabinete(0.75, 'grafite', 1), x: 650, z: 190 - 0.26 / K_B, giro: 180 },
    { f: () => mv.gabinete(0.75, 'salvia', 1), x: 650, z: 215 + 0.26 / K_B },
  ],
  pontos: [
    ['entrada', 'Entrada', 740, 1330, 1100, 900],
    ['living', 'Living', 870, 1420, 1300, 900],
    ['cozinha', 'Cozinha', 600, 1030, 600, 850, -28],
    ['varanda', 'Varanda gourmet', 1450, 1340, 1610, 950],
    ['suitem', 'Suíte master', 1560, 700, 1560, 330],
    ['closet', 'Closet', 1000, 480, 1350, 480],
    ['bwcm', 'Banho master', 1300, 200, 1196, 230, -14],
    ['suite1', 'Suíte 1', 680, 520, 440, 720, -14],
    ['suite2', 'Suíte 2', 870, 330, 1090, 210, -12],
    ['servico', 'Área de serviço', 200, 1120, 200, 950, -28],
    ['lavabo', 'Lavabo', 560, 1320, 560, 1230, -22],
  ],
  decorar: (decor) => {
    // Mesa redonda de jantar (madeira); as cadeiras estão nos itens.
    mesaRedonda(decor, 1126, 860, 200, 0.76, 'madeira-clara', 'madeira-clara')
    // Sofá curvo creme, de frente para o tapete, e a poltrona caramelo.
    sofaCurvo(decor, [
      [935, 1290],
      [955, 1160],
      [1060, 1112],
      [1180, 1112],
      [1262, 1160],
      [1268, 1250],
    ])
    mesaRedonda(decor, 1180, 1330, 90, 0.38, 'madeira-clara', 'madeira-clara')
  },
}

// --- Montagem ---------------------------------------------------------------------------------------

async function imagemDaPlanta(arquivo: string) {
  const img = new Image()
  img.src = `${BASE}/${arquivo}`
  await img.decode()
  return img
}

export async function montarApartamento(qual: 'a' | 'b' = 'a'): Promise<Cena3D> {
  const def = qual === 'b' ? plantaB : plantaA
  const [img] = await Promise.all([imagemDaPlanta(def.imagem), prepararFotos(), mv.carregarModelos()])
  usarEscala(def.larg, def.prof)
  const { paredes, vaos, molhadas, areaComum, pecas } = def
  // Alfa da planta (onde é apartamento), numa grade pequena: para saber o que é "fora".
  const c = document.createElement('canvas')
  c.width = 400
  c.height = Math.round((400 * img.height) / img.width)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, c.width, c.height)
  const alfa = ctx.getImageData(0, 0, c.width, c.height).data
  /** Em px da planta (1997 de largura). */
  const naPlanta = (xp: number, zp: number) => {
    const i = Math.floor((xp / 1997) * c.width)
    const j = Math.floor((zp / ((1997 * PROF) / LARG)) * c.height)
    return i >= 0 && j >= 0 && i < c.width && j < c.height && alfa[(j * c.width + i) * 4 + 3] > 10 && !dentroDe(areaComum, xp, zp)
  }
  const revestDoLado = (xp: number, zp: number): Revest =>
    !naPlanta(xp, zp) ? 'fachada' : dentroDe(molhadas, xp, zp) ? 'banho' : 'pintura'

  const grupo = new THREE.Group()
  grupo.name = `Bellver - ${def.nome}`
  const obra = new Obra()
  const teto: THREE.Object3D[] = []

  // Piso de verdade, como na planta: porcelanato no social, laminado nas suítes, cerâmica nos banhos e o
  // piso da varanda. Grade de 8 px (≈ 6 cm), juntando em retângulos por tipo de piso.
  const PASSO_PISO = 8
  const pisoEm = (xp: number, zp: number): Revest | null =>
    !naPlanta(xp, zp)
      ? null
      : dentroDe(molhadas, xp, zp)
        ? 'piso-banho'
        : dentroDe(def.quartos, xp, zp)
          ? 'piso-quarto'
          : dentroDe(def.varanda, xp, zp)
            ? 'piso-varanda'
            : def.tecnica && dentroDe(def.tecnica, xp, zp)
              ? 'piso-externo'
              : 'piso-social'
  const ni = Math.ceil(1997 / PASSO_PISO)
  const nj = Math.ceil((1997 * PROF) / LARG / PASSO_PISO)
  const tipoCel: (Revest | null)[] = []
  for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) tipoCel.push(pisoEm((i + 0.5) * PASSO_PISO, (j + 0.5) * PASSO_PISO))
  const usada = new Uint8Array(ni * nj)
  for (let j = 0; j < nj; j++)
    for (let i = 0; i < ni; i++) {
      const t = tipoCel[j * ni + i]
      if (!t || usada[j * ni + i]) continue
      let w = 1
      while (i + w < ni && tipoCel[j * ni + i + w] === t && !usada[j * ni + i + w]) w++
      let h = 1
      linhas: while (j + h < nj) {
        for (let k = 0; k < w; k++) if (tipoCel[(j + h) * ni + i + k] !== t || usada[(j + h) * ni + i + k]) break linhas
        h++
      }
      for (let a = 0; a < h; a++) for (let b = 0; b < w; b++) usada[(j + a) * ni + i + b] = 1
      const x0 = i * PASSO_PISO
      const z0 = j * PASSO_PISO
      obra.caixa(X(x0), -0.06, Z(z0), X(x0 + w * PASSO_PISO), 0, Z(z0 + h * PASSO_PISO), ['concreto', 'concreto', t, 'concreto', 'concreto', 'concreto'])
    }
  // Tapetes (os da planta), bem rentes ao piso.
  for (const tp of def.tapetes) {
    const geo =
      'r' in tp
        ? new THREE.BoxGeometry(m(tp.r[2] - tp.r[0]), 0.012, m(tp.r[3] - tp.r[1])).translate(X((tp.r[0] + tp.r[2]) / 2), 0.008, Z((tp.r[1] + tp.r[3]) / 2))
        : new THREE.CylinderGeometry(1, 1, 0.012, 64).scale(m(tp.rx), 1, m(tp.rz)).translate(X(tp.cx), 0.008, Z(tp.cz))
    geo.deleteAttribute('uv')
    obra.geometria('tapete', geo)
  }

  // Forro em toda a projeção (fica escondido na vista de maquete).
  obra.caixa(X(0), H, Z(0), X(1997), H + 0.12, Z((1997 * PROF) / LARG), ['concreto', 'concreto', 'concreto', 'teto', 'concreto', 'concreto'], { teto: true })
  // Spots: grade de 1,3 m nos ambientes.
  for (let xp = 120; xp < 1990; xp += 190)
    for (let zp = 90; zp < (1997 * PROF) / LARG; zp += 190)
      if (naPlanta(xp, zp) && !paredes.some((r) => dentroDe([r], xp, zp)))
        obra.geometria('luz', new THREE.CylinderGeometry(0.04, 0.04, 0.01, 20).translate(X(xp), H - 0.005, Z(zp)), true)
  for (const [x, z] of def.cassetes) cassete(teto, grupo, x, z)

  // Paredes: cada face com o revestimento do lado para onde olha.
  const parede = (r: Rect, y0: number, y1: number, barra: boolean) => {
    const [a, b, cc, d] = r
    const mz = (b + d) / 2
    const mx = (a + cc) / 2
    const faces: Faces = [
      revestDoLado(cc + 6, mz),
      revestDoLado(a - 6, mz),
      'pintura',
      'pintura',
      revestDoLado(mx, d + 6),
      revestDoLado(mx, b - 6),
    ]
    obra.caixa(X(a), y0, Z(b), X(cc), y1, Z(d), faces, { barra })
  }
  for (const r of paredes) parede(r, 0, H, true)

  // Rodapé onde a parede dá para dentro.
  for (const [a, b, cc, d] of paredes) {
    const horizontal = cc - a > d - b
    for (const s of [-1, 1]) {
      const xp = horizontal ? (a + cc) / 2 : s < 0 ? a - 4 : cc + 4
      const zp = horizontal ? (s < 0 ? b - 4 : d + 4) : (b + d) / 2
      if (!naPlanta(xp, zp)) continue
      if (horizontal) {
        const z = s < 0 ? Z(b) - 0.012 : Z(d)
        obra.caixa(X(a), 0, z, X(cc), 0.07, z + 0.012, todas('rodape'))
      } else {
        const x = s < 0 ? X(a) - 0.012 : X(cc)
        obra.caixa(x, 0, Z(b), x + 0.012, 0.07, Z(d), todas('rodape'))
      }
    }
  }

  // Vãos.
  for (const v of vaos) {
    const [a, b, cc, d] = v.r
    const horizontal = cc - a >= d - b
    const caixa = (u0: number, y0: number, w0: number, u1: number, y1: number, w1: number, r: Revest, barra = false) =>
      horizontal
        ? obra.caixa(X(u0), y0, Z(w0), X(u1), y1, Z(w1), todas(r), { barra })
        : obra.caixa(X(w0), y0, Z(u0), X(w1), y1, Z(u1), todas(r), { barra })
    const [u0, u1, w0, w1] = horizontal ? [a, cc, b, d] : [b, d, a, cc]
    const meio = (w0 + w1) / 2
    const f = 0.05 / K
    if (v.tipo === 'porta') {
      const topo = v.topo ?? 2.1
      parede(v.r, topo, H, false)
      // Porta completa (batente, guarnição, soleira, folha aberta, maçaneta). A de entrada é de madeira.
      const lado = (v.folha ?? 1) as 1 | -1
      const { peca, folha } = mv.porta(m(u1 - u0), m(w1 - w0), topo, horizontal ? lado : (-lado as 1 | -1), topo > 2.15)
      if (horizontal) peca.position.set(X(u0), 0, Z(meio))
      else {
        peca.position.set(X(meio), 0, Z(u0))
        peca.rotation.y = -Math.PI / 2
      }
      grupo.add(peca)
      void folha
      continue
    }
    if (v.tipo === 'guarda') {
      caixa(u0, 0, w0, u1, 0.12, w1, 'fachada', true)
      caixa(u0, 0.12, meio - 1, u1, 1.08, meio + 1, 'vidro', true)
      caixa(u0, 1.08, w0, u1, 1.12, w1, 'aluminio')
      continue
    }
    if (v.tipo === 'divisoria') {
      caixa(u0, 0, meio - 0.8, u1, 2.1, meio + 0.8, 'vidro', true)
      caixa(u0, 2.07, meio - 2, u1, 2.1, meio + 2, 'aluminio')
      continue
    }
    const base = v.base ?? 0
    const topo = v.topo ?? 2.45
    if (base > 0) parede(v.r, 0, base, base > 0.3)
    parede(v.r, topo, H, false)
    caixa(u0, base, meio - 3, u1, base + 0.05, meio + 3, 'aluminio')
    caixa(u0, topo - 0.05, meio - 3, u1, topo, meio + 3, 'aluminio')
    const n = Math.max(1, Math.round(m(u1 - u0) / 1.1))
    for (let k = 0; k <= n; k++) {
      const u = u0 + ((u1 - u0) * k) / n
      caixa(u - f / 2, base, meio - 3, u + f / 2, topo, meio + 3, 'aluminio')
    }
    if (v.tipo === 'vidro') {
      // Porta de correr: um painel aberto no meio, para passar.
      const um = (u0 + u1) / 2
      const ab = 0.6 / K
      caixa(u0, base + 0.05, meio - 1, um - ab, topo - 0.05, meio + 1, 'vidro', true)
      caixa(um + ab, base + 0.05, meio - 1, u1, topo - 0.05, meio + 1, 'vidro', true)
    } else caixa(u0, base + 0.05, meio - 1, u1, topo - 0.05, meio + 1, 'vidro', true)
  }

  // Móveis do catálogo, convertidos de px para metros.
  colocarMoveis(
    grupo,
    pecas.map((p) => ({ ...p, x: X(p.x), z: Z(p.z) })),
  )

  // Peças do decorado com forma própria.
  const decor = new THREE.Group()
  decor.name = 'decorado'
  def.decorar(decor)
  const livres = new THREE.Group()
  livres.name = 'decorado-parede'
  for (const it of def.itens) {
    const o = it.f()
    o.position.set(X(it.x), it.elev ?? 0, Z(it.z))
    o.rotation.y = THREE.MathUtils.degToRad(-(it.giro ?? 0))
    ;(it.livre ? livres : decor).add(o)
  }
  grupo.add(livres)
  grupo.add(decor)
  decor.updateMatrixWorld(true)
  // Móveis do decorado: não barram o passo (só as paredes); somem quando a pessoa está sobre eles.
  decor.children.forEach((o) => marcarPisavel(o))
  def.estante && estante(obra, def.estante)

  obra.montar(grupo, teto)
  // Luz assada nos móveis (oclusão e sombra de contato): o que faz parecer de verdade, até na RA.
  assarLuz(grupo, pisaveis(grupo).map((p) => p.o), teto)

  // yaw do tour: 0 = olhando para -z (cima da planta), positivo = à direita.
  const pontos: Ponto[] = def.pontos.map(([id, nome, x, z, tx, tz, pitch]) => ({
    id,
    nome,
    x: X(x),
    z: Z(z),
    yaw: (Math.atan2(tx - x, -(tz - z)) * 180) / Math.PI,
    pitch,
    info: infos[id],
    cx: X(def.centros[id]?.[0] ?? x),
    cz: Z(def.centros[id]?.[1] ?? z),
  }))

  const dentro = (x: number, z: number) => naPlanta((x - DX) / K, (z - DZ) / K)
  const pode = teste(dentro, obra.obstaculos)
  return {
    grupo,
    teto,
    mapa: { url: `${BASE}/${def.imagem}`, larg: LARG, prof: PROF },
    pontos: pontosLivres(pontos, pode),
    pode,
    centro: new THREE.Vector3(0, 0, 0),
    raio: 9.5,
    sol: new THREE.Vector3(0.75, 0.55, 0.6).normalize(),
    externo: false,
    secao: obra.secao,
  }
}
