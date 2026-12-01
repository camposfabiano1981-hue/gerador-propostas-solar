/*
 * Execução › Comandos elétricos: diagramas de força e comando de motores, refrigeração e instalações prediais (partida direta,
 * reversão, estrela-triângulo, soft-starter, inversor, câmara fria, pump-down, condensadora, bomba por boia, iluminação por
 * fotocélula), com a simbologia IEC 60617 e a simulação na própria tela, como no CADe SIMU: as botoeiras, os seletores, os
 * disjuntores e o relé térmico são clicáveis no desenho e no painel, a tensão aparece em cada condutor e o motor gira.
 * O projeto sai em PDF (A3: força e comando; materiais, bornes e legenda) e em DXF para o AutoCAD (App.ComandoDesenho).
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U, UI = App.UI, S = App.Store;
  const h = U.h;
  const COL = 'comandos';
  function CC() { return App.ComandoCalc; }
  function CD() { return App.ComandoDesenho; }

  function cliente(p) { return (p && p.clienteId && S.get('clientes', p.clienteId)) || null; }
  function contexto(p) { return { empresa: S.config().empresa || {}, cliente: cliente(p) || {} }; }
  function rotulo(p) { const c = cliente(p); return (c && c.nome) || p.obra || '—'; }
  function nomeArquivo(p, ext) {
    const c = cliente(p);
    return ['Comando', U.slug(CC().modelo(p.modelo).nome), U.slug((c && c.nome) || p.obra || 'Obra')].join('-') + '.' + ext;
  }

  async function baixarPdf(p, botao) {
    const rot = botao ? botao.textContent : '';
    if (botao) { botao.disabled = true; botao.textContent = 'Gerando…'; }
    try {
      const lista = CD().montar(p, contexto(p));
      let logo = null;
      try { logo = (await App.Documento.prepararLogo((S.config().empresa || {}).logo)).dataURL; } catch (e) { logo = null; }
      const bytes = await App.QuadroDesenho.pdf(lista, { logo: logo, titulo: CC().modelo(p.modelo).nome + ' - ' + rotulo(p) });
      U.download(new Blob([bytes], { type: 'application/pdf' }), nomeArquivo(p, 'pdf'));
      UI.toast('Diagrama gerado (2 folhas A3): ' + nomeArquivo(p, 'pdf'), 'ok');
    } catch (e) {
      console.error(e);
      UI.toast('Falha ao gerar o PDF: ' + e.message, 'erro');
    } finally {
      if (botao) { botao.disabled = false; botao.textContent = rot; }
    }
  }
  function baixarDxf(p) {
    try {
      const lista = CD().montar(p, contexto(p));
      U.download(new Blob([App.QuadroDesenho.dxf(lista)], { type: 'application/dxf' }), nomeArquivo(p, 'dxf'));
      UI.toast('DXF gerado: ' + nomeArquivo(p, 'dxf') + ' (folhas A3 em mm, lado a lado).', 'ok');
    } catch (e) {
      console.error(e);
      UI.toast('Falha ao gerar o DXF: ' + e.message, 'erro');
    }
  }

  /* ------------------------------------------------------------ lista */
  UI.rota('/comandos', function (cont) {
    const filtro = { q: '' };
    const box = h('div.card.sem-pad');
    function desenhar() {
      let lista = S.list(COL).map(function (x) { return CC().normalizar(U.clone(x)); });
      const t = filtro.q.trim().toLowerCase();
      if (t) lista = lista.filter(function (p) { return [p.obra, rotulo(p), CC().modelo(p.modelo).nome].join(' ').toLowerCase().indexOf(t) >= 0; });
      lista.sort(function (a, b) { return String(b.atualizadoEm || '').localeCompare(String(a.atualizadoEm || '')); });
      box.innerHTML = '';
      if (!lista.length) {
        box.appendChild(h('div.vazio', h('p', S.list(COL).length ? 'Nenhum diagrama encontrado.' : 'Nenhum diagrama de comando ainda.'),
          h('a.btn.primario', { href: '#/comando/novo' }, '+ Novo diagrama de comando')));
        return;
      }
      const tb = h('tbody');
      lista.forEach(function (p) {
        let d = null;
        try { d = CC().dimensionar(p); } catch (e) { d = null; }
        const m = CC().modelo(p.modelo);
        tb.appendChild(h('tr', { onclick: function (e) { if (!e.target.closest('button')) UI.ir('#/comando/' + p.id); } },
          h('td', h('strong', rotulo(p)), h('div.mini', p.obra && cliente(p) ? p.obra : '')),
          h('td', m.nome, h('div.mini', m.grupo)),
          h('td', m.motor && d ? U.fmt(d.cv, 2) + ' cv · ' + d.V + ' V · ' + U.fmt(d.In, 1) + ' A' : '—'),
          h('td', U.dataBR(String(p.atualizadoEm || '').slice(0, 10))),
          h('td.acoes-col',
            h('button.btn-icone', { type: 'button', title: 'PDF', 'aria-label': 'PDF', onclick: function (ev) { baixarPdf(p, ev.currentTarget); } }, '⬇'),
            h('button.btn-icone.perigo', {
              type: 'button', title: 'Excluir', 'aria-label': 'Excluir', onclick: async function () {
                if (await UI.confirmar('Excluir o diagrama "' + m.nome + '" de ' + rotulo(p) + '? Esta ação não pode ser desfeita.', 'Excluir', true)) {
                  S.remove(COL, p.id); UI.toast('Diagrama excluído.'); desenhar();
                }
              }
            }, '🗑'))));
      });
      box.appendChild(h('div.tabela-rolagem', h('table.tabela',
        h('thead', h('tr', h('th', 'Cliente / obra'), h('th', 'Modelo'), h('th', 'Motor'), h('th', 'Atualizado'), h('th.acoes-col', ''))), tb)));
    }
    const busca = h('input.busca', { type: 'search', placeholder: 'Cliente, obra ou modelo…', oninput: function () { filtro.q = busca.value; desenhar(); } });
    cont.appendChild(UI.cabecalho('Comandos elétricos', 'Diagramas de força e comando (IEC 60617) de motores, refrigeração e instalações prediais, com dimensionamento, lista de materiais, régua de bornes e simulação — em PDF A3 e DXF.', [
      busca, h('a.btn.primario', { href: '#/comando/novo' }, '+ Novo diagrama de comando')
    ]));
    cont.appendChild(box);
    desenhar();
  });

  /* ------------------------------------------------------------ editor */
  UI.rota('/comando/novo', function (cont, params, qs) { editor(cont, null, qs); });
  UI.rota('/comando/:id', function (cont, params) { editor(cont, params.id); });

  function editor(cont, id, qs) {
    let p;
    if (id) {
      const salvo = S.get(COL, id);
      if (!salvo) { UI.toast('Diagrama não encontrado.', 'erro'); UI.ir('#/comandos'); return; }
      p = CC().normalizar(U.clone(salvo));
    } else {
      p = CC().novo();
      p.data = U.todayISO();
      if (qs && qs.get('cliente')) p.clienteId = qs.get('cliente');
      if (qs && qs.get('modelo') && CC().MODELOS.some(function (m) { return m.id === qs.get('modelo'); })) p.modelo = qs.get('modelo');
    }
    let sujo = !id;
    UI.guarda = function () { return !sujo || confirm('O diagrama tem alterações não salvas. Deseja sair mesmo assim?'); };

    const titulo = h('h1', id ? 'Comando — ' + rotulo(p) : 'Novo diagrama de comando');
    const btnPdf = h('button.btn.primario', { type: 'button', onclick: function () { if (salvar(false)) baixarPdf(p, btnPdf); } }, '⬇ PDF (A3)');
    const btnDxf = h('button.btn', { type: 'button', onclick: function () { if (salvar(false)) baixarDxf(p); } }, '⬇ DXF (AutoCAD)');
    cont.appendChild(h('div.pagina-topo',
      h('div', titulo, h('p.sub', 'Escolha o modelo e os dados do motor: o app desenha a força e o comando (IEC 60617), dimensiona contatores, proteções e cabos e simula o funcionamento — clique nas botoeiras do desenho.')),
      h('div.acoes', h('a.btn', { href: '#/comandos' }, '← Comandos'), h('button.btn', { type: 'button', onclick: function () { salvar(true); } }, 'Salvar'), btnDxf, btnPdf)));

    // ---- modelo
    const selModelo = h('select#cmd-modelo', { 'aria-label': 'Modelo de comando', onchange: function () { p.modelo = selModelo.value; sujo = true; desenharParametros(); reiniciar(); } });
    ['Motores', 'Refrigeração', 'Prediais'].forEach(function (g) {
      selModelo.appendChild(h('optgroup', { label: g }, CC().MODELOS.filter(function (m) { return m.grupo === g; }).map(function (m) { return h('option', { value: m.id }, m.nome); })));
    });
    selModelo.value = p.modelo;
    const clientes = S.list('clientes').slice().sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome), 'pt-BR'); });
    const defsObra = [
      { k: 'clienteId', label: 'Cliente (carimbo)', type: 'select', options: [{ v: '', t: '— sem cliente —' }].concat(clientes.map(function (c) { return { v: c.id, t: c.nome }; })) },
      { k: 'obra', label: 'Obra (carimbo)', placeholder: 'Ex.: Câmara fria do açougue — painel de comando', cls: 'span2' },
      { k: 'data', label: 'Data', type: 'date' },
      { k: 'desenhista', label: 'Desenho (carimbo)', placeholder: 'Iniciais' }
    ];
    cont.appendChild(h('div.card', h('div.cmd-topo', h('label.cmd-modelo', h('span', 'Modelo'), selModelo)),
      UI.grade(defsObra, p, function (k) { if (k === 'clienteId' || k === 'obra') titulo.textContent = 'Comando — ' + rotulo(p); mudou(); }, 4)));

    const boxParam = h('div.card');
    cont.appendChild(boxParam);
    function desenharParametros() {
      boxParam.innerHTML = '';
      const m = CC().modelo(p.modelo);
      const defs = [];
      if (m.motor) {
        defs.push({ k: 'cv', label: p.modelo === 'bomba' ? 'Motobomba' : /camara|pumpdown|condensadora/.test(p.modelo) ? 'Compressor' : 'Motor', type: 'select', options: CC().CV.map(function (c) { return { v: c, t: U.fmt(c, 2) + ' cv (' + U.fmt(c * 0.7355, 2) + ' kW)' }; }) });
        defs.push({ k: 'inPlaca', label: 'Corrente de placa (opcional)', type: 'number', suffix: 'A', help: 'Vazio = calculada pela potência (valores típicos de motor 4 polos).' });
        const eqp = /^(soft|inversor)$/.test(p.modelo);
        defs.push({ k: 'protecao', label: eqp ? 'Proteção da entrada' : 'Proteção do motor', type: 'select',
          options: eqp ? [{ v: 'dm+rt', t: 'Disjuntor-motor (curto; a sobrecarga fica no equipamento)' }, { v: 'aR', t: 'Disjuntor-motor + fusíveis ultrarrápidos aR (coordenação tipo 2)' }, { v: 'fus+rt', t: 'Fusíveis gL/gG (coordenação tipo 1)' }]
            : CC().PROTECOES.filter(function (x) { return !x.eqp; }).map(function (x) { return { v: x.id, t: x.t }; }),
          help: eqp ? 'Os fusíveis aR protegem os semicondutores contra curto; o modelo sai das tabelas WEG (SSW900, CFW500).' : '' });
      }
      defs.push({ k: 'tensao', label: 'Tensão da força (3~)', type: 'select', options: [{ v: '220', t: '220 V (220/127)' }, { v: '380', t: '380 V (380/220)' }, { v: '440', t: '440 V (440/254)' }] });
      defs.push({ k: 'comando', label: 'Tensão de comando', type: 'select', options: [{ v: 'FN', t: 'Fase-neutro (' + CC().TENSOES[p.tensao].fn + ' V)' }, { v: 'FF', t: 'Entre fases (' + CC().TENSOES[p.tensao].ff + ' V)' }] });
      defs.push({ k: 'sinalizacao', label: 'Cores dos sinaleiros', type: 'select', options: [{ v: 'iec', t: 'IEC 60204-1 (verde = em operação)' }, { v: 'br', t: 'Prática antiga (vermelho = ligado)' }] });
      if (/^(direta|reversao|estrela|soft)$/.test(p.modelo)) defs.push({ k: 'emergencia', label: 'Botão de emergência (cogumelo com trava)', type: 'checkbox' });
      if (p.modelo === 'inversor') defs.push({ k: 'marcaInv', label: 'Inversor (fabricante e linha)', type: 'select', options: [{ v: 'weg', t: 'WEG CFW500' }, { v: 'schneider', t: 'Schneider Altivar Machine ATV320' }],
        help: 'Muda a régua de controle, os bornes, a tabela de parâmetros e a proteção recomendada.' });
      if (/^(soft|inversor)$/.test(p.modelo)) defs.push({ k: 'fios', label: 'Ligação do comando (' + (p.modelo === 'soft' ? 'WEG SSW900' : p.marcaInv === 'schneider' ? 'Schneider ATV320' : 'WEG CFW500') + ')', type: 'select',
        options: [{ v: '2', t: '2 fios · comutador gira / para' }, { v: '3', t: '3 fios · botões liga (NA) e desliga (NF)' }],
        help: 'Muda a ligação das entradas digitais e a coluna destacada da tabela de parâmetros na folha 1.' });
      if (p.modelo === 'reversao') defs.push({ k: 'interBotoes', label: 'Intertravamento também pelas botoeiras', type: 'checkbox' });
      if (p.modelo === 'estrela') defs.push({ k: 'tempoY', label: 'Tempo em estrela (KT1)', type: 'number', suffix: 's' });
      if (p.modelo === 'soft') {
        const cs = CC().cargaSoft(p);
        defs.push({ k: 'cargaSoft', label: 'Carga acionada', type: 'select', cls: 'span2', options: CC().CARGAS_SOFT.map(function (c) { return { v: c.id, t: c.t }; }),
          help: 'Define o tipo de controle (C1.1), a classe térmica, o fator de dimensionamento da SSW900 e preenche valores sugeridos (ajustáveis).' });
        defs.push({ k: 'rampa', label: cs.c11 === 2 ? 'Tempo máximo de partida (C1.3)' : 'Tempo de partida (C1.3)', type: 'number', suffix: 's',
          help: cs.c11 === 2 ? 'Proteção de rotor bloqueado: se a carga não acelerar neste tempo, falha F062.' : '' });
        if (cs.c11 !== 2) defs.push({ k: 'tensaoIni', label: 'Tensão inicial (C1.2)', type: 'number', suffix: '%' });
        if (cs.id !== 'bomba') defs.push({ k: 'limCorrente', label: 'Limite de corrente (C1.7)', type: 'number', suffix: '% In', help: cs.c11 === 2 ? 'Comece com 300 a 400 % In.' : '' });
        defs.push({ k: 'paradaSoft', label: 'Tempo de parada (C1.13)', type: 'number', suffix: 's',
          help: cs.id === 'bomba' ? 'Parada suave contra o golpe de aríete (desce até C1.15 = 30 %).' : cs.c11 === 2 ? 'Alta inércia: deixe 0 (parada por inércia).' : '0 = parada por inércia.' });
        if (cs.c11 === 2) defs.push({ k: 'kickStart', label: 'Pulso na partida (kick start, C7.2)', type: 'checkbox' });
      }
      if (p.modelo === 'inversor') {
        const sch = p.marcaInv === 'schneider';
        defs.push({ k: 'curvaVf', label: 'Modo de controle do motor', type: 'select', cls: 'span2',
          options: Object.keys(CC().CURVAS_VF).map(function (k) { return { v: k, t: 'Escalar V/f ' + CC().CURVAS_VF[k].t.charAt(0).toLowerCase() + CC().CURVAS_VF[k].t.slice(1) }; })
            .concat([{ v: 'vetorial', t: 'Vetorial sem sensor · torque em baixa rotação (esteiras, extrusoras, misturadores)' }]),
          help: sch ? 'ATV320: CTT = STD, UFQ ou VVC (com autoajuste TUN).' : 'CFW500: P0202 = 0 (V/f) ou 3 (sensorless, com autoajuste P0408).' });
        defs.push({ k: 'aplicInv', label: 'Aplicação', type: 'select', options: [{ v: 'velocidade', t: 'Velocidade pelo potenciômetro' }, { v: 'pid', t: 'Controle PID com transmissor 4–20 mA' }] });
        if (p.aplicInv === 'pid') defs.push({ k: 'pidProc', label: 'Processo do PID', type: 'select', cls: 'span2', options: Object.keys(CC().PROCESSOS_PID).map(function (k) { return { v: k, t: CC().PROCESSOS_PID[k].t }; }) });
        defs.push({ k: 'rampa', label: 'Aceleração (' + (sch ? 'ACC' : 'P0100') + ')', type: 'number', suffix: 's' });
        defs.push({ k: 'desacel', label: 'Desaceleração (' + (sch ? 'DEC' : 'P0101') + ')', type: 'number', suffix: 's' });
        defs.push({ k: 'fmin', label: 'Frequência mínima (' + (sch ? 'LSP' : 'P0133') + ')', type: 'number', suffix: 'Hz', help: p.aplicInv === 'pid' ? 'Bombas: 20 a 30 Hz para não perder pressão nem aquecer.' : '' });
        defs.push({ k: 'fmax', label: 'Frequência máxima (' + (sch ? 'HSP' : 'P0134') + ')', type: 'number', suffix: 'Hz' });
      }
      if (p.modelo === 'camara' || p.modelo === 'pumpdown') defs.push({ k: 'camara', label: 'Câmara', type: 'select', options: [{ v: 'resfriados', t: 'Resfriados (0 °C)' }, { v: 'congelados', t: 'Congelados (−18 °C)' }] });
      if (p.modelo === 'camara') {
        defs.push({ k: 'degelo', label: 'Degelo', type: 'select', options: [{ v: 'eletrico', t: 'Elétrico (resistências)' }, { v: 'natural', t: 'Natural (por parada)' }] });
        if (p.degelo !== 'natural') defs.push({ k: 'potDegelo', label: 'Potência das resistências', type: 'number', suffix: 'kW' });
      }
      if (p.modelo === 'condensadora') defs.push({ k: 'retardo', label: 'Retardo anti-reciclagem (KT1)', type: 'number', suffix: 's' });
      if (p.modelo === 'iluminacao') {
        defs.push({ k: 'potLuz', label: 'Potência por circuito', type: 'number', suffix: 'kW' });
        defs.push({ k: 'progLiga', label: 'Programador: liga', placeholder: '17:30' });
        defs.push({ k: 'progDesliga', label: 'Programador: desliga', placeholder: '23:30' });
      }
      defs.push({ k: 'notas', label: 'Notas adicionais (folha 2)', type: 'textarea', cls: 'span2' });
      boxParam.appendChild(h('h3', 'Parâmetros'));
      boxParam.appendChild(UI.grade(defs, p, function (k) {
        if (k === 'cargaSoft') Object.assign(p, CC().cargaSoft(p).sug);
        if (k === 'aplicInv' && p.aplicInv === 'pid') Object.assign(p, { fmin: 20, rampa: 3, desacel: 3 });
        if (/^(tensao|degelo|modelo|cargaSoft|marcaInv|aplicInv)$/.test(k)) { desenharParametros(); }
        mudou(true);
      }, 4));
      boxParam.appendChild(resumoBox);
      atualizarResumo();
    }
    const resumoBox = h('div.cmd-resumo');
    function atualizarResumo() {
      const m = CC().modelo(p.modelo);
      const d = CC().dimensionar(p);
      resumoBox.innerHTML = '';
      (m.motor ? [
        h('span', h('strong', 'In: '), U.fmt(d.In, 1) + ' A'),
        p.modelo !== 'inversor' ? h('span', h('strong', 'Contator: '), (p.modelo === 'estrela' ? 'K1/K2 ' + d.kTri + ' A · K3 ' + d.kEst + ' A' : d.kLinha + ' A') + ' AC-3') : null,
        p.protecao !== 'dm' && !/^(soft|inversor)$/.test(p.modelo) ? h('span', h('strong', 'Relé térmico: '), U.fmt(d.rt[0], 2) + '–' + U.fmt(d.rt[1], 2) + ' A (ajuste ' + U.fmt(d.rtAjuste, 1) + ' A)') : null,
        p.modelo === 'inversor' ? h('span', h('strong', 'Proteção: '), d.invSel.dj + (d.invSel.fusAR ? ' ou aR ' + d.invSel.fusAR : ' ou classe J ' + U.fmt(d.invSel.classeJ, 1) + ' A'))
          : p.protecao !== 'fus+rt' ? h('span', h('strong', 'Disjuntor-motor: '), U.fmt(d.dm[0], 2) + '–' + U.fmt(d.dm[1], 2) + ' A') : h('span', h('strong', 'Fusíveis: '), d.fus + ' A gL/gG'),
        p.modelo === 'soft' && p.protecao === 'aR' && d.softAR ? h('span', h('strong', 'Fusíveis aR: '), d.softAR[0]) : null,
        p.modelo === 'soft' ? h('span', h('strong', 'Soft-starter: '), 'SSW900 ' + d.soft + ' A (In × ' + U.fmt(d.fmSoft, 1) + ') · ' + (p.fios === '3' ? '3' : '2') + ' fios') : null,
        p.modelo === 'inversor' ? h('span', h('strong', 'Inversor: '), d.invSel.rot + ' · ' + (p.curvaVf === 'vetorial' ? 'vetorial' : 'V/f ' + (p.curvaVf === 'quadratica' ? 'quadrático' : 'linear')) + (p.aplicInv === 'pid' ? ' · PID' : '') + ' · ' + (p.fios === '3' ? '3' : '2') + ' fios') : null,
        h('span', h('strong', 'Cabo: '), U.fmt(d.cabo, 1) + ' mm²'),
        h('span', h('strong', 'Comando: '), d.Vc + ' V~ · fusível ' + d.cmd.fus + ' A')
      ] : [h('span', h('strong', 'Contator: '), d.kLuz + ' A AC-3'), h('span', h('strong', 'Circuitos: '), '3 × ' + U.fmt(d.potLuz, 1) + ' kW · ' + d.qLuz + ' A')])
        .filter(Boolean).forEach(function (el) { resumoBox.appendChild(el); });
    }
    desenharParametros();

    // ---- simulação
    const folhaBox = h('div.cmd-folha-box');
    const zoom = { v: 100 };
    const zoomIn = h('input', { type: 'range', min: '60', max: '400', step: '20', value: '100', 'aria-label': 'Zoom da folha', oninput: function () { zoom.v = Number(zoomIn.value); aplicarZoom(); } });
    function aplicarZoom() { const s = folhaBox.querySelector('svg'); if (s) s.style.width = zoom.v + '%'; }
    let folha = 1;
    const selFolha = h('select', { 'aria-label': 'Folha', onchange: function () { folha = Number(selFolha.value); render(true); } },
      h('option', { value: '1' }, 'Folha 1 · força e comando (simulação)'), h('option', { value: '2' }, 'Folha 2 · materiais, bornes e legenda'));
    const opsBox = h('div.cmd-ops'), estadoBox = h('ul.cmd-chips'), logBox = h('ol.cmd-log'), visorBox = h('div'), medBox = h('div.cmd-medidas'), velBox = h('div');
    const explica = h('p.ajuda-sec');
    cont.appendChild(h('div.cmd-mesa',
      h('div.card.cmd-col-folha',
        h('div.quadro-circ-topo', h('h3', 'Diagrama (prévia e simulação)'), h('div.acoes', selFolha, h('label.quadro-zoom', 'Zoom ', zoomIn),
          h('button.btn', { type: 'button', onclick: function () { reiniciar(); UI.toast('Simulação reiniciada (estado de repouso).'); } }, '↺ Reiniciar'))),
        folhaBox,
        h('div.cmd-legenda', h('span', h('i.f'), 'fase energizada'), h('span', h('i.n'), 'neutro / 0 V'), h('span', h('i.m'), 'sem tensão'), h('span', h('i.c'), 'curto-circuito'),
          h('span', 'Clique nas botoeiras, seletores, disjuntores e no relé térmico do desenho.')),
        explica),
      h('div.cmd-painel',
        visorBox,
        h('div.card.cmd-bloco', h('h3', 'Operação'), opsBox, medBox, velBox),
        h('div.card.cmd-bloco', h('h3', 'Estado'), estadoBox),
        h('div.card.cmd-bloco', h('h3', 'Ocorrências'), logBox))));

    let f = null, Sim = null, R = null, assin = '', vel = 1;
    function reiniciar() {
      f = CC().montar(p);
      Sim = CC().novoEstado(f);
      R = CC().resolver(f, Sim);
      vel = Sim.vars.vel || 1;
      explica.textContent = f.explica || '';
      montarOps();
      render(true);
    }
    function relogio(t) { const s = Math.floor(t); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
    function render(forcar) {
      const sig = JSON.stringify([folha, Sim.bob, Sim.trip, Sim.liga, Sim.press, Sim.trava, Sim.atu, Sim.sel, Sim.saida, Sim.inter, Sim.falhas, Object.keys(R.pot).length,
        Object.keys(R.pot).map(function (k) { const q = R.pot[k]; return k + (q.f.size ? 'f' : '') + (q.n ? 'n' : ''); }), R.energ, R.tri,
        Object.keys(Sim.dev).map(function (k) { const D = Sim.dev[k]; return Math.round((D.p || 0) * 20) + ':' + Math.round(D.freq || 0); }),
        Object.keys(f.tempos).map(function (k) { return Sim.temp[k] != null && Sim.bob[k] ? Math.ceil(f.tempos[k].t - (Sim.agora - Sim.temp[k])) : ''; })]);
      if (forcar || sig !== assin) {
        assin = sig;
        try {
          const des = folha === 1 ? CD().folhaDiagrama(f, contexto(p), { sim: { S: Sim, R: R } }) : CD().folhaMateriais(f, contexto(p), {});
          folhaBox.innerHTML = CD().svg(des, folha === 1 ? { S: Sim, R: R } : null);
          aplicarZoom();
        } catch (e) { console.error(e); folhaBox.textContent = 'Não foi possível desenhar: ' + e.message; }
        atualizarOps(); atualizarEstado();
      }
      atualizarVisor();
    }
    function montarOps() {
      opsBox.innerHTML = '';
      (f.ops || []).forEach(function (o) {
        if (o.tipo === 'seletor') {
          const grupo = h('div.cmd-seletor', h('span.cmd-sel-rot', o.rot));
          o.pos.forEach(function (ps) {
            grupo.appendChild(h('button.btn', { type: 'button', 'data-dev': o.dev, 'data-pos': ps[0], onclick: function () { Sim.sel[o.dev] = ps[0]; CC().registrar(Sim, o.dev + ' na posição ' + ps[1] + '.'); passo0(); } }, ps[1]));
          });
          opsBox.appendChild(grupo);
          return;
        }
        if (o.tipo === 'faixa') {
          const inp = h('input', { type: 'range', min: String(o.min), max: String(o.max), step: String(o.passo || 1), value: String(Sim.vars[o.dev] != null ? Sim.vars[o.dev] : o.max), 'aria-label': o.rot });
          const val = h('b', String(inp.value) + ' ' + o.unid);
          inp.oninput = function () { Sim.vars[o.dev] = Number(inp.value); val.textContent = inp.value + ' ' + o.unid; };
          if (Sim.vars[o.dev] == null) Sim.vars[o.dev] = Number(inp.value);
          opsBox.appendChild(h('label.cmd-faixa', h('span', o.rot), inp, val));
          return;
        }
        const b = h('button.cmd-op.' + o.tipo, { type: 'button', 'data-dev': o.dev, 'data-tipo': o.tipo }, h('span', o.rot), h('small', o.sub || ''));
        opsBox.appendChild(b);
      });
      velBox.innerHTML = '';
      if (f.fisica && f.fisica !== 'inversor') {
        const sv = h('select', { 'aria-label': 'Velocidade da simulação', onchange: function () { vel = Number(sv.value); } },
          [1, 10, 60, 300, 600].map(function (v) { return h('option', { value: String(v) }, '×' + v); }));
        sv.value = String(vel);
        velBox.appendChild(h('label.cmd-vel', 'Velocidade da simulação ', sv));
      }
    }
    function atualizarOps() {
      opsBox.querySelectorAll('.cmd-op').forEach(function (b) {
        const d = b.dataset.dev, t = b.dataset.tipo, sm = b.querySelector('small');
        if (t === 'pulso') b.classList.toggle('on', !!Sim.press[d]);
        if (t === 'trava') { b.classList.toggle('on', !!Sim.trava[d]); sm.textContent = Sim.trava[d] ? 'TRAVADO · clique para destravar' : 'cogumelo com trava'; }
        if (t === 'chave') { b.classList.toggle('on', CC().ligado(Sim, d)); sm.textContent = Sim.trip[d] ? 'desarmado · clique para rearmar' : Sim.liga[d] ? 'ligado · clique para desligar' : 'desligado · clique para ligar'; }
        if (t === 'comuta') { b.classList.toggle('on', Sim.sel[d] === 'on'); }
        if (t === 'falha') { b.classList.toggle('alerta', !!Sim.trip[d]); sm.textContent = Sim.trip[d] ? d + ' disparado · clique para rearmar' : (d === 'F7' ? 'dispara o relé térmico F7' : 'dispara o disjuntor-motor'); }
        if (t === 'falhaDev') b.classList.toggle('alerta', !!Sim.falhas[d]);
        if (t === 'inter') { b.classList.toggle('alerta', !Sim.inter); sm.textContent = Sim.inter ? 'ativo · clique para retirar' : 'RETIRADO · clique para recolocar'; }
        if (t === 'liga') { const op = (f.ops || []).find(function (o) { return o.dev === d; }) || {}; b.classList.toggle('alerta', op.inverso ? !Sim.falhas[d] : !!Sim.falhas[d]); }
      });
      opsBox.querySelectorAll('.cmd-seletor .btn').forEach(function (b) { b.classList.toggle('primario', Sim.sel[b.dataset.dev] === b.dataset.pos); });
    }
    function chip(txt, c) { return h('li.' + (c || 'off'), txt); }
    function atualizarEstado() {
      estadoBox.innerHTML = '';
      (f.estado || []).forEach(function (id) {
        const el = f.els.find(function (e) { return e.id === id || e.dev === id; });
        if (!el && !/^(Q1|F1)$/.test(id)) return;
        if (/^(Q|F1$)/.test(id)) { if (!(id in Sim.liga) && id !== 'F1') return; if (id === 'F1' && !f.els.some(function (e) { return e.id === 'F1'; })) return; estadoBox.appendChild(chip(id + (Sim.trip[id] ? (id === 'F1' ? ' queimados' : ' desarmado') : id === 'F1' ? ' íntegros' : Sim.liga[id] ? ' ligado' : ' desligado'), Sim.trip[id] ? 'alerta' : CC().ligado(Sim, id) || id === 'F1' ? 'on' : 'off')); return; }
        if (/^K/.test(id)) { estadoBox.appendChild(chip(id + (Sim.bob[id] ? ' energizado' : ' desligado'), Sim.bob[id] ? 'on' : 'off')); return; }
        if (id === 'A1') { estadoBox.appendChild(chip('A1 ' + (Sim.bob.A1 ? 'alimentado' : 'sem alimentação'), Sim.bob.A1 ? 'on' : 'alerta')); return; }
        if (id === 'U1') { const D = Sim.dev.U1 || {}; estadoBox.appendChild(chip('U1 ' + (Sim.falhas.U1 ? 'em falha' : D.saida ? (D.freq != null && f.modelo === 'inversor' ? U.fmt(D.freq || 0, 1) + ' Hz' : D.p >= 1 ? 'em regime' : 'em rampa') : 'parado'), Sim.falhas.U1 ? 'alerta' : D.saida ? 'on' : 'off')); return; }
        if (id === 'YV1') { estadoBox.appendChild(chip('YV1 ' + (Sim.bob.YV1 ? 'aberta' : 'fechada'), Sim.bob.YV1 ? 'on' : 'off')); return; }
        if (id === 'M1' || id === 'E1') { const t = R.tri[id] || {}; estadoBox.appendChild(chip(id + (t.gira ? (id === 'E1' ? ' aquecendo' : ' girando' + (t.ligacao ? ' (' + (t.ligacao === 'Y' ? 'estrela' : 'triângulo') + ')' : '')) : t.falta ? ' falta de fase' : ' parado'), t.gira ? 'on' : t.falta ? 'alerta' : 'off')); return; }
        if (/^[ME]\d/.test(id)) { estadoBox.appendChild(chip(id + (R.energ[id] ? (id[0] === 'E' ? ' aceso' : ' girando') : (id[0] === 'E' ? ' apagado' : ' parado')), R.energ[id] ? 'on' : 'off')); return; }
        if (/^H/.test(id)) { estadoBox.appendChild(chip(id + (R.energ[id] ? ' aceso' : ' apagado'), R.energ[id] ? 'luz-' + (el.cor || 'branca') : 'off')); return; }
        if (id === 'F7') { estadoBox.appendChild(chip('F7 ' + (Sim.trip.F7 ? 'disparado' : 'armado'), Sim.trip.F7 ? 'alerta' : 'off')); return; }
        if (/^B|^P/.test(id)) { estadoBox.appendChild(chip(id + (Sim.atu[id] ? ' atuado' : ' em repouso'), Sim.atu[id] && id === 'B1' && f.modelo !== 'bomba' && f.modelo !== 'iluminacao' ? 'alerta' : Sim.atu[id] ? 'on' : 'off')); return; }
        if (id === 'SE1') { estadoBox.appendChild(chip('SE1 ' + (Sim.trava.SE1 ? 'acionado (travado)' : 'livre'), Sim.trava.SE1 ? 'alerta' : 'off')); return; }
        if (id === 'S1' && el) { estadoBox.appendChild(chip('S1 em ' + (Sim.sel.S1 || '—'), 'on')); return; }
        if (id === 'KT1') { estadoBox.appendChild(chip('KT1 ' + (Sim.bob.KT1 ? 'contando / atuado' : 'desligado'), Sim.bob.KT1 ? 'on' : 'off')); }
      });
      logBox.innerHTML = '';
      const fis = f.fisica && f.fisica !== 'inversor';
      (Sim.log.length ? Sim.log.slice(0, 40) : []).forEach(function (l) {
        logBox.appendChild(h('li' + (l.a ? '.alerta' : ''), h('time', fis && Sim.vars.relogio != null ? CC().hhmm(Sim.vars.relogio - (Sim.agora - l.t)) : relogio(l.t)), h('span', l.m)));
      });
      if (!Sim.log.length) logBox.appendChild(h('li.vazio', 'Nada aconteceu ainda. Opere o circuito pelo desenho ou pelo painel.'));
    }
    function atualizarVisor() {
      const F = CC().FIS[f.fisica];
      visorBox.innerHTML = '';
      medBox.innerHTML = '';
      if (!F) return;
      if (F.visor) {
        const v = F.visor(Sim, f);
        visorBox.appendChild(h('div.cmd-visor', h('div.cmd-visor-num', v.valor, h('small', ' ' + v.unid)),
          h('div.cmd-leds', v.leds.map(function (l) { return h('span' + (l[1] ? '.on' : '') + (l[2] ? '.v' : ''), l[0]); })), h('div.cmd-visor-linha', v.linha)));
      }
      if (F.medidas) F.medidas(Sim, f).forEach(function (m) {
        const pct = Math.max(0, Math.min(100, (m.v - m.min) / (m.max - m.min) * 100));
        medBox.appendChild(h('div.cmd-medida', h('span', m.rot),
          h('span.cmd-barra', h('i', { style: 'width:' + pct.toFixed(1) + '%' }), (m.lim || []).map(function (L) { return h('em', { style: 'left:' + ((L - m.min) / (m.max - m.min) * 100).toFixed(1) + '%' }); })),
          h('b', U.fmt(m.v, m.nd) + ' ' + m.u)));
      });
    }
    function passo0() { R = CC().reagir(f, Sim); render(); }
    // botoeiras: segurar = pressionado
    function premir(dev, on) { if (!!Sim.press[dev] === on) return; Sim.press[dev] = on; if (on) CC().registrar(Sim, dev + ' pressionado.'); passo0(); }
    function soltar() { let m = false; Object.keys(Sim.press).forEach(function (k) { if (Sim.press[k]) { Sim.press[k] = false; m = true; } }); if (m) passo0(); }
    function acao(dev, tipo) {
      if (tipo === 'trava' || tipo === 'emerg') { Sim.trava[dev] = !Sim.trava[dev]; CC().registrar(Sim, dev + (Sim.trava[dev] ? ' acionado (emergência travada).' : ' destravado.'), Sim.trava[dev]); }
      else if (tipo === 'chave') {
        if (Sim.trip[dev]) { Sim.trip[dev] = false; Sim.liga[dev] = false; CC().registrar(Sim, dev + ' rearmado (desligado).'); }
        else { Sim.liga[dev] = !Sim.liga[dev]; CC().registrar(Sim, dev + (Sim.liga[dev] ? ' ligado.' : ' desligado.')); }
      } else if (tipo === 'comuta' || tipo === 'seletor2') { Sim.sel[dev] = Sim.sel[dev] === 'on' ? '' : 'on'; CC().registrar(Sim, dev + (Sim.sel[dev] ? ' fechado.' : ' aberto.')); }
      else if (tipo === 'falha') {
        if (Sim.trip[dev]) { Sim.trip[dev] = false; if (dev === 'Q1') Sim.liga.Q1 = true; CC().registrar(Sim, dev + ' rearmado.'); }
        else { Sim.trip[dev] = true; CC().registrar(Sim, dev === 'F7' ? 'Sobrecarga: o relé térmico F7 disparou (95-96 abriu, 97-98 fechou).' : 'Sobrecarga: o disjuntor-motor Q1 disparou.', true); }
      } else if (tipo === 'falhaDev') { Sim.falhas[dev] = !Sim.falhas[dev]; CC().registrar(Sim, dev + (Sim.falhas[dev] ? ' em falha (relé de falha atuou).' : ': falha reconhecida (reset).'), Sim.falhas[dev]); }
      else if (tipo === 'inter') { Sim.inter = !Sim.inter; CC().registrar(Sim, Sim.inter ? 'Intertravamento recolocado.' : 'Intertravamento retirado (ponte nos NF).', !Sim.inter); }
      else if (tipo === 'rearme') {
        if (!Sim.atu[dev]) CC().registrar(Sim, dev + ' já está armado.');
        else if (Sim.vars.Pa >= 18) CC().registrar(Sim, dev + ' não rearma: a pressão de alta ainda está em ' + U.fmt(Sim.vars.Pa, 1) + ' bar.', true);
        else { Sim.atu[dev] = false; CC().registrar(Sim, 'Pressostato de alta ' + dev + ' rearmado.'); }
      } else if (tipo === 'liga') {
        Sim.falhas[dev] = !Sim.falhas[dev];
        const txt = { porta: Sim.falhas.porta ? 'Porta aberta.' : 'Porta fechada.', falhaCond: Sim.falhas.falhaCond ? 'Falha no ventilador do condensador.' : 'Ventilador do condensador normalizado.',
          falhaGas: Sim.falhas.falhaGas ? 'Vazamento: falta de fluido refrigerante.' : 'Carga de fluido completada.', vazaValvula: Sim.falhas.vazaValvula ? 'Solenoide sem vedação (passa gás fechada).' : 'Solenoide trocada.',
          rua: Sim.falhas.rua ? 'Água da rua normalizada.' : 'Falta d\'água da rua.', nublado: Sim.falhas.nublado ? 'Céu nublado / sombra na fotocélula.' : 'Céu limpo.' }[dev];
        CC().registrar(Sim, txt || dev, dev !== 'porta' && dev !== 'nublado' && (dev === 'rua' ? !Sim.falhas.rua : Sim.falhas[dev]));
      } else if (tipo === 'acao') { const F = CC().FIS[f.fisica]; if (F && F.acao) F.acao(Sim, dev); }
      passo0();
    }
    opsBox.addEventListener('pointerdown', function (ev) { const b = ev.target.closest('.cmd-op.pulso'); if (!b) return; ev.preventDefault(); premir(b.dataset.dev, true); });
    opsBox.addEventListener('click', function (ev) { const b = ev.target.closest('.cmd-op'); if (!b || b.dataset.tipo === 'pulso') return; acao(b.dataset.dev, b.dataset.tipo); });
    opsBox.addEventListener('keydown', function (ev) { const b = ev.target.closest('.cmd-op.pulso'); if (!b || (ev.key !== ' ' && ev.key !== 'Enter') || ev.repeat) return; ev.preventDefault(); premir(b.dataset.dev, true); });
    opsBox.addEventListener('keyup', function (ev) { const b = ev.target.closest('.cmd-op.pulso'); if (!b || (ev.key !== ' ' && ev.key !== 'Enter')) return; ev.preventDefault(); premir(b.dataset.dev, false); });
    folhaBox.addEventListener('pointerdown', function (ev) {
      const a = ev.target.closest('.cmd-alvo'); if (!a || folha !== 1) return;
      const dev = a.dataset.dev, op = a.dataset.op;
      if (op === 'botao') { ev.preventDefault(); premir(dev, true); return; }
      if (op === 'emerg') return acao(dev, 'trava');
      if (op === 'seletor') { const o = (f.ops || []).find(function (x) { return x.dev === dev; }); if (o && o.pos) { const i = o.pos.findIndex(function (q) { return q[0] === Sim.sel[dev]; }); Sim.sel[dev] = o.pos[(i + 1) % o.pos.length][0]; CC().registrar(Sim, dev + ' na posição ' + o.pos[(i + 1) % o.pos.length][1] + '.'); passo0(); } return; }
      if (op === 'chave' && !(dev in Sim.liga)) return acao(dev, 'comuta');
      acao(dev, op);
    });
    document.addEventListener('pointerup', soltar);
    document.addEventListener('pointercancel', soltar);

    // laço da simulação (temporizadores, rampas e a física), enquanto a página está aberta
    let ultimo = performance.now(), acum = 0;
    function laco(agora) {
      if (!document.body.contains(folhaBox)) { document.removeEventListener('pointerup', soltar); document.removeEventListener('pointercancel', soltar); return; }
      const dt = Math.min(0.25, (agora - ultimo) / 1000); ultimo = agora;
      acum += dt;
      const ativo = f.fisica || CC().contando(f, Sim) || Object.keys(Sim.dev).length;
      if (acum >= 0.1 && ativo) {
        const fator = f.fisica && f.fisica !== 'inversor' ? vel : 1;
        R = CC().passo(f, Sim, acum * fator);
        acum = 0;
        render();
      } else if (acum >= 0.1) acum = 0;
      requestAnimationFrame(laco);
    }

    function mudou(refazer) { sujo = true; if (refazer) agendar(); }
    const agendar = U.debounce(function () { atualizarResumo(); reiniciar(); }, 300);

    function salvar(avisar) {
      const novo = !p.id;
      try { S.save(COL, p); } catch (e) { UI.toast(e.message, 'erro'); return false; }
      sujo = false;
      if (novo) UI.substituirHash('#/comando/' + p.id);
      titulo.textContent = 'Comando — ' + rotulo(p);
      if (avisar) UI.toast('Diagrama salvo.', 'ok');
      return true;
    }

    reiniciar();
    requestAnimationFrame(laco);
  }

  App.Comandos = { baixarPdf: baixarPdf, baixarDxf: baixarDxf };
})(window.App);
