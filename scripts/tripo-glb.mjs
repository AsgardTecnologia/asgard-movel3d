// Prepara um .glb gerado pela Tripo (MCP da Tripo ou tripo3d.ai) para a planta do Bellver:
//   node scripts/tripo-glb.mjs <entrada.glb> <peça> [saida.glb]
// - Confere a segurança (verificarGlb) antes de abrir.
// - Descompacta (EXT_meshopt_compression + KHR_mesh_quantization, como a Tripo entrega).
// - Tamanho real pela medida da peça, base no chão, centrado, frente para +z (GIRO=<graus> corrige).
// - Simplifica até `faces` triângulos (mantendo as costuras da textura).
// - Peças com textura: grava a malha com a foto da Tripo (reduzida a 1024 px) num .glb leve e quantizado.
//   Peças sem textura: separa em partes pela regra da peça e grava uma malha por parte (cada parte vira um
//   revestimento do decorado em MODELOS, src/lib/bellverMoveis.ts).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer'
import { centros, escreverGlb, verificarGlb } from './glb-comum.mjs'

const lin = (hex) => [0, 2, 4].map((i) => Math.pow(parseInt(hex.slice(i + 1, i + 3), 16) / 255, 2.2))
const parte = (nome, cor, aspereza = 0.8, metal = 0) => ({ nome, cor: lin(cor), aspereza, metal })

/**
 * medida: [eixo l|a|p, metros]; faces: limite de triângulos; textura: { aspereza } (mantém a foto) ou
 * partes + de(x, y, z, t) (pinta por regra; t = { l, a, p }).
 */
const PECAS = {
  'vaso-planta': { medida: ['a', 1.5], faces: 30000, textura: { aspereza: 0.85 } },
  abajur: {
    medida: ['a', 0.45],
    faces: 8000,
    // A textura da Tripo sai laranja (foto com luz quente): pinta base de louça e cúpula de linho.
    partes: [parte('Base', '#e9e4da', 0.35), parte('Cupula', '#efe6d6', 0.9)],
    de: (x, y, z, t) => (y > t.a * 0.5 ? 1 : 0),
  },
  // Peças geradas por texto (estilo do decorado da LP), só a forma: pintadas com os revestimentos do projeto.
  sofa: {
    medida: ['l', 2.2],
    faces: 16000,
    partes: [parte('Tecido', '#a5532f', 0.95), parte('Pes', '#1c1c1c', 0.45, 0.6)],
    de: (x, y) => (y < 0.05 ? 1 : 0),
  },
  puff: { medida: ['l', 0.55], faces: 8000, partes: [parte('Tecido', '#a5532f', 0.95)], de: () => 0 },
  'mesa-centro': {
    medida: ['l', 1.5],
    faces: 8000,
    partes: [parte('Tampo', '#5a3b26', 0.45), parte('Base', '#1c1c1c', 0.5, 0.4)],
    de: (x, y, z, t) => (y > t.a - 0.045 ? 0 : 1),
  },
  'mesa-apoio': { medida: ['a', 0.6], faces: 6000, partes: [parte('Metal', '#1c1c1c', 0.45, 0.6)], de: () => 0 },
  'cadeira-jantar': {
    medida: ['a', 0.85],
    faces: 10000,
    partes: [parte('Estofado', '#3a3b3d', 0.95), parte('Pes', '#1c1c1c', 0.5, 0.3)],
    // Pés: abaixo do assento.
    de: (x, y) => (y < 0.4 ? 1 : 0),
  },
  'mesa-jantar': {
    medida: ['l', 2.2],
    faces: 10000,
    partes: [parte('Tampo', '#c9a57a', 0.5), parte('Base', '#1c1c1c', 0.5, 0.4)],
    de: (x, y, z, t) => (y > t.a - 0.05 ? 0 : 1),
  },
  aparador: { medida: ['l', 1.8], faces: 12000, partes: [parte('Madeira', '#8a6243', 0.55)], de: () => 0 },
  'centro-mesa': {
    medida: ['l', 0.32],
    faces: 8000,
    partes: [parte('Bowl', '#e9e4da', 0.35), parte('Galho', '#5b4632', 0.8)],
    de: (x, y) => (y < 0.09 ? 0 : 1),
  },
  'arvore-galhos': {
    medida: ['a', 2.2],
    faces: 16000,
    partes: [parte('Vaso', '#d9d4ca', 0.6), parte('Galhos', '#5b4632', 0.85)],
    de: (x, y, z, t) => (y < t.a * 0.3 && Math.hypot(x, z) < Math.max(t.l, t.p) * 0.35 ? 0 : 1),
  },
  cama: {
    medida: ['l', 1.6],
    faces: 16000,
    partes: [parte('Base', '#8a6243', 0.55), parte('Edredom', '#f2efe8', 0.95), parte('Manta', '#b07a4a', 0.95), parte('Travesseiro', '#f7f5f0', 0.95)],
    // Cabeceira em -z: travesseiros no meio metro de trás; manta no meio metro da frente (peseira).
    de: (x, y, z, t) => (y < 0.22 ? 0 : z < -t.p / 2 + 0.55 && y > 0.45 ? 3 : z > t.p / 2 - 0.4 ? 2 : 1),
  },
  'cadeira-escrivaninha': {
    medida: ['a', 0.8],
    faces: 10000,
    partes: [parte('Couro', '#a8693a', 0.6), parte('Pes', '#1c1c1c', 0.45, 0.6)],
    de: (x, y) => (y < 0.4 ? 1 : 0),
  },
  'arandela-braco': { medida: ['p', 0.6], faces: 6000, partes: [parte('Metal', '#1c1c1c', 0.45, 0.6)], de: () => 0 },
  'poste-luz': { medida: ['a', 2.6], faces: 8000, partes: [parte('Metal', '#1c1c1c', 0.45, 0.6)], de: () => 0 },
  'criado-mudo': { medida: ['a', 0.48], faces: 8000, partes: [parte('Madeira', '#8a6243', 0.55)], de: () => 0 },
  cafeteira: { medida: ['a', 0.3], faces: 8000, partes: [parte('Corpo', '#151515', 0.4, 0.3)], de: () => 0 },
  'maquina-lavar': {
    medida: ['a', 0.85],
    faces: 12000,
    partes: [parte('Corpo', '#3b3d40', 0.4, 0.4), parte('Porta', '#0e0f11', 0.08)],
    // Porta: o vidro redondo da frente (centro a ~55% da altura).
    de: (x, y, z, t) => (z > t.p / 2 - 0.05 && Math.hypot(x, y - t.a * 0.55) < t.l * 0.3 ? 1 : 0),
  },
  // Cozinha, lavanderia e banhos.
  'vaso-sanitario': { medida: ['a', 0.78], faces: 10000, partes: [parte('Louca', '#f2f0ec', 0.2)], de: () => 0 },
  'cuba-apoio': { medida: ['l', 0.46], faces: 6000, partes: [parte('Louca', '#f2f0ec', 0.2)], de: () => 0 },
  misturador: { medida: ['a', 0.3], faces: 4000, partes: [parte('Metal', '#1c1c1c', 0.45, 0.6)], de: () => 0 },
  'torneira-cozinha': { medida: ['a', 0.42], faces: 5000, partes: [parte('Inox', '#c8c8c8', 0.3, 1)], de: () => 0 },
  geladeira: { medida: ['a', 1.85], faces: 6000, partes: [parte('Inox', '#c8c8c8', 0.3, 1)], de: () => 0 },
  'cesto-roupa': { medida: ['a', 0.55], faces: 12000, partes: [parte('Fibra', '#b08a5e', 0.85)], de: () => 0 },
  // Sofá curvo do living da Planta B (concavidade, o assento, para +z).
  'sofa-curvo': { medida: ['l', 2.6], faces: 16000, partes: [parte('Tecido', '#e8e2d6', 0.95)], de: () => 0 },
  // Laje técnica: condensadora (a grade do ventilador já aparece na forma).
  condensadora: { medida: ['l', 0.8], faces: 8000, partes: [parte('Corpo', '#eeeeec', 0.45)], de: () => 0 },
  'cuba-redonda': { medida: ['l', 0.4], faces: 6000, partes: [parte('Louca', '#f2f0ec', 0.2)], de: () => 0 },
  // Despensa (depósito ao lado da lavanderia).
  'cesto-organizador': { medida: ['l', 0.36], faces: 8000, partes: [parte('Fibra', '#b08a5e', 0.85)], de: () => 0 },
  pote: {
    medida: ['a', 0.22],
    faces: 3000,
    partes: [parte('Corpo', '#f2f0ec', 0.3), parte('Tampa', '#c9a67c', 0.6)],
    de: (x, y, z, t) => (y > t.a * 0.9 ? 1 : 0),
  },
  aspirador: { medida: ['a', 1.15], faces: 6000, partes: [parte('Corpo', '#3b3d40', 0.4, 0.3)], de: () => 0 },
}

const [entrada, nome, saidaArg] = process.argv.slice(2)
const peca = PECAS[nome]
if (!entrada || !peca) {
  console.error(`uso: node scripts/tripo-glb.mjs <entrada.glb> <peça> [saida.glb]\npeças: ${Object.keys(PECAS).join(', ')}`)
  process.exit(1)
}
const saida = saidaArg ?? `src/assets/moveis/${nome}-bellver.glb`

// 1. Segurança, antes de qualquer coisa.
const seguro = verificarGlb(entrada)
for (const l of seguro.notas) console.log('   ' + l)
if (!seguro.ok) {
  console.error(`REPROVADO: ${seguro.motivo}`)
  process.exit(3)
}

// 2. Lê e descompacta.
const b = readFileSync(entrada)
const js = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)).trim())
const binIni = 20 + b.readUInt32LE(12) + 8
const bin = b.subarray(binIni, binIni + b.readUInt32LE(binIni - 8))
await MeshoptDecoder.ready
await MeshoptSimplifier.ready

/** Bytes de um bufferView (descompactando se for meshopt). */
function vista(i) {
  const bv = js.bufferViews[i]
  const ext = bv.extensions?.EXT_meshopt_compression
  if (!ext) return bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength)
  const alvo = new Uint8Array(ext.count * ext.byteStride)
  const fonte = bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength)
  MeshoptDecoder.decodeGltfBuffer(alvo, ext.count, ext.byteStride, fonte, ext.mode, ext.filter ?? 'NONE')
  return alvo
}
const TAM = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
const COMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
/** Accessor → Float32Array (ou Uint32Array para índices), desfazendo a quantização. */
function ler(i, indices = false) {
  const a = js.accessors[i]
  const bv = js.bufferViews[a.bufferView]
  const dados = vista(a.bufferView)
  const dv = new DataView(dados.buffer, dados.byteOffset, dados.byteLength)
  const n = COMP[a.type]
  const t = TAM[a.componentType]
  const passo = bv.extensions?.EXT_meshopt_compression?.byteStride ?? bv.byteStride ?? n * t
  const out = indices ? new Uint32Array(a.count * n) : new Float32Array(a.count * n)
  const get = {
    5120: (o) => (a.normalized ? Math.max(dv.getInt8(o) / 127, -1) : dv.getInt8(o)),
    5121: (o) => (a.normalized ? dv.getUint8(o) / 255 : dv.getUint8(o)),
    5122: (o) => (a.normalized ? Math.max(dv.getInt16(o, true) / 32767, -1) : dv.getInt16(o, true)),
    5123: (o) => (a.normalized ? dv.getUint16(o, true) / 65535 : dv.getUint16(o, true)),
    5125: (o) => dv.getUint32(o, true),
    5126: (o) => dv.getFloat32(o, true),
  }[a.componentType]
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = get((a.byteOffset ?? 0) + k * passo + c * t)
  return out
}

if (js.meshes.length !== 1 || js.meshes[0].primitives.length !== 1) throw new Error('esperava 1 malha com 1 primitiva (formato da Tripo)')
const prim = js.meshes[0].primitives[0]
let pos = ler(prim.attributes.POSITION)
let nor = prim.attributes.NORMAL != null ? ler(prim.attributes.NORMAL) : null
let uv = prim.attributes.TEXCOORD_0 != null ? ler(prim.attributes.TEXCOORD_0) : null
let idx = ler(prim.indices, true)
// Transformação do nó (a Tripo costuma deixar identidade; se não, aplica escala/translação simples).
const no = js.nodes.find((n) => n.mesh === 0)
if (no?.matrix || no?.rotation) throw new Error('nó com rotação/matriz: não suportado ainda')

// 3. Simplifica (o HD vem com 20–40 mil triângulos; os pequenos não precisam disso).
if (idx.length / 3 > peca.faces) {
  const [novo, erro] = MeshoptSimplifier.simplify(idx, pos, 3, peca.faces * 3, 0.01, ['LockBorder'])
  console.log(`simplificado: ${idx.length / 3} → ${novo.length / 3} triângulos (erro ${(erro * 100).toFixed(2)}%)`)
  idx = novo
}
// Tira os vértices que sobraram sem uso.
{
  const mapa = new Int32Array(pos.length / 3).fill(-1)
  let n = 0
  for (let i = 0; i < idx.length; i++) {
    if (mapa[idx[i]] < 0) mapa[idx[i]] = n++
    idx[i] = mapa[idx[i]]
  }
  const ant = mapa
  const P = new Float32Array(n * 3)
  const N = nor && new Float32Array(n * 3)
  const U = uv && new Float32Array(n * 2)
  for (let v = 0; v < ant.length; v++) {
    const k = ant[v]
    if (k < 0) continue
    P.set(pos.subarray(v * 3, v * 3 + 3), k * 3)
    if (N) N.set(nor.subarray(v * 3, v * 3 + 3), k * 3)
    if (U) U.set(uv.subarray(v * 2, v * 2 + 2), k * 2)
  }
  ;[pos, nor, uv] = [P, N, U]
}

// 4. Giro, escala pela medida, base no chão e centro.
const giro = ((Number(process.env.GIRO ?? 0) * Math.PI) / 180) || 0
if (giro)
  for (const arr of [pos, nor].filter(Boolean))
    for (let i = 0; i < arr.length; i += 3) {
      const [x, z] = [arr[i], arr[i + 2]]
      arr[i] = x * Math.cos(giro) + z * Math.sin(giro)
      arr[i + 2] = -x * Math.sin(giro) + z * Math.cos(giro)
    }
const mn = [Infinity, Infinity, Infinity]
const mx = [-Infinity, -Infinity, -Infinity]
for (let i = 0; i < pos.length; i++) {
  mn[i % 3] = Math.min(mn[i % 3], pos[i])
  mx[i % 3] = Math.max(mx[i % 3], pos[i])
}
const bruto = { l: mx[0] - mn[0], a: mx[1] - mn[1], p: mx[2] - mn[2] }
const [eixo, metros] = peca.medida
const fator = metros / bruto[eixo]
const cx = (mn[0] + mx[0]) / 2
const cz = (mn[2] + mx[2]) / 2
for (let i = 0; i < pos.length; i += 3) {
  pos[i] = (pos[i] - cx) * fator
  pos[i + 1] = (pos[i + 1] - mn[1]) * fator
  pos[i + 2] = (pos[i + 2] - cz) * fator
}
const t = { l: bruto.l * fator, a: bruto.a * fator, p: bruto.p * fator }
console.log(`${nome}: ${t.l.toFixed(2)} × ${t.a.toFixed(2)} × ${t.p.toFixed(2)} m (l × a × p)`)

// 5. Grava.
if (peca.textura) {
  const img = js.images?.[js.materials?.[prim.material]?.pbrMetallicRoughness?.baseColorTexture?.index != null ? js.textures[js.materials[prim.material].pbrMetallicRoughness.baseColorTexture.index].source : -1]
  if (!img || !uv) throw new Error('a peça pede textura, mas o .glb veio sem (gere com texture=true)')
  const foto = reduzir(Buffer.from(vista(img.bufferView)), img.mimeType, 1024)
  escreverComTextura(saida, pos, nor, uv, idx, foto, peca.textura.aspereza, nome)
} else {
  const c = centros(pos, idx)
  const parteDe = new Uint8Array(idx.length / 3)
  for (let k = 0; k < parteDe.length; k++) parteDe[k] = peca.de(c[k * 3], c[k * 3 + 1], c[k * 3 + 2], t)
  escreverGlb(saida, pos, idx, parteDe, peca.partes, `scripts/tripo-glb.mjs (${nome})`)
}
const final = verificarGlb(saida)
if (!final.ok) throw new Error(`o .glb gravado não passou na verificação: ${final.motivo}`)
console.log(`pronto: ${saida} (${(readFileSync(saida).length / 1024).toFixed(0)} KB)`)

/** Reduz a foto (lado maior `lado` px, JPEG) com o .NET do Windows; sem ele, fica a original. */
function reduzir(foto, tipo, lado) {
  const pasta = mkdtempSync(join(tmpdir(), 'tripo-'))
  try {
    const ent = join(pasta, tipo === 'image/png' ? 'in.png' : 'in.jpg')
    const sai = join(pasta, 'out.jpg')
    writeFileSync(ent, foto)
    const ps = `Add-Type -AssemblyName System.Drawing
$i=[System.Drawing.Image]::FromFile('${ent}'); $s=[Math]::Min([double]1,[double]${lado}/[Math]::Max($i.Width,$i.Height))
$w=[int]($i.Width*$s); $h=[int]($i.Height*$s); $b=New-Object System.Drawing.Bitmap $w,$h
$g=[System.Drawing.Graphics]::FromImage($b); $g.InterpolationMode='HighQualityBicubic'; $g.DrawImage($i,0,0,$w,$h)
$b.Save('${sai}',[System.Drawing.Imaging.ImageFormat]::Jpeg); $g.Dispose(); $b.Dispose(); $i.Dispose()`
    execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps])
    const r = readFileSync(sai)
    if (r.length < 1000 || r[0] !== 0xff || r[1] !== 0xd8) throw new Error('a redução não gerou um JPEG')
    console.log(`textura: ${(foto.length / 1024).toFixed(0)} KB → ${(r.length / 1024).toFixed(0)} KB`)
    return r
  } catch (e) {
    console.warn('não deu para reduzir a textura; fica a original:', e.message.split('\n')[0])
    return foto
  } finally {
    rmSync(pasta, { recursive: true, force: true })
  }
}

/** .glb leve com a textura: normais em int8 e UV em uint16 (KHR_mesh_quantization, lido pelo three.js). */
function escreverComTextura(arquivo, pos, nor, uv, idx, foto, aspereza, nome) {
  const blobs = []
  let off = 0
  const bufferViews = []
  const add = (arr, extra = {}) => {
    const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength)
    bufferViews.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...extra })
    blobs.push(b)
    off += b.length
    const pad = (4 - (off % 4)) % 4
    if (pad) {
      blobs.push(Buffer.alloc(pad))
      off += pad
    }
    return bufferViews.length - 1
  }
  const nv = pos.length / 3
  const pmn = [0, 1, 2].map((c) => Math.min(...Array.from({ length: nv }, (_, i) => pos[i * 3 + c])))
  const pmx = [0, 1, 2].map((c) => Math.max(...Array.from({ length: nv }, (_, i) => pos[i * 3 + c])))
  const accessors = [{ bufferView: add(pos, { target: 34962 }), componentType: 5126, count: nv, type: 'VEC3', min: pmn, max: pmx }]
  const atributos = { POSITION: 0 }
  if (nor) {
    // int8 com 4 bytes por vértice (alinhamento exigido).
    const q = new Int8Array(nv * 4)
    for (let i = 0; i < nv; i++) {
      const [x, y, z] = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]]
      const l = Math.hypot(x, y, z) || 1
      q.set([Math.round((x / l) * 127), Math.round((y / l) * 127), Math.round((z / l) * 127)], i * 4)
    }
    accessors.push({ bufferView: add(q, { target: 34962, byteStride: 4 }), componentType: 5120, normalized: true, count: nv, type: 'VEC3' })
    atributos.NORMAL = accessors.length - 1
  }
  const dentro = uv.every((v) => v >= 0 && v <= 1)
  const quv = dentro ? Uint16Array.from(uv, (v) => Math.round(v * 65535)) : uv
  accessors.push({ bufferView: add(quv, { target: 34962 }), componentType: dentro ? 5123 : 5126, normalized: dentro || undefined, count: nv, type: 'VEC2' })
  atributos.TEXCOORD_0 = accessors.length - 1
  const ind = nv < 65536 ? Uint16Array.from(idx) : idx
  accessors.push({ bufferView: add(ind, { target: 34963 }), componentType: nv < 65536 ? 5123 : 5125, count: idx.length, type: 'SCALAR' })
  const imgView = add(new Uint8Array(foto))
  const doc = {
    asset: { version: '2.0', generator: `scripts/tripo-glb.mjs (${nome})` },
    extensionsUsed: ['KHR_mesh_quantization'],
    extensionsRequired: ['KHR_mesh_quantization'],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Modelo', mesh: 0 }],
    meshes: [{ name: 'Modelo', primitives: [{ attributes: atributos, indices: accessors.length - 1, material: 0 }] }],
    materials: [{ name: 'Modelo', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: aspereza } }],
    textures: [{ source: 0, sampler: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    images: [{ bufferView: imgView, mimeType: 'image/jpeg' }],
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
  const cj = Buffer.alloc(8)
  cj.writeUInt32LE(json.length, 0)
  cj.write('JSON', 4)
  const cb = Buffer.alloc(8)
  cb.writeUInt32LE(binario.length, 0)
  cb.write('BIN\0', 4)
  writeFileSync(arquivo, Buffer.concat([cab, cj, json, cb, binario]))
}
