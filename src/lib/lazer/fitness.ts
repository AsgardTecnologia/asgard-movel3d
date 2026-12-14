/* Fitness: esteiras para o vidro, bicicletas, estação, halteres, espelho. */
import * as THREE from 'three'
import { todas, Obra } from '../bellverCena'
import { legPress } from '../bellverMoveis'
import { doPav, type Detalhe } from './comum'

function esteira(obra: Obra, cx: number, cz: number) {
  // Console para +z (para o vidro, como no fitness das imagens).
  obra.caixa(cx - 0.4, 0, cz - 0.9, cx + 0.4, 0.22, cz + 0.9, todas('metal-preto'))
  obra.caixa(cx - 0.3, 0.22, cz - 0.8, cx + 0.3, 0.24, cz + 0.8, todas('borracha'))
  for (const s of [-1, 1]) obra.caixa(cx + s * 0.38 - 0.03, 0.2, cz + 0.82, cx + s * 0.38 + 0.03, 1.3, cz + 0.9, todas('metal-preto'))
  obra.caixa(cx - 0.4, 1.2, cz + 0.82, cx + 0.4, 1.45, cz + 0.95, todas('metal-preto'))
}

function bicicleta(obra: Obra, cx: number, cz: number) {
  obra.caixa(cx - 0.2, 0, cz - 0.6, cx + 0.2, 0.06, cz + 0.6, todas('metal-preto'))
  obra.caixa(cx - 0.05, 0.06, cz - 0.05, cx + 0.05, 0.85, cz + 0.05, todas('metal-preto'))
  obra.caixa(cx - 0.1, 0.85, cz - 0.18, cx + 0.1, 0.92, cz + 0.12, todas('borracha'))
  obra.caixa(cx - 0.04, 0.06, cz + 0.35, cx + 0.04, 1.05, cz + 0.43, todas('metal-preto'))
  obra.caixa(cx - 0.25, 1.05, cz + 0.3, cx + 0.25, 1.1, cz + 0.48, todas('metal-preto'))
  obra.geometria('aluminio', new THREE.CylinderGeometry(0.25, 0.25, 0.06, 24).rotateZ(Math.PI / 2).translate(cx, 0.35, cz + 0.35))
}

function estacao(obra: Obra, cx: number, cz: number) {
  // Estação de musculação: torre, banco e barra (como a do fundo da foto).
  obra.caixa(cx - 0.6, 0, cz - 0.6, cx + 0.6, 0.06, cz + 0.6, todas('metal-preto'))
  for (const s of [-1, 1]) obra.caixa(cx + s * 0.5 - 0.04, 0, cz - 0.5, cx + s * 0.5 + 0.04, 2.2, cz - 0.42, todas('metal-preto'))
  obra.caixa(cx - 0.54, 2.1, cz - 0.52, cx + 0.54, 2.18, cz - 0.4, todas('metal-preto'))
  obra.caixa(cx - 0.18, 0.42, cz - 0.3, cx + 0.18, 0.5, cz + 0.5, todas('borracha'))
  obra.caixa(cx - 0.05, 0, cz, cx + 0.05, 0.42, cz + 0.1, todas('metal-preto'))
}

function halteres(obra: Obra, cx: number, cz: number) {
  obra.caixa(cx - 0.9, 0, cz - 0.22, cx + 0.9, 0.72, cz + 0.22, todas('metal-preto'))
  for (let k = 0; k < 7; k++)
    obra.geometria('borracha', new THREE.CylinderGeometry(0.06, 0.06, 0.3, 14).rotateX(Math.PI / 2).translate(cx - 0.75 + k * 0.25, 0.8, cz))
}

const detalhe: Detalhe = {
  modelos: ['leg-press'],
  montar: ({ grupo, obra, moveis, em }) => {
    moveis.push(
      ...doPav([
        { slug: 'espelho', x: 25.5, z: 0.15, elev: 0.25, l: 500, a: 210 },
        { slug: 'planta', x: 28.4, z: 0.6, a: 160 },
      ]),
    )
    // Fitness: esteiras viradas para o vidro, bicicletas, estação, halteres.
    for (let k = 0; k < 4; k++) esteira(obra, ...em(22.9 + k * 1.1, 7.3))
    for (let k = 0; k < 2; k++) bicicleta(obra, ...em(27.6 + k * 0.7, 7.2))
    estacao(obra, ...em(23.5, 2.2))
    halteres(obra, ...em(26.5, 0.6))
    // Leg press linear (do .skp) no meio do salão, entre a estação e as bicicletas.
    const leg = legPress()
    if (leg) {
      const [x, z] = em(26.9, 3.4)
      leg.position.set(x, 0, z)
      grupo.add(leg)
    }
  },
}

export default detalhe
