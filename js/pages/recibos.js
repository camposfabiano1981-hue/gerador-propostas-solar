/*
 * Recibos de pagamento (financeiro, administrador): lista; emissão ligada à proposta, à proposta de serviços, à ordem de serviço
 * ou ao contrato (ou sem documento, para outros recebimentos), com o registro do recebimento no caixa (baixa da parcela em aberto
 * ou lançamento novo já recebido); PDF, envio ao cliente pelo WhatsApp e cancelamento com motivo. Também os atalhos "🧾 Emitir
 * recibo" das propostas aprovadas e das OS.
 */
(function (App) {
  'use strict';

  const U = App.U, UI = App.UI, S = App.Store, F = App.Fin, Rc = App.Recibo;
  const h = U.h;

  function badge(r) {
    const s = Rc.SITUACOES.find(function (x) { return x.id === r.situacao; }) || Rc.SITUACOES[0];
    return UI.badge(s.label, s.cor);
  }

  /** Documento ligado ao recibo (se ainda existir). */
  function docDe(v) {
    const d = v && Rc.vinculoDef(v.tipo);
    return d && v.id ? S.get(d.col, v.id) : null;
  }

  function linkVinculo(v) {
    const d = Rc.vinculoDef(v && v.tipo);
    if (!d) return null;
    return docDe(v) ? h('a', { href: d.rota + v.id }, Rc.rotuloVinculo(v)) : h('span', Rc.rotuloVinculo(v));
  }

  function nomeConta(id) { const c = S.list('contasFin').find(function (x) { return x.id === id; }); return c ? c.nome : '—'; }

  function opcoesContas(contas) { return [{ v: '', t: '— conta —' }].concat(contas.map(function (c) { return { v: c.id, t: c.nome }; })); }
  function opcoesCategorias(cats, atual) {
    return [{ v: '', t: '— categoria —' }].concat(cats.filter(function (c) { return (c.tipo === 'receber' && c.ativo !== false) || c.id === atual; })
      .map(function (c) { return { v: c.id, t: c.nome }; }));
  }
  const FORMAS = function () { return [{ v: '', t: '—' }].concat(F.FORMAS.map(function (x) { return { v: x.id, t: x.label }; })); };

  async function baixarPdf(r, botao) {
    const rotulo = botao ? botao.textContent : '';
    if (botao) { botao.disabled = true; botao.textContent = 'Gerando…'; }
    try {
      const g = await App.Relatorios.pdfRecibo(r, App.Calc.contexto());
      U.download(g.blob, g.nome);
      UI.toast('PDF gerado: ' + g.nome, 'ok');
    } catch (e) {
      console.error(e);
      UI.toast('Falha ao gerar o PDF: ' + e.message, 'erro');
    } finally {
      if (botao) { botao.disabled = false; botao.textContent = rotulo; }
    }
  }

  function visualizar(r) {
    App.Visualizar.abrir(function () { return App.Relatorios.pdfRecibo(r, App.Calc.contexto()); }, { titulo: 'Recibo ' + (r.numero || '') });
  }

  /** 📲 Envia o recibo ao cliente (mensagem do WhatsApp com o link do PDF, ou o arquivo pelo compartilhamento). */
  App.enviarRecibo = function (r, guardar) {
    const ctx = App.Calc.contexto();
    const cli = r.pagador && r.pagador.clienteId ? S.get('clientes', r.pagador.clienteId) : null;
    App.Envio.abrir({
      titulo: 'Enviar o recibo ' + (r.numero || '') + ' ao cliente', tipoDoc: 'Recibo', numero: r.numero, clienteNome: r.pagador.nome, telefone: cli ? cli.telefone : '', registro: r,
      gerar: function () { return App.Relatorios.pdfRecibo(r, ctx); },
      mensagem: function (link) {
        return App.Envio.mensagem(ctx, 'envioRecibo', { cliente: r.pagador.nome, numero: r.numero, valor: U.brl(U.numOr(r.valor, 0)), referente: r.referente, data: U.dataBR(r.data), link: link });
      },
      aoPublicar: function (ld) { r.linkDoc = ld; guardar(); },
      aoEnviar: function () { guardar(); }
    }, ctx);
  };

  /* ------------------------------------------------------------ lista */

  UI.rota('/financeiro/recibos', function (cont) {
    const est = { q: '', situacao: '', de: '', ate: '' };
    const caixa = h('div.card.sem-pad');
    const totais = h('div.fin-totais');
    function desenhar() {
      const todos = S.list('recibos').map(Rc.normalizar);
      const lista = Rc.filtrar(todos, est);
      const t = Rc.totais(lista);
      totais.replaceChildren(
        h('span', lista.length + (lista.length === 1 ? ' recibo' : ' recibos')),
        h('span', 'Emitidos ', h('strong', U.brl(t.valor))),
        t.cancelados ? h('span', 'Cancelados ', h('strong', String(t.cancelados))) : null);
      caixa.innerHTML = '';
      if (!lista.length) {
        caixa.appendChild(h('div.vazio', h('p', todos.length ? 'Nenhum recibo com esses filtros.'
          : 'Nenhum recibo ainda. Emita por aqui, pela proposta aprovada, pela proposta de serviços, pela ordem de serviço ou pelo 🧾 de um recebimento em Contas a receber.'),
        h('a.btn.primario', { href: '#/financeiro/recibo/novo' }, '+ Novo recibo')));
        return;
      }
      const tb = h('tbody');
      lista.forEach(function (r) {
        const btnPdf = h('button.btn-formato.pdf', { type: 'button', title: 'Baixar o recibo em PDF', onclick: function () { baixarPdf(r, btnPdf); } }, 'PDF');
        tb.appendChild(h('tr' + (r.situacao === 'cancelado' ? '.linha-cancelada' : ''), { onclick: function (e) { if (!e.target.closest('button,a,select')) UI.ir('#/financeiro/recibo/' + r.id); } },
          h('td', h('strong', r.numero || '—'), h('div.mini', U.dataBR(r.data))),
          h('td', r.pagador.nome || '—', r.pagador.documento ? h('div.mini', r.pagador.documento) : null),
          h('td', h('div.texto-curto', r.referente || '—'), r.vinculo.tipo ? h('div.mini', linkVinculo(r.vinculo)) : null),
          h('td', h('span.mini', Rc.formaTexto(r) || '—')),
          h('td.num', h('strong', U.brl(U.numOr(r.valor, 0)))),
          h('td', badge(r)),
          h('td.acoes-col',
            r.situacao !== 'cancelado' ? App.Envio.botao(function () { App.enviarRecibo(r, function () { S.save('recibos', r); }); }, 'recibo ' + r.numero) : null,
            App.Visualizar.botao(function () { return App.Relatorios.pdfRecibo(r, App.Calc.contexto()); }, 'Recibo ' + r.numero), btnPdf)));
      });
      caixa.appendChild(h('div.tabela-rolagem', h('table.tabela.tabela-fin.tabela-recibos',
        h('thead', h('tr', ['Nº / data', 'Pagador', 'Referente a', 'Forma', 'Valor', 'Situação', ''].map(function (t) { return h('th' + (t === 'Valor' ? '.num' : ''), t); }))), tb)));
    }
    const busca = h('input.busca', { type: 'search', placeholder: 'Nº, pagador, CPF/CNPJ, referente…', oninput: function () { est.q = busca.value; desenhar(); } });
    const sel = h('select', { 'aria-label': 'Situação', onchange: function () { est.situacao = sel.value; desenhar(); } },
      [['', 'Todos'], ['emitido', 'Emitidos'], ['cancelado', 'Cancelados']].map(function (x) { return h('option', { value: x[0] }, x[1]); }));
    cont.appendChild(UI.cabecalho('Recibos',
      'Recibos de pagamento de serviços, vendas e outros recebimentos: numerados, ligados à proposta, à proposta de serviços, à OS ou ao contrato, e com o recebimento registrado no caixa.',
      [busca, sel, h('a.btn.primario', { href: '#/financeiro/recibo/novo' }, '+ Novo recibo')]));
    cont.appendChild(h('div.fin-periodo.recibos-periodo', UI.grade([{ k: 'de', label: 'Pagamento de', type: 'date' }, { k: 'ate', label: 'até', type: 'date' }], est, desenhar, 2)));
    cont.appendChild(totais);
    cont.appendChild(caixa);
    desenhar();
  });

  /* ------------------------------------------------------------ emissão / recibo */

  UI.rota('/financeiro/recibo/novo', function (cont, params, qs) { formulario(cont, null, qs); });
  UI.rota('/financeiro/recibo/:id', function (cont, params) { formulario(cont, params.id); });

  function formulario(cont, id, qs) {
    const ctx = App.Calc.contexto();
    const emp = ctx.empresa;
    let r, lancOrigem = null;
    if (id) {
      const salvo = S.get('recibos', id);
      if (!salvo) { UI.toast('Recibo não encontrado.', 'erro'); UI.ir('#/financeiro/recibos'); return; }
      r = Rc.normalizar(salvo);
    } else {
      r = Rc.novo();
      const lid = qs && qs.get('lancamento');
      if (lid) {
        const l = S.get('lancamentos', lid);
        const ja = l ? Rc.doLancamento(S.list('recibos'), l.id) : null;
        if (ja) { UI.substituirHash('#/financeiro/recibo/' + ja.id); formulario(cont, ja.id); return; }
        if (l && l.situacao === 'pago' && l.tipo === 'receber') { r = Rc.deLancamento(l, ctx, docDe(l.origem)); lancOrigem = l; }
      } else if (qs) {
        Rc.VINCULOS.some(function (v) {
          const did = qs.get(v.id);
          const doc = did ? S.get(v.col, did) : null;
          if (doc) r = Rc.deDocumento(v.id, doc, ctx, S.list('recibos'), S.list('lancamentos'));
          return !!did;
        });
      }
    }
    const emitido = !!r.id;
    const cancelado = r.situacao === 'cancelado';
    const travado = !!r.lancamentoId || cancelado; // valor e data seguem o lançamento do financeiro
    const contas = S.list('contasFin').filter(function (c) { return c.ativo !== false; });
    const cats = S.list('categoriasFin');
    const reg = { modo: '', lancamentoId: '', contaId: (contas[0] || {}).id || '', categoriaId: 'cat-rec-servicos' };
    const abertos = function () { return r.vinculo.tipo && r.vinculo.id ? Rc.abertosDe(S.list('lancamentos'), r.vinculo.tipo, r.vinculo.id) : []; };
    function registroPadrao() {
      const a = abertos()[0];
      reg.lancamentoId = a ? a.id : '';
      if (a && a.contaId) reg.contaId = a.contaId;
      reg.modo = a ? 'baixar' : (contas.length ? 'novo' : 'nenhum');
      const doc = docDe(r.vinculo);
      if (doc) { try { reg.categoriaId = F.baseDe(r.vinculo.tipo, doc, ctx).base.categoriaId || reg.categoriaId; } catch (e) { /* padrão */ } }
    }
    if (!emitido && !r.lancamentoId) registroPadrao();

    let sujo = !emitido;
    const inicial = JSON.stringify(r);
    const alterado = function () { return sujo && (emitido || JSON.stringify(r) !== inicial); };
    UI.guarda = function () { return !alterado() || confirm('O recibo tem alterações não salvas. Deseja sair mesmo assim?'); };

    const titulo = h('h1');
    const subt = h('p.sub');
    const atualizarTopo = function () {
      titulo.textContent = emitido ? 'Recibo ' + r.numero : 'Novo recibo';
      subt.textContent = [r.pagador.nome, U.numOr(r.valor, 0) > 0 ? U.brl(U.numOr(r.valor, 0)) : '', Rc.rotuloVinculo(r.vinculo)].filter(Boolean).join(' · ') ||
        'Recibo de pagamento de serviço, venda ou outro recebimento.';
    };
    atualizarTopo();
    cont.appendChild(h('div.pagina-topo', h('div', titulo, subt), h('div.acoes', h('a.btn', { href: '#/financeiro/recibos' }, '← Recibos'))));
    if (cancelado) {
      cont.appendChild(h('div.nota.aviso.recibo-cancelado', '⛔ Recibo cancelado em ' + U.dataBR(r.canceladoEm) + (r.motivoCancelamento ? ' — ' + r.motivoCancelamento : '') + '.'));
    }

    const colForm = h('div.form-col');
    const resumo = h('aside.resumo-col');
    cont.appendChild(h('div.form-layout', h('div', colForm), resumo));
    const secoes = {};
    function secao(chave, tituloSec, construir) {
      const corpo = h('div.secao-corpo');
      const el = h('section.card.secao#sec-' + chave, h('h2', tituloSec), corpo);
      secoes[chave] = { el: el, corpo: corpo, construir: construir };
      colForm.appendChild(el);
    }
    function desenhar(chave) { const s = secoes[chave]; s.corpo.innerHTML = ''; s.construir(s.corpo); }
    function desenharTudo() { Object.keys(secoes).forEach(desenhar); desenharResumo(); atualizarTopo(); }
    const mudou = function () { sujo = true; atualizarTopo(); desenharResumo(); if (secoes.registro && !emitido) desenhar('registro'); };

    /* ---------- documento vinculado */
    secao('vinculo', 'Documento vinculado', function (c) {
      const est = { tipo: r.vinculo.tipo, id: r.vinculo.id };
      const docs = Rc.documentos(est.tipo);
      const opcDocs = [{ v: '', t: est.tipo ? '— escolha o documento —' : '—' }].concat(docs.map(function (x) {
        const nome = x.clienteNome || (x.clienteSnapshot && x.clienteSnapshot.nome) || 'sem cliente';
        const st = est.tipo === 'os' ? App.Ordem.rotulo(App.Ordem.STATUS, x.status) : (App.DEFAULTS.STATUS.find(function (s) { return s.id === x.status; }) || {}).label;
        return { v: x.id, t: (x.numero || 's/ nº') + ' — ' + nome + (st ? ' (' + String(st).toLowerCase() + ')' : '') };
      }));
      // documento que não está mais na lista (cancelado ou excluído): fica a opção com o número guardado
      if (est.id && !docs.some(function (x) { return x.id === est.id; })) opcDocs.push({ v: est.id, t: r.vinculo.numero || est.id });
      c.appendChild(UI.grade([
        { k: 'tipo', label: 'Tipo', type: 'select', readonly: emitido, options: [{ v: '', t: 'Sem documento (outros recebimentos)' }].concat(Rc.VINCULOS.map(function (v) { return { v: v.id, t: v.label }; })) },
        est.tipo ? { k: 'id', label: 'Documento', type: 'select', readonly: emitido, options: opcDocs } : null
      ], est, function () {
        if (est.tipo !== r.vinculo.tipo) {
          r.vinculo = { tipo: est.tipo, id: '', numero: '' };
        } else if (est.id !== r.vinculo.id) {
          const def = Rc.vinculoDef(est.tipo);
          const doc = est.id ? S.get(def.col, est.id) : null;
          if (doc) {
            const nr = Rc.deDocumento(est.tipo, doc, ctx, S.list('recibos'), S.list('lancamentos'));
            r.vinculo = nr.vinculo;
            r.pagador = nr.pagador;
            r.referente = nr.referente;
            if (!travado) { r.valor = nr.valor; r.forma = nr.forma || r.forma; }
          } else r.vinculo = { tipo: est.tipo, id: '', numero: '' };
        }
        if (!emitido && !r.lancamentoId) registroPadrao();
        sujo = true;
        desenharTudo();
      }, 2));
      const doc = docDe(r.vinculo);
      if (doc) {
        const p = Rc.posicao(r.vinculo.tipo, doc, ctx, S.list('recibos'), S.list('lancamentos'), r.id);
        c.appendChild(h('p.ajuda-sec.recibo-posicao', 'Total do documento ', h('strong', U.brl(p.total)), ' · já recebido com recibo ', h('strong', U.brl(p.recebido)),
          p.recibos.length ? ' (' + p.recibos.length + ')' : '', ' · saldo ', h('strong', U.brl(p.saldo)), ' · ', h('a', { href: Rc.vinculoDef(r.vinculo.tipo).rota + doc.id }, 'abrir o documento')));
        if (p.recibos.length) {
          c.appendChild(h('p.mini', 'Recibos deste documento: ', p.recibos.map(function (x, i) {
            return h('span', i ? ' · ' : '', h('a', { href: '#/financeiro/recibo/' + x.id }, x.numero), ' ' + U.brl(U.numOr(x.valor, 0)) + ' em ' + U.dataBR(x.data));
          })));
        }
        if (p.abertos.length && !emitido) {
          c.appendChild(h('p.mini', 'Parcelas em aberto no financeiro: ', p.abertos.slice(0, 6).map(function (l, i) {
            return (i ? ' · ' : '') + U.dataBR(l.vencimento) + ' ' + U.brl(U.numOr(l.valor, 0));
          }).join('') + (p.abertos.length > 6 ? ' …' : '')));
        }
      } else if (!r.vinculo.tipo && !emitido) {
        c.appendChild(h('p.ajuda-sec', 'Sem documento: para outros recebimentos (venda de material, serviço sem proposta, sinal…). Ligue à proposta ou à OS para o recibo citar o documento e abater o saldo dele.'));
      }
    });

    /* ---------- pagador */
    secao('pagador', 'Pagador', function (c) {
      const g = UI.grade([
        { k: 'nome', label: 'Nome / razão social', required: true, readonly: cancelado, cls: 'span2', placeholder: 'Digite ou escolha um cliente do cadastro' },
        { k: 'documento', label: 'CPF / CNPJ', readonly: cancelado },
        { k: 'endereco', label: 'Endereço', readonly: cancelado }
      ], r.pagador, function () {
        if (r.pagador.clienteId) {
          const cli = S.get('clientes', r.pagador.clienteId);
          if (!cli || String(cli.nome || '').trim() !== String(r.pagador.nome || '').trim()) r.pagador.clienteId = '';
        }
        mudou();
      }, 2);
      c.appendChild(g);
      const input = g.querySelector('input');
      if (input && !cancelado) {
        UI.comLista(input, {
          rotulo: 'Clientes', tituloBotao: 'Escolher do cadastro de clientes', vazio: 'Nenhum cliente com esse nome: o nome digitado vale assim mesmo.',
          buscar: function (termo) {
            const q = String(termo || '').trim().toLowerCase();
            return S.list('clientes').filter(function (x) { return !q || [x.nome, x.documento, x.cidade].join(' ').toLowerCase().indexOf(q) >= 0; })
              .sort(function (a, b) { return String(a.nome || '').localeCompare(String(b.nome || '')); }).slice(0, 30)
              .map(function (x) { return { titulo: x.nome, detalhe: [x.documento, [x.cidade, x.uf].filter(Boolean).join('/')].filter(Boolean).join(' · '), dado: x }; });
          },
          escolher: function (cli) { r.pagador = Rc.pagadorDe(cli); sujo = true; desenhar('pagador'); desenharResumo(); atualizarTopo(); }
        });
      }
      if (r.pagador.clienteId) c.appendChild(h('p.mini', '✓ Cliente do cadastro'));
    });

    /* ---------- pagamento */
    const extenso = h('p.ajuda-sec.recibo-extenso');
    const pintarExtenso = function () { extenso.textContent = U.numOr(r.valor, 0) > 0 ? 'Por extenso: ' + U.extenso(U.round(U.numOr(r.valor, 0), 2)) : ''; };
    secao('pagamento', 'Pagamento', function (c) {
      c.appendChild(UI.grade([
        { k: 'valor', label: 'Valor recebido', type: 'money', required: true, readonly: travado },
        { k: 'data', label: 'Data do pagamento', type: 'date', required: true, readonly: travado },
        { k: 'forma', label: 'Forma de pagamento', type: 'select', readonly: cancelado, options: FORMAS() },
        { k: 'complemento', label: 'Detalhes da forma (opcional)', readonly: cancelado, placeholder: 'Ex.: banco, nº do cheque, autorização' },
        { k: 'referente', label: 'Referente a', type: 'textarea', rows: 3, required: true, readonly: cancelado, cls: 'span2', placeholder: 'Ex.: serviço de limpeza dos módulos, conforme a ordem de serviço nº …' },
        { k: 'observacoes', label: 'Observações (saem no recibo)', type: 'textarea', rows: 2, readonly: cancelado, cls: 'span2' }
      ], r, function () { pintarExtenso(); mudou(); }, 2));
      c.appendChild(extenso);
      pintarExtenso();
      if (r.lancamentoId && !cancelado) c.appendChild(h('p.mini', '🔒 Valor e data seguem o recebimento registrado no financeiro. Para mudar, cancele este recibo e emita outro.'));
    });

    /* ---------- registro no financeiro */
    secao('registro', 'Recebimento no financeiro', function (c) {
      const lig = r.lancamentoId ? S.get('lancamentos', r.lancamentoId) : null;
      if (emitido || r.lancamentoId) {
        if (lig) {
          c.appendChild(h('div.nota' + (lig.situacao === 'pago' ? '.ok' : '.aviso'),
            (lig.situacao === 'pago' ? '✓ Registrado em Contas a receber: ' : 'Lançamento ligado (' + (lig.situacao === 'cancelado' ? 'cancelado' : 'em aberto') + '): ') + lig.descricao +
            (lig.situacao === 'pago' ? ' — recebido em ' + U.dataBR(lig.pagoEm) + ' na conta ' + nomeConta(lig.contaId) + ', ' + U.brl(U.numOr(lig.valorPago, 0)) : '') + '.'));
        } else c.appendChild(h('p.ajuda-sec', r.lancamentoId ? 'O lançamento ligado a este recibo não está mais no financeiro.' : 'Este recibo não registrou o recebimento no caixa.'));
        return;
      }
      const ab = abertos();
      const opcoes = [
        ab.length ? ['baixar', 'Baixar parcela em aberto', 'Dá baixa na parcela do documento em Contas a receber'] : null,
        ['novo', 'Lançar como recebido', 'Cria o recebimento já pago na conta escolhida'],
        ['nenhum', 'Só o recibo', 'Não mexe no caixa (já lançado de outra forma)']
      ].filter(Boolean);
      c.appendChild(h('div.opcoes-cartao.compacto.registro-recibo', opcoes.map(function (o) {
        return h('button.opcao' + (reg.modo === o[0] ? '.ativa' : ''), { type: 'button', 'data-modo': o[0], onclick: function () { reg.modo = o[0]; desenhar('registro'); desenharResumo(); } },
          h('strong', o[1]), h('small', o[2]));
      })));
      if (reg.modo === 'baixar') {
        const l = ab.find(function (x) { return x.id === reg.lancamentoId; }) || ab[0];
        if (l) reg.lancamentoId = l.id;
        c.appendChild(UI.grade([
          { k: 'lancamentoId', label: 'Parcela em aberto', type: 'select', cls: 'span2', options: ab.map(function (x) { return { v: x.id, t: U.dataBR(x.vencimento) + ' — ' + x.descricao + ' — ' + U.brl(U.numOr(x.valor, 0)) }; }) },
          { k: 'contaId', label: 'Conta que recebeu', type: 'select', options: opcoesContas(contas) }
        ], reg, function () { desenhar('registro'); desenharResumo(); }, 2));
        const v = U.numOr(r.valor, 0), pv = l ? U.numOr(l.valor, 0) : 0;
        if (l && v > pv + 0.004) c.appendChild(h('p.nota.aviso', 'O valor do recibo (' + U.brl(v) + ') é maior que a parcela (' + U.brl(pv) + '): escolha outra parcela, ajuste o valor ou use "Lançar como recebido".'));
        else if (l && v > 0 && v < pv - 0.004) c.appendChild(h('p.nota', 'Pagamento parcial: o saldo de ' + U.brl(pv - v) + ' continua em aberto, num lançamento novo com o mesmo vencimento.'));
      } else if (reg.modo === 'novo') {
        c.appendChild(UI.grade([
          { k: 'contaId', label: 'Conta que recebeu', type: 'select', options: opcoesContas(contas) },
          { k: 'categoriaId', label: 'Categoria (plano de contas)', type: 'select', options: opcoesCategorias(cats, reg.categoriaId) }
        ], reg, function () { desenharResumo(); }, 2));
        if (!contas.length) c.appendChild(h('p.nota.aviso', 'Cadastre uma conta em Financeiro › Caixa e bancos para registrar o recebimento.'));
      } else {
        c.appendChild(h('p.ajuda-sec', 'O recibo é emitido sem registrar o recebimento no caixa.'));
      }
    });

    /* ---------- assinatura */
    secao('assinatura', 'Assinatura do emitente', function (c) {
      if (cancelado && !r.assinatura.fotoId) { c.appendChild(h('p.ajuda-sec', 'Recibo cancelado.')); return; }
      c.appendChild(App.Assinatura.campo('Assinatura de quem recebeu', r.assinatura, { nomePadrao: emp.responsavel || emp.razao || '', usarGuardada: true }, function () {
        sujo = true;
        if (emitido) salvar(false); else desenharResumo();
      }));
      c.appendChild(h('p.mini', 'Sem assinatura na tela, o PDF sai com a linha para assinar à mão.'));
    });

    /* ---------- resumo */
    function desenharResumo() {
      const erros = cancelado ? [] : Rc.validar(r).concat(registroErros());
      resumo.innerHTML = '';
      resumo.appendChild(h('div.resumo-topo', emitido ? badge(r) : UI.badge('Novo', 'azul'), r.numero ? UI.badge(r.numero, 'cinza') : UI.badge('número ao emitir', 'cinza')));
      resumo.appendChild(h('div.kpis', h('div.kpi.grande', h('span', 'Valor recebido'), h('strong', U.brl(U.numOr(r.valor, 0))))));
      resumo.appendChild(h('div.recibo-previa' + (cancelado ? '.cancelado' : ''),
        h('p', Rc.texto(r)),
        h('p.mini', [emp.cidade, U.dataExtenso(r.data)].filter(Boolean).join(', ') + '.')));
      if (!cancelado) resumo.appendChild(erros.length ? h('div.nota.aviso', h('ul', erros.map(function (x) { return h('li', x); }))) : h('div.nota.ok', emitido ? 'Recibo emitido.' : 'Pronto para emitir.'));
      const acoes = [];
      if (!emitido) {
        acoes.push(h('button.btn.primario.btn-emitir', { type: 'button', onclick: function () { salvar(true); } }, '🧾 Emitir recibo'));
        acoes.push(h('button.btn', { type: 'button', onclick: function () { if (Rc.validar(r).length) { UI.toast(Rc.validar(r)[0], 'erro'); return; } visualizar(r); } }, '👁 Prévia'));
      } else {
        if (!cancelado) acoes.push(h('button.btn.primario', { type: 'button', onclick: function () { salvar(true); } }, 'Salvar'));
        acoes.push(h('button.btn', { type: 'button', onclick: function () { visualizar(r); } }, '👁 Visualizar'));
        const btnPdf = h('button.btn', { type: 'button', onclick: function () { if (sujo && !cancelado && !salvar(false)) return; baixarPdf(r, btnPdf); } }, '⬇ PDF');
        acoes.push(btnPdf);
        if (!cancelado) acoes.push(h('button.btn', { type: 'button', onclick: function () { if (sujo && !salvar(false)) return; App.enviarRecibo(r, function () { S.save('recibos', r); }); } }, '📲 Enviar ao cliente'));
      }
      resumo.appendChild(h('div.resumo-acoes.recibo-acoes', acoes));
      if (emitido && !cancelado) resumo.appendChild(h('button.btn.perigo.btn-cancelar-recibo', { type: 'button', onclick: cancelarRecibo }, 'Cancelar recibo'));
      if (cancelado) {
        resumo.appendChild(h('button.btn.perigo', { type: 'button', onclick: async function () {
          if (!(await UI.confirmar('Excluir o recibo cancelado ' + r.numero + '? O número não volta a ser usado.', 'Excluir', true))) return;
          S.remove('recibos', r.id);
          UI.toast('Recibo excluído.');
          UI.guarda = null;
          UI.ir('#/financeiro/recibos');
        } }, '🗑 Excluir'));
      }
    }

    /** Problemas do registro no caixa (só na emissão). */
    function registroErros() {
      if (emitido || r.lancamentoId) return [];
      if (reg.modo === 'baixar') {
        const l = reg.lancamentoId ? S.get('lancamentos', reg.lancamentoId) : null;
        if (!l || l.situacao !== 'aberto') return ['Escolha a parcela em aberto.'];
        if (U.numOr(r.valor, 0) > U.numOr(l.valor, 0) + 0.004) return ['O valor é maior que a parcela em aberto.'];
        if (!reg.contaId) return ['Escolha a conta que recebeu.'];
      }
      if (reg.modo === 'novo') {
        if (!reg.contaId) return ['Escolha a conta que recebeu (ou "Só o recibo").'];
        if (!reg.categoriaId) return ['Escolha a categoria do recebimento.'];
      }
      return [];
    }

    function salvar(avisar) {
      const erros = Rc.validar(r).concat(registroErros());
      if (erros.length) { UI.toast(erros[0], 'erro'); return false; }
      const novo = !r.id;
      let n = null;
      if (novo) {
        n = S.proximoNumero(r.data, 'recibo');
        r.numero = n.numero;
        r.valor = U.round(U.numOr(r.valor, 0), 2);
        if (!r.lancamentoId && reg.modo === 'baixar') {
          const l = S.get('lancamentos', reg.lancamentoId);
          const res = F.baixar(l, { data: r.data, contaId: reg.contaId, valor: r.valor, forma: r.forma });
          if (!String(res.lancamento.documento || '').trim()) res.lancamento.documento = r.numero;
          S.save('lancamentos', res.lancamento);
          if (res.saldo) S.save('lancamentos', res.saldo);
          r.lancamentoId = res.lancamento.id;
          r.lancamentoCriado = false;
        } else if (!r.lancamentoId && reg.modo === 'novo') {
          const l = Rc.lancamentoDoRecibo(r, ctx, docDe(r.vinculo), { contaId: reg.contaId, categoriaId: reg.categoriaId });
          S.save('lancamentos', l);
          r.lancamentoId = l.id;
          r.lancamentoCriado = true;
        } else if (r.lancamentoId && lancOrigem) {
          // recibo de um recebimento já baixado: o número do recibo vai para o documento do lançamento (se estiver vazio)
          const l = S.get('lancamentos', r.lancamentoId);
          if (l && !String(l.documento || '').trim()) { l.documento = r.numero; S.save('lancamentos', l); }
        }
      }
      S.save('recibos', r);
      if (n) S.reservarNumero(n.dia, n.seq, n.chave);
      sujo = false;
      if (novo) {
        UI.toast('Recibo ' + r.numero + ' emitido' + (reg.modo === 'baixar' ? ' e parcela baixada no financeiro.' : reg.modo === 'novo' && r.lancamentoCriado ? ' e recebimento lançado no caixa.' : '.'), 'ok');
        UI.guarda = null;
        UI.substituirHash('#/financeiro/recibo/' + r.id);
        cont.innerHTML = '';
        formulario(cont, r.id);
        return true;
      }
      atualizarTopo();
      desenharResumo();
      if (avisar) UI.toast('Recibo ' + r.numero + ' salvo.', 'ok');
      return true;
    }

    function cancelarRecibo() {
      const l = r.lancamentoId ? S.get('lancamentos', r.lancamentoId) : null;
      const est = { motivo: '', desfazer: !!(l && l.situacao === 'pago') };
      const corpo = h('div',
        h('p.ajuda-sec', 'O recibo fica na lista como cancelado (com a data e o motivo) e o número não volta a ser usado.'),
        UI.grade([
          { k: 'motivo', label: 'Motivo do cancelamento', required: true, cls: 'span2', placeholder: 'Ex.: valor errado, pagamento devolvido' },
          l && l.situacao === 'pago' ? { k: 'desfazer', type: 'checkbox', cls: 'span2',
            label: r.lancamentoCriado ? 'Cancelar também o recebimento lançado no financeiro por este recibo' : 'Estornar a baixa da parcela no financeiro (volta para "em aberto")' } : null
        ], est, function () {}, 2));
      UI.modal({
        titulo: 'Cancelar o recibo ' + r.numero, corpo: corpo, acoes: [
          { label: 'Voltar' },
          {
            label: 'Cancelar recibo', perigo: true, onClick: function () {
              if (!String(est.motivo || '').trim()) { UI.toast('Informe o motivo do cancelamento.', 'erro'); return false; }
              Rc.cancelar(r, est.motivo);
              if (l && est.desfazer && l.situacao === 'pago') {
                F.estornar(l);
                if (r.lancamentoCriado) l.situacao = 'cancelado';
                S.save('lancamentos', l);
              }
              S.save('recibos', r);
              UI.toast('Recibo ' + r.numero + ' cancelado' + (l && est.desfazer ? (r.lancamentoCriado ? '; recebimento cancelado no financeiro.' : '; baixa estornada no financeiro.') : '.'), 'ok');
              UI.guarda = null;
              cont.innerHTML = '';
              formulario(cont, r.id);
            }
          }
        ]
      });
    }

    desenharTudo();
  }

  /* ------------------------------------------------------------ atalhos nos documentos */

  /**
   * "🧾 Emitir recibo" e os recibos já emitidos do documento (proposta aprovada, proposta de serviços, OS, contrato), para o resumo
   * dos formulários. Só para quem acessa o financeiro; null sem acesso ou com o documento ainda não salvo.
   */
  App.recibosDoDocumento = function (tipo, doc) {
    if (!doc || !doc.id || !App.Acesso.podeGravar('recibos')) return null;
    const lista = Rc.doDocumento(S.list('recibos'), tipo, doc.id).sort(function (a, b) { return String(a.numero).localeCompare(String(b.numero)); });
    return h('div.recibos-doc',
      h('a.btn.instalacao-atalho.btn-emitir-recibo', { href: '#/financeiro/recibo/novo?' + tipo + '=' + encodeURIComponent(doc.id) }, lista.length ? '🧾 Emitir outro recibo' : '🧾 Emitir recibo'),
      lista.length ? h('p.recibos-do-documento', 'Recibos: ', lista.map(function (x, i) {
        return h('span', i ? ' · ' : '', h('a', { href: '#/financeiro/recibo/' + x.id }, x.numero), ' (' + U.brl(U.numOr(x.valor, 0)) + ', ' + U.dataBR(x.data) + ')');
      }), lista.length > 1 ? ' — total ' + U.brl(Rc.soma(lista)) : '') : null);
  };

  /** 🧾 de um recebimento pago: abre o recibo já emitido dele ou o recibo novo com os dados do lançamento. */
  App.reciboDoLancamento = function (l) {
    const ja = Rc.doLancamento(S.list('recibos'), l.id);
    UI.ir(ja ? '#/financeiro/recibo/' + ja.id : '#/financeiro/recibo/novo?lancamento=' + encodeURIComponent(l.id));
  };
})(window.App);
