import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { ponto360, type Ponto360 } from '../../lib/bellver'
import { anguloDaTela, quaternionDoCelular, yawDe } from '../../lib/giroscopio'
import { DicaMao } from './DicaMao'
import { CamadaOculos, IconeOculos } from './Passeio3D'
import { StereoEffect } from 'three/examples/jsm/effects/StereoEffect.js'
import { criarPlaca, descartarPlaca, emPe, entrarTelaCheia, Fixar, Mira, sairTelaCheia } from '../../lib/oculos'
import { alturaTela, criarCubo360, criarTelaCurva, OLHO, RAIO_TELA } from '../../lib/bellver3d'
import { Tour360VR } from '../../lib/tour360VR'
import { suportaVR } from '../../lib/vrComum'

/*
 * Vista imersiva no navegador: a pessoa fica DENTRO do lugar e olha em volta arrastando o dedo ou,
 * melhor, movendo o celular (giroscópio): o celular vira uma janela para o decorado / o lazer.
 * - `360`: um ponto do tour do decorado, com setas para os cômodos vizinhos (como no tour original).
 * - `tela`: uma foto da área de lazer numa tela curva de 130° em volta da pessoa.
 */

export type Fonte = { tipo: '360'; slug: string } | { tipo: 'tela'; nome: string }

type Props = {
  fonte: Fonte
  /** Tocou numa seta do 360: ir para o ponto vizinho. */
  aoNavegar?: (slug: string) => void
}

const CAMPO = { min: 35, max: 95, inicial: 75 }
const grau = THREE.MathUtils.degToRad

type PermissaoIOS = { requestPermission?: () => Promise<'granted' | 'denied'> }

export function VisorImersivo({ fonte, aoNavegar }: Props) {
  const caixa = useRef<HTMLDivElement>(null)
  const setas = useRef<HTMLDivElement>(null)
  const [carregando, setCarregando] = useState(true)
  const [giroscopio, setGiroscopio] = useState(false)
  const [semGiroscopio, setSemGiroscopio] = useState(false)
  const [ponto, setPonto] = useState<Ponto360 | undefined>()
  /** Óculos de celular (VR Box / Cardboard). */
  const [oculos, setOculos] = useState(false)
  const [deitado, setDeitado] = useState(true)
  const giroAntes = useRef(false)
  /** Óculos de realidade virtual de verdade (Meta Quest e afins). */
  const [vrOk, setVrOk] = useState(false)
  const [emVr, setEmVr] = useState(false)
  const vrRef = useRef<Tour360VR | null>(null)
  useEffect(() => {
    suportaVR().then(setVrOk)
    return () => vrRef.current?.sair()
  }, [])
  const aoNavegarRef = useRef(aoNavegar)
  aoNavegarRef.current = aoNavegar
  /** O motor (three.js), criado uma vez; as fontes trocam dentro dele. */
  const motor = useRef<ReturnType<typeof criarMotor> | null>(null)

  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const m = criarMotor(el, setas.current!)
    motor.current = m
    // No óculos, olhar fixo para a placa de um cômodo vizinho leva até ele.
    m.aoFixar = (alvo) => aoNavegarRef.current?.(alvo)
    return () => {
      sairTelaCheia()
      m.destruir()
      motor.current = null
    }
  }, [])

  const tipo = fonte.tipo
  const nome = fonte.tipo === '360' ? fonte.slug : fonte.nome

  // Troca de fonte: monta a cena nova e só então tira a anterior (sem tela preta no meio).
  useEffect(() => {
    const m = motor.current
    if (!m) return
    let vivo = true
    setCarregando(true)
    const p = tipo === '360' ? ponto360(nome) : undefined
    setPonto(p)
    const montar =
      tipo === '360'
        ? criarCubo360(nome).then((g) => ({ g, olho: OLHO, yaw: m.yawDeChegada ?? p?.yaw ?? 0 }))
        : criarTelaCurva(nome).then((g) => ({ g, olho: alturaTela(nome) / 2, yaw: 0 }))
    montar
      .then(({ g, olho, yaw }) => {
        if (!vivo) return descartar(g)
        m.trocar(g, olho, yaw, p?.adj ?? [], tipo === 'tela')
        setCarregando(false)
      })
      .catch((e) => {
        console.error(e)
        if (vivo) setCarregando(false)
      })
    return () => {
      vivo = false
    }
  }, [tipo, nome])

  /** Tela cheia e permissão do giroscópio saem DESTE toque, antes de qualquer await. */
  async function entrarOculos() {
    const m = motor.current
    if (!m) return
    entrarTelaCheia()
    giroAntes.current = giroscopio
    let ok = giroscopio
    if (!ok) {
      try {
        const pedir = (DeviceOrientationEvent as unknown as PermissaoIOS).requestPermission
        if (pedir && (await pedir()) !== 'granted') throw new Error('negado')
        ok = await m.giroscopio(true)
      } catch {
        ok = false
      }
    }
    if (!ok) {
      sairTelaCheia()
      setSemGiroscopio(true)
      return
    }
    setGiroscopio(true)
    m.oculos(true)
    setOculos(true)
  }

  function sairOculos() {
    const m = motor.current
    sairTelaCheia()
    m?.oculos(false)
    if (m && !giroAntes.current) {
      m.giroscopio(false)
      setGiroscopio(false)
    }
    setOculos(false)
  }

  useEffect(() => {
    if (!oculos) return
    const ver = () => setDeitado(!emPe())
    ver()
    const aoSairTelaCheia = () => {
      if (!document.fullscreenElement && document.fullscreenEnabled) sairOculos()
    }
    window.addEventListener('resize', ver)
    document.addEventListener('fullscreenchange', aoSairTelaCheia)
    return () => {
      window.removeEventListener('resize', ver)
      document.removeEventListener('fullscreenchange', aoSairTelaCheia)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oculos])

  async function alternarGiroscopio() {
    const m = motor.current
    if (!m) return
    if (giroscopio) {
      m.giroscopio(false)
      setGiroscopio(false)
      return
    }
    try {
      const pedir = (DeviceOrientationEvent as unknown as PermissaoIOS).requestPermission
      if (pedir && (await pedir()) !== 'granted') throw new Error('negado')
      const ok = await m.giroscopio(true)
      setGiroscopio(ok)
      setSemGiroscopio(!ok)
    } catch {
      setSemGiroscopio(true)
    }
  }

  /** Entra no 360 em realidade virtual. Chamada direto do clique: o navegador exige o gesto. */
  function entrarVr() {
    if (fonte.tipo !== '360' || vrRef.current) return
    const sessao = new Tour360VR(
      (slug) => aoNavegarRef.current?.(slug),
      () => {
        vrRef.current = null
        setEmVr(false)
      },
    )
    vrRef.current = sessao
    setEmVr(true)
    sessao.iniciar(fonte.slug).catch((e) => {
      console.error(e)
      vrRef.current = null
      setEmVr(false)
    })
  }

  const celular = typeof window !== 'undefined' && matchMedia('(pointer: coarse)').matches

  return (
    <div ref={caixa} className={`${oculos ? 'fixed inset-0 z-[70]' : 'relative h-full w-full'} touch-none overflow-hidden bg-[#0d0f0e] select-none`}>
      {/* Setas do 360: posicionadas a cada quadro pelo motor (fora do React). */}
      <div ref={setas} className="pointer-events-none absolute inset-0">
        {ponto?.adj.map((a) => (
          <button
            key={a.alvo}
            type="button"
            data-alvo={a.alvo}
            onClick={() => {
              motor.current?.chegarOlhando(a.yaw)
              aoNavegar?.(a.alvo)
            }}
            className="pointer-events-auto absolute top-0 left-0 hidden -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center gap-1.5"
          >
            <span className="grid size-12 place-items-center rounded-full border-2 border-white/90 bg-black/35 shadow-lg backdrop-blur-sm transition hover:scale-110 hover:bg-black/55">
              <svg viewBox="0 0 24 24" className="size-6 fill-none stroke-white stroke-[2.5]" aria-hidden>
                <path d="M12 19V5M5 12l7-7 7 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-white backdrop-blur-sm">
              {ponto360(a.alvo)?.rotulo}
            </span>
          </button>
        ))}
      </div>

      {carregando && (
        <div role="status" className="absolute inset-0 grid place-items-center bg-black/30">
          <span className="size-10 animate-spin rounded-full border-[3px] border-white/15 border-t-white" />
        </div>
      )}

      {emVr && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-[#0d0f0e]/90 px-8 text-center text-white">
          <div>
            <IconeOculos className="mx-auto size-12" />
            <p className="mt-3 text-lg font-bold">Você está no decorado em realidade virtual</p>
            <button type="button" onClick={() => vrRef.current?.sair()} className="mt-5 cursor-pointer rounded-full bg-white/15 px-5 py-2.5 text-xs font-bold">
              Sair da realidade virtual
            </button>
          </div>
        </div>
      )}
      {oculos && (
        <CamadaOculos
          deitado={deitado}
          aoSair={sairOculos}
          dica={tipo === '360' ? 'Olhe fixo para uma seta para ir ao cômodo' : 'Olhe em volta'}
        />
      )}
      <DicaMao
        id="360"
        ativa={!carregando && !oculos}
        alvo={caixa.current}
        titulo="Arraste para olhar em volta"
        linhas={tipo === '360' ? ['Toque nas setas para ir a outro cômodo'] : []}
      />

      {!oculos && (
        <div className="absolute top-3 right-3 flex flex-col items-end gap-2">
          {vrOk && tipo === '360' && (
            <button
              type="button"
              onClick={entrarVr}
              className="flex cursor-pointer items-center gap-2 rounded-full bg-[#c49a6c] px-5 py-3 text-sm font-bold text-[#151816] shadow-lg"
            >
              <IconeOculos className="size-5" />
              Entrar em VR
            </button>
          )}
      <button
        type="button"
        onClick={alternarGiroscopio}
        className={`flex cursor-pointer items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold shadow-lg backdrop-blur-md transition ${
          giroscopio ? 'bg-white text-tinta' : 'bg-black/45 text-white'
        } ${celular && !giroscopio && !semGiroscopio ? 'animate-[pulsar_2s_infinite]' : ''}`}
      >
        <svg viewBox="0 0 24 24" className="size-4 fill-none stroke-current stroke-2" aria-hidden>
          <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
          <path d="M2 9c0-2 1-3.5 2.5-4.5M22 9c0-2-1-3.5-2.5-4.5M2 15c0 2 1 3.5 2.5 4.5M22 15c0 2-1 3.5-2.5 4.5" strokeLinecap="round" />
        </svg>
        {giroscopio ? 'Movendo com o celular' : semGiroscopio ? 'Sem giroscópio: arraste' : 'Mover o celular para olhar'}
      </button>
          {celular && (
            <button
              type="button"
              onClick={entrarOculos}
              className="flex cursor-pointer items-center gap-2 rounded-full bg-black/45 px-4 py-2.5 text-xs font-bold text-white shadow-lg"
            >
              <IconeOculos />
              Óculos VR
            </button>
          )}
        </div>
      )}
    </div>
  )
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

/** O three.js do visor: câmera no centro, arrastar / pinçar / giroscópio, setas projetadas na tela. */
function criarMotor(el: HTMLDivElement, camadaSetas: HTMLDivElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NoToneMapping
  renderer.domElement.style.display = 'block'
  el.prepend(renderer.domElement)

  const cena = new THREE.Scene()
  cena.background = new THREE.Color(0x0d0f0e)
  const camera = new THREE.PerspectiveCamera(CAMPO.inicial, 1, 0.05, 100)
  camera.rotation.order = 'YXZ'
  // Óculos: a mira presa na câmera (a câmera entra na cena) e placas 3D nos cômodos vizinhos.
  const mira = new Mira()
  camera.add(mira.grupo)
  cena.add(camera)
  const placas = new THREE.Group()
  placas.visible = false
  cena.add(placas)
  const fixar = new Fixar()
  let estereo: StereoEffect | null = null
  let emOculos = false
  let fovAntes: number = CAMPO.inicial
  let aoFixar: ((alvo: string) => void) | null = null
  const frente = new THREE.Vector3()
  const dir = new THREE.Vector3()

  let atual: THREE.Object3D | null = null
  let yaw = 0
  let pitch = 0
  let limitePitch = grau(85)
  let adj: { alvo: string; yaw: number }[] = []
  let yawDeChegada: number | null = null
  let inercia = 0

  // Giroscópio
  let orientacao: { alpha: number; beta: number; gamma: number } | null = null
  let usandoGiro = false
  let ajusteYaw: number | null = null
  const qGiro = new THREE.Quaternion()
  const qAjuste = new THREE.Quaternion()
  const eixoY = new THREE.Vector3(0, 1, 0)
  const aoGirar = (e: DeviceOrientationEvent) => {
    if (e.alpha == null || e.beta == null || e.gamma == null) return
    orientacao = { alpha: e.alpha, beta: e.beta, gamma: e.gamma }
  }

  function medir() {
    const w = el.clientWidth
    const h = el.clientHeight
    renderer.setSize(w, h, false)
    renderer.domElement.style.width = `${w}px`
    renderer.domElement.style.height = `${h}px`
    camera.aspect = w / Math.max(1, h)
    camera.updateProjectionMatrix()
  }
  const observador = new ResizeObserver(medir)
  observador.observe(el)
  medir()

  // Arrastar (um dedo / mouse) e pinçar (dois dedos) / roda do mouse para o zoom.
  const toques = new Map<number, { x: number; y: number }>()
  let distPinça = 0
  let ultimoX = 0
  let ultimoT = 0
  const graus_por_px = () => camera.fov / el.clientHeight
  const aoBaixar = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button') || emOculos) return
    el.setPointerCapture(e.pointerId)
    toques.set(e.pointerId, { x: e.clientX, y: e.clientY })
    inercia = 0
    ultimoX = e.clientX
    ultimoT = performance.now()
    if (toques.size === 2) {
      const [a, b] = [...toques.values()]
      distPinça = Math.hypot(a.x - b.x, a.y - b.y)
    }
  }
  const aoMover = (e: PointerEvent) => {
    const t = toques.get(e.pointerId)
    if (!t) return
    if (toques.size === 2) {
      toques.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const [a, b] = [...toques.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (distPinça > 0) zoom(camera.fov * (distPinça / d))
      distPinça = d
      return
    }
    const dx = e.clientX - t.x
    const dy = e.clientY - t.y
    toques.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const k = grau(graus_por_px())
    if (usandoGiro && ajusteYaw != null) ajusteYaw += dx * k
    else {
      yaw += dx * k
      pitch = THREE.MathUtils.clamp(pitch + dy * k, -limiteVertical(), limiteVertical())
    }
    const agora = performance.now()
    inercia = ((e.clientX - ultimoX) * k) / Math.max(8, agora - ultimoT)
    ultimoX = e.clientX
    ultimoT = agora
  }
  const aoSoltar = (e: PointerEvent) => {
    toques.delete(e.pointerId)
    if (toques.size < 2) distPinça = 0
  }
  const aoRodar = (e: WheelEvent) => {
    e.preventDefault()
    zoom(camera.fov * Math.exp(e.deltaY * 0.001))
  }
  function zoom(fov: number) {
    camera.fov = THREE.MathUtils.clamp(fov, CAMPO.min, campoMax)
    camera.updateProjectionMatrix()
    pitch = THREE.MathUtils.clamp(pitch, -limiteVertical(), limiteVertical())
  }
  /** Na tela curva, olhar para cima/baixo só até a borda da foto (cresce com o zoom). */
  const limiteVertical = () => (ehTela ? grau((campoMax - camera.fov) / 2) : limitePitch)
  el.addEventListener('pointerdown', aoBaixar)
  el.addEventListener('pointermove', aoMover)
  el.addEventListener('pointerup', aoSoltar)
  el.addEventListener('pointercancel', aoSoltar)
  el.addEventListener('wheel', aoRodar, { passive: false })

  // Setas: direção no chão um pouco abaixo do horizonte, projetada na tela a cada quadro.
  const v = new THREE.Vector3()
  function posicionarSetas() {
    const botoes = camadaSetas.querySelectorAll<HTMLElement>('[data-alvo]')
    const w = el.clientWidth
    const h = el.clientHeight
    botoes.forEach((b) => {
      const a = adj.find((x) => x.alvo === b.dataset.alvo)
      if (!a) return (b.style.display = 'none')
      const r = grau(a.yaw)
      v.set(Math.sin(r), -0.32, -Math.cos(r)).normalize().multiplyScalar(5).add(camera.position)
      v.project(camera)
      const naFrente = v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15
      b.style.display = naFrente ? 'flex' : 'none'
      if (naFrente) b.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%)`
    })
  }

  /** Na tela curva, o zoom máximo para fora é o que mostra a foto de cima a baixo (sem faixa preta). */
  let campoMax: number = CAMPO.max
  let ehTela = false

  let quadro = 0
  function desenhar() {
    quadro = requestAnimationFrame(desenhar)
    if (usandoGiro && orientacao) {
      quaternionDoCelular(orientacao, anguloDaTela(), qGiro)
      // Na 1ª leitura, o giroscópio assume a vista atual (sem pular para o norte).
      if (ajusteYaw == null) ajusteYaw = yaw - yawDe(qGiro)
      qAjuste.setFromAxisAngle(eixoY, ajusteYaw)
      camera.quaternion.copy(qAjuste).multiply(qGiro)
    } else {
      if (toques.size === 0 && Math.abs(inercia) > 1e-5) {
        yaw += inercia * 16
        inercia *= 0.92
      }
      // A imagem acompanha o dedo: arrastar para baixo olha para cima.
      camera.rotation.set(pitch, yaw, 0, 'YXZ')
    }
    if (emOculos) {
      olharPlacas(performance.now())
      estereo!.render(cena, camera)
    } else {
      renderer.render(cena, camera)
      posicionarSetas()
    }
  }

  /** Direção de uma seta do tour: no chão, um pouco abaixo do horizonte (igual às setas da tela). */
  const direcao = (yawTour: number, v: THREE.Vector3) => {
    const r = grau(yawTour)
    return v.set(Math.sin(r), -0.32, -Math.cos(r)).normalize()
  }

  function montarPlacas() {
    for (const p of [...placas.children] as THREE.Sprite[]) {
      placas.remove(p)
      descartarPlaca(p)
    }
    for (const a of adj) {
      const s = criarPlaca(ponto360(a.alvo)?.rotulo ?? '')
      s.name = a.alvo
      s.position.copy(direcao(a.yaw, dir).multiplyScalar(4)).add(camera.position)
      placas.add(s)
    }
  }

  /** Olhando fixo para uma placa (até ~9° dela), a mira enche e leva ao cômodo. */
  function olharPlacas(agora: number) {
    camera.getWorldDirection(frente)
    let alvo: string | null = null
    for (const a of adj) if (frente.angleTo(direcao(a.yaw, dir)) < grau(9)) alvo = a.alvo
    const { progresso, confirmou } = fixar.atualizar(alvo, agora)
    mira.definir(progresso)
    for (const p of placas.children) p.scale.setScalar(p.name === alvo ? 1.2 : 1).multiply(new THREE.Vector3(1.1, (1.1 * 300) / 512, 1))
    if (confirmou && alvo) {
      navigator.vibrate?.(20)
      yawDeChegada = adj.find((a) => a.alvo === alvo)!.yaw
      aoFixar?.(alvo)
    }
  }
  desenhar()

  return {
    set aoFixar(f: ((alvo: string) => void) | null) {
      aoFixar = f
    },
    oculos(ligar: boolean) {
      emOculos = ligar
      mira.grupo.visible = ligar
      placas.visible = ligar
      camadaSetas.style.display = ligar ? 'none' : ''
      fixar.zerar()
      if (ligar) {
        estereo ??= new StereoEffect(renderer)
        // Foto 360 não tem profundidade: os dois olhos veem igual (sem "olho vesgo").
        estereo.setEyeSeparation(0)
        fovAntes = camera.fov
        camera.fov = 85
      } else camera.fov = fovAntes
      camera.updateProjectionMatrix()
    },
    get yawDeChegada() {
      return yawDeChegada
    },
    /** Ao passar por uma seta, chega no outro ponto olhando para onde andou. */
    chegarOlhando(yawTour: number) {
      yawDeChegada = yawTour
    },
    trocar(g: THREE.Object3D, olho: number, yawTour: number, vizinhos: typeof adj, tela: boolean) {
      if (atual) {
        cena.remove(atual)
        descartar(atual)
      }
      atual = g
      cena.add(g)
      adj = vizinhos
      camera.position.set(0, olho, 0)
      montarPlacas()
      fixar.zerar()
      if (tela) {
        // Altura da tela vista do centro: 2·atan((h/2)/R). O olho fica no meio dela.
        campoMax = THREE.MathUtils.radToDeg(2 * Math.atan(olho / RAIO_TELA)) * 0.97
        ehTela = true
      } else {
        ehTela = false
        campoMax = CAMPO.max
        limitePitch = grau(85)
      }
      if (!emOculos) zoom(tela ? campoMax : CAMPO.inicial)
      // Convenção do tour: yaw positivo = à direita; no three.js, girar à direita é rotation.y negativo.
      const alvo = -grau(yawTour)
      if (usandoGiro && ajusteYaw != null) ajusteYaw += alvo - yawDe(camera.quaternion)
      yaw = alvo
      pitch = 0
      inercia = 0
      yawDeChegada = null
    },
    async giroscopio(ligar: boolean) {
      if (!ligar) {
        usandoGiro = false
        window.removeEventListener('deviceorientation', aoGirar)
        // Continua de onde o celular estava apontando.
        yaw = yawDe(camera.quaternion)
        pitch = 0
        return false
      }
      orientacao = null
      ajusteYaw = null
      window.addEventListener('deviceorientation', aoGirar)
      // Se em 1 s nenhuma leitura chegar, o aparelho não tem giroscópio (ou o navegador bloqueou).
      const ok = await new Promise<boolean>((fim) => {
        const t0 = performance.now()
        const ver = () => (orientacao ? fim(true) : performance.now() - t0 > 1000 ? fim(false) : setTimeout(ver, 50))
        ver()
      })
      usandoGiro = ok
      if (!ok) window.removeEventListener('deviceorientation', aoGirar)
      return ok
    },
    destruir() {
      cancelAnimationFrame(quadro)
      observador.disconnect()
      window.removeEventListener('deviceorientation', aoGirar)
      el.removeEventListener('pointerdown', aoBaixar)
      el.removeEventListener('pointermove', aoMover)
      el.removeEventListener('pointerup', aoSoltar)
      el.removeEventListener('pointercancel', aoSoltar)
      el.removeEventListener('wheel', aoRodar)
      if (atual) descartar(atual)
      for (const p of placas.children as THREE.Sprite[]) descartarPlaca(p)
      mira.descartar()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
