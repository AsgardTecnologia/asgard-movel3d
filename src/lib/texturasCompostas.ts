import * as THREE from 'three'
import { mapasDeRelevo } from './relevo'
import { foto, fotoNaCor, type Foto } from './texturasFoto'

/**
 * Revestimentos montados a partir das fotos (Poly Haven / ambientCG, CC0): ripado com cada ripa tirada da foto
 * da madeira, e placas de concreto com grama nas juntas (calçada da fachada). Cor, relevo e rugosidade saem
 * juntos, com a mesma repetição. Null enquanto as fotos não carregaram (a cena usa o desenho em código).
 */
export type Composta = {
  mapa: THREE.CanvasTexture
  normal: THREE.Texture
  rugosidade: THREE.Texture
  /** Força do relevo e rugosidade média. */
  relevo: number
  aspereza: number
}

const cache = new Map<string, Composta>()

/** Sorteio repetível (o mesmo desenho a cada montagem). */
function sorteio(semente: number) {
  let s = semente
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
}

function texturas(cor: HTMLCanvasElement, altura: HTMLCanvasElement, metros: [number, number], o: { relevo: number; aspereza: number; variacao: number; suavizar: number }) {
  const mapa = new THREE.CanvasTexture(cor)
  mapa.colorSpace = THREE.SRGBColorSpace
  mapa.wrapS = mapa.wrapT = THREE.RepeatWrapping
  mapa.anisotropy = 8
  const relevo = mapasDeRelevo(altura, { forca: o.relevo, aspereza: o.aspereza, variacao: o.variacao, suavizar: o.suavizar })
  for (const t of [mapa, relevo.normal, relevo.rugosidade]) t.repeat.set(1 / metros[0], 1 / metros[1])
  return { mapa, normal: relevo.normal, rugosidade: relevo.rugosidade }
}

/**
 * Ripado de madeira: ripas de 6 cm com fresta escura de 1,2 cm, cada uma recortada de um trecho diferente da foto
 * (veio e tom mudam de ripa para ripa), com a quina arredondada no relevo.
 */
export function ripadoFoto(cor: string): Composta | null {
  const madeira = foto('movel-madeira')
  if (!madeira) return null
  const chave = `ripado${cor}`
  const pronta = cache.get(chave)
  if (pronta) return pronta

  // 12 ripas de largura por uma foto inteira de altura (a foto emenda em cima e embaixo).
  const RIPA = 0.06
  const FRESTA = 0.012
  const N = 12
  const metros: [number, number] = [N * RIPA, madeira.config.metros]
  const W = 1024
  const H = 1024
  const px = W / metros[0]
  const fonte = fotoNaCor(madeira, cor, 1024)
  const fpx = fonte.width / madeira.config.metros

  const c = document.createElement('canvas')
  const h = document.createElement('canvas')
  c.width = h.width = W
  c.height = h.height = H
  const g = c.getContext('2d')!
  const gh = h.getContext('2d')!
  gh.fillStyle = '#000'
  gh.fillRect(0, 0, W, H)
  const r = sorteio(23)
  for (let i = 0; i < N; i++) {
    const x0 = i * RIPA * px
    const x1 = x0 + (RIPA - FRESTA) * px
    // Trecho da foto: posição e emenda vertical sorteadas.
    const sx = r() * (fonte.width - RIPA * fpx)
    const dy = r() * H
    for (const y of [dy - H, dy]) g.drawImage(fonte, sx, 0, (RIPA - FRESTA) * fpx, fonte.height, x0, y, x1 - x0, H)
    // Tom de cada ripa (lotes de madeira diferentes).
    const t = (r() - 0.5) * 0.16
    g.fillStyle = t > 0 ? `rgba(255,240,220,${t})` : `rgba(40,25,10,${-t})`
    g.fillRect(x0, 0, x1 - x0, H)
    // Fresta: sombra funda entre as ripas.
    g.fillStyle = 'rgba(18,12,8,0.92)'
    g.fillRect(x1, 0, FRESTA * px, H)
    // Relevo: ripa alta com a quina arredondada, fresta funda.
    const grad = gh.createLinearGradient(x0, 0, x1, 0)
    grad.addColorStop(0, '#5a5a5a')
    grad.addColorStop(0.12, '#e6e6e6')
    grad.addColorStop(0.88, '#e6e6e6')
    grad.addColorStop(1, '#5a5a5a')
    gh.fillStyle = grad
    gh.fillRect(x0, 0, x1 - x0, H)
  }
  // Veio da madeira bem de leve no relevo.
  gh.globalAlpha = 0.12
  gh.globalCompositeOperation = 'multiply'
  gh.drawImage(c, 0, 0)
  const pronta2 = { ...texturas(c, h, metros, { relevo: 2.2, aspereza: 0.7, variacao: 0.4, suavizar: 0.6 }), relevo: 1, aspereza: 1 }
  cache.set(chave, pronta2)
  return pronta2
}

/**
 * Placas de concreto (1 m × 50 cm, em fiadas desencontradas) com grama nas juntas de 8 cm, como os caminhos de
 * jardim: a calçada em volta da casa deixa de ser uma laje lisa.
 */
export function placasComGrama(cor: string, corGrama: string): Composta | null {
  const concreto = foto('piso-cimento')
  const grama = foto('grama')
  if (!concreto || !grama) return null
  const chave = `placas${cor}${corGrama}`
  const pronta = cache.get(chave)
  if (pronta) return pronta

  const LADO = 2 // metros do desenho (repete a cada 2 m)
  const W = 2048
  const px = W / LADO
  const JUNTA = 0.06
  const PLACA_L = 1
  const PLACA_P = 0.5

  const c = document.createElement('canvas')
  const h = document.createElement('canvas')
  c.width = c.height = h.width = h.height = W
  const g = c.getContext('2d')!
  const gh = h.getContext('2d')!

  // Fundo: a grama, repetida no tamanho real.
  const lado = (f: Foto) => Math.round(f.config.metros * px)
  const ladoG = lado(grama)
  const fg = fotoNaCor(grama, corGrama, 1024)
  for (let y = 0; y < W; y += ladoG) for (let x = 0; x < W; x += ladoG) g.drawImage(fg, x, y, ladoG, ladoG)
  // Grama da junta mais baixa e sombreada pelas placas, com falhas de terra aqui e ali.
  g.fillStyle = 'rgba(38,34,22,0.38)'
  g.fillRect(0, 0, W, W)
  const rt = sorteio(77)
  for (let k = 0; k < 500; k++) {
    g.fillStyle = `rgba(${60 + rt() * 30},${48 + rt() * 20},${30 + rt() * 15},${0.25 + rt() * 0.4})`
    g.beginPath()
    g.ellipse(rt() * W, rt() * W, 4 + rt() * 14, 3 + rt() * 8, rt() * Math.PI, 0, Math.PI * 2)
    g.fill()
  }
  gh.fillStyle = '#4a4a4a'
  gh.fillRect(0, 0, W, W)

  const fc = fotoNaCor(concreto, cor, 1024)
  const ladoC = lado(concreto)
  const r = sorteio(41)
  const placas: [number, number, number, number][] = []
  for (let fileira = 0; fileira < LADO / PLACA_P; fileira++) {
    const desloc = fileira % 2 ? PLACA_L / 2 : 0
    for (let k = -1; k < LADO / PLACA_L + 1; k++) {
      const x = (k * PLACA_L + desloc) * px + (JUNTA / 2) * px
      const y = (fileira * PLACA_P + JUNTA / 2) * px
      placas.push([x, y, (PLACA_L - JUNTA) * px, (PLACA_P - JUNTA) * px])
    }
  }
  for (const [x, y, w, hh] of placas) {
    // Cada placa com um trecho próprio da foto e um tom levemente diferente.
    const ox = r() * ladoC
    const oy = r() * ladoC
    const tom = (r() - 0.5) * 0.12
    for (const dx of [-W, 0, W]) {
      g.save()
      g.beginPath()
      g.roundRect(x + dx, y, w, hh, 6)
      g.clip()
      for (let yy = y - oy; yy < y + hh; yy += ladoC) for (let xx = x + dx - ox; xx < x + dx + w; xx += ladoC) g.drawImage(fc, xx, yy, ladoC, ladoC)
      g.fillStyle = tom > 0 ? `rgba(255,255,255,${tom})` : `rgba(0,0,0,${-tom})`
      g.fillRect(x + dx, y, w, hh)
      // Borda da placa um pouco mais escura (sujeira e sombra da grama na quina).
      g.strokeStyle = 'rgba(30,30,25,0.35)'
      g.lineWidth = 5
      g.stroke()
      g.restore()
      gh.fillStyle = '#d8d8d8'
      gh.beginPath()
      gh.roundRect(x + dx, y, w, hh, 6)
      gh.fill()
    }
  }
  // Fios de grama invadindo a borda das placas.
  for (let k = 0; k < 6000; k++) {
    const [x, y, w, hh] = placas[Math.floor(r() * placas.length)]
    const lado4 = Math.floor(r() * 4)
    const px0 = lado4 < 2 ? x + r() * w : lado4 === 2 ? x : x + w
    const py0 = lado4 < 2 ? (lado4 === 0 ? y : y + hh) : y + r() * hh
    const ang = r() * Math.PI * 2
    const comp = 4 + r() * 10
    const v = 0.6 + r() * 0.5
    g.strokeStyle = `rgba(${Math.round(62 * v)},${Math.round(84 * v)},${Math.round(38 * v)},0.8)`
    g.lineWidth = 1.2 + r()
    g.beginPath()
    g.moveTo(px0, py0)
    g.lineTo(px0 + Math.cos(ang) * comp, py0 + Math.sin(ang) * comp)
    g.stroke()
  }
  // Poros do concreto e fios da grama, de leve, no relevo.
  gh.globalAlpha = 0.25
  gh.globalCompositeOperation = 'multiply'
  gh.drawImage(c, 0, 0)
  const pronta2 = { ...texturas(c, h, [LADO, LADO], { relevo: 1.6, aspereza: 0.85, variacao: 0.25, suavizar: 1.5 }), relevo: 1, aspereza: 1 }
  cache.set(chave, pronta2)
  return pronta2
}
