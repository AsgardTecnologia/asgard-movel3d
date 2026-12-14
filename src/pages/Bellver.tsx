import { NO_OCULOS_VR } from '../lib/vrComum'
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import * as THREE from 'three'
import { DISTANCIA_REAL } from '../lib/raPredio'
import { IconeRA, PainelRA } from '../components/bellver/PainelRA'
import { cenaParaRA, Passeio3D, type ModoPasseio, type TipoCena } from '../components/bellver/Passeio3D'
import type { Ponto } from '../lib/bellverCena'
import { ambienteLazer, ambientesLazer } from '../lib/bellverLazer'
import { RAPredio } from '../components/bellver/RAPredio'
import { VisorImersivo } from '../components/bellver/VisorImersivo'
import { suportaRaPropria } from '../lib/raPropria'
import { iPhone } from '../lib/ambienteRA'
import {
  alturaPredio,
  areasComuns,
  comodos,
  decorado,
  diferenciais,
  ficha,
  foto,
  gravarPedido,
  lazer,
  lerPedido,
  logo,
  plantas,
  ponto360,
  pontoInicial,
  predio,
  type Experiencia,
} from '../lib/bellver'
import { criarCubo360, criarPlantaNoPiso, criarPredio } from '../lib/bellver3d'

/*
 * /ayoshi/bellver: o Bellver (A.Yoshii, Londrina) para viver pelo celular, em realidade aumentada.
 * A pessoa escolhe o que ver: o prédio (maquete na mesa ou tamanho real), o decorado em 360 (andando
 * de cômodo em cômodo), a área de lazer em volta dela e a planta em tamanho real no chão.
 */

const BRONZE = '#c49a6c'
const ESCALA_MAQUETE = 150
/** "Ver inteiro" (Scene Viewer / Quick Look): 1:20, o prédio todo no chão com ≈ 4,6 m. */
const ESCALA_INTEIRO_SISTEMA = 20

/**
 * Tamanho real para a RA do sistema (Scene Viewer / Quick Look), que põe o modelo onde a pessoa está: o
 * prédio vai DISTANCIA_REAL metros à frente, de frente para ela (senão ela ficaria dentro dele).
 */
function predioAoLonge(distancia = DISTANCIA_REAL) {
  const raiz = new THREE.Group()
  raiz.name = 'Bellver - tamanho real'
  const p = criarPredio(1)
  p.position.z = -distancia
  raiz.add(p)
  return raiz
}

/**
 * iPhone (Quick Look): lá não dá para mirar longe nem arrastar um prédio a 130 m. Ele abre perto, em 1:1: a
 * origem do modelo é onde a pessoa toca no chão e o centro da torre vai 18 m além, com a fachada (24 m de
 * fundo) a ≈ 6 m do toque. A pessoa fica ao pé do prédio, olhando para cima.
 */
const DISTANCIA_REAL_IOS = 18

type Aberta = { ver: Experiencia; item?: string }

const experiencias: { id: Experiencia; titulo: string; texto: string; imagem: string; selo: string }[] = [
  {
    id: 'predio',
    titulo: 'O prédio',
    texto: `Maquete na sua mesa ou o prédio em tamanho real: ${ficha.andares} andares, ≈ ${Math.round(alturaPredio)} m de altura.`,
    imagem: foto('fachada', 'p'),
    selo: 'Maquete · 1:1',
  },
  {
    id: 'apartamento',
    titulo: 'O apartamento em 3D',
    texto: 'A Planta A decorada, modelada em 3D: ande por todos os cômodos, ou leve para a RA em tamanho real.',
    imagem: foto('decorado/01', 'p'),
    selo: '3D · 1:1',
  },
  {
    id: 'lazer',
    titulo: 'A área de lazer em 3D',
    texto: 'Piscina, Garden Gourmet, Social Gourmet, Sports Bar, Fitness, play e quadra: cada espaço em 3D, para andar por dentro.',
    imagem: foto('lazer/piscina', 'p'),
    selo: '3D',
  },
  {
    id: 'planta',
    titulo: 'A planta',
    texto: `O apartamento de ${ficha.areas.join(' ou ')} m² desenhado no chão, em escala 1:1. Caminhe pelos cômodos.`,
    imagem: foto('planta-a', 'p'),
    selo: 'Escala 1:1',
  },
]

export function Bellver() {
  const [aberta, setAberta] = useState<Aberta | null>(() => {
    const p = lerPedido()
    return p.ver ? { ver: p.ver, item: p.item } : null
  })

  useEffect(() => {
    document.title = 'Bellver em realidade aumentada · A.Yoshii'
  }, [])

  // Botão "voltar" do Android / do navegador: fecha a experiência e volta à página (não sai do site).
  useEffect(() => {
    if (aberta && !history.state?.bellver) {
      // Abriu por um link direto (?ver=…): a página fica embaixo, para o "voltar" cair nela.
      const atual = location.href
      const url = new URL(atual)
      url.search = ''
      history.replaceState(null, '', url)
      history.pushState({ bellver: true }, '', atual)
    }
    const aoVoltar = () => {
      const p = lerPedido()
      setAberta(p.ver ? { ver: p.ver, item: p.item } : null)
    }
    window.addEventListener('popstate', aoVoltar)
    return () => window.removeEventListener('popstate', aoVoltar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    gravarPedido(aberta?.ver, aberta?.item)
    document.documentElement.style.overflow = aberta ? 'hidden' : ''
    return () => {
      document.documentElement.style.overflow = ''
    }
  }, [aberta])

  const abrir = (ver: Experiencia, item?: string) => {
    if (!history.state?.bellver) history.pushState({ bellver: true }, '', location.href)
    setAberta({ ver, item })
  }
  const fechar = () => (history.state?.bellver ? history.back() : setAberta(null))

  return (
    <div className="bellver min-h-svh bg-[#f6f2ec] text-[#1b1d1b]">
      <Hero aoEscolher={() => document.getElementById('experiencias')?.scrollIntoView({ behavior: 'smooth' })} />

      <Secao id="experiencias" eyebrow="Realidade aumentada" titulo="O que você quer ver?">
        <p className="max-w-2xl text-[#5c5850]">
          Escolha uma experiência e use o celular como uma janela para o Bellver. No computador, aponte a câmera do celular para o QR code.
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {experiencias.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => abrir(e.id)}
              className="group relative flex aspect-[4/3] cursor-pointer flex-col justify-end overflow-hidden rounded-3xl text-left text-white shadow-lg sm:aspect-[16/10]"
            >
              <img src={e.imagem} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
              <span className="absolute top-4 left-4 rounded-full bg-white/90 px-3 py-1 text-[11px] font-bold tracking-wide text-[#1b1d1b] uppercase">
                {e.selo}
              </span>
              <span className="relative p-5 sm:p-6">
                <span className="block font-display text-[28px] leading-tight sm:text-[32px]">{e.titulo}</span>
                <span className="mt-1.5 block max-w-md text-sm text-white/80">{e.texto}</span>
                <span className="mt-4 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-[#151816]" style={{ background: BRONZE }}>
                  <IconeRA className="size-4" /> Ver em RA
                </span>
              </span>
            </button>
          ))}
        </div>
      </Secao>

      <FichaTecnica />

      <Secao id="lazer" eyebrow="Áreas comuns" titulo="Lazer completo, no térreo">
        <div className="flex flex-wrap gap-2">
          {areasComuns.map((a) => (
            <span key={a} className="rounded-full border border-[#1b1d1b]/12 bg-white px-3.5 py-1.5 text-xs font-semibold">
              {a}
            </span>
          ))}
        </div>
        <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-3">
          {lazer.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => abrir('lazer', l.ponto3d)}
              className="group relative aspect-[4/3] cursor-pointer overflow-hidden rounded-2xl text-left"
            >
              <img src={foto(`lazer/${l.id}`, 'p')} alt={l.nome} loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/75 to-transparent" />
              <span className="absolute inset-x-3 bottom-3 text-white">
                <span className="block text-sm font-bold">{l.nome}</span>
                <span className="mt-0.5 hidden text-xs text-white/75 sm:block">{l.resumo}</span>
              </span>
              <span className="absolute top-2.5 right-2.5 grid size-8 place-items-center rounded-full bg-black/40 text-white backdrop-blur">
                <IconeRA className="size-4" />
              </span>
            </button>
          ))}
        </div>
      </Secao>

      <Secao id="decorado" eyebrow="Apartamento decorado" titulo="Requinte atemporal em cada ambiente">
        <div className="-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-2 md:-mx-8 md:px-8">
          {decorado.map((d, i) => (
            <img
              key={d}
              src={foto(d, 'p')}
              alt={`Apartamento decorado, foto ${i + 1}`}
              loading="lazy"
              className="h-56 w-auto shrink-0 snap-start rounded-2xl object-cover sm:h-72"
            />
          ))}
        </div>
        <div className="flex flex-wrap gap-3">
          <Botao onClick={() => abrir('apartamento')}>Andar pelo apartamento em 3D</Botao>
          <Botao onClick={() => abrir('decorado')}>Fotos 360° do decorado</Botao>
        </div>
      </Secao>

      <Secao id="plantas" eyebrow="Plantas" titulo={`${ficha.areas.join(' e ')} m² de área privativa`}>
        <div className="grid gap-4 md:grid-cols-2">
          {plantas.map((p) => (
            <article key={p.id} className="overflow-hidden rounded-3xl bg-white shadow-sm">
              <img src={foto(p.id, 'p')} alt={`${p.nome}, ${p.area} m²`} loading="lazy" className="aspect-[4/3] w-full object-contain p-3" />
              <div className="flex items-end justify-between gap-4 border-t border-[#1b1d1b]/8 p-5">
                <div>
                  <h3 className="text-2xl">
                    {p.nome} · {p.area} m²
                  </h3>
                  <p className="mt-1 text-sm text-[#5c5850]">{p.descricao}</p>
                </div>
                <button
                  type="button"
                  onClick={() => abrir('planta', p.id)}
                  className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#1b1d1b] px-4 py-2.5 text-xs font-bold text-white"
                >
                  <IconeRA className="size-4" /> 1:1
                </button>
              </div>
            </article>
          ))}
        </div>
      </Secao>

      <Secao id="diferenciais" eyebrow="Diferenciais" titulo="Entregue com padrão A.Yoshii">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {diferenciais.map((d) => (
            <div key={d.titulo} className="rounded-3xl bg-white p-6">
              <h3 className="text-xl">{d.titulo}</h3>
              <ul className="mt-3 space-y-2 text-sm text-[#5c5850]">
                {d.itens.map((i) => (
                  <li key={i} className="flex gap-2">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full" style={{ background: BRONZE }} />
                    {i}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Secao>

      <Localizacao />

      <footer className="bg-[#151816] px-5 py-8 text-center text-xs leading-relaxed text-white/55">
        Imagens, plantas e tour 360 do Bellver: A.Yoshii. Imagens ilustrativas. Altura e volume do prédio na RA são estimados a partir das
        informações públicas ({ficha.andares} andares, {ficha.porAndar} apartamentos por andar) e podem diferir do projeto final.
      </footer>

      {aberta && <Imersao aberta={aberta} aoTrocar={setAberta} aoFechar={fechar} />}
    </div>
  )
}

// --- Seções -----------------------------------------------------------------------------

function Hero({ aoEscolher }: { aoEscolher: () => void }) {
  return (
    <header className="relative isolate flex min-h-[92svh] flex-col justify-end overflow-hidden bg-[#151816] text-white">
      <img src={foto('fachada')} alt="Bellver na Gleba Palhano, Londrina" className="absolute inset-0 -z-10 h-full w-full object-cover object-[50%_60%]" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#151816] via-[#151816]/45 to-[#151816]/30" />
      <div className="absolute inset-x-0 top-0 flex items-center justify-between px-5 py-5 md:px-8">
        <img src={logo} alt="Bellver" className="h-6 w-auto sm:h-8" />
        <span className="rounded-full border border-white/30 px-3 py-1 text-[11px] font-bold tracking-wide uppercase">{ficha.status}</span>
      </div>
      <div className="mx-auto w-full max-w-6xl px-5 pb-12 md:px-8 md:pb-16">
        <p className="text-[11px] font-bold tracking-[0.25em] uppercase" style={{ color: BRONZE }}>
          {ficha.bairro} · {ficha.cidade}
        </p>
        <h1 className="mt-3 max-w-3xl text-[44px] leading-[1.02] sm:text-[64px]">Um lugar especial para criar memórias.</h1>
        <p className="mt-4 max-w-xl text-white/80">
          Veja o Bellver pelo celular, em realidade aumentada: o prédio, o decorado, a área de lazer e a planta, como se você já estivesse lá.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={aoEscolher}
            className="flex cursor-pointer items-center gap-2 rounded-full px-6 py-3.5 text-sm font-bold text-[#151816]"
            style={{ background: BRONZE }}
          >
            <IconeRA /> Escolher o que ver em RA
          </button>
          <a href={ficha.tour} target="_blank" rel="noreferrer" className="rounded-full border border-white/35 px-6 py-3.5 text-sm font-bold">
            Tour virtual original
          </a>
        </div>
      </div>
    </header>
  )
}

function FichaTecnica() {
  const itens: [string, string][] = [
    [`${ficha.areas.join(' e ')} m²`, 'área privativa'],
    [`${ficha.suites} suítes`, '1 suíte master + 2 suítes'],
    [`${ficha.vagas} vagas`, 'de garagem'],
    [`${ficha.andares} andares`, `${ficha.porAndar} apartamentos por andar`],
    [`≈ ${Math.round(alturaPredio)} m`, 'de altura (estimada)'],
    [`≈ ${predio.largura} × ${predio.profundidade} m`, 'torre (estimada)'],
    [ficha.entrega, 'previsão de entrega'],
    [ficha.bairro, `${ficha.endereco}, ${ficha.cidade}`],
  ]
  return (
    <section className="bg-[#151816] text-white">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-px px-5 py-14 md:grid-cols-4 md:px-8">
        {itens.map(([valor, rotulo]) => (
          <div key={rotulo} className="px-1 py-4 md:px-4">
            <p className="font-display text-[26px] leading-tight sm:text-[30px]">{valor}</p>
            <p className="mt-1 text-xs text-white/60">{rotulo}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function Localizacao() {
  return (
    <section className="mx-auto grid max-w-6xl gap-6 px-5 pb-16 md:grid-cols-2 md:px-8">
      <img src={foto('implantacao', 'p')} alt="Implantação do térreo" loading="lazy" className="w-full rounded-3xl object-cover" />
      <div className="flex flex-col justify-center">
        <p className="text-[11px] font-bold tracking-[0.25em] uppercase" style={{ color: '#9a7350' }}>
          Localização
        </p>
        <h2 className="mt-2 text-[34px] leading-tight">
          {ficha.endereco}
          <br />
          {ficha.bairro}, {ficha.cidade}
        </h2>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href={ficha.mapa} target="_blank" rel="noreferrer" className="rounded-full bg-[#1b1d1b] px-5 py-3 text-sm font-bold text-white">
            Ver no mapa
          </a>
          <a
            href={`https://wa.me/${ficha.whatsapp}?text=${encodeURIComponent('Olá! Vi o Bellver em realidade aumentada e quero saber mais.')}`}
            target="_blank"
            rel="noreferrer"
            className="rounded-full border border-[#1b1d1b]/20 px-5 py-3 text-sm font-bold"
          >
            Central de vendas · {ficha.telefone}
          </a>
        </div>
      </div>
    </section>
  )
}

function Secao({ id, eyebrow, titulo, children }: { id: string; eyebrow: string; titulo: string; children: ReactNode }) {
  return (
    <section id={id} className="mx-auto max-w-6xl scroll-mt-4 px-5 py-14 md:px-8 md:py-20">
      <p className="text-[11px] font-bold tracking-[0.25em] uppercase" style={{ color: '#9a7350' }}>
        {eyebrow}
      </p>
      <h2 className="mt-2 mb-6 text-[34px] leading-tight sm:text-[44px]">{titulo}</h2>
      {children}
    </section>
  )
}

function Botao({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-6 flex cursor-pointer items-center gap-2 rounded-full bg-[#1b1d1b] px-6 py-3.5 text-sm font-bold text-white"
    >
      <IconeRA /> {children}
    </button>
  )
}

// --- Experiência em tela cheia -----------------------------------------------------------

const abas: { id: Experiencia; rotulo: string }[] = [
  { id: 'predio', rotulo: 'Prédio' },
  { id: 'apartamento', rotulo: 'Apartamento' },
  { id: 'lazer', rotulo: 'Lazer' },
  { id: 'planta', rotulo: 'Planta' },
]

function Imersao({ aberta, aoTrocar, aoFechar }: { aberta: Aberta; aoTrocar: (a: Aberta) => void; aoFechar: () => void }) {
  // As fotos 360 ficam dentro da aba do apartamento.
  const ativa = aberta.ver === 'decorado' ? 'apartamento' : aberta.ver
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar()
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [aoFechar])

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0d0f0e] text-white" role="dialog" aria-modal="true" aria-label="Bellver em realidade aumentada">
      {/* No celular, as abas numa linha só delas: as 4 sempre à vista. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 pt-[max(env(safe-area-inset-top),0.75rem)] pb-2">
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Voltar"
          className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-white/10"
        >
          <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-current stroke-2" aria-hidden>
            <path d="M15 5l-7 7 7 7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <img src={logo} alt="Bellver" className="h-4 w-auto opacity-90" />
        <a
          href={`https://wa.me/${ficha.whatsapp}?text=${encodeURIComponent('Olá! Estou vendo o Bellver em 3D e quero falar com um corretor.')}`}
          target="_blank"
          rel="noreferrer"
          className="ml-auto flex items-center gap-1.5 rounded-full bg-[#25d366] px-3 py-2 text-[11px] font-bold text-[#0b2e17] sm:order-last sm:ml-0"
        >
          <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden>
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.8 0-1.4.7-2 1-2.3.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.3 0 .5l-.4.6-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.1 1.3Z" />
          </svg>
          Corretor
        </a>
        <nav className="grid w-full grid-cols-4 gap-1 rounded-full bg-white/8 p-1 text-xs font-bold sm:ml-auto sm:flex sm:w-auto">
          {abas.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => aoTrocar({ ver: a.id })}
              className={`cursor-pointer rounded-full px-1 py-2 whitespace-nowrap transition sm:px-3 ${ativa === a.id ? 'text-[#151816]' : 'text-white/70'}`}
              style={ativa === a.id ? { background: BRONZE } : undefined}
            >
              {a.rotulo}
            </button>
          ))}
        </nav>
      </div>

      <div className="relative min-h-0 flex-1">
        {aberta.ver === 'predio' && <ExpPredio item={aberta.item} aoItem={(item) => aoTrocar({ ver: 'predio', item })} />}
        {aberta.ver === 'decorado' && <ExpDecorado item={aberta.item} aoItem={(item) => aoTrocar({ ver: 'decorado', item })} />}
        {aberta.ver === 'apartamento' && (
          <ExpPasseio
            key="apartamento"
            tipo="apartamento"
            item={aberta.item}
            aoItem={(item) => aoTrocar({ ver: 'apartamento', item })}
            aoFotos={() => aoTrocar({ ver: 'decorado' })}
          />
        )}
        {aberta.ver === 'lazer' && <ExpPasseio key="lazer" tipo="lazer" item={aberta.item} aoItem={(item) => aoTrocar({ ver: 'lazer', item })} />}
        {aberta.ver === 'planta' && (
          <ExpPlanta item={aberta.item} aoItem={(item) => aoTrocar({ ver: 'planta', item })} aoAndar={() => aoTrocar({ ver: 'apartamento' })} />
        )}
      </div>
    </div>
  )
}

type PropsExp = { item?: string; aoItem: (item: string) => void }

function Chips<T extends string>({ opcoes, valor, aoEscolher }: { opcoes: { id: T; rotulo: string }[]; valor: T; aoEscolher: (v: T) => void }) {
  return (
    <div className="absolute top-3 left-3 z-10 flex gap-1 rounded-full bg-black/50 p-1 text-xs font-bold backdrop-blur-md">
      {opcoes.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => aoEscolher(o.id)}
          className={`cursor-pointer rounded-full px-3.5 py-2 transition ${valor === o.id ? 'bg-white text-[#151816]' : 'text-white/75'}`}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  )
}

function ExpPredio({ item, aoItem }: PropsExp) {
  const escala = item === 'real' ? 'real' : item === 'inteiro' ? 'inteiro' : 'maquete'
  const real = escala === 'real'
  // Android com WebXR: RA própria, com o prédio que se ajusta ao lugar onde é posto (mesa, chão perto ou
  // longe) e pode ir para longe. iPhone: Quick Look, com escala livre (pinçar para aumentar/diminuir).
  const [xrOk, setXrOk] = useState(false)
  useEffect(() => {
    suportaRaPropria().then(setXrOk)
  }, [])
  return (
    <>
      <Chips
        opcoes={[
          { id: 'maquete', rotulo: xrOk ? 'Ajustar ao lugar' : `Maquete 1:${ESCALA_MAQUETE}` },
          { id: 'inteiro', rotulo: 'Ver inteiro' },
          { id: 'real', rotulo: 'Tamanho real' },
        ]}
        valor={escala}
        aoEscolher={aoItem}
      />
      <PainelRA
        chave={`predio-${xrOk ? 'xr' : escala}-v2`}
        gerar={async () =>
          xrOk || escala === 'maquete' ? criarPredio(1 / ESCALA_MAQUETE, true) : escala === 'real' ? predioAoLonge(iPhone() ? DISTANCIA_REAL_IOS : DISTANCIA_REAL) : criarPredio(1 / ESCALA_INTEIRO_SISTEMA)
        }
        alt="O Bellver em 3D"
        rotulo={real ? 'Ver o prédio em tamanho real' : escala === 'inteiro' ? 'Ver o prédio inteiro' : 'Ver a maquete na mesa'}
        dica={
          real
            ? iPhone()
              ? `Num lugar aberto, toque no chão a poucos passos: o prédio aparece em tamanho real (≈ ${Math.round(alturaPredio)} m de altura), com a fachada logo à frente. Olhe para cima e ande para trás para vê-lo inteiro.`
              : `Num lugar aberto: o prédio aparece em tamanho real (≈ ${Math.round(alturaPredio)} m de altura), a ${DISTANCIA_REAL} m à sua frente. Olhe um pouco para cima para vê-lo inteiro.`
            : escala === 'inteiro'
              ? `O prédio inteiro no chão, com ${(alturaPredio / ESCALA_INTEIRO_SISTEMA).toFixed(1).replace('.', ',')} m de altura: aponte para o chão a alguns metros e ande em volta.`
              : 'Aponte para uma mesa ou para o chão e espere a maquete aparecer. Pince para aumentar ou diminuir e arraste para levar mais longe.'
        }
        escalaFixa={escala !== 'maquete'}
        orbita="35deg 70deg auto"
        qr={{ ver: 'predio', item: escala }}
        botao={xrOk ? <RAPredio key={escala} modo={escala} /> : undefined}
      />
    </>
  )
}

/** Painel da RA por cima da vista imersiva (decorado / lazer). */
function GavetaRA({
  aberta,
  aoFechar,
  children,
  voltar = 'Voltar ao 360°',
}: {
  aberta: boolean
  aoFechar: () => void
  children: ReactNode
  voltar?: string
}) {
  if (!aberta) return null
  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-[#0d0f0e]">
      <button
        type="button"
        onClick={aoFechar}
        className="absolute top-3 right-3 z-30 cursor-pointer rounded-full bg-white/15 px-4 py-2.5 text-xs font-bold backdrop-blur-md"
      >
        {voltar}
      </button>
      {children}
    </div>
  )
}

function BarraInferior({ children, acao, listaRef }: { children: ReactNode; acao: ReactNode; listaRef?: Ref<HTMLDivElement> }) {
  return (
    <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/85 via-black/50 to-transparent pt-10 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
      <div ref={listaRef} className="sem-barra flex gap-2 overflow-x-auto px-3 pb-3">
        {children}
      </div>
      <div className="px-3">{acao}</div>
    </div>
  )
}

function BotaoRA({ onClick, children, carregando, desativado }: { onClick: () => void; children: ReactNode; carregando?: boolean; desativado?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={carregando || desativado}
      className="flex w-full min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-3 py-3.5 text-sm font-bold text-[#151816] shadow-xl disabled:opacity-70 sm:mx-auto sm:w-auto sm:flex-none sm:px-8"
      style={{ background: BRONZE }}
    >
      {carregando ? (
        <span className="size-5 shrink-0 animate-spin rounded-full border-2 border-[#151816]/20 border-t-[#151816]" />
      ) : (
        <IconeRA className="size-5 shrink-0" />
      )}
      <span className="truncate">{carregando ? 'Abrindo a câmera…' : children}</span>
    </button>
  )
}

function BotaoSecundario({ onClick, rotulo, children }: { onClick: () => void; rotulo: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={rotulo}
      title={rotulo}
      className="shrink-0 cursor-pointer rounded-full bg-white/12 px-4 py-3.5 text-xs font-bold"
    >
      {children}
    </button>
  )
}

function ExpDecorado({ item, aoItem }: PropsExp) {
  const ponto = ponto360(item) ?? ponto360(pontoInicial)!
  const [ra, setRa] = useState(false)
  return (
    <>
      <VisorImersivo fonte={{ tipo: '360', slug: ponto.slug }} aoNavegar={aoItem} />
      <div className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/45 px-4 py-2.5 text-xs font-bold backdrop-blur-md">{ponto.rotulo}</div>
      <BarraInferior acao={<BotaoRA onClick={() => setRa(true)}>Entrar neste ambiente em RA</BotaoRA>}>
        {comodos.map((c) => (
          <button
            key={c.slug}
            type="button"
            onClick={() => aoItem(c.slug)}
            className={`shrink-0 cursor-pointer rounded-full px-3.5 py-2 text-xs font-bold transition ${
              c.rotulo === ponto.rotulo ? 'bg-white text-[#151816]' : 'bg-white/12 text-white/85 backdrop-blur-md'
            }`}
          >
            {c.rotulo}
          </button>
        ))}
      </BarraInferior>
      <GavetaRA aberta={ra} aoFechar={() => setRa(false)}>
        <PainelRA
          chave={`360-${ponto.slug}`}
          gerar={() => criarCubo360(ponto.slug, ponto.yaw)}
          alt={`${ponto.rotulo} do decorado em 360°`}
          rotulo="Entrar no decorado"
          dica="Posicione o cômodo no chão e entre nele: fique no meio e olhe em volta. As paredes do decorado ficam ao seu redor."
          orbita="0deg 75deg 9m"
          qr={{ ver: 'decorado', item: ponto.slug }}
        />
      </GavetaRA>
    </>
  )
}

/** Apartamento ou lazer modelados em 3D: andar por dentro, ver como maquete, levar para a RA. */
function ExpPasseio({ tipo: base, item, aoItem, aoFotos }: PropsExp & { tipo: 'apartamento' | 'lazer'; aoFotos?: () => void }) {
  const [planta, setPlanta] = useState<'a' | 'b'>('a')
  const tipo: TipoCena = base === 'apartamento' && planta === 'b' ? 'apartamento-b' : base
  const [modo, setModo] = useState<ModoPasseio>('andar')
  const [pontos, setPontos] = useState<Ponto[]>([])
  const [ra, setRa] = useState(false)
  const [escala, setEscala] = useState<'real' | 'maquete'>('maquete')
  /** Cômodo onde a pessoa está agora (andando): marcado na lista. */
  const [aqui, setAqui] = useState<string | undefined>()
  const entrarRa = useRef<(() => void) | null>(null)
  const [abrindoRa, setAbrindoRa] = useState(false)
  const listaRef = useRef<HTMLDivElement>(null)
  const apto = base === 'apartamento'
  // Lazer: um ambiente por vez (a barra de baixo troca de ambiente).
  const amb = apto ? null : ambienteLazer(item)
  const fatorMaquete = 20
  const lista = amb ? ambientesLazer.map((a) => ({ id: a.id, nome: a.nome })) : pontos
  const atual = amb ? amb.id : (aqui ?? item)
  // Mantém o cômodo atual à vista na lista (ela rola de lado).
  useEffect(() => {
    const el = listaRef.current?.querySelector<HTMLElement>('[data-atual]')
    const lista = listaRef.current
    if (el && lista) lista.scrollTo({ left: el.offsetLeft - (lista.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' })
  }, [atual, pontos])
  const medida = amb ? `${Math.round(amb.recorte[2] - amb.recorte[0])} × ${Math.round(amb.recorte[3] - amb.recorte[1])} m` : ''
  return (
    <>
      <Passeio3D
        tipo={tipo}
        ponto={item}
        modo={modo}
        aoCarregar={setPontos}
        aoComodo={apto ? setAqui : undefined}
        entrarRaRef={entrarRa}
        aoAbrindoRa={setAbrindoRa}
      />
      <Chips
        opcoes={[
          { id: 'andar', rotulo: 'Andar por dentro' },
          { id: 'maquete', rotulo: 'Maquete' },
        ]}
        valor={modo}
        aoEscolher={setModo}
      />
      {apto && (
        <div className="absolute top-16 right-3 z-10 flex gap-1 rounded-full bg-black/50 p-1 text-xs font-bold backdrop-blur-md sm:top-3">
          {plantas.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPlanta(p.id === 'planta-b' ? 'b' : 'a')}
              className={`cursor-pointer rounded-full px-3 py-2 transition ${(p.id === 'planta-b') === (planta === 'b') ? 'bg-white text-[#151816]' : 'text-white/75'}`}
            >
              {p.nome} · {p.area} m²
            </button>
          ))}
        </div>
      )}
      {modo === 'andar' && (
        <p className="pointer-events-none absolute top-16 left-3 z-10 hidden max-w-[48%] rounded-2xl sm:block bg-black/40 px-3 py-2 text-[11px] leading-snug text-white/85 backdrop-blur-md">
          W A S D ou joystick para andar · arraste para olhar · clique no chão para ir até lá
        </p>
      )}
      <BarraInferior
        listaRef={listaRef}
        acao={
          <div className="flex gap-2 sm:justify-center">
            {aoFotos && (
              <BotaoSecundario onClick={aoFotos} rotulo="Fotos 360° do decorado">
                360°
              </BotaoSecundario>
            )}
            <BotaoSecundario
              onClick={() => {
                setEscala('maquete')
                setRa(true)
              }}
              rotulo="Pôr a maquete numa mesa, em RA"
            >
              Na mesa
            </BotaoSecundario>
            <BotaoRA
              onClick={() => {
                // iPhone: a RA do próprio iPhone (Quick Look) em tamanho real, que acompanha os passos de
                // verdade (o Safari não dá a posição do celular ao site).
                if (iPhone()) {
                  setEscala('real')
                  setRa(true)
                  return
                }
                // Direto do toque: o navegador só libera câmera e sensores assim.
                setModo('andar')
                entrarRa.current?.()
              }}
              carregando={abrindoRa}
              desativado={pontos.length === 0}
            >
              {NO_OCULOS_VR ? 'Entrar em VR' : apto ? 'Andar no apê em RA' : 'Andar aqui em RA'}
            </BotaoRA>
          </div>
        }
      >
        {lista.map((p) => (
          <button
            key={p.id}
            type="button"
            data-atual={p.id === atual ? '' : undefined}
            onClick={() => {
              setModo('andar')
              setAqui(undefined)
              aoItem(p.id)
            }}
            className={`shrink-0 cursor-pointer rounded-full px-3.5 py-2 text-xs font-bold transition ${
              p.id === atual ? 'bg-white text-[#151816]' : 'bg-white/12 text-white/85 backdrop-blur-md'
            }`}
          >
            {p.nome}
          </button>
        ))}
      </BarraInferior>
      <GavetaRA aberta={ra} aoFechar={() => setRa(false)} voltar="Voltar ao 3D">
        <Chips
          opcoes={[
            { id: 'real', rotulo: 'Tamanho real' },
            { id: 'maquete', rotulo: `Maquete 1:${fatorMaquete}` },
          ]}
          valor={escala}
          aoEscolher={setEscala}
        />
        <PainelRA
          chave={`${tipo}-${amb?.id ?? ''}-${escala}`}
          gerar={() => cenaParaRA(tipo, escala === 'real' ? 1 : 1 / fatorMaquete, amb?.id)}
          alt={apto ? 'Apartamento do Bellver em 3D' : `${amb?.nome} do Bellver em 3D`}
          rotulo={escala === 'real' ? (apto ? 'Entrar no apartamento' : 'Ver o lazer em tamanho real') : 'Ver a maquete na mesa'}
          dica={
            escala === 'real'
              ? apto
                ? 'O apartamento tem ≈ 14 × 12 m: use um lugar amplo (salão, garagem, quintal). Posicione no chão e ande pelos cômodos.'
                : `Este espaço tem ≈ ${medida}: vá para um lugar amplo, posicione no chão e caminhe.`
              : 'Aponte para uma mesa ou para o chão e espere a maquete aparecer. Dá para girar e aproximar com os dedos.'
          }
          escalaFixa={escala === 'real'}
          orbita="30deg 55deg auto"
          maxTextura={apto ? 1024 : 512}
          qr={{ ver: base, ...(atual ? { item: atual } : {}) }}
        />
      </GavetaRA>
    </>
  )
}

function ExpPlanta({ item, aoItem, aoAndar }: PropsExp & { aoAndar: () => void }) {
  const p = plantas.find((x) => x.id === item) ?? plantas[0]
  const [ra, setRa] = useState(false)
  return (
    <>
      {/* A planta em 3D: o apartamento modelado, visto de cima, com as paredes cortadas como no desenho. */}
      <Passeio3D tipo={p.id === 'planta-b' ? 'apartamento-b' : 'apartamento'} modo="planta" />
      <Chips opcoes={plantas.map((x) => ({ id: x.id, rotulo: `${x.nome} · ${x.area} m²` }))} valor={p.id} aoEscolher={aoItem} />
      <p className="pointer-events-none absolute top-16 left-3 z-10 hidden rounded-2xl bg-black/40 px-3 py-2 text-[11px] leading-snug text-white/85 backdrop-blur-md sm:block">
        Arraste para girar · role ou pince para aproximar
      </p>
      <BarraInferior
        acao={
          <div className="flex gap-2 sm:justify-center">
            <BotaoSecundario onClick={aoAndar} rotulo="Andar por dentro do apartamento em 3D">
              Andar por dentro
            </BotaoSecundario>
            <BotaoRA onClick={() => setRa(true)}>Caminhar pela planta em RA</BotaoRA>
          </div>
        }
      >
        {null}
      </BarraInferior>
      <GavetaRA aberta={ra} aoFechar={() => setRa(false)} voltar="Voltar ao 3D">
        <PainelRA
          chave={`planta-${p.id}`}
          gerar={() => criarPlantaNoPiso(p)}
          alt={`${p.nome}, ${p.area} m², em escala real`}
          rotulo="Caminhar pela planta (1:1)"
          dica={`A planta ocupa ≈ ${p.largura.toFixed(1)} × ${p.profundidade.toFixed(1)} m. Use um espaço amplo (garagem, quintal, salão) e ande pelos cômodos.`}
          orbita="0deg 25deg auto"
          qr={{ ver: 'planta', item: p.id }}
        />
      </GavetaRA>
    </>
  )
}
