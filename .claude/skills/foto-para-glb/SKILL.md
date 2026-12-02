---
name: foto-para-glb
description: Transforma a foto de um objeto (móvel, eletro, louça, decoração) num modelo 3D .glb realista e seguro, de graça e sem instalar nada, e opcionalmente o coloca na planta do Bellver. Usar quando o usuário mandar uma foto (ou o caminho de uma) pedindo o objeto em 3D, um .glb, "deixar realista", ou "colocar isso no apartamento"; também quando mandar um .glb baixado da hy3d.dev ou de outro lugar para conferir se é seguro e usar.
---

# Foto → .glb realista e seguro

Ferramentas, todas no projeto (Node que já existe; nada para instalar):
- `scripts/foto-para-glb.mjs` — envia a foto ao Hunyuan3D-2.1 (página pública da Tencent no Hugging Face), gera, simplifica para ~40 mil triângulos, baixa e **verifica a segurança** (estrutura do .glb, sem links externos, imagens embutidas válidas, sem assinaturas de executável/script, Windows Defender). Se reprovar, apaga o arquivo.
- `scripts/glb-comum.mjs` — ler/escrever .glb, ajustar tamanho, normais.
- `scripts/cooktop-glb.mjs` e `scripts/poltrona-glb.mjs` — exemplos de preparo (tamanho real, separar partes, pintar).
- `tools/vista/glb.html?src=...` + `tools/vista/tirar.mjs` — imagens de 4 ângulos para conferir (precisa do `npx vite --port 5180`).

## Roteiro

1. **Foto.** Confirme o caminho. Boa foto: um objeto só, inteiro, fundo liso, boa luz. Avise antes de enviar se a foto parecer pessoal (pessoas, documentos): ela vai para o Hugging Face.
2. **Gerar.** `node scripts/foto-para-glb.mjs "<foto>"` → grava `<foto>.glb` ao lado da foto (ou passe o destino como 2º argumento). Leva ~1 min.
   - Sem conta PRO, sai **só a forma** (sem cor), como na hy3d.dev; a cor vem no passo 4.
   - "exceeded your ZeroGPU runs limit": acabou a cota grátis sem conta. Peça ao usuário um token **grátis** do Hugging Face (huggingface.co → Settings → Access Tokens → tipo *Read*) e que ele mesmo o salve em `~/.cache/huggingface/token` (o script lê de lá; também aceita `HF_TOKEN`). Nunca grave o token no projeto nem no git, nem o repita na conversa.
3. **.glb pronto de outro lugar** (hy3d.dev etc.): não gere; só verifique — a mesma checagem do script (estrutura, links, assinaturas, Defender). Mostre o resultado.
4. **Conferir.** Renderize os 4 ângulos (`glb.html?src=`; o arquivo precisa estar dentro do projeto: copie para `tools/vista/tmp-*.glb` e apague depois; no Git Bash use `MSYS_NO_PATHCONV=1`). Mostre ao usuário. Se a forma estiver ruim, sugira outra foto (outro ângulo, fundo liso) em vez de remendar.
5. **Colocar na planta (se pedido).**
   - Script de preparo `scripts/<peca>-glb.mjs` como o do cooktop: `ajustarTamanho` com a largura real, frente para +z, separar partes por altura/posição/espessura e gravar uma malha por parte com cor PBR (o .glb fica bonito sozinho).
   - Em `src/lib/bellverMoveis.ts`, acrescente em `MODELOS` (`url` via `?url` e `partes: { NomeDaParte: Revest }`, usando revestimentos existentes de `bellverCena.ts`), e use `doModelo('<peca>')` onde a peça entra, mantendo a versão modelada como reserva.
   - Confira na cena: `tools/vista/lazer.html?apto=a&x=..&z=..&y=..&yaw=..&pitch=..` (e `ra=1` para ver como na RA).
6. **VPS só quando o usuário pedir** (ver a memória de deploy): `npm run build:bellver`, backup, troca da pasta `public/ayoshi/bellver/`, `docker compose up -d --build`, conferir.

Diga sempre o peso do .glb (a VPS entrega devagar; o 3D do Bellver deve ficar leve) e não faça commit sem o usuário pedir.
