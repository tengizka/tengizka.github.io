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
function telegramURL(id) {
  return /^[a-z0-9][a-z0-9-]{0,40}$/.test(id)
    ? 'https://t.me/kudrikaibot?start='+encodeURIComponent('w_'+id) : null;
}
// A public name is opt-in. Usernames are never read from the payload and
// any @handle accidentally supplied as a name is removed. Render as text only.
function publicName(value) {
  return string(value).replace(/@[a-z0-9_]+/gi,'')
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,80).trim();
}
function control({id,title}, badge, onGifted) {
  const region=el('div','action');
  const panel=el('div');
  const message=el('p','action-message'); message.setAttribute('role','status');
  region.append(panel,message);
  let mode='loading', name='', gifted=false, confirming=false, pending=false, revision=0;
  let mainButton;
  const path=API+encodeURIComponent(id);
  const bot=telegramURL(id);
  const label={
    loading:'Проверяю бронь…', unavailable:'Статус недоступен',
    available:'Свободно', mine:'Твоя бронь', reserved:'Забронировано', gifted:'Подарили'
  };
  badge.setAttribute('role','status');
  badge.tabIndex=-1;
  async function getStatus() {
    const token=tokenFor(id);
    const headers=token ? {Accept:'application/json',Authorization:'Bearer '+token} : {Accept:'application/json'};
    const response=await request(path,{headers});
    if (!response.ok) throw new Error('status');
    const data=await response.json();
    if (typeof data.reserved!=='boolean') throw new Error('payload');
    // Old Workers return only reserved/mine. This remains a valid legacy status.
    const nextGifted=typeof data.gifted==='boolean' ? data.gifted : typeof data.received==='boolean' ? data.received : gifted;
    const nextMode=nextGifted ? 'gifted' : data.reserved ? (token&&data.mine===true ? 'mine' : 'reserved') : 'available';
    return {mode:nextMode, gifted:nextGifted, name:nextMode==='reserved'?publicName(data.displayName):''};
  }
  function applyStatus(next) {
    const change=gifted!==next.gifted;
    gifted=next.gifted;
    if (mode!==next.mode||name!==next.name||change) {
      mode=next.mode; name=next.name;
      if (mode!=='mine') confirming=false;
      draw();
    }
    if (change) onGifted?.(gifted);
  }
  async function refresh() {
    if (pending || confirming) return;
    const seq=++revision;
    const next=await getStatus().catch(()=>({mode:gifted?'gifted':'unavailable',gifted,name:''}));
    if (seq!==revision || pending || confirming) return;
    applyStatus(next);
  }
  function button(text, cls, fire) {
    const node=el('button','btn '+cls,text); node.type='button';
    node.addEventListener('click',fire); return node;
  }
  function telegramLink(text, cls) {
    const node=el('a','btn '+cls,text);
    node.href=bot; node.target='_blank'; node.rel='noopener noreferrer';
    node.setAttribute('aria-label',text+': '+title);
    node.prepend(glyph('M22 2 9.5 14.5M22 2 13.5 22l-4-7.5L2 10.5 22 2z'));
    return node;
  }
  function draw() {
    const text=mode==='reserved'&&name ? label[mode]+' · '+name : label[mode];
    if (badge.textContent!==text) badge.textContent=text;
    badge.dataset.kind=mode;
    mainButton=null;
    panel.replaceChildren();
    if (mode==='unavailable') {
      // The bot remains authoritative even if the public status cannot load.
      mainButton=telegramLink('Проверить в Telegram','btn-secondary');
      panel.append(mainButton); return;
    }
    if (mode==='loading'||mode==='gifted') return;
    if (mode==='available') {
      mainButton=telegramLink('Забронировать в Telegram','btn-primary');
      panel.append(mainButton); return;
    }
    if (mode==='reserved') {
      // Only the Telegram bot can determine whose booking this is and cancel it.
      // No guest can cancel another person's reservation from the public site.
      mainButton=telegramLink('Открыть в Telegram','btn-secondary');
      panel.append(mainButton); return;
    }
    // Existing anonymous/legacy reservations with the matching browser token
    // retain their original release path and confirmation.
    if (!confirming) {
      mainButton=button('Снять бронь','btn-secondary',()=>{
        confirming=true; message.textContent=''; draw(); panel.querySelector('button').focus();
      });
      panel.append(mainButton); return;
    }
    const box=el('div','confirm'); box.setAttribute('role','group');
    const prompt='Снять бронь с '+title+'?';
    box.setAttribute('aria-label',prompt);
    box.append(el('p','confirm-title',prompt));
    const actions=el('div','confirm-tools');
    const accept=button(pending?'Подтверждаю…':'Подтвердить','btn-primary',()=>void submit());
    const cancel=button('Отмена','btn-secondary',cancelConfirm);
    accept.disabled=pending; cancel.disabled=pending;
    actions.append(accept,cancel); box.append(actions); panel.append(box);
  }
  function cancelConfirm() {
    if (!confirming||pending) return;
    confirming=false; draw(); mainButton?.focus();
  }
  async function submit() {
    if (pending||mode!=='mine'||!confirming) return;
    const token=tokenFor(id);
    if (!token) { confirming=false; void refresh(); return; }
    pending=true; ++revision; draw();
    let result=null, note='';
    try {
      const response=await request(path,{
        method:'DELETE',
        headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({token})
      });
      if (response.ok) {
        result={mode:'available',gifted:false,name:''};
        note='Бронь снята.';
      }
    } catch { /* Verify the persisted result before offering another try. */ }
    if (!result) {
      result=await getStatus().catch(()=>({mode:gifted?'gifted':'unavailable',gifted,name:''}));
      note=result.mode==='available'?'Бронь снята.':'Не получилось. Попробуй ещё раз.';
    }
    if (result.mode==='available') clearToken(id);
    confirming=false; pending=false;
    applyStatus(result); draw(); message.textContent=note;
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
function card(item,onGifted) {
  const article=el('article','card');
  if (item.priority===true) article.dataset.priority='true';
  const src=safeURL(item.image,true);
  const back=safeURL(item.backImage,true);
  if (src&&back) {
    const figure=el('figure','flip-figure');
    figure.append(flipDevice(item,src,back));article.append(figure);
  } else if (src) {
    const figure=el('figure',item.photoFit==='contain'?'product-contained':''); const img=el('img');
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
  main.append(el(done?'h3':'h2','',item.title));
  if (item.priority===true&&!done) main.append(el('span','priority-tag','Приоритет'));
  if (string(item.note)) main.append(el('p','card-note',item.note));
  if (Number.isFinite(item.price)&&item.price>0) main.append(el('p','card-note',money.format(item.price)));
  if (canBook) main.append(control(item,badge,onGifted));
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
function mountCatalog(items) {
  const toolbar = $('catalog-tools');
  const chips = $('category-chips');
  const sort = $('catalog-sort');
  const results = $('catalog-result');
  const empty = $('catalog-empty');
  const list = $('list');
  const received = $('received');
  const receivedList = $('received-list');
  const status = $('status');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const playing = new Map();
  const entries = items.map((item, index) => {
    const kind = categoryOf(item);
    const pin = Number.isSafeInteger(item.listPin) && item.listPin > 0 ? item.listPin : Number.MAX_SAFE_INTEGER;
    const entry = {item,kind,index,pin,price:confirmedPrice(item),gifted:item.received===true,node:null,doneNode:null};
    if (entry.gifted) entry.doneNode = card({...item,received:true});
    else {
      entry.node = card(item, gifted => {
        if (entry.gifted === gifted) return;
        entry.gifted = gifted;
        // Keep the original status controller alive; final cards never render a
        // reservation action. A server-confirmed reversal can restore the item.
        if (gifted) {
          entry.node.remove();
          entry.doneNode ||= card({...item,received:true});
        } else entry.doneNode?.remove();
        render(false);
      });
      entry.node.dataset.category = kind;
    }
    return entry;
  });
  const present = new Set(entries.filter(entry=>!entry.gifted).map(entry => entry.kind));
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
  function renderReceived() {
    const done = entries.filter(entry => entry.gifted);
    done.forEach((entry,index) => {
      const node=entry.doneNode ||= card({...entry.item,received:true});
      const current=receivedList.children[index] ?? null;
      if (node!==current) receivedList.insertBefore(node,current);
    });
    received.hidden=!done.length;
    return done.length;
  }
  function render(animate) {
    const ordered = entries.filter(entry=>!entry.gifted&&entry.node).sort(compare);
    for (const [key, button] of controls) button.setAttribute('aria-pressed', String(active === key));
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
    toolbar.hidden = !ordered.length;
    empty.hidden = Boolean(shown)||!ordered.length;
    results.textContent = 'Показано: ' + shown;
    const doneCount=renderReceived();
    status.hidden=Boolean(ordered.length);
    if (!ordered.length) status.textContent=doneCount?'Пока новых желаний нет.':'Пока ничего не добавил.';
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
    mountCatalog(rows.filter(i=>i&&string(i.title)));
  } catch { status.hidden=false; status.textContent='Не получилось загрузить список. Попробуй обновить страницу.'; }
}
function updateVisible() {
  if (!document.hidden) refreshers.forEach(refresh=>void refresh());
}
document.addEventListener('visibilitychange',updateVisible);
window.addEventListener('focus',updateVisible);
window.addEventListener('storage',event=>{ if (event.key?.startsWith('wishlist.reservation.')) updateVisible(); });
setInterval(updateVisible,60000);
void load();
