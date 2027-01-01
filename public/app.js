const view = document.getElementById('view');
let token = 0, hls = null;

// elemen dibuat lewat DOM (bukan innerHTML) supaya teks dari situs sumber aman
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.flat().filter(c => c != null && c !== false));
  return node;
}
const img = (src, alt = '', cls) => src ? el('img', { src, alt, className: cls, loading: 'lazy', referrerPolicy: 'no-referrer' }) : null;

// penghubung tampilan ini dengan API server Renanime
async function call(path) {
  const res = await fetch('/api/' + path);
  const json = await res.json().catch(() => null);
  if (!json || !json.status) throw new Error(json?.message || 'Server error (HTTP ' + res.status + ')');
  return json.data;
}
const cards = items => items.filter(x => x.slug && !['komik', 'movie'].includes(x.mediaType))
  .map(x => ({ slug: x.slug, title: x.title, cover: x.poster }));
const details = new Map();
const getDetail = slug => {
  if (!details.has(slug)) details.set(slug, call('detail?slug=' + encodeURIComponent(slug))
    .catch(e => { details.delete(slug); throw e; }));
  return details.get(slug);
};
const VIDEO = /\.(mp4|m3u8|webm)(\?|&|$)/i;

async function api(path) {
  const [route, query] = path.split('?');
  const params = new URLSearchParams(query);
  const page = params.get('page') || 1;
  const listOf = async q => ({ items: cards(await call('list?' + q)) });
  if (route === 'home' || route === 'catalog') return listOf('kind=toku&value=-&page=' + page);
  if (route === 'anime') return listOf('kind=trending&page=' + page);
  if (route === 'search') return listOf('kind=search&value=' + encodeURIComponent(params.get('q')));
  const [type, raw] = [route.slice(0, route.indexOf('/')), decodeURIComponent(route.slice(route.indexOf('/') + 1))];
  const [slug, no] = raw.split('@@episode-');
  const d = await getDetail(slug);
  if (type === 'detail') return { slug, title: d.series.title, cover: d.series.poster, description: d.series.synopsis,
    episodes: d.episodes.map(e => ({ slug: slug + '@@episode-' + e.episode, title: e.title || 'Episode ' + e.episode })) };
  let streams = d.episodes.find(e => e.episode === no)?.streams || [];
  const isDirect = x => VIDEO.test(x.url) || x.type === 'video' || x.type === 'hls';
  // tokusatsu: kalau ada embed, pakai embed saja
  if (slug.startsWith('toku-') && streams.some(x => !isDirect(x))) streams = streams.filter(x => !isDirect(x));
  return {
    embeds: streams.filter(x => !isDirect(x)).map(x => x.url),
    direct: streams.filter(isDirect).map(x => ({ name: x.name, hls: /m3u8/i.test(x.url) || x.type === 'hls',
      url: '/api/video?url=' + encodeURIComponent(x.url) + (x.ref ? '&ref=' + encodeURIComponent(x.ref) : '') })),
  };
}

const load = key => { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } };
const save = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch {} };
const saved = slug => load('favorites').some(x => x.slug === slug);
const toggle = item => save('favorites', saved(item.slug)
  ? load('favorites').filter(x => x.slug !== item.slug) : [item, ...load('favorites')]);
const addHistory = item => save('history', [item, ...load('history').filter(x => x.slug !== item.slug)].slice(0, 30));

const icon = name => {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), use = document.createElementNS(ns, 'use');
  svg.setAttribute('class', 'ic'); use.setAttribute('href', '#i-' + name); svg.append(use);
  return svg;
};

const favButton = (item, cls) => {
  const b = el('button', { type: 'button', 'aria-label': 'Simpan ke Library' });
  const paint = () => {
    b.className = cls + (saved(item.slug) ? ' fav-on' : '');
    b.replaceChildren(icon(saved(item.slug) ? 'heart-fill' : 'heart'));
  };
  b.addEventListener('click', () => { toggle(item); paint(); });
  paint();
  return b;
};

const detailHref = slug => '#/detail/' + encodeURIComponent(slug);
const card = item => el('a', { className: 'card', href: detailHref(item.slug), title: item.title },
  el('div', { className: 'poster' }, img(item.cover) || el('span', {}, 'no img')),
  el('div', { className: 'info' }, el('h3', {}, item.title),
    el('small', {}, item.slug.startsWith('toku-') ? 'Tokusatsu' : 'Anime', ' • Sub Indo'),
    item.lastEpisode && el('em', {}, item.lastEpisode)));
const list = items => el('div', { className: 'list' }, items.map(card));

const searchForm = (value = '') => {
  const input = el('input', { type: 'search', value, placeholder: 'cari judul... (misal kamen rider)', 'aria-label': 'Cari', enterKeyHint: 'search' });
  return el('form', { className: 'search', onsubmit: e => {
    e.preventDefault();
    if (input.value.trim()) location.hash = '#/search/' + encodeURIComponent(input.value.trim());
    input.blur();
  } }, input, el('button', { className: 'btn' }, 'cari →'));
};
// teks berjalan; isi digandakan supaya putarannya mulus
const marquee = (cls, words) => el('div', { className: 'marquee ' + cls, 'aria-hidden': 'true' },
  el('div', {}, [...words, ...words, ...words, ...words].map(w => el('span', {}, w))));
const chips = active => el('div', { className: 'chips' }, [['', 'tokusatsu'], ['anime', 'anime'], ['list', 'library'], ['history', 'riwayat']]
  .map(([h, label]) => el('a', { className: h === active ? 'on' : '', href: '#/' + h }, label)));

const state = (message, retry) => el('div', { className: 'state' }, el('p', {}, message),
  retry && el('button', { className: 'btn', onclick: retry }, 'Coba lagi'));
const loader = () => el('div', { className: 'state loader' }, el('div', { className: 'spin' }), el('p', {}, 'Memuat'));

const page = (active, title, items, empty) => el('div', { className: 'wrap' }, el('h2', { className: 'big' }, title),
  chips(active), items.length ? list(items) : el('div', { className: 'state' }, empty));

const episodeNo = (ep, i) => Number(/episode-(\d+)/.exec(ep.slug)?.[1] || i + 1);
const sortEpisodes = list => [...list].sort((a, b) => episodeNo(a, 1e6) - episodeNo(b, 1e6));
const watchHref = (series, episode) => '#/watch/' + encodeURIComponent(series) + '/' + encodeURIComponent(episode);
const firstEpisode = d => sortEpisodes(d.episodes)[0]?.slug || d.slug;

// scroll tanpa batas; isi dan posisi diingat supaya "kembali" tidak mulai dari atas
const feeds = {};
let observer = null, openFeed = null;
history.scrollRestoration = 'manual';

function infinite(kind) {
  const feed = feeds[kind] ||= { items: [], seen: new Set(), page: 0, empty: 0, done: false, busy: false, y: 0 };
  const grid = list(feed.items), status = el('div', { className: 'more', 'aria-live': 'polite' });
  const near = () => status.isConnected && status.getBoundingClientRect().top < innerHeight + 600;
  let waiting = false;
  async function more() {
    if (feed.done || waiting) return;
    waiting = true;
    status.replaceChildren(el('div', { className: 'spin' }));
    try {
      // satu permintaan per daftar, dipakai bersama kalau halaman digambar ulang
      feed.busy ||= api(kind + '?page=' + (feed.page + 1)).then(({ items }) => {
        const fresh = items.filter(x => !feed.seen.has(x.slug) && feed.seen.add(x.slug));
        feed.items.push(...fresh);
        feed.page++;
        // tiga halaman berturut-turut tanpa judul baru = sudah habis
        feed.empty = fresh.length ? 0 : feed.empty + 1;
        feed.done = feed.empty >= 3;
      }).finally(() => { feed.busy = false; });
      await feed.busy;
    } catch {
      status.replaceChildren(el('p', {}, 'Gagal memuat.'),
        el('button', { type: 'button', className: 'btn', onclick: () => { waiting = false; more(); } }, 'Coba lagi'));
      return; // tetap "waiting" supaya tidak mengulang terus sendiri
    }
    grid.append(...feed.items.slice(grid.childElementCount).map(card));
    status.replaceChildren(feed.done ? el('p', {}, 'Sudah habis') : '');
    waiting = false;
    if (near()) more();
  }
  const start = () => {
    openFeed = feed;
    observer = new IntersectionObserver(e => { if (e[0].isIntersecting) more(); }, { rootMargin: '600px' });
    observer.observe(status);
    scrollTo(0, feed.y);
  };
  if (feed.done) status.append(el('p', {}, 'Sudah habis'));
  return { grid, status, start };
}

function catalog() {
  const feed = infinite('home');
  const nodes = [el('div', { className: 'wrap' },
    el('section', { className: 'hero' },
      el('p', { className: 'live' }, 'tokusatsu sub indo'),
      el('h1', {}, el('span', {}, 'Nonton toku'), el('mark', {}, 'satu tempat'), el('mark', {}, 'langsung gas')),
      el('p', {}, 'Kamen Rider, Super Sentai, Ultraman, dan lainnya. Cari judulnya, klik, langsung tonton.'),
      searchForm()),
    marquee('ticker', ['KAMEN RIDER', 'SUPER SENTAI', 'ULTRAMAN', 'SUB INDO']),
    el('h2', { className: 'big' }, 'Toku pilihan buat nemenin gabut'), chips(''), feed.grid, feed.status)];
  nodes.start = feed.start;
  return nodes;
}

function animePage() {
  const feed = infinite('anime');
  const nodes = [el('div', { className: 'wrap' }, el('h2', { className: 'big' }, 'Anime sub indo'), searchForm(), el('br'), chips('anime'),
    feed.grid, feed.status)];
  nodes.start = feed.start;
  return nodes;
}

// konfirmasi dengan tampilan sendiri
function ask(title, text, yes) {
  return new Promise(resolve => {
    const box = el('dialog', { className: 'ask', onclose: () => { box.remove(); resolve(box.returnValue === 'ya'); } },
      el('h2', {}, title), el('p', {}, text),
      el('div', {},
        el('button', { type: 'button', className: 'wb-btn', autofocus: true, onclick: () => box.close() }, 'Batal'),
        el('button', { type: 'button', className: 'btn danger', onclick: () => box.close('ya') }, yes)));
    box.addEventListener('click', e => { if (e.target === box) box.close(); });
    document.body.append(box);
    box.showModal();
  });
}

function historyPage() {
  const items = load('history');
  const remove = slug => { save('history', load('history').filter(x => x.slug !== slug)); const y = scrollY; view.replaceChildren(...historyPage()); scrollTo(0, y); };
  return [el('div', { className: 'wrap' }, el('h2', { className: 'big' }, 'Riwayat nonton'), chips('history'),
    items.length ? el('div', {},
      el('button', { type: 'button', className: 'wb-btn clear', onclick: async () => {
        if (!await ask('Hapus semua riwayat?', 'Daftar tontonan di riwayat akan dikosongkan.', 'Hapus')) return;
        save('history', []); view.replaceChildren(...historyPage());
      } }, 'Hapus semua'),
      el('div', { className: 'list' }, items.map(item => el('div', { className: 'hist' }, card(item),
        el('button', { type: 'button', className: 'del', 'aria-label': 'Hapus ' + item.title + ' dari riwayat', onclick: () => remove(item.slug) }, '✕'))))) : el('div', { className: 'state' }, 'Belum ada riwayat'))];
}

const views = {
  anime: () => animePage(),
  home: () => catalog(),
  page: () => catalog(),

  async search([query = ''], alive) {
    const head = [el('h2', { className: 'big' }, 'Cari tontonan'), searchForm(query)];
    if (!query) return [el('div', { className: 'wrap' }, head)];
    const { items } = await api('search?q=' + encodeURIComponent(query));
    return [el('div', { className: 'wrap' }, head, items.length ? list(items) : el('div', { className: 'state' }, 'Tidak ditemukan. Coba judul lain.'))];
  },

  async play([slug], alive) {
    const d = await api('detail/' + encodeURIComponent(slug));
    if (alive()) location.replace(watchHref(d.slug, firstEpisode(d)));
    return [];
  },

  async detail([slug]) {
    const d = await api('detail/' + encodeURIComponent(slug));
    const item = { slug: d.slug, title: d.title, cover: d.cover };
    const episodes = sortEpisodes(d.episodes);
    const hero = el('div', { className: 'dt-hero' },
      el('a', { className: 'dt-ic', href: '#/', 'aria-label': 'Kembali' }, icon('arrow-l')), favButton(item, 'dt-ic'));
    if (d.cover) hero.style.setProperty('--cover', 'url(' + JSON.stringify(d.cover) + ')');

    const list = el('div', { className: 'ep-list' }, episodes.map((ep, i) => el('a', { className: 'ep-row', href: watchHref(d.slug, ep.slug) },
      el('span', { className: 'ep-th' }, img(d.cover), el('span', { className: 'ep-pl' }, icon('play'))),
      el('span', { className: 'ep-tx' }, el('strong', {}, 'Episode ' + episodeNo(ep, i)), el('small', {}, ep.title || ep.slug)))));
    const synopsis = el('p', { className: 'dt-syn' }, d.description || 'Belum ada sinopsis.');
    const pane = el('div', { className: 'dt-pane' });
    const tabs = [['Episode', episodes.length ? list : el('p', {}, 'Tidak ada daftar episode.')], ['Sinopsis', synopsis]];
    const buttons = tabs.map(([label, body], i) => el('button', { type: 'button', onclick: () => pick(i) }, label));
    function pick(i) {
      buttons.forEach((b, n) => b.classList.toggle('on', n === i));
      pane.replaceChildren(tabs[i][1]);
    }
    pick(0);
    return [el('div', { className: 'dt' }, hero,
      el('div', { className: 'dt-head' }, el('div', { className: 'dt-poster' }, img(d.cover, d.title)),
        el('div', { className: 'dt-id' }, el('h1', {}, d.title),
          el('div', { className: 'dt-facts' }, el('span', {}, episodes.length ? episodes.length + ' Episode' : d.slug.startsWith('toku-') ? 'Movie / Special' : 'Anime'), el('span', {}, 'Sub Indo')))),
      el('a', { className: 'btn dt-play', href: watchHref(d.slug, firstEpisode(d)) }, icon('play'), 'Tonton Sekarang'),
      el('div', { className: 'dt-tabs' }, buttons), pane)];
  },

  async watch([seriesSlug, slug], alive) {
    const [series, stream] = await Promise.all([
      api('detail/' + encodeURIComponent(seriesSlug)), api('stream/' + encodeURIComponent(slug))]);
    if (!alive()) return [];
    const episodes = sortEpisodes(series.episodes);
    const index = episodes.findIndex(e => e.slug === slug);
    addHistory({ slug: series.slug, title: series.title, cover: series.cover,
      lastEpisode: index >= 0 ? 'Episode ' + episodeNo(episodes[index], index) : null });

    const servers = [
      ...stream.embeds.map((url, i) => ({ label: 'Server ' + (i + 1), url })),
      ...stream.direct.map((x, i) => ({ label: x.name || 'Langsung ' + (i + 1), url: x.url, hls: x.hls, direct: true })),
    ];
    const screen = el('div', { className: 'tk-screen' });
    const sandbox = el('input', { type: 'checkbox' });
    // utamakan pemutar yang bisa tampil di dalam website
    const fromSource = s => !s.direct && /(^|\.)tokusatsuindo\.com$/.test(new URL(s.url, location.href).hostname);
    let current = servers.find(s => s.direct) || servers.find(s => !fromSource(s)) || servers[0];
    const note = el('p', { className: 'wb-note' });
    const chips = servers.map(s => el('button', { type: 'button', className: 'wb-btn', onclick: () => { current = s; show(); } }, s.label));

    function show() {
      hls?.destroy(); hls = null;
      chips.forEach((c, i) => c.classList.toggle('on', servers[i] === current));
      note.textContent = current && fromSource(current) ? 'Kalau layarnya kosong, pilih server lain.' : '';
      if (!current) return screen.replaceChildren(el('p', {}, 'Video tidak tersedia'));
      if (current.direct) {
        const video = el('video', { controls: true, autoplay: true, playsInline: true });
        if (current.hls && window.Hls?.isSupported()) {
          hls = new Hls(); hls.loadSource(current.url); hls.attachMedia(video);
        } else video.src = current.url;
        video.addEventListener('error', () => {
          const next = servers[servers.indexOf(current) + 1];
          if (next) { current = next; show(); }
        });
        return screen.replaceChildren(tkPlayer(video));
      }
      const frame = el('iframe', { allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture', allowFullscreen: true });
      if (sandbox.checked) frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-presentation');
      frame.src = current.url;
      screen.replaceChildren(frame);
      // pemutar luar digambar selebar 640px lalu dikecilkan, supaya tombolnya tidak bertumpuk di HP
      const fit = () => {
        // pemutar Drive tombolnya besar, jadi digambar lebih lebar lalu dikecilkan lebih banyak
        const width = /(^|\.)drive\.google\.com$/.test(new URL(current.url, location.href).hostname) ? 960 : 640;
        const scale = Math.min(1, screen.clientWidth / width);
        frame.style.width = frame.style.height = '';
        if (scale && scale < 1) Object.assign(frame.style, { width: width + 'px', height: width * 9 / 16 + 'px', transform: 'scale(' + scale + ')' });
      };
      new ResizeObserver(fit).observe(screen);
    }
    sandbox.addEventListener('change', show);
    show();

    const jump = (i, label) => episodes[i] && index >= 0
      ? el('a', { className: 'wb-btn', href: watchHref(series.slug, episodes[i].slug) }, label) : null;
    return [el('div', { className: 'watch wbk' },
      el('a', { className: 'wb-back', href: detailHref(series.slug), 'aria-label': 'Kembali' }, icon('arrow-l')),
      screen,
      el('div', { className: 'wrap' },
        note,
        el('div', { className: 'wb-head' }, el('div', {}, el('h1', {}, stream.title || series.title), el('small', {}, series.title))),
        episodes.length ? el('div', { className: 'wb-row' }, episodes.map((ep, i) => el('a', {
          className: 'wb-ep' + (ep.slug === slug ? ' on' : ''), href: watchHref(series.slug, ep.slug) }, episodeNo(ep, i)))) : null,
        el('div', { className: 'wb-act' }, jump(index - 1, 'Sebelumnya'), jump(index + 1, 'Berikutnya'), favButton(series, 'wb-btn')),
        stream.links?.length ? el('div', {}, el('h2', {}, 'Tautan dari postingan'), el('div', { className: 'wb-act' },
          stream.links.map(url => el('a', { className: 'wb-btn', href: url, target: '_blank', rel: 'noopener noreferrer' }, new URL(url).hostname)))) : null,
        el('h2', {}, 'Server'), el('div', { className: 'wb-act' }, chips),
        el('label', { className: 'wb-check' }, sandbox, ' Blokir popup iklan (bisa membuat video tidak jalan)')))];
  },

  async list() { return [page('list', 'Library kamu', load('favorites'), 'Belum ada tontonan tersimpan')]; },
  async history() { return historyPage(); },
};

async function render() {
  const mine = ++token, alive = () => mine === token;
  let parts;
  try { parts = location.hash.slice(2).split('/').map(decodeURIComponent); } catch { parts = ['']; }
  const [name, ...args] = parts;
  // simpan posisi daftar yang ditinggalkan
  if (openFeed) openFeed.y = scrollY;
  openFeed = null;
  observer?.disconnect();
  document.querySelector('.ask')?.close();
  hls?.destroy(); hls = null;
  document.body.className = name === 'watch' ? 'is-watch' : '';
  const active = !name || name === 'page' ? '' : name;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.tab === active));
  view.replaceChildren(loader());
  scrollTo(0, 0);
  try {
    const nodes = await (Object.hasOwn(views, name) ? views[name] : views.home)(args, alive);
    if (alive()) {
      view.replaceChildren(...nodes.filter(Boolean));
      nodes.start?.();
    }
  } catch (e) {
    if (alive()) view.replaceChildren(el('div', { className: 'wrap page' }, state(e.message, render)));
  }
}

addEventListener('hashchange', render);
const splash = document.getElementById('splash');
render().finally(() => setTimeout(() => splash.classList.add('done'), 500));
