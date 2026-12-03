/*
 * Peças comuns dos modos de realidade virtual (Meta Quest e afins, WebXR "immersive-vr"):
 * suporte, pedido da sessão, painel no pulso esquerdo e leitura dos botões.
 */
import * as THREE from 'three'

type XRSystemLike = {
  isSessionSupported: (modo: string) => Promise<boolean>
  requestSession: (modo: string, opcoes: unknown) => Promise<XRSession>
}
const xr = () => (navigator as unknown as { xr?: XRSystemLike }).xr

let suporte: Promise<boolean> | null = null
/** O navegador abre realidade virtual (óculos ligado a ele, como o navegador do Meta Quest)? */
export function suportaVR() {
  return (suporte ??= (async () => {
    try {
      return !!(await xr()?.isSessionSupported('immersive-vr'))
    } catch {
      return false
    }
  })())
}

/** Pede a sessão. Chamar direto do clique (o navegador exige o gesto): nada de await antes. */
export function pedirSessaoVR() {
  const x = xr()
  if (!x) return Promise.reject(new Error('sem webxr'))
  return x.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] })
}

/** Renderer para a sessão de VR (fica escondido: o óculos desenha sozinho). */
export function rendererVR(sombra: boolean) {
  const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  r.setPixelRatio(1)
  r.outputColorSpace = THREE.SRGBColorSpace
  r.shadowMap.enabled = sombra
  r.shadowMap.type = THREE.PCFShadowMap
  r.shadowMap.autoUpdate = false
  r.xr.enabled = true
  r.xr.setFramebufferScaleFactor(1)
  r.domElement.style.display = 'none'
  document.body.appendChild(r.domElement)
  return r
}

/** "local-floor" (o chão de verdade) quando dá; senão "local" (devolve false). */
export async function usarChao(r: THREE.WebGLRenderer, sessao: XRSession) {
  try {
    await sessao.requestReferenceSpace('local-floor')
    r.xr.setReferenceSpaceType('local-floor')
    return true
  } catch {
    r.xr.setReferenceSpaceType('local')
    return false
  }
}

/** Painel no controle esquerdo: onde a pessoa está e os comandos. */
export class PainelVR {
  private tela = document.createElement('canvas')
  private textura: THREE.CanvasTexture
  readonly malha: THREE.Mesh

  constructor() {
    this.tela.width = 640
    this.tela.height = 480
    this.textura = new THREE.CanvasTexture(this.tela)
    this.textura.colorSpace = THREE.SRGBColorSpace
    this.textura.anisotropy = 4
    this.malha = new THREE.Mesh(
      new THREE.PlaneGeometry(0.2, 0.15),
      new THREE.MeshBasicMaterial({ map: this.textura, transparent: true, toneMapped: false }),
    )
    // Em cima do controle, inclinado para quem olha o pulso.
    this.malha.position.set(0, 0.075, 0.02)
    this.malha.rotation.x = -Math.PI / 4
  }

  desenhar(acima: string, titulo: string, linhas: string[]) {
    const c = this.tela.getContext('2d')!
    const { width: w, height: h } = this.tela
    c.clearRect(0, 0, w, h)
    c.fillStyle = 'rgba(21,24,22,0.88)'
    c.beginPath()
    c.roundRect(0, 0, w, h, 36)
    c.fill()
    c.fillStyle = '#c49a6c'
    c.font = '700 26px Manrope, system-ui, sans-serif'
    c.fillText(acima.toUpperCase(), 36, 58, w - 72)
    c.fillStyle = '#ffffff'
    c.font = '800 50px Manrope, system-ui, sans-serif'
    c.fillText(titulo || '—', 36, 118, w - 72)
    c.fillStyle = 'rgba(255,255,255,0.82)'
    c.font = '600 25px Manrope, system-ui, sans-serif'
    linhas.forEach((l, i) => c.fillText(l, 36, 190 + i * 44, w - 72))
    this.textura.needsUpdate = true
  }

  descartar() {
    this.malha.removeFromParent()
    this.textura.dispose()
    this.malha.geometry.dispose()
    ;(this.malha.material as THREE.Material).dispose()
  }
}

/** Botões apertados neste quadro (só a borda: segurar não repete). 4 = A/X, 5 = B/Y no Quest. */
export class Botoes {
  private antes = new Map<XRInputSource, boolean[]>()
  apertou(fonte: XRInputSource, i: number) {
    const g = fonte.gamepad
    if (!g) return false
    return !!g.buttons[i]?.pressed && !this.antes.get(fonte)?.[i]
  }
  /** Chamar no fim do quadro. */
  guardar(sessao: XRSession) {
    for (const f of sessao.inputSources) if (f.gamepad) this.antes.set(f, f.gamepad.buttons.map((b) => b.pressed))
  }
}

/** Vibra os controles (curto). */
export function vibrar(sessao: XRSession | null, forca = 0.4, ms = 60) {
  for (const f of sessao?.inputSources ?? []) {
    const h = (f.gamepad as (Gamepad & { hapticActuators?: { pulse?: (v: number, t: number) => void }[] }) | undefined)?.hapticActuators?.[0]
    h?.pulse?.(forca, ms)
  }
}

export type Raio = { fonte: XRInputSource; origem: THREE.Vector3; dir: THREE.Vector3 }

/**
 * Controles na VR, lidos direto do WebXR a cada quadro (não dependem do aviso de "conectado" do three.js,
 * que se perde quando o controle já estava ligado ao abrir a sessão): modelo do controle, um laser por mão
 * e o painel preso ao controle esquerdo.
 */
export class ControlesVR {
  readonly painel = new PainelVR()
  private pulso = new THREE.Group()
  private linhas = new Map<XRInputSource, THREE.Line>()
  private cena: THREE.Scene

  /** Chamar ANTES de `renderer.xr.setSession` (os modelos dos controles precisam existir antes). */
  constructor(cena: THREE.Scene, r: THREE.WebGLRenderer, fabrica: { createControllerModel: (g: THREE.Group) => THREE.Object3D }) {
    this.cena = cena
    for (let i = 0; i < 2; i++) {
      r.xr.getController(i)
      const pegada = r.xr.getControllerGrip(i)
      pegada.add(fabrica.createControllerModel(pegada))
      cena.add(pegada)
    }
    this.pulso.add(this.painel.malha)
    this.pulso.visible = false
    cena.add(this.pulso)
  }

  private linha(fonte: XRInputSource) {
    let l = this.linhas.get(fonte)
    if (!l) {
      l = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
        new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, depthTest: false }),
      )
      l.renderOrder = 997
      l.frustumCulled = false
      this.cena.add(l)
      this.linhas.set(fonte, l)
    }
    return l
  }

  /** Para onde cada controle (ou mão) aponta, no espaço da cena; posiciona o painel no controle esquerdo. */
  raios(quadro: XRFrame, ref: XRReferenceSpace): Raio[] {
    const lista: Raio[] = []
    for (const l of this.linhas.values()) l.visible = false
    this.pulso.visible = false
    const m = new THREE.Matrix4()
    for (const fonte of quadro.session.inputSources) {
      if (fonte.handedness === 'left' && fonte.gripSpace) {
        const p = quadro.getPose(fonte.gripSpace, ref)
        if (p) {
          m.fromArray(p.transform.matrix).decompose(this.pulso.position, this.pulso.quaternion, this.pulso.scale)
          this.pulso.visible = true
        }
      }
      if (fonte.targetRayMode !== 'tracked-pointer') continue
      const pose = quadro.getPose(fonte.targetRaySpace, ref)
      if (!pose) continue
      m.fromArray(pose.transform.matrix)
      lista.push({
        fonte,
        origem: new THREE.Vector3().setFromMatrixPosition(m),
        dir: new THREE.Vector3(0, 0, -1).transformDirection(m),
      })
    }
    return lista
  }

  /** Desenha o laser de um controle até `fim`. */
  laser(raio: Raio, fim: THREE.Vector3, cor: string, opacidade = 0.8) {
    const l = this.linha(raio.fonte)
    const pos = l.geometry.attributes.position as THREE.BufferAttribute
    pos.setXYZ(0, raio.origem.x, raio.origem.y, raio.origem.z)
    pos.setXYZ(1, fim.x, fim.y, fim.z)
    pos.needsUpdate = true
    const mat = l.material as THREE.LineBasicMaterial
    mat.color.set(cor)
    mat.opacity = opacidade
    l.visible = true
  }

  descartar() {
    for (const l of this.linhas.values()) {
      this.cena.remove(l)
      l.geometry.dispose()
      ;(l.material as THREE.Material).dispose()
    }
    this.linhas.clear()
    this.cena.remove(this.pulso)
    this.painel.descartar()
  }
}

/** Analógico do controle (x, y): no mapa "xr-standard" fica nos eixos 2 e 3; alguns só têm 0 e 1. */
export function analogico(g: Gamepad): [number, number] {
  const a = g.axes
  const x = Math.abs(a[2] ?? 0) + Math.abs(a[3] ?? 0) >= Math.abs(a[0] ?? 0) + Math.abs(a[1] ?? 0) ? 2 : 0
  return [a[x] ?? 0, a[x + 1] ?? 0]
}

/** O site está aberto no navegador de um óculos de VR (Meta Quest, Pico…)? */
export const NO_OCULOS_VR = typeof navigator !== 'undefined' && /OculusBrowser|Quest|Pico|Wolvic/i.test(navigator.userAgent)
