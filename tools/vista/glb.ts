// Só para conferir um .glb (dev): /tools/vista/glb.html?src=<url>[&cores=1]
// 4 vistas lado a lado: frente, lado, 3/4 e cima. cores=1 pinta cada malha com uma cor chapada.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

const q = new URLSearchParams(location.search)
const W = 1400
const H = 900
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
r.setSize(W, H)
r.outputColorSpace = THREE.SRGBColorSpace
r.toneMapping = THREE.NeutralToneMapping
r.setScissorTest(true)
document.body.appendChild(r.domElement)
const cena = new THREE.Scene()
cena.background = new THREE.Color('#e4e4e4')
cena.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture
const luz = new THREE.DirectionalLight('#fff', 2)
luz.position.set(2, 4, 3)
cena.add(luz)
const gltf = await new GLTFLoader().loadAsync(q.get('src')!)
const obj = gltf.scene
if (q.has('cores')) {
  const cores = ['#7a4a22', '#e0a060', '#3070c0', '#30a050']
  let k = 0
  obj.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh) m.material = new THREE.MeshStandardMaterial({ color: cores[k++ % cores.length], roughness: 0.7 })
  })
}
cena.add(obj)
const caixa = new THREE.Box3().setFromObject(obj)
const c = caixa.getCenter(new THREE.Vector3())
const raio = caixa.getSize(new THREE.Vector3()).length() / 2
const vistas: [number, number, number][] = [
  [0, 0.15, 1],
  [1, 0.15, 0],
  [0.8, 0.5, 0.9],
  [0, 1, 0.0001],
]
const cam = new THREE.PerspectiveCamera(30, W / 2 / (H / 2), 0.01, 50)
vistas.forEach((d, i) => {
  const x = (i % 2) * (W / 2)
  const y = (1 - Math.floor(i / 2)) * (H / 2)
  r.setViewport(x, y, W / 2, H / 2)
  r.setScissor(x, y, W / 2, H / 2)
  cam.position.copy(c).add(new THREE.Vector3(...d).normalize().multiplyScalar(raio / Math.sin(THREE.MathUtils.degToRad(15)) * 1.05))
  cam.lookAt(c)
  r.render(cena, cam)
})
document.title = 'pronto'
