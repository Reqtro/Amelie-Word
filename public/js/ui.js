// =============================================================
//  Interface: telas, menus, inventário criativo, HUD e diálogos
// =============================================================
import { BLOCKS, CATEGORIES, itemsInCategory, allItems } from './blocks.js';
import { blockIcon, tileDataURL } from './textures.js';
import * as PWA from './pwa.js';
import { InvScreen, fillSlot } from './invui.js';
import { ITEMS } from './items.js';

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const SPLASHES = [
  'Oi, Amelie!', 'Agora no celular!', 'Com porquinhos!', 'Cuidado com a TNT!', 'Choveu no mundo!',
  'Portas que abrem!', 'Pedra-vermelha!', '100% blocos!', 'Feito no navegador!', 'Instale no celular!', 'Construa sem limites!',
  'Funciona offline!', 'Cubos para todos!', 'Criatividade infinita!', 'Pixels felizes!', 'Nuvens quadradas!',
  'Salve seus mundos!', 'Pedra, madeira e imaginação!', 'Feito com JavaScript!', 'Olá, construtora!',
  'Também no iPhone!', 'Voe com dois toques!', 'Mais de 170 itens!', 'Bom dia, mundo!',
  'Agora com sobrevivência!', 'Areia + carvão = vidro!', 'Durma antes da noite!', 'Cuidado com os zumbis!',
];
const TIPS = [
  'Dica: na sobrevivência, quebre um tronco com a mão, faça tábuas e depois uma bancada de trabalho.',
  'Dica: coloque areia em cima e carvão embaixo na fornalha para fazer vidro.',
  'Dica: durma numa cama para pular a noite e marcar onde vai renascer.',
  'Dica: o 📖 no inventário mostra tudo o que dá para fabricar com o que você tem.',
  'Dica: toque duas vezes no pulo (ou na barra de espaço) para voar.',
  'Dica: no PC, o botão do meio do mouse copia o bloco mirado para a mão.',
  'Dica: agache (Shift) para não cair das bordas enquanto constrói.',
  'Dica: tochas e pedra luminosa iluminam cavernas e construções à noite.',
  'Dica: troncos ficam deitados se você clicar na lateral de um bloco.',
  'Dica: use o mundo Plano para grandes construções.',
  'Dica: F2 tira uma captura de tela e F3 mostra as coordenadas.',
];

export class UI {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('screens');
    this.toasts = document.getElementById('toasts');
    this.current = null;
    this.dialogOpen = 0;
    this.invTab = 'build';
    this.invSearch = '';
    this.itemNameTimer = null;
  }

  setup() {
    const r = document.documentElement.style;
    r.setProperty('--dirt', `url(${tileDataURL('dirt', 4, 0.32)})`);
    r.setProperty('--stone', `url(${tileDataURL('stone', 2, 1.15)})`);
    this.updateScale();
    window.addEventListener('resize', () => this.updateScale());
    this.buildHotbar();
    this.buildStats();
    PWA.onInstallChange(() => { if (this.current === 'title') this.title(); });
  }

  updateScale() {
    const w = window.innerWidth, hh = window.innerHeight;
    const g = this.app.settings.get('guiScale');
    let slot = g ? g * 20 : Math.round(Math.max(36, Math.min(56, Math.min(w / 11.5, hh / 8))));
    if (w < 9 * slot + 60) slot = Math.floor((w - 60) / 9);
    document.documentElement.style.setProperty('--slot', slot + 'px');
    document.documentElement.style.setProperty('--slot0', slot + 'px');
  }

  clear() {
    this.root.querySelectorAll('.screen:not(.dialog-wrap)').forEach((e) => e.remove());
    this.current = null;
    this.hideTooltip();
  }
  mount(el, name) {
    this.clear();
    this.current = name;
    this.root.append(el);
    return el;
  }
  btn(label, onClick, cls = '', attrs = {}) {
    return h('button', {
      class: 'mc-btn ' + cls, ...attrs,
      onclick: (e) => { this.app.sound.click(); onClick && onClick(e); },
    }, label);
  }

  // ======================= TELA INICIAL =======================
  async title() {
    const worlds = await this.app.storage.listWorlds().catch(() => []);
    const last = worlds[0];
    const splash = SPLASHES[Math.floor(Math.random() * SPLASHES.length)];
    const col = h('div', { class: 'menu-col' });
    if (last) {
      col.append(this.btn(h('span', {}, '▶ Continuar ', h('span', { class: 'continue-name' }, `(${last.name})`)), () => this.app.loadWorld(last.id), 'primary'));
    }
    col.append(
      this.btn('Novo jogo', () => this.createWorld()),
      this.btn('Mundos salvos', () => this.worlds()),
      h('div', { class: 'btn-row' },
        this.btn('Opções', () => this.options('title')),
        this.btn('Como jogar', () => this.howTo('title'))),
    );
    if (PWA.installAvailable()) {
      col.append(this.btn(h('span', {}, h('span', { class: 'ico' }, '⬇'), ' Instalar no aparelho'), () => this.installFlow(), 'install'));
    }
    const el = h('div', { class: 'screen title-screen' },
      h('div', { class: 'logo-wrap' },
        h('div', { class: 'logo' }, h('span', {}, 'AMELIE\'S'), h('br'), h('span', {}, 'WORLD')),
        h('div', { class: 'logo-sub' }, 'O MUNDO DA AMELIE • SOBREVIVÊNCIA E CRIATIVO'),
        h('div', { class: 'splash' }, splash)),
      col,
      h('div', { class: 'title-footer' },
        h('span', {}, 'Amelie\'s World 3.0'),
        h('span', {}, 'Jogo de fã independente • não afiliado à Mojang/Microsoft')),
    );
    this.mount(el, 'title');
  }

  // Pergunta inicial: continuar / novo / carregar
  async askOnStart() {
    const worlds = await this.app.storage.listWorlds().catch(() => []);
    if (!worlds.length) return;
    const last = worlds[0];
    const when = new Date(last.lastPlayed || last.createdAt || Date.now()).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    const choice = await this.dialog({
      title: 'Bem-vindo de volta!',
      text: `Você tem progresso salvo no mundo “${last.name}” (jogado em ${when}). O que deseja fazer?`,
      buttons: [
        { label: '▶ Continuar de onde parei', value: 'continue', cls: 'primary' },
        { label: 'Iniciar um novo jogo', value: 'new' },
        { label: 'Escolher outro mundo salvo', value: 'list' },
        { label: 'Ficar no menu', value: 'menu' },
      ],
    });
    if (choice === 'continue') this.app.loadWorld(last.id);
    else if (choice === 'new') this.createWorld();
    else if (choice === 'list') this.worlds();
  }

  // ======================= MUNDOS =======================
  async worlds() {
    const worlds = await this.app.storage.listWorlds().catch(() => []);
    let selected = worlds[0] ? worlds[0].id : null;
    const list = h('div', { class: 'world-list' });
    const icon = blockIcon(1, 48);
    const flatIcon = blockIcon(5, 48);
    const items = [];
    const refreshSel = () => {
      items.forEach(([id, el]) => el.classList.toggle('sel', id === selected));
      [play, rename, exp, del].forEach((b) => { b.disabled = !selected; });
    };
    if (!worlds.length) list.append(h('div', { class: 'empty-list' }, 'Nenhum mundo salvo ainda. Crie um novo mundo!'));
    for (const w of worlds) {
      const d = new Date(w.lastPlayed || w.createdAt || Date.now());
      const el = h('div', {
        class: 'world-item',
        onclick: () => { selected = w.id; refreshSel(); },
        ondblclick: () => this.app.loadWorld(w.id),
      },
      h('img', { src: w.type === 'flat' ? flatIcon : icon, alt: '' }),
      h('div', {},
        h('div', { class: 'wname' }, w.name),
        h('div', { class: 'wmeta' }, `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`),
        h('div', { class: 'wmeta' }, `${w.mode === 'survival' ? 'Sobrevivência' : 'Criativo'} • ${w.type === 'flat' ? 'Plano' : 'Normal'} • semente ${w.seed}`)));
      items.push([w.id, el]);
      list.append(el);
    }
    const play = this.btn('Jogar mundo selecionado', () => selected && this.app.loadWorld(selected), 'primary');
    const rename = this.btn('Renomear', async () => {
      const w = worlds.find((x) => x.id === selected); if (!w) return;
      const name = await this.prompt('Renomear mundo', 'Nome do mundo', w.name);
      if (name) { w.name = name.slice(0, 40); await this.app.storage.putWorld(w); this.worlds(); }
    });
    const exp = this.btn('Exportar', async () => {
      const w = worlds.find((x) => x.id === selected); if (!w) return;
      const blob = await this.app.storage.exportWorld(w.id);
      const a = h('a', { href: URL.createObjectURL(blob), download: `${w.name.replace(/[^\w\- ]+/g, '_')}.amelies-world.json` });
      document.body.append(a); a.click(); a.remove();
      this.toast('Mundo exportado');
    });
    const del = this.btn('Excluir', async () => {
      const w = worlds.find((x) => x.id === selected); if (!w) return;
      const ok = await this.dialog({ title: 'Excluir mundo?', text: `“${w.name}” será apagado para sempre!`, buttons: [{ label: 'Excluir', value: true, cls: 'danger' }, { label: 'Cancelar', value: false }] });
      if (ok) { await this.app.storage.deleteWorld(w.id); this.toast('Mundo excluído'); this.worlds(); }
    }, 'danger');
    const imp = this.btn('Importar', () => {
      const input = h('input', { type: 'file', accept: '.json,application/json' });
      input.onchange = async () => {
        const f = input.files[0]; if (!f) return;
        try { await this.app.storage.importWorld(await f.text()); this.toast('Mundo importado!'); this.worlds(); }
        catch (e) { this.dialog({ title: 'Não foi possível importar', text: (e && /Amelie/.test(e.message)) ? e.message : 'O arquivo está danificado ou não é um mundo do Amelie\'s World.', buttons: [{ label: 'Entendi', value: 1 }] }); }
      };
      input.click();
    });
    const el = h('div', { class: 'screen dirt' },
      h('h1', {}, 'Selecionar mundo'),
      list,
      h('div', { class: 'menu-col', style: { maxWidth: '560px' } },
        play,
        h('div', { class: 'btn-row', style: { maxWidth: '560px' } }, rename, exp, del),
        h('div', { class: 'btn-row', style: { maxWidth: '560px' } }, this.btn('Criar novo mundo', () => this.createWorld()), imp, this.btn('Voltar', () => this.title()))));
    this.mount(el, 'worlds');
    refreshSel();
  }

  createWorld() {
    let type = 'normal';
    let mode = 'survival';
    const bSurv = this.btn('Sobrevivência', () => setMode('survival'));
    const bCrea = this.btn('Criativo', () => setMode('creative'));
    const mdesc = h('p', { class: 'hint', style: { fontSize: '15px', color: '#bbb' } });
    const setMode = (m) => {
      mode = m;
      bSurv.classList.toggle('on', m === 'survival');
      bCrea.classList.toggle('on', m === 'creative');
      mdesc.textContent = m === 'survival'
        ? 'Comece sem nada: colete blocos, fabrique ferramentas, cuide da vida e da fome e cuidado com os monstros à noite.'
        : 'Pegue qualquer item no menu criativo, voe e construa sem limites. Fornalha, baú, cama, comida e armadura também funcionam.';
    };
    setMode('survival');
    const name = h('input', { class: 'mc-input', value: 'Novo mundo', maxlength: 40 });
    const seed = h('input', { class: 'mc-input', placeholder: 'Deixe em branco para aleatória', maxlength: 32 });
    const bNormal = this.btn('Normal', () => setType('normal'));
    const bFlat = this.btn('Plano', () => setType('flat'));
    const desc = h('p', { class: 'hint', style: { fontSize: '15px', color: '#bbb' } });
    const setType = (t) => {
      type = t;
      bNormal.classList.toggle('on', t === 'normal');
      bFlat.classList.toggle('on', t === 'flat');
      desc.textContent = t === 'normal'
        ? 'Montanhas, rios, florestas, desertos, oceanos e cavernas.'
        : 'Um mundo totalmente plano de grama — ótimo para grandes construções.';
    };
    setType('normal');
    const el = h('div', { class: 'screen dirt' },
      h('h1', {}, 'Criar novo mundo'),
      h('div', { class: 'field' }, h('label', {}, 'Nome do mundo'), name),
      h('div', { class: 'field' }, h('label', {}, 'Semente do gerador (opcional)'), seed),
      h('div', { class: 'field' }, h('label', {}, 'Tipo de mundo'), h('div', { class: 'seg' }, bNormal, bFlat)),
      desc,
      h('div', { class: 'field' }, h('label', {}, 'Modo de jogo'), h('div', { class: 'seg' }, bSurv, bCrea)),
      mdesc,
      h('div', { class: 'btn-row' },
        this.btn('Criar mundo', () => this.app.startNewWorld({ name: name.value.trim() || 'Novo mundo', seed: seed.value.trim(), type, mode }), 'primary'),
        this.btn('Cancelar', () => this.title())),
    );
    this.mount(el, 'create');
  }

  // ======================= OPÇÕES =======================
  options(back) {
    const s = this.app.settings;
    const grid = h('div', { class: 'opt-grid' });
    const section = (t) => grid.append(h('div', { class: 'opt-section' }, t));
    const slider = (label, key, min, max, step, fmt) => {
      const input = h('input', { type: 'range', min, max, step, value: s.get(key) });
      const handle = h('div', { class: 'handle' });
      const lab = h('div', { class: 'slabel' });
      const upd = () => {
        const v = Number(input.value);
        lab.textContent = `${label}: ${fmt ? fmt(v) : v}`;
        handle.style.left = `calc(${((v - min) / (max - min)) * 100}% - ${((v - min) / (max - min)) * 16}px)`;
      };
      input.addEventListener('input', () => { s.set(key, Number(input.value)); upd(); });
      input.addEventListener('change', () => this.app.sound.click());
      upd();
      grid.append(h('div', { class: 'slider' }, handle, lab, input));
    };
    const toggle = (label, key, onTxt = 'Sim', offTxt = 'Não') => {
      const b = this.btn('', () => { s.set(key, !s.get(key)); upd(); });
      const upd = () => { b.textContent = `${label}: ${s.get(key) ? onTxt : offTxt}`; };
      upd(); grid.append(b);
    };
    const cycle = (label, key, opts) => {
      const b = this.btn('', () => {
        const i = opts.findIndex((o) => o[0] === s.get(key));
        s.set(key, opts[(i + 1) % opts.length][0]); upd();
      });
      const upd = () => { const o = opts.find((x) => x[0] === s.get(key)) || opts[0]; b.textContent = `${label}: ${o[1]}`; };
      upd(); grid.append(b);
    };
    const pct = (v) => Math.round(v * 100) + '%';

    section('Vídeo');
    cycle('Qualidade gráfica', 'quality', [['low', 'Rápida (PC/celular fraco)'], ['medium', 'Equilibrada'], ['high', 'Bonita']]);
    toggle('Ajuste automático de desempenho', 'autoPerf', 'Ligado', 'Desligado');
    slider('Distância de visão', 'renderDistance', 2, 12, 1, (v) => `${v} (${v * 16} blocos)`);
    slider('Campo de visão', 'fov', 50, 110, 1, (v) => (v === 70 ? 'Normal' : v >= 110 ? 'Muito alto' : v));
    slider('Brilho', 'brightness', 0, 1, 0.05, (v) => (v === 0 ? 'Sombrio' : v === 1 ? 'Claro' : Math.round(v * 100) + '%'));
    cycle('Resolução', 'resolution', [[0.5, 'Mínima'], [0.75, 'Baixa'], [1, 'Média'], [1.5, 'Alta'], [2, 'Máxima'], [3, 'Ultra']]);
    toggle('Folhas', 'fancyLeaves', 'Detalhadas', 'Rápidas');
    toggle('Nuvens', 'clouds', 'Ligadas', 'Desligadas');
    toggle('Balanço da visão', 'viewBobbing');
    toggle('Mostrar quadros por segundo', 'showFps');
    cycle('Tamanho da interface', 'guiScale', [[0, 'Automático'], [1.8, 'Pequeno'], [2.2, 'Normal'], [2.7, 'Grande']]);

    section('Controles');
    cycle('Tipo de controle', 'controls', [['keyboard', 'Teclado e mouse'], ['touch', 'Toque (celular)']]);
    cycle('Modo de mira (toque)', 'aimMode', [['touch', 'Tocar no bloco'], ['crosshair', 'Mira central + botões']]);
    toggle('Pulo automático', 'autoJump');
    slider('Sensibilidade do mouse', 'sensitivity', 0.2, 2.5, 0.05, pct);
    slider('Sensibilidade do toque', 'touchSensitivity', 0.2, 2.5, 0.05, pct);
    toggle('Inverter eixo Y', 'invertY');

    section('Áudio');
    slider('Volume dos sons', 'volume', 0, 1, 0.05, (v) => (v === 0 ? 'Desligado' : pct(v)));
    slider('Música', 'music', 0, 1, 0.05, (v) => (v === 0 ? 'Desligada' : pct(v)));

    section('Jogo');
    cycle('Dificuldade', 'difficulty', [['peaceful', 'Pacífico (sem monstros)'], ['easy', 'Fácil'], ['normal', 'Normal'], ['hard', 'Difícil']]);
    toggle('Manter os itens ao morrer', 'keepInventory');
    toggle('Ciclo de dia e noite', 'dayCycle', 'Ligado', 'Parado');
    cycle('Clima', 'weather', [['auto', 'Automático'], ['clear', 'Sempre limpo'], ['rain', 'Chuva'], ['thunder', 'Tempestade']]);
    toggle('Criaturas', 'mobs', 'Ligadas', 'Desligadas');
    toggle('Explosão da TNT', 'tntExplodes', 'Ligada', 'Desligada');
    toggle('Salvamento automático', 'autosave', 'Ligado', 'Desligado');
    if (back === 'pause') {
      grid.append(h('div', { class: 'btn-row', style: { maxWidth: 'none' } },
        this.btn('☀ Amanhecer', () => this.app.game.setTime(0)),
        this.btn('Meio-dia', () => this.app.game.setTime(6000)),
        this.btn('☾ Noite', () => this.app.game.setTime(14500))));
    }
    grid.append(this.btn('Restaurar padrões', async () => {
      const ok = await this.dialog({ title: 'Restaurar opções?', text: 'Todas as opções voltarão ao padrão.', buttons: [{ label: 'Restaurar', value: true }, { label: 'Cancelar', value: false }] });
      if (ok) { s.reset(); this.options(back); }
    }));

    const el = h('div', { class: back === 'pause' ? 'screen dim' : 'screen dirt' },
      h('h1', {}, 'Opções'),
      h('div', { class: 'options-scroll' }, grid),
      this.btn('Concluído', () => (back === 'pause' ? this.pause() : this.title()), 'primary'));
    this.mount(el, 'options');
  }

  // ======================= AJUDA =======================
  howTo(back) {
    const rows = (list) => h('table', {}, ...list.map(([k, v]) => h('tr', {}, h('td', { html: k }), h('td', {}, v))));
    const el = h('div', { class: back === 'pause' ? 'screen dim' : 'screen dirt' },
      h('h1', {}, 'Como jogar'),
      h('div', { class: 'help' },
        h('div', { class: 'dark-panel' }, h('h2', {}, '🖥 Computador'), rows([
          ['<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>', 'Andar'],
          ['Mouse', 'Olhar ao redor'],
          ['Botão esquerdo', 'Quebrar bloco (segure) • atacar criaturas'],
          ['Botão direito', 'Colocar bloco • comer • vestir armadura • abrir bancada, fornalha, baú e porta • dormir na cama'],
          ['<kbd>Shift</kbd> + botão direito', 'Colocar bloco encostado numa porta/alavanca'],
          ['Botão do meio', 'Pegar o bloco mirado'],
          ['Roda / <kbd>1</kbd>–<kbd>9</kbd>', 'Trocar item da barra'],
          ['<kbd>Espaço</kbd>', 'Pular • 2x rápido: voar / parar de voar'],
          ['<kbd>Espaço</kbd> / <kbd>Shift</kbd>', 'Subir / descer voando'],
          ['<kbd>Shift</kbd>', 'Agachar (não cai das bordas)'],
          ['<kbd>Ctrl</kbd> ou <kbd>W</kbd> 2x', 'Correr'],
          ['<kbd>E</kbd>', 'Inventário / mochila (criativo: todos os itens)'],
          ['<kbd>Q</kbd>', 'Soltar o item da mão (<kbd>Ctrl</kbd>+<kbd>Q</kbd>: a pilha toda)'],
          ['Na mochila', 'Clique: pegar/colocar • Botão direito: metade/1 • <kbd>Shift</kbd>+clique: mover rápido'],
          ['<kbd>Esc</kbd>', 'Pausar / menu'],
          ['<kbd>F1</kbd> <kbd>F2</kbd> <kbd>F3</kbd>', 'Esconder HUD • Captura de tela • Informações'],
          ['<kbd>F5</kbd>', 'Trocar câmera (1ª / 3ª pessoa)'],
        ])),
        h('div', { class: 'dark-panel' }, h('h2', {}, '📱 Celular e tablet'), rows([
          ['Joystick (esquerda)', 'Andar • toque 2x e segure para correr'],
          ['Arrastar na tela', 'Olhar ao redor'],
          ['Tocar num bloco', 'Colocar bloco ali • abrir porta • usar alavanca'],
          ['Tocar e segurar', 'Quebrar bloco • atacar criatura'],
          ['Tocar segurando comida', 'Comer (segure a comida na mão)'],
          ['Seta para cima', 'Pular • toque 2x para voar'],
          ['Avião', 'Ligar/desligar voo'],
          ['▲ / ▼', 'Subir / descer voando'],
          ['Seta para baixo', 'Agachar (liga/desliga)'],
          ['Mochila (topo)', 'Inventário • receitas (📖)'],
          ['Mão soltando (topo)', 'Soltar o item da mão'],
          ['Pausa (topo)', 'Pausar / salvar'],
          ['Olho (topo)', 'Trocar câmera (1ª / 3ª pessoa)'],
          ['Picareta / Cubo', 'Quebrar / colocar (modo mira central)'],
          ['Barra de itens', 'Toque num espaço para selecioná-lo'],
        ])),
        h('div', { class: 'dark-panel' }, h('h2', {}, '❤ Sobrevivência'), h('p', { style: { textAlign: 'left' } },
          'Você começa sem nada. Segure para quebrar um tronco de árvore com a mão; na mochila (E) transforme troncos em tábuas, tábuas em gravetos e faça uma bancada de trabalho (4 tábuas). Na bancada (3×3) faça picaretas, machados, pás, espadas, fornalha, baú, tochas (carvão + graveto) e armaduras. Pedra exige picareta; ferro exige picareta de pedra; diamante, de ferro. Na fornalha coloque o que vai derreter em cima (areia → vidro, minério de ferro → barra, carne crua → assada) e combustível embaixo (carvão, madeira…). Coma quando a fome baixar (segure o botão direito com a comida). À noite e em cavernas escuras aparecem zumbis, esqueletos, aranhas e arbustos explosivos — ilumine com tochas e durma numa cama (feita com lã + tábuas) para pular a noite. O 📖 mostra todas as receitas.')),
        h('div', { class: 'dark-panel' }, h('h2', {}, '🧱 Construção e pedra-vermelha'), h('p', { style: { textAlign: 'left' } },
          'Meio-blocos ficam em cima ou embaixo conforme a altura em que você clica; dois iguais viram um bloco inteiro. Escadas sobem para o lado que a Amelie está olhando. Portas ocupam dois blocos de altura. Ligue o pó de pedra-vermelha a uma alavanca, botão, placa de pressão ou tocha de pedra-vermelha para acender lâmpadas, abrir portas (inclusive a de ferro) e acender TNT (ou toque na TNT segurando uma tocha). As criaturas nascem na grama — ou use os ovos da aba Criaturas.')),
        h('div', { class: 'dark-panel' }, h('h2', {}, '💾 Salvamento'), h('p', { style: { textAlign: 'left' } },
          'Os mundos ficam salvos neste aparelho/navegador. Ao sair, o jogo pergunta se você quer salvar. Com o salvamento automático ligado, o progresso também é salvo a cada 2 minutos e quando o app vai para segundo plano. Use “Exportar” na lista de mundos para fazer backup ou levar o mundo para outro aparelho.'))),
      this.btn('Concluído', () => (back === 'pause' ? this.pause() : this.title()), 'primary'));
    this.mount(el, 'howto');
  }

  // ======================= INSTALAR =======================
  async installFlow() {
    const r = await PWA.install();
    if (r === 'accepted') { this.toast('Instalando o Amelie\'s World…'); return; }
    if (r === 'dismissed') return;
    const info = PWA.manualInstructions();
    await this.dialog({
      title: info.title,
      html: '<ol>' + info.steps.map((s) => `<li>${s}</li>`).join('') + '</ol>',
      buttons: [{ label: 'Entendi', value: 1, cls: 'primary' }],
    });
  }

  // ======================= PAUSA =======================
  pause() {
    const g = this.app.game;
    const col = h('div', { class: 'menu-col' },
      this.btn('Voltar ao jogo', () => this.app.resume(), 'primary'),
      this.btn('💾 Salvar jogo', async () => { await this.app.saveGame(true); }),
      h('div', { class: 'btn-row' },
        this.btn('Opções…', () => this.options('pause')),
        this.btn('Como jogar', () => this.howTo('pause'))),
      this.btn(g.mode === 'survival' ? '⇄ Mudar para o modo Criativo' : '⇄ Mudar para o modo Sobrevivência', async () => {
        const to = g.mode === 'survival' ? 'creative' : 'survival';
        const ok = await this.dialog({
          title: to === 'creative' ? 'Ir para o Criativo?' : 'Ir para a Sobrevivência?',
          text: to === 'creative' ? 'Você poderá voar, quebrar blocos na hora e pegar qualquer item. Seu inventário continua o mesmo.' : 'Você vai precisar coletar e fabricar tudo, cuidar da vida e da fome. Seu inventário continua o mesmo.',
          buttons: [{ label: 'Mudar', value: true, cls: 'primary' }, { label: 'Cancelar', value: false }],
        });
        if (ok) { g.setMode(to); this.pause(); }
      }),
    );
    if (document.fullscreenEnabled && !PWA.platform.ios) {
      col.append(this.btn(document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia', () => this.app.toggleFullscreen()));
    }
    if (PWA.installAvailable()) col.append(this.btn('⬇ Instalar no aparelho', () => this.installFlow(), 'install'));
    col.append(this.btn('Sair para o menu', () => this.app.exitToTitle()));
    const el = h('div', { class: 'screen dim' },
      h('h1', {}, 'Jogo pausado'),
      h('p', { class: 'hint', style: { fontSize: '15px', color: '#bbb' } }, g.meta ? `Mundo: ${g.meta.name} • ${g.mode === 'survival' ? 'Sobrevivência' : 'Criativo'}` : ''),
      col);
    this.mount(el, 'pause');
  }

  // ======================= CARREGANDO =======================
  loading(title) {
    const bar = h('div');
    const tip = h('div', { class: 'tip' }, TIPS[Math.floor(Math.random() * TIPS.length)]);
    const label = h('div', { class: 'mc-text' }, title);
    const el = h('div', { class: 'screen dirt' }, h('div', { class: 'loading-box' }, label, h('div', { class: 'progress' }, bar), tip));
    this.mount(el, 'loading');
    return { set: (p, text) => { bar.style.width = Math.round(p * 100) + '%'; if (text) label.textContent = text; } };
  }

  // ======================= INVENTÁRIO E RECIPIENTES =======================
  inventory(kind = null, data = null) {
    const game = this.app.game;
    kind = kind || (game.mode === 'creative' ? 'creative' : 'inventory');
    this.invScreen = new InvScreen(this, kind, data);
    this.invKeyHandler = (code) => this.invScreen && this.invScreen.key(code);
    return this.invScreen;
  }
  closeInvScreen() {
    if (this.invScreen) { this.invScreen.close(); this.invScreen = null; }
  }

  // ======================= MORTE =======================
  death(msg) {
    const el = h('div', { class: 'screen death' },
      h('h1', {}, 'Você morreu!'),
      h('p', { class: 'death-msg' }, msg),
      h('div', { class: 'menu-col' },
        this.btn('Renascer', () => this.app.respawn(), 'primary'),
        this.btn('Sair para o menu', () => this.app.exitToTitle())));
    this.mount(el, 'death');
  }

  // ======================= VIDA, FOME, AR E ARMADURA =======================
  buildStats() {
    const box = document.getElementById('stats');
    box.innerHTML = '';
    const row = (cls, n) => { const r = h('div', { class: 'srow ' + cls }); const cells = []; for (let i = 0; i < n; i++) { const c = h('i'); r.append(c); cells.push(c); } box.append(r); return { r, cells }; };
    this.statArmor = row('armor', 10);
    this.statHealth = row('hearts', 10);
    this.statFood = row('food', 10);
    this.statAir = row('air', 10);
    this._statKey = '';
  }
  updateStats(game) {
    const sv = game.mode === 'survival';
    const box = document.getElementById('stats');
    box.classList.toggle('hidden', !sv);
    if (!sv) return;
    const s = game.stats;
    const armor = game.inv.armorPoints(ITEMS);
    const air = Math.ceil(s.air / 1.5);
    const showAir = game.player.eyeInWater === 11 || s.air < 15;
    const key = [Math.ceil(s.health * 2) / 2, s.food, armor, showAir ? air : -1, s.hurtFlash > 0 ? 1 : 0, s.food <= 6 ? Math.floor(performance.now() / 300) % 2 : 0].join('|');
    if (key === this._statKey) return;
    this._statKey = key;
    const set = (cells, val, max = 20) => cells.forEach((c, i) => { const v = val - i * 2; c.className = v >= 2 ? 'full' : v >= 1 ? 'half' : 'empty'; });
    set(this.statHealth.cells, s.health);
    set(this.statFood.cells, s.food);
    set(this.statArmor.cells, armor);
    this.statArmor.r.classList.toggle('hidden', armor <= 0);
    this.statHealth.r.classList.toggle('hurt', s.hurtFlash > 0);
    this.statHealth.r.classList.toggle('low', s.health <= 4);
    this.statFood.r.classList.toggle('shake', s.food <= 6 && key.endsWith('1'));
    this.statAir.r.classList.toggle('hidden', !showAir);
    this.statAir.cells.forEach((c, i) => { c.className = i < air ? 'full' : 'empty'; });
  }

  makeDraggable(el, id, done) {
    let start = null, ghost = null, over = null;
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId, t: performance.now() };
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* sem captura */ }
    });
    el.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.id) return;
      const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      if (!ghost && dist > 10) {
        // rolagem vertical no toque: só arrasta se o movimento for mais horizontal ou para baixo
        ghost = h('div', { class: 'drag-ghost' }, h('img', { src: blockIcon(id, 48), alt: '' }));
        document.body.append(ghost);
        this.hideTooltip();
      }
      if (ghost) {
        ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
        const t = document.elementFromPoint(e.clientX, e.clientY);
        const slotEl = t && t.closest ? t.closest('[data-slot]') : null;
        if (over && over !== slotEl) over.classList.remove('drag-over');
        over = slotEl; if (over) over.classList.add('drag-over');
      }
    });
    const end = (e) => {
      if (!start) return;
      if (ghost) {
        ghost.remove(); ghost = null;
        if (over) { over.classList.remove('drag-over'); done(Number(over.dataset.slot)); over = null; }
      } else if (e.type === 'pointerup') done(null);
      start = null;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  showTooltip(text, e) {
    this.hideTooltip();
    this.tooltip = h('div', { class: 'tooltip' }, text);
    document.body.append(this.tooltip);
    this.moveTooltip(e);
  }
  moveTooltip(e) {
    if (!this.tooltip) return;
    this.tooltip.style.left = (e.clientX + 14) + 'px';
    this.tooltip.style.top = (e.clientY - 28) + 'px';
  }
  hideTooltip() { if (this.tooltip) { this.tooltip.remove(); this.tooltip = null; } }

  // ======================= HUD =======================
  buildHotbar() {
    const bar = document.getElementById('hotbar');
    bar.innerHTML = '';
    this.hotSlots = [];
    for (let i = 0; i < 9; i++) {
      const el = h('div', { class: 'hslot' });
      el.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.app.game.select(i); });
      bar.append(el);
      this.hotSlots.push(el);
    }
  }
  updateHotbar(inv, selected) {
    for (let i = 0; i < 9; i++) {
      const el = this.hotSlots[i];
      el.classList.toggle('sel', i === selected);
      fillSlot(el, inv.slots[i]);
    }
  }
  showItemName(name) {
    const el = document.getElementById('item-name');
    el.textContent = name || '';
    el.classList.add('show');
    clearTimeout(this.itemNameTimer);
    this.itemNameTimer = setTimeout(() => el.classList.remove('show'), 1500);
  }

  // ======================= DIÁLOGOS =======================
  dialog({ title, text, html, buttons }) {
    return new Promise((resolve) => {
      const close = (v) => { wrap.remove(); this.dialogOpen--; resolve(v); };
      const wrap = h('div', { class: 'screen dialog-wrap' },
        h('div', { class: 'dialog' },
          h('h1', {}, title),
          text ? h('p', {}, text) : null,
          html ? h('div', { html }) : null,
          h('div', { class: 'menu-col' }, ...buttons.map((b) => this.btn(b.label, () => close(b.value), b.cls || '')))));
      this.dialogOpen++;
      this.root.append(wrap);
    });
  }
  prompt(title, label, value = '') {
    return new Promise((resolve) => {
      const input = h('input', { class: 'mc-input', value, maxlength: 40 });
      const close = (v) => { wrap.remove(); this.dialogOpen--; resolve(v); };
      const wrap = h('div', { class: 'screen dialog-wrap' },
        h('div', { class: 'dialog' }, h('h1', {}, title), h('div', { class: 'field' }, h('label', {}, label), input),
          h('div', { class: 'btn-row' }, this.btn('Confirmar', () => close(input.value.trim()), 'primary'), this.btn('Cancelar', () => close(null)))));
      this.dialogOpen++;
      this.root.append(wrap);
      setTimeout(() => input.focus(), 50);
    });
  }
  toast(text, ms = 2400, action = null) {
    const el = h('div', { class: 'toast' }, h('span', {}, text));
    if (action) { el.classList.add('has-action'); el.append(this.btn(action.label, () => { el.remove(); action.fn(); }, 'primary')); }
    this.toasts.append(el);
    if (ms) setTimeout(() => el.remove(), ms);
    while (this.toasts.children.length > 4) this.toasts.firstChild.remove();
    return el;
  }
}
