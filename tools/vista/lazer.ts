// Só para conferir o 3D do lazer (dev): /tools/vista/lazer.html?amb=salao[&x=..&z=..&yaw=..&pitch=..&fov=..]
// Monta o ambiente como o passeio (luz, céu, ambiente) e desenha do primeiro ponto (ou do dado).
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { montarLazer } from '../../src/lib/bellverLazer'
import { montarApartamento } from '../../src/lib/bellverApto'
import { cenaLeveRA } from '../../src/lib/raLeve'

const q = new URLSearchParams(location.search)
const W = 1400
const H = 900
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
r.setSize(W, H)
r.outputColorSpace = THREE.SRGBColorSpace
r.toneMapping = THREE.NeutralToneMapping
r.shadowMap.enabled = true
r.shadowMap.type = THREE.PCFSoftShadowMap
document.body.appendChild(r.domElement)
const cena3d = new THREE.Scene()
// ?apto=a|b: o apartamento (ponto=<id do cômodo>; cima=1: vista de cima, sem forro, para comparar com a planta).
const cena = q.has('apto') ? await montarApartamento(q.get('apto') as 'a' | 'b') : await montarLazer((q.get('amb') ?? 'piscina') as never)
const cima = q.has('cima')
if (cima) for (const t of cena.teto) t.visible = false
// ?leve=1: a versão leve da RA (raLeve.ts), para comparar.
// ?ra=antes: como a RA do Android desenhava (cena leve, luz chapada, sem sombra, sem GTAO).
// ?ra=1: como ela desenha agora (cena leve com sombra do sol e spots, sem GTAO).
const ra = q.get('ra')
if (q.has('leve') || ra) {
  const comForro = cena.grupo.clone()
  if (!cima) comForro.traverse((o) => o.name.startsWith('teto-') && (o.visible = true))
  cena.grupo = cenaLeveRA(comForro, [], !!ra && ra !== 'antes') as THREE.Group
}
cena3d.add(cena.grupo)
// ?depurar=1: quanto da luz assada (assarLuz.ts) chegou na cena; =ao só a oclusão; =diff com − sem ela.
if (q.has('depurar')) {
  const so = new THREE.MeshBasicMaterial({ vertexColors: true })
  let sombras = 0
  let comCor = 0
  let min = 1
  cena.grupo.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    if (o.name === 'sombra-contato') sombras++
    const c = m.geometry.getAttribute('color')
    if (!c) return
    comCor++
    for (let i = 0; i < c.count; i++) min = Math.min(min, c.getX(i))
    if (q.get('depurar') === 'ao') m.material = so
  })
  console.info(`luz assada: ${sombras} sombras de contato, ${comCor} malhas com oclusão, mais escuro ${min.toFixed(2)}`)
}
const fundo = await new THREE.TextureLoader().loadAsync('/ambiente/paisagem.jpg')
fundo.mapping = THREE.EquirectangularReflectionMapping
fundo.colorSpace = THREE.SRGBColorSpace
cena3d.background = fundo
cena3d.backgroundIntensity = cena.externo ? 1 : 1.25
const pmrem = new THREE.PMREMGenerator(r)
cena3d.environment = (cena.externo ? pmrem.fromEquirectangular(fundo) : pmrem.fromScene(new RoomEnvironment(), 0.04)).texture
cena3d.environmentIntensity = cena.externo ? 0.7 : 0.5
const sol = new THREE.DirectionalLight('#fff1dc', cena.externo ? 2.6 : 2.4)
sol.castShadow = true
sol.shadow.mapSize.set(2048, 2048)
sol.shadow.bias = -0.0004
sol.shadow.normalBias = 0.03
const rr = cena.raio
sol.position.copy(cena.sol).multiplyScalar(rr * 2).add(cena.centro)
sol.target.position.copy(cena.centro)
Object.assign(sol.shadow.camera, { left: -rr, bottom: -rr, right: rr, top: rr, near: 0.5, far: rr * 4 })
sol.shadow.camera.updateProjectionMatrix()
if (ra === 'antes') {
  r.shadowMap.enabled = false
  cena3d.environmentIntensity = 0.6
  const s = new THREE.DirectionalLight('#fff1dc', 1.2)
  s.position.set(3, 6, 2)
  cena3d.add(new THREE.HemisphereLight('#ffffff', '#8a7a68', 1.0), s)
} else cena3d.add(sol, sol.target, new THREE.HemisphereLight('#dfe9f2', '#8a7a68', 0.35))
const p = cena.pontos.find((x) => x.id === q.get('ponto')) ?? cena.pontos[0]
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d)
const cam = new THREE.PerspectiveCamera(num('fov', 70), W / H, 0.05, 400)
cam.rotation.order = 'YXZ'
cam.position.set(num('x', p.x), num('y', 1.6), num('z', p.z))
cam.rotation.set(THREE.MathUtils.degToRad(num('pitch', p.pitch ?? -5)), -THREE.MathUtils.degToRad(num('yaw', p.yaw)), 0)
if (cima) {
  cam.fov = num('fov', 40)
  cam.position.set(num('x', cena.centro.x), num('y', 22), num('z', cena.centro.z))
  cam.rotation.set(-Math.PI / 2, 0, 0)
  cam.updateProjectionMatrix()
}
// Luzes dos spots, como no passeio (dentro): 4 perto do ponto.
if (!cena.externo && !cima && ra !== 'antes')
  for (const [dx, dz] of [[1.5, -2], [-1.5, -2], [1.5, 1], [-1.5, 1]]) {
    const l = new THREE.PointLight('#ffe9d2', 2.4, 7, 1.6)
    l.position.set(cam.position.x + dx, 2.6, cam.position.z + dz)
    cena3d.add(l)
  }
const comp = new EffectComposer(r)
comp.addPass(new RenderPass(cena3d, cam))
const ao = new GTAOPass(cena3d, cam, W / 2, H / 2)
ao.updateGtaoMaterial({ radius: 0.3, distanceExponent: 1, thickness: 1, scale: 1, samples: 16 })
ao.blendIntensity = 0.85
// Como no passeio: vidros, cortinas e sombras de contato (transparentes, sem profundidade) fora do GTAO.
{
  const g = ao as unknown as { _overrideVisibility: () => void; _visibilityCache: THREE.Object3D[] }
  const ocultar = g._overrideVisibility.bind(ao)
  g._overrideVisibility = () => {
    ocultar()
    cena3d.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined
      if (o.visible && m && !Array.isArray(m) && m.transparent && !m.depthWrite) {
        o.visible = false
        g._visibilityCache.push(o)
      }
    })
  }
}
if (!ra) comp.addPass(ao)
comp.addPass(new OutputPass())
// Texturas carregam depois: espera um pouco e desenha.
setTimeout(() => {
  // Na RA (raPropria e o passeio no celular) o quadro é desenhado direto, sem pós-processo.
  if (q.has('direto') || ra) r.render(cena3d, cam)
  else comp.render()
  // ?depurar=diff: o quanto a luz assada muda a imagem (com − sem sombra de contato e oclusão), ×4.
  if (q.get('depurar') === 'diff') {
    const ler = () => {
      const c = document.createElement('canvas')
      c.width = W
      c.height = H
      const g = c.getContext('2d')!
      g.drawImage(r.domElement, 0, 0)
      return g.getImageData(0, 0, W, H)
    }
    const com = ler()
    const guardadas: [THREE.Mesh, THREE.Material][] = []
    cena3d.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      if (o.name === 'sombra-contato') o.visible = false
      const mt = m.material as THREE.Material
      if (!Array.isArray(mt) && mt.vertexColors) {
        guardadas.push([m, mt])
        const sem = mt.clone()
        sem.vertexColors = false
        m.material = sem
      }
    })
    if (q.has('direto') || ra) r.render(cena3d, cam)
    else comp.render()
    const sem = ler()
    for (let i = 0; i < com.data.length; i += 4)
      for (let k = 0; k < 3; k++) com.data[i + k] = 255 - Math.min(255, Math.abs(sem.data[i + k] - com.data[i + k]) * 4)
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    c.getContext('2d')!.putImageData(com, 0, 0)
    c.style.cssText = 'position:fixed;inset:0;z-index:9'
    document.body.appendChild(c)
  }
  // ?info=1: quanto pesa a cena (malhas, triângulos, materiais), num quadro simples sem pós-processo.
  if (q.has('info')) {
    r.info.autoReset = false
    r.info.reset()
    r.render(cena3d, cam)
    let malhas = 0
    let tris = 0
    const mats = new Set<THREE.Material>()
    cena.grupo.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      malhas++
      const g = m.geometry
      tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3
      for (const x of [m.material].flat()) mats.add(x)
    })
    const d = document.createElement('pre')
    d.style.cssText = 'position:fixed;left:8px;top:8px;margin:0;font:bold 22px monospace;color:#000;background:#fff8'
    d.textContent = `malhas ${malhas}  tri ${Math.round(tris / 1000)}k  materiais ${mats.size}
desenhos no quadro ${r.info.render.calls}  tri no quadro ${Math.round(r.info.render.triangles / 1000)}k`
    document.body.appendChild(d)
  }
  document.title = 'pronto'
}, Number(q.get('espera') ?? 2500))
