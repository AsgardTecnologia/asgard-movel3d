// Prepara um .glb gerado por IA (foto-para-glb.mjs ou hy3d.dev) para a planta do Bellver:
//   node scripts/preparar-glb.mjs <entrada.glb> <peça> [saida.glb]
// - Tamanho real (pela medida da peça em PECAS), base no chão, centrado, frente para +z (GIRO corrige).
// - Separa em partes pela regra da peça (faixa de altura, distância do eixo, espessura) e grava uma malha
//   por parte com cor PBR: o .glb fica com cara de produto sozinho; no Bellver cada parte vira um
//   revestimento do decorado (MODELOS em src/lib/bellverMoveis.ts).
// Peças com regra própria complicada continuam em scripts/<peça>-glb.mjs (poltrona, cooktop).
import { ajustarTamanho, centros, escreverGlb, lerGlb } from './glb-comum.mjs'

/** sRGB → linear (o glTF guarda a cor em linear). */
const lin = (hex) => [0, 2, 4].map((i) => Math.pow(parseInt(hex.slice(i + 1, i + 3), 16) / 255, 2.2))
const parte = (nome, cor, aspereza = 0.8, metal = 0) => ({ nome, cor: lin(cor), aspereza, metal })

/**
 * Cada peça: medida real (eixo l | a | p, em m), giro (graus em y, se o modelo vier de lado), as partes e
 * a regra `de(x, y, z, t)` que diz a parte de cada triângulo (índice em `partes`). x, y, z em metros (y = 0
 * no chão); t = { l, a, p } as dimensões da peça.
 */
const PECAS = {
  sofa: {
    medida: ['l', 2.2],
    partes: [parte('Tecido', '#a5532f', 0.95), parte('Pes', '#1f1f1f', 0.5, 0.6)],
    // Pés: o que fica nos 6 cm de baixo.
    de: (x, y) => (y < 0.06 ? 1 : 0),
  },
  'mesa-centro': {
    medida: ['l', 1.5],
    partes: [parte('Tampo', '#6b4a33', 0.45), parte('Base', '#1c1c1c', 0.5, 0.5)],
    // Tampo: os 4 cm de cima.
    de: (x, y, z, t) => (y > t.a - 0.04 ? 0 : 1),
  },
  puff: {
    medida: ['l', 0.55],
    partes: [parte('Tecido', '#a5532f', 0.95)],
    de: () => 0,
  },
  'mesa-apoio': {
    medida: ['a', 0.6],
    partes: [parte('Metal', '#1c1c1c', 0.45, 0.6)],
    de: () => 0,
  },
  luminaria: {
    medida: ['a', 1.6],
    partes: [parte('Metal', '#1c1c1c', 0.45, 0.6)],
    de: () => 0,
  },
  'vaso-planta': {
    medida: ['a', 1.5],
    partes: [parte('Vaso', '#e9e4da', 0.35), parte('Folhas', '#4d6a3c', 0.65)],
    // Vaso: até 35% da altura e perto do eixo.
    de: (x, y, z, t) => (y < t.a * 0.35 && Math.hypot(x, z) < Math.max(t.l, t.p) * 0.3 ? 0 : 1),
  },
  'mesa-jantar': {
    medida: ['l', 1.8],
    partes: [parte('Tampo', '#8a6243', 0.45), parte('Base', '#6b4a33', 0.5)],
    de: (x, y, z, t) => (y > t.a - 0.04 ? 0 : 1),
  },
  'cadeira-jantar': {
    medida: ['a', 0.82],
    partes: [parte('Estofado', '#3a3b3d', 0.95), parte('Pes', '#1c1c1c', 0.45, 0.6)],
    // Pés: abaixo do assento (≈ 42 cm).
    de: (x, y) => (y < 0.42 ? 1 : 0),
  },
}

const [entrada, nome, saidaArg] = process.argv.slice(2)
const peca = PECAS[nome]
if (!entrada || !peca) {
  console.error(`uso: node scripts/preparar-glb.mjs <entrada.glb> <peça>\npeças: ${Object.keys(PECAS).join(', ')}`)
  process.exit(1)
}
const saida = saidaArg ?? `src/assets/moveis/${nome}-bellver.glb`
const { pos, idx } = lerGlb(entrada)

// Giro (se o modelo vier de lado/de costas): GIRO=<graus> na linha de comando ou `giro` na peça.
const giro = ((Number(process.env.GIRO ?? peca.giro ?? 0) * Math.PI) / 180) || 0
if (giro)
  for (let i = 0; i < pos.length; i += 3) {
    const [x, z] = [pos[i], pos[i + 2]]
    pos[i] = x * Math.cos(giro) + z * Math.sin(giro)
    pos[i + 2] = -x * Math.sin(giro) + z * Math.cos(giro)
  }

// Escala pela medida pedida (largura, altura ou profundidade).
const [eixo, metros] = peca.medida
const bruto = ajustarTamanho(pos, 1)
const fator = metros / { l: bruto[0], a: bruto[1], p: bruto[2] }[eixo]
for (let i = 0; i < pos.length; i++) pos[i] *= fator
const t = { l: bruto[0] * fator, a: bruto[1] * fator, p: bruto[2] * fator }
console.log(`${nome}: ${t.l.toFixed(2)} × ${t.a.toFixed(2)} × ${t.p.toFixed(2)} m (l × a × p)`)

const c = centros(pos, idx)
const parteDe = new Uint8Array(idx.length / 3)
for (let k = 0; k < parteDe.length; k++) parteDe[k] = peca.de(c[k * 3], c[k * 3 + 1], c[k * 3 + 2], t)
escreverGlb(saida, pos, idx, parteDe, peca.partes, `scripts/preparar-glb.mjs (${nome})`)
