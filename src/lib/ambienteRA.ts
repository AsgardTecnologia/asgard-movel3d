/*
 * RA do ambiente inteiro: o cômodo montado no site vai, em tamanho real (1 unidade = 1 m), para o chão
 * do espaço da pessoa pelo <model-viewer> (WebXR / Scene Viewer no Android, Quick Look no iPhone).
 * - `gerarGLB`: a cena da tela (cena3d) vira um GLB em memória, sem tocar nela.
 * - `codificarProjeto` / `decodificarProjeto`: o layout inteiro num link (`#/ambiente?projeto=...&ra=N`),
 *   para o QR code do computador abrir o mesmo ambiente no celular, sem login.
 */
import type { Ambiente, Acabamento, Item, Planta } from './ambiente'
import type { CenaAmbiente } from './cena3d'
import { totem } from './totem'

/**
 * Lado máximo das texturas no arquivo. As que se repetem já têm 1024 px; o atlas com a luz assada da fachada
 * (assarFachada.ts) cobre a casa inteira numa textura só e precisa do tamanho dele.
 */
const TEXTURA_MAX = 4096

/** O ambiente da tela, no andar `andar` (0 = o primeiro), como GLB binário em memória. */
export async function gerarGLB(cena: CenaAmbiente, andar = 0): Promise<ArrayBuffer> {
  const [{ GLTFExporter }, raiz] = await Promise.all([
    import('three/examples/jsm/exporters/GLTFExporter.js'),
    // No iPhone, sem cor por vértice (o Quick Look não mostra): a cor vai para o material.
    cena.montarParaRA(andar, { semCorPorVertice: iPhone() }),
  ])
  const glb = await new GLTFExporter().parseAsync(raiz, { binary: true, onlyVisible: true, maxTextureSize: TEXTURA_MAX })
  return glb as ArrayBuffer
}

/** Celular ou tablet: a RA abre ali. No computador (e no totem da loja), o QR code. */
export const celular = () => matchMedia('(pointer: coarse)').matches && !totem

export const iPhone = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

// --- Link do projeto -----------------------------------------------------------------

/** O que vai no link: o mínimo para remontar o ambiente igual (os ids dos itens são refeitos ao abrir). */
export type Projeto = {
  nome?: string
  planta: Planta
  acabamento: Acabamento
  itens: Item[]
}

type ProjetoNoLink = { v: 1; n?: string; p: Planta; a: Acabamento; i: Omit<Item, 'id'>[] }

const paraBase64url = (bytes: Uint8Array) => {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const deBase64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

const passarPor = async (bytes: Uint8Array, stream: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream)).arrayBuffer())

/** Layout (cômodo + móveis com posição, giro, cor e acabamento) em JSON, comprimido e em base64url. */
export async function codificarProjeto(a: Ambiente): Promise<string> {
  const dados: ProjetoNoLink = {
    v: 1,
    n: a.nome,
    p: a.planta,
    a: a.acabamento,
    // Só os móveis já posicionados; sem o id (o celular gera os dele).
    i: a.itens.filter((i) => i.x != null && i.y != null).map(({ id: _id, ...resto }) => resto),
  }
  const json = new TextEncoder().encode(JSON.stringify(dados))
  return paraBase64url(await passarPor(json, new CompressionStream('deflate-raw')))
}

const ehNumero = (v: unknown) => typeof v === 'number' && Number.isFinite(v)

/** O projeto do link, ou null se o link veio cortado ou estragado. */
export async function decodificarProjeto(texto: string): Promise<Projeto | null> {
  try {
    const json = await passarPor(deBase64url(texto), new DecompressionStream('deflate-raw'))
    const d = JSON.parse(new TextDecoder().decode(json)) as ProjetoNoLink
    const planta = d?.p
    if (d?.v !== 1 || !planta || !Array.isArray(planta.cantos) || planta.cantos.length < 3 || !ehNumero(planta.peDireito)) return null
    if (!Array.isArray(planta.portas) || !Array.isArray(planta.janelas) || !d.a || typeof d.a !== 'object' || !Array.isArray(d.i))
      return null
    const itens = d.i
      .filter((i) => i && typeof i.slug === 'string' && ehNumero(i.x) && ehNumero(i.y) && ehNumero(i.giro))
      .map((i, k) => ({ ...i, cor: ehNumero(i.cor) ? i.cor : 0, id: `link-${k}` }))
    return { nome: typeof d.n === 'string' ? d.n.slice(0, 80) : undefined, planta, acabamento: d.a, itens }
  } catch {
    return null
  }
}
