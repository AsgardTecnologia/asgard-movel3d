/*
 * Luz "assada" nas superfícies da fachada para a RA (Scene Viewer no Android, Quick Look no iPhone).
 *
 * Na RA quem ilumina o modelo é o aplicativo do celular: luz de estúdio igual em tudo, sem sol, sem a sombra
 * das árvores, da laje e das plantas, sem o escurecido dos cantos. Numa área externa é isso que entrega a
 * maquete. Aqui, uma vez, na placa de vídeo:
 *
 * 1. Cada superfície grande (paredes, piso, laje, gramado) é cortada em pedaços planos, e cada pedaço ganha um
 *    lugar próprio num atlas (uma textura só para a casa inteira, na escala real, ~1 cm por pixel).
 * 2. A cor do material é "fotografada" em cada pedaço, de frente e sem luz (vem junto o que só existe no
 *    shader da tela: sujeira da parede, variação do gramado e do pedrisco).
 * 3. A luz: o sol (sombra nítida) e o céu (24 direções com sombra, que juntas viram a oclusão do céu: canto,
 *    beiral, pé de parede, embaixo das plantas). Cada pedaço recebe a fração da luz que chega nele de verdade,
 *    comparada com a que chegaria sem nada na frente.
 * 4. Atlas final = cor × essa fração. Vai como a cor (TEXCOORD_1) de materiais que mantêm o relevo e a
 *    aspereza originais (TEXCOORD_0, em metros). Funciona no Android e no iPhone (é só textura).
 */
import * as THREE from 'three'

/** Pixels por metro, no máximo (acima disso o arquivo cresce sem ganho visível na RA). */
const MAX_PPM = 140
/** Folga em volta de cada pedaço no atlas (px): a textura reduzida (mipmap) não mistura pedaços vizinhos. */
const FOLGA = 4
/** Direções do céu (cada uma com sombra própria). */
const CEU = 24
/** Sol: de onde vem (o mesmo da tela) e quanto pesa contra o céu numa superfície deitada. */
const SOL = new THREE.Vector3(0.6, 1.6, 0.9).normalize()
const COR_SOL = new THREE.Color('#fff1dc')
const COR_CEU = new THREE.Color('#cfdcf2')
const SOL_SOBRE_CEU = 2.2
/** Mínimo de luz na sombra mais fechada (a luz rebatida do chão e das paredes, que aqui não é calculada). */
const PISO_LUZ = 0.16

type Pedaco = {
  geo: THREE.BufferGeometry
  /** Material da tela (com o shader dela: sujeira, variação) e o da exportação. */
  tela: THREE.Material
  ra: THREE.Material
  normal: THREE.Vector3
  u: THREE.Vector3
  v: THREE.Vector3
  centro: THREE.Vector3
  cu: number
  cv: number
  /** Tamanho em metros e o lugar no atlas (px). */
  w: number
  h: number
  x: number
  y: number
  pw: number
  ph: number
}

/** Corta a malha (em coordenadas do mundo) em pedaços planos, por material. */
function cortar(malha: THREE.Mesh, tela: (m: THREE.Material) => THREE.Material): Pedaco[] {
  malha.updateWorldMatrix(true, false)
  let geo = malha.geometry
  if (geo.index) geo = geo.toNonIndexed()
  const pos = geo.getAttribute('position')
  const uv = geo.getAttribute('uv')
  const mats = [malha.material].flat()
  const grupos = geo.groups.length ? geo.groups : [{ start: 0, count: pos.count, materialIndex: 0 }]
  const m = malha.matrixWorld
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const porPlano = new Map<string, { mat: number; n: THREE.Vector3; tris: number[] }>()
  for (const g of grupos) {
    const mat = g.materialIndex ?? 0
    const ra = mats[mat] ?? mats[0]
    if (!ra || ra.transparent) continue
    for (let i = g.start; i < g.start + g.count; i += 3) {
      a.fromBufferAttribute(pos, i).applyMatrix4(m)
      b.fromBufferAttribute(pos, i + 1).applyMatrix4(m)
      c.fromBufferAttribute(pos, i + 2).applyMatrix4(m)
      const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a))
      if (n.lengthSq() < 1e-12) continue
      n.normalize()
      const d = n.dot(a)
      // Arredonda (e tira o -0, que separava o mesmo plano em dois pedaços).
      const q = (x: number, k: number) => Math.round(x * k) + 0
      const chave = `${mat}|${q(n.x, 50)}|${q(n.y, 50)}|${q(n.z, 50)}|${q(d, 50)}`
      let p = porPlano.get(chave)
      if (!p) porPlano.set(chave, (p = { mat, n, tris: [] }))
      p.tris.push(i)
    }
  }
  const pedacos: Pedaco[] = []
  for (const { mat, n, tris } of porPlano.values()) {
    const ra = mats[mat] ?? mats[0]
    // Eixos do plano: v "para cima" (ou para o fundo, no que é deitado), u = v × n (a direita da câmera).
    const v = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize() : new THREE.Vector3(0, 0, -1).addScaledVector(n, n.z).normalize()
    const u = new THREE.Vector3().crossVectors(v, n).normalize()
    const posicoes = new Float32Array(tris.length * 9)
    const normais = new Float32Array(tris.length * 9)
    const uvs = new Float32Array(tris.length * 6)
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity]
    let k = 0
    for (const i of tris)
      for (let j = 0; j < 3; j++) {
        a.fromBufferAttribute(pos, i + j).applyMatrix4(m)
        posicoes.set([a.x, a.y, a.z], k * 3)
        normais.set([n.x, n.y, n.z], k * 3)
        if (uv) uvs.set([uv.getX(i + j), uv.getY(i + j)], k * 2)
        const pu = a.dot(u)
        const pv = a.dot(v)
        u0 = Math.min(u0, pu)
        u1 = Math.max(u1, pu)
        v0 = Math.min(v0, pv)
        v1 = Math.max(v1, pv)
        k++
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(posicoes, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(normais, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    // Branco: alguns materiais da tela usam cor por vértice (o gramado).
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(k * 3).fill(1), 3))
    const centro = new THREE.Vector3().addScaledVector(u, (u0 + u1) / 2).addScaledVector(v, (v0 + v1) / 2).addScaledVector(n, n.dot(a))
    pedacos.push({ geo: g, tela: tela(ra), ra, normal: n, u, v, centro, cu: (u0 + u1) / 2, cv: (v0 + v1) / 2, w: u1 - u0, h: v1 - v0, x: 0, y: 0, pw: 0, ph: 0 })
  }
  if (geo !== malha.geometry) geo.dispose()
  return pedacos
}

/** Arruma os pedaços no atlas em prateleiras; devolve false se não couber nesta escala. */
function empacotar(pedacos: Pedaco[], lado: number, ppm: number) {
  for (const p of pedacos) {
    p.pw = Math.max(1, Math.ceil(p.w * ppm)) + FOLGA * 2
    p.ph = Math.max(1, Math.ceil(p.h * ppm)) + FOLGA * 2
  }
  const ordem = [...pedacos].sort((a, b) => b.ph - a.ph)
  let x = 0
  let y = 0
  let alturaPrateleira = 0
  for (const p of ordem) {
    if (p.pw > lado) return false
    if (x + p.pw > lado) {
      x = 0
      y += alturaPrateleira
      alturaPrateleira = 0
    }
    if (y + p.ph > lado) return false
    p.x = x
    p.y = y
    x += p.pw
    alturaPrateleira = Math.max(alturaPrateleira, p.ph)
  }
  return true
}

/** Direções do céu bem espalhadas no hemisfério de cima (sem as rasantes). */
function direcoesCeu(n: number) {
  const lista: THREE.Vector3[] = []
  const ouro = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i++) {
    // Pesadas pelo cosseno: mais perto do zênite, como a luz do céu chega numa superfície deitada.
    const y = Math.sqrt(0.06 + (0.94 * (i + 0.5)) / n)
    const r = Math.sqrt(1 - y * y)
    const a = i * ouro
    lista.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r))
  }
  return lista
}

const VERT = /* glsl */ `
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const FRAG = /* glsl */ `
uniform sampler2D cor;
uniform sampler2D luz;
uniform vec3 semNada;
uniform vec2 lado;
uniform float piso;
vec3 paraSRGB(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec2 st = gl_FragCoord.xy / lado;
  vec3 c = texture2D(cor, st).rgb;
  vec3 l = texture2D(luz, st).rgb;
  vec3 f = clamp(l / max(semNada, vec3(1e-4)), 0.0, 1.0);
  f = piso + (1.0 - piso) * f;
  gl_FragColor = vec4(paraSRGB(clamp(c * f, 0.0, 1.0)), 1.0);
}`

/**
 * Assa a luz nas malhas `alvos` (já em `raiz`, que deve estar na origem) e troca cada uma pelos pedaços com o
 * atlas. `tela` devolve, para um material da exportação, o da tela (com o shader dela).
 */
export function assarSuperficies(
  renderer: THREE.WebGLRenderer,
  raiz: THREE.Object3D,
  alvos: THREE.Mesh[],
  tela: (m: THREE.Material) => THREE.Material,
  ladoMax = 4096,
) {
  raiz.updateMatrixWorld(true)
  const pedacos = alvos.flatMap((m) => cortar(m, tela))
  if (!pedacos.length) return
  const lado = Math.min(ladoMax, renderer.capabilities.maxTextureSize)
  const area = pedacos.reduce((s, p) => s + (p.w + 0.1) * (p.h + 0.1), 0)
  let ppm = Math.min(MAX_PPM, Math.sqrt((lado * lado * 0.8) / area))
  while (!empacotar(pedacos, lado, ppm) && ppm > 4) ppm *= 0.92

  // --- Estado do renderer (a tela continua depois como estava) ---
  const antes = {
    alvo: renderer.getRenderTarget(),
    autoClear: renderer.autoClear,
    autoUpdate: renderer.shadowMap.autoUpdate,
    tipo: renderer.shadowMap.type,
    corFundo: renderer.getClearColor(new THREE.Color()),
    alfaFundo: renderer.getClearAlpha(),
  }
  renderer.autoClear = false
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.setClearColor(0x000000, 0)

  const meia = Math.max(256, Math.round(lado / 2))
  const alvoCor = new THREE.WebGLRenderTarget(lado, lado, { colorSpace: THREE.SRGBColorSpace, depthBuffer: false })
  const alvoLuz = new THREE.WebGLRenderTarget(meia, meia, { type: THREE.HalfFloatType, depthBuffer: false })
  const alvoFim = new THREE.WebGLRenderTarget(lado, lado, { depthBuffer: false, generateMipmaps: false })
  for (const a of [alvoCor, alvoLuz, alvoFim]) {
    renderer.setRenderTarget(a)
    renderer.clear()
  }

  // Câmera de frente para cada pedaço, enquadrando exatamente o lugar dele no atlas.
  const cam = new THREE.OrthographicCamera()
  cam.layers.set(7)
  const enquadrar = (p: Pedaco, alvo: THREE.WebGLRenderTarget, escala: number) => {
    const hw = p.pw / ppm / 2
    const hh = p.ph / ppm / 2
    Object.assign(cam, { left: -hw, right: hw, top: hh, bottom: -hh, near: 0.02, far: 2 })
    cam.updateProjectionMatrix()
    const centro = p.centro.clone()
    cam.position.copy(centro).addScaledVector(p.normal, 1)
    cam.up.copy(p.v)
    cam.lookAt(centro)
    cam.updateMatrixWorld()
    alvo.viewport.set(p.x * escala, p.y * escala, p.pw * escala, p.ph * escala)
    renderer.setRenderTarget(alvo)
  }
  const cenaPedacos = new THREE.Scene()
  const malhas = pedacos.map((p) => {
    const m = new THREE.Mesh(p.geo, p.tela)
    m.layers.set(7)
    m.receiveShadow = true
    m.frustumCulled = false
    cenaPedacos.add(m)
    return m
  })
  const desenhar = (alvo: THREE.WebGLRenderTarget, escala: number) =>
    pedacos.forEach((p, i) => {
      for (const m of malhas) m.visible = false
      malhas[i].visible = true
      enquadrar(p, alvo, escala)
      renderer.render(cenaPedacos, cam)
    })

  // 1. Cor, sem luz: ambiente de intensidade π devolve o albedo (Lambert = cor/π).
  const ambiente = new THREE.AmbientLight('#ffffff', Math.PI)
  // Luz também obedece às camadas da câmera (a dos pedaços é a 7).
  ambiente.layers.enable(7)
  cenaPedacos.add(ambiente)
  desenhar(alvoCor, 1)
  cenaPedacos.remove(ambiente)

  // 2. Luz: o sol e as direções do céu, cada uma com a sombra de tudo (casa, plantas, árvores, postes).
  const branco = new THREE.MeshLambertMaterial({ color: '#ffffff', blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false })
  malhas.forEach((m) => (m.material = branco))
  const caixa = new THREE.Box3().setFromObject(raiz)
  const centroCena = caixa.getCenter(new THREE.Vector3())
  const raio = caixa.getSize(new THREE.Vector3()).length() / 2
  const luz = new THREE.DirectionalLight('#ffffff', 1)
  luz.castShadow = true
  luz.layers.enable(7)
  luz.shadow.bias = -0.0005
  Object.assign(luz.shadow.camera, { left: -raio, right: raio, top: raio, bottom: -raio, near: 0.1, far: raio * 4 })
  luz.shadow.camera.updateProjectionMatrix()
  // Cena só para gerar o mapa de sombra (com a casa toda); a câmera não enxerga nada (desenho vazio).
  const cenaSombra = new THREE.Scene()
  const paiRaiz = raiz.parent
  cenaSombra.add(raiz)
  const camVazia = new THREE.OrthographicCamera(-0.001, 0.001, 0.001, -0.001, 0.001, 0.002)
  camVazia.position.set(0, -1000, 0)
  const alvoVazio = new THREE.WebGLRenderTarget(1, 1)

  const direcoes = [{ d: SOL, cor: COR_SOL, forca: 0, sol: true }, ...direcoesCeu(CEU).map((d) => ({ d, cor: COR_CEU, forca: 1, sol: false }))]
  // Força do sol: SOL_SOBRE_CEU vezes o céu inteiro numa superfície deitada.
  const ceuDeitado = direcoes.filter((x) => !x.sol).reduce((s, x) => s + x.d.y, 0)
  direcoes[0].forca = (SOL_SOBRE_CEU * ceuDeitado) / SOL.y
  const semNada = pedacos.map(() => new THREE.Vector3())
  for (const { d, cor, forca, sol } of direcoes) {
    luz.color.copy(cor)
    luz.intensity = forca
    luz.shadow.mapSize.setScalar(sol ? 4096 : 2048)
    luz.shadow.radius = sol ? 2 : 4
    luz.shadow.normalBias = sol ? 0.02 : 0.04
    luz.shadow.map?.dispose()
    luz.shadow.map = null
    luz.position.copy(centroCena).addScaledVector(d, raio * 2)
    luz.target.position.copy(centroCena)
    cenaSombra.add(luz, luz.target)
    luz.updateMatrixWorld()
    luz.target.updateMatrixWorld()
    renderer.shadowMap.needsUpdate = true
    renderer.setRenderTarget(alvoVazio)
    renderer.render(cenaSombra, camVazia)
    renderer.shadowMap.needsUpdate = false
    cenaPedacos.add(luz, luz.target)
    desenhar(alvoLuz, meia / lado)
    // A mesma luz sem nada na frente, para cada pedaço (Lambert: cor × força × cosseno / π).
    pedacos.forEach((p, i) => {
      const cos = Math.max(0, p.normal.dot(d))
      semNada[i].x += (cor.r * forca * cos) / Math.PI
      semNada[i].y += (cor.g * forca * cos) / Math.PI
      semNada[i].z += (cor.b * forca * cos) / Math.PI
    })
  }
  cenaSombra.remove(raiz)
  if (paiRaiz) paiRaiz.add(raiz)

  // 3. Junta: cor × (luz que chegou / luz sem nada na frente).
  const juntar = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      cor: { value: alvoCor.texture },
      luz: { value: alvoLuz.texture },
      semNada: { value: new THREE.Vector3() },
      lado: { value: new THREE.Vector2(lado, lado) },
      piso: { value: PISO_LUZ },
    },
    depthTest: false,
    depthWrite: false,
  })
  malhas.forEach((m) => (m.material = juntar))
  pedacos.forEach((p, i) => {
    for (const m of malhas) m.visible = false
    malhas[i].visible = true
    // Pedaço que nenhuma luz alcança de frente (face de baixo): usa a média do céu como referência.
    const ref = semNada[i].lengthSq() > 1e-6 ? semNada[i] : new THREE.Vector3(0.05, 0.05, 0.05)
    juntar.uniforms.semNada.value.copy(ref)
    enquadrar(p, alvoFim, 1)
    renderer.render(cenaPedacos, cam)
  })

  // Para o arquivo: lê o atlas e espalha a borda de cada pedaço na folga (sem costura preta no mipmap).
  const px = new Uint8Array(lado * lado * 4)
  renderer.readRenderTargetPixels(alvoFim, 0, 0, lado, lado, px)
  const p32 = new Uint32Array(px.buffer)
  for (let passo = 0; passo < FOLGA; passo++) {
    const copia = p32.slice()
    for (let y = 0; y < lado; y++)
      for (let x = 0; x < lado; x++) {
        const i = y * lado + x
        if (copia[i] >>> 24) continue
        const viz = (x > 0 && copia[i - 1] >>> 24 && copia[i - 1]) || (x < lado - 1 && copia[i + 1] >>> 24 && copia[i + 1]) || (y > 0 && copia[i - lado] >>> 24 && copia[i - lado]) || (y < lado - 1 && copia[i + lado] >>> 24 && copia[i + lado])
        if (viz) p32[i] = viz
      }
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = lado
  const img = new ImageData(new Uint8ClampedArray(px.buffer), lado, lado)
  canvas.getContext('2d')!.putImageData(img, 0, 0)
  const atlas = new THREE.CanvasTexture(canvas)
  atlas.colorSpace = THREE.SRGBColorSpace
  atlas.channel = 1
  // Lido de baixo para cima (GL): sem inverter na textura.
  atlas.flipY = false
  atlas.userData.mimeType = 'image/jpeg'
  atlas.anisotropy = 8

  // --- Devolve o renderer como estava ---
  renderer.setRenderTarget(antes.alvo)
  renderer.autoClear = antes.autoClear
  renderer.shadowMap.autoUpdate = antes.autoUpdate
  renderer.shadowMap.type = antes.tipo
  renderer.setClearColor(antes.corFundo, antes.alfaFundo)
  renderer.shadowMap.needsUpdate = true
  for (const a of [alvoCor, alvoLuz, alvoFim, alvoVazio]) a.dispose()
  luz.shadow.map?.dispose()
  luz.dispose()
  branco.dispose()
  juntar.dispose()

  // 4. Troca as malhas pelos pedaços com o atlas (a cor vem dele; relevo e aspereza continuam em metros).
  const materiais = new Map<THREE.Material, THREE.MeshStandardMaterial>()
  const grupo = new THREE.Group()
  grupo.name = 'superficies-assadas'
  pedacos.forEach((p) => {
    let mat = materiais.get(p.ra)
    if (!mat) {
      const base = p.ra as THREE.MeshStandardMaterial
      mat = (base.isMeshStandardMaterial ? base.clone() : new THREE.MeshStandardMaterial()) as THREE.MeshStandardMaterial
      mat.map = atlas
      mat.color.set('#ffffff')
      mat.vertexColors = false
      mat.aoMap = null
      mat.emissiveMap = null
      mat.emissive?.set('#000000')
      materiais.set(p.ra, mat)
    }
    const uv1 = new Float32Array((p.geo.getAttribute('position').count) * 2)
    const pos = p.geo.getAttribute('position')
    const a = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      a.fromBufferAttribute(pos, i)
      uv1[i * 2] = (p.x + p.pw / 2 + (a.dot(p.u) - p.cu) * ppm) / lado
      uv1[i * 2 + 1] = (p.y + p.ph / 2 + (a.dot(p.v) - p.cv) * ppm) / lado
    }
    p.geo.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2))
    p.geo.deleteAttribute('color')
    const m = new THREE.Mesh(p.geo, mat)
    m.castShadow = true
    m.receiveShadow = true
    grupo.add(m)
  })
  for (const m of alvos) m.removeFromParent()
  // Os pedaços estão em coordenadas do mundo: o grupo fica na raiz (que está na origem).
  raiz.add(grupo)
}
