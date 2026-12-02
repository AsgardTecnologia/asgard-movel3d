import { useEffect, useRef, useState } from 'react'
import { DISTANCIA_REAL, RaPredio, type EstadoPredio } from '../../lib/raPredio'
import { IconeRA } from './PainelRA'

const BRONZE = '#c49a6c'

type Props = {
  /** Como começa: ajustado ao lugar (maquete), o prédio inteiro no chão (1:20) ou o tamanho real, longe. */
  modo: 'maquete' | 'inteiro' | 'real'
}

/**
 * Botão e interface da RA própria do prédio (Android/Chrome com WebXR). A camada é montada antes da
 * sessão (o navegador põe ela por cima da câmera: dom-overlay) e fica escondida fora da RA.
 */
export function RAPredio({ modo }: Props) {
  const real = modo === 'real'
  const camada = useRef<HTMLDivElement>(null)
  const toque = useRef<HTMLDivElement>(null)
  const ra = useRef<RaPredio | null>(null)
  const [estado, setEstado] = useState<EstadoPredio | null>(null)
  const [erro, setErro] = useState('')

  useEffect(() => () => ra.current?.sair(), [])

  /** Direto do toque: o navegador só abre a RA a partir de um gesto. */
  function entrar() {
    const el = camada.current
    const t = toque.current
    if (!el || !t) return
    setErro('')
    el.style.display = 'block'
    const sessao = new RaPredio((e) => {
      setEstado(e.fase === 'fim' ? null : e)
      if (e.fase === 'fim') {
        el.style.display = 'none'
        ra.current = null
      }
    })
    ra.current = sessao
    if (modo !== 'maquete') sessao.usarAjuste(modo)
    sessao.iniciar(el, t).catch((e) => {
      console.error(e)
      el.style.display = 'none'
      ra.current = null
      setEstado(null)
      setErro('Não foi possível abrir a RA neste aparelho. Atualize o Chrome e o “Google Play Services para RA”.')
    })
  }

  const e = estado
  const mirando = e?.fase === 'mirando'
  const colocado = e?.fase === 'colocado'
  return (
    <>
      <button
        type="button"
        onClick={entrar}
        className="absolute inset-x-4 bottom-4 z-10 flex cursor-pointer items-center justify-center gap-2 rounded-full px-6 py-4 text-sm font-bold text-[#151816] shadow-xl sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2"
        style={{ background: BRONZE }}
      >
        <IconeRA /> {real ? 'Ver o prédio em tamanho real' : modo === 'inteiro' ? 'Ver o prédio inteiro em RA' : 'Ver o prédio em RA'}
      </button>
      {erro && (
        <button
          type="button"
          onClick={() => setErro('')}
          className="absolute inset-x-6 top-1/3 z-20 cursor-pointer rounded-2xl bg-black/80 px-5 py-4 text-sm font-medium text-white backdrop-blur-md"
        >
          {erro}
        </button>
      )}

      <div ref={camada} style={{ display: 'none' }} className="fixed inset-0 z-[80] text-white select-none">
        {/* Área dos gestos (arrastar, pinçar, girar): atrás dos botões. */}
        <div ref={toque} className="absolute inset-0 touch-none" />

        <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center gap-1 bg-gradient-to-b from-black/60 to-transparent px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-10 text-center">
          <p className="text-base font-bold">{titulo(e)}</p>
          <p className="max-w-sm text-xs text-white/85">{dica(e)}</p>
        </div>

        {e && e.fase !== 'abrindo' && e.alvo && (
          <div className="pointer-events-none absolute top-28 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-3.5 py-1.5 text-[11px] font-bold whitespace-nowrap backdrop-blur-md">
            {rotuloEscala(e.escala)} · a {formatar(e.distancia)}
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-4 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
          <div className="flex w-full max-w-md gap-2">
            <button
              type="button"
              onClick={() => ra.current?.usarAjuste('auto')}
              className={`flex-1 rounded-full py-3 text-xs font-bold backdrop-blur-md ${e?.ajuste === 'auto' || e?.ajuste === 'manual' ? 'bg-white text-[#151816]' : 'bg-black/55'}`}
            >
              Ajustar
            </button>
            <button
              type="button"
              onClick={() => ra.current?.usarAjuste('inteiro')}
              className={`flex-1 rounded-full py-3 text-xs font-bold backdrop-blur-md ${e?.ajuste === 'inteiro' ? 'bg-white text-[#151816]' : 'bg-black/55'}`}
            >
              Ver inteiro
            </button>
            <button
              type="button"
              onClick={() => ra.current?.usarAjuste('real')}
              className={`flex-1 rounded-full py-3 text-xs font-bold backdrop-blur-md ${e?.ajuste === 'real' ? 'bg-white text-[#151816]' : 'bg-black/55'}`}
            >
              Tamanho real
            </button>
          </div>
          {mirando && (
            <button
              type="button"
              disabled={!e?.alvo}
              onClick={() => ra.current?.colocar()}
              className="w-full max-w-md rounded-full py-4 text-sm font-bold text-[#151816] shadow-xl disabled:opacity-50"
              style={{ background: BRONZE }}
            >
              Colocar o prédio aqui
            </button>
          )}
          {colocado && (
            <button type="button" onClick={() => ra.current?.mover()} className="w-full max-w-md rounded-full bg-black/55 py-3.5 text-sm font-bold backdrop-blur-md">
              Mudar de lugar
            </button>
          )}
          <button type="button" onClick={() => ra.current?.sair()} className="rounded-full bg-white px-6 py-2.5 text-xs font-bold text-[#151816]">
            Sair
          </button>
        </div>
      </div>
    </>
  )
}

function titulo(e: EstadoPredio | null) {
  if (!e || e.fase === 'abrindo') return 'Abrindo a câmera…'
  if (e.fase === 'colocado') return 'Bellver'
  return e.alvo ? 'Onde você quer o prédio?' : 'Procurando o chão…'
}

function dica(e: EstadoPredio | null) {
  if (!e || e.fase === 'abrindo') return ''
  if (e.fase === 'colocado') return 'Arraste para mover (até bem longe), pince para aumentar ou diminuir e gire com dois dedos. Ande em volta.'
  if (!e.alvo) return 'Mova o celular devagar, apontando para o chão ou para uma mesa.'
  if (e.ajuste === 'real')
    return `Tamanho real (≈ 90 m de altura), a ${DISTANCIA_REAL} m de você: num lugar aberto, olhe um pouco para cima e coloque. Mire mais longe para afastar.`
  if (e.ajuste === 'inteiro') return 'O prédio inteiro, com 4,6 m de altura, no chão: mire o chão a alguns metros e coloque. Ande em volta.'
  return e.elevado
    ? 'Numa mesa, o prédio fica do tamanho dela. Mire em outra superfície para mudar.'
    : 'Mire mais longe para um prédio maior, ou numa mesa para uma maquete.'
}

function rotuloEscala(k: number) {
  if (k > 0.98) return 'Tamanho real'
  const n = 1 / k
  const redondo = n < 20 ? Math.round(n) : n < 200 ? Math.round(n / 5) * 5 : Math.round(n / 50) * 50
  return `Escala 1:${redondo}`
}

const formatar = (m: number) => (m < 10 ? `${m.toFixed(1).replace('.', ',')} m` : `${Math.round(m)} m`)
