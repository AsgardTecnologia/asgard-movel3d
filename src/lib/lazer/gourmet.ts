/* Garden Gourmet: ilha com banquetas, cozinha com nichos, mesas de madeira, parede de pedra. */
import { todas } from '../bellverCena'
import { conjunto, doPav, forroRipado, PAV_X, PAV_Z, type Detalhe } from './comum'

const detalhe: Detalhe = {
  montar: ({ obra, moveis, em }) => {
    moveis.push(
      ...doPav([
        {
          slug: 'ilha',
          x: 11.5,
          z: 2.2,
          l: 360,
          p: 90,
          cores: { corpo: '#e9e4dc', tampo: '#eceae5' },
        },
        ...[10.1, 10.8, 11.5, 12.2, 12.9].map((x) => ({
          slug: 'banqueta',
          x,
          z: 3.0,
          giro: 180,
          cores: { assento: '#56705a', metal: '#2a2a2c' },
        })),
        {
          slug: 'bancada-pia',
          x: 11.5,
          z: 0.42,
          l: 300,
          cores: { corpo: '#b5895c', tampo: '#eceae5' },
        },
        {
          slug: 'prateleira',
          x: 11.5,
          z: 0.15,
          l: 200,
          elev: 1.5,
          cores: { corpo: '#b5895c' },
        },
        { slug: 'tv', x: 9.4, z: 0.12, elev: 1.4, l: 90, a: 55 },
      ]),
    )
    // Garden Gourmet: mesas de madeira com cadeiras de corda verdes.
    for (const [x, z] of [
      [9.6, 5.6],
      [11.6, 7.2],
      [13.6, 5.6],
    ]) {
      const [wx, wz] = em(x, z)
      conjunto(obra, moveis, wx, wz, 1.05, 4, 'madeira-clara', {
        estrutura: '#4f6b55',
        tecido: '#5f7a5f',
      })
    }
    obra.caixa(PAV_X + 8.07, 0, PAV_Z + 0.07, PAV_X + 8.11, 3.2, PAV_Z + 6.5, todas('gourmet'))
    forroRipado(obra, PAV_X + 8.1, PAV_Z + 0.1, PAV_X + 14.9, PAV_Z + 8.9, 3.2)
  },
}

export default detalhe
