/* Sports Bar: bilhar, TV, cozinha escura, mesas. */
import { todas, Obra } from '../bellverCena'
import { conjunto, doPav, type Detalhe } from './comum'

function bilhar(obra: Obra, cx: number, cz: number) {
  obra.caixa(cx - 1.3, 0.72, cz - 0.75, cx + 1.3, 0.82, cz + 0.75, ['madeira', 'madeira', 'feltro', 'madeira', 'madeira', 'madeira'])
  for (const [a, b, c, d] of [
    [-1.3, -0.75, 1.3, -0.62],
    [-1.3, 0.62, 1.3, 0.75],
    [-1.3, -0.75, -1.17, 0.75],
    [1.17, -0.75, 1.3, 0.75],
  ])
    obra.caixa(cx + a, 0.82, cz + b, cx + c, 0.9, cz + d, todas('metal-preto'))
  obra.caixa(cx - 1.0, 0, cz - 0.5, cx + 1.0, 0.72, cz + 0.5, todas('metal-preto'))
}

const detalhe: Detalhe = {
  montar: ({ obra, moveis, em }) => {
    moveis.push(
      ...doPav([
        {
          slug: 'bancada-pia',
          x: 19.5,
          z: 0.42,
          l: 300,
          cores: { corpo: '#2e2e30', tampo: '#2a2a2c' },
        },
        {
          slug: 'armario-aereo',
          x: 19.5,
          z: 0.3,
          l: 300,
          elev: 1.6,
          cores: { corpo: '#2e2e30' },
        },
        { slug: 'tv', x: 15.2, z: 4.0, giro: -90, elev: 1.4, l: 190, a: 110 },
      ]),
    )
    // Sports Bar: bilhar e mesas redondas com cadeiras de couro caramelo.
    bilhar(obra, ...em(17.6, 6.2))
    for (const [x, z] of [
      [20.4, 3.4],
      [20.4, 6.6],
    ]) {
      const [wx, wz] = em(x, z)
      conjunto(obra, moveis, wx, wz, 0.9, 3, 'tecido-claro', {
        estrutura: '#2b2b2d',
        tecido: '#9a6a3f',
      })
    }
  },
}

export default detalhe
