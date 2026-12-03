/*
 * Fotos 360 do decorado em realidade virtual (Meta Quest e afins): a pessoa fica dentro da foto, olha em
 * volta com a cabeça e vai de um cômodo a outro pelas placas.
 *
 * - Aponte o laser do controle (ou a mão) para a placa de um cômodo e aperte o gatilho (ou faça a pinça).
 * - Analógico (qualquer um) para os lados: vira de 30 em 30° (para quem está sentado).
 * - A / X: próximo ponto do tour. B / Y: sai do modo VR.
 * - A foto acompanha a cabeça (foto 360 não tem profundidade: andar nela só distorce).
 */
import * as THREE from 'three'
import { XRControllerModelFactory } from 'three/examples/jsm/webxr/XRControllerModelFactory.js'
import { pontos360, ponto360, type Ponto360 } from './bellver'
import { criarCubo360, OLHO } from './bellver3d'
import { criarPlaca, descartarPlaca } from './oculos'
import { analogico, Botoes, ControlesVR, pedirSessaoVR, rendererVR, usarChao, vibrar, type Raio } from './vrComum'

const grau = THREE.MathUtils.degToRad
/** Virar com o analógico: suave e devagar (graus por segundo, com o analógico no fim). */
const GIRO_SEG = grau(50)
const DIST_PLACA = 3
const COMANDOS = ['Aponte o laser para uma placa', 'e aperte o gatilho para ir até lá', 'Analógico: virar devagar  ·  A / X: próximo', 'B / Y: sair da realidade virtual']

/** Direção de uma placa (yaw do tour: positivo = à direita), um pouco abaixo do horizonte. */
const direcao = (yawTour: number) => new THREE.Vector3(Math.sin(grau(yawTour)), -0.32, -Math.cos(grau(yawTour))).normalize()

export class Tour360VR {
  private renderer: THREE.WebGLRenderer | null = null
  private cena = new THREE.Scene()
  /** A foto e as placas: seguem a cabeça e giram para a vista de chegada. */
  private conteudo = new THREE.Group()
  private foto: THREE.Object3D | null = null
  private placas = new THREE.Group()
  private sessao: XRSession | null = null
  private ponto: Ponto360 | null = null
  /** Giro a aplicar no próximo quadro (precisa da direção da cabeça): o yaw do tour que fica à frente. */
  private chegada: number | null = null
  private carregando = false
  private encerrado = false
  private controles: ControlesVR | null = null
  private raios: Raio[] = []
  private mira: string | null = null
  private giro = 0
  private ultimo = performance.now()
  private botoes = new Botoes()
  private aoNavegar: (slug: string) => void
  private aoFim: () => void

  constructor(aoNavegar: (slug: string) => void, aoFim: () => void) {
    this.aoNavegar = aoNavegar
    this.aoFim = aoFim
    this.conteudo.add(this.placas)
    this.cena.add(this.conteudo)
  }

  /** Abre a sessão. Chamar direto do clique (o navegador exige o gesto): nada de await antes do pedido. */
  async iniciar(slug: string, yawChegada?: number) {
    const sessao = await pedirSessaoVR()
    this.sessao = sessao
    const r = rendererVR(false)
    r.toneMapping = THREE.NoToneMapping
    this.renderer = r
    await usarChao(r, sessao)
    // Os controles antes da sessão: o Quest avisa dos controles logo que ela abre.
    this.controles = new ControlesVR(this.cena, r, new XRControllerModelFactory())
    sessao.addEventListener('select', (e) => {
      const raio = this.raios.find((x) => x.fonte === e.inputSource)
      const alvo = raio && this.apontada(raio)
      if (alvo) this.ir(alvo)
    })
    await r.xr.setSession(sessao)
    r.xr.setFoveation(0.3)
    sessao.addEventListener('end', () => this.limpar())
    r.setAnimationLoop((_t, quadro) => this.quadro(quadro))
    await this.carregar(slug, yawChegada)
  }

  /** Troca para outro ponto do tour (a foto nova entra só quando terminou de carregar). */
  private async carregar(slug: string, yawChegada?: number) {
    const p = ponto360(slug)
    if (!p || this.carregando) return
    this.carregando = true
    this.desenharPainel(p.rotulo, true)
    try {
      const g = await criarCubo360(slug)
      if (this.encerrado) return descartar(g)
      if (this.foto) {
        this.conteudo.remove(this.foto)
        descartar(this.foto)
      }
      this.foto = g
      this.conteudo.add(g)
      this.ponto = p
      for (const s of [...this.placas.children] as THREE.Sprite[]) {
        this.placas.remove(s)
        descartarPlaca(s)
      }
      for (const a of p.adj) {
        const s = criarPlaca(ponto360(a.alvo)?.rotulo ?? '')
        s.name = a.alvo
        s.position.copy(direcao(a.yaw).multiplyScalar(DIST_PLACA))
        s.position.y += OLHO
        this.placas.add(s)
      }
      this.mira = null
      this.chegada = yawChegada ?? p.yaw
    } finally {
      this.carregando = false
      this.desenharPainel(this.ponto?.rotulo ?? p.rotulo, false)
    }
  }

  private desenharPainel(rotulo: string, carregando: boolean) {
    this.controles?.painel.desenhar('Decorado em 360°', carregando ? 'Carregando…' : rotulo, COMANDOS)
  }

  /** Placa para onde o laser aponta (até ~8° dela). */
  private apontada(raio: Raio) {
    let melhor: string | null = null
    let menor = grau(8)
    const p = new THREE.Vector3()
    for (const s of this.placas.children) {
      s.getWorldPosition(p)
      const ang = raio.dir.angleTo(p.sub(raio.origem))
      if (ang < menor) {
        menor = ang
        melhor = s.name
      }
    }
    return melhor
  }

  private ir(slug: string) {
    const a = this.ponto?.adj.find((x) => x.alvo === slug)
    vibrar(this.sessao, 0.3, 40)
    // Chega olhando para onde andou.
    this.carregar(slug, a?.yaw).then(() => this.aoNavegar(slug))
  }

  private quadro(quadro?: XRFrame) {
    const r = this.renderer
    if (!r || !quadro) return
    const ref = r.xr.getReferenceSpace()!
    const pose = quadro.getViewerPose(ref)
    if (pose) {
      const t = pose.transform
      // A foto fica com o centro nos olhos (vale em pé ou sentado).
      this.conteudo.position.set(t.position.x, t.position.y - OLHO, t.position.z)
      if (this.chegada != null) {
        const f = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w))
        this.conteudo.rotation.y = Math.atan2(-f.x, -f.z) + grau(this.chegada)
        this.chegada = null
      }
      this.conteudo.updateMatrixWorld()
      this.entrada(quadro, ref)
    }
    r.render(this.cena, r.xr.getCamera())
  }

  private entrada(quadro: XRFrame, ref: XRReferenceSpace) {
    const sessao = quadro.session
    const c = this.controles
    if (!c) return
    this.raios = c.raios(quadro, ref)
    // Laser de cada controle; a placa apontada cresce e o laser fica dourado.
    let mira: string | null = null
    const p = new THREE.Vector3()
    for (const raio of this.raios) {
      const alvo = this.apontada(raio)
      if (alvo) {
        mira ??= alvo
        this.placas.getObjectByName(alvo)!.getWorldPosition(p)
        c.laser(raio, p, '#c49a6c', 0.95)
      } else c.laser(raio, raio.origem.clone().addScaledVector(raio.dir, 2.5), '#ffffff', 0.6)
    }
    if (mira !== this.mira) {
      this.mira = mira
      for (const s of this.placas.children) s.scale.set(1.1, (1.1 * 300) / 512, 1).multiplyScalar(s.name === mira ? 1.25 : 1)
      if (mira) vibrar(sessao, 0.15, 20)
    }
    let giro = 0
    for (const fonte of sessao.inputSources) {
      const g = fonte.gamepad
      if (!g) continue
      const [ax] = analogico(g)
      if (Math.abs(ax) > Math.abs(giro)) giro = ax
      if (this.botoes.apertou(fonte, 4) && this.ponto) {
        const i = pontos360.findIndex((q) => q.slug === this.ponto!.slug)
        const prox = pontos360[(i + 1) % pontos360.length]
        this.carregar(prox.slug).then(() => this.aoNavegar(prox.slug))
      }
      if (this.botoes.apertou(fonte, 5)) this.sair()
    }
    // Analógico para a direita: a vista gira para a direita (a foto gira para a esquerda). Suave.
    const agora = performance.now()
    const dt = Math.min(0.1, (agora - this.ultimo) / 1000)
    this.ultimo = agora
    const t = Math.min(1, Math.max(0, (Math.abs(giro) - 0.18) / 0.82))
    const alvo = Math.sign(giro) * t * t * GIRO_SEG
    this.giro += (alvo - this.giro) * (1 - Math.exp(-dt / 0.25))
    if (Math.abs(this.giro) > 1e-3) this.conteudo.rotation.y += this.giro * dt
    this.botoes.guardar(sessao)
  }

  sair() {
    this.sessao?.end().catch(() => this.limpar())
  }

  private limpar() {
    if (!this.renderer) return
    this.encerrado = true
    this.renderer.setAnimationLoop(null)
    this.renderer.dispose()
    this.renderer.domElement.remove()
    this.renderer = null
    if (this.foto) descartar(this.foto)
    this.foto = null
    for (const s of [...this.placas.children] as THREE.Sprite[]) descartarPlaca(s)
    this.placas.clear()
    this.conteudo.clear()
    this.controles?.descartar()
    this.controles = null
    this.sessao = null
    this.aoFim()
  }
}

function descartar(o: THREE.Object3D) {
  o.traverse((x) => {
    if (!(x instanceof THREE.Mesh)) return
    x.geometry.dispose()
    const mat = x.material as THREE.MeshStandardMaterial
    mat.map?.dispose()
    mat.emissiveMap?.dispose()
    mat.dispose()
  })
}
