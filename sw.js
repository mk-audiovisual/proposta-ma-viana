// Proposta de Locação - M A VIANA — Service Worker v3.0
// Sistema desenvolvido por Claudinho Maceió
// Caminhos RELATIVOS: no GitHub Pages (project site) caminhos de raiz (/sw.js,
// /index.html) dao 404 e o cache.addAll() falha por completo se qualquer item
// falhar — o SW nunca instalava. Tudo aqui e relativo a pasta do aplicativo.
const CACHE_NAME = 'proposta-viana-v3.0';
const STATIC_CACHE = 'static-v3.0';
const DYNAMIC_CACHE = 'dynamic-v3.0';

// Arquivos para cache estatico (relativos). O jsPDF listado e o MESMO que o
// index.html carrega (cdnjs 2.5.1) — antes o SW cacheava o do unpkg, que o
// HTML nunca carrega.
const STATIC_FILES = [
    './',
    './index.html',
    './styles.css',
    './script.js',
    './manifest.json',
    './offline.html',
    './icons/logo.png',
    './icons/icon-192x192.png',
    './icons/icon-512x512.png',
    'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css',
    'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'
];

// Estrategia de cache: Cache First para arquivos estaticos
async function cacheFirst(request) {
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
        return cachedResponse;
    }

    try {
        const networkResponse = await fetch(request);
        if (networkResponse.ok) {
            const cache = await caches.open(DYNAMIC_CACHE);
            cache.put(request, networkResponse.clone());
        }
        return networkResponse;
    } catch (error) {
        // Retorna pagina offline se disponivel
        if (request.destination === 'document') {
            return caches.match('./offline.html');
        }
        throw error;
    }
}

// Estrategia de cache: Network First para dados dinamicos
async function networkFirst(request) {
    try {
        const networkResponse = await fetch(request);
        if (networkResponse.ok) {
            const cache = await caches.open(DYNAMIC_CACHE);
            cache.put(request, networkResponse.clone());
        }
        return networkResponse;
    } catch (error) {
        const cachedResponse = await caches.match(request);
        if (cachedResponse) {
            return cachedResponse;
        }
        throw error;
    }
}

// Instalacao do Service Worker — resiliente: um arquivo fora do ar (ex.: CDN)
// nao pode derrubar a instalacao inteira (cache.addAll rejeita tudo se um falhar)
self.addEventListener('install', event => {
    console.log('Service Worker instalando...');
    event.waitUntil(
        caches.open(STATIC_CACHE)
            .then(cache => {
                console.log('Cacheando arquivos estaticos...');
                return Promise.allSettled(STATIC_FILES.map(function(url) {
                    return cache.add(url).catch(function(err) {
                        console.warn('Nao foi possivel cachear (segue sem ele):', url, err);
                    });
                }));
            })
            .then(() => {
                console.log('Service Worker instalado com sucesso!');
                return self.skipWaiting();
            })
            .catch(error => {
                console.error('Erro ao instalar Service Worker:', error);
            })
    );
});

// Ativacao do Service Worker
self.addEventListener('activate', event => {
    console.log('Service Worker ativando...');
    event.waitUntil(
        caches.keys()
            .then(cacheNames => {
                return Promise.all(
                    cacheNames.map(cacheName => {
                        if (cacheName !== STATIC_CACHE && cacheName !== DYNAMIC_CACHE) {
                            console.log('Removendo cache antigo:', cacheName);
                            return caches.delete(cacheName);
                        }
                    })
                );
            })
            .then(() => {
                console.log('Service Worker ativado!');
                return self.clients.claim();
            })
    );
});

// Interceptacao de requisicoes
self.addEventListener('fetch', event => {
    const { request } = event;
    const url = new URL(request.url);

    // Estrategia para arquivos estaticos
    if (STATIC_FILES.includes(request.url) ||
        request.destination === 'style' ||
        request.destination === 'script' ||
        request.destination === 'image') {
        event.respondWith(cacheFirst(request));
        return;
    }

    // Estrategia para dados da API
    if (url.pathname.startsWith('/api/')) {
        event.respondWith(networkFirst(request));
        return;
    }

    // Estrategia para paginas HTML
    if (request.destination === 'document') {
        event.respondWith(
            fetch(request)
                .then(response => {
                    if (response.ok) {
                        const cache = caches.open(DYNAMIC_CACHE);
                        cache.then(c => c.put(request, response.clone()));
                    }
                    return response;
                })
                .catch(() => {
                    return caches.match('./index.html');
                })
        );
        return;
    }

    // Estrategia padrao: Network First
    event.respondWith(networkFirst(request));
});

// Sincronizacao em background
self.addEventListener('sync', event => {
    if (event.tag === 'background-sync') {
        event.waitUntil(doBackgroundSync());
    }
});

async function doBackgroundSync() {
    try {
        // Sincronizar dados salvos localmente
        const savedData = await getSavedData();
        if (savedData) {
            await syncDataToServer(savedData);
        }
    } catch (error) {
        console.error('Erro na sincronização:', error);
    }
}

// Recebimento de mensagens
self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }

    if (event.data && event.data.type === 'GET_VERSION') {
        event.ports[0].postMessage({ version: CACHE_NAME });
    }
});

// Limpeza periodica do cache
self.addEventListener('periodicsync', event => {
    if (event.tag === 'cleanup-cache') {
        event.waitUntil(cleanupCache());
    }
});

async function cleanupCache() {
    try {
        const cache = await caches.open(DYNAMIC_CACHE);
        const requests = await cache.keys();
        const oneWeekAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);

        for (const request of requests) {
            const response = await cache.match(request);
            const date = response.headers.get('date');

            if (date && new Date(date).getTime() < oneWeekAgo) {
                await cache.delete(request);
            }
        }
    } catch (error) {
        console.error('Erro na limpeza do cache:', error);
    }
}

// Funcoes auxiliares
async function getSavedData() {
    // Implementar logica para buscar dados salvos localmente
    return null;
}

async function syncDataToServer(data) {
    // Implementar logica para sincronizar dados com servidor
    console.log('Sincronizando dados:', data);
}

// Notificacoes push (se implementado no futuro)
self.addEventListener('push', event => {
    if (event.data) {
        const data = event.data.json();
        const options = {
            body: data.body,
            icon: './icons/icon-192x192.png',
            badge: './icons/icon-72x72.png',
            vibrate: [100, 50, 100],
            data: {
                dateOfArrival: Date.now(),
                primaryKey: 1
            },
            actions: [
                {
                    action: 'explore',
                    title: 'Ver Proposta',
                    icon: './icons/icon-72x72.png'
                },
                {
                    action: 'close',
                    title: 'Fechar',
                    icon: './icons/icon-72x72.png'
                }
            ]
        };

        event.waitUntil(
            self.registration.showNotification(data.title, options)
        );
    }
});

self.addEventListener('notificationclick', event => {
    event.notification.close();

    if (event.action === 'explore') {
        event.waitUntil(
            clients.openWindow('./')
        );
    }
});
