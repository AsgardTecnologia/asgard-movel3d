/* Quadra poliesportiva. */
import * as THREE from 'three'
import { todas, Obra, type Revest } from '../bellverCena'
import { type Detalhe } from './comum'

/** Quadra: piso verde com linhas, traves brancas com rede, tabelas de basquete e muros listrados. */
function quadra(grupo: THREE.Group, obra: Obra, cx: number, cz: number) {
  const l = 8
  const p = 15
  const c = document.createElement('canvas')
  c.width = 512
  c.height = Math.round((512 * p) / l)
  const g = c.getContext('2d')!
  g.fillStyle = '#5e7f4a'
  g.fillRect(0, 0, c.width, c.height)
  g.strokeStyle = '#f4f4ef'
  g.lineWidth = 5
  const k = c.width / l
  g.strokeRect(0.3 * k, 0.3 * k, (l - 0.6) * k, (p - 0.6) * k)
  g.beginPath()
  g.moveTo(0.3 * k, (p / 2) * k)
  g.lineTo((l - 0.3) * k, (p / 2) * k)
  g.stroke()
  g.beginPath()
  g.arc((l / 2) * k, (p / 2) * k, 1.6 * k, 0, Math.PI * 2)
  g.stroke()
  for (const lado of [0, 1]) {
    g.beginPath()
    g.arc((l / 2) * k, lado ? (p - 0.3) * k : 0.3 * k, 3.2 * k, lado ? Math.PI : 0, lado ? Math.PI * 2 : Math.PI)
    g.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  const piso = new THREE.Mesh(new THREE.PlaneGeometry(l, p).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }))
  piso.position.set(cx, 0.03, cz)
  piso.receiveShadow = true
  piso.name = 'quadra'
  grupo.add(piso)
  obra.caixa(cx - l / 2 - 0.8, 0, cz - p / 2 - 0.8, cx + l / 2 + 0.8, 0.025, cz + p / 2 + 0.8, todas('quadra'))
  // Traves com rede
  for (const s of [-1, 1]) {
    const z = cz + s * (p / 2 - 0.2)
    for (const x of [-1.5, 1.5]) obra.caixa(cx + x - 0.04, 0, z - 0.04, cx + x + 0.04, 2.0, z + 0.04, todas('rodape'))
    obra.caixa(cx - 1.54, 2.0, z - 0.04, cx + 1.54, 2.08, z + 0.04, todas('rodape'))
    obra.caixa(cx - 1.5, 0, z + s * 0.6, cx + 1.5, 2.0, z + s * 0.6 + 0.01 * s, todas('vidro'))
    // Tabela de basquete atrás da trave
    const zt = cz + s * (p / 2 + 0.4)
    obra.caixa(cx - 0.06, 0, zt - 0.06, cx + 0.06, 3.3, zt + 0.06, todas('metal-preto'))
    obra.caixa(cx - 0.9, 2.9, zt - s * 0.3 - 0.02, cx + 0.9, 3.95, zt - s * 0.3 + 0.02, todas('rodape'))
    obra.geometria('plastico-amarelo', new THREE.TorusGeometry(0.23, 0.015, 8, 24).rotateX(Math.PI / 2).translate(cx, 3.05, zt - s * 0.6))
  }
  // Muros listrados (bege e branco) com alambrado em cima, nos três lados.
  const x0 = cx - l / 2 - 0.8
  const x1 = cx + l / 2 + 0.8
  const z0 = cz - p / 2 - 0.8
  const z1 = cz + p / 2 + 0.8
  const muro = (a: number, b: number, c2: number, d: number, n: number, eixo: 'x' | 'z') => {
    for (let i = 0; i < n; i++) {
      const r: Revest = i % 2 ? 'pintura' : 'pintura-bege'
      if (eixo === 'x') obra.caixa(a + ((c2 - a) * i) / n, 0, b, a + ((c2 - a) * (i + 1)) / n, 3.2, d, todas(r), { barra: true })
      else obra.caixa(a, 0, b + ((d - b) * i) / n, c2, 3.2, b + ((d - b) * (i + 1)) / n, todas(r), { barra: true })
    }
    if (eixo === 'x') obra.caixa(a, 3.2, (b + d) / 2 - 0.01, c2, 4.4, (b + d) / 2 + 0.01, todas('vidro'))
    else obra.caixa((a + c2) / 2 - 0.01, 3.2, b, (a + c2) / 2 + 0.01, 4.4, d, todas('vidro'))
  }
  muro(x0, z0 - 0.2, x1, z0, 6, 'x')
  muro(x1, z0, x1 + 0.2, z1, 12, 'z')
}

const detalhe: Detalhe = {
  montar: ({ grupo, obra }) => {
    quadra(grupo, obra, 15.5, 7.6)
  },
}

export default detalhe
