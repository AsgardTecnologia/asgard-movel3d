/*
 * Passeio em realidade virtual (WebXR "immersive-vr") para óculos como o Meta Quest 3: a pessoa entra no
 * apartamento (ou na área de lazer) em tamanho real e anda por ele.
 *
 * - Andar de verdade: o rastreamento do óculos move a pessoa lá dentro (cada passo é um passo).
 * - Analógico esquerdo: anda para onde se olha (deslizando, as paredes barram; móveis não).
 * - Analógico direito: vira de 30 em 30° (para quem está sentado) — sem enjoo de giro contínuo.
 * - Gatilho (qualquer mão, ou pinça com as mãos): aponta para o chão e solta para se teletransportar.
 *   A linha não atravessa parede: para ir a outro cômodo, mire pela porta.
 * - A / X: próximo cômodo; depois do último, o próximo ambiente (planta B, outro espaço do lazer).
 *   B / Y: sai do modo VR.
 * - No pulso esquerdo, um painel com o ambiente, o cômodo e os comandos.
 *
 * O mundo nunca se move: quem se move é o "chão de referência" (offset do reference space do WebXR).
 * Assim a sombra do sol é calculada uma vez só e a cena fica leve para o processador do óculos.
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { XRControllerModelFactory } from 'three/examples/jsm/webxr/XRControllerModelFactory.js'
import { esconderPisados, pisaveis, type Cena3D, type Pisavel, type Ponto } from './bellverCena'
import { cenaLeveRA } from './raLeve'
import { analogico, Botoes, ControlesVR, pedirSessaoVR, rendererVR, usarChao, vibrar, type Raio } from './vrComum'
import { PainelEdicao, tocar } from './editorVR'

export { suportaVR } from './vrComum'

/** Um ambiente para a VR: a cena 3D e o nome dele (no painel). */
export type CenaVR = { dados: Cena3D; nome: string }
export type EstadoVR = { fase: 'abrindo' | 'dentro' | 'fim'; cena?: string; comodo?: string; ponto?: string }

/** Andar com o analógico: passo calmo (rápido demais no óculos dá tontura). */
const VELOCIDADE = 0.85
/** Virar com o analógico: suave e devagar (graus por segundo, com o analógico no fim). */
const GIRO_SEG = THREE.MathUtils.degToRad(50)
/** Quanto tempo para chegar à velocidade (s): começa e para devagar, sem tranco. */
const SUAVE = 0.25
const ALCANCE = 10
/** Sem "local-floor" (raro): altura dos olhos de quem está em pé. */
const OLHOS = 1.6
/** Olhos abaixo disso ao entrar: a pessoa está sentada (sobe a vista até a altura de quem está em pé). */
const SENTADO = 1.35
const ZONA_MORTA = 0.18

/** Analógico → 0..1 sem a zona morta, com curva (pouco empurrão = bem devagar, para ajustar com calma). */
const curva = (m: number) => {
  const t = Math.min(1, Math.max(0, (m - ZONA_MORTA) / (1 - ZONA_MORTA)))
  return t * t
}
const COMANDOS = [
  'Analógico esq.: andar  ·  dir.: virar',
  'Gatilho no chão: ir até lá',
  'Gatilho em móvel ou parede: cores',
  'Botão lateral: cores (também do piso)',
  'Apertar o analógico: sentado / em pé',
  'A / X: próximo cômodo  ·  B / Y: sair',
]

export class PasseioVR {
  private renderer: THREE.WebGLRenderer | null = null
  private cena = new THREE.Scene()
  private mundo = new THREE.Group()
  private ceu: THREE.Mesh | null = null
  private sessao: XRSession | null = null
  private base: XRReferenceSpace | null = null
  private atual: CenaVR | null = null
  private pisados: Pisavel[] = []
  private spots: THREE.PointLight[] = []
  private aoEstado: (e: EstadoVR) => void
  private proxima: ((atual: CenaVR) => Promise<CenaVR> | null) | null
  /** Onde o chão de referência está no ambiente (posição e giro): mundo = rig × físico. */
  private rig = new THREE.Matrix4()
  private comChao = true
  /** Ponto onde pôr a pessoa no próximo quadro com a posição da cabeça. */
  private pendente: Ponto | null = null
  private carregando = false
  private controles: ControlesVR | null = null
  /** Controles com o gatilho apertado (mirando o teletransporte). */
  private mirando = new Set<XRInputSource>()
  private marcador = new THREE.Group()
  private destino: THREE.Vector2 | null = null
  /** Painel de cores e acabamentos (abre ao soltar o laser num móvel, parede, piso ou teto). */
  private editor = new PainelEdicao()
  private ultimosRaios: Raio[] = []
  /** Velocidade atual (m/s no plano) e giro atual (rad/s): perseguem o analógico, suaves. */
  private vel = new THREE.Vector2()
  private giro = 0
  private botoes = new Botoes()
  private comodoAtual = ''
  private escuro: THREE.Mesh
  private ultimaVibra = 0
  private ultimo = 0
  private cabeca = new THREE.Vector3()
  private yawCabeca = 0
  /**
   * Sentado: a vista sobe até a altura dos olhos de quem está em pé (null = decide sozinho ao entrar, pela
   * altura da cabeça). Apertar o analógico alterna.
   */
  private sentado: boolean | null = null

  constructor(aoEstado: (e: EstadoVR) => void, proxima?: (atual: CenaVR) => Promise<CenaVR> | null) {
    this.aoEstado = aoEstado
    this.proxima = proxima ?? null
    this.cena.add(this.mundo)
    this.cena.add(new THREE.HemisphereLight('#dfe9f2', '#8a7a68', 0.35))
    // Marcador do teletransporte: anel no chão.
    const anel = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.25, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#c49a6c', transparent: true, opacity: 0.9, depthTest: false }),
    )
    const miolo = new THREE.Mesh(
      new THREE.CircleGeometry(0.18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.25, depthTest: false }),
    )
    anel.renderOrder = miolo.renderOrder = 999
    this.marcador.add(anel, miolo)
    this.marcador.visible = false
    this.cena.add(this.marcador)
    // Cabeça dentro de uma parede (andando de verdade): a vista escurece até a pessoa voltar.
    this.escuro = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 16, 12),
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.88, side: THREE.BackSide, depthTest: false }),
    )
    this.escuro.renderOrder = 1000
    this.escuro.visible = false
    this.cena.add(this.escuro)
    this.cena.add(this.editor.malha)
  }

  /** Mudou uma peça ou um material: os móveis "pisáveis" e a sombra são refeitos. */
  private aoTrocar = () => {
    this.pisados = pisaveis(this.mundo)
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true
  }

  private raioDe(fonte: XRInputSource) {
    return this.ultimosRaios.find((r) => r.fonte === fonte)
  }

  /** Abre o painel de cores para o que o laser toca (null se não tocou em nada editável). */
  private editar(fonte: XRInputSource, chaoTeleporta: boolean) {
    const raio = this.raioDe(fonte)
    if (!raio) return null
    const toque = tocar(this.mundo, raio, chaoTeleporta, this.aoTrocar)
    if (toque?.tipo === 'objeto') {
      this.editor.abrir(toque.alvo, this.cabeca, this.yawCabeca)
      vibrar(this.sessao, 0.3, 40)
    }
    return toque
  }

  /** Abre a sessão. Chamar direto do clique (o navegador exige o gesto): nada de await antes do pedido. */
  async iniciar(cena: CenaVR, ponto: Ponto, paisagem: THREE.Texture | null) {
    const pedido = pedirSessaoVR()
    this.aoEstado({ fase: 'abrindo' })
    const sessao = await pedido
    this.sessao = sessao
    const r = rendererVR(true)
    r.toneMapping = THREE.NeutralToneMapping
    this.renderer = r
    const pmrem = new THREE.PMREMGenerator(r)
    this.cena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
    if (paisagem) {
      // Esfera virada do avesso (escala -1 em x): vista de dentro, a imagem não fica espelhada.
      const mapa = paisagem.clone()
      mapa.mapping = THREE.UVMapping
      this.ceu = new THREE.Mesh(new THREE.SphereGeometry(80, 48, 24).scale(-1, 1, 1), new THREE.MeshBasicMaterial({ map: mapa, depthWrite: false }))
      this.ceu.renderOrder = -1
      this.cena.add(this.ceu)
    }
    this.montar(cena, ponto)
    this.comChao = await usarChao(r, sessao)
    // Os controles antes da sessão: o Quest avisa dos controles logo que ela abre.
    this.controles = new ControlesVR(this.cena, r, new XRControllerModelFactory())
    sessao.addEventListener('selectstart', (e) => {
      if (!this.editor.aberto) this.mirando.add(e.inputSource)
    })
    sessao.addEventListener('selectend', (e) => {
      // Painel aberto: o gatilho aperta os botões dele; fora dele, fecha.
      if (this.editor.aberto) {
        const raio = this.raioDe(e.inputSource)
        if (raio && !this.editor.clicar(raio)) this.editor.fechar()
        this.mirando.delete(e.inputSource)
        return
      }
      if (!this.mirando.delete(e.inputSource)) return
      // Soltou no chão: vai até lá. Num móvel, parede ou teto: abre as cores.
      const toque = this.editar(e.inputSource, true)
      if (toque?.tipo !== 'objeto' && this.destino && this.mirando.size === 0) this.irPara(this.destino)
      if (this.mirando.size === 0) this.destino = null
    })
    // Botão lateral: cores de qualquer coisa, também do piso.
    sessao.addEventListener('squeezestart', (e) => {
      if (this.editor.aberto) this.editor.fechar()
      else this.editar(e.inputSource, false)
    })
    await r.xr.setSession(sessao)
    r.xr.setFoveation(0.5)
    this.base = r.xr.getReferenceSpace()
    sessao.addEventListener('end', () => this.limpar())
    this.ultimo = performance.now()
    r.setAnimationLoop((_t, quadro) => this.quadro(quadro))
  }

  /** Põe um ambiente no mundo (troca o anterior) e marca onde a pessoa vai aparecer. */
  private montar(cena: CenaVR, ponto: Ponto) {
    const { dados } = cena
    // Descarta só o que a versão leve criou (o resto é compartilhado com o passeio na tela).
    const originais = new Set<THREE.BufferGeometry>()
    this.atual?.dados.grupo.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) originais.add((o as THREE.Mesh).geometry)
    })
    this.mundo.traverse((o) => {
      const g = (o as THREE.Mesh).geometry
      if ((o as THREE.Mesh).isMesh && g && !originais.has(g)) g.dispose()
    })
    this.mundo.clear()
    this.editor.fechar()
    this.atual = cena
    // Cópia leve do modelo, com o forro (é estar no decorado).
    const comForro = dados.grupo.clone()
    comForro.traverse((o) => {
      if (o.name.startsWith('teto-')) o.visible = true
    })
    const copia = cenaLeveRA(comForro, [], true)
    this.mundo.add(copia)
    this.luzes(dados)
    this.cena.environmentIntensity = dados.externo ? 0.7 : 0.5
    this.pisados = pisaveis(copia)
    esconderPisados(this.pisados)
    this.comodoAtual = ''
    this.pendente = ponto
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true
  }

  private luzes(dados: Cena3D) {
    const sol = new THREE.DirectionalLight('#fff1dc', dados.externo ? 2.6 : 2.4)
    const r = dados.raio
    sol.position.copy(dados.sol).multiplyScalar(r * 2).add(dados.centro)
    sol.target.position.copy(dados.centro)
    sol.castShadow = true
    sol.shadow.mapSize.setScalar(2048)
    sol.shadow.bias = -0.0004
    sol.shadow.normalBias = 0.03
    Object.assign(sol.shadow.camera, { left: -r, bottom: -r, right: r, top: r, near: 0.5, far: r * 4 })
    sol.shadow.camera.updateProjectionMatrix()
    this.mundo.add(sol, sol.target)
    this.spots = dados.externo ? [] : [0, 1, 2].map(() => new THREE.PointLight('#ffe9d2', 2.4, 7, 1.6))
    for (const l of this.spots) this.mundo.add(l)
  }

  /** Os spots vão para os cômodos mais perto de quem anda (um por cômodo). */
  private moverSpots(x: number, z: number) {
    const d = this.atual?.dados
    if (!d || !this.spots.length) return
    const perto = [...d.pontos].sort((a, b) => Math.hypot((a.cx ?? a.x) - x, (a.cz ?? a.z) - z) - Math.hypot((b.cx ?? b.x) - x, (b.cz ?? b.z) - z))
    const usados = new Set<string>()
    let i = 0
    for (const q of perto) {
      if (i >= this.spots.length) break
      if (usados.has(q.nome)) continue
      usados.add(q.nome)
      this.spots[i++].position.set(q.cx ?? q.x, 2.45, q.cz ?? q.z)
    }
  }

  private desenharPainel() {
    this.controles?.painel.desenhar(this.atual?.nome ?? '', this.carregando ? 'Carregando…' : this.comodoAtual, COMANDOS)
  }

  private quadro(quadro?: XRFrame) {
    const r = this.renderer
    if (!r || !quadro || !this.base || !this.atual) return
    const pose = quadro.getViewerPose(this.base)
    const agora = performance.now()
    const dt = Math.min(0.1, (agora - this.ultimo) / 1000)
    this.ultimo = agora
    if (pose) {
      // Cabeça no espaço físico (antes do rig).
      const t = pose.transform
      const fisica = new THREE.Vector3(t.position.x, t.position.y, t.position.z)
      const frente = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w))
      if (this.pendente) {
        this.posicionar(this.pendente, fisica, Math.atan2(-frente.x, -frente.z))
        this.pendente = null
      }
      this.cabeca.copy(fisica).applyMatrix4(this.rig)
      frente.transformDirection(this.rig)
      this.yawCabeca = Math.atan2(-frente.x, -frente.z)
      this.entrada(quadro.session, dt)
      this.mirar(quadro)
      this.conferir(agora)
    }
    if (this.ceu) this.ceu.position.copy(this.cabeca)
    r.render(this.cena, r.xr.getCamera())
  }

  /** Aplica o rig: o reference space passa a ser o físico deslocado (mundo = rig × físico). */
  private aplicarRig() {
    const r = this.renderer
    if (!r || !this.base) return
    const p = new THREE.Vector3()
    const q = new THREE.Quaternion()
    this.rig.clone().invert().decompose(p, q, new THREE.Vector3())
    r.xr.setReferenceSpace(this.base.getOffsetReferenceSpace(new XRRigidTransform({ x: p.x, y: p.y, z: p.z }, { x: q.x, y: q.y, z: q.z, w: q.w })))
  }

  /** Põe a cabeça no ponto do cômodo, olhando a vista dele. */
  private posicionar(ponto: Ponto, fisica: THREE.Vector3, yawFisico: number) {
    const giro = -THREE.MathUtils.degToRad(ponto.yaw) - yawFisico
    const rot = new THREE.Matrix4().makeRotationY(giro)
    const girada = fisica.clone().applyMatrix4(rot)
    this.sentado ??= !this.comChao || fisica.y < SENTADO
    const y = this.sentado ? OLHOS - fisica.y : 0
    this.rig.copy(rot).setPosition(ponto.x - girada.x, y, ponto.z - girada.z)
    this.aplicarRig()
  }

  /** Leva a cabeça até (x, z) do ambiente, mantendo para onde se olha. */
  private irPara(alvo: THREE.Vector2) {
    const dx = alvo.x - this.cabeca.x
    const dz = alvo.y - this.cabeca.z
    this.rig.premultiply(new THREE.Matrix4().makeTranslation(dx, 0, dz))
    this.cabeca.x += dx
    this.cabeca.z += dz
    this.aplicarRig()
  }

  /** Vira em torno da cabeça (não da origem do quarto de verdade). */
  private virar(ang: number) {
    const c = this.cabeca
    const m = new THREE.Matrix4()
      .makeTranslation(c.x, 0, c.z)
      .multiply(new THREE.Matrix4().makeRotationY(ang))
      .multiply(new THREE.Matrix4().makeTranslation(-c.x, 0, -c.z))
    this.rig.premultiply(m)
    this.yawCabeca += ang
    this.aplicarRig()
  }

  /** Sentado: a vista sobe até a altura de quem está em pé; em pé: o chão volta a ser o chão de verdade. */
  private alternarSentado() {
    const fisicaY = this.cabeca.y - this.rig.elements[13]
    this.sentado = !this.sentado
    this.rig.elements[13] = this.sentado ? OLHOS - fisicaY : 0
    this.cabeca.y = fisicaY + this.rig.elements[13]
    this.aplicarRig()
    vibrar(this.sessao, 0.3, 40)
  }

  /** A / X: próximo cômodo; depois do último, o próximo ambiente. */
  private avancar() {
    const atual = this.atual
    if (!atual || this.carregando) return
    const comodos = atual.dados.pontos.filter((q, i, l) => l.findIndex((o) => o.nome === q.nome) === i)
    const i = comodos.findIndex((q) => q.nome === this.comodoAtual)
    const fim = i === comodos.length - 1
    const outra = fim ? this.proxima?.(atual) : null
    if (!outra) {
      this.pendente = comodos[(i + 1) % comodos.length]
      return
    }
    this.carregando = true
    this.desenharPainel()
    outra
      .then((cena) => {
        if (!this.renderer) return
        const entrada = cena.dados.pontos.find((q) => q.id === 'entrada') ?? cena.dados.pontos[0]
        this.montar(cena, entrada)
      })
      .catch(console.error)
      .finally(() => {
        this.carregando = false
        this.desenharPainel()
      })
  }

  /** Analógicos e botões. */
  private entrada(sessao: XRSession, dt: number) {
    const d = this.atual!.dados
    const alvoVel = new THREE.Vector2()
    let alvoGiro = 0
    for (const fonte of sessao.inputSources) {
      const g = fonte.gamepad
      if (!g) continue
      const [ax, ay] = analogico(g)
      if (fonte.handedness === 'left') {
        // Para onde se olha (no plano). Frente = (-s, -c); direita = (c, -s).
        const k = curva(Math.hypot(ax, ay)) / Math.max(1e-6, Math.hypot(ax, ay))
        const s = Math.sin(this.yawCabeca)
        const c = Math.cos(this.yawCabeca)
        alvoVel.set((ax * c + ay * s) * k * VELOCIDADE, (ay * c - ax * s) * k * VELOCIDADE)
      }
      if (fonte.handedness === 'right') alvoGiro = -Math.sign(ax) * curva(Math.abs(ax)) * GIRO_SEG
      if (this.botoes.apertou(fonte, 4)) this.avancar()
      if (this.botoes.apertou(fonte, 5)) {
        if (this.editor.aberto) this.editor.fechar()
        else this.sair()
      }
      // Apertar o analógico (botão 3): alterna sentado / em pé.
      if (this.botoes.apertou(fonte, 3)) this.alternarSentado()
    }
    this.botoes.guardar(sessao)
    // Começa e para devagar (sem tranco), como quem anda e vira de verdade.
    const f = 1 - Math.exp(-dt / SUAVE)
    this.vel.lerp(alvoVel, f)
    this.giro += (alvoGiro - this.giro) * f
    if (this.vel.lengthSq() < 1e-5) this.vel.set(0, 0)
    if (Math.abs(this.giro) < 1e-3) this.giro = 0
    if (this.giro) this.virar(this.giro * dt)
    if (this.vel.x || this.vel.y) {
      // Desliza nas paredes; móveis não barram.
      const vx = this.vel.x * dt
      const vz = this.vel.y * dt
      const { x, z } = this.cabeca
      let nx = x
      let nz = z
      if (!d.pode(x, z) || d.pode(x + vx, z + vz)) {
        nx = x + vx
        nz = z + vz
      } else if (d.pode(x + vx, z)) nx = x + vx
      else if (d.pode(x, z + vz)) nz = z + vz
      if (nx !== x || nz !== z) this.irPara(new THREE.Vector2(nx, nz))
      else this.vel.set(0, 0)
    }
  }

  /**
   * Lasers: curtos enquanto só aponta; com o gatilho apertado, até o chão. O destino é o último ponto livre
   * antes de uma parede (a linha não atravessa parede).
   */
  private mirar(quadro: XRFrame) {
    const d = this.atual!.dados
    const ref = this.renderer?.xr.getReferenceSpace()
    if (!this.controles || !ref) return
    let destino: THREE.Vector2 | null = null
    this.ultimosRaios = this.controles.raios(quadro, ref)
    if (this.editor.aberto) {
      // Painel aberto: os lasers terminam nele (ou seguem curtos).
      const noPainel = this.editor.apontar(this.ultimosRaios)
      for (const raio of this.ultimosRaios) {
        const p = noPainel.find((x) => x.raio === raio)
        this.controles.laser(raio, p ? p.ponto : raio.origem.clone().addScaledVector(raio.dir, 2.5), p ? '#c49a6c' : '#ffffff', p ? 0.95 : 0.5)
      }
      this.destino = null
      this.marcador.visible = false
      return
    }
    for (const raio of this.ultimosRaios) {
      const { origem: o, dir } = raio
      if (!this.mirando.has(raio.fonte)) {
        this.controles.laser(raio, o.clone().addScaledVector(dir, 1.2), '#ffffff', 0.5)
        continue
      }
      let fim: THREE.Vector3
      let alvo: THREE.Vector2 | null = null
      if (dir.y < -0.05) {
        fim = o.clone().addScaledVector(dir, Math.min(-o.y / dir.y, ALCANCE))
        const de = new THREE.Vector2(this.cabeca.x, this.cabeca.z)
        const ate = new THREE.Vector2(fim.x, fim.z)
        const passos = Math.max(1, Math.ceil(de.distanceTo(ate) / 0.05))
        let livre: THREE.Vector2 | null = null
        for (let k = 1; k <= passos; k++) {
          const p = de.clone().lerp(ate, k / passos)
          if (!d.pode(p.x, p.y)) {
            // Começou dentro da parede (andando de verdade): ignora até sair dela.
            if (livre || d.pode(de.x, de.y)) break
            continue
          }
          livre = p
        }
        if (livre && livre.distanceTo(de) > 0.3) {
          alvo = livre
          fim.set(livre.x, 0, livre.y)
        }
      } else fim = o.clone().addScaledVector(dir, 3)
      this.controles.laser(raio, fim, alvo ? '#c49a6c' : '#b0603a', 0.95)
      destino ??= alvo
    }
    this.destino = destino
    if (destino) this.marcador.position.set(destino.x, 0.02, destino.y)
    this.marcador.visible = !!destino
  }

  /** Cômodo atual, móveis em que se está "dentro" e a cabeça dentro da parede. */
  private conferir(agora: number) {
    const d = this.atual!.dados
    const { x, z } = this.cabeca
    esconderPisados(this.pisados, x, z)
    const fora = !d.pode(x, z)
    this.escuro.visible = fora
    this.escuro.position.copy(this.cabeca)
    if (fora && agora - this.ultimaVibra > 400) {
      this.ultimaVibra = agora
      vibrar(this.sessao)
    }
    let perto = d.pontos[0]
    let menor = Infinity
    for (const q of d.pontos) {
      const dist = Math.hypot((q.cx ?? q.x) - x, (q.cz ?? q.z) - z)
      if (dist < menor) {
        menor = dist
        perto = q
      }
    }
    if (perto.nome !== this.comodoAtual) {
      this.comodoAtual = perto.nome
      this.moverSpots(x, z)
      this.desenharPainel()
      this.aoEstado({ fase: 'dentro', cena: this.atual!.nome, comodo: perto.nome, ponto: perto.id })
    }
  }

  sair() {
    this.sessao?.end().catch(() => this.limpar())
  }

  private limpar() {
    if (!this.renderer) return
    this.renderer.setAnimationLoop(null)
    this.renderer.dispose()
    this.renderer.domElement.remove()
    this.renderer = null
    this.cena.environment?.dispose()
    if (this.ceu) {
      this.cena.remove(this.ceu)
      this.ceu.geometry.dispose()
      this.ceu = null
    }
    this.controles?.descartar()
    this.controles = null
    this.mirando.clear()
    this.editor.descartar()
    this.mundo.clear()
    this.spots = []
    this.pisados = []
    this.sessao = null
    this.base = null
    this.aoEstado({ fase: 'fim' })
  }
}
