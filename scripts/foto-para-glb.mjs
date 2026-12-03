// Foto → modelo 3D realista (.glb com textura), de graça e sem instalar nada.
//   node scripts/foto-para-glb.mjs <foto.jpg|png|webp> [saida.glb]
//
// Usa o Hunyuan3D-2.1 da Tencent na página pública do Hugging Face (GPU grátis, com fila e cota diária;
// com HF_TOKEN de uma conta grátis do Hugging Face a cota é maior). A foto é enviada para lá.
// Melhor resultado: um objeto só, inteiro na foto, fundo liso (o fundo é removido lá).
//
// O .glb baixado passa pela verificarGlb() antes de ser liberado: estrutura, links externos, imagens
// embutidas, assinaturas de executável/script e o Windows Defender. Se algo falhar, o arquivo é apagado.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, extname, resolve } from 'node:path'
import { verificarGlb } from './glb-comum.mjs'

const BASE = 'https://tencent-hunyuan3d-2-1.hf.space'
const [foto, saidaArg] = process.argv.slice(2)
if (!foto || !existsSync(foto)) {
  console.error('uso: node scripts/foto-para-glb.mjs <foto> [saida.glb]')
  process.exit(1)
}
const saida = resolve(saidaArg ?? foto.replace(/\.[^.]+$/, '') + '.glb')
// Token grátis do Hugging Face (mais cota de GPU): HF_TOKEN ou o arquivo padrão deles. Nunca vai para o git.
const arqToken = resolve(homedir(), '.cache', 'huggingface', 'token')
const token = process.env.HF_TOKEN || (existsSync(arqToken) ? readFileSync(arqToken, 'utf8').trim() : '')
const cabecalho = token ? { Authorization: `Bearer ${token}` } : {}
if (!token) console.log('(sem token do Hugging Face: cota pequena, poucas gerações por dia)')
const passo = (t) => console.log(`[${new Date().toLocaleTimeString('pt-BR')}] ${t}`)

// 1. Envia a foto.
passo(`enviando ${basename(foto)}`)
const form = new FormData()
const tipo = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }[extname(foto).toLowerCase()] ?? 'application/octet-stream'
form.append('files', new Blob([readFileSync(foto)], { type: tipo }), basename(foto))
const up = await fetch(`${BASE}/upload`, { method: 'POST', body: form, headers: cabecalho })
if (!up.ok) throw new Error(`envio falhou: ${up.status} ${await up.text()}`)
const [caminho] = await up.json()

// 2. Pede forma + textura (mesmos ajustes padrão da página), pela fila da página: a função tem um "estado"
// interno escondido da API documentada; a ordem das entradas vem da configuração dela.
const config = await (await fetch(`${BASE}/config`, { headers: cabecalho })).json()
const tipos = Object.fromEntries(config.components.map((c) => [c.id, c.type]))

const ARQ = (path) => (path ? { path, meta: { _type: 'gradio.FileData' } } : null)
/** Saídas da página: tira o embrulho { value } e fica com os arquivos. */
const arquivosDe = (dados) => dados.map((d) => (d?.value?.url ? d.value : d)).filter((d) => d && typeof d === 'object' && d.url)

/** Roda uma função da página pela fila com os `valores` das entradas visíveis; devolve { dados } ou { erro }. */
async function rodar(nome, valores) {
  const fn = config.dependencies.findIndex((d) => d.api_name === nome)
  if (fn < 0) return { erro: `a página mudou: não achei a função ${nome}` }
  valores = [...valores]
  const data = config.dependencies[fn].inputs.map((id) => (tipos[id] === 'state' ? null : valores.shift()))
  const sessao = Math.random().toString(36).slice(2)
  const entrada = await fetch(`${BASE}/queue/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...cabecalho },
    body: JSON.stringify({ data, fn_index: fn, session_hash: sessao, event_data: null, trigger_id: null }),
  })
  if (!entrada.ok) return { erro: `pedido falhou: ${entrada.status} ${await entrada.text()}` }
  // A fila manda posição, início e fim.
  const resp = await fetch(`${BASE}/queue/data?session_hash=${sessao}`, { headers: cabecalho })
  let fim = null
  for (const linha of (await resp.text()).split(/\r?\n/)) {
    if (!linha.startsWith('data:')) continue
    const m = JSON.parse(linha.slice(5))
    if (m.msg === 'estimation' && m.rank > 0) passo(`na fila: posição ${m.rank + 1}`)
    if (m.msg === 'process_completed') fim = m
  }
  if (!fim?.success || fim.output?.error) return { erro: String(fim?.output?.error ?? 'sem resposta').split(/\r?\n/)[0].slice(0, 400) }
  return { dados: fim.output.data }
}

// Com textura (as cores da foto) pede ~4,5 min de GPU, acima do limite grátis por tarefa; sem conta PRO,
// cai para só a forma (como sai da hy3d.dev), que depois é pintada (scripts/*-glb.mjs).
const entradas = [ARQ(caminho), null, null, null, null, 30, 5, 1234, 256, true, 8000, true]
passo('gerando o 3D com textura (1 a 3 minutos, mais se houver fila)')
let r = await rodar('generation_all', entradas)
let comCor = true
if (r.erro && /GPU duration|maximum allowed|quota/i.test(r.erro)) {
  passo('a GPU grátis não deixa gerar com textura; gerando só a forma (sem cor)')
  r = await rodar('shape_generation', entradas)
  comCor = false
}
if (r.erro) {
  console.error('A geração falhou:', r.erro)
  console.error('Se for cota da GPU grátis: espere algumas horas ou defina HF_TOKEN (conta grátis do Hugging Face).')
  process.exit(2)
}
// Saídas: com textura [malha branca, malha com textura, ...]; só forma [malha, ...].
const gerados = arquivosDe(r.dados)
if (!gerados.length) throw new Error('a resposta não trouxe arquivo: ' + JSON.stringify(r.dados).slice(0, 600))
// A malha sai com ~400 mil triângulos (~7 MB): pesado demais para o celular. A própria página simplifica
// (exportar com nº de faces): FACES (padrão 40 mil, como a hy3d.dev) mantendo a textura, se houver.
const FACES = Number(process.env.FACES ?? 40000)
passo(`simplificando para ${FACES} triângulos`)
const exp = await rodar('on_export_click', [ARQ(gerados[0].path), ARQ(comCor ? gerados[1]?.path : null), 'glb', true, comCor, FACES])
const simples = exp.erro ? [] : arquivosDe(exp.dados)
if (exp.erro) passo(`não deu para simplificar (${exp.erro}); fica a malha cheia`)
const escolhido = simples[0] ?? (comCor ? (gerados[1] ?? gerados[0]) : gerados[0])
passo(`baixando ${basename(escolhido.path ?? escolhido.url)}`)
const glb = Buffer.from(await (await fetch(escolhido.url, { headers: cabecalho })).arrayBuffer())
writeFileSync(saida, glb)

// 4. Segurança.
const seguro = verificarGlb(saida)
for (const l of seguro.notas) console.log('   ' + l)
if (!seguro.ok) {
  rmSync(saida)
  console.error(`REPROVADO e apagado: ${seguro.motivo}`)
  process.exit(3)
}
passo(`pronto e verificado: ${saida} (${(glb.length / 1048576).toFixed(1)} MB, ${comCor ? 'com textura' : 'só a forma, sem cor'})`)
