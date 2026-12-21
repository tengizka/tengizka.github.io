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
const el = (tag, cls, value) => {
  const node=document.createElement(tag); if (cls) node.className=cls;
  if (value !== undefined) node.textContent=value; return node;
};
function card(item) {
  const article=el('article','card');
  const src=safeURL(item.image,true);
  if (src) {
    const figure=el('figure'); const img=el('img'); img.alt=''; img.loading='lazy';
    img.addEventListener('error',()=>figure.remove(),{once:true});
    img.src=src; figure.append(img); article.append(figure);
  }
  article.append(el('h3','',item.title));
  if (typeof item.note==='string' && item.note.trim()) article.append(el('p','',item.note));
  if (Number.isFinite(item.price) && item.price>0) article.append(el('span','price',new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',maximumFractionDigits:0}).format(item.price)));
  const href=safeURL(item.url);
  if (href && item.received!==true) {
    const a=el('a','item-link','Посмотреть ↗'); a.href=href; a.setAttribute('aria-label','Посмотреть: '+item.title);
    article.append(a);
  }
  if (item.received!==true && Array.isArray(item.links)) {
    const group=el('div','item-links');
    group.setAttribute('role','group');
    group.setAttribute('aria-label','Где купить: '+item.title);
    const seen=new Set(href ? [href] : []);
    for (const link of item.links) {
      if (!link || typeof link.label!=='string' || !link.label.trim()) continue;
      const linkHref=safeURL(link.url);
      if (!linkHref || seen.has(linkHref)) continue;
      seen.add(linkHref);
      const a=el('a','item-link',link.label.trim());
      a.href=linkHref;
      const row=el('div'); row.append(a); group.append(row);
    }
    if (group.childElementCount) article.append(group);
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
