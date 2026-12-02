/* Kids Club: casinha, mesinhas, cozinha de brinquedo, estante. */
import * as THREE from 'three'
import { todas, Obra } from '../bellverCena'
import { doPav, mesaRedonda, type Detalhe } from './comum'

/** Casinha de madeira do Kids Club (fachada em "casinha" com telhado de duas águas). */
function casinha(obra: Obra, cx: number, cz: number) {
  obra.caixa(cx - 1.0, 0, cz - 0.3, cx + 1.0, 1.6, cz - 0.26, todas('madeira-clara'))
  for (const s of [-1, 1]) {
    const tel = new THREE.BoxGeometry(1.25, 0.05, 0.4).rotateZ(s * -0.65).translate(cx + s * 0.5, 1.95, cz - 0.1)
    obra.geometria('madeira-clara', tel)
    obra.caixa(cx + s * 1.0 - 0.04, 0, cz - 0.3, cx + s * 1.0, 1.6, cz + 0.1, todas('madeira-clara'))
  }
  obra.caixa(cx - 0.9, 0, cz - 0.26, cx + 0.9, 0.6, cz + 0.1, todas('rodape'))
  obra.caixa(cx - 0.9, 0.6, cz - 0.26, cx + 0.9, 0.63, cz + 0.1, todas('madeira-clara'))
}

const detalhe: Detalhe = {
  montar: ({ obra, moveis, em }) => {
    moveis.push(
      ...doPav([
        {
          slug: 'bancada',
          x: 30.5,
          z: 0.35,
          l: 160,
          p: 40,
          a: 62,
          cores: { corpo: '#f1efea', tampo: '#c9a57c' },
        },
        {
          slug: 'estante',
          x: 33.4,
          z: 0.25,
          l: 120,
          p: 30,
          a: 110,
          cores: { corpo: '#c9a57c' },
        },
      ]),
    )
    // Kids Club: casinha, mesinhas.
    casinha(obra, ...em(30.8, 0.6))
    for (const [x, z] of [
      [31.5, 4.5],
      [33.3, 6.4],
    ]) {
      const [wx, wz] = em(x, z)
      mesaRedonda(obra, wx, wz, 0.8, 0.52, 'madeira-clara', 'madeira-clara')
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2
        moveis.push({
          slug: 'cadeira',
          x: wx + Math.sin(a) * 0.62,
          z: wz + Math.cos(a) * 0.62,
          giro: 180 - (a * 180) / Math.PI,
          l: 34,
          p: 36,
          a: 60,
          cores: { estrutura: '#b5895c', tecido: '#c9a57c' },
        })
      }
    }
  },
}

export default detalhe
