/* Propostas avulsas (serviços complementares à energia solar) e catálogo de serviços. */
(function (App) {
  'use strict';

  const U = App.U, UI = App.UI, S = App.Store, D = App.DEFAULTS, C = App.Calc, A = App.Avulsa;
  const h = U.h;

  const COR_STATUS = { rascunho: 'cinza', enviada: 'azul', negociacao: 'ambar', aprovada: 'ok', recusada: 'erro' };

  function statusBadge(s) {
    const st = D.STATUS.find(function (x) { return x.id === s; }) || D.STATUS[0];
    return UI.badge(st.label, COR_STATUS[st.id]);
  }

  async function baixar(a, formato, botao) {
    const rotulo = botao ? botao.textContent : '';
    if (botao) { botao.disabled = true; botao.textContent = '…'; }
    try {
      const ctx = C.contexto();
      const g = formato === 'pdf' ? await A.gerarPdf(a, ctx) : await A.gerarDocx(a, ctx);
      U.download(g.blob, g.nome);
      UI.toast('Proposta gerada: ' + g.nome, 'ok');
    } catch (e) {
      console.error(e);
      UI.toast('Falha ao gerar: ' + e.message, 'erro');
    } finally {
      if (botao) { botao.disabled = false; botao.textContent = rotulo; }
    }
  }

  /* ------------------------------------------------------------ catálogo de serviços */

  UI.rota('/servicos', function (cont) {
    UI.crud(cont, {
      colecao: 'servicos',
      titulo: 'Serviços',
      subtitulo: 'Catálogo de serviços complementares usado nas propostas avulsas.',
      rotuloNovo: '+ Novo serviço',
      vazio: 'Nenhum serviço cadastrado.',
      novo: function () { return { descricao: '', categoria: D.CATEGORIAS_SERVICO[0], unidade: 'vb', preco: 0, prazo: '', garantia: '', detalhes: '', ativo: true }; },
      ordenar: function (a, b) { return String(a.categoria).localeCompare(String(b.categoria), 'pt-BR') || String(a.descricao).localeCompare(String(b.descricao), 'pt-BR'); },
      busca: function (s) { return [s.descricao, s.categoria, s.detalhes].join(' '); },
      colunas: [
        { t: 'Serviço', v: function (s) { return h('strong', s.descricao); } },
        { t: 'Categoria', v: function (s) { return s.categoria; } },
        { t: 'Unidade', v: function (s) { return s.unidade; } },
        { t: 'Preço', cls: 'num', v: function (s) { return U.num(s.preco) > 0 ? U.brl(U.num(s.preco)) : UI.badge('Sem preço', 'ambar'); } },
        { t: 'Situação', v: function (s) { return s.ativo === false ? UI.badge('Inativo', 'cinza') : UI.badge('Ativo', 'ok'); } }
      ],
      validar: function (s) { return String(s.descricao || '').trim() ? null : 'Informe a descrição do serviço.'; },
      campos: function () {
        return [
          { k: 'descricao', label: 'Descrição', required: true, cls: 'span2' },
          { k: 'categoria', label: 'Categoria', type: 'select', options: D.CATEGORIAS_SERVICO },
          { k: 'unidade', label: 'Unidade', type: 'select', options: D.UNIDADES_SERVICO },
          { k: 'preco', label: 'Preço unitário', type: 'money' },
          { k: 'prazo', label: 'Prazo típico' },
          { k: 'detalhes', label: 'Escopo / detalhes (aparece na proposta)', type: 'textarea', cls: 'span2' },
          { k: 'ativo', label: 'Ativo', type: 'checkbox' }
        ];
      }
    });
  });

  /** Envio da proposta avulsa ao cliente pelo WhatsApp (link do PDF); guardar() grava o registro. */
  App.enviarAvulsa = function (a, guardar) {
    const ctx = C.contexto();
    const cli = ctx.clientes.find(function (x) { return x.id === a.clienteId; }) || {};
    const validade = U.dataBR(App.Crm.vencimento(a, ctx.empresa.validadeDias));
    const nome = cli.nome || a.clienteNome;
    App.Envio.abrir({
      titulo: 'Enviar a proposta ' + a.numero + ' ao cliente', tipoDoc: 'Proposta de serviços', numero: a.numero, validade: validade,
      clienteNome: nome, telefone: cli.telefone || '', registro: a,
      gerar: function () { return A.gerarPdf(a, ctx); },
      mensagem: function (link) { return App.Envio.mensagem(ctx, 'envioAvulsa', { cliente: nome, numero: a.numero, validade: validade, link: link }); },
      aoPublicar: function (ld) { a.linkDoc = ld; guardar(); },
      aoEnviar: function () {
        if (!a.status || a.status === 'rascunho') { a.status = 'enviada'; UI.toast('Proposta ' + a.numero + ': situação Enviada.', 'ok'); }
        guardar();
      }
    }, ctx);
  };

  /* ------------------------------------------------------------ lista */

  function tabela(lista, recarregar) {
    const ctx = C.contexto();
    const tb = h('tbody');
    lista.forEach(function (a) {
      const r = A.calcular(a, ctx);
      const btnPdf = h('button.btn-formato.pdf', { type: 'button', title: 'Baixar em PDF', onclick: function () { baixar(a, 'pdf', btnPdf); } }, 'PDF');
      const btnDocx = h('button.btn-formato', { type: 'button', title: 'Baixar em Word (.docx)', onclick: function () { baixar(a, 'docx', btnDocx); } }, 'DOCX');
      const sel = h('select.status-sel', { 'aria-label': 'Situação', onchange: function () { a.status = sel.value; S.save('avulsas', a); UI.toast('Situação atualizada.'); recarregar(); } },
        D.STATUS.map(function (s) { const o = h('option', { value: s.id }, s.label); if (s.id === a.status) o.selected = true; return o; }));
      tb.appendChild(h('tr', { onclick: function (e) { if (!e.target.closest('button,select')) UI.ir('#/avulsa/' + a.id); } },
        h('td', h('strong', a.numero), h('div.mini', U.dataBR(a.data))),
        h('td', a.clienteNome || '—'),
        h('td', h('div.texto-curto', (a.itens || []).map(function (i) { return i.descricao; }).join(', ') || '—')),
        h('td.num', U.brl(r.total)),
        h('td', statusBadge(a.status), sel),
        h('td.acoes-col', App.Envio.botao(function () { App.enviarAvulsa(a, function () { S.save('avulsas', a); recarregar(); }); }, 'proposta ' + a.numero), App.Visualizar.botao(function () { return A.gerarPdf(a, C.contexto()); }, 'Proposta avulsa ' + a.numero),
          a.status === 'aprovada' && App.botaoFinanceiro ? App.botaoFinanceiro('avulsa', a, recarregar) : null, btnPdf, btnDocx,
          h('button.btn-icone.perigo', {
            type: 'button', title: 'Excluir', 'aria-label': 'Excluir', onclick: async function () {
              if (await UI.confirmar('Excluir a proposta ' + a.numero + '?', 'Excluir', true)) {
                S.remove('avulsas', a.id);
                UI.toast('Proposta excluída.');
                recarregar();
              }
            }
          }, '🗑'))));
    });
    return h('div.tabela-rolagem', h('table.tabela.propostas',
      h('thead', h('tr', ['Nº / data', 'Cliente', 'Serviços', 'Valor', 'Situação', ''].map(function (t, i) { return h('th' + (i === 3 ? '.num' : ''), t); }))),
      tb));
  }

  UI.rota('/avulsas', function (cont) {
    const filtro = { q: '', status: '' };
    const box = h('div.card.sem-pad');
    function desenhar() {
      let lista = S.list('avulsas');
      const q = filtro.q.trim().toLowerCase();
      if (q) lista = lista.filter(function (a) { return [a.numero, a.clienteNome, (a.itens || []).map(function (i) { return i.descricao; }).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0; });
      if (filtro.status) lista = lista.filter(function (a) { return a.status === filtro.status; });
      lista.sort(function (a, b) { return String(b.numero).localeCompare(String(a.numero)); });
      box.innerHTML = '';
      if (!lista.length) {
        box.appendChild(h('div.vazio', h('p', S.list('avulsas').length ? 'Nenhuma proposta encontrada com esses filtros.' : 'Nenhuma proposta de serviços ainda.'),
          h('a.btn.primario', { href: '#/avulsa/nova' }, '+ Nova proposta de serviços')));
        return;
      }
      box.appendChild(tabela(lista, desenhar));
    }
    const busca = h('input.busca', { type: 'search', placeholder: 'Nº, cliente ou serviço…', oninput: function () { filtro.q = busca.value; desenhar(); } });
    const selStatus = h('select', { 'aria-label': 'Filtrar por situação', onchange: function () { filtro.status = selStatus.value; desenhar(); } },
      h('option', { value: '' }, 'Todas as situações'), D.STATUS.map(function (s) { return h('option', { value: s.id }, s.label); }));
    cont.appendChild(UI.cabecalho('Propostas avulsas', 'Serviços complementares (manutenção, limpeza, laudos, projetos…). Mesma numeração das propostas solares.', [
      busca, selStatus, h('a.btn', { href: '#/servicos' }, 'Catálogo de serviços'), h('a.btn.primario', { href: '#/avulsa/nova' }, '+ Nova proposta de serviços')
    ]));
    cont.appendChild(box);
    desenhar();
  });

  /* ------------------------------------------------------------ formulário */

  UI.rota('/avulsa/nova', function (cont, params, qs) { formulario(cont, null, qs); });
  UI.rota('/avulsa/:id', function (cont, params) { formulario(cont, params.id); });

  /**
   * Kit de instalação de split (materiais e insumos de refrigeração): capacidade, linha frigorífica, curvas, distância até o
   * quadro, dreno, fluido e corrente máxima da placa → materiais do cadastro com as quantidades (App.Refrigeracao.kit).
   */
  function kitSplit(equipamentos, aoIncluir) {
    const RF = App.Refrigeracao;
    const o = { btu: 12000, linha: 5, curvas: 4, quadro: 10, dreno: 2, fluido: 'R-410A', imax: RF.classe(12000).imax, tensao: 220 };
    const resumo = h('div.kit-split-resumo');
    const desenharResumo = function () {
      const k = RF.kit(o, equipamentos);
      resumo.innerHTML = '';
      resumo.appendChild(h('div.nota',
        h('strong', k.classe.rot + ': '), 'linhas ' + k.linhas.liquido + '" (líquido) e ' + k.linhas.succao + '" (sucção) · C.M.E. ' + U.fmt(k.cme, 1) + ' m · ',
        'disjuntor ' + k.circuito.disjuntor + ' A curva C e cabo ' + U.fmtSmart(k.circuito.secao, 1) + ' mm² (Ib = 1,25 × ' + U.fmt(k.imax, 1) + ' A = ' + U.fmt(k.circuito.ib, 1) + ' A; queda ' + U.fmt(k.circuito.quedaPct, 1) + ' %) · ',
        'carga adicional ' + (k.cargaKg > 0 ? U.fmt(k.cargaKg, 2) + ' kg de ' + k.fluido + ' (' + k.classe.gpm + ' g/m acima de 7,5 m)' : 'nenhuma (linha até 7,5 m)') + '.'));
      if (k.avisos.length) resumo.appendChild(h('ul.kit-split-avisos', k.avisos.map(function (t) { return h('li', t); })));
      resumo.appendChild(k.itens.length
        ? h('div.tabela-rolagem', h('table.tabela.compacta', h('thead', h('tr', h('th', 'Material'), h('th.num', 'Qtd.'), h('th', 'Un.'))),
          h('tbody', k.itens.map(function (x) { return h('tr', h('td', x.e.descricao), h('td.num', U.fmtSmart(x.qtd, 2)), h('td', x.e.unidade || 'un')); }))))
        : h('div.nota.aviso', 'Nenhum material ativo do cadastro serve para esta instalação (Equipamentos › Materiais e insumos de refrigeração).'));
      return k;
    };
    const corpo = h('div', novaGrade(), resumo);
    function desenharTudo() { corpo.replaceChild(novaGrade(), corpo.firstChild); desenharResumo(); }
    function novaGrade() {
      return UI.grade([
        { k: 'btu', label: 'Capacidade do split', type: 'select', options: RF.CLASSES.map(function (c) { return { v: c.btu, t: c.rot }; }),
          onChange: function () { o.btu = Number(o.btu); o.imax = RF.classe(o.btu).imax; desenharTudo(); } },
        { k: 'linha', label: 'Linha frigorífica (comprimento linear)', type: 'number', suffix: 'm' },
        { k: 'curvas', label: 'Curvas / conexões', type: 'number', help: 'C.M.E. = linha + 0,3 m por curva (manual do fabricante).' },
        { k: 'quadro', label: 'Distância até o quadro', type: 'number', suffix: 'm' },
        { k: 'dreno', label: 'Dreno', type: 'number', suffix: 'm' },
        { k: 'fluido', label: 'Fluido refrigerante', type: 'select', options: ['R-410A', 'R-32'] },
        { k: 'imax', label: 'Corrente máxima da placa', type: 'number', suffix: 'A', help: 'Do manual / etiqueta do modelo (padrão: referência da classe).' }
      ], o, function () { desenharResumo(); }, 4);
    }
    desenharResumo();
    UI.modal({ titulo: '❄️ Kit de instalação de split', largo: true, corpo: corpo, acoes: [
      { label: 'Cancelar' },
      { label: 'Incluir os materiais', primario: true, onClick: function () { const k = RF.kit(o, equipamentos); if (!k.itens.length) { UI.toast('Nenhum material para incluir.', 'erro'); return false; } aoIncluir(k.itens); UI.toast(k.itens.length + ' materiais do kit ' + k.classe.rot + ' incluídos.', 'ok'); return true; } }
    ] });
  }

  function formulario(cont, id, qs) {
    const ctx = C.contexto();
    let a;
    if (id) {
      const salvo = S.get('avulsas', id);
      if (!salvo) { UI.toast('Proposta não encontrada.', 'erro'); UI.ir('#/avulsas'); return; }
      a = U.clone(salvo);
      const base = A.novo(ctx);
      Object.keys(base).forEach(function (k) { if (a[k] === undefined && k !== '_seq' && k !== 'numero') a[k] = U.clone(base[k]); });
    } else {
      a = A.novo(ctx);
      if (qs && qs.get('cliente')) a.clienteId = qs.get('cliente');
    }
    let sujo = !id;
    const inicial = id ? null : JSON.stringify(a);
    const alterada = function () { return sujo && (a.id || JSON.stringify(a) !== inicial); };
    UI.guarda = function () { return !alterada() || confirm('A proposta tem alterações não salvas. Deseja sair mesmo assim?'); };
    window.onbeforeunload = function (e) { if (alterada() && document.body.contains(cont.firstChild)) { e.preventDefault(); e.returnValue = ''; } };

    const btnSalvar = h('button.btn', { type: 'button', onclick: function () { salvar(true); } }, 'Salvar');
    const btnPdf = h('button.btn.primario', { type: 'button', onclick: function () { gerar('pdf'); } }, '⬇ Proposta em PDF');
    const btnDocx = h('button.btn', { type: 'button', onclick: function () { gerar('docx'); } }, '⬇ Word (.docx)');
    const btnVer = h('button.btn', {
      type: 'button', onclick: function () {
        if (!a.clienteId) { UI.toast('Selecione o cliente.', 'erro'); return; }
        if (!a.itens.length) { UI.toast('Adicione ao menos um serviço.', 'erro'); return; }
        App.Visualizar.abrir(function () { return A.gerarPdf(a, C.contexto()); }, { titulo: 'Proposta avulsa ' + (a.numero || '') });
      }
    }, '👁 Visualizar');
    const btnEnviar = h('button.btn', {
      type: 'button', onclick: function () {
        if (!a.clienteId) { UI.toast('Selecione o cliente.', 'erro'); return; }
        if (!a.itens.length) { UI.toast('Adicione ao menos um serviço.', 'erro'); return; }
        if ((sujo || !a.id) && !salvar(false)) return;
        App.enviarAvulsa(a, function () { salvar(false); desenhar('ident'); });
      }
    }, '📲 Enviar ao cliente');
    const titulo = h('h1', id ? 'Proposta ' + a.numero : 'Nova proposta de serviços');
    cont.appendChild(h('div.pagina-topo', h('div', titulo, h('p.sub', 'Serviços complementares à energia solar.')), h('div.acoes', btnSalvar, btnEnviar, btnVer, btnDocx, btnPdf)));

    const colForm = h('div.form-col');
    const nav = h('nav.passos');
    const resumo = h('aside.resumo-col');
    cont.appendChild(h('div.form-layout', h('div', nav, colForm), resumo));
    const secoes = {};
    function secao(chave, tituloSec, construir) {
      const corpo = h('div.secao-corpo');
      const el = h('section.card.secao#sec-' + chave, h('h2', tituloSec), corpo);
      secoes[chave] = { el: el, corpo: corpo, construir: construir };
      colForm.appendChild(el);
      nav.appendChild(h('a', { href: 'javascript:void 0', onclick: function () { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, tituloSec));
    }
    function desenhar(chave) { const s = secoes[chave]; s.corpo.innerHTML = ''; s.construir(s.corpo); }
    const mudou = function () { sujo = true; atualizarTotais(); atualizarResumo(); };

    secao('ident', 'Identificação', function (c) {
      c.appendChild(UI.grade([
        { k: 'numero', label: 'Nº da proposta', readonly: true, help: a.id ? 'Gerado automaticamente.' : 'Automático — confirmado ao salvar.' },
        { k: 'data', label: 'Data de emissão', type: 'date' },
        { k: 'validadeDias', label: 'Validade', type: 'int', suffix: 'dias' },
        { k: 'status', label: 'Situação', type: 'select', options: D.STATUS.map(function (s) { return { v: s.id, t: s.label }; }) },
        { k: 'titulo', label: 'Título (capa)', cls: 'span2' }
      ], a, function (k) {
        if (k === 'data' && !a.id) { const n = S.proximoNumero(a.data); a.numero = n.numero; a._seq = n; desenhar('ident'); }
        mudou();
      }, 3));
    });

    secao('cliente', 'Cliente', function (c) {
      const opts = [{ v: '', t: '— selecione —' }].concat(ctx.clientes.slice().sort(function (x, y) { return String(x.nome).localeCompare(String(y.nome), 'pt-BR'); })
        .map(function (x) { return { v: x.id, t: x.nome + (x.cidade ? ' — ' + x.cidade : '') }; }));
      c.appendChild(h('div.linha-campo',
        UI.campo({ k: 'clienteId', label: 'Cliente', type: 'select', options: opts, required: true, cls: 'cresce' }, a, mudou),
        h('a.btn', { href: '#/clientes' }, 'Cadastro de clientes')));
      c.appendChild(UI.campo({ k: 'localExecucao', label: 'Local de execução (se diferente do endereço do cliente)' }, a, mudou));
    });

    const totaisEl = h('div.avulsa-totais');
    let subMateriais = null;
    function atualizarTotais() {
      const r = A.calcular(a, ctx);
      totaisEl.innerHTML = '';
      if (r.materiais > 0) {
        totaisEl.appendChild(h('span', 'Serviços: ', h('strong', U.brl(r.servicos))));
        totaisEl.appendChild(h('span', 'Materiais: ', h('strong', U.brl(r.materiais))));
      } else totaisEl.appendChild(h('span', 'Subtotal: ', h('strong', U.brl(r.subtotal))));
      if (subMateriais) subMateriais.textContent = 'Subtotal dos materiais: ' + U.brl(r.materiais);
      if (r.desconto > 0) totaisEl.appendChild(h('span', 'Desconto: ', h('strong', '- ' + U.brl(r.desconto))));
      totaisEl.appendChild(h('span', 'Total: ', h('strong', U.brl(r.total))));
    }

    secao('servicos', 'Serviços', function (c) {
      const tb = h('tbody');
      a.itens.forEach(function (it, i) {
        const sub = h('td.num');
        const atual = function () { sub.textContent = U.brl(U.numOr(it.qtd, 0) * U.numOr(it.precoUnit, 0)); mudou(); };
        tb.appendChild(h('tr',
          h('td.num', String(i + 1)),
          h('td', { style: { minWidth: '260px' } }, UI.campo({ k: 'descricao' }, it, atual), UI.campo({ k: 'detalhes', type: 'textarea', rows: 2, placeholder: 'Escopo / detalhes (opcional)' }, it, atual)),
          h('td', { style: { width: '80px' } }, UI.campo({ k: 'qtd', type: 'number' }, it, atual)),
          h('td', { style: { width: '84px' } }, UI.campo({ k: 'unidade', type: 'select', options: D.UNIDADES_SERVICO.indexOf(it.unidade) >= 0 || !it.unidade ? D.UNIDADES_SERVICO : D.UNIDADES_SERVICO.concat([it.unidade]) }, it, atual)),
          h('td', { style: { width: '130px' } }, UI.campo({ k: 'precoUnit', type: 'money' }, it, atual)),
          sub,
          h('td.acoes-col', h('button.btn-icone.perigo', { type: 'button', title: 'Remover', 'aria-label': 'Remover serviço', onclick: function () { a.itens.splice(i, 1); mudou(); desenhar('servicos'); } }, '×'))));
        sub.textContent = U.brl(U.numOr(it.qtd, 0) * U.numOr(it.precoUnit, 0));
      });
      if (a.itens.length) {
        c.appendChild(h('div.tabela-rolagem', h('table.tabela.editavel.itens',
          h('thead', h('tr', ['#', 'Serviço', 'Qtd.', 'Un.', 'Preço unit.', 'Subtotal', ''].map(function (t) { return h('th', t); }))), tb)));
      } else {
        c.appendChild(h('div.nota', 'Adicione serviços do catálogo ou um item avulso.'));
      }
      const servs = S.list('servicos').filter(function (s) { return s.ativo !== false; });
      const selAdd = h('select', h('option', { value: '' }, '+ Adicionar serviço do catálogo…'));
      D.CATEGORIAS_SERVICO.concat(['']).forEach(function (cat) {
        const doGrupo = servs.filter(function (s) { return cat ? s.categoria === cat : D.CATEGORIAS_SERVICO.indexOf(s.categoria) < 0; });
        if (!doGrupo.length) return;
        const og = h('optgroup', { label: cat || 'Outros' });
        doGrupo.forEach(function (s) { og.appendChild(h('option', { value: s.id }, s.descricao + (U.num(s.preco) > 0 ? ' — ' + U.brl(U.num(s.preco)) + '/' + s.unidade : ''))); });
        selAdd.appendChild(og);
      });
      selAdd.addEventListener('change', function () {
        const s = servs.find(function (x) { return x.id === selAdd.value; });
        if (!s) return;
        a.itens.push(A.itemDeServico(s));
        mudou();
        desenhar('servicos');
      });
      c.appendChild(h('div.barra-itens', selAdd,
        h('button.btn.pequeno', { type: 'button', onclick: function () { a.itens.push({ id: U.uid(), servicoId: null, descricao: 'Novo serviço', detalhes: '', qtd: 1, unidade: 'vb', precoUnit: 0 }); mudou(); desenhar('servicos'); } }, '+ Item avulso'),
        h('a.btn.pequeno', { href: '#/servicos' }, 'Gerenciar catálogo')));
      c.appendChild(UI.grade([{ k: 'desconto', label: 'Desconto', type: 'money' }], a, mudou, 3));
      c.appendChild(totaisEl);
      atualizarTotais();
    });

    secao('materiais', 'Materiais utilizados', function (c) {
      if (!Array.isArray(a.materiais)) a.materiais = [];
      c.appendChild(h('p.ajuda-sec', 'Materiais aplicados no serviço: entram no valor total e aparecem na proposta em uma tabela própria. Sem preço, o item sai como “Incluso” (fornecido dentro do valor dos serviços).'));
      const tb = h('tbody');
      a.materiais.forEach(function (m, i) {
        const sub = h('td.num');
        // custo da cotação do fornecedor (aplicada pelo pedido de compra) e a margem do preço atual sobre ele
        const custoEl = h('div.mini.custo-cotado');
        const pintarCusto = function () {
          const cu = U.numOr(m.custo, 0), pr = U.numOr(m.precoUnit, 0);
          custoEl.textContent = cu > 0 ? 'custo ' + U.brl(cu) + (pr > 0 ? ' (' + (pr >= cu ? '+' : '−') + U.fmtSmart(Math.abs(pr / cu - 1) * 100, 1) + '%)' : '') : '';
          custoEl.hidden = !(cu > 0);
          custoEl.title = m.cotacao ? ['Cotação ' + (m.cotacao.numero || ''), m.cotacao.fornecedor, m.cotacao.data ? U.dataBR(m.cotacao.data) : ''].filter(Boolean).join(' · ') : 'Custo do cadastro de materiais';
        };
        pintarCusto();
        const atual = function () { sub.textContent = U.numOr(m.precoUnit, 0) > 0 ? U.brl(U.numOr(m.qtd, 0) * U.numOr(m.precoUnit, 0)) : 'Incluso'; pintarCusto(); mudou(); };
        const unidades = A.UNIDADES_MATERIAL.indexOf(m.unidade) >= 0 || !m.unidade ? A.UNIDADES_MATERIAL : A.UNIDADES_MATERIAL.concat([m.unidade]);
        tb.appendChild(h('tr',
          h('td.num', String(i + 1)),
          h('td', { style: { minWidth: '260px' } }, UI.campo({ k: 'descricao' }, m, atual)),
          h('td', { style: { width: '80px' } }, UI.campo({ k: 'qtd', type: 'number' }, m, atual)),
          h('td', { style: { width: '84px' } }, UI.campo({ k: 'unidade', type: 'select', options: unidades }, m, atual)),
          h('td', { style: { width: '130px' } }, UI.campo({ k: 'precoUnit', type: 'money' }, m, atual), custoEl),
          sub,
          h('td.acoes-col', h('button.btn-icone.perigo', { type: 'button', title: 'Remover', 'aria-label': 'Remover material', onclick: function () { a.materiais.splice(i, 1); mudou(); desenhar('materiais'); } }, '×'))));
        sub.textContent = U.numOr(m.precoUnit, 0) > 0 ? U.brl(U.numOr(m.qtd, 0) * U.numOr(m.precoUnit, 0)) : 'Incluso';
      });
      if (a.materiais.length) {
        c.appendChild(h('div.tabela-rolagem', h('table.tabela.editavel.itens',
          h('thead', h('tr', ['#', 'Material', 'Qtd.', 'Un.', 'Preço unit.', 'Subtotal', ''].map(function (t) { return h('th', t); }))), tb)));
      } else {
        c.appendChild(h('div.nota', 'Nenhum material. Adicione do cadastro de equipamentos e materiais ou um item avulso.'));
      }
      const selMat = h('select', h('option', { value: '' }, '+ Adicionar do cadastro de materiais…'));
      const ordemMat = { material: 0, refrigeracao: 1 };
      const tiposMat = D.TIPOS_EQUIP.slice().sort(function (x, y) { return (x.id in ordemMat ? ordemMat[x.id] : 9) - (y.id in ordemMat ? ordemMat[y.id] : 9); });
      tiposMat.forEach(function (tp) {
        const og = h('optgroup', { label: tp.label });
        // materiais só da proposta solar (cabos CC, conectores…) não aparecem aqui
        ctx.equipamentos.filter(function (e) { return e.tipo === tp.id && e.ativo !== false && C.usoMaterial(e, ctx) !== 'solar'; }).forEach(function (e) {
          og.appendChild(h('option', { value: e.id }, C.nomeEquip(e) + (U.num(e.preco) > 0 ? ' — ' + U.brl(U.num(e.preco)) : '')));
        });
        if (og.children.length) selMat.appendChild(og);
      });
      selMat.addEventListener('change', function () {
        const e = ctx.equipamentos.find(function (x) { return x.id === selMat.value; });
        if (!e) return;
        a.materiais.push(A.itemDeMaterial(e, A.margemMateriais(a, ctx)));
        mudou();
        desenhar('materiais');
      });
      subMateriais = h('span.total-itens');
      c.appendChild(h('div.barra-itens', selMat,
        h('button.btn.pequeno', { type: 'button', onclick: function () { a.materiais.push({ id: U.uid(), equipamentoId: null, descricao: 'Novo material', qtd: 1, unidade: 'un', precoUnit: 0 }); mudou(); desenhar('materiais'); } }, '+ Material avulso'),
        h('button.btn.pequeno', { type: 'button', title: 'Materiais da instalação de um split pela capacidade e pelas distâncias', onclick: function () {
          kitSplit(ctx.equipamentos, function (itens) {
            itens.forEach(function (x) { const it = A.itemDeMaterial(x.e, A.margemMateriais(a, ctx)); it.qtd = x.qtd; a.materiais.push(it); });
            mudou(); desenhar('materiais');
          });
        } }, '❄️ Kit de instalação de split'),
        App.Acesso.podeGravar('compras') ? h('button.btn.pequeno.btn-pedir-cotacao', { type: 'button', title: 'Pedido de compra na situação Cotação com os materiais, para o fornecedor informar os preços', onclick: pedirCotacao }, '🛒 Pedir cotação') : null,
        h('a.btn.pequeno', { href: '#/equipamentos?tipo=material&uso=avulsa' }, 'Cadastro de materiais'),
        subMateriais));
      const cots = cotacoes();
      if (cots.length) c.appendChild(listaCotacoes(cots));
      atualizarTotais();
    });

    /* ---------- cotação dos materiais (pedido de compra) e volta dos preços */
    function cotacoes() {
      if (!a.id || !App.Acesso.podeLer('compras')) return [];
      return S.list('compras').filter(function (x) { return x.avulsaId === a.id; }).sort(function (x, y) { return String(y.data).localeCompare(String(x.data)) || String(y.numero).localeCompare(String(x.numero)); });
    }

    function pedirCotacao() {
      const mats = (a.materiais || []).filter(function (m) { return String(m.descricao || '').trim() && U.numOr(m.qtd, 0) > 0; });
      if (!mats.length) { UI.toast('Inclua os materiais (com quantidade) antes de pedir a cotação.', 'erro'); return; }
      if ((sujo || !a.id) && !salvar(false)) return;
      UI.ir('#/compra/nova?avulsa=' + a.id);
    }

    function listaCotacoes(cots) {
      const Cp = App.Compra;
      const info = cots.map(function (x) {
        const itens = (x.itens || []).filter(function (it) { return String(it.descricao || '').trim(); });
        const comPreco = itens.filter(function (it) { return Cp.totalItem(it) > 0; }).length;
        return { c: x, itens: itens.length, comPreco: comPreco, total: Cp.totais(x).total };
      });
      // menor total entre as cotações completas (todos os itens com preço), quando há mais de uma para comparar
      const completas = info.filter(function (x) { return x.itens && x.comPreco === x.itens && x.c.situacao !== 'cancelado'; });
      const menor = completas.length > 1 ? completas.reduce(function (m, x) { return x.total < m.total ? x : m; }) : null;
      const box = h('div.cotacoes-avulsa', h('h4.secao-form', 'Cotações dos materiais'));
      info.forEach(function (x) {
        const st = Cp.SITUACOES.find(function (s) { return s.id === x.c.situacao; }) || Cp.SITUACOES[0];
        box.appendChild(h('div.cotacao-linha',
          h('div.cotacao-info',
            h('strong', x.c.numero || '—'), ' ', UI.badge(st.label, st.cor), x === menor ? UI.badge('Menor total', 'ok') : null,
            h('div.mini', [(x.c.fornecedor && x.c.fornecedor.nome) || 'Fornecedor a definir',
              x.comPreco ? x.comPreco + ' de ' + x.itens + ' itens com preço · ' + U.brl(x.total) : 'aguardando os preços',
              x.c.avulsaAtualizadaEm ? 'aplicada em ' + U.dataBR(x.c.avulsaAtualizadaEm) : ''].filter(Boolean).join(' · '))),
          h('div.cotacao-acoes',
            h('a.btn.pequeno', { href: '#/compra/' + x.c.id }, 'Abrir'),
            x.comPreco && App.Acesso.podeGravar('compras') ? h('button.btn.pequeno.primario', { type: 'button', onclick: function () { aplicarCotacao(x.c); } }, 'Aplicar preços') : null)));
      });
      return box;
    }

    function aplicarCotacao(comp) {
      const cp = U.clone(comp);
      App.cotacaoNaAvulsa(cp, a, function () {
        try { S.save('compras', cp); } catch (e) { UI.toast(e.message, 'erro'); return false; }
        if (!salvar(false)) return false;
        desenhar('materiais');
        return true;
      });
    }

    secao('condicoes', 'Prazo, garantia e pagamento', function (c) {
      c.appendChild(UI.grade([
        { k: 'prazo', label: 'Prazo de execução' },
        { k: 'garantia', label: 'Garantia dos serviços', type: 'textarea', cls: 'span2' },
        { k: 'observacoes', label: 'Observações', type: 'textarea', cls: 'span2' }
      ], a, mudou, 2));
      const lista = h('div.lista-pagamentos');
      ctx.pagamentos.filter(function (pg) { return pg.ativo !== false; }).forEach(function (pg) {
        const cb = h('input', { type: 'checkbox' });
        cb.checked = !Array.isArray(a.pagamentosIds) || a.pagamentosIds.indexOf(pg.id) >= 0;
        cb.addEventListener('change', function () {
          const ids = Array.isArray(a.pagamentosIds) ? a.pagamentosIds : ctx.pagamentos.map(function (x) { return x.id; });
          a.pagamentosIds = cb.checked ? ids.concat([pg.id]).filter(function (v, i, arr) { return arr.indexOf(v) === i; }) : ids.filter(function (x) { return x !== pg.id; });
          mudou();
        });
        lista.appendChild(h('label.check', cb, ' ', pg.nome + (pg.tipo === 'avista' ? '' : ' ' + pg.parcelas + 'x') + (pg.obs ? ' (' + pg.obs + ')' : '')));
      });
      c.appendChild(h('div.campo', h('label', 'Opções de pagamento exibidas'), lista));
    });

    secao('textos', 'Textos da proposta', function (c) {
      c.appendChild(UI.grade([
        { k: 'apresentacao', label: 'Apresentação', type: 'textarea', rows: 3, cls: 'span2' },
        { k: 'inclusos', label: 'Itens inclusos (um por linha)', type: 'linhas' },
        { k: 'naoInclusos', label: 'Itens não inclusos (um por linha)', type: 'linhas' }
      ], a, mudou, 2));
    });

    function atualizarResumo() {
      const r = A.calcular(a, ctx);
      const cli = ctx.clientes.find(function (x) { return x.id === a.clienteId; });
      const pend = [];
      if (!a.clienteId) pend.push('Selecione o cliente.');
      if (!a.itens.length) pend.push('Adicione ao menos um serviço.');
      else if (!(r.total > 0)) pend.push('Informe os preços dos serviços.');
      resumo.innerHTML = '';
      resumo.appendChild(h('div.resumo-topo', UI.badge('Serviços', 'azul'), a.numero ? UI.badge(a.numero, 'cinza') : null));
      resumo.appendChild(h('div.kpis',
        h('div.kpi.grande', h('span', 'Valor total'), h('strong', U.brl(r.total))),
        h('div.kpi', h('span', 'Serviços'), h('strong', String(a.itens.length))),
        (a.materiais || []).length ? h('div.kpi', h('span', 'Materiais'), h('strong', U.brl(r.materiais)), (function () {
          // margem sobre os materiais com custo de cotação
          const comCusto = (a.materiais || []).filter(function (m) { return U.numOr(m.custo, 0) > 0 && U.numOr(m.precoUnit, 0) > 0; });
          if (!comCusto.length) return null;
          const custo = comCusto.reduce(function (s, m) { return s + U.numOr(m.qtd, 0) * U.num(m.custo); }, 0);
          const venda = comCusto.reduce(function (s, m) { return s + U.numOr(m.qtd, 0) * U.num(m.precoUnit); }, 0);
          return h('small', 'custo cotado ' + U.brl(custo) + ' · margem ' + U.brl(venda - custo));
        })()) : null,
        h('div.kpi', h('span', 'Validade'), h('strong', (a.validadeDias || 0) + ' dias'))));
      resumo.appendChild(h('p.mini', cli ? cli.nome : 'Sem cliente'));
      resumo.appendChild(pend.length ? h('div.nota.aviso', h('ul', pend.map(function (x) { return h('li', x); }))) : h('div.nota.ok', 'Pronta para gerar.'));
      resumo.appendChild(h('div.resumo-acoes',
        h('button.btn', { type: 'button', onclick: function () { salvar(true); } }, 'Salvar'),
        h('button.btn', { type: 'button', onclick: function () { gerar('docx'); } }, 'DOCX'),
        h('button.btn.primario', { type: 'button', onclick: function () { gerar('pdf'); } }, 'PDF')));
      // aprovada: recibos de pagamento (financeiro)
      if (a.id && a.status === 'aprovada' && App.recibosDoDocumento) {
        const rcs = App.recibosDoDocumento('avulsa', a);
        if (rcs) resumo.appendChild(rcs);
      }
    }

    function salvar(avisar) {
      if (!a.clienteId) { UI.toast('Selecione o cliente antes de salvar.', 'erro'); secoes.cliente.el.scrollIntoView({ behavior: 'smooth' }); return false; }
      const cli = ctx.clientes.find(function (x) { return x.id === a.clienteId; });
      const novo = !a.id;
      if (novo) { const n = S.proximoNumero(a.data); a.numero = n.numero; a._seq = n; }
      const seq = a._seq;
      delete a._seq;
      a.clienteNome = cli ? cli.nome : '';
      a.total = A.calcular(a, ctx).total;
      try { S.save('avulsas', a); } catch (e) { UI.toast(e.message, 'erro'); return false; }
      if (seq) S.reservarNumero(seq.dia, seq.seq, seq.chave);
      sujo = false;
      if (novo) { UI.substituirHash('#/avulsa/' + a.id); titulo.textContent = 'Proposta ' + a.numero; }
      desenhar('ident');
      atualizarResumo();
      if (avisar) UI.toast('Proposta ' + a.numero + ' salva.', 'ok');
      return true;
    }

    async function gerar(formato) {
      if (!a.clienteId) { UI.toast('Selecione o cliente.', 'erro'); return; }
      if (!a.itens.length) { UI.toast('Adicione ao menos um serviço.', 'erro'); return; }
      if (sujo && !salvar(false)) return;
      await baixar(a, formato, formato === 'pdf' ? btnPdf : btnDocx);
    }

    Object.keys(secoes).forEach(desenhar);
    atualizarResumo();
  }
})(window.App);
