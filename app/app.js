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

const estado = { nuvem: null, usuario: null, chave: null, empresa: {}, eventos: [], pendentes: [], doCache: false, tela: 'agenda', pararEventos: null, pararPendentes: null, precos: null };

function mostrar(html, titulo = 'WIL EVENTOS', voltar = null) {
  $('#tela').innerHTML = html; $('#titulo').textContent = titulo;
  const b = $('#btnVoltar'); b.classList.toggle('oculto', !voltar); b.onclick = voltar;
  window.scrollTo(0, 0);
}
function aviso(tipo, texto) { return `<div class="aviso ${tipo}">${esc(texto)}</div>`; }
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
function pararOuvintes() { estado.pararEventos?.(); estado.pararPendentes?.(); estado.pararEventos = estado.pararPendentes = null; }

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
    estado.eventos = abertos.sort((a, b) => String(a.data).localeCompare(String(b.data)));
    atualizarRede(); redesenhar();
  }, (e) => { mostrar(aviso('erro', 'A nuvem recusou o acesso desta conta: ' + (e.message || e))); });
  estado.pararPendentes = estado.nuvem.ouvirLancamentosPendentes((l) => { estado.pendentes = l; redesenhar(); }, () => {});
  irPara(estado.tela);
}
function redesenhar() { if (['agenda', 'receber'].includes(estado.tela)) irPara(estado.tela); else if (estado.tela.startsWith('evento:')) telaEvento(estado.tela.slice(7)); }

document.querySelectorAll('#menu button').forEach(b => b.onclick = () => irPara(b.dataset.tela));
function irPara(t) {
  estado.tela = t;
  document.querySelectorAll('#menu button').forEach(b => b.classList.toggle('ativo', b.dataset.tela === t));
  ({ agenda: telaAgenda, receber: telaReceber, reserva: telaReserva, conta: telaConta }[t] || telaAgenda)();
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
function telaAgenda() {
  const hoje = hojeISO();
  const futuros = estado.eventos.filter(e => ativo(e) && (e.dataFim || e.data) >= hoje);
  if (!futuros.length) { mostrar(`<div class="cartao">Nenhum evento a partir de hoje.</div>`, 'Agenda'); return; }
  let html = '', mesAtual = '';
  for (const ev of futuros) {
    const m = ev.data.slice(0, 7);
    if (m !== mesAtual) { mesAtual = m; html += `<div class="mes">${MESES[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}</div>`; }
    html += cartaoEvento(ev);
  }
  mostrar(html, 'Agenda'); ligarCartoes();
}

function telaReceber() {
  const lista = estado.eventos.filter(e => ativo(e) && !/or[cç]amento/i.test(e.status) && saldoDe(e) > 0.009);
  const total = lista.reduce((s, e) => s + saldoDe(e), 0);
  mostrar(`<div class="cartao"><div class="linha"><span>Total a receber</span><b>${brl(total)}</b></div><div class="linha"><span>Eventos</span><b>${lista.length}</b></div></div>` + (lista.map(e => cartaoEvento(e, true)).join('') || '<div class="cartao">Nada a receber.</div>'), 'A receber');
  ligarCartoes();
}

function telaEvento(id) {
  const ev = estado.eventos.find(e => e.id === id);
  if (!ev) { irPara('agenda'); return; }
  const pags = pagamentosDo(ev), saldo = saldoDe(ev), p = ev.pessoal;
  const tel = String(p.telefone || '').replace(/\D/g, '');
  mostrar(`<div class="cartao"><h2 style="margin:0 0 6px">${esc(p.cliente || 'Cliente')}</h2>
      <div class="sub">${br(ev.data)}${ev.dataFim ? ' até ' + br(ev.dataFim) : ''} · ${esc(ev.horaInicio || '')}${ev.horaFim ? '–' + esc(ev.horaFim) : ''}</div>
      <div class="sub">${esc(ev.tipo || '')} · ${esc(ev.status || '')}${ev.contratoAssinado ? ' · contrato assinado' : ''}</div></div>
    <div class="cartao"><div class="linha"><span>Total</span><b>${brl(ev.total)}</b></div><div class="linha"><span>Pago</span><b>${brl(pagoDe(ev))}</b></div><div class="linha"><span>Falta</span><b>${brl(saldo)}</b></div></div>
    <div class="cartao"><b>Pagamentos</b>${pags.length ? pags.sort((a, b) => String(a.data).localeCompare(String(b.data))).map(x => `<div class="linha"><span>${br(x.data)}${x.forma ? ' · ' + esc(x.forma) : ''}${x.pendente ? ' <small>(lançado no celular)</small>' : ''}</span><b>${brl(x.valor)}</b></div>`).join('') : '<p>Nenhum pagamento.</p>'}</div>
    ${p.telefone ? `<div class="cartao"><div class="linha"><span>Telefone</span><b>${esc(p.telefone)}</b></div>${p.cpf ? `<div class="linha"><span>CPF</span><b>${esc(p.cpf)}</b></div>` : ''}</div>` : ''}
    ${saldo > 0.009 ? '<button class="btn" id="pagar">Lançar pagamento</button>' : ''}
    <button class="btn sec" id="recibo">Recibo em PDF</button>
    ${tel ? `<button class="btn sec" id="zap">Abrir conversa no WhatsApp</button>` : ''}`, 'Evento', () => irPara('agenda'));
  $('#pagar') && ($('#pagar').onclick = () => telaPagar(id));
  $('#recibo').onclick = () => enviarRecibo(ev);
  $('#zap') && ($('#zap').onclick = () => { location.href = `https://wa.me/${tel.length <= 11 ? '55' + tel : tel}`; });
}

function telaPagar(id, erro = '') {
  const ev = estado.eventos.find(e => e.id === id); const saldo = saldoDe(ev);
  mostrar(`<div class="cartao"><b>${esc(ev.pessoal.cliente || '')}</b><div class="sub">Evento ${br(ev.data)} · falta ${brl(saldo)}</div></div>${erro ? aviso('erro', erro) : ''}
    <div class="cartao"><label>Valor recebido</label><input id="valor" inputmode="decimal" placeholder="0,00">
    <label>Data do pagamento</label><input id="data" type="date" value="${hojeISO()}">
    <label>Forma</label><select id="forma"><option>Pix</option><option>Dinheiro</option><option>Cartão</option><option>Transferência</option></select>
    <button class="btn" id="salvar">Lançar</button></div>`, 'Lançar pagamento', () => telaEvento(id));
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
    <button class="btn" id="enviar">Enviar para o computador</button></div>`, 'Nova reserva');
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

function telaConta() {
  mostrar(`<div class="cartao"><div class="linha"><span>Conta</span><b>${esc(estado.usuario?.email || '')}</b></div>
    <div class="linha"><span>Eventos no celular</span><b>${estado.eventos.length}</b></div>
    <div class="linha"><span>Pagamentos esperando o PC</span><b>${estado.pendentes.length}</b></div></div>
    <button class="btn sec" id="esquecer">Esquecer a frase-chave neste celular</button>
    <button class="btn sec" id="sair">Sair</button>`, 'Conta');
  $('#sair').onclick = async () => { await apagarChave(); estado.nuvem.sair(); };
  $('#esquecer').onclick = async () => { await apagarChave(); estado.chave = null; pararOuvintes(); telaFrase(); };
}

iniciar();
