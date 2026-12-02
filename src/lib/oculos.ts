import * as THREE from 'three'

/*
 * Modo "óculos de celular" (VR Box / Cardboard): a tela dividida em dois olhos, o giroscópio vira a
 * cabeça e, como não dá para tocar na tela com o celular dentro do óculos, a pessoa escolhe as coisas
 * OLHANDO FIXO para elas: a mira no centro da visão enche em ~1,5 s e confirma.
 */

const BRONZE = '#c49a6c'
/** Quanto tempo olhando fixo para confirmar. */
export const TEMPO_FIXAR = 1500

const materialMira = (cor: string, opacidade: number) =>
  new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: opacidade, depthTest: false, depthWrite: false })

/** A mira: um ponto no centro da visão e um anel que enche enquanto a pessoa olha fixo. Vai presa na câmera. */
export class Mira {
  readonly grupo = new THREE.Group()
  private progresso: THREE.Mesh
  private anel: THREE.Mesh
  private ultimo = -1
  private r0: number
  private r1: number

  constructor(distancia = 1.5) {
    const k = distancia
    this.r0 = 0.022 * k
    this.r1 = 0.03 * k
    const ponto = new THREE.Mesh(new THREE.CircleGeometry(0.006 * k, 20), materialMira('#ffffff', 0.95))
    this.anel = new THREE.Mesh(new THREE.RingGeometry(this.r0, this.r1, 48), materialMira('#ffffff', 0.35))
    this.progresso = new THREE.Mesh(new THREE.BufferGeometry(), materialMira(BRONZE, 1))
    for (const m of [ponto, this.anel, this.progresso]) {
      m.renderOrder = 1000
      m.frustumCulled = false
      this.grupo.add(m)
    }
    this.grupo.position.z = -distancia
    this.grupo.visible = false
  }

  /** 0 a 1: quanto do anel já encheu. */
  definir(p: number) {
    const q = Math.round(THREE.MathUtils.clamp(p, 0, 1) * 48) / 48
    if (q === this.ultimo) return
    this.ultimo = q
    this.progresso.geometry.dispose()
    this.progresso.geometry = q > 0 ? new THREE.RingGeometry(this.r0, this.r1, 48, 1, Math.PI / 2, -q * Math.PI * 2) : new THREE.BufferGeometry()
    this.anel.visible = q < 1
  }

  descartar() {
    this.grupo.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
    })
  }
}

/**
 * Olhar fixo: enquanto a chave (para onde a pessoa olha) não muda, o tempo conta. Devolve o progresso
 * (0 a 1) e `confirmou` uma vez só por chave (para confirmar de novo, olhar para outro lugar e voltar).
 */
export class Fixar {
  private chave: string | null = null
  private desde = 0
  private feito = false

  atualizar(chave: string | null, agora: number, tempo = TEMPO_FIXAR) {
    if (chave !== this.chave) {
      this.chave = chave
      this.desde = agora
      this.feito = false
    }
    if (chave == null || this.feito) return { progresso: 0, confirmou: false }
    const progresso = (agora - this.desde) / tempo
    if (progresso >= 1) {
      this.feito = true
      return { progresso: 1, confirmou: true }
    }
    return { progresso, confirmou: false }
  }

  zerar() {
    this.chave = null
    this.feito = false
  }
}

/** Marcador no chão: onde a pessoa vai chegar se continuar olhando. */
export function criarMarcadorChao() {
  const g = new THREE.Group()
  const anel = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.26, 48), materialMira('#ffffff', 0.85))
  const miolo = new THREE.Mesh(new THREE.CircleGeometry(0.2, 48), materialMira(BRONZE, 0.25))
  for (const m of [anel, miolo]) {
    m.rotation.x = -Math.PI / 2
    m.renderOrder = 999
    g.add(m)
  }
  g.visible = false
  return g
}

/** Seta flutuante com o nome do cômodo vizinho (no 360): a pessoa olha para ela para ir até lá. */
export function criarPlaca(texto: string) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 300
  const x = c.getContext('2d')!
  // Círculo com seta.
  x.fillStyle = 'rgba(0,0,0,0.45)'
  x.strokeStyle = '#ffffff'
  x.lineWidth = 10
  x.beginPath()
  x.arc(256, 100, 80, 0, Math.PI * 2)
  x.fill()
  x.stroke()
  x.lineWidth = 14
  x.lineCap = 'round'
  x.lineJoin = 'round'
  x.beginPath()
  x.moveTo(256, 145)
  x.lineTo(256, 58)
  x.moveTo(216, 98)
  x.lineTo(256, 58)
  x.lineTo(296, 98)
  x.stroke()
  // Nome.
  x.font = 'bold 44px system-ui, sans-serif'
  x.textAlign = 'center'
  const w = Math.min(500, x.measureText(texto).width + 48)
  x.fillStyle = 'rgba(0,0,0,0.6)'
  x.beginPath()
  x.roundRect(256 - w / 2, 205, w, 70, 35)
  x.fill()
  x.fillStyle = '#ffffff'
  x.fillText(texto, 256, 254)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true }))
  s.scale.set(1.1, (1.1 * 300) / 512, 1)
  s.renderOrder = 998
  return s
}

export function descartarPlaca(s: THREE.Sprite) {
  s.material.map?.dispose()
  s.material.dispose()
}

let trava: { release: () => Promise<void> } | null = null

/**
 * Tela cheia e deitada (Android), com a tela sempre acesa. Chamar direto do toque, antes de qualquer
 * await (o navegador só libera assim). No iPhone não há tela cheia: a pessoa vira o celular.
 */
export function entrarTelaCheia() {
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void }
  const pedido = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined) : Promise.resolve(el.webkitRequestFullscreen?.())
  pedido.then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape').catch(() => undefined))
  const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
  wl?.request('screen')
    .then((t) => (trava = t))
    .catch(() => undefined)
}

export function sairTelaCheia() {
  try {
    screen.orientation?.unlock?.()
  } catch {
    /* sem trava */
  }
  if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined)
  trava?.release().catch(() => undefined)
  trava = null
}

/** Celular de pé: no óculos ele precisa estar deitado. */
export const emPe = () => window.innerHeight > window.innerWidth
