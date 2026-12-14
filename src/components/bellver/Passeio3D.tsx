import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { StereoEffect } from 'three/examples/jsm/effects/StereoEffect.js'
import { montarApartamento } from '../../lib/bellverApto'
import { CORTE_PLANTA, esconderPisados, pisaveis, type Cena3D, type Pisavel, type Ponto } from '../../lib/bellverCena'
import { ambienteLazer, ambientesLazer, montarLazer } from '../../lib/bellverLazer'
import { anguloDaTela, ligarGiroscopio, quaternionDoCelular, rumoDe, yawDe, type Orientacao } from '../../lib/giroscopio'
import { RaPropria, suportaRaPropria, type EstadoRa, type PosicaoRa } from '../../lib/raPropria'
import { PasseioVR, suportaVR, type CenaVR } from '../../lib/passeioVR'
import { NO_OCULOS_VR } from '../../lib/vrComum'
import { DicaMao, jaViu } from './DicaMao'
import { criarMarcadorChao, emPe, entrarTelaCheia, Fixar, Mira, sairTelaCheia } from '../../lib/oculos'
import { abrirCameraAngular, campoVertical, ouvirPassos, pedirSensores, type CameraAberta } from '../../lib/raCameraAngular'

/*
 * Passeio em 3D pelo Bellver (o modelo, não fotos): a pessoa anda por dentro, na altura dos olhos.
 * - Andar: joystick (ou WASD), arrastar para olhar ou mover o celular (giroscópio), tocar no chão para ir até lá.
 *   Paredes e móveis barram o passo.
 * - Maquete: o modelo inteiro visto de cima, sem o forro, girando com o dedo.
 * - Planta: vista de cima com as paredes cortadas a `CORTE_PLANTA` do chão (como no desenho de arquitetura),
 *   tampa cinza no corte e móveis em 3D.
 */

export type TipoCena = 'apartamento' | 'apartamento-b' | 'lazer'
export type ModoPasseio = 'andar' | 'maquete' | 'planta'

const OLHOS = 1.6
/** Na RA, a altura do celular na mão (o piso de verdade fica nessa distância abaixo). */
const OLHOS_RA = 1.45
/** Quanto anda cada passo de verdade. */
const PASSO = 0.7
const VELOCIDADE = 1.5
/** ?ao na URL: sombra de contato sempre ligada (para conferir em máquina lenta). */
const AO_SEMPRE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('ao')
/**
 * Campo de visão vertical máximo do 3D na RA. A ultra-angular chega a ~110° em pé: desenhado assim, o
 * apartamento fica esticado nas bordas e qualquer passo parece uma corrida. Acima disso, o vídeo é
 * ampliado (recortado no centro) para continuar casando com o 3D.
 */
const CAMPO_RA_MAX = 78
const grau = THREE.MathUtils.degToRad
/**
 * Celular (toque): perfil leve. A tela do Android tem 2,6–3,5× de densidade e a placa de vídeo é bem
 * mais fraca: sem sombra de contato (GTAO), sombra mais simples, menos luzes e resolução mais baixa.
 * O ganho é grande e a diferença na tela pequena quase não aparece.
 */
const CELULAR = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
const RES_MAX = CELULAR ? 1.25 : 1.75
const RES_MAX_RA = CELULAR ? 1 : 1.5
const RES_MIN = CELULAR ? 0.6 : 0.75
const N_LUZES = CELULAR ? 2 : 4
const BASE = import.meta.env.BASE_URL

/**
 * A cena é montada uma vez por visita e reaproveitada (trocar de aba não refaz tudo). No lazer, cada
 * ambiente é uma cena própria, só com ele.
 */
const cenas: Record<string, Promise<Cena3D>> = {}
export const carregarCena = (tipo: TipoCena, ambiente?: string) => {
  const amb = ambienteLazer(ambiente).id
  const chave = tipo === 'lazer' ? 'lazer:' + amb : tipo
  return (cenas[chave] ??= tipo === 'lazer' ? montarLazer(amb) : montarApartamento(tipo === 'apartamento-b' ? 'b' : 'a'))
}

/**
 * Ambientes em sequência para a VR (A / X depois do último cômodo leva ao próximo): as duas plantas do
 * apartamento, ou os espaços da área de lazer, um depois do outro.
 */
const sequenciaVR = (tipo: TipoCena): { tipo: TipoCena; ambiente?: string; nome: string }[] =>
  tipo === 'lazer'
    ? ambientesLazer.map((a) => ({ tipo, ambiente: a.id, nome: `Lazer · ${a.nome}` }))
    : [
        { tipo: 'apartamento', nome: 'Apartamento · Planta A' },
        { tipo: 'apartamento-b', nome: 'Apartamento · Planta B' },
      ]

let paisagem: Promise<THREE.Texture> | null = null
const carregarPaisagem = () =>
  (paisagem ??= new THREE.TextureLoader().loadAsync(`${BASE}ambiente/paisagem.jpg`).then((t) => {
    t.mapping = THREE.EquirectangularReflectionMapping
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }))

type Props = {
  tipo: TipoCena
  /** Ponto (cômodo) onde a pessoa está: muda por fora (lista de cômodos) ou por dentro (andando não muda). */
  ponto?: string
  modo: ModoPasseio
  aoCarregar?: (pontos: Ponto[]) => void
  /** Andando, entrou em outro cômodo (para marcar na lista de cômodos, sem teleportar). */
  aoComodo?: (id: string) => void
  /** Preenchido pelo passeio: entra na RA (o botão fica fora, na barra de baixo). */
  entrarRaRef?: MutableRefObject<(() => void) | null>
  /** A RA está abrindo (câmera e sensores): para o botão de fora mostrar que está carregando. */
  aoAbrindoRa?: (sim: boolean) => void
}

export function Passeio3D({ tipo, ponto, modo, aoCarregar, aoComodo, entrarRaRef, aoAbrindoRa }: Props) {
  // No lazer, o ponto escolhido é o ambiente (cada um é uma cena só dele).
  const ambiente = tipo === 'lazer' ? ambienteLazer(ponto).id : undefined
  const caixa = useRef<HTMLDivElement>(null)
  const alavanca = useRef<HTMLDivElement>(null)
  const motor = useRef<Motor | null>(null)
  const [pronto, setPronto] = useState(false)
  const [giro, setGiro] = useState<'desligado' | 'ligado' | 'sem'>('desligado')
  const video = useRef<HTMLVideoElement>(null)
  const [ra, setRa] = useState<'fora' | 'abrindo' | 'dentro'>('fora')
  const [aviso, setAviso] = useState('')
  const [erroRa, setErroRa] = useState('')
  const camada = useRef<HTMLDivElement>(null)
  const xrRef = useRef<RaPropria | null>(null)
  const [xrOk, setXrOk] = useState(false)
  const [xr, setXr] = useState<EstadoRa | null>(null)
  const [real, setReal] = useState(false)
  /** Óculos de realidade virtual de verdade (Meta Quest e afins, WebXR "immersive-vr"). */
  const vrRef = useRef<PasseioVR | null>(null)
  const [vrOk, setVrOk] = useState(false)
  const [emVr, setEmVr] = useState(false)
  /** Passos contados na RA (para a pessoa ver que o celular está percebendo a caminhada). */
  const [contados, setContados] = useState(0)
  const [posMapa, setPosMapa] = useState<PosicaoRa | null>(null)
  const [mapa, setMapa] = useState<{ url: string; larg: number; prof: number } | null>(null)
  const [boasVindas, setBoasVindas] = useState(false)
  const [cartao, setCartao] = useState<Ponto | null>(null)
  const [visitados, setVisitados] = useState<string[]>([])
  const [totalComodos, setTotalComodos] = useState(0)
  const tempoCartao = useRef(0)
  /** Chegou num cômodo: mostra o nome e os diferenciais dele e conta a visita. */
  const aoComodoRef = useRef(aoComodo)
  aoComodoRef.current = aoComodo
  const [comodoRa, setComodoRa] = useState('')
  const chegou = (p: Ponto) => {
    aoComodoRef.current?.(p.id)
    setComodoRa(p.id)
    setCartao(p)
    setVisitados((v) => (v.includes(p.id) ? v : [...v, p.id]))
    clearTimeout(tempoCartao.current)
    tempoCartao.current = window.setTimeout(() => setCartao(null), 3000)
  }
  const mostrarBoasVindas = () => {
    setBoasVindas(true)
    window.setTimeout(() => setBoasVindas(false), 3200)
  }
  const [pontosRa, setPontosRa] = useState<Ponto[]>([])
  /** Óculos de celular (VR Box / Cardboard). */
  const [oculos, setOculos] = useState(false)
  const [deitado, setDeitado] = useState(true)
  const [erroOculos, setErroOculos] = useState('')
  const giroAntes = useRef(false)
  /** Primeira visita: o joystick pulsa até a pessoa usá-lo. */
  const [primeiraVez, setPrimeiraVez] = useState(() => !jaViu('joystick'))
  useEffect(() => {
    const el = alavanca.current
    if (!el || !primeiraVez) return
    const usou = () => {
      setPrimeiraVez(false)
      try {
        localStorage.setItem('bellver-dica-joystick', '1')
      } catch {
        /* sem armazenamento */
      }
    }
    el.addEventListener('pointerdown', usou, { once: true })
    return () => el.removeEventListener('pointerdown', usou)
  }, [primeiraVez])

  useEffect(() => {
    suportaRaPropria().then(setXrOk)
    suportaVR().then(setVrOk)
    // Saiu da tela no meio da RA ou da VR: encerra a sessão (câmera e sensores).
    return () => {
      xrRef.current?.sair()
      vrRef.current?.sair()
    }
  }, [])
  const aoCarregarRef = useRef(aoCarregar)
  aoCarregarRef.current = aoCarregar

  useEffect(() => {
    const el = caixa.current
    if (!el) return
    let vivo = true
    const m = new Motor(el, alavanca.current!)
    motor.current = m
    let tempo = 0
    m.aoBater = () => {
      setAviso('Aqui não passa: contorne ou entre pela porta')
      clearTimeout(tempo)
      tempo = window.setTimeout(() => setAviso(''), 1600)
    }
    setPronto(false)
    Promise.all([carregarCena(tipo, ambiente), carregarPaisagem()])
      .then(([cena, fundo]) => {
        if (!vivo) return
        m.usar(cena, fundo)
        m.aoComodo = chegou
        setVisitados([])
        setTotalComodos(cena.pontos.length)
        setPronto(true)
        aoCarregarRef.current?.(cena.pontos)
      })
      .catch(console.error)
    return () => {
      vivo = false
      clearTimeout(tempo)
      m.destruir()
      motor.current = null
      setRa('fora')
    }
  }, [tipo, ambiente])

  useEffect(() => {
    if (!pronto) return
    if (modo !== 'andar' && motor.current?.emRa) {
      motor.current.sairRa()
      setRa('fora')
    }
    motor.current?.modo(modo)
  }, [modo, pronto])

  /** Entra na RA angular. As permissões do iPhone precisam sair DESTE toque, antes de qualquer await. */
  async function entrarRa() {
    const m = motor.current
    if (!m || !video.current) return
    setErroRa('')
    const sensores = pedirSensores()
    setRa('abrindo')
    try {
      const [ok, cam] = await Promise.all([sensores, abrirCameraAngular()])
      if (!ok) {
        cam.stream.getTracks().forEach((t) => t.stop())
        throw new Error('sensores')
      }
      setContados(0)
      m.aoPasso = () => setContados((n) => n + 1)
      await m.entrarRa(video.current, cam)
      setReal(false)
      setMapa(m.cenaAtual?.mapa ?? null)
      m.aoPosicao = setPosMapa
      mostrarBoasVindas()
      setRa('dentro')
    } catch (e) {
      console.error(e)
      setErroRa(
        (e as Error).message === 'sensores'
          ? 'Libere o movimento e a orientação do celular para usar a RA.'
          : 'Não foi possível abrir a câmera. Use o Safari (iPhone) ou o Chrome (Android) e permita a câmera.',
      )
      setRa('fora')
    }
  }

  function sairRa() {
    motor.current?.sairRa()
    setRa('fora')
  }

  /** RA própria com o chão de verdade (WebXR). Chamada direto do toque: o navegador exige o gesto. */
  function entrarRaPropria() {
    const m = motor.current
    const el = camada.current
    const dados = m?.cenaAtual
    if (!m || !el || !dados) return
    setErroRa('')
    el.style.display = 'block'
    const sessao = new RaPropria((e) => {
      setXr(e.fase === 'fim' ? null : e)
      const q = e.comodo ? dados.pontos.find((p) => p.nome === e.comodo) : undefined
      if (q) chegou(q)
      if (e.fase === 'fim') {
        el.style.display = 'none'
        xrRef.current = null
        m.pausado = false
      }
    })
    xrRef.current = sessao
    setReal(false)
    setPontosRa(dados.pontos)
    setMapa(dados.mapa ?? null)
    setPosMapa(null)
    sessao.aoPosicao = setPosMapa
    mostrarBoasVindas()
    m.pausado = true
    const entrada = dados.pontos.find((q) => q.id === 'entrada') ?? dados.pontos[0]
    sessao.iniciar(el, dados, entrada, m.fundoAtual).catch((e) => {
      console.error(e)
      m.pausado = false
      el.style.display = 'none'
      xrRef.current = null
      setXr(null)
      setErroRa('Não foi possível abrir a RA neste aparelho. Atualize o Chrome e o "Google Play Services para RA".')
    })
  }

  /** Entra na realidade virtual (Meta Quest). Chamada direto do clique: o navegador exige o gesto. */
  function entrarVr() {
    const m = motor.current
    const dados = m?.cenaAtual
    if (!m || !dados || vrRef.current) return
    setErroRa('')
    const lista = sequenciaVR(tipo)
    const aqui = Math.max(0, lista.findIndex((c) => c.tipo === tipo && (tipo !== 'lazer' || c.ambiente === ambiente)))
    const sessao = new PasseioVR(
      (e) => {
        if (e.fase === 'dentro' && e.ponto && e.cena === lista[aqui].nome) aoComodoRef.current?.(e.ponto)
        if (e.fase === 'fim') {
          vrRef.current = null
          m.pausado = false
          setEmVr(false)
        }
      },
      (atual: CenaVR) => {
        const i = lista.findIndex((c) => c.nome === atual.nome)
        const prox = lista[(i + 1) % lista.length]
        if (lista.length < 2) return null
        return carregarCena(prox.tipo, prox.ambiente).then((d) => ({ dados: d, nome: prox.nome }))
      },
    )
    vrRef.current = sessao
    m.pausado = true
    setEmVr(true)
    const inicio = m.pontoAtual ?? dados.pontos.find((q) => q.id === 'entrada') ?? dados.pontos[0]
    sessao.iniciar({ dados, nome: lista[aqui].nome }, inicio, m.fundoAtual).catch((e) => {
      console.error(e)
      m.pausado = false
      vrRef.current = null
      setEmVr(false)
      setErroRa('Não foi possível abrir a realidade virtual. Abra este link no navegador do Meta Quest.')
    })
  }

  useEffect(() => {
    if (pronto && ponto) motor.current?.irPara(ponto)
  }, [ponto, pronto])

  // O botão de RA mora na barra de baixo (um só para a pessoa achar). Chamado direto do toque.
  // No navegador do Quest, o botão principal entra na VR (a RA de lá não tem os controles).
  if (entrarRaRef) entrarRaRef.current = pronto ? (NO_OCULOS_VR && vrOk ? entrarVr : xrOk ? entrarRaPropria : entrarRa) : null
  const aoAbrindoRef = useRef(aoAbrindoRa)
  aoAbrindoRef.current = aoAbrindoRa
  useEffect(() => {
    aoAbrindoRef.current?.(ra === 'abrindo')
  }, [ra])

  /** Entra no modo óculos. Tela cheia e permissão do giroscópio saem DESTE toque, antes de qualquer await. */
  async function entrarOculos() {
    const m = motor.current
    if (!m) return
    setErroOculos('')
    entrarTelaCheia()
    giroAntes.current = giro === 'ligado'
    const ok = giro === 'ligado' || (await m.ligarGiroscopio())
    if (!ok) {
      sairTelaCheia()
      setGiro('sem')
      setErroOculos('Este celular não tem giroscópio (ou o navegador bloqueou): o modo óculos precisa dele.')
      return
    }
    setGiro('ligado')
    m.entrarOculos()
    setOculos(true)
  }

  function sairOculos() {
    const m = motor.current
    sairTelaCheia()
    m?.sairOculos()
    if (m && !giroAntes.current) {
      m.desligarGiroscopio()
      setGiro('desligado')
    }
    setOculos(false)
  }

  // Saiu da tela cheia pelo sistema ("voltar" do Android): sai do modo óculos também.
  // De pé, avisa para deitar o celular (no óculos ele fica deitado).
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

  // Saiu da página no meio do óculos: solta a tela cheia e a tela acesa.
  useEffect(() => () => sairTelaCheia(), [])

  async function alternarGiro() {
    const m = motor.current
    if (!m) return
    if (giro === 'ligado') {
      m.desligarGiroscopio()
      setGiro('desligado')
      return
    }
    const ok = await m.ligarGiroscopio()
    setGiro(ok ? 'ligado' : 'sem')
  }

  const andar = modo === 'andar'
  const emRa = ra === 'dentro'
  /** Interface normal do passeio (some na RA e no óculos). */
  const livre = andar && pronto && !emRa && !oculos
  const celular = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  return (
    <div
      ref={caixa}
      className={`${emRa || oculos ? 'fixed inset-0 z-[70]' : 'relative h-full w-full'} touch-none overflow-hidden bg-[#0d0f0e] select-none`}
    >
      {/* Câmera de verdade atrás do 3D (só na RA). */}
      <video ref={video} muted playsInline className={`absolute inset-0 z-0 h-full w-full object-cover ${emRa ? '' : 'hidden'}`} />
      {!pronto && (
        <div role="status" className="absolute inset-0 z-10 grid place-items-center bg-[#0d0f0e]">
          <div className="flex flex-col items-center text-center">
            <span className="size-10 animate-spin rounded-full border-[3px] border-white/15 border-t-[#c49a6c]" />
            <p className="mt-4 text-sm font-medium text-white/70">
              Construindo {tipo === 'lazer' ? 'a área de lazer' : 'o apartamento'} em 3D…
            </p>
          </div>
        </div>
      )}
      {/* Joystick: andar para frente/trás e para os lados. */}
      <div
        ref={alavanca}
        className={`absolute z-10 rounded-full border-2 border-white/40 bg-black/25 backdrop-blur-sm ${
          emRa ? 'bottom-[max(env(safe-area-inset-bottom),1rem)] left-4 size-20 opacity-75' : 'bottom-36 left-5 size-28'
        } ${andar && pronto && !oculos ? '' : 'hidden'} ${primeiraVez && !emRa ? 'animate-[anel_1.6s_ease-out_infinite]' : ''}`}
      >
        <span data-pino className="absolute top-1/2 left-1/2 size-[44%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/85 shadow-lg" />
      </div>
      {emRa && (
        <>
          {contados > 0 && (
            <div className="pointer-events-none absolute bottom-[max(env(safe-area-inset-bottom),1rem)] left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/40 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur-md">
              {contados} {contados === 1 ? 'passo' : 'passos'}
            </div>
          )}
          <div className="absolute top-[max(env(safe-area-inset-top),0.75rem)] right-3 z-10 flex flex-col gap-2">
            <BotaoIcone
              rotulo="Sair da RA"
              claro
              onClick={sairRa}
              icone={<path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />}
            />
            <BotaoIcone
              rotulo={real ? 'Voltar ao decorado' : 'Ver o espaço real'}
              ativo={real}
              onClick={() => {
                motor.current?.verReal(!real)
                setReal(!real)
              }}
              icone={
                <>
                  <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" strokeLinejoin="round" />
                  <circle cx="12" cy="12" r="3" />
                </>
              }
            />
            <BotaoIcone
              rotulo="Recentrar a vista"
              onClick={() => motor.current?.recentrar()}
              icone={
                <>
                  <circle cx="12" cy="12" r="7" />
                  <path d="M12 2v4M12 18v4M2 12h4M18 12h4" strokeLinecap="round" />
                </>
              }
            />
          </div>
        </>
      )}
      <div ref={camada} style={{ display: 'none' }} className="fixed inset-0 z-[80] text-white select-none">
        <p className="pointer-events-none absolute top-[max(env(safe-area-inset-top),0.75rem)] left-1/2 -translate-x-1/2 rounded-full bg-black/40 px-3.5 py-1.5 text-xs font-bold whitespace-nowrap backdrop-blur-md">
          {!xr || xr.fase === 'abrindo' ? 'Abrindo…' : (xr.comodo ?? '—')}
        </p>
        {xr?.travado && <Trava />}
        {cartao && !boasVindas && <CartaoComodo compacto ponto={cartao} visitados={visitados.length} total={totalComodos} />}
        {boasVindas && <BoasVindas compacto apartamento={tipo !== 'lazer'} nome={pontosRa[0]?.nome} />}
        {xr && mapa && posMapa && (
          <Minimapa
            mapa={mapa}
            pos={posMapa}
            pontos={pontosRa}
            atual={comodoRa}
            visitados={visitados}
            aoIr={(q) => {
              xrRef.current?.posicionarEm(q)
              chegou(q)
            }}
          />
        )}
        <div className="absolute inset-x-0 bottom-[max(env(safe-area-inset-bottom),1rem)] flex justify-center gap-2">
          <BotaoIcone
            rotulo="Recomeçar na entrada"
            onClick={() => xrRef.current?.recomecar()}
            icone={<path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4" strokeLinecap="round" strokeLinejoin="round" />}
          />
          <BotaoIcone
            rotulo={real ? 'Voltar ao decorado' : 'Ver o espaço real'}
            ativo={real}
            onClick={() => {
              xrRef.current?.verReal(!real)
              setReal(!real)
            }}
            icone={
              <>
                <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" strokeLinejoin="round" />
                <circle cx="12" cy="12" r="3" />
              </>
            }
          />
          <BotaoIcone rotulo="Sair" claro onClick={() => xrRef.current?.sair()} icone={<path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />} />
        </div>
      </div>
      {aviso && !oculos && (emRa ? <Trava /> : (
        <div className="pointer-events-none absolute top-1/2 left-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-[#b0603a] px-5 py-3 text-sm font-bold text-white shadow-2xl">
          {aviso}
        </div>
      ))}
      {emRa && boasVindas && <BoasVindas compacto apartamento={tipo !== 'lazer'} nome={motor.current?.cenaAtual?.pontos[0]?.nome} />}
      {andar && pronto && !oculos && cartao && !boasVindas && <CartaoComodo compacto={emRa} ponto={cartao} visitados={visitados.length} total={totalComodos} />}
      {emRa && mapa && posMapa && (
        <Minimapa
          mapa={mapa}
          pos={posMapa}
          pontos={motor.current?.cenaAtual?.pontos ?? []}
          atual={comodoRa}
          visitados={visitados}
          aoIr={(q) => motor.current?.irPara(q.id)}
        />
      )}
      {erroRa && (
        <button
          type="button"
          onClick={() => setErroRa('')}
          className="absolute inset-x-6 top-1/3 z-20 cursor-pointer rounded-2xl bg-black/80 px-5 py-4 text-sm font-medium text-white backdrop-blur-md"
        >
          {erroRa}
        </button>
      )}
      {livre && (
        <DicaMao
          id="passeio"
          ativa
          alvo={caixa.current}
          titulo="Arraste para olhar em volta"
          linhas={
            celular
              ? ['Use o joystick para andar', 'Toque no chão para ir até lá']
              : ['Ande com W A S D ou as setas', 'Clique no chão para ir até lá']
          }
        />
      )}
      {livre && (
        <div className="absolute top-28 right-3 z-10 flex flex-col items-end gap-2">
          {vrOk && (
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
          onClick={alternarGiro}
          className={`flex cursor-pointer items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold shadow-lg backdrop-blur-md ${
            giro === 'ligado' ? 'bg-white text-[#151816]' : 'bg-black/45 text-white'
          }`}
        >
          <svg viewBox="0 0 24 24" className="size-4 fill-none stroke-current stroke-2" aria-hidden>
            <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
          </svg>
          {giro === 'ligado' ? 'Movendo com o celular' : giro === 'sem' ? 'Sem giroscópio: arraste' : 'Mover o celular'}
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
      {oculos && <CamadaOculos deitado={deitado} aoSair={sairOculos} />}
      {emVr && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-[#0d0f0e]/90 px-8 text-center text-white">
          <div>
            <IconeOculos className="mx-auto size-12" />
            <p className="mt-3 text-lg font-bold">Você está no apartamento em realidade virtual</p>
            <button
              type="button"
              onClick={() => vrRef.current?.sair()}
              className="mt-5 cursor-pointer rounded-full bg-white/15 px-5 py-2.5 text-xs font-bold"
            >
              Sair da realidade virtual
            </button>
          </div>
        </div>
      )}
      {erroOculos && (
        <button
          type="button"
          onClick={() => setErroOculos('')}
          className="absolute inset-x-6 top-1/3 z-20 cursor-pointer rounded-2xl bg-black/80 px-5 py-4 text-sm font-medium text-white"
        >
          {erroOculos}
        </button>
      )}
    </div>
  )
}

export function IconeOculos({ className = 'size-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} fill-none stroke-current stroke-2`} aria-hidden>
      <path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h15A1.5 1.5 0 0 1 21 8.5v7a1.5 1.5 0 0 1-1.5 1.5h-4l-2-2.5h-3l-2 2.5h-4A1.5 1.5 0 0 1 3 15.5z" strokeLinejoin="round" />
      <circle cx="8" cy="11.5" r="1.6" />
      <circle cx="16" cy="11.5" r="1.6" />
    </svg>
  )
}

/**
 * Por cima da tela dividida: um X pequeno no meio (para quem tira o celular do óculos) e, de pé, o aviso
 * para deitar o celular. Nada mais: dentro do óculos, qualquer texto fica dobrado e fora de foco.
 */
export function CamadaOculos({ deitado, aoSair, dica = 'Olhe fixo para um ponto do chão para andar até lá' }: { deitado: boolean; aoSair: () => void; dica?: string }) {
  const [verDica, setVerDica] = useState(true)
  useEffect(() => {
    const t = window.setTimeout(() => setVerDica(false), 6000)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="pointer-events-none absolute inset-0 z-30 text-white">
      {/* Divisória entre os olhos. */}
      <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/15" />
      <button
        type="button"
        onClick={aoSair}
        aria-label="Sair do modo óculos"
        className="pointer-events-auto absolute top-2 left-1/2 grid size-9 -translate-x-1/2 cursor-pointer place-items-center rounded-full bg-black/55"
      >
        <svg viewBox="0 0 24 24" className="size-4 fill-none stroke-current stroke-2" aria-hidden>
          <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
        </svg>
      </button>
      {!deitado ? (
        <div className="pointer-events-auto absolute inset-0 grid place-items-center bg-[#0d0f0e]/95 px-8 text-center">
          <div>
            <svg viewBox="0 0 48 48" className="mx-auto size-16 animate-[deitar_2s_ease-in-out_infinite] fill-none stroke-white stroke-2" aria-hidden>
              <rect x="16" y="6" width="16" height="36" rx="3" />
              <path d="M22 37h4" strokeLinecap="round" />
            </svg>
            <p className="mt-4 text-lg font-bold">Deite o celular</p>
            <p className="mt-1 text-sm text-white/75">Vire o celular de lado e encaixe no óculos de realidade virtual.</p>
            <button type="button" onClick={aoSair} className="mt-6 cursor-pointer rounded-full bg-white/15 px-5 py-2.5 text-xs font-bold">
              Sair do modo óculos
            </button>
          </div>
        </div>
      ) : (
        verDica && (
          <div className="absolute inset-x-0 bottom-4 grid grid-cols-2">
            {[0, 1].map((i) => (
              <p key={i} className="mx-auto rounded-full bg-black/55 px-3 py-1.5 text-[11px] font-bold">
                {dica}
              </p>
            ))}
          </div>
        )
      )}
    </div>
  )
}

/** Botão redondo só com ícone (RA): pouco espaço tomado da câmera. */
function BotaoIcone({ rotulo, icone, onClick, ativo, claro }: { rotulo: string; icone: ReactNode; onClick: () => void; ativo?: boolean; claro?: boolean }) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      title={rotulo}
      onClick={onClick}
      className={`grid size-10 cursor-pointer place-items-center rounded-full shadow-lg backdrop-blur-md ${
        ativo || claro ? 'bg-white text-[#151816]' : 'bg-black/40 text-white'
      }`}
    >
      <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2" aria-hidden>
        {icone}
      </svg>
    </button>
  )
}

/** Cartão ao entrar num cômodo: nome, diferenciais e quantos ambientes a pessoa já conheceu. Na RA, só o nome. */
function CartaoComodo({ ponto, visitados, total, compacto }: { ponto: Ponto; visitados: number; total: number; compacto?: boolean }) {
  const todos = visitados >= total && total > 0
  if (compacto)
    return (
      <p className="pointer-events-none absolute top-[max(env(safe-area-inset-top),0.75rem)] left-1/2 z-20 -translate-x-1/2 animate-[surgir_0.35s_ease-out] rounded-full bg-black/55 px-3.5 py-1.5 text-xs font-bold whitespace-nowrap text-white backdrop-blur-md">
        {ponto.nome}
      </p>
    )
  return (
    <div className="pointer-events-none absolute inset-x-4 bottom-[17.5rem] z-20 mx-auto max-w-sm animate-[surgir_0.35s_ease-out] rounded-3xl bg-black/70 px-5 py-4 text-white shadow-2xl backdrop-blur-md">
      <div className="flex items-center justify-between gap-3">
        <p className="text-base font-bold">{ponto.nome}</p>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${todos ? 'bg-[#c49a6c] text-[#151816]' : 'bg-white/15'}`}>
          {todos ? 'Você conheceu tudo!' : `${visitados} de ${total} ambientes`}
        </span>
      </div>
      {ponto.info && <p className="mt-1.5 text-xs leading-relaxed text-white/85">{ponto.info}</p>}
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/15">
        <div className="h-full rounded-full bg-[#c49a6c] transition-all duration-700" style={{ width: `${(100 * visitados) / Math.max(1, total)}%` }} />
      </div>
    </div>
  )
}

/** Borda vermelha e aviso: encostou numa parede ou num móvel (a pessoa fica travada ali). */
function Trava() {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 shadow-[inset_0_0_60px_14px_rgba(176,40,20,0.6)]">
      <p className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/50 px-3 py-1.5 text-[11px] font-bold whitespace-nowrap text-white">
        Parede · use a porta
      </p>
    </div>
  )
}

function BoasVindas({ apartamento, nome, compacto }: { apartamento: boolean; nome?: string; compacto?: boolean }) {
  if (compacto)
    return (
      <p className="pointer-events-none absolute top-1/3 left-1/2 z-20 -translate-x-1/2 rounded-full bg-black/50 px-4 py-2 text-xs font-bold whitespace-nowrap text-white backdrop-blur-md">
        Ande de verdade · só as paredes barram
      </p>
    )
  return (
    <div className="pointer-events-none absolute inset-x-6 top-1/4 z-20 mx-auto max-w-sm rounded-3xl bg-black/70 px-6 py-5 text-center text-white backdrop-blur-md">
      <p className="text-lg font-bold">{apartamento ? 'Você está na entrada do apartamento' : `Você está em: ${nome ?? 'área de lazer'}`}</p>
      <p className="mt-1.5 text-xs text-white/80">
        Ande de verdade. Só as paredes barram: móveis você atravessa (eles somem enquanto você passa). Para mudar de cômodo, use as portas.
      </p>
    </div>
  )
}

type Mapa = { url: string; larg: number; prof: number }

/**
 * Minimapa: a planta com a pessoa (ponto) e para onde ela olha (seta). Tocou nele, abre grande, com um
 * ponto em cada cômodo: tocou num ponto, a RA leva a pessoa para lá (já virada para a vista do cômodo).
 */
function Minimapa({
  mapa,
  pos,
  pontos,
  atual,
  visitados,
  aoIr,
}: {
  mapa: Mapa
  pos: PosicaoRa
  pontos: Ponto[]
  atual: string
  visitados: string[]
  aoIr: (p: Ponto) => void
}) {
  const [aberto, setAberto] = useState(false)
  // Um ponto por cômodo (alguns cômodos têm mais de um ponto de vista).
  const comodos = pontos.filter((q, i, l) => l.findIndex((o) => o.nome === q.nome) === i)
  if (!aberto)
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-label="Abrir a planta para ir a outro cômodo"
        className="absolute top-[max(env(safe-area-inset-top),0.75rem)] left-3 z-20 w-24 cursor-pointer overflow-hidden rounded-xl border border-white/30 bg-white/70 p-0.5 shadow-lg"
      >
        <Planta mapa={mapa} pos={pos} />
        {/* Mostra que dá para tocar. */}
        <span className="absolute right-1 bottom-1 grid size-5 place-items-center rounded-full bg-[#151816]/80 text-white">
          <svg viewBox="0 0 24 24" className="size-3 fill-none stroke-current stroke-[2.5]" aria-hidden>
            <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>
    )
  return (
    <div
      className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-black/70 p-4 text-white animate-[surgir_0.25s_ease-out]"
      onClick={() => setAberto(false)}
    >
      <div className="flex w-[min(92vw,30rem)] items-center justify-between">
        <p className="text-sm font-bold">Toque num cômodo para ir até lá</p>
        <button
          type="button"
          onClick={() => setAberto(false)}
          aria-label="Fechar a planta"
          className="grid size-9 cursor-pointer place-items-center rounded-full bg-white/15"
        >
          <svg viewBox="0 0 24 24" className="size-4 fill-none stroke-current stroke-2" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div
        className="overflow-hidden rounded-2xl bg-white p-1 shadow-2xl"
        // Cabe na tela de pé e deitada.
        style={{ width: `min(92vw, 30rem, ${((68 * mapa.larg) / mapa.prof).toFixed(1)}vh)` }}
        onClick={(e) => e.stopPropagation()}
      >
        <Planta mapa={mapa} pos={pos} grande>
          {comodos.map((q) => {
            const u = ((q.cx ?? q.x) + mapa.larg / 2) / mapa.larg
            const v = ((q.cz ?? q.z) + mapa.prof / 2) / mapa.prof
            const aqui = q.id === atual || pontos.find((o) => o.id === atual)?.nome === q.nome
            const foi = visitados.some((id) => pontos.find((o) => o.id === id)?.nome === q.nome)
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => {
                  aoIr(q)
                  setAberto(false)
                }}
                className="absolute flex -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center gap-0.5"
                style={{ left: `${u * 100}%`, top: `${v * 100}%` }}
              >
                <span
                  className={`grid size-7 place-items-center rounded-full border-2 border-white shadow-lg ${
                    aqui ? 'bg-[#c49a6c]' : foi ? 'bg-[#151816]' : 'bg-[#151816]/70'
                  }`}
                >
                  {foi && !aqui ? (
                    <svg viewBox="0 0 24 24" className="size-3.5 fill-none stroke-white stroke-[3]" aria-hidden>
                      <path d="m5 12 5 5L20 7" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : (
                    <span className="size-2 rounded-full bg-white" />
                  )}
                </span>
                <span className="rounded-full bg-[#151816]/85 px-1.5 py-0.5 text-[9px] leading-none font-bold whitespace-nowrap text-white">
                  {q.nome}
                </span>
              </button>
            )
          })}
        </Planta>
      </div>
      <p className="text-[11px] text-white/60">
        {comodos.filter((q) => visitados.some((id) => pontos.find((o) => o.id === id)?.nome === q.nome)).length} de {comodos.length} cômodos
        visitados
      </p>
    </div>
  )
}

/** A imagem da planta com a pessoa: ponto e seta para onde ela olha. */
function Planta({ mapa, pos, grande, children }: { mapa: Mapa; pos: PosicaoRa; grande?: boolean; children?: ReactNode }) {
  const u = (pos.x + mapa.larg / 2) / mapa.larg
  const v = (pos.z + mapa.prof / 2) / mapa.prof
  return (
    <div className="relative" style={{ aspectRatio: `${mapa.larg} / ${mapa.prof}` }}>
      <img src={mapa.url} alt="" className="absolute inset-0 h-full w-full" />
      {children}
      <span
        className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 ${grande ? 'size-6' : 'size-4'}`}
        style={{ left: `${u * 100}%`, top: `${v * 100}%`, transform: `translate(-50%, -50%) rotate(${pos.rumo}deg)` }}
      >
        <span className="absolute inset-0 rounded-full bg-[#c49a6c] ring-2 ring-white" />
        <span className="absolute -top-2 left-1/2 h-0 w-0 -translate-x-1/2 border-x-[5px] border-b-[8px] border-x-transparent border-b-[#c49a6c]" />
      </span>
    </div>
  )
}

/**
 * Contorno (x0, z0, x1, z1, no sistema do móvel) de onde o plano da planta 3D corta o móvel: os pontos em
 * que os triângulos atravessam `CORTE_PLANTA`. Sem corte (móvel baixo ou todo acima), null.
 */
function secaoDoMovel(o: THREE.Object3D): [number, number, number, number, number] | null {
  o.updateMatrixWorld(true)
  const paraMovel = o.matrixWorld.clone().invert()
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const p = new THREE.Vector3()
  let x0 = Infinity
  let z0 = Infinity
  let x1 = -Infinity
  let z1 = -Infinity
  let y = 0
  const caixa = new THREE.Box3()
  o.traverse((f) => {
    const m = f as THREE.Mesh
    if (!m.isMesh) return
    caixa.setFromObject(m)
    if (caixa.min.y >= CORTE_PLANTA || caixa.max.y <= CORTE_PLANTA) return
    const pos = m.geometry.getAttribute('position')
    const idx = m.geometry.getIndex()
    const n = idx ? idx.count : pos.count
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    for (let t = 0; t + 2 < n; t += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k).applyMatrix4(m.matrixWorld)
      for (let k = 0; k < 3; k++) {
        a.copy(v[k])
        b.copy(v[(k + 1) % 3])
        if ((a.y - CORTE_PLANTA) * (b.y - CORTE_PLANTA) > 0 || a.y === b.y) continue
        p.lerpVectors(a, b, (CORTE_PLANTA - a.y) / (b.y - a.y)).applyMatrix4(paraMovel)
        if (p.x < x0) x0 = p.x
        if (p.x > x1) x1 = p.x
        if (p.z < z0) z0 = p.z
        if (p.z > z1) z1 = p.z
        y = p.y
      }
    }
  })
  return x1 - x0 > 0.03 && z1 - z0 > 0.03 ? [x0, z0, x1, z1, y] : null
}

/** O three.js do passeio. */
class Motor {
  private renderer: THREE.WebGLRenderer
  private cena3d = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(70, 1, 0.05, 400)
  private orbita: OrbitControls
  private sol = new THREE.DirectionalLight('#fff1dc', 2.4)
  private ceu = new THREE.HemisphereLight('#dfe9f2', '#8a7a68', 0.35)
  private cena: Cena3D | null = null
  private fundo: THREE.Texture | null = null
  private fundoMaquete = new THREE.Color('#2b302c')
  /** Planta 3D: o plano que corta as paredes e a tampa cinza do corte (feita a cada cena). */
  private corte = new THREE.Plane(new THREE.Vector3(0, -1, 0), CORTE_PLANTA)
  private tampa: THREE.Group | null = null
  private modoAtual: ModoPasseio = 'andar'
  private pos = new THREE.Vector2(0, 0)
  private yaw = 0
  private pitch = 0
  private alvo: THREE.Vector2 | null = null
  private teclas = new Set<string>()
  private stick = new THREE.Vector2()
  private orientacao: Orientacao | null = null
  private desligarGiro: (() => void) | null = null
  private ajusteYaw: number | null = null
  private quadro = 0
  private ultimo = performance.now()
  private observador: ResizeObserver
  private limpar: (() => void)[] = []
  get cenaAtual() {
    return this.cena
  }
  get pontoAtual() {
    return this.ultimoPonto
  }
  aoPosicao: ((p: PosicaoRa) => void) | null = null
  private ultimoMapa = 0
  /** Entrou em outro cômodo (o ponto mais perto): para o cartão do cômodo. */
  aoComodo: ((p: Ponto) => void) | null = null
  private comodoAtual = ''
  private ultimoComodo = 0
  // RA angular
  emRa = false
  /** Na RA própria (WebXR) o passeio não desenha: o celular fica só com a cena da RA. */
  pausado = false
  aoBater: (() => void) | null = null
  /** Contou um passo de verdade (RA). */
  aoPasso: (() => void) | null = null
  private video: HTMLVideoElement | null = null
  private camera_: CameraAberta | null = null
  /** Velocidade atual (m/s, no plano): acelera e freia suave, sem trancos. */
  private vel = new THREE.Vector2()
  /** Ritmo dos passos de verdade: velocidade estimada pela cadência e a hora do último passo. */
  private velPassos = 0
  private ultimoPasso = 0
  /** Câmera desenhada (persegue a posição lógica): tira o "degrau" de cada quadro. */
  private camPos = new THREE.Vector3()
  private qSuave = new THREE.Quaternion()
  private primeiroQuadro = true
  // Resolução adaptável: mantém a caminhada fluida em celular mais fraco.
  private resolucao = Math.min(devicePixelRatio, RES_MAX)
  private resMax = Math.min(devicePixelRatio, RES_MAX)
  private mediaQuadro = 16
  private ultimaRes = 0
  private desligarPassos: (() => void) | null = null
  /** Quanto tempo depois do último passo a pessoa ainda está andando (acompanha a cadência). */
  private janelaPasso = 800
  /** Móveis e objetos no chão: não barram, somem enquanto a pessoa está sobre eles. */
  private pisados: Pisavel[] = []
  private ultimoPonto: Ponto | null = null
  private ultimaBatida = 0

  private el: HTMLDivElement
  private alavanca: HTMLDivElement
  /**
   * Realismo: sombra de contato (GTAO) nos cantos, rodapés e debaixo dos móveis, como nas fotos do
   * decorado. Sai sozinho se o aparelho não aguenta (e na RA, que desenha por cima da câmera).
   */
  private composer: EffectComposer
  private ao: GTAOPass
  private comAo = !CELULAR || AO_SEMPRE
  private lentoDesde = 0
  /** Luz quente dos spots (3000 K): poucas luzes que vão para os cômodos mais perto de quem anda. */
  private luzes: THREE.PointLight[] = []
  private ultimaLuz = 0
  /** Óculos de celular: tela dividida, a cabeça (giroscópio) olha e o olhar fixo no chão anda. */
  emOculos = false
  private estereo: StereoEffect | null = null
  private mira = new Mira()
  private marcador = criarMarcadorChao()
  private fixar = new Fixar()
  private ultimaMira = 0
  private miraChao: THREE.Vector3 | null = null
  private ancora: THREE.Vector3 | null = null
  private idAncora = 0
  private raio = new THREE.Raycaster()

  constructor(el: HTMLDivElement, alavanca: HTMLDivElement) {
    this.el = el
    this.alavanca = alavanca
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(this.resolucao)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.toneMappingExposure = 1
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = CELULAR ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap
    // A cena é parada: a sombra é calculada uma vez.
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.domElement.style.display = 'block'
    // Por cima do vídeo da câmera (RA).
    this.renderer.domElement.style.position = 'absolute'
    this.renderer.domElement.style.inset = '0'
    this.renderer.domElement.style.zIndex = '1'
    el.prepend(this.renderer.domElement)

    this.camera.rotation.order = 'YXZ'
    // A mira vai presa na câmera (aparece nos dois olhos); para isso a câmera entra na cena.
    this.camera.add(this.mira.grupo)
    this.cena3d.add(this.camera, this.marcador)
    this.raio.far = 12
    this.sol.castShadow = true
    this.sol.shadow.mapSize.setScalar(CELULAR ? 1024 : 2048)
    this.sol.shadow.bias = -0.0004
    this.sol.shadow.normalBias = 0.03
    this.cena3d.add(this.sol, this.sol.target, this.ceu)
    for (let i = 0; i < N_LUZES; i++) {
      const l = new THREE.PointLight('#ffe9d2', 0, 7, 1.6)
      l.visible = false
      this.luzes.push(l)
      this.cena3d.add(l)
    }

    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.cena3d, this.camera))
    this.ao = new GTAOPass(this.cena3d, this.camera, 512, 512)
    this.ao.updateGtaoMaterial({ radius: 0.3, distanceExponent: 1, thickness: 1, scale: 1, samples: 16 })
    this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 8, rings: 2, samples: 16 })
    this.ao.blendIntensity = 0.85
    // Vidros, cortinas e fumê não entram na conta (senão a janela "escurece").
    const ocultar = (this.ao as unknown as { _overrideVisibility: () => void })._overrideVisibility.bind(this.ao)
    const cache = (this.ao as unknown as { _visibilityCache: THREE.Object3D[] })._visibilityCache
    ;(this.ao as unknown as { _overrideVisibility: () => void })._overrideVisibility = () => {
      ocultar()
      this.cena3d.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined
        if (o.visible && m && !Array.isArray(m) && m.transparent && !m.depthWrite) {
          o.visible = false
          cache.push(o)
        }
      })
    }
    this.composer.addPass(this.ao)
    this.composer.addPass(new OutputPass())

    this.orbita = new OrbitControls(this.camera, this.renderer.domElement)
    this.orbita.enableDamping = true
    this.orbita.maxPolarAngle = grau(82)
    this.orbita.enabled = false

    this.observador = new ResizeObserver(() => this.medir())
    this.observador.observe(el)
    this.medir()
    this.eventos()
    this.desenhar()
  }

  usar(cena: Cena3D, fundo: THREE.Texture) {
    this.cena = cena
    this.cena3d.add(cena.grupo)
    this.pisados = pisaveis(cena.grupo)
    this.fundo = fundo
    this.cena3d.background = fundo
    this.cena3d.backgroundIntensity = cena.externo ? 1 : 1.25
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    // Por dentro, a luz de uma sala gerada em código (nada para baixar); por fora, a do céu da paisagem.
    this.cena3d.environment = (cena.externo ? pmrem.fromEquirectangular(fundo) : pmrem.fromScene(new RoomEnvironment(), 0.04)).texture
    pmrem.dispose()
    this.cena3d.environmentIntensity = cena.externo ? 0.7 : 0.5
    this.sol.intensity = cena.externo ? 2.6 : 2.4
    for (const l of this.luzes) {
      l.visible = !cena.externo
      l.intensity = cena.externo ? 0 : 2.4
    }
    // Sombra: a câmera da luz cobre a cena inteira.
    const r = cena.raio
    this.sol.position.copy(cena.sol).multiplyScalar(r * 2).add(cena.centro)
    this.sol.target.position.copy(cena.centro)
    const s = this.sol.shadow.camera
    s.left = s.bottom = -r
    s.right = s.top = r
    s.near = 0.5
    s.far = r * 4
    s.updateProjectionMatrix()
    this.renderer.shadowMap.needsUpdate = true
    // O primeiro cômodo fica pronto para quando a pessoa for andar, sem sair da maquete ou da planta.
    const modo = this.modoAtual
    this.irPara(cena.pontos[0].id)
    this.montarTampa()
    this.modo(modo)
  }

  /**
   * Tampa do corte da planta 3D: um retângulo cinza em cima de cada parede cortada e uma tampa clara em
   * cima de cada móvel cortado (sem ela, de cima se via o miolo oco do armário).
   */
  private montarTampa() {
    if (this.tampa) {
      this.cena3d.remove(this.tampa)
      this.tampa.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh && m.name === 'tampa-planta') m.geometry.dispose()
      })
      for (const m of new Set(this.tampa.children.map((o) => (o as THREE.Mesh).material as THREE.Material))) m.dispose()
      this.tampa = null
    }
    const c = this.cena
    if (!c || c.externo) return
    const tampa = new THREE.Group()
    tampa.name = 'tampa'
    const cinza = new THREE.MeshBasicMaterial({ color: '#5d615e', toneMapped: false })
    if (c.secao?.length) {
      const y = CORTE_PLANTA - 0.003
      const partes = c.secao.map(([x0, z0, x1, z1]) =>
        new THREE.PlaneGeometry(x1 - x0, z1 - z0)
          .rotateX(-Math.PI / 2)
          .translate((x0 + x1) / 2, y, (z0 + z1) / 2),
      )
      const g = mergeGeometries(partes)
      for (const p of partes) p.dispose()
      if (g) {
        const m = new THREE.Mesh(g, cinza)
        m.name = 'tampa-planta'
        tampa.add(m)
      }
    }
    // Móveis cortados (armários, geladeira, painéis): uma tampa lisa sobre o contorno do corte, no
    // sistema do próprio móvel (gira com ele). Folhagem e luminárias, não.
    const clara = new THREE.MeshBasicMaterial({ color: '#b8b2a8', toneMapped: false })
    for (const { o } of this.pisados) {
      // Árvores e vasos com planta (tronco, folhagem, modelo de uma peça só): o corte não vira tampa.
      let folhagem = false
      o.traverse((f) => {
        const mm = (f as THREE.Mesh).material as THREE.Material | undefined
        if (mm && !Array.isArray(mm) && /tronco|folha|galho|planta|^Modelo$/i.test(mm.name)) folhagem = true
      })
      if (folhagem) continue
      const r = secaoDoMovel(o)
      if (!r || (r[2] - r[0] < 0.12 && r[3] - r[1] < 0.12)) continue
      const [x0, z0, x1, z1, y] = r
      const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y - 0.004, (z0 + z1) / 2)
      const m = new THREE.Mesh(g, clara)
      m.name = 'tampa-planta'
      m.matrixAutoUpdate = false
      m.matrix.copy(o.matrixWorld)
      tampa.add(m)
    }
    tampa.visible = this.modoAtual === 'planta'
    this.tampa = tampa
    this.cena3d.add(tampa)
  }

  modo(m: ModoPasseio) {
    this.modoAtual = m
    const c = this.cena
    if (!c) return
    // Na maquete e na planta, sem forro: dá para ver os cômodos por cima. E todos os móveis à vista.
    for (const t of c.teto) t.visible = m === 'andar'
    if (m !== 'andar') esconderPisados(this.pisados)
    // Planta: tudo acima do corte some (paredes, armários altos, luminárias); a tampa fecha o corte.
    this.renderer.clippingPlanes = m === 'planta' ? [this.corte] : []
    if (this.tampa) this.tampa.visible = m === 'planta'
    // De cima, a paisagem (feita para ser vista na altura dos olhos) vira um chão estranho: fundo neutro.
    this.cena3d.background = m === 'andar' ? this.fundo : this.fundoMaquete
    this.renderer.shadowMap.needsUpdate = true
    this.orbita.enabled = m !== 'andar'
    this.orbita.maxPolarAngle = grau(m === 'planta' ? 50 : 82)
    if (m === 'planta') {
      // De cima, enquadrando a planta inteira (girar e inclinar um pouco continua dando).
      this.camera.fov = 35
      const larg = c.mapa?.larg ?? c.raio * 2
      const prof = c.mapa?.prof ?? c.raio * 2
      const t = Math.tan(grau(this.camera.fov) / 2)
      const dist = Math.max(prof / 2 / t, larg / 2 / (t * Math.max(this.camera.aspect, 0.3))) * 1.08 + CORTE_PLANTA
      this.orbita.target.set(c.centro.x, 0, c.centro.z)
      this.camera.position.set(c.centro.x, dist, c.centro.z + 0.001)
      this.orbita.minDistance = 3
      this.orbita.maxDistance = dist * 1.6
      this.orbita.update()
    } else if (m === 'maquete') {
      this.orbita.target.copy(c.centro)
      this.camera.position.set(c.centro.x + c.raio * 0.55, c.raio * 1.15, c.centro.z + c.raio * 0.95)
      this.camera.fov = 45
      this.orbita.minDistance = 3
      this.orbita.maxDistance = c.raio * 3
      this.orbita.update()
    } else {
      this.camera.fov = 70
    }
    this.camera.updateProjectionMatrix()
  }

  irPara(id: string) {
    const p = this.cena?.pontos.find((x) => x.id === id)
    if (!p) return
    this.ultimoPonto = p
    this.pos.set(p.x, p.z)
    this.vel.set(0, 0)
    this.yaw = -grau(p.yaw)
    this.pitch = grau(p.pitch ?? -5)
    this.alvo = null
    if (this.ajusteYaw != null && this.orientacao) this.ajusteYaw = null
    if (this.modoAtual !== 'andar') this.modo('andar')
  }

  async ligarGiroscopio() {
    const desligar = await ligarGiroscopio((o) => (this.orientacao = o))
    if (!desligar) return false
    this.desligarGiro = desligar
    this.ajusteYaw = null
    return true
  }

  desligarGiroscopio() {
    this.desligarGiro?.()
    this.desligarGiro = null
    this.yaw = yawDe(this.camera.quaternion)
    this.pitch = 0
    this.orientacao = null
  }

  /** Liga o modo óculos (o giroscópio já deve estar ligado). */
  entrarOculos() {
    if (this.modoAtual !== 'andar') this.modo('andar')
    this.emOculos = true
    this.estereo ??= new StereoEffect(this.renderer)
    this.estereo.setEyeSeparation(0.064)
    this.mira.grupo.visible = true
    this.stick.set(0, 0)
    this.alvo = null
    this.fixar.zerar()
    // Um pouco mais aberto: cada olho vê metade da tela.
    this.camera.fov = 80
    this.medir()
  }

  sairOculos() {
    if (!this.emOculos) return
    this.emOculos = false
    this.mira.grupo.visible = false
    this.marcador.visible = false
    this.alvo = null
    this.camera.fov = 70
    this.medir()
  }

  /** Para onde a pessoa olha: um ponto livre do chão vira o destino depois de olhar fixo. */
  private olharNoChao(agora: number) {
    const c = this.cena
    if (!c) return
    // O raio é caro na cena toda: ~8 vezes por segundo basta (a mira enche devagar).
    if (agora - this.ultimaMira > 120) {
      this.ultimaMira = agora
      this.camera.updateMatrixWorld()
      this.raio.setFromCamera(new THREE.Vector2(0, 0), this.camera)
      const hit = this.raio.intersectObject(c.grupo, true).find((h) => h.object.visible && h.object.parent !== this.marcador)
      const ok = hit && hit.point.y < 0.2 && c.pode(hit.point.x, hit.point.z) && Math.hypot(hit.point.x - this.pos.x, hit.point.z - this.pos.y) > 0.5
      this.miraChao = ok ? hit.point.clone() : null
    }
    const p = this.miraChao
    // Andando até o destino: a mira descansa.
    if (this.alvo || !p) {
      this.marcador.visible = !!this.alvo && this.marcador.visible
      this.mira.definir(0)
      this.fixar.atualizar(null, agora)
      if (!this.alvo) this.marcador.visible = false
      return
    }
    // O olho treme um pouco: enquanto fica perto do mesmo ponto, conta como o mesmo lugar.
    if (!this.ancora || this.ancora.distanceTo(p) > 0.45) {
      this.ancora = p.clone()
      this.idAncora++
    }
    const { progresso, confirmou } = this.fixar.atualizar('chao' + this.idAncora, agora)
    this.marcador.visible = true
    this.marcador.position.set(this.ancora.x, 0.02, this.ancora.z)
    this.mira.definir(progresso)
    if (confirmou) {
      this.alvo = new THREE.Vector2(this.ancora.x, this.ancora.z)
      navigator.vibrate?.(20)
    }
  }

  private medir() {
    const w = this.el.clientWidth
    const h = this.el.clientHeight
    // Sem GTAO (celular), o composer não desenha: não refaz os alvos dele a cada mudança de resolução.
    if (this.comAo) {
      this.composer.setPixelRatio(this.resolucao)
      this.composer.setSize(w, h)
    }
    this.renderer.setPixelRatio(this.resolucao)
    this.renderer.setSize(w, h, false)
    this.renderer.domElement.style.width = `${w}px`
    this.renderer.domElement.style.height = `${h}px`
    this.camera.aspect = w / Math.max(1, h)
    // Na RA, o campo de visão é o da lente (como o vídeo aparece na tela), até um limite confortável;
    // passando dele, o vídeo é ampliado na mesma proporção e o 3D continua casando com a imagem.
    if (this.emRa && this.video && this.camera_) {
      const lente = campoVertical(this.video.videoWidth, this.video.videoHeight, { w, h }, this.camera_.campoLongo)
      const fov = Math.min(lente, CAMPO_RA_MAX)
      this.camera.fov = fov
      const zoom = Math.tan(grau(lente / 2)) / Math.tan(grau(fov / 2))
      this.video.style.transform = zoom > 1.001 ? `scale(${zoom.toFixed(4)})` : ''
    }
    this.camera.updateProjectionMatrix()
  }

  /** Liga a RA angular: câmera ao fundo, piso e forro de verdade, giroscópio e passos. */
  async entrarRa(video: HTMLVideoElement, cam: CameraAberta) {
    const c = this.cena
    if (!c) return
    this.video = video
    this.camera_ = cam
    video.srcObject = cam.stream
    await video.play().catch(() => undefined)
    await new Promise<void>((ok) => (video.videoWidth ? ok() : video.addEventListener('loadedmetadata', () => ok(), { once: true })))
    this.emRa = true
    if (c.pontos.some((q) => q.id === 'entrada')) this.irPara('entrada')
    // Girou o celular: a imagem da câmera muda de proporção, o campo de visão acompanha.
    video.onresize = () => this.medir()
    if (this.modoAtual !== 'andar') this.modo('andar')
    // Por dentro do decorado: forro, piso e paisagem continuam (a câmera aparece em "ver o real").
    this.renderer.setClearColor(0x000000, 0)
    this.resMax = Math.min(devicePixelRatio, RES_MAX_RA)
    this.resolucao = this.resMax
    this.renderer.setPixelRatio(this.resolucao)
    this.renderer.shadowMap.needsUpdate = true
    this.orientacao = null
    this.ajusteYaw = null
    this.desligarGiro?.()
    this.desligarGiro = await ligarGiroscopio((o) => (this.orientacao = o), true)
    this.velPassos = 0
    this.desligarPassos = ouvirPassos(() => this.registrarPasso())
    this.medir()
  }

  /** Andar pelos passos de verdade (liga/desliga; o joystick sempre funciona). */
  usarPassos(sim: boolean) {
    this.desligarPassos?.()
    this.desligarPassos = sim && this.emRa ? ouvirPassos(() => this.registrarPasso()) : null
    if (!sim) this.velPassos = 0
  }

  sairRa() {
    if (!this.emRa) return
    this.emRa = false
    this.desligarPassos?.()
    this.desligarPassos = null
    this.camera_?.stream.getTracks().forEach((t) => t.stop())
    this.camera_ = null
    if (this.video) {
      this.video.onresize = null
      this.video.srcObject = null
      this.video.style.transform = ''
    }
    this.verReal(false)
    this.resMax = Math.min(devicePixelRatio, RES_MAX)
    this.resolucao = this.resMax
    this.renderer.setPixelRatio(this.resolucao)
    this.renderer.shadowMap.needsUpdate = true
    this.desligarGiroscopio()
    this.camera.fov = 70
    this.medir()
  }

  /** Mostra a câmera (o lugar de verdade) no lugar do forro e da paisagem; ou volta ao decorado. */
  verReal(sim: boolean) {
    const c = this.cena
    if (!c) return
    for (const o of c.teto) o.visible = !sim
    this.cena3d.background = sim ? null : this.fundo
  }

  get fundoAtual() {
    return this.fundo
  }

  /** A direção para onde o celular aponta agora passa a ser a vista principal do cômodo. */
  recentrar() {
    if (this.ultimoPonto) this.yaw = -grau(this.ultimoPonto.yaw)
    this.ajusteYaw = null
  }

  private bater() {
    const agora = performance.now()
    if (agora - this.ultimaBatida < 1800) return
    this.ultimaBatida = agora
    this.aoBater?.()
    if (this.emRa) navigator.vibrate?.(30)
  }

  private eventos() {
    const tela = this.renderer.domElement
    // Olhar: arrastar na tela. Toque curto no chão: ir até lá.
    let arraste: { id: number; x: number; y: number; t: number; x0: number; y0: number } | null = null
    const baixar = (e: PointerEvent) => {
      if (this.modoAtual !== 'andar' || arraste || this.emOculos) return
      tela.setPointerCapture(e.pointerId)
      arraste = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() }
    }
    const mover = (e: PointerEvent) => {
      if (!arraste || e.pointerId !== arraste.id) return
      const k = grau(this.camera.fov / this.el.clientHeight) * 1.1
      const dx = e.clientX - arraste.x
      const dy = e.clientY - arraste.y
      arraste.x = e.clientX
      arraste.y = e.clientY
      if (this.orientacao && this.ajusteYaw != null) this.ajusteYaw += dx * k
      else {
        this.yaw += dx * k
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * k, -1.2, 1.2)
      }
    }
    const soltar = (e: PointerEvent) => {
      if (!arraste || e.pointerId !== arraste.id) return
      const curto = performance.now() - arraste.t < 250 && Math.hypot(e.clientX - arraste.x0, e.clientY - arraste.y0) < 6
      arraste = null
      if (curto) this.tocar(e.clientX, e.clientY)
    }
    tela.addEventListener('pointerdown', baixar)
    tela.addEventListener('pointermove', mover)
    tela.addEventListener('pointerup', soltar)
    tela.addEventListener('pointercancel', soltar)

    // Joystick.
    const pino = this.alavanca.querySelector<HTMLElement>('[data-pino]')!
    let idStick: number | null = null
    const stick = (e: PointerEvent) => {
      const r = this.alavanca.getBoundingClientRect()
      const v = new THREE.Vector2(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2))
      const max = r.width / 2
      if (v.length() > max) v.setLength(max)
      pino.style.transform = `translate(calc(-50% + ${v.x}px), calc(-50% + ${v.y}px))`
      this.stick.set(v.x / max, v.y / max)
      this.alvo = null
    }
    const stickBaixar = (e: PointerEvent) => {
      e.stopPropagation()
      idStick = e.pointerId
      this.alavanca.setPointerCapture(e.pointerId)
      stick(e)
    }
    const stickMover = (e: PointerEvent) => e.pointerId === idStick && stick(e)
    const stickSoltar = (e: PointerEvent) => {
      if (e.pointerId !== idStick) return
      idStick = null
      this.stick.set(0, 0)
      pino.style.transform = ''
    }
    this.alavanca.addEventListener('pointerdown', stickBaixar)
    this.alavanca.addEventListener('pointermove', stickMover)
    this.alavanca.addEventListener('pointerup', stickSoltar)
    this.alavanca.addEventListener('pointercancel', stickSoltar)

    const tecla = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      if (!['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) return
      if (e.type === 'keydown') this.teclas.add(k)
      else this.teclas.delete(k)
      this.alvo = null
    }
    window.addEventListener('keydown', tecla)
    window.addEventListener('keyup', tecla)
    const soltarTudo = () => {
      this.teclas.clear()
      this.stick.set(0, 0)
    }
    window.addEventListener('blur', soltarTudo)
    document.addEventListener('visibilitychange', soltarTudo)
    this.limpar.push(() => {
      window.removeEventListener('blur', soltarTudo)
      document.removeEventListener('visibilitychange', soltarTudo)
    })

    this.limpar.push(() => {
      window.removeEventListener('keydown', tecla)
      window.removeEventListener('keyup', tecla)
    })
  }

  /** Toque no chão: anda até o ponto tocado. */
  private tocar(x: number, y: number) {
    if (!this.cena) return
    const r = this.renderer.domElement.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera)
    const hit = ray.intersectObject(this.cena.grupo, true).find((h) => h.object.visible)
    if (!hit || hit.point.y > 0.2) return
    this.alvo = new THREE.Vector2(hit.point.x, hit.point.z)
  }

  /** Um passo de verdade: a cadência vira velocidade (andar mais rápido = ir mais rápido). */
  private registrarPasso() {
    const agora = performance.now()
    const intervalo = THREE.MathUtils.clamp((agora - this.ultimoPasso) / 1000, 0.3, 1.1)
    const v = THREE.MathUtils.clamp(PASSO / intervalo, 0.6, 1.5)
    // Primeiro passo depois de parado: começa num ritmo normal.
    const parado = agora - this.ultimoPasso > 1500
    this.velPassos = parado ? 0.9 : this.velPassos * 0.4 + v * 0.6
    // Parou de andar = não veio o passo seguinte no ritmo de agora (com folga): sem "escorregar" 1 m.
    this.janelaPasso = parado ? 800 : THREE.MathUtils.clamp(intervalo * 1000 * 1.25, 450, 900)
    this.ultimoPasso = agora
    this.aoPasso?.()
  }

  private andar(dt: number) {
    const c = this.cena
    if (!c) return
    let frente = -this.stick.y
    let lado = this.stick.x
    if (this.teclas.has('w') || this.teclas.has('arrowup')) frente += 1
    if (this.teclas.has('s') || this.teclas.has('arrowdown')) frente -= 1
    if (this.teclas.has('a')) lado -= 1
    if (this.teclas.has('d')) lado += 1
    if (this.teclas.has('arrowleft')) this.yaw += dt * 1.6
    if (this.teclas.has('arrowright')) this.yaw -= dt * 1.6
    // Direção em que se olha (com giroscópio, a da câmera; olhando para o chão, a do topo do celular).
    const yaw = this.orientacao ? rumoDe(this.camera.quaternion) : this.yaw
    const alvo = new THREE.Vector2()
    const agora = performance.now()
    if (frente || lado) {
      alvo.set(-Math.sin(yaw) * frente + Math.cos(yaw) * lado, -Math.cos(yaw) * frente - Math.sin(yaw) * lado)
      if (alvo.length() > 1) alvo.normalize()
      alvo.multiplyScalar(VELOCIDADE)
      this.alvo = null
    } else if (agora - this.ultimoPasso < this.janelaPasso && this.velPassos > 0) {
      // Passos de verdade: anda contínuo enquanto a pessoa caminha; no fim da janela, desacelera até parar.
      const resto = 1 - (agora - this.ultimoPasso) / this.janelaPasso
      alvo.set(-Math.sin(yaw), -Math.cos(yaw)).multiplyScalar(this.velPassos * Math.min(1, resto / 0.35))
    } else if (this.alvo) {
      const d = this.alvo.clone().sub(this.pos)
      const dist = d.length()
      if (dist < 0.06) {
        this.alvo = null
        this.marcador.visible = false
      }
      // Chega freando (perto do alvo a velocidade cai).
      else alvo.copy(d.setLength(Math.min(VELOCIDADE, dist * 2.5)))
    }
    // Acelera e freia em ~0,15 s: sem trancos, sem deslizar demais.
    const k = 1 - Math.exp(-dt * (alvo.lengthSq() ? 9 : 12))
    this.vel.lerp(alvo, k)
    if (this.vel.lengthSq() < 1e-5) {
      this.vel.set(0, 0)
      return
    }
    const nx = this.pos.x + this.vel.x * dt
    const nz = this.pos.y + this.vel.y * dt
    // Se por algum motivo já está dentro de um obstáculo, deixa sair (nunca fica preso).
    if (!c.pode(this.pos.x, this.pos.y)) {
      this.pos.set(nx, nz)
      return
    }
    // Bateu: escorrega ao longo da parede (tenta cada eixo), perdendo a velocidade contra ela.
    if (c.pode(nx, nz)) this.pos.set(nx, nz)
    else if (c.pode(nx, this.pos.y)) {
      this.pos.x = nx
      this.vel.y = 0
    } else if (c.pode(this.pos.x, nz)) {
      this.pos.y = nz
      this.vel.x = 0
    } else {
      this.vel.set(0, 0)
      this.alvo = null
      this.bater()
    }
  }

  /** Resolução adaptável: abaixo de ~45 qps reduz um pouco; com folga, volta a subir. */
  private ajustarResolucao(msQuadro: number, agora: number) {
    this.mediaQuadro = this.mediaQuadro * 0.92 + msQuadro * 0.08
    if (agora - this.ultimaRes < 1500) return
    let nova = this.resolucao
    if (this.mediaQuadro > 22 && this.resolucao > RES_MIN) nova = Math.max(RES_MIN, this.resolucao - 0.25)
    // Sobe devagar (só com folga e 4 s depois): evita ficar trocando e o tranco de cada troca.
    else if (this.mediaQuadro < 13 && this.resolucao < this.resMax && agora - this.ultimaRes > 4000)
      nova = Math.min(this.resMax, this.resolucao + 0.25)
    if (nova !== this.resolucao) {
      this.resolucao = nova
      this.medir()
      this.ultimaRes = agora
    }
  }

  /** Leva as luzes quentes para os cômodos mais perto de quem anda (sem trocar quantas são). */
  private moverLuzes(agora: number) {
    const c = this.cena
    if (!c || c.externo || agora - this.ultimaLuz < 300) return
    this.ultimaLuz = agora
    const px = this.modoAtual !== 'andar' ? c.centro.x : this.pos.x
    const pz = this.modoAtual !== 'andar' ? c.centro.z : this.pos.y
    const perto = c.pontos
      .map((q) => ({ x: q.cx ?? q.x, z: q.cz ?? q.z }))
      .filter((q, i, l) => l.findIndex((o) => Math.hypot(o.x - q.x, o.z - q.z) < 0.8) === i)
      .sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz))
    this.luzes.forEach((l, i) => {
      const q = perto[i]
      if (q) l.position.set(q.x, 2.45, q.z)
      l.intensity = q ? 2.4 : 0
    })
  }

  /** GTAO só fora da RA e enquanto o aparelho dá conta; quadros lentos por 3 s seguidos o desligam. */
  private usarAo(agora: number) {
    if (this.emRa || !this.comAo) return false
    if (AO_SEMPRE) return true
    if (this.mediaQuadro > 30 && this.resolucao <= RES_MIN) {
      if (!this.lentoDesde) this.lentoDesde = agora
      else if (agora - this.lentoDesde > 3000) this.comAo = false
    } else this.lentoDesde = 0
    return this.comAo
  }

  private desenhar = () => {
    this.quadro = requestAnimationFrame(this.desenhar)
    if (this.pausado) return
    const agora = performance.now()
    const ms = agora - this.ultimo
    const dt = Math.min(0.05, ms / 1000)
    this.ultimo = agora
    this.ajustarResolucao(ms, agora)
    if (this.modoAtual !== 'andar') this.orbita.update()
    else {
      this.andar(dt)
      const alvoCam = new THREE.Vector3(this.pos.x, this.emRa ? OLHOS_RA : OLHOS, this.pos.y)
      // Saltos grandes (trocar de cômodo) vão direto; o resto a câmera persegue suave.
      if (this.primeiroQuadro || this.camPos.distanceTo(alvoCam) > 1.2) this.camPos.copy(alvoCam)
      else this.camPos.lerp(alvoCam, 1 - Math.exp(-dt * 18))
      this.camera.position.copy(this.camPos)
      esconderPisados(this.pisados, this.camPos.x, this.camPos.z)
      if (this.orientacao) {
        const q = quaternionDoCelular(this.orientacao, anguloDaTela(), new THREE.Quaternion())
        if (this.ajusteYaw == null) this.ajusteYaw = this.yaw - yawDe(q)
        const alvoQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.ajusteYaw).multiply(q)
        if (this.primeiroQuadro) this.qSuave.copy(alvoQ)
        else this.qSuave.slerp(alvoQ, 1 - Math.exp(-dt * 28))
        this.camera.quaternion.copy(this.qSuave)
      } else {
        this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
        this.qSuave.copy(this.camera.quaternion)
      }
      this.primeiroQuadro = false
      if (this.aoComodo && this.cena && agora - this.ultimoComodo > 250) {
        this.ultimoComodo = agora
        let perto = this.cena.pontos[0]
        let menor = Infinity
        for (const q of this.cena.pontos) {
          const d = Math.hypot((q.cx ?? q.x) - this.pos.x, (q.cz ?? q.z) - this.pos.y)
          if (d < menor) {
            menor = d
            perto = q
          }
        }
        if (perto.id !== this.comodoAtual) {
          this.comodoAtual = perto.id
          this.aoComodo(perto)
        }
      }
      if (this.emRa && this.aoPosicao && agora - this.ultimoMapa > 120) {
        this.ultimoMapa = agora
        const f = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion)
        this.aoPosicao({ x: this.pos.x, z: this.pos.y, rumo: (Math.atan2(f.x, -f.z) * 180) / Math.PI })
      }
    }
    this.moverLuzes(agora)
    if (this.emOculos) {
      this.olharNoChao(agora)
      this.estereo!.render(this.cena3d, this.camera)
    } else if (this.usarAo(agora)) this.composer.render(dt)
    else this.renderer.render(this.cena3d, this.camera)
  }

  destruir() {
    this.sairRa()
    this.sairOculos()
    this.mira.descartar()
    this.marcador.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) {
        m.geometry.dispose()
        ;(m.material as THREE.Material).dispose()
      }
    })
    cancelAnimationFrame(this.quadro)
    this.observador.disconnect()
    this.desligarGiro?.()
    for (const f of this.limpar) f()
    this.orbita.dispose()
    this.composer.dispose()
    // O grupo é da cena guardada (reaproveitada): só sai desta cena, com todos os móveis à vista.
    esconderPisados(this.pisados)
    if (this.cena) this.cena3d.remove(this.cena.grupo)
    this.cena3d.environment?.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}

/**
 * Cópia da cena para a RA: sem forro (o teto de verdade é o do lugar) e na escala pedida
 * (1 = tamanho real). Compartilha geometrias e materiais com a do passeio.
 */
export async function cenaParaRA(tipo: TipoCena, escala: number, ambiente?: string) {
  const [cena, { mergeVertices }] = await Promise.all([carregarCena(tipo, ambiente), import('three/examples/jsm/utils/BufferGeometryUtils.js')])
  const copia = cena.grupo.clone()
  // Versão leve para o celular: vértices compartilhados (malha indexada) e só a cor nas texturas
  // (sem relevo/rugosidade em mapa). Na RA a diferença quase não se vê; o arquivo cai a uma fração.
  const materiais = new Map<THREE.Material, THREE.Material>()
  const leve = (m: THREE.Material) => {
    let l = materiais.get(m)
    if (!l) {
      l = m.clone()
      const f = l as THREE.MeshPhysicalMaterial
      f.normalMap = f.roughnessMap = f.bumpMap = f.clearcoatNormalMap = f.sheenColorMap = null
      if ('sheen' in f) f.sheen = 0
      materiais.set(m, l)
    }
    return l
  }
  copia.traverse((o) => {
    if (o.name.startsWith('teto-')) o.visible = false
    // Um móvel escondido no passeio (a pessoa estava sobre ele) vai inteiro para a RA.
    if (o.userData.pisavel) o.visible = true
    const m = o as THREE.Mesh
    if (!m.isMesh || !o.visible) return
    const g = m.geometry.clone()
    // A cor dos vértices é a luz assada (assarLuz.ts): vai junto para o .glb.
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(n)) g.deleteAttribute(n)
    m.geometry = mergeVertices(g, 1e-4)
    m.material = Array.isArray(m.material) ? m.material.map(leve) : leve(m.material)
  })
  const raiz = new THREE.Group()
  raiz.name = cena.grupo.name
  raiz.add(copia)
  raiz.scale.setScalar(escala)
  return raiz
}
