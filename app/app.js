// App do celular do WIL EVENTOS — agenda, pagamentos, reservas e recibos.
// O PC é quem manda nos eventos: aqui só se consulta e se lança (pagamento e pedido de reserva).
import { firebaseConfig } from './config.js';
import { criarNuvem } from './nuvem.js';
import { derivarChaves, decifrar, cifrar, guardarChave, lerChave, apagarChave } from './cripto.js';
import { gerarReciboPdf } from './recibo.js';

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (v) => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const br = (iso) => (iso || '').slice(0, 10).split('-').reverse().join('/');
const hojeISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

const estado = { nuvem: null, usuario: null, chave: null, empresa: {}, eventos: [], pendentes: [], doCache: false, tela: 'hoje', diaSel: null, mesCal: null, pararEventos: null, pararPendentes: null, precos: null, carregou: false, site: [], siteStatus: {}, pararSite: null, pararStatus: null };

function mostrar(html, titulo = 'WIL EVENTOS', voltar = null, sub = '') {
  $('#tela').innerHTML = html; $('#titulo').textContent = titulo; $('#subtitulo').textContent = sub;
  const b = $('#btnVoltar'); b.classList.toggle('oculto', !voltar); b.onclick = voltar;
  window.scrollTo(0, 0);
}
function aviso(tipo, texto) { return `<div class="aviso ${tipo}">${esc(texto)}</div>`; }
function toast(texto) { document.querySelector('.toast')?.remove(); const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.innerHTML = `<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span>${esc(texto)}</span>`; document.body.appendChild(t); setTimeout(() => t.remove(), 3500); }
function atualizarRede() { $('#estadoRede').textContent = navigator.onLine ? (estado.doCache ? 'atualizando…' : '') : 'sem internet'; }
addEventListener('online', atualizarRede); addEventListener('offline', atualizarRede);

// ---------- Início ----------
async function iniciar() {
  if ('serviceWorker' in navigator && !window.__WIL_NUVEM_FALSA__) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!firebaseConfig && !window.__WIL_NUVEM_FALSA__) { mostrar(`<div class="cartao"><b>App ainda não ligado à nuvem.</b><p>O Weligton vai terminar a configuração do Firebase. Depois disso, é só abrir de novo.</p></div>`); return; }
  try { estado.nuvem = await criarNuvem(firebaseConfig); }
  catch (e) { mostrar(aviso('erro', 'Não foi possível iniciar: ' + e.message)); return; }
  fetch('../agenda.json', { cache: 'no-cache' }).then(r => r.json()).then(a => { estado.precos = window.WilPrecos.normalizar(a.precos); }).catch(() => { estado.precos = window.WilPrecos.normalizar({}); });
  estado.nuvem.aoMudarUsuario(async (u) => {
    estado.usuario = u;
    if (!u) { pararOuvintes(); estado.chave = null; $('#menu').classList.add('oculto'); telaLogin(); return; }
    estado.chave = await lerChave();
    if (!estado.chave) { telaFrase(); return; }
    await comecar();
  });
}
function pararOuvintes() { estado.pararEventos?.(); estado.pararPendentes?.(); estado.pararSite?.(); estado.pararStatus?.(); estado.pararEventos = estado.pararPendentes = estado.pararSite = estado.pararStatus = null; }

function telaLogin(erro = '') {
  mostrar(`<div class="cartao"><h2 style="margin-top:0">Entrar</h2>${erro ? aviso('erro', erro) : ''}
    <label>E-mail</label><input id="email" type="email" autocomplete="username">
    <label>Senha</label><input id="senha" type="password" autocomplete="current-password">
    <button class="btn" id="entrar">Entrar</button></div>`, 'WIL EVENTOS');
  $('#entrar').onclick = async () => {
    $('#entrar').disabled = true;
    try { await estado.nuvem.entrar($('#email').value.trim(), $('#senha').value); }
    catch (e) { telaLogin(/invalid|wrong|not-found|credential/i.test(e.code || e.message) ? 'E-mail ou senha incorretos.' : 'Não foi possível entrar: ' + (e.message || e)); }
  };
}

function telaFrase(erro = '') {
  mostrar(`<div class="cartao"><h2 style="margin-top:0">Frase-chave da empresa</h2>
    <p>Digite a frase-chave uma vez neste celular. Ela abre os nomes, CPFs e telefones, que ficam cifrados na nuvem.</p>${erro ? aviso('erro', erro) : ''}
    <input id="frase" type="password" autocomplete="off" placeholder="Frase-chave"><button class="btn" id="ok">Confirmar</button>
    <button class="btn sec" id="sair">Sair</button></div>`, 'Configurar celular');
  $('#sair').onclick = () => estado.nuvem.sair();
  $('#ok').onclick = async () => {
    $('#ok').disabled = true; $('#ok').textContent = 'Conferindo…';
    try {
      const cfg = await estado.nuvem.lerConfig('cripto');
      if (!cfg) return telaFrase('O computador ainda não foi ligado à nuvem (Administração → Celular).');
      const k = await derivarChaves($('#frase').value, cfg.salt, cfg.iteracoes);
      if (k.verificador !== cfg.verificador) return telaFrase('Frase-chave errada. Confira com o Weligton.');
      await guardarChave(k.aes); estado.chave = k.aes; await comecar();
    } catch (e) { telaFrase('Sem internet para conferir a frase agora. Tente de novo com internet.'); }
  };
}

async function comecar() {
  $('#menu').classList.remove('oculto');
  try { const emp = await estado.nuvem.lerConfig('empresa'); if (emp?.pessoal) estado.empresa = await decifrar(emp.pessoal, estado.chave); } catch (_e) {}
  pararOuvintes();
  estado.pararEventos = estado.nuvem.ouvirEventos(async (docs, doCache) => {
    estado.doCache = !!doCache;
    const abertos = [];
    for (const d of docs) {
      if (d.excluido) continue;
      let p = {}; try { p = d.pessoal ? await decifrar(d.pessoal, estado.chave) : {}; } catch (_e) { p = { cliente: '(não foi possível abrir)' }; }
      abertos.push({ ...d, pessoal: p });
    }
    estado.eventos = abertos.sort((a, b) => String(a.data).localeCompare(String(b.data))); estado.carregou = true;
    atualizarRede(); redesenhar();
  }, (e) => { mostrar(aviso('erro', 'A nuvem recusou o acesso desta conta: ' + (e.message || e))); });
  estado.pararPendentes = estado.nuvem.ouvirLancamentosPendentes((l) => { estado.pendentes = l; redesenhar(); }, () => {});
  ouvirSite();
  if (location.hash === '#nao-chegaram') estado.tela = 'hoje';
  irPara(estado.tela);
}
function redesenhar() { if (['hoje', 'agenda', 'mais'].includes(estado.tela)) irPara(estado.tela); else if (estado.tela.startsWith('evento:')) telaEvento(estado.tela.slice(7)); }

document.querySelectorAll('#menu button').forEach(b => b.onclick = () => irPara(b.dataset.tela));
// 5: esqueleto da tela enquanto os dados chegam da nuvem (em vez de tela vazia)
function esqueleto() {
  const k = '<div class="kpi esq"><i class="e1"></i><i class="e2"></i><i class="e3"></i></div>';
  const l = '<div class="esq-linha"><i class="eq"></i><div><i class="e1"></i><i class="e3"></i></div></div>';
  return `<div class="kpis" aria-hidden="true">${k.repeat(4)}</div><div class="cartao esq" aria-hidden="true"><i class="e2" style="width:45%"></i>${l.repeat(3)}</div><div class="cartao esq" aria-hidden="true"><i class="e2" style="width:40%"></i>${l.repeat(2)}</div><span class="oculto" role="status">Carregando os eventos…</span>`;
}
function irPara(t) {
  estado.tela = t;
  document.querySelectorAll('#menu button').forEach(b => b.classList.toggle('ativo', b.dataset.tela === t));
  if (!estado.carregou && ['hoje', 'agenda', 'mais', 'receber'].includes(t)) { mostrar(esqueleto(), t === 'agenda' ? 'Agenda' : t === 'hoje' ? dataLonga() : 'Mais', null, 'carregando…'); return; }
  ({ hoje: telaHoje, agenda: telaAgenda, lancar: telaLancar, mais: telaMais, reserva: telaReserva, receber: telaMais, conta: telaMais }[t] || telaHoje)();
}

// ---------- Dados derivados ----------
const pendentesDo = (id) => estado.pendentes.filter(p => p.eventoId === id);
function pagamentosDo(ev) {
  const doPc = (ev.pagamentos || []).map(p => ({ ...p, origem: 'pc' }));
  const ids = new Set(doPc.map(p => p.id));
  return [...doPc, ...pendentesDo(ev.id).filter(p => !ids.has('cel_' + p.id)).map(p => ({ ...p, origem: 'celular', pendente: true }))];
}
const pagoDe = (ev) => pagamentosDo(ev).reduce((s, p) => s + Number(p.valor || 0), 0);
const saldoDe = (ev) => Math.max(0, Math.round((Number(ev.total || 0) - pagoDe(ev)) * 100) / 100);
const ativo = (ev) => !/cancel/i.test(ev.status || '');

function cartaoEvento(ev, comMes = false) {
  const d = new Date(ev.data + 'T12:00:00'); const saldo = saldoDe(ev);
  const baixo = comMes ? `${MESES[d.getMonth()].slice(0, 3)}${d.getFullYear() !== new Date().getFullYear() ? '/' + String(d.getFullYear()).slice(2) : ''}` : SEMANA[d.getDay()];
  const selo = /or[cç]amento/i.test(ev.status) ? '<span class="selo orc">Orçamento</span>' : saldo > 0.009 ? `<span class="selo deve">falta ${brl(saldo)}</span>` : '<span class="selo">pago</span>';
  return `<button class="ev" data-ev="${esc(ev.id)}"><div class="dia"><b>${d.getDate()}</b><small>${baixo}</small></div>
    <div class="info"><div class="nome">${esc(ev.pessoal.cliente || 'Cliente')}</div><div class="sub">${esc(ev.horaInicio || '')}${ev.horaFim ? '–' + esc(ev.horaFim) : ''} · ${esc(ev.tipo || ev.status || '')}</div></div>${selo}</button>`;
}
function ligarCartoes() { document.querySelectorAll('[data-ev]').forEach(b => b.onclick = () => { estado.tela = 'evento:' + b.dataset.ev; telaEvento(b.dataset.ev); }); }

// ---------- Telas ----------
const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const vencDe = (ev) => ev.vencimentoSaldo || ev.data || '';
const prim = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const confirmado = (ev) => ativo(ev) && !/or[cç]amento/i.test(ev.status || '');
const foneDe = (ev) => { let d = String(ev.pessoal?.telefone || '').replace(/\D/g, ''); if (d.length >= 10 && d.length <= 11) d = '55' + d; return d; };
function abrirWhats(ev, texto) { location.href = `https://wa.me/${foneDe(ev)}?text=${encodeURIComponent(texto)}`; }
const kpi = (r, v, s, k = '') => `<div class="kpi ${k}"><span>${r}</span><b>${v}</b><small>${esc(s)}</small></div>`;

function dataLonga() { const s = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1); }
function resumoDia(nSemana, nAtraso) { return [nSemana ? `${nSemana} ${nSemana === 1 ? 'evento' : 'eventos'} nesta semana` : 'semana sem eventos', nAtraso ? `${nAtraso} ${nAtraso === 1 ? 'saldo atrasado' : 'saldos atrasados'}` : 'nada atrasado'].join(' · ').replace(/^./, c => c.toUpperCase()); }
// ---------- Orçamentos do site que não chegaram no WhatsApp ----------
const abertosSite = {}; let privadaSite = null;
async function abrirSite(doc) {
  if (abertosSite[doc.id]) return abertosSite[doc.id];
  if (!privadaSite) { const cfg = await estado.nuvem.lerConfig('cripto'); if (!cfg?.privadaSite) return null; privadaSite = await decifrar(cfg.privadaSite, estado.chave); }
  const d = await window.WilCriptoPublica.abrir(doc.pacote, privadaSite);
  return (abertosSite[doc.id] = { codigo: doc.id, data: doc.data, total: doc.total, criadoEm: doc.criadoEm, cliente: d.cliente || 'Cliente', telefone: d.telefone || '', resumo: d.resumo || '' });
}
function ouvirSite() {
  if (!estado.nuvem.ouvirOrcamentosSite || !window.WilAvisos) return;
  const desde = new Date(Date.now() - window.WilAvisos.REGRAS.guardaDias * 86400000).toISOString();
  estado.pararSite = estado.nuvem.ouvirOrcamentosSite(desde, async (docs) => {
    const l = []; for (const d of docs) { try { const a = await abrirSite(d); if (a) l.push(a); } catch (_e) {} }
    estado.site = l; redesenhar();
  }, () => {});
  estado.pararStatus = estado.nuvem.ouvirStatusSite((docs) => { estado.siteStatus = Object.fromEntries(docs.map(d => [d.id, d])); redesenhar(); }, () => {});
}
function siteNaoChegaram() { const agora = Date.now(); return estado.site.filter(o => window.WilAvisos.naoChegou(o, estado.siteStatus[o.codigo], agora)).sort((a, b) => a.criadoEm.localeCompare(b.criadoEm)); }
function haQuanto(iso) { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); if (m < 60) return `há ${m} min`; const h = Math.round(m / 60); if (h < 24) return `há ${h} h`; const d = Math.round(h / 24); return d === 1 ? 'ontem' : `há ${d} dias`; }
function textoChamar(o) { const nome = String(o.cliente || '').split(' ')[0]; return `Oi, ${nome}! Aqui é a Wil, do WIL EVENTOS. Vi que você montou um orçamento no nosso site para o dia ${br(o.data)} (nº ${o.codigo}). Posso te ajudar a garantir a data?`; }
function cartaoSite() {
  const l = siteNaoChegaram(); if (!l.length) return '';
  return `<div class="cartao alerta" id="nao-chegaram"><h2>Orçamentos do site que não chegaram</h2><div class="s">O cliente montou mas não mandou no WhatsApp. Chame e depois toque em "Já falei".</div>
    ${l.map(o => `<div class="site-linha"><div class="info"><b>${esc(o.cliente)}</b><small>${esc(br(o.data))} · ${esc(brl(o.total))} · ${esc(o.codigo)} · feito ${esc(haQuanto(o.criadoEm))}</small></div>
    <div class="bts"><button class="zap" data-zap="${esc(o.codigo)}">Chamar no WhatsApp</button><button class="ok" data-falei="${esc(o.codigo)}">Já falei com o cliente</button></div></div>`).join('')}</div>`;
}
function ligarSite() {
  document.querySelectorAll('[data-zap]').forEach(b => b.onclick = () => { const o = abertosSite[b.dataset.zap]; if (!o) return; let t = String(o.telefone).replace(/\D/g, ''); if (t.length <= 11) t = '55' + t; location.href = `https://wa.me/${t}?text=${encodeURIComponent(textoChamar(o))}`; });
  document.querySelectorAll('[data-falei]').forEach(b => b.onclick = async () => {
    const c = b.dataset.falei; b.disabled = true; b.textContent = 'Salvando…';
    estado.siteStatus[c] = { estado: 'falado' }; try { await estado.nuvem.marcarStatusSite(c, 'falado'); } catch (_e) {}
    toast('Anotado. Os avisos desse orçamento param.'); redesenhar();
  });
}
// Avisos no celular (mesmo com o app fechado). O robô manda; aqui só pedimos a permissão e guardamos o "endereço" do aparelho.
function avisosSuportados() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
function cartaoAvisos(pequeno) {
  if (!avisosSuportados()) return pequeno ? '' : `<div class="cartao"><h2>Avisos no celular</h2><div class="s">Este celular não aceita avisos pelo navegador. No iPhone, adicione o app à Tela de Início e abra por lá.</div></div>`;
  if (Notification.permission === 'granted' && localStorage.getItem('wil-avisos') === 'ok') return pequeno ? '' : `<div class="cartao"><h2>Avisos no celular</h2><div class="linha"><span>Orçamentos que não chegaram</span><b>ligados</b></div><div class="s">${esc(window.WilAvisos?.textoHorario() || '')}, a cada 3 horas, até alguém tocar em "Já falei".</div></div>`;
  if (Notification.permission === 'denied') return pequeno ? '' : `<div class="cartao"><h2>Avisos no celular</h2><div class="s">Os avisos foram bloqueados neste celular. Libere nas configurações do navegador para o site wileventos.com.br.</div></div>`;
  return `<div class="cartao"><h2>Ligar avisos</h2><div class="s">Receba um aviso quando um cliente montar orçamento no site e não mandar no WhatsApp.</div><button class="btn" id="ligarAvisos">Ligar avisos</button></div>`;
}
async function ligarAvisos() {
  const b = $('#ligarAvisos'); if (!b) return;
  b.onclick = async () => {
    b.disabled = true; b.textContent = 'Ligando…';
    try {
      if (await Notification.requestPermission() !== 'granted') { toast('Sem permissão, os avisos não chegam'); return redesenhar(); }
      const cfg = await estado.nuvem.lerConfig('avisos');
      if (!cfg?.chavePublica) { toast('Avisos ainda não estão prontos na nuvem'); return redesenhar(); }
      const reg = await navigator.serviceWorker.ready;
      const pad = '='.repeat((4 - cfg.chavePublica.length % 4) % 4), raw = atob((cfg.chavePublica + pad).replace(/-/g, '+').replace(/_/g, '/'));
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) });
      await estado.nuvem.salvarAvisos(JSON.stringify(sub));
      localStorage.setItem('wil-avisos', 'ok'); toast('Avisos ligados neste celular');
    } catch (e) { toast('Não foi possível ligar os avisos'); }
    redesenhar();
  };
}

function telaHoje() {
  const h = hojeISO(), f7 = somaDias(h, 6), f30 = somaDias(h, 30);
  const semana = estado.eventos.filter(e => confirmado(e) && e.data >= h && e.data <= f7);
  const devem = estado.eventos.filter(e => confirmado(e) && saldoDe(e) > 0.009).sort((a, b) => vencDe(a).localeCompare(vencDe(b)));
  const r30 = devem.filter(e => vencDe(e) >= h && vencDe(e) <= f30), atr = devem.filter(e => vencDe(e) && vencDe(e) < h);
  const orc = estado.eventos.filter(e => ativo(e) && /or[cç]amento/i.test(e.status || '') && e.data >= h);
  const prox = estado.eventos.filter(e => confirmado(e) && (e.dataFim || e.data) >= h).slice(0, 4);
  const soma = (l) => l.reduce((s, e) => s + saldoDe(e), 0);
  const linhaDeve = (ev) => { const v = vencDe(ev), at = v && v < h; return `<div class="deslize" data-deve="${esc(ev.id)}"><div class="acoes"><button class="pg" data-acao="pagar">Registrar<br>pagamento</button><button class="zp" data-acao="zap">WhatsApp</button></div><div class="frente"><button class="ev" data-ev="${esc(ev.id)}"><div class="info"><div class="nome">${esc(ev.pessoal.cliente || 'Cliente')}</div><div class="sub">${at ? 'venceu ' : 'vence '}${br(v).slice(0, 5)}</div></div>${at ? '<span class="selo deve">atrasado</span>' : ''}<b style="font-size:14px;${at ? 'color:var(--verm)' : ''}">${brl(saldoDe(ev))}</b></button></div></div>`; };
  const d = new Date(); const sub = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  mostrar(cartaoSite() + (estado.site.length && siteNaoChegaram().length ? cartaoAvisos(true) : '') + `<div class="kpis">${kpi('Esta semana', `${semana.length} ${semana.length === 1 ? 'evento' : 'eventos'}`, semana.map(e => SEMANA[new Date(e.data + 'T12:00:00').getDay()]).join(', ') || 'semana livre', 'dest')}${kpi('A receber 30 dias', brl(soma(r30)), `${r30.length} ${r30.length === 1 ? 'evento' : 'eventos'}`)}${kpi('Atrasados', brl(soma(atr)), `${atr.length} ${atr.length === 1 ? 'evento' : 'eventos'}`, atr.length ? 'mal' : '')}${kpi('Orçamentos', String(orc.length), orc.length ? 'aguardando resposta' : 'nenhum aberto')}</div>
    <div class="cartao"><h2>Quem ainda deve</h2>${devem.length ? `<div class="lista">${devem.slice(0, 6).map(linhaDeve).join('')}</div><div class="dica">Arraste um nome para a esquerda para cobrar ou registrar pagamento</div>` : '<div class="sub">Ninguém devendo.</div>'}</div>
    <div class="cartao"><h2>Próximos eventos</h2><div class="lista">${prox.map(e => cartaoEvento(e)).join('') || '<div class="sub">Nenhum evento a partir de hoje.</div>'}</div></div>`,
    dataLonga(), null, resumoDia(semana.length, atr.length));
  ligarCartoes(); ligarDeslize(); ligarSite(); ligarAvisos();
  if (location.hash === '#nao-chegaram') { $('#nao-chegaram')?.scrollIntoView(); history.replaceState(null, '', location.pathname); }
}
function ligarDeslize() {
  document.querySelectorAll('.deslize').forEach(el => {
    const fr = el.querySelector('.frente'); let x0 = null, dx = 0, aberto = false, moveu = false;
    const por = (v) => { fr.style.transform = `translateX(${v}px)`; };
    fr.addEventListener('pointerdown', e => { x0 = e.clientX; dx = 0; moveu = false; fr.style.transition = 'none'; });
    fr.addEventListener('pointermove', e => { if (x0 === null) return; dx = e.clientX - x0; if (Math.abs(dx) > 8) moveu = true; por(Math.min(0, Math.max(-192, (aberto ? -192 : 0) + dx))); });
    const fim = () => { if (x0 === null) return; fr.style.transition = ''; const alvo = (aberto ? -192 : 0) + dx; aberto = alvo < -70; por(aberto ? -192 : 0); x0 = null; };
    fr.addEventListener('pointerup', fim); fr.addEventListener('pointercancel', fim); fr.addEventListener('pointerleave', fim);
    fr.addEventListener('click', e => { if (moveu || aberto) { e.stopPropagation(); e.preventDefault(); if (aberto && !moveu) { aberto = false; por(0); } } }, true);
    el.querySelectorAll('[data-acao]').forEach(b => b.onclick = () => {
      const ev = estado.eventos.find(x => x.id === el.dataset.deve); if (!ev) return;
      if (b.dataset.acao === 'pagar') { estado.tela = 'evento:' + ev.id; telaPagar(ev.id); return; }
      const v = vencDe(ev), at = v && v < hojeISO();
      abrirWhats(ev, `Olá, ${prim(ev.pessoal.cliente)}! Tudo bem? 😊\n\n${at ? `O saldo de ${brl(saldoDe(ev))} do seu evento (${br(ev.data)}) venceu em ${br(v)}. Pode me confirmar o pagamento, por favor?` : `Passando para lembrar que o saldo de ${brl(saldoDe(ev))} do seu evento em ${br(ev.data)} vence em ${br(v)}.`}\n\nQualquer dúvida estou à disposição.\nWIL EVENTOS`);
    });
  });
}

function telaAgenda() {
  const h = hojeISO(); if (!estado.mesCal) estado.mesCal = h.slice(0, 7); if (!estado.diaSel) estado.diaSel = h;
  const [y, m] = estado.mesCal.split('-').map(Number); const primeiro = new Date(y, m - 1, 1).getDay(); const nDias = new Date(y, m, 0).getDate();
  const doDia = (iso) => estado.eventos.filter(e => ativo(e) && iso >= e.data && iso <= (e.dataFim || e.data));
  const cor = (ev) => /or[cç]amento/i.test(ev.status || '') ? '#8aa197' : saldoDe(ev) > 0.009 ? '#b42318' : '#005335';
  let cel = '';
  for (let i = 0; i < primeiro; i++) cel += '<span></span>';
  for (let d = 1; d <= nDias; d++) { const iso = `${estado.mesCal}-${String(d).padStart(2, '0')}`; const evs = doDia(iso);
    cel += `<button data-dia="${iso}" class="${iso === estado.diaSel ? 'sel' : ''} ${iso === h ? 'hj' : ''}" aria-label="${d}${evs.length ? ', ' + evs.length + ' evento(s)' : ''}">${d}<i style="background:${evs.length ? cor(evs[0]) : 'transparent'}"></i></button>`; }
  const evsSel = doDia(estado.diaSel); const dSel = new Date(estado.diaSel + 'T12:00:00');
  mostrar(`<div class="cartao"><div class="navmes"><button id="mAnt" aria-label="Mês anterior">‹</button><b>${MESES[m - 1].charAt(0).toUpperCase() + MESES[m - 1].slice(1)} ${y}</b><button id="mProx" aria-label="Próximo mês">›</button></div>
    <div class="cal">${SEMANA.map(s => `<span class="sem">${s.charAt(0).toUpperCase()}</span>`).join('')}${cel}</div>
    <div class="sub" style="display:flex;gap:14px;margin-top:10px"><span><i style="display:inline-block;width:8px;height:8px;border-radius:4px;background:#005335"></i> pago</span><span><i style="display:inline-block;width:8px;height:8px;border-radius:4px;background:#b42318"></i> falta pagar</span><span><i style="display:inline-block;width:8px;height:8px;border-radius:4px;background:#8aa197"></i> orçamento</span></div></div>
    <div class="cartao"><h2>${SEMANA[dSel.getDay()].charAt(0).toUpperCase() + SEMANA[dSel.getDay()].slice(1)}, ${dSel.getDate()} de ${MESES[dSel.getMonth()]}</h2><div class="lista">${evsSel.map(e => cartaoEvento(e)).join('') || '<div class="sub">Dia livre.</div>'}</div></div>
    <button class="btn sec" id="novoOrc">Fazer orçamento para outra data</button>`, 'Agenda', null, 'Toque num dia para ver os eventos');
  const mudar = (n) => { const d = new Date(y, m - 1 + n, 1); estado.mesCal = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; telaAgenda(); };
  $('#mAnt').onclick = () => mudar(-1); $('#mProx').onclick = () => mudar(1);
  document.querySelectorAll('[data-dia]').forEach(b => b.onclick = () => { estado.diaSel = b.dataset.dia; telaAgenda(); });
  $('#novoOrc').onclick = () => abrirOrcamento();
  ligarCartoes();
}

function abrirOrcamento() { location.href = '../orcamento/?app=1'; }
function telaLancar() {
  const op = (id, ic, t, s) => `<button class="op" id="${id}"><span class="ic"><svg viewBox="0 0 24 24">${ic}</svg></span><span><b>${t}</b><small>${s}</small></span></button>`;
  mostrar(op('lancOrc', '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 13h6M9 17h4"/>', 'Orçamento', 'Monta o orçamento, manda o PDF ao cliente e já salva no sistema')
    + op('lancPag', '<path d="M3 7h18v10H3z"/><circle cx="12" cy="12" r="2.5"/>', 'Pagamento', 'Registra um valor recebido de um cliente')
    + op('lancCodigo', '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 'Orçamento do site', 'O cliente mandou um número WIL-…? Digite aqui')
    + op('lancReserva', '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M12 13v5M9.5 15.5h5"/>', 'Reserva rápida', 'Só a data e o cliente, sem PDF'), 'Lançar', null, 'O que você quer lançar?');
  $('#lancOrc').onclick = abrirOrcamento;
  $('#lancReserva').onclick = () => { estado.tela = 'reserva'; telaReserva(); };
  $('#lancCodigo').onclick = () => telaCodigo();
  $('#lancPag').onclick = () => {
    const l = estado.eventos.filter(e => confirmado(e) && saldoDe(e) > 0.009).sort((a, b) => vencDe(a).localeCompare(vencDe(b)));
    mostrar(`<div class="cartao"><h2>De quem é o pagamento?</h2><div class="lista">${l.map(e => cartaoEvento(e, true)).join('') || '<div class="sub">Ninguém devendo.</div>'}</div></div>`, 'Pagamento', () => irPara('lancar'), 'Escolha o evento');
    document.querySelectorAll('[data-ev]').forEach(b => b.onclick = () => { estado.tela = 'evento:' + b.dataset.ev; telaPagar(b.dataset.ev); });
  };
}

function telaCodigo(erro = '') {
  mostrar(`${erro ? aviso('erro', erro) : ''}<div class="cartao"><h2>Orçamento feito pelo cliente</h2><div class="s">Digite o número que o cliente mandou no WhatsApp</div>
    <input id="codigo" maxlength="12" placeholder="WIL-7K3QM" autocomplete="off" style="text-transform:uppercase;font-size:20px;letter-spacing:.06em">
    <button class="btn" id="buscar">Buscar</button></div>`, 'Orçamento do site', () => irPara('lancar'), 'Ele vai para o computador já preenchido');
  $('#buscar').onclick = async () => {
    const codigo = window.WilCriptoPublica.normalizarCodigo($('#codigo').value);
    if (!codigo) return telaCodigo('Confira o número: ele tem o formato WIL-7K3QM.');
    $('#buscar').disabled = true; $('#buscar').textContent = 'Buscando…';
    try {
      const doc = await estado.nuvem.lerOrcamentoSite(codigo);
      if (!doc) return telaCodigo(`Não encontrei o orçamento ${codigo}. Confira as letras com o cliente.`);
      const cfg = await estado.nuvem.lerConfig('cripto');
      if (!cfg?.privadaSite) return telaCodigo('O computador ainda não criou a chave do site. Abra o sistema no computador uma vez com internet.');
      const privada = await decifrar(cfg.privadaSite, estado.chave);
      const d = await window.WilCriptoPublica.abrir(doc.pacote, privada);
      const linhas = String(d.resumo || '').split('\n').filter(l => /^(Data|Início|Término|Tipo de evento|Adicional|Total):/.test(l));
      mostrar(`<div class="cartao"><h2>${esc(d.cliente || 'Cliente')}</h2><div class="s">Orçamento ${esc(codigo)} · ${esc(d.telefone || '')}</div>${linhas.map(l => { const [a, ...b] = l.split(':'); return `<div class="linha"><span>${esc(a)}</span><b>${esc(b.join(':').trim())}</b></div>`; }).join('')}</div>
        <button class="btn" id="mandar">Mandar para o sistema</button><button class="btn sec" id="zapCli">Responder no WhatsApp</button>`, 'Orçamento ' + codigo, () => telaCodigo(), 'Confira e mande para o computador');
      $('#zapCli').onclick = () => { let t = String(d.telefone || '').replace(/\D/g, ''); if (t.length <= 11) t = '55' + t; location.href = `https://wa.me/${t}?text=${encodeURIComponent(`Olá, ${String(d.cliente || '').split(' ')[0]}! Recebi seu orçamento ${codigo}. 😊`)}`; };
      $('#mandar').onclick = async () => {
        const pessoal = await cifrar({ cliente: d.cliente, telefone: d.telefone, resumo: d.resumo }, estado.chave);
        const r = estado.nuvem.pedirReserva({ tipo: 'orcamento', numeroOrcamento: codigo, data: doc.data, total: doc.total, pessoal });
        r.enviado?.catch?.(() => {});
        try { estado.nuvem.marcarStatusSite?.(codigo, 'recebido')?.catch?.(() => {}); } catch (_e) {}
        toast(`Orçamento ${codigo} enviado ao sistema`); irPara('hoje');
      };
    } catch (e) { telaCodigo('Não foi possível abrir o orçamento: ' + (e.message || e)); }
  };
}

function telaMais() {
  const lista = estado.eventos.filter(e => confirmado(e) && saldoDe(e) > 0.009);
  const total = lista.reduce((s, e) => s + saldoDe(e), 0);
  mostrar(`<div class="cartao"><h2>A receber</h2><div class="linha"><span>Total a receber</span><b>${brl(total)}</b></div><div class="linha"><span>Eventos</span><b>${lista.length}</b></div></div>
    <div class="cartao"><div class="lista">${lista.map(e => cartaoEvento(e, true)).join('') || '<div class="sub">Nada a receber.</div>'}</div></div>
    <div class="cartao"><h2>Conta</h2><div class="linha"><span>Conta</span><b>${esc(estado.usuario?.email || '')}</b></div>
    <div class="linha"><span>Eventos no celular</span><b>${estado.eventos.length}</b></div>
    <div class="linha"><span>Pagamentos esperando o PC</span><b>${estado.pendentes.length}</b></div></div>
    ${cartaoAvisos(false)}
    <button class="btn sec" id="esquecer">Esquecer a frase-chave neste celular</button>
    <button class="btn sec" id="sair">Sair</button>`, 'Mais', null, 'A receber e sua conta');
  ligarCartoes(); ligarAvisos();
  $('#sair').onclick = async () => { await apagarChave(); estado.nuvem.sair(); };
  $('#esquecer').onclick = async () => { await apagarChave(); estado.chave = null; pararOuvintes(); telaFrase(); };
}

function telaEvento(id) {
  const ev = estado.eventos.find(e => e.id === id);
  if (!ev) { irPara('hoje'); return; }
  const pags = pagamentosDo(ev), saldo = saldoDe(ev), p = ev.pessoal;
  const tel = foneDe(ev);
  mostrar(`<div class="kpis">${kpi('Pago', brl(pagoDe(ev)), `de ${brl(ev.total)} do contrato`)}${saldo > 0.009 ? kpi('Falta pagar', brl(saldo), vencDe(ev) ? 'vence ' + br(vencDe(ev)).slice(0, 5) : 'sem prazo', 'mal') : kpi('Situação', 'Quitado', 'nada pendente')}</div>
    ${saldo > 0.009 ? '<button class="btn" id="pagar" style="margin-top:0">+ Lançar pagamento</button>' : ''}
    <div class="btns2"><button class="btn sec" id="recibo">Recibo</button><button class="btn sec" id="zap" ${tel ? '' : 'disabled'}>WhatsApp</button></div>
    <div class="cartao"><h2>Pagamentos</h2>${pags.length ? pags.sort((a, b) => String(a.data).localeCompare(String(b.data))).map(x => `<div class="linha"><span><b>${br(x.data)}</b><br><span class="sub">${esc(x.forma || 'forma não informada')}${x.pendente ? ' · lançado no celular' : ''}</span></span><b>${brl(x.valor)}</b></div>`).join('') : '<div class="sub">Nenhum pagamento.</div>'}</div>
    <div class="cartao"><h2>Contrato e cliente</h2><div class="linha"><span>Contrato</span><b>${ev.contratoAssinado ? 'assinado' : 'não assinado'}</b></div>${p.telefone ? `<div class="linha"><span>Telefone</span><b>${esc(p.telefone)}</b></div>` : ''}${p.cpf ? `<div class="linha"><span>CPF</span><b>${esc(p.cpf)}</b></div>` : ''}</div>`,
    p.cliente || 'Cliente', () => irPara('hoje'), `${ev.tipo || ''} · ${br(ev.data).slice(0, 5)}${ev.dataFim ? ' até ' + br(ev.dataFim).slice(0, 5) : ''} ${ev.horaInicio || ''}${ev.horaFim ? '–' + ev.horaFim : ''}`);
  $('#pagar') && ($('#pagar').onclick = () => telaPagar(id));
  $('#recibo').onclick = () => enviarRecibo(ev);
  $('#zap').onclick = () => { if (tel) location.href = `https://wa.me/${tel}`; };
}

function telaPagar(id, erro = '') {
  const ev = estado.eventos.find(e => e.id === id); const saldo = saldoDe(ev);
  mostrar(`<div class="cartao"><b>${esc(ev.pessoal.cliente || '')}</b><div class="sub">Evento ${br(ev.data)} · falta ${brl(saldo)}</div></div>${erro ? aviso('erro', erro) : ''}
    <div class="cartao"><label>Valor recebido</label><input id="valor" inputmode="decimal" placeholder="0,00">
    <label>Data do pagamento</label><input id="data" type="date" value="${hojeISO()}">
    <label>Forma</label><select id="forma"><option>Pix</option><option>Dinheiro</option><option>Cartão</option><option>Transferência</option></select>
    <button class="btn" id="salvar">Lançar</button></div>`, 'Lançar pagamento', () => telaEvento(id), ev.pessoal.cliente || '');
  $('#salvar').onclick = () => {
    const valor = Math.round(Number(String($('#valor').value).replace(/\./g, '').replace(',', '.')) * 100) / 100;
    const data = $('#data').value;
    if (!(valor > 0)) return telaPagar(id, 'Informe o valor.');
    if (valor > saldo + 0.009) return telaPagar(id, `O valor passa do que falta (${brl(saldo)}).`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data > hojeISO()) return telaPagar(id, 'Informe uma data válida (não pode ser no futuro).');
    const r = estado.nuvem.lancarPagamento({ eventoId: id, valor, data, forma: $('#forma').value });
    estado.pendentes = [...estado.pendentes, { id: r.id, eventoId: id, valor, data, forma: $('#forma').value, importado: false }];
    r.enviado?.catch?.(() => {});
    telaEvento(id);
    $('#tela').insertAdjacentHTML('afterbegin', aviso('ok', navigator.onLine ? 'Pagamento lançado. O computador registra no sistema na próxima sincronização.' : 'Pagamento guardado no celular. Será enviado quando houver internet.'));
    toast(`Pagamento de ${brl(valor)} lançado`);
  };
}

async function enviarRecibo(ev) {
  try {
    const pags = pagamentosDo(ev).map(p => ({ data: p.data, valor: p.valor, forma: p.forma }));
    const r = gerarReciboPdf({ evento: ev, pessoal: ev.pessoal, pagamentos: pags, empresa: estado.empresa });
    const arquivo = new File([r.blob], r.nome, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [arquivo] })) await navigator.share({ files: [arquivo], title: r.nome });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(r.blob); a.download = r.nome; a.click(); }
  } catch (e) { if (e?.name !== 'AbortError') alert('Não foi possível gerar o recibo: ' + (e.message || e)); }
}

function telaReserva(erro = '', valores = {}) {
  const P = estado.precos || window.WilPrecos.normalizar({});
  const horas = []; for (let h = P.limiteInicio; h <= P.limiteFim; h++) horas.push(h);
  const opc = (sel) => horas.map(h => `<option value="${h}" ${h === sel ? 'selected' : ''}>${window.WilPrecos.hh(h)}</option>`).join('');
  const ini = valores.ini ?? P.atalhos[0]?.ini ?? 9, fim = valores.fim ?? P.atalhos[0]?.fim ?? 19;
  mostrar(`${erro ? aviso('erro', erro) : ''}<div class="cartao"><label>Data</label><input id="data" type="date" min="${hojeISO()}" value="${esc(valores.data || '')}">
    <div class="grade2"><div><label>Início</label><select id="ini">${opc(ini)}</select></div><div><label>Término</label><select id="fim">${opc(fim)}</select></div></div>
    <div id="valorReserva" class="aviso ok"></div>
    <label>Nome do cliente</label><input id="cliente" value="${esc(valores.cliente || '')}">
    <label>Telefone (WhatsApp)</label><input id="telefone" inputmode="tel" value="${esc(valores.telefone || '')}">
    <label>CPF (opcional)</label><input id="cpf" inputmode="numeric" value="${esc(valores.cpf || '')}">
    <label>Observações</label><textarea id="obs" rows="3" maxlength="300">${esc(valores.obs || '')}</textarea>
    <button class="btn" id="enviar">Enviar para o computador</button></div>`, 'Reserva rápida', () => irPara('lancar'), 'Vira Orçamento no computador');
  const calc = () => { const a = Number($('#ini').value), b = Number($('#fim').value); const box = $('#valorReserva');
    if (b - a < P.duracaoMinima) { box.className = 'aviso erro'; box.textContent = `Mínimo de ${P.duracaoMinima} horas.`; return null; }
    const r = window.WilPrecos.calcular(P, a, b); box.className = 'aviso ok'; box.textContent = `${r.horas} horas · ${window.WilPrecos.brl(r.total)}`; return r; };
  $('#ini').onchange = $('#fim').onchange = calc; calc();
  $('#enviar').onclick = async () => {
    const v = { data: $('#data').value, ini: Number($('#ini').value), fim: Number($('#fim').value), cliente: $('#cliente').value.trim(), telefone: $('#telefone').value.trim(), cpf: $('#cpf').value.trim(), obs: $('#obs').value.trim() };
    const r = calc();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.data) || v.data < hojeISO()) return telaReserva('Escolha a data.', v);
    if (!r) return telaReserva(`Mínimo de ${P.duracaoMinima} horas.`, v);
    if (v.cliente.length < 3) return telaReserva('Informe o nome do cliente.', v);
    if (String(v.telefone).replace(/\D/g, '').length < 10) return telaReserva('Informe o telefone com DDD.', v);
    const ocupado = estado.eventos.find(e => ativo(e) && !/or[cç]amento/i.test(e.status) && v.data >= e.data && v.data <= (e.dataFim || e.data));
    if (ocupado && !confirm(`Atenção: ${br(v.data)} já tem evento confirmado. Enviar mesmo assim?`)) return;
    const pessoal = await cifrar({ cliente: v.cliente, telefone: v.telefone, cpf: v.cpf, obs: v.obs }, estado.chave);
    const env = estado.nuvem.pedirReserva({ data: v.data, horaInicio: window.WilPrecos.hhmm(v.ini), horaFim: window.WilPrecos.hhmm(v.fim), total: r.total, pessoal });
    env.enviado?.catch?.(() => {});
    mostrar(aviso('ok', `Reserva de ${v.cliente} para ${br(v.data)} enviada. No computador, ela aparece em Administração → Celular para virar Orçamento.`) + '<button class="btn" id="outra">Fazer outra</button>', 'Nova reserva');
    $('#outra').onclick = () => telaReserva();
  };
}

iniciar();
