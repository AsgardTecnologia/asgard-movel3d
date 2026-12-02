import * as THREE from 'three'

/*
 * Giroscópio → câmera (o mesmo cálculo do antigo DeviceOrientationControls do three.js): o celular vira
 * uma janela, a câmera aponta para onde ele aponta.
 */

const grau = THREE.MathUtils.degToRad
const eixoZ = new THREE.Vector3(0, 0, 1)
const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5))
const qTela = new THREE.Quaternion()
const euler = new THREE.Euler()

export type Orientacao = { alpha: number; beta: number; gamma: number }

export function quaternionDoCelular(o: Orientacao, tela: number, out: THREE.Quaternion) {
  euler.set(grau(o.beta), grau(o.alpha), -grau(o.gamma), 'YXZ')
  out.setFromEuler(euler)
  out.multiply(q1)
  out.multiply(qTela.setFromAxisAngle(eixoZ, -grau(tela)))
  return out
}

export const anguloDaTela = () => screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0

/** Giro em torno do eixo vertical para onde a câmera aponta (convenção do rotation.y do three.js). */
export const yawDe = (q: THREE.Quaternion) => {
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q)
  return Math.atan2(-f.x, -f.z)
}

const frente = new THREE.Vector3()
const topo = new THREE.Vector3()

/**
 * Para onde a pessoa está indo (yaw, mesma convenção do `yawDe`), estável em qualquer inclinação: olhando
 * para o chão, a frente da câmera fica quase vertical e o yaw dela "dança"; aí vale o topo do celular,
 * que aponta para a frente. Mistura as duas pela inclinação, sem pulo.
 */
export const rumoDe = (q: THREE.Quaternion) => {
  frente.set(0, 0, -1).applyQuaternion(q)
  topo.set(0, 1, 0).applyQuaternion(q)
  const peso = Math.max(0, -frente.y)
  const x = frente.x + topo.x * peso
  const z = frente.z + topo.z * peso
  return Math.atan2(-x, -z)
}

type PermissaoIOS ={ requestPermission?: () => Promise<'granted' | 'denied'> }

/** Pede a permissão (iPhone) e espera a 1ª leitura: false se o aparelho não tem giroscópio. */
export async function ligarGiroscopio(aoLer: (o: Orientacao) => void, jaPermitido = false): Promise<(() => void) | null> {
  const pedir = (DeviceOrientationEvent as unknown as PermissaoIOS).requestPermission
  if (!jaPermitido && pedir && (await pedir().catch(() => 'denied')) !== 'granted') return null
  let leu = false
  const ouvir = (e: DeviceOrientationEvent) => {
    if (e.alpha == null || e.beta == null || e.gamma == null) return
    leu = true
    aoLer({ alpha: e.alpha, beta: e.beta, gamma: e.gamma })
  }
  window.addEventListener('deviceorientation', ouvir)
  const desligar = () => window.removeEventListener('deviceorientation', ouvir)
  const ok = await new Promise<boolean>((fim) => {
    const t0 = performance.now()
    const ver = () => (leu ? fim(true) : performance.now() - t0 > 1000 ? fim(false) : setTimeout(ver, 50))
    ver()
  })
  if (!ok) {
    desligar()
    return null
  }
  return desligar
}
