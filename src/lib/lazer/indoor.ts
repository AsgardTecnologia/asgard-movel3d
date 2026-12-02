/* Piscina indoor: tanque de pedra, parede de pedra, forro ripado, espreguiçadeiras. */
import { todas } from '../bellverCena'
import { doPav, forroRipado, piscina, PAV_X, PAV_Z, type Detalhe } from './comum'

const detalhe: Detalhe = {
  furos: ({ grupo, obra }) => [
    piscina(
      grupo,
      obra,
      [
        [PAV_X + 35.8, PAV_Z + 1.0],
        [PAV_X + 40.4, PAV_Z + 1.0],
        [PAV_X + 40.4, PAV_Z + 8.0],
        [PAV_X + 35.8, PAV_Z + 8.0],
      ],
      1.3,
      '#4f9a8c',
      'pedra',
    ),
  ],
  montar: ({ obra, moveis }) => {
    moveis.push(
      ...doPav([
        {
          slug: 'espreguicadeira',
          x: 41.3,
          z: 2.4,
          giro: -90,
          cores: { estrutura: '#e9e4dc', tecido: '#efece6' },
        },
        {
          slug: 'espreguicadeira',
          x: 41.3,
          z: 4.6,
          giro: -90,
          cores: { estrutura: '#e9e4dc', tecido: '#efece6' },
        },
      ]),
    )
    obra.caixa(PAV_X + 35.1, 0, PAV_Z + 0.07, PAV_X + 41.9, 3.2, PAV_Z + 0.11, todas('gourmet'))
    forroRipado(obra, PAV_X + 35.1, PAV_Z + 0.1, PAV_X + 41.9, PAV_Z + 8.9, 3.2)
  },
}

export default detalhe
