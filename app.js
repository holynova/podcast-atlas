import {normalize, searchEntries} from './search.js';
const search = document.querySelector('#search');
const grid = document.querySelector('.episode-grid');
const libraryMore = document.querySelector('#library-more');
const libraryStatus = document.querySelector('#library-status');
let show = 'all', libraryStart = Number(grid?.dataset.offset || 0), libraryLimit = 24, filterToken = 0;
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function libraryCard(entry) {
  const card = element('article', undefined, 'episode-card');
  const cover = element('a', undefined, 'card-cover'); cover.href = entry.url;
  if (entry.image) {
    const {variants, width, height} = entry.image;
    const image = document.createElement('img');
    const base = new URL(dialog.dataset.searchIndex, location.href).pathname.split('/static/')[0];
    image.src = base + variants[Math.min(1, variants.length-1)].url;
    image.srcset = variants.map(v => `${base}${v.url} ${v.width}w`).join(', ');
    image.sizes = '(max-width: 650px) calc(100vw - 40px), (max-width: 1000px) 44vw, 360px';
    image.width = width; image.height = height; image.alt = entry.title;
    image.loading = 'lazy'; image.decoding = 'async'; cover.append(image);
  } else {
    const placeholder = element('div', undefined, 'cover-pending');
    placeholder.append(element('span','先读文字讲解'),element('small','漫画幻灯片稍后补充')); cover.append(placeholder);
  }
  const copy = element('div', undefined, 'card-copy');
  const meta = element('div', undefined, 'card-meta');
  meta.append(element('span', entry.topic), document.createTextNode('，'), element('time', entry.date));
  const title = element('h3'); const link = element('a', entry.title); link.href = entry.url; title.append(link);
  const bottom = element('div', undefined, 'card-bottom');
  if (entry.slides) bottom.append(element('span', 'PPT', 'card-tag ppt'));
  copy.append(meta, title, bottom);
  card.dataset.show = entry.show; card.append(cover, copy); return card;
}
async function filter(reset = true) {
  if (!grid) return;
  const token = ++filterToken;
  if (reset) {libraryStart=0;libraryLimit=24;}
  libraryStatus.textContent='正在查找单集…';
  try {
    await loadIndex(); if(token!==filterToken)return;
    const hasQuery = Boolean(search?.value.trim());
    await Promise.all([loadLibraryMeta(), hasQuery ? loadMetaShards() : Promise.resolve()]);
    if(token!==filterToken)return;
    const list = searchEntries(entries,search?.value,show).filter(e=>e.ready);
    // Scheme A: Latest episodes first for browsing; rank only actual searches.
    if (!hasQuery) list.sort((a,b)=>(b.date||'').localeCompare(a.date||'')||a.order-b.order);
    const end = Math.min(libraryStart+libraryLimit,list.length);
    grid.replaceChildren(...list.slice(libraryStart,end).map(libraryCard));
    document.querySelector('#empty').hidden=list.length>0;
    libraryMore.hidden=end>=list.length;
    libraryStatus.textContent=list.length?`显示 ${libraryStart+1}—${end} 集，共 ${list.length} 集`:'没有匹配的单集';
    return true;
  } catch {libraryStatus.textContent='目录暂时没加载好，请重试或按下面的分页继续阅读。';return false;}
}
let libraryTimer;
search?.addEventListener('input',()=>{clearTimeout(libraryTimer);libraryTimer=setTimeout(()=>filter(),120);});
document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{
  show=button.dataset.filter;
  document.querySelectorAll('[data-filter]').forEach(item=>{item.classList.toggle('active',item===button);item.setAttribute('aria-pressed',String(item===button));});
  filter();
}));
libraryMore?.addEventListener('click',async event=>{
  event.preventDefault();libraryLimit+=24;
  if (!await filter(false) && show === 'all' && !search?.value.trim()) location.assign(libraryMore.href);
});

const dialog = document.querySelector('#command-search');
const query = dialog?.querySelector('#command-query');
const results = dialog?.querySelector('#command-results');
const status = dialog?.querySelector('#command-status');
const retry = dialog?.querySelector('.command-retry');
let entries = null, indexPromise = null, libraryUrl = null, libraryPromise = null, metaPromise = null, scope = 'all', active = -1, origin = null;
let matches = [], visibleLimit = 20, shards = [], bodyLoading = false;
const bodyLoaded = new Set(), bodyFailed = new Set();
let bodyTimer;
const pendingBodies = () => shards.filter(s => (scope === 'all' || s.show === scope) && !bodyLoaded.has(s.url));
function setActive(index) {
  const options = [...results.querySelectorAll('[role="option"]')];
  active = Math.max(-1, Math.min(index, options.length - 1));
  options.forEach((option,i) => option.setAttribute('aria-selected', String(i === active)));
  if (active >= 0) {
    query.setAttribute('aria-activedescendant', options[active].id);
    options[active].scrollIntoView({block:'nearest'});
  } else query.removeAttribute('aria-activedescendant');
}
function render() {
  if (!entries) return;
  const q = query.value.trim();
  results.replaceChildren();
  const more = dialog.querySelector('[data-search-more]');
  if (!q) {
    if (more) more.hidden = true;
    if (status) status.textContent = '';
    active = -1;
    return;
  }
  const selectedHref = active >= 0 ? results.querySelector('[aria-selected="true"]')?.href : null;
  matches = searchEntries(entries, q, scope);
  const list = matches.slice(0, visibleLimit);
  list.forEach((entry, i) => {
    const li = document.createElement('li'); li.setAttribute('role', 'presentation');
    const a = document.createElement('a'); a.href = entry.url; a.id = `command-option-${i}`;
    a.setAttribute('role', 'option'); a.setAttribute('aria-selected', 'false'); a.tabIndex = -1;
    const title = document.createElement('strong'); title.textContent = entry.title;
    const meta = document.createElement('span');
    meta.className = 'command-option-meta';
    meta.textContent = `${entry.show}，${entry.topic}`;
    if (entry.slides) {
      const ppt = document.createElement('small');
      ppt.className = 'command-ppt-badge';
      ppt.textContent = 'PPT';
      meta.append(ppt);
    }
    a.append(title, meta);
    li.append(a);
    results.append(li);
  });
  if (matches.length === 0) {
    const emptyLi = document.createElement('li');
    emptyLi.className = 'command-empty-state';
    emptyLi.textContent = '未找到相关故事';
    results.append(emptyLi);
  }
  if (more) more.hidden = matches.length <= list.length;
  if (status) {
    status.textContent = matches.length ? `找到 ${matches.length} 集` : '未找到相关故事';
  }
  if (retry) retry.hidden = !bodyFailed.size;
  setActive(selectedHref ? [...results.querySelectorAll('[role="option"]')].findIndex(option => option.href === selectedHref) : -1);
}
function inflateLiteEntries(data) {
  if (Array.isArray(data.entries)) {
    return { items: data.entries, shardList: data.shards || [], libUrl: null };
  }
  if (!Array.isArray(data.e)) throw new Error('Search unavailable');
  const base = data.b || '';
  const items = data.e.map((x, order) => ({
    id: x[0],
    title: x[1],
    original_title: x[2],
    show: x[3],
    topic: x[4],
    date: x[5],
    ready: Boolean(x[6]),
    slides: Boolean(x[7]),
    available: Boolean(x[8]),
    order,
    url: base + (x[9] || `/episodes/${x[0]}/`),
    text: '',
    summary: '',
    image: null
  }));
  return { items, shardList: data.s || [], libUrl: data.l || null };
}
function applyShardPayload(byId, payload) {
  for (const [id, val] of Object.entries(payload)) {
    const entry = byId.get(id);
    if (!entry) continue;
    if (Array.isArray(val)) {
      if (val[0]) entry.summary = val[0];
      if (val[1] && !entry._metaLoaded) {
        entry.text = val[1] + (entry.text ? ' ' + entry.text : '');
        entry._metaLoaded = true;
      }
    } else if (typeof val === 'string') {
      entry.text += (entry.text ? ' ' : '') + val;
    }
  }
}
async function loadLibraryMeta() {
  if (!libraryUrl) return;
  if (!libraryPromise) {
    libraryPromise = fetch(libraryUrl).then(r => {
      if (!r.ok) throw new Error('Library unavailable');
      return r.json();
    }).then(data => {
      const byId = new Map((entries || []).map(e => [e.id, e]));
      for (const [id, row] of Object.entries(data.i || {})) {
        const entry = byId.get(id);
        if (!entry) continue;
        if (row[0]) entry.summary = row[0];
        if (Array.isArray(row[1])) {
          const [width, height, vars] = row[1];
          entry.image = { width, height, variants: vars.map(([w, hash]) => ({ width: w, url: `/static/${hash}.webp` })) };
        }
      }
    }).catch(err => { libraryPromise = null; throw err; });
  }
  return libraryPromise;
}
async function loadMetaShards() {
  const todo = shards.filter(s => s.k === 'm' && !bodyLoaded.has(s.url));
  if (!todo.length) return;
  if (!metaPromise) {
    const byId = new Map((entries || []).map(e => [e.id, e]));
    metaPromise = Promise.all(todo.map(shard => fetch(shard.url).then(r => {
      if (!r.ok) throw new Error('Search unavailable');
      return r.json();
    }).then(payload => {
      applyShardPayload(byId, payload);
      bodyLoaded.add(shard.url);
    }))).catch(err => { metaPromise = null; throw err; });
  }
  return metaPromise;
}
async function loadIndex() {
  if (!indexPromise) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    indexPromise = fetch(dialog.dataset.searchIndex, {signal:controller.signal}).then(r => {
      if (!r.ok) throw new Error('Search unavailable');
      return r.json();
    }).then(data => {
      const inflated = inflateLiteEntries(data);
      entries = inflated.items;
      shards = inflated.shardList;
      libraryUrl = inflated.libUrl;
    }).catch(error => {indexPromise = null; throw error;}).finally(() => clearTimeout(timer));
  }
  if (dialog.open) {retry.hidden = true; status.textContent = '正在加载搜索目录…';}
  try {await indexPromise; if (dialog.open) render();}
  catch (error) {if (dialog.open) {status.textContent = '搜索目录暂时没加载好，请检查网络后重试。'; retry.hidden = false;} throw error;}
}
function openSearch() {
  if (!dialog || dialog.open) return;
  origin = document.activeElement;
  dialog.showModal(); query.setAttribute('aria-expanded','true'); query.focus();
  visibleLimit = 20;
  if (entries) {render(); scheduleBodies();} else loadIndex().then(scheduleBodies).catch(()=>{});
}
document.querySelectorAll('[data-open-search]').forEach(button => {
  button.addEventListener('click', openSearch);
  button.addEventListener('pointerenter', () => { if (!entries) loadIndex().catch(() => {}); }, { once: true });
  button.addEventListener('focus', () => { if (!entries) loadIndex().catch(() => {}); }, { once: true });
});
document.addEventListener('keydown',event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !event.altKey && !event.isComposing) {
    event.preventDefault(); openSearch();
  }
});
dialog?.querySelector('[data-close-search]').addEventListener('click',() => dialog.close());
dialog?.addEventListener('keydown',event => {
  if (event.key === 'Escape' && !event.isComposing) {event.preventDefault(); dialog.close();}
});
dialog?.addEventListener('close',() => {
  query.setAttribute('aria-expanded','false'); query.removeAttribute('aria-activedescendant');
  if (origin?.isConnected) origin.focus();
});
dialog?.addEventListener('click',event => {
  if (event.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
});
query?.addEventListener('input',event => {visibleLimit = 20; active = -1; render(); if(!event.isComposing) scheduleBodies();});
query?.addEventListener('compositionend',scheduleBodies);
query?.addEventListener('keydown',event => {
  if (event.isComposing) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault(); setActive(active + (event.key === 'ArrowDown' ? 1 : -1));
  } else if (event.key === 'Enter' && active >= 0) {
    event.preventDefault(); results.querySelectorAll('[role="option"]')[active]?.click();
  }
});
dialog?.querySelectorAll('[data-search-show]').forEach(button => button.addEventListener('click',() => {
  scope = button.dataset.searchShow; visibleLimit = 20; active = -1;
  dialog.querySelectorAll('[data-search-show]').forEach(item => item.setAttribute('aria-pressed',String(item === button)));
  render(); scheduleBodies(); query.focus();
}));
retry?.addEventListener('click',()=>{if(!entries) loadIndex().then(scheduleBodies).catch(()=>{});else {bodyFailed.clear();scheduleBodies();}});
dialog?.querySelector('[data-search-more]').addEventListener('click',() => {visibleLimit += 20; render(); query.focus();});

function scheduleBodies() {
  clearTimeout(bodyTimer);
  if (entries && query.value.trim() && dialog.open) bodyTimer=setTimeout(loadBodies,180);
}
async function loadBodies() {
  if (bodyLoading || !query.value.trim() || !dialog.open) return;
  const todo=pendingBodies().filter(s=>!bodyFailed.has(s.url));
  if(!todo.length)return;
  bodyLoading=true;render();
  const byId=new Map(entries.map(e=>[e.id,e]));
  async function worker() {
    while(todo.length && dialog.open && query.value.trim()) {
      const shard=todo.shift();if(scope!=='all' && shard.show!==scope)continue;
      const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),12000);
      try {
        const response=await fetch(shard.url,{signal:controller.signal});if(!response.ok)throw Error('Search unavailable');
        const bodies=await response.json();
        applyShardPayload(byId, bodies);
        bodyLoaded.add(shard.url);
      } catch {bodyFailed.add(shard.url);} finally {clearTimeout(timer);}
      if(dialog.open)render();
    }
  }
  await Promise.all([worker(),worker(),worker()]);bodyLoading=false;
  if(dialog.open){render();scheduleBodies();}
}

// -------------------------------------------------------------
// 1. Image Lightbox (图片点击放大、全屏查看)
// -------------------------------------------------------------
const lightbox = document.querySelector('#image-lightbox');
const lightboxImg = lightbox?.querySelector('#lightbox-img');
const lightboxCaption = lightbox?.querySelector('#lightbox-caption');
const lightboxClose = lightbox?.querySelector('[data-close-lightbox]');

function openLightbox(img) {
  if (!lightbox || !lightboxImg || !img) return;
  const src = img.currentSrc || img.src;
  if (!src) return;
  lightboxImg.src = src;
  lightboxImg.alt = img.alt || '';
  if (lightboxCaption) {
    const text = img.alt || '';
    lightboxCaption.textContent = text;
    lightboxCaption.hidden = !text;
  }
  lightbox.showModal();
}

function closeLightbox() {
  if (lightbox?.open) lightbox.close();
  lightboxImg?.classList.remove('zoomed');
}

lightboxImg?.addEventListener('click', () => {
  lightboxImg.classList.toggle('zoomed');
});

lightboxClose?.addEventListener('click', closeLightbox);
lightbox?.addEventListener('click', event => {
  if (event.target === lightbox || event.target.classList.contains('lightbox-shell') || event.target.classList.contains('lightbox-stage')) {
    closeLightbox();
  }
});
lightbox?.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !event.isComposing) {
    event.preventDefault();
    closeLightbox();
  }
});

// Click on zoomable images in article content, figures, and covers
document.addEventListener('click', event => {
  const img = event.target.closest('.chapter figure img, .chapter img, figure img');
  if (img && !img.closest('#slide-viewer') && !img.closest('#image-lightbox')) {
    event.preventDefault();
    openLightbox(img);
  }
});

// -------------------------------------------------------------
// 2. In-Page Image Slide Viewer
// -------------------------------------------------------------
const slideViewer = document.querySelector('#slide-viewer');
const slideTitle = slideViewer?.querySelector('#slide-title');
const slidePageNum = slideViewer?.querySelector('#slide-page-num');
const slidePageCount = slideViewer?.querySelector('#slide-page-count');
const slideFsBtn = slideViewer?.querySelector('#slide-fs-btn');
const slideZoomReset = slideViewer?.querySelector('#slide-zoom-reset');
const slideCloseBtn = slideViewer?.querySelector('[data-close-slides]');
const slideImg = slideViewer?.querySelector('#slide-img');
const slideLoading = slideViewer?.querySelector('#slide-loading');
const slidePrevBtn = slideViewer?.querySelector('#slide-prev');
const slideNextBtn = slideViewer?.querySelector('#slide-next');
const slideCanvasBox = slideViewer?.querySelector('#slide-canvas-box');
const slideTopBar = slideViewer?.querySelector('.slide-viewer-top');
const slideBottomBar = slideViewer?.querySelector('#slide-bottom');
const slideRotateHint = slideViewer?.querySelector('#slide-rotate-hint');
const slideLandscapeBtn = slideViewer?.querySelector('#slide-landscape-btn');
const slideHintDismiss = slideViewer?.querySelector('#slide-hint-dismiss');
const slideProgress = slideViewer?.querySelector('#slide-progress');
const slideProgressFill = slideViewer?.querySelector('#slide-progress-fill');
const slideMiniFill = slideViewer?.querySelector('#slide-mini-fill');
const slideEndCard = slideViewer?.querySelector('#slide-end-card');
const slideEndTitle = slideViewer?.querySelector('#slide-end-current-title');
const slideJumpNext = slideViewer?.querySelector('#slide-jump-next');
const slideJumpNextTitle = slideViewer?.querySelector('#slide-jump-next-title');
const slideJumpPrev = slideViewer?.querySelector('#slide-jump-prev');
const slideJumpPrevTitle = slideViewer?.querySelector('#slide-jump-prev-title');
const slideReplayBtn = slideViewer?.querySelector('#slide-replay-btn');

let currentSlidePages = null;
const slideImgCache = new Map();
let slideRenderToken = 0;
let currentSlidePage = 1;
let totalSlidePages = 0;
let catalogData = null;
let slideHintDismissed = false;
let hudHideTimer = null;
let isScrubbingProgress = false;
let slideZoom = 1;
let slidePanX = 0;
let slidePanY = 0;
let lastTouchGestureAt = 0;
let currentSlideMeta = {
  id: '',
  url: '',
  title: '',
  prevSlides: '',
  prevId: '',
  prevPrefix: '',
  prevCount: '',
  prevTitle: '',
  nextSlides: '',
  nextId: '',
  nextPrefix: '',
  nextCount: '',
  nextTitle: ''
};

function isMobileViewport() {
  return Math.min(window.innerWidth, window.innerHeight) <= 768 ||
    (window.matchMedia('(pointer: coarse)').matches && window.innerWidth <= 1024);
}

function isPortraitViewport() {
  return window.innerHeight > window.innerWidth;
}

function isNativeSlideFs() {
  return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
}

function isLandscapeRotated() {
  return Boolean(slideViewer?.classList.contains('is-landscape-rotated'));
}

function isSlideFs() {
  return Boolean(
    isNativeSlideFs() ||
    slideViewer?.classList.contains('is-fullscreen') ||
    isLandscapeRotated()
  );
}

function isImmersiveSlide() {
  return Boolean(slideViewer?.classList.contains('is-immersive'));
}

function getLocalAxisRatio(clientX, clientY, rect, rotated) {
  if (!rect || !rect.width || !rect.height) return 0.5;
  const raw = rotated
    ? (clientY - rect.top) / rect.height
    : (clientX - rect.left) / rect.width;
  return Math.max(0, Math.min(1, raw));
}

function clearHudTimer() {
  if (hudHideTimer) {
    clearTimeout(hudHideTimer);
    hudHideTimer = null;
  }
}

function setHudHidden(hidden) {
  slideViewer?.classList.toggle('is-hud-hidden', Boolean(hidden));
}

function scheduleHudHide() {
  clearHudTimer();
  if (!slideViewer?.open || !isImmersiveSlide() || isScrubbingProgress) return;
  if (slideEndCard && !slideEndCard.hidden) return;
  hudHideTimer = setTimeout(() => setHudHidden(true), 2600);
}

function revealHud(autoHide = true) {
  setHudHidden(false);
  if (autoHide) scheduleHudHide();
  else clearHudTimer();
}

function toggleHud() {
  if (!isImmersiveSlide()) return;
  if (slideViewer.classList.contains('is-hud-hidden')) {
    revealHud(true);
  } else {
    clearHudTimer();
    setHudHidden(true);
  }
}

function applySlideTransform() {
  if (!slideImg) return;
  slideZoom = Math.max(1, Math.min(3, slideZoom));
  if (slideZoom <= 1.02) {
    slideZoom = 1;
    slidePanX = 0;
    slidePanY = 0;
    slideImg.style.transform = '';
    if (slideZoomReset) slideZoomReset.hidden = true;
    return;
  }
  const rect = slideCanvasBox?.getBoundingClientRect();
  const rotated = isLandscapeRotated();
  const boxW = rect ? (rotated ? rect.height : rect.width) : window.innerWidth;
  const boxH = rect ? (rotated ? rect.width : rect.height) : window.innerHeight;
  const maxX = Math.max(0, (boxW * (slideZoom - 1)) / 2);
  const maxY = Math.max(0, (boxH * (slideZoom - 1)) / 2);
  slidePanX = Math.max(-maxX, Math.min(maxX, slidePanX));
  slidePanY = Math.max(-maxY, Math.min(maxY, slidePanY));
  slideImg.style.transform = `translate3d(${slidePanX.toFixed(1)}px,${slidePanY.toFixed(1)}px,0) scale(${slideZoom.toFixed(3)})`;
  if (slideZoomReset) {
    slideZoomReset.textContent = `${slideZoom.toFixed(1)}× 还原`;
    slideZoomReset.hidden = false;
  }
}

function resetSlideZoom() {
  slideZoom = 1;
  slidePanX = 0;
  slidePanY = 0;
  applySlideTransform();
}

function updateSlideProgress(idx, total) {
  const safeTotal = Math.max(1, total || 1);
  const safeIdx = Math.max(1, Math.min(idx || 1, safeTotal));
  const pct = (safeIdx / safeTotal) * 100;
  if (slideProgressFill) slideProgressFill.style.width = `${pct}%`;
  if (slideMiniFill) slideMiniFill.style.width = `${pct}%`;
  if (slideProgress) {
    slideProgress.setAttribute('aria-valuemax', String(safeTotal));
    slideProgress.setAttribute('aria-valuenow', String(safeIdx));
  }
}

function syncSlideMode() {
  if (!slideViewer) return;
  const mobile = isMobileViewport();
  const portrait = isPortraitViewport();
  if (isLandscapeRotated() && !portrait) {
    slideViewer.classList.remove('is-landscape-rotated');
  }
  const naturalMobileLandscape = mobile && !portrait && window.innerHeight <= 560;
  const shouldImmersive = isSlideFs() || naturalMobileLandscape;
  const wasImmersive = isImmersiveSlide();
  slideViewer.classList.toggle('is-immersive', shouldImmersive);
  if (shouldImmersive) {
    if (!wasImmersive) revealHud(true);
  } else {
    clearHudTimer();
    setHudHidden(false);
  }
  const endVisible = Boolean(slideEndCard && !slideEndCard.hidden);
  if (slideRotateHint) {
    slideRotateHint.hidden = !(mobile && portrait && !isSlideFs() && !slideHintDismissed && !endVisible);
  }
  if (slideFsBtn) {
    if (isLandscapeRotated()) {
      slideFsBtn.textContent = '退出横屏';
      slideFsBtn.setAttribute('aria-label', '退出横屏全屏');
    } else if (isSlideFs()) {
      slideFsBtn.textContent = '退出全屏';
      slideFsBtn.setAttribute('aria-label', '退出全屏');
    } else if (mobile && portrait) {
      slideFsBtn.textContent = '横屏全屏';
      slideFsBtn.setAttribute('aria-label', '进入横屏全屏模式');
    } else {
      slideFsBtn.textContent = '⛶ 全屏';
      slideFsBtn.setAttribute('aria-label', '全屏模式');
    }
  }
}

function slidesListFromMeta(meta) {
  if (Array.isArray(meta.slidePages) && meta.slidePages.length) return meta.slidePages;
  const count = Number(meta.slideCount || 0);
  if (meta.slidePrefix && count > 0) {
    const prefix = meta.slidePrefix.endsWith('/') ? meta.slidePrefix : meta.slidePrefix + '/';
    return Array.from({ length: count }, (_, i) => `${prefix}${i + 1}.webp`);
  }
  return null;
}

function neighborDecksFromCatalog(eid) {
  if (!catalogData || !eid) return null;
  const groups = catalogData.groups || [];
  let topicSlideEps = null;
  const allSlideEps = [];
  for (const g of groups) {
    const eps = (g.eps || []).filter(ep => ep.p);
    if (eps.some(ep => ep.id === eid)) topicSlideEps = eps;
    allSlideEps.push(...eps);
  }
  const findPrevNext = (list, targetId) => {
    const idx = list.findIndex(x => x.id === targetId);
    return {
      prev: idx > 0 ? list[idx - 1] : null,
      next: idx >= 0 && idx + 1 < list.length ? list[idx + 1] : null
    };
  };
  const topicRel = topicSlideEps ? findPrevNext(topicSlideEps, eid) : { prev: null, next: null };
  const globalRel = findPrevNext(allSlideEps, eid);
  const pack = (ep) => ep ? {
    id: ep.id,
    url: ep.id,
    prefix: ep.sp || '',
    count: String(ep.sc || ''),
    title: ep.h || ''
  } : { id: '', url: '', prefix: '', count: '', title: '' };
  return {
    prev: pack(topicRel.prev || globalRel.prev),
    next: pack(topicRel.next || globalRel.next)
  };
}

function showEndCard() {
  if (!slideEndCard) return;
  if (slideEndTitle) slideEndTitle.textContent = currentSlideMeta.title;
  if (currentSlideMeta.nextSlides) {
    if (slideJumpNext) {
      slideJumpNext.hidden = false;
      if (slideJumpNextTitle) slideJumpNextTitle.textContent = currentSlideMeta.nextTitle || '下一篇';
    }
  } else {
    if (slideJumpNext) slideJumpNext.hidden = true;
  }
  if (currentSlideMeta.prevSlides) {
    if (slideJumpPrev) {
      slideJumpPrev.hidden = false;
      if (slideJumpPrevTitle) slideJumpPrevTitle.textContent = currentSlideMeta.prevTitle || '上一篇';
    }
  } else {
    if (slideJumpPrev) slideJumpPrev.hidden = true;
  }
  slideEndCard.hidden = false;
  revealHud(false);
  syncSlideMode();
}

function hideEndCard() {
  if (slideEndCard) slideEndCard.hidden = true;
  syncSlideMode();
}

function jumpDeck(direction) {
  const isNext = direction === 'next';
  const url = isNext ? currentSlideMeta.nextSlides : currentSlideMeta.prevSlides;
  if (!url) return;
  const targetId = isNext ? currentSlideMeta.nextId : currentSlideMeta.prevId;
  const prefix = isNext ? currentSlideMeta.nextPrefix : currentSlideMeta.prevPrefix;
  const count = isNext ? currentSlideMeta.nextCount : currentSlideMeta.prevCount;
  const title = isNext ? currentSlideMeta.nextTitle : currentSlideMeta.prevTitle;
  const neighbors = neighborDecksFromCatalog(targetId);
  openSlideViewer(url, title, {
    slideId: targetId,
    slidePrefix: prefix,
    slideCount: count,
    prevSlides: neighbors?.prev.url || '',
    prevId: neighbors?.prev.id || '',
    prevPrefix: neighbors?.prev.prefix || '',
    prevCount: neighbors?.prev.count || '',
    prevTitle: neighbors?.prev.title || '',
    nextSlides: neighbors?.next.url || '',
    nextId: neighbors?.next.id || '',
    nextPrefix: neighbors?.next.prefix || '',
    nextCount: neighbors?.next.count || '',
    nextTitle: neighbors?.next.title || ''
  });
  if (!neighbors && targetId) {
    fetchCatalogData().then(() => {
      if (currentSlideMeta.id !== targetId) return;
      const resolved = neighborDecksFromCatalog(targetId);
      if (!resolved) return;
      currentSlideMeta.prevSlides = resolved.prev.url;
      currentSlideMeta.prevId = resolved.prev.id;
      currentSlideMeta.prevPrefix = resolved.prev.prefix;
      currentSlideMeta.prevCount = resolved.prev.count;
      currentSlideMeta.prevTitle = resolved.prev.title;
      currentSlideMeta.nextSlides = resolved.next.url;
      currentSlideMeta.nextId = resolved.next.id;
      currentSlideMeta.nextPrefix = resolved.next.prefix;
      currentSlideMeta.nextCount = resolved.next.count;
      currentSlideMeta.nextTitle = resolved.next.title;
      if (slideEndCard && !slideEndCard.hidden) showEndCard();
    }).catch(() => {});
  }
}

slideJumpNext?.addEventListener('click', () => jumpDeck('next'));
slideJumpPrev?.addEventListener('click', () => jumpDeck('prev'));
slideReplayBtn?.addEventListener('click', () => {
  hideEndCard();
  renderSlidePage(1);
});

function preloadSlideUrl(url) {
  if (!url) return Promise.resolve();
  if (slideImgCache.has(url)) return slideImgCache.get(url);
  if (slideImgCache.size >= 45) slideImgCache.delete(slideImgCache.keys().next().value);
  const im = new Image();
  im.decoding = 'async';
  im.src = url;
  const promise = (im.decode ? im.decode() : new Promise((resolve, reject) => {
    im.onload = resolve;
    im.onerror = reject;
  })).catch(error => {
    slideImgCache.delete(url);
    throw error;
  });
  slideImgCache.set(url, promise);
  return promise;
}

function preloadSlideImg(pageNum) {
  if (!currentSlidePages || pageNum < 1 || pageNum > currentSlidePages.length) return Promise.resolve();
  return preloadSlideUrl(currentSlidePages[pageNum - 1]);
}

async function openSlideViewer(deckId, title, meta = {}) {
  if (!slideViewer) return;
  slideRenderToken++;
  if (!slideViewer.open) slideViewer.showModal();
  resetSlideZoom();
  if (slideTitle) slideTitle.textContent = title || '漫画幻灯片';
  if (slideLoading) {
    slideLoading.hidden = false;
    slideLoading.replaceChildren(element('span', '正在载入幻灯片…'));
  }
  if (slidePageNum) slidePageNum.textContent = '1';
  if (slidePageCount) slidePageCount.textContent = '-';
  hideEndCard();
  updateSlideProgress(1, 1);

  currentSlidePages = slidesListFromMeta(meta);
  currentSlideMeta = {
    id: meta.slideId || '',
    url: deckId,
    title: title || '漫画幻灯片',
    prevSlides: meta.prevSlides || '',
    prevId: meta.prevId || '',
    prevPrefix: meta.prevPrefix || '',
    prevCount: meta.prevCount || '',
    prevTitle: meta.prevTitle || '',
    nextSlides: meta.nextSlides || '',
    nextId: meta.nextId || '',
    nextPrefix: meta.nextPrefix || '',
    nextCount: meta.nextCount || '',
    nextTitle: meta.nextTitle || ''
  };

  syncSlideMode();

  if (!currentSlidePages || !slideImg) {
    slideLoading.replaceChildren(element('span', '这套幻灯片尚未就绪，请稍后重试。'));
    if (slidePrevBtn) slidePrevBtn.disabled = true;
    if (slideNextBtn) slideNextBtn.disabled = true;
    if (slideImg) slideImg.hidden = true;
    return;
  }
  slideImg.hidden = true;
  totalSlidePages = currentSlidePages.length;
  if (slidePageCount) slidePageCount.textContent = String(totalSlidePages);
  currentSlidePage = 1;
  updateSlideProgress(1, totalSlidePages);
  await renderSlidePage(1);
}

async function renderSlidePage(num) {
  if (!currentSlidePages || !slideImg) return;
  const token = ++slideRenderToken;
  const idx = Math.max(1, Math.min(num, currentSlidePages.length));
  const url = currentSlidePages[idx - 1];
  try {
    await preloadSlideImg(idx);
  } catch {
    if (token !== slideRenderToken || !slideViewer?.open) return;
    const retry = element('button', '重新载入');
    retry.type = 'button';
    retry.className = 'slide-btn';
    retry.addEventListener('click', () => renderSlidePage(idx), {once: true});
    slideLoading.hidden = false;
    slideLoading.replaceChildren(element('span', '图片暂时无法载入'), retry);
    return;
  }
  if (token !== slideRenderToken || !slideViewer?.open) return;
  resetSlideZoom();
  slideImg.src = url;
  slideImg.hidden = false;
  slideImg.alt = `${currentSlideMeta.title}，第 ${idx} 页`;
  currentSlidePage = idx;
  if (slidePageNum) slidePageNum.textContent = String(idx);
  if (slidePrevBtn) slidePrevBtn.disabled = idx <= 1;
  if (slideNextBtn) slideNextBtn.disabled = false;
  if (slideLoading) slideLoading.hidden = true;
  hideEndCard();
  updateSlideProgress(idx, totalSlidePages);
  preloadSlideImg(idx + 1).catch(() => {});
  preloadSlideImg(idx + 2).catch(() => {});
  preloadSlideImg(idx - 1).catch(() => {});
}

function prevSlide() {
  if (slideEndCard && !slideEndCard.hidden) {
    hideEndCard();
    if (isImmersiveSlide()) scheduleHudHide();
    return;
  }
  if (currentSlidePage > 1) {
    renderSlidePage(currentSlidePage - 1);
  }
}

function nextSlide() {
  if (currentSlidePage < totalSlidePages) {
    renderSlidePage(currentSlidePage + 1);
  } else if (currentSlidePage === totalSlidePages) {
    showEndCard();
  }
}

async function enterSlideFullscreen(preferLandscape = false) {
  if (!slideViewer) return;
  const mobile = isMobileViewport();
  const wantLandscape = preferLandscape || mobile;
  const req = slideViewer.requestFullscreen ||
              slideViewer.webkitRequestFullscreen ||
              slideViewer.mozRequestFullScreen ||
              slideViewer.msRequestFullscreen;
  if (req && !isNativeSlideFs()) {
    try { await req.call(slideViewer); } catch {}
  }
  if (wantLandscape && mobile) {
    try {
      if (screen.orientation?.lock) {
        await screen.orientation.lock('landscape');
      }
    } catch {}
    if (!isNativeSlideFs()) slideViewer.classList.add('is-fullscreen');
    if (isPortraitViewport()) {
      slideViewer.classList.add('is-landscape-rotated');
    } else {
      slideViewer.classList.remove('is-landscape-rotated');
    }
  } else {
    if (!isNativeSlideFs()) slideViewer.classList.add('is-fullscreen');
    slideViewer.classList.remove('is-landscape-rotated');
  }
  resetSlideZoom();
  syncSlideMode();
  revealHud(true);
}

function exitSlideFullscreen() {
  if (!slideViewer) return;
  try { screen.orientation?.unlock?.(); } catch {}
  const exit = document.exitFullscreen ||
               document.webkitExitFullscreen ||
               document.mozCancelFullScreen ||
               document.msExitFullscreen;
  if (isNativeSlideFs()) {
    try { exit?.call(document)?.catch?.(() => {}); } catch {}
  }
  slideViewer.classList.remove('is-fullscreen', 'is-landscape-rotated');
  resetSlideZoom();
  syncSlideMode();
}

function toggleSlideFullscreen() {
  if (isSlideFs()) exitSlideFullscreen();
  else enterSlideFullscreen(isMobileViewport());
}

document.addEventListener('fullscreenchange', () => {
  if (!isNativeSlideFs() && !isLandscapeRotated()) {
    slideViewer?.classList.remove('is-fullscreen');
  }
  syncSlideMode();
});
document.addEventListener('webkitfullscreenchange', () => {
  if (!isNativeSlideFs() && !isLandscapeRotated()) {
    slideViewer?.classList.remove('is-fullscreen');
  }
  syncSlideMode();
});

slideFsBtn?.addEventListener('click', () => {
  toggleSlideFullscreen();
});
slideLandscapeBtn?.addEventListener('click', () => {
  enterSlideFullscreen(true);
});
slideHintDismiss?.addEventListener('click', () => {
  slideHintDismissed = true;
  if (slideRotateHint) slideRotateHint.hidden = true;
});
slideZoomReset?.addEventListener('click', () => {
  resetSlideZoom();
  if (isImmersiveSlide()) scheduleHudHide();
});

function closeSlideViewer() {
  clearHudTimer();
  if (isSlideFs()) exitSlideFullscreen();
  slideViewer?.classList.remove('is-immersive', 'is-hud-hidden', 'is-fullscreen', 'is-landscape-rotated');
  slideRenderToken++;
  currentSlidePages = null;
  resetSlideZoom();
  hideEndCard();
  if (slideViewer?.open) slideViewer.close();
}

slideEndCard?.addEventListener('click', event => {
  if (event.target === slideEndCard) {
    hideEndCard();
    if (isImmersiveSlide()) scheduleHudHide();
  }
});

slideViewer?.addEventListener('close', () => {
  clearHudTimer();
  try { screen.orientation?.unlock?.(); } catch {}
  slideViewer.classList.remove('is-immersive', 'is-hud-hidden', 'is-fullscreen', 'is-landscape-rotated');
  resetSlideZoom();
});

slidePrevBtn?.addEventListener('click', () => {
  prevSlide();
  if (isImmersiveSlide()) scheduleHudHide();
});
slideNextBtn?.addEventListener('click', () => {
  nextSlide();
  if (isImmersiveSlide()) scheduleHudHide();
});
slideCloseBtn?.addEventListener('click', closeSlideViewer);

slideTopBar?.addEventListener('pointerdown', () => {
  if (isImmersiveSlide()) revealHud(true);
});
slideBottomBar?.addEventListener('pointerdown', () => {
  if (isImmersiveSlide()) revealHud(true);
});
slideViewer?.addEventListener('pointermove', event => {
  if (event.pointerType === 'mouse' && isImmersiveSlide() && (!slideEndCard || slideEndCard.hidden)) {
    revealHud(true);
  }
});

slideViewer?.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    if (isSlideFs()) exitSlideFullscreen();
    else closeSlideViewer();
  } else if (event.key === 'f' || event.key === 'F') {
    event.preventDefault();
    toggleSlideFullscreen();
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp' || event.key === 'PageUp') {
    event.preventDefault();
    prevSlide();
  } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === 'PageDown' || event.key === ' ') {
    event.preventDefault();
    nextSlide();
  } else if (event.key === 'Home') {
    event.preventDefault();
    renderSlidePage(1);
  } else if (event.key === 'End') {
    event.preventDefault();
    renderSlidePage(totalSlidePages);
  }
});

// Tap zones: left/right to turn page, center to toggle immersive HUD
slideCanvasBox?.addEventListener('click', event => {
  if (Date.now() - lastTouchGestureAt < 350) return;
  if (slideEndCard && !slideEndCard.hidden && slideEndCard.contains(event.target)) return;
  if (event.target.closest('button, a, .slide-rotate-hint')) return;
  const rect = slideCanvasBox.getBoundingClientRect();
  const ratio = getLocalAxisRatio(event.clientX, event.clientY, rect, isLandscapeRotated());
  if (slideZoom > 1) {
    if (isImmersiveSlide()) toggleHud();
    return;
  }
  if (isImmersiveSlide()) {
    if (ratio < 0.25) prevSlide();
    else if (ratio > 0.75) nextSlide();
    else toggleHud();
  } else {
    if (ratio < 0.35) prevSlide();
    else if (ratio > 0.65) nextSlide();
  }
});

// Touch swipe + pinch zoom + pan (supports CSS 90deg landscape rotation)
let touchStartX = 0;
let touchStartY = 0;
let lastTouchX = 0;
let lastTouchY = 0;
let pinchStartDist = 0;
let pinchStartZoom = 1;
let isPinching = false;
let isPanning = false;

function touchDistance(t1, t2) {
  return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
}

slideCanvasBox?.addEventListener('touchstart', event => {
  if (slideEndCard && !slideEndCard.hidden) return;
  if (event.touches.length === 2) {
    isPinching = true;
    isPanning = false;
    pinchStartDist = touchDistance(event.touches[0], event.touches[1]);
    pinchStartZoom = slideZoom;
    lastTouchGestureAt = Date.now();
  } else if (event.touches.length === 1) {
    isPinching = false;
    touchStartX = lastTouchX = event.touches[0].clientX;
    touchStartY = lastTouchY = event.touches[0].clientY;
    isPanning = slideZoom > 1;
  }
}, {passive: true});

slideCanvasBox?.addEventListener('touchmove', event => {
  if (slideEndCard && !slideEndCard.hidden) return;
  if (isPinching && event.touches.length === 2 && pinchStartDist > 0) {
    event.preventDefault();
    const dist = touchDistance(event.touches[0], event.touches[1]);
    slideZoom = pinchStartZoom * (dist / pinchStartDist);
    applySlideTransform();
    lastTouchGestureAt = Date.now();
  } else if (isPanning && event.touches.length === 1 && slideZoom > 1) {
    event.preventDefault();
    const cx = event.touches[0].clientX;
    const cy = event.touches[0].clientY;
    const dx = cx - lastTouchX;
    const dy = cy - lastTouchY;
    lastTouchX = cx;
    lastTouchY = cy;
    const rotated = isLandscapeRotated();
    slidePanX += rotated ? dy : dx;
    slidePanY += rotated ? -dx : dy;
    applySlideTransform();
    lastTouchGestureAt = Date.now();
  }
}, {passive: false});

slideCanvasBox?.addEventListener('touchend', event => {
  if (slideEndCard && !slideEndCard.hidden) return;
  if (isPinching) {
    if (event.touches.length < 2) {
      isPinching = false;
      lastTouchGestureAt = Date.now();
    }
    return;
  }
  if (isPanning) {
    isPanning = false;
    if (Math.hypot(event.changedTouches[0].clientX - touchStartX, event.changedTouches[0].clientY - touchStartY) > 10) {
      lastTouchGestureAt = Date.now();
    }
    return;
  }
  const dx = event.changedTouches[0].clientX - touchStartX;
  const dy = event.changedTouches[0].clientY - touchStartY;
  const rotated = isLandscapeRotated();
  const along = rotated ? dy : dx;
  const cross = rotated ? -dx : dy;
  if (Math.abs(along) > 40 && Math.abs(along) > Math.abs(cross)) {
    lastTouchGestureAt = Date.now();
    if (along > 0) prevSlide();
    else nextSlide();
  }
}, {passive: true});

// Rotation-aware progress scrubber
function scrubToPointer(event) {
  if (!slideProgress || totalSlidePages <= 1) return;
  const rect = slideProgress.getBoundingClientRect();
  const ratio = getLocalAxisRatio(event.clientX, event.clientY, rect, isLandscapeRotated());
  const targetPage = Math.max(1, Math.min(totalSlidePages, Math.round(ratio * (totalSlidePages - 1)) + 1));
  updateSlideProgress(targetPage, totalSlidePages);
  if (targetPage !== currentSlidePage) renderSlidePage(targetPage);
}

slideProgress?.addEventListener('pointerdown', event => {
  if (!totalSlidePages) return;
  isScrubbingProgress = true;
  clearHudTimer();
  slideProgress.setPointerCapture?.(event.pointerId);
  scrubToPointer(event);
});
slideProgress?.addEventListener('pointermove', event => {
  if (!isScrubbingProgress) return;
  scrubToPointer(event);
});
const endScrub = () => {
  if (!isScrubbingProgress) return;
  isScrubbingProgress = false;
  if (isImmersiveSlide()) scheduleHudHide();
};
slideProgress?.addEventListener('pointerup', endScrub);
slideProgress?.addEventListener('pointercancel', endScrub);
slideProgress?.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
    event.preventDefault();
    event.stopPropagation();
    prevSlide();
  } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
    event.preventDefault();
    event.stopPropagation();
    nextSlide();
  }
});

// Resize & orientation sync
let resizeTimer;
function handleSlideViewportChange() {
  if (!slideViewer?.open) return;
  syncSlideMode();
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    syncSlideMode();
    if (slideZoom > 1) applySlideTransform();
  }, 120);
}
window.addEventListener('resize', handleSlideViewportChange);
window.addEventListener('orientationchange', handleSlideViewportChange);

// -------------------------------------------------------------
// 3. Global Catalog Drawer (全站故事目录 - Lazy DOM + Cached JSON)
// -------------------------------------------------------------
const catalogDialog = document.querySelector('#global-catalog');
const catalogBody = catalogDialog?.querySelector('#catalog-body');
const catalogFilterInput = catalogDialog?.querySelector('#catalog-filter-input');
const catalogTabs = catalogDialog?.querySelectorAll('[data-cat-filter]');
let currentCatShow = 'all';
let catalogBuilt = Boolean(catalogBody?.querySelector('.cat-group'));
let catalogPromise = null;

function buildCatalogDom(data) {
  if (!catalogBody || catalogBuilt) return;
  const currentEid = catalogDialog?.dataset.currentEid || '';
  const frag = document.createDocumentFragment();
  for (const g of data.groups || []) {
    const groupDiv = element('div', undefined, 'cat-group');
    groupDiv.dataset.show = g.s;
    const header = element('div', undefined, 'cat-group-header');
    const h4 = document.createElement('h4');
    const topicLink = element('a', g.t);
    topicLink.href = g.u;
    h4.append(topicLink);
    const countSpan = element('span', `${g.r}/${g.n} 已整理`, 'cat-group-count');
    header.append(h4, countSpan);
    const ul = element('ul', undefined, 'cat-list');
    for (const ep of g.eps) {
      const isActive = ep.id === currentEid;
      const li = element('li', undefined, isActive ? 'cat-item active' : 'cat-item');
      li.dataset.eid = ep.id;
      li.dataset.show = g.s;
      const a = document.createElement('a');
      a.href = ep.u;
      if (isActive) a.setAttribute('aria-current', 'page');
      const order = element('span', ep.o, 'cat-order');
      const title = element('span', ep.h, 'cat-title');
      a.append(order, title);
      if (ep.p) a.append(element('span', 'PPT', 'cat-tag'));
      li.append(a);
      ul.append(li);
    }
    groupDiv.append(header, ul);
    frag.append(groupDiv);
  }
  catalogBody.replaceChildren(frag);
  catalogBuilt = true;
}

function fetchCatalogData() {
  if (catalogData) return Promise.resolve(catalogData);
  if (!catalogPromise) {
    const url = catalogDialog?.dataset.catalogUrl;
    if (!url) return Promise.resolve(null);
    catalogPromise = fetch(url)
      .then(r => { if (!r.ok) throw new Error('Catalog unavailable'); return r.json(); })
      .then(data => {
        catalogData = data;
        return data;
      })
      .catch(err => {
        catalogPromise = null;
        throw err;
      });
  }
  return catalogPromise;
}

function loadCatalog() {
  if (catalogBuilt) return Promise.resolve();
  return fetchCatalogData()
    .then(data => { if (data) buildCatalogDom(data); })
    .catch(err => {
      if (catalogBody) catalogBody.replaceChildren(element('p', '目录加载失败，请刷新重试。', 'catalog-status'));
      throw err;
    });
}

async function openCatalog() {
  if (!catalogDialog) return;
  catalogDialog.showModal();
  if (!catalogBuilt) {
    await loadCatalog().catch(() => {});
  }
  filterCatalog();
  const activeItem = catalogDialog.querySelector('.cat-item.active');
  if (activeItem) {
    setTimeout(() => {
      activeItem.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 40);
  }
}

function closeCatalog() {
  if (catalogDialog?.open) catalogDialog.close();
}

function filterCatalog() {
  if (!catalogDialog || !catalogBuilt) return;
  const q = (catalogFilterInput?.value || '').trim().toLowerCase();
  const groups = catalogDialog.querySelectorAll('.cat-group');
  groups.forEach(group => {
    const groupShow = group.dataset.show;
    const showMatch = currentCatShow === 'all' || groupShow === currentCatShow;
    if (!showMatch) {
      group.hidden = true;
      return;
    }
    const items = group.querySelectorAll('.cat-item');
    let visibleInGroup = 0;
    items.forEach(item => {
      const title = (item.querySelector('.cat-title')?.textContent || '').toLowerCase();
      const match = !q || title.includes(q);
      item.hidden = !match;
      if (match) visibleInGroup++;
    });
    group.hidden = visibleInGroup === 0;
  });
}

catalogTabs?.forEach(btn => {
  btn.addEventListener('click', () => {
    currentCatShow = btn.dataset.catFilter;
    catalogTabs.forEach(b => b.classList.toggle('active', b === btn));
    filterCatalog();
  });
});

catalogFilterInput?.addEventListener('input', filterCatalog);
catalogDialog?.querySelector('[data-close-catalog]')?.addEventListener('click', closeCatalog);
catalogDialog?.addEventListener('click', event => {
  if (event.target === catalogDialog) closeCatalog();
});

document.querySelectorAll('[data-open-catalog]').forEach(btn => {
  btn.addEventListener('pointerenter', () => { loadCatalog().catch(() => {}); }, { once: true });
  btn.addEventListener('focus', () => { loadCatalog().catch(() => {}); }, { once: true });
});

document.querySelectorAll('[data-open-slides]').forEach(btn => {
  const warmSlide = () => {
    const p = btn.dataset.slidePrefix;
    if (p && Number(btn.dataset.slideCount) > 0) preloadSlideUrl((p.endsWith('/') ? p : p + '/') + '1.webp').catch(() => {});
  };
  btn.addEventListener('pointerenter', warmSlide, { once: true });
  btn.addEventListener('focus', warmSlide, { once: true });
});

[search, libraryMore, ...document.querySelectorAll('[data-filter]')].filter(Boolean).forEach(el => {
  const warmLibrary = () => { loadIndex().then(() => loadLibraryMeta()).catch(() => {}); };
  el.addEventListener('pointerenter', warmLibrary, { once: true });
  el.addEventListener('focus', warmLibrary, { once: true });
});

// Progressive sticky PPT button reveal once hero button scrolls out of view
const heroActionsEl = document.querySelector('.article-intro .hero-actions');
const tocEl = document.querySelector('.toc');
if (heroActionsEl && tocEl?.querySelector('.toc-ppt-btn')) {
  const obs = new IntersectionObserver(entries => {
    tocEl.classList.toggle('show-ppt', !entries[0].isIntersecting);
  }, { threshold: 0 });
  obs.observe(heroActionsEl);
}

// -------------------------------------------------------------
// 4. Global Keyboard Shortcuts & Event Delegation
// -------------------------------------------------------------
window.addEventListener('keydown', event => {
  if (event.target.matches('input, textarea, select')) return;
  if (document.querySelector('dialog[open]')) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;

  if (event.key === 'ArrowLeft') {
    const prev = document.querySelector('.article-pagination .pagination-card.prev');
    if (prev && prev.href) {
      event.preventDefault();
      location.assign(prev.href);
    }
  } else if (event.key === 'ArrowRight') {
    const next = document.querySelector('.article-pagination .pagination-card.next');
    if (next && next.href) {
      event.preventDefault();
      location.assign(next.href);
    }
  } else if (event.key === 'm' || event.key === 'M') {
    event.preventDefault();
    openCatalog();
  }
});

// Global trigger for [data-open-catalog]
document.addEventListener('click', event => {
  if (event.target.closest('[data-open-catalog]')) {
    event.preventDefault();
    openCatalog();
  }
});

// Global trigger for [data-open-slides]
document.addEventListener('click', event => {
  const btn = event.target.closest('[data-open-slides]');
  if (btn) {
    event.preventDefault();
    let slidePages = null;
    if (btn.dataset.slidePages) {
      try { slidePages = JSON.parse(btn.dataset.slidePages); } catch {}
    }
    openSlideViewer(btn.dataset.openSlides, btn.dataset.title, {
      slideId: btn.dataset.slideId,
      slidePrefix: btn.dataset.slidePrefix,
      slideCount: btn.dataset.slideCount,
      prevSlides: btn.dataset.prevSlides,
      prevId: btn.dataset.prevSlideId,
      prevPrefix: btn.dataset.prevSlidePrefix,
      prevCount: btn.dataset.prevSlideCount,
      prevTitle: btn.dataset.prevTitle,
      nextSlides: btn.dataset.nextSlides,
      nextId: btn.dataset.nextSlideId,
      nextPrefix: btn.dataset.nextSlidePrefix,
      nextCount: btn.dataset.nextSlideCount,
      nextTitle: btn.dataset.nextTitle,
      slidePages
    });
  }
});
