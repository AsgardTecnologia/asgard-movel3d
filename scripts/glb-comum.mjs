// Ler e escrever .glb simples (malha crua de IA: índices uint32 + POSITION), para os scripts que preparam
// modelos (scripts/*-glb.mjs). Sem dependências.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** Lê a 1ª malha: { pos: Float32Array (xyz), idx: Uint32Array }. */
export function lerGlb(arquivo) {
  const buf = readFileSync(arquivo)
  if (buf.toString('utf8', 0, 4) !== 'glTF') throw new Error(`${arquivo} não é .glb`)
  const jl = buf.readUInt32LE(12)
  const js = JSON.parse(buf.toString('utf8', 20, 20 + jl))
  const bin = 20 + jl + 8
  const fatia = (v) => buf.buffer.slice(buf.byteOffset + bin + (v.byteOffset ?? 0), buf.byteOffset + bin + (v.byteOffset ?? 0) + v.byteLength)
  const prim = js.meshes[0].primitives[0]
  const idx = new Uint32Array(fatia(js.bufferViews[js.accessors[prim.indices].bufferView]))
  const pos = new Float32Array(fatia(js.bufferViews[js.accessors[prim.attributes.POSITION].bufferView]))
  return { pos, idx }
}

/** Escala para `largura` m em x, base no chão (y = 0), centrada em x/z. Devolve as dimensões [l, a, p]. */
export function ajustarTamanho(pos, largura) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < pos.length; i++) {
    min[i % 3] = Math.min(min[i % 3], pos[i])
    max[i % 3] = Math.max(max[i % 3], pos[i])
  }
  const esc = largura / (max[0] - min[0])
  const cx = (min[0] + max[0]) / 2
  const cz = (min[2] + max[2]) / 2
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = (pos[i] - cx) * esc
    pos[i + 1] = (pos[i + 1] - min[1]) * esc
    pos[i + 2] = (pos[i + 2] - cz) * esc
  }
  return [0, 1, 2].map((a) => +((max[a] - min[a]) * esc).toFixed(3))
}

/** Centro de cada triângulo (xyz). */
export function centros(pos, idx) {
  const c = new Float32Array(idx.length)
  for (let t = 0; t < idx.length / 3; t++)
    for (let k = 0; k < 3; k++) c[t * 3 + k] = (pos[idx[t * 3] * 3 + k] + pos[idx[t * 3 + 1] * 3 + k] + pos[idx[t * 3 + 2] * 3 + k]) / 3
  return c
}

/** Normais suaves por vértice (média das faces, pesada pela área). */
export function normais(pos, idx) {
  const nor = new Float32Array(pos.length)
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]]
    const e1 = [0, 1, 2].map((k) => pos[b * 3 + k] - pos[a * 3 + k])
    const e2 = [0, 1, 2].map((k) => pos[c * 3 + k] - pos[a * 3 + k])
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) nor[i * 3 + k] += n[k]
  }
  for (let i = 0; i < nor.length; i += 3) {
    const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1
    for (let k = 0; k < 3; k++) nor[i + k] /= l
  }
  return nor
}

/**
 * Cada triângulo vira de uma parte (`parteDe[t]` = índice em `partes`); grava um .glb com uma malha (e um
 * material PBR com a cor dela) por parte. partes: [{ nome, cor: [r, g, b], aspereza, metal }]
 */
export function escreverGlb(arquivo, pos, idx, parteDe, partes, gerador) {
  const nor = normais(pos, idx)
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
  partes.forEach((parte, alvo) => {
    const mapa = new Int32Array(pos.length / 3).fill(-1)
    const P = []
    const N = []
    const I = []
    for (let t = 0; t < idx.length / 3; t++) {
      if (parteDe[t] !== alvo) continue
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
    console.log(`${parte.nome}: ${I.length / 3} triângulos`)
    if (!I.length) return
    const p = new Float32Array(P)
    const mn = [Infinity, Infinity, Infinity]
    const mx = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < p.length; i++) {
      mn[i % 3] = Math.min(mn[i % 3], p[i])
      mx[i % 3] = Math.max(mx[i % 3], p[i])
    }
    accessors.push({ bufferView: add(p, 34962), componentType: 5126, count: p.length / 3, type: 'VEC3', min: mn, max: mx })
    accessors.push({ bufferView: add(new Float32Array(N), 34962), componentType: 5126, count: p.length / 3, type: 'VEC3' })
    accessors.push({ bufferView: add(new Uint32Array(I), 34963), componentType: 5125, count: I.length, type: 'SCALAR' })
    const a = accessors.length
    materials.push({
      name: parte.nome,
      pbrMetallicRoughness: { baseColorFactor: [...parte.cor, 1], metallicFactor: parte.metal ?? 0, roughnessFactor: parte.aspereza ?? 0.6 },
    })
    meshes.push({ name: parte.nome, primitives: [{ attributes: { POSITION: a - 3, NORMAL: a - 2 }, indices: a - 1, material: materials.length - 1 }] })
    nodes.push({ name: parte.nome, mesh: meshes.length - 1 })
  })
  const doc = {
    asset: { version: '2.0', generator: gerador },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: off }],
  }
  let json = Buffer.from(JSON.stringify(doc))
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)])
  const binario = Buffer.concat(blobs)
  const cab = Buffer.alloc(12)
  cab.write('glTF', 0)
  cab.writeUInt32LE(2, 4)
  cab.writeUInt32LE(12 + 8 + json.length + 8 + binario.length, 8)
  const pedaco = (len, tipo) => {
    const b = Buffer.alloc(8)
    b.writeUInt32LE(len, 0)
    b.write(tipo, 4)
    return b
  }
  writeFileSync(arquivo, Buffer.concat([cab, pedaco(json.length, 'JSON'), json, pedaco(binario.length, 'BIN\0'), binario]))
  console.log('ok', arquivo)
}

/** Confere se o .glb é só um modelo 3D (sem nada que execute ou busque coisas fora). */
export function verificarGlb(arquivo) {
  const b = readFileSync(arquivo)
  const notas = []
  const falha = (motivo) => ({ ok: false, motivo, notas })
  if (b.toString('utf8', 0, 4) !== 'glTF') {
    // A página às vezes devolve .obj/.ply: não é .glb, não seguimos.
    return falha(`não é .glb (começa com ${JSON.stringify(b.toString('latin1', 0, 8))})`)
  }
  if (b.readUInt32LE(4) !== 2) return falha('versão de glTF desconhecida')
  if (b.readUInt32LE(8) !== b.length) return falha(`tamanho declarado (${b.readUInt32LE(8)}) diferente do arquivo (${b.length}): há dados sobrando`)
  let off = 12
  let json = null
  let bin = null
  while (off + 8 <= b.length) {
    const len = b.readUInt32LE(off)
    const tipo = b.toString('latin1', off + 4, off + 8)
    if (tipo === 'JSON') json = JSON.parse(b.toString('utf8', off + 8, off + 8 + len).trim())
    else if (tipo === 'BIN\0') bin = off + 8
    else return falha(`bloco desconhecido no arquivo: ${JSON.stringify(tipo)}`)
    off += 8 + len
  }
  if (off !== b.length) return falha('bytes sobrando no fim do arquivo')
  if (!json) return falha('sem descrição JSON')
  // Nada de links: tudo tem de estar dentro do arquivo.
  const links = []
  const andar = (o) => {
    if (Array.isArray(o)) o.forEach(andar)
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) k === 'uri' ? links.push(String(v).slice(0, 80)) : andar(v)
  }
  andar(json)
  if (links.length) return falha(`referências externas: ${links.join(', ')}`)
  // Imagens embutidas: só PNG/JPEG/WebP de verdade.
  for (const [i, img] of (json.images ?? []).entries()) {
    const bv = json.bufferViews[img.bufferView]
    const ini = bin + (bv.byteOffset ?? 0)
    const h = b.subarray(ini, ini + 12)
    const png = h[0] === 0x89 && h.toString('latin1', 1, 4) === 'PNG'
    const jpg = h[0] === 0xff && h[1] === 0xd8
    const webp = h.toString('latin1', 0, 4) === 'RIFF' && h.toString('latin1', 8, 12) === 'WEBP'
    if (!png && !jpg && !webp) return falha(`imagem ${i} não é PNG/JPEG/WebP`)
  }
  // Assinaturas de executável / script / compactado escondidas no binário.
  const suspeitos = [/MZ\x90\x00/, /This program cannot be run/, /<script/i, /powershell/i, /cmd\.exe/i, /PK\x03\x04/, /%PDF-/, /\x7fELF/]
  const bruto = b.toString('latin1')
  for (const s of suspeitos) if (s.test(bruto)) return falha(`assinatura suspeita: ${s}`)
  const malhas = json.meshes?.length ?? 0
  const tris = (json.meshes ?? []).flatMap((m) => m.primitives).reduce((n, p) => n + (json.accessors[p.indices]?.count ?? 0) / 3, 0)
  notas.push(`estrutura ok: ${malhas} malha(s), ${Math.round(tris)} triângulos, ${json.images?.length ?? 0} textura(s), ${json.materials?.length ?? 0} material(is), sem links externos`)
  // Windows Defender, se houver.
  const defender = `${process.env.ProgramFiles ?? 'C:\\Program Files'}\\Windows Defender\\MpCmdRun.exe`
  if (existsSync(defender)) {
    try {
      const out = execFileSync(defender, ['-Scan', '-ScanType', '3', '-File', resolve(arquivo), '-DisableRemediation'], { encoding: 'utf8' })
      if (!/found no threats/i.test(out)) return falha('o Windows Defender acusou ameaça')
      notas.push('Windows Defender: nenhuma ameaça')
    } catch {
      return falha('o Windows Defender acusou ameaça (ou não conseguiu analisar)')
    }
  } else notas.push('Windows Defender não encontrado (só a checagem de estrutura foi feita)')
  return { ok: true, notas }
}
