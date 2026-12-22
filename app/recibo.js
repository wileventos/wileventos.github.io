// Recibo em PDF no mesmo modelo do sistema do PC (RECIBO DE PAGAMENTO).
const brl = (v) => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const br = (iso) => (iso || '').slice(0, 10).split('-').reverse().join('/');
export function gerarReciboPdf({ evento, pessoal, pagamentos, empresa }) {
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 18; let y = 30;
  const total = pagamentos.reduce((s, p) => s + Number(p.valor || 0), 0);
  const saldo = Math.max(0, Number(evento.total || 0) - total);
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(17); pdf.text('RECIBO DE PAGAMENTO', W / 2, y, { align: 'center' }); y += 16;
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(11);
  const texto = `Recebemos de ${pessoal.cliente || 'cliente'}, CPF ${pessoal.cpf || 'não informado'}, o valor total de ${brl(total)}, referente ao evento marcado para ${br(evento.data)}.`;
  const linhas = pdf.splitTextToSize(texto, W - 2 * M); pdf.text(linhas, M, y); y += linhas.length * 5.5 + 6;
  pdf.setFont('helvetica', 'bold'); pdf.text('Pagamentos registrados:', M, y); y += 7; pdf.setFont('helvetica', 'normal');
  if (!pagamentos.length) { pdf.text('•  Nenhum pagamento registrado.', M + 4, y); y += 6; }
  for (const p of pagamentos.slice().sort((a, b) => String(a.data).localeCompare(String(b.data)))) { pdf.text(`•  ${br(p.data)} — ${brl(p.valor)}${p.forma ? ` (${p.forma})` : ''}`, M + 4, y); y += 6; }
  y += 4; pdf.text(`Saldo restante: ${brl(saldo)}.`, M, y); y += 12;
  pdf.setLineWidth(0.4); pdf.line(M, y, W - M, y); y += 8;
  pdf.setFont('helvetica', 'bold'); pdf.text(empresa.nome || 'WIL EVENTOS', M, y); y += 6; pdf.setFont('helvetica', 'normal');
  [empresa.cnpj && `CNPJ: ${empresa.cnpj}`, empresa.endereco, empresa.cidade, empresa.responsavel && `Responsável: ${empresa.responsavel}`, empresa.cpfResponsavel && `CPF: ${empresa.cpfResponsavel}`, empresa.contato && `Contato: ${empresa.contato}`].filter(Boolean).forEach(l => { pdf.text(l, M, y); y += 5.5; });
  pdf.setFontSize(8); pdf.setTextColor(110); pdf.text(`Emitido pelo app do celular em ${new Date().toLocaleString('pt-BR')}.`, M, 285);
  const nome = `Recibo - ${(pessoal.cliente || 'Cliente').replace(/[\\/:*?"<>|]/g, '')} - Evento ${br(evento.data).replace(/\//g, '-')}.pdf`;
  return { blob: pdf.output('blob'), nome, total, saldo };
}
