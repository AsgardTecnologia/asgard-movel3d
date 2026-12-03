/*
 * Trocar cores e acabamentos de dentro do óculos (passeio em VR): a pessoa solta o laser num móvel, numa
 * parede, no piso ou no teto e abre um painel flutuante com as opções; escolheu, muda na hora.
 *
 * - Móvel do catálogo: as partes dele (tecido, estrutura, tampo...) com as mesmas opções do site; a peça é
 *   remontada com a escolha (mesma cara do editor do site).
 * - Outros móveis: paleta de marcenaria e tecidos, só naquele móvel.
 * - Paredes, piso e teto: tintas e revestimentos de verdade (tijolinho, cimento, mármore, madeira...).
 *   Na VR as superfícies iguais são juntadas numa malha só (para o óculos aguentar): a troca vale para
 *   todas as superfícies com aquele mesmo acabamento.
 */
import * as THREE from 'three'
import { buscarPeca, MARCENARIA, TECIDO } from '../data/pecas'
import { criarPeca } from './pecas3d'
import { desenharTextura, textura, type TipoTextura } from './texturas'
import { precarregarFotos, texturaFotoNaCor } from './texturasFoto'
import type { Raio } from './vrComum'

export type Opcao = { nome: string; hex: string; textura?: TipoTextura; foto?: string; metal?: boolean }

const PAREDE: Opcao[] = [
  { nome: 'Branco', hex: '#f1efea', foto: 'parede-lisa' },
  { nome: 'Off-white', hex: '#e6dfd2', foto: 'parede-lisa' },
  { nome: 'Areia', hex: '#d9cbb3', foto: 'parede-lisa' },
  { nome: 'Fendi', hex: '#c9bba7', foto: 'parede-lisa' },
  { nome: 'Cinza', hex: '#b9b8b4', foto: 'parede-lisa' },
  { nome: 'Sálvia', hex: '#9aa68c', foto: 'parede-lisa' },
  { nome: 'Azul petróleo', hex: '#3f5d68', foto: 'parede-lisa' },
  { nome: 'Terracota', hex: '#b8714e', foto: 'parede-lisa' },
  { nome: 'Grafite', hex: '#55585d', foto: 'parede-lisa' },
  { nome: 'Tijolinho', hex: '#a95b3c', foto: 'parede-tijolinho', textura: 'tijolo' },
  { nome: 'Cimento', hex: '#9a968f', foto: 'parede-cimento', textura: 'cimento' },
  { nome: 'Pedra', hex: '#a59d90', foto: 'parede-pedra', textura: 'pedra' },
  { nome: 'Mármore', hex: '#ece9e4', foto: 'parede-marmore', textura: 'marmore' },
  { nome: 'Azulejo', hex: '#f2f2ef', foto: 'parede-azulejo', textura: 'azulejo' },
]

const PISO: Opcao[] = [
  { nome: 'Porcelanato claro', hex: '#e8e4dc', foto: 'piso-marmore', textura: 'marmore' },
  { nome: 'Travertino', hex: '#d8c6a9', foto: 'piso-marmore', textura: 'marmore' },
  { nome: 'Mármore escuro', hex: '#5d5a57', foto: 'piso-marmore', textura: 'marmore' },
  { nome: 'Madeira natural', hex: '#b5895c', foto: 'piso-madeira', textura: 'madeira' },
  { nome: 'Carvalho', hex: '#c9a57c', foto: 'piso-madeira', textura: 'madeira' },
  { nome: 'Nogueira', hex: '#6e4a33', foto: 'piso-madeira', textura: 'madeira' },
  { nome: 'Cimento queimado', hex: '#9a968f', foto: 'piso-cimento', textura: 'cimento' },
  { nome: 'Ladrilho', hex: '#c9b79c', foto: 'piso-ladrilho', textura: 'azulejo' },
]

const TETO: Opcao[] = [
  { nome: 'Branco', hex: '#f4f2ee', foto: 'teto' },
  { nome: 'Off-white', hex: '#e6dfd2', foto: 'teto' },
  { nome: 'Areia', hex: '#d9cbb3', foto: 'teto' },
  { nome: 'Grafite', hex: '#55585d', foto: 'teto' },
  { nome: 'Forro de madeira', hex: '#b5895c', textura: 'madeira' },
  { nome: 'Cimento', hex: '#9a968f', foto: 'parede-cimento', textura: 'cimento' },
]

const GERAL: Opcao[] = [...MARCENARIA, ...TECIDO.slice(0, 6)]

/** Superfícies da obra pelo nome do revestimento (bellverCena). */
const PISOS = /^piso-|^quadra$|^grama$|^areia$/
const PAREDES = new Set(['pintura', 'pintura-bege', 'banho', 'gourmet', 'fachada', 'concreto-claro', 'concreto'])

const FOTO_DO_TIPO: Partial<Record<TipoTextura, string>> = {
  madeira: 'movel-madeira',
  tecido: 'movel-tecido',
  marmore: 'movel-marmore',
  cimento: 'movel-cimento',
  tijolo: 'movel-tijolo',
  pedra: 'movel-pedra',
}

/** Material de uma opção (foto retingida quando já carregou; senão o desenho da textura; senão a cor). */
export function materialDe(op: Opcao, base?: THREE.Material) {
  const nomeFoto = op.foto ?? (op.textura && FOTO_DO_TIPO[op.textura])
  const comFoto = nomeFoto ? texturaFotoNaCor(nomeFoto, op.hex, op.textura === 'tecido' ? 512 : 1024) : null
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, metalness: op.metal ? 0.8 : 0 })
  if (comFoto) {
    m.map = comFoto.mapa
    m.normalMap = comFoto.foto.normal
    m.normalScale.setScalar(comFoto.foto.config.relevo)
    m.roughnessMap = comFoto.foto.aspereza
    m.roughness = comFoto.foto.config.aspereza
  } else if (op.textura) m.map = textura(op.textura, op.hex)
  else {
    m.color.set(op.hex)
    m.roughness = op.metal ? 0.34 : 0.5
  }
  if (base) {
    // A luz assada (cor dos vértices) continua.
    m.vertexColors = base.vertexColors
    m.side = base.side
    m.name = base.name
  }
  m.userData.hex = op.hex
  return m
}

/** O que foi tocado: o que dá para mudar nele e como aplicar. */
export type Alvo = {
  titulo: string
  aviso?: string
  /** Partes (móvel do catálogo); uma só = sem abas. */
  abas: string[]
  aba: number
  opcoes: (aba: number) => Opcao[]
  /** Hex da opção em uso naquela parte (para marcar). */
  atual: (aba: number) => string | undefined
  /** Aplica a opção (null = volta ao original). */
  escolher: (aba: number, op: Opcao | null) => void
}

const visivel = (o: THREE.Object3D | null) => {
  for (; o; o = o.parent) if (!o.visible) return false
  return true
}

export type Toque = { tipo: 'chao'; ponto: THREE.Vector3 } | { tipo: 'objeto'; alvo: Alvo; ponto: THREE.Vector3 } | null

/**
 * O que o laser toca primeiro no ambiente. Chão (para o teletransporte) só quando `chaoTeleporta`;
 * senão o chão também vira alvo de edição (botão lateral).
 */
export function tocar(mundo: THREE.Object3D, raio: Raio, chaoTeleporta: boolean, aoTrocar: () => void): Toque {
  const rc = new THREE.Raycaster(raio.origem, raio.dir, 0.05, 20)
  for (const h of rc.intersectObject(mundo, true)) {
    const malha = h.object as THREE.Mesh
    if (!malha.isMesh || !h.face || !visivel(malha)) continue
    const mat = [malha.material].flat()[h.face.materialIndex ?? 0] ?? [malha.material].flat()[0]
    // Vidro e o que é quase transparente: o laser passa.
    if (!mat || (mat.transparent && mat.opacity < 0.6)) continue
    const normal = h.face.normal.clone().transformDirection(malha.matrixWorld)
    const ehChao = normal.y > 0.7 && h.point.y < 0.15
    if (ehChao && chaoTeleporta) return { tipo: 'chao', ponto: h.point }
    return { tipo: 'objeto', alvo: alvoDe(malha, mat, normal, aoTrocar), ponto: h.point }
  }
  return null
}

function alvoDe(malha: THREE.Mesh, mat: THREE.Material, normal: THREE.Vector3, aoTrocar: () => void): Alvo {
  // Móvel do catálogo (peça montada com partes): remonta com as cores novas.
  let peca: THREE.Object3D | null = null
  let movel: THREE.Object3D | null = null
  for (let o: THREE.Object3D | null = malha; o; o = o.parent) {
    if (!peca && o.userData.movel) peca = o
    if (!movel && o.userData.pisavel) movel = o
  }
  if (peca) {
    const info = peca.userData.movel as { slug: string; med: { l: number; p: number; a: number }; cores: Record<string, string>; original?: Record<string, string> }
    const def = buscarPeca(info.slug)
    if (def && def.partes.length) {
      info.original ??= { ...info.cores }
      const corDe = (i: number) => info.cores[def.partes[i].id] ?? def.partes[i].cores[0].hex
      const hex = mat.userData.hex as string | undefined
      const aba = Math.max(0, def.partes.findIndex((_, i) => corDe(i) === hex))
      let atualObj = peca
      return {
        titulo: def.nome,
        abas: def.partes.map((p) => p.rotulo),
        aba,
        opcoes: (i) => def.partes[i].cores,
        atual: (i) => corDe(i),
        escolher: (i, op) => {
          const id = def.partes[i].id
          if (op) info.cores[id] = op.hex
          else if (info.original![id]) info.cores[id] = info.original![id]
          else delete info.cores[id]
          const nova = criarPeca(info.slug, info.med, info.cores)
          nova.position.copy(atualObj.position)
          nova.quaternion.copy(atualObj.quaternion)
          nova.scale.copy(atualObj.scale)
          nova.userData = { ...atualObj.userData, movel: info }
          nova.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true
          })
          atualObj.parent?.add(nova)
          atualObj.removeFromParent()
          atualObj = nova
          aoTrocar()
        },
      }
    }
  }
  // Outro móvel solto: as malhas dele com o mesmo material. Obra (fundida): a malha inteira.
  const malhas: THREE.Mesh[] = []
  if (movel)
    movel.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh && m.material === malha.material) malhas.push(m)
    })
  else malhas.push(malha)
  const nome = mat.name
  const tipo = movel ? 'movel' : PISOS.test(nome) || (normal.y > 0.7 && !PAREDES.has(nome)) ? 'piso' : nome === 'teto' || normal.y < -0.7 ? 'teto' : PAREDES.has(nome) ? 'parede' : 'outro'
  const opcoes = tipo === 'piso' ? PISO : tipo === 'teto' ? TETO : tipo === 'parede' ? PAREDE : GERAL
  const titulo = { movel: 'Móvel', piso: 'Piso', teto: 'Teto', parede: 'Paredes', outro: 'Acabamento' }[tipo]
  let escolhido: string | undefined
  return {
    titulo,
    aviso: movel ? undefined : 'Muda em todo lugar com este mesmo acabamento',
    abas: [],
    aba: 0,
    opcoes: () => opcoes,
    atual: () => escolhido,
    escolher: (_i, op) => {
      escolhido = op?.hex
      for (const m of malhas) {
        m.userData.matOriginal ??= m.material
        m.material = op ? materialDe(op, m.userData.matOriginal as THREE.Material) : (m.userData.matOriginal as THREE.Material)
      }
      aoTrocar()
    },
  }
}

// --- Painel flutuante ----------------------------------------------------------------------

const W = 1024
const H = 820
const LARG = 0.64
type Botao = { chave: string; x: number; y: number; w: number; h: number; acao: () => void }

export class PainelEdicao {
  readonly malha: THREE.Mesh
  private tela = document.createElement('canvas')
  private textura: THREE.CanvasTexture
  private alvo: Alvo | null = null
  private botoes: Botao[] = []
  private foco: string | null = null
  private rc = new THREE.Raycaster()
  private previas = new Map<string, HTMLCanvasElement>()

  constructor() {
    precarregarFotos()
    this.tela.width = W
    this.tela.height = H
    this.textura = new THREE.CanvasTexture(this.tela)
    this.textura.colorSpace = THREE.SRGBColorSpace
    this.textura.anisotropy = 4
    this.malha = new THREE.Mesh(
      new THREE.PlaneGeometry(LARG, (LARG * H) / W),
      new THREE.MeshBasicMaterial({ map: this.textura, transparent: true, toneMapped: false, depthTest: false }),
    )
    this.malha.renderOrder = 1001
    this.malha.visible = false
  }

  get aberto() {
    return this.malha.visible
  }

  /** Abre de frente para a pessoa, um pouco abaixo dos olhos. */
  abrir(alvo: Alvo, cabeca: THREE.Vector3, yaw: number) {
    this.alvo = alvo
    this.foco = null
    const frente = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw))
    this.malha.position.copy(cabeca).addScaledVector(frente, 0.7)
    this.malha.position.y -= 0.18
    this.malha.lookAt(cabeca.x, cabeca.y - 0.05, cabeca.z)
    this.malha.visible = true
    this.malha.updateMatrixWorld()
    this.desenhar()
  }

  fechar() {
    this.malha.visible = false
    this.alvo = null
  }

  /** Onde o laser encosta no painel (ponto e botão sob ele). */
  private tocar(raio: Raio) {
    if (!this.aberto) return null
    this.rc.set(raio.origem, raio.dir)
    const h = this.rc.intersectObject(this.malha)[0]
    if (!h?.uv) return null
    const x = h.uv.x * W
    const y = (1 - h.uv.y) * H
    return { ponto: h.point, botao: this.botoes.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) ?? null }
  }

  /** Laser passando: destaca o botão. Devolve o ponto no painel (para o laser terminar nele). */
  apontar(raios: Raio[]) {
    let foco: string | null = null
    let ponto: { raio: Raio; ponto: THREE.Vector3 }[] = []
    for (const r of raios) {
      const t = this.tocar(r)
      if (!t) continue
      ponto = [...ponto, { raio: r, ponto: t.ponto }]
      foco ??= t.botao?.chave ?? null
    }
    if (foco !== this.foco) {
      this.foco = foco
      this.desenhar()
    }
    return ponto
  }

  /** Clique do gatilho: aperta o botão sob o laser. False = clicou fora do painel. */
  clicar(raio: Raio) {
    const t = this.tocar(raio)
    if (!t) return false
    t.botao?.acao()
    return true
  }

  private previa(op: Opcao) {
    if (!op.textura) return null
    const k = op.textura + op.hex
    let c = this.previas.get(k)
    if (!c) this.previas.set(k, (c = desenharTextura(op.textura, op.hex, 128)))
    return c
  }

  private desenhar() {
    const a = this.alvo
    if (!a) return
    const c = this.tela.getContext('2d')!
    const botoes: Botao[] = []
    c.clearRect(0, 0, W, H)
    c.fillStyle = 'rgba(21,24,22,0.94)'
    c.beginPath()
    c.roundRect(0, 0, W, H, 40)
    c.fill()
    c.fillStyle = '#ffffff'
    c.font = '800 46px Manrope, system-ui, sans-serif'
    c.fillText(a.titulo, 40, 70, W - 80)
    c.font = '600 24px Manrope, system-ui, sans-serif'
    c.fillStyle = 'rgba(255,255,255,0.65)'
    c.fillText(a.aviso ?? 'Aponte e aperte o gatilho para escolher', 40, 108, W - 80)
    let y = 140
    if (a.abas.length > 1) {
      let x = 40
      c.font = '700 26px Manrope, system-ui, sans-serif'
      a.abas.forEach((rotulo, i) => {
        const w = c.measureText(rotulo).width + 44
        if (x + w > W - 40) return
        const ativa = i === a.aba
        c.fillStyle = ativa ? '#c49a6c' : 'rgba(255,255,255,0.12)'
        c.beginPath()
        c.roundRect(x, y, w, 54, 27)
        c.fill()
        if (this.foco === 'aba' + i && !ativa) {
          c.strokeStyle = '#ffffff'
          c.lineWidth = 3
          c.stroke()
        }
        c.fillStyle = ativa ? '#151816' : '#ffffff'
        c.fillText(rotulo, x + 22, y + 36)
        botoes.push({ chave: 'aba' + i, x, y, w, h: 54, acao: () => ((a.aba = i), this.desenhar()) })
        x += w + 12
      })
      y += 76
    }
    const opcoes = a.opcoes(a.aba).slice(0, 16)
    const atual = a.atual(a.aba)
    const cw = 226
    const ch = 76
    c.font = '700 22px Manrope, system-ui, sans-serif'
    opcoes.forEach((op, i) => {
      const x = 40 + (i % 4) * (cw + 16)
      const yy = y + Math.floor(i / 4) * (ch + 42)
      c.save()
      c.beginPath()
      c.roundRect(x, yy, cw, ch, 16)
      c.clip()
      const p = this.previa(op)
      if (p) c.drawImage(p, x, yy, cw, ch)
      else {
        c.fillStyle = op.hex
        c.fillRect(x, yy, cw, ch)
      }
      c.restore()
      const chave = 'op' + i
      if (op.hex === atual || this.foco === chave) {
        c.strokeStyle = op.hex === atual ? '#c49a6c' : '#ffffff'
        c.lineWidth = 6
        c.beginPath()
        c.roundRect(x, yy, cw, ch, 16)
        c.stroke()
      }
      c.fillStyle = 'rgba(255,255,255,0.9)'
      c.fillText(op.nome, x + 4, yy + ch + 30, cw - 8)
      botoes.push({ chave, x, y: yy, w: cw, h: ch + 36, acao: () => (a.escolher(a.aba, op), this.desenhar()) })
    })
    // Embaixo: voltar ao original e fechar.
    const yb = H - 86
    const botao = (chave: string, x: number, w: number, texto: string, claro: boolean, acao: () => void) => {
      c.fillStyle = claro ? '#ffffff' : 'rgba(255,255,255,0.12)'
      c.beginPath()
      c.roundRect(x, yb, w, 60, 30)
      c.fill()
      if (this.foco === chave) {
        c.strokeStyle = '#c49a6c'
        c.lineWidth = 5
        c.stroke()
      }
      c.fillStyle = claro ? '#151816' : '#ffffff'
      c.font = '800 26px Manrope, system-ui, sans-serif'
      c.textAlign = 'center'
      c.fillText(texto, x + w / 2, yb + 40)
      c.textAlign = 'left'
      botoes.push({ chave, x, y: yb, w, h: 60, acao })
    }
    botao('original', 40, 300, 'Original', false, () => (a.escolher(a.aba, null), this.desenhar()))
    botao('fechar', W - 340, 300, 'Fechar', true, () => this.fechar())
    this.botoes = botoes
    this.textura.needsUpdate = true
  }

  descartar() {
    this.malha.removeFromParent()
    this.textura.dispose()
    this.malha.geometry.dispose()
    ;(this.malha.material as THREE.Material).dispose()
  }
}
