'use strict';
// items.json is the source of truth. No client-side publishing or third-party requests.
const id = value => document.getElementById(value);
function safeURL(value, image=false) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, document.baseURI);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    if (image && url.origin !== location.origin) return null;
    return url.href;
  } catch { return null; }
}
const currency = new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',maximumFractionDigits:0});
const money = price => currency.format(price);
const hasPrice = value => Number.isFinite(value) && value > 0;
const text = value => typeof value === 'string' ? value.trim() : '';

const el = (tag, cls, value) => {
  const node=document.createElement(tag); if (cls) node.className=cls;
  if (value !== undefined) node.textContent=value; return node;
};
function offerGroup(kind, heading, entries) {
  const valid = [];
  const seen = new Set();
  for (const offer of Array.isArray(entries) ? entries : []) {
    if (!offer || !text(offer.seller)) continue;
    const href = safeURL(offer.url);
    if (!href || seen.has(href)) continue;
    seen.add(href);
    valid.push({href, seller:text(offer.seller), price:offer.price, city:text(offer.city), condition:text(offer.condition)});
  }
  if (!valid.length) return null;
  const group = el('div','offer-group');
  const label = el('div','offer-heading');
  label.append(el('h4','',heading));
  const prices = valid.map(o=>o.price).filter(hasPrice);
  if (prices.length) {
    const min=Math.min(...prices); const max=Math.max(...prices);
    label.append(el('span','offer-range',min===max ? money(min) : money(min)+'–'+money(max)));
  }
  group.append(label);
  const links=el('ul','offer-list');
  for (const offer of valid) {
    const row=el('li','offer-row');
    const link=el('a','offer-link');
    link.href=offer.href;
    link.append(el('span','offer-seller',offer.seller));
    if (hasPrice(offer.price)) link.append(el('span','offer-price',money(offer.price)));
    const arrow=el('span','offer-arrow','↗');
    arrow.setAttribute('aria-hidden','true');
    link.append(arrow);
    row.append(link);
    const meta=kind==='used' ? [offer.city,offer.condition].filter(Boolean).join(' · ') : '';
    if (meta) row.append(el('p','offer-meta',meta));
    links.append(row);
  }
  group.append(links);
  return group;
}
function purchaseOptions(item) {
  const groups = [
    offerGroup('new','Новые',item.offers?.new),
    offerGroup('used','Б/у',item.offers?.used),
  ].filter(Boolean);
  if (!groups.length) return null;
  const details=el('details','purchase');
  details.append(el('summary','','Где купить'),...groups);
  return details;
}

function card(item) {
  const article=el('article','card');
  const src=safeURL(item.image,true);
  if (src) {
    const figure=el('figure'); const img=el('img'); img.alt=text(item.imageAlt); img.loading='lazy'; img.decoding='async';
    img.addEventListener('error',()=>figure.remove(),{once:true});
    img.src=src; figure.append(img); article.append(figure);
  }
  article.append(el('h3','',item.title));
  if (typeof item.note==='string' && item.note.trim()) article.append(el('p','',item.note));
  if (hasPrice(item.price)) article.append(el('span','price',money(item.price)));
  const href=safeURL(item.url);
  if (href && item.received!==true) {
    const a=el('a','item-link','Посмотреть ↗'); a.href=href; a.setAttribute('aria-label','Посмотреть: '+item.title);
    article.append(a);
  }
  if (item.received!==true) {
    const options=purchaseOptions(item);
    if (options) article.append(options);
  }
  return article;
}
async function load() {
  const state=id('status');
  try {
    const response=await fetch('./items.json',{cache:'no-cache'}); if (!response.ok) throw new Error();
    const rows=await response.json(); if (!Array.isArray(rows)) throw new Error();
    const items=rows.filter(i=>i&&typeof i.title==='string'&&i.title.trim());
    const wishes=items.filter(i=>i.received!==true); const done=items.filter(i=>i.received===true);
    id('counter').textContent=String(wishes.length).padStart(2,'0'); id('counter').hidden=false;
    id('list').append(...wishes.map(card)); id('list').hidden=!wishes.length;
    id('received-list').append(...done.map(card)); id('received').hidden=!done.length;
    if (!wishes.length) state.textContent=done.length?'Пока новых желаний нет.':'Пока ничего не добавил. Как найду что-то классное, оставлю здесь.';
    else state.hidden=true;
  } catch { state.textContent='Не получилось загрузить список. Попробуй обновить страницу.'; }
}
load();
