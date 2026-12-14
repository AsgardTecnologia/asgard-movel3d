/*
 * Luz "assada" nos móveis, feita uma vez ao montar a cena (na placa de vídeo, em poucos instantes):
 *
 * 1. Oclusão ambiente por vértice: cada móvel é desenhado (só profundidade) de várias direções em volta
 *    dele, junto com o que está perto (piso, paredes, outros móveis). Cada vértice confere, em cada direção,
 *    se há algo bloqueando a menos de `ALCANCE` m; o quanto ele "vê o céu" (pesado pela normal) vira a cor
 *    do vértice. É o que escurece as dobras entre almofadas, o vão debaixo do sofá, o canto encostado na
 *    parede: o que faz um móvel parecer de verdade, e não colado na imagem.
 * 2. Sombra de contato no chão: o móvel visto de baixo, com o escuro maior onde ele encosta no piso,
 *    desfocado em duas escalas (contato firme + penumbra larga). Todas as sombras vão num atlas só, com um
 *    material só (uma textura para o celular).
 *
 * Por ser cor de vértice e uma textura comum, funciona em todo lugar: passeio, RA do Android (WebXR), RA
 * do iPhone e no .glb da maquete (model-viewer). Na hora de desenhar, não custa quase nada.
 * Se o aparelho não tiver o que precisa (WebGL2 com alvo em ponto flutuante), só a sombra de contato sai.
 */
import * as THREE from 'three'

/** Até onde algo "faz sombra" num vértice (m). */
const ALCANCE = 0.45
/** Direções em volta de cada móvel (esfera inteira; o peso pela normal escolhe o hemisfério). */
const DIRECOES = 40
/** Lado do mapa de profundidade de cada direção. */
const LADO_PROF = 384
/** Força da oclusão: 1 = tudo o que ela calcula; menos clareia. */
const FORCA_AO = 0.9
/**
 * Sombra de contato: lado de cada célula do atlas e folga em volta do móvel (m). Duas camadas: o contato
 * (o que está a menos de ALTURA_CONTATO do chão, pouco desfocado) e o ambiente (até ALTURA_AMBIENTE:
 * assento, tampo, estrado; bem desfocado), como a luz do teto e das janelas faz debaixo dos móveis.
 */
const CELULA = 128
const FOLGA = 0.4
const ALTURA_CONTATO = 0.12
const ALTURA_AMBIENTE = 0.9
const FORCA_SOMBRA = 0.9
/** Acima disto (m) o objeto não está no chão (livro na mesa, quadro): sem sombra de contato. */
const NO_CHAO = 0.05

/** Direções bem espalhadas na esfera (espiral de Fibonacci). */
function direcoes(n: number) {
  const ds: THREE.Vector3[] = []
  const ouro = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2
    const r = Math.sqrt(1 - y * y)
    ds.push(new THREE.Vector3(Math.cos(ouro * i) * r, y, Math.sin(ouro * i) * r))
  }
  return ds
}

/** Esconde o que não deve bloquear luz (forro, vidros, cortinas) e devolve como desfazer. */
function esconderParaLuz(raiz: THREE.Object3D, teto: THREE.Object3D[]) {
  const escondidos: THREE.Object3D[] = []
  const esconder = (o: THREE.Object3D) => {
    if (o.visible) {
      o.visible = false
      escondidos.push(o)
    }
  }
  for (const t of teto) esconder(t)
  raiz.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
    if (!m) return
    const mats = [m].flat()
    if (mats.every((x) => x.transparent)) esconder(o)
  })
  return () => {
    for (const o of escondidos) o.visible = true
  }
}

type Vertice = { malha: THREE.Mesh; indices: number[] }

/**
 * Assa a luz nos `alvos` (móveis já na posição final dentro de `raiz`). `teto` não bloqueia luz.
 * Não altera nada se der errado (a cena continua como era).
 */
export function assarLuz(raiz: THREE.Object3D, todos: THREE.Object3D[], teto: THREE.Object3D[] = []) {
  // Peças marcadas (eletros pequenos de bancada) ficam de fora: pouco ganho, muito vértice.
  const alvos = todos.filter((o) => !o.userData.semLuzAssada)
  if (!alvos.length || typeof document === 'undefined') return
  let r: THREE.WebGLRenderer | null = null
  const cena = new THREE.Scene()
  const paiOriginal = raiz.parent
  const desfazer = esconderParaLuz(raiz, teto)
  try {
    r = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' })
    r.setPixelRatio(1)
    r.setSize(4, 4, false)
    // As passadas de pontos somam no mesmo alvo: limpar só quando pedido (r.clear()).
    r.autoClear = false
    cena.add(raiz)
    cena.updateMatrixWorld(true)
    const comFloat = r.capabilities.isWebGL2 && r.extensions.has('EXT_color_buffer_float')
    if (comFloat) oclusao(r, cena, alvos)
    sombrasDeContato(r, alvos)
  } catch (e) {
    console.warn('Luz assada falhou; a cena segue sem ela.', e)
  } finally {
    desfazer()
    cena.remove(raiz)
    if (paiOriginal) paiOriginal.add(raiz)
    r?.dispose()
    r?.forceContextLoss()
  }
}

// --- 1. Oclusão ambiente por vértice ---------------------------------------------------------------

const materiaisComCor = new WeakMap<THREE.Material, THREE.Material>()
/** O mesmo material, lendo a cor dos vértices (a oclusão). Um por material original. */
function comCorDeVertice(m: THREE.Material) {
  let c = materiaisComCor.get(m)
  if (!c) {
    c = m.clone()
    c.vertexColors = true
    c.name = m.name
    materiaisComCor.set(m, c)
  }
  return c
}

function oclusao(r: THREE.WebGLRenderer, cena: THREE.Scene, alvos: THREE.Object3D[]) {
  // Vértices únicos (posição + normal no mundo) de cada alvo: as malhas fundidas repetem cada vértice em
  // cada triângulo; calcular uma vez por ponto do espaço é várias vezes mais rápido.
  const pos: number[] = []
  const nor: number[] = []
  const faixas: { ini: number; n: number; centro: THREE.Vector3; raio: number }[] = []
  const porMalha: Vertice[] = []
  const p = new THREE.Vector3()
  const n = new THREE.Vector3()
  const mNormal = new THREE.Matrix3()
  for (const alvo of alvos) {
    const ini = pos.length / 3
    const chaves = new Map<string, number>()
    const caixa = new THREE.Box3()
    alvo.traverse((o) => {
      const malha = o as THREE.Mesh
      if (!malha.isMesh || !malha.visible || Array.isArray(malha.material) || malha.material.transparent) return
      const g = malha.geometry
      const gp = g.getAttribute('position')
      const gn = g.getAttribute('normal')
      if (!gp || !gn) return
      mNormal.getNormalMatrix(malha.matrixWorld)
      const indices: number[] = new Array(gp.count)
      for (let i = 0; i < gp.count; i++) {
        p.fromBufferAttribute(gp, i).applyMatrix4(malha.matrixWorld)
        n.fromBufferAttribute(gn, i).applyMatrix3(mNormal).normalize()
        const ch = `${Math.round(p.x * 500)},${Math.round(p.y * 500)},${Math.round(p.z * 500)},${Math.round(n.x * 8)},${Math.round(n.y * 8)},${Math.round(n.z * 8)}`
        let k = chaves.get(ch)
        if (k === undefined) {
          k = pos.length / 3
          chaves.set(ch, k)
          pos.push(p.x, p.y, p.z)
          nor.push(n.x, n.y, n.z)
          caixa.expandByPoint(p)
        }
        indices[i] = k
      }
      porMalha.push({ malha, indices })
    })
    const qtd = pos.length / 3 - ini
    if (!qtd) continue
    const esfera = caixa.getBoundingSphere(new THREE.Sphere())
    faixas.push({ ini, n: qtd, centro: esfera.center, raio: esfera.radius })
  }
  const total = pos.length / 3
  if (!total) return
  const S = Math.ceil(Math.sqrt(total))
  const acumulado = new THREE.WebGLRenderTarget(S, S, { type: THREE.HalfFloatType, depthBuffer: false })
  const prof = new THREE.WebGLRenderTarget(LADO_PROF, LADO_PROF, {
    depthTexture: new THREE.DepthTexture(LADO_PROF, LADO_PROF, THREE.UnsignedIntType),
  })

  // Pontos: um por vértice, cada um no seu pixel do alvo acumulado.
  const geoPontos = new THREE.BufferGeometry()
  geoPontos.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geoPontos.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geoPontos.setAttribute('indice', new THREE.Float32BufferAttribute(Float32Array.from({ length: total }, (_, i) => i), 1))
  const matPontos = new THREE.ShaderMaterial({
    uniforms: {
      prof: { value: prof.depthTexture },
      vistaProj: { value: new THREE.Matrix4() },
      dir: { value: new THREE.Vector3() },
      camPos: { value: new THREE.Vector3() },
      perto: { value: 0 },
      longe: { value: 1 },
      lado: { value: S },
      vies: { value: 0.01 },
      alcance: { value: ALCANCE },
    },
    vertexShader: /* glsl */ `
      attribute float indice;
      uniform sampler2D prof;
      uniform mat4 vistaProj;
      uniform vec3 dir;
      uniform vec3 camPos;
      uniform float perto, longe, lado, vies, alcance;
      varying vec2 vRes;
      void main() {
        float w = max(dot(normal, dir), 0.0);
        // Um pouco para fora da superfície (contra a "acne" da própria face).
        vec3 p = position + normal * vies;
        vec4 c = vistaProj * vec4(p, 1.0);
        vec2 uv = c.xy / c.w * 0.5 + 0.5;
        float dVert = dot(camPos - p, dir);
        float ocl = 0.0;
        if (w > 0.0 && uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
          float z = texture2D(prof, uv).x;
          float dMapa = perto + z * (longe - perto);
          float delta = dVert - dMapa;
          ocl = step(vies, delta) * (1.0 - smoothstep(alcance * 0.55, alcance, delta));
        }
        vRes = vec2(w * (1.0 - ocl), w);
        float x = mod(indice, lado);
        float y = floor(indice / lado);
        gl_Position = vec4((x + 0.5) / lado * 2.0 - 1.0, (y + 0.5) / lado * 2.0 - 1.0, 0.0, 1.0);
        gl_PointSize = 1.0;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vRes;
      void main() { gl_FragColor = vec4(vRes, 0.0, 1.0); }
    `,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    depthTest: false,
    depthWrite: false,
  })
  const pontos = new THREE.Points(geoPontos, matPontos)
  pontos.frustumCulled = false
  const cenaPontos = new THREE.Scene()
  cenaPontos.add(pontos)
  const camNula = new THREE.Camera()

  // Profundidade: só a forma (material simples, duas faces) para ser rápido.
  const soForma = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false })
  cena.overrideMaterial = soForma
  const cam = new THREE.OrthographicCamera()
  const corAntes = r.getClearColor(new THREE.Color())
  const alfaAntes = r.getClearAlpha()
  r.setRenderTarget(acumulado)
  r.setClearColor(0x000000, 0)
  r.clear()
  const ds = direcoes(DIRECOES)
  for (const f of faixas) {
    const meio = f.raio + 0.04
    const recuo = f.raio + ALCANCE
    cam.left = cam.bottom = -meio
    cam.right = cam.top = meio
    cam.near = 0
    cam.far = recuo + f.raio + 0.05
    cam.updateProjectionMatrix()
    // Tamanho do pixel do mapa: o viés acompanha (mapas maiores pedem viés maior).
    matPontos.uniforms.vies.value = Math.max(0.006, ((2 * meio) / LADO_PROF) * 2)
    geoPontos.setDrawRange(f.ini, f.n)
    for (const d of ds) {
      cam.position.copy(f.centro).addScaledVector(d, recuo)
      cam.up.set(0, 1, 0)
      if (Math.abs(d.y) > 0.95) cam.up.set(0, 0, 1)
      cam.lookAt(f.centro)
      cam.updateMatrixWorld()
      r.setRenderTarget(prof)
      r.clear()
      r.render(cena, cam)
      const u = matPontos.uniforms
      u.vistaProj.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
      u.dir.value.copy(d)
      u.camPos.value.copy(cam.position)
      u.perto.value = cam.near
      u.longe.value = cam.far
      r.setRenderTarget(acumulado)
      r.render(cenaPontos, camNula)
    }
  }
  cena.overrideMaterial = null
  // Soma ÷ peso numa passada final, gravada em 8 bits (ler meio-float não é garantido em todo aparelho).
  const final = new THREE.WebGLRenderTarget(S, S, { depthBuffer: false })
  const divide = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { soma: { value: acumulado.texture } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D soma;
        varying vec2 vUv;
        void main() {
          vec2 s = texture2D(soma, vUv).xy;
          gl_FragColor = vec4(s.y > 1e-4 ? clamp(s.x / s.y, 0.0, 1.0) : 1.0, 0.0, 0.0, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    }),
  )
  divide.frustumCulled = false
  const cenaDivide = new THREE.Scene()
  cenaDivide.add(divide)
  r.setRenderTarget(final)
  r.render(cenaDivide, camNula)
  const lido = new Uint8Array(S * S * 4)
  r.readRenderTargetPixels(final, 0, 0, S, S, lido)
  r.setRenderTarget(null)
  r.setClearColor(corAntes, alfaAntes)
  final.dispose()
  divide.geometry.dispose()
  ;(divide.material as THREE.Material).dispose()

  const ao = new Float32Array(total)
  for (let i = 0; i < total; i++) {
    const a = lido[i * 4] / 255
    // Curva leve: o meio-termo fica mais claro, só o que está bem fechado escurece de vez.
    ao[i] = 1 - FORCA_AO * (1 - Math.pow(a, 1.25))
  }
  for (const { malha, indices } of porMalha) {
    const cores = new Float32Array(indices.length * 3)
    for (let i = 0; i < indices.length; i++) cores[i * 3] = cores[i * 3 + 1] = cores[i * 3 + 2] = ao[indices[i]]
    malha.geometry.setAttribute('color', new THREE.BufferAttribute(cores, 3))
    malha.material = comCorDeVertice(malha.material as THREE.Material)
  }
  acumulado.dispose()
  prof.depthTexture?.dispose()
  prof.dispose()
  geoPontos.dispose()
  matPontos.dispose()
  soForma.dispose()
}

// --- 2. Sombra de contato no chão --------------------------------------------------------------------

/** Desfoque de caixa separável (3 passadas ≈ gaussiano), em `a` (lado × lado). */
function desfocar(a: Float32Array, lado: number, raio: number): Float32Array {
  if (raio < 1) return a
  let src: Float32Array = a
  let dst: Float32Array = new Float32Array(a.length)
  for (let passada = 0; passada < 3; passada++) {
    for (const horizontal of [true, false]) {
      for (let j = 0; j < lado; j++) {
        let soma = 0
        const at = (k: number) => {
          const kk = Math.min(lado - 1, Math.max(0, k))
          return horizontal ? src[j * lado + kk] : src[kk * lado + j]
        }
        for (let k = -raio; k <= raio; k++) soma += at(k)
        for (let i = 0; i < lado; i++) {
          if (horizontal) dst[j * lado + i] = soma / (2 * raio + 1)
          else dst[i * lado + j] = soma / (2 * raio + 1)
          soma += at(i + raio + 1) - at(i - raio)
        }
      }
      ;[src, dst] = [dst, src]
    }
  }
  return src
}

function sombrasDeContato(r: THREE.WebGLRenderer, alvos: THREE.Object3D[]) {
  const alvo = new THREE.WebGLRenderTarget(CELULA, CELULA)
  const altura = new THREE.ShaderMaterial({
    uniforms: { base: { value: 0 } },
    vertexShader: /* glsl */ `
      varying float vY;
      void main() {
        vec4 m = modelMatrix * vec4(position, 1.0);
        vY = m.y;
        gl_Position = projectionMatrix * viewMatrix * m;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float base;
      varying float vY;
      void main() {
        float h = vY - base;
        float contato = 1.0 - clamp(h / ${ALTURA_CONTATO.toFixed(3)}, 0.0, 1.0);
        float ambiente = 1.0 - clamp(h / ${ALTURA_AMBIENTE.toFixed(3)}, 0.0, 1.0);
        gl_FragColor = vec4(contato, ambiente, 0.0, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  })
  const cam = new THREE.OrthographicCamera()
  const feitas: { alvo: THREE.Object3D; alfa: Float32Array; caixa: THREE.Box3; vp: THREE.Matrix4; alturaSombra: number }[] = []
  const px = new Uint8Array(CELULA * CELULA * 4)
  const corAntes = r.getClearColor(new THREE.Color())
  const alfaAntes = r.getClearAlpha()
  r.setClearColor(0x000000, 0)
  for (const o of alvos) {
    const caixa = new THREE.Box3().setFromObject(o)
    if (caixa.isEmpty() || caixa.max.y - caixa.min.y < 0.05) continue
    const base = caixa.min.y
    // Só o que encosta no chão (nada de sombra flutuando sob o livro da mesa ou o quadro na parede).
    if (base > NO_CHAO) continue
    let alturaSombra = 0.018
    o.traverse((x) => {
      if (typeof x.userData.alturaSombra === 'number') alturaSombra = Math.min(alturaSombra, x.userData.alturaSombra)
    })
    const cx = (caixa.min.x + caixa.max.x) / 2
    const cz = (caixa.min.z + caixa.max.z) / 2
    const meio = Math.max(caixa.max.x - caixa.min.x, caixa.max.z - caixa.min.z) / 2 + FOLGA
    cam.left = cam.bottom = -meio
    cam.right = cam.top = meio
    cam.near = 0
    cam.far = ALTURA_AMBIENTE + 0.01
    cam.position.set(cx, base - 0.005, cz)
    cam.up.set(0, 0, 1)
    cam.lookAt(cx, base + 1, cz)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    altura.uniforms.base.value = base
    const guardados: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
    o.traverse((x) => {
      const m = x as THREE.Mesh
      if (m.isMesh) {
        guardados.push([m, m.material])
        m.material = altura
      }
    })
    r.setRenderTarget(alvo)
    r.clear()
    r.render(o, cam)
    r.readRenderTargetPixels(alvo, 0, 0, CELULA, CELULA, px)
    for (const [m, mat] of guardados) m.material = mat
    const contato = new Float32Array(CELULA * CELULA)
    const ambiente = new Float32Array(CELULA * CELULA)
    for (let i = 0; i < contato.length; i++) {
      contato[i] = px[i * 4] / 255
      ambiente[i] = px[i * 4 + 1] / 255
    }
    // Raios do desfoque em pixels, proporcionais ao tamanho real.
    const pxPorM = CELULA / (2 * meio)
    const firme = desfocar(contato, CELULA, Math.max(1, Math.round(0.03 * pxPorM)))
    const larga = desfocar(ambiente, CELULA, Math.max(2, Math.round(0.12 * pxPorM)))
    const alfa = new Float32Array(contato.length)
    for (let i = 0; i < alfa.length; i++) alfa[i] = Math.min(1, firme[i] * 1.0 + larga[i] * 0.95) * FORCA_SOMBRA
    // Borda da célula zerada (sem "vazar" para a vizinha no atlas).
    for (let i = 0; i < CELULA; i++)
      for (const k of [i, (CELULA - 1) * CELULA + i, i * CELULA, i * CELULA + CELULA - 1]) alfa[k] = 0
    feitas.push({ alvo: o, alfa, caixa: new THREE.Box3(new THREE.Vector3(cx - meio, base, cz - meio), new THREE.Vector3(cx + meio, base, cz + meio)), vp: new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse) , alturaSombra })
  }
  r.setRenderTarget(null)
  r.setClearColor(corAntes, alfaAntes)
  alvo.dispose()
  altura.dispose()
  if (!feitas.length) return

  // Atlas: uma célula por móvel.
  const cols = Math.ceil(Math.sqrt(feitas.length))
  const linhas = Math.ceil(feitas.length / cols)
  const larg = cols * CELULA
  const alt = linhas * CELULA
  // Sem inverter nada: a linha j lida da GPU (de baixo para cima) é a linha j da célula (v cresce para cima).
  const dados = new Uint8Array(larg * alt * 4)
  feitas.forEach((f, k) => {
    const c0 = (k % cols) * CELULA
    const l0 = Math.floor(k / cols) * CELULA
    for (let j = 0; j < CELULA; j++)
      for (let i = 0; i < CELULA; i++) dados[((l0 + j) * larg + c0 + i) * 4 + 3] = Math.round(f.alfa[j * CELULA + i] * 255)
  })
  const tex = new THREE.DataTexture(dados, larg, alt, THREE.RGBAFormat)
  tex.flipY = false
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  const mat = new THREE.MeshBasicMaterial({
    color: '#000000',
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  mat.name = 'sombra-contato'

  const v = new THREE.Vector3()
  feitas.forEach((f, k) => {
    const col = k % cols
    const lin = Math.floor(k / cols)
    const { min, max } = f.caixa
    // Acima do tapete (≈ 1,4 cm) e rente ao piso; mais baixa se a peça pedir (`userData.alturaSombra`):
    // numa base de chapa fina no chão (a mesa de cabeceira Arco) a sombra ficava por cima da chapa.
    const y = min.y + f.alturaSombra
    const cantos = [
      [min.x, max.z],
      [max.x, max.z],
      [max.x, min.z],
      [min.x, min.z],
    ]
    const posicoes: number[] = []
    const uvs: number[] = []
    for (const [x, z] of cantos) {
      posicoes.push(x, y, z)
      // Onde o canto cai na imagem tirada de baixo (0..1), levado para a célula dele no atlas.
      v.set(x, min.y, z).applyMatrix4(f.vp)
      const u = (v.x * 0.5 + 0.5) * CELULA
      const w = (v.y * 0.5 + 0.5) * CELULA
      uvs.push((col * CELULA + u) / larg, (lin * CELULA + w) / alt)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posicoes, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geo.setIndex([0, 1, 2, 0, 2, 3])
    // A sombra vai junto com o móvel (some quando ele some): em coordenadas dele.
    f.alvo.updateMatrixWorld(true)
    geo.applyMatrix4(new THREE.Matrix4().copy(f.alvo.matrixWorld).invert())
    geo.computeVertexNormals()
    const sombra = new THREE.Mesh(geo, mat)
    sombra.name = 'sombra-contato'
    sombra.renderOrder = 1
    sombra.castShadow = false
    sombra.receiveShadow = false
    f.alvo.add(sombra)
  })
}
