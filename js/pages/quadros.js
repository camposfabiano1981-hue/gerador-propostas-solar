/*
 * Execução › Quadros elétricos: quadro de cargas e diagramas unifilar e multifilar do quadro de distribuição, no padrão do
 * AltoQi. Os circuitos são dimensionados ao digitar (NBR 5410, App.QuadroCalc); a prancha A1 aparece na própria tela e sai em
 * PDF e em DXF para o AutoCAD (App.QuadroDesenho).
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U, UI = App.UI, S = App.Store;
  const h = U.h;
  const COL = 'quadros';

  function QC() { return App.QuadroCalc; }
  function QD() { return App.QuadroDesenho; }

  function cliente(q) { return (q && q.clienteId && S.get('clientes', q.clienteId)) || null; }
  function contexto(q) { return { empresa: S.config().empresa || {}, cliente: cliente(q) || {} }; }
  function rotuloCli(q) { const c = cliente(q); return (c && c.nome) || q.obra || '—'; }
  function nomeArquivo(q, ext) {
    const c = cliente(q);
    return ['Quadro', U.slug(q.nome || 'QD'), U.slug((c && c.nome) || q.obra || 'Obra')].join('-') + '.' + ext;
  }

  async function baixarPdf(q, botao) {
    const rot = botao ? botao.textContent : '';
    if (botao) { botao.disabled = true; botao.textContent = 'Gerando…'; }
    try {
      const des = QD().montar(q, contexto(q));
      let logo = null;
      try { logo = (await App.Documento.prepararLogo((S.config().empresa || {}).logo)).dataURL; } catch (e) { logo = null; }
      const bytes = await QD().pdf(des, { logo: logo, titulo: 'Quadro de cargas e diagramas - ' + (q.nome || 'QD') });
      U.download(new Blob([bytes], { type: 'application/pdf' }), nomeArquivo(q, 'pdf'));
      UI.toast('Prancha gerada: ' + nomeArquivo(q, 'pdf'), 'ok');
    } catch (e) {
      console.error(e);
      UI.toast('Falha ao gerar o PDF: ' + e.message, 'erro');
    } finally {
      if (botao) { botao.disabled = false; botao.textContent = rot; }
    }
  }

  function baixarDxf(q) {
    try {
      const des = QD().montar(q, contexto(q));
      U.download(new Blob([QD().dxf(des)], { type: 'application/dxf' }), nomeArquivo(q, 'dxf'));
      UI.toast('DXF gerado: ' + nomeArquivo(q, 'dxf') + ' (abre no AutoCAD; folha A1 em mm).', 'ok');
    } catch (e) {
      console.error(e);
      UI.toast('Falha ao gerar o DXF: ' + e.message, 'erro');
    }
  }

  /* ------------------------------------------------------------ lista */

  UI.rota('/quadros', function (cont) {
    const filtro = { q: '' };
    const box = h('div.card.sem-pad');
    function desenhar() {
      let lista = S.list(COL);
      const t = filtro.q.trim().toLowerCase();
      if (t) lista = lista.filter(function (q) { return [q.nome, q.descricao, q.obra, rotuloCli(q)].join(' ').toLowerCase().indexOf(t) >= 0; });
      lista.sort(function (a, b) { return String(b.atualizadoEm || '').localeCompare(String(a.atualizadoEm || '')); });
      box.innerHTML = '';
      if (!lista.length) {
        box.appendChild(h('div.vazio', h('p', S.list(COL).length ? 'Nenhum quadro encontrado.' : 'Nenhum quadro elétrico ainda.'),
          h('a.btn.primario', { href: '#/quadro/novo' }, '+ Novo quadro')));
        return;
      }
      const tb = h('tbody');
      lista.forEach(function (q) {
        let d = null;
        try { d = QC().dimensionar(q); } catch (e) { d = null; }
        tb.appendChild(h('tr', { onclick: function (e) { if (!e.target.closest('button')) UI.ir('#/quadro/' + q.id); } },
          h('td', h('strong', q.nome || 'QD'), h('div.mini', q.descricao || '')),
          h('td', rotuloCli(q)),
          h('td.num', String((q.circuitos || []).length)),
          h('td.num', d ? U.fmt(d.inst / 1000, 2) + ' kW' : '—'),
          h('td', d ? d.dg.polos + 'P ' + d.dg.corrente + ' A' : '—'),
          h('td', U.dataBR(String(q.atualizadoEm || '').slice(0, 10))),
          h('td.acoes-col',
            h('button.btn-icone', { type: 'button', title: 'PDF da prancha', 'aria-label': 'PDF da prancha', onclick: function (ev) { baixarPdf(q, ev.currentTarget); } }, '⬇'),
            h('button.btn-icone.perigo', {
              type: 'button', title: 'Excluir', 'aria-label': 'Excluir', onclick: async function () {
                if (await UI.confirmar('Excluir o quadro ' + (q.nome || '') + '? Esta ação não pode ser desfeita.', 'Excluir', true)) {
                  S.remove(COL, q.id); UI.toast('Quadro excluído.'); desenhar();
                }
              }
            }, '🗑'))));
      });
      box.appendChild(h('div.tabela-rolagem', h('table.tabela',
        h('thead', h('tr', h('th', 'Quadro'), h('th', 'Cliente / obra'), h('th.num', 'Circuitos'), h('th.num', 'Instalada'), h('th', 'Disjuntor geral'), h('th', 'Atualizado'), h('th.acoes-col', ''))),
        tb)));
    }
    const busca = h('input.busca', { type: 'search', placeholder: 'Quadro, cliente ou obra…', oninput: function () { filtro.q = busca.value; desenhar(); } });
    cont.appendChild(UI.cabecalho('Quadros elétricos', 'Quadro de cargas e diagramas unifilar e multifilar dos quadros de distribuição (NBR 5410, padrão AltoQi), em PDF e DXF.', [
      busca, h('a.btn.primario', { href: '#/quadro/novo' }, '+ Novo quadro')
    ]));
    cont.appendChild(box);
    desenhar();
  });

  /* ------------------------------------------------------------ editor */

  UI.rota('/quadro/novo', function (cont, params, qs) { editor(cont, null, qs); });
  UI.rota('/quadro/:id', function (cont, params) { editor(cont, params.id); });

  function editor(cont, id, qs) {
    let q;
    if (id) {
      const salvo = S.get(COL, id);
      if (!salvo) { UI.toast('Quadro não encontrado.', 'erro'); UI.ir('#/quadros'); return; }
      q = U.clone(salvo);
      const base = QC().novo();
      Object.keys(base).forEach(function (k) {
        if (q[k] === undefined) q[k] = U.clone(base[k]);
        else if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) Object.keys(base[k]).forEach(function (j) { if (q[k][j] === undefined) q[k][j] = base[k][j]; });
      });
    } else {
      q = QC().novo();
      q.data = U.todayISO();
      if (qs && qs.get('cliente')) q.clienteId = qs.get('cliente');
      QC().balancear(q);
    }
    let sujo = !id;
    UI.guarda = function () { return !sujo || confirm('O quadro tem alterações não salvas. Deseja sair mesmo assim?'); };

    const titulo = h('h1', id ? 'Quadro ' + (q.nome || '') : 'Novo quadro');
    const btnPdf = h('button.btn.primario', { type: 'button', onclick: function () { if (salvar(false)) baixarPdf(q, btnPdf); } }, '⬇ PDF (A1)');
    const btnDxf = h('button.btn', { type: 'button', onclick: function () { if (salvar(false)) baixarDxf(q); } }, '⬇ DXF (AutoCAD)');
    cont.appendChild(h('div.pagina-topo',
      h('div', titulo, h('p.sub', 'Quadro de cargas, diagrama unifilar e diagrama multifilar no padrão AltoQi. Os circuitos são dimensionados pela NBR 5410 enquanto você digita.')),
      h('div.acoes', h('a.btn', { href: '#/quadros' }, '← Quadros'), h('button.btn', { type: 'button', onclick: function () { salvar(true); } }, 'Salvar'), btnDxf, btnPdf)));

    function mudou() { sujo = true; agendar(); }

    // ---- dados do quadro
    const clientes = S.list('clientes').slice().sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome), 'pt-BR'); });
    const defsQuadro = [
      { k: 'nome', label: 'Nome do quadro', placeholder: 'QDG' },
      { k: 'descricao', label: 'Descrição', placeholder: 'Quadro de distribuição geral' },
      { k: 'clienteId', label: 'Cliente (carimbo)', type: 'select', options: [{ v: '', t: '— sem cliente —' }].concat(clientes.map(function (c) { return { v: c.id, t: c.nome }; })) },
      { k: 'obra', label: 'Obra (carimbo)', placeholder: 'Ex.: Restaurante — reforma elétrica e aumento de carga' },
      { k: 'endereco', label: 'Endereço da obra', placeholder: 'Vazio = endereço do cliente', cls: 'span2' },
      { k: 'data', label: 'Data', type: 'date' },
      { k: 'folha', label: 'Folha', placeholder: '01/01' },
      { k: 'tensao', label: 'Tensão (F-N / F-F)', type: 'select', options: [{ v: '127/220', t: '127/220 V' }, { v: '220/380', t: '220/380 V' }] },
      { k: 'ligacao', label: 'Ligação do quadro', type: 'select', options: [{ v: 'tri', t: 'Trifásica (3F+N)' }, { v: 'bi', t: 'Bifásica (2F+N)' }, { v: 'mono', t: 'Monofásica (F+N)' }] },
      { k: 'aterramento', label: 'Esquema de aterramento', type: 'select', options: ['TN-S', 'TN-C-S', 'TT'] },
      { k: 'montagem', label: 'Quadro', type: 'select', options: [{ v: 'sobrepor', t: 'De sobrepor' }, { v: 'embutir', t: 'De embutir' }] },
      { k: 'fd', label: 'Fator de demanda', type: 'number', help: 'Potência demandada = instalada × FD (alimentador e disjuntor geral).' },
      { k: 'temperatura', label: 'Temperatura ambiente', type: 'number', suffix: '°C' },
      { k: 'metodo', label: 'Método de instalação dos circuitos', type: 'select', options: [{ v: 'B1', t: 'B1 — eletroduto embutido/aparente' }, { v: 'D', t: 'D — eletroduto enterrado' }] },
      { k: 'dvCircuito', label: 'Queda máx. no circuito', type: 'number', suffix: '%' },
      { k: 'dvTotal', label: 'Queda máx. total', type: 'number', suffix: '%' },
      { k: 'iccCircuitos', label: 'Icc dos disjuntores dos circuitos', type: 'number', suffix: 'kA' },
      { k: 'disjuntorMin', label: 'Menor disjuntor adotado', type: 'select', options: [{ v: 6, t: '6 A' }, { v: 10, t: '10 A' }, { v: 16, t: '16 A' }] },
      { k: 'condutoMin', label: 'Menor eletroduto adotado', type: 'select', options: ['1/2"', '3/4"', '1"'] },
      { k: 'reservaModulos', label: 'Reserva de módulos no quadro', type: 'number', suffix: '%' }
    ];
    const defsAlim = [
      { k: 'alimentador.comprimento', label: 'Comprimento do alimentador', type: 'number', suffix: 'm' },
      { k: 'alimentador.isolacao', label: 'Cabo do alimentador', type: 'select', options: [{ v: 'EPR', t: 'EPR/XLPE 90 °C 0,6/1 kV' }, { v: 'PVC', t: 'PVC 70 °C 450/750 V' }] },
      { k: 'alimentador.metodo', label: 'Instalação do alimentador', type: 'select', options: [{ v: 'B1', t: 'B1 — eletroduto aparente/embutido' }, { v: 'D', t: 'D — eletroduto enterrado' }] },
      { k: 'alimentador.secao', label: 'Seção do alimentador (vazio = automática)', type: 'select', options: [{ v: '', t: 'Automática' }].concat(QC().SECOES.map(function (s) { return { v: s, t: QC().fmtSec(s) + ' mm²' }; })) },
      { k: 'alimentador.conduto', label: 'Eletroduto do alimentador', type: 'select', options: [{ v: '', t: 'Automático' }].concat(QC().ELETRODUTOS.map(function (e) { return e[0]; })) },
      { k: 'dg.corrente', label: 'Disjuntor geral (vazio = automático)', type: 'select', options: [{ v: '', t: 'Automático' }].concat(QC().DISJUNTORES.filter(function (d) { return d >= 16; }).map(function (d) { return { v: d, t: d + ' A' }; })) },
      { k: 'dg.icc', label: 'Icc do disjuntor geral', type: 'number', suffix: 'kA' },
      { k: 'dg.curva', label: 'Curva do disjuntor geral', type: 'select', options: ['B', 'C', 'D'] },
      { k: 'dps.ativo', label: 'DPS no quadro (cada fase e o neutro para o PE)', type: 'checkbox' },
      { k: 'dps.classe', label: 'Classe do DPS', type: 'select', options: ['I', 'II', 'I+II'] },
      { k: 'dps.uc', label: 'Uc do DPS', type: 'number', suffix: 'V' },
      { k: 'dps.imax', label: 'Imáx do DPS', type: 'number', suffix: 'kA' },
      { k: 'modulosExtras', label: 'Outros módulos DIN no quadro', type: 'int', help: 'Programador horário, contatores, relés… (entram na contagem de módulos).' },
      { k: 'itensExtras', label: 'Itens extras na lista de materiais (um por linha, "2 x Contator 25 A")', type: 'textarea', cls: 'span2' }
    ];
    const cardQuadro = h('div.card', h('h3', 'Dados do quadro'), UI.grade(defsQuadro, q, function (k) {
      if (k === 'ligacao') { q.circuitos.forEach(function (c) { c.fases = QC().fasesCircuito(c, q); }); desenharCircuitos(); }
      if (k === 'nome') titulo.textContent = 'Quadro ' + (q.nome || '');
      mudou();
    }, 4));
    const cardAlim = h('div.card', h('h3', 'Alimentador e proteção geral'), UI.grade(defsAlim, q, mudou, 4));

    // ---- circuitos
    const resumoBox = h('div.quadro-resumo');
    const avisosBox = h('div.quadro-avisos');
    const tabelaBox = h('div.tabela-rolagem');
    const cardCirc = h('div.card',
      h('div.quadro-circ-topo', h('h3', 'Circuitos'),
        h('div.acoes',
          h('button.btn', { type: 'button', title: 'Redistribui as fases dos circuitos mono e bifásicos para equilibrar a carga', onclick: function () { QC().balancear(q); desenharCircuitos(); mudou(); UI.toast('Fases balanceadas.', 'ok'); } }, '⚖ Balancear fases'),
          h('button.btn.primario', { type: 'button', onclick: function () { q.circuitos.push(novoCircuito()); desenharCircuitos(); mudou(); } }, '+ Circuito'))),
      h('p.ajuda-sec', 'Cargas no formato "quantidade x potência" (ex.: 12x36 + 2x18) ou a potência em W. Comprimento até o ponto mais distante; agrupamento = nº de circuitos no mesmo eletroduto (FCA). Seção e disjuntor mostram em azul o valor calculado; digite só para fixar outro.'),
      tabelaBox, resumoBox, avisosBox);

    function novoCircuito() {
      return { desc: '', tipo: 'tug', esquema: q.ligacao === 'mono' ? 'F+N+T' : 'F+N+T', fases: '', cargas: '', fp: 1, comprimento: 15, agrupamento: 1, dr: true, secao: '', disjuntor: '' };
    }

    const opcoesFases = function (c) {
      const nf = QC().esquema(c.esquema).nf, disp = QC().fasesDisponiveis(q);
      if (nf === 1) return disp;
      if (nf === 2) return disp.length === 3 ? ['RS', 'ST', 'TR'] : [disp.join('')];
      return [disp.join('')];
    };

    let celulas = [];
    function desenharCircuitos() {
      tabelaBox.innerHTML = '';
      celulas = [];
      const tb = h('tbody');
      q.circuitos.forEach(function (c, i) {
        const tp = QC().tipo(c.tipo);
        const sel = function (opts, k, aria, depois, cls) {
          const s = h('select' + (cls ? '.' + cls : ''), { 'aria-label': aria, onchange: function () { c[k] = s.value; if (depois) depois(); mudou(); } },
            opts.map(function (o) { const v = typeof o === 'object' ? o.v : o, t = typeof o === 'object' ? o.t : o; return h('option', { value: v }, t); }));
          s.value = c[k] == null ? '' : String(c[k]);
          return s;
        };
        const inp = function (k, aria, cls, ph) {
          return h('input' + (cls ? '.' + cls : ''), { type: 'text', value: c[k] == null ? '' : String(c[k]), placeholder: ph || '', 'aria-label': aria, oninput: function (ev) { c[k] = ev.target.value; mudou(); } });
        };
        c.fases = QC().fasesCircuito(c, q);
        const out = { p: h('td.num'), ip: h('td.num'), dv: h('td.num'), sec: inp('secao', 'Seção (vazio = automática)', 'curto.auto'), dj: inp('disjuntor', 'Disjuntor (vazio = automático)', 'curto.auto') };
        out.sec.title = 'Vazio = seção calculada (mostrada em azul). Digite para fixar a seção (mm²).';
        out.dj.title = 'Vazio = disjuntor calculado (mostrado em azul). Digite para fixar a corrente (A).';
        celulas[i] = out;
        tb.appendChild(h('tr' + (c.tipo === 'reserva' ? '.reserva' : ''),
          h('td.num', String(i + 1)),
          h('td', inp('desc', 'Descrição do circuito ' + (i + 1), 'desc', tp.t)),
          h('td', sel(QC().TIPOS.map(function (t) { return { v: t.id, t: t.curto }; }), 'tipo', 'Tipo', function () {
            const t2 = QC().tipo(c.tipo); c.fp = t2.fp; c.dr = t2.dr; if (c.tipo === 'reserva') c.cargas = ''; desenharCircuitos();
          }, 'tipo')),
          h('td', sel(QC().ESQUEMAS.filter(function (e) { return e.nf <= QC().fasesDisponiveis(q).length; }).map(function (e) { return { v: e.id, t: e.id }; }), 'esquema', 'Esquema', function () { c.fases = ''; c.fases = QC().fasesCircuito(c, q); desenharCircuitos(); }, 'esq')),
          h('td', sel(opcoesFases(c), 'fases', 'Fases', null, 'fs')),
          h('td', inp('cargas', 'Cargas do circuito ' + (i + 1), 'cargas', c.tipo === 'reserva' ? '—' : '12x36 + 2x18')),
          h('td', inp('fp', 'Fator de potência', 'curto')),
          h('td', inp('comprimento', 'Comprimento (m)', 'curto')),
          h('td', inp('agrupamento', 'Circuitos no mesmo eletroduto', 'curto')),
          h('td.centro', h('input', { type: 'checkbox', checked: !!c.dr, 'aria-label': 'DR 30 mA', onchange: function (ev) { c.dr = ev.target.checked; mudou(); } })),
          out.p, out.ip, h('td', out.sec), h('td', out.dj), out.dv,
          h('td.acoes-col',
            h('button.btn-icone', { type: 'button', title: 'Subir', 'aria-label': 'Subir', disabled: i === 0, onclick: function () { q.circuitos.splice(i - 1, 0, q.circuitos.splice(i, 1)[0]); desenharCircuitos(); mudou(); } }, '↑'),
            h('button.btn-icone', { type: 'button', title: 'Duplicar', 'aria-label': 'Duplicar', onclick: function () { q.circuitos.splice(i + 1, 0, U.clone(c)); desenharCircuitos(); mudou(); } }, '⧉'),
            h('button.btn-icone.perigo', { type: 'button', title: 'Remover', 'aria-label': 'Remover', onclick: function () { q.circuitos.splice(i, 1); desenharCircuitos(); mudou(); } }, '×'))));
      });
      tabelaBox.appendChild(h('table.tabela.quadro-circ',
        h('thead', h('tr', h('th.num', 'Nº'), h('th', 'Descrição'), h('th', 'Tipo'), h('th', 'Esquema'), h('th', 'Fases'), h('th', 'Cargas (qtd x W)'),
          h('th', 'FP'), h('th', 'Comp. (m)'), h('th', 'Agrup.'), h('th', 'DR'),
          h('th.num', 'P (W)'), h('th.num', 'Ip (A)'), h('th', 'Seção (mm²)'), h('th', 'Disj. (A)'), h('th.num', 'ΔV (%)'), h('th.acoes-col', ''))),
        tb));
      calcular();
    }

    // ---- resultado, avisos e prévia
    const previa = h('div.quadro-previa');
    const zoom = { v: 100 };
    const zoomIn = h('input', { type: 'range', min: '60', max: '400', step: '20', value: '100', 'aria-label': 'Zoom da prancha', oninput: function () { zoom.v = Number(zoomIn.value); aplicarZoom(); } });
    function aplicarZoom() { const s = previa.querySelector('svg'); if (s) s.style.width = zoom.v + '%'; }
    const cardPrevia = h('div.card', h('div.quadro-circ-topo', h('h3', 'Prancha A1 (prévia)'), h('label.quadro-zoom', 'Zoom ', zoomIn)), previa);

    function calcular() {
      let d;
      try { d = QC().dimensionar(q); } catch (e) { console.error(e); return; }
      d.linhas.forEach(function (l, i) {
        const o = celulas[i]; if (!o) return;
        o.p.textContent = l.reserva ? '—' : U.fmt(l.p, 0);
        o.ip.textContent = l.reserva ? '—' : U.fmt(l.ip, 1);
        o.sec.placeholder = l.sec;
        o.dj.placeholder = String(l.dj);
        o.dj.parentNode.title = l.polos + 'P ' + l.dj + ' A curva ' + l.curva + (l.dr ? ' + IDR ' + l.idr + ' A 30 mA' : '');
        o.dv.textContent = l.reserva ? '—' : U.fmt(l.dv, 2);
        o.dv.classList.toggle('erro-txt', l.dv > (U.num(q.dvCircuito) || 2) + 1e-9);
      });
      resumoBox.innerHTML = '';
      const fs = d.fases.map(function (f) { return f + ' ' + U.fmt(d.tot[f], 0) + ' W'; }).join(' · ');
      resumoBox.appendChild(h('div.quadro-totais',
        h('span', h('strong', 'Instalada: '), U.fmt(d.inst, 0) + ' W'),
        h('span', h('strong', 'Demandada: '), U.fmt(d.dem, 0) + ' W (FD ' + U.fmt(d.fd, 2) + ')'),
        h('span', h('strong', 'Fases: '), fs + ' (desequilíbrio ' + U.fmt(d.deseq, 1) + '%)'),
        h('span', h('strong', 'Alimentador: '), d.alim.texto + ' · ' + d.alim.isolacaoTxt + ' · ø' + d.alim.conduto + ' · ΔV ' + U.fmt(d.alim.dv, 2) + '%'),
        h('span', h('strong', 'Disjuntor geral: '), d.dg.polos + 'P ' + d.dg.corrente + ' A'),
        h('span', h('strong', 'Quadro: '), d.caixa + ' módulos DIN (' + d.modulos + ' ocupados)')));
      avisosBox.innerHTML = '';
      const av = d.avisos.filter(function (a) { return a.nivel !== 'info'; });
      if (av.length) avisosBox.appendChild(h('ul.quadro-avisos-lista', av.map(function (a) { return h('li.' + a.nivel, (a.nivel === 'erro' ? '⛔ ' : '⚠ ') + a.txt); })));
      desenharPrevia();
    }

    function desenharPrevia() {
      try {
        const des = QD().montar(q, contexto(q));
        previa.innerHTML = QD().svg(des);
        aplicarZoom();
      } catch (e) { console.error(e); previa.textContent = 'Não foi possível desenhar a prancha: ' + e.message; }
    }

    const agendar = U.debounce(calcular, 250);

    function salvar(avisar) {
      if (!String(q.nome || '').trim()) { UI.toast('Informe o nome do quadro.', 'erro'); return false; }
      if (!q.circuitos.length) { UI.toast('Inclua ao menos um circuito.', 'erro'); return false; }
      q.circuitos.forEach(function (c) { c.fases = QC().fasesCircuito(c, q); });
      const novo = !q.id;
      try { S.save(COL, q); } catch (e) { UI.toast(e.message, 'erro'); return false; }
      sujo = false;
      if (novo) UI.substituirHash('#/quadro/' + q.id);
      titulo.textContent = 'Quadro ' + (q.nome || '');
      if (avisar) UI.toast('Quadro ' + q.nome + ' salvo.', 'ok');
      return true;
    }

    cont.appendChild(cardQuadro);
    cont.appendChild(cardAlim);
    cont.appendChild(cardCirc);
    cont.appendChild(cardPrevia);
    desenharCircuitos();
  }

  App.Quadros = { baixarPdf: baixarPdf, baixarDxf: baixarDxf };
})(window.App);
