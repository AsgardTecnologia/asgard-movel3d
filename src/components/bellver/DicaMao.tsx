import { useEffect, useState } from 'react'

/*
 * Dica de primeira visita: uma mão animada arrastando na tela, como nos tours 360 profissionais. Ensina o
 * gesto sem texto longo e some no primeiro toque (ou sozinha). Cada dica aparece uma vez por aparelho.
 */

const chave = (id: string) => `bellver-dica-${id}`

export function jaViu(id: string) {
  try {
    return localStorage.getItem(chave(id)) === '1'
  } catch {
    return false
  }
}

function marcar(id: string) {
  try {
    localStorage.setItem(chave(id), '1')
  } catch {
    /* modo privado: mostra de novo na próxima vez */
  }
}

type Props = {
  /** Identifica a dica (passeio, 360…): cada uma aparece uma vez. */
  id: string
  /** Só começa quando a cena já está na tela. */
  ativa: boolean
  titulo: string
  /** Linhas curtas abaixo do título. */
  linhas?: string[]
  /** Elemento que, ao ser tocado, encerra a dica (normalmente a área do 3D). */
  alvo?: HTMLElement | null
}

export function DicaMao({ id, ativa, titulo, linhas = [], alvo }: Props) {
  const [ver, setVer] = useState(false)

  useEffect(() => {
    if (!ativa || jaViu(id)) return
    setVer(true)
    const fechar = () => {
      marcar(id)
      setVer(false)
    }
    const tempo = window.setTimeout(fechar, 9000)
    const quem = alvo ?? window
    // Primeiro toque em qualquer lugar da cena: a pessoa já está mexendo, a dica sai.
    quem.addEventListener('pointerdown', fechar, { once: true, capture: true })
    return () => {
      clearTimeout(tempo)
      quem.removeEventListener('pointerdown', fechar, { capture: true })
    }
  }, [ativa, id, alvo])

  // Desativada no meio (ex.: entrou no modo óculos): some na hora.
  if (!ver || !ativa) return null
  return (
    <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center bg-black/35 animate-[surgir_0.35s_ease-out]">
      <div className="flex flex-col items-center px-8 text-center text-white">
        <div className="relative h-24 w-40">
          {/* Trilha do arraste. */}
          <span className="absolute top-[38%] left-1/2 h-1 w-28 -translate-x-1/2 rounded-full bg-white/25" />
          <svg viewBox="0 0 48 48" className="absolute top-0 left-1/2 size-16 animate-[arrastar_2.2s_ease-in-out_infinite] drop-shadow-lg" aria-hidden>
            <path
              d="M19 22V9.5a3 3 0 0 1 6 0V20l.1-2.2a3 3 0 0 1 6 .2v2.4a3 3 0 0 1 6 .1v2.8a3 3 0 0 1 5.9.5V33c0 6.6-4.8 11-11 11h-3.4c-3.5 0-6.3-1.4-8.4-4.2L10 30.5a3 3 0 0 1 4.5-4L19 31z"
              fill="#fff"
              stroke="#151816"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <p className="mt-2 text-lg font-bold drop-shadow">{titulo}</p>
        {linhas.map((l) => (
          <p key={l} className="mt-1 text-sm text-white/85 drop-shadow">
            {l}
          </p>
        ))}
        <p className="mt-4 text-[11px] font-semibold tracking-wide text-white/60 uppercase">Toque para começar</p>
      </div>
    </div>
  )
}
