// Prepara o .glb da poltrona de couro do living do Bellver a partir da malha crua gerada por IA (hy3d):
// uma malha só, sem material, em coordenadas normalizadas (-1..1).
//   node scripts/poltrona-glb.mjs <entrada.glb> [saida.glb]
// - Escala real (largura LARG m), base no chão (y = 0), centrada em x/z, frente para +z.
// - Suaviza o "ruído" da IA (Taubin: não encolhe a peça).
// - Separa em duas malhas pelo formato: "Madeira" (estrutura) e "Couro" (faixa do assento/encosto).
// - Normais suaves por vértice, sem dividir quinas.
import { readFileSync, writeFileSync } from 'node:fs'

const [entrada, saida = 'src/assets/moveis/poltrona-couro-bellver.glb'] = process.argv.slice(2)
const LARG = 0.72

// --- Lê o .glb (1 malha: índices uint32 + POSITION) -----------------------------------------------
const buf = readFileSync(entrada)
const jl = buf.readUInt32LE(12)
const js = JSON.parse(buf.toString('utf8', 20, 20 + jl))
const bin = 20 + jl + 8
const fatia = (v) => buf.buffer.slice(buf.byteOffset + bin + (v.byteOffset ?? 0), buf.byteOffset + bin + (v.byteOffset ?? 0) + v.byteLength)
const prim = js.meshes[0].primitives[0]
const idx = new Uint32Array(fatia(js.bufferViews[js.accessors[prim.indices].bufferView]))
const pos = new Float32Array(fatia(js.bufferViews[js.accessors[prim.attributes.POSITION].bufferView]))
const nv = pos.length / 3
const nt = idx.length / 3

// --- Suavização de Taubin (λ/μ) sobre a vizinhança da malha ----------------------------------------
const viz = Array.from({ length: nv }, () => new Set())
for (let t = 0; t < nt; t++)
  for (let k = 0; k < 3; k++) {
    const a = idx[t * 3 + k]
    const b = idx[t * 3 + ((k + 1) % 3)]
    viz[a].add(b)
    viz[b].add(a)
  }
const vizArr = viz.map((s) => [...s])
function passo(f) {
  const novo = new Float32Array(pos)
  for (let i = 0; i < nv; i++) {
    const vs = vizArr[i]
    if (!vs.length) continue
    for (let a = 0; a < 3; a++) {
      let m = 0
      for (const j of vs) m += pos[j * 3 + a]
      m /= vs.length
      novo[i * 3 + a] = pos[i * 3 + a] + f * (m - pos[i * 3 + a])
    }
  }
  pos.set(novo)
}
for (let k = 0; k < Number(process.env.SUAVE ?? 0); k++) {
  passo(0.5)
  passo(-0.53)
}

// --- Caixa, escala e posição ---------------------------------------------------------------------
const min = [Infinity, Infinity, Infinity]
const max = [-Infinity, -Infinity, -Infinity]
for (let i = 0; i < nv; i++)
  for (let a = 0; a < 3; a++) {
    min[a] = Math.min(min[a], pos[i * 3 + a])
    max[a] = Math.max(max[a], pos[i * 3 + a])
  }
const esc = LARG / (max[0] - min[0])
const cx = (min[0] + max[0]) / 2
const cz = (min[2] + max[2]) / 2
for (let i = 0; i < nv; i++) {
  pos[i * 3] = (pos[i * 3] - cx) * esc
  pos[i * 3 + 1] = (pos[i * 3 + 1] - min[1]) * esc
  pos[i * 3 + 2] = (pos[i * 3 + 2] - cz) * esc
}
const dim = [0, 1, 2].map((a) => +((max[a] - min[a]) * esc).toFixed(3))
console.log('dimensões (m) l × a × p:', dim.join(' × '))

// --- Separação madeira × couro -----------------------------------------------------------------
// Espessura em cada triângulo: raio do centro para dentro (contra a normal) até a face oposta. O couro é
// uma lâmina (poucos mm); a madeira são barras e tábuas (centímetros).
const cen = new Float32Array(nt * 3)
const nTri = new Float32Array(nt * 3)
for (let t = 0; t < nt; t++) {
  const [a, b, c] = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]]
  const e1 = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k])
  const e2 = [0, 1, 2].map((k) => pos[c * 3 + k] - pos[a * 3 + k])
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
  const l = Math.hypot(...n) || 1
  for (let k = 0; k < 3; k++) {
    cen[t * 3 + k] = (pos[a * 3 + k] + pos[b * 3 + k] + pos[c * 3 + k]) / 3
    nTri[t * 3 + k] = n[k] / l
  }
}
// Grade uniforma para acelerar os raios.
const CEL = 0.02
const chave = (i, j, k) => (i * 1024 + j) * 1024 + k
const grade = new Map()
for (let t = 0; t < nt; t++) {
  const lo = [Infinity, Infinity, Infinity]
  const hi = [-Infinity, -Infinity, -Infinity]
  for (let v = 0; v < 3; v++)
    for (let k = 0; k < 3; k++) {
      const x = pos[idx[t * 3 + v] * 3 + k] + 1
      lo[k] = Math.min(lo[k], Math.floor(x / CEL))
      hi[k] = Math.max(hi[k], Math.floor(x / CEL))
    }
  for (let i = lo[0]; i <= hi[0]; i++)
    for (let j = lo[1]; j <= hi[1]; j++)
      for (let k = lo[2]; k <= hi[2]; k++) {
        const ch = chave(i, j, k)
        const l = grade.get(ch)
        if (l) l.push(t)
        else grade.set(ch, [t])
      }
}
/** Distância do raio (o, d) até o triângulo t (Möller–Trumbore), ou Infinity. */
function bate(o, d, t) {
  const a = idx[t * 3] * 3
  const b = idx[t * 3 + 1] * 3
  const c = idx[t * 3 + 2] * 3
  const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2]
  const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2]
  const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x
  const det = e1x * px + e1y * py + e1z * pz
  if (Math.abs(det) < 1e-12) return Infinity
  const inv = 1 / det
  const sx = o[0] - pos[a], sy = o[1] - pos[a + 1], sz = o[2] - pos[a + 2]
  const u = (sx * px + sy * py + sz * pz) * inv
  if (u < 0 || u > 1) return Infinity
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x
  const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv
  if (v < 0 || u + v > 1) return Infinity
  const dist = (e2x * qx + e2y * qy + e2z * qz) * inv
  return dist > 1e-5 ? dist : Infinity
}
const MAXE = 0.08
function espessura(t) {
  const d = [-nTri[t * 3], -nTri[t * 3 + 1], -nTri[t * 3 + 2]]
  const o = [cen[t * 3] + d[0] * 1e-4, cen[t * 3 + 1] + d[1] * 1e-4, cen[t * 3 + 2] + d[2] * 1e-4]
  let melhor = Infinity
  const vistos = new Set([t])
  for (let s = 0; s <= MAXE; s += CEL / 2) {
    const p = [o[0] + d[0] * s + 1, o[1] + d[1] * s + 1, o[2] + d[2] * s + 1]
    const l = grade.get(chave(Math.floor(p[0] / CEL), Math.floor(p[1] / CEL), Math.floor(p[2] / CEL)))
    if (l)
      for (const u of l) {
        if (vistos.has(u)) continue
        vistos.add(u)
        melhor = Math.min(melhor, bate(o, d, u))
      }
    if (melhor < s) break
  }
  return melhor
}
const esp = new Float32Array(nt)
for (let t = 0; t < nt; t++) esp[t] = espessura(t)
{
  const h = new Array(17).fill(0)
  for (let t = 0; t < nt; t++) h[Math.min(16, Math.floor(esp[t] / 0.005))]++
  console.log('espessura (5 mm por faixa, última = > 8 cm / sem saída):', h.join(' '))
}
const LAMINA = Number(process.env.LAMINA ?? 0.012)
// Semente do couro: o que é lâmina fina.
const couro = new Uint8Array(nt)
for (let t = 0; t < nt; t++) couro[t] = esp[t] < LAMINA ? 1 : 0
const triViz = Array.from({ length: nt }, () => [])
{
  const porAresta = new Map()
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const a = idx[t * 3 + k]
      const b = idx[t * 3 + ((k + 1) % 3)]
      const ch = a < b ? a * nv + b : b * nv + a
      const o = porAresta.get(ch)
      if (o === undefined) porAresta.set(ch, t)
      else {
        triViz[t].push(o)
        triViz[o].push(t)
      }
    }
}
// Fica só com as regiões finas grandes (a faixa); farpas finas soltas na madeira voltam a ser madeira.
{
  const comp = new Int32Array(nt).fill(-1)
  const tam = []
  for (let t = 0; t < nt; t++) {
    if (!couro[t] || comp[t] >= 0) continue
    const id = tam.length
    const pilha = [t]
    comp[t] = id
    let n = 0
    while (pilha.length) {
      const a = pilha.pop()
      n++
      for (const b of triViz[a]) if (couro[b] && comp[b] < 0) ((comp[b] = id), pilha.push(b))
    }
    tam.push(n)
  }
  for (let t = 0; t < nt; t++) if (couro[t] && tam[comp[t]] < Number(process.env.MINREG ?? 400)) couro[t] = 0
  console.log('regiões finas:', tam.filter((n) => n >= 400).sort((a, b) => b - a).join(', '))
  let xMax = 0
  for (let t = 0; t < nt; t++) if (couro[t]) xMax = Math.max(xMax, Math.abs(cen[t * 3]))
  console.log('couro até |x| =', xMax.toFixed(3))
}
// Cresce a faixa pelas bordas (onde ela engrossa ao encostar na estrutura), sem passar das laterais.
const XIN = Number(process.env.XIN ?? 0.27)
const CRESCE = Number(process.env.CRESCE ?? 0.022)
for (let p = 0; p < Number(process.env.PASSOS ?? 12); p++) {
  const novo = couro.slice()
  for (let t = 0; t < nt; t++) {
    if (couro[t] || esp[t] > CRESCE || Math.abs(cen[t * 3]) > XIN) continue
    if (triViz[t].some((o) => couro[o])) novo[t] = 1
  }
  couro.set(novo)
}
// Limpa ilhas pequenas: cada triângulo segue a maioria dos vizinhos (algumas passadas).
for (let p = 0; p < Number(process.env.LIMPA ?? 3); p++) {
  const novo = couro.slice()
  for (let t = 0; t < nt; t++) {
    const vs = triViz[t]
    if (!vs.length) continue
    let s = 0
    for (const o of vs) s += couro[o]
    if (s * 2 > vs.length) novo[t] = 1
    else if (s * 2 < vs.length) novo[t] = 0
  }
  couro.set(novo)
}

// --- Normais suaves (por área) --------------------------------------------------------------------
const nor = new Float32Array(nv * 3)
for (let t = 0; t < nt; t++) {
  const [a, b, c] = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]]
  const e1 = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k])
  const e2 = [0, 1, 2].map((k) => pos[c * 3 + k] - pos[a * 3 + k])
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
  for (const i of [a, b, c]) for (let k = 0; k < 3; k++) nor[i * 3 + k] += n[k]
}
for (let i = 0; i < nv; i++) {
  const l = Math.hypot(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]) || 1
  for (let k = 0; k < 3; k++) nor[i * 3 + k] /= l
}

// --- Escreve o .glb: uma malha por material, vértices reindexados ------------------------------------
const partes = []
for (const [nome, alvo, cor] of [
  ['Madeira', 0, [0.55, 0.36, 0.2, 1]],
  ['Couro', 1, [0.62, 0.38, 0.2, 1]],
]) {
  const mapa = new Int32Array(nv).fill(-1)
  const P = []
  const N = []
  const I = []
  for (let t = 0; t < nt; t++) {
    if (couro[t] !== alvo) continue
    for (let k = 0; k < 3; k++) {
      const i = idx[t * 3 + k]
      if (mapa[i] < 0) {
        mapa[i] = P.length / 3
        P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])
        N.push(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2])
      }
      I.push(mapa[i])
    }
  }
  partes.push({ nome, cor, P: new Float32Array(P), N: new Float32Array(N), I: new Uint32Array(I) })
  console.log(nome, 'triângulos:', I.length / 3)
}

const blobs = []
let off = 0
const bufferViews = []
const accessors = []
const add = (arr, target) => {
  const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength)
  bufferViews.push({ buffer: 0, byteOffset: off, byteLength: b.length, target })
  blobs.push(b)
  off += b.length
  const pad = (4 - (off % 4)) % 4
  if (pad) {
    blobs.push(Buffer.alloc(pad))
    off += pad
  }
  return bufferViews.length - 1
}
const meshes = []
const materials = []
const nodes = []
for (const p of partes) {
  const mn = [Infinity, Infinity, Infinity]
  const mx = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < p.P.length; i++) {
    mn[i % 3] = Math.min(mn[i % 3], p.P[i])
    mx[i % 3] = Math.max(mx[i % 3], p.P[i])
  }
  const vp = add(p.P, 34962)
  accessors.push({ bufferView: vp, componentType: 5126, count: p.P.length / 3, type: 'VEC3', min: mn, max: mx })
  const ap = accessors.length - 1
  accessors.push({ bufferView: add(p.N, 34962), componentType: 5126, count: p.N.length / 3, type: 'VEC3' })
  const an = accessors.length - 1
  accessors.push({ bufferView: add(p.I, 34963), componentType: 5125, count: p.I.length, type: 'SCALAR' })
  const ai = accessors.length - 1
  materials.push({ name: p.nome, pbrMetallicRoughness: { baseColorFactor: p.cor, metallicFactor: 0, roughnessFactor: 0.6 } })
  meshes.push({ name: p.nome, primitives: [{ attributes: { POSITION: ap, NORMAL: an }, indices: ai, material: materials.length - 1 }] })
  nodes.push({ name: p.nome, mesh: meshes.length - 1 })
}
const doc = {
  asset: { version: '2.0', generator: 'scripts/poltrona-glb.mjs' },
  scene: 0,
  scenes: [{ nodes: nodes.map((_, i) => i) }],
  nodes,
  meshes,
  materials,
  accessors,
  bufferViews,
  buffers: [{ byteLength: off }],
}
let jsonBuf = Buffer.from(JSON.stringify(doc))
jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)])
const binBuf = Buffer.concat(blobs)
const head = Buffer.alloc(12)
head.write('glTF', 0)
head.writeUInt32LE(2, 4)
head.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + binBuf.length, 8)
const ch = (len, tipo) => {
  const b = Buffer.alloc(8)
  b.writeUInt32LE(len, 0)
  b.write(tipo, 4)
  return b
}
writeFileSync(saida, Buffer.concat([head, ch(jsonBuf.length, 'JSON'), jsonBuf, ch(binBuf.length, 'BIN\0'), binBuf]))
console.log('ok', saida)
