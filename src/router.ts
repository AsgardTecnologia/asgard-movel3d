import { useEffect, useState } from 'react'

export type Rota =
  | { pagina: 'inicio'; secao?: string }
  | { pagina: 'movel'; slug: string }
  /**
   * `pronto`: abre um ambiente pronto. `foto`: só a cena, em tela cheia, para gerar a foto do card.
   * `projeto`: ambiente montado vindo pelo QR code (`#/ambiente?projeto=...&ra=1`); `ra`: andar (de 1)
   * em que a RA abre.
   */
  | { pagina: 'ambiente'; pronto?: string; foto?: boolean; projeto?: string; ra?: number }

const lerRota = (): Rota => {
  const [hash, consulta] = window.location.hash.replace(/^#\/?/, '').split('?')
  const [primeiro, segundo, terceiro] = hash.split('/')
  if (primeiro === 'movel' && segundo) return { pagina: 'movel', slug: segundo }
  if (primeiro === 'ambiente' && segundo === 'foto' && terceiro) return { pagina: 'ambiente', pronto: terceiro, foto: true }
  if (primeiro === 'ambiente') {
    const p = new URLSearchParams(consulta ?? '')
    const ra = Number(p.get('ra'))
    return {
      pagina: 'ambiente',
      pronto: segundo || undefined,
      projeto: p.get('projeto') || undefined,
      ra: Number.isInteger(ra) && ra >= 1 ? ra : undefined,
    }
  }
  return { pagina: 'inicio', secao: primeiro || undefined }
}

export function useRota() {
  const [rota, setRota] = useState(lerRota)

  useEffect(() => {
    const aoMudar = () => setRota(lerRota())
    window.addEventListener('hashchange', aoMudar)
    return () => window.removeEventListener('hashchange', aoMudar)
  }, [])

  return rota
}

export const hrefMovel = (slug: string) => `#/movel/${slug}`
export const hrefSecao = (secao: string) => `#/${secao}`
export const hrefAmbiente = '#/ambiente'
export const hrefPronto = (id: string) => `#/ambiente/${id}`
/** Ambiente montado, no link do QR code; `ra`: andar (de 1) em que a RA abre no celular. */
export const hrefProjeto = (projeto: string, ra: number) => `#/ambiente?projeto=${projeto}&ra=${ra}`
