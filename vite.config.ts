import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { cpSync, existsSync, renameSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import { defineConfig, loadEnv } from 'vite'

// Porta própria: a 5173 é usada por outro projeto nesta máquina (projeto-pallets), que pega o `localhost`.
const porta = 5180

/** IPv4 do PC na rede (Wi-Fi/cabo), ignorando adaptadores virtuais como o do WSL. */
function ipDaRede() {
  for (const [nome, enderecos] of Object.entries(networkInterfaces())) {
    if (/vEthernet|WSL|Bluetooth|VirtualBox|VMware/i.test(nome)) continue
    const ip = enderecos?.find((e) => e.family === 'IPv4' && !e.internal)
    if (ip) return ip.address
  }
}

// https://vite.dev/config/
/** Caminho do link privado do Bellver na VPS (`npm run build:bellver`). */
const BASE_BELLVER = '/ayoshi/bellver/'

export default defineConfig(({ mode }) => {
  // Só a página do Bellver, em dist-bellver/, para subir sozinha (sem o site da Vitrine 3D).
  if (mode === 'bellver')
    return {
      base: BASE_BELLVER,
      plugins: [
        react(),
        tailwindcss(),
        {
          name: 'so-bellver',
          closeBundle() {
            const saida = resolve('dist-bellver')
            renameSync(resolve(saida, 'bellver.html'), resolve(saida, 'index.html'))
            // Das pastas públicas, só o que a página usa: fotos do Bellver, revestimentos e luz/paisagem do 3D.
            // Sem a pasta aqui (as fotos ficam fora do git): o deploy mantém a que já está na VPS.
            for (const pasta of ['ayoshii', 'texturas', 'ambiente'])
              if (existsSync(resolve('public', pasta))) cpSync(resolve('public', pasta), resolve(saida, pasta), { recursive: true })
              else console.warn(`public/${pasta} não existe aqui: fica fora do dist-bellver (use a da VPS)`)
          },
        },
      ],
      publicDir: false,
      build: { outDir: 'dist-bellver', emptyOutDir: true, rollupOptions: { input: resolve('bellver.html') } },
    }


  // `npm run dev:https`: certificado autoassinado, porque a RA (WebXR) no celular só funciona em HTTPS.
  const https = mode === 'https'
  // O QR code usa VITE_URL_PUBLICA, se definida; senão, o IP atual do PC na rede.
  const ip = ipDaRede()
  const urlPublica =
    loadEnv(mode, process.cwd()).VITE_URL_PUBLICA ?? (ip && `${https ? 'https' : 'http'}://${ip}:${porta}/`)

  return {
    plugins: [react(), tailwindcss(), ...(https ? [basicSsl()] : [])],
    define: { 'import.meta.env.VITE_URL_PUBLICA': JSON.stringify(urlPublica ?? '') },
    // Escuta na rede para o celular abrir o site pelo QR code.
    server: { host: true, port: porta, strictPort: true, allowedHosts: true },
  }
})
