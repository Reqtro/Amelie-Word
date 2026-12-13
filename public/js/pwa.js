// =============================================================
//  PWA: service worker (offline + atualização) e botão de instalar
// =============================================================
let deferredPrompt = null;
const listeners = new Set();
let updateCallback = null;
let acceptedUpdate = false;

const ua = navigator.userAgent || '';
export const platform = {
  ios: /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
  android: /android/i.test(ua),
  safari: /^((?!chrome|android|crios|fxios|edgios).)*safari/i.test(ua),
  firefox: /firefox|fxios/i.test(ua),
  mac: /macintosh/i.test(ua),
  samsung: /samsungbrowser/i.test(ua),
};

export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true;
}

function notify() { for (const fn of listeners) fn(); }
export function onInstallChange(fn) { listeners.add(fn); }

// O botão aparece sempre que o jogo não estiver instalado
export function installAvailable() { return !isStandalone(); }
export function hasNativePrompt() { return !!deferredPrompt; }

export async function install() {
  if (deferredPrompt) {
    const p = deferredPrompt;
    deferredPrompt = null;
    p.prompt();
    const choice = await p.userChoice.catch(() => ({ outcome: 'dismissed' }));
    notify();
    return choice.outcome === 'accepted' ? 'accepted' : 'dismissed';
  }
  return 'manual'; // mostrar instruções
}

// Instruções quando o navegador não oferece o pedido automático
export function manualInstructions() {
  if (platform.ios) {
    return {
      title: 'Instalar no iPhone / iPad',
      steps: [
        'Abra este jogo no <b>Safari</b> (ou no Chrome do iPhone).',
        'Toque no botão <b>Compartilhar</b> <span class="share-ico">⬆</span> na barra do navegador.',
        'Role e toque em <b>“Adicionar à Tela de Início”</b>.',
        'Confirme em <b>Adicionar</b>. O ícone do Amelie\'s World aparecerá na tela inicial e abrirá em tela cheia.',
      ],
    };
  }
  if (platform.android) {
    return {
      title: 'Instalar no Android',
      steps: [
        'Abra este jogo no <b>Chrome</b>.',
        'Toque no menu <b>⋮</b> (canto superior direito).',
        'Toque em <b>“Instalar app”</b> ou <b>“Adicionar à tela inicial”</b>.',
        'Confirme. O Amelie\'s World abrirá como um aplicativo, em tela cheia.',
      ],
    };
  }
  if (platform.safari && platform.mac) {
    return {
      title: 'Instalar no Mac (Safari)',
      steps: ['No menu <b>Arquivo</b>, escolha <b>“Adicionar ao Dock…”</b>.', 'Confirme em <b>Adicionar</b>.'],
    };
  }
  if (platform.firefox) {
    return {
      title: 'Instalar no computador',
      steps: ['O Firefox para computador não instala PWAs.', 'Abra o jogo no <b>Chrome</b> ou no <b>Edge</b> e clique no ícone de instalar <b>⊕</b> na barra de endereço.'],
    };
  }
  return {
    title: 'Instalar no computador',
    steps: [
      'No <b>Chrome</b> ou <b>Edge</b>, clique no ícone de instalar <b>⊕</b> no lado direito da barra de endereço.',
      'Ou abra o menu <b>⋮</b> → <b>“Transmitir, salvar e compartilhar”</b> → <b>“Instalar página como app”</b>.',
      'O Amelie\'s World ganhará um atalho e abrirá na própria janela.',
    ],
  };
}

export function onUpdateReady(fn) { updateCallback = fn; }

export function initPWA() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notify();
  });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', async () => {
      try {
        const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
        const watch = (worker) => {
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              updateCallback && updateCallback(() => { acceptedUpdate = true; worker.postMessage({ type: 'SKIP_WAITING' }); });
            }
          });
        };
        if (reg.waiting && navigator.serviceWorker.controller) {
          updateCallback && updateCallback(() => { acceptedUpdate = true; reg.waiting.postMessage({ type: 'SKIP_WAITING' }); });
        }
        reg.addEventListener('updatefound', () => reg.installing && watch(reg.installing));
        // verificar atualizações de vez em quando
        setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
      } catch (err) {
        console.warn('Service worker não registrado:', err);
      }
    });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading || !acceptedUpdate) return;
      reloading = true;
      window.location.reload();
    });
  }
}
