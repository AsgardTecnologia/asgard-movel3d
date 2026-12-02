/* Play: piso emborrachado, torre com escorregador. */
import * as THREE from 'three'
import { todas, Obra } from '../bellverCena'
import { type Detalhe } from './comum'

/** Play: piso emborrachado verde redondo, torre de madeira com telhado e escorregador verde. */
function playground(grupo: THREE.Group, obra: Obra, cx: number, cz: number) {
  const disco = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 0.04, 64), new THREE.MeshStandardMaterial({ color: '#2f7d4f', roughness: 0.9 }))
  disco.position.set(cx, 0.02, cz)
  disco.receiveShadow = true
  grupo.add(disco)
  const t = (x: number, z: number) => [cx + x, cz + z] as const
  for (const [x, z] of [
    [-0.7, -0.7],
    [0.7, -0.7],
    [-0.7, 0.7],
    [0.7, 0.7],
  ]) {
    const [px, pz] = t(x, z)
    obra.caixa(px - 0.06, 0, pz - 0.06, px + 0.06, 2.9, pz + 0.06, todas('madeira-clara'))
  }
  obra.caixa(cx - 0.8, 1.3, cz - 0.8, cx + 0.8, 1.36, cz + 0.8, todas('madeira-clara'))
  for (const s of [-1, 1]) obra.caixa(cx - 0.8, 1.36, cz + s * 0.78 - 0.03, cx + 0.8, 2.0, cz + s * 0.78 + 0.03, todas('madeira-clara'))
  for (const s of [-1, 1]) obra.geometria('madeira-clara', new THREE.BoxGeometry(1.25, 0.05, 1.9).rotateZ(s * -0.6).translate(cx + s * 0.48, 3.25, cz))
  // Escorregador verde
  obra.geometria('plastico-verde', new THREE.BoxGeometry(0.62, 0.05, 2.8).rotateX(-0.47).translate(cx, 0.68, cz + 2.05))
  for (const s of [-1, 1]) obra.geometria('plastico-verde', new THREE.BoxGeometry(0.04, 0.2, 2.8).rotateX(-0.47).translate(cx + s * 0.31, 0.78, cz + 2.05))
  // Escada de madeira e rede de escalada
  obra.geometria('madeira-clara', new THREE.BoxGeometry(0.7, 0.05, 1.9).rotateX(0.75).translate(cx - 1.55, 0.65, cz).rotateY(0))
  for (let k = 0; k < 5; k++) obra.caixa(cx + 0.8, 0.3 + k * 0.25, cz - 0.6, cx + 1.4, 0.33 + k * 0.25, cz + 0.6, todas('rodape'))
}

const detalhe: Detalhe = {
  montar: ({ grupo, obra }) => {
    playground(grupo, obra, 6.5, 9.8)
  },
}

export default detalhe
