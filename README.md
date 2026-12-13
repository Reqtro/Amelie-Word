# Amelie's World — jogo de construção com blocos (modo criativo)

Jogo no estilo dos clássicos de blocos, feito para o navegador como **PWA**: roda no **PC**, no **Android** e no **iPhone/iPad**, pode ser **instalado** como aplicativo e funciona **offline**. A personagem é a **Amelie**.

> Projeto independente, inspirado no gênero. Todas as texturas, sons, músicas e modelos são **gerados por código** (nenhum arquivo do jogo original é usado). Não é afiliado à Mojang/Microsoft.

![Amelie's World](public/icons/screenshot-wide.jpg)

---

## ✨ O que o jogo tem

- **Mundo infinito procedural** com semente: planícies, florestas, bétulas, taiga, tundra nevada, desertos, montanhas com neve, oceanos (inclusive congelados), praias, **rios** e **cavernas** com lava, minérios e rochas.
- **Mundo Plano** para grandes construções.
- **Modo criativo**: blocos infinitos, quebrar instantâneo, **voo** (toque duplo no pulo), agachar sem cair das bordas, correr, nadar, **subir degraus e meio-blocos andando**.
- **Mais de 170 itens** no inventário criativo, com abas (Construção, Coloridos, Natureza, Decoração e luz, **Pedra-vermelha**, **Criaturas**) e **pesquisa**.
- **Portas** (carvalho, abeto, bétula e ferro) de dois blocos que abrem e fecham; **escadas** de 8 materiais (viram para onde a Amelie olha e podem ficar de cabeça para baixo); **meio-blocos** de 10 materiais (em cima ou embaixo; dois iguais viram um bloco inteiro); **escada de mão** para subir paredes.
- **Pedra-vermelha (redstone)**: pó que leva o sinal por até 15 blocos, **alavanca**, **botão**, **placa de pressão** (liga quando alguém pisa), **tocha** e **bloco** de pedra-vermelha. Acende **lâmpadas**, abre **portas** (inclusive a de ferro) e acende a **TNT**, que **explode** (dá para desligar a explosão nas Opções).
- **Criaturas**: **porco, vaca, ovelha e galinha** passeiam, pulam degraus, evitam penhascos, olham para a Amelie e fogem quando tocadas. Nascem na grama e também com os **ovos** da aba Criaturas (as criadas com ovo ficam salvas no mundo).
- **Clima**: **chuva**, **neve** em lugares frios e **tempestade** com relâmpagos e trovões; céu cinza, som de chuva que abafa debaixo de um telhado. Automático ou escolhido nas Opções.
- **Amelie em 3ª pessoa** (F5 ou botão do olho), com cabelo comprido, blusa lilás e o nome sobre a cabeça.
- **Gráficos no estilo original**: texturas pixel-art 16×16, iluminação suave com sombra nos cantos, luz do céu e de tochas, água translúcida, ciclo de dia e noite com sol, lua e estrelas, nuvens 3D, névoa e partículas.
- **Sons sintetizados** (blocos, passos, portas, explosões, animais, chuva, trovão) e **música ambiente** calma.
- **Salvamento** no aparelho: vários mundos, renomear, excluir, **exportar/importar**.
  - Ao abrir, o jogo **pergunta** se você quer **continuar de onde parou**, iniciar um **novo jogo** ou escolher outro mundo.
  - Ao sair, **pergunta se quer salvar**. Há também **salvamento automático** (pode desligar).
- **Botão “Instalar no aparelho”** no menu e na pausa.
- Todos os textos em **português do Brasil**.

## 📱💻 Compatibilidade

| Aparelho | Situação |
|---|---|
| **iPhone / iPad de 2021 em diante** (iOS 15 ou mais novo, Safari ou Chrome) | Suportado. O motor 3D foi compilado para a sintaxe do Safari 15. |
| **Android** com Chrome atualizado (Android 8+) | Suportado; instala como app em tela cheia. |
| **PC** com Chrome, Edge ou Firefox atualizados | Suportado. |
| **PC antigo** (pouca memória, vídeo integrado) | Suportado: o jogo detecta o aparelho na 1ª vez e escolhe a qualidade **Rápida**, **Equilibrada** ou **Bonita**. Se ficar lento, o **ajuste automático de desempenho** reduz a qualidade sozinho. |

> Requisito mínimo: navegador com **WebGL 2** (praticamente todos desde 2021). Se aparecer a mensagem de que o WebGL 2 não é suportado, ative a **aceleração de hardware** do navegador (Chrome/Edge: Configurações → Sistema) ou atualize o navegador/driver de vídeo.

Testado neste projeto: Chrome no PC (inclusive sem placa de vídeo, rodando a 21–28 quadros/s na qualidade Rápida), iPhone e Android emulados (toques, joystick, portas, inventário) e modo offline. O código foi verificado para não usar nenhum recurso de JavaScript mais novo que o Safari 15.

## 🎮 Controles

| PC | Ação |
|---|---|
| W A S D | andar |
| Mouse | olhar |
| Botão esquerdo | quebrar (segure para quebrar vários) • tocar numa criatura |
| Botão direito | colocar • abrir porta • usar alavanca/botão • acender TNT segurando uma tocha |
| Shift + botão direito | colocar bloco encostado numa porta ou alavanca |
| Botão do meio | pegar o bloco mirado |
| Roda / 1–9 | trocar item da barra |
| Espaço | pular • **2× rápido: voar** / parar de voar |
| Espaço / Shift (voando) | subir / descer |
| Shift | agachar |
| Ctrl ou W 2× | correr |
| E | inventário criativo |
| Esc | pausar |
| F1 / F2 / F3 / F5 | esconder interface / captura de tela / informações / câmera |

| Celular e tablet | Ação |
|---|---|
| Joystick (esquerda) | andar (toque 2× e segure para correr) |
| Arrastar na tela | olhar |
| Tocar num bloco | colocar • abrir porta • usar alavanca |
| Tocar e segurar | quebrar • tocar numa criatura |
| Seta para cima | pular • 2× para voar |
| Avião | ligar/desligar voo |
| ▲ / ▼ | subir / descer voando |
| Seta para baixo | agachar (liga/desliga) |
| Grade (topo) | inventário |
| Olho (topo) | 1ª / 3ª pessoa |
| Pausa (topo) | menu / salvar |

---

## 📁 Estrutura

```
amelies-world/
├── public/                 ← TUDO que vai para o ar (site estático)
│   ├── index.html
│   ├── manifest.webmanifest
│   ├── sw.js               ← service worker (offline + atualização)
│   ├── css/style.css
│   ├── js/                 ← código do jogo (módulos ES)
│   │   ├── redstone.js     ← pedra-vermelha e TNT
│   │   ├── mobs.js         ← criaturas
│   │   ├── weather.js      ← chuva, neve e trovões
│   │   ├── perf.js         ← detecção de aparelho e desempenho
│   │   └── …               ← mundo, malhas, física, interface…
│   ├── lib/three.min.js    ← motor 3D (three.js, compatível com Safari 15)
│   ├── fonts/              ← fontes pixel (licença OFL)
│   └── icons/              ← ícones e capturas do PWA
├── tests/                  ← testes automatizados (node --test)
├── server.js               ← servidor local opcional (sem dependências)
├── render.yaml             ← configuração do Render (Blueprint)
├── package.json
└── README.md
```

## 💻 Rodar no seu computador (opcional)

Precisa do [Node.js](https://nodejs.org) 18 ou mais novo.

```bash
node server.js
# abra http://localhost:8080
npm test        # roda os testes automatizados
```

> Abrir o `index.html` direto com dois cliques **não** funciona (módulos e service worker exigem um servidor). Use o `server.js` ou publique no Render.

---

## 🚀 Publicar: GitHub + Render (passo a passo)

### Parte 1 — Colocar no GitHub

**Opção A — pelo site (sem instalar nada)**

1. Crie uma conta em <https://github.com> (se ainda não tiver).
2. Clique em **+** (canto superior direito) → **New repository**.
3. Nome: `amelies-world` • deixe **Public** • **não** marque “Add a README” → **Create repository**.
4. Na página do repositório vazio, clique no link **“uploading an existing file”**.
5. Descompacte o `amelies-world.zip` no computador, abra a pasta `amelies-world` e **arraste todo o conteúdo dela** (as pastas `public`, `tests` e os arquivos `README.md`, `render.yaml`, `server.js`, `package.json`, `LICENSE`, `.gitignore`) para a área de upload.
   - Importante: a pasta `public` precisa ficar **na raiz** do repositório (e não dentro de outra pasta `amelies-world`).
   - Se o `.gitignore` não aparecer (arquivos que começam com ponto ficam ocultos), tudo bem, ele é opcional.
6. Escreva uma mensagem como “Primeira versão” e clique em **Commit changes**.

**Opção B — pelo terminal (git)**

```bash
cd amelies-world
git init
git add .
git commit -m "Primeira versão do Amelie's World"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/amelies-world.git
git push -u origin main
```

### Parte 2 — Publicar no Render (gratuito)

1. Crie uma conta em <https://render.com> usando **“Sign in with GitHub”**.
2. No painel, clique em **New +** → **Static Site**.
3. Conecte sua conta do GitHub (se pedir) e escolha o repositório **amelies-world**.
4. Preencha:
   - **Name:** `amelies-world` (vira o endereço `https://amelies-world-xxxx.onrender.com`)
   - **Branch:** `main`
   - **Root Directory:** deixe em branco
   - **Build Command:** `echo ok` (o jogo não precisa de compilação)
   - **Publish Directory:** `public`
5. Clique em **Create Static Site** / **Deploy Static Site**. Em cerca de 1 minuto aparece **“Live”** e o endereço do jogo.
6. (Recomendado) Em **Settings → Headers**, adicione: caminho `/sw.js`, nome `Cache-Control`, valor `no-cache`. Isso faz as atualizações chegarem mais rápido.

> Alternativa: em **New + → Blueprint**, escolha o repositório — o Render lê o arquivo `render.yaml` e configura tudo sozinho (inclusive os cabeçalhos).

Pronto! Toda vez que você enviar mudanças para o GitHub, o Render publica a nova versão automaticamente.

### Parte 3 — Testar e instalar

- **PC (Chrome/Edge):** abra o endereço → botão **Instalar no aparelho** (ou o ícone ⊕ na barra de endereço).
- **Android (Chrome):** abra o endereço → **Instalar no aparelho** → **Instalar**. O ícone aparece na tela inicial e abre em tela cheia.
- **iPhone/iPad (Safari):** abra o endereço → **Instalar no aparelho** mostra as instruções: botão **Compartilhar** → **Adicionar à Tela de Início** → **Adicionar**.
- Depois de aberto uma vez, o jogo **funciona sem internet**.

### Publicar uma atualização

1. Altere os arquivos que quiser.
2. Em `public/sw.js`, aumente a versão: `const VERSION = 'amelies-world-v2.0.1';`
3. Envie para o GitHub (upload pelo site ou `git commit` + `git push`).
4. Quem já tem o jogo verá o aviso **“Nova versão disponível — Atualizar”** (o jogo salva antes de atualizar).

### Problemas comuns

| Problema | Solução |
|---|---|
| Página em branco / erro 404 no Render | Confira se o **Publish Directory** é `public` e se a pasta `public` está na **raiz** do repositório. |
| “Seu navegador não suporta WebGL 2” | Atualize o navegador (iOS 15+, Chrome/Edge/Firefox recentes). Em PC, ative a aceleração de hardware. |
| Botão instalar só mostra instruções | Normal no iPhone e no Firefox (não têm instalação automática). No Chrome, a instalação automática só aparece em **https** (o Render já usa https). |
| Atualização não aparece | Aumente `VERSION` no `sw.js` e recarregue a página duas vezes. |
| Jogo lento | Opções → Qualidade gráfica **Rápida** (ou deixe o ajuste automático ligado). |
| Não aparecem animais | Opções → Criaturas: Ligadas. Eles nascem na grama, ou use os ovos da aba Criaturas. |
| Mundos “sumiram” | Os mundos ficam no navegador/aparelho onde foram criados. Use **Exportar/Importar** na lista de mundos para levar a outro aparelho. Limpar os dados do site apaga os mundos. |

---

## 🛠 Tecnologia

- JavaScript puro em módulos ES + [three.js](https://threejs.org) (WebGL 2), sem etapa de build.
- Geração do terreno e das malhas num **Web Worker** (o jogo não trava ao carregar novas regiões do mapa).
- Malhas compactas (atributos de 16/8 bits), ocultação de faces, iluminação por inundação (céu + blocos) e AO por vértice.
- Salvamento em **IndexedDB** com compressão RLE (só as regiões alteradas são guardadas).
- Service worker com cache versionado (offline) e aviso de atualização.

## 📜 Licenças

- Código do Amelie's World: MIT (veja `LICENSE`).
- three.js: MIT (`public/lib/three-LICENSE.txt`).
- Fontes Pixelify Sans e Press Start 2P: SIL Open Font License 1.1 (`public/fonts/`).
