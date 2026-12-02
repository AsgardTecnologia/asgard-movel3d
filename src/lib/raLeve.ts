/*
 * Versão leve de uma cena para a RA no celular (WebXR no Android).
 *
 * O passeio desenha cada peça e cada pedaço de parede à parte: centenas de chamadas de desenho por quadro,
 * que na RA (câmera + rastreamento + quadro a 60 Hz) deixam o celular lento. Aqui:
 * - materiais iguais (mesma cor, textura e acabamento) viram um só;
 * - tudo o que é fixo é fundido por material (poucas malhas grandes);
 * - as peças "pisáveis" (somem quando a pessoa está sobre elas) e os nomes listados em `separados` ficam
 *   como estão, para continuarem podendo sumir/aparecer;
 * - mantém relevo, rugosidade e a luz assada (cor dos vértices e sombra de contato; ver assarLuz.ts).
 */
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** Chave de igualdade visual de um material. */
function chave(m: THREE.Material) {
  const s = m as THREE.MeshStandardMaterial & THREE.MeshPhysicalMaterial
  return [
    m.type,
    s.color?.getHexString(),
    s.emissive?.getHexString(),
    s.emissiveIntensity,
    s.map?.uuid,
    s.roughness?.toFixed(2),
    s.metalness?.toFixed(2),
    m.transparent,
    m.opacity?.toFixed(2),
    m.side,
    m.depthWrite,
    s.transmission,
    s.envMapIntensity,
    m.vertexColors,
    s.normalMap?.uuid,
    s.bumpMap?.uuid,
  ].join('|')
}

/** Cópia leve da cena: materiais deduplicados e sem mapas de detalhe, malhas fixas fundidas por material. */
export function cenaLeveRA(origem: THREE.Object3D, separados: string[] = [], sombra = false) {
  const copia = origem.clone()
  copia.updateMatrixWorld(true)
  const unicos = new Map<string, THREE.Material>()
  const leve = (m: THREE.Material) => {
    const k = chave(m)
    let l = unicos.get(k)
    if (!l) {
      const f = m as THREE.MeshPhysicalMaterial
      if (f.isMeshPhysicalMaterial) {
        // Físico vira padrão (sombreador mais simples), menos tecido e couro: sem o brilho de fibra
        // (sheen) eles viram plástico.
        if (f.sheen > 0) l = m.clone()
        else {
          const s = new THREE.MeshStandardMaterial()
          THREE.MeshStandardMaterial.prototype.copy.call(s, f)
          l = s
        }
      } else l = m.clone()
      // Relevo (trama do tecido, poros do couro, veio da madeira) fica: é o que dá a cara de material de
      // verdade quando a pessoa chega perto. Só o mapa de oclusão sai (a oclusão já vem nos vértices).
      ;(l as THREE.MeshStandardMaterial).aoMap = null
      unicos.set(k, l)
    }
    return l
  }
  // Peças que precisam continuar soltas (pisáveis e as listadas): não entram na fusão.
  const soltas = new Set<THREE.Object3D>()
  copia.traverse((o) => {
    if (o !== copia && (o.userData.pisavel || separados.includes(o.name))) soltas.add(o)
  })
  const dentroDeSolta = (o: THREE.Object3D) => {
    for (let p: THREE.Object3D | null = o; p && p !== copia; p = p.parent) if (soltas.has(p)) return true
    return false
  }
  const inv = new THREE.Matrix4().copy(copia.matrixWorld).invert()
  const porMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
  const fundidas: THREE.Mesh[] = []
  copia.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const mat0 = [m.material].flat()[0]
    m.castShadow = sombra && !mat0?.transparent
    m.receiveShadow = sombra && !mat0?.transparent
    if (Array.isArray(m.material)) {
      m.material = m.material.map(leve)
      return
    }
    m.material = leve(m.material)
    if (dentroDeSolta(m) || !m.visible || (m as unknown as THREE.InstancedMesh).isInstancedMesh) return
    let g = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld))
    if (g.index) g = g.toNonIndexed()
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(n)) g.deleteAttribute(n)
    if (!g.getAttribute('normal')) g.computeVertexNormals()
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2))
    g.morphAttributes = {}
    g.clearGroups()
    porMat.set(m.material, [...(porMat.get(m.material) ?? []), g])
    fundidas.push(m)
  })
  for (const m of fundidas) m.removeFromParent()
  const fixo = new THREE.Group()
  fixo.name = 'fixo-leve'
  for (const [mat, geos] of porMat) {
    const junta = mergeGeometries(geos)
    if (!junta) continue
    const malha = new THREE.Mesh(mergeVertices(junta, 1e-4), mat)
    malha.matrixAutoUpdate = false
    malha.castShadow = sombra && !mat.transparent
    malha.receiveShadow = sombra
    fixo.add(malha)
  }
  // As fundidas estão em coordenadas da raiz: o grupo fica nela, sem transformação.
  copia.add(fixo)
  // Grupos que ficaram vazios saem (menos travessia por quadro).
  const vazios: THREE.Object3D[] = []
  copia.traverse((o) => {
    if (o !== copia && o !== fixo && !(o as THREE.Mesh).isMesh && o.children.length === 0 && !soltas.has(o)) vazios.push(o)
  })
  for (const o of vazios) o.removeFromParent()
  return copia
}
