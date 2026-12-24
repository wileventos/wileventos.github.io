// Regras dos avisos de "orçamento do site que não chegou no WhatsApp".
// Usado pelo app do celular (lista) e pelo robô que manda os avisos (GitHub Actions): mesma regra nos dois.
(function (global) {
  var REGRAS = {
    esperaHoras: 3,              // depois de quantas horas sem chegar o orçamento vira aviso
    repetirHoras: 3,             // de quanto em quanto tempo o aviso se repete
    dias: [1, 2, 3, 4, 5, 6],    // horário comercial: 0 = domingo … 6 = sábado
    abre: 8, fecha: 18,          // das 8h às 18h
    fusoHoras: -3,               // Teresina (sem horário de verão)
    guardaDias: 30               // a lista olha os orçamentos dos últimos 30 dias
  };
  var H = 3600000;
  function ms(iso) { var t = Date.parse(iso || ''); return isNaN(t) ? 0 : t; }
  function horaLocal(agora) { var d = new Date(agora + REGRAS.fusoHoras * H); return { dia: d.getUTCDay(), hora: d.getUTCHours() + d.getUTCMinutes() / 60 }; }
  function emHorarioComercial(agora) { var l = horaLocal(agora); return REGRAS.dias.indexOf(l.dia) >= 0 && l.hora >= REGRAS.abre && l.hora < REGRAS.fecha; }
  // Não chegou: ninguém marcou como recebido/falado e já passou o tempo de espera.
  function naoChegou(orc, status, agora) {
    if (status && status.estado) return false;
    var t = ms(orc && orc.criadoEm);
    return t > 0 && agora - t >= REGRAS.esperaHoras * H && agora - t <= REGRAS.guardaDias * 24 * H;
  }
  // Avisar agora: não chegou, é horário comercial e o último aviso foi há 3h ou mais (com 15 min de folga para o relógio do robô).
  function deveAvisar(orc, status, agora) {
    if (!naoChegou(orc, status, agora) || !emHorarioComercial(agora)) return false;
    var ult = ms(status && status.ultimoAviso);
    return !ult || agora - ult >= REGRAS.repetirHoras * H - 15 * 60000;
  }
  function textoHorario() { var n = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']; return n[REGRAS.dias[0]] + ' a ' + n[REGRAS.dias[REGRAS.dias.length - 1]] + ', das ' + REGRAS.abre + 'h às ' + REGRAS.fecha + 'h'; }
  var api = { REGRAS: REGRAS, emHorarioComercial: emHorarioComercial, naoChegou: naoChegou, deveAvisar: deveAvisar, textoHorario: textoHorario };
  global.WilAvisos = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
