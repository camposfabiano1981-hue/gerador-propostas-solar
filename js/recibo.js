/*
 * Recibos de pagamento (financeiro): o recibo numerado (REC-AAAA-NNNN) do que o cliente pagou — serviço, venda ou outro —, ligado
 * à proposta do sistema, à proposta de serviços, à ordem de serviço ou ao contrato, e ao lançamento do financeiro que registra o
 * recebimento. Aqui ficam o modelo, o preenchimento a partir do documento ou do lançamento, os textos e as somas; as telas ficam em
 * js/pages/recibos.js e o PDF em js/relatorios.js.
 */
(function (App) {
  'use strict';

  const U = App.U;

  /** Documentos que o recibo pode citar (coleção, rótulo no recibo e o da lista). */
  const VINCULOS = [
    { id: 'proposta', col: 'propostas', label: 'Proposta (sistema fotovoltaico)', doc: 'Proposta', rota: '#/proposta/' },
    { id: 'avulsa', col: 'avulsas', label: 'Proposta de serviços', doc: 'Proposta de serviços', rota: '#/avulsa/' },
    { id: 'os', col: 'ordens', label: 'Ordem de serviço', doc: 'Ordem de serviço', rota: '#/ordem/' },
    { id: 'contrato', col: 'contratos', label: 'Contrato', doc: 'Contrato', rota: '#/contrato/' }
  ];

  const SITUACOES = [{ id: 'emitido', label: 'Emitido', cor: 'ok' }, { id: 'cancelado', label: 'Cancelado', cor: 'cinza' }];

  function num(v) { return U.numOr(v, 0); }
  function arred(v) { return U.round(num(v), 2); }
  function hojeISO() { return U.todayISO(); }
  function vinculoDef(tipo) { return VINCULOS.find(function (v) { return v.id === tipo; }) || null; }
  function Store() { return App.Store; }

  /** Recibo em branco. */
  function novo(x) {
    return Object.assign({
      numero: '', data: hojeISO(), situacao: 'emitido',
      pagador: { clienteId: '', nome: '', documento: '', endereco: '' },
      valor: '', referente: '', forma: 'pix', complemento: '', observacoes: '',
      vinculo: { tipo: '', id: '', numero: '' },
      lancamentoId: '', lancamentoCriado: false,
      assinatura: { fotoId: '', nome: '', em: '' },
      canceladoEm: '', motivoCancelamento: ''
    }, x || {});
  }

  /** Completa um recibo salvo com os campos que faltarem (registros antigos ou de outro aparelho). */
  function normalizar(r) {
    const b = novo();
    const x = Object.assign(b, U.clone(r || {}));
    x.pagador = Object.assign(novo().pagador, x.pagador || {});
    x.vinculo = Object.assign(novo().vinculo, x.vinculo || {});
    x.assinatura = Object.assign(novo().assinatura, x.assinatura || {});
    return x;
  }

  /** Endereço do cadastro do cliente numa linha. */
  function enderecoCliente(c) {
    if (!c) return '';
    const rua = [c.endereco, c.numero].filter(Boolean).join(', ');
    const cid = [c.cidade, c.uf].filter(Boolean).join('/');
    return [rua, c.bairro, cid].filter(Boolean).join(' — ');
  }

  /** Pagador a partir do cadastro do cliente (ou só do nome, sem cadastro). */
  function pagadorDe(c, nome) {
    return { clienteId: (c && c.id) || '', nome: (c && c.nome) || nome || '', documento: (c && c.documento) || '', endereco: enderecoCliente(c) };
  }

  function clientePorId(ctx, id) { return id ? ((ctx && ctx.clientes) || []).find(function (c) { return c.id === id; }) || null : null; }

  /** Texto "referente a" sugerido para o documento. */
  function referenteDe(tipo, doc, ctx) {
    if (tipo === 'proposta') {
      let kwp = num((doc.resumo || {}).kwp);
      if (!(kwp > 0) && App.Calc && ctx) { try { const r = App.Calc.calcular(U.clone(doc), ctx); kwp = r.incluiFV ? num(r.kwp) : 0; } catch (e) { kwp = 0; } }
      return (kwp > 0 ? 'fornecimento e instalação de sistema de energia solar fotovoltaica de ' + U.kwp(kwp) + ' kWp' : 'fornecimento e instalação do sistema') +
        ', conforme a proposta nº ' + doc.numero;
    }
    if (tipo === 'avulsa') {
      const itens = (doc.itens || []).map(function (i) { return String(i.descricao || '').trim(); }).filter(Boolean);
      return 'prestação de serviços' + (itens.length ? ' (' + itens.slice(0, 4).join('; ') + (itens.length > 4 ? '; e outros' : '') + ')' : '') +
        ', conforme a proposta de serviços nº ' + doc.numero;
    }
    if (tipo === 'os') {
      const tipoOS = App.Ordem && App.Ordem.TIPOS ? App.Ordem.rotulo(App.Ordem.TIPOS, doc.tipo) : '';
      const serv = String(doc.servico || doc.descricao || '').split(/\n/)[0].trim();
      return 'serviço de ' + (tipoOS ? tipoOS.toLowerCase() : 'assistência técnica') + (serv ? ' (' + serv.replace(/\.$/, '') + ')' : '') +
        ', conforme a ordem de serviço nº ' + doc.numero;
    }
    if (tipo === 'contrato') return 'pagamento previsto no contrato nº ' + doc.numero;
    return '';
  }

  /** Total do documento (o mesmo do "💰 Lançar no financeiro"). */
  function totalDe(tipo, doc, ctx) {
    try { return App.Fin.baseDe(tipo, doc, ctx).total; } catch (e) { return 0; }
  }

  /** Recibos emitidos (não cancelados) de um documento. */
  function doDocumento(recibos, tipo, id) {
    return (recibos || []).filter(function (r) { return r.situacao !== 'cancelado' && r.vinculo && r.vinculo.tipo === tipo && r.vinculo.id === id; });
  }

  function soma(lista) { return arred((lista || []).reduce(function (s, r) { return s + num(r.valor); }, 0)); }

  /** Lançamentos a receber em aberto do documento, do vencimento mais antigo ao mais novo. */
  function abertosDe(lancs, tipo, id) {
    return (lancs || []).filter(function (l) { return l.tipo === 'receber' && l.situacao === 'aberto' && l.origem && l.origem.tipo === tipo && l.origem.id === id; })
      .sort(function (a, b) { return String(a.vencimento || '').localeCompare(String(b.vencimento || '')); });
  }

  /** Situação do documento: total, já recebido com recibo, saldo e as parcelas em aberto no financeiro. */
  function posicao(tipo, doc, ctx, recibos, lancs, ignorarId) {
    const total = arred(totalDe(tipo, doc, ctx));
    const emitidos = doDocumento(recibos, tipo, doc.id).filter(function (r) { return r.id !== ignorarId; });
    const recebido = soma(emitidos);
    return { total: total, recebido: recebido, saldo: arred(Math.max(0, total - recebido)), recibos: emitidos, abertos: abertosDe(lancs, tipo, doc.id) };
  }

  /**
   * Recibo novo a partir do documento: pagador (cadastro do cliente), "referente a", o vínculo e o valor sugerido — a parcela em
   * aberto mais antiga do financeiro ou, sem parcelas lançadas, o saldo ainda sem recibo.
   */
  function deDocumento(tipo, doc, ctx, recibos, lancs) {
    if (!vinculoDef(tipo)) throw new Error('Documento sem recibo: ' + tipo);
    const p = posicao(tipo, doc, ctx, recibos, lancs);
    const cli = clientePorId(ctx, doc.clienteId) || (doc.clienteSnapshot ? Object.assign({ id: doc.clienteId }, doc.clienteSnapshot) : null);
    const r = novo({
      pagador: pagadorDe(cli, doc.clienteNome),
      referente: referenteDe(tipo, doc, ctx),
      vinculo: { tipo: tipo, id: doc.id, numero: doc.numero || '' }
    });
    const parcela = p.abertos[0];
    if (parcela) {
      r.valor = arred(parcela.valor);
      r.forma = parcela.forma || r.forma;
      if (parcela.parcela && parcela.parcela.de > 1) r.referente += ' — parcela ' + parcela.parcela.n + ' de ' + parcela.parcela.de;
    } else if (p.saldo > 0) r.valor = p.saldo;
    return r;
  }

  /**
   * Recibo de um recebimento já baixado no financeiro (valor, data e forma do lançamento). doc: o documento de origem do lançamento,
   * se ainda existir — o "referente a" sai dele; sem ele, da descrição do lançamento.
   */
  function deLancamento(l, ctx, doc) {
    const o = l.origem || {};
    const pes = l.pessoa || {};
    const cli = pes.tipo === 'cliente' ? clientePorId(ctx, pes.id) : null;
    const desc = String(l.descricao || 'pagamento').replace(/\.$/, '');
    const base = doc && vinculoDef(o.tipo) ? referenteDe(o.tipo, doc, ctx) : (/^[A-ZÀ-Ý][a-zà-ÿ]/.test(desc) ? desc.charAt(0).toLowerCase() + desc.slice(1) : desc);
    return novo({
      data: l.pagoEm || hojeISO(),
      pagador: pagadorDe(cli || (doc && clientePorId(ctx, doc.clienteId)), pes.nome),
      valor: arred(num(l.valorPago) || num(l.valor)),
      forma: l.forma || '',
      referente: base + (l.parcela && l.parcela.de > 1 ? ' — parcela ' + l.parcela.n + ' de ' + l.parcela.de : ''),
      vinculo: vinculoDef(o.tipo) ? { tipo: o.tipo, id: o.id || '', numero: o.numero || '' } : novo().vinculo,
      lancamentoId: l.id || ''
    });
  }

  /** Recibo (não cancelado) ligado ao lançamento. */
  function doLancamento(recibos, lancId) {
    return (recibos || []).find(function (r) { return r.situacao !== 'cancelado' && r.lancamentoId && r.lancamentoId === lancId; }) || null;
  }

  /** "Proposta nº PR-2026-0001" etc. */
  function rotuloVinculo(v) {
    const d = v && vinculoDef(v.tipo);
    return d ? d.doc + (v.numero ? ' nº ' + v.numero : '') : '';
  }

  function formaTexto(r) {
    const f = App.Fin ? App.Fin.rotulo(App.Fin.FORMAS, r.forma) : r.forma;
    return [f, String(r.complemento || '').trim()].filter(Boolean).join(' — ');
  }

  /** Texto principal do recibo: "Recebemos de …, CPF/CNPJ …, a importância de R$ … (…), referente a …". */
  function texto(r) {
    const p = r.pagador || {};
    const valor = arred(r.valor);
    const doc = String(p.documento || '').trim();
    const tipoDoc = doc.replace(/\D/g, '').length > 11 ? 'CNPJ' : 'CPF';
    const ref = String(r.referente || 'pagamento').trim().replace(/\.$/, '');
    const ext = U.extenso(valor);
    return 'Recebemos' + (p.nome ? ' de ' + String(p.nome).trim() : '') + (doc ? ', ' + tipoDoc + ' ' + doc : '') +
      ', a importância de ' + U.brl(valor) + ' (' + ext.charAt(0).toLowerCase() + ext.slice(1) + '), referente a ' + ref + '.';
  }

  /** Problemas que impedem a emissão. */
  function validar(r) {
    const e = [];
    if (!String((r.pagador || {}).nome || '').trim()) e.push('Informe quem pagou (pagador).');
    if (!(num(r.valor) > 0)) e.push('Informe o valor recebido.');
    if (!String(r.referente || '').trim()) e.push('Informe a que se refere o pagamento.');
    if (!r.data) e.push('Informe a data do pagamento.');
    return e;
  }

  /**
   * Lançamento pago (a receber) que registra o recebimento do recibo no caixa: com o vínculo, a mesma base do "💰 Lançar no
   * financeiro" do documento (categoria, obra, cliente); sem vínculo, uma receita de serviços. o: {contaId, categoriaId}.
   */
  function lancamentoDoRecibo(r, ctx, doc, o) {
    o = o || {};
    const F = App.Fin;
    let base;
    if (doc && r.vinculo && r.vinculo.tipo) {
      try { base = F.baseDe(r.vinculo.tipo, doc, ctx).base; } catch (e) { base = null; }
    }
    if (!base) {
      base = F.novoLancamento('receber', { categoriaId: 'cat-rec-servicos', pessoa: { tipo: r.pagador.clienteId ? 'cliente' : '', id: r.pagador.clienteId || '', nome: r.pagador.nome || '' } });
    }
    const valor = arred(r.valor);
    const ref = String(r.referente || '').trim();
    return F.novoLancamento('receber', Object.assign(U.clone(base), {
      descricao: 'Recibo ' + r.numero + ' — ' + (r.pagador.nome || 'cliente') + (ref ? ': ' + ref.charAt(0).toUpperCase() + ref.slice(1) : ''),
      categoriaId: o.categoriaId || base.categoriaId, contaId: o.contaId || base.contaId || '', valor: valor, valorPago: valor,
      vencimento: r.data, competencia: r.data, pagoEm: r.data, situacao: 'pago', forma: r.forma || '', documento: r.numero
    }));
  }

  /** Cancela o recibo (o registro fica, com a data e o motivo). */
  function cancelar(r, motivo, dataISO) {
    r.situacao = 'cancelado';
    r.canceladoEm = dataISO || hojeISO();
    r.motivoCancelamento = String(motivo || '').trim();
    return r;
  }

  /** Filtro da lista: texto (número, pagador, CPF/CNPJ, referente, documento), situação e período da data do pagamento. */
  function filtrar(lista, f) {
    f = f || {};
    const q = String(f.q || '').trim().toLowerCase();
    return (lista || []).filter(function (r) {
      if (f.situacao && r.situacao !== f.situacao) return false;
      if (f.de && String(r.data || '') < f.de) return false;
      if (f.ate && String(r.data || '') > f.ate) return false;
      if (!q) return true;
      return [r.numero, r.pagador && r.pagador.nome, r.pagador && r.pagador.documento, r.referente, r.vinculo && r.vinculo.numero].join(' ').toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) { return String(b.data || '').localeCompare(String(a.data || '')) || String(b.numero || '').localeCompare(String(a.numero || '')); });
  }

  /** Totais da lista: quantidade e valor dos emitidos e dos cancelados. */
  function totais(lista) {
    const em = (lista || []).filter(function (r) { return r.situacao !== 'cancelado'; });
    const ca = (lista || []).filter(function (r) { return r.situacao === 'cancelado'; });
    return { emitidos: em.length, valor: soma(em), cancelados: ca.length, valorCancelado: soma(ca) };
  }

  /** Documentos que podem ser citados, do mais novo ao mais antigo (aprovados primeiro nas propostas). */
  function documentos(tipo) {
    const d = vinculoDef(tipo);
    if (!d || !Store()) return [];
    const ativos = function (x) { return x.status !== 'cancelada' && x.situacao !== 'cancelado'; };
    return Store().list(d.col).filter(ativos).sort(function (a, b) {
      const pa = a.status === 'aprovada' || a.status === 'concluida' ? 0 : 1, pb = b.status === 'aprovada' || b.status === 'concluida' ? 0 : 1;
      return pa - pb || String(b.data || '').localeCompare(String(a.data || '')) || String(b.numero || '').localeCompare(String(a.numero || ''));
    });
  }

  App.Recibo = {
    VINCULOS: VINCULOS, SITUACOES: SITUACOES, vinculoDef: vinculoDef, novo: novo, normalizar: normalizar, enderecoCliente: enderecoCliente, pagadorDe: pagadorDe,
    referenteDe: referenteDe, totalDe: totalDe, doDocumento: doDocumento, abertosDe: abertosDe, posicao: posicao, deDocumento: deDocumento, deLancamento: deLancamento,
    doLancamento: doLancamento, rotuloVinculo: rotuloVinculo, formaTexto: formaTexto, texto: texto, validar: validar, lancamentoDoRecibo: lancamentoDoRecibo,
    cancelar: cancelar, filtrar: filtrar, totais: totais, documentos: documentos, soma: soma
  };
})(window.App);
