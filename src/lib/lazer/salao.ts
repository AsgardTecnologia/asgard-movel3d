/* Social Gourmet (salão de festas): cozinha ao fundo, mesas redondas, estar. */
import { conjunto, doPav, type Detalhe } from './comum'

const detalhe: Detalhe = {
  montar: ({ obra, moveis, em }) => {
    moveis.push(
      ...doPav([
        {
          slug: 'bancada-pia',
          x: 3.0,
          z: 0.42,
          l: 260,
          cores: { corpo: '#e9e4dc', tampo: '#eceae5' },
        },
        {
          slug: 'bancada-cooktop',
          x: 4.8,
          z: 0.42,
          l: 100,
          cores: { corpo: '#e9e4dc', tampo: '#eceae5' },
        },
        {
          slug: 'armario-alto',
          x: 6.2,
          z: 0.42,
          l: 140,
          a: 250,
          cores: { corpo: '#b5895c' },
        },
        { slug: 'geladeira', x: 1.2, z: 0.45, l: 80 },
        {
          slug: 'armario-aereo',
          x: 3.6,
          z: 0.3,
          l: 360,
          elev: 1.6,
          cores: { corpo: '#e9e4dc' },
        },
        { slug: 'puff', x: 6.6, z: 7.6, cores: { tecido: '#efece6' } },
        { slug: 'puff', x: 7.3, z: 7.0, cores: { tecido: '#efece6' } },
        {
          slug: 'sofa',
          x: 1.3,
          z: 7.6,
          giro: 90,
          l: 180,
          cores: { tecido: '#efece6' },
        },
        { slug: 'planta', x: 7.5, z: 0.6, a: 170 },
      ]),
    )
    // Social Gourmet: mesas redondas com cadeiras cinza.
    for (const [x, z] of [
      [2.2, 4.0],
      [5.2, 4.0],
      [3.7, 6.6],
    ]) {
      const [wx, wz] = em(x, z)
      conjunto(obra, moveis, wx, wz, 1.1, 4, 'tecido-claro', {
        estrutura: '#6e6e70',
        tecido: '#b8bcc2',
      })
    }
  },
}

export default detalhe
