/* Piscina externa: tanque em "V", deck, cabanas, espreguiçadeiras, guarda-sóis. */
import * as THREE from 'three'
import { todas, Obra } from '../bellverCena'
import { conjunto, mesaRedonda, piscina, type Detalhe } from './comum'

/**
 * Cabana (daybed) da piscina, como na foto de cima: estrutura de madeira escura com 4 montantes e
 * travessas no alto, colchão branco e almofadas encostadas no fundo. Aberta para +x (a piscina).
 */
function cabana(obra: Obra, cx: number, cz: number) {
  const L = 1.55 // em x
  const P = 2.0 // em z
  const H = 2.25
  const e = 0.07
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const x = cx + (sx * (L - e)) / 2
      const z = cz + (sz * (P - e)) / 2
      obra.caixa(x - e / 2, 0, z - e / 2, x + e / 2, H, z + e / 2, todas('madeira'))
    }
  // Travessas no alto (quadro) e a base do colchão.
  for (const sz of [-1, 1]) obra.caixa(cx - L / 2, H - 0.09, cz + (sz * (P - e)) / 2 - e / 2, cx + L / 2, H, cz + (sz * (P - e)) / 2 + e / 2, todas('madeira'))
  for (const sx of [-1, 1]) obra.caixa(cx + (sx * (L - e)) / 2 - e / 2, H - 0.09, cz - P / 2, cx + (sx * (L - e)) / 2 + e / 2, H, cz + P / 2, todas('madeira'))
  obra.caixa(cx - L / 2 + e, 0, cz - P / 2 + e, cx + L / 2 - e, 0.28, cz + P / 2 - e, todas('madeira'))
  // Colchão e almofadas brancas (encostadas no fundo, em -x).
  obra.caixa(cx - L / 2 + e + 0.02, 0.28, cz - P / 2 + e + 0.02, cx + L / 2 - e - 0.02, 0.44, cz + P / 2 - e - 0.02, todas('linho'))
  for (const k of [-1, 0, 1]) {
    const z = cz + k * 0.58
    obra.geometria('linho', new THREE.BoxGeometry(0.16, 0.42, 0.52).rotateZ(-0.25).translate(cx - L / 2 + e + 0.16, 0.62, z))
  }
}

const detalhe: Detalhe = {
  furos: ({ grupo, obra }) => [
    piscina(
      grupo,
      obra,
      // Como na foto de cima do site: fundo reto junto à jardineira, laterais inclinadas e a frente em
      // "V" invertido (a ponta entra na piscina, no meio).
      [
        [-15.4, 2.2],
        [-2.45, 2.2],
        [-4.55, 7.35],
        [-9.35, 6.3],
        [-14.25, 7.5],
      ],
      1.4,
      '#3a9fd0',
      'pastilha',
    ),
  ],
  montar: ({ obra, moveis }) => {
    // Espreguiçadeiras verdes (4) embaixo, guarda-sóis escuros à direita, jardineiras com folhagem no alto.
    for (const x of [-10.8, -9.6, -7.5, -6.3])
      moveis.push({
        slug: 'espreguicadeira',
        x,
        z: 10.2,
        giro: 180,
        cores: { estrutura: '#5d6b44', tecido: '#6f7d4a' },
      })
    // Mesinhas redondas entre os pares de espreguiçadeiras.
    for (const x of [-10.2, -6.9]) mesaRedonda(obra, x, 9.6, 0.42, 0.45, 'madeira-clara', 'metal-preto')
    // Duas cabanas (daybeds) à esquerda da piscina, viradas para a água.
    for (const z of [4.5, 7.4]) cabana(obra, -17.1, z)
    for (const [x, z] of [
      [0.6, 3.2],
      [0.2, 6.6],
    ]) {
      moveis.push({
        slug: 'guarda-sol',
        x,
        z,
        cores: { tecido: '#5a4a3c', estrutura: '#3a3a3a' },
      })
      conjunto(obra, moveis, x, z, 0.7, 2, 'metal-preto', {
        estrutura: '#2b2b2d',
        tecido: '#3a3a3c',
      })
    }
    moveis.push(
      {
        slug: 'jardineira',
        x: -9,
        z: 0.6,
        l: 1400,
        p: 80,
        a: 55,
        cores: { alvenaria: '#9a968f' },
      },
      {
        slug: 'jardineira',
        x: -19.8,
        z: 7,
        giro: 90,
        l: 900,
        p: 70,
        a: 55,
        cores: { alvenaria: '#9a968f' },
      },
    )
  },
}

export default detalhe
