/*
 * RA do prédio (WebXR "immersive-ar" com hit-test, Android/Chrome): a pessoa mira onde quer o Bellver e
 * ele já aparece ali, no tamanho que cabe naquele lugar.
 *
 * - Mira: o centro da tela acha a superfície (mesa, chão, banco...). Mirando o chão além do que o celular
 *   já mapeou (lá longe, onde o hit-test não alcança), vale o plano do chão estendido: dá para pôr o
 *   prédio a dezenas de metros.
 * - Tamanho automático ("ajustar ao lugar"): numa mesa, o terreno cabe na mesa; no chão, o prédio ocupa
 *   uma boa parte da vista naquela distância (quanto mais longe, maior), até o tamanho real.
 * - "Tamanho real": 1:1 (≈ 90 m). Mirar longe no chão e colocar.
 * - Depois de colocado: um dedo arrasta pelo plano (inclusive para longe), dois dedos aumentam/diminuem e
 *   giram. Sombra no chão de verdade, reflexo do céu na fachada.
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { ALTURA_BASE, alturaTotal, criarPredio, ladoTerreno } from './bellver3d'
import { cenaLeveRA } from './raLeve'

type XRSystemLike = {
  isSessionSupported: (modo: string) => Promise<boolean>
  requestSession: (modo: string, opcoes: unknown) => Promise<XRSession>
}
const xr = () => (navigator as unknown as { xr?: XRSystemLike }).xr

/** Planos detectados (WebXR plane-detection), quando o navegador oferece. */
type PlanoXR = { planeSpace: XRSpace; polygon: DOMPointReadOnly[]; orientation?: string }

export type AjustePredio = 'auto' | 'inteiro' | 'real' | 'manual'

export type EstadoPredio = {
  fase: 'abrindo' | 'mirando' | 'colocado' | 'fim'
  /** Achou onde pôr (superfície ou o chão estendido). */
  alvo: boolean
  /** Fator de escala (1 = tamanho real). */
  escala: number
  ajuste: AjustePredio
  /** Distância até o prédio (m). */
  distancia: number
  /** O prédio está numa superfície acima do chão (mesa, bancada)? */
  elevado: boolean
}

const ESCALA_MIN = 1 / 3000
/** Parte da altura da tela que o prédio ocupa no tamanho automático. */
const OCUPACAO = 0.55
/** Até onde se mira no chão estendido (m). */
const ALCANCE = 400
/** Abaixo desta escala é maquete: aparece a base de madeira com a plaqueta. */
const ESCALA_MAQUETE = 1 / 25
/** Mesa típica (m), quando o navegador não diz o tamanho da superfície. */
const MESA = 0.9
/**
 * Tamanho real: o centro da torre fica a pelo menos esta distância (m), no chão, na direção para onde a
 * pessoa olha. Daqui, os ≈ 90 m do prédio cabem inteiros na tela (olhando um pouco para cima).
 */
export const DISTANCIA_REAL = 130
/** "Ver inteiro": o prédio todo no chão, perto, numa escala em que dá para andar em volta (≈ 4,6 m). */
export const ESCALA_INTEIRO = 1 / 20

export class RaPredio {
  private renderer: THREE.WebGLRenderer | null = null
  private cena = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(60, 1, 0.02, 3000)
  /** No ponto escolhido, girado; a escala do prédio vai aqui. */
  private ancora = new THREE.Group()
  private ultimaAncora = new THREE.Matrix4()
  private sol = new THREE.DirectionalLight('#fff4e2', 2.6)
  private mira: THREE.Mesh
  private sessao: XRSession | null = null
  private espaco: XRReferenceSpace | null = null
  private fonteHit: XRHitTestSource | null = null
  private aoEstado: (e: EstadoPredio) => void
  private fase: EstadoPredio['fase'] = 'abrindo'
  private ajuste: AjustePredio = 'auto'
  private escala = 0.01
  private escalaAlvo = 0.01
  /** Altura do chão de verdade (no espaço da sessão), quando conhecida. */
  private chaoY: number | null = null
  private alvo = new THREE.Vector3()
  private temAlvo = false
  private elevado = false
  /** Tamanho que cabe na superfície mirada (fator de escala), quando se sabe. */
  private cabe = Infinity
  private ultimoEstado = ''
  private ultimo = 0
  private toques = new Map<number, { x: number; y: number }>()
  private gesto: { escala: number; giro: number; dist: number; ang: number; desvio: THREE.Vector3 } | null = null
  private camadaToque: HTMLElement | null = null
  private base: THREE.Object3D | null = null
  private predio: THREE.Object3D | null = null
  private limpar: (() => void)[] = []

  constructor(aoEstado: (e: EstadoPredio) => void) {
    this.aoEstado = aoEstado
    this.cena.add(new THREE.HemisphereLight('#eaf2ff', '#8a7a68', 0.9))
    // Com a base de maquete (aparece só em escala pequena: no tamanho real, o prédio fica no chão).
    const bruto = criarPredio(1, true)
    // Versão leve: a base de maquete e o prédio (que aparecem/somem e sobem com a escala) fundidos cada um
    // por material, e o resto (terreno, rua, árvores) também. Os vidros e a água não projetam sombra.
    for (const nome of ['base-maquete', 'Bellver']) {
      const g = bruto.getObjectByName(nome)
      if (!g?.parent) continue
      const leve = cenaLeveRA(g, [], true)
      g.parent.add(leve)
      g.removeFromParent()
    }
    const modelo = cenaLeveRA(bruto, ['base-maquete', 'Bellver'], true)
    this.base = modelo.getObjectByName('base-maquete') ?? null
    this.predio = modelo.getObjectByName('Bellver') ?? null
    // Sombra no chão de verdade (só a sombra aparece, o plano é invisível).
    const lado = ladoTerreno() * 1.8
    const sombra = new THREE.Mesh(new THREE.PlaneGeometry(lado, lado).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.32 }))
    sombra.position.y = 0.01
    sombra.receiveShadow = true
    // O sol vem de trás e da esquerda de quem olha a fachada: sombra para a frente-direita, como no fim da tarde.
    this.sol.position.set(-60, 110, -40)
    this.sol.castShadow = true
    this.sol.shadow.mapSize.set(1024, 1024)
    this.sol.shadow.bias = -0.0004
    this.ancora.add(modelo, sombra, this.sol, this.sol.target)
    this.ancora.visible = false
    this.cena.add(this.ancora)
    this.mira = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#c49a6c', transparent: true, opacity: 0.9, depthTest: false }),
    )
    this.mira.renderOrder = 10
    this.mira.visible = false
    this.cena.add(this.mira)
    this.aplicarEscala(this.escala)
  }

  /** Abre a sessão. Chamar direto do toque (o navegador exige o gesto): nada de await antes do pedido. */
  async iniciar(overlay: HTMLElement, camadaToque: HTMLElement) {
    const x = xr()
    if (!x) throw new Error('sem webxr')
    const pedido = x.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'],
      optionalFeatures: ['dom-overlay', 'local-floor', 'plane-detection'],
      domOverlay: { root: overlay },
    })
    this.fase = 'abrindo'
    this.emitir(true)
    const sessao = await pedido
    this.sessao = sessao

    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    r.setPixelRatio(Math.min(devicePixelRatio, 2))
    r.outputColorSpace = THREE.SRGBColorSpace
    r.toneMapping = THREE.NeutralToneMapping
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    // A luz e o chão de sombra andam junto com o prédio (filhos da âncora): a sombra só muda com a escala.
    r.shadowMap.autoUpdate = false
    r.shadowMap.needsUpdate = true
    r.xr.enabled = true
    // Resolução interna da RA: 0,75 da tela.
    r.xr.setFramebufferScaleFactor(0.75)
    r.domElement.style.display = 'none'
    document.body.appendChild(r.domElement)
    this.renderer = r
    // Reflexos: o céu da paisagem na fachada de vidro (enquanto carrega, a luz de uma sala neutra).
    const pmrem = new THREE.PMREMGenerator(r)
    this.cena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.cena.environmentIntensity = 0.8
    new THREE.TextureLoader()
      .loadAsync(`${import.meta.env.BASE_URL}ambiente/paisagem.jpg`)
      .then((t) => {
        if (!this.renderer) return t.dispose()
        t.mapping = THREE.EquirectangularReflectionMapping
        t.colorSpace = THREE.SRGBColorSpace
        const g = new THREE.PMREMGenerator(this.renderer)
        this.cena.environment?.dispose()
        this.cena.environment = g.fromEquirectangular(t).texture
        g.dispose()
        t.dispose()
      })
      .catch(() => undefined)
      .finally(() => pmrem.dispose())

    try {
      this.espaco = await sessao.requestReferenceSpace('local-floor')
      r.xr.setReferenceSpaceType('local-floor')
      // No "local-floor", o chão (estimado pelo aparelho) é y = 0.
      this.chaoY = 0
    } catch {
      this.espaco = await sessao.requestReferenceSpace('local')
      r.xr.setReferenceSpaceType('local')
    }
    const viewer = await sessao.requestReferenceSpace('viewer')
    this.fonteHit = (await sessao.requestHitTestSource?.({ space: viewer })) ?? null
    await r.xr.setSession(sessao)
    sessao.addEventListener('end', () => this.encerrar())
    overlay.addEventListener('beforexrselect', (e) => e.preventDefault())
    this.ligarToques(camadaToque)
    this.fase = 'mirando'
    this.ultimo = performance.now()
    r.setAnimationLoop((_t, quadro) => this.quadro(quadro))
  }

  /** Fixa o prédio onde está mirando. */
  colocar() {
    if (this.fase !== 'mirando' || !this.temAlvo) return
    this.fase = 'colocado'
    this.mira.visible = false
    navigator.vibrate?.(20)
    this.emitir(true)
  }

  /** Solta o prédio para mirar outro lugar. */
  mover() {
    if (this.fase !== 'colocado') return
    this.fase = 'mirando'
    if (this.ajuste === 'manual') this.ajuste = 'auto'
    this.emitir(true)
  }

  /** Tamanho real (1:1, lá longe), o prédio inteiro no chão (1:20) ou o ajuste automático. */
  usarAjuste(a: 'auto' | 'inteiro' | 'real') {
    const era = this.ajuste
    this.ajuste = a
    if (a === 'real') this.escalaAlvo = 1
    if (a === 'inteiro') this.escalaAlvo = ESCALA_INTEIRO
    // Trocar para o tamanho real (ou sair dele) com o prédio colocado: volta a mirar (ele vai para longe).
    if (this.fase === 'colocado' && (a === 'real') !== (era === 'real')) this.fase = 'mirando'
    this.emitir(true)
  }

  sair() {
    this.sessao?.end().catch(() => this.encerrar())
  }

  // --- Quadro a quadro ------------------------------------------------------------------------

  private quadro(quadro?: XRFrame) {
    const r = this.renderer
    if (!r || !quadro || !this.espaco) return
    const agora = performance.now()
    const dt = Math.min(0.1, (agora - this.ultimo) / 1000)
    this.ultimo = agora
    const cam = r.xr.getCamera()
    const pose = quadro.getViewerPose(this.espaco)
    if (pose) {
      cam.updateMatrixWorld()
      if (this.fase === 'mirando') this.mirar(quadro, cam)
    }
    // Tamanho automático só enquanto mira ou arrasta para outro lugar: colocado, a pessoa pode chegar perto
    // ou se afastar e o prédio fica do mesmo tamanho (como um objeto de verdade).
    const arrastando = this.fase === 'colocado' && this.gesto != null && this.toques.size === 1
    if (this.ajuste === 'auto' && (this.fase === 'mirando' || arrastando)) this.escalaAlvo = this.escalaAutomatica(cam, arrastando)
    // A escala segue o alvo em escala logarítmica (sem pulos ao mirar perto/longe).
    const k = 1 - Math.exp(-dt * (this.fase === 'mirando' ? 7 : 10))
    const nova = Math.exp(THREE.MathUtils.lerp(Math.log(this.escala), Math.log(this.escalaAlvo), k))
    if (Math.abs(nova - this.escala) / this.escala > 1e-4) this.aplicarEscala(nova)
    this.emitir()
    // Sombra: refeita só quando o prédio anda, gira ou muda de tamanho (parado, fica a do último cálculo).
    this.ancora.updateMatrixWorld()
    if (!this.ultimaAncora.equals(this.ancora.matrixWorld)) {
      this.ultimaAncora.copy(this.ancora.matrixWorld)
      r.shadowMap.needsUpdate = true
    }
    r.render(this.cena, this.camera)
  }

  /** Acha o ponto mirado (centro da tela) e leva o prédio até ele, de frente para a pessoa. */
  private mirar(quadro: XRFrame, cam: THREE.Camera) {
    const origem = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld)
    const dir = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld)
    let achou = false
    this.cabe = Infinity
    const hits = this.fonteHit ? quadro.getHitTestResults(this.fonteHit) : []
    for (const h of hits) {
      const p = h.getPose(this.espaco!)
      if (!p) continue
      const mtx = new THREE.Matrix4().fromArray(p.transform.matrix)
      const normal = new THREE.Vector3(0, 1, 0).transformDirection(mtx)
      if (normal.y < 0.85) continue // parede: não serve
      this.alvo.setFromMatrixPosition(mtx)
      achou = true
      // Sem "local-floor": o chão é a superfície horizontal mais baixa vista, bem abaixo do celular.
      if (this.alvo.y < origem.y - 0.9 && (this.chaoY == null || this.alvo.y < this.chaoY)) this.chaoY = this.alvo.y
      this.cabe = this.tamanhoDaSuperficie(quadro)
      break
    }
    // Longe demais para o hit-test: o plano do chão estendido.
    if (!achou && this.chaoY != null && dir.y < -0.01) {
      const t = (this.chaoY - origem.y) / dir.y
      if (t > 0 && t < ALCANCE) {
        this.alvo.copy(origem).addScaledVector(dir, t)
        achou = true
      }
    }
    // Tamanho real: sempre no chão e longe (no mínimo DISTANCIA_REAL), na direção do olhar; dá para
    // mirar ainda mais longe. Não precisa achar o chão lá: vale o chão aqui (ou 1,5 m abaixo do celular).
    if (this.ajuste === 'real') {
      const chao = this.chaoY ?? origem.y - 1.5
      const frente = new THREE.Vector3(dir.x, 0, dir.z)
      if (frente.lengthSq() < 1e-4) frente.set(0, 0, -1)
      frente.normalize()
      const mirada = achou ? Math.hypot(this.alvo.x - origem.x, this.alvo.z - origem.z) : 0
      const d = Math.min(ALCANCE, Math.max(DISTANCIA_REAL, mirada))
      this.alvo.set(origem.x + frente.x * d, chao, origem.z + frente.z * d)
      achou = true
    }
    this.temAlvo = achou
    this.elevado = achou && this.chaoY != null && this.alvo.y > this.chaoY + 0.3
    if (!achou) {
      this.mira.visible = false
      return
    }
    this.ancora.visible = true
    this.ancora.position.copy(this.alvo)
    // Frente (rua, +z) virada para a pessoa.
    this.ancora.rotation.set(0, Math.atan2(origem.x - this.alvo.x, origem.z - this.alvo.z), 0)
    const dist = origem.distanceTo(this.alvo)
    this.mira.visible = true
    this.mira.position.copy(this.alvo).setY(this.alvo.y + 0.003)
    this.mira.scale.setScalar(Math.max(0.03, dist * 0.035))
  }

  /**
   * Quanto cabe na superfície mirada (fator de escala para o terreno caber nela). Com detecção de planos:
   * o maior círculo em volta do ponto dentro do contorno do plano. Sem ela, numa superfície acima do chão,
   * uma mesa típica. No chão: sem limite (vale a vista).
   */
  private tamanhoDaSuperficie(quadro: XRFrame) {
    const elevado = this.chaoY != null && this.alvo.y > this.chaoY + 0.3
    if (!elevado) return Infinity
    const planos = (quadro as unknown as { detectedPlanes?: Set<PlanoXR> }).detectedPlanes
    if (planos)
      for (const plano of planos) {
        if (plano.orientation && plano.orientation !== 'horizontal') continue
        const p = quadro.getPose(plano.planeSpace, this.espaco!)
        if (!p) continue
        const local = this.alvo.clone().applyMatrix4(new THREE.Matrix4().fromArray(p.transform.matrix).invert())
        if (Math.abs(local.y) > 0.05 || !dentro(plano.polygon, local.x, local.z)) continue
        const raio = distanciaBorda(plano.polygon, local.x, local.z)
        return Math.max(ESCALA_MIN, (2 * raio * 0.92) / ladoTerreno())
      }
    return MESA / ladoTerreno()
  }

  /** O tamanho em que o prédio ocupa uma boa parte da vista naquela distância, limitado pela superfície. */
  private escalaAutomatica(cam: THREE.Camera, arrastando = false) {
    const pos = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld)
    const dist = Math.max(0.2, pos.distanceTo(this.ancora.position))
    const xrCam = cam as THREE.ArrayCamera
    const vista = (xrCam.cameras?.[0] ?? cam) as THREE.PerspectiveCamera
    // Campo de visão vertical pela projeção (a câmera do XR não guarda o fov).
    const fov = 2 * Math.atan(1 / (vista.projectionMatrix.elements[5] || 1.4))
    const pelaVista = (OCUPACAO * 2 * dist * Math.tan(fov / 2)) / alturaTotal()
    // Arrastando numa mesa, continua valendo o tamanho da mesa (o arraste corre no plano dela).
    const limite = this.fase === 'mirando' || (arrastando && this.elevado) ? this.cabe : Infinity
    return THREE.MathUtils.clamp(Math.min(pelaVista, limite), ESCALA_MIN, 1)
  }

  private aplicarEscala(k: number) {
    this.escala = k
    this.ancora.scale.setScalar(k)
    const maquete = k < ESCALA_MAQUETE
    if (this.base && this.predio && this.base.visible !== maquete) {
      this.base.visible = maquete
      this.predio.position.y = maquete ? ALTURA_BASE : 0
    }
    // A câmera da sombra está em metros do mundo: acompanha o tamanho do prédio.
    const s = this.sol.shadow.camera
    const raio = ladoTerreno() * 0.9 * k
    s.left = s.bottom = -raio
    s.right = s.top = raio
    s.near = 1 * k
    s.far = 400 * k
    s.updateProjectionMatrix()
    this.sol.shadow.normalBias = 0.25 * k
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true
  }

  private emitir(forcar = false) {
    const cam = this.renderer?.xr.getCamera()
    const dist = cam ? new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld).distanceTo(this.ancora.position) : 0
    const e: EstadoPredio = {
      fase: this.fase,
      alvo: this.temAlvo || this.fase === 'colocado',
      escala: this.escala,
      ajuste: this.ajuste,
      distancia: dist,
      elevado: this.elevado,
    }
    // Só avisa a interface quando muda o que ela mostra (não a cada quadro).
    const chave = `${e.fase}|${e.alvo}|${e.ajuste}|${e.elevado}|${Math.round(Math.log(e.escala) * 20)}|${Math.round(dist * 2)}`
    if (!forcar && chave === this.ultimoEstado) return
    this.ultimoEstado = chave
    this.aoEstado(e)
  }

  // --- Toques: arrastar, pinçar e girar ------------------------------------------------------------

  private ligarToques(el: HTMLElement) {
    this.camadaToque = el
    const baixar = (e: PointerEvent) => {
      if (this.fase !== 'colocado') return
      el.setPointerCapture(e.pointerId)
      this.toques.set(e.pointerId, { x: e.clientX, y: e.clientY })
      this.comecarGesto()
    }
    const mover = (e: PointerEvent) => {
      if (!this.toques.has(e.pointerId) || !this.gesto) return
      this.toques.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const pts = [...this.toques.values()]
      if (pts.length === 1) {
        // Arrastar: o ponto do chão sob o dedo leva o prédio junto (dá para empurrar para longe).
        const p = this.noPlano(pts[0].x, pts[0].y)
        if (p) this.ancora.position.copy(p.add(this.gesto.desvio))
      } else {
        const [a, b] = pts
        const dist = Math.hypot(a.x - b.x, a.y - b.y)
        const ang = Math.atan2(b.y - a.y, b.x - a.x)
        this.ajuste = 'manual'
        this.escalaAlvo = THREE.MathUtils.clamp(this.gesto.escala * (dist / this.gesto.dist), ESCALA_MIN, 1)
        this.ancora.rotation.y = this.gesto.giro - (ang - this.gesto.ang)
      }
    }
    const soltar = (e: PointerEvent) => {
      if (!this.toques.delete(e.pointerId)) return
      if (this.toques.size) this.comecarGesto()
      else this.gesto = null
    }
    el.addEventListener('pointerdown', baixar)
    el.addEventListener('pointermove', mover)
    el.addEventListener('pointerup', soltar)
    el.addEventListener('pointercancel', soltar)
    this.limpar.push(() => {
      el.removeEventListener('pointerdown', baixar)
      el.removeEventListener('pointermove', mover)
      el.removeEventListener('pointerup', soltar)
      el.removeEventListener('pointercancel', soltar)
    })
  }

  /** Recomeça o gesto com os dedos de agora (trocar de 1 para 2 dedos não dá pulo). */
  private comecarGesto() {
    const pts = [...this.toques.values()]
    const [a, b] = pts
    const p = a ? this.noPlano(a.x, a.y) : null
    this.gesto = {
      escala: this.escalaAlvo,
      giro: this.ancora.rotation.y,
      dist: b ? Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) : 1,
      ang: b ? Math.atan2(b.y - a.y, b.x - a.x) : 0,
      desvio: p ? this.ancora.position.clone().sub(p) : new THREE.Vector3(),
    }
  }

  /** O ponto do plano do prédio sob um ponto da tela (px). */
  private noPlano(px: number, py: number) {
    const r = this.renderer
    const el = this.camadaToque
    if (!r || !el) return null
    const cam = r.xr.getCamera()
    const vista = (cam.cameras?.[0] ?? cam) as THREE.Camera
    const ndc = new THREE.Vector3((px / el.clientWidth) * 2 - 1, -(py / el.clientHeight) * 2 + 1, 0.5)
    const longe = ndc.applyMatrix4(vista.projectionMatrix.clone().invert()).applyMatrix4(vista.matrixWorld)
    const origem = new THREE.Vector3().setFromMatrixPosition(vista.matrixWorld)
    const dir = longe.sub(origem).normalize()
    const y = this.ancora.position.y
    if (Math.abs(dir.y) < 1e-3) return null
    const t = (y - origem.y) / dir.y
    if (t <= 0) return null
    return origem.addScaledVector(dir, Math.min(t, ALCANCE))
  }

  private encerrar() {
    for (const f of this.limpar) f()
    this.limpar = []
    this.fonteHit?.cancel()
    this.fonteHit = null
    this.renderer?.setAnimationLoop(null)
    this.renderer?.dispose()
    this.renderer?.domElement.remove()
    this.renderer = null
    this.cena.environment?.dispose()
    this.cena.environment = null
    this.sessao = null
    this.fase = 'fim'
    this.emitir(true)
  }
}

export function dentro(poligono: DOMPointReadOnly[], x: number, z: number) {
  let d = false
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const a = poligono[i]
    const b = poligono[j]
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) d = !d
  }
  return d
}

/** Distância do ponto até a borda mais perto do polígono (x, z). */
function distanciaBorda(poligono: DOMPointReadOnly[], x: number, z: number) {
  let menor = Infinity
  for (let i = 0, j = poligono.length - 1; i < poligono.length; j = i++) {
    const a = poligono[j]
    const b = poligono[i]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1)
    menor = Math.min(menor, Math.hypot(a.x + dx * t - x, a.z + dz * t - z))
  }
  return menor
}
