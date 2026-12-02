/*
 * RA própria do Bellver (sem o Quick Look / Scene Viewer): câmera traseira GRANDE-ANGULAR ao fundo, o
 * apartamento em 3D por cima, orientado pelo giroscópio, e os passos de verdade (acelerômetro) movendo a
 * pessoa dentro da planta — com as paredes valendo (só se entra num cômodo pela porta).
 *
 * - Lente: pede a ultra-angular (0,5×). Primeiro pelo nome da câmera ("Ultra Wide", "ultra-angular"...),
 *   depois pelo zoom abaixo de 1× (Android com câmera lógica). Sem nenhuma das duas, a principal.
 * - O campo de visão do 3D é o da lente, para o virtual casar com a imagem.
 * - Tudo leve: vídeo em 720p atrás do canvas (sem virar textura), sensores só enquanto a RA está aberta.
 */

export type Lente = 'ultra' | 'zoom' | 'principal'
export type CameraAberta = {
  stream: MediaStream
  lente: Lente
  /** Campo de visão (graus) no lado MAIOR da imagem da câmera. */
  campoLongo: number
}

/** Campo de visão no lado maior: principal ≈ 72°, ultra-angular ≈ 110°. */
const CAMPO_PRINCIPAL = 72
const CAMPO_ULTRA = 110

const ULTRA = /ultra|0[.,]5|grande[- ]?angular|wide[- ]?angle|angular/i
const TRASEIRA = /back|traseira|rear|environment|tr[áa]s/i

type Permissao = { requestPermission?: () => Promise<'granted' | 'denied'> }

/**
 * Pede giroscópio e acelerômetro (iPhone exige um toque do usuário: chamar DENTRO do clique, antes de
 * qualquer await). Devolve se os dois foram liberados.
 */
export function pedirSensores(): Promise<boolean> {
  const o = (window.DeviceOrientationEvent as unknown as Permissao | undefined)?.requestPermission
  const mo = (window.DeviceMotionEvent as unknown as Permissao | undefined)?.requestPermission
  const pedidos = [o?.call(DeviceOrientationEvent), mo?.call(DeviceMotionEvent)].map((p) => (p ? p.catch(() => 'denied') : Promise.resolve('granted')))
  return Promise.all(pedidos).then((r) => r.every((x) => x === 'granted'))
}

const video720 = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }

export async function abrirCameraAngular(): Promise<CameraAberta> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('sem câmera')
  let stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, ...video720 }, audio: false })
  // Com a permissão dada, os nomes das câmeras aparecem: procura a ultra-angular traseira.
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput')
  const atual = stream.getVideoTracks()[0]?.getSettings().deviceId
  const ultra = cams.find((c) => ULTRA.test(c.label) && (TRASEIRA.test(c.label) || !/front|frontal|user/i.test(c.label)))
  if (ultra && ultra.deviceId !== atual) {
    try {
      const nova = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: ultra.deviceId }, ...video720 }, audio: false })
      stream.getTracks().forEach((t) => t.stop())
      stream = nova
      return { stream, lente: 'ultra', campoLongo: CAMPO_ULTRA }
    } catch {
      // Fica com a principal.
    }
  } else if (ultra) return { stream, lente: 'ultra', campoLongo: CAMPO_ULTRA }

  // Android: câmera lógica com zoom abaixo de 1× (= ultra-angular).
  const trilha = stream.getVideoTracks()[0]
  const cap = (trilha.getCapabilities?.() ?? {}) as { zoom?: { min: number; max: number } }
  if (cap.zoom && cap.zoom.min < 1) {
    try {
      await trilha.applyConstraints({ advanced: [{ zoom: cap.zoom.min } as MediaTrackConstraintSet] })
      const campo = (2 * Math.atan(Math.tan(((CAMPO_PRINCIPAL / 2) * Math.PI) / 180) / cap.zoom.min) * 180) / Math.PI
      return { stream, lente: 'zoom', campoLongo: Math.min(campo, 120) }
    } catch {
      // Sem zoom: principal.
    }
  }
  return { stream, lente: 'principal', campoLongo: CAMPO_PRINCIPAL }
}

/**
 * Campo de visão VERTICAL do 3D para casar com o vídeo como ele aparece na tela (object-fit: cover,
 * que corta as bordas). `campoLongo` é o do lado maior do sensor.
 */
export function campoVertical(vw: number, vh: number, tela: { w: number; h: number }, campoLongo: number) {
  if (!vw || !vh) return 70
  const longo = Math.max(vw, vh)
  const f = longo / 2 / Math.tan(((campoLongo / 2) * Math.PI) / 180)
  const escala = Math.max(tela.w / vw, tela.h / vh)
  const visivel = tela.h / escala
  return (2 * Math.atan(visivel / 2 / f) * 180) / Math.PI
}

/**
 * Contador de passos pelo acelerômetro, para quem anda segurando o celular à frente (olhando a tela).
 * Só anda quando a pessoa anda: inclinar, girar ou balançar o celular parado NÃO dá passo.
 *
 * - Vertical exata: o aparelho separa a aceleração do movimento (`acceleration`) da gravidade; o passo é o
 *   "quique" do corpo na direção da gravidade, com o celular em qualquer inclinação.
 * - Girou/inclinou o celular (mais de 45°/s): nada conta, e por mais 0,4 s depois. Inclinar move o celular
 *   num arco e isso parecia um passo.
 * - Passo = descida e depois subida fortes (quique do corpo, ≈ 3x o tremor da mão), 300 ms a 1 s depois do
 *   anterior.
 * - Ritmo de caminhada: só começa a andar no 3º passo seguido com esse ritmo (um movimento isolado nunca
 *   anda); andando, cada passo conta, até parar por mais de 1 s.
 */
export function ouvirPassos(aoPassar: () => void) {
  let gx = 0
  let gy = 9.8
  let gz = 0
  let vert = 0
  let desceu = false
  let ultimo = 0
  let seguidos = 0
  let giroAte = 0
  const SOBE = 1.15
  const DESCE = -0.75
  const ouvir = (e: DeviceMotionEvent) => {
    const ag = e.accelerationIncludingGravity
    if (!ag || ag.x == null || ag.y == null || ag.z == null) return
    const agora = performance.now()
    const r = e.rotationRate
    if (r && Math.hypot(r.alpha ?? 0, r.beta ?? 0, r.gamma ?? 0) > 45) giroAte = agora + 400
    const l = e.acceleration
    let ax: number
    let ay: number
    let az: number
    if (l && l.x != null && l.y != null && l.z != null) {
      gx = ag.x - l.x
      gy = ag.y - l.y
      gz = ag.z - l.z
      ax = l.x
      ay = l.y
      az = l.z
    } else {
      gx += (ag.x - gx) * 0.03
      gy += (ag.y - gy) * 0.03
      gz += (ag.z - gz) * 0.03
      ax = ag.x - gx
      ay = ag.y - gy
      az = ag.z - gz
    }
    const gm = Math.hypot(gx, gy, gz) || 1
    const v = (ax * gx + ay * gy + az * gz) / gm
    vert = vert * 0.6 + v * 0.4
    if (agora < giroAte) {
      // Mexendo o celular: descarta o que estava em curso.
      desceu = false
      return
    }
    // Parou de andar: o ritmo recomeça do zero.
    if (agora - ultimo > 1000) seguidos = 0
    if (vert < DESCE) desceu = true
    if (desceu && vert > SOBE && agora - ultimo > 300) {
      desceu = false
      seguidos = agora - ultimo <= 1000 ? seguidos + 1 : 1
      ultimo = agora
      if (seguidos >= 3) aoPassar()
    }
  }
  window.addEventListener('devicemotion', ouvir)
  return () => window.removeEventListener('devicemotion', ouvir)
}
