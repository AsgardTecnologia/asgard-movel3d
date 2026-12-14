/*
 * Móveis do decorado do Bellver, modelados a partir das fotos e do tour 360 do apartamento decorado:
 * estante de madeira com nichos iluminados e TV, poltronas de couro em estrutura de madeira, puffs e
 * sofá terracota, mesa de centro oval, postes de luz pretos, mesa de jantar oval com cadeiras pretas,
 * bancada gourmet, árvore de galhos secos, camas com manta, cabeceira ripada, marcenaria verde-sálvia,
 * guarda-roupa de vidro fumê, gabinetes de banheiro com cuba de apoio, cozinha com torre quente e
 * geladeira inox, lavanderia.
 *
 * Convenção: cada peça em metros, centrada na sua área no chão (y = 0), com a frente para +z.
 * No fim, as malhas de cada peça são fundidas por material (poucas chamadas de desenho no celular).
 */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import urlDracoWrapper from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url'
import urlDracoWasm from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url'
import urlCooktop from '../assets/moveis/cooktop-bellver.glb?url'
import urlPoltrona from '../assets/moveis/poltrona-couro-bellver.glb?url'
import urlAbajur from '../assets/moveis/abajur-bellver.glb?url'
import urlCafeteira from '../assets/moveis/cafeteira-bellver.glb?url'
import urlCriadoMudo from '../assets/moveis/criado-mudo-bellver.glb?url'
import urlMaquinaLavar from '../assets/moveis/maquina-lavar-bellver.glb?url'
import urlSofa from '../assets/moveis/sofa-bellver.glb?url'
import urlPuff from '../assets/moveis/puff-bellver.glb?url'
import urlMesaCentro from '../assets/moveis/mesa-centro-bellver.glb?url'
import urlMesaApoio from '../assets/moveis/mesa-apoio-bellver.glb?url'
import urlCadeiraJantar from '../assets/moveis/cadeira-jantar-bellver.glb?url'
import urlMesaJantar from '../assets/moveis/mesa-jantar-bellver.glb?url'
import urlAparador from '../assets/moveis/aparador-bellver.glb?url'
import urlCama from '../assets/moveis/cama-bellver.glb?url'
import urlCentroMesa from '../assets/moveis/centro-mesa-bellver.glb?url'
import urlArvoreGalhos from '../assets/moveis/arvore-galhos-bellver.glb?url'
import urlCadeiraEscrivaninha from '../assets/moveis/cadeira-escrivaninha-bellver.glb?url'
import urlArandelaBraco from '../assets/moveis/arandela-braco-bellver.glb?url'
import urlPosteLuz from '../assets/moveis/poste-luz-bellver.glb?url'
import urlVasoPlanta from '../assets/moveis/vaso-planta-bellver.glb?url'
import urlVasoSanitario from '../assets/moveis/vaso-sanitario-bellver.glb?url'
import urlCubaApoio from '../assets/moveis/cuba-apoio-bellver.glb?url'
import urlMisturador from '../assets/moveis/misturador-bellver.glb?url'
import urlTorneiraCozinha from '../assets/moveis/torneira-cozinha-bellver.glb?url'
import urlGeladeira from '../assets/moveis/geladeira-bellver.glb?url'
import urlCestoRoupa from '../assets/moveis/cesto-roupa-bellver.glb?url'
import urlCestoOrganizador from '../assets/moveis/cesto-organizador-bellver.glb?url'
import urlPote from '../assets/moveis/pote-bellver.glb?url'
import urlAspirador from '../assets/moveis/aspirador-bellver.glb?url'
import urlSofaCurvo from '../assets/moveis/sofa-curvo-bellver.glb?url'
import urlCondensadora from '../assets/moveis/condensadora-bellver.glb?url'
import urlCubaRedonda from '../assets/moveis/cuba-redonda-bellver.glb?url'
// Peças reais baixadas em SketchUp (.skp), convertidas no Blender (já em metros, com os materiais do fabricante).
import urlMesaCone from '../assets/moveis/mesa-cone-bellver.glb?url'
import urlMesaCabeceiraArco from '../assets/moveis/mesa-cabeceira-arco-bellver.glb?url'
import urlChaleira from '../assets/moveis/chaleira-bellver.glb?url'
import urlTorradeira from '../assets/moveis/torradeira-bellver.glb?url'
import urlMicroOndas from '../assets/moveis/micro-ondas-bellver.glb?url'
import urlQuadroCrimson from '../assets/moveis/quadro-crimson-bellver.glb?url'
import urlQuadroVik from '../assets/moveis/quadro-vik-bellver.glb?url'
import urlQuadroBraies from '../assets/moveis/quadro-braies-bellver.glb?url'
import urlAlmofadaBotteh from '../assets/moveis/almofada-botteh-bellver.glb?url'
import urlAlmofadaTurim from '../assets/moveis/almofada-turim-bellver.glb?url'
import urlLegPress from '../assets/moveis/leg-press-bellver.glb?url'
import urlPapelEucalipto from '../assets/moveis/papel-eucalipto.jpg?url'
import { criarPeca } from './pecas3d'
import { material, type Revest } from './bellverCena'

type G = THREE.Group

function malha(g: G, geo: THREE.BufferGeometry, r: Revest, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material(r))
  m.position.set(x, y, z)
  m.castShadow = r !== 'led' && r !== 'fume' && r !== 'cortina'
  m.receiveShadow = true
  g.add(m)
  return m
}
/**
 * Revestimento projetado pelos três eixos ao mesmo tempo (triplanar), em metros, nas coordenadas do objeto.
 * Para as formas curvas da Tripo (puff, sofá, cadeiras): a foto não estica nem faz costura onde a superfície
 * vira de um eixo para outro. É uma subclasse (e não um onBeforeCompile solto) para valer também nas cópias
 * que a luz assada e a RA fazem com clone().
 */
class MaterialTriplanar extends THREE.MeshPhysicalMaterial {
  triMapa = new THREE.Vector4(1, 1, 0, 0)
  triAspereza = new THREE.Vector4(1, 1, 0, 0)
  override onBeforeCompile(s: THREE.WebGLProgramParametersWithUniforms) {
    s.uniforms.triMapa = { value: this.triMapa }
    s.uniforms.triAspereza = { value: this.triAspereza }
    s.vertexShader =
      'varying vec3 vTriP;\nvarying vec3 vTriN;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTriP = position;\nvTriN = normal;')
    s.fragmentShader =
      `varying vec3 vTriP;
varying vec3 vTriN;
uniform vec4 triMapa;
uniform vec4 triAspereza;
vec4 tri(sampler2D t, vec4 k) {
  vec3 w = pow(abs(normalize(vTriN)), vec3(4.0));
  w /= w.x + w.y + w.z;
  return texture2D(t, vTriP.zy * k.xy + k.zw) * w.x + texture2D(t, vTriP.xz * k.xy + k.zw) * w.y + texture2D(t, vTriP.xy * k.xy + k.zw) * w.z;
}
` +
      s.fragmentShader
        .replace('#include <map_fragment>', '#ifdef USE_MAP\ndiffuseColor *= tri(map, triMapa);\n#endif')
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor = roughness;\n#ifdef USE_ROUGHNESSMAP\nroughnessFactor *= tri(roughnessMap, triAspereza).g;\n#endif',
        )
  }
  override customProgramCacheKey() {
    return 'triplanar'
  }
  override copy(o: MaterialTriplanar) {
    super.copy(o)
    if (o.triMapa) this.triMapa.copy(o.triMapa)
    if (o.triAspereza) this.triAspereza.copy(o.triAspereza)
    return this
  }
}
const cacheTri = new Map<Revest, THREE.Material>()
const repeticao = (t: THREE.Texture | null) => new THREE.Vector4(t?.repeat.x ?? 1, t?.repeat.y ?? 1, t?.offset.x ?? 0, t?.offset.y ?? 0)
function materialTriplanar(r: Revest) {
  const ja = cacheTri.get(r)
  if (ja) return ja
  const base = material(r)
  let m: THREE.Material = base
  if (base instanceof THREE.MeshPhysicalMaterial && base.map) {
    const t = new MaterialTriplanar().copy(base as MaterialTriplanar)
    t.triMapa = repeticao(base.map)
    t.triAspereza = repeticao(base.roughnessMap)
    // O relevo (normal map) depende das UVs: sem ele, para não voltar a costura.
    t.normalMap = null
    t.name = `${r}-triplanar`
    m = t
  }
  cacheTri.set(r, m)
  return m
}

/** Caixa pelo canto de baixo/centro: (x, z) é o centro, y é a base. */
const caixa = (g: G, w: number, h: number, d: number, r: Revest, x: number, y: number, z: number) => malha(g, new THREE.BoxGeometry(w, h, d), r, x, y + h / 2, z)
const arred = (g: G, w: number, h: number, d: number, raio: number, r: Revest, x: number, y: number, z: number) =>
  malha(g, new RoundedBoxGeometry(w, h, d, 4, Math.min(raio, w / 2, h / 2, d / 2)), r, x, y + h / 2, z)
const cilindro = (g: G, rt: number, rb: number, h: number, r: Revest, x: number, y: number, z: number, seg = 32) =>
  malha(g, new THREE.CylinderGeometry(rt, rb, h, seg), r, x, y + h / 2, z)

/**
 * Estofado: caixa de cantos arredondados subdividida (mais faixas perto das bordas) e estufada no meio
 * da face de cima (e de baixo, se `dosDois`), com uma ondulação leve de tecido. Centrada na origem.
 * É o que dá cara de almofada de verdade aos assentos, encostos, travesseiros e colchões.
 */
function fofoGeo(w: number, h: number, d: number, raio: number, estufa = 0, dosDois = false, ruga = 0, semente = 1) {
  const r = Math.min(raio, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)
  const k = 4
  const passo = 0.07
  const seg = (L: number) => 2 * k + Math.max(1, Math.ceil((L - 2 * r) / passo))
  const [nx, ny, nz] = [seg(w), seg(h), seg(d)]
  const geo = new THREE.BoxGeometry(w, h, d, nx, ny, nz)
  // Reposiciona a grade: `k` faixas em cada borda (a parte que vira curva), o resto no meio.
  const remap = (c: number, L: number, n: number) => {
    const H = L / 2
    const j = Math.round(((c + H) / L) * n)
    const m = n - 2 * k
    if (j <= k) return -H + (j / k) * r
    if (j >= n - k) return H - ((n - j) / k) * r
    return -H + r + ((j - k) / m) * (L - 2 * r)
  }
  const p = geo.getAttribute('position')
  const v = new THREE.Vector3()
  const dentro = new THREE.Vector3()
  const [ix, iy, iz] = [w / 2 - r, h / 2 - r, d / 2 - r]
  for (let i = 0; i < p.count; i++) {
    v.set(remap(p.getX(i), w, nx), remap(p.getY(i), h, ny), remap(p.getZ(i), d, nz))
    dentro.set(THREE.MathUtils.clamp(v.x, -ix, ix), THREE.MathUtils.clamp(v.y, -iy, iy), THREE.MathUtils.clamp(v.z, -iz, iz))
    const dir = v.clone().sub(dentro)
    if (dir.lengthSq() > 1e-12) v.copy(dentro).add(dir.normalize().multiplyScalar(r))
    // Estufado: máximo no centro, zero nas bordas.
    const fx = Math.max(0, 1 - (v.x / (w / 2)) ** 2)
    const fz = Math.max(0, 1 - (v.z / (d / 2)) ** 2)
    const fy = v.y / (h / 2)
    if (estufa && (fy > 0 || dosDois)) v.y += estufa * fy * fx * fz
    if (ruga && fy > 0.3) v.y += ruga * fy * Math.sin(v.x * 23 + semente) * Math.sin(v.z * 17 + semente * 2.1) * fx
    p.setXYZ(i, v.x, v.y, v.z)
  }
  geo.deleteAttribute('normal')
  geo.deleteAttribute('uv')
  const liso = mergeVertices(geo, 1e-5)
  liso.computeVertexNormals()
  return liso
}
const fofo = (g: G, w: number, h: number, d: number, raio: number, r: Revest, x: number, y: number, z: number, estufa = 0, dosDois = false, ruga = 0) =>
  malha(g, fofoGeo(w, h, d, raio, estufa, dosDois, ruga, x * 7 + z * 3), r, x, y + h / 2, z)

/**
 * Manta/edredom sobre uma superfície `w × d` (em cima, y = 0 é o topo da superfície): uma placa fofa
 * maior que a superfície cujas sobras dobram para baixo pelas laterais (e pela peseira, em +z), com
 * caimento arredondado. `sobraX`/`sobraZ` é quanto tecido passa da borda.
 */
function caimentoGeo(w: number, d: number, esp: number, sobraX: number, sobraZ: number, estufa: number, ruga: number) {
  const geo = fofoGeo(w + 2 * sobraX, esp, d + sobraZ, Math.min(esp / 2, 0.03), estufa, false, ruga)
  geo.translate(0, esp / 2, sobraZ / 2)
  const p = geo.getAttribute('position')
  const rc = 0.05
  // Dobra um eixo: s = quanto passou da borda, t = altura na espessura.
  const dobra = (s: number, t: number): [number, number] => {
    const arco = (Math.PI / 2) * rc
    if (s <= arco) {
      const a = s / rc
      return [(rc + t) * Math.sin(a), (rc + t) * Math.cos(a) - rc]
    }
    return [rc + t, -rc - (s - arco)]
  }
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i)
    let y = p.getY(i)
    let z = p.getZ(i)
    const t = y
    const sx = Math.abs(x) - w / 2
    if (sx > 0) {
      const [dx, dy] = dobra(sx, t)
      x = Math.sign(x) * (w / 2 + dx)
      y = dy
    }
    const sz = z - d / 2
    if (sz > 0) {
      const [dz, dy] = dobra(sz, t)
      z = d / 2 + dz
      // Na quina (dobrou nos dois eixos) vale o mais caído.
      y = Math.min(y, dy)
    }
    p.setXYZ(i, x, y, z)
  }
  geo.computeVertexNormals()
  return geo
}

/** Folha lanceolada: nervura central dobrada em V e ponta caída. Base na origem, ao longo de +z. */
function folhaGeo(comp: number, larg: number, caida = 0.35) {
  const geo = new THREE.PlaneGeometry(1, 1, 4, 8)
  const p = geo.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const s = p.getX(i) * 2
    const t = p.getY(i) + 0.5
    const meia = (larg / 2) * Math.sin(Math.PI * Math.pow(t, 0.75)) * (t < 0.08 ? 0.4 : 1)
    const x = s * meia
    const y = Math.abs(s) * meia * 0.35 - t * t * comp * caida
    p.setXYZ(i, x, y, t * comp)
  }
  geo.computeVertexNormals()
  return geo
}

/** Pé de madeira torneado e afunilado (sofás, cama, cadeiras). */
const peCone = (g: G, h: number, rTopo: number, rBase: number, r: Revest, x: number, y: number, z: number) => cilindro(g, rTopo, rBase, h, r, x, y, z, 14)

/** Perfil 2D (z, y) com espessura `esp`, extrudado na largura (x). Para as faixas de couro e as cadeiras. */
function perfil(g: G, pts: [number, number][], esp: number, largura: number, r: Revest) {
  const ida = pts.map(([z, y]) => new THREE.Vector2(z, y))
  const volta = pts
    .map(([z, y], i) => {
      const a = pts[Math.max(0, i - 1)]
      const b = pts[Math.min(pts.length - 1, i + 1)]
      const n = new THREE.Vector2(-(b[1] - a[1]), b[0] - a[0]).normalize().multiplyScalar(esp)
      return new THREE.Vector2(z + n.x, y + n.y)
    })
    .reverse()
  const s = new THREE.Shape([...ida, ...volta])
  const geo = new THREE.ExtrudeGeometry(s, { depth: largura, bevelEnabled: false, curveSegments: 8 })
  // Shape no plano (z, y) → girar para que a extrusão seja em x.
  geo.rotateY(-Math.PI / 2).translate(largura / 2, 0, 0)
  return malha(g, geo, r)
}

/** Funde as malhas da peça por material. */
export function fundir(g: G) {
  g.updateMatrixWorld(true)
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert()
  const porMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
  const sombra = new Map<THREE.Material, boolean>()
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    let geo = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld))
    if (geo.index) geo = geo.toNonIndexed()
    for (const n of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(n)) geo.deleteAttribute(n)
    if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2))
    const mat = m.material as THREE.Material
    porMat.set(mat, [...(porMat.get(mat) ?? []), geo])
    sombra.set(mat, m.castShadow)
  })
  const nova = new THREE.Group()
  for (const [mat, geos] of porMat) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat)
    m.castShadow = sombra.get(mat) ?? true
    m.receiveShadow = true
    nova.add(m)
  }
  return nova
}

/** UV em metros nas faces (caixa): as texturas de madeira/tecido ficam no tamanho real. */
function uvMetros(g: G) {
  g.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.updateMatrixWorld(true)
    // Modelos da Tripo (curvos): projeção escolhida por triângulo. Por vértice, um triângulo que mistura dois
    // eixos estica a textura (manchas no tecido, veio da madeira ondulado).
    const porFace = !!m.userData.tripo
    if (porFace && m.geometry.index) m.geometry = m.geometry.toNonIndexed()
    const geo = m.geometry
    const p = geo.getAttribute('position')
    const n = geo.getAttribute('normal')
    if (!p || !n) return
    const uv = new Float32Array(p.count * 2)
    const v = new THREE.Vector3()
    const [a, b, c, f] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)
      if (porFace && i % 3 === 0) {
        a.fromBufferAttribute(p, i)
        b.fromBufferAttribute(p, i + 1).sub(a)
        c.fromBufferAttribute(p, i + 2).sub(a)
        f.crossVectors(b, c).transformDirection(m.matrixWorld)
      }
      const nx = porFace ? f.x : n.getX(i)
      const ny = porFace ? f.y : n.getY(i)
      const nz = porFace ? f.z : n.getZ(i)
      const ax = Math.abs(nx)
      const ay = Math.abs(ny)
      const az = Math.abs(nz)
      const [u, w] = ay >= ax && ay >= az ? [v.x, v.z] : ax >= az ? [v.z, v.y] : [v.x, v.y]
      uv[i * 2] = u
      uv[i * 2 + 1] = w
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  })
}

const pronto = (g: G) => {
  uvMetros(g)
  return fundir(g)
}

// --- Living -------------------------------------------------------------------------------------------

/** Estante de madeira do piso ao teto, nichos com fita de LED, objetos e a TV no meio. Fundo em -z. */
export function estanteNichos(l: number, a = 2.6, p = 0.4, tv = true) {
  const g = new THREE.Group()
  const e = 0.025
  caixa(g, l, a, 0.02, 'freijo', 0, 0, -p / 2 + 0.01)
  caixa(g, l, 0.1, p, 'freijo', 0, 0, 0)
  const cols = Math.max(3, Math.round(l / 0.42))
  const lins = Math.max(4, Math.round((a - 0.1) / 0.36))
  const lc = l / cols
  const lh = (a - 0.1) / lins
  for (let i = 0; i <= cols; i++) caixa(g, e, a - 0.1, p, 'freijo', -l / 2 + i * lc, 0.1, 0)
  // Vão da TV: colunas e linhas do meio sem prateleira.
  const tvCols = tv ? [Math.floor(cols / 2) - 2, Math.floor(cols / 2) + 1] : [-1, -1]
  const tvLins = tv ? [1, 3] : [-1, -1]
  for (let j = 0; j <= lins; j++) {
    const y = 0.1 + j * lh
    for (let i = 0; i < cols; i++) {
      const naTv = i >= tvCols[0] && i <= tvCols[1] && j > tvLins[0] && j <= tvLins[1]
      if (naTv) continue
      caixa(g, lc, e, p, 'freijo', -l / 2 + (i + 0.5) * lc, y, 0)
      // Fita de LED embaixo da prateleira de cima de cada nicho.
      if (j > 0) caixa(g, lc - e, 0.006, 0.012, 'led', -l / 2 + (i + 0.5) * lc, y - 0.007, p / 2 - 0.04)
    }
  }
  // Objetos nos nichos: livros, vasos, caixas (sempre os mesmos, sem sorteio a cada carga).
  let semente = 7
  const sorte = () => ((semente = (semente * 9301 + 49297) % 233280) / 233280)
  const capas: Revest[] = ['linho', 'manta-caramelo', 'grafite', 'tecido-terracota', 'madeira-clara']
  for (let j = 0; j < lins; j++)
    for (let i = 0; i < cols; i++) {
      if (i >= tvCols[0] && i <= tvCols[1] && j >= tvLins[0] && j < tvLins[1] + 1 && tv) continue
      const cx = -l / 2 + (i + 0.5) * lc
      const y = 0.1 + j * lh + e
      const r = sorte()
      if (r < 0.4) {
        const n = 3 + Math.floor(sorte() * 5)
        for (let k = 0; k < n; k++) caixa(g, 0.03, lh * (0.55 + sorte() * 0.25), 0.2, capas[Math.floor(sorte() * capas.length)], cx - lc * 0.3 + k * 0.035, y, 0)
      } else if (r < 0.65) cilindro(g, 0.05, 0.07, lh * 0.55, sorte() < 0.5 ? 'louca' : 'concreto-claro', cx, y, 0, 20)
      else if (r < 0.8) arred(g, lc * 0.5, lh * 0.25, 0.22, 0.03, 'madeira-clara', cx, y, 0)
    }
  if (tv) {
    const ty = 0.1 + (tvLins[0] + 1) * lh
    const th = (tvLins[1] - tvLins[0]) * lh
    const tw = (tvCols[1] - tvCols[0] + 1) * lc
    caixa(g, Math.min(tw - 0.1, 1.68), Math.min(th - 0.05, 0.95), 0.04, 'tv', 0, ty + 0.03, -p / 2 + 0.08)
  }
  return pronto(g)
}

/**
 * Modelos 3D de peças reais (preparados por scripts/*-glb.mjs): já em metros, base no chão, frente para
 * +z, uma malha por parte. Cada parte ganha um revestimento do decorado (mesma luz e textura do resto).
 */
// `textura: true`: o modelo traz a própria textura (fotos da Tripo, scripts/tripo-glb.mjs) e fica com ela.
const MODELOS = {
  poltrona: { url: urlPoltrona, partes: { Madeira: 'freijo', Couro: 'couro' } },
  cooktop: { url: urlCooktop, partes: { Vidro: 'tv', Grelha: 'metal-preto', Queimador: 'aluminio', Botao: 'inox' } },
  'vaso-planta': { url: urlVasoPlanta, textura: true },
  abajur: { url: urlAbajur, partes: { Base: 'louca', Cupula: 'linho' } },
  cafeteira: { url: urlCafeteira, partes: { Corpo: 'metal-preto' } },
  'criado-mudo': { url: urlCriadoMudo, partes: { Madeira: 'freijo' } },
  'maquina-lavar': { url: urlMaquinaLavar, partes: { Corpo: 'grafite', Porta: 'tv' } },
  // Geradas por texto no estilo do decorado (Tripo), pintadas com os revestimentos do projeto.
  sofa: { url: urlSofa, partes: { Tecido: 'tecido-terracota', Pes: 'metal-preto' } },
  puff: { url: urlPuff, partes: { Tecido: 'tecido-terracota' } },
  'mesa-centro': { url: urlMesaCentro, partes: { Tampo: 'freijo', Base: 'metal-preto' } },
  'mesa-apoio': { url: urlMesaApoio, partes: { Metal: 'metal-preto' } },
  'cadeira-jantar': { url: urlCadeiraJantar, partes: { Estofado: 'grafite', Pes: 'metal-preto' } },
  'mesa-jantar': { url: urlMesaJantar, partes: { Tampo: 'madeira-clara', Base: 'metal-preto' } },
  aparador: { url: urlAparador, partes: { Madeira: 'freijo' } },
  cama: { url: urlCama, partes: { Base: 'freijo', Edredom: 'linho', Manta: 'manta-caramelo', Travesseiro: 'linho' } },
  'centro-mesa': { url: urlCentroMesa, partes: { Bowl: 'louca', Galho: 'tronco' } },
  'arvore-galhos': { url: urlArvoreGalhos, partes: { Vaso: 'concreto-claro', Galhos: 'tronco' } },
  'cadeira-escrivaninha': { url: urlCadeiraEscrivaninha, partes: { Couro: 'couro', Pes: 'metal-preto' } },
  'arandela-braco': { url: urlArandelaBraco, partes: { Metal: 'metal-preto' } },
  'poste-luz': { url: urlPosteLuz, partes: { Metal: 'metal-preto' } },
  // Cozinha, lavanderia e banhos.
  'vaso-sanitario': { url: urlVasoSanitario, partes: { Louca: 'louca' } },
  'cuba-apoio': { url: urlCubaApoio, partes: { Louca: 'louca' } },
  misturador: { url: urlMisturador, partes: { Metal: 'metal-preto' } },
  'torneira-cozinha': { url: urlTorneiraCozinha, partes: { Inox: 'inox' } },
  geladeira: { url: urlGeladeira, partes: { Inox: 'inox' } },
  'cesto-roupa': { url: urlCestoRoupa, partes: { Fibra: 'madeira-clara' } },
  'cesto-organizador': { url: urlCestoOrganizador, partes: { Fibra: 'madeira-clara' } },
  pote: { url: urlPote, partes: { Corpo: 'louca', Tampa: 'madeira-clara' } },
  aspirador: { url: urlAspirador, partes: { Corpo: 'grafite' } },
  'sofa-curvo': { url: urlSofaCurvo, partes: { Tecido: 'tecido-claro' } },
  condensadora: { url: urlCondensadora, partes: { Corpo: 'louca' } },
  'cuba-redonda': { url: urlCubaRedonda, partes: { Louca: 'louca' } },
  // Do SketchUp: a mesa Cone pintada de freijó; as outras com os materiais do próprio arquivo.
  'mesa-cone': { url: urlMesaCone, partes: { Madeira: 'freijo' } },
  'mesa-cabeceira-arco': { url: urlMesaCabeceiraArco, textura: true },
  chaleira: { url: urlChaleira, textura: true },
  torradeira: { url: urlTorradeira, textura: true },
  'micro-ondas': { url: urlMicroOndas, textura: true },
  'leg-press': { url: urlLegPress, textura: true },
  'quadro-crimson': { url: urlQuadroCrimson, textura: true },
  'quadro-vik': { url: urlQuadroVik, textura: true },
  'quadro-braies': { url: urlQuadroBraies, textura: true },
  'almofada-botteh': { url: urlAlmofadaBotteh, textura: true },
  'almofada-turim': { url: urlAlmofadaTurim, textura: true },
} satisfies Record<string, { url: string; partes: Record<string, Revest> } | { url: string; textura: true }>
type Modelo = keyof typeof MODELOS
const modelos = new Map<Modelo, [THREE.BufferGeometry, Revest | THREE.Material, string?][]>()
let carregando: Promise<unknown> | null = null

/** Baixa os modelos (uma vez). Chamar antes de montar a planta; o que falhar fica na versão modelada aqui. */
/**
 * Os .glb do Bellver vêm comprimidos com Draco (scripts/skp-draco.py: ~7× menores). O decodificador vai
 * junto com o site (os dois arquivos do three), sem depender de CDN.
 */
let draco: DRACOLoader | null = null
function carregadorGltf() {
  if (!draco) {
    draco = new DRACOLoader().setDecoderConfig({ type: 'wasm' })
    const d = draco as unknown as { manager: THREE.LoadingManager; _loadLibrary: (nome: string, tipo: string) => Promise<unknown> }
    d._loadLibrary = (nome, tipo) =>
      new THREE.FileLoader(d.manager)
        .setResponseType(tipo as 'text' | 'arraybuffer')
        .loadAsync(nome.endsWith('.wasm') ? urlDracoWasm : urlDracoWrapper)
  }
  return new GLTFLoader().setDRACOLoader(draco)
}

/** Usados só no lazer: o apartamento não baixa. */
const SO_LAZER = new Set<string>(['leg-press'])
const carregandoUm = new Map<Modelo, Promise<unknown>>()
function carregarUm(nome: Modelo) {
  let p = carregandoUm.get(nome)
  if (!p) {
    p = carregadorGltf()
      .loadAsync(MODELOS[nome].url)
      .then((gltf) => {
        const def = MODELOS[nome] as { partes?: Record<string, Revest> }
        if (!def.partes) {
          // Com textura própria: cada malha com o material que veio no .glb.
          const malhas: [THREE.BufferGeometry, THREE.Material][] = []
          gltf.scene.traverse((o) => {
            const m = o as THREE.Mesh
            if (m.isMesh) malhas.push([m.geometry, m.material as THREE.Material])
          })
          if (!malhas.length) throw new Error('o .glb não tem malha')
          modelos.set(nome, malhas)
          return
        }
        const partes = Object.entries(def.partes).map(([parte, r]) => {
          const geo = (gltf.scene.getObjectByName(parte) as THREE.Mesh | undefined)?.geometry
          if (!geo) throw new Error(`parte "${parte}" não está no .glb`)
          return [geo, r, parte] as [THREE.BufferGeometry, Revest, string]
        })
        modelos.set(nome, partes)
      })
      .catch((e) => console.warn(`Modelo ${nome} (.glb) não carregou; usando o modelado.`, e))
    carregandoUm.set(nome, p)
  }
  return p
}
export function carregarModelos() {
  carregando ??= Promise.all((Object.keys(MODELOS) as Modelo[]).filter((n) => !SO_LAZER.has(n)).map(carregarUm))
  return carregando
}
/** Baixa só estes modelos (uma vez cada): um espaço do lazer usa poucos e não precisa baixar todos. */
export function carregarModelosDe(nomes: string[]) {
  return Promise.all(nomes.filter((n): n is Modelo => n in MODELOS).map(carregarUm))
}

/** As malhas do modelo, já com os revestimentos, num grupo (sem fundir); null se ele não carregou. */
function doModelo(nome: Modelo, x = 0, y = 0, z = 0, medidas: { l?: number; a?: number; p?: number } = {}, trocar: Record<string, Revest> = {}) {
  const partes = modelos.get(nome)
  if (!partes) return null
  // Medidas pedidas (ex.: o sofá do tamanho do canto): estica cada eixo até ela; o que não foi pedido
  // acompanha a média dos outros (proporção natural).
  const caixa = new THREE.Box3()
  for (const [geo] of partes) {
    geo.computeBoundingBox()
    caixa.union(geo.boundingBox!)
  }
  const tam = caixa.getSize(new THREE.Vector3())
  const pedidos = [medidas.l && medidas.l / tam.x, medidas.a && medidas.a / tam.y, medidas.p && medidas.p / tam.z].filter(Boolean) as number[]
  const media = pedidos.length ? pedidos.reduce((s, v) => s + v, 0) / pedidos.length : 1
  const esc = new THREE.Vector3(medidas.l ? medidas.l / tam.x : media, medidas.a ? medidas.a / tam.y : media, medidas.p ? medidas.p / tam.z : media)
  const g = new THREE.Group()
  for (const [geo, r, parte] of partes) {
    const nova = geo.clone().scale(esc.x, esc.y, esc.z)
    if (typeof r === 'string') {
      const mm = malha(g, nova, (parte && trocar[parte]) || r, x, y, z)
      mm.material = materialTriplanar((parte && trocar[parte]) || r)
      mm.userData.tripo = true
    }
    else {
      const m = new THREE.Mesh(nova, r)
      m.position.set(x, y, z)
      m.castShadow = m.receiveShadow = true
      g.add(m)
    }
  }
  return g
}

/**
 * Peça com textura própria (Tripo), pronta para a planta: sem `pronto()` (ele refaria as UVs e
 * apagaria a foto). `giro` (rad) varia a pose entre cópias da mesma peça (os vasos não ficam iguais).
 */
function comTextura(nome: Modelo, medidas: { l?: number; a?: number; p?: number }, giro = 0) {
  const m = doModelo(nome, 0, 0, 0, medidas)
  if (!m) return null
  m.rotation.y = giro
  const g = new THREE.Group()
  g.add(m)
  return g
}

/** Poltrona de couro do living: estrutura de madeira maciça e faixa de couro no assento/encosto. */
export function poltronaCouro() {
  const g = doModelo('poltrona')
  return g ? pronto(g) : poltronaModelada()
}

/** Poltrona "Sheriff" modelada aqui (reserva se o .glb não carregar). */
function poltronaModelada() {
  const g = new THREE.Group()
  const w = 0.72
  // Madeira maciça com as arestas boleadas (nada de quina viva).
  const rb = (a: number, b: number, c: number, r = 0.014) => new RoundedBoxGeometry(a, b, c, 3, r)
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.035)
    // Lateral: pé da frente, pé de trás inclinado e braço.
    malha(g, rb(0.06, 0.6, 0.06), 'freijo', x, 0.3, 0.3)
    malha(g, rb(0.06, 0.95, 0.06), 'freijo', x, 0.45, -0.3).rotation.x = -0.32
    malha(g, rb(0.08, 0.045, 0.8, 0.018), 'freijo', x, 0.6, 0.0).rotation.x = 0.06
    malha(g, rb(0.05, 0.05, 0.62), 'freijo', x, 0.22, 0)
  }
  // Travessas
  malha(g, rb(w, 0.06, 0.06), 'freijo', 0, 0.41, 0.3)
  malha(g, rb(w, 0.06, 0.06), 'freijo', 0, 0.86, -0.42)
  // Almofadas soltas de couro sobre a faixa: assento estufado e encosto apoiado na faixa de trás.
  const assento = malha(g, fofoGeo(w - 0.13, 0.11, 0.5, 0.045, 0.03, false, 0.002), 'couro', 0, 0.37, 0.02)
  assento.rotation.x = -0.09
  const encosto = malha(g, fofoGeo(w - 0.15, 0.1, 0.46, 0.045, 0.035, false, 0.002), 'couro', 0, 0.64, -0.28)
  encosto.rotation.x = Math.PI / 2 - 0.4
  // Faixa de couro: da travessa da frente afundando no assento e subindo até o encosto.
  perfil(
    g,
    [
      [0.32, 0.42],
      [0.15, 0.33],
      [-0.05, 0.3],
      [-0.22, 0.36],
      [-0.33, 0.55],
      [-0.42, 0.86],
    ],
    0.012,
    w - 0.12,
    'couro',
  )
  return pronto(g)
}

/** Puff redondo estofado (bordas arredondadas, como os terracota do decorado). */
export function puff(d = 0.55, h = 0.4, r: Revest = 'tecido-terracota') {
  const real = doModelo('puff', 0, 0, 0, { l: d, a: h, p: d }, { Tecido: r })
  if (real) return pronto(real)
  const g = new THREE.Group()
  const pts: THREE.Vector2[] = []
  const raio = d / 2
  const c = 0.09
  pts.push(new THREE.Vector2(0, 0))
  for (let k = 0; k <= 8; k++) {
    const a = (-Math.PI / 2) * (1 - k / 8)
    pts.push(new THREE.Vector2(raio - c + Math.cos(a) * c, c + Math.sin(a) * c))
  }
  for (let k = 0; k <= 8; k++) {
    const a = (Math.PI / 2) * (k / 8)
    pts.push(new THREE.Vector2(raio - c + Math.cos(a) * c, h - c + Math.sin(a) * c))
  }
  // Tampo levemente estufado até o centro (enchimento), em vez de chato.
  for (let k = 1; k <= 6; k++) {
    const t = k / 6
    pts.push(new THREE.Vector2((raio - c) * (1 - t), h + 0.018 * Math.sin((t * Math.PI) / 2)))
  }
  malha(g, new THREE.LatheGeometry(pts, 48), r)
  // Vivos (cordão de costura) na emenda de cima e de baixo.
  for (const y of [h - c * 0.32, c * 0.32]) malha(g, new THREE.TorusGeometry(raio - c * 0.32, 0.006, 6, 64).rotateX(Math.PI / 2), r, 0, y, 0)
  // Botão capitonê no centro.
  malha(g, new THREE.SphereGeometry(0.014, 12, 8).scale(1, 0.5, 1), r, 0, h + 0.012, 0)
  return pronto(g)
}

/** Mesa de centro oval, tampo fino de madeira escura, base preta recuada. */
export function mesaCentroOval(l = 1.5, p = 0.62, h = 0.33) {
  const real = doModelo('mesa-centro', 0, 0, 0, { l, a: h, p })
  if (real) return pronto(real)
  const g = new THREE.Group()
  const s = new THREE.Shape()
  s.absellipse(0, 0, l / 2, p / 2, 0, Math.PI * 2, false, 0)
  const tampo = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, curveSegments: 48 })
  tampo.rotateX(Math.PI / 2)
  malha(g, tampo, 'freijo', 0, h, 0)
  const b = new THREE.Shape()
  b.absellipse(0, 0, l / 2 - 0.18, p / 2 - 0.12, 0, Math.PI * 2, false, 0)
  const base = new THREE.ExtrudeGeometry(b, { depth: h - 0.05, bevelEnabled: false, curveSegments: 40 })
  base.rotateX(Math.PI / 2)
  malha(g, base, 'metal-preto', 0, h - 0.04, 0)
  return pronto(g)
}

/** Mesa de apoio alta: tampo redondo preto, haste fina e base redonda (ao lado das poltronas). */
export function mesaApoio(d = 0.38, h = 0.6) {
  const real = doModelo('mesa-apoio', 0, 0, 0, { l: d, a: h, p: d })
  if (real) return pronto(real)
  const g = new THREE.Group()
  cilindro(g, d / 2, d / 2, 0.02, 'metal-preto', 0, h - 0.02, 0, 40)
  cilindro(g, 0.012, 0.012, h - 0.03, 'metal-preto', 0, 0.01, 0, 12)
  cilindro(g, 0.17, 0.17, 0.012, 'metal-preto', 0, 0, 0, 40)
  return pronto(g)
}

/** Mesa lateral Cone (Alfio Lisi, do .skp): tampo redondo de 84 cm sobre base em cone, 60 cm de altura. */
export function mesaCone() {
  const real = doModelo('mesa-cone')
  return real ? pronto(real) : mesaApoio(0.5, 0.5)
}

/** Poste de luz do piso ao teto, preto, com dois spots (os do living). */
export function posteLuz(h = 2.6) {
  const real = doModelo('poste-luz', 0, 0, 0, { a: h })
  if (real) return pronto(real)
  const g = new THREE.Group()
  cilindro(g, 0.012, 0.012, h, 'metal-preto', 0, 0, 0, 10)
  for (const [y, s] of [
    [1.75, 1],
    [1.25, -1],
  ]) {
    const spot = malha(g, new THREE.CylinderGeometry(0.035, 0.035, 0.11, 18), 'metal-preto', s * 0.06, y, 0.02)
    spot.rotation.z = s * 1.1
    caixa(g, 0.06, 0.01, 0.01, 'metal-preto', s * 0.03, y, 0.0)
  }
  return pronto(g)
}

/** Sofá orgânico baixo (módulo): assento e encosto baixos com cantos bem arredondados. */
export function sofaModulo(l: number, p: number, r: Revest = 'tecido-terracota', bracos: ('esq' | 'dir')[] = []) {
  const real = doModelo('sofa', 0, 0, 0, { l, p, a: 0.78 }, { Tecido: r })
  if (real) return pronto(real)
  const g = new THREE.Group()
  // Base estofada sobre pezinhos pretos (o sofá "flutua" um pouco, com sombra embaixo).
  fofo(g, l, 0.2, p, 0.08, r, 0, 0.08, 0, 0.006)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) peCone(g, 0.08, 0.016, 0.012, 'metal-preto', sx * (l / 2 - 0.12), 0, sz * (p / 2 - 0.12))
  // Vão útil entre os braços.
  const x0 = -l / 2 + (bracos.includes('esq') ? 0.25 : 0.02)
  const x1 = l / 2 - (bracos.includes('dir') ? 0.25 : 0.02)
  const lu = x1 - x0
  const lugares = Math.max(1, Math.round(lu / 0.8))
  const la = lu / lugares
  // Assentos soltos (um por lugar), estufados e com a emenda entre eles.
  for (let k = 0; k < lugares; k++) fofo(g, la - 0.012, 0.16, p - 0.25, 0.07, r, x0 + la * (k + 0.5), 0.27, 0.105, 0.03, false, 0.003)
  // Espaldar estofado.
  fofo(g, l, 0.38, 0.24, 0.11, r, 0, 0.22, -p / 2 + 0.12, 0.01)
  // Almofadas de encosto, fofas e um pouco inclinadas, como as do decorado.
  for (let k = 0; k < lugares; k++) {
    const a = malha(g, fofoGeo(la - 0.04, 0.19, 0.44, 0.08, 0.04, true, 0.004, k), r, x0 + la * (k + 0.5), 0.64, -p / 2 + 0.31)
    a.rotation.x = Math.PI / 2 - 0.2
  }
  for (const b of bracos) fofo(g, 0.24, 0.32, p, 0.1, r, b === 'esq' ? -l / 2 + 0.12 : l / 2 - 0.12, 0.18, 0, 0.02)
  // Almofadas de cor nas pontas (linho claro e caramelo), cheias e com os cantos "puxados".
  const pontas: [number, Revest][] = [
    [x0 + 0.3, 'linho'],
    [x1 - 0.3, 'manta-caramelo'],
  ]
  for (const [x, rr] of pontas) {
    const a = malha(g, fofoGeo(0.44, 0.1, 0.44, 0.05, 0.055, true, 0.003), rr, x, 0.66, -p / 2 + 0.47)
    a.rotation.set(Math.PI / 2 - 0.3, x < 0 ? 0.12 : -0.12, x < 0 ? 0.07 : -0.07)
  }
  return pronto(g)
}

// --- Objetos de decoração ------------------------------------------------------------------------------

/** Vaso de cerâmica com planta de folhas largas — altura total `h`. */
export function vasoPlanta(h = 1.2, vaso: Revest = 'concreto-claro') {
  // Planta de verdade (Tripo); cada cópia girada de um jeito pela altura.
  const real = comTextura('vaso-planta', { a: h }, h * 7.3)
  if (real) return real
  const g = new THREE.Group()
  const hv = Math.min(0.45, h * 0.32)
  const rv = hv * 0.55
  const perfilVaso: THREE.Vector2[] = []
  for (let k = 0; k <= 10; k++) {
    const t = k / 10
    perfilVaso.push(new THREE.Vector2(rv * (0.72 + 0.28 * Math.sin(t * Math.PI * 0.8)), t * hv))
  }
  malha(g, new THREE.LatheGeometry(perfilVaso, 28), vaso)
  cilindro(g, rv * 0.93, rv * 0.93, 0.01, 'tronco', 0, hv - 0.03, 0, 20)
  let semente = Math.round(h * 100)
  const sorte = () => (semente = (semente * 9301 + 49297) % 233280) / 233280
  // Hastes e folhas: elipses achatadas inclinadas para fora, em alturas variadas.
  const folhas = Math.round(9 + h * 6)
  for (let k = 0; k < folhas; k++) {
    const a = k * 2.4 + sorte()
    const alt = hv + (h - hv) * (0.25 + 0.75 * sorte())
    const raio = (h - hv) * (0.12 + 0.22 * sorte())
    const dx = Math.cos(a) * raio
    const dz = Math.sin(a) * raio
    const haste = new THREE.CatmullRomCurve3([new THREE.Vector3(0, hv - 0.02, 0), new THREE.Vector3(dx * 0.4, (hv + alt) / 2, dz * 0.4), new THREE.Vector3(dx, alt, dz)])
    malha(g, new THREE.TubeGeometry(haste, 4, 0.006, 4, false), 'folha')
    const tam = 0.12 + (h - hv) * 0.14 * (0.6 + sorte())
    // Folha de verdade: base no fim da haste, apontando para fora, subindo e caindo na ponta.
    const f = malha(g, folhaGeo(tam * 2, tam * 0.95, 0.25 + sorte() * 0.3), 'folha', dx, alt, dz)
    f.rotation.set(-(0.35 + sorte() * 0.6), Math.PI / 2 - a, (sorte() - 0.5) * 0.6, 'YXZ')
    f.castShadow = true
  }
  // Borda (lábio) do vaso.
  malha(g, new THREE.TorusGeometry(perfilVaso[10].x - 0.006, 0.008, 8, 40).rotateX(Math.PI / 2), vaso, 0, hv, 0)
  return pronto(g)
}

/** Pilha de livros deitados (mesa de centro, aparadores). */
export function livros(n = 3, l = 0.3, p = 0.22) {
  const g = new THREE.Group()
  const capas: Revest[] = ['tecido-terracota', 'grafite', 'linho', 'manta-verde', 'manta-caramelo']
  let y = 0
  for (let k = 0; k < n; k++) {
    const e = 0.025 + (k % 2) * 0.012
    const lk = l - k * 0.03
    const pk = p - k * 0.02
    // Capa dura (em cima, embaixo e na lombada) com o miolo de papel recuado à mostra.
    const b = new THREE.Group()
    b.rotation.y = (k - 1) * 0.12
    b.position.y = y
    g.add(b)
    const cp = capas[k % capas.length]
    caixa(b, lk, 0.003, pk, cp, 0, 0, 0)
    caixa(b, lk, 0.003, pk, cp, 0, e - 0.003, 0)
    malha(b, new THREE.CylinderGeometry(e / 2, e / 2, pk, 12, 1, false, Math.PI, Math.PI).rotateX(Math.PI / 2), cp, -lk / 2 + e / 2, e / 2, 0)
    caixa(b, lk - e / 2 - 0.004, e - 0.006, pk - 0.008, 'livro', e / 4 - 0.002, 0.003, 0)
    y += e
  }
  return pronto(g)
}

/** Bowl de cerâmica com um galho de folhas (centro de mesa). */
export function centroMesa(d = 0.3) {
  const real = doModelo('centro-mesa', 0, 0, 0, { l: d })
  if (real) return pronto(real)
  const g = new THREE.Group()
  const pts: THREE.Vector2[] = []
  for (let k = 0; k <= 10; k++) {
    const t = k / 10
    pts.push(new THREE.Vector2((d / 2) * Math.sin(0.25 + t * 1.3), t * d * 0.38))
  }
  malha(g, new THREE.LatheGeometry(pts, 32), 'louca')
  const galho = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0.05, 0.25, 0.02), new THREE.Vector3(0.02, 0.45, -0.04), new THREE.Vector3(0.1, 0.6, -0.02)])
  malha(g, new THREE.TubeGeometry(galho, 8, 0.006, 5, false), 'tronco')
  for (let k = 0; k < 7; k++) {
    const pt = galho.getPoint(0.35 + k * 0.09)
    const f = malha(g, folhaGeo(0.09, 0.04, 0.3), 'folha', pt.x, pt.y, pt.z)
    f.rotation.set(-0.5, k * 2.2, 0, 'YXZ')
  }
  return pronto(g)
}

/** Criado-mudo de madeira com gaveta e puxador fino. */
export function criadoMudo(l = 0.5, h = 0.5, p = 0.4) {
  const real = doModelo('criado-mudo', 0, 0, 0, { l, a: h, p })
  if (real) return pronto(real)
  const g = new THREE.Group()
  arred(g, l, h - 0.08, p, 0.01, 'freijo', 0, 0.08, 0)
  // Pés palito pretos, gaveta com fresta e puxador fino.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) peCone(g, 0.08, 0.012, 0.009, 'metal-preto', sx * (l / 2 - 0.05), 0, sz * (p / 2 - 0.05))
  caixa(g, l - 0.02, 0.004, 0.004, 'tv', 0, h - 0.2, p / 2 + 0.001)
  caixa(g, l * 0.4, 0.008, 0.012, 'metal-preto', 0, h - 0.12, p / 2 + 0.006)
  return pronto(g)
}

/** Mesa de cabeceira Arco (Dopo, do .skp): gaveteiro sobre base curva de lâmina, 45 × 47 × 59 cm. */
export function mesaCabeceiraArco() {
  const real = comTextura('mesa-cabeceira-arco', {})
  if (!real) return criadoMudo(0.45, 0.59, 0.47)
  // A base são duas chapas de 2 cm deitadas no piso: a sombra de contato vai rente ao chão, por baixo delas.
  real.userData.alturaSombra = 0.004
  return real
}

/** Abajur de mesa: base de cerâmica e cúpula de linho acesa por dentro. */
export function abajur(h = 0.5) {
  const real = doModelo('abajur', 0, 0, 0, { a: h })
  if (real) return pronto(real)
  const g = new THREE.Group()
  const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.08, 0), new THREE.Vector2(0.1, 0.08), new THREE.Vector2(0.07, h * 0.5), new THREE.Vector2(0.02, h * 0.55)]
  malha(g, new THREE.LatheGeometry(pts, 24), 'louca')
  cilindro(g, 0.008, 0.008, h * 0.2, 'inox', 0, h * 0.55, 0, 8)
  malha(g, new THREE.CylinderGeometry(0.11, 0.15, h * 0.32, 28, 1, false), 'linho', 0, h * 0.84, 0)
  cilindro(g, 0.1, 0.1, 0.01, 'led', 0, h * 0.68, 0, 20)
  return pronto(g)
}

/** Trilho de spots no teto (o do living: trilho preto com spots virados para a parede). y = 0 é o forro. */
export function trilhoSpots(l: number, n = 4) {
  const g = new THREE.Group()
  caixa(g, l, 0.035, 0.035, 'metal-preto', 0, -0.035, 0)
  for (let k = 0; k < n; k++) {
    const x = -l / 2 + (l * (k + 0.5)) / n
    caixa(g, 0.015, 0.06, 0.015, 'metal-preto', x, -0.09, 0)
    const sp = malha(g, new THREE.CylinderGeometry(0.03, 0.03, 0.1, 16), 'metal-preto', x, -0.12, 0.03)
    sp.rotation.x = 0.9
  }
  return pronto(g)
}

/** Cafeteira de cápsula preta com detalhe inox (bancada da cozinha). */
export function cafeteira() {
  const real = doModelo('cafeteira', 0, 0, 0, { a: 0.3 })
  if (real) return pronto(real)
  const g = new THREE.Group()
  arred(g, 0.16, 0.28, 0.3, 0.02, 'metal-preto', 0, 0, 0)
  caixa(g, 0.1, 0.012, 0.1, 'inox', 0, 0.06, 0.12)
  cilindro(g, 0.035, 0.03, 0.08, 'louca', 0, 0.072, 0.12, 16)
  return pronto(g)
}

/** Chaleira elétrica Electrolux EKP75 (do .skp), na bancada. */
export function chaleira() {
  return semLuzAssada(comTextura('chaleira', {}) ?? new THREE.Group())
}

/** Leg press linear (7ball, do .skp), 1,86 × 1,15 × 1,51 m: para o fitness do lazer. */
export function legPress() {
  return comTextura('leg-press', {})
}

/** Quadro do .skp (tela com moldura de madeira, 1,25 m de largura): base em 0, costas na parede.
 * Crimson Intersection (Hanna Dank) 1,25 × 0,95; Vík e Braies 2 (Mark Greathouse) 1,25 × 0,85. */
export function quadroReal(nome: 'quadro-crimson' | 'quadro-vik' | 'quadro-braies', l: number, h: number) {
  return comTextura(nome, {}) ?? quadro(l, h)
}

/** Almofada do .skp, em pé e um pouco deitada para trás (encostada).
 * Botteh Modelo 110: 0,50 × 0,50; crochê Turim: 0,60 × 0,42. Fora da luz assada (malha cheia de detalhe). */
export function almofada(nome: 'almofada-botteh' | 'almofada-turim', inclina = 0.3) {
  const g = comTextura(nome, {})
  if (!g) return new THREE.Group()
  g.children[0].rotation.x = -inclina
  return semLuzAssada(g)
}

/**
 * Papel de parede Eucalipto Gold Line (COB Decor, do .skp): painel de 2 × 2,61 m com ramos de eucalipto
 * à esquerda. Uma placa fina encostada na parede; `l` e `h` cortam a imagem (não esticam).
 */
export function papelParede(l = 2, h = 2.6) {
  const t = new THREE.TextureLoader().load(urlPapelEucalipto)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  t.repeat.set(Math.min(1, l / 2), Math.min(1, h / 2.61))
  t.offset.set(0, 1 - t.repeat.y)
  const mat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 })
  mat.name = 'papel-eucalipto'
  const geo = new THREE.PlaneGeometry(l, h).translate(0, h / 2, 0)
  const m = new THREE.Mesh(geo, mat)
  m.receiveShadow = true
  return m
}

/** Torradeira Electrolux TOP75 (do .skp), na bancada. */
export function torradeira() {
  return semLuzAssada(comTextura('torradeira', {}) ?? new THREE.Group())
}

/**
 * Peça pequena de bancada: fica fora da luz assada (a oclusão quase não aparece nela e, com muitos vértices,
 * era o que mais pesava no cálculo ao abrir o apartamento).
 */
function semLuzAssada<T extends THREE.Object3D>(o: T) {
  o.userData.semLuzAssada = true
  return o
}

/** Vaso sanitário de louça com caixa acoplada (Tripo); sem o .glb, o do catálogo. */
export function vasoSanitario() {
  const real = doModelo('vaso-sanitario', 0, 0, 0, { l: 0.38, a: 0.78, p: 0.65 })
  return real ? pronto(real) : criarPeca('vaso-sanitario', { l: 38, p: 65, a: 78 })
}

/** Sofá curvo inteiriço (Tripo) com l × p de planta, assento para +z; null sem o .glb (fica o de módulos). */
export function sofaCurvo(l: number, p: number) {
  const real = doModelo('sofa-curvo', 0, 0, 0, { l, a: 0.78, p })
  return real ? pronto(real) : null
}

/** Condensadora do ar-condicionado (laje técnica), frente (a grade do ventilador) para +z. */
export function condensadora() {
  const real = doModelo('condensadora', 0, 0, 0, { l: 0.8, a: 0.55, p: 0.3 })
  if (real) return pronto(real)
  const g = new THREE.Group()
  caixa(g, 0.8, 0.55, 0.3, 'louca', 0, 0.03, 0)
  malha(g, new THREE.CylinderGeometry(0.2, 0.2, 0.01, 32).rotateX(Math.PI / 2), 'metal-preto', -0.12, 0.3, 0.15)
  return pronto(g)
}

/** Toalhas dobradas (bancada do banheiro). */
export function toalhas(r: Revest = 'linho') {
  const g = new THREE.Group()
  fofo(g, 0.3, 0.05, 0.2, 0.022, r, 0, 0, 0, 0.008, true, 0.002)
  fofo(g, 0.28, 0.045, 0.19, 0.02, r, 0.01, 0.052, 0, 0.008, true, 0.002)
  return pronto(g)
}

/** Ar-condicionado cassete K7 (4 vias): painel branco, grelha no meio e as 4 aletas. y = 0 é o forro. */
export function cassete() {
  const g = new THREE.Group()
  caixa(g, 0.62, 0.035, 0.62, 'rodape', 0, -0.035, 0)
  caixa(g, 0.36, 0.004, 0.36, 'aluminio', 0, -0.039, 0)
  for (let k = -4; k <= 4; k++) caixa(g, 0.34, 0.003, 0.006, 'rodape', 0, -0.042, k * 0.038)
  for (const [x, z, w, d] of [
    [0, 0.25, 0.46, 0.05],
    [0, -0.25, 0.46, 0.05],
    [0.25, 0, 0.05, 0.46],
    [-0.25, 0, 0.05, 0.46],
  ])
    caixa(g, w, 0.004, d, 'grafite', x, -0.039, z)
  return pronto(g)
}

// --- Jantar e varanda -------------------------------------------------------------------------------------

/** Cadeira de jantar preta estofada, encosto curvo envolvente e pés finos (as da varanda). */
export function cadeiraPreta(r: Revest = 'grafite') {
  const real = doModelo('cadeira-jantar', 0, 0, 0, { a: 0.85 }, { Estofado: r })
  if (real) return pronto(real)
  const g = new THREE.Group()
  for (const [x, z] of [
    [-0.2, 0.19],
    [0.2, 0.19],
    [-0.2, -0.19],
    [0.2, -0.19],
  ])
    peCone(g, 0.45, 0.014, 0.009, 'metal-preto', x, 0, z)
  // Assento estofado (cheio no meio) sobre uma base fina.
  caixa(g, 0.43, 0.02, 0.42, 'metal-preto', 0, 0.43, 0)
  fofo(g, 0.47, 0.07, 0.46, 0.03, r, 0, 0.445, 0, 0.018, false, 0.002)
  // Encosto curvo: arco extrudado na altura.
  const arco = new THREE.Shape()
  const R = 0.32
  const ang = 1.1
  for (let k = 0; k <= 16; k++) {
    const a = -ang / 2 + (ang * k) / 16
    arco.lineTo(Math.sin(a) * R, Math.cos(a) * R)
  }
  for (let k = 16; k >= 0; k--) {
    const a = -ang / 2 + (ang * k) / 16
    arco.lineTo(Math.sin(a) * (R + 0.04), Math.cos(a) * (R + 0.04))
  }
  // Bordas bem boleadas (estofado), não chanfro seco.
  const enc = new THREE.ExtrudeGeometry(arco, { depth: 0.33, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.02, bevelSegments: 5, curveSegments: 16 })
  enc.rotateX(-Math.PI / 2)
  malha(g, enc, r, 0, 0.52, 0.08)
  return pronto(g)
}

/** Mesa de jantar oval (bordas retas nos lados longos), madeira clara, base em dois pés-painel. */
export function mesaJantarOval(l: number, p: number) {
  const real = doModelo('mesa-jantar', 0, 0, 0, { l, a: 0.76, p })
  if (real) return pronto(real)
  const g = new THREE.Group()
  const s = new THREE.Shape()
  const r = p / 2
  s.moveTo(-l / 2 + r, -p / 2)
  s.lineTo(l / 2 - r, -p / 2)
  s.absarc(l / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, false)
  s.lineTo(-l / 2 + r, p / 2)
  s.absarc(-l / 2 + r, 0, r, Math.PI / 2, Math.PI * 1.5, false)
  const tampo = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, curveSegments: 32 })
  tampo.rotateX(Math.PI / 2)
  malha(g, tampo, 'madeira-clara', 0, 0.76, 0)
  for (const sx of [-1, 1]) {
    malha(g, new THREE.BoxGeometry(0.06, 0.72, p * 0.55), 'madeira-clara', sx * l * 0.3, 0.36, 0)
    caixa(g, 0.1, 0.03, p * 0.62, 'madeira-clara', sx * l * 0.3, 0, 0)
  }
  return pronto(g)
}

/** Bancada gourmet: armários de madeira, tampo de pedra preta, cuba, churrasqueira e aéreos de vidro fumê. */
export function bancadaGourmet(l: number, churrasqueira = 0.8, lado: 1 | -1 = 1) {
  const g = new THREE.Group()
  const p = 0.6
  const lb = l - churrasqueira
  const x0 = lado * (-l / 2 + lb / 2)
  caixa(g, lb, 0.86, p - 0.02, 'freijo', x0, 0.04, 0.01)
  caixa(g, lb, 0.04, p, 'pedra-preta', x0, 0.9, 0)
  caixa(g, lb, 0.04, 0.02, 'metal-preto', x0, 0, p / 2 - 0.06)
  for (let i = 1; i < Math.round(lb / 0.5); i++) caixa(g, 0.004, 0.8, 0.005, 'metal-preto', x0 - lb / 2 + (i * lb) / Math.round(lb / 0.5), 0.07, p / 2)
  caixa(g, 0.42, 0.01, 0.36, 'inox', x0 - lb * 0.2, 0.94, 0)
  // Churrasqueira embutida: caixa preta com boca e grelha.
  const xc = lado * (l / 2 - churrasqueira / 2)
  caixa(g, churrasqueira, 2.3, p, 'pedra-preta', xc, 0, 0)
  caixa(g, churrasqueira - 0.16, 0.5, 0.05, 'tv', xc, 0.95, p / 2 - 0.02)
  caixa(g, churrasqueira - 0.2, 0.01, 0.35, 'inox', xc, 1.05, 0.1)
  // Aéreos com porta de vidro fumê e LED embaixo.
  caixa(g, lb, 0.6, 0.35, 'freijo', x0, 1.6, -p / 2 + 0.175)
  caixa(g, lb - 0.02, 0.56, 0.01, 'fume', x0, 1.62, -p / 2 + 0.355)
  caixa(g, lb - 0.04, 0.006, 0.012, 'led', x0, 1.59, -p / 2 + 0.3)
  return pronto(g)
}

/** Árvore decorativa de galhos secos num vaso redondo grande (a da varanda). */
export function arvoreGalhos(h = 2.2) {
  const real = doModelo('arvore-galhos', 0, 0, 0, { a: h })
  if (real) return pronto(real)
  const g = new THREE.Group()
  const vaso: THREE.Vector2[] = []
  for (let k = 0; k <= 16; k++) {
    const t = k / 16
    vaso.push(new THREE.Vector2(Math.sin(t * Math.PI) * 0.3 + 0.12 * t, t * 0.62))
  }
  malha(g, new THREE.LatheGeometry(vaso, 32), 'concreto-claro')
  let semente = 3
  const sorte = () => ((semente = (semente * 9301 + 49297) % 233280) / 233280)
  const galho = (de: THREE.Vector3, dir: THREE.Vector3, comp: number, raio: number, nivel: number) => {
    const ate = de.clone().add(dir.clone().multiplyScalar(comp))
    const meio = de.clone().lerp(ate, 0.5).add(new THREE.Vector3(sorte() - 0.5, 0, sorte() - 0.5).multiplyScalar(comp * 0.2))
    const curva = new THREE.CatmullRomCurve3([de, meio, ate])
    malha(g, new THREE.TubeGeometry(curva, 6, raio, 6, false), 'tronco')
    if (nivel >= 4) return
    const n = nivel < 2 ? 3 : 2
    for (let i = 0; i < n; i++) {
      const d = dir
        .clone()
        .add(new THREE.Vector3((sorte() - 0.5) * 1.4, 0.35 + sorte() * 0.4, (sorte() - 0.5) * 1.4))
        .normalize()
      galho(ate, d, comp * 0.7, raio * 0.62, nivel + 1)
    }
  }
  galho(new THREE.Vector3(0, 0.55, 0), new THREE.Vector3(0.05, 1, 0).normalize(), (h - 0.55) * 0.42, 0.035, 0)
  return pronto(g)
}

/** Aparador baixo de madeira com portas ripadas (varanda). */
export function aparador(l: number, p = 0.42, h = 0.75) {
  const real = doModelo('aparador', 0, 0, 0, { l, a: h, p })
  if (real) return pronto(real)
  const g = new THREE.Group()
  caixa(g, l, h - 0.08, p, 'freijo', 0, 0.08, 0)
  caixa(g, l - 0.1, 0.08, p - 0.1, 'metal-preto', 0, 0, 0)
  for (let x = -l / 2 + 0.03; x < l / 2; x += 0.045) caixa(g, 0.025, h - 0.14, 0.012, 'freijo', x + 0.012, 0.11, p / 2 + 0.005)
  cilindro(g, 0.08, 0.06, 0.28, 'louca', -l * 0.25, h, 0, 24)
  cilindro(g, 0.06, 0.05, 0.2, 'concreto-claro', -l * 0.25 + 0.18, h, 0.03, 24)
  return pronto(g)
}

// --- Quartos ----------------------------------------------------------------------------------------------

/** Cama: base, colchão, edredom branco, manta na peseira, travesseiros e almofadas. Cabeceira em -z. */
export function cama(l: number, p = 2.05, manta: Revest = 'manta-caramelo', almofadas: Revest = 'manta-caramelo') {
  // A manta pintada na malha da Tripo sai com a borda serrilhada: a malha fica toda de lençol e a manta
  // (a mesma do modelado, que cai pelos lados) vai por cima, na altura e largura medidas do colchão.
  const real = doModelo('cama', 0, 0, 0, { l, a: 0.52, p }, { Manta: 'linho' })
  if (real) {
    const v = new THREE.Vector3()
    let topo = 0
    let meia = 0
    let borda = 0
    const ver = (f: (v: THREE.Vector3) => void) =>
      real.traverse((o) => {
        const pos = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry.getAttribute('position') : null
        if (pos) for (let i = 0; i < pos.count; i++) f(v.fromBufferAttribute(pos, i))
      })
    ver((v) => v.z > p / 2 - 0.5 && v.z < p / 2 - 0.15 && Math.abs(v.x) < l * 0.3 && (topo = Math.max(topo, v.y)))
    ver((v) => {
      if (v.y < topo - 0.06 || v.z < p / 2 - 0.6) return
      meia = Math.max(meia, Math.abs(v.x))
      borda = Math.max(borda, v.z)
    })
    const dM = 0.5
    malha(real, caimentoGeo(2 * meia - 0.1, dM, 0.024, 0.15, 0.16, 0.006, 0.004), manta, 0, topo - 0.004, borda - 0.05 - dM / 2)
    return pronto(real)
  }
  const g = new THREE.Group()
  // Base de madeira com rodapé recuado (a cama parece flutuar) e colchão com bordas cheias.
  arred(g, l, 0.28, p, 0.025, 'freijo', 0, 0.04, 0)
  caixa(g, l - 0.12, 0.04, p - 0.12, 'metal-preto', 0, 0, 0)
  const topoColchao = 0.32 + 0.24
  fofo(g, l - 0.04, 0.24, p - 0.06, 0.07, 'linho', 0, 0.32, 0.01, 0.012)
  // Edredom: placa fofa que dobra pelas laterais e pela peseira, com rugas leves.
  const pe = p / 2 - 0.02
  const inicio = -p / 2 + 0.55
  const dEd = pe - inicio
  const ed = malha(g, caimentoGeo(l - 0.04, dEd, 0.06, 0.24, 0.22, 0.035, 0.006), 'linho', 0, topoColchao - 0.005, inicio + dEd / 2)
  ed.castShadow = true
  // Dobra do lençol virada sobre o edredom, na cabeceira.
  fofo(g, l + 0.02, 0.035, 0.26, 0.016, 'linho', 0, topoColchao + 0.05, inicio + 0.13, 0.008)
  // Manta na peseira, caindo um pouco pelos lados.
  const dM = 0.5
  malha(g, caimentoGeo(l + 0.16, dM, 0.024, 0.18, 0.2, 0.006, 0.004), manta, 0, topoColchao + 0.085, pe + 0.09 - dM / 2)
  // Travesseiros (duas fileiras, apoiados na cabeceira) e almofadas decorativas em pé.
  const n = l > 1.4 ? 2 : 1
  for (let k = 0; k < n; k++) {
    const x = n === 1 ? 0 : (k - 0.5) * (l / 2)
    malha(g, fofoGeo(l / n - 0.1, 0.13, 0.48, 0.06, 0.05, true, 0.004, k), 'linho', x, topoColchao + 0.16, -p / 2 + 0.2).rotation.x = Math.PI / 2 - 0.55
    malha(g, fofoGeo(l / n - 0.18, 0.12, 0.42, 0.055, 0.045, true, 0.004, k + 3), 'linho', x, topoColchao + 0.15, -p / 2 + 0.37).rotation.x = Math.PI / 2 - 0.45
  }
  for (let k = 0; k < n + 1; k++) {
    const x = (k - n / 2) * 0.42
    const a = malha(g, fofoGeo(0.4, 0.1, 0.4, 0.05, 0.055, true, 0.003, k + 7), almofadas, x, topoColchao + 0.2, -p / 2 + 0.56)
    a.rotation.set(Math.PI / 2 - 0.32, (k - n / 2) * 0.1, (k - n / 2) * -0.06)
  }
  return pronto(g)
}

/** Painel ripado de madeira até meia altura, com prateleira-criado embutida nos lados (cabeceira). */
export function cabeceiraRipada(l: number, h = 1.15, r: Revest = 'freijo', criados = 0) {
  const g = new THREE.Group()
  caixa(g, l, h, 0.02, r, 0, 0, -0.01)
  for (let x = -l / 2 + 0.02; x < l / 2; x += 0.05) caixa(g, 0.03, h, 0.025, r, x + 0.015, 0, 0.012)
  caixa(g, l, 0.04, 0.12, r, 0, h, 0.04)
  caixa(g, l - 0.04, 0.006, 0.01, 'led', 0, h - 0.01, 0.09)
  if (criados > 0)
    for (const s of [-1, 1]) {
      const x = s * (criados / 2 + 0.3)
      caixa(g, 0.5, 0.04, 0.4, r, x, 0.5, 0.2)
      caixa(g, 0.5, 0.14, 0.4, r, x, 0.36, 0.2)
    }
  return pronto(g)
}

/** Quadro abstrato (cores do decorado), em tela com moldura fina. */
export function quadro(l: number, h: number, paleta: string[] = ['#b5643e', '#2f4b57', '#e7d8c2', '#c9a043', '#8f9c80']) {
  const g = new THREE.Group()
  const c = document.createElement('canvas')
  c.width = 256
  c.height = Math.round((256 * h) / l)
  const x = c.getContext('2d')!
  x.fillStyle = '#f2ede4'
  x.fillRect(0, 0, c.width, c.height)
  let semente = Math.round(l * 100 + h * 7)
  const sorte = () => ((semente = (semente * 9301 + 49297) % 233280) / 233280)
  for (let k = 0; k < 9; k++) {
    x.fillStyle = paleta[k % paleta.length]
    x.beginPath()
    x.ellipse(sorte() * c.width, sorte() * c.height, 20 + sorte() * 70, 20 + sorte() * 60, sorte() * 3, 0, Math.PI * 2)
    x.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const tela = new THREE.Mesh(new THREE.BoxGeometry(l, h, 0.03), [
    material('metal-preto'),
    material('metal-preto'),
    material('metal-preto'),
    material('metal-preto'),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }),
    material('metal-preto'),
  ])
  tela.position.set(0, h / 2, 0.015)
  tela.castShadow = true
  g.add(tela)
  return g
}

/** Arandela de braço preto articulado (cabeceira da suíte master). */
export function arandelaBraco() {
  const real = doModelo('arandela-braco', 0, 0, 0, { p: 0.6 })
  if (real) return pronto(real)
  const g = new THREE.Group()
  caixa(g, 0.06, 0.1, 0.02, 'metal-preto', 0, 0, 0.01)
  malha(g, new THREE.CylinderGeometry(0.008, 0.008, 0.55, 8).rotateX(Math.PI / 2), 'metal-preto', 0, 0.05, 0.28)
  const cup = malha(g, new THREE.CylinderGeometry(0.035, 0.06, 0.1, 20), 'metal-preto', 0, 0.0, 0.55)
  cup.rotation.x = 0.4
  return pronto(g)
}

/** Arandelas redondas de parede (suíte 2): discos com luz de borda. */
export function arandelasRedondas() {
  const g = new THREE.Group()
  for (const [x, y, r] of [
    [0, 0.25, 0.16],
    [-0.32, 0.36, 0.07],
    [-0.45, 0.1, 0.05],
    [-0.2, 0.05, 0.06],
  ]) {
    malha(g, new THREE.CylinderGeometry(r, r, 0.03, 32).rotateX(Math.PI / 2), 'louca', x, y, 0.025)
    malha(g, new THREE.CylinderGeometry(r * 0.9, r * 0.9, 0.01, 32).rotateX(Math.PI / 2), 'led', x, y, 0.005)
  }
  return g
}

/** Cortina leve (voil) do piso ao teto. Plano em z = 0, ondulada. */
export function cortina(l: number, h = 2.55) {
  const g = new THREE.Group()
  const geo = new THREE.PlaneGeometry(l, h, Math.max(8, Math.round(l * 14)), 1)
  const p = geo.getAttribute('position')
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 22) * 0.025)
  geo.computeVertexNormals()
  malha(g, geo, 'cortina', 0, h / 2, 0).castShadow = false
  return g
}

/** Guarda-roupa liso (laca branca) com puxador cava; ou de vidro fumê com LED interno; ou verde-sálvia com nichos. */
export function armario(l: number, h: number, p: number, estilo: 'branco' | 'fume' | 'salvia' | 'madeira') {
  const g = new THREE.Group()
  const corpo: Revest = estilo === 'salvia' ? 'salvia' : estilo === 'madeira' ? 'freijo' : estilo === 'fume' ? 'grafite' : 'rodape'
  caixa(g, l, h, p - 0.02, corpo, 0, 0, -0.01)
  const portas = Math.max(2, Math.round(l / 0.5))
  const lp = l / portas
  for (let i = 0; i < portas; i++) {
    const x = -l / 2 + (i + 0.5) * lp
    if (estilo === 'fume') {
      caixa(g, lp - 0.01, h - 0.04, 0.012, 'fume', x, 0.02, p / 2 - 0.006)
      caixa(g, 0.012, h - 0.04, 0.02, 'metal-preto', x - lp / 2 + 0.006, 0.02, p / 2 - 0.01)
      // Cabides e roupas vistas pelo vidro.
      for (let k = 0; k < 4; k++) caixa(g, 0.02, 0.9, 0.45, k % 2 ? 'manta-caramelo' : 'linho', x - lp * 0.3 + k * lp * 0.2, h - 1.25, 0)
      caixa(g, lp - 0.05, 0.006, 0.01, 'led', x, h - 0.08, p / 2 - 0.05)
    } else if (estilo === 'salvia' && i % 2 === 1) {
      // Nichos abertos alternados, como na suíte 2.
      caixa(g, lp - 0.02, 0.02, p - 0.04, 'salvia', x, 0.9, 0)
      caixa(g, lp - 0.02, 0.02, p - 0.04, 'salvia', x, 1.3, 0)
      cilindro(g, 0.05, 0.05, 0.16, 'louca', x, 1.32, 0, 16)
    } else {
      caixa(g, lp - 0.006, h - 0.02, 0.018, corpo, x, 0.01, p / 2 - 0.009)
      caixa(g, 0.012, 0.3, 0.012, 'metal-preto', x + lp / 2 - 0.05, 1.0, p / 2 + 0.006)
    }
  }
  return pronto(g)
}

/** Escrivaninha suspensa de madeira e cadeira redonda de couro (suíte 1). */
export function escrivaninhaCadeira(l = 1.0) {
  const g = new THREE.Group()
  caixa(g, l, 0.035, 0.5, 'freijo', 0, 0.74, -0.05)
  caixa(g, 0.03, 0.74, 0.45, 'metal-preto', l / 2 - 0.04, 0, -0.05)
  caixa(g, 0.34, 0.24, 0.2, 'louca', -l / 2 + 0.25, 0.775, -0.18)
  cilindro(g, 0.012, 0.012, 0.4, 'metal-preto', l / 2 - 0.15, 0.775, -0.2, 8)
  malha(g, new THREE.CylinderGeometry(0.05, 0.08, 0.09, 16), 'metal-preto', l / 2 - 0.15, 1.17, -0.12).rotation.x = 0.6
  // Cadeira: assento e encosto redondos em couro, pés finos pretos.
  const z = 0.32
  const cadeira = doModelo('cadeira-escrivaninha', 0, 0, 0, { a: 0.8 })
  if (cadeira) {
    cadeira.rotation.y = Math.PI
    cadeira.position.z = z
    g.add(cadeira)
    return pronto(g)
  }
  for (const [dx, dz] of [
    [-0.18, -0.15],
    [0.18, -0.15],
    [-0.18, 0.15],
    [0.18, 0.15],
  ])
    peCone(g, 0.45, 0.012, 0.008, 'metal-preto', dx, 0, z + dz)
  fofo(g, 0.46, 0.08, 0.46, 0.04, 'couro', 0, 0.45, z, 0.02, false, 0.002)
  malha(g, new THREE.CylinderGeometry(0.24, 0.24, 0.05, 32).rotateX(Math.PI / 2 - 0.15), 'couro', 0, 0.82, z + 0.22)
  return pronto(g)
}

// --- Banheiros ------------------------------------------------------------------------------------------

/** Gabinete suspenso com tampo de mármore, cuba(s) de apoio, misturador, espelho com LED. */
export function gabinete(l: number, frente: 'ripado' | 'salvia' | 'grafite', cubas = 1, espelho = true, cubaTipo: 'retangular' | 'redonda' = 'retangular') {
  const g = new THREE.Group()
  const p = 0.5
  const corpo: Revest = frente === 'salvia' ? 'salvia' : frente === 'grafite' ? 'grafite' : 'freijo'
  caixa(g, l, 0.5, p - 0.02, corpo, 0, 0.32, -0.01)
  if (frente !== 'salvia') for (let x = -l / 2 + 0.02; x < l / 2; x += 0.045) caixa(g, 0.028, 0.5, 0.014, corpo, x + 0.014, 0.32, p / 2 + 0.002)
  caixa(g, l + 0.02, 0.04, p + 0.02, 'marmore', 0, 0.82, 0)
  for (let k = 0; k < cubas; k++) {
    const x = cubas === 1 ? 0 : (k - (cubas - 1) / 2) * (l / cubas)
    // Cuba de louça e misturador preto de bica alta (Tripo); sem o .glb, os modelados.
    const cuba =
      cubaTipo === 'redonda'
        ? doModelo('cuba-redonda', x, 0.86, 0.04, { l: 0.4, a: 0.16, p: 0.4 })
        : doModelo('cuba-apoio', x, 0.86, 0.03, { l: 0.42, a: 0.13, p: 0.34 })
    if (cuba) g.add(cuba)
    else arred(g, 0.46, 0.14, 0.36, 0.05, 'louca', x, 0.86, 0.03)
    const mist = doModelo('misturador', x, 0.86, -0.19, { a: 0.3 })
    if (mist) g.add(mist)
    else {
      cilindro(g, 0.015, 0.015, 0.22, 'inox', x, 0.86, -0.17, 12)
      malha(g, new THREE.CylinderGeometry(0.01, 0.01, 0.14, 8).rotateX(Math.PI / 2), 'inox', x, 1.07, -0.11)
    }
  }
  if (espelho) {
    caixa(g, l, 0.9, 0.03, 'aluminio', 0, 1.05, -p / 2 + 0.015)
    caixa(g, l - 0.02, 0.88, 0.005, 'espelho', 0, 1.06, -p / 2 + 0.033)
    caixa(g, l, 0.008, 0.02, 'led', 0, 1.04, -p / 2 + 0.03)
  }
  return pronto(g)
}

// --- Cozinha e serviço ----------------------------------------------------------------------------------

/** Móvel de base oco em cima (de `corte` até `topo`): só o contorno, para caber a cuba embutida. */
function baseOca(g: G, w: number, base: number, topo: number, d: number, r: Revest, x: number, z: number, corte: number) {
  caixa(g, w, corte - base, d, r, x, base, z)
  const e = 0.02
  const h = topo - corte
  caixa(g, w, h, e, r, x, corte, z + d / 2 - e / 2)
  caixa(g, w, h, e, r, x, corte, z - d / 2 + e / 2)
  for (const s of [-1, 1]) caixa(g, e, h, d, r, x + s * (w / 2 - e / 2), corte, z)
}

/** Tampo de pedra com o recorte da cuba (cw × cd, centro em cx, cz), em quatro pedaços. */
function tampoRecortado(g: G, l: number, p: number, esp: number, r: Revest, y: number, cx: number, cz: number, cw: number, cd: number, z = 0) {
  const x0 = -l / 2
  const x1 = l / 2
  const a = cx - cw / 2
  const b = cx + cw / 2
  if (a > x0) caixa(g, a - x0, esp, p, r, (x0 + a) / 2, y, z)
  if (b < x1) caixa(g, x1 - b, esp, p, r, (b + x1) / 2, y, z)
  const fz = z + p / 2
  const tz = z - p / 2
  caixa(g, cw, esp, fz - (cz + cd / 2), r, cx, y, (fz + cz + cd / 2) / 2)
  caixa(g, cw, esp, cz - cd / 2 - tz, r, cx, y, (tz + cz - cd / 2) / 2)
}

/** Cuba de inox embutida (de baixo do tampo): fundo, quatro paredes, cantos e o ralo. `topo` = face de cima do tampo. */
function cubaEmbutida(g: G, w: number, d: number, fundo: number, x: number, z: number, topo: number) {
  const e = 0.008
  const yb = topo - fundo
  caixa(g, w, e, d, 'inox', x, yb, z)
  for (const s of [-1, 1]) {
    caixa(g, w, fundo, e, 'inox', x, yb, z + s * (d / 2 - e / 2))
    caixa(g, e, fundo, d, 'inox', x + s * (w / 2 - e / 2), yb, z)
  }
  cilindro(g, 0.045, 0.045, 0.004, 'metal-preto', x, yb + e, z + d * 0.15, 24)
}

/** Bancada de cozinha: armários de madeira, tampo de pedra clara, cuba inox e/ou cooktop, aéreos brancos. */
export function bancadaCozinha(l: number, opcoes: { cuba?: number; cooktop?: number; aereos?: boolean } = {}) {
  const g = new THREE.Group()
  const p = 0.6
  // Oco em cima onde a cuba entra (o bloco maciço aparecia dentro dela).
  if (opcoes.cuba != null) baseOca(g, l, 0.1, 0.9, p - 0.04, 'freijo', 0, -0.02, 0.66)
  else caixa(g, l, 0.8, p - 0.04, 'freijo', 0, 0.1, -0.02)
  caixa(g, l, 0.1, p - 0.1, 'metal-preto', 0, 0, -0.05)
  const n = Math.max(1, Math.round(l / 0.6))
  for (let i = 1; i < n; i++) caixa(g, 0.004, 0.76, 0.005, 'metal-preto', -l / 2 + (i * l) / n, 0.12, p / 2 - 0.02)
  // Tampo com o recorte e a cuba de inox embutida de verdade (antes era uma chapa sobre a pedra).
  if (opcoes.cuba != null) {
    tampoRecortado(g, l, p, 0.03, 'marmore', 0.9, opcoes.cuba, 0, 0.54, 0.4)
    cubaEmbutida(g, 0.54, 0.4, 0.2, opcoes.cuba, 0, 0.93)
  } else caixa(g, l, 0.03, p, 'marmore', 0, 0.9, 0)
  if (opcoes.cuba != null) {
    const torneira = doModelo('torneira-cozinha', opcoes.cuba, 0.93, -0.23, { a: 0.42 })
    if (torneira) g.add(torneira)
    else cilindro(g, 0.015, 0.015, 0.35, 'inox', opcoes.cuba, 0.93, -0.22, 12)
  }
  // Cooktop a gás de 5 bocas (modelo do aparelho real), com o vidro apoiado no tampo de pedra.
  const cooktop = opcoes.cooktop != null ? doModelo('cooktop') : null
  if (cooktop) {
    cooktop.position.set(opcoes.cooktop!, 0.93, 0)
    g.add(cooktop)
  } else if (opcoes.cooktop != null) {
    caixa(g, 0.75, 0.01, 0.5, 'tv', opcoes.cooktop, 0.93, 0)
    for (const [dx, dz] of [
      [-0.2, -0.12],
      [0.2, -0.12],
      [-0.2, 0.12],
      [0.2, 0.12],
      [0, 0],
    ])
      cilindro(g, 0.06, 0.07, 0.025, 'metal-preto', opcoes.cooktop + dx, 0.94, dz, 16)
  }
  if (opcoes.aereos) {
    caixa(g, l, 0.75, 0.35, 'rodape', 0, 1.55, -p / 2 + 0.175)
    caixa(g, l - 0.02, 0.006, 0.012, 'led', 0, 1.545, -p / 2 + 0.3)
    for (let i = 1; i < n; i++) caixa(g, 0.004, 0.72, 0.005, 'rodape', -l / 2 + (i * l) / n, 1.565, -p / 2 + 0.352)
  }
  return pronto(g)
}

/** Torre de madeira com fornos embutidos (vidro preto) e a geladeira inox duplex de duas portas. */
export function torreCozinha(l: number, geladeira: number, h = 2.4, lado: 1 | -1 = 1) {
  const g = new THREE.Group()
  const p = 0.65
  const lt = l - geladeira
  const xt = lado * (-l / 2 + lt / 2)
  caixa(g, lt, h, p - 0.02, 'freijo', xt, 0, -0.01)
  caixa(g, Math.min(lt - 0.06, 0.6), 0.45, 0.02, 'tv', xt, 0.9, p / 2)
  // Nicho de cima: o micro-ondas Electrolux MI41S de embutir (do .skp); sem ele, o painel escuro.
  const micro = comTextura('micro-ondas', {})
  if (micro) micro.position.set(xt, 1.42 + (0.38 - 0.323) / 2, p / 2 + 0.02 - 0.402 / 2)
  else caixa(g, Math.min(lt - 0.06, 0.6), 0.38, 0.02, 'tv', xt, 1.42, p / 2)
  caixa(g, Math.min(lt - 0.06, 0.56), 0.02, 0.03, 'inox', xt, 1.3, p / 2 + 0.01)
  const xg = lado * (l / 2 - geladeira / 2)
  // Geladeira inox de duas portas (Tripo); sem o .glb, a caixa com os puxadores.
  const gel = doModelo('geladeira', xg, 0, -0.01, { l: geladeira - 0.02, a: 1.85, p: p - 0.04 })
  if (gel) g.add(gel)
  else {
    caixa(g, geladeira, 1.85, p - 0.02, 'inox', xg, 0, -0.01)
    caixa(g, 0.006, 1.8, 0.02, 'metal-preto', xg, 0.03, p / 2)
    for (const s of [-1, 1]) caixa(g, 0.02, 0.9, 0.03, 'inox', xg + s * 0.05, 0.6, p / 2 + 0.02)
  }
  caixa(g, geladeira, h - 1.87, p - 0.02, 'freijo', xg, 1.87, -0.01)
  // O micro-ondas entra depois do `pronto` (ele refaria as UVs e apagaria a textura do painel).
  const r = pronto(g)
  if (micro) r.add(micro)
  return r
}

/** Lavanderia: gabinete branco com tampo escuro, tanque e lava e seca grafite de abertura frontal. */
export function lavanderia(l: number) {
  const g = new THREE.Group()
  const p = 0.6
  // Gabinete até o nicho da máquina (como no decorado: lava e seca embaixo do tampo, à vista).
  const nicho = 0.66
  const temMaquina = !!modelos.get('maquina-lavar')
  // Ao lado da máquina, o cesto de roupa de fibra (Tripo) num vão de 45 cm.
  const cesto = temMaquina ? doModelo('cesto-roupa', 0, 0, 0, { a: 0.55 }) : null
  const lg = l - (temMaquina ? nicho : 0) - (cesto ? 0.45 : 0)
  baseOca(g, lg, 0.04, 0.9, p - 0.02, 'rodape', -l / 2 + lg / 2, -0.01, 0.6)
  if (cesto) {
    cesto.position.set(l / 2 - nicho - 0.225, 0, 0.05)
    g.add(cesto)
  }
  // Tanque de inox embutido e fundo (de lavar roupa), no recorte do tampo de pedra.
  tampoRecortado(g, l, p, 0.04, 'pedra-preta', 0.9, -l / 2 + 0.3, 0, 0.4, 0.34)
  cubaEmbutida(g, 0.4, 0.34, 0.26, -l / 2 + 0.3, 0, 0.94)
  const torneira = doModelo('torneira-cozinha', -l / 2 + 0.3, 0.94, -0.21, { a: 0.36 })
  if (torneira) g.add(torneira)
  const xm = l / 2 - 0.35
  // Lava e seca de verdade (Tripo) embaixo do tampo; sem o .glb, a caixa com a porta redonda.
  const maquina = doModelo('maquina-lavar', 0, 0, 0, { l: 0.6, a: 0.85, p: 0.6 })
  if (maquina) {
    maquina.position.set(xm, 0, 0.02)
    g.add(maquina)
  } else {
    caixa(g, 0.6, 0.86, 0.6, 'grafite', xm, 0, 0.02)
    malha(g, new THREE.CylinderGeometry(0.2, 0.2, 0.03, 32).rotateX(Math.PI / 2), 'tv', xm, 0.45, 0.33)
    malha(g, new THREE.TorusGeometry(0.2, 0.025, 10, 32), 'inox', xm, 0.45, 0.335)
  }
  caixa(g, l, 0.7, 0.35, 'rodape', 0, 1.6, -p / 2 + 0.175)
  return pronto(g)
}

/**
 * Despensa (depósito ao lado da lavanderia): estante branca de prateleiras com cestos de fibra e potes
 * (Tripo) e o aspirador vertical encostado ao lado. `l` = largura total (estante + vão do aspirador).
 */
export function despensa(l: number, h = 2.3, p = 0.4) {
  const g = new THREE.Group()
  const vao = 0.26
  const le = l - vao
  const xe = -l / 2 + le / 2
  const e = 0.018
  for (const s of [-1, 1]) caixa(g, e, h, p, 'rodape', xe + s * (le / 2 - e / 2), 0, 0)
  caixa(g, le, h, 0.01, 'rodape', xe, 0, -p / 2 + 0.005)
  const niveis = [0.08, 0.5, 0.92, 1.34, 1.76, h - e]
  for (const y of niveis) caixa(g, le - 2 * e, e, p - 0.01, 'rodape', xe, y, 0.005)
  const li = le - 2 * e
  // Prateleiras: cestos em baixo e em cima, potes no meio (alternando).
  niveis.slice(0, -1).forEach((y, k) => {
    const base = y + e
    if (k % 2 === 0) {
      const n = Math.max(1, Math.floor(li / 0.38))
      for (let i = 0; i < n; i++) {
        const x = xe - li / 2 + (li / n) * (i + 0.5)
        const c = doModelo('cesto-organizador', x, base, 0.01, { l: Math.min(0.36, li / n - 0.02), a: 0.24, p: 0.3 })
        if (c) g.add(c)
        else caixa(g, Math.min(0.36, li / n - 0.02), 0.24, 0.3, 'madeira-clara', x, base, 0.01)
      }
    } else {
      const n = Math.max(1, Math.floor(li / 0.14))
      for (let i = 0; i < n; i++) {
        const x = xe - li / 2 + (li / n) * (i + 0.5)
        const alto = i % 3 === 1 ? 0.28 : 0.22
        const pt = doModelo('pote', x, base, 0.02 + (i % 2) * 0.03, { a: alto })
        if (pt) g.add(pt)
        else cilindro(g, 0.05, 0.05, alto, 'louca', x, base, 0.02, 16)
      }
    }
  })
  const asp = doModelo('aspirador', 0, 0, 0, { a: 1.15 })
  if (asp) {
    asp.position.set(l / 2 - vao / 2, 0, 0)
    g.add(asp)
  }
  return pronto(g)
}

// --- Portas ---------------------------------------------------------------------------------------------

/**
 * Porta completa num vão de largura `w` e parede de espessura `t` (m): batente, guarnição dos dois lados,
 * soleira de mármore, folha com bordas arredondadas toda aberta (~92°) sobre 3 dobradiças e maçaneta de alavanca
 * preta nos dois lados. A entrada é de madeira com puxador vertical. Eixo local: vão em x de 0 a w,
 * parede em z de -t/2 a t/2; a folha abre para o lado `lado` (+1 = +z).
 * Devolve a peça e as duas pontas da folha aberta (para o passeio não atravessar a folha).
 */
export function porta(w: number, t: number, h: number, lado: 1 | -1, entrada = false) {
  const g = new THREE.Group()
  const folhaMat: Revest = entrada ? 'freijo' : 'porta'
  const marco: Revest = entrada ? 'freijo' : 'porta'
  const b = 0.04
  // Batente (marco) e soleira
  caixa(g, b, h, t + 0.02, marco, b / 2, 0, 0)
  caixa(g, b, h, t + 0.02, marco, w - b / 2, 0, 0)
  caixa(g, w, b, t + 0.02, marco, w / 2, h - b, 0)
  caixa(g, w, 0.012, t, 'marmore', w / 2, 0, 0)
  // Guarnição (moldura de 7 cm) nas duas faces da parede
  for (const s of [-1, 1]) {
    const z = s * (t / 2 + 0.006)
    caixa(g, 0.07, h + 0.07, 0.012, marco, -0.035, 0, z)
    caixa(g, 0.07, h + 0.07, 0.012, marco, w + 0.035, 0, z)
    caixa(g, w + 0.14, 0.07, 0.012, marco, w / 2, h, z)
  }
  // Folha aberta ~80° na dobradiça (lado da abertura)
  const lw = w - 2 * b - 0.006
  const lh = h - b - 0.012
  const esp = 0.038
  // Toda aberta: a folha passa um pouco do esquadro e fica junto da parede (o vão fica livre).
  const ang = THREE.MathUtils.degToRad(92)
  const piv = new THREE.Group()
  piv.position.set(b + 0.003, 0, lado * (t / 2 - esp / 2 - 0.005))
  piv.rotation.y = -lado * ang
  g.add(piv)
  arred(piv, lw, lh, esp, 0.006, folhaMat, lw / 2, 0.008, 0)
  // Frisos discretos (só nas internas): duas linhas horizontais rasas
  if (!entrada) for (const y of [0.45, 1.7]) for (const s of [-1, 1]) caixa(piv, lw - 0.16, 0.004, 0.002, 'rodape', lw / 2, y, s * (esp / 2 + 0.001))
  // Dobradiças
  for (const y of [0.22, 1.05, lh - 0.22]) caixa(piv, 0.012, 0.09, 0.02, 'metal-preto', -0.002, y, 0)
  if (entrada) {
    // Puxador vertical de 1,2 m dos dois lados
    for (const s of [-1, 1]) {
      cilindro(piv, 0.014, 0.014, 1.2, 'metal-preto', lw - 0.12, 0.45, s * (esp / 2 + 0.05), 16)
      for (const y of [0.55, 1.55]) malha(piv, new THREE.CylinderGeometry(0.008, 0.008, 0.05, 10).rotateX(Math.PI / 2), 'metal-preto', lw - 0.12, y, s * (esp / 2 + 0.025))
    }
    caixa(piv, 0.03, 0.12, esp + 0.006, 'metal-preto', lw - 0.06, 1.0, 0)
  } else {
    // Maçaneta de alavanca (roseta + haste + alavanca) dos dois lados, e a lingueta
    for (const s of [-1, 1]) {
      const z = s * (esp / 2)
      malha(piv, new THREE.CylinderGeometry(0.027, 0.027, 0.01, 24).rotateX(Math.PI / 2), 'metal-preto', lw - 0.07, 1.02, z + s * 0.005)
      malha(piv, new THREE.CylinderGeometry(0.009, 0.009, 0.05, 12).rotateX(Math.PI / 2), 'metal-preto', lw - 0.07, 1.02, z + s * 0.03)
      arred(piv, 0.13, 0.018, 0.02, 0.008, 'metal-preto', lw - 0.12, 1.011, z + s * 0.055)
      malha(piv, new THREE.CylinderGeometry(0.009, 0.009, 0.01, 12).rotateX(Math.PI / 2), 'metal-preto', lw - 0.07, 0.95, z + s * 0.005)
    }
    caixa(piv, 0.004, 0.025, 0.02, 'inox', lw + 0.001, 1.01, 0)
  }
  const ponta = new THREE.Vector3(lw, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), piv.rotation.y).add(piv.position)
  const resultado = pronto(g)
  return { peca: resultado, folha: [piv.position.clone(), ponta] as const }
}
