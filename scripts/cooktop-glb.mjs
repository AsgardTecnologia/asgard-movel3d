// Prepara o .glb do cooktop a gás de 5 bocas da cozinha do Bellver a partir da malha crua da IA (hy3d).
//   node scripts/cooktop-glb.mjs <entrada.glb> [saida.glb]
// - Tamanho real: 75 cm de largura (≈ 75 × 49 cm), base no chão (y = 0), botões na frente (+z).
// - Separa pelo formato: vidro (a placa, até 13,5 mm), botões (faixa da frente, no meio), queimadores (anéis
//   em volta do centro de cada boca, baixos) e grelhas (o resto: ferro fundido).
import { ajustarTamanho, centros, escreverGlb, lerGlb, normais } from './glb-comum.mjs'

const [entrada, saida = 'src/assets/moveis/cooktop-bellver.glb'] = process.argv.slice(2)
const { pos, idx } = lerGlb(entrada)
const [l, a, p] = ajustarTamanho(pos, 0.75)
console.log(`dimensões (m) l × a × p: ${l} × ${a} × ${p}`)
const nt = idx.length / 3
const c = centros(pos, idx)

/** A placa: face de baixo até ≈ 7 mm, face de cima em ≈ 11 mm (com o ruído da IA, até 13,5 mm). */
const TOPO_VIDRO = 0.0135
/** Botões: faixa da frente, no meio. */
// (o vidro em volta deles sobe uns milímetros: só conta como botão o que passa de 1,6 cm)
const ehBotao = (x, y, z) => y > 0.016 && z > p / 2 - 0.1 && Math.abs(x) < 0.14

// Centros das 5 bocas: k-médias no plano sobre o que fica logo acima do vidro (anéis dos queimadores),
// começando pelas 4 quinas e o meio.
const bocas = [
  [-l * 0.36, -p * 0.24],
  [l * 0.36, -p * 0.24],
  [-l * 0.36, p * 0.22],
  [l * 0.36, p * 0.22],
  [0, -p * 0.05],
]
for (let it = 0; it < 12; it++) {
  const soma = bocas.map(() => [0, 0, 0])
  for (let t = 0; t < nt; t++) {
    const [x, y, z] = [c[t * 3], c[t * 3 + 1], c[t * 3 + 2]]
    if (y < TOPO_VIDRO || y > 0.03 || ehBotao(x, y, z)) continue
    let melhor = 0
    let dm = Infinity
    bocas.forEach(([bx, bz], k) => {
      const d = Math.hypot(x - bx, z - bz)
      if (d < dm) ((dm = d), (melhor = k))
    })
    if (dm > 0.1) continue
    soma[melhor][0] += x
    soma[melhor][1] += z
    soma[melhor][2]++
  }
  bocas.forEach((b, k) => soma[k][2] && ((b[0] = soma[k][0] / soma[k][2]), (b[1] = soma[k][1] / soma[k][2])))
}
console.log('bocas (x, z):', bocas.map(([x, z]) => `(${x.toFixed(3)}, ${z.toFixed(3)})`).join(' '))

// A boca do meio (tripla chama) é maior que as outras quatro.
const RAIO_QUEIMADOR = [0.068, 0.068, 0.068, 0.068, 0.085]

// Vidro temperado é plano: a malha da IA tem ondulações na face de cima (reflexos tortos). Os vértices
// dessa face (normal para cima, na faixa do topo do vidro, fora dos rebaixos das bocas) vão para a mesma
// altura; o tampo vira um espelho liso.
{
  const nor = normais(pos, idx)
  let soma = 0
  const planos = []
  for (let i = 0; i < pos.length / 3; i++) {
    const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]
    // Também os calombos de 1–2 mm acima dele (pés das grelhas são verticais: a normal os deixa de fora).
    if (y < 0.009 || y > 0.02 || nor[i * 3 + 1] < (y > TOPO_VIDRO ? 0.5 : 0.8)) continue
    if (ehBotao(x, 0.02, z) || bocas.some(([bx, bz], k) => Math.hypot(x - bx, z - bz) < RAIO_QUEIMADOR[k] + 0.01)) continue
    planos.push(i)
    soma += y
  }
  // Altura do plano: a da face de cima (sem os calombos), não a média de tudo.
  const topo = Math.min(soma / planos.length, 0.0119)
  for (const i of planos) pos[i * 3 + 1] = topo
  c.set(centros(pos, idx))
  console.log(`vidro aplainado: ${planos.length} vértices em y = ${(topo * 1000).toFixed(1)} mm`)
}
const ALTURA_QUEIMADOR = 0.042
const VIDRO = 0
const GRELHA = 1
const QUEIMADOR = 2
const BOTAO = 3
const parteDe = new Uint8Array(nt)
for (let t = 0; t < nt; t++) {
  const [x, y, z] = [c[t * 3], c[t * 3 + 1], c[t * 3 + 2]]
  if (y <= TOPO_VIDRO) parteDe[t] = VIDRO
  else if (ehBotao(x, y, z)) parteDe[t] = BOTAO
  else if (y < ALTURA_QUEIMADOR && bocas.some(([bx, bz], k) => Math.hypot(x - bx, z - bz) < RAIO_QUEIMADOR[k])) parteDe[t] = QUEIMADOR
  else parteDe[t] = GRELHA
}

// sRGB → linear (o glTF guarda a cor em linear).
const lin = (hex) => [0, 2, 4].map((i) => Math.pow(parseInt(hex.slice(i + 1, i + 3), 16) / 255, 2.2))
escreverGlb(
  saida,
  pos,
  idx,
  parteDe,
  [
    { nome: 'Vidro', cor: lin('#0e0f11'), aspereza: 0.08, metal: 0 },
    { nome: 'Grelha', cor: lin('#1d1d1e'), aspereza: 0.7, metal: 0.35 },
    { nome: 'Queimador', cor: lin('#3a3a3c'), aspereza: 0.45, metal: 0.7 },
    { nome: 'Botao', cor: lin('#b9bcbf'), aspereza: 0.3, metal: 0.9 },
  ],
  'scripts/cooktop-glb.mjs',
)
