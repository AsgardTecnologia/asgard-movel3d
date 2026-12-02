/* Terraço de festas: poltronas de lazer, mesa de centro. */
import { mesaRedonda, type Detalhe } from './comum'

const detalhe: Detalhe = {
  montar: ({ obra, moveis }) => {
    // Terraço de festas, na frente do salão: poltronas de lazer e uma árvore.
    for (const [x, z, g] of [
      [-17.6, -4.6, 160],
      [-15.6, -4.6, 200],
      [-16.6, -2.9, 0],
    ] as [number, number, number][])
      moveis.push({
        slug: 'cadeira',
        x,
        z,
        giro: g,
        l: 62,
        p: 70,
        a: 78,
        cores: { estrutura: '#6b4a32', tecido: '#8a6a4c' },
      })
    mesaRedonda(obra, -16.6, -3.9, 0.6, 0.42, 'metal-preto', 'metal-preto')
  },
}

export default detalhe
