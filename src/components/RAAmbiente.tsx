import type { ModelViewerElement } from '@google/model-viewer'
import QRCode from 'qrcode'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { linkCelularPara } from '../config'
import type { Ambiente } from '../lib/ambiente'
import { celular, codificarProjeto, gerarGLB, iPhone } from '../lib/ambienteRA'
import type { CenaAmbiente } from '../lib/cena3d'
import { carregarModelViewer } from '../lib/modelViewer'
import { hrefProjeto } from '../router'
import { Cubo, Fechar } from './Icones'

type Props = {
  cena: CenaAmbiente
  ambiente: Ambiente
  /** Andar já escolhido (0 = o primeiro), quando veio pelo QR code. */
  andar?: number
  aoFechar: () => void
}

/**
 * "Seu ambiente em RA": o ambiente montado, em tamanho real (escala travada em 100%), no chão do espaço
 * da pessoa. No celular, prévia 3D e o botão da RA (<model-viewer>); no computador, o QR code que abre
 * o mesmo ambiente no celular, já nesta janela.
 */
export function RAAmbiente({ cena, ambiente, andar: andarInicial, aoFechar }: Props) {
  const andares = cena.andares()
  const [andar, setAndar] = useState<number | null>(() =>
    andarInicial != null ? Math.max(0, Math.min(andarInicial, andares.length - 1)) : andares.length > 1 ? null : 0,
  )
  const noCelular = celular()

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar()
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar])

  // No body: um pai com animação (transform) prenderia o "fixed" dentro dele.
  return createPortal(
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-tinta/50 p-4 backdrop-blur-sm sm:p-5"
      onClick={aoFechar}
      role="dialog"
      aria-modal="true"
      aria-label="Seu ambiente em RA"
    >
      <div
        className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-[28px] bg-linho p-6 text-center shadow-2xl animar-surgir sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar"
          className="absolute top-4 right-4 z-10 grid size-10 cursor-pointer place-items-center rounded-full bg-creme"
        >
          <Fechar className="size-5" />
        </button>
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-creme text-terracota">
          <Cubo className="size-6" />
        </span>
        <h2 className="mt-5 text-[28px] leading-tight sm:text-[34px]">Seu ambiente em RA</h2>

        {andar == null ? (
          <EscolherAndar andares={andares.map((a) => a.nome)} onEscolher={setAndar} />
        ) : noCelular ? (
          <PreviaRA cena={cena} andar={andar} nome={ambiente.nome} />
        ) : (
          <QRAmbiente ambiente={ambiente} andar={andar} />
        )}
      </div>
    </div>,
    document.body,
  )
}

function EscolherAndar({ andares, onEscolher }: { andares: string[]; onEscolher: (i: number) => void }) {
  return (
    <>
      <p className="mt-3 text-pedra">Qual andar você quer ver no seu espaço?</p>
      <div className="mt-6 grid gap-2">
        {andares.map((nome, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onEscolher(i)}
            className="botao w-full cursor-pointer border border-tinta/15 hover:border-tinta"
          >
            {nome}
          </button>
        ))}
      </div>
    </>
  )
}

/** Celular: gera o GLB do ambiente e mostra no <model-viewer>, com o botão da RA. */
function PreviaRA({ cena, andar, nome }: { cena: CenaAmbiente; andar: number; nome?: string }) {
  const viewer = useRef<ModelViewerElement>(null)
  const [src, setSrc] = useState<string>()
  const [erro, setErro] = useState('')
  const [semSuporte, setSemSuporte] = useState(false)

  useEffect(() => {
    let vivo = true
    let url: string | undefined
    Promise.all([gerarGLB(cena, andar), carregarModelViewer()])
      .then(([glb]) => {
        if (!vivo) return
        url = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }))
        setSrc(url)
      })
      .catch((e) => {
        console.error(e)
        if (vivo) setErro('Não foi possível preparar o ambiente para a RA. Tente de novo.')
      })
    return () => {
      vivo = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [cena, andar])

  useEffect(() => {
    const mv = viewer.current
    if (!mv || !src) return
    const aoCarregar = () => {
      setSemSuporte(!mv.canActivateAR)
      // Conferência das medidas (critério de aceite): em metros, x/z do ambiente e y = pé-direito.
      if (import.meta.env.DEV) console.info('[RA ambiente] dimensões (m):', mv.getDimensions().toString())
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
  }, [src])

  return (
    <>
      <p className="mt-3 text-pedra">
        O ambiente montado, em tamanho real (100%), no chão do seu espaço. Ande pelo lugar para conferir as medidas e a circulação.
      </p>
      <div className="relative mt-5 aspect-square w-full overflow-hidden rounded-2xl bg-estudio">
        {src ? (
          <model-viewer
            ref={viewer}
            src={src}
            alt={`Modelo 3D de ${nome ?? 'seu ambiente'}`}
            ar
            ar-modes="webxr scene-viewer quick-look"
            ar-scale="fixed"
            ar-placement="floor"
            camera-controls
            camera-orbit="35deg 55deg auto"
            touch-action="pan-y"
            shadow-intensity="1"
            exposure="1"
            className="block h-full w-full"
          >
            <button
              slot="ar-button"
              type="button"
              className="botao absolute inset-x-4 bottom-4 cursor-pointer bg-terracota py-3.5 text-linho hover:bg-terracota-escuro"
            >
              <Cubo className="size-4" /> Ver no seu espaço
            </button>
          </model-viewer>
        ) : (
          <div role="status" className="grid h-full place-items-center px-6">
            {erro ? (
              <p className="text-sm font-medium text-pedra">{erro}</p>
            ) : (
              <div className="flex flex-col items-center">
                <span className="size-10 animate-spin rounded-full border-[3px] border-tinta/10 border-t-terracota" />
                <p className="mt-4 text-sm font-medium text-pedra">Preparando o ambiente…</p>
              </div>
            )}
          </div>
        )}
      </div>
      <p className="mt-4 text-sm font-medium text-pedra">
        {semSuporte
          ? iPhone()
            ? 'Este navegador não abre a realidade aumentada. Abra esta página no Safari.'
            : 'Este aparelho não abriu a realidade aumentada. Atualize o Chrome e o app “Google Play Services para RA” na Play Store.'
          : 'Toque em “Ver no seu espaço”, aponte para o chão e espere o ambiente aparecer.'}
      </p>
    </>
  )
}

/** Computador: QR code com o ambiente inteiro no link; no celular, ele abre já nesta janela. */
function QRAmbiente({ ambiente, andar }: { ambiente: Ambiente; andar: number }) {
  const [qr, setQr] = useState<string>()
  const [erro, setErro] = useState('')

  useEffect(() => {
    let vivo = true
    codificarProjeto(ambiente)
      .then((projeto) =>
        QRCode.toString(linkCelularPara(hrefProjeto(projeto, andar + 1)), {
          type: 'svg',
          errorCorrectionLevel: 'L',
          margin: 1,
          color: { dark: '#1c1e1a', light: '#fbf9f5' },
        }),
      )
      .then((svg) => vivo && setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`))
      .catch((e) => {
        console.error(e)
        if (vivo) setErro('Este ambiente tem itens demais para caber num QR code. Tire alguns e tente de novo.')
      })
    return () => {
      vivo = false
    }
  }, [ambiente, andar])

  return (
    <>
      <p className="mt-3 text-pedra">Aponte a câmera do celular para o QR: ele abre este ambiente já na realidade aumentada.</p>
      <div className="mx-auto mt-6 grid aspect-square w-full max-w-64 place-items-center overflow-hidden rounded-2xl border border-tinta/10 bg-linho p-3">
        {qr ? (
          <img src={qr} alt="QR code para abrir este ambiente no celular" className="h-full w-full" />
        ) : erro ? (
          <p className="text-sm font-medium text-pedra">{erro}</p>
        ) : (
          <span className="size-10 animate-spin rounded-full border-[3px] border-tinta/10 border-t-terracota" />
        )}
      </div>
      <p className="mt-5 text-xs font-semibold text-pedra">Funciona em iPhone (Safari) e em Android (Chrome) com suporte a RA.</p>
    </>
  )
}
