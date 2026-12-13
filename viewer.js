'use strict';
const form = document.querySelector('#unlock');
const password = document.querySelector('#password');
const message = document.querySelector('#status');
const report = document.querySelector('#report');
const controls = document.querySelector('#controls');
const png = document.querySelector('#png');
const has = (asset) => Object.prototype.hasOwnProperty.call(files, asset);
let files;
let active;
let pending = false;
class ViewerError extends Error {}

async function openBundle(secret) {
  if (!window.isSecureContext || !window.crypto || !window.crypto.subtle) {
    throw new ViewerError('Откройте HTTPS-ссылку в Safari или Chrome.');
  }
  let raw;
  try {
    const response = await fetch('reports.bin', {cache:'no-store', credentials:'omit', redirect:'error'});
    if (!response.ok) throw new Error();
    raw = new Uint8Array(await response.arrayBuffer());
  } catch {
    throw new ViewerError('Не удалось загрузить архив. Проверьте подключение и попробуйте ещё раз.');
  }
  if (raw.length < 49 || new TextDecoder().decode(raw.slice(0,4)) !== 'RPT1') {
    throw new ViewerError('Архив загружен не полностью. Обновите страницу и попробуйте ещё раз.');
  }
  const text = new TextEncoder();
  const material = await crypto.subtle.importKey('raw',text.encode(secret),'PBKDF2',false,['deriveKey']);
  const key = await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:raw.slice(4,20),iterations:600000},
    material,{name:'AES-GCM',length:256},false,['decrypt']);
  let clear;
  try {
    clear = await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(20,32),
      additionalData:text.encode('report-bundle:v1')},key,raw.slice(32));
  } catch (error) {
    if (error.name !== 'OperationError') throw error;
    throw new ViewerError('Пароль не подошёл. Скопируйте его целиком и проверьте регистр.');
  }
  return JSON.parse(new TextDecoder().decode(clear));
}

function route() {
  const requested = location.hash.slice(1);
  return /^(daily|weekly)\/(latest|\d{4}-\d{2}-\d{2})$/.test(requested) ? requested : '';
}

function show() {
  if (!files) return;
  active = route();
  const page = active ? active + '/index.html' : 'index.html';
  const html = has(page) ? files[page] : '<p>За эту дату отчёт недоступен.</p>';
  const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">';
  report.srcdoc = policy + html;
  png.hidden = !active || !has(active+'/summary.png');
}

function download() {
  const encoded = files?.[active+'/summary.png'];
  if (!encoded) return;
  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(encoded), c=>c.charCodeAt(0))],{type:'image/png'}));
  const link = document.createElement('a');
  link.href=url;
  link.download='MAMU-'+active.replace('/','-')+'.png';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

form.addEventListener('submit',async event=>{
  event.preventDefault();
  if (pending) return;
  pending=true;
  const candidate=password.value.trim();
  password.value='';
  message.textContent='Проверяю пароль…';
  try {
    files=await openBundle(candidate);
    show();
    form.hidden=true;
    report.hidden=false;
    controls.hidden=false;
    message.textContent='';
  } catch (error) {
    files=undefined;
    message.textContent=error instanceof ViewerError ? error.message : 'Не удалось открыть архив в этом браузере. Попробуйте Safari или Chrome.';
  } finally {
    pending=false;
  }
});

report.addEventListener('load',()=>{
  const doc=report.contentDocument;
  if (!doc?.body || !files) return;
  report.height=doc.body.scrollHeight+24;
  doc.addEventListener('click',event=>{
    const href=event.target.closest('a')?.getAttribute('href');
    if (!href) return;
    event.preventDefault();
    if (href==='summary.png') download();
    else if (href==='/') location.hash='';
    else if (/^\/(daily|weekly)\/(latest|\d{4}-\d{2}-\d{2})\/$/.test(href)) location.hash=href.slice(1,-1);
  });
});
window.addEventListener('hashchange',show);
window.addEventListener('resize',()=>{if(files && report.contentDocument?.body) report.height=report.contentDocument.body.scrollHeight+24;});
document.querySelector('#archive').onclick=()=>{location.hash='';};
document.querySelector('#lock').onclick=()=>location.reload();
png.onclick=download;
