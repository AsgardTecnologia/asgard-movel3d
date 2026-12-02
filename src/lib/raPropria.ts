/*
 * RA própria do Bellver (WebXR "immersive-ar"): a câmera abre DENTRO do site, com a nossa interface por
 * cima (dom-overlay), e a pessoa já começa EM PÉ DENTRO do apartamento, em tamanho real, no cômodo em que
 * estava — sem "procurar o chão" nem "colocar". Anda de verdade (rastreamento de posição do aparelho).
 *
 * - Como a RA do iPhone: o apartamento fica 100% FIXO no lugar e no chão. Ele nunca anda nem gira sozinho;
 *   quem anda é a pessoa (cada passo de verdade é um passo lá dentro). O chão do apartamento é o chão de
 *   verdade: "local-floor" e, assim que a câmera enxerga o piso (hit-test), a altura certa dele.
 * - A vista do cômodo fica para onde o celular aponta ao abrir.
 * - Paredes, forro com spots e a paisagem pelas janelas: a sensação é a de estar no decorado.
 *   "Ver o espaço real" tira o forro e a paisagem (aparece o lugar de verdade, para não esbarrar).
 * - Atravessou uma parede de verdade: borda vermelha e vibração (o apartamento não se mexe; é só voltar e
 *   passar pela porta). Móveis no chão somem enquanto a pessoa está sobre eles. Mostra o cômodo.
 * - "Recomeçar na entrada": a única coisa que reposiciona o apartamento (a pessoa volta para a porta).
 * - Realista e leve: luz assada nos móveis (assarLuz.ts), sombra do sol calculada uma vez, 2 spots.
 *
 * Disponível no Android (Chrome com ARCore). O Safari do iPhone não abre RA com posição em site: lá a
 * mesma experiência roda com giroscópio e contagem de passos (Passeio3D).
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { esconderPisados, pisaveis, type Cena3D, type Pisavel, type Ponto } from './bellverCena'
import { cenaLeveRA } from './raLeve'

type XRSystemLike = {
  isSessionSupported: (modo: string) => Promise<boolean>
  requestSession: (modo: string, opcoes: unknown) => Promise<XRSession>
}
const xr = () => (navigator as unknown as { xr?: XRSystemLike }).xr

export async function suportaRaPropria() {
  try {
    return !!(await xr()?.isSessionSupported('immersive-ar'))
  } catch {
    return false
  }
}

export type EstadoRa = { fase: 'abrindo' | 'dentro' | 'fim'; comodo?: string; travado?: boolean }
/** Posição da pessoa na planta (m) e para onde olha (graus, 0 = cima da planta), para o minimapa. */
export type PosicaoRa = { x: number; z: number; rumo: number }

/** Altura do celular na mão, quando o aparelho não informa onde é o chão. */
const ALTURA_CELULAR = 1.45

export class RaPropria {
  private renderer: THREE.WebGLRenderer | null = null
  private cena = new THREE.Scene()
  private raiz = new THREE.Group()
  private ceu: THREE.Mesh | null = null
  private sessao: XRSession | null = null
  private comChao = true
  private colocado = false
  private real = false
  private dados: Cena3D | null = null
  private ponto: Ponto | null = null
  private ultimoAviso = ''
  private aoEstado: (e: EstadoRa) => void
  private inicio: Ponto | null = null
  /** Piso de verdade visto pela câmera (hit-test): alturas medidas, para fixar o apartamento nele. */
  private fonteHit: XRHitTestSource | null = null
  private alturasChao: number[] = []
  private ultimoMapa = 0
  private pisados: Pisavel[] = []
  private spots: THREE.PointLight[] = []
  aoPosicao: ((p: PosicaoRa) => void) | null = null

  constructor(aoEstado: (e: EstadoRa) => void) {
    this.aoEstado = aoEstado
    this.cena.add(this.raiz)
    // Luz como a do passeio: ambiente fraco, o sol pelas janelas (com sombra) e spots quentes perto da
    // pessoa. A luz chapada de antes (hemisférica forte, sem sombra) deixava tudo com cara de recorte.
    this.cena.add(new THREE.HemisphereLight('#dfe9f2', '#8a7a68', 0.35))
  }

  /** Sol (com sombra, calculada uma vez: a cena é parada) e os spots, presos ao apartamento. */
  private luzes(dados: Cena3D) {
    const sol = new THREE.DirectionalLight('#fff1dc', dados.externo ? 2.6 : 2.4)
    const r = dados.raio
    sol.position.copy(dados.sol).multiplyScalar(r * 2).add(dados.centro)
    sol.target.position.copy(dados.centro)
    sol.castShadow = true
    sol.shadow.mapSize.setScalar(1024)
    sol.shadow.bias = -0.0004
    sol.shadow.normalBias = 0.03
    Object.assign(sol.shadow.camera, { left: -r, bottom: -r, right: r, top: r, near: 0.5, far: r * 4 })
    sol.shadow.camera.updateProjectionMatrix()
    this.raiz.add(sol, sol.target)
    this.spots = dados.externo ? [] : [0, 1].map(() => new THREE.PointLight('#ffe9d2', 2.4, 7, 1.6))
    for (const l of this.spots) this.raiz.add(l)
  }

  /** Os spots vão para os cômodos mais perto de quem anda. */
  private moverSpots(x: number, z: number) {
    const d = this.dados
    if (!d || !this.spots.length) return
    const perto = [...d.pontos].sort((a, b) => Math.hypot((a.cx ?? a.x) - x, (a.cz ?? a.z) - z) - Math.hypot((b.cx ?? b.x) - x, (b.cz ?? b.z) - z))
    this.spots.forEach((l, i) => {
      const q = perto[i]
      if (q) l.position.set(q.cx ?? q.x, 2.45, q.cz ?? q.z)
    })
  }

  /**
   * Abre a sessão. Tem que ser chamado direto do toque (o navegador exige um gesto do usuário):
   * nada de await antes do requestSession.
   */
  async iniciar(overlay: HTMLElement, dados: Cena3D, ponto: Ponto, paisagem: THREE.Texture | null) {
    const x = xr()
    if (!x) throw new Error('sem webxr')
    const pedido = x.requestSession('immersive-ar', {
      optionalFeatures: ['dom-overlay', 'local-floor', 'hit-test'],
      domOverlay: { root: overlay },
    })
    this.dados = dados
    this.ponto = ponto
    this.inicio = ponto
    this.alturasChao = []
    this.aoEstado({ fase: 'abrindo' })
    const sessao = await pedido
    this.sessao = sessao

    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    r.setPixelRatio(Math.min(devicePixelRatio, 2))
    r.outputColorSpace = THREE.SRGBColorSpace
    r.toneMapping = THREE.NeutralToneMapping
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    r.shadowMap.autoUpdate = false
    r.xr.enabled = true
    // Resolução interna da RA: 0,75 da tela (no celular quase não se nota e alivia muito a GPU).
    r.xr.setFramebufferScaleFactor(0.75)
    r.domElement.style.display = 'none'
    document.body.appendChild(r.domElement)
    this.renderer = r
    const pmrem = new THREE.PMREMGenerator(r)
    this.cena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.cena.environmentIntensity = 0.5
    pmrem.dispose()

    // Cópia do modelo (geometrias e materiais compartilhados), com forro e piso: é estar no decorado.
    const comForro = dados.grupo.clone()
    comForro.traverse((o) => {
      if (o.name.startsWith('teto-')) o.visible = true
    })
    // Versão leve: materiais iguais juntados e o que é fixo fundido por material (centenas de chamadas
    // de desenho viram dezenas); os móveis pisáveis continuam soltos para poderem sumir.
    const copia = cenaLeveRA(comForro, [], true)
    this.raiz.clear()
    this.raiz.add(copia)
    this.luzes(dados)
    this.pisados = pisaveis(copia)
    esconderPisados(this.pisados)
    this.raiz.visible = false
    // A paisagem pelas janelas (esfera em volta, presa à pessoa).
    if (paisagem) {
      // Esfera virada do avesso (escala -1 em x): vista de dentro, a imagem não fica espelhada.
      const mapa = paisagem.clone()
      mapa.mapping = THREE.UVMapping
      this.ceu = new THREE.Mesh(new THREE.SphereGeometry(80, 48, 24).scale(-1, 1, 1), new THREE.MeshBasicMaterial({ map: mapa, depthWrite: false }))
      this.ceu.renderOrder = -1
      this.cena.add(this.ceu)
    }
    this.colocado = false
    this.real = false

    try {
      await sessao.requestReferenceSpace('local-floor')
      r.xr.setReferenceSpaceType('local-floor')
      this.comChao = true
    } catch {
      r.xr.setReferenceSpaceType('local')
      this.comChao = false
    }
    await r.xr.setSession(sessao)
    try {
      const viewer = await sessao.requestReferenceSpace('viewer')
      this.fonteHit = (await sessao.requestHitTestSource?.({ space: viewer })) ?? null
    } catch {
      this.fonteHit = null
    }
    sessao.addEventListener('end', () => this.limpar())
    overlay.addEventListener('beforexrselect', (e) => e.preventDefault())
    r.setAnimationLoop((_t, quadro) => this.quadro(quadro))
  }

  private quadro(quadro?: XRFrame) {
    const r = this.renderer
    if (!r || !quadro) return
    const cam = r.xr.getCamera()
    // Primeiro quadro com a posição do celular: põe a pessoa dentro do cômodo.
    if (!this.colocado && this.ponto && quadro.getViewerPose(r.xr.getReferenceSpace()!)) {
      cam.updateMatrixWorld()
      this.posicionarEm(this.ponto)
    }
    if (this.colocado) {
      this.acharChao(quadro, cam)
      this.conferirPosicao(cam)
    }
    if (this.ceu) this.ceu.position.setFromMatrixPosition(cam.matrixWorld)
    r.render(this.cena, cam)
  }

  /** O apartamento em volta da pessoa: ela fica no ponto do cômodo, olhando a vista dele. */
  posicionarEm(ponto: Ponto) {
    const r = this.renderer
    if (!r) return
    this.ponto = ponto
    const cam = r.xr.getCamera()
    const pc = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld)
    const frente = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld)
    const yawCam = Math.atan2(-frente.x, -frente.z)
    const giro = yawCam + THREE.MathUtils.degToRad(ponto.yaw)
    const local = new THREE.Vector3(ponto.x, 0, ponto.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), giro)
    const chao = this.comChao ? 0 : pc.y - ALTURA_CELULAR
    this.raiz.rotation.set(0, giro, 0)
    this.raiz.position.set(pc.x - local.x, chao, pc.z - local.z)
    this.raiz.visible = true
    this.colocado = true
    this.ultimoAviso = ''
    this.moverSpots(ponto.x, ponto.z)
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true
  }

  /** Volta para a porta de entrada: o apartamento se realinha em volta da pessoa (só aqui ele se move). */
  recomecar() {
    if (this.inicio) this.posicionarEm(this.inicio)
  }

  /**
   * O piso de verdade: quando o centro da tela cai num plano horizontal bem abaixo do celular, guarda a
   * altura; a mediana das últimas medidas é a altura do apartamento (só sobe/desce, nunca desliza).
   */
  private acharChao(quadro: XRFrame, cam: THREE.Camera) {
    const r = this.renderer
    if (!r || !this.fonteHit) return
    const espaco = r.xr.getReferenceSpace()
    if (!espaco) return
    const yCel = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld).y
    for (const h of quadro.getHitTestResults(this.fonteHit)) {
      const pose = h.getPose(espaco)
      if (!pose) continue
      const m = new THREE.Matrix4().fromArray(pose.transform.matrix)
      if (new THREE.Vector3(0, 1, 0).transformDirection(m).y < 0.9) continue
      const y = pose.transform.position.y
      if (yCel - y < 0.8) continue // mesa, cama, bancada: não é o chão
      this.alturasChao.push(y)
      if (this.alturasChao.length > 31) this.alturasChao.shift()
      break
    }
    if (this.alturasChao.length < 5) return
    const ordem = [...this.alturasChao].sort((a, b) => a - b)
    const chao = ordem[Math.floor(ordem.length / 2)]
    if (Math.abs(this.raiz.position.y - chao) > 0.01) this.raiz.position.y += (chao - this.raiz.position.y) * 0.2
  }

  /** Mostra o lugar de verdade (sem forro nem paisagem), para ver obstáculos. */
  verReal(sim: boolean) {
    this.real = sim
    if (this.ceu) this.ceu.visible = !sim
    this.raiz.traverse((o) => {
      if (o.name.startsWith('teto-')) o.visible = !sim
    })
  }

  get vendoReal() {
    return this.real
  }

  /**
   * Paredes: o apartamento fica parado (fixo no mundo, como na RA do iPhone). Se o corpo de verdade entrou
   * numa parede, borda vermelha e vibração até a pessoa voltar; para ir ao outro lado, só pela porta.
   */
  private conferirPosicao(cam: THREE.Camera) {
    const d = this.dados
    if (!d) return
    const p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld)
    this.raiz.updateMatrixWorld()
    const local = this.raiz.worldToLocal(p.clone())
    const fora = !d.pode(local.x, local.z)
    esconderPisados(this.pisados, local.x, local.z)
    const agora = performance.now()
    if (this.aoPosicao && agora - this.ultimoMapa > 120) {
      this.ultimoMapa = agora
      const f = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld).applyAxisAngle(new THREE.Vector3(0, 1, 0), -this.raiz.rotation.y)
      this.aoPosicao({ x: local.x, z: local.z, rumo: (Math.atan2(f.x, -f.z) * 180) / Math.PI })
    }
    let perto = d.pontos[0]
    let menor = Infinity
    for (const q of d.pontos) {
      const dist = Math.hypot((q.cx ?? q.x) - local.x, (q.cz ?? q.z) - local.z)
      if (dist < menor) {
        menor = dist
        perto = q
      }
    }
    const chave = `${fora}|${perto.nome}`
    if (chave !== this.ultimoAviso) {
      this.ultimoAviso = chave
      this.moverSpots(local.x, local.z)
      this.aoEstado({ fase: 'dentro', comodo: perto.nome, travado: fora })
      if (fora) navigator.vibrate?.(30)
    }
  }

  sair() {
    this.sessao?.end().catch(() => this.limpar())
  }

  private limpar() {
    this.fonteHit?.cancel()
    this.fonteHit = null
    this.renderer?.setAnimationLoop(null)
    this.renderer?.dispose()
    this.renderer?.domElement.remove()
    this.renderer = null
    this.cena.environment?.dispose()
    if (this.ceu) {
      this.cena.remove(this.ceu)
      this.ceu.geometry.dispose()
      this.ceu = null
    }
    this.raiz.clear()
    this.spots = []
    this.pisados = []
    this.sessao = null
    this.aoEstado({ fase: 'fim' })
  }
}
