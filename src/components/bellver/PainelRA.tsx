import type { ModelViewerElement } from '@google/model-viewer'
import QRCode from 'qrcode'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type * as THREE from 'three'
import { linkCelular } from '../../config'
import { celular, iPhone } from '../../lib/ambienteRA'
import { paraGLB } from '../../lib/bellver3d'
import { carregarModelViewer } from '../../lib/modelViewer'

type Props = {
  /** Monta o objeto (em metros) que vai para a RA. Muda junto com `chave`. */
  gerar: () => Promise<THREE.Object3D>
  chave: string
  alt: string
  /** Texto do botão da RA. */
  rotulo: string
  /** Como usar, já com a RA aberta. */
  dica: string
  /** Escala travada (tamanho real). Na maquete, a pessoa pode aumentar e diminuir com os dedos. */
  escalaFixa?: boolean
  orbita?: string
  /** O que vai no link do QR code (para abrir no celular já aqui). */
  qr: Record<string, string>
  /** Lado máximo das texturas no arquivo da RA. */
  maxTextura?: number
  /**
   * RA própria (WebXR) no lugar da do <model-viewer>: o modelo continua na tela para girar, e este
   * botão abre a RA. No computador, continua o QR code.
   */
  botao?: ReactNode
}

/**
 * O modelo na tela (girar com o dedo / mouse) e, no celular, o botão que abre a realidade aumentada:
 * WebXR (Android/Chrome) ou Quick Look (iPhone/Safari). No computador, o QR code que abre o mesmo
 * modelo no celular.
 */
export function PainelRA({ gerar, chave, alt, rotulo, dica, escalaFixa = true, orbita, qr, maxTextura, botao }: Props) {
  const viewer = useRef<ModelViewerElement>(null)
  const [src, setSrc] = useState<string>()
  const [erro, setErro] = useState('')
  const [semSuporte, setSemSuporte] = useState(false)
  const noCelular = celular()

  useEffect(() => {
    let vivo = true
    let url: string | undefined
    setSrc(undefined)
    setErro('')
    Promise.all([gerar().then((o) => paraGLB(o, maxTextura)), carregarModelViewer()])
      .then(([glb]) => {
        if (!vivo) return
        if (import.meta.env.DEV) console.info(`[RA ${chave}] GLB: ${(glb.size / 1048576).toFixed(1)} MB`)
        url = URL.createObjectURL(glb)
        setSrc(url)
      })
      .catch((e) => {
        console.error(e)
        if (vivo) setErro('Não foi possível preparar a realidade aumentada. Tente de novo.')
      })
    return () => {
      vivo = false
      if (url) URL.revokeObjectURL(url)
    }
    // `gerar` muda a cada render; `chave` diz quando o modelo é outro.
  }, [chave])

  useEffect(() => {
    const mv = viewer.current
    if (!mv || !src) return
    const aoCarregar = () => {
      setSemSuporte(!botao && !mv.canActivateAR)
      if (import.meta.env.DEV) console.info(`[RA ${chave}] dimensões (m):`, mv.getDimensions().toString())
    }
    const aoStatus = (e: Event) => {
      if ((e as CustomEvent<{ status: string }>).detail.status === 'failed') setSemSuporte(true)
    }
    mv.addEventListener('load', aoCarregar)
    mv.addEventListener('ar-status', aoStatus)
    return () => {
      mv.removeEventListener('load', aoCarregar)
      mv.removeEventListener('ar-status', aoStatus)
    }
  }, [src, chave, botao])

  return (
    <div className="relative h-full w-full">
      {src ? (
        <model-viewer
          ref={viewer}
          src={src}
          alt={alt}
          ar={botao ? undefined : true}
          ar-modes="webxr scene-viewer quick-look"
          ar-scale={escalaFixa ? 'fixed' : 'auto'}
          ar-placement="floor"
          camera-controls
          camera-orbit={orbita}
          touch-action="none"
          shadow-intensity="1.1"
          shadow-softness="0.6"
          environment-image="neutral"
          tone-mapping="neutral"
          exposure="1.0"
          interaction-prompt="none"
          className="block h-full w-full bg-[radial-gradient(ellipse_at_center,#3a3f3b_0%,#151816_75%)]"
        >
          {!botao && <button
            slot="ar-button"
            type="button"
            className="absolute inset-x-4 bottom-4 flex cursor-pointer items-center justify-center gap-2 rounded-full bg-[#c49a6c] px-6 py-4 text-sm font-bold text-[#151816] shadow-xl sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2"
          >
            <IconeRA /> {rotulo}
          </button>}
        </model-viewer>
      ) : (
        <div role="status" className="grid h-full place-items-center px-6 text-center">
          {erro ? (
            <p className="text-sm font-medium text-white/70">{erro}</p>
          ) : (
            <div className="flex flex-col items-center">
              <span className="size-10 animate-spin rounded-full border-[3px] border-white/15 border-t-[#c49a6c]" />
              <p className="mt-4 text-sm font-medium text-white/70">Preparando a realidade aumentada…</p>
            </div>
          )}
        </div>
      )}

      {src && noCelular && (
        <p className="pointer-events-none absolute inset-x-3 top-16 rounded-2xl sm:inset-x-auto sm:left-1/2 sm:max-w-md sm:-translate-x-1/2 bg-black/45 px-4 py-2.5 text-center text-xs font-medium text-white/90 backdrop-blur-md">
          {semSuporte
            ? iPhone()
              ? 'Este navegador não abre a RA. Abra esta página no Safari.'
              : 'Este aparelho não abriu a RA. Atualize o Chrome e o “Google Play Services para RA”.'
            : dica}
        </p>
      )}

      {src && noCelular && botao}
      {!noCelular && <QRCelular parametros={qr} />}
    </div>
  )
}

function QRCelular({ parametros }: { parametros: Record<string, string> }) {
  const [qr, setQr] = useState<string>()
  const link = linkCelular(parametros)

  useEffect(() => {
    let vivo = true
    QRCode.toString(link, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, color: { dark: '#151816', light: '#ffffff' } })
      .then((svg) => vivo && setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`))
      .catch(console.error)
    return () => {
      vivo = false
    }
  }, [link])

  return (
    <div className="absolute right-4 bottom-4 w-44 rounded-2xl bg-white p-3 text-center text-[#151816] shadow-2xl">
      {qr ? <img src={qr} alt="QR code para abrir no celular" className="aspect-square w-full" /> : <div className="aspect-square" />}
      <p className="mt-2 text-[11px] leading-snug font-semibold">Aponte a câmera do celular para ver em realidade aumentada</p>
    </div>
  )
}

export function IconeRA({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} fill-none stroke-current stroke-2`} aria-hidden>
      <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" strokeLinecap="round" />
      <path d="m12 7 4.5 2.5v5L12 17l-4.5-2.5v-5L12 7Zm0 0v5m0 0 4.5-2.5M12 12l-4.5-2.5" strokeLinejoin="round" />
    </svg>
  )
}
