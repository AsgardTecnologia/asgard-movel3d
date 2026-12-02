/**
 * Carrega o <model-viewer> (uma vez só) já pronto para os modelos comprimidos com meshopt.
 *
 * O <model-viewer> traz o decodificador meshopt embutido, mas só o liga quando recebe um
 * `meshoptDecoderLocation` (e carrega esse script antes de usar o decodificador dele). Sem isso, os
 * .glb do catálogo, comprimidos com meshopt, não abrem. Um script vazio basta, e nada vem de CDN.
 * A configuração vai em `self.ModelViewerElement` antes de importar: o componente a lê ao ser definido,
 * antes de carregar o primeiro modelo da página.
 */
let carregando: Promise<typeof import('@google/model-viewer')> | null = null

export function carregarModelViewer() {
  if (!carregando) {
    const global = self as unknown as { ModelViewerElement?: Record<string, unknown> }
    global.ModelViewerElement = { ...global.ModelViewerElement, meshoptDecoderLocation: 'data:text/javascript,' }
    carregando = import('@google/model-viewer')
  }
  return carregando
}
