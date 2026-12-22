'use strict';

const $ = id => document.getElementById(id);
const el = (tag, cls, value) => {
  const node=document.createElement(tag); if (cls) node.className=cls;
  if (value !== undefined) node.textContent=value; return node;
};
const string = value => typeof value==='string' ? value.trim() : '';
const money=new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',maximumFractionDigits:0});
const number=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:0});
function linkPrice(link) {
  if (Number.isFinite(link.price)&&link.price>0) return money.format(link.price);
  const range=link.priceRange;
  if (!Array.isArray(range)||range.length!==2) return '';
  const [min,max]=range;
  if (!Number.isFinite(min)||!Number.isFinite(max)||min<=0||min>=max) return '';
  return number.format(min)+'–'+money.format(max);
}
function safeURL(value, local=false) {
  if (!string(value)) return null;
  try {
    const url=new URL(value,document.baseURI);
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password) return null;
    if (local && url.origin!==location.origin) return null;
    return url.href;
  } catch { return null; }
}

function avitoURL(offer) {
  if (!offer || typeof offer!=='object') return null;
  const href=safeURL(offer.url);
  if (href) {
    const url=new URL(href);
    if (url.protocol==='https:' && url.origin==='https://www.avito.ru'
      && /^\/moskva(?:\/|$)/.test(url.pathname) && string(url.searchParams.get('q'))) return url.href;
  }
  const query=string(offer.query);
  return query ? 'https://www.avito.ru/moskva?q='+encodeURIComponent(query) : null;
}

const API='https://tengiz-wishlist-reservations.cakashkinkakashka.workers.dev/wishlist/api/reservations/';
const TELEGRAM_BOOKING='https://t.me/kudrikaibot?start=w_';
const telegramBookingReady = data => data.bookingMode==='telegram';
const refreshers=[];
async function request(path, init={}) {
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),7000);
  try {
    return await fetch(path,{cache:'no-store',...init,signal:controller.signal});
  } finally { clearTimeout(timeout); }
}
function tokenFor(id) {
  try {
    const token=localStorage.getItem('wishlist.reservation.'+id);
    return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token||'') ? token : null;
  } catch { return null; }
}
function clearToken(id) {
  try { localStorage.removeItem('wishlist.reservation.'+id); } catch { /* Optional after release. */ }
}
function glyph(shape) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
  svg.setAttribute('fill','none'); svg.setAttribute('stroke','currentColor');
  svg.setAttribute('stroke-width','2'); svg.setAttribute('stroke-linecap','round'); svg.setAttribute('stroke-linejoin','round');
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('d',shape);
  svg.append(path); return svg;
}
function control({id,title}, badge, markReceived) {
  const region=el('div','action');
  const panel=el('div');
  const message=el('p','action-message'); message.setAttribute('role','status');
  region.append(panel,message);
  let mode='loading', confirming=false, pending=false, revision=0;
  let mainButton;
  const path=API+encodeURIComponent(id);
  const label={
    loading:'Проверяю бронь…', unavailable:'Статус недоступен', disabled:'Бронь пока недоступна',
    available:'Свободно', mine:'Твоя бронь', reserved:'Забронировано', received:'Подарили'
  };
  badge.setAttribute('role','status');
  badge.tabIndex=-1;
  async function getMode() {
    const token=tokenFor(id);
    const headers=token ? {Accept:'application/json',Authorization:'Bearer '+token} : {Accept:'application/json'};
    const response=await request(path,{headers});
    if (!response.ok) throw new Error('status');
    const data=await response.json();
    if (typeof data.reserved!=='boolean') throw new Error('payload');
    if (data.received===true) return 'received';
    if (data.reserved) return token&&data.mine===true ? 'mine' : 'reserved';
    return telegramBookingReady(data) ? 'available' : 'disabled';
  }
  function showReceived() {
    const focused=region.contains(document.activeElement);
    mode='received'; confirming=false; pending=false; ++revision;
    clearToken(id);
    draw();
    message.textContent='';
    markReceived();
    if (focused) badge.focus();
  }
  async function refresh() {
    if (pending || mode==='received') return;
    const seq=++revision;
    const next=await getMode().catch(()=>'unavailable');
    if (mode==='received') return;
    // The terminal state is monotonic, even if an older request reports it later.
    if (next==='received') { showReceived(); return; }
    if (seq!==revision || pending || mode===next || (confirming && next==='unavailable')) return;
    const focused=region.contains(document.activeElement);
    confirming=false; mode=next; draw();
    if (focused) (mainButton||badge).focus();
  }
  function button(text, cls, fire) {
    const node=el('button','btn '+cls,text); node.type='button';
    node.addEventListener('click',fire); return node;
  }
  function draw() {
    if (badge.textContent!==label[mode]) badge.textContent=label[mode];
    badge.dataset.kind=mode;
    mainButton=null;
    panel.replaceChildren();
    if (mode==='unavailable') {
      mainButton=button('Проверить ещё раз','btn-secondary',()=>{mode='loading';draw();void refresh();});
      panel.append(mainButton); return;
    }
    if (['reserved','loading','received','disabled'].includes(mode)) return;
    if (mode==='available') {
      const open=el('a','btn btn-primary','Забронировать');
      open.prepend(glyph('M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5z'));
      open.href=TELEGRAM_BOOKING+encodeURIComponent(id);
      open.target='_blank'; open.rel='noopener noreferrer';
      const help=el('p','booking-help','На 30 дней. Подтверди в Telegram.');
      help.id='reservation-help-'+id;
      open.setAttribute('aria-describedby',help.id);
      mainButton=open;
      panel.append(open,help);return;
    }
    if (!confirming) {
      mainButton=button('Снять бронь','btn-secondary',()=>{
        confirming=true; message.textContent=''; draw(); panel.querySelector('.btn-primary')?.focus();
      });
      panel.append(mainButton); return;
    }
    const box=el('div','confirm'); box.setAttribute('role','group');
    const prompt='Снять бронь с '+title+'?';
    box.setAttribute('aria-label',prompt);
    box.append(el('p','confirm-title',prompt));
    const actions=el('div','confirm-tools');
    const accept=button(pending?'Подтверждаю…':'Подтвердить','btn-primary',()=>void releaseLegacy());
    accept.disabled=pending; actions.append(accept);
    const cancel=button('Отмена','btn-secondary',cancelConfirm);
    cancel.disabled=pending; actions.append(cancel); box.append(actions); panel.append(box);
  }
  function cancelConfirm() {
    if (!confirming||pending) return;
    confirming=false; draw(); mainButton?.focus();
  }
  async function releaseLegacy() {
    if (pending || mode!=='mine') return;
    const token=tokenFor(id);
    if (!token) {
      confirming=false; mode='loading'; draw(); void refresh(); return;
    }
    pending=true; ++revision; draw();
    let result=null, note='';
    try {
      const response=await request(path,{
        method:'DELETE',
        headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({token})
      });
      if (response.ok) {
        clearToken(id);
        result=await getMode().catch(()=>'unavailable'); note='Бронь снята.';
      } else if (response.status===409) {
        const conflict=await response.json().catch(()=>null);
        if (conflict?.received===true) result='received';
      }
    } catch { /* Verify the persisted result before offering another try. */ }
    if (mode==='received') return;
    if (!result) {
      result=await getMode().catch(()=>'unavailable');
      if (mode==='received') return;
      note=result==='available'||result==='disabled'?'Бронь снята.':'Не получилось. Попробуй ещё раз.';
    }
    if (result==='received') { showReceived(); badge.focus(); return; }
    if (result==='available'||result==='disabled') clearToken(id);
    mode=result; confirming=false; pending=false; draw(); message.textContent=note;
    (mainButton||badge).focus();
  }
  region.addEventListener('keydown',event=>{ if (event.key==='Escape') cancelConfirm(); });
  draw(); refreshers.push(refresh); void refresh();
  return region;
}
function deviceSide(src,still) {
  const img=el('img');img.alt='';img.decoding='async';img.width=520;img.height=375;
  if (!still) { img.src=src;return img; }
  const picture=el('picture');const source=el('source');
  source.media='(prefers-reduced-motion: reduce)';source.srcset=still;
  picture.append(source,img);img.src=src;return picture;
}
function flipDevice(item,src,back) {
  const button=el('button','flip-device');button.type='button';
  const inner=el('span','flip-inner');
  const front=el('span','flip-face flip-front');
  const rear=el('span','flip-face flip-back');
  front.setAttribute('aria-hidden','true');rear.setAttribute('aria-hidden','true');
  front.append(deviceSide(src,safeURL(item.stillImage,true)));rear.append(deviceSide(back));
  inner.append(front,rear);button.append(inner);

  const mobile=matchMedia('(hover: none) and (pointer: coarse) and (prefers-reduced-motion: no-preference)');
  let rearShown=false, paused=false;
  function paint() {
    button.classList.toggle('is-spinning',mobile.matches);
    button.classList.toggle('is-paused',mobile.matches&&paused);
    if (mobile.matches) {
      button.removeAttribute('aria-pressed');
      button.setAttribute('aria-label',(paused?'Продолжить вращение ':'Остановить вращение ')+item.title);
    } else {
      button.setAttribute('aria-pressed',String(rearShown));
      button.setAttribute('aria-label','Показать заднюю сторону '+item.title);
    }
  }
  button.addEventListener('click',()=>{
    if (mobile.matches) paused=!paused;
    else rearShown=!rearShown;
    paint();
  });
  mobile.addEventListener('change',paint);
  paint();
  return button;
}
function card(item,onReceived) {
  const article=el('article','card');
  const src=safeURL(item.image,true);
  const back=safeURL(item.backImage,true);
  if (src&&back) {
    const figure=el('figure','flip-figure');
    figure.append(flipDevice(item,src,back));article.append(figure);
  } else if (src) {
    const figure=el('figure'); const img=el('img');
    img.alt=string(item.imageAlt); img.decoding='async'; img.width=520; img.height=375;
    img.addEventListener('error',()=>figure.remove(),{once:true});
    const still=safeURL(item.stillImage,true);
    if (still) {
      const picture=el('picture'); const source=el('source');
      source.media='(prefers-reduced-motion: reduce)'; source.srcset=still;
      picture.append(source,img); figure.append(picture);
    } else figure.append(img);
    img.src=src; article.append(figure);
  }
  const main=el('div','card-body');
  const done=item.received===true;
  const canBook=/^[a-z0-9][a-z0-9-]{0,40}$/.test(string(item.id))&&!done&&item.reservable!==false;
  const badge=el('span','badge',done?'Подарили':''); if (done||canBook) main.append(badge);
  const heading=el(done?'h3':'h2','',item.title);
  main.append(heading);
  if (string(item.note)) main.append(el('p','card-note',item.note));
  if (Number.isFinite(item.price)&&item.price>0) main.append(el('p','card-note',money.format(item.price)));
  if (canBook) main.append(control(item,badge,()=>{
    const shops=main.querySelector('.store-details');
    const avito=main.querySelector('.avito-row');
    const focused=[shops,avito].some(node=>node?.contains(document.activeElement));
    shops?.remove();
    avito?.remove();
    heading.replaceWith(el('h3','',item.title));
    onReceived(article);
    if (focused) badge.focus();
  }));
  if (!done) {
    const group=el('div','item-links'); group.setAttribute('role','group');group.setAttribute('aria-label',string(item.linksLabel)||'Где купить: '+item.title);
    const defaultLink=item.url ? [{label:'Посмотреть',url:item.url}] : [];
    const links=defaultLink.concat(Array.isArray(item.links)?item.links:[]);
    const avito=item.avitoSearch;
    const avitoHref=avitoURL(avito);
    const seen=new Set();
    const groups=new Map();
    const headings={new:string(item.shopLabels?.new)||'Новое',used:string(item.shopLabels?.used)||'Б/у'};
    for (const link of links) {
      if (!link || !string(link.label)) continue;
      const href=safeURL(link.url);
      if (!href || seen.has(href)) continue;
      seen.add(href);
      const price=linkPrice(link);
      const isStandalone=href===avitoHref;
      if (isStandalone&&!price) continue;
      const a=el(isStandalone?'div':'a','item-link');
      if (!isStandalone) a.href=href;
      a.append(el('span','store-name',isStandalone?'Ориентир':link.label.trim()));
      if (price) a.append(el('span','store-price',price));
      if (!isStandalone) a.append(glyph('M6 18 18 6M8 6h10v10'));
      const key=link.group==='new'||link.group==='used' ? link.group : '';
      if (!key) { group.append(a); continue; }
      if (!groups.has(key)) {
        const section=el('div','shop-group');
        section.setAttribute('role','group');section.setAttribute('aria-label',headings[key]);
        section.append(el('p','shop-heading',headings[key]));
        group.append(section);groups.set(key,section);
      }
      groups.get(key).append(a);
    }
    const usedNote=string(item.usedPriceNote);
    if (groups.has('used')&&usedNote) groups.get('used').append(el('p','shop-source',usedNote));
    if (group.childElementCount) {
      const details=el('details','store-details');const summary=el('summary');
      summary.append(el('span','',string(item.linksLabel)?'Автошколы':'Где купить'));
      const valid=links.filter(link=>link&&string(link.label)&&safeURL(link.url));
      const newPrices=valid.filter(link=>link.group!=='used'&&Number.isFinite(link.price)&&link.price>0).map(link=>link.price);
      if (newPrices.length) {
        const amount=money.format(Math.min(...newPrices));
        const prefix=newPrices.length>1?'от ':'';
        const price=el('span','summary-price');
        if (valid.some(link=>link.group==='new'&&Number.isFinite(link.price)&&link.price>0)) price.append(el('span','summary-tag','Новый'));
        price.append(el('span','summary-amount',prefix+amount));
        summary.append(price);
      }
      summary.append(glyph('m6 9 6 6 6-6'));
      details.append(summary,group);main.append(details);
    }
    if (avitoHref) {
      const row=el('div','avito-row');
      const searchLabel=avito.sealedOnly===true?'Найти запечатанное на Авито':'Найти б/у на Авито';
      const search=el('a','avito-search',searchLabel);
      search.href=avitoHref;search.target='_blank';search.rel='noopener noreferrer';
      search.setAttribute('aria-label',searchLabel+': '+item.title);
      search.append(glyph('M6 18 18 6M8 6h10v10'));
      row.append(search);
      const price=linkPrice(avito);
      if (price) row.append(el('span','avito-price','Ориентир: '+price));
      main.append(row);
    }
  }
  article.append(main);
  return article;
}
const categories = [
  ['all', 'Все'],
  ['tech', 'Техника'],
  ['studio', 'Съёмка и звук'],
  ['wear', 'Одежда и аксессуары'],
  ['home', 'Дом и кухня'],
  ['care', 'Парфюм и уход'],
  ['food', 'Еда и напитки'],
  ['toys', 'Игрушки'],
  ['other', 'Разное']
];
const categoryKeys = new Set(categories.slice(1).map(([key]) => key));
function categoryOf(item) {
  return categoryKeys.has(item.category) ? item.category : 'other';
}
function confirmedPrice(item) {
  // A numeric retailer price represents a verified ordinary price of this item.
  // Used estimates, bank-only prices and alternative products are never used.
  const priced = (Array.isArray(item.links) ? item.links : []).filter(link => link
    && link.group !== 'used' && link.sortable !== false
    && (link.priceKind === undefined || link.priceKind === 'ordinary')
    && Number.isFinite(link.price) && link.price > 0 && safeURL(link.url));
  return priced.length ? Math.min(...priced.map(link => link.price)) : null;
}
function mountCatalog(items, addReceived) {
  const toolbar = $('catalog-tools');
  const chips = $('category-chips');
  const sort = $('catalog-sort');
  const results = $('catalog-result');
  const empty = $('catalog-empty');
  const list = $('list');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const playing = new Map();
  const entries = items.map((item, index) => {
    const node = card(item, moved => {
      const current = entries.findIndex(entry => entry.node === moved);
      if (current === -1) return;
      entries.splice(current, 1);
      addReceived(item,moved);
      render(false);
    });
    const kind = categoryOf(item);
    node.dataset.category = kind;
    const pin = Number.isSafeInteger(item.listPin) && item.listPin > 0 ? item.listPin : Number.MAX_SAFE_INTEGER;
    return {node, kind, index, pin, price:confirmedPrice(item)};
  });
  const present = new Set(entries.map(entry => entry.kind));
  const controls = new Map();
  let active = 'all';
  sort.value = 'list';
  function stopMotion() {
    for (const animation of playing.values()) animation.cancel();
    playing.clear();
  }
  reduced.addEventListener?.('change', () => { if (reduced.matches) stopMotion(); });
  function compare(a, b) {
    const order = sort.value;
    if (order === 'list') return a.pin - b.pin || a.index - b.index;
    if (order === 'newest') return b.index - a.index;
    if (a.price === null || b.price === null) {
      if (a.price === b.price) return b.index - a.index;
      return a.price === null ? 1 : -1;
    }
    const diff = order === 'expensive' ? b.price - a.price : a.price - b.price;
    return diff || b.index - a.index;
  }
  function render(animate) {
    const ordered = [...entries].sort(compare);
    const remaining = new Set(entries.map(entry => entry.kind));
    if (active !== 'all' && !remaining.has(active)) active = 'all';
    const focusInToolbar = toolbar.contains(document.activeElement);
    for (const [key, button] of controls) {
      button.hidden = key !== 'all' && !remaining.has(key);
      button.setAttribute('aria-pressed', String(active === key));
      if (button.hidden && button === document.activeElement) controls.get('all')?.focus();
    }
    toolbar.hidden = !entries.length;
    if (toolbar.hidden && focusInToolbar) {
      const target = $('received-title');
      target.tabIndex = -1;
      target.focus();
    }
    stopMotion();
    let shown = 0;
    for (const [index, entry] of ordered.entries()) {
      const current = list.children[index] ?? null;
      if (current !== entry.node) {
        if (typeof list.moveBefore === 'function' && entry.node.parentNode === list) list.moveBefore(entry.node, current);
        else list.insertBefore(entry.node, current);
      }
      entry.node.hidden = active !== 'all' && entry.kind !== active;
      if (!entry.node.hidden) ++shown;
    }
    list.hidden = !shown;
    empty.hidden = Boolean(shown);
    if (!entries.length) empty.textContent = 'Пока новых желаний нет.';
    results.textContent = 'Показано: ' + shown;
    if (!animate || reduced.matches || typeof list.animate !== 'function') return;
    for (const {node} of ordered) {
      if (node.hidden) continue;
      const bounds = node.getBoundingClientRect();
      if (bounds.bottom <= 0 || bounds.top >= window.innerHeight) continue;
      const animation = node.animate(
        [{opacity:.74, transform:'translateY(4px)'}, {opacity:1, transform:'translateY(0)'}],
        {duration:185, easing:'cubic-bezier(.2,.7,.25,1)'}
      );
      playing.set(node, animation);
      animation.onfinish = () => { if (playing.get(node) === animation) playing.delete(node); };
    }
  }
  for (const [key, title] of categories) {
    if (key !== 'all' && !present.has(key)) continue;
    const button = el('button', 'catalog-chip', title);
    button.type = 'button';
    button.setAttribute('aria-controls', 'list');
    button.addEventListener('click', () => {
      if (active === key) return;
      active = key;
      render(true);
    });
    controls.set(key, button);
    chips.append(button);
  }
  sort.addEventListener('change', () => render(true));
  render(false);
}
async function load() {
  const status=$('status');
  try {
    const response=await request('./items.json'); if (!response.ok) throw new Error();
    const rows=await response.json(); if (!Array.isArray(rows)) throw new Error();
    const items=rows.filter(i=>i&&string(i.title));
    const open=items.filter(i=>i.received!==true); const done=items.filter(i=>i.received===true);
    const receivedList=$('received-list');
    const order=new Map(items.map((item,index)=>[item,index]));
    const moved=new Map();
    function addReceived(item,node) {
      const index=order.get(item);
      const before=[...receivedList.children].find(entry=>moved.get(entry)>index);
      moved.set(node,index);
      node.hidden=false;
      receivedList.insertBefore(node,before??null);
      $('received').hidden=false;
    }
    for (const item of done) addReceived(item,card(item));
    if (open.length) mountCatalog(open,addReceived);
    if (open.length) status.hidden=true;
    else status.textContent=done.length?'Пока новых желаний нет.':'Пока ничего не добавил.';
  } catch { status.textContent='Не получилось загрузить список. Попробуй обновить страницу.'; }
}
function updateVisible() {
  if (!document.hidden) refreshers.forEach(refresh=>void refresh());
}
document.addEventListener('visibilitychange',updateVisible);
window.addEventListener('focus',updateVisible);
window.addEventListener('storage',event=>{ if (event.key?.startsWith('wishlist.reservation.')) updateVisible(); });
setInterval(updateVisible,60000);
void load();
