/*
 * Base comum dos espaços do lazer do Bellver (src/lib/bellverLazer.ts): medidas do pavilhão, formas e peças
 * usadas por mais de um espaço. Cada espaço tem o seu arquivo nesta pasta (o que só ele tem).
 */
import * as THREE from 'three'
import { material, Obra, todas, type Movel, type Ponto, type Rect, type Revest, type Vao } from '../bellverCena'

export const L = 22
export const P = 17
export const PAV_X = -21
export const PAV_Z = -16

/** Espaços do pavilhão, em x local (0 a 42), todos de z 0 (fundo) a 9 (vidro para o deck). */
export const espacos = {
  salao: [0, 8],
  gourmet: [8, 15],
  sports: [15, 22],
  fitness: [22, 29],
  kids: [29, 35],
  indoor: [35, 42],
} as const

/** O que um espaço recebe para se montar. */
export type Ctx = {
  grupo: THREE.Group
  obra: Obra
  /** Móveis do catálogo (bellverCena), em metros do mundo: entram no fim, só os de dentro do recorte. */
  moveis: Movel[]
  /** Ponto do pavilhão (x de 0 a 42, z de 0 = fundo a 9 = vidro) em metros do mundo. */
  em: (x: number, z: number) => readonly [number, number]
}

/** O que só um espaço tem. */
export type Detalhe = {
  /** Contornos das piscinas (furos no piso): roda antes dos pisos. */
  furos?: (c: Ctx) => [number, number][][]
  /** Monta o espaço (paredes próprias, revestimentos, móveis, objetos). */
  montar: (c: Ctx) => void
  /** Modelos .glb de bellverMoveis que o espaço usa (baixados antes de montar). */
  modelos?: string[]
  /** Vãos da fachada/paredes deste espaço do pavilhão (no lugar dos padrões), em coordenadas do pavilhão. */
  vaos?: Vao[]
  /** Área do espaço (planta, m), no lugar do recorte padrão da lista de ambientes. */
  recorte?: Rect
  /** Onde a pessoa chega (no lugar do padrão da lista de ambientes). */
  ponto?: Partial<Pick<Ponto, 'x' | 'z' | 'yaw' | 'pitch'>>
}

export type { Rect, Revest }

// --- Formas -------------------------------------------------------------------------------------------

/** Polígono com cantos arredondados (raio r), em pontos x/z. */
export function arredondar(pts: [number, number][], r: number, passos = 8): [number, number][] {
  const saida: [number, number][] = []
  const n = pts.length
  for (let i = 0; i < n; i++) {
    const a = new THREE.Vector2(...pts[(i - 1 + n) % n])
    const b = new THREE.Vector2(...pts[i])
    const c = new THREE.Vector2(...pts[(i + 1) % n])
    const ba = a.clone().sub(b).normalize()
    const bc = c.clone().sub(b).normalize()
    const ang = Math.acos(THREE.MathUtils.clamp(ba.dot(bc), -1, 1))
    const d = Math.min(r / Math.tan(ang / 2), a.distanceTo(b) / 2, c.distanceTo(b) / 2)
    const p1 = b.clone().add(ba.clone().multiplyScalar(d))
    const p2 = b.clone().add(bc.clone().multiplyScalar(d))
    for (let k = 0; k <= passos; k++) {
      const t = k / passos
      // Bézier quadrática pelo canto: curva suave entre p1 e p2.
      const q = p1
        .clone()
        .multiplyScalar((1 - t) ** 2)
        .add(b.clone().multiplyScalar(2 * (1 - t) * t))
        .add(p2.clone().multiplyScalar(t * t))
      saida.push([q.x, q.y])
    }
  }
  return saida
}

/** Desloca o polígono para fora (borda da piscina), pela bissetriz de cada vértice. */
export function afastar(pts: [number, number][], d: number): [number, number][] {
  const n = pts.length
  const area = pts.reduce((s, p, i) => s + p[0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * p[1], 0)
  const sinal = area > 0 ? -1 : 1
  return pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n]
    const c = pts[(i + 1) % n]
    const n1 = new THREE.Vector2(-(p[1] - a[1]), p[0] - a[0]).normalize()
    const n2 = new THREE.Vector2(-(c[1] - p[1]), c[0] - p[0]).normalize()
    const nm = n1
      .add(n2)
      .normalize()
      .multiplyScalar(d * sinal)
    return [p[0] + nm.x, p[1] + nm.y]
  })
}

export const forma = (pts: [number, number][]) => new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)))

let pastilhas: THREE.CanvasTexture | null = null
/** Pastilha de vidro azul (2 × 2 cm), desenhada uma vez. */
export function texturaPastilha(cor = '#2f7fb8') {
  if (pastilhas) return pastilhas
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const g = c.getContext('2d')!
  g.fillStyle = '#e8eef2'
  g.fillRect(0, 0, 512, 512)
  const base = new THREE.Color(cor)
  const n = 25
  const t = 512 / n
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const v = base.clone().offsetHSL(0, 0, ((Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1) * 0.08)
      g.fillStyle = `#${v.getHexString()}`
      g.fillRect(i * t + 1, j * t + 1, t - 2, t - 2)
    }
  pastilhas = new THREE.CanvasTexture(c)
  pastilhas.colorSpace = THREE.SRGBColorSpace
  pastilhas.wrapS = pastilhas.wrapT = THREE.RepeatWrapping
  pastilhas.repeat.set(2, 2)
  return pastilhas
}

/**
 * Piscina de verdade: espelho d'água, fundo e paredes do tanque em pastilha, borda (bordo) arredondada
 * em pedra clara. `pts` em metros (x, z) já no lugar.
 */
export function piscina(grupo: THREE.Group, obra: Obra, pts: [number, number][], prof: number, agua: string, revestimento: 'pastilha' | 'pedra') {
  const contorno = arredondar(pts, 0.7)
  const externo = afastar(contorno, 0.38)
  const matTanque =
    revestimento === 'pastilha'
      ? new THREE.MeshStandardMaterial({
          map: texturaPastilha(),
          roughness: 0.3,
        })
      : new THREE.MeshStandardMaterial({ color: '#7f9f92', roughness: 0.55 })
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, nome: string, sombra = true) => {
    const m = new THREE.Mesh(geo, mat)
    m.name = nome
    m.receiveShadow = true
    m.castShadow = sombra
    grupo.add(m)
    return m
  }
  // Fundo
  const fundo = new THREE.ShapeGeometry(forma(contorno)).rotateX(-Math.PI / 2).translate(0, -prof, 0)
  uvMetros(fundo)
  add(fundo, matTanque, 'piscina-fundo', false)
  // Paredes do tanque (viradas para dentro)
  const pos: number[] = []
  for (let i = 0; i < contorno.length; i++) {
    const [ax, az] = contorno[i]
    const [bx, bz] = contorno[(i + 1) % contorno.length]
    pos.push(ax, -prof, az, bx, -prof, bz, bx, -0.02, bz, ax, -prof, az, bx, -0.02, bz, ax, -0.02, az)
  }
  const paredes = new THREE.BufferGeometry()
  paredes.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  paredes.computeVertexNormals()
  uvMetros(paredes, true)
  add(
    paredes,
    new THREE.MeshStandardMaterial({
      map: matTanque.map,
      color: matTanque.color,
      roughness: 0.3,
      side: THREE.DoubleSide,
    }),
    'piscina-parede',
    false,
  )
  // Espelho d'água
  const espelho = new THREE.MeshPhysicalMaterial({
    color: agua,
    roughness: 0.04,
    transmission: 0,
    transparent: true,
    opacity: 0.55,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    depthWrite: false,
  })
  add(new THREE.ShapeGeometry(forma(contorno)).rotateX(-Math.PI / 2).translate(0, -0.1, 0), espelho, 'agua', false)
  // Borda em pedra clara arredondada
  const borda = forma(externo)
  borda.holes.push(new THREE.Path(contorno.map(([x, z]) => new THREE.Vector2(x, -z))))
  const geoBorda = new THREE.ExtrudeGeometry(borda, {
    depth: 0.05,
    bevelEnabled: true,
    bevelSize: 0.02,
    bevelThickness: 0.02,
    bevelSegments: 2,
    curveSegments: 6,
  })
  geoBorda.rotateX(-Math.PI / 2)
  uvMetros(geoBorda)
  add(geoBorda, material('marmore'), 'borda')
  // A água barra o passo (contorno exato, não a caixa: o deck em volta fica livre).
  obra.poligonos.push(contorno)
  return externo
}

/** Piso plano (y) num retângulo, com recortes (as piscinas). */
export function pisoComFuros(grupo: THREE.Group, r: Rect, furos: [number, number][][], revest: Revest, y = 0) {
  const s = forma([
    [r[0], r[1]],
    [r[2], r[1]],
    [r[2], r[3]],
    [r[0], r[3]],
  ])
  for (const f of furos) s.holes.push(new THREE.Path(f.map(([x, z]) => new THREE.Vector2(x, -z))))
  const geo = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, y, 0)
  uvMetros(geo)
  const m = new THREE.Mesh(geo, material(revest))
  m.receiveShadow = true
  m.name = `piso-${revest}`
  grupo.add(m)
}

/** UV em metros (planar), para as texturas repetirem no tamanho certo. */
export function uvMetros(geo: THREE.BufferGeometry, vertical = false) {
  const p = geo.getAttribute('position')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = vertical ? p.getX(i) + p.getZ(i) : p.getX(i)
    uv[i * 2 + 1] = vertical ? p.getY(i) : p.getZ(i)
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

export function mesaRedonda(obra: Obra, x: number, z: number, d: number, h: number, tampo: Revest, base: Revest) {
  obra.geometria(tampo, new THREE.CylinderGeometry(d / 2, d / 2, 0.035, 40).translate(x, h - 0.018, z))
  obra.geometria(base, new THREE.CylinderGeometry(0.05, 0.05, h - 0.035, 12).translate(x, (h - 0.035) / 2, z))
  obra.geometria(base, new THREE.CylinderGeometry(d * 0.28, d * 0.3, 0.03, 32).translate(x, 0.015, z))
}

/** Mesa redonda com cadeiras em volta (como as do salão, do gourmet e do sports bar). */
export function conjunto(obra: Obra, moveis: Movel[], x: number, z: number, d: number, n: number, tampo: Revest, cadeira: Record<string, string>) {
  mesaRedonda(obra, x, z, d, 0.75, tampo, 'metal-preto')
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + Math.PI / n
    const r = d / 2 + 0.38
    moveis.push({
      slug: 'cadeira',
      x: x + Math.sin(a) * r,
      z: z + Math.cos(a) * r,
      giro: 180 - (a * 180) / Math.PI,
      cores: cadeira,
    })
  }
}

/** Forro de ripas de madeira (piscina indoor, Garden Gourmet). */
export function forroRipado(obra: Obra, x0: number, z0: number, x1: number, z1: number, h: number) {
  for (let x = x0 + 0.06; x < x1; x += 0.12) obra.caixa(x, h - 0.08, z0, x + 0.05, h - 0.01, z1, todas('madeira-clara'), { teto: true })
}

/** Móveis do catálogo dados em coordenadas do pavilhão, passados para o mundo. */
export const doPav = (ms: Movel[]): Movel[] => ms.map((m) => ({ ...m, x: PAV_X + m.x, z: PAV_Z + m.z }))
