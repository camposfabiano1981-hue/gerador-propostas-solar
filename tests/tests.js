/*
 * Testes do motor de cálculo e do gerador .docx.
 * O cenário "referência" reproduz as premissas da proposta GE-20260929-012 (TUSD Fio B R$ 0,08, COSIP sem reajuste)
 * e confere geração, parcelas e materiais publicados naquele documento. A conta com sistema segue a REN ANEEL 1.000/2021,
 * art. 655-I (maior valor entre custo de disponibilidade e energia não compensada + Fio B sobre a energia compensada),
 * e por isso difere da publicada, que somava a disponibilidade e o Fio B sobre toda a energia injetada.
 */
(function () {
  'use strict';

  const U = App.U, C = App.Calc, D = App.DEFAULTS;
  const resultados = [];

  function ok(nome, cond, detalhe) {
    resultados.push({ nome: nome, ok: !!cond, detalhe: detalhe || '' });
  }

  function perto(nome, obtido, esperado, tol) {
    const t = tol == null ? 0.005 : tol;
    ok(nome, Math.abs(obtido - esperado) <= t, 'obtido ' + obtido + ' | esperado ' + esperado);
  }

  function igual(nome, obtido, esperado) {
    ok(nome, obtido === esperado, 'obtido "' + obtido + '" | esperado "' + esperado + '"');
  }

  function ctxReferencia() {
    const prem = U.clone(D.premissas);
    prem.reajusteCosip = 0;
    return {
      empresa: U.clone(D.empresa),
      premissas: prem,
      textos: U.clone(D.textos),
      equipamentos: U.clone(D.equipamentos.concat(window.EQUIP_TESTE)),
      concessionarias: [{ id: 'c1', nome: 'Energisa MS', uf: 'MS', tarifas: { B1: 0.9762, B2: 0.72, B3: 0.98 }, tusdFioB: 0.08 }],
      localidades: [Object.assign(U.clone(D.localidades[0]), { concessionariaId: 'c1' })],
      pagamentos: [
        { id: 'a', nome: 'À vista', tipo: 'avista', parcelas: 1, taxa: 0, ativo: true },
        { id: 'b', nome: 'Cartão', tipo: 'acrescimo', parcelas: 12, taxa: 0, ativo: true },
        { id: 'c', nome: 'Cartão 12x c/ juros', tipo: 'pmt', parcelas: 12, taxa: 0.02, ativo: true },
        { id: 'd', nome: 'BV', tipo: 'pmt', parcelas: 48, taxa: 0.027, ativo: true },
        { id: 'e', nome: 'BV', tipo: 'pmt', parcelas: 60, taxa: 0.027, ativo: true },
        { id: 'f', nome: 'BV', tipo: 'pmt', parcelas: 72, taxa: 0.027, ativo: true }
      ],
      clientes: [{ id: 'cli', nome: 'Cliente Exemplo', cidade: 'Corumbá', uf: 'MS' }]
    };
  }

  function propostaReferencia(ctx) {
    return {
      numero: 'GE-20260929-012', data: '2026-09-29', validadeDias: 5, tipoSistema: 'ongrid', clienteId: 'cli',
      localidadeId: 'corumba-ms', concessionariaId: 'c1', classe: 'Residencial B1', ligacao: 'bi', ligacaoConfirmar: true,
      tensao: '220 V', telhado: 'Fibrocimento', telhadoDetalhe: 'parafuso estrutural', consumoModo: 'media', consumoMedio: 650,
      simultaneidade: 0.5, moduloId: 'mod-dmegc-625', nModulos: '', inversorId: 'inv-sofar-4', nInversores: '',
      itens: [], kitManual: true, kitValor: 8177.08, infraValor: 1500, precoModo: 'composto', valorTotal: 12700,
      premissas: ctx.premissas
    };
  }

  // ---------------------------------------------------------------- utilitários
  igual('crc32("123456789")', App.crc32(new TextEncoder().encode('123456789')).toString(16), 'cbf43926');
  igual('brl(12700)', U.brl(12700), 'R$ 12.700,00');
  igual('brl(-4567.26)', U.brl(-4567.26), 'R$ -4.567,26');
  igual('kwp(5.625)', U.kwp(5.625), '5,625');
  igual('anosMeses(1.56)', U.anosMeses(1.56), '1 ano e 7 meses');
  igual('anosMeses(2.99)', U.anosMeses(2.99), '3 anos');
  perto('num("1.234,56")', U.num('1.234,56'), 1234.56, 1e-9);
  igual('fioBTexto 2026', C.fioBTexto(2026, D.premissas, ', '), '2026=60%, 2027=75%, 2028=90%, 2029+=100%');
  igual('fioBTexto 2030', C.fioBTexto(2030, D.premissas, ', '), '2030+=100%');

  // ---------------------------------------------------------------- cenário de referência
  const ctx = ctxReferencia();
  const p = propostaReferencia(ctx);
  const r = C.calcular(p, ctx);
  igual('módulos sugeridos', r.nModulosSugerido, 9);
  perto('kWp', r.kwp, 5.625, 1e-9);
  // mês médio de 365 ÷ 12 dias: geração mensal = anual ÷ 12 (antes, 30 dias: 702)
  igual('geração mensal', U.fmt(r.geracaoMensal, 0), '712');
  perto('geração mensal × 12 = anual', r.geracaoMensal * 12, r.geracaoAnual, 1e-9);
  igual('geração anual', U.fmt(r.geracaoAnual, 0), '8.541');
  igual('FDG (Pcc/Pca)', U.fmt(r.fdg, 3), '1,406');
  ok('FDG acima da faixa (inversor subdimensionado)', !r.fdgOk && r.alertas.some(function (x) { return /FDG \(Pcc\/Pca\) 1,406 .*subdimensionado/.test(x.msg); }));
  igual('cobertura', U.fmt(r.cobertura * 100, 1), '109,5');
  // auditoria do dimensionamento: módulos que dão a mesma conta, potência instalada, strings desiguais e demanda contratada
  ok('on-grid: 8 módulos dariam a mesma conta no 1º ano (prevalece o custo de disponibilidade)', r.modulosMesmaConta === 8 && r.alertas.some(function (x) { return x.nivel === 'info' && /Com 8 módulos a conta do 1º ano seria a mesma/.test(x.msg); }));
  (function () {
    const ctxA = ctxReferencia();
    ctxA.equipamentos.push({ id: 'aud-mod', tipo: 'modulo', ativo: true, fabricante: 'M', modelo: 'A', potencia: 620, voc: 48.5, vmp: 40.24, isc: 16.26, coefVoc: -0.25, coefPmax: -0.30, area: 2.7 },
      { id: 'aud-inv', tipo: 'inversor', ativo: true, fabricante: 'I', modelo: '8K', potencia: 8, fases: 'Monofásico', vmaxCC: 600, mpptMin: 90, mpptMax: 560, mppts: 1 });
    const rA = C.calcular(Object.assign(propostaReferencia(ctxA), { ligacao: 'mono', consumoMedio: 1000, moduloId: 'aud-mod', inversorId: 'aud-inv', valorTotal: 30000 }), ctxA);
    ok('potência instalada = menor entre módulos e inversores (8,06 kWp com inversor de 8 kW não passa do limite mono)', rA.potInstalada === 8 && !rA.alertas.some(function (x) { return /acima do limite de referência/.test(x.msg); }));
    ok('strings de tamanhos diferentes em paralelo no mesmo MPPT: aviso', rA.strings.desiguais && rA.alertas.some(function (x) { return /strings de tamanhos diferentes \(1 × 7 e 1 × 6 módulos\) para 1 MPPT/.test(x.msg); }));
    perto('Vmp no calor pelo coeficiente de Pmáx', C.vmpQuente(ctxA.equipamentos.find(function (e) { return e.id === 'aud-mod'; }), rA.premissas), 40.24 * (1 - 0.003 * 45), 1e-9);
    const rV = C.calcular(Object.assign(propostaReferencia(ctxA), { ligacao: 'tri', modalidade: 'verde', consumoPonta: 1500, consumoForaPonta: 13500, demandaContratada: 60, tarifaPonta: 2.6, tarifaForaPonta: 0.52, tarifaDemanda: 38, inversorId: '', valorTotal: 350000 }), ctxA);
    ok('grupo A: potência instalada acima da demanda contratada gera aviso', rV.potInstalada > 60 && rV.alertas.some(function (x) { return /acima da demanda contratada \(60 kW\)/.test(x.msg); }), rV.alertas.map(function (x) { return x.msg; }).join(' | '));
  })();
  igual('área', U.fmt(r.area, 0), '25');
  perto('mão de obra', r.maoObra, 3022.92);
  igual('tecnologia', r.tecnologia, 'DMEGC 625W Bifacial + Sofar 4kW');
  igual('cabeçalho', r.resumoCabecalho, '5,625 kWp — DMEGC 625W + Sofar 4kW');
  igual('estrutura', r.estruturaTexto, 'Solfácil — 2× Kit Fibrocimento p/ 4 módulos + 1× Kit p/ 2 módulos + 10 Perfis AL 2400mm');
  igual('itens (qtd)', r.itens.map(function (i) { return C.qtdTxt(i); }).join(','), '9,1,2,1,10,25m,25m,2 pt');
  igual('descrição módulo', r.itens[0].descricao, 'Módulo Bifacial DMEGC 625W — Ef. 23,1% — Frame Composto — DM625G12RT-B66HBW-P');
  igual('descrição inversor', r.itens[1].descricao, 'Inversor Sofar 4KTL2-G3 — 4 kW Monofásico 220V / 1 MPPT');
  igual('garantia módulo', r.itens[0].garantia, '12 anos produto / 25 anos performance');

  const a = r.fin.anos;
  perto('2026 conta s/ sistema', a[0].contaSem, 695.53);
  perto('2026 disponib. mín.', a[0].contaMin, 48.81);
  // Limite 1 (REN 1.000/2021, art. 655-I, § 2º, I): a compensação para quando energia + Fio B chega ao custo de disponibilidade (50 kWh)
  const compL1 = (650 - r.geracaoAnual / 12 * 0.5 - 50) * 0.9762 / (0.9762 - 0.08 * 0.6);
  perto('2026 energia compensada: consumo da rede até o ponto em que a conta chega ao mínimo', a[0].compensada / 12, compL1, 1e-9);
  perto('2026 o que passa do mínimo fica como crédito', a[0].creditoSobraMes, a[0].injetadaMes - compL1, 1e-9);
  perto('2026 Fio B calculado só sobre a energia compensada (× R$ 0,08 × 60%)', a[0].fioBCalcMes, compL1 * 0.08 * 0.6, 1e-9);
  perto('2026 custo de disponibilidade (50 kWh)', a[0].custoDisp, 48.81);
  ok('2026 prevalece o custo de disponibilidade', a[0].minimo && a[0].energiaGD < a[0].custoDisp);
  perto('2026 Fio B/mês absorvido pela disponibilidade', a[0].fioBMes, 0);
  perto('2026 conta c/ sistema (maior valor + COSIP)', a[0].contaCom, 109.81);
  perto('2026 economia/mês', a[0].economiaMes, 585.72);
  perto('2026 Fio B anual', a[0].fioB, 0);
  perto('2027 conta s/ sistema', a[1].contaSem, 727.26);
  perto('2027 Fio B/mês', a[1].fioBMes, 0);
  perto('2027 conta c/ sistema', a[1].contaCom, 112.25);
  perto('2027 economia/mês', a[1].economiaMes, 615.006);
  igual('2027 geração', U.fmt(a[1].geracao, 0), '8.498');
  igual('2027 tarifa', U.fmt(a[1].tarifa, 4), '1,0250');
  perto('2029 conta c/ sistema', a[3].contaCom, 117.50);
  perto('2029 economia/mês', a[3].economiaMes, 678.04);
  perto('2035 conta s/ sistema', a[9].contaSem, 1045.36);
  perto('2035 disponib. mín.', a[9].contaMin, 75.72);
  perto('2035 Fio B/mês', a[9].fioBMes, 0);
  perto('2035 economia/mês', a[9].economiaMes, 908.64);
  ok('todos os anos: conta c/ sistema = maior valor + COSIP', a.every(function (x) { return Math.abs(x.contaCom - (Math.max(x.custoDisp, x.energiaGD) + x.cosip)) < 1e-9; }));
  igual('anos da projeção', r.fin.projecao.map(function (x) { return x.ano; }).join(','), '2026,2027,2028,2029,2030,2031,2035,2040,2045,2050');
  perto('economia líquida = economia/mês × 12', a[0].liq, a[0].economiaMes * 12, 1e-6);
  ok('payback simples calculado', r.fin.paybackSimples > 1 && r.fin.paybackSimples < 3, String(r.fin.paybackSimples));
  ok('payback descontado > simples', r.fin.paybackDescontado > r.fin.paybackSimples, String(r.fin.paybackDescontado));
  ok('TIR > TMA', r.fin.tir > 0.145, String(r.fin.tir));
  perto('VPL coerente com fluxo descontado', r.fin.vpl, -12700 + a.reduce(function (s, x) { return s + x.liq / Math.pow(1.145, x.n); }, 0), 1e-6);

  const pg = r.pagamentos;
  perto('cartão 12x (0%) parcela', pg[1].parcela, 1058.33);
  perto('cartão 12x 2% parcela', pg[2].parcela, 1200.91);
  perto('cartão 12x 2% total', pg[2].total, 14410.88, 0.01);
  perto('BV 48x 2,7%', pg[3].parcela, 475.17);
  perto('BV 60x 2,7%', pg[4].parcela, 429.81);
  perto('BV 72x 2,7%', pg[5].parcela, 401.93);
  igual('rótulo PMT', pg[3].label, 'BV 48x — CET 2,7% a.m.');
  // financiamento pelo CET com carência: a 1ª parcela em 90 dias (o saldo corre 2 meses a mais pelo CET)
  const pgCar = C.pagamentos(12700, [{ id: 'x', nome: 'BV', tipo: 'pmt', parcelas: 48, taxa: 0.027, carenciaDias: 90 }])[0];
  perto('BV 48x CET 2,7% com 1ª parcela em 90 dias = PMT(valor × 1,027², 2,7%, 48)', pgCar.parcela, C.pmt(12700 * Math.pow(1.027, 2), 0.027, 48), 1e-9);
  ok('carência de 90 dias: parcela maior que sem carência e o rótulo com a 1ª parcela', pgCar.parcela > pg[3].parcela && pgCar.label === 'BV 48x — CET 2,7% a.m. · 1ª parcela em 90 dias' && pgCar.carenciaDias === 90, pgCar.label);
  perto('carência de 30 dias = sem carência', C.pagamentos(12700, [{ id: 'y', nome: 'BV', tipo: 'pmt', parcelas: 48, taxa: 0.027, carenciaDias: 30 }])[0].parcela, pg[3].parcela, 1e-9);
  perto('referência BV: CET 20,86% a.a. ≈ 1,59% a.m.', Math.pow(1.2086, 1 / 12) - 1, D.REF_FINANCIAMENTO.itens[0].taxa, 0.0001);
  ok('pagamentos padrão: BV e Solfácil pelo CET com 1ª parcela em 90 dias', D.pagamentos.filter(function (x) { return x.tipo === 'pmt'; }).every(function (x) { return x.carenciaDias === 90 && x.taxa >= 0.015 && x.taxa <= 0.016; }));

  // ---------------------------------------------------------------- cartão com acréscimo (padrão)
  const pgPad = C.pagamentos(10000, D.pagamentos);
  perto('cartão 12x +11,49%', pgPad[1].parcela, 10000 * 1.1149 / 12, 1e-6);
  igual('rótulo cartão', pgPad[1].label, 'Cartão 12x — acréscimo de 11,49% (Outras bandeiras)');

  // ---------------------------------------------------------------- consumo baixo (gerador menor que consumo)
  const pBaixo = Object.assign(U.clone(p), { nModulos: 4 });
  const rBaixo = C.calcular(pBaixo, ctx);
  perto('subdimensionado: faturada = consumo − geração anual/12', rBaixo.fin.anos[0].faturada, 650 - rBaixo.geracaoAnual / 12, 1e-9);
  ok('subdimensionado: economia positiva', rBaixo.fin.anos[0].liq > 0);

  // ---------------------------------------------------------------- híbrido
  const ctxH = ctxReferencia();
  ctxH.premissas = U.clone(D.premissas);
  const pH = Object.assign(propostaReferencia(ctxH), {
    tipoSistema: 'hibrido', inversorId: null, cargas: U.clone(D.cargasExemplo), autonomiaHoras: 6,
    bateriaId: 'bat-deye-51', usoBateria: 'ciclagem', valorTotal: 32000, kitManual: true, kitValor: 22000, premissas: ctxH.premissas
  });
  const rH = C.calcular(pH, ctxH);
  ok('híbrido: inversor híbrido escolhido', rH.inversor && rH.inversor.tipo === 'hibrido', rH.inversor && rH.inversor.modelo);
  perto('híbrido: energia de backup (Wh)', rH.hibrido.energiaBackup, 150 * 6 + 8 * 10 * 4 + 12 * 6 + 100 * 3 + 2 * 80 * 4, 1e-9);
  perto('híbrido: eficiência de ciclo padrão 92%', rH.hibrido.eficiencia, 0.92, 1e-12);
  perto('híbrido: capacidade necessária', rH.hibrido.capNecessaria, (rH.hibrido.energiaBackup / 1000) / (rH.hibrido.dod * 0.92), 1e-9);
  ok('híbrido: baterias suficientes', rH.hibrido.capInstalada >= rH.hibrido.capNecessaria, rH.hibrido.nBaterias + ' un');
  ok('híbrido: ciclagem reduz a energia compensada (base do Fio B)', rH.fin.anos[0].compensada < C.calcular(Object.assign(U.clone(pH), { usoBateria: 'backup' }), ctxH).fin.anos[0].compensada);
  ok('híbrido: itens incluem bateria', rH.itens.some(function (i) { return i.categoria === 'bateria'; }));
  ok('híbrido: cenários avaliados (solar, backup, horários)', rH.cenariosAvaliados.map(function (c) { return c.id; }).join(',') === 'solar,backup,ponta',
    rH.cenariosAvaliados.map(function (c) { return c.id; }).join(','));
  ok('híbrido: redução de picos não se aplica ao grupo B', rH.cenarios.find(function (c) { return c.id === 'picos'; }).aplicavel === false);
  const bkp = rH.cenarios.find(function (c) { return c.id === 'backup'; });
  ok('híbrido: backup dimensionado para as cargas críticas', bkp.capInstalada >= rH.hibrido.capNecessaria, bkp.n + ' un / ' + bkp.capInstalada + ' kWh');
  perto('híbrido: backup sem efeito na conta = cenário solar', bkp.fin.anos[0].economiaMes, rH.cenarios[0].fin.anos[0].economiaMes, 1e-9);

  // ---------------------------------------------------------------- híbrido: dimensionamento das baterias pelas cargas críticas
  const ctxG = U.clone(ctxH);
  ctxG.equipamentos.forEach(function (e) { if (e.id === 'bat-byd-hvs51') e.preco = 14000; });
  const pG = Object.assign(U.clone(pH), { bateriaId: 'bat-byd-hvs51', inversorId: 'hib-huawei-6-l1', usoBateria: undefined, cenarioEscolhido: 'auto',
    cargas: [{ descricao: 'Geladeira', qtd: 1, potencia: 150, horas: 4 }], autonomiaHoras: 5 });
  const rG = C.calcular(pG, ctxG);
  const cenG = function (id) { return rG.cenarios.find(function (c) { return c.id === id; }); };
  perto('híbrido geladeira: energia de backup 150 W × 4 h', rG.hibrido.energiaBackup, 600, 1e-9);
  perto('híbrido geladeira: capacidade necessária = 0,6 ÷ (DoD 100% × 92%)', rG.hibrido.capNecessaria, 0.6 / 0.92, 1e-9);
  igual('híbrido geladeira: backup com 1 bateria', cenG('backup').n, 1);
  igual('híbrido geladeira: ciclagem (tarifa convencional) usa o mesmo banco do backup', cenG('ponta').n, cenG('backup').n);
  igual('híbrido geladeira: cenário renomeado na tarifa convencional', cenG('ponta').nome, 'Backup + ciclagem diária');
  perto('híbrido geladeira: ciclagem só acima da reserva de backup', cenG('ponta').fin.kwhDeslocadosAno1, (5.12 - 0.6 / 0.92) * 0.92 * 365, 1e-6);
  ok('híbrido geladeira: proposta detalha um cenário com baterias', rG.cen.n > 0 && rG.cen.id !== 'solar', rG.cen.id);
  ok('híbrido geladeira: recomendação informa o VPL sem baterias', rG.recomendacao.motivos.some(function (m) { return /Sem armazenamento/.test(m); }));
  perto('híbrido geladeira: autonomia estimada (5,12 × 0,92 ÷ 0,6 kWh × 5 h)', rG.hibrido.autonomiaEstimada, 5.12 * 0.92 / 0.6 * 5, 1e-9);
  const rGaut = C.calcular(Object.assign(U.clone(pG), { cargas: [{ descricao: 'Geladeira', qtd: 1, potencia: 150, horas: 8 }, { descricao: 'Roteador', qtd: 1, potencia: 12, horas: '' }] }), ctxG);
  perto('híbrido: horas limitadas à autonomia e em branco = autonomia', rGaut.hibrido.energiaBackup, 150 * 5 + 12 * 5, 1e-9);
  const rG9 = C.calcular(Object.assign(U.clone(pG), { cenarios: { backup: { n: 9 } } }), ctxG);
  ok('híbrido: alerta de capacidade acima do máximo da BYD HVS (38,4 kWh)', rG9.alertas.some(function (a) { return /acima do máximo do sistema/.test(a.msg); }));
  ok('híbrido: configuração de alta tensão sem "em paralelo"', /alta tensão/.test(rG9.hibrido.configuracao) && !/paralelo/.test(rG9.hibrido.configuracao), rG9.hibrido.configuracao);
  ok('base antiga: capacidade máxima das baterias HV (migração)', D.CAP_MAX_SISTEMA['bat-byd-hvs51'] === 38.4 && window.EQUIP_TESTE.find(function (e) { return e.id === 'bat-byd-hvs51'; }).capMaxSistema === 38.4);

  // ---------------------------------------------------------------- híbrido: consumo próprio, perdas, balanço, potências e limites
  const kwh40 = 40 * 24 * 365 / 12 / 1000;
  perto('premissa: consumo próprio padrão 40 W ≈ 29,2 kWh/mês', C.kwhMes(D.premissas.hibrido.consumoProprioW), kwh40, 1e-9);
  perto('premissas antigas: eficiência 90% → 92%', App.Store.ajustarPremissas({ hibrido: { eficiencia: 0.9 } }).hibrido.eficiencia, 0.92, 1e-12);
  // Performance Ratio editável: em fração ou em %, com volta ao padrão quando inválido e aviso fora da faixa usual
  perto('PR: 0,78 mantido', App.Store.normalizarPR(0.78), 0.78, 1e-12);
  perto('PR: 75 (digitado em %) vira 0,75', App.Store.normalizarPR(75), 0.75, 1e-12);
  perto('PR: vazio ou zero volta ao padrão (0,80)', App.Store.normalizarPR(''), D.premissas.pr, 1e-12);
  perto('PR: premissas antigas com 80 passam a 0,80', App.Store.ajustarPremissas({ pr: 80 }).pr, 0.8, 1e-12);
  const pPR = U.clone(p); pPR.premissas = Object.assign(U.clone(p.premissas || ctx.premissas), { pr: 0.75 });
  const rPR = C.calcular(pPR, ctx);
  perto('PR 75%: potência necessária = consumo ÷ (HSP × 365/12 × 0,75)', rPR.kwpNecessario, rPR.consumoDimensionamento / (rPR.hsp * 365 / 12 * 0.75), 1e-9);
  ok('PR 75%: precisa de mais potência que PR 80%', rPR.kwpNecessario > r.kwpNecessario * 1.06 && !rPR.alertas.some(function (x) { return /Performance Ratio/.test(x.msg); }));
  pPR.premissas.pr = 0.55;
  ok('PR 55%: aviso de faixa usual', C.calcular(pPR, ctx).alertas.some(function (x) { return /Performance Ratio de 55% fora da faixa usual/.test(x.msg); }));
  perto('premissas novas: 90% escolhido pelo usuário é mantido', App.Store.ajustarPremissas({ hibrido: { eficiencia: 0.9, consumoProprioW: 40 } }).hibrido.eficiencia, 0.9, 1e-12);
  perto('híbrido: consumo próprio do inversor (padrão)', rG.consumoProprio, kwh40, 1e-9);
  perto('híbrido: dimensionamento = consumo + consumo próprio', rG.consumoDimensionamento, 650 + kwh40 + rG.dimensionamento.perdas, 1e-9);
  ok('on-grid: sem consumo próprio no dimensionamento', r.consumoDimensionamento === 650 && r.consumoProprio === 0);
  const rGc = C.calcular(Object.assign(U.clone(pG), { cenarioEscolhido: 'ponta' }), ctxG);
  const a1Gc = rGc.cen.fin.anos[0];
  perto('ciclagem: perdas do ciclo entram no dimensionamento (2ª passada)', rGc.dimensionamento.perdas, a1Gc.descarga / 12 * (1 / 0.92 - 1), 0.05);
  perto('ciclagem 1 bateria: banco totalmente utilizado', rGc.balanco.utilizacao, 1, 1e-9);
  igual('ciclagem: balanço no mês de menor geração (jun)', rGc.balanco.mes, 5);
  ok('ciclagem 1 bateria: sem alerta de utilização', !rGc.alertas.some(function (x) { return /Na ciclagem o banco usa/.test(x.msg); }));
  const rG4 = C.calcular(Object.assign(U.clone(pG), { cenarioEscolhido: 'ponta', cenarios: { ponta: { n: 4 } } }), ctxG);
  ok('ciclagem 4 baterias: utilização abaixo de 70% e sugestão de 3 baterias', rG4.balanco.utilizacao < 0.7 &&
    rG4.alertas.some(function (x) { return x.nivel === 'aviso' && /bastam 3 bateria/.test(x.msg); }), rG4.alertas.map(function (x) { return x.msg; }).join(' | '));
  ok('ciclagem 4 baterias: mais perdas → mais potência necessária', rG4.kwpNecessario > rGc.kwpNecessario && rG4.nModulosSugerido >= rGc.nModulosSugerido, rG4.kwpNecessario + ' × ' + rGc.kwpNecessario);
  const ctxG0 = U.clone(ctxG);
  ctxG0.premissas.hibrido.consumoProprioW = 0;
  const pBig = Object.assign(U.clone(pG), { consumoMedio: 1000, nModulos: 9, cenarioEscolhido: 'backup' });
  const c40 = C.calcular(pBig, ctxG).fin.anos[0].contaCom, c0b = C.calcular(Object.assign(U.clone(pBig), { premissas: ctxG0.premissas }), ctxG0).fin.anos[0].contaCom;
  perto('consumo próprio: soma 29,2 kWh × tarifa à conta com sistema', c40 - c0b, kwh40 * 0.9762, 0.01);
  const rPot = C.calcular(Object.assign(U.clone(pG), { bateriaId: 'bat-pylon-us3000c', inversorId: 'hib-deye-6-lp1', cenarioEscolhido: 'backup',
    cargas: [{ descricao: 'Bomba', qtd: 1, potencia: 3000, horas: 0.25, motor: true }] }), ctxG);
  igual('backup: baterias pela potência (3 kW × 1,25 ÷ 1,78 kW)', rPot.cen.n, 3);
  perto('pico de partida: cargas + motor × (5 − 1)', rPot.hibrido.picoPartida, 3000 + 3000 * 4, 1e-9);
  const rLvs = C.calcular(Object.assign(U.clone(pG), { bateriaId: 'bat-byd-lvs4', inversorId: 'hib-deye-6-lp1' }), ctxG);
  ok('bateria sem potência cadastrada: aviso de 0,5C', rLvs.alertas.some(function (x) { return /não cadastrada: considerado 0,5C/.test(x.msg); }));
  const ctxLim = U.clone(ctxG);
  Object.assign(ctxLim.equipamentos.find(function (e) { return e.id === 'hib-huawei-6-l1'; }), { pFVMax: 5, capBateriaMax: 4, surtoKW: 0.5, pBateriaMax: 0.5 });
  const rLim = C.calcular(Object.assign(U.clone(pG), { cenarioEscolhido: 'ponta', cargas: [{ descricao: 'Geladeira', qtd: 1, potencia: 150, horas: 4, motor: true }] }), ctxLim);
  const msgsLim = rLim.alertas.map(function (x) { return x.msg; }).join(' | ');
  ok('inversor: entrada FV máxima', /acima da entrada FV máxima/.test(msgsLim), msgsLim);
  ok('inversor: capacidade máxima de bateria', /acima da capacidade máxima de bateria do inversor/.test(msgsLim), msgsLim);
  ok('inversor: surto × pico de partida (150 W × 5)', /Pico de partida estimado \(0,75 kW/.test(msgsLim), msgsLim);
  ok('inversor: potência de carga para a ciclagem', /exige cerca de/.test(msgsLim), msgsLim);
  perto('inversor: potência do banco limitada pela potência de bateria do inversor', rLim.hibrido.potenciaArm, 0.5, 1e-9);
  const rMes = C.calcular(Object.assign(U.clone(p), { consumoMedio: 1000, nModulos: 9 }), ctx);
  igual('faixa mensal: menor conta em dez e maior em jun', rMes.contasMes.mesMin + ',' + rMes.contasMes.mesMax, '11,5');
  perto('faixa mensal: média dos 12 meses = mês médio do fluxo', rMes.contasMes.media, rMes.fin.anos[0].contaCom, rMes.fin.anos[0].contaCom * 0.005);
  const prT = U.clone(D.premissas);
  perto('rateio do consumo 24 h: ponta na verde (3 h × dias úteis)', App.Energia.ratear(100, 'verde', prT).p, 100 * 3 / 24 * 252 / 365, 1e-9);
  perto('rateio do consumo 24 h: intermediário na branca (2 h)', App.Energia.ratear(100, 'branca', prT).i, 100 * 2 / 24 * 252 / 365, 1e-9);
  const txLim = textoModelo(App.Documento.montar(Object.assign(U.clone(pG), { cenarioEscolhido: 'ponta', cargas: [{ descricao: 'Geladeira', qtd: 1, potencia: 150, horas: 4, motor: true }] }),
    rLim, ctxLim, ctxLim.clientes[0], { w: 1400, h: 752 })).join('\n');
  ok('documento híbrido: cargas críticas e resumo do banco para o cliente', txLim.indexOf('Geladeira (motor)') >= 0 && /🔋 Banco de baterias: \d+ × .* kWh úteis\)\./.test(txLim));
  ok('documento híbrido: sem a tabela de parâmetros técnicos do banco',
    ['Consumo Considerado no Dimensionamento', 'Pico de Partida (motores)', 'Utilização do Banco na Ciclagem', 'Consumo Próprio do Inversor', 'Balanço Diário', 'Potência Contínua de Descarga', 'Tensão do Banco']
      .every(function (t) { return txLim.indexOf(t) < 0; }));
  const txMes = textoModelo(App.Documento.montar(Object.assign(U.clone(p), { consumoMedio: 1000, nModulos: 9 }), rMes, ctx, ctx.clientes[0], { w: 1400, h: 752 })).join('\n');
  ok('documento: faixa da conta do ano 1 no quadro da conta com sistema', /por mês · ao longo do ano, varia de R\$ [\d.,]+ \(dez\) a R\$ [\d.,]+ \(jun\)/.test(txMes));

  // ---------------------------------------------------------------- tarifas grupo A / branca
  const E = App.Energia;
  const prA = U.clone(D.premissas);
  const tVerde = { grupo: 'A', modalidade: 'verde', ponta: 2.5, inter: 0.6, fp: 0.6, dem: 40, referencia: 0.6 };
  const contaV = E.conta(tVerde, { p: 2000, i: 0, fp: 18000 }, { contr: 150, med: 160 }, { cosip: 61 }, prA);
  perto('verde: energia ponta + fora de ponta', contaV.energia, 15800, 1e-9);
  perto('verde: demanda faturada (maior entre contratada e medida)', contaV.demanda, 6400, 1e-9);
  perto('verde: multa de ultrapassagem (>5%)', contaV.ultrapassagem, 800, 1e-9);
  perto('verde: total da conta', contaV.total, 23061, 1e-9);
  const tAzul = { grupo: 'A', modalidade: 'azul', ponta: 2.5, inter: 0.6, fp: 0.6, demP: 90, demFP: 35, referencia: 0.6 };
  const contaA = E.conta(tAzul, { p: 2000, i: 0, fp: 18000 }, { contrP: 100, medP: 104, contrFP: 150, medFP: 150 }, { cosip: 0 }, prA);
  perto('azul: demandas de ponta e fora de ponta sem ultrapassagem (≤5%)', contaA.demanda + contaA.ultrapassagem, 104 * 90 + 150 * 35, 1e-9);
  const tBranca = { grupo: 'B', modalidade: 'branca', ponta: 1.6, inter: 1.05, fp: 0.75, referencia: 0.75 };
  perto('branca: energia por posto', E.conta(tBranca, { p: 50, i: 30, fp: 420 }, null, { cosip: 0, disp: 50 }, prA).energia, 50 * 1.6 + 30 * 1.05 + 420 * 0.75, 1e-9);
  const apB = E.aplicar(tBranca, { p: 50, i: 30, fp: 420 }, null, { G: 600, s: 0.5 }, null);
  // ANEEL (NT 14/2026, Anexo VI): o excedente vai para o fora de ponta e depois para a ponta (convertido); Limite 2: até o consumo da rede (200 kWh)
  ok('branca: o excedente abate o fora de ponta e depois a ponta, até o consumo da rede no mês (Limite 2)', apB.c.fp === 0 && Math.abs(apB.c.p - 12.5) < 1e-9 && apB.c.i === 30 &&
    Math.abs(apB.creditoSobra - 100) < 1e-9, JSON.stringify(apB.c));

  // ---------------------------------------------------------------- conta mínima com geração (REN 1.000/2021, art. 655-I)
  const tConv = { grupo: 'B', modalidade: 'conv', conv: 1.15933, ponta: 1.15933, inter: 1.15933, fp: 1.15933, referencia: 1.15933 };
  const celesc = E.conta(tConv, { p: 0, i: 0, fp: 0 }, null, { cosip: 0, disp: 30, compensada: 1000, fioBTarifa: 0.07965 }, prA);
  perto('655-I (ex. Celesc): Fio B de R$ 79,65 > disponibilidade de R$ 34,78 → não se somam', celesc.total, 79.65, 1e-9);
  ok('655-I (ex. Celesc): sem mínimo aplicado', !celesc.minimo);
  const tUm = { grupo: 'B', modalidade: 'conv', conv: 1, ponta: 1, inter: 1, fp: 1, referencia: 1 };
  perto('655-I: disponibilidade maior que o Fio B → paga só a disponibilidade',
    E.conta(tUm, { p: 0, i: 0, fp: 0 }, null, { cosip: 10, disp: 50, compensada: 185, fioBTarifa: 0.2 }, prA).total, 50 + 10, 1e-9);
  perto('655-I: energia não compensada + Fio B maior que a disponibilidade',
    E.conta(tUm, { p: 0, i: 0, fp: 40 }, null, { cosip: 10, disp: 50, compensada: 100, fioBTarifa: 0.2 }, prA).total, 40 + 20 + 10, 1e-9);
  perto('regra "disponibilidade" (ex. Luvik): 50 kWh pela tarifa + Fio B sobre 135 kWh',
    E.conta(tUm, { p: 0, i: 0, fp: 0 }, null, { cosip: 0, disp: 50, compensada: 185, fioBTarifa: 0.2, regra: 'disponibilidade' }, prA).total, 50 + 135 * 0.2, 1e-9);
  perto('sem geração: custo de disponibilidade (art. 291)', E.conta(tUm, { p: 0, i: 0, fp: 20 }, null, { cosip: 0, disp: 50 }, prA).total, 50, 1e-9);
  const apS = E.aplicar(tUm, { p: 0, i: 0, fp: 500 }, null, { G: 400, s: 0.3 }, null);
  perto('simultaneidade: autoconsumo fora da compensação (400 × 30%)', apS.autoconsumo, 120, 1e-9);
  perto('simultaneidade: energia compensada = injetada até o consumo da rede', apS.compensada, 280, 1e-9);
  const pGrande = Object.assign(U.clone(p), { consumoMedio: 3000, nModulos: 30, inversorId: null, valorTotal: 50000, kitManual: true, kitValor: 30000 });
  const aG = C.calcular(pGrande, ctx).fin.anos;
  ok('consumidor maior: energia + Fio B prevalece sobre a disponibilidade', aG.every(function (x) { return !x.minimo && x.fioBMes > 0; }));
  perto('consumidor maior: Fio B efetivo = Fio B calculado', aG[0].fioBMes, aG[0].fioBCalcMes, 1e-9);
  perto('consumidor maior: conta = energia + Fio B + COSIP', aG[0].contaCom, aG[0].energiaGD + aG[0].cosip, 1e-9);
  const aT = C.calcular(Object.assign(U.clone(pGrande), { nModulos: 40 }), ctx).fin.anos;
  perto('tudo compensado: Fio B efetivo = acréscimo sobre a disponibilidade', aT[0].fioBMes, aT[0].fioBCalcMes - aT[0].custoDisp, 1e-9);
  const ctxDisp = U.clone(ctx);
  ctxDisp.premissas.regraDisponibilidade = 'disponibilidade';
  const aD = C.calcular(Object.assign(U.clone(p), { premissas: ctxDisp.premissas }), ctxDisp).fin.anos;
  perto('regra "disponibilidade" na referência: Fio B sobre (consumo da rede − 50 kWh)', aD[0].fioBMes, (294.125 - 50) * 0.08 * 0.6, 1e-9);
  ok('regra "disponibilidade" nunca é menor que a do maior valor', aD.every(function (x, i) { return x.contaCom >= a[i].contaCom - 1e-9; }));

  // ---------------------------------------------------------------- FDG: premissas antigas (FDI) convertidas
  const premAntiga = Object.assign(U.clone(D.premissas), { fdiMin: 0.75, fdiMax: 1.2, fdiAlvo: 0.9 });
  ['fdgMin', 'fdgMax', 'fdgAlvo', 'regraDisponibilidade'].forEach(function (k) { delete premAntiga[k]; });
  const premConv = C.premissas({ premissas: premAntiga }, ctx);
  ok('FDI padrão antigo → faixa FDG padrão', premConv.fdgMin === D.premissas.fdgMin && premConv.fdgMax === D.premissas.fdgMax &&
    premConv.fdgAlvo === D.premissas.fdgAlvo && premConv.fdiMin === undefined && premConv.regraDisponibilidade === 'maior', JSON.stringify([premConv.fdgMin, premConv.fdgMax, premConv.fdgAlvo]));
  const premPers = App.Store.ajustarPremissas({ fdiMin: 0.8, fdiMax: 1.25, fdiAlvo: 1 });
  igual('FDI personalizado convertido (invertido)', [premPers.fdgMin, premPers.fdgMax, premPers.fdgAlvo].join(' | '), '0.8 | 1.25 | 1');

  // ---------------------------------------------------------------- composição do preço: comissão e outros valores
  const pPreco = Object.assign(U.clone(p), { comissaoValor: 500, outrosValor: 300, outrosDescricao: 'Adequação do padrão de entrada' });
  const rPreco = C.calcular(pPreco, ctx);
  perto('preço composto: total inalterado', rPreco.total, 12700, 1e-9);
  perto('preço composto: mão de obra = total − kit − infra − outros (inclui a comissão)', rPreco.maoObra, 12700 - 8177.08 - 1500 - 300, 1e-9);
  perto('preço composto: mão de obra líquida da comissão', rPreco.maoObraLiquida, 12700 - 8177.08 - 1500 - 300 - 500, 1e-9);
  const rSep = C.calcular(Object.assign(U.clone(pPreco), { precoModo: 'separado', maoObraValor: 3000 }), ctx);
  perto('itens separados: total = kit + infra + mão de obra + outros (comissão dentro da mão de obra)', rSep.total, 8177.08 + 1500 + 3000 + 300, 1e-9);
  const txPreco = textoModelo(App.Documento.montar(pPreco, rPreco, ctx, ctx.clientes[0], { w: 1400, h: 752 })).join('\n');
  ok('proposta: só o valor final, sem a composição do investimento', txPreco.indexOf('Composição do investimento') < 0 &&
    txPreco.indexOf(U.brl(rPreco.total)) >= 0 && txPreco.indexOf('Adequação do padrão de entrada') < 0);
  ok('proposta: comissão não aparece', !/comiss[aã]o/i.test(txPreco) && txPreco.indexOf('R$ 500,00') < 0);
  ok('proposta: valores internos (kit e mão de obra) fora do documento', txPreco.indexOf(U.brl(rPreco.maoObra)) < 0 && txPreco.indexOf(U.brl(rPreco.kit)) < 0);
  ok('proposta: sem a tabela de dimensionamento técnico (FDG, PR, HSP)', !/DIMENSIONAMENTO TÉCNICO|Fator de Dimensionamento|Performance Ratio|Simultaneidade Adotada/.test(txPreco));
  ok('proposta: sem condições comerciais e conformidade legal no final', !/CONDIÇÕES COMERCIAIS|CONFORMIDADE LEGAL|CRONOGRAMA DE EXECUÇÃO|NBR 16690/.test(txPreco));
  ok('proposta: garantia da instalação nos cartões de garantia', /Instalação\n1 ano\npela .+: mão de obra e conexões/.test(txPreco));
  const txObs = textoModelo(App.Documento.montar(Object.assign(U.clone(pPreco), { condicoesObs: 'Preço válido para pagamento via PIX.' }), rPreco, ctx, ctx.clientes[0], { w: 1400, h: 752 })).join('\n');
  ok('proposta: observações da proposta junto das opções de pagamento', txObs.indexOf('Observações: Preço válido para pagamento via PIX.') >= 0);
  ok('proposta: validade com data na capa, no resumo e nos próximos passos', (txPreco.match(/04\/10\/2026/g) || []).length >= 3);
  ok('proposta: conta dos próximos anos em linguagem simples, sem anexo técnico', txPreco.indexOf('Sem energia solar') >= 0 && txPreco.indexOf('Energia + Fio B') >= 0 &&
    txPreco.indexOf('Custo Disponib.') < 0 && txPreco.indexOf('Anexo') < 0 && !/655-I|Premissas do cálculo|Fluxo de caixa/.test(txPreco));

  // ---------------------------------------------------------------- fluxo de caixa pela conta anual e indicadores de retorno
  (function () {
    const f = r.fin;
    ok('fluxo: economia anual = (conta sem − conta com) × 12 em todos os anos', f.anos.every(function (a) { return Math.abs(a.liq - (a.contaSem - a.contaCom) * 12) < 1e-6; }));
    perto('fluxo: economia anual do ano 1 = economia mensal × 12', f.economiaAno1, f.economiaMes1 * 12, 1e-9);
    let acc = -r.total, pb = null;
    f.anos.forEach(function (a, k) { const liq = (a.contaSem - a.contaCom) * 12; if (pb == null && acc + liq >= 0) pb = k + (-acc) / liq; acc += liq; });
    perto('retorno: payback simples recalculado pelo fluxo da conta', f.paybackSimples, pb, 1e-9);
    const vplManual = f.anos.reduce(function (s0, a, k) { return s0 + (a.contaSem - a.contaCom) * 12 / Math.pow(1 + D.premissas.tma, k + 1); }, -r.total);
    perto('retorno: VPL recalculado (TMA)', f.vpl, vplManual, 1e-6);
    const npvTir = f.anos.reduce(function (s0, a, k) { return s0 + a.liq / Math.pow(1 + f.tir, k + 1); }, -r.total);
    ok('retorno: TIR zera o VPL', Math.abs(npvTir) < 0.01, npvTir);
    perto('retorno: acumulado final = economia total − investimento', f.anos[f.anos.length - 1].acumulado, f.economiaTotal - r.total, 1e-6);
    const tx = textoModelo(App.Documento.montar(p, r, ctx, ctx.clientes[0], { w: 1400, h: 752 }));
    ok('documento: sem a tabela do fluxo de caixa (saldo acumulado em gráfico no retorno)', ['Conta anual sem sistema', 'Fluxo acumulado', 'Custo Fio B (R$)'].every(function (c) { return tx.indexOf(c) < 0; }) &&
      tx.indexOf('Seu dinheiro ao longo do tempo (saldo acumulado)') >= 0);
  })();

  // ---------------------------------------------------------------- preço pela margem: instalação por módulo, lucro e comissão sobre o valor final
  (function () {
    const nova = C.novaProposta(ctx);
    ok('nova proposta: preço pela margem, faixa 1, lucro 15% e comissão 5%, infraestrutura zerada',
      nova.precificacao === 'margem' && nova.instalacaoFaixa === 1 && nova.lucroModo === 'pct' && nova.lucroPct === 0.15 && nova.comissaoPct === 0.05 && !U.num(nova.infraValor));
    const base = Object.assign(U.clone(p), { precificacao: 'margem', instalacaoFaixa: 1, lucroModo: 'pct', lucroPct: 0.15, comissaoPct: 0.05, infraValor: '', valorTotal: '' });
    const rm = C.calcular(base, ctx);
    perto('margem: instalação = 9 módulos × R$ 80', rm.instalacao, 720, 1e-9);
    perto('margem: valor final = custos ÷ (1 − 15% − 5%)', rm.total, (8177.08 + 720) / 0.8, 1e-6);
    perto('margem: lucro = 15% do valor final', rm.lucro, rm.total * 0.15, 1e-6);
    perto('margem: comissão = 5% do valor final', rm.comissao, rm.total * 0.05, 1e-6);
    perto('margem: mão de obra da proposta = instalação + lucro + comissão', rm.maoObra, 720 + rm.lucro + rm.comissao, 1e-6);
    perto('margem: kit + infra + mão de obra + outros = valor final', rm.kit + rm.infra + rm.maoObra + rm.outros, rm.total, 1e-6);
    perto('margem: investimento do fluxo = valor final', rm.fin.anos[0].acumulado + rm.total, rm.fin.anos[0].liq, 1e-6);
    perto('margem: faixa 2 = 9 × R$ 100', C.calcular(Object.assign(U.clone(base), { instalacaoFaixa: 2 }), ctx).instalacao, 900, 1e-9);
    const rF3 = C.calcular(Object.assign(U.clone(base), { instalacaoFaixa: 3 }), ctx);
    perto('margem: faixa 3 = 9 × R$ 90', rF3.instalacao, 810, 1e-9);
    perto('margem: faixa 3 — valor final = (kit + 9 × R$ 90) ÷ (1 − 15% − 5%)', rF3.total, (8177.08 + 810) / 0.8, 1e-6);
    ok('margem: faixa 3 gravada no resultado (R$ 90/módulo)', rF3.instalacaoFaixa === 3 && rF3.instalacaoModulo === 90);
    const premSemF3 = U.clone(base.premissas || ctx.premissas || D.premissas);
    premSemF3.preco = { instalacaoFaixa1: 80, instalacaoFaixa2: 100, comissaoPct: 0.05, lucroPct: 0.15 };
    perto('margem: premissas gravadas antes da faixa 3 usam R$ 90', C.calcular(Object.assign(U.clone(base), { instalacaoFaixa: 3, premissas: premSemF3 }), ctx).instalacao, 810, 1e-9);
    perto('margem: faixa desconhecida volta à faixa 1', C.calcular(Object.assign(U.clone(base), { instalacaoFaixa: 7 }), ctx).instalacao, 720, 1e-9);
    ok('margem: faixas na ordem do valor (1 = R$ 80, 3 = R$ 90, 2 = R$ 100)',
      JSON.stringify(C.faixasInstalacao(D.premissas.preco)) === JSON.stringify([{ faixa: 1, valor: 80 }, { faixa: 3, valor: 90 }, { faixa: 2, valor: 100 }]),
      JSON.stringify(C.faixasInstalacao(D.premissas.preco)));
    const rInfra = C.calcular(Object.assign(U.clone(base), { infraValor: 1200, outrosValor: 300, outrosDescricao: 'Frete' }), ctx);
    perto('margem: infraestrutura e outros entram nos custos', rInfra.total, (8177.08 + 720 + 1200 + 300) / 0.8, 1e-6);
    const rV = C.calcular(Object.assign(U.clone(base), { lucroModo: 'valor', lucroValor: 1500 }), ctx);
    perto('margem: lucro em R$ — valor final = (custos + lucro) ÷ (1 − 5%)', rV.total, (8177.08 + 720 + 1500) / 0.95, 1e-6);
    perto('margem: lucro em R$ mantido', rV.lucro, 1500, 1e-9);
    const rPad = C.calcular(Object.assign(U.clone(base), { lucroPct: '', comissaoPct: '' }), ctx);
    perto('margem: percentuais em branco usam as premissas', rPad.total, (8177.08 + 720) / 0.8, 1e-6);
    const rAlto = C.calcular(Object.assign(U.clone(base), { lucroPct: 0.8, comissaoPct: 0.05 }), ctx);
    ok('margem: lucro + comissão excessivos geram erro', rAlto.alertas.some(function (a) { return a.nivel === 'erro' && /inviabilizam/.test(a.msg); }));
    const txm = textoModelo(App.Documento.montar(Object.assign(U.clone(base), { infraValor: 1200 }), rInfra, ctx, ctx.clientes[0], { w: 1400, h: 752 })).join('\n');
    ok('margem: comissão e lucro não aparecem na proposta', !/comiss[aã]o|Lucro \(|lucro em/i.test(txm) && txm.indexOf(U.brl(rInfra.comissao)) < 0 && txm.indexOf(U.brl(rInfra.lucro)) < 0);
    ok('margem: proposta mostra só o valor final (sem a mão de obra com lucro e comissão)', txm.indexOf(U.brl(rInfra.maoObra)) < 0 && txm.indexOf(U.brl(rInfra.total)) >= 0);
    perto('proposta antiga (valor total) não muda', r.total, 12700, 1e-9);
    // híbrido: lucro e comissão sobre o valor final do cenário (FV + armazenamento)
    const pHm = Object.assign(U.clone(pH), { precificacao: 'margem', instalacaoFaixa: 1, lucroModo: 'pct', lucroPct: 0.15, comissaoPct: 0.05, infraValor: '', valorTotal: '' });
    const rHm = C.calcular(pHm, ctxH);
    const custoH = rHm.kit + rHm.instalacao + rHm.infra + rHm.outros + rHm.kitArm + (rHm.instalArm);
    perto('margem híbrido: valor final = (FV + armazenamento) ÷ 0,8', rHm.total, custoH / 0.8, 1e-6);
    perto('margem híbrido: linhas da proposta somam o valor final', rHm.kit + rHm.kitArm + rHm.instalArm + rHm.infra + rHm.maoObra + rHm.outros, rHm.total, 1e-6);
    perto('margem híbrido: comissão = 5% do valor final', rHm.comissao, rHm.total * 0.05, 1e-6);

    // valor na proposta impressa: sempre o valor final cheio, sem detalhamento
    const pD = Object.assign(U.clone(base), { infraValor: 1200 });
    const rD = C.calcular(pD, ctx);
    const txD = textoModelo(App.Documento.montar(pD, rD, ctx, ctx.clientes[0], { w: 1400, h: 752 })).join('\n');
    ok('valor na proposta: somente o valor final, sem kit, infraestrutura e mão de obra', txD.indexOf(U.brl(rD.total)) >= 0 && txD.indexOf('↳') < 0 &&
      txD.indexOf(U.brl(rD.kit)) < 0 && txD.indexOf(U.brl(rD.maoObra)) < 0 && txD.indexOf(U.brl(1200)) < 0);
    ok('economia mensal sem a simultaneidade entre parênteses', !/\(sim\./.test(txD));
  })();

  // ---------------------------------------------------------------- BESS no grupo A (verde) — picos e horários estratégicos
  const ctxA = ctxReferencia();
  ctxA.premissas = U.clone(D.premissas);
  ctxA.equipamentos.forEach(function (e) { if (e.tipo === 'bess') e.preco = 150000; });
  const pA = Object.assign(propostaReferencia(ctxA), {
    tipoSistema: 'bess', bessComFV: false, bessId: 'bess-exemplo-100', modalidade: 'verde', subgrupo: 'A4',
    consumoPonta: 2000, consumoForaPonta: 18000, demandaContratada: 150, demandaMedida: 160,
    tarifaPonta: 2.5, tarifaForaPonta: 0.6, tarifaDemanda: 40, cosip: 61, objetivo: 'economia', cenarioEscolhido: 'auto',
    kitManual: false, valorTotal: '', premissas: ctxA.premissas
  });
  const rA = C.calcular(pA, ctxA);
  const pk = rA.cenarios.find(function (c) { return c.id === 'picos'; });
  const pt = rA.cenarios.find(function (c) { return c.id === 'ponta'; });
  ok('BESS: sem FV o cenário solar não se aplica', !rA.cenarios[0].aplicavel);
  igual('BESS picos: unidades (energia p/ 32 kW × 3 h)', pk.n, 2);
  perto('BESS picos: redução de demanda (20% de 160 kW)', pk.fin.reducaoKW1, 32, 1e-9);
  perto('BESS picos: economia mensal ano 1 (demanda − perdas da recarga)', pk.fin.anos[0].economiaMes, 2080 - 2016 * (1 / 0.9 - 1) * 0.6, 1e-6);
  igual('BESS horários: unidades', pt.n, 2);
  perto('BESS horários: economia mensal ano 1 (ponta − recarga fora de ponta)', pt.fin.anos[0].economiaMes, 2000 * 2.5 - (2000 / 0.9) * 0.6, 1e-6);
  perto('BESS: investimento = equipamento + 15% instalação', pt.investimento, 2 * 150000 * 1.15, 1e-6);
  const rAm = C.calcular(Object.assign(U.clone(pA), { precificacao: 'margem', lucroModo: 'pct', lucroPct: 0.10, comissaoPct: 0.05 }), ctxA);
  perto('BESS margem: valor final = (equipamento + instalação) ÷ (1 − 10% − 5%)', rAm.total, rAm.cen.n * 150000 * 1.15 / 0.85, 1e-6);
  perto('BESS margem: lucro e comissão entram na instalação do armazenamento', rAm.kitArm + rAm.instalArm, rAm.total, 1e-6);
  ok('BESS: recomendação = maior VPL', rA.recomendacao && rA.recomendacao.id === (pt.fin.vpl >= pk.fin.vpl ? 'ponta' : 'picos'), rA.recomendacao && rA.recomendacao.id);
  ok('BESS: objetivo "demanda" recomenda redução de picos', C.calcular(Object.assign(U.clone(pA), { objetivo: 'demanda' }), ctxA).recomendacao.id === 'picos');
  ok('BESS: proposta usa o cenário recomendado', rA.cen.id === rA.recomendacao.id && rA.total === rA.cen.investimento);
  ok('BESS: itens com o gabinete BESS', rA.itens.length === 1 && rA.itens[0].categoria === 'bess' && rA.itens[0].qtd === rA.cen.n, JSON.stringify(rA.itens.map(function (i) { return i.categoria + ':' + i.qtd; })));

  // ---------------------------------------------------------------- microinversores
  const pM = Object.assign(U.clone(p), { topologia: 'micro', inversorId: null, moduloId: 'mod-osda-620', nModulos: 14, kitManual: true });
  const rM = C.calcular(pM, ctx);
  ok('micro: microinversor escolhido', rM.micro && rM.inversor.tipo === 'micro', rM.inversor && rM.inversor.modelo);
  igual('micro: quantidade = módulos ÷ 4 entradas', rM.nInversores, 4);
  ok('micro: módulo dentro da faixa do micro', !rM.inversor.potModuloMax || rM.inversor.potModuloMax >= 620);
  perto('micro: FDG mais próximo do alvo (8,68 kWp ÷ 4 × 2 kW)', rM.fdg, 8.68 / 8, 1e-9);
  const descM = rM.itens.map(function (i) { return i.descricao; }).join(' | ');
  ok('micro: cabo tronco e suporte do micro na lista', /Cabo tronco/.test(descM) && /Suporte de fixação do microinversor/.test(descM), descM);
  ok('micro: sem cabo solar CC nem MC4', !/Cabo Solar 4,0mm|MC4/.test(descM));
  igual('micro: terminais de fim de linha (ramais de até 3)', rM.itens.find(function (i) { return /Terminal de fim de linha/.test(i.descricao); }).qtd, 2);
  const rM2 = C.calcular(Object.assign(U.clone(pM), { nModulos: 15, inversorId: 'mic-hoymiles-2000', nInversores: 3 }), ctx);
  ok('micro: alerta quando faltam entradas', rM2.alertas.some(function (a) { return a.nivel === 'erro' && /entradas/.test(a.msg); }));
  const rM3 = C.calcular(Object.assign(U.clone(pM), { inversorId: 'mic-hoymiles-1600' }), ctx);
  ok('micro: alerta de módulo acima da faixa do micro', rM3.alertas.some(function (a) { return /fora da faixa recomendada/.test(a.msg); }));
  const rS = C.calcular(Object.assign(U.clone(p), { moduloId: 'mod-osda-620' }), ctx);
  ok('string: cabos CC e MC4 continuam na lista', rS.itens.some(function (i) { return /Cabo Solar/.test(i.descricao); }) && !rS.micro);

  // ---------------------------------------------------------------- compatibilidade bateria × inversor híbrido
  const pHV = Object.assign(U.clone(pH), { bateriaId: 'bat-byd-hvs51' });
  const rHV = C.calcular(pHV, ctxH);
  igual('híbrido: bateria de alta tensão → inversor HV', C.classeBateriaInversor(rHV.inversor), 'HV');
  ok('híbrido: sem alerta de incompatibilidade na escolha automática', !rHV.alertas.some(function (a) { return /incompatível com o inversor/.test(a.msg); }));
  const rLVxHV = C.calcular(Object.assign(U.clone(pHV), { inversorId: 'hib-deye-5' }), ctxH);
  ok('híbrido: alerta 48 V × alta tensão', rLVxHV.alertas.some(function (a) { return a.nivel === 'erro' && /incompatível com o inversor/.test(a.msg); }));
  const rBatAuto = C.calcular(Object.assign(U.clone(pH), { bateriaId: null, inversorId: 'hib-huawei-5-l1' }), ctxH);
  igual('híbrido: bateria padrão compatível com o inversor escolhido', C.classeBateria(rBatAuto.hibrido.bateria), 'HV');

  // ---------------------------------------------------------------- off-grid (sistema isolado): mês crítico, autonomia, inversor e diesel
  (function () {
    const ctxO = ctxReferencia();
    ctxO.equipamentos = ctxO.equipamentos.concat([
      { id: 'og-mod', tipo: 'modulo', ativo: true, fabricante: 'OG', modelo: 'M500', potencia: 500, voc: 45, vmp: 38, isc: 14, preco: 600 },
      { id: 'og-inv', tipo: 'hibrido', ativo: true, fabricante: 'OG', modelo: 'H5', potencia: 5, potenciaBackup: 5, surtoKW: 10, pFVMax: 6.5, fases: 'Monofásico', tensaoBateria: 48, vBatMin: 40, vBatMax: 60,
        pBateriaMax: 5, consumoProprioW: 0, efBateria: 97, preco: 6000 },
      { id: 'og-bat', tipo: 'bateria', ativo: true, fabricante: 'OG', modelo: 'B5', energia: 5, tensao: 51.2, potencia: 2.5, dod: 90, eficiencia: 95, ciclos: 6000, preco: 7000 },
      { id: 'og-mat', tipo: 'material', ativo: true, autoIncluir: true, aplicaEm: 'hibrido', descricao: 'Cabo de bateria 35 mm²', regra: 'porBateria', fator: 2, preco: 50, uso: 'solar' }
    ]);
    const loc = ctxO.localidades[0];
    const pO = { numero: 'OG-1', data: '2026-11-13', tipoSistema: 'offgrid', clienteId: 'cli', localidadeId: loc.id, ligacao: 'mono', telhado: 'Fibrocimento', moduloId: 'og-mod', inversorId: 'og-inv', bateriaId: 'og-bat',
      cargas: [{ descricao: 'Carga A', qtd: 1, potencia: 1000, horas: 5 }, { descricao: 'Bomba', qtd: 1, potencia: 500, horas: 2, motor: true }], itens: [], kitManual: false, precoModo: 'composto', valorTotal: 0,
      precificacao: 'margem', premissas: ctxO.premissas };
    const rO = C.calcular(pO, ctxO);
    const o = rO.offgrid, prem = rO.premissas;
    // demanda por dia: 1000×5 + 500×2 = 6 kWh (o inversor deste teste não tem consumo próprio)
    perto('off-grid: energia das cargas por dia (Σ qtd × potência × horas)', o.cargasDia, 6, 1e-9);
    igual('off-grid: sem rede (modalidade convencional, sem disponibilidade nem demanda)', [rO.hibridoAtivo, rO.offgridAtivo, rO.disponibilidade, rO.demanda].join('|'), 'true|true|0|');
    const somaF = loc.fatores.reduce(function (a, b) { return a + b; }, 0);
    const hspM = loc.fatores.map(function (fx) { return loc.hsp * fx * 12 / somaF; });
    let crit = 0; hspM.forEach(function (x, i) { if (x < hspM[crit]) crit = i; });
    igual('off-grid: mês crítico = o de menor sol (demanda igual o ano todo)', o.mesCritico, crit);
    const eta = 0.95 * 0.97;
    perto('off-grid: eficiência do ciclo pelos datasheets (bateria 95% × inversor 97%)', o.eta, eta, 1e-9);
    perto('off-grid: potência necessária = demanda × margem ÷ (HSP do mês crítico × PR × ciclo)', rO.kwpNecessario, 6 * 1.2 / (hspM[crit] * prem.pr * eta), 1e-9);
    igual('off-grid: módulos = potência necessária ÷ potência do módulo (arredondado para cima)', rO.nModulos, Math.ceil(rO.kwpNecessario * 1000 / 500 - 1e-9));
    const nBatEsp = Math.ceil((6 * 2 / 1) / (0.9 * eta) / 5 - 1e-9);
    igual('off-grid: baterias pela autonomia (2 dias × 6 kWh ÷ (DoD 90% × ciclo) ÷ 5 kWh)', rO.hibrido.nBaterias, nBatEsp);
    ok('off-grid: autonomia do banco ≥ 2 dias e cobertura do mês crítico ≥ margem', o.autonomiaDias >= 2 - 1e-9 && o.coberturaCritica >= 1.2 - 1e-9, [o.autonomiaDias, o.coberturaCritica]);
    igual('off-grid: 12 meses no balanço; inversor híbrido escolhido; banco no preço e material "com baterias" na lista', [o.meses.length, rO.inversor && rO.inversor.id, rO.itens.some(function (i) { return i.categoria === 'bateria' && i.qtd === nBatEsp; }),
      (rO.itens.find(function (i) { return /Cabo de bateria/.test(i.descricao); }) || {}).qtd].join('|'), '12|og-inv|true|' + nBatEsp * 2);
    perto('off-grid: pico de partida = cargas + maior motor × (fator − 1)', rO.hibrido.picoPartida, 1500 + 500 * (prem.hibrido.fatorPartida - 1), 1e-9);
    // diesel: energia do ano × (preço × L/kWh + manutenção)
    const og = prem.offgrid, eAno = 6 * 365;
    perto('off-grid × diesel: custo evitado no 1º ano', rO.fin.economiaAno1, eAno * (og.dieselPreco * og.dieselLkWh + og.dieselManutKwh), 1e-6);
    perto('off-grid × diesel: litros evitados por ano', rO.fin.litrosAno, eAno * og.dieselLkWh, 1e-9);
    ok('off-grid × diesel: payback e TIR calculados; sem comparação, em branco', rO.fin.paybackSimples > 0 && rO.fin.tir != null &&
      C.calcular(Object.assign(U.clone(pO), { ogCompararDiesel: false }), ctxO).fin.paybackSimples === null);
    // consumo em 12 meses: o mês crítico é o de maior demanda ÷ sol
    const cm = Array(12).fill(150); cm[1] = 400;
    const rC = C.calcular(Object.assign(U.clone(pO), { ogDemanda: 'consumo', consumoModo: 'mensal', consumoMensal: cm, ogPotenciaSimultanea: 3 }), ctxO);
    igual('off-grid por consumo mensal: mês crítico pela maior demanda ÷ sol (fevereiro, 400 kWh)', rC.offgrid.mesCritico, 1);
    const rSemPot = C.calcular(Object.assign(U.clone(pO), { ogDemanda: 'consumo', consumoMedio: 300, cargas: [] }), ctxO);
    ok('off-grid por consumo: pede a potência simultânea (define o inversor)', rSemPot.alertas.some(function (a) { return a.nivel === 'erro' && /potência máxima simultânea/.test(a.msg); }));
    const r3 = C.calcular(Object.assign(U.clone(pO), { ogPotenciaSimultanea: 9 }), ctxO);
    igual('off-grid: inversores pela potência simultânea (9 kW × 1,25 ÷ 5 kW = 3)', r3.nInversores, 3);
    const rPoucos = C.calcular(Object.assign(U.clone(pO), { nModulos: 2 }), ctxO);
    ok('off-grid: poucos módulos — erro no mês crítico com o sugerido', rPoucos.alertas.some(function (a) { return a.nivel === 'erro' && /mês crítico/.test(a.msg) && new RegExp('use ' + rO.nModulos + ' módulos').test(a.msg); }));
    const rPoucas = C.calcular(Object.assign(U.clone(pO), { ogBaterias: 1 }), ctxO);
    ok('off-grid: poucas baterias — aviso de autonomia', rPoucas.alertas.some(function (a) { return /dia\(s\) de autonomia dos 2 desejados/.test(a.msg); }));
    const r3d = C.calcular(Object.assign(U.clone(pO), { ogAutonomiaDias: 3 }), ctxO);
    ok('off-grid: 3 dias de autonomia pedem mais baterias', r3d.hibrido.nBaterias > rO.hibrido.nBaterias && r3d.offgrid.autonomiaDias >= 3 - 1e-9);
    ok('off-grid: sem cenários de rede (um cenário só) e sem alertas de tarifa', rO.cenarios.length === 1 && rO.cenarios[0].id === 'offgrid' && !rO.comparar &&
      !rO.alertas.some(function (a) { return /tarifa|concession/i.test(a.msg); }));
  })();

  // ---------------------------------------------------------------- estruturas por tipo de telhado
  function itensTelhado(telhado, nMod) {
    return C.calcular(Object.assign(U.clone(p), { telhado: telhado, moduloId: 'mod-osda-620', nModulos: nMod }), ctx).itens
      .filter(function (i) { return i.categoria === 'estrutura'; });
  }
  const cer = itensTelhado('Cerâmico', 10);
  ok('cerâmico: ganchos, perfis, emendas, grampos e aterramento', ['Gancho regulável', 'Perfil/trilho', 'Emenda', 'Grampo intermediário', 'Grampo final', 'aterramento']
    .every(function (t) { return cer.some(function (i) { return i.descricao.indexOf(t) >= 0; }); }), cer.map(function (i) { return i.descricao; }).join(' | '));
  igual('cerâmico: 2 ganchos por módulo', cer.find(function (i) { return /Gancho regulável/.test(i.descricao); }).qtd, 20);
  const met = itensTelhado('Metálico', 10);
  igual('metálico: mini trilhos (2,2 por módulo)', met.find(function (i) { return /Mini trilho/.test(i.descricao); }).qtd, 22);
  ok('metálico: alternativas não entram automaticamente', !met.some(function (i) { return /zipada|sanduíche|Suporte "L"/.test(i.descricao); }));
  const solo = itensTelhado('Solo', 26);
  igual('solo: mesas combinadas (2 × 12 + 1 × 4)', solo.filter(function (i) { return /Mesa de solo/.test(i.descricao); }).map(function (i) { return i.qtd + '×' + i.descricao.match(/p\/ (\d+)/)[1]; }).join(', '), '2×12, 1×4');
  ok('fibrocimento: somente o kit original (sem alternativas)', itensTelhado('Fibrocimento', 9).every(function (i) { return /Solfácil/.test(i.descricao); }));
  ok('catálogo: ids únicos', (function () { const v = {}; return D.equipamentos.every(function (e) { if (v[e.id]) return false; v[e.id] = true; return true; }); })());
  ok('catálogo: sem módulos, inversores, microinversores, híbridos e baterias (cadastro pelo datasheet)', !D.equipamentos.some(function (e) { return ['modulo', 'inversor', 'micro', 'hibrido', 'bateria'].indexOf(e.tipo) >= 0; }));
  ok('catálogo: estruturas, materiais e BESS de exemplo mantidos', ['estrutura', 'material', 'bess'].every(function (t) { return D.equipamentos.some(function (e) { return e.tipo === t; }); }));
  ok('fixture de testes: ids únicos', (function () { const v = {}; return D.equipamentos.concat(window.EQUIP_TESTE).every(function (e) { if (v[e.id]) return false; v[e.id] = true; return true; }); })());

  // ---------------------------------------------------------------- datasheet: campos, esquema da leitura por IA e conversão
  const DS = App.Datasheet;
  DS.TIPOS.forEach(function (t) {
    const sch = DS.esquema(t);
    const item = sch.properties.modelos.items;
    const txt = JSON.stringify(sch);
    ok('datasheet ' + t + ': esquema fechado e todos os campos obrigatórios (sem opcionais)', sch.additionalProperties === false && item.additionalProperties === false &&
      item.required.length === DS.todos(t).length && Object.keys(item.properties).length === item.required.length);
    ok('datasheet ' + t + ': sem campos anuláveis/uniões (limite de 16 das respostas estruturadas)', txt.indexOf('anyOf') < 0 && txt.indexOf('"null"') < 0 && !/"type":\[/.test(txt));
    ok('datasheet ' + t + ': campos de texto com opção vazia nas listas', item.required.every(function (k) { const pr = item.properties[k]; return pr.type === 'string' && (!pr.enum || pr.enum.indexOf('') >= 0); }));
    ok('datasheet ' + t + ': sem restrições não suportadas pelas respostas estruturadas', JSON.stringify(sch).search(/"(minimum|maximum|minLength|maxLength|multipleOf)"/) < 0);
    igual('datasheet ' + t + ': campos únicos', new Set(DS.todos(t).map(function (c) { return c.k; })).size, DS.todos(t).length);
  });
  const conv = DS.converter('micro', { fabricante: ' Hoymiles ', modelo: 'HMS-2000-4T', fases: 'Trifásico?', modulosPorUnidade: 4.2, potencia: 2, vmaxCC: -1, iscMaxMppt: '25', potModuloMin: null });
  ok('datasheet: conversão limpa textos e descarta opção inválida, negativo e nulo', conv.fabricante === 'Hoymiles' && conv.fases === undefined && conv.vmaxCC === undefined &&
    conv.iscMaxMppt === 25 && !('potModuloMin' in conv) && conv.tipo === 'micro' && conv.preco === 0);
  igual('datasheet: inteiro arredondado e MPPTs do microinversor = entradas', conv.modulosPorUnidade + '/' + conv.mppts, '4/4');
  const convTxt = DS.converter('modulo', { fabricante: 'T', modelo: 'M', potencia: '620', voc: '48,5', vmp: '40.24', coefVoc: '\u22120.25', vMaxSistema: '1500', isc: '', celulas: '132', bifacial: '' });
  igual('datasheet: números lidos como texto (vírgula, sinal de menos, vazio)', [convTxt.potencia, convTxt.voc, convTxt.vmp, convTxt.coefVoc, convTxt.vMaxSistema, convTxt.celulas, 'isc' in convTxt, 'bifacial' in convTxt].join('|'),
    '620|48.5|40.24|-0.25|1500|132|false|false');
  ok('datasheet: formulário marca com ★ só os campos do dimensionamento', DS.camposForm('hibrido').some(function (d) { return d.k === 'vBatMin' && /^★/.test(d.label); }) &&
    DS.camposForm('hibrido').some(function (d) { return d.k === 'ip' && !/★/.test(d.label); }));
  igual('datasheet: campos ★ vazios para revisão', DS.faltando('bateria', { energia: 5, tensao: 51.2 }).indexOf('Energia nominal'), -1);

  // ---------------------------------------------------------------- datasheet no dimensionamento: eficiência, DoD e potências
  const premD = D.premissas;
  perto('η de ciclo: sem dados = premissa', C.eficienciaCiclo({}, {}, premD, false), 0.92, 1e-12);
  perto('η de ciclo: bateria 96% × inversor típico 97%', C.eficienciaCiclo({ eficiencia: 96 }, {}, premD, false), 0.96 * 0.97, 1e-12);
  perto('η de ciclo: bateria típica 95% × inversor 94,5%', C.eficienciaCiclo({}, { efBateria: 94.5 }, premD, false), 0.95 * 0.945, 1e-12);
  perto('η de ciclo: BESS usa só a do gabinete', C.eficienciaCiclo({ eficiencia: 90 }, { efBateria: 97 }, premD, true), 0.9, 1e-12);
  perto('DoD: energia útil ÷ nominal', C.dodBateria({ energia: 5.12, energiaUtil: 4.6 }, '', premD), 4.6 / 5.12, 1e-12);
  perto('DoD: o da proposta prevalece', C.dodBateria({ dod: 95 }, 80, premD), 0.8, 1e-12);
  perto('bateria: potência contínua = corrente × tensão', C.potenciaUnidade({ iDescargaMax: 100, tensao: 51.2 }), 5.12, 1e-12);
  perto('inversor: potência de bateria = corrente máx. × tensão do banco', C.potenciaBateriaInversor({ iDescargaMax: 135 }, 51.2, 'descarga'), 6.912, 1e-12);
  perto('inversor: potência de bateria do datasheet prevalece', C.potenciaBateriaInversor({ pBateriaMax: 6, iDescargaMax: 135 }, 51.2), 6, 1e-12);
  const invPFV = { id: 'a', tipo: 'inversor', potencia: 5, fases: 'Monofásico', pFVMax: 5.5 };
  igual('sugestão: respeita a entrada FV máxima do datasheet', C.sugerirInversor(6, 'mono', [invPFV, { id: 'b', tipo: 'inversor', potencia: 5, fases: 'Monofásico' }], premD, 0, 0, 0).inv.id, 'b');

  // ---------------------------------------------------------------- datasheet no dimensionamento: strings e correntes por MPPT
  const modDS = { id: 'mod-ds', tipo: 'modulo', ativo: true, fabricante: 'X', modelo: 'M620', potencia: 620, voc: 48.5, vmp: 40.2, isc: 16.3, area: 2.7 };
  const invDS = { id: 'inv-ds', tipo: 'inversor', ativo: true, fabricante: 'Y', modelo: 'Z-5K', potencia: 5, fases: 'Monofásico', mppts: 2, stringsPorMppt: 1,
    vmaxCC: 600, mpptMin: 90, mpptMax: 520, vPartida: 100, imaxMppt: 16, iscMaxMppt: 20 };
  const calcS = function (inv, mod, extra) {
    const c = ctxReferencia();
    c.equipamentos.push(Object.assign({}, modDS, mod), Object.assign({}, invDS, inv));
    return C.calcular(Object.assign(propostaReferencia(c), { moduloId: 'mod-ds', inversorId: 'inv-ds', nModulos: 9 }, extra), c);
  };
  const temAlerta = function (r, nivel, rx) { return r.alertas.some(function (a) { return a.nivel === nivel && rx.test(a.msg); }); };
  const rStr = calcS({}, {});
  const cStr = ctxReferencia();
  cStr.equipamentos.push(modDS, invDS);
  const docStr = textoModelo(App.Documento.montar(Object.assign(propostaReferencia(cStr), { moduloId: 'mod-ds', inversorId: 'inv-ds', nModulos: 9 }), rStr, cStr, cStr.clientes[0], { w: 1400, h: 752 })).join('\n');
  ok('documento: arranjo de strings e Voc no frio ficam só no painel (fora da proposta impressa)', docStr.indexOf('string(s) de até') < 0 && docStr.indexOf('Voc da string') < 0);
  ok('strings: arranjo dentro do datasheet sem alertas', !rStr.alertas.some(function (a) { return /MPPT|strings para|curto-circuito|partida|limitação/.test(a.msg); }), rStr.alertas.map(function (a) { return a.msg; }).join(' | '));
  igual('strings: 1 string de 9 por MPPT, 2 entradas', [rStr.strings.nStrings, rStr.strings.porString, rStr.strings.porMppt, rStr.strings.entradas].join('/'), '1/9/1/2');
  perto('strings: Imp do módulo = Pmáx ÷ Vmp', rStr.strings.impMppt, 620 / 40.2, 1e-9);
  ok('strings: Isc do módulo acima do máximo por MPPT = erro', temAlerta(calcS({}, { isc: 21 }), 'erro', /curto-circuito por MPPT/));
  ok('strings: Imp acima da corrente máx. de entrada = aviso de limitação', temAlerta(calcS({ imaxMppt: 14 }, {}), 'aviso', /limitação de corrente/));
  const rStr2 = calcS({ mppts: 1, stringsPorMppt: 2 }, {}, { nModulos: 20, nInversores: 1 });
  ok('strings: 2 strings no mesmo MPPT somam o Isc', rStr2.strings.porMppt === 2 && temAlerta(rStr2, 'erro', /2 × 16,3 A = 32,6 A/), rStr2.alertas.map(function (a) { return a.msg; }).join(' | '));
  ok('strings: mais strings que entradas = erro', temAlerta(calcS({}, {}, { nModulos: 30, nInversores: 1 }), 'erro', /3 strings para 2 entradas/));
  ok('strings: tensão acima da faixa MPPT = aviso', temAlerta(calcS({ mpptMax: 300 }, {}), 'aviso', /acima da faixa MPPT máxima/));
  ok('strings: Voc abaixo da tensão de partida = aviso', temAlerta(calcS({}, {}, { nModulos: 2 }), 'aviso', /tensão de partida/));

  // ---------------------------------------------------------------- datasheet do módulo no dimensionamento
  const premT = Object.assign(U.clone(D.premissas), { tempMinima: 0, tempMaxCelula: 70 });
  perto('módulo: Voc no frio pelo coeficiente (−0,25%/°C a 0 °C)', C.vocFrio({ voc: 48.5, coefVoc: -0.25 }, premT), 48.5 * 1.0625, 1e-9);
  perto('módulo: sem coeficiente usa o fator das premissas', C.vocFrio({ voc: 48.5 }, premT), 48.5 * 1.12, 1e-9);
  perto('módulo: Vmp no calor (célula a 70 °C)', C.vmpQuente({ vmp: 40.2, coefVoc: -0.25 }, premT), 40.2 * (1 - 0.0025 * 45), 1e-9);
  perto('módulo: Imp do datasheet ou Pmáx ÷ Vmp', C.impModulo({ imp: 15.1, potencia: 620, vmp: 40.2 }) + C.impModulo({ potencia: 620, vmp: 40.2 }), 15.1 + 620 / 40.2, 1e-9);
  perto('módulo: área pelas dimensões', C.areaModulo({ comprimento: 2382, largura: 1134 }), 2.701188, 1e-9);
  perto('datasheet: área do módulo calculada na leitura', DS.converter('modulo', { fabricante: 'T', modelo: 'M', potencia: 620, comprimento: 2382, largura: 1134, coefVoc: 0.25 }).area, 2.701, 1e-9);
  igual('datasheet: coeficiente de Voc sempre negativo', DS.converter('modulo', { fabricante: 'T', modelo: 'M', coefVoc: 0.25 }).coefVoc, -0.25);
  const rSv = calcS({ vmaxCC: 1100 }, { coefVoc: -0.25, vMaxSistema: 1000 }, { nModulos: 19 });
  igual('strings: limite pela tensão máxima do sistema do módulo (1000 V ÷ 51,5 V)', rSv.strings.maxSerie + (rSv.strings.limitePeloModulo ? ' (módulo)' : ''), '19 (módulo)');
  ok('strings: Vmp no calor abaixo da faixa MPPT = aviso (no STC passaria)', temAlerta(calcS({ mpptMin: 230 }, { coefVoc: -0.25 }, { nModulos: 6 }), 'aviso', /com a célula a 70 °C/) &&
    !temAlerta(calcS({ mpptMin: 230 }, {}, { nModulos: 6 }), 'aviso', /faixa MPPT mínima/));
  ok('strings: 3 strings em paralelo acima do fusível do módulo = aviso', temAlerta(calcS({ mppts: 1, stringsPorMppt: 3, iscMaxMppt: 60, imaxMppt: 60 }, { fusivelMax: 25 }, { nModulos: 30, nInversores: 1 }), 'aviso', /fusíveis de string/));
  const rDeg = calcS({}, { degradacaoAnual: 0.4, comprimento: 2382, largura: 1134, area: null });
  perto('módulo: degradação do datasheet na projeção de geração', rDeg.cen.fin.anos[1].geracao / rDeg.cen.fin.anos[0].geracao, 0.996, 1e-9);
  perto('módulo: área do telhado pelas dimensões do datasheet', rDeg.areaModulo, 2.701188, 1e-9);

  // ---------------------------------------------------------------- datasheet no dimensionamento: microinversor
  const calcM = function (inv, mod) {
    const c = ctxReferencia();
    c.equipamentos.push(Object.assign({}, modDS, mod), Object.assign({ id: 'mic-ds', tipo: 'micro', ativo: true, fabricante: 'H', modelo: 'M-2000', potencia: 2, fases: 'Monofásico',
      modulosPorUnidade: 4, mppts: 4, iscMaxMppt: 20, imaxMppt: 16, maxPorRamal: 3 }, inv));
    return C.calcular(Object.assign(propostaReferencia(c), { topologia: 'micro', moduloId: 'mod-ds', inversorId: 'mic-ds', nModulos: 40 }), c);
  };
  const rMic = calcM({}, {});
  igual('micro: 10 unidades em 4 ramais CA (máx. 3 por ramal)', rMic.nInversores + '/' + rMic.ramaisMicro, '10/4');
  ok('micro: Isc do módulo acima do máximo por entrada = erro', temAlerta(calcM({}, { isc: 21 }), 'erro', /por entrada do microinversor/));
  ok('micro: Imp acima da corrente máx. por entrada = aviso', temAlerta(calcM({ imaxMppt: 14 }, {}), 'aviso', /limitação de corrente/));

  // ---------------------------------------------------------------- datasheet no dimensionamento: inversor híbrido e baterias
  const hibDS = { id: 'hib-ds', tipo: 'hibrido', ativo: true, fabricante: 'D', modelo: 'H-6K', potencia: 6, potenciaBackup: 6, fases: 'Monofásico', mppts: 2, tipoBateria: 'LV',
    vBatMin: 40, vBatMax: 60, iDescargaMax: 100, iCargaMax: 100, efBateria: 95, paraleloMax: 1 };
  const batDS = { id: 'bat-ds', tipo: 'bateria', ativo: true, fabricante: 'B', modelo: 'B12', energia: 2.4, tensao: 12, tipoBateria: 'LV', eficiencia: 85, dod: 50, picoKW: 0.2 };
  let ultimoH = null;
  const calcH = function (inv, bat, extra) {
    const c = ctxReferencia();
    c.premissas = U.clone(D.premissas);
    c.equipamentos.push(Object.assign({}, hibDS, inv), Object.assign({}, batDS, bat));
    ultimoH = { c: c };
    return C.calcular(ultimoH.p = Object.assign(propostaReferencia(c), { tipoSistema: 'hibrido', inversorId: 'hib-ds', bateriaId: 'bat-ds', nModulos: 10, cargas: U.clone(D.cargasExemplo),
      autonomiaHoras: 6, cenarioEscolhido: 'backup', cenarios: { backup: { n: 4 } }, valorTotal: 32000, premissas: c.premissas }, extra), c);
  };
  const rHd = calcH({}, {});
  const docHd = textoModelo(App.Documento.montar(ultimoH.p, rHd, ultimoH.c, ultimoH.c.clientes[0], { w: 1400, h: 752 })).join('\n');
  ok('documento: tensão do banco fica só no painel (fora da proposta impressa)', docHd.indexOf('faixa do inversor') < 0 && /🔋 Banco de baterias: 4 × /.test(docHd));
  igual('híbrido: baterias de 12 V em série até a faixa do inversor (40–60 V)', rHd.hibrido.serie + ' × 12 V = ' + rHd.hibrido.tensaoBanco + ' V', '4 × 12 V = 48 V');
  perto('híbrido: η de ciclo = bateria 85% × inversor 95%', rHd.hibrido.eficiencia, 0.85 * 0.95, 1e-12);
  perto('híbrido: capacidade necessária usa a η dos datasheets', rHd.hibrido.capNecessaria, rHd.hibrido.energiaBackup / 1000 / (0.5 * 0.85 * 0.95), 1e-9);
  perto('híbrido: potência de bateria do inversor = 100 A × 48 V', rHd.hibrido.pBateriaInv, 4.8, 1e-9);
  ok('híbrido: pico de partida acima do pico das baterias = aviso', temAlerta(rHd, 'aviso', /potência de pico do banco de baterias/));
  ok('híbrido: banco fora da faixa de tensão do inversor = erro', temAlerta(calcH({ tensaoBateria: 48 }, { tensao: 100 }), 'erro', /fora da faixa de tensão de bateria do inversor/));
  ok('híbrido: alta tensão fora da faixa do inversor = erro', temAlerta(calcH({ tipoBateria: 'HV', vBatMin: 250, vBatMax: 600 }, { tipoBateria: 'HV', tensao: 204.8, vMin: 150, vMax: 220 }), 'erro', /fora da faixa de bateria do inversor/));
  ok('híbrido: mais inversores que o paralelismo do datasheet = aviso', temAlerta(calcH({}, {}, { nInversores: 2 }), 'aviso', /operação sem paralelismo/));
  ok('híbrido: dentro dos limites, sem alerta de tensão', !rHd.alertas.some(function (a) { return /faixa de tensão|faixa de bateria/.test(a.msg); }));

  // ---------------------------------------------------------------- base v6 → v7: catálogo zerado sem mudar propostas
  (function () {
    const S = App.Store;
    const chaves = ['col.equipamentos', 'col.propostas', 'col.localidades', 'col.concessionarias', 'col.pagamentos', 'removidos.v7', 'v'];
    const guardado = {};
    chaves.forEach(function (k) { guardado[k] = localStorage.getItem('gsp.' + k); });
    try {
      const cm = ctxReferencia();
      ['equipamentos', 'localidades', 'concessionarias', 'pagamentos'].forEach(function (k) { localStorage.setItem('gsp.col.' + k, JSON.stringify(cm[k])); });
      const fixa = Object.assign(propostaReferencia(cm), { id: 'pf' });
      const auto = Object.assign(propostaReferencia(cm), { id: 'pa', inversorId: '' });
      localStorage.setItem('gsp.col.propostas', JSON.stringify([fixa, auto]));
      const invAuto = C.calcular(U.clone(auto), C.contexto());
      S.migrar(6);
      const depois = S.list('equipamentos');
      const pa = S.get('propostas', 'pa');
      const rAuto = C.calcular(U.clone(pa), C.contexto());
      igual('migração v7: versão da base (atual)', localStorage.getItem('gsp.v'), '22');
      ok('migração v7: inversor usado fica inativo e arquivado', depois.some(function (e) { return e.id === 'inv-sofar-4' && e.ativo === false && e.arquivado; }));
      igual('migração v7: proposta automática fixa o inversor que já usava', pa.inversorId, invAuto.inversor.id);
      ok('migração v7: resultado da proposta automática inalterado', rAuto.nInversores === invAuto.nInversores && Math.abs(rAuto.total - invAuto.total) < 1e-6);
      const nUso = new Set([fixa.moduloId, fixa.inversorId, invAuto.inversor.id]).size;
      igual('migração v7: só ficam os equipamentos em uso (módulo e inversores)', depois.filter(function (e) { return DS.TIPOS.indexOf(e.tipo) >= 0; }).length, nUso);
      ok('migração v7: módulo usado fica inativo', depois.some(function (e) { return e.id === fixa.moduloId && e.ativo === false && e.arquivado; }));
      igual('migração v7: cópia de segurança dos removidos', S.removidosV7().length, window.EQUIP_TESTE.length - nUso);
      igual('migração v7: restauração devolve os removidos', S.restaurarRemovidosV7(), window.EQUIP_TESTE.length - nUso);
      ok('migração v7: cópia descartada após restaurar', !S.removidosV7().length);
    } finally {
      chaves.forEach(function (k) { if (guardado[k] == null) localStorage.removeItem('gsp.' + k); else localStorage.setItem('gsp.' + k, guardado[k]); });
    }
  })();

  // ---------------------------------------------------------------- materiais e insumos de refrigeração (climatização: splits de 9.000 a 60.000 BTU/h)
  (function () {
    const RF = App.Refrigeracao, S = App.Store;
    const refs = D.equipamentos.filter(function (e) { return e.tipo === 'refrigeracao'; });
    const tem = function (fn) { return refs.some(fn); };
    ok('refrigeração: aba "Materiais e insumos de refrigeração" com o catálogo dos splits — tubos e isolantes de 1/4" a 1.1/8", R-410A e R-32, disjuntores de 10 a 50 A, cabos de 2,5 a 16 mm², interligação, dreno, suportes, acabamento e nitrogênio',
      D.TIPOS_EQUIP.some(function (t) { return t.id === 'refrigeracao'; }) && refs.length >= 50 &&
      RF.DIAMETROS.every(function (d) { return tem(function (e) { return e.grupo === 'Tubulação de cobre' && e.diametro === d; }) && tem(function (e) { return e.grupo === 'Isolamento térmico' && e.diametro === d; }); }) &&
      ['R-410A', 'R-32'].every(function (f) { return tem(function (e) { return e.fluido === f && e.regra === 'carga'; }); }) &&
      [10, 16, 20, 25, 32, 40, 50].every(function (a) { return tem(function (e) { return e.corrente === a; }); }) && [2.5, 4, 6, 10, 16].every(function (c) { return tem(function (e) { return e.secao === c; }); }) &&
      RF.GRUPOS.every(function (g) { return tem(function (e) { return e.grupo === g; }); }), refs.length);
    igual('refrigeração: os materiais aparecem só nas propostas avulsas (não entram na lista da proposta solar)', C.usoMaterial(refs[0], {}), 'avulsa');
    ok('refrigeração: diâmetros pelos manuais — 9.000 1/4" + 3/8"; 12.000 e 18.000 1/4" + 1/2"; 22–24.000 3/8" + 5/8"; 30–36.000 3/8" + 3/4" (7/8" acima de 10 m); 48–60.000 3/8" + 7/8" (1.1/8" acima de 10 m)',
      [[9000, '1/4', '3/8'], [12000, '1/4', '1/2'], [18000, '1/4', '1/2'], [24000, '3/8', '5/8'], [30000, '3/8', '3/4'], [36000, '3/8', '3/4'], [48000, '3/8', '7/8'], [60000, '3/8', '7/8']].every(function (x) {
        const l = RF.linhas(RF.classe(x[0]), 5); return l.liquido === x[1] && l.succao === x[2];
      }) && RF.linhas(RF.classe(36000), 15).succao === '7/8' && RF.linhas(RF.classe(60000), 15).succao === '1.1/8' && RF.classe(22000).btu === 24000 && RF.classe(57000).btu === 60000);
    const cir = function (btu, d) { const k = RF.circuito(RF.classe(btu).imax, d == null ? 10 : d, 220); return k.disjuntor + '/' + k.secao; };
    ok('refrigeração: circuito pela NBR 5410 (Ib = 1,25 × corrente máxima do manual) — 9.000 10 A / 2,5 mm²; 12–24.000 16 A / 2,5; 30.000 25 A / 4; 36.000 32 A / 4; 48–60.000 40 A / 6; queda acima de 4 % aumenta o cabo',
      cir(9000) === '10/2.5' && cir(12000) === '16/2.5' && cir(24000) === '16/2.5' && cir(30000) === '25/4' && cir(36000) === '32/4' && cir(48000) === '40/6' && cir(60000) === '40/6' &&
      cir(60000, 40) === '40/10' && RF.circuito(RF.classe(60000).imax, 40, 220).porQueda, [cir(9000), cir(30000), cir(60000), cir(60000, 40)]);
    const qtdDe = function (k, fn) { const x = k.itens.find(function (i) { return fn(i.e); }); return x ? x.qtd : 0; };
    const k12 = RF.kit({ btu: 12000, linha: 5, curvas: 4, quadro: 10, dreno: 2, fluido: 'R-410A' }, D.equipamentos);
    ok('refrigeração: kit de 12.000 BTU/h com 5 m de linha — 6 m de tubo 1/4" e 1/2" (folga de 1 m) com os isolantes, sem carga adicional (até 7,5 m), disjuntor 16 A, 30 m de cabo 2,5 mm² (3 × 10 m), PP 4 × 1,5, suporte 400 mm e 2 m de dreno',
      qtdDe(k12, function (e) { return e.grupo === 'Tubulação de cobre' && e.diametro === '1/4'; }) === 6 && qtdDe(k12, function (e) { return e.grupo === 'Tubulação de cobre' && e.diametro === '1/2'; }) === 6 &&
      qtdDe(k12, function (e) { return e.grupo === 'Isolamento térmico' && e.diametro === '1/2'; }) === 6 && !k12.itens.some(function (i) { return i.e.regra === 'carga'; }) &&
      qtdDe(k12, function (e) { return e.corrente === 16; }) === 1 && qtdDe(k12, function (e) { return e.secao === 2.5; }) === 30 && qtdDe(k12, function (e) { return e.id === 'ref-pp-4x15'; }) === 6 &&
      qtdDe(k12, function (e) { return e.id === 'ref-sup-400'; }) === 1 && qtdDe(k12, function (e) { return e.id === 'ref-dreno-12'; }) === 2 && !k12.itens.some(function (i) { return i.e.kit === false; }) && !k12.avisos.length, k12.avisos);
    const k36 = RF.kit({ btu: 36000, linha: 20, curvas: 4, quadro: 15, dreno: 3, fluido: 'R-32' }, D.equipamentos);
    ok('refrigeração: kit de 36.000 BTU/h com 20 m — C.M.E. 21,2 m passa a sucção a 7/8", carga adicional de R-32 = (20 − 7,5) × 30 g/m = 0,375 → 0,4 kg, suporte 600 mm, PP 4 × 2,5 e o aviso da carga de fábrica do piso-teto',
      Math.abs(k36.cme - 21.2) < 1e-9 && qtdDe(k36, function (e) { return e.grupo === 'Tubulação de cobre' && e.diametro === '7/8'; }) === 21 && !k36.itens.some(function (i) { return i.e.diametro === '3/4'; }) &&
      qtdDe(k36, function (e) { return e.fluido === 'R-32'; }) === 0.4 && !k36.itens.some(function (i) { return i.e.fluido === 'R-410A'; }) && qtdDe(k36, function (e) { return e.id === 'ref-sup-600'; }) === 1 &&
      qtdDe(k36, function (e) { return e.id === 'ref-pp-4x25'; }) === 21 && k36.avisos.some(function (t) { return /carga parcial/.test(t); }) && k36.avisos.some(function (t) { return /A2L/.test(t); }), k36.itens.map(function (i) { return i.e.id + ':' + i.qtd; }));
    const kLonga = RF.kit({ btu: 9000, linha: 30, curvas: 6, quadro: 10 }, D.equipamentos);
    ok('refrigeração: linha acima do comprimento equivalente máximo da referência (25 m no 9.000) gera aviso', kLonga.avisos.some(function (t) { return /acima do máximo de 25 m/.test(t); }));
    // migração v16: bases antigas recebem o catálogo de refrigeração sem perder os itens já editados
    const chaves = ['col.equipamentos', 'v'];
    const guardado = {};
    chaves.forEach(function (k) { guardado[k] = localStorage.getItem('gsp.' + k); });
    try {
      const antigos = D.equipamentos.filter(function (e) { return e.tipo !== 'refrigeracao'; }).concat([Object.assign(U.clone(D.materiaisRefrigeracao.find(function (e) { return e.id === 'ref-dj-16'; })), { preco: 87.5 })]);
      localStorage.setItem('gsp.col.equipamentos', JSON.stringify(antigos));
      S.migrar(15);
      const eqs = S.list('equipamentos');
      ok('migração v16: acrescenta os materiais de refrigeração que faltam e mantém o preço já editado', D.materiaisRefrigeracao.every(function (e) { return eqs.some(function (x) { return x.id === e.id; }); }) &&
        S.get('equipamentos', 'ref-dj-16').preco === 87.5 && eqs.filter(function (x) { return x.id === 'ref-dj-16'; }).length === 1 && localStorage.getItem('gsp.v') === '22');
    } finally {
      chaves.forEach(function (k) { if (guardado[k] == null) localStorage.removeItem('gsp.' + k); else localStorage.setItem('gsp.' + k, guardado[k]); });
    }
  })();

  // ---------------------------------------------------------------- cotação dos materiais da proposta avulsa (pedido de compra) e volta dos preços
  (function () {
    const Cp = App.Compra, A = App.Avulsa;
    const eqs = D.materiaisRefrigeracao.filter(function (e) { return ['ref-tubo-14', 'ref-tubo-12', 'ref-r410a', 'ref-r32', 'ref-dj-16', 'ref-dj-20'].indexOf(e.id) >= 0; });
    const eq = function (id) { return eqs.find(function (e) { return e.id === id; }); };
    const mat = function (id, e, qtd, preco) { return { id: id, equipamentoId: e ? e.id : null, descricao: e ? e.descricao : 'Fita PVC branca para acabamento', qtd: qtd, unidade: e ? e.unidade : 'un', precoUnit: preco || 0 }; };
    const nova = function () {
      return { id: 'av-teste', numero: 'AV-TESTE', status: 'rascunho', materiais: [mat('m1', eq('ref-tubo-14'), 6), mat('m2', eq('ref-tubo-14'), 4), mat('m3', eq('ref-r410a'), 0.5), mat('m4', eq('ref-dj-16'), 1), mat('m5', null, 2, 5)] };
    };
    const av = nova();
    const c = Cp.deAvulsa(av, eqs);
    c.id = 'pc-teste'; c.numero = 'PC-TESTE'; c.fornecedor.nome = 'Distribuidora Exemplo';
    ok('cotação da avulsa: pedido na situação Cotação ligado à proposta, sem preços, o mesmo material de dois splits numa linha só (6 + 4 m) e cada linha ligada aos materiais que atende',
      c.situacao === 'cotacao' && c.avulsaId === 'av-teste' && c.numeroAvulsa === 'AV-TESTE' && c.itens.length === 4 && c.itens[0].qtd === 10 && c.itens[0].unidade === 'm' &&
      c.itens[0].avulsaItens.join() === 'm1,m2' && c.itens[0].equipamentoId === 'ref-tubo-14' && c.itens[3].avulsaItens.join() === 'm5' && !c.itens[3].equipamentoId &&
      c.itens.every(function (it) { return !(Cp.totalItem(it) > 0); }), c.itens.map(function (it) { return it.qtd + ' ' + it.unidade; }));
    const tx = Cp.textoCotacao(c, { nomeCurto: 'Empresa Exemplo' });
    ok('cotação da avulsa: mensagem de WhatsApp com os itens e as quantidades e o que o fornecedor deve informar',
      /cotação PC-TESTE — Empresa Exemplo/.test(tx) && /1\. 10 m — Tubo de cobre flexível 1\/4"/.test(tx) && /2\. 0,5 kg — Fluido refrigerante R-410A/.test(tx) && /preço unitário/.test(tx) && /validade/.test(tx), tx);
    ok('cotação da avulsa: descrição curta do fornecedor × a do cadastro — 1/4" ≠ 1/2", R-410A ≠ R-32 e 16 A ≠ 20 A',
      Cp.parecenca(eq('ref-tubo-14').descricao, 'TUBO COBRE FLEXIVEL 1/4 ROLO 15 M') >= 0.35 && Cp.parecenca(eq('ref-tubo-12').descricao, 'TUBO COBRE FLEXIVEL 1/4 ROLO 15 M') < 0.35 &&
      Cp.parecenca(eq('ref-r410a').descricao, 'FLUIDO REFRIGERANTE R-410A') === 1 && Cp.parecenca(eq('ref-r32').descricao, 'FLUIDO REFRIGERANTE R-410A') === 0 &&
      Cp.parecenca(eq('ref-dj-16').descricao, 'DISJUNTOR BIPOLAR 16A CURVA C') === 1 && Cp.parecenca(eq('ref-dj-20').descricao, 'DISJUNTOR BIPOLAR 16A CURVA C') === 0 &&
      Cp.parecenca(eq('ref-tubo-14').descricao, 'FLUIDO REFRIGERANTE R-410A') === 0);
    ok('cotação da avulsa: conversão de unidade pela descrição — rolo 15 m, barra 2 m (não lê os 10 mm), cilindro 11,34 kg, caixa c/ 100 un; peça = unidade; sem indicação, 0',
      Cp.conversao({ unidade: 'rl', descricao: 'TUBO COBRE 1/4 ROLO 15 M' }, 'm') === 15 && Cp.conversao({ unidade: 'br', descricao: 'ISOLANTE 1/4 X 10MM BARRA 2M' }, 'm') === 2 &&
      Cp.conversao({ unidade: 'un', descricao: 'R-410A CILINDRO 11,34 KG' }, 'kg') === 11.34 && Cp.conversao({ unidade: 'cx', descricao: 'BUCHA S6 CX C/100UN' }, 'un') === 100 &&
      Cp.conversao({ unidade: 'PC', descricao: 'DISJUNTOR' }, 'un') === 1 && Cp.conversao({ unidade: 'rl', descricao: 'FITA ISOLANTE' }, 'm') === 0);
    // o fornecedor devolve a cotação (PDF lido): os itens novos herdam as ligações com a proposta
    Cp.aplicarLeitura(c, { itens: [
      { descricao: 'TUBO COBRE FLEXIVEL 1/4 ROLO 15 M', unidade: 'RL', qtd: 1, preco: 270, total: 270 },
      { descricao: 'FLUIDO REFRIGERANTE R-410A', unidade: 'KG', qtd: 1, preco: 90, total: 90 },
      { descricao: 'DISJUNTOR BIPOLAR 16A CURVA C', unidade: 'PC', qtd: 1, preco: 40, total: 40 },
      { descricao: 'FITA PVC BRANCA ACABAMENTO', unidade: 'UN', qtd: 2, preco: 10, total: 20 }], frete: 42, totalGeral: 462 }, false);
    ok('cotação da avulsa: a leitura do documento do fornecedor substitui os itens e cada item lido herda os materiais da proposta (e o do cadastro, na mesma unidade)',
      c.itens.length === 4 && c.itens[0].avulsaItens.join() === 'm1,m2' && !c.itens[0].equipamentoId && c.itens[1].equipamentoId === 'ref-r410a' && c.itens[2].equipamentoId === 'ref-dj-16' &&
      c.itens[3].avulsaItens.join() === 'm5' && U.num(c.frete) === 42, c.itens.map(function (it) { return (it.avulsaItens || []).join('+') + ':' + it.equipamentoId; }));
    const r = Cp.cotacaoAvulsa(c, av, { margem: 30 });
    const lin = function (id) { return r.linhas.find(function (l) { return l.m.id === id; }); };
    ok('cotação da avulsa: custo na unidade da proposta com o frete rateado (R$ 270 + 10 % ÷ 15 m = R$ 19,80/m) e preço = custo + 30 % (R$ 25,74); R-410A R$ 99 → R$ 128,70; disjuntor em PÇ R$ 44 → R$ 57,20',
      lin('m1').fator === 15 && lin('m1').custo === 19.8 && lin('m1').preco === 25.74 && lin('m2').preco === 25.74 && lin('m3').custo === 99 && lin('m3').preco === 128.7 &&
      lin('m4').fator === 1 && lin('m4').preco === 57.2 && lin('m5').preco === 14.3 && r.n === 5 && r.totalAtual === 10 && r.totalNovo === 407.55 && r.custoTotal === 313.5 && r.lucro === 94.05,
      r.linhas.map(function (l) { return l.m.id + ':' + l.custo + '→' + l.preco; }));
    const semRateio = Cp.cotacaoAvulsa(c, av, { margem: 0, ratear: false });
    ok('cotação da avulsa: sem rateio e sem margem, o preço é o do fornecedor na unidade da proposta (R$ 270 ÷ 15 = R$ 18,00/m)', semRateio.linhas[0].preco === 18 && semRateio.linhas[2].preco === 90);
    const escolha = Cp.cotacaoAvulsa(c, av, { margem: 30, escolhas: { m5: '' }, fatores: { m1: '12' } });
    ok('cotação da avulsa: a escolha "não atualizar" e a conversão informada valem no lugar das sugeridas',
      !escolha.linhas[4].aplicar && escolha.linhas[4].aviso === 'Não atualizar.' && escolha.linhas[0].fator === 12 && escolha.linhas[0].custo === 24.75 && escolha.n === 4);
    // sem ligação (cotação digitada à parte): pela descrição parecida; sem preço ou em outra unidade sem conversão, fica como está
    const solta = Object.assign(Cp.nova(), { itens: [Cp.novoItem({ descricao: 'FLUIDO REFRIGERANTE R-410A', unidade: 'kg', qtd: 1, preco: 100 }), Cp.novoItem({ descricao: 'TUBO COBRE FLEXIVEL 1/4 ROLO', unidade: 'rl', qtd: 1, preco: 250 }),
      Cp.novoItem({ descricao: 'DISJUNTOR BIPOLAR 16A CURVA C', unidade: 'un', qtd: 1 })] });
    const rs = Cp.cotacaoAvulsa(solta, nova(), { margem: 10 });
    ok('cotação da avulsa: sem ligação, acha pela descrição; item sem preço e rolo sem metragem ficam como estão, com o aviso',
      rs.linhas[2].como === 'parecido' && rs.linhas[2].preco === 110 && !rs.linhas[0].aplicar && /informe a conversão/.test(rs.linhas[0].aviso) &&
      !rs.linhas[3].aplicar && rs.linhas[3].aviso === 'Item sem preço na cotação.' && !rs.linhas[4].aplicar && rs.n === 1, rs.linhas.map(function (l) { return l.m.id + ':' + l.como + ':' + l.aviso; }));
    // grava na proposta
    const n = Cp.aplicarCotacao(c, av, r);
    ok('cotação da avulsa: grava custo, preço e a cotação de origem nos materiais, guarda a margem na proposta e o total dos materiais muda',
      n === 5 && av.materiais[0].custo === 19.8 && av.materiais[0].precoUnit === 25.74 && av.materiais[0].cotacao.numero === 'PC-TESTE' && av.materiais[0].cotacao.fornecedor === 'Distribuidora Exemplo' &&
      av.margemMateriais === 30 && Math.abs(A.calcular(av, { pagamentos: [] }).materiais - 407.55) < 0.005 && c.avulsaAtualizadaEm === U.todayISO());
    // custo no cadastro: na unidade do cadastro (metro), não na do fornecedor (rolo)
    const es = Cp.escolhasCadastro(r, eqs);
    const cad = Cp.paraCadastro(c, es, eqs, {});
    const tubo = cad.registros.find(function (x) { return x.id === 'ref-tubo-14'; });
    ok('cotação da avulsa: o cadastro de refrigeração recebe o custo por metro (R$ 19,80, 15 m comprados), o fornecedor e o histórico — sem mudar o preço de venda',
      es.length === 3 && tubo && tubo.custo === 19.8 && tubo.compras[0].qtd === 15 && tubo.compras[0].unidade === 'm' && tubo.fornecedor === 'Distribuidora Exemplo' && tubo.preco === 0 &&
      !c.itens[0].equipamentoId && c.itens[2].equipamentoId === 'ref-dj-16', es.map(function (x) { return x.destino + ':' + x.custo; }));
    ok('cotação da avulsa: Materiais e insumos de refrigeração também recebem os itens dos pedidos de compra ("Lançar em Materiais")',
      Cp.materiais(D.equipamentos).some(function (e) { return e.tipo === 'refrigeracao'; }) && Cp.sugerir(Cp.novoItem({ descricao: 'Disjuntor bipolar 16 A curva C (NBR NM 60898) — circuito exclusivo do ar-condicionado' }), c, D.equipamentos).eq.id === 'ref-dj-16');
    // material incluído depois, do cadastro com custo de cotação e sem preço de venda: custo + margem da proposta
    const comCusto = Object.assign(U.clone(eq('ref-tubo-14')), { custo: 20 });
    const it1 = A.itemDeMaterial(comCusto, 30), it2 = A.itemDeMaterial(Object.assign(U.clone(comCusto), { preco: 31 }), 30);
    ok('cotação da avulsa: material incluído do cadastro com custo cotado — sem preço de venda, sai custo + margem (R$ 26,00); com preço, mantém o preço',
      it1.precoUnit === 26 && it1.custo === 20 && it2.precoUnit === 31 && A.margemMateriais({ margemMateriais: 25 }, {}) === 25 && A.margemMateriais({}, { textos: { avulsaMargemMateriais: 35 } }) === 35 &&
      A.margemMateriais({}, { textos: {} }) === 30 && D.textos.avulsaMargemMateriais === 30);
  })();

  // ---------------------------------------------------------------- materiais: proposta solar × propostas avulsas
  (function () {
    const tomada = { id: 'u-tomada', tipo: 'material', ativo: true, descricao: 'Tomada industrial 32A', regra: 'fixa', fator: 1, unidade: 'un', aplicaEm: 'ambos', autoIncluir: true, preco: 150 };
    const disjuntor = Object.assign({}, tomada, { id: 'u-disjuntor', descricao: 'Disjuntor CC 2P 20A', preco: 90 });
    const cm = Object.assign(ctxReferencia(), { avulsas: [{ id: 'av1', materiais: [{ id: 'm1', equipamentoId: 'u-tomada', descricao: 'Tomada industrial 32A', qtd: 2, unidade: 'un', precoUnit: 150 }] }] });
    cm.equipamentos = cm.equipamentos.concat([tomada, disjuntor]);
    const mc4 = cm.equipamentos.find(function (e) { return e.id === 'mat-mc4'; });
    igual('materiais: criado pelo usuário e usado em avulsa → só avulsas', C.usoMaterial(tomada, cm), 'avulsa');
    igual('materiais: criado pelo usuário sem avulsa → continua nas duas', C.usoMaterial(disjuntor, cm), 'ambas');
    igual('materiais: catálogo inicial → proposta solar', C.usoMaterial(mc4, cm), 'solar');
    igual('materiais: escolha do cadastro prevalece', C.usoMaterial(Object.assign({}, tomada, { uso: 'ambas' }), cm), 'ambas');
    const rM = C.calcular(Object.assign(U.clone(p), { itens: [] }), cm);
    ok('materiais: lista automática da solar sem os materiais das avulsas', !rM.itens.some(function (i) { return i.equipamentoId === 'u-tomada'; }) &&
      rM.itens.some(function (i) { return i.equipamentoId === 'u-disjuntor'; }) && rM.itens.some(function (i) { return i.equipamentoId === 'mat-mc4'; }));
    // lista gravada antes da correção: o material da avulsa entrou sozinho; outro foi adicionado à mão
    const gravada = U.clone(rM.itens).concat([
      { id: 'x1', equipamentoId: 'u-tomada', categoria: 'material', descricao: 'Tomada industrial 32A', qtd: 1, unidade: 'un', precoUnit: 150 },
      { id: 'x2', equipamentoId: 'u-tomada', categoria: 'material', descricao: 'Tomada (incluída à mão)', qtd: 1, unidade: 'un', precoUnit: 150, manual: true }
    ]);
    const rG = C.calcular(Object.assign(U.clone(p), { itens: gravada, kitManual: false }), cm);
    ok('materiais: lista gravada perde o que entrou sozinho e mantém o incluído à mão', !rG.itens.some(function (i) { return i.id === 'x1'; }) && rG.itens.some(function (i) { return i.id === 'x2'; }));
    perto('materiais: soma do kit sem o material da avulsa', rG.kitFVSoma, C.calcular(Object.assign(U.clone(p), { itens: U.clone(rM.itens), kitManual: false }), cm).kitFVSoma + 150, 1e-9);
    // migração v8: grava o uso dos materiais antigos
    const S = App.Store;
    const chaves = ['col.equipamentos', 'col.avulsas', 'v'];
    const guardado = {};
    chaves.forEach(function (k) { guardado[k] = localStorage.getItem('gsp.' + k); });
    try {
      const antigos = cm.equipamentos.map(function (e) { const c = U.clone(e); if (c.tipo === 'material') delete c.uso; return c; });
      localStorage.setItem('gsp.col.equipamentos', JSON.stringify(antigos));
      localStorage.setItem('gsp.col.avulsas', JSON.stringify(cm.avulsas));
      S.migrar(7);
      const uso = function (id) { return S.get('equipamentos', id).uso; };
      ok('migração v8: uso gravado (avulsa, ambas, solar)', uso('u-tomada') === 'avulsa' && uso('u-disjuntor') === 'ambas' && uso('mat-mc4') === 'solar');
      ok('migração v8: material das avulsas deixa de entrar automaticamente na solar', S.get('equipamentos', 'u-tomada').autoIncluir === false);
      igual('migração v8 → v19: versão da base (atual), instalações, ordens de serviço, pedidos de compra, kits e financeiro', localStorage.getItem('gsp.v') + (Array.isArray(S.list('instalacoes')) && Array.isArray(S.list('ordens')) && Array.isArray(S.list('compras')) && Array.isArray(S.list('kits')) &&
        Array.isArray(S.list('lancamentos')) && S.list('contasFin').length === 1 && S.list('categoriasFin').length === D.categoriasFin.length ? ' ok' : ''), '22 ok');
    } finally {
      chaves.forEach(function (k) { if (guardado[k] == null) localStorage.removeItem('gsp.' + k); else localStorage.setItem('gsp.' + k, guardado[k]); });
    }
  })();

  // ---------------------------------------------------------------- leitura local do datasheet (sem IA)
  const LL = App.LeituraLocal, LI = LL._internos;
  igual('leitura local: números com vírgula, milhar, faixa e sinal', LI.numeros('1,500 V; 48,5; 40-560; -0.29%/°C; 0,045').join('|'), '1500|48.5|40|560|-0.29|0.045');
  igual('leitura local: faixas', [LI.faixa('40~560'), LI.faixa('320 to 540+'), LI.faixa('16-60'), LI.faixa('≥ 400')].map(JSON.stringify).join(' '), '[40,560] [320,540] [16,60] [400,null]');
  igual('leitura local: menor corrente por entrada', [LI.menorDaLista('4 × 16'), LI.menorDaLista('26+13'), LI.menorDaLista('16/32'), LI.menorDaLista('13')].join('|'), '16|13|16|13');
  igual('leitura local: potência em kW (W, VA, kW)', [LI.kW('5000', 'Nominal Output Power (W)'), LI.kW('6.6', 'Max. Output Power (kVA)'), LI.kW('1600', 'Rated output power (VA)'), LI.kW('7800W', 'PV power')].join('|'), '5|6.6|1.6|7.8');
  igual('leitura local: energia em kWh', [LI.kWh('3552', 'Nominal Capacity (Wh)'), LI.kWh('5.12', 'Energy (kWh)')].join('|'), '3.552|5.12');
  igual('leitura local: garantias e degradação do módulo',
    JSON.stringify(LI.garantiasModulo('12 year Product Workmanship Warranty\n30 year Power Warranty\n1% first year degradation\n0.4% Annual Power Attenuation')),
    '{"garantiaProduto":12,"garantiaPerformance":30,"degradacao1Ano":1,"degradacaoAnual":0.4}');
  ok('leitura local: códigos de modelo', ['GW5000-DNS-30', 'SUN-6K-SG05LP1-EU-SM2', 'HMS-2000-4T', 'US3000C', 'TSM-620NEG19RC.20'].every(LI.ehModelo) &&
    !['IP66', 'MC4-EVO2', '220/230V', 'TS4', '1500V', 'RS485', 'IEC 61215', '50/60Hz'].some(LI.ehModelo));
  // linhas sintéticas: rótulo em x = 30, colunas dos modelos a partir de x = 250 (passo 100)
  const lin = function (y, rot, vals, extra) {
    const cs = [{ t: rot, x: 30, x2: 30 + rot.length * 3.5, h: 7 }];
    (vals || []).forEach(function (v, i) { const x = vals.length === 1 && extra && extra.span ? 350 : 250 + 100 * i; cs.push({ t: String(v), x: x - 10, x2: x + 10, h: 7 }); });
    ((extra && extra.lado) || []).forEach(function (t, i) { cs.push({ t: t, x: 600 + i * 90, x2: 640 + i * 90, h: 7 }); });
    return { y: y, h: 7, pagina: 1, celulas: cs };
  };
  const rLoc = LL.analisar([
    { y: 820, h: 18, pagina: 1, celulas: [{ t: 'GoodWe DNS Series', x: 30, x2: 200, h: 18 }] },
    lin(800, 'Technical Data', ['GW5000-DNS-30', 'GW6000-DNS-30', 'GW8000-DNS-30']),
    lin(790, 'Input', []),
    lin(780, 'Max. Input Voltage (V)', [600], { span: true }),
    lin(770, 'MPPT Operating Voltage Range (V)', ['40~560']),
    lin(760, 'Max. Input Current per MPPT (A)', ['16/16', '16/16', '16/32'], { lado: ['Communication', 'WiFi'] }),
    lin(750, 'Number of MPP Trackers', [2], { span: true }),
    lin(740, 'Output', []),
    lin(730, 'Nominal Output Power (W)', [5000, 6000, 8000]),
    lin(720, 'Grid Type', ['Single phase', 'Single phase', 'Single phase'])
  ], 'inversor');
  igual('leitura local: modelos pelo cabeçalho', rLoc.modelos.map(function (m) { return m.modelo; }).join(','), 'GW5000-DNS-30,GW6000-DNS-30,GW8000-DNS-30');
  igual('leitura local: valor mesclado vale para todos e por coluna', rLoc.modelos.map(function (m) { return [m.vmaxCC, m.mpptMin, m.mpptMax, m.mppts, m.potencia, m.imaxMppt].join('/'); }).join(' '),
    '600/40/560/2/5/16 600/40/560/2/6/16 600/40/560/2/8/16');
  ok('leitura local: tabela ao lado na mesma linha não invade as colunas', rLoc.modelos.every(function (m) { return m.monitoramento === 'WiFi' && m.fabricante === 'GoodWe' && m.fases === 'Monofásico'; }));
  const rPar = LL.analisar([
    { y: 820, h: 24, pagina: 1, celulas: [{ t: 'US3000C', x: 30, x2: 130, h: 24 }] },
    { y: 800, h: 8, pagina: 1, celulas: [{ t: 'Nominal Voltage (V)', x: 30, x2: 110, h: 8 }, { t: '48', x: 170, x2: 180, h: 8 }, { t: 'Nominal Capacity (Wh)', x: 310, x2: 400, h: 8 }, { t: '3552', x: 450, x2: 470, h: 8 }] },
    { y: 784, h: 8, pagina: 1, celulas: [{ t: 'Charge Current (A)', x: 30, x2: 110, h: 8 }, { t: 'Recommend 37 / Max 74', x: 170, x2: 260, h: 8 }, { t: 'Discharge Current (A)', x: 310, x2: 400, h: 8 }, { t: 'Recommend 37 / Max 74', x: 450, x2: 540, h: 8 }] },
    { y: 768, h: 8, pagina: 1, celulas: [{ t: 'Depth of Discharge', x: 30, x2: 110, h: 8 }, { t: '95%', x: 170, x2: 185, h: 8 }, { t: 'Cycle Life', x: 310, x2: 360, h: 8 }, { t: '>6000', x: 450, x2: 470, h: 8 }] },
    { y: 752, h: 8, pagina: 1, celulas: [{ t: 'Battery: LiFePO4 (Pylontech)', x: 30, x2: 150, h: 8 }] }
  ], 'bateria');
  igual('leitura local: tabela de pares rótulo/valor (bateria de um modelo)', [rPar.modelos[0].modelo, rPar.modelos[0].tensao, rPar.modelos[0].energia, rPar.modelos[0].iCargaMax, rPar.modelos[0].iDescargaMax,
    rPar.modelos[0].dod, rPar.modelos[0].ciclos, rPar.modelos[0].quimica, rPar.modelos[0].tipoBateria, rPar.modelos[0].fabricante].join('|'), 'US3000C|48|3.552|37|37|95|6000|LiFePO4|LV|Pylontech');

  // ---------------------------------------------------------------- valores por extenso
  igual('extenso: valor do contrato modelo', U.extenso(86110.55), 'Oitenta e seis mil, cento e dez reais e cinquenta e cinco centavos');
  igual('extenso: 12.700,00', U.extenso(12700), 'Doze mil e setecentos reais');
  igual('extenso: 1.000.000,00', U.extenso(1000000), 'Um milhão de reais');
  igual('extenso: 1,01', U.extenso(1.01), 'Um real e um centavo');
  igual('número por extenso: 80', U.numeroExtenso(80), 'oitenta');
  igual('número por extenso: 2005', U.numeroExtenso(2005), 'dois mil e cinco');
  igual('número por extenso: 1100', U.numeroExtenso(1100), 'mil e cem');
  igual('número por extenso: 1.234.567', U.numeroExtenso(1234567), 'um milhão, duzentos e trinta e quatro mil, quinhentos e sessenta e sete');
  igual('data por extenso', U.dataExtenso('2026-05-20'), '20 de maio de 2026');

  // ---------------------------------------------------------------- contrato
  const K = App.Contrato;
  const parc = K.parcelasPadrao(86110.55, 67305.61);
  igual('contrato: parcelas padrão (equipamentos + 50/50 serviços)', parc.map(function (x) { return U.fmt(x.valor, 2); }).join(' | '), '67.305,61 | 9.402,47 | 9.402,47');
  perto('contrato: soma das parcelas = total', K.total({ parcelas: parc }), 86110.55, 1e-9);
  const parcImpar = K.parcelasPadrao(1000.01, 0);
  perto('contrato: parcelas de valor ímpar fecham o total', K.total({ parcelas: parcImpar }), 1000.01, 1e-9);
  igual('contrato: sem equipamentos → 2 parcelas', parcImpar.length, 2);

  const ctxK = U.clone(ctx);
  ctxK.empresa.cidade = 'Corumbá';
  ctxK.empresa.uf = 'MS';
  const ctK = K.deProposta(Object.assign(U.clone(p), { id: 'p-ref' }), ctxK);
  ctK.modelo = U.clone(D.contrato); // independe de um modelo personalizado salvo neste navegador
  ok('contrato: objeto com a potência', /de 5,625 kWp$/.test(ctK.objeto), ctK.objeto);
  igual('contrato: parcelas da proposta', ctK.parcelas.map(function (x) { return U.fmt(x.valor, 2); }).join(' | '), '8.177,08 | 2.261,46 | 2.261,46');
  igual('contrato: grupos de equipamentos', ctK.equipamentos.map(function (g) { return g.titulo; }).join(', '), 'Módulos Fotovoltaicos, Inversores, Estrutura de Fixação, Itens Adicionais');
  perto('contrato: produção mensal = geração da proposta', ctK.producao.meses.reduce(function (a, b) { return a + b; }, 0), r.geracaoAnual, 12);
  igual('contrato: vínculo com a proposta', ctK.propostaNumero, 'GE-20260929-012');

  function textoModelo(m) {
    const partes = [];
    (function andar(nos) {
      (nos || []).forEach(function (n) {
        if (n.tipo === 'p') partes.push(n.filhos.filter(function (f) { return f.tipo === 'r'; }).map(function (f) { return f.texto; }).join(''));
        andar(n.linhas); andar(n.celulas); if (n.tipo !== 'p') andar(n.filhos);
      });
    })(m.corpo);
    return partes;
  }
  // contrato com baterias: linha de garantia das baterias logo após a dos inversores
  const ctxKH = U.clone(ctxH);
  const ctKH = K.deProposta(Object.assign(U.clone(pH), { id: 'p-hib' }), ctxKH);
  ctKH.modelo = U.clone(D.contrato);
  const txKH = textoModelo(K.montar(ctKH, ctxKH, { w: 1400, h: 752 }, ctxKH.clientes[0]));
  const iInvK = txKH.indexOf('Inversores'), iBatK = txKH.indexOf('Baterias'), iEstK = txKH.indexOf('Estruturas de Fixação');
  ok('contrato com baterias: garantia das baterias após os inversores', iInvK >= 0 && iBatK > iInvK && iEstK > iBatK, [iInvK, iBatK, iEstK].join(','));
  ok('contrato com baterias: prazo e cobertura conforme o fabricante', txKH[iBatK + 1] === '10 anos' && /retenção de capacidade/.test(txKH[iBatK + 2]), txKH.slice(iBatK, iBatK + 3).join(' | '));
  ok('contrato sem baterias: sem linha de baterias na garantia', textoModelo(K.montar(ctK, ctxK, { w: 1400, h: 752 }, ctxK.clientes[0])).indexOf('Baterias') < 0);
  // gráfico da proposta = gráfico do contrato (mesma produção mês a mês, título e descrição)
  const dgP = App.Documento.dadosGrafico(r, ctx);
  igual('gráfico da proposta: mesma produção mês a mês do contrato', dgP.meses.join(','), ctK.producao.meses.join(','));
  ok('gráfico da proposta: título, descrição do sistema e rodapé do contrato', /ESTIMATIVA DE PRODUÇÃO MENSAL.*5,625 kWp/.test(dgP.titulo) && dgP.subtitulo === ctK.producao.subtitulo && /HSP mensal/.test(dgP.rodape), dgP.titulo + ' | ' + dgP.subtitulo);
  perto('gráfico da proposta: total anual = geração anual', dgP.meses.reduce(function (a, b) { return a + b; }, 0), r.geracaoAnual, 6);
  const mK = K.montar(ctK, ctxK, { w: 1400, h: 752 }, ctxK.clientes[0]);
  const txK = textoModelo(mK);
  const clausulas = txK.filter(function (s) { return /^Cláusula \d+ª/.test(s); });
  igual('contrato: 20 cláusulas numeradas', clausulas.length, 20);
  ok('contrato: referência à cláusula de pagamento resolvida', txK.some(function (s) { return /estabelecidas na Cláusula 11ª\.$/.test(s); }));
  ok('contrato: valor por extenso na cláusula de preço', txK.some(function (s) { return s.indexOf('R$ 12.700,00 (Doze mil e setecentos reais)') >= 0; }));
  ok('contrato: prazo por extenso', txK.some(function (s) { return s.indexOf('60 (sessenta) dias') >= 0; }));
  ok('contrato: local da produção sem repetição', txK.some(function (s) { return s.indexOf('plano inclinado para Corumbá – MS, com fator') >= 0; }));
  igual('contrato: seções numeradas', txK.filter(function (s) { return /^\d+\. [A-ZÇÃÕÉÍÓÚÊÂ ,]+$/.test(s); }).map(function (s) { return s.split('.')[0]; }).join(','), '1,2,3,4,5,6,7,8,9,10');
  ok('contrato: local e data por extenso', txK.some(function (s) { return s.indexOf('Data: ' + U.dataExtenso(ctK.data) + '.') >= 0; }));
  const semProd = K.montar(Object.assign(U.clone(ctK), { producao: { incluir: false } }), ctxK, { w: 1400, h: 752 }, ctxK.clientes[0]);
  ok('contrato: sem produção a seção é omitida e a numeração segue', textoModelo(semProd).some(function (s) { return s === '3. OBRIGAÇÕES DAS PARTES'; }));
  const xmlK = App.Docx.serializar(mK);
  ok('contrato: XML do documento válido', !new DOMParser().parseFromString(xmlK.documento, 'application/xml').querySelector('parsererror'));
  ok('contrato: XML do cabeçalho e rodapé válidos', !new DOMParser().parseFromString(xmlK.header, 'application/xml').querySelector('parsererror') &&
    !new DOMParser().parseFromString(xmlK.footer, 'application/xml').querySelector('parsererror'));
  ok('contrato: página A4 com margens do modelo', /<w:pgSz w:w="11906" w:h="16838"\/><w:pgMar w:top="1800" w:right="1134" w:bottom="1600" w:left="1134"/.test(xmlK.documento));

  // ---------------------------------------------------------------- proposta avulsa
  const Av = App.Avulsa;
  const av = Object.assign(Av.novo(ctx), { numero: 'GE-20260929-013', data: '2026-09-29', clienteId: 'cli', desconto: 100 });
  av.itens = [Av.itemDeServico(Object.assign({}, D.servicos[1], { preco: 850 })), Object.assign(Av.itemDeServico(D.servicos[0]), { qtd: 65, precoUnit: 25 })];
  const rAv = Av.calcular(av, ctx);
  perto('avulsa: subtotal', rAv.subtotal, 2475, 1e-9);
  perto('avulsa: total com desconto', rAv.total, 2375, 1e-9);
  igual('avulsa: opções de pagamento', rAv.pagamentos.length, ctx.pagamentos.length);
  const mAv = Av.montar(av, ctx, ctx.clientes[0], { w: 1400, h: 752 });
  ok('avulsa: XML válido', !new DOMParser().parseFromString(App.Docx.serializar(mAv).documento, 'application/xml').querySelector('parsererror'));
  ok('avulsa: linha de total', textoModelo(mAv).indexOf('VALOR TOTAL') >= 0 && textoModelo(mAv).indexOf('R$ 2.375,00') >= 0);
  ok('avulsa: quadro da capa centralizado', /<w:tblW w:w="6084" w:type="dxa"\/><w:jc w:val="center"\/>/.test(App.Docx.serializar(mAv).documento));
  ok('avulsa sem materiais: sem a seção de materiais', textoModelo(mAv).indexOf('MATERIAIS UTILIZADOS') < 0);
  const avM = Object.assign(U.clone(av), { materiais: [
    { id: 'm1', descricao: 'Cabo solar 6 mm²', qtd: 20, unidade: 'm', precoUnit: 8 },
    { id: 'm2', descricao: 'Conector MC4 (par)', qtd: 4, unidade: 'pt', precoUnit: '' }
  ] });
  const rAvM = Av.calcular(avM, ctx);
  perto('avulsa com materiais: serviços', rAvM.servicos, 2475, 1e-9);
  perto('avulsa com materiais: materiais', rAvM.materiais, 160, 1e-9);
  perto('avulsa com materiais: total = serviços + materiais − desconto', rAvM.total, 2475 + 160 - 100, 1e-9);
  const txAvM = textoModelo(Av.montar(avM, ctx, ctx.clientes[0], { w: 1400, h: 752 }));
  ok('avulsa com materiais: seção, subtotais e total no documento', ['MATERIAIS UTILIZADOS', 'Cabo solar 6 mm²', 'Subtotal dos materiais', 'Subtotal dos serviços', 'R$ 160,00', 'R$ 2.535,00']
    .every(function (x) { return txAvM.some(function (l) { return l.indexOf(x) >= 0; }); }));
  ok('avulsa com materiais: item sem preço sai como incluso', txAvM.indexOf('Incluso') >= 0 && txAvM.some(function (l) { return /fornecidos dentro do valor dos serviços/.test(l); }));
  ok('avulsa com materiais: material do cadastro', Av.itemDeMaterial({ id: 'mat-x', tipo: 'material', descricao: 'Disjuntor 20 A', unidade: 'un', preco: 35 }).precoUnit === 35);

  // ---------------------------------------------------------------- projetos realizados (portfólio) — fotos sintéticas de teste
  function fotoTeste(cor, rotulo) {
    const cv = document.createElement('canvas');
    cv.width = 400; cv.height = 300;
    const g = cv.getContext('2d');
    g.fillStyle = cor; g.fillRect(0, 0, 400, 300);
    g.fillStyle = '#FFFFFF'; g.font = 'bold 28px sans-serif'; g.fillText(rotulo, 20, 160);
    return { dataURL: cv.toDataURL('image/jpeg', 0.8), w: 400, h: 300 };
  }
  function projTeste(id, tipo, seg, cidade, conclusao, comFotos) {
    return {
      id: id, titulo: 'Projeto de teste ' + id, segmento: seg, tipoSistema: tipo, cidade: cidade, uf: 'MS', conclusao: conclusao,
      potenciaKwp: 5.4, modulos: '9 × Módulo de teste 600 W', inversor: 'Inversor de teste 5 kW', geracaoMes: 690, economiaMes: 520, reducaoPct: 85,
      descricao: 'Destaque de teste.', foto1: comFotos ? fotoTeste('#1E3A8A', 'FOTO DE TESTE A') : null, foto2: comFotos ? fotoTeste('#166534', 'FOTO DE TESTE B') : null, exibir: true
    };
  }
  const ctxP = U.clone(ctx);
  ctxP.projetos = [
    projTeste('p1', 'ongrid', 'residencial', 'Corumbá', '03/2024', true),
    projTeste('p2', 'hibrido', 'comercial', 'Ladário', '08/2025', true),
    projTeste('p3', 'ongrid', 'comercial', 'Campo Grande', '10/2025', true),
    projTeste('p4', 'ongrid', 'residencial', 'Corumbá', '09/2025', true),
    projTeste('p5', 'ongrid', 'residencial', 'Corumbá', '12/2025', false),
    projTeste('p6', 'ongrid', 'rural', 'Miranda', '01/2023', true)
  ];
  const rP = C.calcular(p, ctxP);
  igual('projetos: 4 prontos — mesmo tipo, segmento e cidade primeiro, depois os mais recentes', rP.projetos.map(function (x) { return x.id; }).join(','), 'p4,p1,p3,p6');
  const alertaProj = function (rr) { return rr.alertas.some(function (x) { return /Projetos realizados/.test(x.msg); }); };
  ok('projetos: sem alerta com 4 projetos prontos', !alertaProj(rP));
  ok('projetos: alerta quando não há projetos cadastrados', alertaProj(r));
  igual('projetos: seção desligada na proposta', C.calcular(Object.assign(U.clone(p), { incluirProjetos: false }), ctxP).projetos.length, 0);
  const ctxP0 = U.clone(ctxP);
  ctxP0.empresa.projetosNaProposta = 0;
  const rP0 = C.calcular(p, ctxP0);
  ok('projetos: 0 na configuração = sem seção e sem alerta', rP0.projetos.length === 0 && !alertaProj(rP0));
  const mP = App.Documento.montar(p, rP, ctxP, ctxP.clientes[0], { w: 1400, h: 752 });
  const txP = textoModelo(mP);
  const titulos = function (tx) { return tx.filter(function (x) { return /^\d+   \S/.test(x); }).map(function (x) { return x.replace(/   /, ' '); }); };
  igual('ordem: apresentação, projetos, como funciona e seu sistema', titulos(txP).slice(0, 4).join(' | '),
    '1 Apresentação da empresa | 2 Projetos realizados | 3 Como a energia solar funciona na sua casa | 4 Seu sistema solar');
  const mSemP = App.Documento.montar(p, r, ctx, ctx.clientes[0], { w: 1400, h: 752 });
  igual('sem projetos: seções na ordem da proposta amigável', titulos(textoModelo(mSemP)).join(' | '),
    '1 Apresentação da empresa | 2 Como a energia solar funciona na sua casa | 3 Seu sistema solar | 4 Seu investimento e retorno | ' +
    '5 Quanto você economiza | 6 O que está incluso | 7 Próximos passos');
  igual('com projetos: Quanto você economiza (6) logo depois de Seu investimento e retorno (5)', titulos(txP).slice(4).join(' | '),
    '5 Seu investimento e retorno | 6 Quanto você economiza | 7 O que está incluso | 8 Próximos passos');
  ok('passo a passo: fora da proposta por padrão', D.textos.passoNaProposta === false && !mSemP.imagens.passos && textoModelo(mSemP).indexOf(D.textos.passoIntro) < 0);
  const ctxPassos = U.clone(ctxP); ctxPassos.textos = Object.assign(U.clone(ctxP.textos || D.textos), { passoNaProposta: true });
  const mPassos = App.Documento.montar(p, rP, ctxPassos, ctxP.clientes[0], { w: 1400, h: 752 });
  ok('passo a passo ligado: linha do tempo em PNG com a frase de abertura, logo após os projetos', /^data:image\/png;base64,/.test(mPassos.imagens.passos || '') &&
    textoModelo(mPassos).indexOf(D.textos.passoIntro) >= 0 && titulos(textoModelo(mPassos)).slice(1, 3).join(' | ') === '2 Projetos realizados | 3 Passo a passo');
  const pa6 = App.Passos.imagem(D.textos.cronograma), pa3 = App.Passos.imagem(D.textos.cronograma.slice(0, 3));
  ok('passo a passo: altura cresce com o número de etapas', pa6.proporcao > pa3.proporcao * 1.6 && pa6.proporcao < 1.4, pa3.proporcao.toFixed(3) + ' / ' + pa6.proporcao.toFixed(3));
  const ctxSemCron = U.clone(ctx); ctxSemCron.textos = U.clone(ctx.textos || D.textos); ctxSemCron.textos.cronograma = []; ctxSemCron.textos.passoNaProposta = true;
  const mSemCron = App.Documento.montar(p, r, ctxSemCron, ctx.clientes[0], { w: 1400, h: 752 });
  ok('passo a passo: sem etapas, sem a seção', !mSemCron.imagens.passos && textoModelo(mSemCron).indexOf('2. PASSO A PASSO') < 0);
  igual('projetos: 2 fotos por projeto no documento (+ capa, como funciona e saldo)', Object.keys(mP.imagens).length, 11);
  ok('projetos: ficha técnica com CO₂ evitado', txP.indexOf('Potência instalada') >= 0 && txP.indexOf('Geração média') >= 0 && txP.some(function (x) { return /^\d+(,\d)? t\/ano$/.test(x); }));
  const xmlP = App.Docx.serializar(mP);
  ok('projetos: fotos referenciadas no Word', /r:embed="rIdImg1"/.test(xmlP.documento) && /r:embed="rIdImg8"/.test(xmlP.documento));
  ok('projetos: XML do Word válido', !new DOMParser().parseFromString(xmlP.documento, 'application/xml').querySelector('parsererror'));
  ok('capa: faixa da marca e quadro azul com o cliente, o número e a validade', mP.imagens.capa && /PREPARADA PARA/.test(xmlP.documento) && /Válida até/.test(xmlP.documento));

  // ---------------------------------------------------------------- pedidos de compra e materiais CA
  (function () {
    const Cp = App.Compra, M = App.Materiais, S = App.Store;
    // linhas como o PDF.js entrega (células com x); layout do orçamento de um distribuidor de material elétrico, com dados fictícios
    const cel = function (x, t, w) { return { t: t, x: x, x2: x + (w || t.length * 4.6) }; };
    const lin = function () { return { celulas: Array.prototype.slice.call(arguments) }; };
    const orc = [
      lin(cel(31, 'ADM 1.0 R1'), cel(218, 'Emitido em 29/09/2026'), cel(529, 'Página: 1')),
      lin(cel(105, '01 - DISTRIBUIDORA ELETRICA EXEMPLO - MATRIZ')),
      lin(cel(105, 'CNPJ: 11.222.333/0001-81'), cel(229, 'Inscrição Estadual:'), cel(313, '123456'), cel(392, 'Fone: (67) 3000-1000')),
      lin(cel(105, 'Bairro: CENTRO'), cel(295, 'Cidade: CAMPO GRANDE-MS')),
      lin(cel(30, 'Cliente: 1.234 - CLIENTE FICTICIO'), cel(383, 'A/C:')),
      lin(cel(30, 'CPF: 000.000.000-00'), cel(382, 'Fone: (67) 99999-0000')),
      lin(cel(30, 'Orçamento: 9.876'), cel(167, 'Data emissão: 29/09/2026'), cel(314, 'Data de validade:'), cel(391, '30/09/2026')),
      lin(cel(30, 'Vendedor: FULANA DE TAL'), cel(299, 'Fone / ramal:')),
      lin(cel(30, 'E-mail do vendedor: vendas@exemplo.com.br'), cel(294, 'Prazo entrega: 1 dias úteis')),
      lin(cel(30, 'Condição de pagamento:'), cel(137, 'A VISTA (DINHEIRO, CARTAO)')),
      lin(cel(41, 'Prod DescriçãoProd Descrição', 120), cel(293, 'MarcaMarca'), cel(410, 'UndUnd'), cel(458, 'Qtd.Qtd.'), cel(482, 'PrecoPreco'), cel(518, 'TotalTotal')),
      lin(cel(32, '1 40.048WETZEL BRANCO CONDULET PVC 1"'), cel(293, 'WETZEL'), cel(410, 'PC'), cel(458, '6,000'), cel(494, '7,81'), cel(523, '46,84')),
      lin(cel(32, '8'), cel(44, '4.306BARRAMENTO DE TERRA VERDE'), cel(293, 'LUKMA'), cel(410, 'PC'), cel(458, '2,000'), cel(491, '15,64'), cel(523, '31,27')),
      lin(cel(40, '40.052WETZEL BRANCO ADAPTADOR CONDULET 1"'), cel(293, 'WETZEL'), cel(410, 'PC'), cel(455, '16,000'), cel(494, '1,58'), cel(523, '25,21')),
      lin(cel(44, '5.710CABO FLEX 4MM PRETO ( POR METRO )'), cel(293, 'CORFIO'), cel(410, 'MT'), cel(455, '10,000'), cel(494, '4,54'), cel(523, '45,44')),
      lin(cel(264, 'T O T A I S')),
      lin(cel(65, 'Total produtos', 55), cel(256, 'Serviços adicionais', 80), cel(374, 'Valor desconto', 58), cel(494, 'Total pedido', 50)),
      lin(cel(94, '160,00', 30), cel(320, '0,00', 18), cel(416, '11,24', 22), cel(514, '148,76', 30)),
      lin(cel(92, 'Valor TC'), cel(170, 'Out. desp. man', 60), cel(491, 'TOTAL GERAL', 52)),
      lin(cel(110, '0,00'), cel(214, '0,00', 18), cel(512, '148,76', 30))
    ];
    const lido = Cp.lerLinhas(orc);
    igual('compras: fornecedor é o emitente (antes dos dados do cliente)', lido.fornecedor.nome, 'DISTRIBUIDORA ELETRICA EXEMPLO - MATRIZ');
    ok('compras: CNPJ, telefone e cidade do fornecedor', lido.fornecedor.cnpj === '11.222.333/0001-81' && lido.fornecedor.telefone === '(67) 3000-1000' && lido.fornecedor.cidade === 'CAMPO GRANDE-MS', JSON.stringify(lido.fornecedor));
    ok('compras: nº do orçamento, data, vendedor, condição e prazo', lido.docFornecedor === '9.876' && lido.data === '2026-09-29' && lido.vendedor === 'FULANA DE TAL' &&
      lido.condicao === 'A VISTA (DINHEIRO, CARTAO)' && lido.prazoEntrega === '1 dias úteis', JSON.stringify([lido.docFornecedor, lido.data, lido.vendedor, lido.condicao, lido.prazoEntrega]));
    igual('compras: 4 itens lidos', lido.itens.length, 4);
    const i0 = lido.itens[0], i1 = lido.itens[1], i2 = lido.itens[2], i3 = lido.itens[3];
    ok('compras: código colado à descrição e nº do item separados', i0 && i0.codigo === '40.048' && i0.descricao === 'WETZEL BRANCO CONDULET PVC 1"' && i0.marca === 'WETZEL' && i0.unidade === 'pç' &&
      i0.qtd === 6 && i0.preco === 7.81 && i0.total === 46.84, JSON.stringify(i0));
    ok('compras: nº do item em célula própria', i1 && i1.codigo === '4.306' && i1.descricao === 'BARRAMENTO DE TERRA VERDE' && i1.marca === 'LUKMA', JSON.stringify(i1));
    ok('compras: preço impresso arredondado (16 × 1,58 ≠ 25,21) ainda é item', i2 && i2.qtd === 16 && i2.total === 25.21, JSON.stringify(i2));
    ok('compras: unidade MT vira metro', i3 && i3.unidade === 'm' && i3.descricao === 'CABO FLEX 4MM PRETO ( POR METRO )', JSON.stringify(i3));
    ok('compras: totais impressos (linha de baixo, alinhados pela coluna)', lido.totalProdutos === 160 && lido.desconto === 11.24 && lido.totalGeral === 148.76 && lido.servicos === 0 && lido.outras === 0,
      JSON.stringify([lido.totalProdutos, lido.desconto, lido.totalGeral]));
    const k = Cp.conciliar(lido);
    ok('compras: desconto já embutido nos preços não é descontado de novo', k.desconto === '' && k.totalDocumento === 148.76 && /já está nos preços/.test(k.avisos[0]), JSON.stringify(k));

    // nota fiscal (DANFE): NCM/CST/CFOP antes da quantidade e impostos depois do total
    const danfe = [
      lin(cel(30, 'MATERIAIS ELETRICOS MODELO LTDA')),
      lin(cel(30, 'CNPJ 22.333.444/0001-55')),
      lin(cel(30, 'DESTINATÁRIO / REMETENTE')),
      lin(cel(30, 'CÓDIGO PRODUTO', 50), cel(90, 'DESCRIÇÃO DO PRODUTO / SERVIÇO', 140), cel(240, 'NCM/SH'), cel(280, 'CST'), cel(300, 'CFOP'), cel(330, 'UN'), cel(350, 'QUANT'), cel(390, 'VALOR UNIT', 40), cel(440, 'VALOR TOTAL', 44), cel(490, 'BC ICMS'), cel(530, 'VALOR ICMS', 40)),
      lin(cel(30, 'A1020'), cel(90, 'DISJUNTOR DIN BIPOLAR 32A CURVA C'), cel(240, '85362000'), cel(280, '000'), cel(300, '5102'), cel(330, 'UN'), cel(350, '2,0000'), cel(390, '30,0000'), cel(440, '60,00'), cel(490, '0,00'), cel(530, '0,00')),
      lin(cel(30, 'B77'), cel(90, 'CABO FLEXIVEL 6MM PRETO'), cel(240, '85444900'), cel(280, '000'), cel(300, '5102'), cel(330, 'M'), cel(350, '50,0000'), cel(390, '7,2000'), cel(440, '360,00'), cel(490, '0,00'), cel(530, '0,00')),
      lin(cel(30, 'VALOR TOTAL DOS PRODUTOS', 100), cel(160, 'VALOR DO FRETE', 60), cel(260, 'DESCONTO', 40), cel(330, 'VALOR TOTAL DA NOTA', 80)),
      lin(cel(60, '420,00', 30), cel(170, '25,00', 25), cel(265, '0,00', 18), cel(350, '445,00', 30))
    ];
    const ld = Cp.lerLinhas(danfe);
    ok('compras: nota fiscal — itens sem NCM/CFOP na descrição e com o código', ld.itens.length === 2 && ld.itens[0].codigo === 'A1020' && ld.itens[0].descricao === 'DISJUNTOR DIN BIPOLAR 32A CURVA C' &&
      ld.itens[0].qtd === 2 && ld.itens[0].total === 60 && ld.itens[1].unidade === 'm' && ld.itens[1].total === 360, JSON.stringify(ld.itens.map(function (i) { return [i.codigo, i.descricao, i.qtd, i.unidade, i.total]; })));
    ok('compras: nota fiscal — fornecedor, frete e total da nota', ld.fornecedor.nome === 'MATERIAIS ELETRICOS MODELO LTDA' && ld.frete === 25 && ld.totalProdutos === 420 && ld.totalGeral === 445,
      JSON.stringify([ld.fornecedor.nome, ld.frete, ld.totalProdutos, ld.totalGeral]));
    const kd = Cp.conciliar(ld);
    ok('compras: frete fora dos preços entra no pedido', kd.frete === 25 && kd.desconto === '' && !kd.avisos.length, JSON.stringify(kd));

    // quantidade no início da linha, sem cabeçalho
    const qIni = Cp.lerLinhas([lin(cel(30, '3 UN TERMINAL TUBULAR 6MM'), cel(300, '2,50'), cel(360, '7,50')), lin(cel(30, '10 M ELETRODUTO CORRUGADO 3/4'), cel(300, '1,90'), cel(360, '19,00'))]);
    ok('compras: quantidade e unidade no início da linha', qIni.itens.length === 2 && qIni.itens[0].qtd === 3 && qIni.itens[0].descricao === 'TERMINAL TUBULAR 6MM' && qIni.itens[1].unidade === 'm' && qIni.itens[1].total === 19,
      JSON.stringify(qIni.itens.map(function (i) { return [i.qtd, i.unidade, i.descricao, i.total]; })));
    ok('compras: números no padrão brasileiro e unidades', Cp.numero('1.098,04') === 1098.04 && Cp.numero('6,000') === 6 && Cp.numero('1.000') === 1000 && Cp.numero('25.41', true) === 25.41 &&
      isNaN(Cp.numero('40A')) && Cp.unidade('PÇ') === 'pç' && Cp.unidade('Mts') === 'm' && Cp.unidade('CX.') === 'cx' && Cp.unidade('WETZEL') === '');

    // totais e custo de aquisição (rateio do desconto e do frete pelo valor de cada item)
    const pc = Object.assign(Cp.nova(), { id: 'pc-1', numero: 'PC-20261030-001', data: '2026-10-30', fornecedor: { nome: 'Distribuidora Exemplo', cnpj: '', telefone: '', cidade: '' },
      itens: [Cp.novoItem({ codigo: '10', descricao: 'Disjuntor bipolar 40A', marca: 'Soprano', unidade: 'pç', qtd: 2, preco: 30, total: 60 }),
        Cp.novoItem({ codigo: '20', descricao: 'Cabo flexível 4mm preto', marca: 'Corfio', unidade: 'm', qtd: 100, preco: 4, total: '' })],
      desconto: 23, frete: 10 });
    const tp = Cp.totais(pc);
    ok('compras: totais do pedido (itens − desconto + frete)', tp.itens === 460 && tp.total === 447 && Math.abs(tp.fator - 447 / 460) < 1e-9, JSON.stringify(tp));
    // rateio em centavos: desconto 23 → 3,00 + 20,00; frete 10 → 1,30 + 8,70 (a sobra do arredondamento vai para a maior fração)
    ok('compras: custo unitário com rateio exato em centavos (e sem, quando pedido)', Cp.custoUnitario(pc, pc.itens[0]) === 29.15 && Cp.custoUnitario(pc, pc.itens[1]) === 3.887 &&
      Cp.custoUnitario(pc, pc.itens[0], false) === 30, Cp.custoUnitario(pc, pc.itens[0]) + ' ' + Cp.custoUnitario(pc, pc.itens[1]));
    // desconto sem a linha "Desconto" (só total dos produtos e total do pedido): a diferença é o desconto, rateado em todos os itens
    const itDesc = [[5, 4.65, 23.25], [5, 8.57, 42.85], [4, 1.75, 7], [2, 23.04, 46.08], [3, 10.10, 30.30], [1, 73.02, 73.02], [1, 16.76, 16.76], [1, 29.90, 29.90],
      [2, 59.53, 119.06], [10, 2.19, 21.90], [1, 9.36, 9.36], [45, 5.79, 260.55], [20, 7.50, 150]].map(function (x, i) { return Cp.novoItem({ descricao: 'Item ' + (i + 1), qtd: x[0], preco: x[1], total: x[2] }); });
    const kImp = Cp.conciliar({ itens: itDesc, totalProdutos: 830.03, totalGeral: 788.53, outras: 0, servicos: 0 });
    const pcImp = Object.assign(Cp.nova(), { itens: itDesc, desconto: kImp.desconto, totalDocumento: kImp.totalDocumento });
    const somaRat = itDesc.reduce(function (s2, it) { return s2 + Cp.rateio(pcImp, it).desconto; }, 0), somaCusto = itDesc.reduce(function (s2, it) { return s2 + Cp.rateio(pcImp, it).custoTotal; }, 0);
    ok('compras: desconto implícito (total dos produtos − total do pedido) reconhecido e rateado em todos os itens, somando o desconto e o total exatos',
      kImp.desconto === 41.5 && kImp.avisos.length === 1 && /Desconto de R\$ 41,50 identificado/.test(kImp.avisos[0]) && Math.abs(somaRat - 41.5) < 1e-9 && Math.abs(somaCusto - 788.53) < 1e-6 &&
      itDesc.every(function (it) { return Cp.rateio(pcImp, it).desconto > 0; }) && Cp.totais(pcImp).total === 788.53, { k: kImp, somaRat: somaRat, somaCusto: somaCusto });
    const kAcr = Cp.conciliar({ itens: itDesc, totalProdutos: 830.03, totalGeral: 850.03 });
    ok('compras: total do pedido maior que o dos produtos sem frete impresso = acréscimo em outras despesas', kAcr.outras === 20 && !kAcr.desconto && /Acréscimo de R\$ 20,00/.test(kAcr.avisos[0]), kAcr);

    // conferência do recebimento: falta, troca, a mais, item não pedido; a 2ª entrega resolve; texto ao fornecedor
    const pr2 = Object.assign(Cp.nova(), { numero: 'PC-1', docFornecedor: '40.212', fornecedor: { nome: 'Distribuidora Exemplo', telefone: '' }, itens: [
      Cp.novoItem({ codigo: 'A1', descricao: 'Condulete 1"', unidade: 'pç', qtd: 5, preco: 8, total: 40 }), Cp.novoItem({ codigo: 'B2', descricao: 'Disjuntor 2x40A', unidade: 'pç', qtd: 1, preco: 30, total: 30 }),
      Cp.novoItem({ codigo: 'C3', descricao: 'Cabo 6mm preto', unidade: 'm', qtd: 20, preco: 7.5, total: 150 })] });
    const [iA, iB, iC] = pr2.itens;
    const k0 = Cp.conferencia(pr2);
    const e1 = Cp.novaEntrega(); e1.data = '2026-11-12'; e1.nf = '1234';
    e1.qtd[iA.id] = 3; e1.qtd[iC.id] = 25; e1.trocas[iB.id] = { descricao: 'Disjuntor 2x32A', qtd: 1, status: '' }; e1.extras = [{ descricao: 'Fita isolante', qtd: 2, unidade: 'pç', status: '' }];
    pr2.entregas = [e1];
    const k1 = Cp.conferencia(pr2), sit = function (it) { return k1.linhas.find(function (l) { return l.item === it; }); };
    const txt = Cp.textoDivergencias(pr2, { nomeCurto: 'Empresa Exemplo' });
    ok('recebimento: sem entrega, aguardando; 1ª entrega com falta (3 de 5), troca (2x32A no lugar de 2x40A), 5 m a mais e item não pedido → pendência',
      k0.entregas === 0 && !k0.pendente && sit(iA).situacao === 'parcial' && sit(iA).falta === 2 && sit(iA).valorFalta === 16 && sit(iB).situacao === 'troca' && sit(iB).recebido === 0 &&
      sit(iC).situacao === 'amais' && sit(iC).aMais === 5 && k1.extrasPendentes === 1 && k1.pendente && Cp.situacaoRecebimento(pr2) === 'pendencia' &&
      /FALTOU: 2 pç de Condulete 1" \(cód\. A1\)/.test(txt) && /TROCADO: pedimos 1 pç de Disjuntor 2x40A \(cód\. B2\) e veio 1 pç de Disjuntor 2x32A/.test(txt) &&
      /VEIO A MAIS: 5 m de Cabo 6mm preto/.test(txt) && /NÃO PEDIDO: 2 pç de Fita isolante/.test(txt) && /pedido PC-1 \(seu orçamento\/pedido 40\.212\)/.test(txt), { k1: k1.linhas.map(function (l) { return [l.situacao, l.recebido, l.falta]; }), txt: txt });
    const e2 = Cp.novaEntrega(); e2.qtd[iA.id] = 2; e2.qtd[iB.id] = 1; pr2.entregas.push(e2);
    e1.trocas[iB.id].status = 'devolvida'; e1.extras[0].status = 'devolvido';
    const k2 = Cp.conferencia(pr2);
    ok('recebimento: a 2ª entrega traz o que faltou e o item certo; troca e não pedido devolvidos → recebido', k2.completo && !k2.pendente && Cp.situacaoRecebimento(pr2) === 'recebido' &&
      Cp.textoDivergencias(pr2).indexOf('FALTOU') < 0 && /VEIO A MAIS/.test(Cp.textoDivergencias(pr2)), k2);
    e1.trocas[iB.id].status = 'aceita'; pr2.entregas.pop();
    const k3 = Cp.conferencia(pr2);
    ok('recebimento: troca aceita conta como recebido do item pedido', k3.linhas[1].situacao === 'ok' && k3.linhas[1].recebido === 1 && k3.linhas[0].situacao === 'parcial', k3.linhas.map(function (l) { return l.situacao; }));
    ok('compras: semelhança das descrições (condulet × condulete)', Cp.semelhanca('WETZEL BRANCO CONDULET PVC 1"', 'Condulete PVC 1" Wetzel branco') >= 0.75 && Cp.semelhanca('Disjuntor 40A', 'Cabo solar 4mm') < 0.3);

    // lançamento no cadastro de materiais: novo, existente (pela descrição) e o mesmo material em duas linhas
    const eqs = [{ id: 'mat-x', tipo: 'material', descricao: 'Disjuntor bipolar 40A', unidade: 'pç', preco: 28, ativo: true, compras: [{ compraId: 'antiga', custo: 27, data: '2026-01-10' }] }];
    const sug0 = Cp.sugerir(pc.itens[0], pc, eqs), sug1 = Cp.sugerir(pc.itens[1], pc, eqs);
    ok('compras: sugere o material de mesma descrição e nenhum para o item novo', sug0 && sug0.eq.id === 'mat-x' && !sug1);
    const res = Cp.paraCadastro(pc, [{ item: pc.itens[0], destino: 'mat-x' }, { item: pc.itens[1], destino: 'novo' }], eqs, { atualizarPreco: true, infraCA: true });
    const exi = res.registros.find(function (r) { return r.id === 'mat-x'; }), nov = res.registros.find(function (r) { return r.id !== 'mat-x'; });
    ok('compras: material existente recebe custo, fornecedor, código e histórico (o mais recente primeiro)', res.atualizados === 1 && exi.custo === Cp.custoUnitario(pc, pc.itens[0]) && exi.preco === U.round(exi.custo, 2) &&
      exi.fornecedor === 'Distribuidora Exemplo' && exi.codigoFornecedor === '10' && exi.fabricante === 'Soprano' && exi.compras.length === 2 && exi.compras[0].compraId === 'pc-1' && eqs[0].preco === 28, JSON.stringify(exi));
    ok('compras: material novo do pedido (uso nas duas listas, sem entrar sozinho na proposta solar, marcado como CA)', res.novos === 1 && nov.tipo === 'material' && nov.uso === 'ambas' && nov.autoIncluir === false &&
      nov.infraCA === true && nov.unidade === 'm' && nov.custo === 3.887 && nov.custoEm === '2026-10-30' && nov.fabricante === 'Corfio', JSON.stringify(nov));
    ok('compras: itens vinculados ao cadastro', pc.itens[0].equipamentoId === 'mat-x' && pc.itens[1].equipamentoId === nov.id);
    const dup = Cp.paraCadastro(pc, [{ item: pc.itens[0], destino: 'mat-x' }, { item: Cp.novoItem({ descricao: 'Disjuntor 40A (outra linha)', qtd: 1, total: 31 }), destino: 'mat-x' }], eqs, {});
    ok('compras: duas linhas do mesmo material geram um só registro', dup.registros.length === 1 && dup.atualizados === 1);
    const pc2 = Cp.nova();
    pc2.fornecedor.nome = 'Já informado';
    const av = Cp.aplicarLeitura(pc2, lido);
    ok('compras: aplicar a leitura preenche o pedido sem trocar o que já foi digitado', pc2.itens.length === 4 && pc2.fornecedor.nome === 'Já informado' && pc2.fornecedor.cnpj === '11.222.333/0001-81' &&
      pc2.docFornecedor === '9.876' && pc2.data === '2026-09-29' && pc2.desconto === '' && pc2.totalDocumento === 148.76 && av.length === 1);
    if (App.IA && App.IA._leituraPedido) {
      const li = App.IA._leituraPedido({ fornecedor: { nome: 'Forn IA', cnpj: '', telefone: '', cidade: '' }, numero: '55', data: '2026-10-01', vendedor: '', condicaoPagamento: '', prazoEntrega: '',
        itens: [{ codigo: '', descricao: 'Quadro de distribuição 8 DIN', marca: 'Legrand', unidade: 'PC', quantidade: '2', precoUnitario: '66.17', total: '132.34' }, { codigo: '', descricao: '', marca: '', unidade: '', quantidade: '', precoUnitario: '', total: '' }],
        totalProdutos: '132.34', desconto: '', frete: '10', outrasDespesas: '', totalPedido: '142.34', avisos: '' });
      ok('compras: leitura pela IA no formato da leitura local', li.itens.length === 1 && li.itens[0].unidade === 'pç' && li.itens[0].qtd === 2 && li.itens[0].preco === 66.17 && li.frete === 10 && li.totalGeral === 142.34 &&
        li.desconto === '' && Cp.conciliar(li).frete === 10, JSON.stringify(li));
    }

    // materiais CA: proposta, instalação e cópia do consumo real
    const ctxM = ctxReferencia();
    const matCA = { id: 'mat-dps', tipo: 'material', descricao: 'DPS 275V 45kA', unidade: 'pç', preco: 50, custo: 54.07, infraCA: true, ativo: true };
    const matCabo = { id: 'mat-cabo-ca', tipo: 'material', descricao: 'Cabo flexível 6mm', unidade: 'm', preco: 7, ativo: true };
    ctxM.equipamentos = ctxM.equipamentos.concat([matCA, matCabo]);
    ok('materiais CA: custo da última compra, senão o preço', M.custoDe(matCA) === 54.07 && M.custoDe(matCabo) === 7);
    const ops = M.opcoes(ctxM.equipamentos);
    ok('materiais CA: materiais da infraestrutura CA primeiro na lista', ops[0].id === 'mat-dps' && ops.every(function (e) { return e.tipo === 'material'; }));
    const pN = C.novaProposta(ctxM);
    ok('materiais CA: proposta nova começa pela lista (vazia)', pN.infraModo === 'lista' && Array.isArray(pN.materiaisCA) && !pN.materiaisCA.length && C.infraValor(pN) === 0);
    pN.materiaisCA.push(M.linhaDe(matCA, 2), M.linhaDe(matCabo, 15));
    perto('materiais CA: valor da infraestrutura = soma da lista (2 × 54,07 + 15 × 7)', C.infraValor(pN), 213.14);
    ok('materiais CA: proposta gravada antes da lista continua com o valor informado', C.infraValor({ infraValor: 350, materiaisCA: [M.linhaDe(matCA, 9)] }) === 350 &&
      C.infraValor({ infraModo: 'manual', infraValor: '120,50' }) === 120.5);
    const pL = Object.assign(U.clone(p), { infraModo: 'lista', infraValor: 999, materiaisCA: U.clone(pN.materiaisCA) });
    const pV = Object.assign(U.clone(p), { infraModo: 'manual', infraValor: 213.14 });
    const rL = C.calcular(pL, ctxM), rV = C.calcular(pV, ctxM);
    ok('materiais CA: cálculo da proposta usa a lista (mesmo preço que o valor informado igual)', rL.infra === 213.14 && Math.abs(rL.total - rV.total) < 0.01, rL.infra + ' ' + rL.total + ' ' + rV.total);
    matCA.custo = 60;
    ok('materiais CA: atualizar custos pelo cadastro', M.atualizarCustos(pN.materiaisCA, ctxM.equipamentos) === 1 && pN.materiaisCA[0].custo === 60 && C.infraValor(pN) === 225);
    pN.id = 'prop-ca';
    const inst = App.Instalacao.deProposta(pN, ctxM);
    ok('materiais CA: instalação traz o previsto da proposta (usado em branco)', inst.materiais.length === 2 && inst.materiais[0].qtdPrevista === 2 && inst.materiais[0].qtd === '' && inst.materiais[0].origem === 'proposta');
    ok('materiais CA: proposta com valor informado não gera previsto', App.Instalacao.deProposta(pV, ctxM).materiais.length === 0);
    const compra = Object.assign(Cp.nova(), { id: 'pc-obra', numero: 'PC-20261030-002', fornecedor: { nome: 'Forn' }, desconto: 10,
      itens: [Cp.novoItem({ descricao: 'DPS 275V 45kA', qtd: 4, preco: 54.07, total: 216.28, equipamentoId: 'mat-dps' }), Cp.novoItem({ descricao: 'Barramento de terra', qtd: 2, preco: 15, total: 30 })] });
    const nL = M.lancarCompra(inst, compra);
    const dps = inst.materiais.find(function (m) { return m.equipamentoId === 'mat-dps'; });
    const barr = inst.materiais.find(function (m) { return m.descricao === 'Barramento de terra'; });
    ok('materiais CA: pedido lançado na obra soma ao usado com o custo de aquisição', nL === 2 && dps.qtd === 4 && dps.qtdPrevista === 2 && dps.custo === Cp.custoUnitario(compra, compra.itens[0]) &&
      barr && barr.origem === 'compra' && barr.qtd === 2 && inst.materiais.length === 3 && inst.comprasLancadas.join() === 'pc-obra', JSON.stringify(inst.materiais));
    M.lancarCompra(inst, compra);
    ok('materiais CA: lançar de novo soma as quantidades sem repetir o pedido', dps.qtd === 8 && inst.comprasLancadas.length === 1);
    const rs = M.resumo(inst, pN);
    ok('materiais CA: resumo previsto × usado', rs.previsto === M.total(inst.materiais, 'qtdPrevista') && rs.usado === M.total(inst.materiais) && rs.diferenca === U.round(rs.usado - rs.previsto, 2) && rs.lancados === 2, JSON.stringify(rs));
    const nPux = M.puxarProposta(inst, pN);
    ok('materiais CA: puxar o previsto de novo não duplica linhas', nPux === 2 && inst.materiais.length === 3);
    inst.id = 'inst-ca'; inst.titulo = 'Obra CA';
    const fts = M.fontes([pN, { id: 'outra', infraModo: 'manual', materiaisCA: [M.linhaDe(matCA, 1)] }], [inst], 'prop-ca');
    ok('materiais CA: fontes para copiar (consumo real da obra; a própria proposta e as de valor informado ficam de fora)', fts.length === 1 && fts[0].tipo === 'obra' && fts[0].linhas.length === 2);
    const destino = [M.linhaDe(matCA, 1)];
    M.copiar(destino, fts[0], ctxM.equipamentos, false);
    ok('materiais CA: copiar soma ao material igual e usa o custo atual do cadastro', destino.length === 2 && destino[0].qtd === 9 && destino[0].custo === 60 && destino[1].descricao === 'Barramento de terra');
    M.copiar(destino, fts[0], ctxM.equipamentos, true);
    ok('materiais CA: copiar substituindo a lista', destino.length === 2 && destino[0].qtd === 8);

    // lista da proposta pelos pedidos de compra da obra (ligados à proposta ou à instalação dela)
    const eqMod = { id: 'mod-x', tipo: 'modulo', descricao: 'Módulo 610 W', ativo: true };
    const eqMc4 = { id: 'mat-mc4x', tipo: 'material', descricao: 'Conector MC4', unidade: 'par', autoIncluir: true, ativo: true };
    const eqsPd = ctxM.equipamentos.concat([eqMod, eqMc4]);
    const pPd = { id: 'prop-pd', infraModo: 'lista', materiaisCA: [] };
    const instPd = { id: 'inst-pd', propostaId: 'prop-pd' };
    const pd1 = Object.assign(Cp.nova(), { id: 'pd-1', numero: 'PC-20261105-001', data: '2026-11-05', situacao: 'recebido', instalacaoId: 'inst-pd', desconto: 4.15,
      itens: [Cp.novoItem({ descricao: 'DPS CLAMPER 275V', qtd: 2, preco: 50, total: 100, equipamentoId: 'mat-dps' }), Cp.novoItem({ descricao: 'Eletroduto 3/4 barra', unidade: 'BR', qtd: 3, preco: 12, total: 36 }),
        Cp.novoItem({ descricao: 'Módulo 610W', qtd: 1, preco: 600, total: 600, equipamentoId: 'mod-x' }), Cp.novoItem({ descricao: 'MC4', qtd: 2, preco: 10, total: 20, equipamentoId: 'mat-mc4x' }),
        Cp.novoItem({ descricao: '', qtd: 1, total: 5 })] });
    const pd2 = Object.assign(Cp.nova(), { id: 'pd-2', numero: 'PC-20261102-004', data: '2026-11-02', situacao: 'pedido', propostaId: 'prop-pd',
      itens: [Cp.novoItem({ descricao: 'DPS 275V', qtd: 1, preco: 70, total: 70, equipamentoId: 'mat-dps' })] });
    const pdComp = [pd1, pd2,
      Object.assign(Cp.nova(), { id: 'pd-c', situacao: 'cancelado', propostaId: 'prop-pd', itens: [Cp.novoItem({ descricao: 'X', qtd: 1, total: 1 })] }),
      Object.assign(Cp.nova(), { id: 'pd-k', situacao: 'recebido', propostaId: 'prop-pd', kitId: 'kit-1', kitFechado: true, itens: [Cp.novoItem({ descricao: 'Kit', qtd: 1, total: 9000 })] }),
      Object.assign(Cp.nova(), { id: 'pd-o', situacao: 'recebido', instalacaoId: 'outra-obra', itens: [Cp.novoItem({ descricao: 'Y', qtd: 1, total: 1 })] }),
      Object.assign(Cp.nova(), { id: 'pd-v', situacao: 'pedido', propostaId: 'prop-pd', itens: [] })];
    const pdsP = M.pedidosDaProposta(pPd, pdComp, [instPd]);
    ok('materiais CA × compras: pedidos da proposta e da obra dela (sem cancelado, kit, outra obra e pedido vazio), por data', pdsP.map(function (c) { return c.id; }).join() === 'pd-2,pd-1',
      pdsP.map(function (c) { return c.id; }).join());
    ok('materiais CA × compras: proposta não gravada não tem pedidos', M.pedidosDaProposta({ infraModo: 'lista' }, pdComp, [instPd]).length === 0);
    const itsPd = M.itensDosPedidos(pdsP, eqsPd);
    const itDps1 = itsPd.find(function (x) { return x.id === 'pd-1:' + pd1.itens[0].id; }), itEl = itsPd.find(function (x) { return x.descricaoPedido === 'Eletroduto 3/4 barra'; });
    const itMod = itsPd.find(function (x) { return x.equipamentoId === 'mod-x'; }), itMc4 = itsPd.find(function (x) { return x.equipamentoId === 'mat-mc4x'; });
    ok('materiais CA × compras: itens com o custo final (desconto rateado) e a descrição do cadastro', itsPd.length === 5 && itDps1.descricao === 'DPS 275V 45kA' && itDps1.descricaoPedido === 'DPS CLAMPER 275V' &&
      itDps1.custo === Cp.custoUnitario(pd1, pd1.itens[0], true) && itDps1.custo < 50 && itEl.unidade === 'br' && itDps1.unidade === 'pç' && itEl.equipamentoId === '' && itEl.marcado, JSON.stringify(itsPd));
    ok('materiais CA × compras: módulo e material do kit solar vêm desmarcados (já entram nos itens da proposta)', !itMod.marcado && /Módulos FV/.test(itMod.fora) && !itMc4.marcado && /kit solar/.test(itMc4.fora) &&
      M.foraDoCA(matCA) === '' && M.foraDoCA(null) === '' && M.foraDoCA(Object.assign({}, eqMc4, { infraCA: true })) === '');
    const lPd = [];
    const r1 = M.aplicarPedidos(lPd, itsPd, true);
    const lDps = lPd.find(function (m) { return m.equipamentoId === 'mat-dps'; });
    const custoMedio = U.round((2 * itDps1.custo + 70) / 3, 4);
    ok('materiais CA × compras: preencher a lista (mesmo material em dois pedidos: quantidade somada e custo médio)', r1.novos === 2 && r1.atualizados === 0 && lPd.length === 2 && lDps.qtd === 3 && lDps.custo === custoMedio &&
      lDps.origem === 'compra' && lPd[1].descricao === 'Eletroduto 3/4 barra' && lPd[1].qtd === 3, JSON.stringify(lPd));
    const lAt = [M.linhaDe(matCA, 10), M.linha({ descricao: 'eletroduto 3/4  BARRA', unidade: 'un', qtd: 1, custo: 1 }), M.linhaDe(matCabo, 25)];
    const r2 = M.aplicarPedidos(lAt, itsPd, false);
    ok('materiais CA × compras: atualizar e acrescentar (o mesmo material recebe a quantidade e o custo do pedido; o resto fica)', r2.atualizados === 2 && r2.novos === 0 && lAt.length === 3 &&
      lAt[0].qtd === 3 && lAt[0].custo === custoMedio && lAt[0].unidade === 'pç' && lAt[1].qtd === 3 && lAt[1].custo === itEl.custo && lAt[1].unidade === 'un' && lAt[2].qtd === 25 && lAt[2].custo === 7, JSON.stringify(lAt));
    itMod.marcado = true;
    const lSub = [M.linhaDe(matCabo, 25)];
    M.aplicarPedidos(lSub, itsPd, true);
    ok('materiais CA × compras: substituir deixa a lista igual aos itens marcados', lSub.length === 3 && !lSub.some(function (m) { return m.equipamentoId === 'mat-cabo-ca'; }) && lSub.some(function (m) { return m.equipamentoId === 'mod-x'; }) &&
      C.totalMateriaisCA(lSub) === U.round(lSub.reduce(function (s, m) { return s + m.qtd * m.custo; }, 0), 2));

    // rateio do frete, das outras despesas e do desconto por item (custo final)
    const pr = Object.assign(Cp.nova(), { desconto: 20, frete: 30, outras: 10, itens: [Cp.novoItem({ descricao: 'A', qtd: 4, preco: 75, total: 300 }), Cp.novoItem({ descricao: 'B', qtd: 10, preco: 10, total: 100 })] });
    const ra = Cp.rateio(pr, pr.itens[0]), rb = Cp.rateio(pr, pr.itens[1]);
    ok('compras: frete e outras despesas atribuídos aos itens pelo valor (75% e 25%)', ra.frete === 22.5 && ra.outras === 7.5 && ra.desconto === 15 && rb.frete === 7.5 && rb.outras === 2.5 && rb.desconto === 5 &&
      ra.custoTotal === 315 && rb.custoTotal === 105 && ra.custoUnit === 78.75 && rb.custoUnit === 10.5 && ra.custoUnit === Cp.custoUnitario(pr, pr.itens[0]) && U.round(ra.custoTotal + rb.custoTotal, 2) === Cp.totais(pr).total,
      JSON.stringify([ra, rb]));

    // proposta em aberto acompanha os custos lançados pelos pedidos de compra depois da última gravação
    const eqC = [{ id: 'm-dps', tipo: 'material', descricao: 'DPS', preco: 60, custo: 58.3, atualizadoEm: '2026-10-30T12:00:00.000Z', custoAtualizadoEm: '2026-10-30T12:00:00.000Z' },
      { id: 'm-cabo', tipo: 'material', descricao: 'Cabo', preco: 5, atualizadoEm: '2026-10-01T10:00:00.000Z' },
      { id: 'm-mc4', tipo: 'material', descricao: 'MC4', preco: 14, custoAtualizadoEm: '2026-10-30T12:00:00.000Z' }];
    const pAb = { status: 'enviada', infraModo: 'lista', atualizadoEm: '2026-10-20T09:00:00.000Z', infraValor: 104,
      materiaisCA: [{ equipamentoId: 'm-dps', descricao: 'DPS', qtd: 2, custo: 50 }, { equipamentoId: 'm-cabo', descricao: 'Cabo', qtd: 1, custo: 4 }],
      itens: [{ equipamentoId: 'm-mc4', categoria: 'material', qtd: 2, precoUnit: 12 }, { equipamentoId: 'm-mc4', manual: true, qtd: 1, precoUnit: 9 }] };
    const atu = C.atualizarCustosProposta(pAb, { equipamentos: eqC });
    ok('proposta: custos novos da compra ao abrir (lista CA e materiais do kit); o que não mudou desde a gravação fica', atu && atu.n === 2 && pAb.materiaisCA[0].custo === 58.3 && pAb.materiaisCA[1].custo === 4 &&
      pAb.itens[0].precoUnit === 14 && pAb.itens[1].precoUnit === 9 && atu.infraAntes === 104 && atu.infraDepois === 120.6 && pAb.infraValor === 120.6, JSON.stringify(atu));
    pAb.atualizadoEm = '2026-10-31T08:00:00.000Z';
    ok('proposta: depois de salva com os custos novos, abrir de novo não muda nada', C.atualizarCustosProposta(pAb, { equipamentos: eqC }) === null);

    // numeração e coleção
    ok('compras: coleção sincronizada e no backup', S.COLECOES.indexOf('compras') >= 0 && Array.isArray(S.exportar().colecoes.compras));
    ok('compras: número PC-AAAA-NNNN com sequência própria', /^PC-2026-\d{4}$/.test(S.proximoNumero('2026-10-30', 'compra').numero) && S.proximoNumero('2026-10-30', 'compra').chave === 'PC:ANO:2026');
    // lista suspensa: cadastro + itens já comprados (último preço e código por fornecedor), fornecedores e itens da proposta aprovada
    (function () {
      igual('lista suspensa: descrição curta do equipamento para o pedido', [Cp.descricaoCompra({ tipo: 'modulo', fabricante: 'Solar X', modelo: 'SX-600', potencia: 600 }),
        Cp.descricaoCompra({ tipo: 'inversor', fabricante: 'Inv Y', modelo: 'IY-5K', potencia: 5 }), Cp.descricaoCompra({ tipo: 'material', descricao: ' Disjuntor bipolar 40A ' })].join(' | '),
        'Módulo fotovoltaico Solar X SX-600 600 Wp | Inversor Inv Y IY-5K 5 kW | Disjuntor bipolar 40A');
      const eqs = [{ id: 'e1', tipo: 'material', descricao: 'Disjuntor bipolar 40A', unidade: 'pç', custo: 31, preco: 40, fabricante: 'Marca A' },
        { id: 'e2', tipo: 'modulo', fabricante: 'Solar X', modelo: 'SX-600', potencia: 600, preco: 700 }, { id: 'e3', tipo: 'material', descricao: 'Material inativo', ativo: false }];
      const compras = [
        { id: 'c1', numero: 'PC-1', data: '2026-10-01', situacao: 'recebido', fornecedor: { nome: 'Loja A', cnpj: '11.222.333/0001-81', telefone: '(67) 3000-0001', cidade: 'Cidade Exemplo' }, vendedor: 'Ana',
          itens: [{ descricao: 'Disjuntor bipolar 40A', unidade: 'pç', qtd: 2, preco: 30, codigo: '777', equipamentoId: 'e1' }, { descricao: 'Fita isolante 20m', unidade: 'un', qtd: 5, preco: 8 }] },
        { id: 'c2', numero: 'PC-2', data: '2026-11-01', situacao: 'pedido', fornecedor: { nome: 'Loja B' },
          itens: [{ descricao: 'Disjuntor bipolar 40A', unidade: 'pç', qtd: 1, preco: 33, equipamentoId: 'e1' }, { descricao: 'fita  isolante 20M', unidade: 'un', qtd: 2, preco: 9 }] },
        { id: 'c3', numero: 'PC-3', data: '2026-11-05', situacao: 'cancelado', fornecedor: { nome: 'Loja C' }, itens: [{ descricao: 'Item cancelado', qtd: 1, preco: 1 }] }];
      const cat = Cp.catalogo(eqs, compras);
      const dj = cat.find(function (o) { return o.equipamentoId === 'e1'; }), fita = cat.filter(function (o) { return /fita/i.test(o.descricao); });
      ok('lista suspensa: cadastro ativo e itens comprados (mesma descrição junta; cancelado e inativo fora)', cat.length === 3 && !cat.some(function (o) { return /inativo|cancelado/i.test(o.descricao); }) &&
        dj && dj.vezes === 2 && dj.ultima.preco === 33 && dj.ultima.fornecedor === 'Loja B' && fita.length === 1 && fita[0].vezes === 2 && fita[0].ultima.preco === 9 && !fita[0].cadastro, JSON.stringify(cat));
      igual('lista suspensa: busca por partes das palavras, sem acento', [Cp.buscarCatalogo(cat, 'disj 40')[0].equipamentoId, Cp.buscarCatalogo(cat, 'solar 600')[0].equipamentoId,
        Cp.buscarCatalogo(cat, 'FITA ISOL').length, Cp.buscarCatalogo(cat, 'xyz').length, Cp.buscarCatalogo(cat, '')[0].equipamentoId].join(','), 'e1,e2,1,0,e1');
      const iA = Cp.itemDoCatalogo(dj, 'loja a', 3), iN = Cp.itemDoCatalogo(dj, 'Loja Nova'), iM = Cp.itemDoCatalogo(cat.find(function (o) { return o.equipamentoId === 'e2'; }), '', '');
      ok('lista suspensa: escolher traz preço e código do mesmo fornecedor; de outro, o último preço; sem compra, o custo do cadastro', iA.preco === 30 && iA.codigo === '777' && iA.qtd === 3 && iA.total === 90 &&
        iA.equipamentoId === 'e1' && iA.unidade === 'pç' && iN.preco === 33 && iN.codigo === '' && iN.qtd === 1 && iM.preco === 700 && iM.unidade === 'un' && iM.marca === 'Solar X', JSON.stringify([iA, iN, iM]));
      const fs = Cp.fornecedores(compras, ['Loja A', 'Distribuidora D', '']);
      const fa = fs.find(function (f) { return f.nome === 'Loja A'; });
      ok('lista suspensa: fornecedores dos pedidos (CNPJ, telefone, cidade e contato) e do cadastro', fs.length === 4 && fa.cnpj === '11.222.333/0001-81' && fa.telefone === '(67) 3000-0001' && fa.vendedor === 'Ana' &&
        fa.pedidos === 1 && Cp.buscarFornecedor(fs, 'loja b').map(function (f) { return f.nome; }).join() === 'Loja B' && Cp.buscarFornecedor(fs, 'distrib')[0].pedidos === 0, JSON.stringify(fs));
      // itens da proposta aprovada e o que falta pedir
      const pX = Object.assign(U.clone(p), { id: 'prop-pc', infraModo: 'lista', materiaisCA: [{ equipamentoId: '', descricao: 'Cabo flexível 6 mm²', unidade: 'm', qtd: 40, custo: 7.5 }] });
      const l0 = Cp.itensDaProposta(pX, ctx, []);
      const lm = l0.find(function (l) { return l.item.equipamentoId === r.modulo.id; }), lc = l0.find(function (l) { return /Cabo flexível 6/.test(l.item.descricao); });
      ok('proposta → pedido: módulos, inversor e demais itens do kit, e a lista de materiais CA, com o custo', !!lm && lm.previsto === r.nModulos && lm.falta === r.nModulos && lm.grupo === 'Kit fotovoltaico' &&
        /^Módulo fotovoltaico /.test(lm.item.descricao) && l0.some(function (l) { return l.item.equipamentoId === r.inversor.id; }) && !!lc && lc.grupo === 'Infraestrutura CA' && lc.falta === 40 &&
        lc.item.preco === 7.5 && lc.item.total === 300, JSON.stringify(l0.map(function (l) { return [l.grupo, l.item.descricao, l.previsto]; })));
      const cp1 = [{ id: 'k1', numero: 'PC-9', situacao: 'pedido', propostaId: 'prop-pc', itens: [{ equipamentoId: r.modulo.id, descricao: 'x', qtd: 4 }, { descricao: 'cabo flexível 6 mm²', unidade: 'm', qtd: 40 }] },
        { id: 'k0', numero: 'PC-0', situacao: 'cancelado', propostaId: 'prop-pc', itens: [{ equipamentoId: r.modulo.id, qtd: 99 }] }];
      const l1 = Cp.itensDaProposta(pX, ctx, cp1);
      const lm1 = l1.find(function (l) { return l.item.equipamentoId === r.modulo.id; }), lc1 = l1.find(function (l) { return /Cabo flexível 6/.test(l.item.descricao); });
      ok('proposta → pedido: desconta o que já está nos pedidos da proposta (cancelado não conta)', lm1.jaPedido === 4 && lm1.falta === r.nModulos - 4 && lm1.pedidos.join() === 'PC-9' && lc1.falta === 0,
        JSON.stringify([lm1, lc1]));
      ok('proposta → pedido: o pedido aberto não desconta dele mesmo', Cp.itensDaProposta(pX, ctx, cp1, { ignorar: 'k1' }).every(function (l) { return l.falta === l.previsto; }));
      const lk = Cp.itensDaProposta(pX, ctx, [{ id: 'k2', numero: 'PC-8', situacao: 'pedido', propostaId: 'prop-pc', kitId: 'kit1', kitFechado: true, itens: [{ descricao: 'Kit fotovoltaico', qtd: 1 }] }]);
      ok('proposta → pedido: com o pedido do kit fechado, os equipamentos do kit ficam pedidos; a lista CA continua a pedir', lk.filter(function (l) { return l.grupo === 'Kit fotovoltaico'; }).every(function (l) { return l.falta === 0 && /PC-8/.test(l.pedidos[0]); }) &&
        lk.find(function (l) { return l.grupo === 'Infraestrutura CA'; }).falta === 40);
      ok('proposta → pedido: pedidos da obra também descontam', Cp.itensDaProposta(pX, ctx, [{ id: 'k3', numero: 'PC-7', situacao: 'recebido', instalacaoId: 'inst-x', itens: [{ descricao: 'Cabo flexível 6 mm²', unidade: 'm', qtd: 15 }] }], { instalacaoId: 'inst-x' })
        .find(function (l) { return l.grupo === 'Infraestrutura CA'; }).falta === 25);
      const cAc = Object.assign(Cp.nova(), { itens: [Cp.novoItem(), Cp.novoItem({ descricao: 'Cabo flexível 6 mm²', unidade: 'm', qtd: 10, preco: 7, total: 70 })] });
      const nAc = Cp.acrescentarItens(cAc, [{ descricao: 'CABO FLEXÍVEL 6 mm²', unidade: 'm', qtd: 5, preco: 7.5 }, lm.item, { descricao: 'Sem quantidade', qtd: 0 }]);
      ok('pedido: itens escolhidos entram (igual soma à quantidade; linha vazia sai)', nAc === 2 && cAc.itens.length === 2 && cAc.itens[0].qtd === 15 && cAc.itens[0].total === 105 &&
        cAc.itens[1].equipamentoId === r.modulo.id && cAc.itens[1].id !== lm.item.id, JSON.stringify(cAc.itens));
    })();
  })();

  // ---------------------------------------------------------------- coordenadas: UTM, leitura do texto e ruas do croqui
  (function () {
    const G = App.Coordenadas;
    // referência: pyproj (EPSG:4326 → EPSG:327zz / 326zz), em metros
    const REF = [['Corumbá', -19.00862, -57.65318, '21K', 431255.235, 7898091.13], ['Campo Grande', -20.4697, -54.6201, '21K', 748257.538, 7734736.481],
      ['Três Lagoas', -20.7849, -51.7007, '22K', 427071.891, 7701499.517], ['Ponta Porã', -22.5361, -55.7256, '21K', 631052.173, 7507273.679],
      ['Brasília', -15.7939, -47.8828, '23L', 191138.743, 8251745.906], ['Boa Vista', 2.8235, -60.6758, '20N', 758384.404, 312342.381],
      ['Porto Alegre', -30.0346, -51.2177, '22J', 479010.601, 6677360.718], ['borda do fuso', -20.0, -54.0001, '21K', 813915.849, 7785706.161]];
    const errosUtm = REF.map(function (r) { const u = G.utmDeLatLon(r[1], r[2]); return [r[0], u.fuso === r[3], Math.abs(u.xm - r[4]), Math.abs(u.ym - r[5])]; })
      .filter(function (e) { return !e[1] || e[2] > 0.01 || e[3] > 0.01; });
    ok('coordenadas: latitude/longitude → UTM igual à referência (pyproj) em 8 pontos do Brasil, fuso com a letra da faixa (21K, 22K, 23L, 20N, 22J)', errosUtm.length === 0, JSON.stringify(errosUtm));
    const idas = REF.map(function (r) { const u = G.utmDeLatLon(r[1], r[2]), v = G.latLonDeUtm(u.fuso, u.xm, u.ym); return Math.max(Math.abs(v.lat - r[1]), Math.abs(v.lon - r[2])); });
    ok('coordenadas: UTM → latitude/longitude (ida e volta abaixo de 1e-7 grau)', Math.max.apply(null, idas) < 1e-7, JSON.stringify(idas));
    const cor = G.utmDeLatLon(-19.00862, -57.65318);
    igual('coordenadas: X e Y em metros inteiros (6 e 7 dígitos) e o fuso sem letra é do hemisfério sul', [cor.fuso, cor.x, cor.y, JSON.stringify(G.lerFuso('21')), JSON.stringify(G.lerFuso('20 N')), G.lerFuso('99K'), G.latLonDeUtm('', 1, 1)].join('|'),
      '21K|431255|7898091|{"zona":21,"sul":true}|{"zona":20,"sul":false}||');
    const L = function (t) { const r = G.lerLatLon(t); return r ? r.lat.toFixed(6) + ',' + r.lon.toFixed(6) : 'null'; };
    igual('coordenadas: leitura de graus decimais (ponto ou vírgula), GMS (S/W e S/O), links do Google Maps e longitude/latitude trocadas',
      [L('-19.0076, -57.6522'), L('-19,0076 -57,6522'), L('-19,0076; -57,6522'), L('19°00\'27.4"S 57°39\'07.9"W'), L('19º 00\' 27,4" S  57º 39\' 07,9" O'),
        L('https://www.google.com/maps/@-19.0076,-57.6522,17z'), L('https://maps.google.com/?q=-19.0076,-57.6522'), L('https://www.google.com/maps/place/X/data=!3m1!4b1!3d-19.0076!4d-57.6522'),
        L('-57.6522, -19.0076'), L('abc'), L(''), L('0, 0')].join(' | '),
      '-19.007600,-57.652200 | -19.007600,-57.652200 | -19.007600,-57.652200 | -19.007611,-57.652194 | -19.007611,-57.652194 | -19.007600,-57.652200 | -19.007600,-57.652200 | -19.007600,-57.652200 | -19.007600,-57.652200 | null | null | null');
    igual('coordenadas: fuso fora da lista (ex.: 22J) entra na seleção', [G.opcoesFuso(['21K', '22K'])({ fuso: '22J' }).join(','), G.opcoesFuso(['21K', '22K'])({ utm: { fuso: '21K' } }).join(',')].join('|'), '22J,21K,22K|21K,22K');
    // ruas do croqui num quarteirão montado em metros em volta do ponto da obra (formato da resposta do OpenStreetMap/Overpass)
    const lat0 = -19.0, lon0 = -57.65, kx = 111320 * Math.cos(-19 * Math.PI / 180), ky = 110540;
    const via = function (nome, pts, hw) { return { type: 'way', tags: { name: nome, highway: hw || 'residential' }, geometry: pts.map(function (p) { return { lat: lat0 + p[1] / ky, lon: lon0 + p[0] / kx }; }) }; };
    const osm = { elements: [
      via('Rua da Frente', [[-200, -15], [0, -15]]), via('Rua da Frente', [[0, -15], [200, -15]]),   // a rua da UC em duas vias
      via('Rua Leste', [[40, -100], [40, 120]]), via('Rua Oeste', [[-60, -15], [-60, 120]], 'tertiary'),
      via('Rua do Outro Lado', [[15, -15], [15, -120]]),                                             // chega na da UC pelo outro lado
      via('Rua de Trás', [[-200, 85], [200, 85]]), via('Avenida Sul', [[-200, -95], [200, -95]], 'secondary'),
      via('Passeio da Praça', [[-200, -5], [200, -5]], 'footway'), { type: 'node', tags: { name: 'Ponto' } }] };
    const rc = G.ruasDoCroqui(osm, lat0, lon0);
    igual('ruas do croqui: a da UC (a mais próxima, sem calçada), Rua 3 = transversal mais perto do lote, Rua 2 = a do outro lado, Rua 4 = a de trás',
      [rc.uc, rc.r2, rc.r3, rc.r4, rc.distUc].join('|'), 'Rua da Frente|Rua Oeste|Rua Leste|Rua de Trás|15');
    const rc2 = G.ruasDoCroqui({ elements: [via('Rua Única', [[-100, -20], [100, -20]])] }, lat0, lon0), rc0 = G.ruasDoCroqui({ elements: [] }, lat0, lon0);
    igual('ruas do croqui: só a rua da UC no mapa (as outras em branco) e nenhuma rua', [rc2.uc, rc2.r2, rc2.r3, rc2.r4, rc0.uc, rc0.lista.length].join('|'), 'Rua Única|||||0');
  })();

  // ---------------------------------------------------------------- avisos ao cliente (WhatsApp) e página de acompanhamento
  (function () {
    const A = App.Acompanhamento, I = App.Instalacao;
    ok('avisos: telefone no formato do WhatsApp', A.telefoneWhats('(67) 98888-7777') === '5567988887777' && A.telefoneWhats('67 3316-6288') === '556733166288' &&
      A.telefoneWhats('+55 (67) 99999-0000') === '5567999990000' && A.telefoneWhats('0 67 99999-0000') === '5567999990000' && A.telefoneWhats('') === '');
    igual('avisos: link do WhatsApp com a mensagem', A.linkWhats('(67) 98888-7777', 'Olá, Maria! *Etapa* 1'), 'https://wa.me/5567988887777?text=Ol%C3%A1%2C%20Maria!%20*Etapa*%201');
    igual('avisos: sem telefone, o WhatsApp pede o contato', A.linkWhats('', 'oi'), 'https://wa.me/?text=oi');
    igual('avisos: linha com marcador vazio sai da mensagem', A.preencher('Olá, {cliente}!\n\n{proxima}\n\nAcompanhe: {link}\nFim', { cliente: 'Ana', proxima: '', link: '' }), 'Olá, Ana!\n\nFim');
    const tk = A.novoToken(), tk2 = A.novoToken();
    ok('avisos: código do link aleatório de 22 caracteres', /^[A-HJ-NP-Za-km-z2-9]{22}$/.test(tk) && tk !== tk2, tk);
    igual('avisos: endereço da página do cliente', A.linkAcompanhamento('abc123', 'https://exemplo.github.io/app/'), 'https://exemplo.github.io/app/acompanhe.html?o=abc123');
    const ctxA = ctxReferencia();
    ctxA.empresa = Object.assign({}, ctxA.empresa, { nomeCurto: 'Gênesis', telefone: '(67) 99999-0000' });
    const inst = Object.assign(I.nova(ctxA), { clienteNome: 'MARIA DA SILVA', telefone: '(67) 98888-7777', endereco: 'Rua Secreta, 10', cidade: 'Corumbá', uf: 'MS', kwp: 5.6, valor: 25000, tipoSistema: 'ongrid' });
    inst.etapas.forEach(function (e, i) { e.previsto = '2026-11-' + String(10 + i).padStart(2, '0'); });
    I.mudarEtapa(inst, inst.etapas[0], 'concluida', '2026-10-30');
    const msg = A.mensagemEtapa(inst, ctxA, inst.etapas[0], 'https://x.test/acompanhe.html?o=abc');
    ok('avisos: mensagem da etapa concluída (nome, etapa, próxima com data, link e empresa)', /^Olá, Maria! 👋/.test(msg) && msg.indexOf('etapa 1 de ' + inst.etapas.length) >= 0 && msg.indexOf('*' + inst.etapas[0].titulo + '*') >= 0 &&
      msg.indexOf('Próxima etapa: ' + inst.etapas[1].titulo + ', prevista para ' + U.dataBR(inst.etapas[1].previsto) + '.') >= 0 && /Acompanhe cada etapa por aqui: https:\/\/x\.test/.test(msg) && /Gênesis$/.test(msg), msg);
    const semLink = A.mensagemEtapa(inst, ctxA, inst.etapas[0], '');
    ok('avisos: sem página de acompanhamento, a linha do link sai', semLink.indexOf('Acompanhe') < 0 && semLink.indexOf('{link}') < 0, semLink);
    inst.etapas.forEach(function (e) { I.mudarEtapa(inst, e, 'concluida', '2026-11-20'); });
    ok('avisos: última etapa avisa que o sistema está pronto', A.mensagemEtapa(inst, ctxA, inst.etapas[inst.etapas.length - 1], '').indexOf('Todas as etapas foram concluídas') >= 0);
    ok('avisos: mensagem do link de acompanhamento', /acompanha cada etapa[\s\S]*https:\/\/x\.test\/o/.test(A.mensagemLink(inst, ctxA, 'https://x.test/o')));
    I.mudarEtapa(inst, inst.etapas[2], 'andamento', '2026-11-21');
    const pub = A.dadosPublicos(inst, ctxA, { logo: '', fotos: [] });
    const txt = JSON.stringify(pub);
    ok('avisos: página pública sem valor, endereço nem telefone do cliente', txt.indexOf('Rua Secreta') < 0 && txt.indexOf('98888') < 0 && txt.indexOf('25000') < 0 && txt.indexOf('SILVA') < 0 && pub.cliente === 'Maria', txt.slice(0, 200));
    ok('avisos: página pública com sistema, progresso, etapas e a etapa atual', pub.sistema.kwp === 5.6 && pub.sistema.cidade === 'Corumbá' && pub.progresso.total === inst.etapas.length &&
      pub.progresso.feitas === inst.etapas.length - 1 && pub.etapas[2].status === 'andamento' && pub.etapas[2].atual === true && pub.etapas.filter(function (e) { return e.atual; }).length === 1 &&
      pub.empresa.telefone === '(67) 99999-0000' && pub.situacao.label === 'Em andamento', JSON.stringify(pub.progresso));
    const regras = App.Nuvem.regras('dono@gmail.com');
    ok('avisos: regras do Firestore liberam só a leitura pelo código (sem listar) e a gravação da empresa', /match \/acompanhamento\/\{codigo\} \{\n\s+allow get: if true;\n\s+allow create, update, delete: if dono\(\) \|\| membro\(\);/.test(regras) &&
      !/acompanhamento[\s\S]*allow (read|list)/.test(regras), regras);
  })();

  // ---------------------------------------------------------------- envio dos documentos ao cliente
  (function () {
    const E = App.Envio;
    const ctxE = ctxReferencia();
    ctxE.empresa = Object.assign({}, ctxE.empresa, { nomeCurto: 'Gênesis', telefone: '(67) 99999-0000', email: 'contato@exemplo.com.br' });
    igual('envio: link da página do documento', E.linkDocumento('tok123', 'https://exemplo.github.io/app/'), 'https://exemplo.github.io/app/ver.html?d=tok123');
    const mP = E.mensagem(ctxE, 'envioProposta', { cliente: 'JOÃO PEREIRA', numero: 'GE-20261030-001', validade: '04/11/2026', link: 'https://x.test/ver.html?d=a' });
    ok('envio: mensagem da proposta (nome, número, validade, link e empresa)', /^Olá, João! 👋/.test(mP) && /nº GE-20261030-001, válida até 04\/11\/2026/.test(mP) && /https:\/\/x\.test\/ver\.html\?d=a/.test(mP) && /Gênesis$/.test(mP), mP);
    const mSem = E.mensagem(ctxE, 'envioProposta', { cliente: 'João', numero: 'GE-1', validade: '04/11/2026', link: '' });
    ok('envio: sem link, a linha do link sai da mensagem', mSem.indexOf('{link}') < 0 && !/https?:/.test(mSem) && mSem.indexOf('Abra pelo link') < 0 && /válida até 04\/11\/2026\.\n\nQualquer dúvida/.test(mSem), mSem);
    const mOS = E.mensagem(ctxE, 'envioOS', { cliente: 'Ana', numero: 'OS-20261030-001', tipo: 'limpeza dos módulos', situacao: ', concluída em 30/10/2026', link: 'https://x.test/v' });
    ok('envio: mensagem da OS com tipo e situação', /ordem de serviço nº OS-20261030-001 \(limpeza dos módulos, concluída em 30\/10\/2026\)/.test(mOS), mOS);
    ok('envio: modelos editáveis em Textos padrão', ['envioProposta', 'envioAvulsa', 'envioOS'].every(function (k) { return /\{link\}/.test(D.textos[k]) && /\{cliente\}/.test(D.textos[k]); }));
    const meta = E.metaDocumento({ tipoDoc: 'Proposta de energia solar', numero: 'GE-1', validade: '04/11/2026', clienteNome: 'Maria da Silva' }, { nome: 'Proposta_Solar_Maria.pdf' }, ctxE, 'data:image/jpeg;base64,xx');
    ok('envio: página do documento com primeiro nome, número, validade e contato da empresa', meta.cliente === 'Maria' && meta.numero === 'GE-1' && meta.validade === '04/11/2026' && meta.arquivo === 'Proposta_Solar_Maria.pdf' &&
      meta.empresa.telefone === '(67) 99999-0000' && meta.empresa.logo === 'data:image/jpeg;base64,xx' && JSON.stringify(meta).indexOf('Silva') < 0, JSON.stringify(meta));
  })();

  // ---------------------------------------------------------------- docx
  async function testarFotos() {
    const F = App.Fotos;
    try {
      const cv = document.createElement('canvas'); cv.width = 2400; cv.height = 1600;
      const g = cv.getContext('2d'); g.fillStyle = '#123456'; g.fillRect(0, 0, 2400, 1600); g.fillStyle = '#fff'; g.font = '120px sans-serif'; g.fillText('ETIQUETA 625 W', 200, 800);
      const blob = await new Promise(function (ok) { cv.toBlob(ok, 'image/png'); });
      const foto = await F.preparar(new File([blob], 'etiqueta.png', { type: 'image/png' }));
      ok('fotos: etiqueta reduzida (lado maior 1280 px) e em JPEG', foto.w === 1280 && foto.h === 853 && /^data:image\/jpeg;base64,/.test(foto.dataURL) && foto.dataURL.length <= 450000, foto.w + '×' + foto.h + ' ' + foto.dataURL.length);
      const usoAntes = App.Store.uso();
      const id = await F.salvar(foto);
      const lida = await F.obter(id);
      ok('fotos: gravada fora do armazenamento local e lida de volta pelo id', /^foto-/.test(id) && lida && lida.dataURL === foto.dataURL && App.Store.uso() === usoAntes);
      ok('fotos: entra no backup', (await F.todas()).some(function (x) { return x.id === id && x.dataURL === foto.dataURL; }));
      await F.remover(id);
      ok('fotos: removida', (await F.obter(id)) === null);
      const n = await F.importar([{ id: 'foto-backup-1', dataURL: foto.dataURL, w: foto.w, h: foto.h }]);
      ok('fotos: restauradas do backup', n === 1 && !!(await F.obter('foto-backup-1')));
      await F.remover('foto-backup-1');
      // documento do fornecedor anexado ao pedido de compra (PDF guardado como veio)
      const pdfBytes = new TextEncoder().encode('%PDF-1.4\n% pedido de teste\n%%EOF');
      const anexo = await F.salvarArquivo(new File([pdfBytes], 'orcamento.pdf', { type: 'application/pdf' }));
      const devolvido = await F.arquivo(anexo);
      ok('compras: PDF do fornecedor anexado e devolvido como arquivo', anexo.tipo === 'application/pdf' && anexo.nome === 'orcamento.pdf' && devolvido && devolvido.type === 'application/pdf' &&
        new TextDecoder().decode(await devolvido.arrayBuffer()) === new TextDecoder().decode(pdfBytes) && (await F.todas()).some(function (x) { return x.id === anexo.fotoId && x.tipo === 'application/pdf' && x.nome === 'orcamento.pdf'; }));
      await F.remover(anexo.fotoId);
      const fotoDoc = await F.salvarArquivo(new File([blob], 'pedido.png', { type: 'image/png' }));
      const regDoc = await F.obter(fotoDoc.fotoId);
      ok('compras: foto do pedido reduzida a 1800 px em JPEG', fotoDoc.tipo === 'image/jpeg' && regDoc.w === 1800 && /^data:image\/jpeg/.test(regDoc.dataURL), regDoc && regDoc.w);
      await F.remover(fotoDoc.fotoId);
      // PDF real com uma assinatura colhida (imagem em App.Fotos)
      const cvA = document.createElement('canvas'); cvA.width = 600; cvA.height = 200;
      const gA = cvA.getContext('2d'); gA.fillStyle = '#fff'; gA.fillRect(0, 0, 600, 200); gA.strokeStyle = '#000'; gA.lineWidth = 4; gA.beginPath(); gA.moveTo(40, 150); gA.bezierCurveTo(200, 0, 300, 220, 560, 60); gA.stroke();
      const idA = await F.salvar({ dataURL: cvA.toDataURL('image/png'), w: 600, h: 200 });
      const ctxA = ctxReferencia();
      const osA = Object.assign(App.Ordem.nova(ctxA), { numero: 'OS-20261029-009', clienteNome: 'Cliente Exemplo', descricao: 'Teste', assinaturas: { cliente: { fotoId: idA, nome: 'Cliente Exemplo', em: '2026-10-29T10:00:00' }, tecnico: { fotoId: '', nome: '', em: '' } } });
      const gOS = await App.Relatorios.pdfOS(osA, ctxA);
      ok('PDF da OS gerado com a assinatura do cliente', new TextDecoder().decode(await gOS.blob.slice(0, 5).arrayBuffer()) === '%PDF-' && Object.keys(gOS.modelo.imagens).join(',') === 'assCliente' && /^OS_OS-20261029-009_/.test(gOS.nome), gOS.nome);
      const instA = Object.assign(App.Instalacao.nova(ctxA), { titulo: 'Obra teste', clienteNome: 'Cliente Exemplo', assinaturas: { cliente: { fotoId: idA, nome: 'Cliente Exemplo', em: '2026-10-29T10:00:00' }, tecnico: { fotoId: idA, nome: 'Técnico', em: '2026-10-29T10:01:00' } } });
      instA.placas.modulo.fotos = [idA, idA + '-x'];
      instA.placas.modulo.legendas = { [idA]: 'Arranjo no telhado, lado norte' };
      instA.placas.inversor.fotos = [idA];
      const gIn = await App.Relatorios.pdfInstalacao(instA, ctxA);
      const txIn = JSON.stringify(gIn.modelo.corpo);
      ok('relatório: fotos dos equipamentos com a legenda digitada (ou a padrão)', /Fotos dos equipamentos/.test(txIn) && /Arranjo no telhado, lado norte/.test(txIn) && /"Inversor"/.test(txIn), txIn.match(/Fotos dos equipamentos/) ? 'ok' : 'sem seção');
      ok('PDF do relatório de instalação gerado com as duas assinaturas', new TextDecoder().decode(await gIn.blob.slice(0, 5).arrayBuffer()) === '%PDF-' && ['assCliente', 'assTecnico'].every(function (k) { return !!gIn.modelo.imagens[k]; }), gIn.nome);
      await F.remover(idA);
      // página de acompanhamento publicada com a nuvem simulada (sem gravar de novo o mesmo conteúdo; erro de permissão orienta as regras)
      const Nv = App.Nuvem, usuarioAntes = Nv.usuario, publicarAntes = Nv.publicarAcompanhamento;
      try {
        const gravados = [];
        Nv.usuario = { uid: 'teste' };
        Nv.publicarAcompanhamento = function (codigo, dados) { gravados.push({ codigo: codigo, dados: dados }); return Promise.resolve(); };
        const instP = Object.assign(App.Instalacao.nova(ctxA), { clienteNome: 'Ana Souza', acompanhamento: { token: 'tokTeste1234567890abcd', ativo: true, fotos: true } });
        const idP = await F.salvar({ dataURL: cvA.toDataURL('image/png'), w: 600, h: 200 });
        instP.placas.modulo.fotos = [idP];
        instP.placas.modulo.legendas = { [idP]: 'Módulos no telhado' };
        const s1 = await App.Acompanhamento.publicar(instP, ctxA);
        const s2 = await App.Acompanhamento.publicar(instP, ctxA);
        ok('avisos: página publicada com a foto e a legenda; o mesmo conteúdo não é gravado de novo', s1.estado === 'ok' && s2.estado === 'ok' && gravados.length === 1 && gravados[0].codigo === 'tokTeste1234567890abcd' &&
          gravados[0].dados.fotos.length === 1 && gravados[0].dados.fotos[0].legenda === 'Módulos no telhado' && /^data:image\/jpeg/.test(gravados[0].dados.fotos[0].src) && /^data:image\/jpeg/.test(gravados[0].dados.empresa.logo), JSON.stringify(s1));
        App.Instalacao.mudarEtapa(instP, instP.etapas[0], 'concluida', '2026-10-30');
        await App.Acompanhamento.publicar(instP, ctxA);
        ok('avisos: etapa concluída atualiza a página', gravados.length === 2 && gravados[1].dados.progresso.feitas === 1);
        Nv.publicarAcompanhamento = function () { const e = new Error('Missing or insufficient permissions.'); e.code = 'permission-denied'; return Promise.reject(e); };
        App.Instalacao.mudarEtapa(instP, instP.etapas[1], 'concluida', '2026-10-31');
        const s3 = await App.Acompanhamento.publicar(instP, ctxA);
        ok('avisos: sem permissão no Firebase, orienta a atualizar as regras', s3.estado === 'erro' && /regras do Firestore/.test(s3.mensagem), s3.mensagem);
        Nv.usuario = null;
        const s4 = await App.Acompanhamento.publicar(instP, ctxA);
        ok('avisos: sem a sincronização ligada, orienta entrar na nuvem', s4.estado === 'semNuvem');
        await F.remover(idP);
      } finally { Nv.usuario = usuarioAntes; Nv.publicarAcompanhamento = publicarAntes; }
      // pedido de compra em PDF (para o fornecedor)
      const pcPdf = Object.assign(App.Compra.nova(), { numero: 'PC-20261030-001', data: '2026-10-30', situacao: 'pedido', fornecedor: { nome: 'Distribuidora Exemplo', cnpj: '11.222.333/0001-81', telefone: '', cidade: 'Campo Grande-MS' },
        condicao: '28 dias', prazoEntrega: '3 dias úteis', observacoes: 'Entregar em horário comercial.', desconto: 10, frete: 25,
        itens: [App.Compra.novoItem({ codigo: '10', descricao: 'Disjuntor bipolar 40A', marca: 'Soprano', unidade: 'pç', qtd: 2, preco: 30, total: 60 }), App.Compra.novoItem({ descricao: 'Cabo flexível 4mm', unidade: 'm', qtd: 100, preco: 4.5 })] });
      const gPc = await App.Relatorios.pdfCompra(pcPdf, ctxA);
      const txPc = JSON.stringify(gPc.modelo.corpo);
      ok('pedido de compra em PDF: fornecedor, comprador, itens, desconto, frete, total e autorização', new TextDecoder().decode(await gPc.blob.slice(0, 5).arrayBuffer()) === '%PDF-' &&
        gPc.nome === 'Pedido_PC-20261030-001_DistribuidoraExemplo.pdf' && /Distribuidora Exemplo/.test(txPc) && /Comprador/.test(txPc) && /Disjuntor bipolar 40A — Soprano/.test(txPc) &&
        /R\$ 450,00/.test(txPc) && /− R\$ 10,00/.test(txPc) && /R\$ 525,00/.test(txPc) && /Total do pedido/.test(txPc) && /Fornecedor — de acordo/.test(txPc) && /28 dias/.test(txPc), gPc.nome);
      // solicitação de cotação (materiais da proposta avulsa): sem preço, as colunas em branco para o fornecedor preencher
      const cotPdf = Object.assign(App.Compra.nova(), { numero: 'PC-20261202-001', data: '2026-12-02', situacao: 'cotacao', fornecedor: { nome: 'Refrigeração Exemplo', cnpj: '', telefone: '', cidade: '' },
        itens: [App.Compra.novoItem({ descricao: 'Tubo de cobre flexível 1/4"', unidade: 'm', qtd: 10 }), App.Compra.novoItem({ descricao: 'Fluido refrigerante R-410A', unidade: 'kg', qtd: 0.5 })] });
      const gCot = await App.Relatorios.pdfCompra(cotPdf, ctxA);
      const txCot = JSON.stringify(gCot.modelo.corpo);
      ok('cotação em PDF: "Solicitação de cotação", preços em branco, sem totais, pedido de preço, frete, prazo e validade, e não é pedido de compra',
        gCot.nome === 'Cotacao_PC-20261202-001_RefrigeracaoExemplo.pdf' && /SOLICITAÇÃO DE COTAÇÃO/.test(txCot) && /Itens para cotação/.test(txCot) && !/R\$ 0,00/.test(txCot) &&
        !/Total da cotação/.test(txCot) && /validade da cotação/.test(txCot) && /não é pedido de compra/.test(txCot) && /Fornecedor — cotação/.test(txCot) && /Solicitante/.test(txCot) && !/PEDIDO DE COMPRA/.test(txCot), gCot.nome);
      cotPdf.itens[0].preco = 18; cotPdf.itens[0].total = 180;
      const txCot2 = JSON.stringify((await App.Relatorios.pdfCompra(cotPdf, ctxA)).modelo.corpo);
      ok('cotação em PDF: com os preços do fornecedor, vira "Cotação de preços" com o total', /COTAÇÃO DE PREÇOS/.test(txCot2) && /Total da cotação/.test(txCot2) && /R\$ 180,00/.test(txCot2));
    } catch (e) {
      ok('fotos: IndexedDB', false, e && e.stack || String(e));
    }
  }

  async function testarDocx() {
    await testarFotos();
    await testarTelhado();
    await testarSatelite();
    const out = { ref: null, hib: null };
    try {
      const gc = await K.gerarDocx(ctK, ctxK);
      const head = new Uint8Array(await gc.blob.slice(0, 2).arrayBuffer());
      ok('contrato: docx gerado', head[0] === 0x50 && head[1] === 0x4b && gc.blob.size > 20000, gc.blob.size + ' bytes');
      const pc = await K.gerarPdf(ctK, ctxK);
      ok('contrato: pdf gerado', new TextDecoder().decode(await pc.blob.slice(0, 5).arrayBuffer()) === '%PDF-' && pc.blob.size > 20000, pc.blob.size + ' bytes');
      out.contrato = gc; out.pdfContrato = pc;
      const ga = await Av.gerarDocx(av, ctx);
      const pa = await Av.gerarPdf(av, ctx);
      ok('avulsa: docx e pdf gerados', ga.blob.size > 20000 && pa.blob.size > 20000, ga.blob.size + ' / ' + pa.blob.size + ' bytes');
      igual('avulsa: nome do arquivo', pa.nome, 'Proposta_Servicos_ClienteExemplo_20260929.pdf');
    } catch (e) {
      ok('contrato/avulsa gerados', false, e && e.stack || String(e));
    }
    try {
      const g = await App.Docx.gerar(p, ctx);
      ok('docx gerado (referência)', g.blob.size > 20000, g.blob.size + ' bytes');
      const head = new Uint8Array(await g.blob.slice(0, 4).arrayBuffer());
      ok('docx é ZIP', head[0] === 0x50 && head[1] === 0x4b);
      out.ref = g;
      const gh = await App.Docx.gerar(pH, ctxH);
      ok('docx gerado (híbrido)', gh.blob.size > 20000, gh.blob.size + ' bytes');
      out.hib = gh;
    } catch (e) {
      ok('docx gerado', false, e && e.stack || String(e));
    }
    try {
      const gP = await App.Docx.gerar(p, ctxP);
      const pdfP = await App.Pdf.gerar(p, ctxP);
      ok('projetos: Word e PDF gerados com as fotos', gP.blob.size > 30000 && new TextDecoder().decode(await pdfP.blob.slice(0, 5).arrayBuffer()) === '%PDF-',
        gP.blob.size + ' / ' + pdfP.blob.size + ' bytes');
      out.pdfProjetos = pdfP;
    } catch (e) {
      ok('projetos: Word e PDF gerados', false, e && e.stack || String(e));
    }
    try {
      const pdf = await App.Pdf.gerar(p, ctx);
      const head = new TextDecoder().decode(await pdf.blob.slice(0, 5).arrayBuffer());
      ok('pdf gerado (referência)', head === '%PDF-' && pdf.blob.size > 20000, pdf.blob.size + ' bytes');
      ok('pdf com fonte Arimo (métrica Arial)', pdf.fonteOk, pdf.fonteOk ? 'Arimo' : 'Helvetica (sem internet?)');
      igual('nome do pdf', pdf.nome, 'Proposta_Solar_ClienteExemplo_20260929.pdf');
      out.pdfRef = pdf;
      const pdfH = await App.Pdf.gerar(pH, ctxH);
      ok('pdf gerado (híbrido)', pdfH.blob.size > 20000, pdfH.blob.size + ' bytes');
      out.pdfHib = pdfH;
    } catch (e) {
      ok('pdf gerado', false, e && e.stack || String(e));
    }
    return out;
  }

  // ---------------------------------------------------------------- modelo do documento: cores de fundo válidas
  [['referência', p, ctx, r], ['híbrido', pH, ctxH, rH]].forEach(function (c) {
    const m = App.Documento.montar(c[1], c[3], c[2], c[2].clientes[0], { w: 1400, h: 752 });
    const invalidos = [];
    (function andar(nos) {
      (nos || []).forEach(function (n) {
        if (n.tipo === 'tc' && n.o.fill != null && !/^[0-9A-F]{6}$/.test(String(n.o.fill))) invalidos.push(String(n.o.fill).slice(0, 30));
        andar(n.filhos); andar(n.linhas); andar(n.celulas);
      });
    })(m.corpo.concat(m.cabecalho, m.rodape));
    ok('cores de fundo das células válidas (' + c[0] + ')', !invalidos.length, invalidos.slice(0, 3).join(' | '));
  });
  [['contrato', mK], ['avulsa', mAv]].forEach(function (c) {
    const invalidos = [];
    (function andar(nos) {
      (nos || []).forEach(function (n) {
        if (n.tipo === 'tc' && n.o.fill != null && !/^[0-9A-F]{6}$/.test(String(n.o.fill))) invalidos.push(String(n.o.fill).slice(0, 30));
        andar(n.filhos); andar(n.linhas); andar(n.celulas);
      });
    })(c[1].corpo.concat(c[1].cabecalho, c[1].rodape));
    ok('cores de fundo das células válidas (' + c[0] + ')', !invalidos.length, invalidos.slice(0, 3).join(' | '));
  });

  // ---------------------------------------------------------------- instalações (gestão da obra)
  (function () {
    const I = App.Instalacao;
    igual('instalações: prazo do cronograma em dias', [I.prazoDias('5 dias úteis'), I.prazoDias('15–30 dias úteis'), I.prazoDias('1 dia'), I.prazoDias('30–60 dias (Energisa MS)'), I.prazoDias('Após aprovação')]
      .map(function (x) { return x ? x.dias + (x.uteis ? 'u' : 'c') : '—'; }).join(','), '5u,30u,1c,60c,—');
    igual('instalações: dias úteis pulam o fim de semana (sex + 1 útil = seg)', I.somarDias('2026-10-30', 1, true), '2026-11-02');
    igual('instalações: dias corridos', I.somarDias('2026-10-30', 3, false), '2026-11-02');
    const ctxI = U.clone(ctx); ctxI.clientes[0].telefone = '(67) 99999-0000';
    const pI = Object.assign(U.clone(p), { id: 'prop-teste', numero: 'GE-20260929-012', status: 'aprovada' });
    const inst = I.deProposta(pI, ctxI);
    ok('instalações: criada da proposta com cliente, telefone, sistema e valor', inst.propostaId === 'prop-teste' && inst.clienteNome === ctxI.clientes[0].nome &&
      inst.telefone === '(67) 99999-0000' && Math.abs(inst.kwp - r.kwp) < 1e-9 && Math.abs(inst.valor - r.total) < 1e-6 && /kWp — On-Grid$/.test(inst.titulo), inst.titulo);
    ok('instalações: equipamentos e números para o portfólio', /^9 × .* \(625 Wp\)$/.test(inst.equipamentos.modulos) && !!inst.equipamentos.inversor && inst.geracaoMes > 0 && inst.reducaoPct > 0 && inst.segmento === 'residencial',
      JSON.stringify(inst.equipamentos));
    igual('instalações: etapas do cronograma com o nome da concessionária', inst.etapas.map(function (e) { return e.titulo; }).join(' | '),
      D.textos.cronograma.map(function (c) { return c.etapa.replace(/\{concessionaria\}/g, r.concessionaria.nome); }).join(' | '));
    ok('instalações: previsões em sequência a partir do início', inst.etapas.every(function (e, k) { return e.previsto && (k === 0 || e.previsto >= inst.etapas[k - 1].previsto); }) &&
      inst.etapas[0].previsto === I.somarDias(inst.inicioPrevisto, 5, true));
    ok('instalações: etapa sem prazo em dias fica na data da anterior', inst.etapas[5].previsto === inst.etapas[4].previsto);
    igual('instalações: nova = a iniciar, 0 de 6', I.status(inst) + ' ' + I.progresso(inst).feitas + '/' + I.progresso(inst).total, 'iniciar 0/6');
    ok('instalações: histórico registra a criação', inst.historico.length === 1 && /proposta GE-20260929-012/.test(inst.historico[0].texto));
    // avanço das etapas
    I.mudarEtapa(inst, inst.etapas[0], 'andamento', '2026-11-03');
    ok('instalações: iniciar etapa marca a data e a situação vai a em andamento', inst.etapas[0].iniciadoEm === '2026-11-03' && I.status(inst) === 'andamento' && I.etapaAtual(inst) === inst.etapas[0]);
    I.mudarEtapa(inst, inst.etapas[0], 'concluida', '2026-11-05');
    ok('instalações: concluir etapa marca a data, conta no progresso e passa para a próxima', inst.etapas[0].concluidoEm === '2026-11-05' && I.progresso(inst).feitas === 1 &&
      I.etapaAtual(inst) === inst.etapas[1] && /Etapa 1 — .*: concluída\./.test(inst.historico[0].texto));
    ok('instalações: previsões seguintes recontadas a partir da conclusão real', inst.etapas[1].previsto === I.somarDias('2026-11-05', 30, true));
    I.mudarEtapa(inst, inst.etapas[0], 'andamento', '2026-11-06');
    ok('instalações: reabrir etapa limpa a conclusão e registra', inst.etapas[0].concluidoEm === '' && /reaberta/.test(inst.historico[0].texto));
    ok('instalações: etapa vencida aparece como atrasada', I.atrasadas(inst, '2099-01-01').length === inst.etapas.length && I.atrasadas(inst, '2000-01-01').length === 0);
    inst.etapas.forEach(function (e) { I.mudarEtapa(inst, e, 'concluida', '2026-12-10'); });
    ok('instalações: todas as etapas concluídas = pronta para concluir (só o botão conclui), sem atrasos', I.status(inst) === 'andamento' && I.prontaParaConcluir(inst) &&
      I.atrasadas(inst, '2099-01-01').length === 0 && I.previsaoConclusao(inst) === '2026-12-10' && I.dataConclusao(inst) === '');
    inst.situacao = 'pausada'; const stP = I.status(inst); inst.situacao = 'cancelada'; const stC = I.status(inst); inst.situacao = 'ativa';
    igual('instalações: obra pausada e cancelada', stP + ',' + stC, 'pausada,cancelada');
    const proj = I.paraProjeto(inst);
    ok('instalações: concluída vira ficha de Projetos realizados (sem o nome do cliente)', proj.conclusao === '12/2026' && proj.potenciaKwp === inst.kwp && proj.modulos === inst.equipamentos.modulos &&
      proj.tipoSistema === 'ongrid' && proj.titulo.indexOf(inst.clienteNome) < 0 && !proj.foto1 && proj.exibir === true, JSON.stringify(proj).slice(0, 160));
    const branca = I.nova(ctxI);
    ok('instalações: em branco já traz as etapas do cronograma e o responsável', branca.etapas.length === D.textos.cronograma.length && branca.responsavel === ctxI.empresa.responsavel && !branca.propostaId);
    // checklist em três grupos e equipamentos instalados
    const inst2 = I.deProposta(pI, ctxI);
    igual('checklist: três grupos com os itens padrão', inst2.checklistInstalacao.map(function (g) { return g.titulo + ':' + g.itens.length + (g.naoSeAplica ? ' NA' : ''); }).join(' | '),
      'Estrutura de fixação e módulos:' + D.textos.checklistEstrutura.length + ' | String box:' + D.textos.checklistStringBox.length + ' | Inversor:' + D.textos.checklistInversor.length);
    ok('checklist: com microinversores a string box começa como "não se aplica"', I.checklistPadrao(D.textos, true)[1].naoSeAplica === true && I.checklistPadrao(D.textos, false)[1].naoSeAplica === false);
    const g0 = inst2.checklistInstalacao[0];
    g0.itens.forEach(function (it, k) { if (k < g0.itens.length - 1) I.marcarItem(inst2, g0, it, true); });
    const hAntes = inst2.historico.length;
    I.marcarItem(inst2, g0, g0.itens[g0.itens.length - 1], true);
    ok('checklist: grupo completo entra no histórico', inst2.historico.length === hAntes + 1 && /Checklist "Estrutura de fixação e módulos" concluído/.test(inst2.historico[0].texto));
    const pc0 = I.progressoChecklist(inst2);
    inst2.checklistInstalacao[1].naoSeAplica = true;
    const pc1 = I.progressoChecklist(inst2);
    ok('checklist: progresso ignora grupo que não se aplica', pc0.feitos === g0.itens.length && pc1.total === pc0.total - inst2.checklistInstalacao[1].itens.length, JSON.stringify([pc0, pc1]));
    ok('equipamentos instalados: marca, modelo, potência e quantidade da proposta', inst2.placas.modulo.marca === r.modulo.fabricante && inst2.placas.modulo.modelo === r.modulo.modelo &&
      Number(inst2.placas.modulo.potencia) === 625 && Number(inst2.placas.modulo.quantidade) === 9 && inst2.placas.inversor.marca === r.inversor.fabricante && inst2.placas.inversor.modelo === r.inversor.modelo &&
      Array.isArray(inst2.placas.modulo.fotos) && Array.isArray(inst2.placas.inversor.fotos), JSON.stringify(inst2.placas));
    ok('equipamentos instalados: vêm ligados ao cadastro (equipamento da proposta)', inst2.placas.modulo.equipamentoId === r.modulo.id && inst2.placas.inversor.equipamentoId === r.inversor.id);
    const listaMod = I.opcoesCadastro(ctxI.equipamentos, 'modulo'), listaInv = I.opcoesCadastro(ctxI.equipamentos, 'inversor');
    ok('equipamentos instalados: lista do cadastro por tipo (módulos; inversores, micros e híbridos)', listaMod.length > 0 && listaMod.every(function (e) { return e.tipo === 'modulo'; }) &&
      listaInv.length > 0 && listaInv.every(function (e) { return ['inversor', 'micro', 'hibrido'].indexOf(e.tipo) >= 0; }) && listaMod.some(function (e) { return e.id === r.modulo.id; }));
    const plTeste = { equipamentoId: r.modulo.id, marca: 'A', modelo: 'B', potencia: 1 };
    I.placaDoCadastro(plTeste, null);
    ok('equipamentos instalados: "não está no cadastro" mantém o que foi digitado', plTeste.equipamentoId === '' && plTeste.marca === 'A' && plTeste.modelo === 'B');
    const outro = listaMod.find(function (e) { return e.id !== r.modulo.id; }) || listaMod[0];
    I.placaDoCadastro(plTeste, outro);
    ok('equipamentos instalados: escolher da lista preenche marca, modelo e potência', plTeste.equipamentoId === outro.id && plTeste.marca === (outro.fabricante || '') && plTeste.modelo === outro.modelo && plTeste.potencia === outro.potencia);
    const digitada = { equipamentoId: '', marca: String(r.modulo.fabricante || '').toUpperCase(), modelo: '  ' + r.modulo.modelo + ' ', potencia: '' };
    I.vincularCadastro(digitada, ctxI.equipamentos, 'modulo');
    ok('equipamentos instalados: marca e modelo digitados iguais aos do cadastro ficam ligados a ele', digitada.equipamentoId === r.modulo.id);
    const inst3 = I.nova(ctxI);
    inst3.placas.modulo.serie = 'LOTE-1'; inst3.placas.modulo.fotos = ['foto-x']; inst3.placas.inversor.serie = 'SN9';
    ok('equipamentos instalados: puxar da proposta mantém nº de série e fotos', I.placasDaProposta(inst3, pI, ctxI) && inst3.placas.modulo.modelo === r.modulo.modelo && Number(inst3.placas.modulo.quantidade) === 9 &&
      inst3.placas.inversor.modelo === r.inversor.modelo && inst3.placas.modulo.serie === 'LOTE-1' && inst3.placas.modulo.fotos[0] === 'foto-x' && inst3.placas.inversor.serie === 'SN9');
    inst2.placas.modulo.marca = 'Marca X'; inst2.placas.modulo.modelo = 'MX-610'; inst2.placas.modulo.potencia = 610; inst2.placas.modulo.quantidade = 10;
    igual('equipamentos instalados: portfólio usa o que foi instalado', I.paraProjeto(inst2).modulos, '10 × Marca X MX-610 (610 Wp)');
    // dados da proposta na instalação: preenchidos e travados; o administrador edita (↺ restaurar e histórico)
    (function () {
      const ctxP = U.clone(ctxI);
      Object.assign(ctxP.clientes[0], { email: 'cliente@exemplo.com', documento: '000.000.000-00', cep: '79000-000' });
      const pP = Object.assign(U.clone(pI), { id: 'prop-orig', vendedor: { email: 'v@exemplo.com', nome: 'Vendedor Teste' }, ligacao: 'tri', tensao: '220/380 V' });
      const rP = App.Calc.calcular(U.clone(pP), ctxP);
      const iP = I.deProposta(pP, ctxP);
      ok('instalação ← proposta: e-mail, CPF/CNPJ, CEP, vendedor, classe, ligação, tensão, consumo e monitoramento', iP.email === 'cliente@exemplo.com' && iP.documento === '000.000.000-00' &&
        iP.cep === (pP.enderecoInstalacao ? '' : '79000-000') && iP.vendedor === 'Vendedor Teste' && iP.classe.indexOf(rP.classe) === 0 && iP.ligacaoUC === 'tri' && iP.tensao === '220/380 V' &&
        iP.consumoMes === U.round(rP.consumoMedio, 0) && iP.consumoMes > 0 && iP.monitoramento === rP.monitoramento,
        JSON.stringify([iP.cep, iP.classe, iP.ligacaoUC, iP.tensao, iP.consumoMes, iP.monitoramento]));
      const iA = I.deProposta(Object.assign(U.clone(pP), { modalidade: 'verde', subgrupo: 'A4', consumoPonta: 1500, consumoForaPonta: 13500, demandaContratada: 60 }), ctxP);
      igual('instalação ← proposta: grupo A com subgrupo e modalidade', iA.classe, 'Grupo A — A4 — modalidade verde');
      ok('instalação ← proposta: off-grid sem classe nem ligação da UC', (function () { const o = I.deProposta(Object.assign(U.clone(pP), { tipoSistema: 'offgrid' }), ctxP); return o.classe === '' && o.ligacaoUC === ''; })());
      const o = iP.origemProposta;
      ok('origem: guarda os valores da proposta; os preenchidos ficam "da proposta", os vazios ficam livres', !!o && o.propostaId === 'prop-orig' && o.numero === pP.numero &&
        o.valores.telefone === '(67) 99999-0000' && I.vindoDaProposta(iP, 'telefone') && I.vindoDaProposta(iP, 'placas.modulo.modelo') && I.vindoDaProposta(iP, 'valor') &&
        !I.vindoDaProposta(iP, 'uc') && !I.vindoDaProposta(iP, 'kwh') && !I.vindoDaProposta(iP, 'responsavel') && I.camposEditados(iP).length === 0);
      ok('origem: comparação (número com vírgula, espaços nas pontas, vazio = 0 só entre números)', I.mesmoValor(6, '6,0') && I.mesmoValor(' abc ', 'abc') && I.mesmoValor('', 0) && I.mesmoValor(0, '') &&
        !I.mesmoValor('', 'x') && !I.mesmoValor(5, '') && !I.mesmoValor('a', 'b') && I.mesmoValor(null, ''));
      const antes = U.clone(iP);
      iP.telefone = '(67) 98888-1111'; iP.valor = iP.valor + 500; iP.uc = '123456'; iP.responsavel = 'Outro';
      const ed = I.camposEditados(iP);
      ok('origem: campos alterados com o valor da proposta e o atual (valor marcado como restrito)', ed.length === 2 && ed[0].k === 'telefone' && ed[0].proposta === '(67) 99999-0000' &&
        ed[0].atual === '(67) 98888-1111' && ed[1].k === 'valor' && ed[1].valores === true && ed[0].valores === false, JSON.stringify(ed));
      igual('origem: histórico lista só os campos da proposta alterados, sem os valores', I.mudancasProposta(antes, iP).join(', '), 'Telefone, Valor da obra');
      ok('origem: ↺ volta o campo ao valor da proposta', I.restaurarCampo(iP, 'telefone') && iP.telefone === '(67) 99999-0000' && I.camposEditados(iP).length === 1 && !I.restaurarCampo(iP, 'uc'));
      // obra gravada antes destes campos: completa só os vazios
      const velho = I.nova(ctxP);
      Object.assign(velho, { propostaId: 'prop-orig', propostaNumero: pP.numero, titulo: 'Obra antiga', telefone: '(67) 97777-2222' });
      velho.origemProposta = null;
      const feitos = I.completarDaProposta(velho, pP, ctxP);
      const kEd = I.camposEditados(velho).map(function (x) { return x.k; });
      ok('obra antiga: completa os campos vazios pela proposta e mantém o que já estava preenchido', velho.titulo === 'Obra antiga' && velho.telefone === '(67) 97777-2222' &&
        velho.email === 'cliente@exemplo.com' && velho.clienteId === pP.clienteId && velho.clienteNome === ctxP.clientes[0].nome && Math.abs(velho.kwp - rP.kwp) < 1e-9 &&
        velho.placas.modulo.modelo === rP.modulo.modelo && Number(velho.placas.inversor.quantidade) === rP.nInversores && feitos.indexOf('E-mail') >= 0 && feitos.indexOf('Telefone') < 0, JSON.stringify(feitos));
      ok('obra antiga: o que difere da proposta aparece como alterado', kEd.indexOf('titulo') >= 0 && kEd.indexOf('telefone') >= 0 && kEd.indexOf('email') < 0 && !!velho.origemProposta, kEd.join(','));
      const velho2 = I.nova(ctxP);
      Object.assign(velho2, { propostaId: 'prop-orig' });
      Object.assign(velho2.placas.modulo, { marca: 'Outra', modelo: 'OUT-500' });
      I.completarDaProposta(velho2, pP, ctxP);
      ok('obra antiga: módulo trocado à mão não recebe potência nem quantidade do módulo da proposta', velho2.placas.modulo.modelo === 'OUT-500' && !velho2.placas.modulo.potencia &&
        !velho2.placas.modulo.quantidade && velho2.placas.inversor.modelo === rP.inversor.modelo, JSON.stringify(velho2.placas.modulo));
      ok('origem: sem proposta, nada a completar', I.completarDaProposta(I.nova(ctxP), null, ctxP).length === 0);
      const txUC = textoModelo(App.Relatorios.montarInstalacao(iP, Object.assign({}, ctxP, { instalacoes: [], ordens: [] }), { logo: { w: 1400, h: 752 }, imagens: {}, dims: {}, legendas: {} })).join('\n');
      ok('PDF da instalação: CPF/CNPJ, CEP, unidade consumidora, classe, ligação/tensão, consumo, geração e monitoramento', ['CPF / CNPJ', '000.000.000-00', 'Unidade consumidora',
        'Classe / grupo tarifário', 'Trifásica — 220/380 V', 'kWh/mês', 'Geração média prevista', 'Monitoramento'].every(function (x) { return txUC.indexOf(x) >= 0; }),
        ['CPF / CNPJ', '000.000.000-00', 'Unidade consumidora', 'Classe / grupo tarifário', 'Trifásica — 220/380 V', 'kWh/mês', 'Geração média prevista', 'Monitoramento'].filter(function (x) { return txUC.indexOf(x) < 0; }));
    })();
    // ordens de serviço
    const Ord = App.Ordem;
    inst2.id = 'inst-teste';
    const os = Ord.nova(ctxI, inst2);
    ok('OS: ligada à instalação traz cliente, telefone e endereço', os.instalacaoId === 'inst-teste' && os.clienteNome === inst2.clienteNome && os.telefone === '(67) 99999-0000' &&
      os.endereco === inst2.endereco && os.status === 'aberta' && os.responsavel === ctxI.empresa.responsavel);
    ok('OS: numeração própria OS-AAAA-NNNN, separada da das propostas', /^OS-2026-\d{4}$/.test(App.Store.proximoNumero('2026-10-29', 'os').numero) && !/^OS-/.test(App.Store.proximoNumero('2026-10-29').numero));
    os.agendadaPara = '2026-11-10';
    ok('OS: agendada vencida aparece como atrasada', Ord.atrasada(os, '2026-11-11') && !Ord.atrasada(os, '2026-11-10'));
    Ord.mudarStatus(os, 'concluida', '2026-11-12');
    ok('OS: concluir marca a data e deixa de estar em aberto', os.concluidaEm === '2026-11-12' && !Ord.aberta(os) && !Ord.atrasada(os, '2027-01-01'));
    Ord.mudarStatus(os, 'aberta');
    ok('OS: reabrir limpa a conclusão', os.concluidaEm === '' && Ord.aberta(os));
    igual('OS: tipos de serviço', Ord.TIPOS.map(function (t) { return t.id; }).join(','), 'preventiva,corretiva,preditiva,limpeza,visita,garantia,vistoria,ampliacao,pendencia,outro');
    // assinaturas e PDFs da execução
    ok('assinatura: OS e instalação nascem com cliente e técnico em branco', ['cliente', 'tecnico'].every(function (k) { return os.assinaturas[k] && os.assinaturas[k].fotoId === '' && inst2.assinaturas[k] && inst2.assinaturas[k].fotoId === ''; }));
    ok('assinatura: termos de aceite padrão', /executados pela \{empresaCurta\}/.test(D.textos.termoOS) && /instalado e em funcionamento/.test(D.textos.termoInstalacao));
    igual('assinatura: data e hora por extenso curto', App.Assinatura.dataHora('2026-10-29T14:05:00'), '29/10/2026 às 14:05');
    const recVazio = { logo: { w: 1400, h: 752 }, imagens: {}, dims: {}, legendas: {} };
    const ctxRel = Object.assign({}, ctxI, { instalacoes: [inst2], ordens: [Object.assign({}, os, { id: 'os1', numero: 'OS-20261029-001' })] });
    const osPdf = Object.assign({}, os, { numero: 'OS-20261029-001', descricao: 'Inversor desligando', servico: 'Conector refeito', materiais: [{ descricao: 'MC4', qtd: '2' }] });
    const txOS = textoModelo(App.Relatorios.montarOS(osPdf, ctxRel, recVazio)).join('\n');
    ok('PDF da OS: faixa, cliente, atendimento, solicitação, serviço, materiais, termo e assinaturas', ['ORDEM DE SERVIÇO', 'OS-20261029-001', 'Cliente e local do atendimento', inst2.clienteNome, 'Atendimento',
      'Solicitação / problema relatado', 'Inversor desligando', 'Serviço executado', 'Conector refeito', 'Materiais utilizados', 'Aceite e assinaturas', 'Data: ____/____/________', 'Cliente'].every(function (x) { return txOS.indexOf(x) >= 0; }) &&
      txOS.indexOf('{empresaCurta}') < 0 && txOS.indexOf(ctxI.empresa.nomeCurto || ctxI.empresa.razao) >= 0, txOS.slice(0, 200));
    const txRel = textoModelo(App.Relatorios.montarInstalacao(inst2, ctxRel, recVazio)).join('\n');
    ok('PDF da instalação: obra, sistema, equipamentos, etapas, checklist, ordens de serviço e termo', ['RELATÓRIO DE INSTALAÇÃO', 'Cliente e obra', 'Sistema instalado', 'Marca X MX-610', 'Etapas da instalação',
      'Checklist da instalação', 'Estrutura de fixação e módulos', 'não se aplica', 'Ordens de serviço', 'OS-20261029-001', 'Termo de entrega e aceite'].every(function (x) { return txRel.indexOf(x) >= 0; }), txRel.slice(0, 200));
    ok('instalações: coleções sincronizadas e no backup', ['instalacoes', 'ordens'].every(function (c) { return App.Store.COLECOES.indexOf(c) >= 0 && Array.isArray(App.Store.exportar().colecoes[c]); }));
  })();

  // ---------------------------------------------------------------- CRM Solar: indicadores do dashboard
  (function () {
    const K = App.Crm;
    igual('CRM: período deste mês e o anterior de mesma duração', JSON.stringify(K.intervalo('mes', '2026-10-30')), JSON.stringify({ ini: '2026-10-01', fim: '2026-10-30', iniAnt: '2026-09-01', fimAnt: '2026-09-30' }));
    igual('CRM: últimos 3 meses começam no 1º dia de 2 meses atrás', K.intervalo('3m', '2026-10-30').ini, '2026-08-01');
    igual('CRM: este ano', K.intervalo('ano', '2026-10-30').ini, '2026-01-01');
    ok('CRM: "tudo" sem período anterior', K.intervalo('tudo', '2026-10-30').iniAnt === null);
    igual('painel: "este mês" compara com os mesmos dias do mês anterior (e fevereiro curto)', [K.intervalo('mes', '2026-11-05').iniAnt + '~' + K.intervalo('mes', '2026-11-05').fimAnt, K.intervalo('mes', '2026-03-31').fimAnt].join('|'), '2026-10-01~2026-10-05|2026-02-28');
    igual('painel: "este ano" compara com o mesmo período do ano anterior', K.intervalo('ano', '2026-11-05').iniAnt + '~' + K.intervalo('ano', '2026-11-05').fimAnt, '2025-01-01~2025-11-05');
    igual('painel: mês escolhido na matriz (o anterior é o mês de antes; o mês atual vai até hoje)', [JSON.stringify(K.intervalo('m:2026-08', '2026-11-05')), K.intervalo('m:2026-11', '2026-11-05').fim, K.rotuloMes('2026-08')].join('|'),
      '{"ini":"2026-08-01","fim":"2026-08-31","iniAnt":"2026-07-01","fimAnt":"2026-07-31","mes":"2026-08"}|2026-11-05|ago/26');
    (function () {
      const pp = [
        { id: 'a', status: 'aprovada', data: '2026-10-02', aprovadaEm: '2026-10-05', tipoSistema: 'ongrid', cidade: 'Corumbá', vendedor: { nome: 'Ana' }, resumo: { total: 30000, kwp: 10 } },
        { id: 'b', status: 'aprovada', data: '2026-11-01', aprovadaEm: '2026-11-03', tipoSistema: 'hibrido', cidade: 'Ladário', vendedor: { nome: 'Bruno' }, resumo: { total: 50000, kwp: 8 } },
        { id: 'c', status: 'recusada', data: '2026-10-03', recusadaEm: '2026-10-09', tipoSistema: 'ongrid', cidade: 'Corumbá', vendedor: { nome: 'Ana' }, resumo: { total: 20000 } },
        { id: 'd', status: 'negociacao', data: '2026-11-02', tipoSistema: 'ongrid', cidade: 'Miranda', vendedor: { email: 'c@x' }, resumo: { total: 15000 } },
        { id: 'e', status: 'rascunho', data: '2026-11-04', tipoSistema: 'bess', cidade: 'Corumbá', resumo: { total: 90000 } }];
      igual('painel: segmentações por vendedor, tipo e cidade', [K.filtrar(pp, { vendedor: 'Ana' }).length, K.filtrar(pp, { tipo: 'ongrid' }).length, K.filtrar(pp, { cidade: 'Corumbá' }, function (p) { return p.cidade; }).length,
        K.filtrar(pp, { vendedor: 'c@x', tipo: 'ongrid' }).length, K.vendedorDe(pp[4])].join('|'), '2|3|3|1|');
      const di = K.indicadores({ propostas: pp, cidadeDe: function (p) { return p.cidade; } }, 'mes', '2026-11-05');
      igual('painel: funil acumulado (aprovada passou por enviada e negociação; recusada, por enviada)', di.funilAcum.map(function (e) { return e.label + ':' + e.n; }).join(','), 'Emitidas:3,Enviadas:2,Em negociação:2,Aprovadas:1');
      igual('painel: comparativos com o mesmo período do mês anterior (emitidas, vendido, ticket)', [di.emitidas, di.emitidasAnt, di.vendido, di.vendidoAnt, di.ticket, di.ticketAnt].join('|'), '3|2|50000|30000|50000|30000');
      const m = di.porMes.slice(-2);
      igual('painel: matriz por mês (emitidas, vendas, recusas e conversão)', m.map(function (x) { return x.rot + ':' + x.emitidas + '/' + x.n + '/' + x.recusas + '/' + (x.conversao == null ? '-' : x.conversao); }).join(' '), 'out/26:2/1/1/0.5 nov/26:3/1/0/1');
      igual('painel: 12 meses por cidade e por tipo; vendedores no período', [di.porCidade12.map(function (c) { return c.label + '=' + c.valor; }).join(','), di.porTipo12.map(function (t) { return t.id + '=' + t.valor; }).join(','), di.porVendedor.map(function (v) { return v.label; }).join(',')].join(' | '),
        'Ladário=50000,Corumbá=30000 | ongrid=30000,hibrido=50000,offgrid=0,bess=0 | Bruno');
      const ag = K.agrupar([1, 2, 3, 4, 5, 6, 7].map(function (i) { return { cidade: 'C' + i, resumo: { total: i * 1000 } }; }), function (p) { return p.cidade; }, 5, 'Outras');
      igual('painel: ranking com "Outras" além dos 5 maiores', ag.map(function (x) { return x.label + '=' + x.valor; }).join(','), 'C7=7000,C6=6000,C5=5000,C4=4000,Outras=6000');
    })();
    const pp = { status: 'enviada', data: '2026-10-01' };
    K.mudarStatus(pp, 'aprovada', '2026-10-20');
    ok('CRM: aprovar registra a data da aprovação e da mudança', pp.status === 'aprovada' && pp.aprovadaEm === '2026-10-20' && pp.statusEm === '2026-10-20');
    K.mudarStatus(pp, 'negociacao', '2026-10-25'); K.mudarStatus(pp, 'aprovada', '2026-10-28');
    ok('CRM: reaprovar mantém a primeira data de aprovação', pp.aprovadaEm === '2026-10-20' && pp.statusEm === '2026-10-28');
    igual('CRM: venda antiga (sem data de aprovação) conta pela emissão', K.dataVenda({ data: '2026-05-03' }), '2026-05-03');
    const pr = function (o) { return Object.assign({ tipoSistema: 'ongrid', validadeDias: 5 }, o); };
    const lista = [
      pr({ status: 'aprovada', data: '2026-10-02', aprovadaEm: '2026-10-10', resumo: { total: 20000, kwp: 8 } }),
      pr({ status: 'aprovada', data: '2026-09-20', aprovadaEm: '2026-10-05', tipoSistema: 'hibrido', resumo: { total: 40000, kwp: 6 } }),
      pr({ status: 'aprovada', data: '2026-09-02', aprovadaEm: '2026-09-15', resumo: { total: 30000, kwp: 10 } }),
      pr({ status: 'recusada', data: '2026-10-03', recusadaEm: '2026-10-12', resumo: { total: 15000 } }),
      pr({ status: 'enviada', data: '2026-10-01', statusEm: '2026-10-01', resumo: { total: 12000 } }),
      pr({ status: 'negociacao', data: '2026-10-27', statusEm: '2026-10-27', resumo: { total: 18000 } }),
      pr({ status: 'rascunho', data: '2026-10-29', resumo: { total: 9000 } })
    ];
    const d = K.indicadores({ propostas: lista, instalacoes: [], ordens: [], validadePadrao: 5 }, 'mes', '2026-10-30');
    ok('CRM: vendido no mês, nº de vendas, kWp e ticket médio', d.vendido === 60000 && d.nVendas === 2 && d.kwpVendido === 14 && d.ticket === 30000, JSON.stringify([d.vendido, d.nVendas, d.kwpVendido, d.ticket]));
    ok('CRM: variação contra o mês anterior', d.vendidoAnt === 30000);
    ok('CRM: conversão = aprovadas ÷ decididas no período', Math.abs(d.conversao - 2 / 3) < 1e-9 && d.decididas === 3);
    ok('CRM: emitidas no período e em aberto agora', d.emitidas === 5 && d.abertas.n === 3 && d.abertas.valor === 39000, JSON.stringify([d.emitidas, d.abertas]));
    igual('CRM: funil das emitidas no período', d.funil.map(function (e) { return e.id + ':' + e.n; }).join(',') + ',recusada:' + d.funilRecusadas.n, 'rascunho:1,enviada:1,negociacao:1,aprovada:1,recusada:1');
    ok('CRM: vendas por mês (12 meses) com os meses do período marcados', d.porMes.length === 12 && d.porMes[11].mes === '2026-10' && d.porMes[11].valor === 60000 && d.porMes[11].noPeriodo && d.porMes[10].valor === 30000 && !d.porMes[10].noPeriodo);
    igual('CRM: vendas do período por tipo', d.porTipo.map(function (t) { return t.id + ':' + t.valor; }).join(','), 'ongrid:20000,hibrido:40000,offgrid:0,bess:0');
    igual('CRM: acompanhar — validade vencida primeiro, depois a que vence em até 3 dias', d.acompanhar.map(function (x) { return x.motivo; }).join(' | '), 'Validade vencida há 24 dias | Vence em 2 dias');
    const d12 = K.indicadores({ propostas: lista }, '12m', '2026-10-30');
    ok('CRM: 12 meses somam todas as vendas', d12.vendido === 90000 && d12.porMes.every(function (m) { return m.noPeriodo; }));
  })();

  // ---------------------------------------------------------------- numeração automática (somente leitura do armazenamento)
  const num = App.Store.proximoNumero('2026-09-29');
  ok('número automático sequencial por ano: PREFIXO-AAAA-NNNN', /^[A-Z0-9]+-2026-\d{4}$/.test(num.numero) && num.chave === 'ANO:2026', num.numero);
  const S0 = App.Store;
  igual('numeração: os quatro formatos', ['ano', 'anoBarra', 'continuo', 'dia'].map(function (f) { return S0.formatarNumero('GE', f, '20261121', 7); }).join(' | '),
    'GE-2026-0007 | GE-0007/2026 | GE-00007 | GE-20261121-007');
  ok('numeração: o formato antigo (por dia) continua disponível', /^OS-20261029-\d{3}$/.test(S0.proximoNumero('2026-10-29', 'os', { formato: 'dia' }).numero));
  ok('numeração: contínua com chave própria por tipo', S0.proximoNumero('2026-10-29', 'contrato', { formato: 'continuo' }).chave === 'CT:SEQ' && /^[A-Z0-9]+-\d{5}$/.test(S0.proximoNumero('2026-10-29', 'contrato', { formato: 'continuo' }).numero));

  // ---------------------------------------------------------------- proposta amigável: seções novas
  (function () {
    const m = App.Documento.montar(p, r, ctx, ctx.clientes[0], { w: 1400, h: 752 });
    const tx = textoModelo(m), txt = tx.join('\n'), f = r.fin, a1 = f.anos[0];
    ok('capa: manchete com a redução da conta', /^conta de luz \d+% menor$/m.test(txt) && txt.indexOf('Energia do sol,') >= 0);
    ok('resumo: investimento, economia no 1º ano, retorno e economia em 25 anos', ['Investimento', 'Economia no 1º ano', 'O investimento volta em', 'Economia em 25 anos', U.brl(r.total), U.anosMeses(f.paybackSimples)]
      .every(function (x) { return txt.indexOf(x) >= 0; }));
    ok('seu investimento: sem as barras da conta e sem "o que você recebe"', ['Sua proposta em uma página', 'Sua conta de luz por mês', 'O que você recebe'].every(function (x) { return txt.indexOf(x) < 0; }));
    ok('seu investimento: depois de "seu sistema" e antes de "o que está incluso", com como pagar e a validade', txt.indexOf('Seu investimento') > txt.indexOf('Seu sistema solar') &&
      txt.indexOf('Como pagar') > txt.indexOf('Seu investimento') && txt.indexOf('Como pagar') < txt.indexOf('O que está incluso') &&
      txt.indexOf('Proposta válida até') > txt.indexOf('Seu investimento') && txt.indexOf('Proposta válida até') < txt.indexOf('O que está incluso'));
    // como pagar: todas as opções em cartões
    const pgs = r.pagamentos;
    ok('resumo: todas as opções de pagamento em cartões, com a nota de pagamento', pgs.length >= 3 && pgs.every(function (pg) {
      return txt.indexOf(pg.label.split(' — ')[0]) >= 0 && (pg.prazo === '1x' ? tx.indexOf(U.brl(pg.total)) >= 0 : tx.indexOf(parseInt(pg.prazo, 10) + ' × ' + U.brl(pg.parcela)) >= 0);
    }) && txt.indexOf('melhor preço') >= 0 && txt.indexOf(D.textos.notaPagamento) >= 0 && txt.indexOf('Sobra no mês') < 0);
    ok('resumo: total pago e aviso quando a parcela cabe na economia do mês', pgs.filter(function (pg) { return pg.prazo !== '1x' && Math.abs(pg.total - r.total) >= 1; })
      .every(function (pg) { return txt.indexOf('total ' + U.brl(pg.total)) >= 0; }) &&
      (txt.match(/parcela menor que a economia do mês/g) || []).length === pgs.filter(function (pg) { return pg.prazo !== '1x' && f.economiaMes1 > pg.parcela; }).length);
    ok('como funciona: ilustração e 5 passos', !!m.imagens.comoFunciona && txt.indexOf('Painéis no telhado captam a luz do sol') >= 0 && txt.indexOf('À noite e em dias nublados você usa a rede') >= 0);
    ok('benefícios personalizados com os números do cliente', txt.indexOf('Por que vale a pena para você') >= 0 && new RegExp('De R\\$ [\\d.]+ para cerca de R\\$ [\\d.]+ por mês').test(txt));
    ok('seu sistema: faixa de indicadores, gráfico e equipamentos com garantia', txt.indexOf('geração média/mês') >= 0 && txt.indexOf('Geração estimada mês a mês') >= 0 && /Garantia: /.test(txt));
    ok('o que está incluso: inclusos, não inclusos, garantias e pós-instalação', ['Está incluso', 'Não está incluso', 'Projeto elétrico completo + ART/CFT-BR', 'Troca do padrão de entrada (medidor)', 'Garantias', 'Depois da instalação: ']
      .every(function (x) { return txt.indexOf(x) >= 0; }));
    ok('quanto você economiza: quadros, explicações e tabela dos anos', ['Conta hoje', 'Você economiza', 'Por que a conta não zera?', 'O que é o Fio B?', 'Sua conta de luz nos próximos anos'].every(function (x) { return txt.indexOf(x) >= 0; }));
    ok('investimento e retorno juntos: volta em, TIR, vezes, custo do kWh e saldo acumulado', !!m.imagens.saldo && ['O investimento volta em', 'Rentabilidade (TIR)', 'vezes o valor investido', 'Custo da sua energia solar', '/kWh',
      'Seu dinheiro ao longo do tempo (saldo acumulado)'].every(function (x) { return txt.indexOf(x) >= 0; }) && txt.indexOf('Retorno do investimento') < 0 && txt.indexOf('Tempo de retorno') < 0 &&
      txt.indexOf('Seu dinheiro ao longo do tempo') > txt.indexOf('Seu investimento e retorno') && txt.indexOf('Seu dinheiro ao longo do tempo') < txt.indexOf('Como pagar'));
    ok('seção de investimento e pagamento retirada (valor e pagamento ficam no resumo)', ['Investimento e formas de pagamento', 'Investimento total', 'Tudo incluído:', 'Composição do investimento'].every(function (x) { return txt.indexOf(x) < 0; }));
    ok('seções retiradas: dados do cliente, lista de equipamentos e passo a passo', ['Dados do cliente e do projeto', 'Lista de equipamentos e materiais', 'Passo a passo', 'Tipo de Telhado'].every(function (x) { return txt.indexOf(x) < 0; }));
    // conta dos próximos anos: ano a ano, valores arredondados e total
    const somaEco = f.anos.reduce(function (s0, a) { return s0 + a.economiaMes * 12; }, 0);
    const reais = function (v) { return U.brl(Math.round(v)).replace(/,00$/, ''); };
    ok('conta nos próximos anos: formato com Fio B nos anos da projeção (2026–2031, 2035, 2040, 2045 e 2050), amigável, com o total',
      f.projecao.map(function (a) { return a.ano; }).join(',') === '2026,2027,2028,2029,2030,2031,2035,2040,2045,2050' && f.projecao.every(function (a) {
      return [String(a.ano), U.fmtSmart(a.pctFioB * 100, 0) + '%', reais(a.contaSem), reais(a.custoDisp), reais(a.energiaGD), reais(a.cosip), reais(a.contaCom), reais(a.economiaMes)].every(function (x) { return tx.indexOf(x) >= 0; });
    }) && ['Fio B', 'Mínimo', 'disponibilidade', 'Energia + Fio B', 'COSIP', 'Com energia solar', 'Você economiza', 'o que vale está em negrito', 'Somando os 25 anos, a economia na conta de luz chega a ', reais(somaEco)]
      .every(function (x) { return txt.indexOf(x) >= 0; }) && txt.indexOf('Economia no mês') < 0, reais(a1.contaSem) + ' / ' + reais(somaEco));
    ok('valores acima de 1 milhão por extenso', /^R\$ \d+,\d\d milh(ão|ões)$/.test((function () { const x = App.Documento.montar(p, Object.assign({}, r, { fin: Object.assign({}, f, { economiaTotal: 2234567 }) }), ctx, ctx.clientes[0], { w: 1400, h: 752 });
      return textoModelo(x).find(function (y) { return /milh/.test(y); }) || ''; })()));
    // apresentação: texto, diferenciais e o responsável técnico
    ok('apresentação: diferenciais da empresa', txt.indexOf('Por que escolher a ' + (ctx.empresa.nomeCurto || ctx.empresa.razao)) >= 0 && D.textos.diferenciais.length === 6 &&
      D.textos.diferenciais.every(function (d) { return txt.indexOf(d.titulo) >= 0; }) && txt.indexOf('{registroTipo}') < 0 && txt.indexOf('{concessionaria}') < 0);
    ok('apresentação: cartão de quem cuida do projeto', txt.indexOf('Quem cuida do seu projeto') >= 0 && txt.indexOf('Responsável pelo projeto, pela ART') >= 0 &&
      tx.indexOf(ctx.empresa.responsavel) >= 0 && /^[A-Z]{2}$/m.test(txt));
    ok('considerações: sem o passo a passo, prazos combinados após a aprovação', txt.indexOf('Após a aprovação, combinamos com você as datas de cada etapa') >= 0);
    ok('próximos passos: 3 passos, validade com data, contato e assinatura', ['Aprovação', 'Contrato e pagamento', 'Vistoria e projeto', 'Considerações importantes', 'Contratante — de acordo'].every(function (x) { return txt.indexOf(x) >= 0; }) &&
      /válida até\n?04\/10\/2026/.test(txt.replace(/e é válida até /, 'válida até')));
    ok('sem anexo: termina nos próximos passos', txt.indexOf('Anexo') < 0 && txt.indexOf('Premissas do cálculo:') < 0 && txt.lastIndexOf(D.textos.slogan) > txt.indexOf('Próximos passos'));
    const xml = App.Docx.serializar(m).documento;
    ok('Word: XML válido e sem tabelas encostadas (que o Word fundiria)', !new DOMParser().parseFromString(xml, 'application/xml').querySelector('parsererror') && xml.indexOf('</w:tbl><w:tbl>') < 0);
    ok('Word: seções principais começam em página nova', (xml.match(/<w:pageBreakBefore\/>/g) || []).length >= 6);
    // com o telefone da empresa: WhatsApp na capa, no resumo e no contato
    const ctxF = U.clone(ctx); ctxF.empresa.telefone = '(67) 99999-0000';
    const txF = textoModelo(App.Documento.montar(p, r, ctxF, ctxF.clientes[0], { w: 1400, h: 752 })).join('\n');
    ok('telefone da empresa: WhatsApp na capa, no resumo e no contato', (txF.match(/\(67\) 99999-0000/g) || []).length >= 3);
    // híbrido: baterias na ilustração, nos equipamentos e nas garantias
    const mH = App.Documento.montar(pH, rH, ctxH, ctxH.clientes[0], { w: 1400, h: 752 });
    const txH = textoModelo(mH).join('\n');
    ok('híbrido: baterias em "como funciona", equipamentos e garantias', txH.indexOf('As baterias guardam energia') >= 0 && /🔋  Baterias/.test(txH) && /Baterias\n\d+ anos|Baterias\nconforme fabricante/.test(txH));
    ok('híbrido: XML do Word válido', !new DOMParser().parseFromString(App.Docx.serializar(mH).documento, 'application/xml').querySelector('parsererror'));
    // BESS sem FV (grupo A): sem "como funciona" nem "seu sistema"; conta com demanda
    const mA = App.Documento.montar(pA, rA, ctxA, ctxA.clientes[0], { w: 1400, h: 752 });
    const txA = textoModelo(mA).join('\n');
    ok('BESS sem FV: proposta sem como funciona e sem seu sistema, com a explicação da demanda', txA.indexOf('Como a energia solar funciona') < 0 && txA.indexOf('Seu sistema solar') < 0 &&
      txA.indexOf('demanda contratada continua sendo cobrada') >= 0 && txA.indexOf('O que é o Fio B?') < 0 && !mA.imagens.comoFunciona);
    ok('BESS sem FV: XML do Word válido', !new DOMParser().parseFromString(App.Docx.serializar(mA).documento, 'application/xml').querySelector('parsererror'));
    // artes
    const fx = App.Arte.faixaCapa(), cf = App.Arte.comoFunciona({ bateria: true });
    ok('artes: faixa da capa e ilustração em PNG', /^data:image\/png/.test(fx.dataURL) && /^data:image\/png/.test(cf.dataURL) && cf.proporcao > 0.4 && cf.proporcao < 0.5);
  })();

  // ---------------------------------------------------------------- sincronização (nuvem): ganchos do Store e configuração do Firebase
  (function () {
    const S = App.Store, N = App.Nuvem;
    const copia = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.indexOf('gsp.') === 0) copia[k] = localStorage.getItem(k); }
    const ganchosAntes = S.ganchos;
    const chamadas = [];
    S.ganchos = {
      aoSalvar: function (col, obj) { chamadas.push(['salvar', col, obj.id, obj.atualizadoEm]); },
      aoRemover: function (col, id, ts) { chamadas.push(['remover', col, id, ts]); },
      aoSalvarConfig: function (c) { chamadas.push(['config', c.atualizadoEm]); },
      aoSubstituirTudo: function () { chamadas.push(['tudo']); }
    };
    try {
      if (S.list('clientes') == null || !localStorage.getItem('gsp.v')) S.semear();
      const cli = S.save('clientes', { nome: 'Teste Nuvem' });
      ok('nuvem: salvar avisa a sincronização com a data da alteração', chamadas.length === 1 && chamadas[0][0] === 'salvar' && chamadas[0][1] === 'clientes' && chamadas[0][2] === cli.id && !!chamadas[0][3], JSON.stringify(chamadas));
      S.remove('clientes', cli.id);
      ok('nuvem: excluir avisa e marca a exclusão', chamadas[1] && chamadas[1][0] === 'remover' && !!S.excluidos('clientes')[cli.id]);
      S.save('clientes', cli);
      ok('nuvem: salvar de novo desfaz a marca de exclusão', !S.excluidos('clientes')[cli.id]);
      chamadas.length = 0;
      S.aplicarRemoto('clientes', { id: 'remoto-1', nome: 'Da nuvem', atualizadoEm: '2026-10-01T10:00:00.000Z' });
      ok('nuvem: registro vindo da nuvem é gravado sem novo aviso e sem nova data',
        chamadas.length === 0 && S.get('clientes', 'remoto-1') && S.get('clientes', 'remoto-1').atualizadoEm === '2026-10-01T10:00:00.000Z');
      S.excluirRemoto('clientes', 'remoto-1', '2026-10-02T10:00:00.000Z');
      ok('nuvem: exclusão vinda da nuvem', chamadas.length === 0 && !S.get('clientes', 'remoto-1') && S.excluidos('clientes')['remoto-1'] === '2026-10-02T10:00:00.000Z');
      const emp = S.config().empresa;
      S.salvarConfig('empresa', emp);
      ok('nuvem: configuração salva leva data e avisa', chamadas.length === 1 && chamadas[0][0] === 'config' && !!S.configBruta().atualizadoEm);
      S.reservarNumero('20261023', 9);
      const base = S.configBruta();
      const remota = JSON.parse(JSON.stringify(base)); remota.seq = { '20261023': 4, '20261024': 2 }; remota.atualizadoEm = '2030-01-01T00:00:00.000Z';
      const adiantado = S.aplicarConfigRemota(remota);
      ok('nuvem: numeração mescla o maior número de cada aparelho', adiantado === true && S.configBruta().seq['20261023'] === 9 && S.configBruta().seq['20261024'] === 2, JSON.stringify(S.configBruta().seq));
      const remota2 = JSON.parse(JSON.stringify(S.configBruta())); remota2.seq['20261023'] = 12;
      ok('nuvem: numeração remota maior não reenvia', S.aplicarConfigRemota(remota2) === false && S.configBruta().seq['20261023'] === 12);
      chamadas.length = 0;
      S.importar(S.exportar());
      const datas = {};
      S.COLECOES.forEach(function (c) { S.list(c).forEach(function (x) { datas[x.atualizadoEm] = true; }); });
      ok('nuvem: importar carimba tudo como mais recente e espelha na nuvem', Object.keys(datas).length === 1 && chamadas.some(function (c) { return c[0] === 'tudo'; }) &&
        !Object.keys(S.excluidos('clientes')).length, Object.keys(datas).length);
    } catch (e) {
      ok('nuvem: ganchos do Store', false, e && e.stack || String(e));
    } finally {
      S.ganchos = ganchosAntes;
      Object.keys(localStorage).filter(function (k) { return k.indexOf('gsp.') === 0; }).forEach(function (k) { localStorage.removeItem(k); });
      Object.keys(copia).forEach(function (k) { localStorage.setItem(k, copia[k]); });
    }

    const trecho = 'const firebaseConfig = {\n  apiKey: "AIzaSyX-1",\n  authDomain: "proj.firebaseapp.com",\n  projectId: "proj",\n  storageBucket: "proj.firebasestorage.app",\n' +
      '  messagingSenderId: "42",\n  appId: "1:42:web:ab",\n  measurementId: "G-XYZ"\n};';
    const cfg = N.lerConfig(trecho);
    igual('nuvem: firebaseConfig colado do console', JSON.stringify(cfg), JSON.stringify({ apiKey: 'AIzaSyX-1', authDomain: 'proj.firebaseapp.com', projectId: 'proj', storageBucket: 'proj.firebasestorage.app', messagingSenderId: '42', appId: '1:42:web:ab' }));
    igual('nuvem: firebaseConfig em JSON', N.lerConfig(JSON.stringify(cfg)).appId, '1:42:web:ab');
    let erro = '';
    try { N.lerConfig('apiKey: "x"'); } catch (e) { erro = e.message; }
    ok('nuvem: configuração incompleta é recusada', /incompleta/.test(erro), erro);
    const regras = N.regras('Fulano@Gmail.com ');
    ok('nuvem: regras do Firestore — dono pelo e-mail verificado, equipe cadastrada e coleções por perfil', /email\(\) == "fulano@gmail\.com" && request\.auth\.token\.email_verified == true/.test(regras) &&
      /match \/usuarios\/\{uid\}\/\{col\}\/\{id\}/.test(regras) && /match \/usuarios\/\{uid\}\/partes\/\{parte\}/.test(regras) && /match \/equipe\/\{conta\}/.test(regras) &&
      /\['lancamentos', 'contasFin', 'categoriasFin', 'recibos'\]/.test(regras) && !/\{documento=\*\*\}/.test(regras) &&
      /request\.auth\.token\.email_verified == true \|\| cadastro\(\)\.get\('uid', ''\) == request\.auth\.uid/.test(regras), regras);
    const siteAntes = App.NUVEM_CONFIG, localAntes = localStorage.getItem('gsp.nuvem');
    try {
      App.NUVEM_CONFIG = { apiKey: 'site', projectId: 'site-proj' };
      localStorage.removeItem('gsp.nuvem');
      ok('nuvem: configuração publicada no site', N.config().projectId === 'site-proj' && N.origemConfig() === 'site');
      N.salvarConfig(cfg);
      ok('nuvem: configuração colada no aparelho tem prioridade', N.config().projectId === 'proj' && N.origemConfig() === 'aparelho');
      App.NUVEM_CONFIG = null; N.salvarConfig(null);
      ok('nuvem: sem configuração', !N.configurada() && N.origemConfig() === null);
    } finally {
      App.NUVEM_CONFIG = siteAntes;
      if (localAntes) localStorage.setItem('gsp.nuvem', localAntes); else localStorage.removeItem('gsp.nuvem');
    }
  })();

  // ---------------------------------------------------------------- acesso por perfil
  (function () {
    const A = App.Acesso;
    igual('acesso: sem a sincronização configurada, o app é de uma pessoa só (administrador)', A.perfil(), 'admin');
    const todas = App.Store.COLECOES;
    ok('acesso: coleções novas do financeiro na base', ['lancamentos', 'contasFin', 'categoriasFin', 'recibos'].every(function (c) { return todas.indexOf(c) >= 0; }), todas.join(','));
    igual('acesso: administrador sincroniza tudo', A.colecoes('admin').length, todas.length);
    ok('acesso: vendedor sincroniza tudo menos o financeiro', A.colecoes('vendedor').length === todas.length - 4 && A.colecoes('vendedor').indexOf('lancamentos') < 0 && A.colecoes('vendedor').indexOf('recibos') < 0 && A.colecoes('vendedor').indexOf('propostas') >= 0);
    igual('acesso: técnico sincroniza instalações, OS, clientes e equipamentos', A.colecoes('tecnico').slice().sort().join(','), 'clientes,equipamentos,instalacoes,ordens');
    ok('acesso: técnico grava instalações e OS, só consulta clientes e equipamentos', A.podeGravar('instalacoes', 'tecnico') && A.podeGravar('ordens', 'tecnico') &&
      A.podeLer('clientes', 'tecnico') && !A.podeGravar('clientes', 'tecnico') && !A.podeLer('propostas', 'tecnico') && !A.podeLer('compras', 'tecnico'));
    ok('acesso: numeração (config) e fotos liberadas para todos os perfis', ['admin', 'vendedor', 'tecnico'].every(function (x) { return A.podeGravar('config', x) && A.podeGravar('fotos', x); }));
    ok('acesso: vendedor sem financeiro; grava propostas, contratos e compras', !A.podeLer('lancamentos', 'vendedor') && !A.podeGravar('contasFin', 'vendedor') &&
      A.podeGravar('propostas', 'vendedor') && A.podeGravar('contratos', 'vendedor') && A.podeGravar('compras', 'vendedor'));
    ok('acesso: telas do vendedor (sem financeiro, configurações e equipe)', A.rota('/propostas', 'vendedor') && A.rota('/proposta/abc', 'vendedor') && A.rota('/painel', 'vendedor') &&
      A.rota('/conta', 'vendedor') && A.rota('/nuvem', 'vendedor') && !A.rota('/financeiro', 'vendedor') && !A.rota('/financeiro/dre', 'vendedor') && !A.rota('/empresa', 'vendedor') &&
      !A.rota('/premissas', 'vendedor') && !A.rota('/equipe', 'vendedor') && !A.rota('/dados', 'vendedor'));
    ok('acesso: telas do técnico (instalações e OS)', A.rota('/instalacoes', 'tecnico') && A.rota('/instalacao/x1', 'tecnico') && A.rota('/ordens', 'tecnico') && A.rota('/ordem/nova', 'tecnico') &&
      A.rota('/conta', 'tecnico') && !A.rota('/painel', 'tecnico') && !A.rota('/propostas', 'tecnico') && !A.rota('/compras', 'tecnico') && !A.rota('/financeiro', 'tecnico') && !A.rota('/clientes', 'tecnico'));
    ok('acesso: administrador abre todas as telas', ['/financeiro', '/financeiro/dre', '/equipe', '/empresa', '/propostas'].every(function (r) { return A.rota(r, 'admin'); }));
    ok('acesso: tela inicial e valores por perfil', A.inicio('tecnico') === '/instalacoes' && A.inicio('vendedor') === '/painel' && !A.veValores('tecnico') && A.veValores('vendedor'));
  })();

  // ---------------------------------------------------------------- financeiro
  (function () {
    const F = App.Fin;
    const cats = U.clone(D.categoriasFin);
    let seq = 0;
    const L = function (tipo, x) { return F.novoLancamento(tipo, Object.assign({ id: 'l' + (++seq) }, x)); };

    // plano de contas padrão
    ok('financeiro: plano de contas com receitas, deduções, custos, despesas, financeiro, IR e fora do resultado',
      D.GRUPOS_DRE.every(function (g) { return cats.some(function (c) { return c.grupo === g.id; }); }) && cats.every(function (c) { return c.tipo === 'receber' || c.tipo === 'pagar'; }) &&
      cats.filter(function (c) { return c.grupo === 'receita'; }).every(function (c) { return c.tipo === 'receber'; }), cats.length);
    ok('financeiro: ids das categorias únicos', (function () { const v = {}; return cats.every(function (c) { if (v[c.id]) return false; v[c.id] = true; return true; }); })());

    // parcelas
    const pa = F.gerarParcelas({ tipo: 'receber', descricao: 'Venda', categoriaId: 'cat-rec-sistemas' }, { total: 1000, n: 3, primeiroVencimento: '2026-01-31', competencia: '2026-01-20' });
    igual('parcelas: valores com o arredondamento na última', pa.map(function (x) { return x.valor; }).join('|'), '333.33|333.33|333.34');
    igual('parcelas: vencimentos mensais (fim de mês ajustado)', pa.map(function (x) { return x.vencimento; }).join('|'), '2026-01-31|2026-02-28|2026-03-31');
    ok('parcelas: mesma competência, mesmo grupo, numeradas', pa.every(function (x) { return x.competencia === '2026-01-20' && x.parcela.grupo === pa[0].parcela.grupo && x.parcela.de === 3 && x.situacao === 'aberto'; }) &&
      pa[2].parcela.n === 3 && / — parcela 3\/3$/.test(pa[2].descricao), pa[2].descricao);
    const pe = F.gerarParcelas({ tipo: 'receber', descricao: 'Venda' }, { total: 1000, n: 2, entrada: 100, dataEntrada: '2026-01-10', primeiroVencimento: '2026-02-10', intervaloDias: 15 });
    igual('parcelas: entrada + 2 parcelas a cada 15 dias', pe.map(function (x) { return x.vencimento + ':' + x.valor; }).join('|'), '2026-01-10:100|2026-02-10:450|2026-02-25:450');
    ok('parcelas: entrada como parcela 1 de 3', pe[0].parcela.n === 1 && pe[0].parcela.de === 3 && / — entrada$/.test(pe[0].descricao) && pe[2].parcela.n === 3);
    igual('parcelas: valor único sem sufixo', F.gerarParcelas({ tipo: 'pagar', descricao: 'Aluguel' }, { total: 1500, n: 1, primeiroVencimento: '2026-01-05' })[0].descricao, 'Aluguel');

    // baixa, saldo parcial, estorno, situação
    const l1 = L('receber', { descricao: 'Parcela', valor: 1000, vencimento: '2026-02-10' });
    igual('situação: em aberto vencido', F.situacao(l1, '2026-02-11'), 'vencido');
    igual('situação: em aberto no prazo', F.situacao(l1, '2026-02-10'), 'aberto');
    const b1 = F.baixar(U.clone(l1), { data: '2026-02-12', contaId: 'cx', valor: 400, juros: 10, forma: 'pix' });
    ok('baixa parcial: paga 400 (+ juros 10) e cria o saldo de 600 em aberto', b1.lancamento.situacao === 'pago' && b1.lancamento.valor === 400 && b1.lancamento.valorPago === 410 &&
      b1.lancamento.pagoEm === '2026-02-12' && b1.lancamento.contaId === 'cx' && b1.saldo && b1.saldo.valor === 600 && b1.saldo.situacao === 'aberto' && !b1.saldo.id &&
      b1.saldo.vencimento === '2026-02-10' && / \(saldo\)$/.test(b1.saldo.descricao), JSON.stringify(b1.saldo));
    const b2 = F.baixar(U.clone(l1), { data: '2026-02-09', contaId: 'cx', valor: '', desconto: 50 });
    ok('baixa total com desconto: valor pago 950, sem saldo', b2.lancamento.valorPago === 950 && b2.saldo === null && b2.lancamento.valor === 1000);
    const es = F.estornar(U.clone(b2.lancamento));
    ok('estorno: volta para em aberto, sem data e valor pago', es.situacao === 'aberto' && !es.pagoEm && !es.valorPago && !es.desconto);

    // caixa e bancos
    const cA = { id: 'cA', nome: 'Banco', saldoInicial: 1000, dataSaldoInicial: '2026-01-01', ativo: true }, cB = { id: 'cB', nome: 'Caixa', saldoInicial: 0, ativo: true };
    const mov = [
      L('receber', { valor: 500, situacao: 'pago', pagoEm: '2026-02-10', valorPago: 500, contaId: 'cA', descricao: 'Recebimento' }),
      L('pagar', { valor: 200, situacao: 'pago', pagoEm: '2026-02-15', valorPago: 200, contaId: 'cA', descricao: 'Pagamento' }),
      F.transferencia('cA', 'cB', 300, '2026-02-20', 'Sangria'),
      L('pagar', { valor: 999, situacao: 'aberto', vencimento: '2026-02-18', contaId: 'cA' }),
      L('receber', { valor: 50, situacao: 'pago', pagoEm: '2025-12-20', valorPago: 50, contaId: 'cA', descricao: 'antes do saldo inicial' })
    ];
    igual('caixa: saldo = inicial + entradas − saídas − transferência (em aberto e antes do saldo inicial não entram)', F.saldoConta(cA, mov, '2026-02-28'), 1000);
    igual('caixa: transferência entra na conta de destino', F.saldoConta(cB, mov, '2026-02-28'), 300);
    igual('caixa: saldo numa data', F.saldoConta(cA, mov, '2026-02-12'), 1500);
    igual('caixa: saldo total das contas ativas', F.saldoTotal([cA, cB, { id: 'cC', saldoInicial: 70, ativo: false }], mov, '2026-02-28'), 1300);
    const ex = F.extrato(cA, mov, '2026-02-12', '2026-02-28');
    ok('extrato: saldo anterior, linhas do período e saldo corrente', ex.anterior === 1500 && ex.linhas.length === 2 && ex.linhas[0].saida === 200 && ex.linhas[0].saldo === 1300 &&
      ex.linhas[1].saida === 300 && ex.final === 1000, JSON.stringify(ex.linhas.map(function (x) { return [x.data, x.saldo]; })));
    const rs = F.resumo(mov.concat([L('receber', { valor: 800, vencimento: '2026-03-05' }), L('receber', { valor: 120, vencimento: '2026-02-01' })]), [cA, cB], '2026-02-20');
    ok('resumo: saldo, a receber em 30 dias, vencidos e realizado no mês', rs.saldo === 1300 && rs.aReceber30 === 800 && rs.vencRec.n === 1 && rs.vencRec.valor === 120 &&
      rs.vencPag.n === 1 && rs.vencPag.valor === 999 && rs.recebidoMes === 500 && rs.pagoMes === 200, JSON.stringify(rs));
    const fl = F.fluxo(mov.concat([L('receber', { valor: 800, vencimento: '2026-03-05' }), L('pagar', { valor: 100, vencimento: '2026-04-02' })]), [cA, cB], '2026-02-20', 1, 2);
    ok('fluxo: mês passado realizado; atual com vencidos; seguintes previstos; saldo projetado', fl.length === 4 && fl[0].mes === '2026-01' && fl[0].passado && fl[0].entradas === 0 &&
      fl[1].atual && fl[1].entradas === 500 && fl[1].saidas === 200 + 999 && fl[1].saldo === 1300 - 999 && fl[2].entradas === 800 && fl[2].saldo === 1300 - 999 + 800 &&
      fl[3].saidas === 100 && fl[3].saldo === 1300 - 999 + 800 - 100 && fl[0].saldo === 1000 && fl[1].rot === 'fev/26', JSON.stringify(fl.map(function (m) { return [m.mes, m.entradas, m.saidas, m.saldo]; })));

    // DRE
    const dl = [
      L('receber', { valor: 10000, categoriaId: 'cat-rec-sistemas', competencia: '2026-03-05', vencimento: '2026-03-10' }),
      L('pagar', { valor: 4000, categoriaId: 'cat-cus-kit', competencia: '2026-03-06', situacao: 'pago', pagoEm: '2026-04-02', valorPago: 4000 }),
      L('pagar', { valor: 300, categoriaId: 'cat-ded-impostos', competencia: '2026-03-31' }),
      L('pagar', { valor: 1000, categoriaId: 'cat-adm-aluguel', competencia: '2026-03-01', situacao: 'pago', pagoEm: '2026-04-10', juros: 20, valorPago: 1020 }),
      L('pagar', { valor: 5000, categoriaId: 'cat-fora-investimentos', competencia: '2026-03-15' }),
      L('pagar', { valor: 77, categoriaId: 'cat-adm-outras', competencia: '2026-03-15', situacao: 'cancelado' }),
      L('receber', { valor: 90, categoriaId: 'cat-rec-outras', competencia: '2025-12-15' }),
      F.transferencia('cA', 'cB', 300, '2026-03-20')
    ];
    const dc = F.dre(dl, cats, '2026', 'competencia');
    const lin = function (d, label) { return d.linhas.find(function (x) { return x.label === label; }); };
    const grp = function (d, id) { return d.linhas.find(function (x) { return x.tipo === 'grupo' && x.id === id; }); };
    ok('DRE competência: receita, deduções, receita líquida e lucro bruto no mês da venda', grp(dc, 'receita').valores[2] === 10000 && grp(dc, 'deducao').total === -300 &&
      lin(dc, '= Receita líquida').total === 9700 && dc.receitaLiquida === 9700 && lin(dc, '= Lucro bruto (margem de contribuição das obras)').valores[2] === 5700);
    ok('DRE competência: despesas, juros da baixa no mês do pagamento e resultado líquido', grp(dc, 'despesa_admin').total === -1000 && grp(dc, 'financeiro_despesa').valores[3] === -20 &&
      lin(dc, '= Resultado operacional').total === 4700 && dc.linhas[dc.linhas.length - 1].total === 4680 && dc.linhas[dc.linhas.length - 1].destaque);
    ok('DRE: investimentos fora do resultado; cancelados, transferências e outro ano não entram', dc.fora.total === -5000 && grp(dc, 'receita').total === 10000 && dc.semCategoria === 0);
    ok('DRE: linhas por categoria dentro do grupo', dc.linhas.some(function (x) { return x.tipo === 'categoria' && x.id === 'cat-cus-kit' && x.total === -4000; }) &&
      dc.linhas.some(function (x) { return x.tipo === 'categoria' && x.id === 'juros-pagos' && x.label === 'Juros e multas pagos (nas baixas)'; }));
    const dx = F.dre(dl, cats, '2026', 'caixa');
    ok('DRE caixa: só o realizado, no mês do pagamento', grp(dx, 'receita').total === 0 && grp(dx, 'custo').valores[3] === -4000 && grp(dx, 'custo').valores[2] === 0 &&
      grp(dx, 'despesa_admin').valores[3] === -1000 && dx.linhas[dx.linhas.length - 1].total === -5020 && dx.regime === 'caixa');
    const dsc = F.dre([L('pagar', { valor: 50, categoriaId: 'inexistente', competencia: '2026-05-01' })], cats, '2026');
    ok('DRE: lançamento sem categoria vai para despesas administrativas e é contado', dsc.semCategoria === 1 && grp(dsc, 'despesa_admin').total === -50);
    const csv = F.dreCsv(dc);
    ok('DRE em planilha: ; e vírgula decimal, 14 colunas', /^Linha;jan\/2026;fev\/2026/.test(csv) && /"= Resultado líquido do período";0;0;4700;-20;/.test(csv) && /;97;/.test(csv.split('\r\n')[2]) === false &&
      csv.split('\r\n')[0].split(';').length === 15, csv.split('\r\n').slice(0, 3).join(' / '));

    // resultado por obra e comissões
    const obra = Object.assign(U.clone(p), { id: 'obra1', status: 'aprovada', aprovadaEm: '2026-03-01', precificacao: 'margem', instalacaoFaixa: 1, lucroModo: 'pct', lucroPct: 0.15, comissaoPct: 0.05,
      infraValor: '', valorTotal: '', vendedor: { email: 'vend@empresa.com', nome: 'Vendedora' } });
    const ro = C.calcular(U.clone(obra), ctx);
    const ol = [
      L('receber', { valor: U.round(ro.total / 2, 2), obraId: 'obra1', situacao: 'pago', pagoEm: '2026-03-02', valorPago: U.round(ro.total / 2, 2), categoriaId: 'cat-rec-sistemas' }),
      L('receber', { valor: U.round(ro.total / 2, 2), obraId: 'obra1', categoriaId: 'cat-rec-sistemas' }),
      L('pagar', { valor: 8177.08, obraId: 'obra1', categoriaId: 'cat-cus-kit' }),
      L('pagar', { valor: 720, obraId: 'obra1', categoriaId: 'cat-cus-maoobra', situacao: 'pago', pagoEm: '2026-03-20', valorPago: 720 }),
      L('pagar', { valor: 100, obraId: 'obra1', categoriaId: 'cat-com-comissoes', origem: { tipo: 'comissao', id: 'obra1', numero: obra.numero } }),
      L('pagar', { valor: 400, obraId: 'obra1', categoriaId: 'cat-ded-impostos' })
    ];
    const res = F.resultadoObras([obra, Object.assign(U.clone(p), { id: 'outra', status: 'enviada' })], ol, cats, ctx);
    const o1 = res[0];
    ok('obras: só as aprovadas; vendido, recebido e a receber', res.length === 1 && Math.abs(o1.vendido - ro.total) < 0.01 && Math.abs(o1.recebido + o1.aReceber - ro.total) < 0.02, JSON.stringify(res.map(function (x) { return x.p.id; })));
    const T = U.round(ro.total, 2), lanc = U.round(ro.total / 2, 2) * 2;
    const linA = function (a, id) { return a.linhas.find(function (x) { return x.id === id; }); };
    ok('apuração: previsto da proposta — kit, mão de obra (9 × R$ 80), material CA, comissão 5% e lucro previsto 15%', linA(o1, 'kit').previsto === 8177.08 && linA(o1, 'maoobra').previsto === 720 &&
      linA(o1, 'materialCA').previsto === 0 && linA(o1, 'comissao').previsto === U.round(T * 0.05, 2) && linA(o1, 'impostos').previsto === 0 && Math.abs(o1.resultadoPrevisto - T * 0.15) < 0.02,
      JSON.stringify(o1.linhas.map(function (x) { return [x.id, x.previsto]; })));
    ok('apuração: realizado pelas categorias dos lançamentos da obra', linA(o1, 'kit').realizado === 8177.08 && linA(o1, 'maoobra').realizado === 720 && linA(o1, 'comissao').realizado === 100 &&
      linA(o1, 'impostos').realizado === 400 && linA(o1, 'adicionais').realizado === 0 && o1.custoRealizado === 9397.08 && o1.pago === 720 && o1.aPagar === 8677.08);
    ok('apuração aberta: maior entre previsto e realizado (comissão pelo previsto, impostos pelo realizado)', linA(o1, 'comissao').apurado === U.round(T * 0.05, 2) && linA(o1, 'comissao').pelo === 'previsto' &&
      linA(o1, 'impostos').apurado === 400 && linA(o1, 'impostos').pelo === 'realizado' && !o1.fechada);
    perto('apuração aberta: resultado = venda − kit − mão de obra − material CA − comissão − impostos', o1.resultado, U.round(lanc - 8177.08 - 720 - U.round(T * 0.05, 2) - 400, 2), 0.011);
    ok('apuração: margem apurada e efeito no resultado', Math.abs(o1.margem - o1.resultado / o1.receita) < 1e-9 && Math.abs(o1.variacao - (o1.resultado - o1.resultadoPrevisto)) < 0.011 && !o1.semLancamentos);
    ok('obras: margem prevista = lucro da composição ÷ valor de venda', Math.abs(o1.margemPrevista - 0.15) < 1e-4, o1.margemPrevista);
    const fechada = F.apuracaoObra(Object.assign(U.clone(obra), { apuracao: { fechada: true, em: '2026-04-30' } }), ol, cats, ctx);
    ok('apuração fechada: vale o realizado (receita lançada e custos lançados)', fechada.fechada && fechada.fechadaEm === '2026-04-30' && fechada.receita === U.round(lanc, 2) &&
      fechada.custoApurado === 9397.08 && Math.abs(fechada.resultado - (lanc - 9397.08)) < 0.011 && linA(fechada, 'comissao').apurado === 100, JSON.stringify({ r: fechada.resultado }));
    const comImp = F.apuracaoObra(obra, ol, cats, ctx, { aliquota: 0.06 });
    ok('apuração: impostos previstos pela alíquota (6% da venda) e apurados pelo maior', linA(comImp, 'impostos').previsto === U.round(T * 0.06, 2) && linA(comImp, 'impostos').apurado === U.round(T * 0.06, 2) &&
      /6% no previsto/.test(linA(comImp, 'impostos').label));
    const ol2 = ol.concat([L('pagar', { valor: 180, obraId: 'obra1', categoriaId: 'cat-cus-adicionais' }), L('pagar', { valor: 90, obraId: 'obra1', categoriaId: 'cat-adm-veiculos' }),
      L('pagar', { valor: 5000, obraId: 'obra1', categoriaId: 'cat-fora-investimentos' }), L('pagar', { valor: 33, obraId: 'obra1', categoriaId: 'cat-cus-frete' })]);
    const ad = F.apuracaoObra(obra, ol2, cats, ctx, { instalacoes: [{ id: 'i1', propostaId: 'obra1', materiais: [{ descricao: 'Cabo 6 mm', qtdPrevista: 12, qtd: 10, custo: 5 }] }] });
    ok('apuração: custos adicionais (categoria própria e fora da proposta), frete em "outros" e investimento fora', linA(ad, 'adicionais').realizado === 270 && linA(ad, 'outros').realizado === 33 &&
      ad.custoRealizado === 9397.08 + 270 + 33 + 50, JSON.stringify(ad.linhas.map(function (x) { return [x.id, x.realizado]; })));
    ok('apuração: material CA sem lançamento usa o consumo registrado na instalação', linA(ad, 'materialCA').realizado === 50 && /instalação/.test(linA(ad, 'materialCA').nota) && ad.instalacao && ad.instalacao.id === 'i1');
    ok('apuração: linha de cada categoria', F.linhaObra({ categoriaId: 'cat-cus-kit' }, cats) === 'kit' && F.linhaObra({ categoriaId: 'cat-ded-impostos' }, cats) === 'impostos' &&
      F.linhaObra({ categoriaId: 'cat-com-comissoes' }, cats) === 'comissao' && F.linhaObra({ categoriaId: 'cat-cus-projeto' }, cats) === 'outros' && F.linhaObra({ categoriaId: 'cat-fora-retiradas' }, cats) === null &&
      F.linhaObra({ categoriaId: 'cat-adm-aluguel' }, cats) === 'adicionais' && F.linhaObra({ categoriaId: 'nao-existe' }, cats) === 'adicionais');
    const antiga = F.apuracaoObra(Object.assign(U.clone(p), { id: 'antiga', status: 'aprovada' }), [], cats, ctx);
    ok('apuração de proposta sem preço pela margem: mão de obra estimada pelas premissas e sem lançamentos', linA(antiga, 'maoobra').previsto === 720 && /estimado/.test(linA(antiga, 'maoobra').nota) &&
      linA(antiga, 'materialCA').previsto === 1500 && antiga.vendido === 12700 && Math.abs(antiga.resultadoPrevisto - (12700 - 8177.08 - 720 - 1500)) < 0.01 && antiga.semLancamentos && antiga.resultado === antiga.resultadoPrevisto,
      JSON.stringify(antiga.linhas.map(function (x) { return [x.id, x.previsto]; })));
    const antigaF3 = F.apuracaoObra(Object.assign(U.clone(p), { id: 'antigaF3', status: 'aprovada', instalacaoFaixa: 3 }), [], cats, ctx);
    ok('apuração de proposta sem preço pela margem na faixa 3: mão de obra estimada em 9 × R$ 90', linA(antigaF3, 'maoobra').previsto === 810 && /R\$ 90/.test(linA(antigaF3, 'maoobra').nota),
      linA(antigaF3, 'maoobra').nota);
    const to = F.totaisObras([o1, fechada]);
    ok('obras: totais (venda, custos, resultados, margens, fechadas)', to.n === 2 && to.fechadas === 1 && Math.abs(to.resultado - (o1.resultado + fechada.resultado)) < 0.011 && Math.abs(to.margem - to.resultado / to.receita) < 1e-9);
    const cm = F.comissoes([obra], ol, ctx);
    const v1 = cm.vendedores[0];
    ok('comissões: 5% da venda, liberada na proporção do recebido (50%), menos o já lançado', cm.vendas.length === 1 && v1.email === 'vend@empresa.com' && v1.nome === 'Vendedora' &&
      Math.abs(v1.comissao - ro.total * 0.05) < 0.01 && Math.abs(cm.vendas[0].fracao - 0.5) < 1e-4 && Math.abs(v1.liberada - ro.total * 0.025) < 0.02 && v1.lancada === 100 && v1.paga === 0 &&
      Math.abs(v1.aLancar - (v1.liberada - 100)) < 0.01, JSON.stringify(v1, ['email', 'comissao', 'liberada', 'lancada', 'aLancar']));
    ok('comissões: venda sem vendedor fica de fora', F.comissoes([Object.assign(U.clone(obra), { vendedor: null })], ol, ctx).vendas.length === 0);

    // OFX e conciliação
    const sgml = 'OFXHEADER:100\r\nDATA:OFXSGML\r\n\r\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><BANKID>001<BRANCHID>1234-5<ACCTID>98765-0</BANKACCTFROM>' +
      '<BANKTRANLIST><DTSTART>20260201<DTEND>20260228120000[-3:BRT]' +
      '<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260211120000[-3:BRT]<TRNAMT>500.00<FITID>F1<MEMO>PIX RECEBIDO MARIA</STMTTRN>' +
      '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260221<TRNAMT>-150,00<FITID>F2<NAME>ENERGISA<MEMO>PAGTO CONTA</STMTTRN>' +
      '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260225<TRNAMT>-12.90<FITID>F3<MEMO>TARIFA PACOTE SERVICOS</STMTTRN>' +
      '<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260226<TRNAMT>3.21<FITID>F4<MEMO>RENDIMENTO APLIC</STMTTRN>' +
      '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260227<TRNAMT>-80.00<FITID>F5<MEMO>PIX ENVIADO</STMTTRN>' +
      '</BANKTRANLIST><LEDGERBAL><BALAMT>1.240,31<DTASOF>20260228</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>';
    const ofx = F.lerOfx(sgml);
    ok('OFX (SGML): conta, período, saldo e transações', ofx.banco === '001' && ofx.agencia === '1234-5' && ofx.conta === '98765-0' && ofx.inicio === '2026-02-01' && ofx.fim === '2026-02-28' &&
      ofx.saldo === 1240.31 && ofx.transacoes.length === 5 && ofx.transacoes[1].valor === -150 && ofx.transacoes[1].descricao === 'ENERGISA — PAGTO CONTA' && ofx.transacoes[0].data === '2026-02-11',
      JSON.stringify(ofx).slice(0, 300));
    const xml = '<?xml version="1.0"?><OFX><STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260305</DTPOSTED><TRNAMT>-45.5</TRNAMT><FITID>X1</FITID><MEMO>JUROS CHEQUE ESPECIAL</MEMO></STMTTRN></OFX>';
    const ox = F.lerOfx(xml);
    ok('OFX (XML): transação lida', ox.transacoes.length === 1 && ox.transacoes[0].valor === -45.5 && ox.transacoes[0].descricao === 'JUROS CHEQUE ESPECIAL' && ox.saldo === null);
    let erroOfx = '';
    try { F.lerOfx('não é ofx'); } catch (e) { erroOfx = e.message; }
    ok('OFX: arquivo inválido é recusado', /não parece um extrato OFX/.test(erroOfx));
    ok('OFX: categoria sugerida (tarifa, juros, rendimento)', F.categoriaSugerida(ofx.transacoes[2]) === 'cat-fin-tarifas' && F.categoriaSugerida(ox.transacoes[0]) === 'cat-fin-juros' &&
      F.categoriaSugerida(ofx.transacoes[3]) === 'cat-fin-rendimentos' && F.categoriaSugerida(ofx.transacoes[4]) === 'cat-adm-outras');
    const lc = [
      L('receber', { valor: 500, situacao: 'pago', pagoEm: '2026-02-10', valorPago: 500, contaId: 'cA' }),
      L('pagar', { valor: 150, situacao: 'aberto', vencimento: '2026-02-25', contaId: 'cA' }),
      L('pagar', { valor: 80, situacao: 'pago', pagoEm: '2026-02-27', valorPago: 80, contaId: 'cA', conciliado: { fitid: 'F5' } }),
      L('receber', { valor: 500, situacao: 'pago', pagoEm: '2026-02-11', valorPago: 500, contaId: 'outra-conta' })
    ];
    const cc = F.conciliar(ofx.transacoes, lc, 'cA');
    igual('conciliação: conciliar o pago, baixar o aberto, criar os sem lançamento e reconhecer o já conciliado', cc.map(function (x) { return x.acao; }).join(','), 'conciliar,baixar,novo,novo,ja');
    ok('conciliação: casa com o lançamento da mesma conta e com a categoria sugerida', cc[0].lanc.id === lc[0].id && cc[1].lanc.id === lc[1].id && cc[2].categoriaId === 'cat-fin-tarifas' && cc[4].lanc.id === lc[2].id);
    const cc2 = F.conciliar([ofx.transacoes[0], Object.assign({}, ofx.transacoes[0], { fitid: 'F1b' })], lc, 'cA');
    ok('conciliação: um lançamento casa com uma transação só', cc2[0].acao === 'conciliar' && cc2[1].acao === 'novo');

    // lançar a partir dos documentos
    const bp = F.baseDe('proposta', Object.assign(U.clone(obra), { clienteNome: 'Cliente Exemplo' }), ctx);
    ok('documentos: proposta → a receber de vendas de sistemas, ligada à obra', Math.abs(bp.total - ro.total) < 0.01 && bp.base.tipo === 'receber' && bp.base.categoriaId === 'cat-rec-sistemas' &&
      bp.base.obraId === 'obra1' && bp.base.origem.tipo === 'proposta' && bp.base.pessoa.nome === 'Cliente Exemplo' && bp.base.competencia === '2026-03-01');
    const bc = F.baseDe('compra', { id: 'pc1', numero: 'PC-1', data: '2026-03-03', fornecedor: { nome: 'Elétrica' }, itens: [{ descricao: 'Cabo', qtd: 10, preco: 5 }], frete: 20, docFornecedor: '16.220' }, ctx);
    ok('documentos: pedido de compra → a pagar de materiais', bc.total === 70 && bc.base.tipo === 'pagar' && bc.base.categoriaId === 'cat-cus-materiais' && bc.base.documento === '16.220' &&
      bc.base.pessoa.nome === 'Elétrica' && bc.base.origem.tipo === 'compra', JSON.stringify({ t: bc.total }));
    const bk = F.baseDe('contrato', { id: 'k1', numero: 'CT-1', data: '2026-03-04', propostaId: 'obra1', clienteSnapshot: { nome: 'Maria' }, parcelas: [{ descricao: 'Entrada', valor: 3000 }, { descricao: 'Final', valor: 2000 }] }, ctx);
    ok('documentos: contrato → as parcelas do contrato, ligadas à obra', bk.total === 5000 && bk.parcelas.length === 2 && bk.parcelas[0].descricao === 'Entrada' && bk.base.obraId === 'obra1' && bk.base.pessoa.nome === 'Maria');
    const bo = F.baseDe('os', { id: 'os1', numero: 'OS-1', valor: '350,00', clienteNome: 'João' }, ctx);
    ok('documentos: OS → a receber de serviços', bo.total === 350 && bo.base.categoriaId === 'cat-rec-servicos' && bo.base.pessoa.nome === 'João');
    let erroDoc = '';
    try { F.baseDe('xyz', {}, ctx); } catch (e) { erroDoc = e.message; }
    ok('documentos: tipo desconhecido recusado', /sem lançamento/.test(erroDoc));
    const ld = [L('receber', { origem: { tipo: 'proposta', id: 'obra1' } }), L('receber', { origem: { tipo: 'proposta', id: 'obra1' }, situacao: 'cancelado' }), L('receber', { origem: { tipo: 'os', id: 'obra1' } })];
    igual('documentos: lançamentos já feitos do documento (sem os cancelados)', F.lancadosDe(ld, 'proposta', 'obra1').length, 1);
  })();

  // ---------------------------------------------------------------- recibos de pagamento
  (function () {
    const Rc = App.Recibo, F = App.Fin, S = App.Store;
    const cli = { id: 'cliR', nome: 'Cliente Recibo Ltda', documento: '11.222.333/0001-81', endereco: 'Rua das Palmeiras', numero: '100', bairro: 'Centro', cidade: 'Cidade Exemplo', uf: 'MS', telefone: '(11) 3000-0000' };
    const ctxR = Object.assign({}, ctx, { clientes: [cli] });
    const osR = { id: 'osR', numero: 'OS-2026-0007', data: '2026-12-01', valor: '450,00', clienteId: 'cliR', clienteNome: 'Cliente Recibo Ltda', tipo: 'limpeza', servico: 'Limpeza de 12 módulos', status: 'concluida' };
    let seq = 0;
    const L = function (tipo, x) { return F.novoLancamento(tipo, Object.assign({ id: 'rl' + (++seq) }, x)); };

    // modelo, numeração e acesso
    const n0 = Rc.novo();
    ok('recibo: novo nasce emitido, em PIX, sem vínculo e sem lançamento', n0.situacao === 'emitido' && n0.forma === 'pix' && n0.vinculo.tipo === '' && n0.lancamentoId === '' && n0.assinatura.fotoId === '');
    ok('recibo: numeração própria REC-AAAA-NNNN (tipo "recibo")', !!S.TIPOS_NUMERO.recibo && S.prefixoNumero('recibo', {}) === 'REC' && S.formatarNumero('REC', 'ano', '20261209', 1) === 'REC-2026-0001' &&
      /^REC-\d{4}-\d{4}$/.test(S.proximoNumero('2026-12-09', 'recibo', { formato: 'ano', empresa: {} }).numero));
    ok('recibo: coleção sincronizada e só do administrador (fora do vendedor e do técnico)', S.COLECOES.indexOf('recibos') >= 0 && App.Acesso.FINANCEIRO.indexOf('recibos') >= 0 &&
      App.Acesso.colecoes('vendedor', S.COLECOES).indexOf('recibos') < 0 && !App.Acesso.podeGravar('recibos', 'tecnico') && App.Acesso.podeGravar('recibos', 'admin'));
    ok('recibo: regras do Firestore protegem a coleção como financeiro', /\['lancamentos', 'contasFin', 'categoriasFin', 'recibos'\]/.test(App.Nuvem.regras('teste@exemplo.com')));
    ok('recibo: mensagem do WhatsApp com número, valor e link', /\{numero\}/.test(D.textos.envioRecibo) && /\{valor\}/.test(D.textos.envioRecibo) && /\{link\}/.test(D.textos.envioRecibo));

    // a partir da OS
    const rOS = Rc.deDocumento('os', osR, ctxR, [], []);
    ok('recibo da OS: pagador do cadastro (nome, CNPJ e endereço) e vínculo com a OS', rOS.pagador.clienteId === 'cliR' && rOS.pagador.documento === '11.222.333/0001-81' &&
      rOS.pagador.endereco === 'Rua das Palmeiras, 100 — Centro — Cidade Exemplo/MS' && rOS.vinculo.tipo === 'os' && rOS.vinculo.id === 'osR' && rOS.vinculo.numero === 'OS-2026-0007', JSON.stringify(rOS.pagador));
    igual('recibo da OS: referente ao serviço e ao número da OS', rOS.referente, 'serviço de limpeza dos módulos (Limpeza de 12 módulos), conforme a ordem de serviço nº OS-2026-0007');
    igual('recibo da OS: sem parcelas lançadas, o valor é o total da OS', rOS.valor, 450);
    const emitidos = [Object.assign(Rc.novo({ valor: 200, vinculo: { tipo: 'os', id: 'osR', numero: 'OS-2026-0007' } }), { id: 'rc1' }),
      Object.assign(Rc.novo({ valor: 100, situacao: 'cancelado', vinculo: { tipo: 'os', id: 'osR' } }), { id: 'rc2' })];
    const pos = Rc.posicao('os', osR, ctxR, emitidos, []);
    ok('recibo da OS: saldo = total − recibos emitidos (cancelados não contam)', pos.total === 450 && pos.recebido === 200 && pos.saldo === 250 && pos.recibos.length === 1, JSON.stringify(pos));
    igual('recibo da OS: com recibo anterior, sugere o saldo', Rc.deDocumento('os', osR, ctxR, emitidos, []).valor, 250);
    const parc = [L('receber', { valor: 225, vencimento: '2027-01-10', origem: { tipo: 'os', id: 'osR' }, parcela: { n: 2, de: 2 } }),
      L('receber', { valor: 225, vencimento: '2026-12-10', origem: { tipo: 'os', id: 'osR' }, parcela: { n: 1, de: 2 }, forma: 'boleto' }),
      L('receber', { valor: 999, vencimento: '2026-11-01', origem: { tipo: 'os', id: 'osR' }, situacao: 'pago' })];
    const rP = Rc.deDocumento('os', osR, ctxR, [], parc);
    ok('recibo da OS: com parcelas no financeiro, sugere a parcela em aberto mais antiga', rP.valor === 225 && rP.forma === 'boleto' && / — parcela 1 de 2$/.test(rP.referente) &&
      Rc.abertosDe(parc, 'os', 'osR').map(function (l) { return l.parcela.n; }).join(',') === '1,2', rP.referente);

    // a partir da proposta do sistema e da proposta de serviços
    const pr = Object.assign(U.clone(p), { id: 'propR', numero: 'EX-2026-0042', clienteId: 'cliR', clienteNome: 'Cliente Recibo Ltda', status: 'aprovada', resumo: { kwp: 5.625 } });
    const rPr = Rc.deDocumento('proposta', pr, ctxR, [], []);
    ok('recibo da proposta: referente ao sistema com a potência e o número; valor = total da proposta',
      rPr.referente === 'fornecimento e instalação de sistema de energia solar fotovoltaica de 5,625 kWp, conforme a proposta nº EX-2026-0042' &&
      Math.abs(rPr.valor - C.calcular(U.clone(pr), ctxR).total) < 0.01 && rPr.vinculo.tipo === 'proposta', rPr.referente);
    const av = { id: 'avR', numero: 'EX-2026-0043', clienteId: 'cliR', clienteNome: 'Cliente Recibo Ltda', status: 'aprovada', data: '2026-12-02', itens: [{ descricao: 'Instalação de split 12.000 BTU/h', qtd: 1, precoUnit: 600 }, { descricao: 'Limpeza de ar-condicionado', qtd: 2, precoUnit: 150 }] };
    const rAv = Rc.deDocumento('avulsa', av, ctxR, [], []);
    ok('recibo da proposta de serviços: referente aos serviços e ao número', rAv.referente === 'prestação de serviços (Instalação de split 12.000 BTU/h; Limpeza de ar-condicionado), conforme a proposta de serviços nº EX-2026-0043' &&
      rAv.vinculo.tipo === 'avulsa' && rAv.valor === App.Avulsa.calcular(av, ctxR).total, rAv.referente + ' | ' + rAv.valor);
    let erroV = '';
    try { Rc.deDocumento('compra', {}, ctxR, [], []); } catch (e) { erroV = e.message; }
    ok('recibo: pedido de compra não gera recibo (é a pagar)', /sem recibo/.test(erroV));

    // texto, validação e rótulos
    const rT = Object.assign(Rc.novo(), { numero: 'REC-2026-0001', data: '2026-12-09', valor: 450, referente: rOS.referente, pagador: rOS.pagador, vinculo: rOS.vinculo, forma: 'pix', complemento: 'Banco Exemplo' });
    igual('recibo: texto com pagador, CNPJ, valor por extenso e referente',
      Rc.texto(rT), 'Recebemos de Cliente Recibo Ltda, CNPJ 11.222.333/0001-81, a importância de R$ 450,00 (quatrocentos e cinquenta reais), referente a serviço de limpeza dos módulos (Limpeza de 12 módulos), conforme a ordem de serviço nº OS-2026-0007.');
    ok('recibo: CPF com 11 dígitos e sem documento', /, CPF 12345678909, /.test(Rc.texto(Object.assign({}, rT, { pagador: { nome: 'Pessoa', documento: '12345678909' } }))) &&
      /^Recebemos de Pessoa, a importância/.test(Rc.texto(Object.assign({}, rT, { pagador: { nome: 'Pessoa', documento: '' } }))));
    igual('recibo: vínculo e forma por extenso', Rc.rotuloVinculo(rT.vinculo) + ' | ' + Rc.formaTexto(rT), 'Ordem de serviço nº OS-2026-0007 | PIX — Banco Exemplo');
    igual('recibo: validação (pagador, valor, referente e data)', Rc.validar(Rc.novo({ data: '' })).length, 4);
    igual('recibo: completo é válido', Rc.validar(rT).length, 0);

    // a partir do recebimento já baixado no financeiro
    const lp = L('receber', { descricao: 'OS OS-2026-0007 — Cliente Recibo Ltda', valor: 225, valorPago: 230, juros: 5, pagoEm: '2026-12-08', situacao: 'pago', forma: 'transferencia',
      pessoa: { tipo: 'cliente', id: 'cliR', nome: 'Cliente Recibo Ltda' }, origem: { tipo: 'os', id: 'osR', numero: 'OS-2026-0007' }, parcela: { n: 1, de: 2 } });
    const rL = Rc.deLancamento(lp, ctxR);
    ok('recibo do lançamento: valor pago, data, forma, pagador do cadastro, vínculo e ligação com o lançamento', rL.valor === 230 && rL.data === '2026-12-08' && rL.forma === 'transferencia' &&
      rL.pagador.documento === '11.222.333/0001-81' && rL.vinculo.tipo === 'os' && rL.lancamentoId === lp.id && rL.referente === 'OS OS-2026-0007 — Cliente Recibo Ltda — parcela 1 de 2', rL.referente);
    igual('recibo do lançamento: com o documento de origem, o referente sai dele', Rc.deLancamento(lp, ctxR, osR).referente,
      'serviço de limpeza dos módulos (Limpeza de 12 módulos), conforme a ordem de serviço nº OS-2026-0007 — parcela 1 de 2');
    igual('recibo do lançamento: descrição comum começa em minúscula', Rc.deLancamento(Object.assign({}, lp, { descricao: 'Venda de material', parcela: null }), ctxR).referente, 'venda de material');
    ok('recibo do lançamento: acha o recibo emitido do lançamento (cancelado não conta)', Rc.doLancamento([Object.assign(Rc.novo({ lancamentoId: lp.id, situacao: 'cancelado' }), { id: 'x1' }),
      Object.assign(Rc.novo({ lancamentoId: lp.id }), { id: 'x2' })], lp.id).id === 'x2' && Rc.doLancamento([], lp.id) === null);

    // registro no caixa
    const lr = Rc.lancamentoDoRecibo(rT, ctxR, osR, { contaId: 'cX', categoriaId: '' });
    ok('recibo → lançamento pago com a base da OS (categoria, cliente, vínculo) na conta escolhida', lr.tipo === 'receber' && lr.situacao === 'pago' && lr.valor === 450 && lr.valorPago === 450 &&
      lr.pagoEm === '2026-12-09' && lr.vencimento === '2026-12-09' && lr.competencia === '2026-12-09' && lr.contaId === 'cX' && lr.categoriaId === 'cat-rec-servicos' &&
      lr.documento === 'REC-2026-0001' && lr.origem.tipo === 'os' && lr.origem.id === 'osR' && lr.pessoa.id === 'cliR' && /^Recibo REC-2026-0001 — Cliente Recibo Ltda: Serviço de limpeza/.test(lr.descricao), lr.descricao);
    const lr2 = Rc.lancamentoDoRecibo(Object.assign({}, rT, { vinculo: { tipo: '', id: '', numero: '' }, pagador: { clienteId: '', nome: 'Avulso' } }), ctxR, null, { contaId: 'cY', categoriaId: 'cat-rec-outras' });
    ok('recibo sem documento → receita com a categoria escolhida', lr2.categoriaId === 'cat-rec-outras' && lr2.contaId === 'cY' && lr2.pessoa.nome === 'Avulso' && lr2.origem.tipo === 'manual');
    const lb = L('receber', { valor: 450, vencimento: '2026-12-10', origem: { tipo: 'os', id: 'osR' } });
    const bx = F.baixar(lb, { data: '2026-12-09', contaId: 'cX', valor: 300, forma: 'pix' });
    ok('recibo parcial: a baixa da parcela deixa o saldo em aberto', bx.lancamento.situacao === 'pago' && bx.lancamento.valorPago === 300 && bx.saldo && bx.saldo.valor === 150 && bx.saldo.situacao === 'aberto');

    // cancelamento, lista e totais
    const rc = Rc.cancelar(Object.assign({}, rT), 'valor errado', '2026-12-10');
    ok('recibo: cancelar guarda a data e o motivo', rc.situacao === 'cancelado' && rc.canceladoEm === '2026-12-10' && rc.motivoCancelamento === 'valor errado');
    const lista = [Object.assign({}, rT, { id: 'a' }), Object.assign({}, rc, { id: 'b', numero: 'REC-2026-0002', data: '2026-12-10' }), Object.assign(Rc.novo({ numero: 'REC-2026-0003', data: '2026-11-05', valor: 80, referente: 'venda de conector', pagador: { nome: 'Outro' } }), { id: 'c' })];
    igual('recibos: busca por pagador, CNPJ ou número', Rc.filtrar(lista, { q: '0001-81' }).map(function (x) { return x.id; }).join(','), 'b,a');
    igual('recibos: filtro por situação e período (mais novo primeiro)', Rc.filtrar(lista, { situacao: 'emitido', de: '2026-11-01', ate: '2026-12-31' }).map(function (x) { return x.id; }).join(','), 'a,c');
    const tot = Rc.totais(lista);
    ok('recibos: totais dos emitidos e dos cancelados', tot.emitidos === 2 && tot.valor === 530 && tot.cancelados === 1 && tot.valorCancelado === 450, JSON.stringify(tot));

    // PDF
    const recR = { logo: { w: 1400, h: 752 }, imagens: {}, dims: {} };
    const tx = textoModelo(App.Relatorios.montarRecibo(rT, ctxR, recR)).join('\n');
    ok('recibo em PDF: número, texto, dados do pagamento, documento vinculado, pagador e emitente', ['RECIBO', 'Nº REC-2026-0001', Rc.texto(rT), 'Documento vinculado', 'Ordem de serviço nº OS-2026-0007',
      'PIX — Banco Exemplo', 'Pagador', '11.222.333/0001-81', 'Emitente', 'dando plena quitação'].every(function (t) { return tx.indexOf(t) >= 0; }) && tx.indexOf('CANCELADO') < 0,
    ['RECIBO', 'Nº REC-2026-0001', 'Documento vinculado', 'Pagador', 'Emitente'].filter(function (t) { return tx.indexOf(t) < 0; }));
    ok('recibo em PDF: data por extenso no fecho', tx.indexOf('9 de dezembro de 2026.') >= 0);
    const txc = textoModelo(App.Relatorios.montarRecibo(rc, ctxR, recR)).join('\n');
    ok('recibo cancelado em PDF: aviso com a data e o motivo', /RECIBO CANCELADO em 10\/12\/2026 — valor errado/.test(txc));
    const txl = textoModelo(App.Relatorios.montarRecibo(lp, ctxR, recR)).join('\n');
    ok('recibo do lançamento (antigo) continua: juros, vencimento e documento', /Recebemos de Cliente Recibo Ltda/.test(txl) && txl.indexOf('Juros / multa') >= 0 && txl.indexOf('Vencimento') >= 0 &&
      txl.indexOf('Ordem de serviço nº OS-2026-0007') >= 0 && App.Relatorios.numeroRecibo(lp) === 'R-' + String(lp.id).slice(-6).toUpperCase());
  })();

  // ---------------------------------------------------------------- relatórios do financeiro
  (function () {
    const F = App.Fin;
    const cats = U.clone(D.categoriasFin);
    let seq = 0;
    const L = function (tipo, x) { return F.novoLancamento(tipo, Object.assign({ id: 'r' + (++seq) }, x)); };
    const hojeT = '2026-03-31';
    const ab = [
      L('receber', { valor: 100, vencimento: '2026-04-10', pessoa: { nome: 'Ana' } }),
      L('receber', { valor: 200, vencimento: '2026-03-20', pessoa: { nome: 'Ana' } }),
      L('receber', { valor: 300, vencimento: '2026-02-15', pessoa: { nome: 'Bruno' } }),
      L('receber', { valor: 400, vencimento: '2026-01-15', pessoa: { nome: 'Bruno' } }),
      L('receber', { valor: 500, vencimento: '2025-12-01', pessoa: { nome: 'Carla' } }),
      L('receber', { valor: 999, vencimento: '2025-12-01', situacao: 'pago', pagoEm: '2026-01-02', valorPago: 999, pessoa: { nome: 'Carla' } }),
      L('pagar', { valor: 70, vencimento: '2026-03-01', pessoa: { nome: 'Fornecedor' } })
    ];
    const at = F.atrasos(ab, 'receber', hojeT);
    const pes = function (n) { return at.lista.find(function (x) { return x.pessoa === n; }); };
    ok('inadimplência: faixas de atraso por cliente (a vencer, 1–30, 31–60, 61–90, > 90)', pes('Ana').aVencer === 100 && pes('Ana').d30 === 200 && pes('Bruno').d60 === 300 && pes('Bruno').d90 === 400 &&
      pes('Carla').d90mais === 500 && pes('Carla').total === 500, JSON.stringify(at.lista));
    ok('inadimplência: totais, mais antigo e ordem pelo maior vencido', at.total.vencido === 1400 && at.total.aVencer === 100 && at.total.total === 1500 && at.lista[0].pessoa === 'Bruno' && pes('Carla').maisAntigo === '2025-12-01');
    igual('atrasos a pagar', F.atrasos(ab, 'pagar', hojeT).total.d30, 70);

    const cl = [
      L('receber', { valor: 1000, categoriaId: 'cat-rec-sistemas', competencia: '2026-03-05', situacao: 'pago', pagoEm: '2026-04-02', valorPago: 1000 }),
      L('receber', { valor: 300, categoriaId: 'cat-rec-servicos', competencia: '2026-03-10' }),
      L('pagar', { valor: 600, categoriaId: 'cat-cus-kit', competencia: '2026-03-06', situacao: 'pago', pagoEm: '2026-03-06', valorPago: 610, juros: 10 }),
      L('pagar', { valor: 200, categoriaId: 'cat-adm-aluguel', competencia: '2026-03-01' }),
      L('pagar', { valor: 5000, categoriaId: 'cat-fora-investimentos', competencia: '2026-03-15' }),
      L('pagar', { valor: 50, categoriaId: 'cat-adm-outras', competencia: '2026-03-15', situacao: 'cancelado' }),
      F.transferencia('cA', 'cB', 300, '2026-03-20')
    ];
    const pc = F.porCategoria(cl, cats, '2026-03-01', '2026-03-31', 'competencia');
    ok('por categoria (competência): receitas, despesas, % e fora do resultado separado', pc.receitas.total === 1300 && pc.despesas.total === 800 && pc.resultado === 500 &&
      pc.despesas.lista[0].categoriaId === 'cat-cus-kit' && Math.abs(pc.despesas.lista[0].pct - 0.75) < 1e-9 && pc.foraSaidas.total === 5000, JSON.stringify(pc.despesas.lista));
    const pcx = F.porCategoria(cl, cats, '2026-03-01', '2026-03-31', 'caixa');
    ok('por categoria (caixa): só os pagos no período, pelo valor pago', pcx.receitas.total === 0 && pcx.despesas.total === 610 && pcx.regime === 'caixa');

    const cA = { id: 'cA', nome: 'Banco', saldoInicial: 1000, ativo: true }, cB = { id: 'cB', nome: 'Caixa', saldoInicial: 0, ativo: true };
    cl.forEach(function (l) { if (l.situacao === 'pago' && l.tipo !== 'transferencia') l.contaId = 'cA'; });
    const mv = F.movimento(cl, [cA, cB], cats, '2026-03-01', '2026-03-31');
    ok('movimento de caixa: realizado no período, transferências à parte e saldos por conta', mv.linhas.length === 1 && mv.saidas === 610 && mv.entradas === 0 && mv.transferencias === 1 &&
      mv.saldos[0].anterior === 1000 && mv.saldos[0].final === 1000 - 610 - 300 && mv.saldos[1].final === 300 && mv.linhas[0].categoria === 'Kit fotovoltaico (módulos, inversor, estrutura)', JSON.stringify(mv.saldos.map(function (x) { return [x.anterior, x.final]; })));

    const fl = F.filtrar(ab, 'receber', { filtro: 'periodo', de: '2026-01-01', ate: '2026-03-31', hoje: hojeT });
    ok('filtro por período de vencimento (e os outros filtros)', fl.length === 3 && fl[0].vencimento === '2026-01-15' && F.filtrar(ab, 'receber', { filtro: 'vencidos', hoje: hojeT }).length === 4 &&
      F.filtrar(ab, 'receber', { filtro: 'todos', q: 'carla' }).length === 2 && F.filtrar(ab, 'receber', { filtro: 'todos', hoje: hojeT }).length === 6 && F.FILTROS.some(function (x) { return x.id === 'periodo'; }));

    // estruturas, planilha e PDF dos relatórios (com uma base de teste no armazenamento)
    const RF = App.RelFin, S = App.Store;
    const chaves = ['col.lancamentos', 'col.contasFin', 'col.categoriasFin', 'col.propostas', 'config'];
    const guardado = {};
    chaves.forEach(function (k) { guardado[k] = localStorage.getItem('gsp.' + k); });
    try {
      const hj = U.todayISO();
      localStorage.setItem('gsp.col.contasFin', JSON.stringify([{ id: 'conta-caixa', nome: 'Caixa da empresa', tipo: 'caixa', saldoInicial: 500, ativo: true }]));
      localStorage.setItem('gsp.col.categoriasFin', JSON.stringify(cats));
      localStorage.setItem('gsp.col.propostas', JSON.stringify([]));
      localStorage.setItem('gsp.col.lancamentos', JSON.stringify([
        L('receber', { descricao: 'Venda Maria', valor: 1000, categoriaId: 'cat-rec-sistemas', contaId: 'conta-caixa', vencimento: F.somarDias(hj, -40), competencia: hj, pessoa: { nome: 'Maria' } }),
        L('receber', { descricao: 'Venda João', valor: 2000, categoriaId: 'cat-rec-sistemas', contaId: 'conta-caixa', vencimento: hj, competencia: hj, situacao: 'pago', pagoEm: hj, valorPago: 2000, pessoa: { nome: 'João' } }),
        L('pagar', { descricao: 'Aluguel', valor: 700, categoriaId: 'cat-adm-aluguel', contaId: 'conta-caixa', vencimento: hj, competencia: hj, situacao: 'pago', pagoEm: hj, valorPago: 700 })
      ]));
      const e1 = RF.estrutura('lancamentos', { tipo: 'receber', filtro: 'todos', agrupar: 'situacao' });
      const tab = e1.blocos.filter(Boolean).find(function (b) { return b.cols; });
      ok('relatório de contas a receber: grupos, subtotais e total', /CONTAS A RECEBER/.test(e1.titulo) && e1.deitado && tab.linhas.filter(function (l) { return l.grupo; }).length === 2 &&
        tab.linhas[tab.linhas.length - 1].total && tab.linhas[tab.linhas.length - 1].celulas[6].v === 3000, JSON.stringify(tab.linhas.map(function (l) { return l.grupo || (l.total ? 'T' : l.subtotal ? 'S' : 'L'); })));
      ok('relatório de inadimplência', RF.estrutura('atrasos', { tipo: 'receber' }).indicadores[0][1] === U.brl(1000));
      const tipos = ['resumo', 'fluxo', 'movimento', 'extrato', 'categorias', 'dre', 'obras', 'comissoes'];
      const falhas = tipos.filter(function (t) { try { const e = RF.estrutura(t, {}); return !(e.titulo && e.arquivo && Array.isArray(e.blocos)); } catch (x) { return t + ': ' + x.message; } });
      ok('relatórios: todos montam (resumo, fluxo, movimento, extrato, categorias, DRE, obras, comissões)', falhas.length === 0, JSON.stringify(falhas));
      const ex = RF.estrutura('extrato', { contaId: 'conta-caixa', de: F.somarDias(hj, -1) });
      ok('extrato: saldo anterior, entradas, saídas e saldo final', ex.indicadores[0][1] === U.brl(500) && ex.indicadores[1][1] === U.brl(2000) && ex.indicadores[2][1] === U.brl(700) && ex.indicadores[3][1] === U.brl(1800));
      const csv = RF.csv('lancamentos', { tipo: 'receber', filtro: 'todos', agrupar: '' });
      ok('planilha do relatório: ; e vírgula decimal, valores como número', /^﻿CONTAS A RECEBER/.test(csv.texto) && /;1000\r\n|;1000$/m.test(csv.texto) && /Vencimento;Descrição;Cliente;Categoria;Conta;Situação;Valor/.test(csv.texto) && /\.csv$/.test(csv.nome), csv.texto.slice(0, 300));
      let erroObra = '';
      try { RF.estrutura('obra', { id: 'nada' }); } catch (x) { erroObra = x.message; }
      ok('apuração de obra inexistente é recusada', /não encontrada/.test(erroObra));
      const m = RF.montar(RF.estrutura('dre', {}), { empresa: U.clone(D.empresa) }, { logo: { w: 100, h: 50, dataURL: 'data:image/png;base64,iVBORw0KGgo=', ext: 'png' }, imagens: {} });
      ok('DRE em página deitada (A4/carta na horizontal) com gráfico', m.papel.w > m.papel.h && m.k > 1.3 && Object.keys(m.imagens).length === 1 && /^data:image\/png/.test(m.imagens.graf1));
    } finally {
      chaves.forEach(function (k) { if (guardado[k] == null) localStorage.removeItem('gsp.' + k); else localStorage.setItem('gsp.' + k, guardado[k]); });
    }
  })();

  // ---------------------------------------------------------------- assinaturas (imagem, guardada, gov.br)
  (function () {
    const A = App.Assinatura;
    const enc = function (t) { return Array.from(new TextEncoder().encode(t)); };
    const cn = function (t) { const b = enc(t); return [0x06, 0x03, 0x55, 0x04, 0x03, 0x0C, b.length].concat(b); };
    const hex = function (arr) { return arr.map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); };
    const pdf = function (der, extra) {
      const s = '%PDF-1.7\n1 0 obj << /Type /Sig /ByteRange [0 100 300 50] /Contents <' + hex(der) + '0'.repeat(80) + '> ' + (extra || '') + ' >> endobj\n%%EOF';
      return new Uint8Array(Array.from(s).map(function (c) { return c.charCodeAt(0); }));
    };
    const gov = A.analisarPdf(pdf([0x30, 0x82].concat(cn('AC Final do Governo Federal do Brasil v1'), cn('JOSÉ DA SILVA:12345678900'), enc(' Governo Federal ')), "/M (D:20261031101500-03'00')"));
    ok('gov.br: PDF assinado conferido — emissor, signatário sem o CPF e data', gov.pdf && gov.assinado && gov.quantidade === 1 && gov.emissor === 'gov.br' &&
      JSON.stringify(gov.signatarios) === '["JOSÉ DA SILVA"]' && gov.autoridades.length === 1 && gov.data === '2026-10-31T10:15:00', JSON.stringify(gov));
    const icp = A.analisarPdf(pdf([0x30].concat(cn('AC SOLUTI Multipla v5'), cn('Autoridade Certificadora Raiz Brasileira v5'), cn('EMPRESA SOLAR LTDA:12345678000199'), enc('ICP-Brasil'))));
    ok('certificado ICP-Brasil: emissor e titular (sem CNPJ)', icp.assinado && icp.emissor === 'ICP-Brasil' && JSON.stringify(icp.signatarios) === '["EMPRESA SOLAR LTDA"]' && icp.data === '', JSON.stringify(icp));
    const semAss = A.analisarPdf(new Uint8Array(Array.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF').map(function (c) { return c.charCodeAt(0); })));
    ok('PDF sem assinatura digital e arquivo que não é PDF', semAss.pdf && !semAss.assinado && !A.analisarPdf(new Uint8Array([1, 2, 3])).pdf);
    igual('descrição da assinatura digital', A.descricaoDigital({ fotoId: 'x', emissor: 'gov.br', signatarios: ['JOSÉ DA SILVA'], assinadoEm: '2026-10-31T10:15:00' }), 'Assinado digitalmente pelo gov.br por JOSÉ DA SILVA em 31/10/2026');
    ok('como cada assinatura foi feita (tela, imagem, guardada; antigas = tela)', /^Assinado na tela em 31\/10\/2026 às/.test(A.descricao({ fotoId: 'a', em: '2026-10-31T09:05:00', tipo: 'tela' })) &&
      /^Imagem da assinatura incluída em/.test(A.descricao({ fotoId: 'a', em: '2026-10-31T09:05:00', tipo: 'imagem' })) &&
      /^Assinatura guardada aplicada em/.test(A.descricao({ fotoId: 'a', em: '2026-10-31T09:05:00', tipo: 'guardada' })) &&
      /^Assinado na tela em/.test(A.descricao({ fotoId: 'a', em: '2026-10-31T09:05:00' })) && A.descricao(A.vazia()) === '' && A.vazia().tipo === '');
  })();

  // ---------------------------------------------------------------- conclusão da instalação
  (function () {
    const I = App.Instalacao;
    const nova = function () {
      const i = { etapas: [I.novaEtapa('Projeto', 5), I.novaEtapa('Kit', 10), I.novaEtapa('Instalação', 3), I.novaEtapa('Vistoria', 7)], historico: [], situacao: 'pausada' };
      I.mudarEtapa(i, i.etapas[0], 'concluida', '2026-10-01');
      I.mudarEtapa(i, i.etapas[1], 'andamento', '2026-10-05');
      return i;
    };
    const i = nova();
    const n = I.concluir(i, '2026-10-30', 'dono@x.com');
    ok('concluir: etapas que faltam concluídas na data, obra pausada volta a ativa', n === 3 && I.status(i) === 'concluida' && i.etapas[0].concluidoEm === '2026-10-01' &&
      i.etapas.slice(1).every(function (e) { return e.concluidoEm === '2026-10-30'; }) && i.etapas[1].iniciadoEm === '2026-10-05' && i.etapas[2].iniciadoEm === '2026-10-30' && i.situacao === 'ativa');
    ok('concluir: guarda como estavam as etapas e registra no histórico', i.conclusao.data === '2026-10-30' && i.conclusao.por === 'dono@x.com' && i.conclusao.antes.length === 4 &&
      i.conclusao.situacaoAntes === 'pausada' && /✅ Instalação concluída em 30\/10\/2026 \(3 etapas concluídas de uma vez\)/.test(JSON.stringify(i.historico)));
    igual('data de conclusão (a do botão)', I.dataConclusao(i), '2026-10-30');
    i.etapas.push(I.novaEtapa('Etapa criada depois', 1));
    i.etapas[4].status = 'concluida';
    igual('desfazer: restaura as etapas', I.desfazerConclusao(i), 'restaurada');
    ok('desfazer: etapas como estavam, situação anterior e a criada depois intacta', i.etapas[0].status === 'concluida' && i.etapas[1].status === 'andamento' && i.etapas[1].concluidoEm === '' &&
      i.etapas[2].status === 'pendente' && i.etapas[2].iniciadoEm === '' && i.etapas[4].status === 'concluida' && i.situacao === 'pausada' && i.conclusao === null && I.dataConclusao(i) === '' &&
      /Conclusão da instalação desfeita: as etapas voltaram como estavam/.test(JSON.stringify(i.historico)));
    const m = nova();
    m.situacao = 'ativa';
    m.etapas.forEach(function (e) { I.mudarEtapa(m, e, 'concluida', '2026-10-20'); });
    ok('todas as etapas concluídas não concluem a obra: fica pronta para concluir pelo botão', I.status(m) === 'andamento' && I.prontaParaConcluir(m) && I.dataConclusao(m) === '' && I.desfazerConclusao(m) === '');
    I.concluir(m, '2026-10-21');
    ok('pronta para concluir → botão: concluída sem etapas pendentes', I.status(m) === 'concluida' && m.conclusao.etapas === 0 && I.dataConclusao(m) === '2026-10-21' && !I.prontaParaConcluir(m));
    const legado = { etapas: m.etapas, historico: [], conclusao: { data: '2026-10-20', antes: null, legado: true } };
    ok('obra antiga (migrada) desfeita: volta para em andamento com as etapas concluídas', I.desfazerConclusao(legado) === 'removida' && I.status(legado) === 'andamento' && I.prontaParaConcluir(legado));
    const vazia = { etapas: [], historico: [] };
    ok('concluir obra sem etapas cria uma etapa concluída', I.concluir(vazia, '2026-10-30') === 1 && I.status(vazia) === 'concluida' && vazia.etapas.length === 1);
    const txt = App.Envio.mensagem({ empresa: { nomeCurto: 'Gênesis' }, textos: {} }, 'avisoConclusao', { cliente: 'Maria Teste', sistema: ' de 5,6 kWp', data: '30/10/2026', link: '', acompanhamento: '' });
    ok('mensagem de conclusão: sem link, as linhas do relatório e da página saem', /^Olá, Maria! 🎉/.test(txt) && /sistema de energia solar de 5,6 kWp foi concluída em 30\/10\/2026/.test(txt) && !/\{|Relatório de instalação|Acompanhe a sua obra/.test(txt) && /Gênesis$/.test(txt), txt);
  })();

  // ---------------------------------------------------------------- etapa de projeto (ID na concessionária), checklists editáveis
  (function () {
    const I = App.Instalacao, A = App.Acompanhamento, K = App.Checklist, O = App.Ordem, S = App.Store;
    // modelo em linhas → grupos
    const mod = K.doModelo('Item solto\n# Segurança\n- EPI conferido\n• Bloqueio\n\n# Ensaios\nIsolamento', 'Geral');
    igual('checklist: modelo em linhas vira grupos (itens antes do título no grupo padrão, marcadores tirados)', JSON.stringify(mod),
      JSON.stringify([{ titulo: 'Geral', itens: ['Item solto'] }, { titulo: 'Segurança', itens: ['EPI conferido', 'Bloqueio'] }, { titulo: 'Ensaios', itens: ['Isolamento'] }]));
    const gs = [K.grupo('SEGURANÇA', ['epi conferido'])];
    gs[0].itens[0].ok = true; gs[0].itens[0].obs = 'ok às 8h';
    const r1 = K.mesclar(gs, mod);
    ok('checklist: incluir o modelo acrescenta só o que falta (sem acento/maiúscula), sem desmarcar', r1.grupos === 2 && r1.itens === 3 && gs.length === 3 && gs[0].itens.length === 2 &&
      gs[0].itens[0].ok && gs[0].itens[0].obs === 'ok às 8h' && gs[0].titulo === 'SEGURANÇA', r1);
    const r2 = K.mesclar(gs, mod);
    ok('checklist: incluir de novo não duplica', r2.grupos === 0 && r2.itens === 0 && gs.length === 3);
    gs[2].naoSeAplica = true;
    igual('checklist: progresso ignora grupo "não se aplica"', JSON.stringify(K.progresso(gs)), JSON.stringify({ feitos: 1, total: 3 }));
    // OS: checklist de manutenção pelo botão
    ['preventiva', 'corretiva', 'preditiva'].forEach(function (t) {
      const os = { tipo: t };
      const r = O.incluirChecklist(os, t, {});
      const p = K.progresso(os.checklist);
      ok('OS: checklist de manutenção ' + t + ' incluído pelo botão', r.grupos >= 3 && r.itens >= 10 && p.total === r.itens && p.feitos === 0 && O.CHECKLISTS.some(function (m) { return m.tipo === t; }), r);
    });
    const osP = { checklist: [] };
    O.incluirChecklist(osP, 'preditiva', {});
    ok('OS: preditiva com termografia (IEC 62446-3) e curva I-V', osP.checklist.some(function (g) { return /Termografia/.test(g.titulo); }) && osP.checklist.some(function (g) { return /Curva I-V/.test(g.titulo); }));
    const osE = { checklist: [] };
    O.incluirChecklist(osE, 'corretiva', { checklistCorretiva: ['# Meu grupo', 'Trocar fusível'] });
    igual('OS: modelo editado em Textos padrão', JSON.stringify(osE.checklist.map(function (g) { return [g.titulo, g.itens.map(function (x) { return x.texto; })]; })), JSON.stringify([['Meu grupo', ['Trocar fusível']]]));
    ok('OS: nova ordem já tem o checklist vazio', Array.isArray(O.nova(ctxReferencia()).checklist));
    // instalação: itens recomendados (NBR 16274)
    const inst = I.nova(ctxReferencia());
    const antes = K.progresso(inst.checklistInstalacao).total;
    const rr = I.incluirRecomendados(inst, {});
    ok('instalação: itens recomendados de comissionamento (NBR 16274) incluídos sem duplicar', rr.itens > 10 && K.progresso(inst.checklistInstalacao).total === antes + rr.itens &&
      inst.checklistInstalacao.some(function (g) { return /NBR 16274/.test(g.titulo); }) && I.incluirRecomendados(inst, {}).itens === 0, rr);
    // etapa de projeto: ID do projeto na concessionária na mensagem
    const ctxA = ctxReferencia();
    ctxA.empresa = Object.assign({}, ctxA.empresa, { nomeCurto: 'Gênesis' });
    const ob = Object.assign(I.nova(ctxA), { clienteNome: 'Maria', concessionaria: 'Energisa MS', projetoId: ' 2026-123456 ', art: 'MS20260001' });
    const ep = ob.etapas.find(function (e) { return /projeto/i.test(e.titulo); });
    ok('etapa de projeto: a primeira com "projeto" no título', !!ep && I.ehEtapaProjeto(ob, ep) && !I.ehEtapaProjeto(ob, ob.etapas.find(function (e) { return e !== ep; })));
    igual('etapa de projeto: concessionária da obra', I.concessionariaDe(ob, ctxA), 'Energisa MS');
    I.mudarEtapa(ob, ep, 'concluida', '2026-10-30');
    const m1 = A.mensagemEtapa(ob, ctxA, ep, '');
    ok('aviso da etapa de projeto: ID do projeto na concessionária e ART logo depois da etapa', /\*.*Projeto.*\*\.\n🔢 ID do projeto elétrico na Energisa MS: \*2026-123456\*\n📝 ART nº MS20260001/.test(m1), m1);
    const outra = ob.etapas.find(function (e) { return e !== ep; });
    ok('aviso de outra etapa: sem o ID do projeto', A.mensagemEtapa(ob, ctxA, outra, '').indexOf('ID do projeto') < 0);
    ob.projetoId = '';
    ok('aviso da etapa de projeto sem ID: nenhuma linha vazia ou marcador', !/\{detalhe\}|ID do projeto|\n\n\n/.test(A.mensagemEtapa(ob, ctxA, ep, '')));
    ob.projetoId = '99'; ob.art = ''; ob.concessionaria = '';
    const ctxM = Object.assign({}, ctxA, { textos: Object.assign({}, ctxA.textos, { avisoEtapa: 'Oi {cliente}, etapa *{etapa}* ok.\nFim' }) });
    igual('modelo antigo sem {detalhe}: o ID entra depois da linha da etapa', A.mensagemEtapa(ob, ctxM, ep, ''), 'Oi Maria, etapa *' + ep.titulo + '* ok.\n🔢 ID do projeto elétrico na concessionária: *99*\nFim');
    // migração v14: obras com todas as etapas concluídas continuam concluídas
    const chaves = ['col.instalacoes', 'v'];
    const guardado = {};
    chaves.forEach(function (k) { guardado[k] = localStorage.getItem('gsp.' + k); });
    try {
      const e1 = [I.novaEtapa('A', 1), I.novaEtapa('B', 1)];
      e1[0].status = 'concluida'; e1[0].concluidoEm = '2026-09-01'; e1[1].status = 'concluida'; e1[1].concluidoEm = '2026-09-15';
      const e2 = [I.novaEtapa('A', 1), I.novaEtapa('B', 1)];
      e2[0].status = 'concluida'; e2[0].concluidoEm = '2026-09-01';
      localStorage.setItem('gsp.col.instalacoes', JSON.stringify([
        { id: 'mi1', etapas: e1, historico: [], situacao: 'ativa', atualizadoEm: '2026-09-16T10:00:00Z' },
        { id: 'mi2', etapas: e2, historico: [], situacao: 'ativa' },
        { id: 'mi3', etapas: U.clone(e1), historico: [], situacao: 'ativa', conclusao: { data: '2026-10-01', antes: [] } }
      ]));
      S.migrar(13);
      const g1 = S.get('instalacoes', 'mi1'), g2 = S.get('instalacoes', 'mi2'), g3 = S.get('instalacoes', 'mi3');
      ok('migração v14: obra antiga com todas as etapas concluídas continua concluída (data da última etapa)', I.status(g1) === 'concluida' && g1.conclusao.data === '2026-09-15' && g1.conclusao.legado && I.dataConclusao(g1) === '2026-09-15', g1.conclusao);
      ok('migração v14: obra em andamento e conclusão pelo botão ficam como estavam', !g2.conclusao && I.status(g2) === 'andamento' && g3.conclusao.data === '2026-10-01' && !g3.conclusao.legado);
      igual('migração v14 → v16: versão da base', localStorage.getItem('gsp.v'), '22');
    } finally {
      chaves.forEach(function (k) { if (guardado[k] == null) localStorage.removeItem('gsp.' + k); else localStorage.setItem('gsp.' + k, guardado[k]); });
    }
  })();

  // ---------------------------------------------------------------- kits fotovoltaicos (kit fechado)
  (function () {
    const K = App.Kit, Cp = App.Compra, F = App.Fin;
    const ctxK = ctxReferencia();
    const eqs = ctxK.equipamentos;
    const kit = function (x) { return Object.assign(K.novo(), { nome: 'Kit teste', fornecedor: 'Dist', valor: 9000, frete: 350, itens: [K.novoItem({ tipo: 'modulo', equipamentoId: 'mod-dmegc-625', qtd: 8 }), K.novoItem({ tipo: 'inversor', equipamentoId: 'inv-sofar-4', qtd: 1 })] }, x || {}); };
    const k1 = kit();
    igual('kit: custo = valor fechado + frete', K.custo(k1), 9350);
    igual('kit: potência pelos módulos do cadastro (8 × 625 Wp)', K.potencia(k1, eqs), 5);
    igual('kit: potência informada prevalece', K.potencia(kit({ potenciaKwp: 5.5 }), eqs), 5.5);
    igual('kit: nome sugerido curto (fabricante + potência)', K.nomeSugerido(k1, eqs), 'Kit 5 kWp — 8× DMEGC 625 Wp + 1× Sofar 4 kW');
    igual('kit: tipo do item pela descrição', ['MODULO FOTOVOLTAICO 625W', 'Microinversor Hoymiles', 'INVERSOR HIBRIDO DEYE 5KW', 'Inversor Sofar 4kW', 'BATERIA LITIO 5,12 KWH', 'ESTRUTURA P/ 4 MODULOS', 'Cabo solar 6mm'].map(K.tipoItem).join(','),
      'modulo,micro,hibrido,inversor,bateria,estrutura,material');
    igual('kit: validade (sem, válida, vence, vencida)', [K.validade({}, '2026-11-01').estado, K.validade({ validade: '2026-11-20' }, '2026-11-01').estado, K.validade({ validade: '2026-11-03' }, '2026-11-01').estado,
      K.validade({ validade: '2026-10-30' }, '2026-11-01').estado].join(','), 'sem,ok,vence,vencida');
    igual('kit: texto da cotação vencida', K.textoValidade({ validade: '2026-10-30' }, '2026-11-01'), 'cotação vencida há 2 dias (30/10/2026)');
    // ordem para a proposta: mesmo tipo e potência mais próxima
    const p = Object.assign(App.Calc.novaProposta(ctxK), { consumoMedio: 650, moduloId: 'mod-dmegc-625' });
    const r = App.Calc.calcular(U.clone(p), ctxK);
    const kG = kit({ id: 'kg', nome: 'Grande', itens: [K.novoItem({ tipo: 'modulo', equipamentoId: 'mod-dmegc-625', qtd: 14 })] });
    const kH = kit({ id: 'kh', nome: 'Híbrido', tipo: 'hibrido' });
    const kI = kit({ id: 'ki', nome: 'Inativo', ativo: false });
    const sug = K.sugerir([kG, kH, Object.assign(k1, { id: 'k1' }), kI], p, r, eqs, '2026-11-01');
    igual('kit: sugestões — mesmo tipo e potência mais próxima primeiro, inativo fora', sug.map(function (x) { return x.kit.nome; }).join(','), 'Kit teste,Grande,Híbrido');
    ok('kit: potência próxima até 10% da necessária', sug[0].proximo === (Math.abs(5 - r.kwpNecessario) / r.kwpNecessario <= 0.1) && sug[1].proximo === false && sug[0].dif < 0.2, { nec: r.kwpNecessario, s: sug.map(function (x) { return x.dif; }) });
    // aplicar na proposta
    const pa = U.clone(p);
    const ap = K.aplicar(pa, k1, eqs);
    ok('kit aplicado: módulo, quantidades, inversor, valor do kit e vínculo', pa.moduloId === 'mod-dmegc-625' && pa.nModulos === '8' && pa.inversorId === 'inv-sofar-4' && pa.nInversores === '1' && pa.topologia === 'string' &&
      pa.kitManual === true && pa.kitValor === 9350 && pa.kitId === 'k1' && pa.kitAplicadoEm && !ap.avisos.length, pa);
    const ra = App.Calc.calcular(U.clone(pa), ctxK);
    igual('kit aplicado: kit da proposta = custo do kit', ra.kit, 9350);
    const pm = U.clone(p);
    const am = K.aplicar(pm, kit({ tipo: 'micro' }), eqs);
    ok('kit de micro em proposta string: passa a microinversores e avisa o inversor de outro tipo', pm.topologia === 'micro' && !pm.inversorId && am.avisos.length === 1 && /não é do tipo da proposta/.test(am.avisos[0]), am);
    const avs = K.conferir(Object.assign(U.clone(p), { tipoSistema: 'ongrid' }), kit({ tipo: 'hibrido', validade: '2026-10-30', itens: [K.novoItem({ tipo: 'modulo', equipamentoId: 'mod-dmegc-625', qtd: 14 }), K.novoItem({ tipo: 'inversor', descricao: 'Inversor X', qtd: 1 })] }), r, eqs, '2026-11-01');
    ok('kit: avisos de potência, cotação vencida, tipo diferente e item fora do cadastro', avs.length === 4 && /acima da necessária/.test(avs[0].texto) && avs[1].tipo === 'erro' && /vencida/.test(avs[1].texto) && /híbrido/.test(avs[2].texto) && /não está ligado ao cadastro/.test(avs[3].texto),
      avs.map(function (a) { return a.texto; }));
    // preço do kit alterado → proposta em aberto acompanha (uma vez)
    const kp = U.clone(k1);
    ok('kit: salvar sem mudar o preço não marca mudança', K.registrarPreco(kp, U.clone(kp)) === false);
    kp.precoAtualizadoEm = '2000-01-01T00:00:00.000Z';
    igual('kit: proposta aplicada depois da última mudança de preço não muda', K.atualizarNaProposta(U.clone(pa), [kp]), null);
    kp.valor = 9500;
    ok('kit: mudança de preço registrada com histórico', K.registrarPreco(kp, k1) && kp.precos.length === 1 && kp.precos[0].valor === 9500 && kp.precoAtualizadoEm > pa.kitAplicadoEm);
    const pu = U.clone(pa);
    const up = K.atualizarNaProposta(pu, [kp]);
    ok('kit: proposta em aberto recebe o preço novo (antes → depois)', up && up.antes === 9350 && up.depois === 9850 && pu.kitValor === 9850 && K.atualizarNaProposta(pu, [kp]) === null, up);
    igual('kit: sem o kit na lista, nada muda', K.atualizarNaProposta(U.clone(pa), []), null);
    // salvar como kit (proposta)
    const kd = K.deProposta(pa, ra, eqs);
    ok('kit a partir da proposta: composição, tipo e valor', kd.itens.length === 2 && kd.itens[0].equipamentoId === 'mod-dmegc-625' && kd.itens[0].qtd === 8 && kd.itens[1].equipamentoId === 'inv-sofar-4' && kd.tipo === 'ongrid' && kd.valor === 9350 && /^Kit 5 kWp/.test(kd.nome), kd);
    // orçamento do distribuidor → kit
    const c = Object.assign(Cp.nova(), { id: 'c1', numero: 'PC-1', data: '2026-11-01', validade: '2026-11-08', fornecedor: { nome: 'Atacado' }, desconto: 100, frete: 300, docFornecedor: 'ORC-1',
      itens: [Cp.novoItem({ descricao: 'MODULO FOTOVOLTAICO DMEGC 625W', qtd: 10, total: 7000 }), Cp.novoItem({ descricao: 'INVERSOR SOFAR 4KTL 4KW', qtd: 1, total: 3500 }), Cp.novoItem({ descricao: 'ESTRUTURA P/ 4 MODULOS', qtd: 3, total: 780 })] });
    const kc = K.deCompra(c, eqs);
    ok('kit a partir do orçamento: tipos, equipamentos sugeridos (só os principais), valor fechado (− desconto), frete e validade',
      kc.itens.map(function (i) { return i.tipo + ':' + i.equipamentoId; }).join(',') === 'modulo:mod-dmegc-625,inversor:inv-sofar-4,estrutura:' && kc.valor === 11180 && kc.frete === 300 && K.custo(kc) === 11480 &&
      kc.validade === '2026-11-08' && kc.fornecedor === 'Atacado' && kc.compraId === 'c1' && kc.tipo === 'ongrid' && K.potencia(kc, eqs) === 6.25, kc);
    // kit → pedido de compra (kit fechado)
    const pc = K.paraCompra(Object.assign(k1, { cotacao: '2026-11-01' }), eqs, { propostaId: 'p1', instalacaoId: 'i1', numeroProposta: 'GE-1' });
    ok('pedido do kit: kit fechado numa linha, frete, total e composição', pc.itens.length === 1 && /^Kit fotovoltaico — Kit teste \(kit fechado\)$/.test(pc.itens[0].descricao) && Cp.totais(pc).total === 9350 && pc.frete === 350 &&
      pc.kitId === 'k1' && pc.kitFechado && pc.propostaId === 'p1' && pc.instalacaoId === 'i1' && pc.situacao === 'pedido' && /Composição do kit: 8× DMEGC .*\+ 1× Sofar/.test(pc.observacoes) && /Proposta GE-1/.test(pc.observacoes), pc);
    const base = F.baseDe('compra', Object.assign({}, pc, { numero: 'PC-2' }), ctxK);
    ok('lançamento a pagar do pedido do kit: custo do kit da obra', base.base.categoriaId === 'cat-cus-kit' && base.base.obraId === 'p1' && base.total === 9350, base.base);
    igual('lançamento de pedido comum continua como material', F.baseDe('compra', c, ctxK).base.categoriaId, 'cat-cus-materiais');
    // resultado por obra: kit previsto × comprado
    const pAprov = Object.assign(U.clone(pa), { id: 'p1', status: 'aprovada' });
    const compras = [Object.assign(U.clone(pc), { id: 'pc1', numero: 'PC-9' }), Object.assign(U.clone(pc), { id: 'pc2', numero: 'PC-8', situacao: 'cotacao' }), Object.assign(U.clone(pc), { id: 'pc3', propostaId: 'outra', instalacaoId: '' })];
    const A = App.Acesso;
    ok('kits: administrador e vendedor (custos); técnico não vê', A.podeLer('kits', 'admin') && A.podeGravar('kits', 'vendedor') && A.rota('/kits', 'vendedor') && !A.podeLer('kits', 'tecnico') && !A.rota('/kits', 'tecnico') &&
      App.Nuvem.regras('x@y.com').indexOf("'kits'") < 0);
    igual('pedidos do kit da obra: só os feitos/recebidos da proposta ou da obra', K.comprasDaObra(compras, pAprov, null).map(function (x) { return x.id; }).join(), 'pc1');
    const cats = U.clone(D.categoriasFin);
    const a1 = F.apuracaoObra(pAprov, [], cats, ctxK, { aliquota: 0, instalacoes: [], compras: compras });
    const l1 = a1.linhas.find(function (x) { return x.id === 'kit'; });
    ok('resultado por obra: sem lançamento do kit, o realizado é o pedido de compra do kit', l1.previsto === 9350 && l1.realizado === 9350 && /pedido de compra do kit PC-9/.test(l1.nota) && a1.kitPedidos.n === 1 && a1.kitPedidos.total === 9350, l1);
    const lanc = Object.assign(F.novoLancamento('pagar', { valor: 9400, categoriaId: 'cat-cus-kit', obraId: 'p1', descricao: 'Kit' }), { id: 'l1' });
    const a2 = F.apuracaoObra(pAprov, [lanc], cats, ctxK, { aliquota: 0, instalacoes: [], compras: compras });
    const l2 = a2.linhas.find(function (x) { return x.id === 'kit'; });
    ok('resultado por obra: com o lançamento do kit, vale o lançado e o pedido aparece na nota (sem somar duas vezes)', l2.realizado === 9400 && /PC-9: R\$\s?9\.350,00/.test(l2.nota), l2);
  })();

  // ---------------------------------------------------------------- homologação (memorial Energisa V6)
  (function () {
    const H = App.Homologacao, f = H.fmt;
    const L = { versao: 'V6', distribuidoras: { EMS: {
      modulos: { '10 - JINKO SOLAR': ['556 - JKM440M-6TL4-V', '557 - JKM550M-72HL4-V'], '30 - CANADIAN SOLAR': ['1 - CS3W-450MS'] },
      inversores: { '27 - SOFAR': ['96 - 3KTLM-G2', '98 - 4KTLM-G2'], '5 - GROWATT': ['10 - MIN 5000TL-X'] } } } };
    const lista = H.listaDe(L, 'EMS');
    igual('homologação: formato Geral da planilha (vírgula, sem zeros à direita, 10 algarismos)', [f.geral(0.4), f.geral(4.5), f.geral('0,59'), f.geral(1 / 3), f.geral(''), f.geral(220)].join('|'), '0,4|4,5|0,59|0,3333333333||220');
    igual('homologação: duas casas (0.00)', [f.dec2(4.5), f.dec2(0.236), f.dec2('')].join('|'), '4,50|0,24|');
    igual('homologação: máscaras de telefone, CPF/CNPJ e CEP', [f.telefone('67999990000'), f.telefone('6733985057'), f.documento('12345678909'), f.documento('12345678000190'), f.cep('79300000')].join('|'),
      '(67) 9 9999-0000|(67) 3398-5057|123.456.789-09|12.345.678/0001-90|79300-000');
    igual('homologação: distribuidora pelo nome da concessionária', ['Energisa Mato Grosso do Sul', 'Energisa Mato Grosso', 'Energisa Tocantins', 'Energisa Paraíba', 'Energisa Sul Sudeste', ''].map(H.distribuidora).join(','), 'EMS,EMT,ETO,EPB,ESS,EMS');
    ok('homologação: contatos e tensões da EMS como na planilha', H.contatos('EMS').email === 'projetosparticulares.ems@energisa.com.br' && H.contatos('EMS').area === 'DCMD/SPRO' && H.tensoes('EMS').join() === '127,220,254,13.8kV,34.5kV');
    // lista oficial: casamento do equipamento do CRM
    const c1 = H.casar(lista.modulos, 'Jinko', 'JKM440M-6TL4-V', 440), c2 = H.casar(lista.modulos, 'Jinko Solar', 'Tiger Neo 580', 580), c3 = H.casar(lista.modulos, 'DMEGC', 'DM625G12RT-B66HBW-P', 625);
    const c4 = H.casar(lista.inversores, 'Sofar', '4KTLM-G2', 4000), c5 = H.casar(lista.inversores, 'Sofar', '4KTL2-G3', 4000);
    ok('lista oficial: na lista, fabricante sem o modelo (OUTRO) e fora da lista (OUTROS/OUTRO)',
      c1.fab === '10 - JINKO SOLAR' && c1.modelo === '556 - JKM440M-6TL4-V' && c1.situacao === 'lista' && c2.fab === '10 - JINKO SOLAR' && c2.modelo === 'OUTRO' && c2.situacao === 'modelo' &&
      c3.fab === 'OUTROS' && c3.modelo === 'OUTRO' && c3.situacao === 'fora' && c4.modelo === '98 - 4KTLM-G2' && c5.situacao === 'modelo', [c1, c2, c3, c4, c5]);
    igual('lista oficial: situação da escolha', [H.situacao(lista.inversores, '27 - SOFAR', '98 - 4KTLM-G2'), H.situacao(lista.inversores, '27 - SOFAR', 'OUTRO'), H.situacao(lista.inversores, 'OUTROS', 'OUTRO'),
      H.situacao(lista.inversores, '27 - SOFAR', '10 - MIN 5000TL-X')].join(), 'lista,modelo,fora,modelo');
    ok('checklist padrão: pessoa física (1.2) ou jurídica (1.1); vistoria após a instalação = NÃO', H.checklistPadrao('12345678909')['1.2'] === 'X' && !H.checklistPadrao('12345678909')['1.1'] &&
      H.checklistPadrao('12345678000190')['1.1'] === 'X' && H.checklistPadrao('')['3.1'] === 'NÃO');
    // memorial completo (projetista) para as fórmulas, observações, páginas e pendências
    const base = function () {
      return { versao: 'V6', distribuidora: 'EMS', uc: '1234567890', classe: 'RESIDENCIAL', titular: 'João Exemplo da Silva', logradouro: 'Rua das Palmeiras', numero: '100', bairro: 'Centro',
        cidade: 'Corumbá', uf: 'MS', cep: '79300000', email: 'cliente@exemplo.com.br', telefone: '', celular: '67999990000', documento: '12345678909', tensao: '220', conexao: 'BIFÁSICO', ramal: 'AÉREO',
        potInstalada: '', fonte: H.FONTES[0], tipoGeracao: H.TIPOS_GERACAO[1], resp: { nome: '', telefone: '', email: '' },
        cargas: [{ qtd: '10', equip: 'Iluminação', w: '40', fator: '0,59' }, { qtd: '1', equip: 'Chuveiro', w: '4500', fator: '1' }],
        checklist: H.checklistPadrao('12345678909'), padrao: { disjGeral: '40', fatorPot: '0,92', modalidade: H.MODALIDADES[0], potTrafo: '', hastes: '1' },
        protecoes: { dpsCa: '45', disjCa: '25', dpsCc: '40', disjCc: '16' }, utm: { fuso: '21K', x: '437512', y: '7895230' }, tipoTensao: 'BAIXA', cabos: '1',
        bitolas: { fase: '10', neutro: '10', terra: '10' }, gdInstalado: 'NÃO', previsao: { mes: 'FEVEREIRO', ano: '2027' }, zona: 'URBANO',
        modulos: [{ qtd: '8', fab: 'OUTROS', modelo: 'OUTRO', area: '22,4', pot: '0,625', crm: 'DMEGC DM625G12RT-B66HBW-P' }],
        inversores: [{ qtd: '1', fab: '27 - SOFAR', modelo: '98 - 4KTLM-G2', pot: '4', tensao: '220', crm: 'Sofar 4KTLM-G2' }],
        gd: { modulos: [], inversores: [] }, beneficiarias: [], observacoes: '', assinarProjetista: true };
    };
    const h1 = base();
    const k1 = H.calcular(h1);
    ok('fórmulas: potência total = qtd × W / 1000; demanda = fator × potência; totais', k1.cargas[0].kw === 0.4 && Math.abs(k1.cargas[0].dem - 0.236) < 1e-9 && k1.cargas[1].dem === 4.5 &&
      Math.abs(k1.totKw - 4.9) < 1e-9 && Math.abs(k1.totDem - 4.736) < 1e-9, k1.cargas);
    ok('fórmulas: potência instalada em branco = demanda da relação de carga; digitada prevalece', Math.abs(k1.potInstalada - 4.736) < 1e-9 && H.calcular(Object.assign(base(), { potInstalada: '7,5' })).potInstalada === 7.5);
    ok('fórmulas: potência de geração = MIN(módulos; inversores) + MIN(GD existente)', k1.modTot === 5 && k1.invTot === 4 && k1.potGeracao === 4 && k1.nFases === 2 && !k1.temGd);
    const h2 = base();
    h2.gd.modulos = [{ qtd: '6', fab: '10 - JINKO SOLAR', modelo: '556 - JKM440M-6TL4-V', area: '', pot: '0,44', crm: '' }];
    h2.gd.inversores = [{ qtd: '1', fab: '27 - SOFAR', modelo: '96 - 3KTLM-G2', pot: '3', tensao: '220', crm: '' }];
    h2.beneficiarias = [{ uc: '9876543210', nome: 'João Exemplo da Silva', cpf: '12345678909', endereco: 'Rua das Acácias, 50', pct: '60' }, { uc: '', nome: 'linha vazia', cpf: '', endereco: '', pct: '10' }];
    const k2 = H.calcular(h2);
    ok('fórmulas: com GD existente soma MIN(2,64; 3) = 6,64 kW; UC beneficiária só com código', Math.abs(k2.potGeracao - 6.64) < 1e-9 && k2.temGd && k2.beneficiarias.length === 1, k2);
    igual('páginas: sem condicionais (6, na ordem da planilha)', H.paginas(h1).join(), 'solicitacao,carga,checklist,memorial,memorial2,diagrama');
    igual('páginas: GD existente e UCs beneficiárias entram nos lugares da planilha (8)', H.paginas(h2).join(), 'solicitacao,carga,checklist,gd,memorial,memorial2,beneficiarias,diagrama');
    igual('observações: modelo fora da lista entra automático (em maiúsculas); inversor da lista não', H.observacoes(h1, L), 'MODELO MODULO: DMEGC DM625G12RT-B66HBW-P');
    const h3 = base(); h3.inversores[0].modelo = 'OUTRO'; h3.inversores[0].crm = 'Sofar 4KTL2-G3'; h3.observacoes = 'Telhado cerâmico.'; h3.beneficiarias = h2.beneficiarias;
    igual('observações: aviso da UC beneficiária + módulo e inversor fora da lista + texto do projetista', H.observacoes(h3, L),
      '>>>POSSUI UC BENEFICIÁRIA<<<\nMODELO MODULO: DMEGC DM625G12RT-B66HBW-P - MODELO INVERSOR: SOFAR 4KTL2-G3\nTelhado cerâmico.');
    const v1 = H.valores(h1, L), v2 = H.valores(h2, L);
    ok('valores: cliente nos formatos da planilha (solicitação × memorial em maiúsculas)', v1['solicitacao.cpf'] === '123.456.789-09' && v1['solicitacao.celular'] === '(67) 9 9999-0000' && v1['solicitacao.cep'] === '79300-000' &&
      v1['solicitacao.titular'] === 'João Exemplo da Silva' && v1['memorial.titular'] === 'JOÃO EXEMPLO DA SILVA' && v1['memorial.celular'] === '67999990000' && !('solicitacao.telefone' in v1), v1);
    ok('valores: contatos da distribuidora e responsável (o titular quando não há procurador)', v1['solicitacao.distEmpresa'] === 'Energisa Mato Grosso do Sul' && v1['solicitacao.distTelefone'] === '(67) 3398-5057' &&
      v1['solicitacao.respNome'] === 'João Exemplo da Silva' && v1['solicitacao.respTelefone'] === '(67) 9 9999-0000');
    ok('valores: relação de carga e potências', v1['carga.l1_equip'] === 'ILUMINAÇÃO' && v1['carga.l1_kw'] === '0,4' && v1['carga.l1_dem'] === '0,24' && v1['carga.totKw'] === '4,9' && v1['carga.totDem'] === '4,74' &&
      v1['solicitacao.potInstalada'] === '4,74' && v1['solicitacao.potGeracao'] === '4,00' && v1['memorial.modAreaTot'] === '22,4m²' && v1['memorial.mod1_sub'] === '5', v1);
    ok('valores: proteções digitadas no memorial e no diagrama (com os espaços das fórmulas da planilha)', v1['memorial.dpsCa'] === '45' && v1['memorial.disjCc'] === '16' &&
      v1['diagrama.dDisjCa'] === ' '.repeat(17) + '25A' && v1['diagrama.dDpsCa'] === '  45kA' && v1['diagrama.dDisjCc'] === ' '.repeat(13) + '16A' && v1['diagrama.dDpsCc'] === '40kA' && v1['diagrama.dTensao'] === '220V' &&
      v1['diagrama.modPot'] === '5 kWp' && v1['diagrama.invPot'] === '4 kW' && v1['diagrama.logradouro'] === 'RUA DAS PALMEIRAS, 100', v1);
    ok('valores: potência máxima disponibilizada fica em branco (como a planilha da EMS)', !Object.keys(v1).some(function (k) { return /disponibiliz|potDisp/i.test(k); }));
    ok('valores: páginas condicionais (GD existente e UCs beneficiárias)', !Object.keys(v1).some(function (k) { return /^beneficiarias\.|^gd\.mod1/.test(k); }) && v2['gd.mod1_sub'] === '2,64' && v2['gd.potTot'] === '2,64' &&
      v2['beneficiarias.l1_cpf'] === '123.456.789-09' && v2['beneficiarias.l1_nome'] === 'JOÃO EXEMPLO DA SILVA' && v2['beneficiarias.pctTotal'] === '60' && !('beneficiarias.l2_uc' in v2) &&
      /^>>>POSSUI UC BENEFICIÁRIA<<</.test(v2['memorial.observacoes']), v2);
    // pendências (campos obrigatórios da planilha)
    igual('pendências: memorial completo não tem pendência', H.pendencias(h1).join(' | '), '');
    const h4 = base(); h4.utm.x = ''; h4.protecoes.disjCa = ''; h4.cargas = []; h4.checklist['3.1'] = '';
    igual('pendências: coordenada, proteções, relação de carga e item 3.1', H.pendencias(h4).join(' | '), 'Coordenada X (UTM) | Relação de carga (carga instalada) | Proteções (DPS e disjuntores CA e CC) | Item 3.1 do formulário (vistoria)');
    const h5 = base(); h5.beneficiarias = [{ uc: '1234567890', nome: 'A', cpf: '', endereco: '', pct: '70' }, { uc: '555', nome: 'B', cpf: '', endereco: '', pct: '40' }];
    igual('pendências: UCs beneficiárias (soma > 100% e UC igual à geradora)', H.pendencias(h5).join(' | '), 'UCs beneficiárias: a soma dos percentuais passa de 100% | UCs beneficiárias: a UC beneficiária deve ser diferente da geradora');
    // formatação condicional da planilha: célula obrigatória vazia = hachura vermelha; preenchida = branca
    const mapaF = { paginas: ['solicitacao', 'carga', 'checklist', 'gd', 'memorial', 'memorial2', 'beneficiarias', 'diagrama'], condicionais: [
      { campo: 'solicitacao.celular', p: 0, r: [1, 1, 2, 2] }, { campo: 'memorial.potTrafo', p: 4, r: [1, 1, 2, 2] }, { campo: 'memorial.demandaKw', p: 4, r: [1, 1, 2, 2] },
      { campo: 'gd.mod1_qtd', p: 3, r: [1, 1, 2, 2] }].concat([1, 2, 3, 4].map(function (n) { return { campo: 'beneficiarias.l' + n + '_cpf', p: 6, r: [1, 1, 2, 2] }; })) };
    const h6 = base(); h6.padrao.potTrafo = '75'; h6.beneficiarias = [{ uc: '9876543210', nome: 'A', cpf: '12345678909', endereco: '', pct: '50' }, { uc: '9876543211', nome: 'B', cpf: '11144477735', endereco: '', pct: '30' },
      { uc: '9876543212', nome: 'C', cpf: '', endereco: '', pct: '20' }];
    const v6 = H.valores(h6, L);
    igual('memorial: Potência Trafo escolhida sai na célula da planilha', v6['memorial.potTrafo'], '75');
    igual('vermelho só nas células obrigatórias vazias das páginas do PDF (CPF preenchido fica branco; GD fora do PDF não conta)',
      H.vermelhas(v6, mapaF, H.paginas(h6)).map(function (x) { return x.campo; }).join(), 'memorial.demandaKw,beneficiarias.l3_cpf,beneficiarias.l4_cpf');
    const v7 = H.valores(Object.assign(base(), { celular: '', telefone: '6733985057' }), L);
    ok('vermelho: celular vazio (só telefone fixo) e Potência Trafo não escolhida', H.vermelhas(v7, mapaF).map(function (x) { return x.campo; }).join() === 'solicitacao.celular,memorial.potTrafo,memorial.demandaKw,gd.mod1_qtd,beneficiarias.l1_cpf,beneficiarias.l2_cpf,beneficiarias.l3_cpf,beneficiarias.l4_cpf');
    igual('arquivo: TITULAR_UC_código.pdf como a planilha', H.nomeArquivo({ titular: 'João da Silva & Cia.', uc: '123-4' }), 'JOAO_DA_SILVA_CIA_UC_1234.pdf');
    igual('PDF: texto nas fontes do memorial (Latin-1; aspas e travessão mantidos; acento fora do Latin-1 cai; emoji sai)', H.textoPdf('“Olá” – Ação\tő ☀️\nfim'), '“Olá” – Ação o  fim');
    igual('PDF: áreas mantêm as quebras de linha', H.textoPdf('linha 1\r\nlinha 2', true), 'linha 1\nlinha 2');
    // dados automáticos do CRM: equipamentos da instalação já casados com a lista (e a escolha lembrada no cadastro)
    const ctxH2 = ctxReferencia();
    const inst = { id: 'i-h', uc: '1234567890', clienteNome: 'Cliente Teste', concessionaria: 'Energisa Mato Grosso do Sul',
      placas: { modulo: { equipamentoId: 'mod-dmegc-625', quantidade: 8 }, inversor: { equipamentoId: 'inv-sofar-4', quantidade: 1 } } };
    const s1 = H.sugerir(inst, ctxH2, L, { dpsCa: '45', fuso: '22K' });
    ok('dados automáticos: UC, titular, equipamentos casados (DMEGC → OUTROS/OUTRO; Sofar 4KTL2-G3 → modelo OUTRO), padrões do projetista',
      s1.distribuidora === 'EMS' && s1.uc === '1234567890' && s1.titular === 'Cliente Teste' && s1.modulos[0].fab === 'OUTROS' && s1.modulos[0].qtd === '8' && s1.modulos[0].pot === '0,625' &&
      s1.modulos[0].crm === 'DMEGC DM625G12RT-B66HBW-P' && s1.inversores[0].fab === '27 - SOFAR' && s1.inversores[0].modelo === 'OUTRO' && s1.inversores[0].pot === '4' && s1.inversores[0].tensao === '220' &&
      s1.protecoes.dpsCa === '45' && s1.protecoes.disjCa === '' && s1.utm.fuso === '22K' && s1.utm.x === '' && s1.padrao.disjGeral === '', s1);
    const inv = ctxH2.equipamentos.find(function (e) { return e.id === 'inv-sofar-4'; });
    inv.energisa = { EMS: { fab: '27 - SOFAR', modelo: '98 - 4KTLM-G2' } };
    igual('dados automáticos: escolha guardada no cadastro do equipamento prevalece', H.sugerir(inst, ctxH2, L, {}).inversores[0].modelo, '98 - 4KTLM-G2');
  })();

  // ---------------------------------------------------------------- instalação com mais de um inversor
  (function () {
    const I = App.Instalacao, H = App.Homologacao;
    const ctxI = ctxReferencia();
    const inst = Object.assign(I.nova(ctxI), { id: 'i-2inv', uc: '123', clienteNome: 'Cliente Teste', concessionaria: 'Energisa Mato Grosso do Sul' });
    inst.placas.modulo = Object.assign(inst.placas.modulo, { equipamentoId: 'mod-dmegc-625', marca: 'DMEGC', modelo: 'DM625G12RT-B66HBW-P', potencia: 625, quantidade: 16 });
    inst.placas.inversor = Object.assign(inst.placas.inversor, { equipamentoId: 'inv-sofar-4', marca: 'Sofar', modelo: '4KTL2-G3', potencia: 4, quantidade: 1, fotos: ['f1'] });
    igual('inversor adicional: mesmos campos do inversor, com quantidade 1 e fotos próprias', JSON.stringify(Object.keys(I.novoInversor()).sort()) + I.novoInversor().quantidade, JSON.stringify(Object.keys(I.placasVazias().inversor).sort()) + '1');
    igual('placas: sem adicional, só "Inversor"', I.listaPlacas(inst).map(function (x) { return x.chave + ':' + x.rotulo; }).join(), 'modulo:Módulos,inversor:Inversor');
    inst.placas.inversoresExtras = [Object.assign(I.novoInversor(), { marca: 'SOLPLANET', modelo: 'ASW10000-S', potencia: 10, fotos: ['f2', 'f3'] })];
    igual('placas: com adicional, "Inversor 1" e "Inversor 2" (chaves únicas para as fotos)', I.listaPlacas(inst).map(function (x) { return x.chave + ':' + x.rotulo; }).join(), 'modulo:Módulos,inversor:Inversor 1,inversor2:Inversor 2');
    igual('inversores instalados (principal + adicionais)', I.inversoresInstalados(inst).map(function (x) { return x.modelo; }).join(), '4KTL2-G3,ASW10000-S');
    igual('projetos realizados: todos os inversores', I.paraProjeto(inst).inversor, 'Sofar 4KTL2-G3 (4 kW) + SOLPLANET ASW10000-S (10 kW)');
    const L = { versao: 'V6', distribuidoras: { EMS: { modulos: {}, inversores: { '27 - SOFAR': ['98 - 4KTLM-G2'] } } } };
    const s1 = H.sugerir(inst, ctxI, L, {});
    ok('memorial: um inversor de cada modelo, cada um casado com a lista oficial', s1.inversores.length === 2 && s1.inversores[0].fab === '27 - SOFAR' && s1.inversores[0].qtd === '1' &&
      s1.inversores[1].fab === 'OUTROS' && s1.inversores[1].qtd === '1' && s1.inversores[1].pot === '10' && s1.inversores[1].crm === 'SOLPLANET ASW10000-S' && H.calcular(s1).invTot === 14, s1.inversores);
    const inst2 = U.clone(inst);
    inst2.placas.inversoresExtras = [Object.assign(I.novoInversor(), { equipamentoId: 'inv-sofar-4', marca: 'Sofar', modelo: '4KTL2-G3', potencia: 4, quantidade: '' })];
    const s2 = H.sugerir(inst2, ctxI, L, {});
    ok('memorial: dois inversores iguais = uma linha com quantidade 2 (adicional sem quantidade conta 1)', s2.inversores.length === 1 && s2.inversores[0].qtd === '2' && H.calcular(s2).invTot === 8, s2.inversores);
    // memorial já preparado com um inversor: ↻ Puxar dados do CRM traz o inversor incluído depois e acompanha a quantidade
    const inst3 = U.clone(inst); inst3.placas.inversoresExtras = [];
    const hm = H.sugerir(inst3, ctxI, L, {});
    hm.inversores[0].tensao = '220'; hm.protecoes.dpsCa = '45';
    H.puxarCrm(hm, inst, ctxI, L, {});
    ok('puxar do CRM: inversor novo entra sem mexer nas linhas conferidas', hm.inversores.length === 2 && hm.inversores[1].crm === 'SOLPLANET ASW10000-S' && hm.protecoes.dpsCa === '45', hm.inversores);
    H.puxarCrm(hm, inst2, ctxI, L, {});
    ok('puxar do CRM: quantidade do inversor igual ao da instalação', hm.inversores[0].qtd === '2' && hm.inversores.length === 2, hm.inversores);
  })();

  // ---------------------------------------------------------------- pranchas do projeto elétrico (estilos A e B)
  (function () {
    const P = App.Pranchas;
    // obra igual à prancha A de referência: 14 × 620 W em 2 strings, inversor de 6 kW em 220 V, CC 24,66 m e CA 5 m
    const pr = {
      estilo: 'A', data: '2026-07-15', cliente: { nome: 'Cliente Teste', documento: '12345678909', endereco: 'Rua A, 10, Centro, Cep: 79300-000 - Corumbá - MS.' }, uc: '123', art: '77',
      ruas: { uc: 'Rua A', r2: '', r3: '', r4: '' }, utm: { fuso: '21K', x: '435000', y: '7897000' }, emp: { endereco: '', contato: '' }, rt: { nome: '', registro: '', tel: '' },
      mod: { fab: 'Marca Módulo', modelo: 'MM-620', w: '620', vmp: '40.98', imp: '15.13', voc: '49.1', isc: '16', celulas: '132', qtd: '14' },
      inv: { fab: 'Marca Inv', modelo: 'INV6', kw: '6', qtd: '1', fases: 'mono', tensao: '220', vmaxCC: '600', mppts: '2' },
      nStrings: '2', porString: '', ligacao: 'bi',
      cc: { bit: '6', tipo: 'EPR SOLAR 1.8 KV', un: '0,6', dist1: '24,66', dist2: '' }, ca: { bit: '6', mat: 'PVC', iso: '450/750V - 70°C', un: '0,49', dist: 5 },
      entrada: { bit: '16', mat: 'PVC', iso: '450/750V - 70°C' }, saida: { bit: '16', mat: 'PVC', iso: '450/750V - 70°C' }, ramal: { cond: '2', bit: '25', neutro: '25', tipo: 'XLPE- MULTIPLEX', iso: '0,6/1KV - 90°C' },
      terraBit: '6', disjGeral: 50, disjCa: 40, disjCaKa: '3', dpsCa: { classe: 'II', uc: '275', in: '10', imax: '20', up: '1,2' }, dpsCcUcpv: '', sbCc: '4E/2S',
      fia: { placas: '', inversor: '', sb: '', qgbt: '3#10(10)10', ramal: '2#10(10)10' }, elet: { placas: 'GALVANIZADO 1"', inversor: 'GALVANIZADO 3/4"', ramal: 'PVC 32 mm' },
      haste: '5/8 x 2,40 m', cxPassagem: 'Cx passagem 25 X 25', cxInspecao: '30 X 30 X 40 cm', telhado: 'Fibrocimento', inclinacao: '15', efic: '100', fp: '1', limiteCC: '3', limiteCA: '4'
    };
    const ctxP = { empresa: { endereco: 'Rua da Empresa, 1', bairro: 'Centro', cidade: 'Corumbá', uf: 'MS', telefone: '67 3232-0000 / 67 90000-0000', email: 'contato@exemplo.com', responsavel: 'Fulano de Tal', registroTipo: 'CFT-BR', registro: '12345678901' } };
    const vA = P.valores(pr, 'A', ctxP);
    igual('prancha A: tabela de strings como a do projetista (potência, tensão, corrente, queda)', ['t1_n', 't1_p', 't1_v', 't1_i', 't1_un', 't1_dist', 't1_dv', 't1_pct', 't2_dist'].map(function (k) { return vA[k]; }).join('|'), '7|4.34|286.9|15.13|0.6|24.66|0.22|0.08|24.66');
    igual('prancha A: tabela do inversor (corrente P/V, queda CA) e totais', ['ti_nstr', 'ti_nmod', 'ti_efic', 'ti_kw', 'ti_v', 'ti_i', 'ti_dv', 'ti_pct', 'total_kwp', 'inv_strings', 'n_inv'].map(function (k) { return vA[k]; }).join('|'), '2|14|100%|6|220|27.27|0.07|0.03|8.68|2|1');
    igual('prancha A: textos do unifilar (proteções, cabos, campo FV)', [vA.disj_ca, vA.disj_ca_ka, vA.dps_ca_in, vA.dps_ca_imax, vA.dps_ca_uc, vA.dps_ca_up, vA.cabo_cc, vA.cabo_entrada, vA.disj_geral_a, vA.campo_fv.join(','), vA.inv_kw_cad, vA.leg_inv_kw].join('|'),
      '40A|3kA|In=10kA|In_max=20kA|Uc=275V|Up<1,2KV|6.0mm2/EPR SOLAR 1.8 KV|16mm2 - PVC|50A|7x620W,7x620W,7x620W,7x620W|6KW|6.0 KW');
    igual('prancha: descritivo com módulos, ligação, bitolas e disjuntor', vA.descritivo.join(' / '),
      'O sistema é composto por 14 módulos de 620 Wp. A instalação elétrica da casa existente / com ramal de entrada bifásico de 16 mm2, disjuntor de 50 A e ramal de saída bifásico de / 16 mm2, disjuntor de 50 A.');
    igual('prancha: carimbo com empresa e RT de Configurações (registro CFT com dígito, telefone sem DDD)', [vA.emp_endereco, vA.emp_contato, vA.rt_nome_mai, vA.rt_registro, vA.rt_tel, vA.cli_doc, vA.data, vA.uc_carimbo].join('|'),
      'Rua da Empresa, 1, Bairro Centro, Corumbá - MS|Fone: 67 3232-0000 / 67 90000-0000 - contato@exemplo.com|FULANO DE TAL|CFT-BR nº 1234567890-1|TEL. 90000-0000|CPF/CNPJ:123.456.789-09|15/07/2026|UC:123');
    const v10 = P.valores(Object.assign(U.clone(pr), { ca: Object.assign({}, pr.ca, { bit: '10' }), terraBit: '10' }), 'A', ctxP);
    igual('prancha A: fiação do quadro ao inversor com a bitola do cabo CA e a do terra (não fica o #6 do desenho)', [v10.bit_ca_lig, v10.bit_terra_lig, [].concat(v10.bit_ca_marca)[0], vA.bit_ca_lig, vA.bit_terra_lig].join('|'), '#10|#10|10|#6|#6');
    // alimentador da String Box CA (quadro geral → String Box CA) do projetista, também com um inversor: em branco, o cabo do inversor
    const vAl = P.valores(Object.assign(U.clone(pr), { ca: Object.assign({}, pr.ca, { bit: '6' }), caComum: { bit: '16', mat: 'XLPE', iso: '0,6/1KV - 90°C' } }), 'A', ctxP);
    const vAlB = P.valores(Object.assign(U.clone(pr), { estilo: 'B', ca: Object.assign({}, pr.ca, { bit: '6' }), caComum: { bit: '16', mat: 'XLPE', iso: '' } }), 'B', ctxP);
    const vAl0 = P.valores(Object.assign(U.clone(pr), { ca: Object.assign({}, pr.ca, { bit: '6' }), caComum: { bit: '', mat: '', iso: '' } }), 'A', ctxP);
    igual('alimentador (quadro geral → String Box CA) separado do cabo do inversor: multifilar, marca do QD, estilo B; em branco, igual ao do inversor',
      [vAl.cabo_inversor, vAl.cabo_inversor_iso, vAl.bit_ca_marca.join('/'), vAl.bit_ca_lig, vAlB.cabo_inv_pvc.join('/'), vAlB.cabo_inv_pvc_txt.join('/'), vAl0.cabo_inversor, vAl0.bit_ca_marca.join('/'),
        P.caboComum(Object.assign(U.clone(pr), { caComum: {} })).unico].join('|'),
      '16mm2 - XLPE|0,6/1KV - 90°C|6/16|#6|6 mm2/PVC/16 mm2/XLPE/16 mm2/XLPE|6 mm2/PVC/16 mm2/XLPE|6mm2 - PVC|6/6|true');
    const cfAl = P.conferir(Object.assign(U.clone(pr), { caComum: { bit: '2.5' } })).map(function (x) { return x.texto; }).join(' | ');
    ok('conferência: alimentador digitado abaixo de 1,25 × a corrente do inversor', /Cabo do alimentador \(quadro geral → String Box CA\) de 2.5 mm²/.test(cfAl), cfAl);
    igual('prancha: fiação automática pelas strings e bitolas', [vA.fia_placas, vA.fia_placas_vem, vA.fia_inversor].join('|'), '4#6(T#6)|Vem das placas 4#6(T#6)|2#6(T#6)');
    const vB = P.valores(Object.assign({}, pr, { estilo: 'B' }), 'B', ctxP);
    igual('prancha B: textos no formato do estilo B', [vB.mod_qtd_txt, vB.mod_total_txt, vB.mod_qtd_curto, vB.inv_pot_txt, vB.inv_rotulo, vB.disj_geral_2p, vB.bit_cc_marca, vB.cabo_ramal_lig_multiplex, vB.inclinacao, vB.selo_x].join('|'),
      'QTDE MODULOS:  14|POTENCIA TOTAL:  8,68 KWp|14 Módulos|POTENCIA: 6.0 KW|MARCA INV | INV6|2P-50|#6|2#25(25) mm2|i = 15º|X: 435000');
    // detalhe do padrão (rede BT → poste): a descrição do cabo e a composição do ramal de ligação nos dois estilos, pelos campos do ramal
    const prRl = Object.assign(U.clone(pr), { ligacao: 'tri', ramal: Object.assign({}, pr.ramal, { cond: '3', bit: '16', neutro: '16', desc: 'Cabo Quadruplex' }) });
    const vRlA = P.valores(prRl, 'A', ctxP), vRlB = P.valores(Object.assign(U.clone(prRl), { estilo: 'B' }), 'B', ctxP), vRl0 = P.valores(pr, 'A', ctxP);
    const prRlV = Object.assign(U.clone(pr), { ligacao: 'mono', ramal: Object.assign({}, pr.ramal, { cond: '', bit: '10', neutro: '' }) });
    igual('prancha: cabo do ramal de ligação no detalhe do padrão (A e B) pelos campos; descrição padrão "Cabo Multiplex"; condutores em branco pela ligação',
      [vRlA.cabo_ramal_desc, vRlA.cabo_ramal_lig_multiplex, vRlB.cabo_ramal_desc, vRlB.cabo_ramal_lig_multiplex, vRl0.cabo_ramal_desc, vRl0.cabo_ramal_lig_multiplex, P.ramalComp(prRlV),
        P.ramalComp(Object.assign(U.clone(pr), { ramal: Object.assign({}, pr.ramal, { bit: '' }) }))].join('|'),
      'Cabo Quadruplex|3#16(16) mm2|Cabo Quadruplex|3#16(16) mm2|Cabo Multiplex|2#25(25) mm2|1#10(10) mm2|');
    const cfRl = P.conferir(Object.assign(U.clone(pr), { ligacao: 'tri' })).map(function (x) { return x.texto; }).join(' | ');
    const cfRlOk = P.conferir(prRl).map(function (x) { return x.texto; }).join(' | ');
    ok('conferência: condutores do ramal de ligação × ligação da UC (2 fases numa UC trifásica)', /Ramal de ligação com 2 condutores fase \(2#25\(25\) mm2\), mas a ligação da UC é trifásico \(3 fases \+ neutro\)/.test(cfRl) && !/Ramal de ligação com/.test(cfRlOk), cfRl);
    igual('prancha: módulos por string (divisão não exata: as primeiras levam um a mais; número fixo; lista digitada)', [P.tamanhos(15, 2).join('+'), P.tamanhos(14, 2).join('+'), P.tamanhos(14, 2, 8).join('+'), P.tamanhos(0, 2).length,
      P.tamanhos(25, 2, '10+10+5').join('+'), P.tamanhos(25, 3, '').join('+'), P.tamanhos(20, 2, '10').join('+')].join('|'), '8+7|7+7|8+8|0|10+10+5|9+8+8|10+10');
    // desenho das strings do estilo A com a quantidade real (mapa e geometria do modelo, como em assets/pranchas/mapa-pranchas.json)
    const GA = { fileira: { x0: 843.8, y0: 693.7, passo: 132.53, larg: 109.0, alt: 55.3, passoY: 63.0, topo: 812.0, base: 626.0, xmax: 1848.0, ultimo: 6, ret: [865.2, 744.1, 1669.3], entrada: [847.7, 739.8] },
      ramal: { p0: [565.0, 771.2], ancora: [794.6, 745.7] }, tabela: { centro: 503.4, passo: 14.8, topo: 529.4, fundo: 484.8 },
      uniS: { x: 866.9, yBus: 998.4, xInv: 922.65, passo: 111.5, min: 826.0, max: 1080.0, larg: 40.0 },
      condutores: { h: { xF: 478.1, xN: 475.3, passo: 2.8 }, v: [{ y: 1308.7, passo: 2.9 }, { y: 1135.9, passo: 2.7 }], yF: 1308.7, yN: 1305.8 },
      uniU: { xs: [1148.0, 1171.3], yForma: 926.2, yInv: 982.7, xInv: 1159.65, yBus: 970.0, passo: 32.0, max: 1195.0, min: 1095.0, marca: [945.5, 947.8], caixa: [1116.6, 855.2, 1208.5, 929.0], cabo: 1184.28 } };
    const ocT = function (x, y, s, ang) { return { t: 'txt', x: x, y: y, s: s, fl: 1, ang: ang || 0, cor: [0, 0, 1], al: 'l' }; };
    const campA = { _tab_str: [ocT(199.92, 510.8, 7.48)], t1_n: [ocT(307.55, 510.8, 7.45)], _elo_str: [ocT(929.4, 733.9, 6.02)], _elo_bit: [ocT(935, 706.6, 7.52)],
      _uS_campo: [ocT(846.1, 869.52, 5.5, 90)], _uU_campo: [ocT(1129.6, 864.6, 4.72, 90), ocT(1188.0, 861.6, 4.56, 90)], cabo_cc: [ocT(1184.28, 945.1, 4.7)],
      campo_fv: [ocT(1196.2, 872.4, 4.72, 90), ocT(1137.7, 875.4, 4.66, 90), ocT(855.8, 882.6, 5.48, 90), ocT(967.2, 882.6, 5.52, 90)] };
    const conta = function (cmds, nome) { return cmds.filter(function (c) { return c.t === 'forma' && c.nome === nome; }).length; };
    // híbrido e off-grid: banco de baterias, disjuntor CC e cabo pela corrente do inversor, backup e o desenho
    (function () {
      const base = Object.assign(U.clone(pr), { sistema: 'hibrido', inv: Object.assign({}, pr.inv, { iBatCarga: '120', iBatDesc: '100', vBatMin: '40', vBatMax: '60', kwBackup: '6' }),
        bat: { fab: 'Bat', modelo: 'B5', qtd: '3', kwh: '5.12', v: '51.2', serie: '1', dod: '90' }, bk: { disj: '', bit: '', cargas: '' }, cargasCrm: 'Geladeira, Iluminação' });
      const b = P.calcBat(base);
      igual('prancha híbrida: banco (3 × 5,12 kWh, 1S3P, 51,2 V, útil 90%)', [b.n, b.serie, b.par, U.round(b.kwh, 2), b.vBanco, U.round(b.util, 3)].join('|'), '3|1|3|15.36|51.2|13.824');
      igual('prancha híbrida: disjuntor CC ≥ 1,25 × 120 A → 160 A e cabo com Iz ≥ 160 A → 70 mm²', [b.iBat, b.disjAuto, b.bitAuto, b.origem].join('|'), '120|160|70|inversor');
      igual('prancha híbrida: backup 6 kW / 220 V = 27,27 A → disjuntor 40 A e cabo 6 mm²; cargas da proposta', [U.round(b.iBk, 2), b.bkDisjAuto, b.bkBitAuto, b.cargas].join('|'), '27.27|40|6|Geladeira, Iluminação');
      const semI = P.calcBat(Object.assign(U.clone(base), { inv: Object.assign({}, base.inv, { iBatCarga: '', iBatDesc: '', pBat: '5' }) }));
      igual('prancha híbrida: sem corrente no datasheet, potência de bateria ÷ tensão do banco (5 kW / 51,2 V)', [U.round(semI.iBat, 2), semI.origem, semI.disjAuto].join('|'), '97.66|potência de bateria|125');
      const conf = P.conferirBat(Object.assign(U.clone(base), { batDisj: 100, batBit: 35, bat: Object.assign({}, base.bat, { serie: '2' }) })).map(function (x) { return x.nivel + ':' + x.texto; }).join(' | ');
      ok('prancha híbrida: conferências (disjuntor CC < 1,25 × I, banco fora da faixa do inversor)', /aviso:Disjuntor CC das baterias de 100 A abaixo/.test(conf) && /erro:Banco de 102,4 V fora da faixa/.test(conf) && !/Cabo das baterias/.test(conf), conf);
      ok('prancha híbrida: cabo abaixo do disjuntor é erro', P.conferirBat(Object.assign(U.clone(base), { batDisj: 160, batBit: 35 })).some(function (x) { return x.nivel === 'erro' && /Cabo das baterias de 35 mm²/.test(x.texto); }));
      ok('prancha híbrida sem baterias: aviso para puxar do CRM', /sem banco de baterias/.test(P.conferirBat(Object.assign(U.clone(base), { bat: {} }))[0].texto));
      igual('on-grid: sem conferência de baterias', P.conferirBat(pr).length, 0);
      igual('prancha híbrida: descritivo reescrito pelo desenho (campo do modelo em branco)', P.valores(base, 'A', ctxP).descritivo, null);
      const dH = P.desenhoStringsA(base, campA, GA), txt = function (d) { return d.filter(function (c) { return c.t === 'texto'; }).map(function (c) { return c.txt || (c.itens || []).join(' '); }).join(' ¦ '); };
      const tH = txt(dH);
      ok('prancha híbrida: diagrama do armazenamento (inversor híbrido, disjuntor CC, banco, backup e QCC com as cargas)', /DIAGRAMA DO ARMAZENAMENTO/.test(tH) && /INVERSOR HÍBRIDO/.test(tH) && /DISJUNTOR CC 160 A/.test(tH) &&
        /BANCO DE BATERIAS: 3 x BAT - B5/.test(tH) && /BACKUP \(EPS\) 6,00 kW/.test(tH) && /QUADRO DE CARGAS CRÍTICAS/.test(tH) && /Geladeira/.test(tH), tH.slice(0, 400));
      ok('prancha híbrida: blocos com baterias, QCC, medidor e rede; seção 5, nota 9 e título', /BANCO DE BATERIAS/.test(tH) && /QUADRO DE CARGAS CRÍTICAS \(QCC\)/.test(tH) && /MEDIDOR BIDIRECIONAL/.test(tH) &&
        /5\) Banco de Baterias/.test(tH) && /anti-ilhamento/.test(tH) && /Projeto Fotovoltaico HÍBRIDO/.test(tH) && /Inversor Híbrido \(rede e baterias\)/.test(tH));
      const dO = P.desenhoStringsA(Object.assign(U.clone(base), { sistema: 'offgrid' }), campA, GA), tO = txt(dO);
      ok('prancha off-grid: sem medidor e rede nos blocos, QDC, carimbo e notas do sistema isolado', !/MEDIDOR BIDIRECIONAL/.test(tO) && !/REDE BT DA DISTRIBUIDORA/.test(tO) && /QUADRO DE DISTRIBUIÇÃO \(QDC\)/.test(tO) &&
        /PROJETO DE SISTEMA FOTOVOLTAICO ISOLADO/.test(tO) && /não tem conexão com a rede da distribuidora/.test(tO) && !/BACKUP \(EPS\)/.test(tO));
      ok('prancha off-grid: unifilar, multifilar e padrão de entrada apagados (e os campos deles pulados)', (dO.pularRegioes || []).length >= 5 &&
        dO.pularRegioes.some(function (r) { return r[0] === 752 && r[2] === 925; }) && dO.pularRegioes.some(function (r) { return 1460 >= r[0] && 1460 <= r[2] && 568 >= r[1] && 568 <= r[3]; }));
      ok('on-grid: nada do armazenamento no desenho', !/ARMAZENAMENTO|Banco de Baterias/.test(txt(P.desenhoStringsA(pr, campA, GA))));
    })();
    const d2 = P.desenhoStringsA(pr, campA, GA);
    const tab2 = d2.filter(function (c) { return c.t === 'texto' && /^STR\d$/.test(c.txt) && Math.abs(c.oc.x - 199.92) < 0.01; });
    ok('strings A (14 módulos, 2 × 7): fileiras na escala do desenho, 14 módulos, 12 ligações, 2 ramais e a tabela nas posições originais',
      conta(d2, 'CRMMod') === 14 && conta(d2, 'CRMElo') === 12 && conta(d2, 'CRMRam') === 2 && conta(d2, 'CRMPont') === 1 &&
      (function (m) { return m[0] === 1 && Math.abs(m[4]) < 1e-6 && Math.abs(m[5]) < 1e-6; })(d2.filter(function (c) { return c.t === 'forma' && c.nome === 'CRMMod'; })[0].m) &&
      tab2.map(function (c) { return c.txt + '@' + c.oc.y.toFixed(2); }).join() === 'STR1@510.76,STR2@495.96', tab2.map(function (c) { return c.txt + '@' + c.oc.y; }));
    const pr20 = Object.assign(U.clone(pr), { mod: Object.assign({}, pr.mod, { qtd: '20' }), nStrings: '2' });
    const d20 = P.desenhoStringsA(pr20, campA, GA), m20 = d20.filter(function (c) { return c.t === 'forma' && c.nome === 'CRMMod'; });
    const ult = m20[m20.length - 1].m, s20 = ult[0];
    ok('strings A (20 módulos, 2 × 10): 20 módulos, placas reduzidas para caber até a coluna da direita', m20.length === 20 && Math.abs(s20 - 0.771) < 0.002 && ult[4] + s20 * (843.8 + 109) <= 1848.01 &&
      d20.some(function (c) { return c.t === 'texto' && c.txt === '10x620W'; }), { n: m20.length, s: s20, fim: ult[4] + s20 * 952.8 });
    const pr25 = Object.assign(U.clone(pr), { mod: Object.assign({}, pr.mod, { qtd: '25' }), nStrings: '3' });
    const d25 = P.desenhoStringsA(pr25, campA, GA);
    const fv25 = d25.filter(function (c) { return c.t === 'texto' && /x620W$/.test(c.txt); }).map(function (c) { return c.txt; });
    ok('strings A (25 módulos, 3 strings 9+8+8): 3 fileiras, 3 linhas na tabela, 3 ramos em cada unifilar (barramento) e a caixa tracejada redesenhada',
      conta(d25, 'CRMMod') === 25 && conta(d25, 'CRMRamS') === 3 && conta(d25, 'CRMRamU') === 3 && conta(d25, 'CRMPont') === 0 &&
      d25.filter(function (c) { return c.t === 'texto' && /^STR\d$/.test(c.txt) && Math.abs(c.oc.x - 199.92) < 0.01; }).length === 3 &&
      fv25.join() === '9x620W,8x620W,8x620W,9x620W,8x620W,8x620W' && d25.some(function (c) { return c.t === 'linha' && c.traco; }), fv25);
    // (sem as marcas dos ramais de ligação e de entrada, na linha principal do unifilar)
    const semR = function (d) { return d.filter(function (c) { return !(c.t === 'forma' && /^CRMTick/.test(c.nome) && Math.abs(c.m[4] + 81.02) < 0.01); }); };
    ok('condutores CA pelo projetista: FFT (padrão) desenha só fases; FNT, fase e neutro (na fiação quadro–inversor e nos 2 pontos do unifilar)',
      conta(semR(d2), 'CRMTickF') + conta(semR(d2), 'CRMTickFh') === 6 && conta(semR(d2), 'CRMTickN') + conta(semR(d2), 'CRMTickNh') === 0 &&
      (function (d) { d = semR(d); return conta(d, 'CRMTickN') === 1 && conta(d, 'CRMTickNh') === 2 && conta(d, 'CRMTickF') === 1 && conta(d, 'CRMTickFh') === 2; })(P.desenhoStringsA(Object.assign(U.clone(pr), { condCA: 'FNT' }), campA, GA)) &&
      [P.letrasCA({}).join(''), P.letrasCA({ condCA: 'FNT' }).join(''), P.letrasCA({ condCA: 'FFFNT' }).join(''), P.letrasCA({ condCA: 'xx' }).join('')].join('|') === 'FF|FN|FFFN|FF');
    const auto3 = P.automaticos(Object.assign(U.clone(pr), { condCA: 'FFFNT', terraMod: '4', terraBit: '10', inv: Object.assign({}, pr.inv, { fases: 'tri' }) }), ctxP);
    igual('fiação do inversor pelos condutores escolhidos e aterramento dos módulos separado do terra CA', [auto3.fiaInversor, auto3.fiaPlacas, P.valores(Object.assign(U.clone(pr), { terraMod: '4', terraBit: '10', estilo: 'B' }), 'B', ctxP).bit_terra_cc_marca,
      P.valores(Object.assign(U.clone(pr), { terraMod: '4', terraBit: '10', estilo: 'B' }), 'B', ctxP).bit_terra_ca_marca].join('|'), '4#6(T#6)|4#6(T#4)|#4|#6');
    // terra do circuito CA do inversor: o do projetista ou, em branco, pela fase (NBR 5410, tab. 58) — não o aterramento principal
    igual('terra do circuito CA pela fase (NBR 5410 tab. 58) ou o digitado; o aterramento principal à parte',
      [P.terraCA({ ca: { bit: '6' }, terraBit: '10' }), P.terraCA({ ca: { bit: '16' } }), P.terraCA({ ca: { bit: '25' } }), P.terraCA({ ca: { bit: '35' } }), P.terraCA({ ca: { bit: '50' } }),
        P.terraCA({ ca: { bit: '70' } }), P.terraCA({ ca: { bit: '95' } }), P.terraCA({ ca: { bit: '6' }, caTerra: '10' }), P.automaticos(Object.assign(U.clone(pr), { caTerra: '10' }), ctxP).fiaInversor].join('|'),
      '6|16|16|16|25|35|50|10|2#6(T#10)');
    const d1 = P.desenhoStringsA(Object.assign(U.clone(pr), { mod: Object.assign({}, pr.mod, { qtd: '8' }), nStrings: '1' }), campA, GA);
    const rS = d1.filter(function (c) { return c.t === 'forma' && c.nome === 'CRMRamS'; })[0];
    ok('strings A (1 string): um ramo direto sob o inversor no unifilar simplificado, sem barramento', conta(d1, 'CRMMod') === 8 && conta(d1, 'CRMRamS') === 1 && Math.abs(rS.m[4] - (922.65 - 866.9)) < 0.01, rS);
    // strings em paralelo por MPPT: blocos, canal tracejado e tabela que cresce empurrando as seções 3 e 4
    igual('strings por MPPT: divididas pelos MPPTs, lista digitada (o que falta vira mais um grupo, o que sobra é cortado), sem MPPT = um grupo',
      [P.gruposMppt(9, 3, '').join('+'), P.gruposMppt(5, 2, '').join('+'), P.gruposMppt(7, 4, '4+4').join('+'), P.gruposMppt(4, 0, '').join('+'), P.gruposMppt(6, 2, '2+2').join('+'), P.gruposMppt(0, 3, '').length].join('|'),
      '3+3+3|3+2|4+3|4|2+2+2|0');
    const GAc = Object.assign({}, GA, { coluna: { xs: [188.8, 263.0, 344.8, 433.8, 537.7, 626.9, 701.2, 768.0, 842.2, 909.0, 975.8], cheias: [188.8, 344.8, 975.8],
      topo: 588.8, corpo: 484.8, total: 455.2, livre: 124.0 } });
    const pr9 = Object.assign(U.clone(pr), { mod: Object.assign({}, pr.mod, { qtd: '90', w: '550', imp: '13.11' }), nStrings: '9', inv: Object.assign({}, pr.inv, { mppts: '3', imaxMppt: '40' }) });
    const d9 = P.desenhoStringsA(pr9, campA, GAc);
    const rotas9 = d9.filter(function (c) { return c.t === 'linha' && c.traco && c.traco[0] === 6; });
    const mppt9 = d9.filter(function (c) { return c.t === 'texto' && /^MPPT\d$/.test(c.txt); }).map(function (c) { return c.txt; });
    const baixo9 = d9.filter(function (c) { return c.t === 'forma' && c.nome === 'CRMBaixo'; })[0];
    const tab9 = d9.filter(function (c) { return c.t === 'texto' && /^STR\d$/.test(c.txt) && Math.abs(c.oc.x - 199.92) < 0.01; });
    ok('9 strings em 3 MPPT (3 em paralelo cada): 90 módulos, 9 ramais pelo canal tracejado, colchetes MPPT1–3, tabela em passo cheio e seções 3/4 descendo junto',
      conta(d9, 'CRMMod') === 90 && conta(d9, 'CRMRam') === 9 && rotas9.length === 9 && mppt9.join() === 'MPPT1,MPPT2,MPPT3' &&
      conta(d9, 'CRMSec2') === 1 && baixo9 && Math.abs(baixo9.m[5] + 88.39) < 0.01 &&
      d9.desloc && Math.abs(d9.desloc.dy + 88.39) < 0.01 && tab9.length === 9 && Math.abs((tab9[0].oc.y - tab9[1].oc.y) - 14.8) < 0.01 &&
      d9.filter(function (c) { return c.t === 'linha' && !c.traco && c.pts.length === 2 && c.pts[0][1] === 588.8; }).length === 11,
      { mod: conta(d9, 'CRMMod'), rotas: rotas9.length, mppt: mppt9, baixo: baixo9 && baixo9.m, desloc: d9.desloc });
    // nenhum ramal cruza outro: os trechos verticais das pistas não atravessam os horizontais dos outros ramais
    const cruza = (function () {
      const seg = []; rotas9.forEach(function (r, i) { for (let k = 0; k < 4; k++) seg.push({ i: i, a: r.pts[k], b: r.pts[k + 1] }); });
      const vs = seg.filter(function (x) { return Math.abs(x.a[0] - x.b[0]) < 1e-6 && Math.abs(x.a[1] - x.b[1]) > 1e-6; });
      const hs = seg.filter(function (x) { return Math.abs(x.a[1] - x.b[1]) < 1e-6 && Math.abs(x.a[0] - x.b[0]) > 1e-6; });
      return vs.some(function (v) {
        return hs.some(function (h) {
          if (h.i === v.i) return false;
          const x = v.a[0], y = h.a[1];
          return x > Math.min(h.a[0], h.b[0]) + 1e-6 && x < Math.max(h.a[0], h.b[0]) - 1e-6 && y > Math.min(v.a[1], v.b[1]) + 1e-6 && y < Math.max(v.a[1], v.b[1]) - 1e-6;
        });
      });
    })();
    ok('canal das strings: nenhum ramal cruza outro (fileiras mais distantes nas pistas de fora)', !cruza);
    const c9 = P.conferir(Object.assign(U.clone(pr9), { porString: '10+10+10+10+10+10+10+10+9+1', nStrings: '10', porMppt: '4+3+3', inv: Object.assign({}, pr9.inv, { imaxMppt: '45' }) })).map(function (x) { return x.texto; }).join(' | ');
    ok('conferência das strings em paralelo: quantidades diferentes no mesmo MPPT e corrente acima do limite do MPPT', /MPPT3: strings em paralelo com quantidades diferentes/.test(c9) && /MPPT1: 4 strings em paralelo somam 52,44 A, acima da corrente máxima de entrada do MPPT \(45 A\)/.test(c9) && !/MPPT2:/.test(c9), c9);
    const c9b = P.conferir(Object.assign(U.clone(pr9), { porMppt: '3+3' })).map(function (x) { return x.texto; }).join(' | ');
    ok('conferência: strings por MPPT digitadas que não somam as strings', /As strings por MPPT \(3\+3\) somam 6, mas são 9 strings/.test(c9b), c9b);
    const d2c = P.desenhoStringsA(pr, campA, GAc);
    ok('2 strings: desenho original (leque sem tracejado), tabela sem crescer e nada desce', d2c.desloc === null && conta(d2c, 'CRMBaixo') === 1 && Math.abs(d2c.filter(function (c) { return c.nome === 'CRMBaixo'; })[0].m[5]) < 1e-9 &&
      !d2c.some(function (c) { return c.t === 'linha' && c.traco && c.traco[0] === 6; }) && !d2c.some(function (c) { return c.t === 'texto' && /^MPPT/.test(c.txt); }));
    // obra com mais de um inversor (59 × 560 W em um de 10 kW e um de 15 kW)
    const prM = Object.assign(U.clone(pr), {
      mod: Object.assign({}, pr.mod, { w: '560', vmp: '42', imp: '13.34', qtd: '59' }), nStrings: '', porString: '', porMppt: '', ligacao: 'tri', disjCa: '20',
      inv: { fab: 'Marca Um', modelo: 'U-10K', kw: '10', qtd: '1', fases: 'tri', tensao: '380', vmaxCC: '1100', mppts: '2' },
      invs: [{ fab: 'Marca Dois', modelo: 'D-15K', kw: '15', qtd: '1', fases: 'tri', tensao: '380', vmaxCC: '1100', mppts: '2', caDist: '12', disjCa: '32' }]
    });
    const LM = P.inversores(prM);
    igual('vários inversores: módulos divididos pela potência (maiores restos) ou digitados, strings pelo máximo por string',
      [LM.map(function (x) { return x.p.mod.qtd + '/' + x.p.nStrings + '/' + x.p.disjCa + '/' + x.p.ca.dist; }).join(' '),
        P.inversores(Object.assign(U.clone(prM), { inv: Object.assign({}, prM.inv, { qtdMod: '23' }) })).map(function (x) { return x.p.mod.qtd; }).join('+'),
        P.inversores(Object.assign(U.clone(pr), { inv: Object.assign({}, pr.inv, { qtd: '2' }) })).map(function (x) { return x.p.mod.qtd + '@' + x.inv.kw; }).join('+'),
        P.inversores(pr).length].join('|'), '24/3/20/5 35/4/32/12|23+36|7@6+7@6|1');
    const prM2 = Object.assign(U.clone(prM), { inv: Object.assign({}, prM.inv, { qtdMod: '23', porString: '8+8+7', porMppt: '2+1' }), invs: [Object.assign({}, prM.invs[0], { qtdMod: '36', porString: '9+9+9+9', porMppt: '2+2' })] });
    const vM = P.valores(prM2, 'A', ctxP);
    // seção 3: o INV1 nas linhas do modelo (o INV2 logo abaixo, pelo desenho); kW da legenda específica um abaixo do outro
    igual('vários inversores: seção 3 com o INV1 (o INV2 abaixo, no desenho), tabela do inversor com o INV1, totais e legenda sem barra', [vM.inv_nome[1], vM.inv_strings, vM.inv_kw, vM.n_inv, vM.ti_kw, vM.ti_nmod, vM.total_kwp, vM.leg_inv_kw, vM.str_n].join('|'),
      'INV1: MARCA UM - U-10K|3|10|2|10|23|33.04|10.0 KW\n15.0 KW|9');
    igual('vários inversores: fiação das placas com as strings de todos', P.automaticos(prM2, ctxP).fiaPlacas, '14#6(T#6)');
    const GAm = Object.assign({}, GAc, { tabela: GA.tabela });
    const campM = Object.assign({}, campA, { ti_nstr: [ocT(285.35, 258.4, 7.4)], ti_kw: [ocT(463.55, 258.4, 7.4)], inv_kw_cad: [ocT(236.6, 1052.9, 5.86), ocT(556.1, 779.2, 4.4), ocT(905, 1031.9, 5.48, 90)],
      inv_nome: [ocT(350, 1040, 7.48), ocT(185, 392, 7.48), ocT(949.6, 1013.3, 5.68, 90)], disj_ca: [ocT(1190.6, 1167, 4.68)], disj_ca_ka: [ocT(1191.1, 1158.6, 4.56)], inv_nome_kw: [ocT(1066.9, 998.8, 4.64)], inv_modelo: [ocT(1067.4, 987, 4.56)],
      disj_ca_a: [ocT(909.2, 1198.1, 5.6, 90)], bit_ca_marca: [ocT(938.2, 1138, 7.48, 90)], bit_ca_lig: [ocT(477.4, 758.3, 7.3)], bit_terra_lig: [ocT(497.8, 758, 7.36)] });
    const dM = P.desenhoStringsA(Object.assign(U.clone(prM2), { ligacao: 'bi' }), campM, GAm);
    const txM = dM.filter(function (c) { return c.t === 'texto'; }).map(function (c) { return c.txt; });
    const descM = dM.desloc.map(function (r) { return r.y.toFixed(1) + ':' + r.dy.toFixed(2); }).join(' ');
    ok('desenho com 2 inversores: 59 módulos, 7 ramais, INV2 copiado do modelo (strings, unifilar simplificado e principal), tabela com o inversor de cada string e as seções descendo em dois degraus',
      conta(dM, 'CRMMod') === 59 && conta(dM, 'CRMRam') === 7 && dM.filter(function (c) { return c.t === 'regiao'; }).length === 8 && conta(dM, 'CRMBaixo') === 3 &&
      ['INV1-STR1', 'INV1-STR3', 'INV2-STR4', 'INV2-STR7', 'INV2', '15KW', 'MARCA DOIS - D-15K', '32A'].every(function (t) { return txM.indexOf(t) >= 0; }) &&
      txM.filter(function (t) { return /^MPPT\d$/.test(t); }).join() === 'MPPT1,MPPT2,MPPT1,MPPT2' && descM === '698.0:0.00 485.4:-55.06 352.0:-109.20 250.0:-124.00',
      { mod: conta(dM, 'CRMMod'), regioes: dM.filter(function (c) { return c.t === 'regiao'; }).length, desloc: descM, faltam: ['INV1-STR1', 'INV2-STR7', 'INV2', '15KW', 'MARCA DOIS - D-15K', '32A'].filter(function (t) { return txM.indexOf(t) < 0; }) });
    // UC trifásica: fase T e 3º condutor no multifilar; o INV2 trifásico com 3 condutores; marcas pelos condutores de cada um
    const prT = Object.assign(U.clone(prM2), { inv: Object.assign({}, prM2.inv, { fases: 'mono', tensao: '220' }) });
    const dT = P.desenhoStringsA(prT, campM, GAm), txT = dT.filter(function (c) { return c.t === 'texto'; }).map(function (c) { return c.txt; });
    const dT2 = P.desenhoStringsA(Object.assign(U.clone(prM2), { inv: Object.assign({}, prM2.inv, { fases: 'tri' }) }), campM, GAm);
    const nReg = function (d) { return d.filter(function (c) { return c.t === 'regiao'; }).length; };
    ok('UC trifásica: rede R, S, T e N, medidor e disjuntor geral com 3 polos, carga da fase R; INV2 trifásico com 3 polos; INV1 trifásico com 3º polo e 3 DPS',
      txT.indexOf('T') >= 0 && txT.indexOf('N') >= 0 && nReg(dT) === nReg(dM) + 6 && nReg(dT2) === nReg(dT) + 7 &&
      dT.filter(function (c) { return c.t === 'ponto'; }).length > dM.filter(function (c) { return c.t === 'ponto'; }).length + 4,
      { bi: nReg(dM), tri: nReg(dT), tri2: nReg(dT2) });
    // organização: INV1 trifásico centrado na fase S (fases retas, sem escada), nome dele junto, lado CC e aterramento dos campos
    // no centro do bloco; cabo CA de cada inversor no multifilar; no unifilar, cada inversor centrado sobre as suas strings
    const linhasT2 = dT2.filter(function (c) { return c.t === 'linha'; }), topoT = 981.7 + (1020.12 - 981.7) * 1.55;
    const retas = [1131.0, 1151.8, 1172.6].every(function (x) { return linhasT2.some(function (c) { return c.pts.length === 2 && Math.abs(c.pts[0][0] - x) < 0.01 && Math.abs(c.pts[1][0] - x) < 0.01 && Math.abs(c.pts[1][1] - topoT) < 0.01; }); });
    const escada = linhasT2.some(function (c) { return c.pts.length === 4 && Math.abs(c.pts[3][1] - topoT) < 0.01 && c.pts[3][0] < 1200; });
    const blocoInv1 = dT2.filter(function (c) { return c.t === 'regiao' && c.w && Math.abs(c.w - 38.8 * 1.55) < 0.01 && Math.abs(c.dx + 20.17) < 0.05; }).length;
    const txT2 = dT2.filter(function (c) { return c.t === 'texto'; });
    const nomeInv1 = txT2.filter(function (c) { return c.txt === 'INVERSOR' && Math.abs(c.oc.x - (1067.9 - 20.17)) < 0.05; }).length;
    ok('multifilar: INV1 trifásico centrado na fase S, com as 3 fases retas (sem escada), o nome dele à esquerda junto e o lado CC no centro',
      retas && !escada && blocoInv1 === 1 && nomeInv1 === 1 && (dT2.pularOc.inv_nome_kw || []).indexOf(0) >= 0 && (dT2.pularOc.inv_modelo || []).indexOf(0) >= 0,
      { retas: retas, escada: escada, blocoInv1: blocoInv1, nomeInv1: nomeInv1, pularOc: dT2.pularOc });
    const LMc = P.inversores(prM2), cabosCA = LMc.map(function (x) { return x.p.ca.bit + 'mm2 - ' + x.p.ca.mat; });
    const txMf = dM.filter(function (c) { return c.t === 'texto'; });
    const caboEm = function (t) { return txMf.filter(function (c) { return c.txt === t && Math.abs(c.oc.y - (1056 - 0.56)) < 0.01; }).map(function (c) { return c.oc.x; }); };
    const uS = GAm.uniS, ramS = dM.filter(function (c) { return c.t === 'forma' && c.nome === 'CRMRamS'; }).map(function (c) { return c.m[4] + c.m[0] * uS.x; });
    const nS1 = P.calcular(LMc[0].p).tam.length, med = function (a) { return a.reduce(function (x, y) { return x + y; }, 0) / a.length; };
    const tINV2 = txMf.filter(function (c) { return c.txt === 'INV2' && c.oc.ang === 90; })[0], xInv2 = tINV2 ? tINV2.oc.x - 895.3 + uS.xInv : null;
    const kw2 = txMf.filter(function (c) { return /KW$/.test(c.txt) && c.oc.ang === 90 && tINV2 && Math.abs(c.oc.x - (tINV2.oc.x + 9.7)) < 0.01; }).length;
    ok('multifilar com o cabo CA de cada inversor; unifilar com cada inversor centrado sobre as suas strings e o rótulo INV2 longe da potência',
      caboEm(cabosCA[0]).some(function (x) { return Math.abs(x - (1172.6 + 3.8 + 13.8)) < 0.01; }) && caboEm(cabosCA[1]).some(function (x) { return Math.abs(x - (1172.6 + 150 + 3.8 + 13.8)) < 0.01; }) &&
      Math.abs(med(ramS.slice(0, nS1)) - uS.xInv) < 0.01 && xInv2 != null && Math.abs(med(ramS.slice(nS1)) - xInv2) < 0.01 && kw2 === 1 &&
      ramS.slice(nS1)[0] - ramS[nS1 - 1] > 0.9 * (ramS[1] - ramS[0]),
      { cabos: cabosCA, x1: caboEm(cabosCA[0]), x2: caboEm(cabosCA[1]), ramS: ramS, nS1: nS1, xInv2: xInv2, kw2: kw2 });
    const dUm = P.desenhoStringsA(pr, campM, GAm), cab1 = dUm.filter(function (c) { return c.t === 'texto' && c.txt === pr.ca.bit + 'mm2 - ' + pr.ca.mat; });
    ok('um inversor: o cabo CA também aparece entre a String Box CA e o inversor', cab1.length === 1 && Math.abs(cab1[0].oc.y - (1056 - 0.56)) < 0.01, cab1.map(function (c) { return c.oc; }));
    // folha 1 de 2: o multifilar vai 150 para a direita (modelo, desenho e campos), longe do unifilar; o unifilar ganha espaço
    const fMF = P.desenhoStringsA(prM2, campM, GAm, 1);
    const faixasMF = fMF.filter(function (c) { return c.t === 'regiao' && c.dx === 150 && c.dy === 0 && c.bb[0] === 1042; }).length;
    const brancosIni = fMF.slice(0, 3).every(function (c) { return c.t === 'branco' && c.r[0] === 1042; });
    const cabo1 = fMF.filter(function (c) { return c.t === 'texto' && c.txt === cabosCA[0] && Math.abs(c.oc.y - (1056 - 0.56)) < 0.01; }).map(function (c) { return c.oc.x; });
    const ramS1 = fMF.filter(function (c) { return c.t === 'forma' && c.nome === 'CRMRamS'; }).map(function (c) { return c.m[4] + c.m[0] * uS.x; });
    ok('folha 1 de 2: multifilar deslocado 150 para a direita (faixas do modelo, desenho e campos) e as strings do unifilar mais espaçadas',
      faixasMF === 3 && brancosIni && fMF.moverMF && fMF.moverMF.length === 3 && fMF.moverMF.every(function (m) { return m.tx === 150 && m.k === 1; }) &&
      cabo1.some(function (x) { return Math.abs(x - (1172.6 + 3.8 + 13.8 + 150)) < 0.01; }) && !dM.moverMF &&
      (ramS1[1] - ramS1[0]) > (ramS[1] - ramS[0]) + 5,
      { faixasMF: faixasMF, brancosIni: brancosIni, cabo1: cabo1, passo1: ramS1[1] - ramS1[0], passo: ramS[1] - ramS[0] });
    // trecho comum (quadro geral → String Box CA) com mais de um inversor: a soma das correntes, bitola sugerida ou digitada
    const cmA = P.caboComum(prM2), vCm = P.valores(prM2, 'A');
    const cmD = P.caboComum(Object.assign(U.clone(prM2), { caComum: { bit: '6', mat: 'XLPE', iso: '0,6/1kV - 90°C' } }));
    const vCmD = P.valores(Object.assign(U.clone(prM2), { caComum: { bit: '6', mat: 'XLPE', iso: '0,6/1kV - 90°C' } }), 'A');
    const cfCm = P.conferir(Object.assign(U.clone(prM2), { caComum: { bit: '6' } })).map(function (x) { return x.texto; }).join(' | ');
    const iSoma = P.inversores(prM2).reduce(function (a, x) { return a + P.calcular(x.p).iInv; }, 0);
    ok('trecho comum: soma das correntes, bitola sugerida (Iz ≥ 1,25 × soma) no multifilar e na marca do QD; a digitada no lugar; conferência quando não comporta',
      Math.abs(cmA.iTot - iSoma) < 1e-9 && !cmA.digitado && cmA.bit === cmA.sug && cmA.iz >= 1.25 * cmA.iTot &&
      vCm.cabo_inversor === cmA.bit + 'mm2 - ' + cmA.mat && vCm.bit_ca_marca[0] === String(prM2.ca.bit) && vCm.bit_ca_marca[1] === cmA.bit &&
      cmD.digitado && vCmD.cabo_inversor === '6mm2 - XLPE' && vCmD.cabo_inversor_iso === '0,6/1kV - 90°C' && vCmD.bit_ca_marca[1] === '6' &&
      /Cabo do trecho comum \(quadro geral → String Box CA\) de 6 mm²/.test(cfCm) && !/Cabo do trecho comum/.test(P.conferir(prM2).map(function (x) { return x.texto; }).join(' | ')) &&
      P.valores(pr, 'A').cabo_inversor === pr.ca.bit + 'mm2 - ' + pr.ca.mat,
      { cm: cmA, cabo: vCm.cabo_inversor, marca: vCm.bit_ca_marca, cf: cfCm.slice(0, 300) });
    igual('condutores escolhidos pelo projetista valem no desenho; em branco, pela saída do inversor; no QD, pela ligação da UC', [P.letrasInv({ condCA: 'FFT', inv: { fases: 'tri' } }).join(''), P.letrasInv({ condCA: 'FFFNT', inv: { fases: 'mono' } }).join(''),
      P.letrasInv({ condCA: 'FNT', inv: { fases: 'mono' } }).join(''), P.letrasInv({ condCA: '', inv: { fases: 'tri' } }).join(''), P.letrasInv({ condCA: '', inv: { fases: 'mono', tensao: '127' } }).join(''),
      P.letrasInv({ condCA: '', inv: { fases: 'mono', tensao: '220' } }).join(''), P.letrasUC({ condCA: 'FFT', ligacao: 'tri' }).join(''), P.letrasUC({ condCA: 'FFT', ligacao: 'bi' }).join('')].join('|'), 'FF|FFFN|FN|FFF|FN|FF|FFF|FF');
    // os condutores escolhidos definem as fases do inversor no multifilar e a corrente; aviso quando diferem do cadastro
    const prC = Object.assign(U.clone(prM2), { ligacao: 'tri', inv: Object.assign({}, prM2.inv, { fases: 'tri' }), condCA: 'FFT',
      invs: [Object.assign({}, prM2.invs[0], { fases: 'mono', condCA: 'FFFT', caMat: 'XLPE', caIso: '0,6/1KV - 90°C' })] });
    const LCc = P.inversores(prC), dC = P.desenhoStringsA(prC, campM, GAm), txC = dC.filter(function (c) { return c.t === 'texto'; }).map(function (c) { return c.txt; });
    const cfC = P.conferir(prC).map(function (x) { return x.texto; }).join(' | ');
    const iTri = P.calcular(Object.assign(U.clone(LCc[0].p), { condCA: 'FFFT' })).iInv, iBi = P.calcular(LCc[0].p).iInv;
    ok('condutores do projetista: INV1 F+F+T (2 fases) apesar do cadastro trifásico, INV2 F+F+F+T; isolação e classe do INV2 no multifilar; corrente pelas fases; aviso',
      !P.triInv(LCc[0].p) && P.triInv(LCc[1].p) && Math.abs(iBi / iTri - Math.sqrt(3)) < 1e-9 &&
      !dC.some(function (c) { return c.t === 'regiao' && c.w && Math.abs(c.dx + 20.17) < 0.05; }) && dC.some(function (c) { return c.t === 'regiao' && c.w && Math.abs(c.dx - 150) < 0.05; }) &&
      txC.indexOf(LCc[1].p.ca.bit + 'mm2 - XLPE') >= 0 && txC.indexOf('0,6/1KV - 90°C') >= 0 &&
      /INV1: Inversor trifásico no cadastro, mas os condutores escolhidos são F \+ F \+ T/.test(cfC) && /INV2: Inversor mono\/bifásico no cadastro, mas os condutores escolhidos são F \+ F \+ F \+ T/.test(cfC),
      { tri: [P.triInv(LCc[0].p), P.triInv(LCc[1].p)], i: [iBi, iTri], cf: cfC.slice(0, 400) });
    // neutro no unifilar (condutor vertical) com a bandeirinha da legenda; o T do terra também no INV2
    const dN = P.desenhoStringsA(Object.assign(U.clone(prM2), { condCA: 'FNT', invs: [Object.assign({}, prM2.invs[0], { condCA: 'FFFNT' })] }), campM, GAm);
    const nh = dN.filter(function (c) { return c.t === 'forma' && c.nome === 'CRMTickNh'; }).length;
    const band = dN.filter(function (c) { return c.t === 'linha' && c.cor && c.cor[0] === 0 && c.cor[1] === 1 && c.cor[2] === 1 && c.pts.length === 2 && Math.abs(c.pts[0][1] - c.pts[1][1] - 3.6) < 1e-9 && c.pts[0][0] === c.pts[1][0]; }).length;
    const tVerde = dN.filter(function (c) { return c.t === 'regiao' && c.bb[0] === 916.5 && c.bb[2] === 923.4; }).length;
    ok('neutro no unifilar com a bandeirinha da legenda (um por traço de neutro) e o T do terra também no INV2', nh >= 2 && band === nh && tVerde === 1, { nh: nh, band: band, tVerde: tVerde });
    const LC = P.inversores(Object.assign(U.clone(prM2), { invs: [Object.assign({}, prM2.invs[0], { ccDist1: '25', ccDist2: '28', caUn: '3,1', condCA: 'FFFNT' })] }));
    igual('INV2 com circuitos próprios: distâncias CC, queda unitária CA e condutores (o INV1 com os da prancha)',
      [LC[1].p.cc.dist1, LC[1].p.cc.dist2, LC[1].p.ca.un, LC[1].p.condCA, P.letrasInv(LC[1].p).join(''), LC[0].p.cc.dist1, LC[0].p.condCA,
        P.inversores(prM2)[1].p.cc.dist1, P.inversores(prM2)[1].p.condCA].join('|'), '25|28|3,1|FFFNT|FFFN|24,66||24,66|');
    const cfV = P.conferir(Object.assign(U.clone(prM2), { invs: [Object.assign({}, prM2.invs[0], { tensao: '127' })] })).map(function (x) { return x.texto; }).join(' | ');
    ok('conferência: inversor trifásico com tensão de fase (127 V) pede a tensão de linha', /INV2: Inversor trifásico com tensão CA de 127 V: informe a tensão de linha/.test(cfV), cfV);
    const prV = P.sugerir({ placas: { modulo: { quantidade: 10 }, inversor: { equipamentoId: 'inv-v' } } }, Object.assign({}, ctxP, { equipamentos: [{ id: 'inv-v', tipo: 'inversor', fabricante: 'X', modelo: 'T-15', potencia: 15, fases: 'Trifásico', tensao: '127/220V' }] }), {});
    igual('CRM: no inversor trifásico "127/220V" vale a tensão de linha', prV.inv.tensao, '220');
    // 2 folhas com mais de um inversor: a 1ª sem o desenho das strings; a 2ª só com ele, ampliado
    const f1 = P.desenhoStringsA(prM2, campM, GAm, 1), f2 = P.desenhoStringsA(prM2, campM, GAm, 2);
    const txF1 = f1.filter(function (c) { return c.t === 'texto'; }).map(function (c) { return c.txt; }), txF2 = f2.filter(function (c) { return c.t === 'texto'; }).map(function (c) { return c.txt; });
    const mod2 = f2.filter(function (c) { return c.t === 'forma' && c.nome === 'CRMMod'; });
    ok('2 folhas: folha 1 com tabelas, diagramas e croqui (sem fileiras nem o detalhe de instalação); folha 2 com as 59 placas ampliadas, o diagrama de blocos, o detalhe do aterramento e o de instalação',
      [P.folhasA(prM2), P.folhasA(Object.assign(U.clone(prM2), { folhasA: '1' })), P.folhasA(pr), P.folhasA(Object.assign(U.clone(pr), { folhasA: '2' }))].join() === '2,1,1,2' &&
      !P.folhasEscolhidas(pr) && P.folhasEscolhidas(Object.assign(U.clone(pr), { folhasA: '1' })) && P.folhasEscolhidas(Object.assign(U.clone(prM2), { folhasA: '2' })) &&
      conta(f1, 'CRMMod') === 0 && txF1.indexOf('LAYOUT DAS STRINGS, DIAGRAMA DE BLOCOS E DETALHES: VER PRANCHA 2/2') >= 0 && f1.pularRegiao && f2.manterRegiao &&
      ['DIAGRAMA DE BLOCOS', 'DETALHE DO ATERRAMENTO DO SISTEMA', 'STRING BOX CA', 'MEDIDOR BIDIRECIONAL', 'BEP', 'INVERSOR INV2'].every(function (t) { return txF2.indexOf(t) >= 0; }) && txF1.indexOf('1/2') >= 0 && f1.pular.indexOf('inv_logo') >= 0 && conta(f1, 'CRMSec2') === 1 &&
      mod2.length === 59 && mod2[0].m[0] > 0.6 && f2.soCarimbo === true && txF2.indexOf('LAYOUT DAS STRINGS') >= 0 && txF2.indexOf('2/2') >= 0 && conta(f2, 'CRMSec2') === 0 &&
      f2.filter(function (c) { return c.t === 'regiao'; }).length === 2,
      { escala2: mod2[0] && mod2[0].m[0], regioes2: f2.filter(function (c) { return c.t === 'regiao'; }).length });
    // Croqui da folha 1 ao lado das tabelas: o original apagado, a cópia ampliada embaixo, longe do diagrama, e os campos do croqui junto
    const mv = f1.moverRegiao, rC = mv && f1.filter(function (c) { return c.t === 'regiao' && c.bb === mv.r; })[0];
    const destC = rC && [rC.bb[0] + rC.dx, rC.bb[1] + rC.dy, rC.bb[0] + rC.dx + rC.w, rC.bb[1] + rC.dy + rC.h];
    ok('2 folhas: croqui da folha 1 ao lado das tabelas (original apagado, cópia ampliada abaixo do diagrama, campos movidos junto)',
      !!(mv && rC && mv.k > 1 && f1.some(function (c) { return c.t === 'branco' && c.r === mv.r; }) &&
        destC[0] > 1050 && destC[2] < 1870 && destC[1] > 100 && destC[3] < 700 &&
        Math.abs(mv.k * mv.r[0] + mv.tx - destC[0]) < 0.01 && Math.abs(mv.k * mv.r[1] + mv.ty - destC[1]) < 0.01 && !f2.moverRegiao),
      { mv: mv, destC: destC });
    // 2 folhas também com um inversor (o padrão): a folha 1 sem as fileiras e com o croqui ao lado das tabelas, a tabela com STR1,
    // STR2… (sem o prefixo do inversor); a folha 2 com as 14 placas, o diagrama de blocos e os detalhes. "Uma folha só": como antes
    const u1 = P.desenhoStringsA(pr, campM, GAm, 1), u2 = P.desenhoStringsA(pr, campM, GAm, 2), u0 = P.desenhoStringsA(pr, campM, GAm);
    const txU1 = u1.filter(function (c) { return c.t === 'texto'; }).map(function (c) { return c.txt; }), txU2 = u2.filter(function (c) { return c.t === 'texto'; }).map(function (c) { return c.txt; });
    ok('2 folhas com um inversor: folha 1 sem fileiras (croqui ao lado das tabelas, STR1/STR2), folha 2 com as 14 placas, blocos e detalhes; uma folha só como antes',
      conta(u1, 'CRMMod') === 0 && !!u1.moverRegiao && txU1.indexOf('STR1') >= 0 && txU1.indexOf('STR2') >= 0 && txU1.indexOf('INV1-STR1') < 0 && txU1.indexOf('1/2') >= 0 &&
      conta(u2, 'CRMMod') === 14 && u2.soCarimbo === true && ['DIAGRAMA DE BLOCOS', 'DETALHE DO ATERRAMENTO DO SISTEMA', 'INVERSOR INV1', '2/2'].every(function (t) { return txU2.indexOf(t) >= 0; }) &&
      txU2.some(function (t) { return /^disjuntor: INV1 40 A$/.test(t); }) && conta(u0, 'CRMMod') === 14 && !u0.moverRegiao && !u0.soCarimbo,
      { mod1: conta(u1, 'CRMMod'), mod2: conta(u2, 'CRMMod'), mod0: conta(u0, 'CRMMod'), disj: txU2.filter(function (t) { return /^disjunt/.test(t); }) });
    // uma folha só: o diagrama de blocos (acima do croqui) e o detalhe do aterramento (abaixo do detalhe de instalação) compactos;
    // nas 2 folhas, só na folha 2
    const tx0 = u0.filter(function (c) { return c.t === 'texto'; }), achar = function (t) { return tx0.filter(function (c) { return c.txt === t; })[0]; };
    const tB = achar('DIAGRAMA DE BLOCOS'), tAt = achar('DETALHE DO ATERRAMENTO DO SISTEMA'), dM1 = P.desenhoStringsA(Object.assign(U.clone(prM2), { folhasA: '1' }), campM, GAm);
    ok('uma folha só: diagrama de blocos acima do croqui e aterramento abaixo do detalhe de instalação (um e mais inversores); nas 2 folhas só na folha 2',
      !!(tB && tAt) && tB.oc.x >= 1280 && tB.oc.y > 1440 && tAt.oc.x >= 1186 && tAt.oc.y < 205 &&
      ['GERADOR FV', 'STRING BOX CC', 'INVERSOR INV1', 'STRING BOX CA', 'QUADRO GERAL (QGBT)', 'MEDIDOR BIDIRECIONAL', 'REDE BT DA DISTRIBUIDORA', 'BEP', 'disjuntor: INV1 40 A'].every(function (t) { return !!achar(t); }) &&
      dM1.some(function (c) { return c.t === 'texto' && c.txt === 'INVERSORES'; }) && dM1.some(function (c) { return c.t === 'texto' && /^disjuntores: INV1 .* \+ INV2 /.test(c.txt); }) &&
      !txU1.some(function (t) { return t === 'DIAGRAMA DE BLOCOS'; }) &&
      u0.filter(function (c) { return c.t === 'linha'; }).every(function (c) { return c.pts.every(function (q) { return q[0] < 1862 && q[1] > 29; }); }),
      { tB: tB && [tB.oc.x, tB.oc.y], tAt: tAt && [tAt.oc.x, tAt.oc.y] });
    const cfM = P.conferir(Object.assign(U.clone(prM2), { invs: [Object.assign({}, prM2.invs[0], { disjCa: '16', qtdMod: '40' })] })).map(function (x) { return x.nivel + ':' + x.texto; }).join(' | ');
    ok('conferências com 2 inversores: as de um inversor com o prefixo dele, as iguais uma vez só e a divisão dos módulos',
      /erro:INV2: Disjuntor CA de 16 A abaixo da corrente do inversor/.test(cfM) && /erro:Os módulos digitados por inversor somam 63, mas a obra tem 59/.test(cfM) &&
      (cfM.match(/Queda unitária CC/g) || []).length === 1 && !/INV1: Disjuntor/.test(cfM), cfM);
    // ampliação: módulos acrescentados (de outro fabricante) no MPPT livre e inversor novo — o que é novo em destaque
    const modN = { fab: 'Outra Marca', modelo: 'N-610', w: '610', vmp: '45,3', imp: '13,47', voc: '54,2', isc: '14,1', celulas: '132' };
    const prAm = Object.assign(U.clone(pr), { ampl: { ativa: true, mod: modN, destaque: 'contorno' }, acrQtd: '8', acrMppt: '' });
    const cAm = P.calcular(prAm), c0A = P.calcular(pr), uA = cAm.strings[cAm.strings.length - 1];
    igual('ampliação: o acréscimo vira strings só dele (no MPPT livre, o seguinte quando em branco), com o módulo novo; kWp e módulos somam os dois',
      [cAm.nMod, cAm.nModExist, cAm.tam.slice(-1)[0], uA.acr, uA.w, cAm.grupos.length - c0A.grupos.length, cAm.rotMppt.slice(-1)[0], U.round(cAm.kwp - c0A.kwp, 2), P.modulosTxt([cAm]),
        P.calcular(Object.assign(U.clone(prAm), { ampl: { ativa: false, mod: modN } })).nMod, P.calcular(Object.assign(U.clone(prAm), { acrMppt: '4' })).rotMppt.slice(-1)[0]].join('|'),
      [c0A.nMod + 8, c0A.nMod, 8, true, 610, 1, c0A.grupos.length + 1, 4.88, c0A.nMod + ' x ' + P.fmt.pt(c0A.w, 0) + ' + 8 x 610 Wp', c0A.nMod, 4].join('|'));
    const ehVerm = function (c) { return c.cor && c.cor[0] > 0.8 && c.cor[1] === 0 && c.cor[2] === 0; };
    const aC = P.desenhoStringsA(prAm, campM, GAm), aCor = P.desenhoStringsA(Object.assign(U.clone(prAm), { ampl: Object.assign({}, prAm.ampl, { destaque: 'cor' }) }), campM, GAm);
    const aRot = P.desenhoStringsA(Object.assign(U.clone(prAm), { ampl: Object.assign({}, prAm.ampl, { destaque: 'rotulo' }) }), campM, GAm);
    const txAm = aC.filter(function (c) { return c.t === 'texto'; }).map(function (c) { return c.txt; });
    ok('ampliação (contorno): contornos tracejados vermelhos no que é novo (tabela, layout, unifilar e multifilar), o rótulo do acréscimo e a nota; sem marcas soltas',
      aC.filter(function (c) { return c.t === 'linha' && ehVerm(c) && c.traco; }).length >= 4 && txAm.indexOf('ACRÉSCIMO — 8 x 610 W') >= 0 &&
      txAm.some(function (t) { return /^AMPLIAÇÃO — em destaque, o que será instalado: INV1: acréscimo de 8 módulos OUTRA MARCA N-610 de 610 Wp \(STR\d, MPPT\d\)$/.test(t); }) &&
      !aC.some(function (c) { return c.t === 'novo'; }) && !P.desenhoStringsA(pr, campM, GAm).some(function (c) { return (c.t === 'linha' || c.t === 'texto') && ehVerm(c.t === 'texto' ? c.oc : c); }),
      txAm.filter(function (t) { return /AMPLIA|ACRÉ/.test(t); }));
    ok('ampliação (cor e etiqueta): o acréscimo em vermelho com realce translúcido; ou a etiqueta NOVO ao lado de cada parte nova',
      aCor.some(function (c) { return c.t === 'realce' && c.op > 0 && c.op < 0.5; }) && aCor.filter(function (c) { return c.t === 'forma' && c.cor && ehVerm(c); }).length + aCor.filter(function (c) { return c.t === 'linha' && ehVerm(c) && !c.traco; }).length > 0 &&
      aRot.filter(function (c) { return c.t === 'texto' && c.txt === 'NOVO'; }).length >= 3 && !aRot.some(function (c) { return c.t === 'linha' && ehVerm(c) && c.traco; }),
      { realce: aCor.filter(function (c) { return c.t === 'realce'; }).length, novo: aRot.filter(function (c) { return c.t === 'texto' && c.txt === 'NOVO'; }).length });
    const vAm = P.valores(prAm, 'A', ctxP), vBm = P.valores(Object.assign(U.clone(prAm), { estilo: 'B' }), 'B', ctxP);
    ok('ampliação: seção 1 com o 1º módulo "(existente)" (o 2º abaixo, pelo desenho), legenda específica um módulo por linha e descritivo com os existentes e os da ampliação',
      [].concat(vAm.mod_nome).slice(-1)[0] === 'MARCA MÓDULO - MM-620 (existente)' && vAm.mod_w === '620' && vAm.mod_vmp.indexOf('/') < 0 && /módulos de 610 Wp \(ampliação\)/.test(vAm.descritivo[0]) &&
      vBm.leg_modulo === 'Módulos fotovoltaico 132 células 620 Wp (existente)\nMódulos fotovoltaico 132 células 610 Wp (ampliação)', [vAm.mod_nome, vAm.mod_w, vAm.mod_vmp, vAm.descritivo[0], vBm.leg_modulo]);
    // inversor novo (INV2) com 2 folhas: destacado nos diagramas da folha 1 e no layout e no diagrama de blocos da folha 2
    const prN = Object.assign(U.clone(prM2), { folhasA: '2', ampl: { ativa: true, mod: {}, destaque: 'contorno' }, invs: [Object.assign({}, prM2.invs[0], { novo: true })] });
    const n1 = P.desenhoStringsA(prN, campM, GAm, 1), n2 = P.desenhoStringsA(prN, campM, GAm, 2);
    const txN = function (d) { return d.filter(function (c) { return c.t === 'texto'; }).map(function (c) { return c.txt; }); };
    ok('ampliação com inversor novo: "INVERSOR NOVO" nos diagramas (folha 1), no layout e no diagrama de blocos (folha 2), a nota e o resumo',
      txN(n1).filter(function (t) { return t === 'INVERSOR NOVO'; }).length >= 2 && txN(n2).filter(function (t) { return t === 'INVERSOR NOVO'; }).length >= 2 &&
      txN(n1).some(function (t) { return /INV2: inversor novo \(MARCA DOIS D-15K\)|INV2: inversor novo/.test(t); }) && !txN(n1).some(function (t) { return /INV1: inversor novo/.test(t); }),
      { f1: txN(n1).filter(function (t) { return /NOVO|novo/.test(t); }), f2: txN(n2).filter(function (t) { return /NOVO|novo/.test(t); }) });
    const aPad = P.desenhoStringsA(Object.assign(U.clone(prAm), { ampl: Object.assign({}, prAm.ampl, { destaque: '' }) }), campM, GAm);
    ok('ampliação: o padrão (destaque em branco) é em vermelho com realce', P.ESTILOS_DESTAQUE[0].v === 'cor' && aPad.some(function (c) { return c.t === 'realce'; }) && !aPad.some(function (c) { return c.t === 'linha' && ehVerm(c) && c.traco && c.traco[0] === 5; }));
    // seções 1 e 3 um abaixo do outro: o 2º módulo com nome, potência, tensão e corrente; o INV2 com nome, strings e potência
    const campS = Object.assign({}, campM, { mod_nome: [ocT(329.88, 1129.1, 7.3), ocT(187.8, 748.4, 7.48)], mod_w: [ocT(354.12, 733.6, 7.4)], mod_vmp: [ocT(340.68, 718.7, 7.42)],
      mod_imp: [ocT(382.44, 703.9, 7.34)], inv_strings: [ocT(349.44, 377.2, 7.4)], inv_kw: [ocT(298.32, 362.4, 7.32)] });
    const achaT = function (d, t) { return d.filter(function (c) { return c.t === 'texto' && c.txt === t && c.oc.x < 400 && c.oc.y < 760; })[0]; };
    const sA1 = P.desenhoStringsA(Object.assign(U.clone(prAm), { folhasA: '2' }), campS, GAm, 1);
    const n2m = achaT(sA1, 'OUTRA MARCA - N-610 (ampliação)'), w2m = achaT(sA1, '610'), lbl = achaT(sA1, 'Potência unitária (W):'), v2m = achaT(sA1, '45.3'), i2m = achaT(sA1, '13.47');
    ok('seção 1: o 2º módulo abaixo do 1º (nome, potência, tensão e corrente com os rótulos do modelo) e o resto da coluna desce o bloco',
      !!(n2m && w2m && lbl && v2m && i2m) && Math.abs(n2m.oc.x - 187.8) < 0.01 && Math.abs(w2m.oc.x - 354.12) < 0.01 && Math.abs(lbl.oc.x - 185) < 0.01 && lbl.oc.y === w2m.oc.y &&
      n2m.oc.y < 703.9 - 14 && Math.abs(n2m.oc.y - w2m.oc.y - 14.8) < 0.01 && Math.abs(w2m.oc.y - v2m.oc.y - 14.8) < 0.01 &&
      Math.abs(sA1.desloc[0].y - 698) < 0.01 && Math.abs(sA1.desloc[0].dy + 4.8 * 14.8) < 0.01 && sA1.filter(function (c) { return c.t === 'forma' && c.nome === 'CRMSec2'; })[0].m[5] < -71 &&
      Math.abs((703.9 - n2m.oc.y) - 1.8 * 14.8) < 0.01,
      { nome: n2m && [n2m.oc.x, n2m.oc.y], w: w2m && [w2m.oc.x, w2m.oc.y], lbl: lbl && [lbl.oc.x, lbl.oc.y], v: v2m && v2m.oc.y, i: !!i2m, desloc: JSON.stringify(sA1.desloc), sec2: sA1.filter(function (c) { return c.t === 'forma' && c.nome === 'CRMSec2'; })[0].m[5] });
    const sA3 = P.desenhoStringsA(Object.assign(U.clone(prM2), { folhasA: '2' }), campS, GAm, 1);
    const i2n = achaT(sA3, 'INV2: MARCA DOIS - D-15K'), i2s = achaT(sA3, 'Strings por Inversor:'), i2k = achaT(sA3, 'Potência (KW):');
    ok('seção 3: o INV2 abaixo do INV1 (nome, strings e potência) e a tabela do inversor desce o bloco; um bloco por inversor',
      !!(i2n && i2s && i2k) && i2s.oc.y < i2n.oc.y && i2k.oc.y < i2s.oc.y && sA3.some(function (c) { return c.t === 'texto' && c.txt === '4' && Math.abs(c.oc.y - i2s.oc.y) < 0.01; }) &&
      sA3.some(function (c) { return c.t === 'texto' && c.txt === '15' && Math.abs(c.oc.y - i2k.oc.y) < 0.01; }) && conta(sA3, 'CRMBaixo') === 3,
      { inv2: i2n && i2n.oc, desloc: sA3.desloc });
    // sem espaço (2 inversores, 2º módulo e muitas strings): o inversor a mais numa linha só, o módulo com o bloco inteiro
    const prApert = Object.assign(U.clone(prM2), { folhasA: '2', ampl: { ativa: true, mod: modN, destaque: 'cor' }, acrQtd: '8', inv: Object.assign({}, prM2.inv, { mppts: '3' }) });
    const sA4 = P.desenhoStringsA(prApert, campS, GAm, 1);
    const umaLinhaM = sA4.some(function (c) { return c.t === 'texto' && c.txt === 'OUTRA MARCA - N-610 (ampliação): 610 W | 45.3 V | 13.47 A'; });
    const umaLinhaI = sA4.some(function (c) { return c.t === 'texto' && /^INV2: MARCA DOIS - D-15K \| Strings por Inversor: \d+ \| Potência \(KW\): 15$/.test(c.txt); });
    ok('sem espaço: o módulo e/ou o inversor a mais numa linha só (dados juntos) e tudo dentro da moldura',
      (umaLinhaM || umaLinhaI) && (umaLinhaM || !!achaT(sA4, 'Tensão unitária (V):')) && (umaLinhaI || !!achaT(sA4, 'Strings por Inversor:')) && sA4.desloc[3].dy >= -124.01,
      { txt: sA4.filter(function (c) { return c.t === 'texto' && /^INV2:|^OUTRA/.test(c.txt); }).map(function (c) { return c.txt; }), desloc: sA4.desloc });
    // legenda (à esquerda): um módulo e um inversor por linha, cada um com o seu traço; a potência dos inversores empilhada
    const lg = sA3.filter(function (c) { return c.t === 'texto' && Math.abs(c.oc.x - 350) < 0.1 && c.oc.y > 1020; }).map(function (c) { return c.txt; });
    const lgM = sA1.filter(function (c) { return c.t === 'texto' && Math.abs(c.oc.x - 343.4) < 0.1 && c.oc.y > 1100; }).map(function (c) { return c.txt; });
    const lgU = P.desenhoStringsA(pr, campS, GAm).filter(function (c) { return c.t === 'texto' && Math.abs(c.oc.x - 343.4) < 0.1 && c.oc.y > 1100; });
    ok('legenda sem barra: módulos e inversores um abaixo do outro (com o INV de cada um), kW empilhado; com um módulo, alinhado ao traço (sem o traço solto do modelo)',
      lg.join('|') === 'MARCA UM - U-10K (INV1)|MARCA DOIS - D-15K (INV2)' && lgM.join('|') === 'MARCA MÓDULO - MM-620 (existente)|OUTRA MARCA - N-610 (ampliação)' &&
      lgU.length === 1 && Math.abs(lgU[0].oc.y - 1133.1) < 0.01 && sA3.filter(function (c) { return c.t === 'texto' && /^\d+KW$/.test(c.txt) && c.oc.y > 1050; }).length === 2 &&
      sA3.pularOc.mod_nome.indexOf(0) >= 0 && sA3.pularOc.inv_nome.indexOf(0) >= 0 && sA3.pularOc.inv_kw_cad.indexOf(0) >= 0 && sA3.pularOc.inv_kw_cad.indexOf(1) >= 0 &&
      sA1.some(function (c) { return c.t === 'branco' && Math.abs(c.r[0] - 184.4) < 0.01; }) && P.MULTILINHA.leg_modulo === 'centro' && P.MULTILINHA.leg_inv_kw === 'abaixo',
      { lg: lg, lgM: lgM, lgU: lgU.map(function (c) { return c.oc.y; }) });
    // obra com dois modelos de módulo (sem ser ampliação): os dados dos dois, sem destaque, sem nota e sem "existente/ampliação"
    const prMx = Object.assign(U.clone(prAm), { ampl: { ativa: true, tipo: 'misto', mod: modN, destaque: '' } });
    const sMx = P.desenhoStringsA(Object.assign(U.clone(prMx), { folhasA: '2' }), campS, GAm, 1), vMx = P.valores(prMx, 'A', ctxP);
    const cfMx = P.conferir(Object.assign(U.clone(prMx), { acrQtd: '' })).map(function (x) { return x.texto; }).join(' | ');
    ok('obra com dois modelos de módulo: os dois módulos sem destaque, sem nota e sem "existente/ampliação"; descritivo com as duas quantidades; aviso sem os módulos do 2º modelo',
      !!achaT(sMx, 'OUTRA MARCA - N-610') && !sMx.some(function (c) { return c.t === 'realce' || (c.t === 'texto' && /AMPLIAÇÃO|ACRÉSCIMO/.test(c.txt)); }) &&
      /^O sistema é composto por 14 módulos de 620 Wp e 08 módulos de 610 Wp\.$/.test(vMx.descritivo[0]) && vMx.leg_modulo === 'Módulos fotovoltaico 132 células 620 Wp\nMódulos fotovoltaico 132 células 610 Wp' &&
      /Obra com dois modelos de módulo marcada, mas sem módulos do 2º modelo/.test(cfMx) && !P.destaqueAmpl(prMx) && P.destaqueAmpl(prAm),
      { desc: vMx.descritivo[0], leg: vMx.leg_modulo, cf: cfMx });
    // unifilar: a fiação do ramal de ligação e do ramal de entrada na linha principal (condutores da UC, nome e bitola)
    const prRam = Object.assign(U.clone(pr), { ligacao: 'bi', ramal: Object.assign({}, pr.ramal, { bit: '16' }), entrada: Object.assign({}, pr.entrada, { bit: '10' }) });
    const dRam = P.desenhoStringsA(prRam, campA, GA), rTx = dRam.filter(function (c) { return c.t === 'texto' && Math.abs(c.oc.x - (839.08 + 18.1)) < 0.01; }).map(function (c) { return c.txt; });
    const rTk = dRam.filter(function (c) { return c.t === 'forma' && /^CRMTick/.test(c.nome) && Math.abs(c.m[4] + 81.02) < 0.01; });
    ok('unifilar: ramal de ligação (#16) e de entrada (#10) com os condutores da ligação (bifásica: 2 fases e neutro em cada um) e o nome do trecho',
      rTx.join('|') === '#16|#10' && rTk.filter(function (c) { return c.nome === 'CRMTickFh'; }).length === 4 && rTk.filter(function (c) { return c.nome === 'CRMTickNh'; }).length === 2 &&
      ['Ramal', 'Entrada'].every(function (t) { return dRam.some(function (c) { return c.t === 'texto' && c.txt === t && c.oc.ang === 90; }); }),
      { tx: rTx, tk: rTk.map(function (c) { return c.nome; }) });
    // diagrama de blocos: o gerador em duas partes (existente e ampliação), a ampliação em destaque; na folha única, um bloco próprio
    const bl2 = P.desenhoStringsA(Object.assign(U.clone(prAm), { folhasA: '2', ampl: Object.assign({}, prAm.ampl, { destaque: 'cor' }) }), campS, GAm, 2);
    const bl0 = P.desenhoStringsA(Object.assign(U.clone(prAm), { folhasA: '1', ampl: Object.assign({}, prAm.ampl, { destaque: 'cor' }) }), campS, GAm);
    const blA = bl2.filter(function (c) { return c.t === 'texto' && c.txt === 'AMPLIAÇÃO - INV1'; })[0], bl1F = bl0.filter(function (c) { return c.t === 'texto' && c.txt === 'AMPLIAÇÃO (NOVO)'; })[0];
    ok('diagrama de blocos: ampliação em bloco próprio e em destaque (folha 2: ao lado do gerador existente; folha única: abaixo do gerador)',
      !!blA && ehVerm(blA.oc) && bl2.some(function (c) { return c.t === 'texto' && c.txt === 'GERADOR EXISTENTE - INV1'; }) && bl2.some(function (c) { return c.t === 'texto' && /^8 x 610 Wp = 4,88 kWp$/.test(c.txt); }) &&
      !!bl1F && ehVerm(bl1F.oc) && bl0.some(function (c) { return c.t === 'realce' && c.r[1] > 1440; }),
      { f2: !!blA, f1: !!bl1F });
    const cfA = P.conferir(Object.assign(U.clone(prAm), { acrMppt: '1' })).map(function (x) { return x.texto; }).join(' | ');
    const cfA0 = P.conferir(Object.assign(U.clone(pr), { ampl: { ativa: true, mod: {} } })).map(function (x) { return x.texto; }).join(' | ');
    ok('ampliação: conferências do MPPT livre (não o das strings existentes) e da ampliação marcada sem nada novo',
      /Ampliação: o MPPT1 indicado para o acréscimo já recebe strings existentes/.test(cfA) && /Ampliação marcada, mas sem módulos acrescentados nem inversor novo/.test(cfA0) &&
      !/Ampliação/.test(P.conferir(prAm).map(function (x) { return x.texto; }).join(' | ')), { cfA: cfA, cfA0: cfA0 });
    const ctxM = Object.assign({}, ctxP, { equipamentos: [
      { id: 'inv-a', tipo: 'inversor', fabricante: 'Marca Um', modelo: 'U-10K', potencia: 10, fases: 'Trifásico', tensao: '380V', mppts: 2 },
      { id: 'inv-b', tipo: 'inversor', fabricante: 'Marca Dois', modelo: 'D-15K', potencia: 15, fases: 'Trifásico', tensao: '380V', mppts: 2 }] });
    const instM = { placas: { modulo: { quantidade: 59, potencia: 560 }, inversor: { equipamentoId: 'inv-a', quantidade: 1 }, inversoresExtras: [{ equipamentoId: 'inv-b', quantidade: 1 }] } };
    const prCrm = P.sugerir(instM, ctxM, {});
    igual('puxar do CRM: os inversores da instalação viram INV1 e INV2 (com o disjuntor sugerido do INV2) e as strings ficam por inversor',
      [prCrm.inv.modelo, prCrm.inv.qtd, prCrm.invs.length, prCrm.invs[0].modelo, prCrm.invs[0].disjCa, prCrm.nStrings, prCrm.modelosDiferentes, P.inversores(prCrm).map(function (x) { return x.p.mod.qtd; }).join('+')].join('|'),
      'U-10K|1|1|D-15K|32||false|24+35');
    const peM = P.pendencias(Object.assign(U.clone(prM2), { invs: [Object.assign({}, prM2.invs[0], { caDist: '', disjCa: '' })] }), ctxP);
    ok('pendências com 2 inversores: as do INV2 com o prefixo', peM.indexOf('INV2: Distância do circuito CA') >= 0 && peM.indexOf('INV2: Disjuntor CA (A)') >= 0 && peM.indexOf('Distância do circuito CA') < 0, peM);
    igual('prancha: disjuntor comercial e capacidade do cabo (NBR 5410 B1)', [P.proxDisjuntor(1.25 * 27.27), P.proxDisjuntor(1.25 * 18.18), P.izCabo(6, 'bi'), P.izCabo(10, 'tri')].join('|'), '40|25|41|50');
    ok('prancha: queda unitária de referência 2ρ/S (6 mm² ≈ 6,87 V/A·km)', Math.abs(P.quedaRef(6, false) - 6.867) < 0.01 && Math.abs(P.quedaRef(6, true) - 5.947) < 0.01);
    ok('prancha: sem pendências com os campos preenchidos', P.pendencias(pr, ctxP).length === 0, P.pendencias(pr, ctxP));
    const c0 = P.conferir(pr);
    ok('prancha: obra igual ao desenho do estilo A só avisa da queda unitária (sem erro)', c0.length === 2 && c0.every(function (x) { return x.nivel === 'info' && /Queda unitária/.test(x.texto); }), c0);
    const pr2 = U.clone(pr); pr2.disjCa = 20; pr2.inv.vmaxCC = '300'; pr2.nStrings = '1'; pr2.dpsCcUcpv = '500'; pr2.cc.bit = '4'; pr2.ca.dist = 700;
    const c2 = P.conferir(pr2).map(function (x) { return x.nivel + ':' + x.texto.slice(0, 40); }).join(' || ');
    ok('prancha: conferências (disjuntor < corrente, Voc no frio > inversor, DPS CC, string acima de 10 módulos, queda CA)', /erro:Disjuntor CA de 20 A abaixo/.test(c2) && /erro:Voc da string no frio/.test(c2) && /aviso:DPS CC com Ucpv de 500 V/.test(c2) &&
      /aviso:String com mais de 10 módulos/.test(c2) && !/marcas "#6"/.test(c2) && /aviso:Queda de tensão no circuito CA/.test(c2), c2);
    const c3 = P.conferir(Object.assign(U.clone(pr), { porString: '10+3' })).map(function (x) { return x.texto; }).join(' | ');
    ok('prancha: divisão manual que não soma os módulos da obra gera aviso', /As strings somam 13 módulos, mas a obra tem 14/.test(c3), c3);
    const pend = P.pendencias(Object.assign(U.clone(pr), { utm: { fuso: '21K', x: '12', y: '' }, disjGeral: '' }), ctxP);
    ok('prancha: pendências (UTM com 6 e 7 dígitos, disjuntor geral)', pend.indexOf('Coordenada UTM X (6 dígitos)') >= 0 && pend.indexOf('Coordenada UTM Y (7 dígitos)') >= 0 && pend.indexOf('Disjuntor geral (A)') >= 0, pend);
    // compartilhados com a Homologação
    const hm = { utm: { fuso: '21K', x: '', y: '' }, padrao: { disjGeral: '' }, protecoes: { dpsCa: '', disjCa: '' }, bitolas: { fase: '', terra: '' }, conexao: 'MONOFÁSICO' };
    P.gravarCompartilhados(pr, hm);
    ok('prancha → Homologação: disjuntores, DPS CA, bitolas, ligação e UTM', hm.padrao.disjGeral === 50 && hm.protecoes.disjCa === 40 && hm.protecoes.dpsCa === '10' && hm.bitolas.fase === '16' && hm.bitolas.terra === '6' && hm.conexao === 'BIFÁSICO' && hm.utm.x === '435000', hm);
    const pr3 = U.clone(pr); hm.padrao.disjGeral = 63; hm.conexao = 'TRIFÁSICO';
    P.lerCompartilhados(pr3, hm);
    ok('Homologação → prancha', pr3.disjGeral === '63' && pr3.ligacao === 'tri', { d: pr3.disjGeral, l: pr3.ligacao });
    const pad = P.padroesDe(pr);
    ok('prancha: padrões do projetista (cabos, quedas, DPS, fiação) sem dados da obra', pad.cc.un === '0,6' && pad.dpsCa.imax === '20' && pad.fia.qgbt === '3#10(10)10' && !pad.cliente && !pad.utm && !pad.disjGeral, pad);
    igual('prancha: nome do arquivo', P.nomeArquivo(Object.assign({}, pr, { estilo: 'AB', cliente: { nome: 'José da Silva' } })), 'Prancha FV - A e B - Jose da Silva - UC 123.pdf');
    // texto em traços: fonte de teste com dois glifos e as regras da fonte TXT (espaço só depois do 1º glifo, folgas l/r, fator de largura)
    const F = { espaco: 0.9, subst: { 'º': '°' }, glifos: { '-': { g: [[[0, 0.5], [0.5, 0.5]]], w: 0.5, l: 0.1, r: 0.1 }, 'A': { g: [[[0, 0], [0.4, 1], [0.8, 0]]], w: 0.8, l: 0.15, r: 0.15 } } };
    const d = P.txtDispor(F, ' A A?');
    ok('traços TXT: disposição (espaço, folgas, glifo ausente vira "-")', Math.abs(d.w - (0.8 + 0.9 + 0.3 + 0.8 + 0.15 + 0.1 + 0.5)) < 1e-9 && d.itens.map(function (i) { return i.k; }).join('') === 'AA-', d);
    const pl = P.tracos(F, { t: 'txt', x: 100, y: 50, s: 10, fl: 1, ang: 90, al: 'l' }, 'A');
    ok('traços TXT: girado 90° a partir da linha de base', Math.abs(pl[0][1][0] - 90) < 1e-9 && Math.abs(pl[0][1][1] - 54) < 1e-9 && Math.abs(pl[0][2][1] - 58) < 1e-9, pl);
    const aj = P.caber(function (tam, fl) { return 100 * tam / 10 * fl; }, { s: 10, fl: 1, w: 50 }, 'x');
    ok('ajuste à célula: estreita até 70% e depois diminui a altura', Math.abs(aj.fl - 0.7) < 1e-9 && Math.abs(aj.tam - 50 / 70 * 10) < 1e-9, aj);
  })();

  // ---------------------------------------------------------------- arquivos para a Energisa: mapas e nomes
  (function () {
    const M = App.Mapas, E = App.PranchasEnergisa;
    perto('mapas: metros por pixel no zoom 17 em Corumbá', M.metrosPorPixel(-19.0087, 17), 1.1291, 0.001);
    igual('mapas: fonte automática (Google com chave, senão Esri; Google sem chave vira Esri)', [M.fonteEfetiva('auto', { googleKey: '' }), M.fonteEfetiva('', { googleKey: 'k', fonte: 'auto' }), M.fonteEfetiva('google', { googleKey: '' }), M.fonteEfetiva('osm', { googleKey: 'k' })].join(','), 'esri,google,esri,osm');
    ok('mapas: Maps Static API com satélite e ruas (hybrid), escala 2 e tamanho até 640', /size=640x640&scale=2&maptype=hybrid&format=jpg/.test(M.urlGoogle(-19, -57.6, 17, 900, 700, 'K')) && /key=K$/.test(M.urlGoogle(-19, -57.6, 17, 900, 700, 'K')));
    const bl = M.blocos(-19.0087, -57.653, 17, 512, 512);
    ok('mapas: blocos cobrem a janela (3 × 3 para 512 px)', bl.length === 9 && bl.every(function (b) { return b.dx > -256 && b.dy > -256 && b.dx < 512 && b.dy < 512; }), bl.length);
    // chave da conta da Esri: endereços oficiais, blocos de 512 pixels nas ruas, créditos de cada serviço
    const cf = M.config({ mapas: { esriKey: ' AAPT-exemplo\n 123 ', fonte: 'esri' } }), cg = M.camadas('esri', 'K&1'), sg = M.camadas('esri', '');
    ok('mapas: a chave da Esri colada com espaços e quebras de linha é limpa; sem ela, vazia', cf.esriKey === 'AAPT-exemplo123' && cf.googleKey === '' && M.config({}).esriKey === '', cf);
    igual('mapas: com a chave, a foto e as ruas vêm dos endereços da conta', cg.map(function (c) { return c.url + ' ' + c.lado; }).join(' | '),
      'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=K%261 256 | ' +
      'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/imagery/labels/static/tile/{z}/{y}/{x}?token=K%261 512');
    ok('mapas: sem a chave, o endereço aberto, com ruas e lugares, sem token', sg.length === 3 && sg.every(function (c) { return /^https:\/\/server\.arcgisonline\.com\//.test(c.url) && !/token/.test(c.url) && c.lado === 256; }), sg.map(function (c) { return c.url; }).join(' '));
    igual('mapas: a chave entra depois de outros parâmetros', M.urlEsri('K', 'foto', '/tile/19/1/2?blankTile=false').split('MapServer')[1], '/tile/19/1/2?blankTile=false&token=K');
    const b2 = M.blocos(-19.0087, -57.653, 17, 1100, 1280, 512), b1 = M.blocos(-19.0087, -57.653, 17, 1100, 1280);
    ok('mapas: os blocos de 512 (nível de baixo) cobrem a mesma janela, no mesmo lugar dos de 256', b1.length > b2.length && b1.every(function (q) { return b2.some(function (b) { return q.x >> 1 === b.x && q.y >> 1 === b.y && Math.abs(q.dx - b.dx - (q.x & 1) * 256) <= 1 && Math.abs(q.dy - b.dy - (q.y & 1) * 256) <= 1; }); }), [b1.length, b2.length]);
    ok('mapas: o crédito da Esri traz "Powered by Esri" e os fornecedores de cada serviço', /^Powered by Esri · Imagem: Esri, Vantor, GeoEye, .*IGN e comunidade GIS · Ruas: Esri, TomTom, .*© OpenStreetMap e comunidade GIS$/.test(M.credito('esri', 'K')) &&
      /^Powered by Esri · Imagem: Esri, Vantor, Earthstar Geographics e comunidade GIS · Ruas: Esri, HERE, Garmin, © OpenStreetMap$/.test(M.credito('esri', '')) && M.credito('google', 'K') === 'Mapa: Google' && M.credito('osm') === '© OpenStreetMap contributors' && M.credito('imagem') === '');
    const pr = { cliente: { nome: 'José da Silva' }, uc: '123', utm: { fuso: '21K', x: '431274', y: '7898082' } };
    igual('energisa: nome dos arquivos', E.ARQUIVOS.map(function (a) { return E.nomeArquivo(pr, a.id); }).join(' | '),
      '1 - Planta de localizacao - Jose da Silva - UC 123.pdf | 2 - Projeto eletrico - Jose da Silva - UC 123.pdf | 3 - Diagramas unifilar e multifilar - Jose da Silva - UC 123.pdf');
    const ll = E.coordenadas(pr);
    ok('energisa: coordenadas pelo UTM (21K)', ll && Math.abs(ll.lat + 19.0087) < 1e-4 && Math.abs(ll.lon + 57.653) < 1e-4, ll);
    ok('energisa: GPS da prancha tem prioridade', E.coordenadas(Object.assign({}, pr, { geo: { lat: -19.1, lon: -57.7 } })).lat === -19.1);
    ok('energisa: sem coordenadas, nada', E.coordenadas({ utm: { fuso: '21K', x: '', y: '' } }) === null);
  })();

  // ---------------------------------------------------------------- croqui pelas ruas do mapa
  (function () {
    const K = App.Croqui, P = App.Pranchas, lat0 = -19.0087, lon0 = -57.653;
    // quadras em grade (metros, com o ponto da UC na origem): A ao sul (eixo a 20 m), B a leste (40 m), C atrás de A, D a oeste, E ao norte (22 m)
    const dados = function (vias, dx, dy) {
      const kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
      return { elements: vias.map(function (v) { return { type: 'way', tags: v.tags, geometry: v.p.map(function (q) { return { lat: lat0 + (q[1] - (dy || 0)) / ky, lon: lon0 + (q[0] - (dx || 0)) / kx }; }) }; }) };
    };
    const grade = [
      { tags: { name: 'Rua A', highway: 'residential' }, p: [[-300, -20], [300, -20]] },
      { tags: { name: 'Rua B', highway: 'residential' }, p: [[40, -300], [40, 300]] },
      { tags: { name: 'Rua C', highway: 'residential' }, p: [[-300, -180], [300, -180]] },
      { tags: { name: 'Rua D', highway: 'secondary' }, p: [[-150, -300], [-150, 300]] },
      { tags: { name: 'Calçadão', highway: 'footway' }, p: [[-10, 5], [10, 5]] },
      { tags: { highway: 'residential' }, p: [[-10, 8], [10, 8]] }
    ];
    const g = K.geometria(dados(grade), lat0, lon0);
    igual('croqui: vias com nome, sem as de pedestre', g.vias.map(function (v) { return v.n; }).join(','), 'Rua A,Rua B,Rua C,Rua D');
    ok('croqui: geometria em metros (x leste, y norte)', Math.abs(g.vias[0].p[0][0] + 300) < 0.2 && Math.abs(g.vias[0].p[0][1] + 20) < 0.2 && Math.abs(g.vias[1].p[0][0] - 40) < 0.2, g.vias[0].p);
    ok('croqui: a gravada vale até 3 m do ponto', K.confere(g, lat0, lon0) && K.confere(g, lat0 + 2 / 110540, lon0) && !K.confere(g, lat0 + 10 / 110540, lon0) && !K.confere(null, lat0, lon0));
    const L = K.lote(g);
    const xs = L.pts.map(function (q) { return q[0]; }), ys = L.pts.map(function (q) { return q[1]; });
    ok('croqui: lote na frente da rua mais próxima (A), do lado do ponto, 12 × 30 m a partir da divisa',
      L.via === 'Rua A' && Math.abs(Math.min.apply(null, xs) + 6) < 0.3 && Math.abs(Math.max.apply(null, xs) - 6) < 0.3 && Math.abs(Math.min.apply(null, ys) + 14) < 0.3 && Math.abs(Math.max.apply(null, ys) - 16) < 0.3, L.pts);
    ok('croqui: esquina mais próxima (cota e selo): Rua B a 28 m da divisa do lote; a outra, Rua D',
      L.esquina && L.esquina.nome === 'Rua B' && Math.abs(L.esquina.d - 28) < 0.5 && L.esquinas.length === 2 && L.esquinas.some(function (e) { return e.nome === 'Rua D' && Math.abs(e.d - 136) < 0.5; }), L.esquinas);
    const Lc = K.lote(K.geometria(dados(grade, 28, -10), lat0, lon0));
    ok('croqui: perto da esquina, o lote não entra na transversal', Lc.via === 'Rua A' && Math.max.apply(null, Lc.pts.map(function (q) { return q[0]; })) <= 5.3, Lc.pts);
    const gE = K.geometria(dados(grade.concat([{ tags: { name: 'Rua E', highway: 'residential' }, p: [[-300, 22], [300, 22]] }])), lat0, lon0);
    perto('croqui: o fundo do lote (e dos vizinhos) para antes da rua de trás', K.lote(gE).prof + K.lote(gE).profQ, 58, 0.6);
    perto('croqui: testada e profundidade da prancha', K.lote(g, { testada: '10', profundidade: '25' }).prof + K.lote(g, { testada: '10', profundidade: '25' }).testada, 35, 0.01);
    igual('croqui: nome da rua como digitado na prancha', K.nomes(g, { uc: 'R. A (Centro)' })['rua a'], 'R. A (Centro)');
    const k = K.escala(500, 400, g, L);
    ok('croqui: escala mostra as ruas vizinhas (entre 160 e 520 m na largura)', k >= 500 / 520 && k <= 500 / 160 && 400 / k >= 2 * 150, k);
    igual('croqui: selo do titular', K.selo('Fulano', '123', { fuso: '21K', x: '431274', y: '7898082' }).join('|'), 'Titular da U.C|Fulano|UC: 123|Coordenada em UTM|Fuso: 21K|X: 431274|Y: 7898082');
    ok('croqui: pelo mapa é o padrão; "modelo" mantém o desenho do modelo', K.peloMapa({}) && !K.peloMapa({ croqui: 'modelo' }));
    const l1 = P.lugarCroqui('A'), l2 = P.lugarCroqui('A', 1);
    ok('croqui: lugares na prancha (A 1 folha, A 2 folhas ao lado das tabelas, B; folha 2 sem croqui)',
      l1.fundo && l1.titulo && !l2.fundo && Math.abs(l2.caixa[2] - 501 * 1.35) < 0.01 && P.lugarCroqui('A', 2) === null && P.lugarCroqui('B').fundo && !P.lugarCroqui('B').titulo, [l1, l2]);
    const cmds = [{ t: 'regiao', bb: P.CROQUI.r }, { t: 'linha' }];
    cmds.moverRegiao = { r: P.CROQUI.r }; cmds.pularRegioes = [];
    P.semCroquiDoModelo(cmds, l2);
    ok('croqui: sem a cópia do croqui do modelo e sem os campos dele', cmds.length === 1 && cmds[0].t === 'linha' && !cmds.moverRegiao && cmds.pularRegioes[0] === P.CROQUI.r);
  })();

  // ---------------------------------------------------------------- BrasilAPI: CNPJ, CEP e taxas do Banco Central
  (function () {
    const B = App.BrasilAPI;
    ok('brasilapi: CNPJ com dígitos verificadores', B.cnpjValido('33.000.167/0001-01') && !B.cnpjValido('33.000.167/0001-02') && !B.cnpjValido('11111111111111') && !B.cnpjValido('123'));
    // resposta fictícia no formato da BrasilAPI (Receita Federal)
    const e = B.normalizarCnpj({ cnpj: '33000167000101', razao_social: 'SOLAR EXEMPLO ENERGIA LTDA', nome_fantasia: 'SOLAR EXEMPLO', descricao_situacao_cadastral: 'ATIVA',
      data_situacao_cadastral: '2015-03-10', data_inicio_atividade: '2015-03-10', cnae_fiscal: 4321500, cnae_fiscal_descricao: 'Instalação e manutenção elétrica', porte: 'MICRO EMPRESA',
      opcao_pelo_simples: true, opcao_pelo_mei: false, descricao_tipo_de_logradouro: 'AVENIDA', logradouro: 'REPUBLICA DO CHILE', numero: '100', complemento: 'SALA 2',
      bairro: 'CENTRO', municipio: 'CORUMBA', uf: 'MS', cep: '79300000', codigo_municipio_ibge: 5003207, ddd_telefone_1: '6732311234', email: 'CONTATO@EXEMPLO.COM.BR', qsa: [{ nome_socio: 'FULANO DE TAL', qualificacao_socio: 'Sócio-Administrador' }] });
    igual('brasilapi: CNPJ no formato do CRM (nomes, endereço, telefone, CEP, CNAE)',
      [e.cnpj, e.razao, e.fantasia, e.endereco, e.numero, e.complemento, e.bairro, e.cidade, e.uf, e.cep, e.ibge, e.telefone, e.email, e.cnae, e.ativa, e.simples, e.socios.length].join(' | '),
      '33.000.167/0001-01 | SOLAR EXEMPLO ENERGIA LTDA | SOLAR EXEMPLO | Avenida Republica do Chile | 100 | Sala 2 | Centro | Corumba | MS | 79300-000 | 5003207 | (67) 3231-1234 | contato@exemplo.com.br | 4321-5/00 — Instalação e manutenção elétrica | true | true | 1');
    ok('brasilapi: resumo da situação na Receita', /^Situação na Receita: ATIVA desde 10\/03\/2015 · aberta em 10\/03\/2015 · MICRO EMPRESA · Simples Nacional · CNAE 4321-5\/00/.test(B.resumoCnpj(e)), B.resumoCnpj(e));
    igual('brasilapi: CNAE com o zero da frente', B.normalizarCnpj({ cnae_fiscal: 600001, cnae_fiscal_descricao: 'Extração de petróleo e gás natural' }).cnae, '0600-0/01 — Extração de petróleo e gás natural');
    const cli = { nome: 'Solar Exemplo', telefone: '', cidade: 'Corumbá' };
    const ap = B.aplicar(cli, e, { nome: { rot: 'razão social', v: 'razao' }, telefone: { rot: 'telefone', v: 'telefone' }, cidade: { rot: 'cidade', v: 'cidade' } }, false);
    ok('brasilapi: preenche os vazios e aponta os diferentes (sem trocar)', cli.telefone === '(67) 3231-1234' && cli.nome === 'Solar Exemplo' && ap.preenchidos.join() === 'telefone' && ap.diferentes.map(function (d) { return d.k; }).join() === 'nome,cidade', ap);
    const ac = { endereco: 'Avenida Republica do Chile', bairro: 'Centro', cidade: 'Corumba' };
    const feitos = B.acentuar(ac, { endereco: 'Avenida República do Chile', bairro: 'Centro', cidade: 'Corumbá' }, { endereco: 'endereco', bairro: 'bairro', cidade: 'cidade' });
    ok('brasilapi: grafia com acentos pelo CEP (só quando é o mesmo nome)', ac.endereco === 'Avenida República do Chile' && ac.cidade === 'Corumbá' && feitos.join() === 'endereco,cidade' &&
      B.acentuar({ cidade: 'Ladário' }, { cidade: 'Corumbá' }, { cidade: 'cidade' }).length === 0, ac);
    igual('brasilapi: nomes da Receita em caixa normal', B.titulo('RUA SETE DE SETEMBRO E DOS ANJOS III'), 'Rua Sete de Setembro e dos Anjos III');
    igual('brasilapi: telefones', [B.fmtTelefone('67999887766'), B.fmtTelefone('6732311234'), B.fmtTelefone('')].join(' | '), '(67) 99988-7766 | (67) 3231-1234 | ');
    const c1 = B.comparativo({ selic: 13.75, cdi: 13.65, ipca: 4.63 }), c2 = B.comparativo({ selic: 7, cdi: 6.9, ipca: 3 });
    ok('brasilapi: poupança (0,5% a.m. com a Selic acima de 8,5%; senão 70% da Selic) e CDI líquido do IR de 15%',
      Math.abs(c1.poupanca - 6.1678) < 0.001 && Math.abs(c1.cdiLiquido - 11.6025) < 1e-6 && Math.abs(c2.poupanca - 4.9) < 1e-9, [c1, c2]);
    ok('brasilapi: TMA acompanha a Selic e o comparativo vem ligado por padrão', App.DEFAULTS.premissas.tmaAuto === true && App.DEFAULTS.premissas.comparativoInvest === true);
  })();

  // ---------------------------------------------------------------- anúncios (marketing)
  (function () {
    const A = App.Anuncios;
    const obra = A.estado({ modelo: 'obra', cidade: 'Corumbá', kwpObra: '4,96', economia: 531 }, { telefone: '(67) 3231-0000' });
    const To = A.textos(obra);
    ok('anúncios: obra entregue com a cidade, a economia e a potência (nota com asterisco)',
      To.titulo === 'Mais uma obra entregue em Corumbá!' && To.destaque === 'R$ 531 a menos por mês na conta de luz*' && /^\*Sistema de 4,96 kWp deste cliente/.test(To.nota) && To.whatsapp === '(67) 3231-0000', To);
    ok('anúncios: projeto realizado vira os dados da obra', JSON.stringify(A.dadosDoProjeto({ id: 'p1', cidade: 'Ladário', potenciaKwp: 6.2, economiaMes: 700.4 })) === JSON.stringify({ projetoId: 'p1', cidade: 'Ladário', kwpObra: '6,2', economia: '700' }));
    const kit = A.estado({ modelo: 'destaque', kits: [{ nome: 'Kit 4,96 kWp', kwp: '4,96', modulos: '8 módulos de 620 W', inversor: 'Inversor de 5 kW', preco: 12680 }] });
    const Tk = A.textos(kit), tx = A.texto(kit);
    ok('anúncios: kit em destaque (título, preço à vista, financiado e os itens do kit)', Tk.titulo === 'Kit solar 4,96 kWp instalado' && Tk.destaque === 'R$ 12.680 à vista' && Tk.destaque2 === 'ou financiado — simule a parcela' &&
      Tk.itens.join('|') === '8 módulos de 620 W|Inversor de 5 kW|Projeto, homologação e instalação' && /✅ 8 módulos de 620 W/.test(tx) && /Valores de referência/.test(tx), [Tk, tx]);
    const tab = A.estado({ modelo: 'tabela', validade: '2026-12-20', kits: [{ nome: 'Kit 3,1 kWp', conta: 400, preco: 9130 }, { nome: 'Kit 4,96 kWp', conta: 600, preco: 12680, destaque: true }, { nome: 'Kit 8,06 kWp', conta: 1000, preco: 20300 }, { nome: 'Kit 10 kWp', preco: 1 }] });
    const tt = A.texto(tab);
    ok('anúncios: tabela com até 3 kits, o destaque e a validade', A.kitsDoAnuncio(tab).length === 3 && /⭐ Conta de até R\$ 600 → Kit 4,96 kWp — R\$ 12\.680 à vista/.test(tt) && /Condição válida até 20\/12\/2026/.test(tt) && !/10 kWp/.test(tt), tt);
    const hib = A.estado({ modelo: 'hibrido', kits: [{ kwp: '6', preco: 32900 }] });
    ok('anúncios: híbrido com "a partir de" e a nota da autonomia', A.textos(hib).destaque === 'A partir de R$ 32.900 à vista' && /Autonomia conforme as cargas/.test(A.textos(hib).nota));
    ok('anúncios: financiamento com a conta do exemplo e comércio com a cidade', A.textos(A.estado({ modelo: 'financiamento', conta: 800 })).conta === '800' &&
      A.textos(A.estado({ modelo: 'comercio', cidade: 'Corumbá' })).destaque === 'O sol de Corumbá pode pagar boa parte dessa energia.' && A.kitsDoAnuncio(A.estado({ modelo: 'comercio' })).length === 0);
    ok('anúncios: textos próprios valem no lugar dos do modelo', A.textos(A.estado({ modelo: 'fazenda', titulo: 'Sem diesel: *energia do sol*' })).titulo === 'Sem diesel: *energia do sol*');
    igual('anúncios: nome do arquivo', [A.nomeArquivo(kit), A.nomeArquivo(Object.assign({}, tab, { formato: 'stories' })), A.nomeArquivo(obra)].join(' | '),
      'Anuncio - Kit 4,96 kWp - feed.png | Anuncio - Tabela de kits - stories.png | Anuncio - Obra entregue - feed.png');
    const ger = A.estado({ modelo: 'geracao', cidade: 'Corumbá', uf: 'MS', whatsapp: '(67) 3231-0000', whatsapp2: '(67) 3231-0001',
      kits: [{ nome: 'Kit 2,48 kWp', kwp: '2,48', geracao: 300 }, { nome: 'Kit 5,58 kWp', kwp: '5,58', geracao: 700 }, { nome: 'Kit 9,3 kWp', kwp: '9,3', geracao: 1160 }] });
    const G0 = A.textos(ger, 0), G2 = A.textos(ger, 2), tg = A.texto(ger);
    ok('anúncios: kit solar em kWh/mês (título, número, serviços, região e os dois WhatsApp)', G0.titulo === 'KIT SOLAR' && G0.subtitulo === 'Geração média estimada' && G0.numero === '300' &&
      G2.numero === '1.160' && G0.itens.join('|') === 'Projeto|Instalação|Homologação' && G0.local === 'Corumbá-MS e região' && G0.whatsapp2 === '(67) 3231-0001' && G0.validade === '', [G0, G2]);
    ok('anúncios: carrossel com uma arte por kit e o texto com todas as gerações', A.slides(ger) === 3 && /^☀️ KIT SOLAR: escolha a geração/.test(tg) && /🔹 700 kWh\/mês — Kit 5,58 kWp/.test(tg) &&
      /🔹 1\.160 kWh\/mês/.test(tg) && /WhatsApp \(67\) 3231-0000 ou \(67\) 3231-0001\./.test(tg) && /📍 Corumbá-MS e região/.test(tg), tg);
    ok('anúncios: frase com os dados de cada kit ({kwp}) e região em branco sem a cidade', A.textos(Object.assign({}, ger, { destaque: 'Kit de {kwp} kWp' }), 1).destaque === 'Kit de 5,58 kWp' &&
      A.textos(A.estado({ modelo: 'geracao' }, {})).local === '' && A.textos(Object.assign({}, ger, { local: 'Pantanal' })).local === 'Pantanal');
    igual('anúncios: nomes das artes do carrossel e do .zip', [A.nomeArquivo(ger, 1, 3), A.nomeArquivo(ger, 2, 1), A.nomeCarrossel(ger)].join(' | '),
      'Anuncio - 02 - Kit solar 700 kWh - feed.png | Anuncio - Kit solar 1.160 kWh - feed.png | Anuncio - Carrossel Kit solar - feed.zip');
    const doze = A.estado({ modelo: 'destaque', kits: Array.from({ length: 12 }, function (_, i) { return { nome: 'Kit ' + (i + 1), preco: 1000 * (i + 1) }; }) });
    ok('anúncios: kit em destaque em carrossel (até 10 artes), tabela segue com 3 e obra com 1', A.slides(doze) === 10 && A.textos(doze, 4).destaque === 'R$ 5.000 à vista' &&
      A.slides(tab) === 1 && A.slides(obra) === 1 && /arraste para o lado/.test(A.texto(doze)) && /🔹 Kit 2 — R\$ 2\.000 à vista/.test(A.texto(doze)));
    const gp = A.estado(Object.assign({}, ger, { validade: '2026-12-20', kits: ger.kits.map(function (x, i) { return Object.assign({}, x, { preco: [8900, 13500, 0][i] }); }) }));
    const P1 = A.textos(gp, 1), tgp = A.texto(gp);
    ok('anúncios: kit solar em kWh/mês com o preço escolhido no kit, a nota do preço e a validade', P1.preco === '13.500' && P1.precoRotulo === 'à vista' && /^Preço de referência/.test(P1.nota) &&
      A.textos(gp, 2).preco === '' && P1.validade === 'Condição válida até 20/12/2026' && /🔹 700 kWh\/mês — Kit 5,58 kWp — R\$ 13\.500 à vista/.test(tgp) && /⏳ Condição válida até 20\/12\/2026/.test(tgp), [P1, tgp]);
    ok('anúncios: preço escondido ("mostrar o preço" desmarcado) e texto próprio depois do preço', A.textos(Object.assign({}, gp, { mostrarPreco: false }), 1).preco === '' &&
      !/R\$/.test(A.texto(Object.assign({}, gp, { mostrarPreco: false }))) && A.textos(Object.assign({}, gp, { precoRotulo: 'à vista ou 10x' }), 1).precoRotulo === 'à vista ou 10x');
    const gm = Object.assign({}, gp, { marcasSlide: true });
    ok('anúncios: arte das marcas no fim do carrossel (3 kits + marcas) e no começo', A.slides(gm) === 4 && A.slide(gm, 3).marcas && A.slide(gm, 2).kit === 2 &&
      A.slide(Object.assign({}, gm, { marcasPos: 'inicio' }), 0).marcas && A.slide(Object.assign({}, gm, { marcasPos: 'inicio' }), 1).kit === 0 && A.indiceDoKit(Object.assign({}, gm, { marcasPos: 'inicio' }), 2) === 3 &&
      A.nomeArquivo(gm, 3, 4) === 'Anuncio - 04 - Marcas - feed.png' && A.nomeArquivo(gm, 1, 4) === 'Anuncio - 02 - Kit solar 700 kWh - feed.png');
    const M = A.textosMarcas(gm);
    ok('anúncios: marcas do padrão (inversores e módulos) e a linha das marcas no texto do carrossel', M.grupos[0].itens.map(function (x) { return x.nome; }).join() === 'Huawei,Sungrow,Solplanet,Solis,SOFAR,GoodWe' &&
      M.grupos[1].itens.map(function (x) { return x.nome; }).join() === 'Hanersun,Osda,DMEGC,JA Solar,Ronma,Trina Solar' &&
      M.grupos.every(function (gr) { return gr.itens.every(function (x) { return /^assets\/marcas\/[a-z-]+\.png$/.test(x.logo) && A.chaveLogo(x) === 'arq:' + x.logo; }); }) && M.titulo === 'Marcas que *trabalhamos*' && M.whatsapp2 === '(67) 3231-0001' &&
      /🏷️ Marcas que trabalhamos — inversores: Huawei, Sungrow, Solplanet, Solis, SOFAR e GoodWe; módulos fotovoltaicos: Hanersun, Osda, DMEGC, JA Solar, Ronma e Trina Solar\./.test(A.texto(gm)), [M, A.texto(gm)]);
    const so = A.estado({ modelo: 'marcas', whatsapp: '(67) 3231-0000', marcas: { inversores: [{ nome: 'Marca A', fotoId: 'foto-1' }, { nome: '' }], modulos: [] } });
    const tso = A.texto(so);
    ok('anúncios: modelo "Marcas que trabalhamos" sozinho (uma arte, marcas vazias fora, grupo vazio fora do texto)', A.slides(so) === 1 && A.slide(so, 0).marcas && A.nomeArquivo(so) === 'Anuncio - Marcas - feed.png' &&
      A.textosMarcas(so).grupos[0].itens.length === 1 && A.textosMarcas(so).grupos[0].itens[0].fotoId === 'foto-1' && /⚡ Inversores: Marca A\./.test(tso) && !/Módulos/.test(tso) &&
      /Solicite seu orçamento pelo WhatsApp \(67\) 3231-0000/.test(tso) && /logotipos pertencem aos respectivos fabricantes/.test(tso), tso);
    const antiga = A.estado({ marcas: { inversores: ['Sungrow', 'Huawei', 'Sofar', 'GoodWe', 'Solis', 'Solplanet'].map(function (n) { return { nome: n, fotoId: '' }; }),
      modulos: ['JinkoSolar', 'DMEGC', 'Ronma', 'OSDA', 'Trina Solar', 'JA Solar'].map(function (n) { return { nome: n, fotoId: '' }; }) } }).marcas;
    const mexida = A.estado({ marcas: { inversores: [{ nome: 'Huawei', fotoId: 'foto-1' }, { nome: 'Fronius' }, { nome: 'Sungrow', logo: '' }], modulos: [{ nome: 'JinkoSolar' }, { nome: 'trina' }] } }).marcas;
    ok('anúncios: logotipos prontos — a lista antiga vira a nova; a lista mexida guarda o enviado e o tirado de propósito', antiga.modulos.map(function (x) { return x.nome; }).join() === 'Hanersun,Osda,DMEGC,JA Solar,Ronma,Trina Solar' &&
      antiga.inversores[0].logo === 'assets/marcas/huawei.png' && mexida.inversores[0].fotoId === 'foto-1' && mexida.inversores[0].logo === 'assets/marcas/huawei.png' && A.chaveLogo(mexida.inversores[0]) === 'foto-1' &&
      mexida.inversores[1].logo === '' && mexida.inversores[2].logo === '' && mexida.modulos[0].logo === '' && mexida.modulos[1].logo === 'assets/marcas/trina-solar.png', [antiga, mexida]);
    ok('anúncios: configuração antiga ganha as marcas do padrão', A.estado({ modelo: 'geracao' }).marcas.modulos.length === 6 && A.estado({ marcas: { inversores: [{ nome: 'X' }] } }).marcas.modulos.length === 0);
    igual('anúncios: código e nome do anúncio para o link do WhatsApp', [A.codigoSugerido(Object.assign({}, ger, { kits: [ger.kits[1]] })), A.nomeCampanha(Object.assign({}, ger, { kits: [ger.kits[1]] })), A.codigoSugerido(ger), A.nomeCampanha(ger),
      A.codigoSugerido(kit), A.nomeCampanha(kit), A.codigoSugerido(obra), A.nomeCampanha(A.estado({ modelo: 'marcas' }))].join(' | '),
      'KIT700 | Kit solar 700 kWh | KITSKWH | Kit solar | KIT496 | Kit solar 4,96 kWp | OBRA | Marcas que trabalhamos');
    const geq = A.estado({ modelo: 'geracao', kits: [{ nome: 'Kit 5,58 kWp', geracao: 700, modulos: '9 módulos de 620 W', inversor: 'Inversor de 5 kW' }] });
    const heq = A.estado({ modelo: 'hibrido', kits: [{ kwp: '4,96', preco: 32900, modulos: '8 módulos de 620 W', inversor: 'Inversor híbrido de 5 kW', bateria: 'Bateria de 5 kWh' }] });
    ok('anúncios: equipamentos do kit nas artes (selos no kWh/mês, composição no híbrido) e a opção de esconder', A.textos(geq).equip.join('|') === '9 módulos de 620 W|Inversor de 5 kW' &&
      A.textos(Object.assign({}, geq, { mostrarEquip: false })).equip.length === 0 && A.textos(heq).destaque2.replace(/\u00a0/g, ' ') === '8 módulos de 620 W · Inversor híbrido de 5 kW · Bateria de 5 kWh' &&
      A.textos(Object.assign({}, heq, { mostrarEquip: false })).destaque2 === '' && A.textos(kit).equip.length === 0 && /🔧 9 módulos de 620 W \+ Inversor de 5 kW\./.test(A.texto(geq)) &&
      /Kit 5,58 kWp \(9 módulos de 620 W \+ Inversor de 5 kW\)/.test(A.texto(Object.assign({}, geq, { kits: geq.kits.concat([{ nome: 'Kit 8 kWp', geracao: 1000 }]) }))), [A.textos(geq).equip, A.texto(geq)]);
    const lm = A.estado({ modelo: 'marcas' }).marcas, todas = lm.inversores.concat(lm.modulos);
    igual('anúncios: logotipo reconhecido pela marca no nome do arquivo', ['huawei.png', 'Logo_SUNGROW-transparente.png', 'ja-solar.png', 'trina.png', 'DMEGC Solar logo.jpg', 'solis.png', 'solplanet.png', 'hanersun-logo.png', 'x.png']
      .map(function (f) { const m = A.marcaDoArquivo(todas, f); return m ? m.nome : '—'; }).join('|'), 'Huawei|Sungrow|JA Solar|Trina Solar|DMEGC|Solis|Solplanet|Hanersun|—');
    igual('anúncios: nome da marca nova pelo arquivo', [A.nomeDoArquivo('hanersun-logo.png'), A.nomeDoArquivo('canadian_solar.PNG')].join('|'), 'Hanersun|Canadian Solar');
    const tRef = A.tarifaReferencia(ctx);
    const gcon = A.estado({ modelo: 'geracao', kits: [{ nome: 'Kit 6 kWp', geracao: 750, conta: A.contaPelaGeracao(750, tRef) }] });
    const Tc = A.textos(gcon);
    ok('anúncios: conta de luz pela geração × tarifa (arredondada a R$ 50) e na arte do kWh/mês', tRef > 0.5 && tRef < 2 && A.contaPelaGeracao(750, 0.98) === '750' && A.contaPelaGeracao(0, 0.98) === '' &&
      A.contaPelaGeracao(310, 1.06) === '350' && Tc.contaKit === String(Math.round(750 * tRef / 50) * 50).replace(/\B(?=(\d{3})+(?!\d))/g, '.') && Tc.destaque === '' &&
      A.textos(Object.assign({}, gcon, { destaque: 'Economia garantida' })).destaque === 'Economia garantida' && A.textos(Object.assign({}, gcon, { mostrarConta: false })).contaKit === '' &&
      A.textos(Object.assign({}, gcon, { mostrarConta: false })).destaque === 'O próximo passo para a sua energia.' && /💡 Para conta de luz de até R\$ [\d.]+\/mês\./.test(A.texto(gcon)), [tRef, Tc.contaKit, A.texto(gcon)]);
    ok('anúncios: ícones dos serviços pelo nome', ['Projeto', 'Instalação', 'Homologação', 'Garantia de 25 anos', 'Monitoramento'].map(A.iconeDoServico).join() === 'doc,engrenagem,escudo,escudo,ok');
    ok('anúncios: 9 modelos, formatos do Instagram e a configuração antiga (inclusos) aproveitada', A.MODELOS.length === 9 && A.FORMATOS.map(function (f) { return f.w + 'x' + f.h; }).join() === '1080x1350,1080x1920' &&
      A.estado({ modelo: 'destaque', inclusos: 'A\nB' }).itens === 'A\nB' && A.estado({ modelo: 'xyz' }).modelo === 'obra');
  })();

  // ---------------------------------------------------------------- leads (vendas)
  (function () {
    const L = App.Leads;
    igual('leads: WhatsApp normalizado e formatado', [L.fone('(67) 99999-0000'), L.fone('+55 67 3231-0000'), L.fone('p:+5567988881234'), L.fone('123'), L.formatarFone('67999990000'), L.formatarFone('556732310000')].join('|'),
      '5567999990000|556732310000|5567988881234||(67) 99999-0000|(67) 3231-0000');
    igual('leads: código do anúncio na mensagem do cliente', [L.codigoDe('Olá! Vi o anúncio "Kit" (código KIT700) e quero'), L.codigoDe('cód. kit-496'), L.codigoDe('[OBRA] oi'), L.codigoDe('#marcas'), L.codigoDe('oi, quanto custa?')].join('|'),
      'KIT700|KIT-496|OBRA|MARCAS|');
    const camps = [{ codigo: 'KIT700', canal: 'instagram', nome: 'Kit 700' }];
    const r1 = L.receber([], { nome: 'Cliente Teste', whatsapp: '(67) 98888-1234', conta: 'R$ 450,00', mensagem: 'Olá! Vi o anúncio (código KIT700)' }, { campanhas: camps, por: 'Ana', agora: '2026-11-20T10:00:00.000Z' });
    ok('leads: lead novo com a origem e o código pela mensagem', r1.novo && r1.lead.fone === '5567988881234' && r1.lead.whatsapp === '(67) 98888-1234' && r1.lead.campanha === 'KIT700' &&
      r1.lead.origem === 'instagram' && r1.lead.conta === '450' && r1.lead.etapa === 'novo' && r1.lead.historico.length === 1 && /anúncio KIT700/.test(r1.lead.historico[0].texto), r1.lead);
    const r2 = L.receber([r1.lead], { whatsapp: '67988881234', cidade: 'Corumbá', nome: 'Outro Nome', mensagem: 'oi de novo', robo: { resumo: 'Quer 700 kWh', precisaHumano: true } }, { canal: 'robo', agora: '2026-11-21T10:00:00.000Z' });
    ok('leads: o mesmo WhatsApp em aberto não duplica (completa o vazio, mantém o nome e anota)', !r2.novo && r2.lead.id === r1.lead.id && r2.lead.cidade === 'Corumbá' && r2.lead.nome === 'Cliente Teste' &&
      r2.lead.historico.length === 2 && r2.lead.historico[1].tipo === 'robo' && /robô do WhatsApp/.test(r2.lead.historico[1].texto) && r2.lead.robo.precisaHumano === true, r2.lead);
    ok('leads: lead fechado com o mesmo WhatsApp vira lead novo; robô sem origem = WhatsApp', L.receber([L.novo({ id: 'x', fone: '5567988881234', etapa: 'perdido' })], { whatsapp: '67988881234' }).novo === true &&
      L.receber([], { whatsapp: '67977775678' }, { canal: 'robo' }).lead.origem === 'whatsapp' && L.receber([], { whatsapp: '67977775678' }, { canal: 'robo' }).lead.nome === 'Contato (67) 97777-5678');
    const lp = L.novo({ id: 'a', nome: 'A', etapa: 'contato', proximoContato: '2026-12-01' });
    L.mudarEtapa(lp, 'perdido', { motivo: 'Preço', por: 'Ana' });
    ok('leads: perdido com o motivo, sem próximo contato e no histórico', lp.etapa === 'perdido' && lp.motivoPerda === 'Preço' && lp.proximoContato === '' && /Perdido \(Preço\)/.test(lp.historico[0].texto));
    const ac = L.acompanhar([
      L.novo({ id: 'r', etapa: 'contato', robo: { precisaHumano: true }, criadoEm: '2026-11-29' }),
      L.novo({ id: 'b', etapa: 'contato', proximoContato: '2026-11-27', criadoEm: '2026-11-01' }),
      L.novo({ id: 'c', etapa: 'visita', proximoContato: '2026-11-29', criadoEm: '2026-11-01' }),
      L.novo({ id: 'd', etapa: 'novo', criadoEm: '2026-11-25T08:00:00Z' }),
      L.novo({ id: 'e', etapa: 'novo', criadoEm: '2026-11-29T08:00:00Z' }),
      L.novo({ id: 'f', etapa: 'contato', criadoEm: '2026-11-01', atualizadoEm: '2026-11-10T00:00:00Z' }),
      L.novo({ id: 'g', etapa: 'ganho', proximoContato: '2026-11-01' })
    ], '2026-11-29');
    igual('leads: o que acompanhar hoje (ordem e motivos)', ac.map(function (x) { return x.lead.id + ':' + x.motivo; }).join(' | '),
      'r:🤖 Pediu um atendente | b:⚠ Retorno atrasado 2 dias | d:⚠ Novo, sem resposta há 4 dias | c:📞 Retornar hoje | e:✨ Novo: responda logo | f:💤 Parado há 19 dias');
    const ld = L.novo({ id: 'p1', nome: 'P', etapa: 'contato' });
    L.ligarProposta(ld, { id: 'prop1', numero: '2026-001', clienteId: 'cli1' }, 'Ana');
    const sinc = L.sincronizar([ld, L.novo({ id: 'p2', propostaId: 'prop2', etapa: 'proposta' }), L.novo({ id: 'p3', propostaId: 'prop3', etapa: 'contato' })],
      [{ id: 'prop1', status: 'aprovada', numero: '2026-001' }, { id: 'prop2', status: 'recusada' }, { id: 'prop3', status: 'rascunho' }]);
    ok('leads: proposta ligada leva à etapa Proposta; aprovada → ganho, recusada → perdido, rascunho não muda', ld.propostaId === 'prop1' && ld.clienteId === 'cli1' && ld.etapa === 'proposta' &&
      sinc.length === 2 && sinc[0].etapa === 'ganho' && sinc[1].etapa === 'perdido' && sinc[1].motivoPerda === 'Proposta recusada', sinc);
    const cli = L.paraCliente(L.novo({ nome: 'Fulano', whatsapp: '(67) 98888-1234', cidade: 'Corumbá', uf: 'MS', origem: 'instagram', campanha: 'KIT700' }));
    ok('leads: cliente pelo lead e cliente já cadastrado pelo WhatsApp', cli.nome === 'Fulano' && cli.telefone === '(67) 98888-1234' && /Instagram · anúncio KIT700/.test(cli.observacoes) &&
      L.clienteDoLead(L.novo({ fone: '5567988881234' }), [{ id: 'c9', telefone: '67 98888-1234' }]).id === 'c9');
    // planilha da Meta: UTF-16 com tabulação
    const csv = 'id\tcreated_time\tad_name\tcampaign_name\tplatform\tqual_o_valor_médio_da_sua_conta_de_luz?\ttem_telhado_próprio?\tfull_name\tphone_number\tcity\n' +
      'l:1\t2026-11-20T10:00:00-0400\tKit 700 nov\tSolar\tig\tR$ 450\tsim\tMaria Teste\tp:+5567988881234\tCorumbá\n' +
      'l:2\t2026-11-21T11:00:00-0400\tKit 700 nov\tSolar\tfb\tacima_de_r$_800\tnão\tJoão Teste\tp:+5567977775678\tLadário\n';
    const buf = new Uint8Array(2 + csv.length * 2);
    buf[0] = 0xFF; buf[1] = 0xFE;
    for (let i = 0; i < csv.length; i++) { const c = csv.charCodeAt(i); buf[2 + 2 * i] = c & 255; buf[3 + 2 * i] = c >> 8; }
    const linhas = L.lerCSV(L.lerArquivo(buf.buffer));
    ok('leads: planilha do Facebook/Instagram (UTF-16, tabulação, perguntas na observação)', linhas.length === 2 && linhas[0].nome === 'Maria Teste' && linhas[0].whatsapp === '+5567988881234' &&
      linhas[0].origem === 'instagram' && linhas[0].campanha === 'KIT700NOV' && linhas[0].conta === 'R$ 450' && linhas[0].obs === 'tem telhado próprio: sim' && linhas[1].origem === 'facebook' &&
      linhas[1].cidade === 'Ladário' && /^2026-11-20T14:00/.test(linhas[0].criadoEm) && L.receber([], linhas[1], { canal: 'planilha' }).lead.conta === '800', linhas);
    ok('leads: planilha simples com ponto e vírgula', L.lerCSV('Nome;Telefone;Cidade\n"Ana, a vizinha";(67) 99999-0000;Corumbá\n')[0].nome === 'Ana, a vizinha');
    const R = L.relatorio([
      L.novo({ id: '1', origem: 'instagram', campanha: 'KIT700', etapa: 'ganho', propostaId: 'v1', criadoEm: '2026-11-02T10:00:00Z', etapaEm: '2026-11-12' }),
      L.novo({ id: '2', origem: 'instagram', campanha: 'KIT700', etapa: 'perdido', motivoPerda: 'Preço', criadoEm: '2026-11-03T10:00:00Z' }),
      L.novo({ id: '3', origem: 'indicacao', etapa: 'contato', criadoEm: '2026-11-04T10:00:00Z' }),
      L.novo({ id: '4', origem: 'instagram', campanha: 'KIT700', etapa: 'novo', criadoEm: '2026-11-05T10:00:00Z' }),
      L.novo({ id: '5', origem: 'facebook', etapa: 'novo', criadoEm: '2026-09-01T10:00:00Z' })
    ], [{ codigo: 'KIT700', nome: 'Kit 700', canal: 'instagram', investido: 300, inicio: '2026-11-01' }], [{ id: 'v1', status: 'aprovada', resumo: { total: 20000 } }], { ini: '2026-11-01', fim: '2026-11-30' });
    const ig = R.porOrigem.find(function (x) { return x.id === 'instagram'; }), k7 = R.porCampanha.find(function (x) { return x.codigo === 'KIT700'; });
    ok('leads: relatório por origem e por anúncio (custo por lead, por venda, retorno, motivos e tempo até fechar)', R.total.leads === 4 && ig.leads === 3 && ig.ganhos === 1 && ig.vendido === 20000 &&
      ig.investido === 300 && ig.custoLead === 100 && ig.custoVenda === 300 && Math.abs(ig.retorno - 66.667) < 0.01 && k7.leads === 3 && k7.rotulo === 'KIT700 — Kit 700' &&
      R.motivos[0].motivo === 'Preço' && R.diasAteFechar === 10 && R.funil.find(function (f) { return f.id === 'novo'; }).n === 1, R);
    igual('leads: link do anúncio com o código', L.linkCampanha({ codigo: 'kit700', nome: 'Kit 700' }, '(67) 3231-0000'),
      'https://wa.me/556732310000?text=' + encodeURIComponent('Olá! Vi o anúncio "Kit 700" (código KIT700) e quero um orçamento de energia solar.'));
    const v = L.variaveis(L.novo({ nome: 'Maria Teste', conta: '450', visitaEm: '2026-12-02T14:30', estimativa: { kwp: 3.72, economia: 380, preco: 12500 } }));
    ok('leads: variáveis das mensagens prontas', v.cliente === 'Maria' && v.conta === '450' && v.kwp === '3,72' && v.economia === '380' && v.preco === '12.500' && v.visita === '02/12 às 14h30', v);
    const doc = L.documentoNuvem(L.novo({ id: 'lead-1', nome: 'X', atualizadoEm: '2026-11-29T10:00:00.000Z' }));
    ok('leads: documento da nuvem no formato do app (o robô grava assim)', doc.partes === 0 && doc.excluido === false && doc.atualizadoEm === '2026-11-29T10:00:00.000Z' && JSON.parse(doc.json).nome === 'X');
    const est = L.estimar(L.novo({ conta: '450', cidade: ctx.localidades[0].cidade, uf: ctx.localidades[0].uf }), ctx, []);
    ok('leads: estimativa pela conta (consumo, potência, módulos e geração; sem kit, sem preço)', est && est.consumo > 200 && est.consumo < 500 && est.kwp > 1 && est.modulos > 0 && est.geracao > 0 && est.preco === 0, est);
    ok('leads: coleções na sincronização e no backup', App.Store.COLECOES.indexOf('leads') >= 0 && App.Store.COLECOES.indexOf('campanhas') >= 0);
  })();

  // ---------------------------------------------------------------- quadros elétricos (quadro de cargas, unifilar e multifilar)
  (function () {
    const QC = App.QuadroCalc, QD = App.QuadroDesenho;
    const cg = QC.lerCargas('12x36 + 2 × 18; 600W');
    ok('quadros: cargas "qtd x W" (12x36 + 2 × 18; 600W)', cg.valido && cg.p === 468 + 600 && cg.itens.length === 3 && cg.itens[1].qtd === 2 && cg.itens[1].w === 18, cg);
    ok('quadros: cargas em formato inválido', QC.lerCargas('doze lâmpadas').valido === false && QC.lerCargas('').valido === true);
    ok('quadros: PE pela tabela 58 (S <= 16: S; até 35: 16; acima: S/2)', QC.secaoPE(10) === 10 && QC.secaoPE(25) === 16 && QC.secaoPE(35) === 16 && QC.secaoPE(50) === 25 && QC.secaoPE(95) === 50);
    ok('quadros: eletroduto pela taxa de ocupação (40%) a partir do mínimo', QC.eletroduto([{ s: 2.5 }, { s: 2.5 }, { s: 2.5 }], '3/4"') === '3/4"' &&
      QC.eletroduto([{ s: 2.5 }, { s: 2.5 }, { s: 2.5 }], '1/2"') === '1/2"' && QC.eletroduto([16, 16, 16, 16, 16].map(function (x) { return { s: x, iso: 'EPR' }; }), '3/4"') === '1.1/4"');
    function quadroRef() {
      const q = QC.novo();
      q.alimentador.comprimento = 18;
      q.circuitos = [
        ['Iluminação salão', 'ilum', 'F+N+T', 'R', '12x36', 0.95, 16.8, 4, false],
        ['Iluminação cozinha e apoio', 'ilum', 'F+N+T', 'S', '6x36 + 7x18', 0.95, 14.2, 3, true],
        ['Tomadas salão e caixa', 'tug', 'F+N+T', 'T', '4x100 + 2x300', 1, 21.6, 1, true],
        ['Tomadas bancadas cozinha', 'tug', 'F+N+T', 'R', '4x600', 1, 8.2, 1, true],
        ['Tomadas apoio e refrigeração', 'tug', 'F+N+T', 'S', '5x100 + 300 + 500', 1, 12.1, 1, true],
        ['Fritadeira elétrica', 'tue', 'F+F+T', 'RS', '5000', 1, 9.9, 2, false],
        ['Forno elétrico trifásico', 'tue', '3F+N+T', 'RST', '9000', 1, 10.9, 2, false],
        ['Câmara fria (unid. condens.)', 'motor', '3F+T', 'RST', '3700', 0.85, 13.7, 3, false],
        ['Ar-condicionado salão 1', 'tue', 'F+F+T', 'ST', '3600', 0.9, 14.8, 4, false],
        ['Ar-condicionado salão 2', 'tue', 'F+F+T', 'TR', '3600', 0.9, 14.8, 4, false],
        ['Exaustor da coifa (1,5 cv)', 'motor', '3F+T', 'RST', '1500', 0.85, 8.7, 3, false],
        ['Chuveiro vestiário', 'tue', 'F+F+T', 'ST', '5500', 1, 6.1, 1, true],
        ['Fachada e letreiro', 'ilum', 'F+N+T', 'T', '3x20 + 300', 0.95, 21.9, 4, false],
        ['Reserva', 'reserva', 'F+N+T', 'R', '', 1, 10, 1, false],
        ['Reserva', 'reserva', 'F+F+T', 'ST', '', 1, 10, 1, false]
      ].map(function (a) { return { desc: a[0], tipo: a[1], esquema: a[2], fases: a[3], cargas: a[4], fp: a[5], comprimento: a[6], agrupamento: a[7], dr: a[8] }; });
      return q;
    }
    const q = quadroRef();
    const d = QC.dimensionar(q);
    const L = d.linhas;
    const sd = function (i) { return L[i].sec + '/' + L[i].dj; };
    ok('quadros: seção e disjuntor por capacidade (FCA) e queda de tensão',
      sd(0) === '1,5/10' && sd(1) === '1,5/10' && sd(2) === '4/10' && sd(3) === '4/20' && sd(4) === '2,5/16' && sd(5) === '4/25' && sd(6) === '6/25' &&
      sd(7) === '4/16' && sd(10) === '2,5/10' && sd(11) === '4/25' && sd(12) === '1,5/10', L.map(function (l, i) { return (i + 1) + ':' + sd(i); }).join(' '));
    perto('quadros: Ip do forno trifásico (P / (√3 x 220))', L[6].ip, 9000 / (Math.sqrt(3) * 220), 0.001);
    perto("quadros: In' da fritadeira com FCA 0,80 (2 circuitos no eletroduto)", L[5].inl, 5000 / 220 / 0.8, 0.001);
    ok('quadros: Ip <= In <= Iz em todos os circuitos com carga', L.every(function (l) { return l.reserva || (l.dj >= l.ip && l.dj <= l.iz + 1e-9); }));
    ok('quadros: queda de tensão do circuito <= 2% e total <= 4%', L.every(function (l) { return l.dv <= 2 + 1e-9 && l.dvt <= 4 + 1e-9; }));
    ok('quadros: IDR comercial >= disjuntor (25 A) só nos circuitos com DR', L.filter(function (l) { return l.dr; }).length === 5 && L[11].idr === 25 && L[0].idr === 0);
    perto('quadros: potência instalada e demandada (FD 0,70)', d.inst + d.dem / 1000, 37734 + 26.4138, 0.01);
    perto('quadros: potência na fase S', d.tot.S, 13425.333, 0.01);
    ok('quadros: alimentador 3F#16 + N#16 + PE#16 EPR, disjuntor geral 3P 80 A',
      d.alim.s === 16 && d.alim.pe === 16 && d.dg.corrente === 80 && d.dg.polos === 3 && d.alim.texto === '3F#16 + N#16 + PE#16 mm²' && d.alim.fiacao === '3#16(16)16mm²', d.alim);
    ok('quadros: DPS de cada fase e do neutro, 43 módulos e quadro de 56', d.dps.qtd === 4 && d.modulos === 43 && d.caixa === 56, d.modulos + ' / ' + d.caixa);
    ok('quadros: lista de materiais (quadro, geral, disjuntores agrupados, IDR e DPS)', d.materiais[0].desc.indexOf('56 módulos') > 0 &&
      d.materiais.some(function (m) { return m.desc === 'Disjuntor termomagnético (minidisjuntor DIN) 2P 25 A curva C - Icn 3 kA' && m.qtd === '3'; }) &&
      d.materiais.some(function (m) { return /IDR\) 2P 25 A - 30 mA/.test(m.desc) && m.qtd === '5'; }) && d.materiais.some(function (m) { return /DPS classe II 275 V/.test(m.desc) && m.qtd === '4'; }), d.materiais);
    const qb = quadroRef();
    qb.circuitos.forEach(function (c) { c.fases = ''; });
    QC.balancear(qb);
    const db = QC.dimensionar(qb);
    ok('quadros: balancear fases (desequilíbrio abaixo de 5%, trifásicos em RST)', db.deseq < 5 && qb.circuitos[6].fases === 'RST' && qb.circuitos[5].fases.length === 2, db.deseq);
    const qm = QC.novo(); qm.ligacao = 'mono'; qm.circuitos[0].esquema = 'F+F+T';
    ok('quadros: esquema sem fases suficientes na ligação vira aviso', QC.dimensionar(qm).avisos.some(function (a) { return a.nivel === 'erro' && /não cabe/.test(a.txt); }));
    const qman = quadroRef(); qman.circuitos[0].disjuntor = '32';
    const lman = QC.dimensionar(qman).linhas[0];
    ok('quadros: disjuntor manual aumenta a seção até o cabo ficar protegido (Iz >= In)', lman.dj === 32 && lman.s === 10 && lman.iz >= 32, lman.sec + ' / ' + lman.iz);
    qman.circuitos[0].secao = '1.5';
    ok('quadros: disjuntor e seção manuais incompatíveis são apontados', QC.dimensionar(qman).avisos.some(function (a) { return /Circuito 1: disjuntor de 32 A acima/.test(a.txt); }));
    // desenho
    const des = QD.montar(q, { empresa: { razao: 'Empresa Teste', responsavel: 'Fulano', registroTipo: 'CFT-BR', registro: '123' }, cliente: { nome: 'Cliente Teste' } });
    const doMF = des.itens.filter(function (o) { return o.k === 'QD-MULTIFILAR'; });
    const nDots = doMF.filter(function (o) { return o.t === 'd'; }).length;
    const esperado = L.reduce(function (a, l) { return a + l.nf + (l.neutro && !l.reserva ? 1 : 0) + (l.reserva ? 0 : 1); }, 0) + d.dps.qtd + 1 + 1;
    ok('quadros: multifilar liga cada condutor ao seu barramento (fases, neutro, PE de cada circuito, DPS)', nDots === esperado, nDots + ' x ' + esperado);
    const textos = des.itens.filter(function (o) { return o.t === 'x'; }).map(function (o) { return o.s; });
    ok('quadros: unifilar começa no símbolo do quadro de origem (MED = padrão de entrada) com as marcas do alimentador, como no AltoQi',
      des.itens.some(function (o) { return o.k === 'QD-UNIFILAR' && o.t === 'x' && o.s === 'MED' && o.c === '0,140,0'; }) &&
      des.itens.some(function (o) { return o.k === 'QD-UNIFILAR' && o.t === 'x' && o.s === 'R+S+T'; }));
    const uni = des.itens.filter(function (o) { return o.k === 'QD-UNIFILAR' && o.t === 'p' && o.p.length === 2; });
    const vert = function (o) { return Math.abs(o.p[0][0] - o.p[1][0]) < 1e-6; }, horiz = function (o) { return Math.abs(o.p[0][1] - o.p[1][1]) < 1e-6; };
    const comp = function (o) { return Math.hypot(o.p[1][0] - o.p[0][0], o.p[1][1] - o.p[0][1]); };
    const tracosPolos = uni.filter(function (o) { return o.c === '220,0,0' && vert(o) && Math.abs(comp(o) - 1.6) < 0.01; }).length;   // o botão de teste do DR tem 1,5
    ok('quadros: unifilar indica os polos do disjuntor (um traço por polo no geral e nos circuitos)', tracosPolos === L.reduce(function (a, l) { return a + l.polos; }, 0) + d.dg.polos,
      tracosPolos + ' x ' + (L.reduce(function (a, l) { return a + l.polos; }, 0) + d.dg.polos));
    const nN = L.filter(function (l) { return l.neutro && !l.reserva; }).length + 1;   // + o alimentador
    const neutro = uni.filter(function (o) { return o.c === '0,150,220'; });
    ok('quadros: marca do neutro pela NBR 5444 (traço com a bandeira no alto, à esquerda)', neutro.filter(vert).length === nN && neutro.filter(horiz).length === nN &&
      neutro.filter(horiz).every(function (o) { return Math.min(o.p[0][0], o.p[1][0]) < Math.max(o.p[0][0], o.p[1][0]); }), neutro.length + ' / ' + nN);
    const terraMarc = uni.filter(function (o) { return o.c === '0,140,0' && vert(o); });
    ok('quadros: marca do terra pela NBR 5444 ("T" apoiado na linha do eletroduto)', terraMarc.length === L.filter(function (l) { return !l.reserva; }).length + 1 &&
      terraMarc.every(function (o) { return comp(o) < 2; }));
    ok('quadros: folha com quadro de cargas, unifilar, multifilar, materiais e carimbo', ['QUADRO DE CARGAS (QDG)', 'DIAGRAMA UNIFILAR - QDG', 'DIAGRAMA MULTIFILAR - QDG',
      'DADOS DO PROJETO', 'CLIENTE TESTE', 'FULANO', 'CFT-BR nº 123', '7 (FORNO ELÉTRICO TRIFÁSICO)'].every(function (t) { return textos.indexOf(t) >= 0; }));
    ok('quadros: tudo dentro da folha A1 (moldura 25..831 x 10..584)', (function () { const b = QD.caixa(des.itens); return b.x0 >= 24 && b.x1 <= 832 && b.y0 >= 0 && b.y1 <= 585; })(), QD.caixa(des.itens));
    const sv = QD.svg(des);
    ok('quadros: SVG da prévia', /^<svg [^>]*viewBox="0 0 841 594"/.test(sv) && sv.indexOf('DIAGRAMA MULTIFILAR - QDG') > 0 && sv.indexOf('<text') > 0);
    const bytes = QD.dxf(des);
    let txt = ''; for (let i = 0; i < bytes.length; i++) txt += String.fromCharCode(bytes[i]);
    const nText = (txt.match(/\r\n0\r\nTEXT\r\n/g) || []).length;
    ok('quadros: DXF R12 (cabeçalho, camadas, um TEXT por texto, acentos em ANSI 1252, EOF)', /^0\r\nSECTION\r\n2\r\nHEADER/.test(txt) && txt.indexOf('AC1009') > 0 &&
      txt.indexOf('QD-MULTIFILAR') > 0 && nText === textos.length && txt.indexOf('FORNO EL\xc9TRICO TRIF\xc1SICO') > 0 && /EOF\r\n$/.test(txt), nText + ' x ' + textos.length);
    // mais de um quadro na obra (QDG → QD-1 → QD-2)
    const mk = function (a) { return { desc: a[0], tipo: a[1], esquema: a[2], fases: a[3], cargas: a[4], fp: a[5], comprimento: a[6], agrupamento: a[7], dr: a[8] }; };
    const pj = QC.novoProjeto();
    const g0 = pj.quadros[0];
    g0.alimentador.comprimento = 18;
    g0.circuitos = [['Iluminação salão', 'ilum', 'F+N+T', 'R', '12x36', 0.95, 16.8, 4, false], ['Ar-condicionado', 'tue', 'F+F+T', 'ST', '3600', 0.9, 14.8, 4, false]].map(mk);
    const q1 = QC.novoQuadro('QD-1', 'Quadro da cozinha'); q1.origem = g0.id; q1.alimentador.comprimento = 12;
    q1.circuitos = [['Forno trifásico', 'tue', '3F+N+T', 'RST', '9000', 1, 10.9, 2, false], ['Tomadas bancadas', 'tug', 'F+N+T', 'R', '4x600', 1, 8.2, 1, true]].map(mk);
    const q2 = QC.novoQuadro('QD-2', 'Quadro do vestiário'); q2.origem = q1.id; q2.ligacao = 'bi'; q2.alimentador.comprimento = 10;
    q2.circuitos = [['Chuveiro', 'tue', 'F+F+T', 'RS', '5500', 1, 6, 1, true], ['Iluminação', 'ilum', 'F+N+T', 'R', '4x18', 0.95, 8, 1, false]].map(mk);
    pj.quadros.push(q1, q2);
    const rp = QC.dimensionarProjeto(pj);
    const dG = rp.porQuadro[g0.id], d1 = rp.porQuadro[q1.id], d2 = rp.porQuadro[q2.id];
    const l1 = dG.linhas.find(function (l) { return l.quadroId === q1.id; }), l2 = d1.linhas.find(function (l) { return l.quadroId === q2.id; });
    ok('quadros: projeto — o quadro alimentado entra como circuito no de origem (potência, cabo, disjuntor e queda do alimentador)', l1 && l2 && l1.tipo === 'quadro' &&
      l1.p === d1.inst && l1.s === d1.alim.s && l1.dj === d1.dg.corrente && l1.dv === d1.alim.dv && l1.esquema === '3F+N+T' && l1.fases === 'RST' &&
      l2.esquema === 'F+F+N+T' && l2.fases.length === 2 && l2.p === d2.inst, [l1 && l1.p, d1.inst, l2 && l2.esquema]);
    perto('quadros: projeto — a instalada do QDG soma a dos quadros alimentados', dG.inst, 432 + 3600 + 9000 + 2400 + 5500 + 72, 0.01);
    ok('quadros: projeto — cargas por fase do quadro alimentado chegam às fases do de origem', Math.abs(dG.tot.R + dG.tot.S + dG.tot.T - dG.inst) < 0.01 && Math.abs(l1.fw.R - d1.tot.R) < 0.01);
    perto('quadros: projeto — queda acumulada desde a entrada (QD-2 = alimentador do QDG + do QD-1)', d2.dvAcima, dG.alim.dv + d1.alim.dv, 1e-9);
    ok('quadros: projeto — queda total dos circuitos inclui os alimentadores acima', Math.abs(d2.linhas[0].dvt - (d2.linhas[0].dv + d2.alim.dv + d2.dvAcima)) < 1e-9 && d2.linhas.every(function (l) { return l.dvt <= 4 + 1e-9; }));
    ok('quadros: projeto — disjuntor geral acima do maior disjuntor dos circuitos (seletividade)', d2.dg.corrente > 25 && d2.dg.corrente === 32 && d2.alim.iz >= 32, d2.dg.corrente);
    ok('quadros: projeto — origem do alimentador indicada', d1.origem && d1.origem.nome === 'QDG' && d1.origem.n === 3 && d2.origem.nome === 'QD-1' && dG.origem === null, d1.origem);
    ok('quadros: projeto — ordem das folhas da origem para os alimentados', rp.ordem.join() === [g0.id, q1.id, q2.id].join());
    // mudar a origem move a linha; ciclo é desfeito
    q2.origem = g0.id; QC.sincronizar(pj);
    ok('quadros: projeto — mudar "Alimentado por" tira o circuito do quadro antigo e põe no novo', !q1.circuitos.some(function (c) { return c.tipo === 'quadro'; }) &&
      g0.circuitos.filter(function (c) { return c.tipo === 'quadro'; }).length === 2);
    g0.origem = q2.id; QC.sincronizar(pj);
    ok('quadros: projeto — um quadro não alimenta a própria origem (ciclo desfeito)', g0.origem === '' && q2.origem === g0.id);
    ok('quadros: projeto — descendentes (para a escolha da origem)', QC.descendentes(pj, g0.id).sort().join() === [q1.id, q2.id].sort().join() && QC.descendentes(pj, q1.id).length === 0);
    // registro antigo (um quadro só) vira projeto
    const velho = QC.novo(); velho.id = 'v1'; velho.nome = 'QDX'; velho.obra = 'Obra X';
    const nv = QC.normalizar(JSON.parse(JSON.stringify(velho)));
    ok('quadros: registro antigo vira projeto com um quadro (dados da obra e do quadro separados)', nv.quadros.length === 1 && nv.quadros[0].nome === 'QDX' &&
      nv.quadros[0].circuitos.length === velho.circuitos.length && nv.obra === 'Obra X' && nv.tensao === '127/220' && nv.circuitos === undefined && nv.nome === undefined && nv.id === 'v1');
    // folhas, PDF/DXF
    q2.origem = q1.id; g0.origem = ''; QC.sincronizar(pj);
    const folhas = QD.montarProjeto(pj, { empresa: {}, cliente: {} });
    const txts = function (f) { return f.itens.filter(function (o) { return o.t === 'x'; }).map(function (o) { return o.s; }); };
    ok('quadros: projeto — unifilar geral na folha 01 e uma folha por quadro, numeradas', folhas.length === 4 && txts(folhas[0]).indexOf('01/04') >= 0 &&
      txts(folhas[0]).indexOf('DIAGRAMA UNIFILAR GERAL') >= 0 && txts(folhas[1]).indexOf('DIAGRAMA UNIFILAR - QDG') >= 0 && txts(folhas[1]).indexOf('02/04') >= 0 &&
      txts(folhas[3]).indexOf('04/04') >= 0 && txts(folhas[2]).indexOf('DIAGRAMA MULTIFILAR - QD-1') >= 0, folhas.map(function (f) { return f.nome; }));
    ok('quadros: projeto — no unifilar do quadro (sem subordinados) o alimentado termina no símbolo (verde) e o alimentado começa na origem',
      txts(folhas[1]).some(function (t) { return /^3 - QD-1 - QUADRO DA COZINHA$/.test(t); }) &&
      txts(folhas[2]).indexOf('Alimentado pelo QDG (circuito 3)') >= 0 && folhas[1].itens.some(function (o) { return o.t === 'x' && /QD-1 - QUADRO DA COZINHA/.test(o.s) && o.c === '0,140,0'; }));
    // AltoQi (a04): no unifilar do quadro alimentado, depois do símbolo da origem vem o disjuntor do circuito no quadro de origem e o cabo
    const d1f = rp.porQuadro[q1.id];
    const polosQd1 = QD.unifilar(rp.quadros[q1.id], d1f).itens.filter(function (o) { return o.t === 'p' && o.c === '220,0,0' && o.p.length === 2 && Math.abs(o.p[0][0] - o.p[1][0]) < 1e-6 && Math.abs(Math.abs(o.p[0][1] - o.p[1][1]) - 1.6) < 0.01; }).length;
    ok('quadros: unifilar do quadro alimentado com o disjuntor de proteção do alimentador (no de origem) e o geral',
      polosQd1 === d1f.linhas.reduce(function (a, l) { return a + l.polos; }, 0) + 2 * d1f.dg.polos, polosQd1);
    const bx = QD.dxf(folhas);
    let tx = ''; for (let i = 0; i < bx.length; i++) tx += String.fromCharCode(bx[i]);
    ok('quadros: projeto — DXF com as folhas lado a lado', (tx.match(/\r\n0\r\nTEXT\r\n/g) || []).length === folhas.reduce(function (a, f) { return a + txts(f).length; }, 0) &&
      tx.indexOf('DIAGRAMA MULTIFILAR - QD-2') > 0 && tx.indexOf('DIAGRAMA UNIFILAR GERAL') > 0 && new RegExp('\\$EXTMAX\\r\\n10\\r\\n' + (841 * 4 + 180)).test(tx));
    // unifilar geral (AltoQi "com quadros subordinados"): cada quadro alimentado desenhado como o de origem, com todos os circuitos, à direita
    const rg = QC.dimensionarProjeto(pj), ug = QD.unifilarGeral(rg);
    const ugTx = ug.itens.filter(function (o) { return o.t === 'x'; });
    const barras = ug.itens.filter(function (o) { return o.t === 'p' && o.w === 0.6; });
    const xBarra = barras.map(function (o) { return o.p[0][0]; });
    ok('quadros: unifilar geral — um barramento por quadro, cada nível 140 mm à direita do de origem', barras.length === 3 && xBarra.join() === '115,255,395', xBarra);
    ok('quadros: unifilar geral — todos os circuitos de todos os quadros, com o nome de cada quadro em verde',
      rg.ordem.every(function (id) {
        const qq = rg.quadros[id];
        return ugTx.some(function (o) { return o.c === '0,140,0' && o.s.indexOf(qq.nome + ' (') === 0; }) &&
          rg.porQuadro[id].linhas.filter(function (l) { return l.tipo !== 'quadro'; }).every(function (l) { return ugTx.some(function (o) { return o.s === l.n + ' (' + l.desc.toUpperCase() + ')'; }); });
      }) && !ugTx.some(function (o) { return /^\d+ - QD-/.test(o.s); }));
    // a linha do circuito do quadro alimentado chega à entrada (disjuntor geral) do bloco dele
    const mg = QD.medirBloco(g0.id, rg, 11), iQ1 = rg.porQuadro[g0.id].linhas.findIndex(function (l) { return l.quadroId === q1.id; });
    const yLinha = -18 - mg.ys[iQ1], disco = ug.itens.filter(function (o) { return o.t === 'd' && Math.abs(o.x - 255) < 1e-6 && Math.abs(o.y - yLinha) < 1e-6; });
    ok('quadros: unifilar geral — a linha do circuito do QD-1 no QDG entra no disjuntor geral e no barramento do QD-1', disco.length >= 1, yLinha);
    const caixasTx = ugTx.map(function (o) { return QD.caixa([o]); });
    let sobre = 0;
    caixasTx.forEach(function (a, i) { caixasTx.slice(i + 1).forEach(function (b) { if (a.x0 < b.x1 - 0.2 && b.x0 < a.x1 - 0.2 && a.y0 < b.y1 - 0.2 && b.y0 < a.y1 - 0.2) sobre++; }); });
    ok('quadros: unifilar geral — textos sem sobreposição', sobre === 0, sobre);
    ok('quadros: unifilar geral só com quadros subordinados (um quadro só: sem a folha)', QD.temGeral(rg) && !QD.temGeral(QC.dimensionarProjeto(QC.normalizar(JSON.parse(JSON.stringify(velho))))) &&
      QD.numeroFolha(rg) === '01/04' && QD.numeroFolha(rg, q2.id) === '04/04');
    // DR (AltoQi, Proteção IDR do quadro): por circuito, por grupo (automático e manual) e o DR geral a montante
    const mkDr = function (a) { return { desc: a[0], tipo: a[1], esquema: a[2], fases: a[3], cargas: a[4], fp: 1, comprimento: a[5] || 10, agrupamento: 1, dr: a[6] !== false, grupoDr: a[7] || '' }; };
    const qDr = QC.novo();
    qDr.circuitos = [['Casa de máquinas', 'tue', 'F+F+T', 'RS', '2574'], ['Hidromassagem', 'tue', 'F+F+T', 'RS', '1496'], ['Chuveiro lazer', 'tue', 'F+F+T', 'RT', '6800'],
      ['Chuveiro 1', 'tue', 'F+F+T', 'ST', '6800'], ['Chuveiro 2', 'tue', 'F+F+T', 'RT', '6800'], ['Chuveiro 3', 'tue', 'F+F+T', 'ST', '6800']].map(function (a) { return mkDr(a.concat([10, true, 'G1'])); });
    qDr.drModo = 'manual';
    const dDr = QC.dimensionar(qDr), gDr = dDr.gruposDr[0];
    ok('quadros: DR do grupo como no AltoQi (exemplo do suporte: maior soma das correntes por fase, 123,6 A na fase T → IDR tetrapolar 125 A)',
      dDr.gruposDr.length === 1 && gDr.membros.join() === '1,2,3,4,5,6' && Math.abs(gDr.maxFase - 4 * 6800 / 220) < 0.01 && Math.abs(gDr.iFase.R - (2574 + 1496 + 2 * 6800) / 220) < 0.01 &&
      gDr.In === 125 && gDr.polos === 4 && gDr.fases === 'RST' && !gDr.neutro && dDr.linhas.every(function (l) { return l.drGrupo === 'G1' && l.idr === 125 && !l.drIndiv; }), gDr);
    qDr.circuitos.push(mkDr(['Tomadas', 'tug', 'F+N+T', 'R', '600', 10, true, 'G2']));
    const dDr2 = QC.dimensionar(qDr);
    ok('quadros: DR do grupo ≥ o maior disjuntor do grupo; grupo com fase e neutro de um circuito só = IDR bipolar',
      dDr2.gruposDr[1].nome === 'G2' && dDr2.gruposDr[1].In === 25 && dDr2.gruposDr[1].polos === 2 && dDr2.gruposDr[1].req === dDr2.linhas[6].dj, dDr2.gruposDr[1]);
    qDr.circuitos.forEach(function (c) { c.grupoDr = ''; });
    qDr.circuitos.push(mkDr(['Tomadas 2', 'tug', 'F+N+T', 'R', '400']), mkDr(['Tomadas 3', 'tug', 'F+N+T', 'S', '400']));
    qDr.drModo = 'auto';
    const dAu = QC.dimensionar(qDr);
    const nomesAu = dAu.gruposDr.map(function (gr) { return gr.nome + ':' + gr.membros.join(','); }).join(' ');
    ok('quadros: DR por grupo automático — circuitos com DR nas mesmas fases dividem um IDR (até 125 A); circuito sozinho fica com o próprio',
      nomesAu === 'G1:1,2 G2:3,5 G3:4,6 G4:7,8' && dAu.linhas[8].drIndiv && dAu.linhas[8].idr === 25 && dAu.gruposDr.every(function (gr) { return gr.In <= 125; }), nomesAu);
    ok('quadros: unifilar com os grupos de DR reunidos no fim (AltoQi)', dAu.ordemDesenho.map(function (i) { return i + 1; }).join() === '9,1,2,3,5,4,6,7,8', dAu.ordemDesenho);
    const modCirc = (function () { qDr.drModo = 'circuito'; return QC.dimensionar(qDr); })();
    ok('quadros: DR por circuito — um IDR por circuito (corrente comercial ≥ a do disjuntor)', modCirc.gruposDr.length === 0 && modCirc.linhas.every(function (l) { return l.drIndiv && l.idr >= l.dj; }) &&
      modCirc.materiais.filter(function (m) { return /^Interruptor diferencial/.test(m.desc); }).reduce(function (a, m) { return a + Number(m.qtd); }, 0) === 9);
    ok('quadros: módulos DIN contam os IDR dos grupos (2 ou 4 polos)', dAu.modulos - modCirc.modulos === dAu.gruposDr.reduce(function (a, gr) { return a + gr.polos; }, 0) -
      dAu.gruposDr.reduce(function (a, gr) { return a + gr.linhas.reduce(function (b, l) { return b + (l.nf + (l.neutro ? 1 : 0) <= 2 ? 2 : 4); }, 0); }, 0));
    // DR geral a montante
    qDr.drModo = 'auto'; qDr.drGeral = { ativo: true, sens: '', tipo: '', corrente: '' };
    const dGe = QC.dimensionar(qDr);
    ok('quadros: DR geral automático com DR nos circuitos = 300 mA seletivo (tipo S), corrente ≥ a do quadro e a do disjuntor geral',
      dGe.drGeral.sens === 300 && dGe.drGeral.seletivo && dGe.drGeral.In >= dGe.dg.corrente && dGe.drGeral.In >= dGe.iProj && dGe.drGeral.polos === 4 &&
      dGe.materiais.some(function (m) { return /4P \d+ A - 300 mA tipo S \(DR geral\)$/.test(m.desc); }) && dGe.modulos === dAu.modulos + 4, dGe.drGeral);
    qDr.drGeral.sens = '30'; qDr.drGeral.tipo = 'G';
    ok('quadros: DR geral de 30 mA com DR nos circuitos — aviso de falta de seletividade', QC.dimensionar(qDr).avisos.some(function (a) { return a.nivel === 'aviso' && /sem seletividade/.test(a.txt); }));
    const qSo = QC.novo(); qSo.circuitos.forEach(function (c) { c.dr = false; }); qSo.drGeral = { ativo: true, sens: '', tipo: '', corrente: '' };
    const dSo = QC.dimensionar(qSo);
    qSo.drGeral.sens = '300';
    ok('quadros: DR geral sem DR nos circuitos = 30 mA instantâneo (protege todos); de 300 mA, aviso da NBR 5410 (5.1.3.2.2)', dSo.drGeral.sens === 30 && !dSo.drGeral.seletivo &&
      QC.dimensionar(qSo).avisos.some(function (a) { return /não substitui o DR de 30 mA/.test(a.txt); }));
    qSo.drGeral.sens = ''; qSo.dg.corrente = '160';
    const dRe = QC.dimensionar(qSo);
    ok('quadros: DR geral acima de 125 A = relé DR com transformador toroidal', dRe.drGeral.rele && /Relé DR com transformador toroidal/.test(dRe.drGeral.texto), dRe.drGeral);
    // com o DR geral, o seccionamento automático fica com o DR (sem o erro da falta mínima no circuito longo)
    const qLong = QC.novo(); qLong.circuitos = [mkDr(['Bomba', 'tue', 'F+N+T', 'R', '1200', 300, false])];
    const errIk = function (dd) { return dd.avisos.some(function (a) { return a.nivel === 'erro' && /falta mínima/.test(a.txt); }); };
    qLong.circuitos[0].secao = '2.5';
    const semDrG = QC.dimensionar(qLong); qLong.drGeral = { ativo: true, sens: '', tipo: '', corrente: '' };
    const comDrG = QC.dimensionar(qLong);
    ok('quadros: DR geral faz o seccionamento automático dos circuitos (TN)', errIk(semDrG) && !errIk(comDrG) && comDrG.linhas[0].protDr && !comDrG.linhas[0].dr);
    ok('quadros: registro sem os campos de DR ganha os padrões (por circuito, sem DR geral)', (function () {
      const v = QC.novo(); delete v.drGeral; delete v.drModo; const n = QC.normalizar(JSON.parse(JSON.stringify(v)));
      return n.quadros[0].drModo === 'circuito' && n.quadros[0].drGeral && n.quadros[0].drGeral.ativo === false;
    })());
    // desenho dos DR
    const qDes = JSON.parse(JSON.stringify(qDr)); qDes.drGeral = { ativo: true, sens: '', tipo: '', corrente: '' }; qDes.drModo = 'auto';
    const dDes = QC.dimensionar(qDes);
    const uDr = QD.unifilar(qDes, dDes), tU = uDr.itens.filter(function (o) { return o.t === 'x'; }).map(function (o) { return o.s; });
    const subBar = uDr.itens.filter(function (o) { return o.t === 'p' && o.p.length === 2 && Math.abs(o.p[0][0] - 124) < 1e-6 && Math.abs(o.p[1][0] - 124) < 1e-6 && o.w === 0.35; });
    ok('quadros: unifilar com o DR geral entre o DPS e o barramento e cada grupo com o DR e o barramento secundário (AltoQi)',
      tU.indexOf('300 mA - S') >= 0 && tU.indexOf(dDes.drGeral.In + ' A') >= 0 && ['G1', 'G2', 'G3', 'G4'].every(function (n) { return tU.indexOf(n) >= 0; }) && subBar.length === 4, subBar.length);
    const fDr = QD.montar(qDes, { empresa: {}, cliente: {} }, { d: dDes });
    const tF = fDr.itens.filter(function (o) { return o.t === 'x'; }).map(function (o) { return o.s; });
    ok('quadros: multifilar com o DR de cada grupo e o DR geral; quadro de cargas com o grupo na coluna DR; nota dos grupos',
      dDes.gruposDr.every(function (gr) { return tF.indexOf(gr.In + ' A - ' + gr.nome) >= 0 && tF.indexOf(gr.In + ' ' + gr.nome) >= 0; }) && tF.indexOf('300 mA - S') >= 0 &&
      tF.some(function (t) { return /por grupo de circuitos: G1 \(circuitos 1, 2\)/.test(t); }));
    const pDr = QC.novoProjeto(); pDr.quadros[0].circuitos = qDes.circuitos.slice(0, 6); pDr.quadros[0].drModo = 'manual'; pDr.quadros[0].drGeral = { ativo: true, sens: '', tipo: '', corrente: '' };
    pDr.quadros[0].circuitos.forEach(function (c, i) { c.grupoDr = i < 3 ? 'G1' : 'G2'; });
    const qf = QC.novoQuadro('QD-1', 'Área'); qf.origem = pDr.quadros[0].id; qf.drModo = 'auto';
    qf.circuitos = [mkDr(['Tomadas A', 'tug', 'F+N+T', 'R', '600']), mkDr(['Tomadas B', 'tug', 'F+N+T', 'R', '800']), mkDr(['Ilum', 'ilum', 'F+N+T', 'S', '200', 10, false])];
    pDr.quadros.push(qf); QC.sincronizar(pDr);
    const ugDr = QD.unifilarGeral(QC.dimensionarProjeto(pDr)), cxDr = ugDr.itens.filter(function (o) { return o.t === 'x'; }).map(function (o) { return QD.caixa([o]); });
    let sobreDr = 0;
    cxDr.forEach(function (a, i) { cxDr.slice(i + 1).forEach(function (b) { if (a.x0 < b.x1 - 0.2 && b.x0 < a.x1 - 0.2 && a.y0 < b.y1 - 0.2 && b.y0 < a.y1 - 0.2) sobreDr++; }); });
    ok('quadros: unifilar geral com DR geral e grupos de DR nos quadros — textos sem sobreposição', sobreDr === 0, sobreDr);
    // disjuntores: minidisjuntor com curva até 125 A; acima, caixa moldada com térmico (Ir) e magnético (Im)
    const dm = QC.escolherDisjuntor(18.2, { curva: 'C', min: 10 });
    ok('quadros: minidisjuntor até 125 A pela curva (C: disparo garantido em 10 In)', dm.tipo === 'mini' && dm.In === 20 && dm.ir === 20 && dm.ia === 200 &&
      QC.escolherDisjuntor(30, { curva: 'D' }).ia === 640 && QC.escolherDisjuntor(30, { curva: 'B' }).ia === 160);
    const dc = QC.escolherDisjuntor(180, {});
    ok('quadros: acima de 125 A, caixa moldada TMD (Ir ajustável 0,7-1 In; Im fixo 10 In; +20% de tolerância)', dc.tipo === 'cm' && dc.disparador === 'TMD' && dc.In === 200 &&
      dc.irF === 0.9 && dc.ir === 180 && dc.imF === 10 && dc.im === 2000 && Math.abs(dc.ia - 2400) < 1e-9, dc);
    const dtma = QC.escolherDisjuntor(180, { disparador: 'TMA', ikMin: 1800 });
    ok('quadros: TMA ajusta o magnético (5-10 In) para disparar com a falta mínima', dtma.imF === 7 && dtma.im === 1400 && dtma.ia <= 1800, dtma);
    const delt = QC.escolherDisjuntor(300, { disparador: 'ELT' });
    ok('quadros: eletrônico com Ir 0,4-1 In e Isd sobre Ir', delt.In === 320 && delt.irF === 0.95 && Math.abs(delt.ir - 304) < 1e-9 && Math.abs(delt.im - 3040) < 1e-9, delt);
    ok('quadros: TMF (térmico e magnético fixos) e caixa moldada escolhida abaixo de 125 A', QC.escolherDisjuntor(90, { tipo: 'cm', disparador: 'TMF' }).In === 100 &&
      QC.escolherDisjuntor(90, { tipo: 'cm', disparador: 'TMF' }).ir === 100 && QC.escolherDisjuntor(90, { curva: 'CM' }).tipo === 'cm');
    ok('quadros: especificação do disjuntor (lista de materiais)', QC.textoDisj(dc, 3, 25) === 'Disjuntor em caixa moldada 3P 200 A, disparador TMD — térmico ajustável, magnético fixo (Ir 0,9×In = 180 A; Im 10×In = 2.000 A) - Icu 25 kA' &&
      QC.textoDisj(dm, 1, 3) === 'Disjuntor termomagnético (minidisjuntor DIN) 1P 20 A curva C - Icn 3 kA');
    perto('quadros: corrente de falta mínima pelo método convencional (0,8 U0 S / (ρ (1+m) L))', QC.ikMinimo(127, 1.5, 1.5, 30, 'PVC'), 0.8 * 127 * 1.5 / (0.0225 * 2 * 30), 1e-9);
    const qk = QC.novo(); qk.circuitos = [{ desc: 'Longo', tipo: 'ilum', esquema: 'F+N+T', fases: 'R', cargas: '4x18', fp: 0.95, comprimento: 60, agrupamento: 1, dr: false },
      { desc: 'Longo com DR', tipo: 'ilum', esquema: 'F+N+T', fases: 'R', cargas: '4x18', fp: 0.95, comprimento: 60, agrupamento: 1, dr: true }];
    const dk = QC.dimensionar(qk);
    ok('quadros: sem DR, a seção cresce até a falta mínima alcançar o disparo magnético; com DR, não', dk.linhas[0].s === 4 && dk.linhas[0].okIk && dk.linhas[0].ikMin >= dk.linhas[0].disj.ia &&
      dk.linhas[1].s === 1.5 && !dk.linhas[1].okIk && dk.avisos.some(function (a) { return /Circuito 2: .*fica com o DR/.test(a.txt); }), [dk.linhas[0].sec, dk.linhas[1].sec]);
    const qg = QC.novo(); qg.circuitos = [{ desc: 'Carga trifásica', tipo: 'tue', esquema: '3F+N+T', fases: 'RST', cargas: '80000', fp: 1, comprimento: 10, agrupamento: 1, dr: false }];
    qg.fd = 1;
    const dgr = QC.dimensionar(qg);
    ok('quadros: geral acima de 125 A em caixa moldada (fora do trilho DIN, com placa de montagem)', dgr.dg.tipo === 'cm' && dgr.dg.In >= 250 && dgr.dg.ir >= dgr.iProj && dgr.dg.ir <= dgr.alim.iz &&
      dgr.materiais[0].desc.indexOf('placa de montagem') > 0 && /^Disjuntor em caixa moldada 3P/.test(dgr.materiais[1].desc) && dgr.linhas[0].disj.tipo === 'cm' && dgr.modulos === 4 &&
      dgr.dg.In > dgr.linhas[0].dj, [dgr.dg.In, dgr.dg.ir, dgr.modulos]);
    const fk = QD.montar(qg, {});
    ok('quadros: quadro de cargas com curva/disparo e Ik mín; unifilar com Ir e Im da caixa moldada', fk.itens.some(function (o) { return o.t === 'x' && o.s === 'Ik mín'; }) &&
      fk.itens.some(function (o) { return o.t === 'x' && /^Ir \d/.test(o.s) && o.k === 'QD-UNIFILAR'; }) && fk.itens.some(function (o) { return o.t === 'x' && o.s === 'Curva'; }));
    // circuitos reserva (NBR 5410, tab. 59)
    ok('quadros: reservas pela tabela 59 da NBR 5410 (até 6: 2; 7-12: 3; 13-30: 4; acima de 30: 0,15 N)', [0, 6, 7, 12, 13, 30, 31, 40, 60].map(QC.reservasExigidas).join() === '2,2,3,3,4,4,5,6,9');
    ok('quadros: restaurante (13 circuitos, 2 reservas) aponta a falta de reservas', d.reservas.efetivos === 13 && d.reservas.previstas === 2 && d.reservas.exigidas === 4 &&
      d.avisos.some(function (a) { return /exigem 4 reservas/.test(a.txt); }));
    const qr = quadroRef();
    const inc = QC.completarReservas(qr), dr2 = QC.dimensionar(qr);
    ok('quadros: "Completar reservas" inclui as que faltam e o aviso some', inc === 2 && dr2.reservas.previstas === 4 && !dr2.avisos.some(function (a) { return /Reservas:/.test(a.txt); }) && QC.completarReservas(qr) === 0);
    const qp = quadroRef(); qp.circuitos[13].cargas = '3000';
    const dp = QC.dimensionar(qp);
    ok('quadros: potência prevista das reservas entra no alimentador (não na instalada)', dp.inst === d.inst && dp.iProj > d.iProj && dp.reservas.potencia === 3000 &&
      Math.abs(dp.iProj - Math.max(dp.va.R + 3000 / qp.circuitos[13].fases.length * (qp.circuitos[13].fases.indexOf('R') >= 0 ? 1 : 0), dp.va.S, dp.va.T) * 0.7 / 127) < 0.01 &&
      dp.linhas[13].fases === 'R' && dp.linhas[13].p === 0, [dp.iProj, d.iProj]);
    const mfCores = QD.montar(quadroRef(), {}).itens.filter(function (o) { return o.k === 'QD-MULTIFILAR' && o.t === 'x' && o.r === 90; }).map(function (o) { return o.s; });
    ok('quadros: multifilar com a cor do fio ao longo de cada barramento (como no AltoQi)', ['Preto', 'Vermelho', 'Marrom', 'Azul-claro', 'Verde-amarelo'].every(function (c) { return mfCores.indexOf(c) >= 0; }), mfCores);
    ok('quadros: coleção na sincronização e no backup', App.Store.COLECOES.indexOf('quadros') >= 0);
  })();

  // ---------------------------------------------------------------- comandos elétricos (força e comando com simulação)
  (function () {
    const CC = App.ComandoCalc, CD = App.ComandoDesenho;
    const modelo = function (id, extra) {
      const pr = Object.assign(CC.novo(), { modelo: id }, extra || {});
      const f = CC.montar(pr), S = CC.novoEstado(f);
      return { p: pr, f: f, S: S, R: CC.resolver(f, S), res: function () { return CC.resolver(f, S); }, passo: function (dt) { return CC.passo(f, S, dt); },
        pulso: function (dev) { S.press[dev] = true; CC.resolver(f, S); S.press[dev] = false; return CC.resolver(f, S); } };
    };
    const el = function (f, fn) { return f.els.filter(fn); };
    // dimensionamento
    const d5 = CC.dimensionar(Object.assign(CC.novo(), { cv: 5 }));
    ok('comandos: motor 5 cv 380 V ≈ 8 A (P / (√3 V η cos φ)); contator 9 A AC-3; relé térmico 5,5–8 A; disjuntor-motor 6,3–10 A; cabo 2,5 mm²',
      Math.abs(d5.In - 8.0) < 0.3 && d5.kLinha === 9 && d5.rt[0] === 5.5 && d5.rt[1] === 8 && d5.dm[0] === 6.3 && d5.cabo === 2.5, d5);
    ok('comandos: corrente de placa prevalece', CC.dimensionar(Object.assign(CC.novo(), { cv: 5, inPlaca: '7,6' })).In === 7.6);
    const dy = CC.dimensionar(Object.assign(CC.novo(), { modelo: 'estrela', cv: 30 }));
    ok('comandos: estrela-triângulo — K1/K2 ≥ 0,58 In, K3 ≥ 0,34 In e relé térmico no enrolamento (In ÷ √3)',
      dy.kTri >= 0.58 * dy.In && dy.kEst >= 0.34 * dy.In && dy.kEst < dy.kTri && Math.abs(dy.rtAjuste - dy.In / Math.sqrt(3)) < 1e-9, dy);
    ok('comandos: cabo do motor com Iz ≥ 1,25 In (NBR 5410)', [1, 5, 15, 30, 60].every(function (cv) { const dd = CC.dimensionar(Object.assign(CC.novo(), { cv: cv })); return App.QuadroCalc.ic(dd.cabo, 3, 'PVC', 'B1') >= 1.25 * dd.In; }));
    // partida direta: numeração IEC e simulação
    const dir = modelo('direta');
    const cont = function (f, dev, k) { return el(f, function (e) { return e.t === 'contato' && e.dev === dev && e.k === k; }).map(function (e) { return e.bornes.join('-'); }); };
    ok('comandos: bornes IEC — S0 11-12, S1 13-14, selo de K1 13-14, NF de K1 21-22, relé térmico 95-96 / 97-98',
      cont(dir.f, 'S0', 'NF')[0] === '11-12' && cont(dir.f, 'S1', 'NA')[0] === '13-14' && cont(dir.f, 'K1', 'NA')[0] === '13-14' && cont(dir.f, 'K1', 'NF')[0] === '21-22' &&
      cont(dir.f, 'F7', 'NF')[0] === '95-96' && cont(dir.f, 'F7', 'NA')[0] === '97-98', [cont(dir.f, 'K1', 'NA'), cont(dir.f, 'K1', 'NF')]);
    let R = dir.pulso('S1');
    ok('comandos: partida direta — S1 energiza K1 e o selo 13-14 mantém; o motor gira e H1 acende', dir.S.bob.K1 && R.tri.M1.gira && R.energ.H1 && !R.energ.H2);
    R = dir.pulso('S0');
    ok('comandos: S0 (NF) desliga K1; H2 (NF de K1) acende', !dir.S.bob.K1 && !R.tri.M1.gira && R.energ.H2);
    dir.pulso('S1'); dir.S.trip.F7 = true; R = dir.res();
    ok('comandos: sobrecarga — F7 abre o 95-96 (K1 cai) e fecha o 97-98 (H3)', !dir.S.bob.K1 && R.energ.H3);
    const dm = modelo('direta', { protecao: 'dm', emergencia: true });
    dm.pulso('S1'); dm.S.trava.SE1 = true; dm.res();
    ok('comandos: emergência com trava corta o comando; sem relé térmico, o auxiliar 13-14 do disjuntor-motor fica no comando', !dm.S.bob.K1 &&
      el(dm.f, function (e) { return e.op === 'auxq' && e.bornes.join('-') === '13-14'; }).length === 1 && !el(dm.f, function (e) { return e.t === 'termico3'; }).length);
    // reversão
    const rev = modelo('reversao');
    rev.pulso('S1'); R = rev.pulso('S2');
    ok('comandos: reversão — intertravamento pelo NF 21-22 do outro contator (S2 não liga K2 com K1 ligado)', rev.S.bob.K1 && !rev.S.bob.K2 && R.tri.M1.sentido === 'h' &&
      cont(rev.f, 'K2', 'NF')[0] === '21-22');
    rev.pulso('S0'); R = rev.pulso('S2');
    ok('comandos: K2 inverte L1 e L3 (anti-horário)', rev.S.bob.K2 && R.tri.M1.sentido === 'a');
    rev.pulso('S0'); rev.S.inter = false; rev.pulso('S1'); rev.pulso('S2');
    ok('comandos: sem intertravamento, K1 e K2 juntos dão curto entre fases e o disjuntor-motor desarma', !!rev.S.trip.Q1 && /Curto-circuito entre fases: Q1/.test(rev.S.log.map(function (l) { return l.m; }).join('|')));
    // estrela-triângulo
    const est = modelo('estrela', { tempoY: 5 });
    R = est.pulso('S1');
    const y0 = R.tri.M1;
    for (let i = 0; i < 60; i++) R = est.passo(0.1);
    ok('comandos: estrela-triângulo — parte em estrela (K1+K3) e, após o tempo de KT1, passa a triângulo (K1+K2)', y0.gira && y0.ligacao === 'Y' && R.tri.M1.ligacao === 'Δ' && est.S.bob.K2 && !est.S.bob.K3 &&
      cont(est.f, 'KT1', 'NF')[0] === '15-16' && cont(est.f, 'KT1', 'NA')[0] === '15-18', [y0, R.tri.M1]);
    est.S.bob.K3 = true;
    ok('comandos: K2 e K3 intertravados (os NF 21-22 / 41-42 impedem os dois juntos)', (function () { est.res(); return !(est.S.bob.K2 && est.S.bob.K3); })());
    // soft-starter WEG SSW900 e inversor WEG CFW500: comando a 2 e a 3 fios, potenciômetro e tabela de parâmetros
    const reag = function (x) { return CC.reagir(x.f, x.S); };
    const pulsoR = function (x, dev) { x.S.press[dev] = true; reag(x); x.S.press[dev] = false; return reag(x); };
    const linhaP = function (x, cod) { return x.f.parametros.linhas.find(function (l) { return l[0] === cod; }) || []; };
    const sf = modelo('soft', { rampa: 4, fios: '3' });
    pulsoR(sf, 'S1');
    ok('comandos: SSW900 a 3 fios — o pulso de Start (NA) na DI1 fica selado na soft-starter e o RL1 (funcionamento) liga K1', sf.S.dev.U1.run && sf.S.bob.K1 && !sf.S.press.S1);
    for (let i = 0; i < 25; i++) R = sf.passo(0.2);
    ok('comandos: soft-starter — rampa de tensão e RL2 (tensão plena) acende H2', sf.S.dev.U1.p === 1 && sf.S.saida['U1.FIM'] && R.energ.H2 && R.tri.M1.gira);
    pulsoR(sf, 'S0');
    ok('comandos: SSW900 — Stop (NF) na DI2 desfaz o selo: RL1 abre e K1 cai', !sf.S.dev.U1.run && !sf.S.bob.K1);
    pulsoR(sf, 'S1'); sf.S.falhas.U1 = true; R = sf.passo(0.1);
    const falhaSoft = !sf.S.bob.K1 && R.energ.H3;
    pulsoR(sf, 'S3');
    ok('comandos: falha da soft-starter — RL3 acende H3 e o RL1 abre (K1 cai); S3 na DI3 reseta', falhaSoft && !sf.S.falhas.U1);
    const sf2 = modelo('soft', { fios: '2', rampa: 2, paradaSoft: 4 });
    sf2.S.sel.S1 = 'on'; for (let i = 0; i < 15; i++) sf2.passo(0.2);
    const ligado2 = sf2.S.bob.K1 && sf2.S.dev.U1.p === 1;
    sf2.S.sel.S1 = ''; sf2.passo(1);
    const parando2 = sf2.S.bob.K1 && sf2.S.dev.U1.parando;
    for (let i = 0; i < 20; i++) sf2.passo(0.2);
    ok('comandos: SSW900 a 2 fios — a chave na DI1 parte e mantém; aberta, a parada suave (C1.13) segura K1 até o fim da rampa de descida', ligado2 && parando2 && !sf2.S.bob.K1);
    ok('comandos: tabela SSW900 — C4.1.1 = 1 (Gira/Para) a 2 fios e 2 (Start) a 3 fios; C4.1.2 = 3 (Stop); C3.2 = 1 (DIx); C4.2.1 = 1 (funcionamento); coluna da ligação desenhada',
      /^1 /.test(linhaP(sf2, 'C4.1.1')[3]) && /^2 /.test(linhaP(sf, 'C4.1.1')[4]) && /^3 /.test(linhaP(sf, 'C4.1.2')[4]) && /^1 /.test(linhaP(sf, 'C3.2')[3]) && /^1 /.test(linhaP(sf, 'C4.2.1')[3]) &&
      linhaP(sf, 'C1.3')[3] === '4 s' && sf.f.parametros.ativa === 4 && sf2.f.parametros.ativa === 3);
    const regS = sf.f.els.find(function (e) { return e.t === 'conector'; });
    ok('comandos: régua SSW900 — DI1 6, DI2 7, DI3 8, 0 V 11, COM 12, +24 V 13; os botões ligam o +24 V às DIs (o COM vai ao 0 V pelo jumper 11-12)',
      regS.bornes.map(function (b) { return b.n + ':' + b.s; }).join(' ') === '6:DI1 7:DI2 8:DI3 11:0 V 12:COM 13:+24 V' &&
      el(sf.f, function (e) { return e.t === 'contato' && e.dev === 'S1'; })[0].a === 'P24' && regS.bornes[0].int === 'M24');
    const sfC = modelo('soft', { comando: 'FF', tensao: '380' });
    ok('comandos: SSW900 com comando entre fases em 380 V — aviso: a eletrônica e os relés aceitam até 240 V~', /ATENÇÃO: comando em 380 V/.test(sfC.f.parametros.notas[0]));
    const inv = modelo('inversor', { rampa: 2, desacel: 2, fios: '2' });
    inv.S.sel.S1 = 'on'; inv.S.vars.R1 = 50;
    for (let i = 0; i < 20; i++) R = inv.passo(0.2);
    const f1 = inv.S.dev.U1.freq; inv.S.sel.S2 = 'on'; for (let i = 0; i < 30; i++) R = inv.passo(0.2);
    ok('comandos: CFW500 a 2 fios — DI1 liga, a frequência sobe pela rampa até a referência do potenciômetro (AI1) e a DI2 inverte o sentido passando por zero',
      Math.abs(f1 - 30) < 0.01 && inv.S.dev.U1.sentido === 'a' && Math.abs(inv.S.dev.U1.fs + 30) < 0.01 && R.energ.H1, [f1, inv.S.dev.U1.fs]);
    const inv3 = modelo('inversor', { fios: '3', rampa: 1, desacel: 1 });
    pulsoR(inv3, 'S1'); for (let i = 0; i < 15; i++) inv3.passo(0.2);
    const gir = inv3.S.dev.U1.freq;
    pulsoR(inv3, 'S0'); for (let i = 0; i < 15; i++) inv3.passo(0.2);
    ok('comandos: CFW500 a 3 fios — o pulso de S1 (DI1 = 6, liga) com S0 NF fechado (DI2 = 7, desliga) gira com selo interno; S0 para pela rampa', gir > 40 && inv3.S.dev.U1.freq === 0 && !inv3.S.dev.U1.run, gir);
    inv3.S.falhas.U1 = true; R = inv3.passo(0.1);
    const falhaInv = inv3.S.bob.KA1 && R.energ.H3;
    pulsoR(inv3, 'S3');
    ok('comandos: falha no inversor — a DO2 (transistor) liga o relé de interface KA1 de 24 Vcc, que acende H3; S3 na DI4 reseta', falhaInv && !inv3.S.falhas.U1 && !inv3.S.bob.KA1);
    ok('comandos: tabela CFW500 — P0263 = 1 / 6, P0264 = 8 / 7, P0222 = 1 (AI1), P0227 = 1 (DIx), P0271 = 0 (NPN), P0233 = 0 (0–10 V), P0401 = In e P0100 = rampa',
      /^1 /.test(linhaP(inv, 'P0263')[3]) && /^6 /.test(linhaP(inv3, 'P0263')[4]) && /^8 /.test(linhaP(inv, 'P0264')[3]) && /^7 /.test(linhaP(inv3, 'P0264')[4]) &&
      /^1 \(AI1\)/.test(linhaP(inv, 'P0222')[3]) && /^1 /.test(linhaP(inv, 'P0227')[3]) && /^0 \(NPN\)/.test(linhaP(inv, 'P0271')[3]) && /^0 /.test(linhaP(inv, 'P0233')[3]) &&
      linhaP(inv, 'P0401')[3] === CC.fmt(CC.dimensionar(inv.p).In, 1) + ' A' && linhaP(inv, 'P0100')[3] === '2 s');
    const regI = inv3.f.els.find(function (e) { return e.t === 'conector'; });
    ok('comandos: régua CFW500-IOS — DI1 1, DI2 3, DI3 5, DI4 7, GND 4, AI1 6, +10 V 8, +24 V 9, DO2 10; os contatos fecham a DI com o GND (NPN)',
      regI.bornes.map(function (b) { return b.n + ':' + b.s; }).join(' ') === '1:DI1 3:DI2 5:DI3 7:DI4 4:GND 6:AI1 8:+10 V 9:+24 V 10:DO2' &&
      el(inv3.f, function (e) { return e.t === 'contato' && e.dev === 'S0'; })[0].a === 'M24' && regI.bornes[0].int === 'P24' && el(inv3.f, function (e) { return e.t === 'pot'; }).length === 1);
    const fInv = CD.montar(Object.assign(CC.novo(), { modelo: 'inversor', fios: '3' }), { empresa: {}, cliente: {} });
    const tInv = fInv[0].itens.filter(function (o) { return o.t === 'x'; }).map(function (o) { return o.s; });
    const tInv2 = fInv[1].itens.filter(function (o) { return o.t === 'x'; }).map(function (o) { return o.s; });
    ok('comandos: folha 1 do inversor com a régua CFW500-IOS, o potenciômetro e a tabela de parâmetros (fábrica, 2 fios, 3 fios)',
      ['PARAMETRIZAÇÃO · WEG CFW500', 'NOTAS DE PARAMETRIZAÇÃO', 'P0263', '6 (Liga)', '7 (Desliga)', 'CFW500-IOS', 'AI1', '+10 V', 'R1', 'KA1', 'Fábrica', '2 fios', '3 fios'].every(function (s) { return tInv.indexOf(s) >= 0; }) &&
      fInv[0].itens.some(function (o) { return o.k === 'CMD-PARAMETROS'; }) && tInv2.some(function (s) { return /^Inversor de frequência WEG CFW500/.test(s); }) && tInv2.some(function (s) { return /^Relé de interface 24 Vcc/.test(s); }),
      ['PARAMETRIZAÇÃO · WEG CFW500', 'P0263', '6 (Liga)', 'CFW500-IOS', '+10 V', 'KA1'].filter(function (s) { return tInv.indexOf(s) < 0; }));
    // soft-starter por carga (bomba centrífuga, alta inércia) e inversor em controle escalar V/f
    const comCarga = function (id, extra) { return modelo('soft', Object.assign({ cargaSoft: id }, CC.cargaSoft({ cargaSoft: id }).sug, extra || {})); };
    ok('comandos: SSW900 escolhida nas correntes reais do catálogo (10, 17, 24, 30, 45 A…) e por In × Fm (dica técnica WEG: bomba 1,0; ventilador 1,2 / 1,5; carga pesada 1,8; centrífuga 2,0)',
      CC.SSW900.slice(0, 5).join(',') === '10,17,24,30,45' && CC.dimensionar({ modelo: 'soft', cv: 15, tensao: '380', cargaSoft: 'bomba' }).soft === 24 &&
      CC.dimensionar({ modelo: 'soft', cv: 15, tensao: '380', cargaSoft: 'pesada' }).soft === 45 && CC.cargaSoft({ cargaSoft: 'ventilador', cv: 30 }).fm === 1.5 &&
      CC.cargaSoft({ cargaSoft: 'ventilador', cv: 10 }).fm === 1.2 && CC.cargaSoft({ cargaSoft: 'centrifuga' }).fm === 2 && CC.cargaSoft({}).id === 'geral');
    const sb = comCarga('bomba');
    ok('comandos: soft na bomba centrífuga — C1.1 = 4 (controle de bombas), parada suave C1.13, C1.14 / C1.15, subcorrente F065 (C5.2.1), sequência de fase (C5.5) e classe 10; sem C1.7',
      /^4 /.test(linhaP(sb, 'C1.1')[3]) && linhaP(sb, 'C1.13')[3] === '15 s' && linhaP(sb, 'C1.15')[3] === '30 %' && /F065/.test(linhaP(sb, 'C5.2.1.1')[3]) && /RST/.test(linhaP(sb, 'C5.5.1')[3]) &&
      /Cl\. 10/.test(linhaP(sb, 'C5.9.6')[3]) && !linhaP(sb, 'C1.7').length && /golpe de aríete/.test(sb.f.parametros.notas.join(' ')));
    const diS1 = el(sb.f, function (e) { return e.t === 'contato' && e.dev === 'S1'; }).map(function (e) { return e.pos && e.pos[0]; }).sort().join('');
    ok('comandos: bomba a 2 fios — na DI1, o seletor S1 em A passa pelas boias B1 (superior, NF) e B2 (inferior, NA) e em M liga direto; boias na régua X2 e física do reservatório',
      diS1 === 'AM' && el(sb.f, function (e) { return e.dev === 'B1' && e.k === 'NF'; }).length === 1 && el(sb.f, function (e) { return e.dev === 'B2' && e.k === 'NA'; }).length === 1 &&
      sb.f.regua.X2.length === 3 && sb.f.fisica === 'bomba' && sb.S.sel.S1 === 'A');
    for (let i = 0; i < 3000 && !sb.S.atu.B1; i++) sb.passo(1);
    const encheu = !!sb.S.atu.B1;
    sb.passo(1);
    const desceu = !sb.S.dev.U1.run && sb.S.dev.U1.parando && sb.S.bob.K1;
    for (let i = 0; i < 20; i++) sb.passo(1);
    ok('comandos: bomba em automático — liga pelas boias, para com a caixa cheia (B1 abre) e desce pela rampa C1.13 mantendo K1 até o fim (contra o golpe de aríete)', encheu && desceu && !sb.S.bob.K1);
    sb.S.sel.S1 = 'M'; sb.S.falhas.rua = false; sb.S.vars.inf = 0.3; reag(sb);
    for (let i = 0; i < 40; i++) R = sb.passo(0.5);
    ok('comandos: bomba em manual girando a seco — a subcorrente (C5.2.1) desarma a SSW em F065 e o RL3 acende H3', sb.S.falhas.U1 && R.energ.H3 && /F065/.test(sb.S.log.map(function (l) { return l.m; }).join('|')));
    const sb3 = comCarga('bomba', { fios: '3' });
    ok('comandos: bomba a 3 fios — Start / Stop manuais, sem boias nem física; a nota manda usar 2 fios para o automático', !el(sb3.f, function (e) { return e.dev === 'B1'; }).length && !sb3.f.fisica && /use 2 fios/.test(sb3.f.parametros.notas.join(' ')));
    const sVent = comCarga('ventilador', { cv: 15 });
    sVent.S.sel.S1 = 'on'; reag(sVent); sVent.passo(0.2);
    const iLim = sVent.S.dev.U1.i;
    for (let i = 0; i < 100; i++) R = sVent.passo(0.2);
    ok('comandos: soft em ventilador de alta inércia — C1.1 = 2 (limite de corrente) segura a corrente em C1.7 até acelerar; RL2 fecha no fim; sem C1.2; classe 20',
      iLim === 350 && sVent.S.saida['U1.FIM'] && sVent.S.dev.U1.i === 100 && /^2 /.test(linhaP(sVent, 'C1.1')[3]) && !linhaP(sVent, 'C1.2').length && /Cl\. 20/.test(linhaP(sVent, 'C5.9.6')[3]) && R.tri.M1.gira, iLim);
    const sv2 = comCarga('ventilador', { limCorrente: 200 });
    sv2.S.sel.S1 = 'on'; reag(sv2);
    for (let i = 0; i < 200; i++) R = sv2.passo(0.2);
    ok('comandos: limite de corrente baixo demais — a carga não acelera dentro de C1.3 e a SSW desarma em F062 (excesso de tempo de partida)', sv2.S.falhas.U1 && R.energ.H3 && /F062/.test(sv2.S.log.map(function (l) { return l.m; }).join('|')));
    const sp = comCarga('pesada');
    sp.S.sel.S1 = 'on'; reag(sp); sp.passo(0.2);
    const kick = sp.S.dev.U1.i; for (let i = 0; i < 5; i++) sp.passo(0.2);
    ok('comandos: carga pesada (moinho, britador) — pulso na partida C7.2 (500 % por 0,5 s) antes do limite de corrente; C7.2.1 = 1 na tabela; classe 30',
      kick === 500 && sp.S.dev.U1.i === 350 && /^1 /.test(linhaP(sp, 'C7.2.1')[3]) && linhaP(sp, 'C7.2.4')[3] === '500 %' && /Cl\. 30/.test(linhaP(sp, 'C5.9.6')[3]), [kick, sp.S.dev.U1.i]);
    ok('comandos: gráfico do perfil na folha 1 — controle de bombas (tensão × tempo com a parada C1.13), limite de corrente (corrente × tempo com o pulso) e uso geral',
      /controle de bombas/.test(sb.f.curva.titulo) && sb.f.curva.series[0].pts.some(function (q) { return q[1] === 30; }) && /limite de corrente/.test(sp.f.curva.titulo) &&
      sp.f.curva.series[0].pts.some(function (q) { return q[1] === 500; }) && sp.f.curva.hs.length === 2 && /rampa de tensão/.test(modelo('soft').f.curva.titulo));
    const ivq = modelo('inversor', { curvaVf: 'quadratica', rampa: 1 });
    ok('comandos: CFW500 em controle escalar — P0202 = 0 (V/f); curva quadrática P0136 = 0, P0144 = 11,1 %, P0143 = 44,4 % e economia de energia P0588 = 60 %; linear mantém a de fábrica',
      /^0 \(V\/f\)/.test(linhaP(ivq, 'P0202')[3]) && linhaP(ivq, 'P0136')[3] === '0,0 %' && linhaP(ivq, 'P0144')[3] === '11,1 %' && linhaP(ivq, 'P0143')[3] === '44,4 %' && linhaP(ivq, 'P0588')[3] === '60 %' &&
      linhaP(inv, 'P0144')[3] === '33,3 %' && linhaP(inv, 'P0143')[3] === '66,7 %' && !linhaP(inv, 'P0588').length);
    ivq.S.sel.S1 = 'on'; ivq.S.vars.R1 = 50; for (let i = 0; i < 20; i++) ivq.passo(0.2);
    const medV = CC.FIS.inversor.medidas(ivq.S, ivq.f).find(function (m) { return /Tensão de saída/.test(m.rot); });
    ok('comandos: V/f — a 30 Hz a saída fica em 50 % da tensão na curva linear e ≈ 28 % na quadrática (simulação mostra a tensão de saída)',
      Math.abs(CC.tensaoVf({ curvaVf: 'linear' }, 30) - 50) < 0.5 && Math.abs(CC.tensaoVf({ curvaVf: 'quadratica' }, 30) - 27.75) < 0.1 && CC.tensaoVf({ curvaVf: 'quadratica' }, 60) === 100 &&
      medV && Math.abs(medV.v - 380 * 0.2775) < 1, medV && medV.v);
    const fSb = CD.montar(Object.assign(CC.novo(), { modelo: 'soft', cargaSoft: 'bomba', paradaSoft: 15, tensaoIni: 35 }), { empresa: {}, cliente: {} });
    const tSb = fSb[0].itens.filter(function (o) { return o.t === 'x'; }).map(function (o) { return o.s; });
    const tSb2 = fSb[1].itens.filter(function (o) { return o.t === 'x'; }).map(function (o) { return o.s; });
    const fIq = CD.montar(Object.assign(CC.novo(), { modelo: 'inversor', curvaVf: 'quadratica' }), { empresa: {}, cliente: {} });
    const tIq = fIq[0].itens.filter(function (o) { return o.t === 'x'; }).map(function (o) { return o.s; });
    ok('comandos: folhas — perfil da bomba e curva V/f desenhados na folha 1; materiais com as boias e sem o controlador de refrigeração; nota sem relé térmico (sobrecarga pela SSW)',
      tSb.indexOf('PERFIL · controle de bombas (C1.1 = 4)') >= 0 && tSb.indexOf('C1.13 = 15 s') >= 0 && tIq.indexOf('CURVA V/f · controle escalar (P0202 = 0)') >= 0 && tIq.indexOf('P0143') >= 0 &&
      tSb2.some(function (s) { return /^Chave-boia de nível/.test(s); }) && !tSb2.some(function (s) { return /Controlador digital de refrigeração/.test(s); }) &&
      tSb2.some(function (s) { return /^Soft-starter WEG SSW900 10 A \(≥ In × Fm/.test(s); }) && !tSb2.some(function (s) { return /^\d+\. Relé térmico na faixa/.test(s); }),
      tSb2.filter(function (s) { return /SSW900|Relé térmico|Controlador/.test(s); }));
    // fusíveis ultrarrápidos aR, Schneider Altivar ATV320, PID e controle vetorial
    const dW = CC.dimensionar(Object.assign(CC.novo(), { modelo: 'inversor', cv: 10, tensao: '380' })), dW2 = CC.dimensionar(Object.assign(CC.novo(), { modelo: 'inversor', cv: 3, tensao: '220' }));
    ok('comandos: CFW500 pelos modelos do guia de instalação — 10 cv 380 V → CFW500C16P0T4 (16 A) com aR FNH00-35K-A (I²t 1000 A²s) ou MPW40-3-U025; 220 V usa a linha T2/B2',
      dW.invSel.modelo === 'CFW500C16P0T4' && dW.invSel.fusAR === 'FNH00-35K-A' && dW.invSel.i2t === 1000 && dW.invSel.dj === 'MPW40-3-U025' && /T2$|B2$/.test(dW2.invSel.modelo) && dW2.invSel.In >= dW2.In,
      [dW.invSel, dW2.invSel.modelo]);
    ok('comandos: SSW900 com fusível aR da tabela 3.9 do manual (30 A → FNH00-100K-A, I²t do SCR 4000 A²s; 105 A → FNH1-315K-A)',
      CC.SSW900_AR[30][0] === 'FNH00-100K-A' && CC.SSW900_AR[30][1] === 4000 && CC.SSW900_AR[105][0] === 'FNH1-315K-A');
    const iAR = modelo('inversor', { protecao: 'aR', cv: 10 }), sAR = modelo('soft', { protecao: 'aR', cv: 20 });
    const fusAR = el(iAR.f, function (e) { return e.t === 'fus3'; })[0];
    ok('comandos: proteção com fusíveis aR — disjuntor-motor (curto) + F1-F3 ultrarrápidos na força; materiais com o código WEG, o I²t e a base NH (coordenação tipo 2)',
      fusAR && fusAR.ar && el(iAR.f, function (e) { return e.t === 'dm3'; }).length === 1 && iAR.f.materiais.some(function (m) { return /FNH00-35K-A/.test(m.desc) && /I²t do retificador 1000/.test(m.desc); }) &&
      sAR.f.materiais.some(function (m) { return /aR WEG FNH00-100K-A/.test(m.desc) && /tabela 3\.9/.test(m.desc); }) && iAR.f.materiais.some(function (m) { return /MPW40-3-U025/.test(m.desc); }));
    const dS = CC.dimensionar(Object.assign(CC.novo(), { modelo: 'inversor', marcaInv: 'schneider', cv: 7.5, tensao: '380' })), dS2 = CC.dimensionar(Object.assign(CC.novo(), { modelo: 'inversor', marcaInv: 'schneider', cv: 5, tensao: '220' }));
    ok('comandos: Schneider ATV320 pela potência do motor (anexo SCCR) — 7,5 cv (5,5 kW) 380 V → ATV320U55N4B com GV3P18 ou classe J 40 A; 220 V → linha M3C',
      dS.invSel.modelo === 'ATV320U55N4B' && dS.invSel.dj === 'GV3P18' && dS.invSel.classeJ === 40 && /M3C$/.test(dS2.invSel.modelo), [dS.invSel, dS2.invSel.modelo]);
    const at2 = modelo('inversor', { marcaInv: 'schneider', fios: '2', curvaVf: 'vetorial' }), at3 = modelo('inversor', { marcaInv: 'schneider', fios: '3', rampa: 1, desacel: 1 });
    const regA = at2.f.els.find(function (e) { return e.t === 'conector'; });
    ok('comandos: régua do ATV320 — LI1 a LI4, +24, COM, AI1, 10V, AI3; LIs em lógica source (o contato liga o +24 à LI); tabela com CTT = VVC, TCC 2C/3C, RRS, RSF e R2 = RUN',
      regA.bornes.map(function (b) { return b.n; }).join(' ') === 'LI1 LI2 LI3 LI4 +24 COM AI1 10V AI3' && el(at2.f, function (e) { return e.t === 'contato' && e.dev === 'S1'; })[0].a === 'P24' && regA.bornes[0].int === 'M24' &&
      /^VVC/.test(linhaP(at2, 'CTT')[3]) && linhaP(at2, 'TCC')[3] === '2C' && linhaP(at3, 'TCC')[4] === '3C' && linhaP(at3, 'RRS')[4] === 'LI3' && linhaP(at2, 'R2')[3] === 'RUN' && linhaP(at2, 'BFR')[3] === '60 Hz NEMA');
    pulsoR(at3, 'S1'); for (let i = 0; i < 20; i++) at3.passo(0.2);
    const fAv = at3.S.dev.U1.fs; pulsoR(at3, 'S2'); for (let i = 0; i < 30; i++) at3.passo(0.2);
    const fRe = at3.S.dev.U1.fs; pulsoR(at3, 'S0'); for (let i = 0; i < 20; i++) at3.passo(0.2);
    ok('comandos: ATV320 a 3 fios — S0 (NF) na LI1 mantém o comando, o pulso de S1 na LI2 parte avante, o de S2 na LI3 reverte passando por zero e abrir S0 para',
      fAv > 40 && fRe < -40 && at3.S.dev.U1.freq === 0 && !at3.S.dev.U1.run, [fAv, fRe]);
    at3.S.falhas.U1 = true; R = at3.passo(0.1);
    const h3Falha = !!R.energ.H3; at3.S.falhas.U1 = false; at3.S.liga.Q1 = false; R = at3.passo(0.1);
    ok('comandos: ATV320 — o relé R1 (FLT) fica energizado sem falha: o NF R1B–R1C acende H3 na falha e com o inversor desligado', h3Falha && !!R.energ.H3 &&
      el(at3.f, function (e) { return e.dev === 'U1.R1' && e.k === 'NF'; }).length === 1);
    const pw = modelo('inversor', { aplicInv: 'pid', pidProc: 'pressao', curvaVf: 'quadratica', fmin: 20, rampa: 3, desacel: 3, cv: 10 });
    ok('comandos: CFW500 com PID — transmissor PT1 4–20 mA do +24 V (borne 9) à AI1 (borne 6); P0203 = 1, P0233 = 1 (4–20 mA), P0222 = 0 (setpoint P0525), dormir P0217 / P0218 / P0535',
      el(pw.f, function (e) { return e.t === 'transmissor' && e.tag === 'PT' && e.a === 'P24'; }).length === 1 && /^1 \(PID via AI1\)/.test(linhaP(pw, 'P0203')[3]) && /^1 \(4–20 mA\)/.test(linhaP(pw, 'P0233')[3]) &&
      /^0 \(IHM\)/.test(linhaP(pw, 'P0222')[3]) && linhaP(pw, 'P0525')[3] === '40 %' && linhaP(pw, 'P0217')[3] === '50 Hz' && pw.f.fisica === 'pid' && pw.f.dis.reset === 2);
    pw.S.sel.S1 = 'on'; reag(pw);
    for (let i = 0; i < 300; i++) pw.passo(0.1);
    const pv40 = pw.S.vars.PV, f40 = pw.S.dev.U1.freq;
    pw.S.vars.consumo = 0; for (let i = 0; i < 600; i++) pw.passo(0.1);
    ok('comandos: PID de pressão (bomba booster) — mantém o setpoint de 4 bar ajustando a rotação; sem consumo entra no modo dormir (P0217 / P0218) e acorda pela banda P0535',
      Math.abs(pv40 - 4) < 0.1 && f40 > 45 && f40 < 60 && /modo dormir/.test(pw.S.log.map(function (l) { return l.m; }).join('|')), [pv40, f40]);
    const pt = modelo('inversor', { marcaInv: 'schneider', aplicInv: 'pid', pidProc: 'temperatura', fios: '3', curvaVf: 'quadratica', fmin: 15, rampa: 3, desacel: 3 });
    pulsoR(pt, 'S1'); for (let i = 0; i < 600; i++) pt.passo(0.1);
    ok('comandos: ATV320 com PID de temperatura (ventilador, ação reversa PIC = YES) — transmissor TT1 na AI3 (CRL3 = 4 mA), setpoint pelo potenciômetro na AI1, segura 35 °C',
      Math.abs(pt.S.vars.PV - 35) < 1 && linhaP(pt, 'PIC')[3] === 'YES' && linhaP(pt, 'PIF')[3] === 'AI3' && linhaP(pt, 'CRL3')[3] === '4 mA' &&
      el(pt.f, function (e) { return e.t === 'transmissor' && e.tag === 'TT'; }).length === 1 && el(pt.f, function (e) { return e.t === 'pot'; }).length === 1, pt.S.vars.PV);
    const carga140 = function (ctl) { const x = modelo('inversor', { curvaVf: ctl, rampa: 2, desacel: 2 }); x.S.vars.carga = 140; x.S.vars.R1 = 50; x.S.sel.S1 = 'on'; reag(x); for (let i = 0; i < 30; i++) x.passo(0.2); return x; };
    const vLin = carga140('linear'), vVet = carga140('vetorial');
    const rpm = function (x) { return CC.FIS.inversor.medidas(x.S, x.f)[1].v; };
    ok('comandos: vetorial × V/f — com 140 % de torque de carga o V/f linear fica no limite de corrente na partida e o vetorial (P0202 = 3, autoajuste P0408) acelera; a rotação real cai menos no vetorial',
      vLin.S.dev.U1.lim && vLin.S.dev.U1.freq < 1 && Math.abs(vVet.S.dev.U1.freq - 30) < 0.1 && rpm(vVet) > 890 && /^3 \(Sensorless\)/.test(linhaP(vVet, 'P0202')[3]) && /^1 /.test(linhaP(vVet, 'P0408')[3]) &&
      !linhaP(vVet, 'P0136').length && /limite/.test(vLin.S.log.map(function (l) { return l.m; }).join('|')), [vLin.S.dev.U1.freq, vVet.S.dev.U1.freq, rpm(vVet)]);
    ok('comandos: gráficos do inversor — vetorial mostra o torque disponível × frequência; V/f do ATV320 marca U0 (UFR) e UNS / FRS',
      /TORQUE DISPONÍVEL/.test(vVet.f.curva.titulo) && at3.f.curva.pontos.some(function (q) { return q[2] === 'UNS / FRS'; }) && /CTT = STD/.test(at3.f.curva.titulo));
    const fAt = CD.montar(Object.assign(CC.novo(), { modelo: 'inversor', marcaInv: 'schneider', aplicInv: 'pid', pidProc: 'temperatura' }), { empresa: {}, cliente: {} });
    const tAt = fAt[0].itens.filter(function (o) { return o.t === 'x'; }).map(function (o) { return o.s; }), tAt2 = fAt[1].itens.filter(function (o) { return o.t === 'x'; }).map(function (o) { return o.s; });
    ok('comandos: folhas do ATV320 com PID — régua LI / AI3, transmissor TT1, tabela SCHNEIDER ATV320; materiais com o transmissor 4–20 mA e o disjuntor GV recomendado',
      ['PARAMETRIZAÇÃO · SCHNEIDER ATV320', 'LI1', 'AI3', 'TT1', 'PIF', 'R/L1', 'U/T1'].every(function (s) { return tAt.indexOf(s) >= 0; }) &&
      tAt2.some(function (s) { return /^Transmissor de temperatura/.test(s); }) && tAt2.some(function (s) { return /^Disjuntor-motor Schneider GV/.test(s); }),
      ['PARAMETRIZAÇÃO · SCHNEIDER ATV320', 'LI1', 'AI3', 'TT1', 'PIF', 'R/L1', 'U/T1'].filter(function (s) { return tAt.indexOf(s) < 0; }));
    // refrigeração e prediais
    const cam = modelo('camara');
    let ligou = 0;
    for (let i = 0; i < 400; i++) { const k = cam.S.bob.K1; R = cam.passo(6); if (!k && cam.S.bob.K1) ligou++; }
    ok('comandos: câmara fria — o controlador cicla o compressor entre o setpoint e o diferencial', ligou >= 2 && Math.abs(cam.S.vars.T - 1) < 2, [ligou, cam.S.vars.T]);
    cam.S.vars.proxDeg = 0; let viuDeg = false, viuK1nf = true;
    for (let i = 0; i < 200; i++) { R = cam.passo(6); if (cam.S.bob.K2) { viuDeg = true; if (cam.S.bob.K1) viuK1nf = false; } }
    ok('comandos: degelo elétrico — K2 liga as resistências com o compressor parado (NF de K1) até o evaporador chegar a 10 °C', viuDeg && viuK1nf && /Fim do degelo/.test(cam.S.log.map(function (l) { return l.m; }).join('|')));
    cam.S.falhas.falhaCond = true; for (let i = 0; i < 300; i++) cam.passo(6);
    ok('comandos: falha no ventilador do condensador — a alta sobe e o pressostato B1 desarma (rearme manual)', cam.S.atu.B1 && !cam.S.bob.K1);
    const pd = modelo('pumpdown');
    for (let i = 0; i < 600; i++) pd.passo(6);
    const lp = pd.S.log.map(function (l) { return l.m; }).join('|');
    ok('comandos: pump-down — o termostato abre a solenoide, B2 liga o compressor e, fechada a válvula, recolhe o gás até B2 abrir', /B2 fechou/.test(lp) && /fim do recolhimento/.test(lp) && /fecha a solenoide/.test(lp));
    const cd = modelo('condensadora', { retardo: 120 });
    let tK1 = null;
    for (let i = 0; i < 100; i++) { cd.passo(3); if (cd.S.bob.K1 && tK1 == null) tK1 = cd.S.agora; }
    ok('comandos: condensadora — o compressor só liga depois do retardo anti-reciclagem de KT1', tK1 != null && tK1 >= 120 && tK1 <= 126, tK1);
    const bo = modelo('bomba');
    for (let i = 0; i < 500; i++) bo.passo(10);
    const lb = bo.S.log.map(function (l) { return l.m; }).join('|');
    ok('comandos: bomba — boia superior liga a 30 % e desliga a 90 %; a inferior protege contra funcionamento a seco', /B1 abriu/.test(lb) && /B1 fechou/.test(lb));
    bo.S.falhas.rua = false; bo.S.vars.inf = 14; bo.passo(1); R = bo.res();
    ok('comandos: sem água na cisterna, B2 bloqueia a bomba e acende H2', !bo.S.bob.K1 && R.energ.H2);
    const il = modelo('iluminacao');
    for (let i = 0; i < 400; i++) R = il.passo(60);
    ok('comandos: iluminação — fotocélula e programador horário em série ligam K1 e os circuitos', /fotocélula B1 fechou/.test(il.S.log.map(function (l) { return l.m; }).join('|')) && /P1 ligou/.test(il.S.log.map(function (l) { return l.m; }).join('|')));
    // desenho
    const ctx = { empresa: { razao: 'Empresa Teste' }, cliente: { nome: 'Cliente Teste' } };
    const folhas = CD.montar(Object.assign(CC.novo(), { modelo: 'estrela', obra: 'Obra Teste' }), ctx);
    const tx = function (des) { return des.itens.filter(function (o) { return o.t === 'x'; }).map(function (o) { return o.s; }); };
    const t1 = tx(folhas[0]), t2 = tx(folhas[1]);
    ok('comandos: folha 1 A3 com força e comando, designações IEC 81346-2, bornes e referência cruzada sob as bobinas',
      folhas.length === 2 && folhas[0].w === 420 && folhas[0].h === 297 && ['FORÇA', 'COMANDO', 'K1', 'K2', 'K3', 'KT1', 'F7', 'M1', 'A1', 'A2', '15-16 /6', 'X1:U2', 'Obra Teste'].every(function (s) { return t1.indexOf(s) >= 0; }),
      ['FORÇA', 'COMANDO', 'K1', 'K2', 'K3', 'KT1', 'F7', 'M1', 'A1', 'A2', '15-16 /6', 'X1:U2', 'Obra Teste'].filter(function (s) { return t1.indexOf(s) < 0; }));
    ok('comandos: folha 2 com lista de materiais, régua de bornes, dimensionamento e legenda', ['LISTA DE MATERIAIS', 'RÉGUA DE BORNES', 'DIMENSIONAMENTO E NOTAS', 'LEGENDA DE SÍMBOLOS (IEC 60617)'].every(function (s) { return t2.indexOf(s) >= 0; }) &&
      t2.some(function (s) { return /^Contator tripolar \d+ A \(AC-3\)/.test(s); }) && t2.some(function (s) { return /^Relé de tempo com retardo na energização/.test(s); }));
    ok('comandos: fios de comando numerados', t1.indexOf('1') >= 0 && t1.indexOf('5') >= 0);
    const camF = CC.montar(Object.assign(CC.novo(), { modelo: 'camara' }));
    const b2 = camF.regua.X2.find(function (b) { return /B1 2 \/ B2 1/.test(b.destino); });
    ok('comandos: régua X2 — dispositivos de campo em série dividem o borne (B1 2 / B2 1)', !!b2 && camF.regua.X2.length === 5, camF.regua.X2.map(function (b) { return b.borne + ':' + b.destino; }));
    // simulação na tela: SVG com as áreas clicáveis e as redes coloridas
    const sv = modelo('direta');
    sv.pulso('S1');
    const des = CD.folhaDiagrama(sv.f, ctx, { sim: { S: sv.S, R: sv.res() } });
    const svgTxt = CD.svg(des, { S: sv.S, R: sv.res() });
    ok('comandos: SVG da simulação com as botoeiras clicáveis, condutores energizados e o motor girando', /class="cmd-alvo" data-dev="S1" data-op="botao"/.test(svgTxt) && /cmd-l cmd-fase/.test(svgTxt) &&
      /cmd-l cmd-neutro/.test(svgTxt) && /class="cmd-rotor h"/.test(svgTxt) && /cmd-bob-on/.test(svgTxt));
    const dx = App.QuadroDesenho.dxf(folhas);
    let dxt = ''; for (let i = 0; i < dx.length; i++) dxt += String.fromCharCode(dx[i]);
    ok('comandos: DXF com as camadas de força, comando e referência cruzada', ['CMD-FORCA', 'CMD-COMANDO', 'CMD-REFERENCIA', 'CMD-CARIMBO', 'CMD-MATERIAIS'].every(function (k) { return dxt.indexOf('\r\n' + k + '\r\n') > 0; }) && dxt.indexOf('KT1') > 0);
    ok('comandos: coleção na sincronização e no backup', App.Store.COLECOES.indexOf('comandos') >= 0);
    ok('comandos: todos os modelos montam e resolvem sem oscilação', CC.MODELOS.every(function (m) { const x = modelo(m.id); for (let i = 0; i < 5; i++) x.passo(1); return !x.S.log.some(function (l) { return /não estabilizou/.test(l.m); }); }));
  })();

  // ---------------------------------------------------------------- ECR — Encargo Complementar de Recursos (Lei 15.269/2025, REN ANEEL 1.176/2026)
  (function () {
    const cfg = { fator: 0.524, inicio: 2027, parcelaSCEE: 0.7 };
    perto('ECR: zero antes do início da cobrança', E.ecrTarifa(cfg, 2026, 0.9762, 0.32, 0.6, 1), 0, 1e-12);
    perto('ECR: fator × (70% da tarifa − Fio B pago) em 2027', E.ecrTarifa(cfg, 2027, 0.9762, 0.32, 0.75, 1), 0.524 * (0.7 * 0.9762 - 0.32 * 0.75), 1e-12);
    perto('ECR: tarifa SCEE informada substitui a estimativa e acompanha o reajuste', E.ecrTarifa(Object.assign({ tarifaSCEE: 0.6 }, cfg), 2028, 0.9762, 0.32, 0.9, 1.1), 0.524 * (0.6 - 0.288) * 1.1, 1e-12);
    perto('ECR: benefício nunca negativo', E.ecrTarifa(Object.assign({ tarifaSCEE: 0.1 }, cfg), 2029, 1, 0.32, 1, 1), 0, 1e-12);
    perto('ECR: sem fator, sem encargo', E.ecrTarifa({ fator: 0, inicio: 2027, parcelaSCEE: 0.7 }, 2030, 1, 0.3, 1, 1), 0, 1e-12);
    const tUm = { grupo: 'B', modalidade: 'conv', conv: 1, ponta: 1, inter: 1, fp: 1, referencia: 1 };
    const cE = E.conta(tUm, { p: 0, i: 0, fp: 0 }, null, { cosip: 10, disp: 50, compensada: 185, fioBTarifa: 0.2, ecrTarifa: 0.1 }, D.premissas);
    perto('ECR na conta: soma-se ao mínimo (fora da regra do maior valor) e os créditos não o abatem', cE.total, 50 + 18.5 + 10, 1e-9);
    ok('ECR na conta: o mínimo continua valendo', cE.minimo && Math.abs(cE.ecr - 18.5) < 1e-9);

    const ctxE = ctxReferencia();
    const base = C.calcular(propostaReferencia(ctxE), ctxE);
    const rNao = C.calcular(Object.assign(propostaReferencia(ctxE), { ecrModo: 'nao' }), ctxE);
    ok('ECR: propostas antigas (sem a escolha) e "não incluir" ficam iguais, sem o encargo', !base.fin.ecr && !rNao.fin.ecr && base.ecr === null &&
      Math.abs(base.fin.vpl - rNao.fin.vpl) < 1e-6 && base.fin.anos.every(function (a) { return !a.ecrMes; }));
    const rInc = C.calcular(Object.assign(propostaReferencia(ctxE), { ecrModo: 'incluso' }), ctxE);
    const fI = rInc.fin, a26 = fI.anos[0], a27 = fI.anos[1];
    ok('ECR incluso: proposta de 2026 só paga a partir de 2027', a26.ano === 2026 && a26.ecrMes === 0 && a27.ano === 2027 && a27.ecrMes > 0);
    perto('ECR incluso: R$/kWh de 2027 = 52,9% × (70% × tarifa − 75% do Fio B), reajustado', a27.ecrTarifa, 0.529 * (0.7 * 0.9762 - 0.08 * 0.75) * 1.05, 1e-9);
    perto('ECR incluso: ECR do mês = energia compensada × R$/kWh', a27.ecrMes, a27.compensadaMes * a27.ecrTarifa, 1e-9);
    perto('ECR incluso: conta com o sistema = conta sem o ECR + ECR', a27.contaCom, base.fin.anos[1].contaCom + a27.ecrMes, 1e-9);
    ok('ECR incluso: payback maior e TIR e VPL menores que sem o ECR', fI.ecr && fI.ecr.modo === 'incluso' && fI.paybackSimples > base.fin.paybackSimples && fI.tir < base.fin.tir && fI.vpl < base.fin.vpl);
    perto('ECR incluso: o resumo "sem" repete o cálculo sem o encargo', fI.ecr.sem.vpl, base.fin.vpl, 1e-6);
    perto('ECR incluso: economia em 25 anos cai exatamente o ECR pago', fI.ecr.sem.economiaTotal - fI.economiaTotal, fI.ecr.total, 1e-6);
    ok('ECR incluso: primeiro ano com o encargo identificado', fI.ecr.primeiro.ano === 2027 && fI.ecr.fator === 0.529 && fI.ecr.inicio === 2027);
    ok('ECR: aviso de tarifa SCEE estimada', rInc.alertas.some(function (x) { return x.nivel === 'info' && /ECR: tarifa SCEE estimada em 70% da tarifa/.test(x.msg); }));
    const rCmp = C.calcular(Object.assign(propostaReferencia(ctxE), { ecrModo: 'comparativo' }), ctxE);
    ok('ECR só no comparativo: valores da proposta sem o encargo e o efeito no resumo', rCmp.fin.ecr && rCmp.fin.ecr.modo === 'comparativo' &&
      Math.abs(rCmp.fin.vpl - base.fin.vpl) < 1e-6 && rCmp.fin.anos.every(function (a) { return !a.ecrMes; }) && Math.abs(rCmp.fin.ecr.com.vpl - fI.vpl) < 1e-6);
    const ctxC = ctxReferencia(); ctxC.concessionarias[0].tarifaSCEE = 0.55;
    const rConc = C.calcular(Object.assign(propostaReferencia(ctxC), { ecrModo: 'incluso' }), ctxC);
    perto('ECR: tarifa SCEE do cadastro da concessionária', rConc.fin.anos[1].ecrTarifa, 0.529 * (0.55 - 0.06) * 1.05, 1e-9);
    ok('ECR: com a tarifa SCEE informada, sem o aviso de estimativa', !rConc.alertas.some(function (x) { return /tarifa SCEE estimada/.test(x.msg); }));
    const rProp = C.calcular(Object.assign(propostaReferencia(ctxC), { ecrModo: 'incluso', tarifaSCEE: '0,5' }), ctxC);
    perto('ECR: tarifa SCEE da proposta prevalece sobre o cadastro', rProp.fin.anos[1].ecrTarifa, 0.529 * (0.5 - 0.06) * 1.05, 1e-9);
    const prF = U.clone(ctxE.premissas); prF.ecr = Object.assign({}, prF.ecr, { fator: 0.444 });
    const rF = C.calcular(Object.assign(propostaReferencia(ctxE), { ecrModo: 'incluso', premissas: prF }), ctxE);
    perto('ECR: fator da proposta (44,4%)', rF.fin.anos[1].ecrTarifa / fI.anos[1].ecrTarifa, 0.444 / 0.529, 1e-9);
    const prZ = U.clone(ctxE.premissas); prZ.ecr = Object.assign({}, prZ.ecr, { fator: 0 });
    const rZ = C.calcular(Object.assign(propostaReferencia(ctxE), { ecrModo: 'incluso', premissas: prZ }), ctxE);
    ok('ECR: fator zero não cobra e avisa', !rZ.fin.ecr && rZ.alertas.some(function (x) { return /ECR escolhido na proposta, mas com fator zero/.test(x.msg); }));
    const prVelho = U.clone(ctxE.premissas); delete prVelho.ecr;
    ok('ECR: premissas gravadas antes do ECR recebem o padrão', C.premissas({ premissas: prVelho }, ctxE).ecr.fator === 0.529);
    igual('ECR: novas propostas seguem o padrão das premissas (não incluir)', C.novaProposta(Object.assign(ctxReferencia(), { empresa: D.empresa })).ecrModo, 'nao');
    const ctxPad = ctxReferencia(); ctxPad.premissas.ecr.padrao = 'incluso';
    igual('ECR: padrão "incluir" nas novas propostas', C.novaProposta(ctxPad).ecrModo, 'incluso');
    // grupo A (verde) com o ECR: calcula sem erros e cobra sobre a energia compensada
    const rVe = C.calcular(Object.assign(propostaReferencia(ctxE), { ligacao: 'tri', modalidade: 'verde', consumoPonta: 1500, consumoForaPonta: 13500, demandaContratada: 60,
      tarifaPonta: 2.6, tarifaForaPonta: 0.52, tarifaDemanda: 38, inversorId: '', nModulos: 40, valorTotal: 120000, ecrModo: 'incluso' }), ctxE);
    ok('ECR no grupo A: encargo sobre a energia compensada', rVe.fin.ecr && rVe.fin.anos[1].ecrMes > 0 && Math.abs(rVe.fin.anos[1].ecrMes - rVe.fin.anos[1].compensadaMes * rVe.fin.anos[1].ecrTarifa) < 1e-6);

    // documento da proposta
    const logo = { w: 1400, h: 752 };
    const txI = textoModelo(App.Documento.montar(Object.assign(propostaReferencia(ctxE), { ecrModo: 'incluso', detalheRegras: 'completo' }), rInc, ctxE, ctxE.clientes[0], logo));
    const tI = txI.join('\n');
    ok('proposta com o ECR incluso: coluna ECR na projeção da conta', txI.indexOf('ECR') >= 0 && txI.indexOf('encargo') >= 0 && /mais o ECR e a COSIP/.test(tI));
    ok('proposta com o ECR incluso: página "O ECR na sua conta" com a conta do encargo e o comparativo', txI.indexOf('O ECR na sua conta') >= 0 && txI.indexOf('Sem o ECR') >= 0 &&
      txI.indexOf('Com o ECR (esta proposta)') >= 0 && txI.indexOf('52,9%') >= 0 && /ECR pago em 25 anos/.test(tI) && /Os valores desta proposta já incluem o ECR/.test(tI));
    ok('proposta com o ECR incluso: considerações com o fator e a ressalva', /O ECR \(Lei 15\.269\/2025 e REN ANEEL 1\.176\/2026\) foi calculado com o fator de 52,9%/.test(tI) &&
      /não o preço, os equipamentos nem as garantias desta proposta/.test(tI) && /Lei 14\.300\/2022 e do ECR \(Lei 15\.269\/2025\)/.test(tI));
    const txC = textoModelo(App.Documento.montar(Object.assign(propostaReferencia(ctxE), { ecrModo: 'comparativo', detalheRegras: 'completo' }), rCmp, ctxE, ctxE.clientes[0], logo));
    const tC = txC.join('\n');
    ok('proposta só com o comparativo: sem a coluna ECR e com a página do efeito', txC.indexOf('encargo') < 0 && txC.indexOf('E o ECR? O efeito do novo encargo') >= 0 &&
      txC.indexOf('Sem o ECR (esta proposta)') >= 0 && txC.indexOf('Com o ECR (estimativa)') >= 0 && /não incluem o ECR; abaixo, o efeito estimado/.test(tC) && /Os valores desta proposta não incluem o ECR \(Lei 15\.269/.test(tC));
    const tN = textoModelo(App.Documento.montar(propostaReferencia(ctxE), base, ctxE, ctxE.clientes[0], logo)).join('\n');
    ok('proposta sem o ECR: nenhuma menção ao encargo', !/ECR|Encargo Complementar/.test(tN));
  })();

  // ---------------------------------------------------------------- tarifas de 2026 da Energisa MS (REH ANEEL 3.582/2026) e migração v17
  (function () {
    const S = App.Store;
    const em = D.concessionarias.find(function (c) { return c.id === 'energisa-ms'; });
    const div = 1 - 0.17 - 0.06;
    perto('Energisa MS 2026: B1 com tributos = (TUSD 662,01 + TE 324,59 R$/MWh) ÷ (1 − 17% ICMS − 6% PIS/COFINS)', em.tarifas.B1, (0.66201 + 0.32459) / div, 1e-4);
    ok('Energisa MS 2026: B2 e B3 iguais à B1 na REH 3.582/2026', em.tarifas.B2 === em.tarifas.B1 && em.tarifas.B3 === em.tarifas.B1);
    perto('Energisa MS 2026: TUSD Fio B (R$ 346,13/MWh) com tributos', em.tusdFioB, 0.3461256 / div, 1e-4);
    perto('Energisa MS 2026: tarifa SCEE da B1 (TUSD 662,01 + TE 37,80) com tributos', em.tarifaSCEE, (0.66201 + 0.0378) / div, 1e-4);
    perto('Energisa MS 2026: branca fora de ponta', em.branca.foraPonta, (0.4658 + 0.30925) / div, 1e-4);
    perto('Energisa MS 2026: verde A4 — energia na ponta', em.verde.ponta, (1.89203 + 0.48948) / div, 1e-4);
    perto('Energisa MS 2026: verde A4 — demanda', em.verde.demanda, 35.79 / div, 0.005);
    perto('Energisa MS 2026: azul A4 — demanda na ponta', em.azul.demandaPonta, 70.52 / div, 0.005);
    ok('Energisa MS 2026: observação com a resolução, os valores sem tributos e a premissa dos tributos', /REH ANEEL 3\.582\/2026/.test(em.obs) && /0,98660/.test(em.obs) && /17% de ICMS/.test(em.obs) && /6% de PIS\/COFINS/.test(em.obs));
    const chaves = ['col.concessionarias', 'col.propostas', 'col.localidades', 'v'];
    const guardado = {};
    chaves.forEach(function (k) { guardado[k] = localStorage.getItem('gsp.' + k); });
    try {
      localStorage.setItem('gsp.col.propostas', JSON.stringify([]));
      const vazioA = { ponta: '', foraPonta: '', demandaPonta: '', demandaForaPonta: '' };
      const antiga = { id: 'energisa-ms', nome: 'Energisa MS', uf: 'MS', tarifas: { B1: 0.9762, B2: 0.72, B3: 0.98 }, branca: { ponta: '', intermediario: '', foraPonta: '' },
        verde: { ponta: '', foraPonta: '', demanda: '' }, azul: vazioA, horarioPonta: '', tusdFioB: 0.32,
        obs: 'Tarifas finais com impostos (R$/kWh e R$/kW). Confira sempre com a fatura do cliente e a resolução homologatória vigente.', atualizadoEm: '2025-01-01T00:00:00.000Z' };
      const outra = { id: 'outra', nome: 'Outra', uf: 'MS', tarifas: { B1: 0.9762, B2: 0.72, B3: 0.98 }, tusdFioB: 0.32, atualizadoEm: '2025-01-01T00:00:00.000Z' };
      localStorage.setItem('gsp.col.concessionarias', JSON.stringify([antiga, outra]));
      S.migrar(16);
      const m = S.get('concessionarias', 'energisa-ms');
      ok('migração v17: Energisa MS de fábrica recebe as tarifas de 2026, a SCEE, a branca, a verde e a azul', m.tarifas.B1 === em.tarifas.B1 && m.tusdFioB === em.tusdFioB &&
        m.tarifaSCEE === em.tarifaSCEE && m.branca.ponta === em.branca.ponta && m.verde.demanda === em.verde.demanda && m.azul.demandaPonta === em.azul.demandaPonta && m.obs === em.obs, m);
      ok('migração v17: data de alteração renovada (a nuvem leva aos outros aparelhos) e versão da base', m.atualizadoEm > '2026-01-01' && localStorage.getItem('gsp.v') === '22');
      ok('migração v17: outras concessionárias não mudam', S.get('concessionarias', 'outra').tarifas.B1 === 0.9762 && S.get('concessionarias', 'outra').atualizadoEm === '2025-01-01T00:00:00.000Z');
      const editada = Object.assign(U.clone(antiga), { tarifas: { B1: '1,10', B2: 0.72, B3: 0.98 } });
      localStorage.setItem('gsp.col.concessionarias', JSON.stringify([editada]));
      S.migrar(16);
      const e = S.get('concessionarias', 'energisa-ms');
      ok('migração v17: cadastro editado pelo usuário fica como está (tarifas, Fio B e SCEE)', e.tarifas.B1 === '1,10' && e.tusdFioB === 0.32 && !e.tarifaSCEE);
      ok('migração v18: o cadastro editado recebe só a Tarifa Hora Certa e o horário de ponta', e.horaCerta && e.horaCerta.B1.ponta === em.horaCerta.B1.ponta && e.horaCerta.te.p === 493.40 &&
        /18h às 21h/.test(e.horarioPonta) && e.atualizadoEm > '2026-01-01');
      // propostas já feitas com o cadastro de fábrica: continuam com os números que o cliente recebeu
      const ctxM = ctxReferencia();
      const locM = Object.assign(U.clone(ctxM.localidades[0]), { id: 'loc-em', concessionariaId: 'energisa-ms' });
      const pBranco = Object.assign(propostaReferencia(ctxM), { id: 'pm1', concessionariaId: 'energisa-ms', localidadeId: 'loc-em', tarifa: '', tusdFioB: '' });
      const pDigitada = Object.assign(propostaReferencia(ctxM), { id: 'pm2', concessionariaId: 'energisa-ms', localidadeId: 'loc-em', tarifa: '1,05', tusdFioB: '0,30', atualizadoEm: '2025-01-01T00:00:00.000Z' });
      const pPelaCidade = Object.assign(propostaReferencia(ctxM), { id: 'pm3', concessionariaId: '', localidadeId: 'loc-em', classe: 'Comercial B3', tarifa: '', tusdFioB: '' });
      const pOutra = Object.assign(propostaReferencia(ctxM), { id: 'pm4', concessionariaId: 'outra', localidadeId: 'loc-em', tarifa: '', tusdFioB: '', atualizadoEm: '2025-01-01T00:00:00.000Z' });
      localStorage.setItem('gsp.col.localidades', JSON.stringify([locM]));
      localStorage.setItem('gsp.col.concessionarias', JSON.stringify([antiga, outra]));
      localStorage.setItem('gsp.col.propostas', JSON.stringify([pBranco, pDigitada, pPelaCidade, pOutra]));
      const ctxAntes = Object.assign(ctxReferencia(), { concessionarias: [antiga, outra], localidades: [locM] });
      const rAntes = C.calcular(U.clone(pBranco), ctxAntes);
      S.migrar(16);
      const q1 = S.get('propostas', 'pm1'), q2 = S.get('propostas', 'pm2'), q3 = S.get('propostas', 'pm3'), q4 = S.get('propostas', 'pm4');
      ok('migração v17: proposta com a tarifa em branco recebe as tarifas antigas (B1 0,9762 e Fio B 0,32)', q1.tarifa === 0.9762 && q1.tusdFioB === 0.32 && q1.atualizadoEm > '2026-01-01');
      const ctxDepois = Object.assign(ctxReferencia(), { concessionarias: S.list('concessionarias'), localidades: [locM] });
      const rDepois = C.calcular(U.clone(q1), ctxDepois);
      ok('migração v17: a proposta já feita continua com os mesmos números', Math.abs(rDepois.fin.vpl - rAntes.fin.vpl) < 1e-6 && Math.abs(rDepois.fin.anos[0].contaSem - rAntes.fin.anos[0].contaSem) < 1e-9);
      const rNova = C.calcular(Object.assign(U.clone(pBranco), { tarifa: '', tusdFioB: '' }), ctxDepois);
      perto('migração v17: proposta nova usa a tarifa de 2026', rNova.tarifa, em.tarifas.B1, 1e-9);
      ok('migração v17: tarifa digitada na proposta fica como está', q2.tarifa === '1,05' && q2.tusdFioB === '0,30' && q2.atualizadoEm === '2025-01-01T00:00:00.000Z');
      ok('migração v17: concessionária pela cidade e classe B3 (0,98)', q3.tarifa === 0.98 && q3.tusdFioB === 0.32);
      ok('migração v17: propostas de outra concessionária não mudam', q4.tarifa === '' && q4.tusdFioB === '' && q4.atualizadoEm === '2025-01-01T00:00:00.000Z');
      const comVerde = Object.assign(U.clone(antiga), { verde: { ponta: 2.9, foraPonta: 0.6, demanda: 45 }, tarifaSCEE: 0.85, obs: 'Minha observação' });
      localStorage.setItem('gsp.col.concessionarias', JSON.stringify([comVerde]));
      S.migrar(16);
      const v = S.get('concessionarias', 'energisa-ms');
      ok('migração v17: mantém a verde, a tarifa SCEE e a observação já preenchidas', v.tarifas.B1 === em.tarifas.B1 && v.verde.ponta === 2.9 && v.tarifaSCEE === 0.85 && v.obs === 'Minha observação' && v.azul.demandaPonta === em.azul.demandaPonta);
    } finally {
      chaves.forEach(function (k) { if (guardado[k] == null) localStorage.removeItem('gsp.' + k); else localStorage.setItem('gsp.' + k, guardado[k]); });
    }
    // a tarifa SCEE do cadastro é a da B1: não vale para o grupo A
    const ctxA = ctxReferencia(); ctxA.concessionarias[0].tarifaSCEE = 0.55;
    const rA = C.calcular(Object.assign(propostaReferencia(ctxA), { ligacao: 'tri', modalidade: 'verde', consumoPonta: 1500, consumoForaPonta: 13500, demandaContratada: 60,
      tarifaPonta: 2.6, tarifaForaPonta: 0.52, tarifaDemanda: 38, inversorId: '', nModulos: 40, valorTotal: 120000, ecrModo: 'incluso' }), ctxA);
    ok('ECR no grupo A: não usa a tarifa SCEE da B1 do cadastro (estimativa ou valor da proposta)', rA.ecr && rA.ecr.tarifaSCEE === 0 && rA.alertas.some(function (x) { return /tarifa SCEE estimada/.test(x.msg); }));
    const rB = C.calcular(Object.assign(propostaReferencia(ctxA), { ecrModo: 'incluso' }), ctxA);
    ok('ECR no grupo B: usa a tarifa SCEE do cadastro', rB.ecr && rB.ecr.tarifaSCEE === 0.55);
  })();

  // ---------------------------------------------------------------- ECR: percentual de economia e destaques da proposta (ano de referência)
  (function () {
    const ctxE = ctxReferencia();
    const logo = { w: 1400, h: 752 };
    const pI = Object.assign(propostaReferencia(ctxE), { ecrModo: 'incluso', detalheRegras: 'completo' }); // proposta de 2026, ECR a partir de 2027
    const rI = C.calcular(pI, ctxE), fI = rI.fin, a27 = fI.anos[1];
    ok('ano de referência: proposta de 2026 com o ECR incluído usa 2027, o 1º ano com o encargo', C.anoReferencia(fI) === a27 && a27.ano === 2027 && a27.ecrMes > 0);
    const rN = C.calcular(propostaReferencia(ctxE), ctxE), rC = C.calcular(Object.assign(propostaReferencia(ctxE), { ecrModo: 'comparativo' }), ctxE);
    ok('ano de referência: sem o ECR e só no comparativo, o 1º ano', C.anoReferencia(rN.fin) === rN.fin.anos[0] && C.anoReferencia(rC.fin) === rC.fin.anos[0]);
    const prL = U.clone(ctxE.premissas); prL.ecr = Object.assign({}, prL.ecr, { inicio: 2029 });
    const rL = C.calcular(Object.assign(propostaReferencia(ctxE), { ecrModo: 'incluso', premissas: prL }), ctxE);
    ok('ano de referência: ECR que começa só depois do 2º ano não muda os destaques', C.anoReferencia(rL.fin) === rL.fin.anos[0]);
    const pct27 = Math.round(C.reducaoConta(a27) * 100);
    perto('redução da conta em 2027 com o ECR = 1 − (conta com o sistema ÷ conta sem o sistema)', C.reducaoConta(a27), 1 - (fI.ecr.sem.anos[1].contaCom + a27.ecrMes) / a27.contaSem, 1e-12);
    ok('redução com o ECR menor que sem o ECR', C.reducaoConta(a27) < C.reducaoConta(fI.ecr.sem.anos[1]));
    const tI = (function () { const pt = []; (function andar(nos) { (nos || []).forEach(function (n) { if (n.tipo === 'p') pt.push(n.filhos.filter(function (x) { return x.tipo === 'r'; }).map(function (x) { return x.texto; }).join('')); andar(n.linhas); andar(n.celulas); if (n.tipo !== 'p') andar(n.filhos); }); })(App.Documento.montar(pI, rI, ctxE, ctxE.clientes[0], logo).corpo); return pt; })();
    const tx = tI.join('\n');
    ok('capa com o ECR incluído: percentual de 2027, já com o encargo', tI.indexOf('conta de luz ' + pct27 + '% menor') >= 0 || tI.indexOf('Conta ' + pct27 + '% menor') >= 0, pct27);
    ok('cartão "Conta X% menor" com os valores de 2027 e a menção ao ECR', /em 2027, já com o ECR\./.test(tx) && new RegExp('💰  Conta ' + pct27 + '% menor').test(tx) &&
      tx.indexOf('De ' + U.brl(Math.round(a27.contaSem)).replace(/,00$/, '') + ' para cerca de ' + U.brl(Math.round(a27.contaCom)).replace(/,00$/, '') + ' por mês em 2027') >= 0);
    ok('quadros de "Quanto você economiza" em 2027 com o ECR', tI.indexOf('Conta com energia solar em 2027') >= 0 && tI.indexOf('Conta sem energia solar em 2027') >= 0 && tI.indexOf(U.brl(a27.contaCom)) >= 0 &&
      tI.indexOf(U.brl(a27.economiaMes)) >= 0 && /em 2027 \(\d+% menos\)/.test(tx) && tI.indexOf('por mês, já com o ECR') >= 0);
    ok('cartão de economia e nota da capa em 2027, já com o ECR', tI.indexOf('Economia em 2027') >= 0 && /\*estimativa de 2027, já com o ECR/.test(tx));
    ok('comparativo do ECR com a redução da conta sem × com', tI.indexOf('Redução da conta de luz em 2027') >= 0 && tI.indexOf(Math.round(C.reducaoConta(fI.ecr.sem.anos[1]) * 100) + '%') >= 0 && tI.indexOf(pct27 + '%') >= 0);
    const tN = textoModelo(App.Documento.montar(propostaReferencia(ctxE), rN, ctxE, ctxE.clientes[0], logo));
    const pct26 = Math.round(C.reducaoConta(rN.fin.anos[0]) * 100);
    ok('sem o ECR: capa e quadros continuam no 1º ano', (tN.indexOf('conta de luz ' + pct26 + '% menor') >= 0 || tN.indexOf('Conta ' + pct26 + '% menor') >= 0) && tN.indexOf('Conta hoje') >= 0 && tN.indexOf('Economia no 1º ano') >= 0);
    const tC = textoModelo(App.Documento.montar(Object.assign(propostaReferencia(ctxE), { ecrModo: 'comparativo', detalheRegras: 'completo' }), rC, ctxE, ctxE.clientes[0], logo));
    ok('só o comparativo: destaques no 1º ano, sem o ECR, e a redução sem × com na página do ECR', tC.indexOf('Conta hoje') >= 0 && tC.indexOf('Redução da conta de luz em 2027') >= 0);
    // instalação criada da proposta: a mesma redução prevista
    const inst = App.Instalacao && App.Instalacao.deProposta ? App.Instalacao.deProposta(Object.assign(U.clone(pI), { id: 'p-ecr' }), Object.assign(ctxE, { clientes: ctxE.clientes })) : null;
    ok('instalação: redução prevista e economia do mês iguais às da proposta (2027 com o ECR)', !inst || (inst.reducaoPct === pct27 && Math.abs(inst.economiaMes - U.round(a27.economiaMes, 2)) < 1e-9), inst && { red: inst.reducaoPct, eco: inst.economiaMes });
  })();

  // ---------------------------------------------------------------- controle de injeção (página opcional): menor injeção, menor conta — sem sair da compensação
  (function () {
    const SH = C.SOL_HORAS;
    perto('sol ao longo do dia: as 12 horas somam 100% da geração', SH.horas.reduce(function (a, x) { return a + x.parcela; }, 0), 1, 1e-12);
    ok('sol ao longo do dia: pico entre 11h e 13h; melhor janela 10h–14h e boa 9h–15h', SH.horas.length === 12 && SH.horas[5].parcela === Math.max.apply(null, SH.horas.map(function (x) { return x.parcela; })) &&
      SH.melhor[0] === 10 && SH.melhor[1] === 14 && SH.boa[0] === 9 && SH.boa[1] === 15);
    const ctxO = ctxReferencia();
    const pO = Object.assign(propostaReferencia(ctxO), { ecrModo: 'incluso', otimizacao: 'sim' });
    const rO = C.calcular(pO, ctxO), o = rO.otimizacao;
    ok('controle de injeção: calculado quando escolhido e nulo quando não', !!o && !C.calcular(Object.assign(propostaReferencia(ctxO), { ecrModo: 'incluso' }), ctxO).otimizacao);
    const ref = rO.fin.anos[1];
    const sol = function (id) { return o.solucoes.find(function (x) { return x.id === id; }); };
    const base = sol('base');
    ok('controle de injeção: no ano de referência (2027, com o ECR) e a linha da proposta igual aos números da proposta', o.ano === 2027 && base.contaCom === ref.contaCom &&
      base.investimento === rO.total && Math.abs(base.injetadaMes - ref.injetada / 12) < 1e-9);
    perto('custo da injeção por kWh = Fio B do ano (reajustado com a tarifa) + ECR', o.custoRedekWh, 0.08 * 1.05 * 0.75 + ref.ecrTarifa, 1e-9);
    perto('custo da injeção no mês = Fio B efetivo + ECR', o.custoRedeMes, ref.fioBMes + ref.ecrMes, 1e-9);
    perto('valor do kWh usado na hora = tarifa do ano', o.valor.uso, ref.tarifa, 1e-12);
    perto('valor do kWh injetado = tarifa − Fio B − ECR', o.valor.injetado, ref.tarifa - o.custoRedekWh, 1e-12);
    perto('valor do kWh guardado na bateria = tarifa × eficiência; desgaste = preço ÷ (kWh úteis × ciclos)', o.valor.bateria + o.valor.desgaste, ref.tarifa * 0.92 + 9000 / (5.12 * 0.9 * 6000), 1e-9);
    const g = sol('gestao');
    ok('gestão de cargas (25% da geração comandados): menos injeção e conta menor, com o kit no investimento', g && Math.abs(g.s - 0.75) < 1e-9 && g.injetadaMes < base.injetadaMes &&
      g.contaCom < base.contaCom && g.investimento === rO.total + 1500 && g.extra === 1500 && g.paybackInc != null, g && { s: g.s, inj: g.injetadaMes, inv: g.investimento });
    const oQ = C.calcular(Object.assign(propostaReferencia(ctxO), { ecrModo: 'incluso', otimizacao: 'sim', cargasComandaveis: '3' }), ctxO).otimizacao;
    perto('cargas comandáveis informadas (3 kWh/dia)', oQ.solucoes.find(function (x) { return x.id === 'gestao'; }).s, 0.5 + 3 * (365 / 12) / oQ.geracaoMes, 1e-9);
    const bt = sol('bateria'), gb = sol('gestaoBateria');
    ok('bateria: guarda o excedente — injeção e ECR menores que na proposta', bt && bt.injetadaMes < base.injetadaMes && bt.ecrMes < base.ecrMes && bt.bateria.n >= 1);
    perto('bateria: acréscimo = módulos × preço + kW do inversor × acréscimo do híbrido', bt.extra, bt.bateria.n * 9000 + bt.bateria.kwInversor * 1000, 1e-9);
    ok('gestão + bateria: injeção menor que só com a gestão', gb && gb.injetadaMes < g.injetadaMes && gb.investimento === rO.total + 1500 + gb.bateria.incremento);
    ok('menor injeção: a de menor injeção entre as soluções, perto de zero', o.menor.injetadaMes <= Math.min.apply(null, o.solucoes.map(function (x) { return x.injetadaMes; })) + 1e-9 && o.menor.injetadaMes < 0.2 * base.injetadaMes,
      o.solucoes.map(function (x) { return x.id + ':' + Math.round(x.injetadaMes); }));
    ok('melhor solução: a de maior VPL', o.solucoes.every(function (x) { return o.ideal.vpl >= x.vpl - 1; }) && o.idealId === o.ideal.id);
    ok('motivos: valor do kWh, gestão, bateria e menor injeção (sem repetir os cartões)', /Cada kWh usado na hora abate/.test(o.motivos[0]) && /diminuir o gerador não ajuda/.test(o.motivos[0]) &&
      o.motivos.some(function (m) { return /^Com a gestão de cargas/.test(m); }) && o.motivos.some(function (m) { return /^A bateria de/.test(m); }) && !o.motivos.some(function (m) { return /^Hoje,/.test(m); }));
    const prB = U.clone(ctxO.premissas); prB.otimizacao = Object.assign({}, prB.otimizacao, { bateriaPreco: 300, hibridoPorKw: 0 });
    const oB = C.calcular(Object.assign(propostaReferencia(ctxO), { ecrModo: 'incluso', otimizacao: 'sim', premissas: prB }), ctxO).otimizacao;
    ok('bateria barata: vale a pena e a melhor solução passa a ter bateria', oB.bateriaVale && !!oB.ideal.bateria && oB.motivos.some(function (m) { return /vale a pena/.test(m); }));
    const o10 = C.calcular(Object.assign(propostaReferencia(ctxO), { ecrModo: 'incluso', otimizacao: 'sim', otimBateriaKwh: '10' }), ctxO).otimizacao;
    ok('bateria informada na proposta (10 kWh = 2 módulos de 5,12)', o10.solucoes.find(function (x) { return x.id === 'bateria'; }).bateria.n === 2 && o10.solucoes.find(function (x) { return x.id === 'gestaoBateria'; }).bateria.n === 2);
    const oN = C.calcular(Object.assign(propostaReferencia(ctxO), { otimizacao: 'sim' }), ctxO).otimizacao;
    ok('sem o ECR: só o Fio B no custo da injeção', oN.ecrkWh === 0 && oN.ano === 2026);
    const nova = C.novaProposta(Object.assign(ctxReferencia(), { empresa: D.empresa }));
    ok('novas propostas sem a página (padrão) e sem cargas comandáveis', nova.otimizacao === 'nao' && nova.cargasComandaveis === '');
    const ctxPad = ctxReferencia(); ctxPad.premissas.otimizacao = Object.assign({}, ctxPad.premissas.otimizacao, { padrao: 'sim' });
    igual('controle de injeção: padrão "incluir" nas novas propostas', C.novaProposta(ctxPad).otimizacao, 'sim');
    // documento: duas páginas — os números e a decisão; o dia a dia
    const logo = { w: 1400, h: 752 };
    const tx = textoModelo(App.Documento.montar(pO, rO, ctxO, ctxO.clientes[0], logo)), t = tx.join('\n');
    ok('proposta: "Menor injeção, menor conta de luz" com a injeção, o valor do kWh, as soluções e a melhor', tx.indexOf('Menor injeção, menor conta de luz') >= 0 && tx.indexOf('Injetada na rede') >= 0 &&
      tx.indexOf('Custo da injeção') >= 0 && tx.indexOf('Quanto vale cada kWh em 2027') >= 0 && tx.indexOf('As soluções lado a lado em 2027') >= 0 && tx.indexOf('Injeção/mês') >= 0 &&
      tx.indexOf('★ ' + o.ideal.nome) >= 0 && /A melhor solução para você: /.test(t) && /Conta mínima possível/.test(t) && / — menor injeção$/m.test(t));
    ok('proposta: "Como diminuir a injeção no dia a dia" com os horários, as dicas e a gestão de cargas', tx.indexOf('Como diminuir a injeção no dia a dia') >= 0 &&
      tx.indexOf('Os melhores horários para ligar as cargas') >= 0 && tx.indexOf('12h') >= 0 && /Lavar, passar e louça/.test(t) && tx.indexOf('Gestão de cargas: o sistema decide por você') >= 0);
    const tS = textoModelo(App.Documento.montar(Object.assign(propostaReferencia(ctxO), { ecrModo: 'incluso' }), C.calcular(Object.assign(propostaReferencia(ctxO), { ecrModo: 'incluso' }), ctxO), ctxO, ctxO.clientes[0], logo)).join('\n');
    ok('proposta sem o controle de injeção: sem as páginas', !/Menor injeção, menor conta|Como diminuir a injeção|A melhor solução para você/.test(tS));
  })();

  // ---------------------------------------------------------------- Tarifa Hora Certa (ANEEL, 11/12/2026; NT Conjuntas 14 e 18/2026): postos, compensação, Fio B e ECR por posto, entrada
  (function () {
    const em = D.concessionarias.find(function (c) { return c.id === 'energisa-ms'; });
    const tHC = E.tarifasHoraCerta(em, 'B1');
    ok('Hora Certa: tarifas e componentes da Energisa MS (B1), com a TE Energia e a convencional', tHC.modalidade === 'horacerta' && tHC.ponta === 2.3499 && tHC.inter === 1.5587 &&
      tHC.fp === 1.0066 && tHC.te.p === 493.40 && tHC.teEnergia.p === 425.72 && tHC.teEnergia.fp === 247.51 && tHC.conv === 1.2813 && tHC.fioBPostos.p === 1.1687 &&
      tHC.sceePostos.fp === 0.654 && !tHC.faltando.length);
    ok('Hora Certa: B3 com as próprias tarifas; sem cadastro próprio, usa a Branca', E.tarifasHoraCerta(em, 'B3').ponta === 2.6154 &&
      E.tarifasHoraCerta({ branca: { ponta: 2, intermediario: 1.5, foraPonta: 0.9 } }, 'B1').ponta === 2 && !E.tarifasHoraCerta({ branca: { ponta: 2, intermediario: 1.5, foraPonta: 0.9 } }, 'B1').te);
    const cHC = E.consumoHoraCerta(600, 0.10, 0.07);
    ok('Hora Certa: consumo dividido pelos postos (10% ponta, 7% intermediário)', Math.abs(cHC.p - 60) < 1e-9 && Math.abs(cHC.i - 42) < 1e-9 && Math.abs(cHC.fp - 498) < 1e-9);
    // compensação: próprio posto, depois fora de ponta → ponta → intermediário pela relação da TE Energia; Limite 2 = consumo da rede no mês
    const fP = 247.51 / 425.72;
    const ap = E.aplicar(tHC, { p: 60, i: 42, fp: 100 }, null, { G: 180, s: 0 }, null);
    ok('Hora Certa: o excedente vai para a ponta antes do intermediário, convertido pela TE Energia (0,581)', Math.abs(ap.compPostos.fp - 100) < 1e-9 &&
      Math.abs(ap.compPostos.p - 80 * fP) < 1e-9 && ap.compPostos.i === 0 && Math.abs(ap.c.i - 42) < 1e-9 && Math.abs(ap.creditoSobra) < 1e-9 && Math.abs(ap.compensada - 180) < 1e-9, ap);
    const apL = E.aplicar(tHC, { p: 60, i: 42, fp: 100 }, null, { G: 300, s: 0 }, null);
    ok('Hora Certa: Limite 2 — os kWh compensados, contados na origem, não passam do consumo da rede (202 kWh)', Math.abs(apL.compensada - 202) < 1e-9 &&
      Math.abs(apL.creditoSobra - 98) < 1e-9 && Math.abs(apL.compPostos.p - 102 * fP) < 1e-9 && apL.compPostos.i === 0, apL);
    const apT = E.aplicar(Object.assign({}, tHC, { teEnergia: null }), { p: 60, i: 42, fp: 100 }, null, { G: 180, s: 0 }, null);
    perto('sem a TE Energia: a conversão usa a TE dos postos', apT.compPostos.p, 80 * 309.25 / 493.40, 1e-9);
    const apV = E.aplicar(Object.assign({}, tHC, { te: null, teEnergia: null }), { p: 60, i: 42, fp: 100 }, null, { G: 180, s: 0 }, null);
    perto('sem a TE: a conversão usa as tarifas dos postos', apV.compPostos.p, 80 * 1.0066 / 2.3499, 1e-9);
    const contaHC = E.conta(tHC, ap.c, null, { cosip: 0, disp: 0, compensada: ap.compensada, compPostos: ap.compPostos, fioBPostos: { fp: 0.2, i: 0.5, p: 1 }, ecrPostos: { fp: 0.1, i: 0.2, p: 0.3 } }, D.premissas);
    perto('Hora Certa: Fio B por posto sobre a energia compensada em cada posto', contaHC.fioBCalculado, 100 * 0.2 + 80 * fP * 1, 1e-9);
    perto('Hora Certa: ECR por posto', contaHC.ecr, 100 * 0.1 + 80 * fP * 0.3, 1e-9);
    perto('ECR de um posto = fator × (SCEE − Fio B pago) × reajuste', E.ecrPosto({ fator: 0.524, inicio: 2027 }, 2027, 1.7582, 1.1687, 0.75, 1), 0.524 * (1.7582 - 1.1687 * 0.75), 1e-12);
    perto('Hora Certa sem geração: o maior valor entre o consumo e o custo de disponibilidade pela convencional (REN 1.000, art. 290, § 4º)',
      E.conta(tHC, { p: 5, i: 5, fp: 10 }, null, { cosip: 0, disp: 50 }, D.premissas).total, 50 * 1.2813, 1e-9);
    // a simulação da ANEEL (NT Conjunta 18/2026), tarifas Cemig-D 2026 sem tributos (REH 3.589/2026, componentes dos dados abertos)
    const mwh = function (v) { return v / 1000; };
    const conv = mwh(593.08 + 310.21);
    const tC = { grupo: 'B', modalidade: 'conv', conv: conv, referencia: conv };
    const tH = { grupo: 'B', modalidade: 'horacerta', ponta: mwh(1259.29 + 474.50), inter: mwh(856.15 + 295.27), fp: mwh(453.00 + 295.27), conv: conv,
      te: { fp: 295.27, i: 295.27, p: 474.50 }, teEnergia: { fp: 237.86, i: 237.86, p: 409.11 } };
    tH.referencia = tH.fp;
    const semGD = function (pP, pI) { return E.conta(tH, E.consumoHoraCerta(600, pP, pI), null, { disp: 100, cosip: 0 }, D.premissas).total; };
    ok('ANEEL, 600 kWh sem geração: R$ 542 na convencional; R$ 491 (5% ponta, 5% intermediário), R$ 591 (20% e 10%) e R$ 527 (perfil médio B1)',
      Math.round(E.conta(tC, { p: 0, i: 0, fp: 600 }, null, { disp: 100, cosip: 0 }, D.premissas).total) === 542 && Math.abs(semGD(0.05, 0.05) - 490.62) < 0.01 &&
      Math.round(semGD(0.20, 0.10)) === 591 && Math.round(semGD(0.103, 0.07)) === 527);
    const fb = { fp: mwh(158.23), i: mwh(474.70), p: mwh(791.17) }, fbConv = mwh(268.19);
    const scee = { fp: mwh(453.00 + 30.44), i: mwh(856.15 + 30.44), p: mwh(1259.29 + 30.44) }, sceeConv = mwh(593.08 + 30.44);
    const gd = function (t, pct, comEcr) {
      const c = t.modalidade === 'conv' ? { p: 0, i: 0, fp: 1000 } : { p: 120, i: 70, fp: 810 };
      const a = E.aplicar(t, c, null, { G: 1000, s: 0, postos: { p: 1.3 / 1000, i: 16 / 1000 } }, null);
      const ecr = { fator: 0.524, inicio: 2027, tarifaSCEE: sceeConv };
      const ex = { disp: 100, cosip: 0, compensada: a.compensada, compPostos: a.compPostos, regra: D.premissas.regraDisponibilidade };
      if (t.modalidade === 'conv') { ex.fioBTarifa = fbConv * pct; ex.ecrTarifa = comEcr ? E.ecrTarifa(ecr, 2028, conv, fbConv, pct, 1, 1) : 0; }
      else {
        ex.fioBPostos = { fp: fb.fp * pct, i: fb.i * pct, p: fb.p * pct };
        if (comEcr) ex.ecrPostos = { fp: E.ecrPosto(ecr, 2028, scee.fp, fb.fp, pct, 1, 1), i: E.ecrPosto(ecr, 2028, scee.i, fb.i, pct, 1, 1), p: E.ecrPosto(ecr, 2028, scee.p, fb.p, pct, 1, 1) };
      }
      return { a: a, total: E.conta(t, a.c, null, ex, D.premissas).total };
    };
    const g1 = gd(tH, 0, false);
    ok('ANEEL, Tabela 5 da NT 18 (1.000 kWh da rede, 12% ponta e 7% intermediário): 172,7 kWh do fora de ponta viram 100,4 kWh na ponta; sobram 18,3 kWh e 54 kWh',
      Math.abs(g1.a.compPostos.p - 101.7) < 0.05 && Math.abs(g1.a.c.p - 18.3) < 0.05 && Math.abs(g1.a.c.i - 54) < 1e-9 && Math.abs(g1.a.compensada - 1000) < 1e-9);
    ok('ANEEL, GD I: R$ 93,89 na Hora Certa e R$ 90,33 (custo de disponibilidade) na convencional', Math.abs(g1.total - 93.89) < 0.01 && Math.abs(gd(tC, 0, false).total - 90.33) < 0.01);
    ok('ANEEL, GD II 2026 (60% do Fio B): R$ 161 na convencional e R$ 224 na Hora Certa', Math.round(gd(tC, 0.6, false).total) === 161 && Math.round(gd(tH, 0.6, false).total) === 224);
    ok('ANEEL, GD II 2028 (90% do Fio B e ECR de 52,4%): R$ 442 na convencional e R$ 468 na Hora Certa', Math.round(gd(tC, 0.9, true).total) === 442 && Math.round(gd(tH, 0.9, true).total) === 468);
    // regras de entrada (C.horaCerta com geração e autoconsumo controlados)
    const ctxHC = ctxReferencia();
    ctxHC.concessionarias = [Object.assign(U.clone(em), { id: 'c1' })];
    const prem = ctxHC.premissas;
    const cls = D.CLASSES.find(function (x) { return x.id === 'Residencial B1'; });
    const enq = function (consumo, ger, p0) {
      const r0 = { grupo: 'B', modalidade: { id: 'conv' }, offgridAtivo: false, consumoMedio: consumo, kwp: ger > 0 ? 5 : 0, geracaoAnual: ger * 12, simultaneidade: 0.3 };
      return C.horaCerta(Object.assign({ horaCerta: 'auto', data: '2026-12-14', classe: 'Residencial B1' }, p0 || {}), r0, prem, ctxHC.concessionarias[0], cls, U.anoDe((p0 && p0.data) || '2026-12-14'));
    };
    const e650 = enq(650, 650);
    ok('GD ligada antes do corte, 650 kWh/mês: puxa 455 da rede e injeta 455 → fica na convencional; sem o sistema, 2031', e650.aplicavel && e650.desde === null &&
      e650.desdeSem === 2031 && Math.abs(e650.enquadramento.rede - 455) < 1e-9 && Math.abs(e650.enquadramento.injecao - 455) < 1e-9 && /continua na tarifa convencional/.test(e650.motivo) &&
      e650.conexao === '2027-02-12' && !e650.novaGD, e650);
    const e1200 = enq(1200, 1200);
    ok('GD ligada antes do corte, 1.200 kWh/mês: 840 kWh da rede em 2028 → abril de 2031 (sem o sistema, 2029) e tarifa plana até 2033', e1200.desde === 2031 && e1200.desdeSem === 2029 &&
      e1200.plana && e1200.plana.ate === 2033 && e1200.plana.ateSem === 2031 && Math.abs(e1200.plana.fator - 0.052) < 1e-12 && /energia puxada da rede de 840 kWh\/mês em 2028/.test(e1200.motivo), e1200);
    const e2000 = enq(2000, 2000);
    ok('GD ligada antes do corte, 2.000 kWh/mês: a média de 2026 (antes do sistema) leva à etapa de abril de 2028', e2000.desde === 2028 && e2000.desdeSem === 2028 && e2000.plana.ate === 2030 &&
      /2\.000 kWh\/mês em 2026, antes do sistema/.test(e2000.motivo), e2000);
    const eInj = enq(450, 900);
    ok('injeção maior que o consumo da rede: entra pela energia injetada (630 kWh/mês → 2031); sem o sistema, nunca', eInj.desde === 2031 && eInj.desdeSem === null &&
      /energia injetada de 630 kWh\/mês/.test(eInj.motivo), eInj);
    const eNova = enq(650, 650, { data: '2027-03-01' });
    ok('conexão prevista depois do corte (05/04/2027): entra já, sem tarifa plana; sem o sistema, pela etapa', eNova.novaGD && eNova.desde === 2027 && eNova.desdeSem === 2031 &&
      eNova.conexao === '2027-04-30' && eNova.plana.ate === null && /sem opção de saída nem tarifa plana/.test(eNova.motivo), eNova);
    const eData = enq(650, 650, { data: '2027-03-01', horaCertaConexao: '2027-03-20' });
    ok('a conexão informada na proposta vale sobre o prazo padrão', !eData.novaGD && eData.desde === null && eData.conexao === '2027-03-20');
    const eBaixo = enq(400, 400);
    ok('consumo e injeção abaixo de 500 kWh/mês: adesão voluntária, não considerada', eBaixo && eBaixo.aplicavel === false && /adesão voluntária/.test(eBaixo.info));
    ok('perfil médio da ANEEL por classe (NT 18/2026) e o informado na proposta', e650.perfil.p === 0.103 && e650.perfil.i === 0.07 &&
      enq(650, 650, { classe: 'Rural B2' }).perfil.p === 0.103 &&
      C.horaCerta({ horaCerta: 'sempre', data: '2026-12-14' }, { grupo: 'B', modalidade: { id: 'conv' }, consumoMedio: 650 }, prem, ctxHC.concessionarias[0], D.CLASSES.find(function (x) { return x.id === 'Rural B2'; }), 2026).perfil.p === 0.102 &&
      C.horaCerta({ horaCerta: 'sempre', data: '2026-12-14' }, { grupo: 'B', modalidade: { id: 'conv' }, consumoMedio: 650 }, prem, ctxHC.concessionarias[0], D.CLASSES.find(function (x) { return x.id === 'Comercial B3'; }), 2026).perfil.i === 0.076 &&
      enq(650, 650, { horaCertaPonta: 0.2 }).perfil.p === 0.2);
    // propostas completas
    const pBase = function (x) { return Object.assign(propostaReferencia(ctxHC), { detalheRegras: 'completo' }, x); };
    const hcDe = function (x) { return C.calcular(pBase(x), ctxHC).horaCerta; };
    ok('modos "desde o início", "a partir de um ano" e "não considerar"', hcDe({ horaCerta: 'sempre' }).desde === 2026 && hcDe({ horaCerta: 'ano', horaCertaAno: 2030 }).desde === 2030 &&
      !hcDe({ horaCerta: 'nao' }) && !hcDe({}) && !hcDe({ horaCerta: 'sempre' }).plana);
    ok('Hora Certa só no grupo B convencional', !hcDe({ horaCerta: 'sempre', modalidade: 'verde', ligacao: 'tri', consumoPonta: 1500, consumoForaPonta: 13500, demandaContratada: 60, tarifaPonta: 2.6, tarifaForaPonta: 0.52, tarifaDemanda: 38 }));
    // fluxo
    const rS = C.calcular(pBase({ horaCerta: 'sempre' }), ctxHC), rN = C.calcular(pBase({}), ctxHC);
    const a1 = rS.fin.anos[0], n1 = rN.fin.anos[0];
    ok('fluxo na Hora Certa: sem solar, a conta fica menor que na convencional (10,3% na ponta)', a1.horaCerta && a1.contaSem < n1.contaSem);
    ok('fluxo na Hora Certa: com solar, a conta fica maior (Fio B da ponta e crédito a 0,581) e a economia menor', a1.contaCom > n1.contaCom && a1.economiaMes < n1.economiaMes && a1.compPostos.p > 0);
    ok('comparativo convencional × Hora Certa no 1º ano da Hora Certa', rS.horaCerta.comparativo && rS.horaCerta.comparativo.ano === 2026 && Math.abs(rS.horaCerta.comparativo.conv.contaCom - n1.contaCom) < 1e-9 &&
      rS.horaCerta.comparativo.fin.hc.payback >= rS.horaCerta.comparativo.fin.conv.payback);
    const rA = C.calcular(pBase({ horaCerta: 'auto' }), ctxHC);
    ok('GD antes do corte que fica na convencional: a conta com o sistema não muda; sem o sistema, Hora Certa a partir de 2031', rA.horaCerta.desde === null &&
      rA.fin.anos.every(function (a) { return !a.horaCerta; }) && !rA.fin.anos[4].horaCertaSem && rA.fin.anos[5].horaCertaSem && rA.fin.anos[5].ano === 2031 &&
      Math.abs(rA.fin.anos[5].contaCom - rN.fin.anos[5].contaCom) < 1e-9 && rA.fin.anos[5].contaSem < rN.fin.anos[5].contaSem);
    const rG = C.calcular(pBase({ horaCerta: 'auto', data: '2027-03-01' }), ctxHC), rGc = C.calcular(pBase({ data: '2027-03-01' }), ctxHC);
    ok('nova conexão: conta sem o sistema continua a convencional até a etapa (economia justa)', rG.horaCerta.novaGD && rG.fin.anos[0].horaCerta && !rG.fin.anos[0].horaCertaSem &&
      Math.abs(rG.fin.anos[0].contaSem - rGc.fin.anos[0].contaSem) < 1e-9 && rG.fin.anos[4].horaCertaSem);
    ok('alerta com o motivo e o perfil', rA.alertas.some(function (a) { return /Tarifa Hora Certa: com o sistema, a energia puxada da rede/.test(a.msg) && /10,3% do consumo na ponta/.test(a.msg); }));
    const rAlto = C.calcular(pBase({ horaCerta: 'sempre', horaCertaPonta: 0.63, horaCertaInter: 0.19 }), ctxHC);
    ok('perfil acima de 20% na ponta: aviso para conferir com o cliente (o padrão não avisa)', rAlto.alertas.some(function (a) {
      return a.nivel === 'aviso' && /Hora Certa com 63% do consumo na ponta e 19% no intermediário \(informado na proposta\)/.test(a.msg) && /menos de 3% das unidades passam de 20%/.test(a.msg); }) &&
      !rA.alertas.some(function (a) { return /bem acima do que a ANEEL mediu/.test(a.msg); }) &&
      !C.calcular(pBase({ horaCerta: 'sempre', horaCertaPonta: 0.2 }), ctxHC).alertas.some(function (a) { return /bem acima do que a ANEEL mediu/.test(a.msg); }));
    // tarifa plana temporária: nos anos da janela, a conta mais barata entre a Hora Certa e a convencional + 5,2%
    const pPl = pBase({ horaCerta: 'auto', consumoMedio: 2000, data: '2026-12-14' });
    const rPl = C.calcular(pPl, ctxHC);
    const premSem = U.clone(ctxHC.premissas); premSem.horaCerta = Object.assign({}, premSem.horaCerta, { plana: 0 });
    const rSemPl = C.calcular(Object.assign({}, pPl, { premissas: premSem }), ctxHC);
    const anoDe = function (r, ano) { return r.fin.anos.find(function (a) { return a.ano === ano; }); };
    const janela = [2028, 2029, 2030].map(function (y) { return anoDe(rPl, y); }), depois = anoDe(rPl, 2031);
    ok('tarifa plana temporária: 2.000 kWh/mês entra em 2028 e, até 2030, paga a mais barata entre a Hora Certa e a plana', rPl.horaCerta.desde === 2028 && rPl.horaCerta.plana.ate === 2030 &&
      janela.every(function (a) { return a.horaCerta && a.contaCom <= anoDe(rSemPl, a.ano).contaCom + 1e-9 && a.contaSem <= anoDe(rSemPl, a.ano).contaSem + 1e-9; }) &&
      janela.some(function (a) { return a.plana; }) && !depois.plana && Math.abs(depois.contaCom - anoDe(rSemPl, 2031).contaCom) < 1e-9,
      JSON.stringify({ desde: rPl.horaCerta.desde, plana: rPl.horaCerta.plana, motivo: rPl.horaCerta.motivo, j: janela.map(function (a) { return [a.ano, a.horaCerta, a.plana, a.planaSem, Math.round(a.contaCom), Math.round(anoDe(rSemPl, a.ano).contaCom), Math.round(a.contaSem), Math.round(anoDe(rSemPl, a.ano).contaSem)]; }) }));
    const aPl = janela.find(function (a) { return a.plana; });
    const aConv = C.calcular(Object.assign({}, pPl, { horaCerta: 'nao' }), ctxHC).fin.anos.find(function (a) { return a.ano === aPl.ano; });
    perto('tarifa plana: a conta com o sistema é a convencional + 5,2% (fora a COSIP)', aPl.contaCom - aPl.cosip, (aConv.contaCom - aConv.cosip) * 1.052, 1e-6);
    igual('novas propostas: Hora Certa automática (padrão das premissas)', C.novaProposta(Object.assign(ctxReferencia(), { empresa: D.empresa })).horaCerta, 'auto');
    // controle de injeção na Hora Certa: a bateria vale a tarifa de ponta
    const oHC = C.calcular(pBase({ horaCerta: 'sempre', otimizacao: 'sim' }), ctxHC).otimizacao;
    ok('controle de injeção na Hora Certa: kWh guardado na bateria vale a tarifa de ponta', oHC.valor.bateriaNaPonta && Math.abs(oHC.valor.bateria - 2.3499 * 0.92) < 1e-9);
    // documento
    const logo = { w: 1400, h: 752 };
    const rY = C.calcular(pBase({ horaCerta: 'ano', horaCertaAno: 2031 }), ctxHC);
    const tx = textoModelo(App.Documento.montar(pBase({ horaCerta: 'ano', horaCertaAno: 2031 }), rY, ctxHC, ctxHC.clientes[0], logo)), t = tx.join('\n');
    ok('proposta: página "Tarifa Hora Certa na sua conta" com a entrada, os postos, os créditos (0,581 kWh na ponta) e o comparativo', tx.indexOf('Tarifa Hora Certa na sua conta') >= 0 &&
      tx.indexOf('Para você: a partir de 2031') >= 0 && tx.indexOf('Os horários e as tarifas da Energisa MS') >= 0 && tx.indexOf('Os seus créditos na Hora Certa') >= 0 &&
      tx.indexOf('0,581 kWh') >= 0 && tx.indexOf('O que a Hora Certa muda na sua conta em 2031') >= 0 && tx.indexOf('Como pagar menos na Hora Certa') >= 0 && /Ponta das 18h às 21h/.test(t) &&
      /relação da TE Energia/.test(t) && /custo de disponibilidade pela tarifa convencional/.test(t), tx.filter(function (x) { return /kWh/.test(x); }).slice(0, 8));
    // comparativo: as duas tarifas, a diferença (vermelho = mais caro), a decomposição da conta com o sistema e o porquê
    const cpY = rY.horaCerta.comparativo;
    const reaisT = function (v) { return U.brl(Math.round(v)).replace(/,00$/, ''); };
    ok('proposta: comparativo explicado — colunas, resumo, diferença, decomposição e o porquê', ['Se continuasse a convencional', 'Na Hora Certa (a sua conta)', 'Diferença',
      '– energia que os créditos não cobrem', '– Fio B sobre a energia compensada', '– COSIP (iluminação pública)', 'Economia em 25 anos (soma de todos os anos)'].every(function (x) { return tx.indexOf(x) >= 0; }) &&
      tx.indexOf('+' + reaisT(cpY.hc.contaCom - cpY.conv.contaCom)) >= 0 && tx.indexOf('−' + reaisT(cpY.conv.economiaMes - cpY.hc.economiaMes)) >= 0 &&
      /A sua conta de 2031 nas duas tarifas — se a convencional continuasse e na Hora Certa, a que vale para você/.test(t) && /a com energia solar sobe R\$ [\d.]+ por mês; por isso, a economia cai R\$ [\d.]+, e você economiza R\$ [\d.]+ por mês/.test(t) &&
      /Por que a conta com energia solar sobe: o crédito do dia vale menos à noite \(1 kWh abate 0,581 kWh na ponta\), então mais consumo fica sem compensar \([\d.]+ kWh contra [\d.]+\)/.test(t) &&
      tx.indexOf(reaisT(cpY.hc.contaMin) + ' (' + U.fmt(cpY.hc.kwhNaoCoberto, 0) + ' kWh)') >= 0 && cpY.hc.kwhNaoCoberto > cpY.conv.kwhNaoCoberto &&
      Math.abs(cpY.hc.contaMin + cpY.hc.fioBMes + cpY.hc.ecrMes + cpY.hc.cosip - cpY.hc.contaCom) < 0.01 && Math.abs(cpY.conv.contaMin + cpY.conv.fioBMes + cpY.conv.ecrMes + cpY.conv.cosip - cpY.conv.contaCom) < 0.01,
      tx.filter(function (x) { return /A sua conta de|Diferença|–/.test(x); }).slice(0, 6));
    ok('proposta: legenda dos anos na Hora Certa e consideração', /Anos em roxo: Tarifa Hora Certa \(a partir de 2031\)/.test(t) && /a conta segue a Tarifa Hora Certa \(REN ANEEL 1\.192\/2026\)/.test(t));
    const tA = textoModelo(App.Documento.montar(pBase({ horaCerta: 'auto' }), rA, ctxHC, ctxHC.clientes[0], logo)).join('\n');
    ok('proposta: GD que fica na convencional — a página explica e a consideração cita a Hora Certa sem o sistema', /Para você: a conta com o sistema continua na tarifa convencional/.test(tA) &&
      /sem ele, entraria na Tarifa Hora Certa \(REN ANEEL 1\.192\/2026\) em 2031/.test(tA) && !/Anos em roxo/.test(tA) && !/Os seus créditos na Hora Certa/.test(tA) &&
      /Para a conta continuar na tarifa convencional/.test(tA) && !/Como pagar menos na Hora Certa/.test(tA));
    const tP = textoModelo(App.Documento.montar(pPl, rPl, ctxHC, ctxHC.clientes[0], logo)).join('\n');
    ok('proposta: tarifa plana temporária explicada', /dá para ficar até 3 anos na tarifa plana temporária, 5,2% acima da convencional \(até 2030\) — com e sem o sistema/.test(tP) &&
      /a tarifa plana temporária nos anos em que ela sai mais barata/.test(tP) && /Comparativo no 1º ano depois da tarifa plana temporária/.test(tP));
    const tN = textoModelo(App.Documento.montar(pBase({}), rN, ctxHC, ctxHC.clientes[0], logo)).join('\n');
    ok('proposta sem a Hora Certa: sem a página nem a legenda', !/Tarifa Hora Certa/.test(tN));
    // migrações v18 e v20 não sobrescrevem a Hora Certa cadastrada; a v20 acrescenta a TE Energia
    const S = App.Store, chaves = ['col.concessionarias', 'v', 'config'], guardado = {};
    chaves.forEach(function (k) { guardado[k] = localStorage.getItem('gsp.' + k); });
    try {
      const propria = Object.assign(U.clone(em), { horaCerta: { B1: { ponta: 9, intermediario: 5, foraPonta: 1 } }, horarioPonta: 'Minha ponta', atualizadoEm: '2025-01-01T00:00:00.000Z' });
      localStorage.setItem('gsp.col.concessionarias', JSON.stringify([propria]));
      S.migrar(17);
      const x = S.get('concessionarias', 'energisa-ms');
      ok('migrações v18 e v20: Hora Certa e horário cadastrados ficam; a TE Energia é acrescentada', x.horaCerta.B1.ponta === 9 && x.horarioPonta === 'Minha ponta' &&
        x.horaCerta.teEnergia && x.horaCerta.teEnergia.p === 425.72 && x.atualizadoEm > '2026-01-01' && localStorage.getItem('gsp.v') === '22');
      // v20: premissas de fábrica anteriores passam às da ANEEL; as editadas ficam
      const cfg = JSON.parse(guardado.config || '{}');
      cfg.premissas = Object.assign({}, cfg.premissas || {}, { horaCerta: { padrao: 'auto', corteNovasGD: '2027-03-15', resPonta: 0.10, resInter: 0.07, rurPonta: 0.15, comPonta: 0.08, comInter: 0.07 } });
      localStorage.setItem('gsp.config', JSON.stringify(cfg));
      S.migrar(19);
      const h2 = JSON.parse(localStorage.getItem('gsp.config')).premissas.horaCerta;
      ok('migração v20: corte de 05/04/2027 e perfis médios da ANEEL no lugar dos de fábrica; o editado fica', h2.corteNovasGD === '2027-04-05' && h2.resPonta === 0.103 &&
        h2.comPonta === 0.108 && h2.comInter === 0.076 && h2.rurPonta === 0.15, h2);
    } finally {
      chaves.forEach(function (k) { if (guardado[k] == null) localStorage.removeItem('gsp.' + k); else localStorage.setItem('gsp.' + k, guardado[k]); });
    }
  })();

  // ---------------------------------------------------------------- créditos: quanto vai para cada horário, a sobra e o destino dela; bateria na ponta e no intermediário
  (function () {
    const em = D.concessionarias.find(function (c) { return c.id === 'energisa-ms'; });
    const tHC = E.tarifasHoraCerta(em, 'B1'), fP = 247.51 / 425.72;
    const a1 = E.aplicar(tHC, { p: 60, i: 42, fp: 100 }, null, { G: 180, s: 0 }, null);
    ok('créditos por horário: 100 no fora de ponta e 80 na ponta (abatem 80 × 0,581); a soma é a energia compensada', Math.abs(a1.creditoPostos.fp - 100) < 1e-9 &&
      Math.abs(a1.creditoPostos.p - 80) < 1e-9 && a1.creditoPostos.i === 0 && Math.abs(a1.compPostos.p - 80 * fP) < 1e-9 &&
      Math.abs(a1.creditoPostos.fp + a1.creditoPostos.p + a1.creditoPostos.i - a1.compensada) < 1e-9, a1.creditoPostos);
    const a2 = E.aplicar(tHC, { p: 60, i: 42, fp: 100 }, null, { G: 300, s: 0 }, null);
    ok('créditos por horário com o limite: usa 202 (o consumo da rede) e sobram 98', Math.abs(a2.creditoPostos.fp + a2.creditoPostos.p + a2.creditoPostos.i - 202) < 1e-9 &&
      Math.abs(a2.creditoSobra - 98) < 1e-9);
    const aB = E.aplicar(tHC, { p: 60, i: 42, fp: 400 }, null, { G: 600, s: 0.5 }, { eta: 0.92, descPonta: 60, descInter: 30, descNoite: 0 });
    ok('bateria na Hora Certa: cobre a ponta e depois o intermediário', aB.c.p < 1e-9 && Math.abs(aB.descarga - 90) < 1e-9 && aB.compPostos.i <= 12 + 1e-9);
    // destino da sobra: sistema maior que o consumo (650 kWh/mês)
    const ctx = ctxReferencia();
    ctx.concessionarias = [Object.assign(U.clone(em), { id: 'c1' })];
    const pB = function (x) { return Object.assign(propostaReferencia(ctx), { nModulos: 20, detalheRegras: 'completo' }, x); };
    const rA = C.calcular(pB({}), ctx);
    ok('sobra de créditos todo mês: aviso para destinar a outra unidade ou reduzir o sistema', rA.creditosSobra && rA.creditosSobra.kwh > 100 &&
      rA.alertas.some(function (a) { return a.nivel === 'aviso' && /Sobram [\d.]+ kWh de crédito por mês em 2026/.test(a.msg) && /tendem a expirar/.test(a.msg); }), rA.creditosSobra);
    const rO = C.calcular(pB({ destinoCreditos: 'outra', outraConsumo: 400, outraLigacao: 'bi', outraTarifa: 1.2813 }), ctx);
    const o1 = rO.fin.anos[0], sob = o1.creditoSobraMes, premO = rO.premissas || ctx.premissas;
    // a conta da outra unidade (convencional, bifásica) com e sem os créditos, pelo mesmo motor
    const tCv = { grupo: 'B', modalidade: 'conv', conv: 1.2813, referencia: 1.2813 }, exO = { cosip: 0, disp: 50, regra: premO.regraDisponibilidade };
    const semO = E.conta(tCv, { p: 0, i: 0, fp: 400 }, null, exO, premO);
    const apO = E.aplicar(tCv, { p: 0, i: 0, fp: 400 }, null, { G: sob, s: 0 }, null);
    const comO = E.conta(tCv, apO.c, null, Object.assign({ compensada: apO.compensada, compPostos: apO.compPostos, fioBTarifa: rO.tusdFioB * C.pctFioB(2026, premO), ecrTarifa: 0 }, exO), premO);
    ok('destino outra unidade: a conta dela com e sem os créditos (convencional, 1 por 1, com o mínimo e o Fio B)', Math.abs(o1.creditoOutraMes - Math.min(sob, 400)) < 1e-9 &&
      Math.abs(o1.economiaOutraMes - (semO.total - comO.total)) < 1e-6 && o1.economiaOutraMes > 0 && !o1.outraHC, { sob: sob, outra: o1.creditoOutraMes, eco: o1.economiaOutraMes });
    ok('destino outra unidade: a economia dela entra no fluxo e melhora o retorno', Math.abs(o1.liq - (o1.economiaMes * 12 + o1.economiaOutraMes * 12 + o1.beneficioBackup - o1.extra)) < 1e-6 &&
      rO.fin.vpl > rA.fin.vpl && Math.abs(o1.contaCom - rA.fin.anos[0].contaCom) < 1e-9);
    ok('destino outra unidade pequena: aviso de que o restante acumula', rO.alertas.some(function (a) { return /A outra unidade usa [\d.]+ kWh dos [\d.]+ kWh de crédito que sobram/.test(a.msg); }) ||
      o1.creditoOutraMes >= sob - 1);
    const logo = { w: 1400, h: 752 };
    const tA = textoModelo(App.Documento.montar(pB({}), rA, ctx, ctx.clientes[0], logo)).join('\n');
    ok('proposta: aviso da sobra na página de economia', /Créditos que sobram: [\d.]+ kWh por mês em 2026\. Eles acumulam nesta unidade por até 60 meses/.test(tA));
    const tO = textoModelo(App.Documento.montar(pB({ destinoCreditos: 'outra', outraConsumo: 400, outraLigacao: 'bi', outraTarifa: 1.2813 }), rO, ctx, ctx.clientes[0], logo)).join('\n');
    ok('proposta: a sobra indo para a outra unidade, com a economia lá', /Eles vão para a outra unidade do titular e abatem [\d.]+ kWh lá \(\+ R\$ [\d.]+ por mês[^)]*\)\. Em 25 anos, são mais R\$ [\d.,]+( mil| milhão| milhões)? de economia lá, já somados no retorno do investimento/.test(tO));
    // a outra unidade na Hora Certa: beneficiária de geração nova entra junto; senão, pela etapa do consumo dela
    const rN = C.calcular(pB({ data: '2027-03-01', horaCerta: 'auto', destinoCreditos: 'outra', outraConsumo: 400, outraLigacao: 'bi', outraTarifa: 1.2813 }), ctx);
    const aN = rN.fin.anos.find(function (x) { return x.ano === 2027; });
    ok('outra unidade beneficiária de geração nova: entra na Hora Certa junto (créditos por posto)', rN.horaCerta.novaGD && rN.destinoCreditos.horaCerta &&
      rN.destinoCreditos.horaCerta.desde === 2027 && rN.destinoCreditos.horaCerta.novaGD && aN.outraHC && aN.economiaOutraMes > 0, rN.destinoCreditos.horaCerta);
    const rE = C.calcular(pB({ horaCerta: 'auto', destinoCreditos: 'outra', outraConsumo: 1200, outraLigacao: 'bi', outraTarifa: 1.2813 }), ctx);
    ok('outra unidade de geração já ligada: entra pela etapa do consumo dela (1.200 kWh → 2029)', !rE.horaCerta.novaGD && rE.destinoCreditos.horaCerta && rE.destinoCreditos.horaCerta.desde === 2029 &&
      !rE.fin.anos.find(function (x) { return x.ano === 2028; }).outraHC && rE.fin.anos.find(function (x) { return x.ano === 2029; }).outraHC);
    const tN = textoModelo(App.Documento.montar(pB({ data: '2027-03-01', horaCerta: 'auto', destinoCreditos: 'outra', outraConsumo: 400, outraLigacao: 'bi', outraTarifa: 1.2813 }), rN, ctx, ctx.clientes[0], logo)).join('\n');
    ok('proposta: a outra unidade na Hora Certa por receber créditos de geração nova', /A partir de 2027, a outra unidade também fica na Tarifa Hora Certa \(beneficiária de geração nova\)/.test(tN));
    // ampliação de usina já ligada: não conta como nova geração
    const rAm = C.calcular(pB({ data: '2027-03-01', horaCerta: 'auto', horaCertaAmpliacao: true }), ctx);
    ok('ampliação de usina já conectada depois do corte: não é nova GD (regra da usina existente)', rAm.horaCerta && !rAm.horaCerta.novaGD &&
      /^ampliação de usina já conectada \(não conta como nova geração\)/.test(rAm.horaCerta.motivo), rAm.horaCerta && rAm.horaCerta.motivo);
    // Hora Certa: a tabela "Para onde vão os seus créditos"
    const pY = Object.assign(propostaReferencia(ctx), { horaCerta: 'ano', horaCertaAno: 2031, detalheRegras: 'completo' });
    const rY = C.calcular(pY, ctx), aY = rY.fin.anos.find(function (x) { return x.ano === 2031; });
    const tx = textoModelo(App.Documento.montar(pY, rY, ctx, ctx.clientes[0], logo)), t = tx.join('\n');
    const kq = function (v) { return U.fmt(v || 0, 0) + ' kWh'; };
    ok('proposta: "Para onde vão os seus créditos" com o crédito e o abatimento de cada horário', tx.indexOf('Para onde vão os seus créditos (por mês, em 2031)') >= 0 &&
      tx.indexOf('– na ponta') >= 0 && tx.indexOf(kq(aY.creditoPostos.p)) >= 0 && tx.indexOf(kq(aY.compPostos.p)) >= 0 && tx.indexOf(kq(aY.injetadaMes)) >= 0 &&
      /O total de créditos usado no mês não passa do consumo da rede/.test(t), tx.filter(function (x) { return /– n|Sobra|Créditos gerados/.test(x); }).slice(0, 8));
  })();

  // ---------------------------------------------------------------- revisão do motor: Fio B reajustado, ECR consistente com o Fio B cobrado, ECR por kWh na Hora Certa
  (function () {
    ok('premissa: a TUSD Fio B é reajustada com a tarifa (padrão)', D.premissas.reajustarTusd === true);
    const ctxR = ctxReferencia();
    const rR = C.calcular(Object.assign(propostaReferencia(ctxR), { ecrModo: 'incluso' }), ctxR);
    const a28 = rR.fin.anos[2];
    perto('Fio B de 2028 = TUSD Fio B × reajuste de 2 anos × 90% sobre a energia compensada', a28.fioBCalcMes, a28.compensadaMes * 0.08 * 1.05 * 1.05 * 0.9, 1e-9);
    perto('ECR de 2028 = fator × (tarifa SCEE do ano − Fio B pago no ano)', a28.ecrTarifa, 0.529 * (0.7 * 0.9762 * 1.1025 - 0.08 * 1.1025 * 0.9), 1e-9);
    const prC = U.clone(ctxR.premissas); prC.reajustarTusd = false;
    const rC = C.calcular(Object.assign(propostaReferencia(ctxR), { ecrModo: 'incluso', premissas: prC }), ctxR);
    const c28 = rC.fin.anos[2];
    perto('Fio B congelado (premissa desligada): o ECR desconta o mesmo Fio B cobrado na conta', c28.ecrTarifa, 0.529 * (0.7 * 0.9762 * 1.1025 - 0.08 * 0.9), 1e-9);
    perto('Fio B congelado: Fio B cobrado sem reajuste', c28.fioBCalcMes, c28.compensadaMes * 0.08 * 0.9, 1e-9);
    // Hora Certa: R$/kWh do ECR exibido = ECR do mês ÷ energia compensada (média dos postos)
    const em = D.concessionarias.find(function (c) { return c.id === 'energisa-ms'; });
    const ctxHC = ctxReferencia(); ctxHC.concessionarias = [Object.assign(U.clone(em), { id: 'c1' })];
    const rH = C.calcular(Object.assign(propostaReferencia(ctxHC), { ecrModo: 'incluso', horaCerta: 'sempre' }), ctxHC);
    const h27 = rH.fin.anos[1];
    perto('Hora Certa: ECR por kWh exibido = ECR do mês ÷ energia compensada', h27.ecrTarifa, h27.ecrMes / h27.compensadaMes, 1e-9);
    perto('Hora Certa: a conta do cartão do ECR fecha (fator × benefício × kWh = ECR do mês)', 0.529 * (h27.ecrTarifa / 0.529) * h27.compensadaMes, h27.ecrMes, 1e-9);
    // migração v19: a configuração com o Fio B congelado passa a reajustar
    const S = App.Store, chaves = ['config', 'v'], guardado = {};
    chaves.forEach(function (k) { guardado[k] = localStorage.getItem('gsp.' + k); });
    try {
      const cfg = JSON.parse(guardado.config || '{}');
      cfg.premissas = Object.assign({}, cfg.premissas || {}, { reajustarTusd: false });
      localStorage.setItem('gsp.config', JSON.stringify(cfg));
      S.migrar(18);
      ok('migração v19: configuração com o Fio B congelado passa a reajustar com a tarifa', S.configBruta().premissas.reajustarTusd === true && localStorage.getItem('gsp.v') === '22');
    } finally {
      chaves.forEach(function (k) { if (guardado[k] == null) localStorage.removeItem('gsp.' + k); else localStorage.setItem('gsp.' + k, guardado[k]); });
    }
  })();

  // ---------------------------------------------------------------- auditoria do motor: invariantes de todos os anos (convencional, Hora Certa, ECR, híbrido com bateria)
  (function () {
    const em = D.concessionarias.find(function (c) { return c.id === 'energisa-ms'; });
    const ctxA = ctxReferencia(); ctxA.concessionarias = [Object.assign(U.clone(em), { id: 'c1' })];
    const casos = {
      'on-grid convencional + ECR': Object.assign(propostaReferencia(ctxA), { ecrModo: 'incluso' }),
      'on-grid Hora Certa (etapa) + ECR': Object.assign(propostaReferencia(ctxA), { ecrModo: 'incluso', horaCerta: 'auto' }),
      'on-grid Hora Certa (nova GD) + ECR comparativo': Object.assign(propostaReferencia(ctxA), { ecrModo: 'comparativo', horaCerta: 'auto', data: '2027-04-01' }),
      'híbrido ciclagem + Hora Certa + ECR': Object.assign(propostaReferencia(ctxA), { tipoSistema: 'hibrido', inversorId: null, cargas: U.clone(D.cargasExemplo), autonomiaHoras: 6,
        bateriaId: 'bat-deye-51', usoBateria: 'ciclagem', valorTotal: 32000, kitManual: true, kitValor: 22000, ecrModo: 'incluso', horaCerta: 'sempre' }),
      'híbrido backup + ECR': Object.assign(propostaReferencia(ctxA), { tipoSistema: 'hibrido', inversorId: null, cargas: U.clone(D.cargasExemplo), autonomiaHoras: 6,
        bateriaId: 'bat-deye-51', usoBateria: 'backup', valorTotal: 32000, kitManual: true, kitValor: 22000, ecrModo: 'incluso' })
    };
    Object.keys(casos).forEach(function (nome) {
      const r = C.calcular(casos[nome], ctxA), f = r.fin, hc = r.horaCerta;
      const erros = [];
      f.anos.forEach(function (a) {
        const soma = a.contaMin + a.fioBMes + a.ecrMes + a.cosip + a.demandaCom;
        if (Math.abs(soma - a.contaCom) > 0.01) erros.push(a.ano + ' conta');
        if (Math.abs(a.economiaMes - (a.contaSem - a.contaCom)) > 1e-6) erros.push(a.ano + ' economia');
        if (Math.abs(a.liq - (a.economiaMes * 12 + a.beneficioBackup - a.extra)) > 1e-6) erros.push(a.ano + ' fluxo');
        if (a.horaCerta && !a.plana && hc && (hc.t.teEnergia || hc.t.te)) {
          const te = hc.t.teEnergia || hc.t.te, cp = a.compPostos;
          if (Math.abs(cp.fp + cp.i * te.i / te.fp + cp.p * te.p / te.fp - a.compensadaMes) > 1e-6) erros.push(a.ano + ' créditos');
        }
        if (a.ano < 2027 && a.ecrMes > 0) erros.push(a.ano + ' ECR antes do início');
      });
      ok('auditoria — ' + nome + ': conta, economia, fluxo, créditos e início do ECR fecham em todos os anos', r.fin && !erros.length && r.total > 0, erros.slice(0, 5));
    });
    // controle de injeção com Hora Certa e ECR: as soluções usam o mesmo motor (a linha da proposta = a proposta)
    const rO = C.calcular(Object.assign(propostaReferencia(ctxA), { ecrModo: 'incluso', horaCerta: 'sempre', otimizacao: 'sim' }), ctxA);
    const ref = C.anoReferencia(rO.fin);
    ok('auditoria — controle de injeção na Hora Certa: a linha da proposta repete a conta e a economia do ano de referência', rO.otimizacao &&
      Math.abs(rO.otimizacao.solucoes[0].contaCom - ref.contaCom) < 1e-9 && Math.abs(rO.otimizacao.solucoes[0].economiaMes - ref.economiaMes) < 1e-9);
  })();

  // ---------------------------------------------------------------- revisão de dezembro/2026: fator do ECR de 2027, Limite 1 da compensação e casos de referência
  (function () {
    const prem = D.premissas, FE = prem.ecr.fator;
    ok('ECR: fator de fábrica = 52,9%, o aprovado pela ANEEL para a MMGD em 2027', FE === 0.529 && /REH 3\.624\/2026/.test(prem.ecr.fonte));
    // Cemig B1 e Light, sem tributos: contas publicadas pela Energês (75% do Fio B de 2027 e fator de 52,9%)
    const ecr = function (scee, fioB) { return E.ecrTarifa({ fator: 0.529, inicio: 2027, tarifaSCEE: scee }, 2027, 0, fioB, 0.75, 1, 1); };
    perto('Energês, Cemig convencional: ECR de R$ 223,44 em 1.000 kWh compensados', 1000 * ecr(0.59308 + 0.03044, 0.26819), 223.44, 0.01);
    perto('Energês, Cemig convencional: R$ 111,72 em 500 kWh', 500 * ecr(0.59308 + 0.03044, 0.26819), 111.72, 0.01);
    perto('Energês, Light convencional: R$ 247,39 em 1.000 kWh', 1000 * ecr(0.63667, 0.22535), 247.39, 0.02);
    const cfgP = { fator: 0.529, inicio: 2027 }, fbC = { fp: 0.15823, i: 0.47470, p: 0.79117 }, scC = { fp: 0.48344, i: 0.88659, p: 1.28973 };
    const eP = { fp: E.ecrPosto(cfgP, 2027, scC.fp, fbC.fp, 0.75, 1, 1), i: E.ecrPosto(cfgP, 2027, scC.i, fbC.i, 0.75, 1, 1), p: E.ecrPosto(cfgP, 2027, scC.p, fbC.p, 0.75, 1, 1) };
    const fb75 = { fp: fbC.fp * 0.75, i: fbC.i * 0.75, p: fbC.p * 0.75 };
    const tCe = { grupo: 'B', modalidade: 'horacerta', ponta: 1.73379, inter: 1.15142, fp: 0.74827, conv: 0.90329, referencia: 0.74827 };
    const cE = E.conta(tCe, { p: 0, i: 0, fp: 0 }, null, { disp: 100, cosip: 0, compensada: 1000, compPostos: { fp: 800, i: 50, p: 150 }, fioBPostos: fb75, ecrPostos: eP }, prem);
    ok('Energês, Cemig na Hora Certa (800, 50 e 150 kWh): Fio B de R$ 201,75, ECR de R$ 223,66 e total de R$ 425,41', Math.abs(cE.fioBCalculado - 201.75) < 0.02 &&
      Math.abs(cE.ecr - 223.66) < 0.02 && Math.abs(cE.total - 425.41) < 0.03, [cE.fioBCalculado, cE.ecr, cE.total]);

    // Limite 1 com as tarifas da Energisa MS (sem tributos): 300 kWh da rede, trifásico (100 kWh)
    const C0 = 0.9866, P = 0.34613 * 0.75, EC = ecr(0.66201 + 0.0378, 0.34613);
    const tEm = { grupo: 'B', modalidade: 'conv', conv: C0, referencia: C0 };
    const roda = function (kwh, inj, comEcr, regra) {
      const ap = E.aplicar(tEm, { p: 0, i: 0, fp: kwh }, null, { G: inj, s: 0 }, null);
      const ct = E.contaCompensada(tEm, ap, { disp: 100, cosip: 0, fioBTarifa: P, ecrTarifa: comEcr ? EC : 0, regra: regra || 'maior' }, prem);
      return { ap: ap, ct: ct };
    };
    const x300 = 200 * C0 / (C0 - P), a = roda(300, 320, true), s0 = roda(300, 320, false);
    perto('Limite 1: compensa (consumo − disponibilidade) × tarifa ÷ (tarifa − Fio B)', a.ap.compensada, x300, 1e-9);
    perto('Limite 1: o restante fica como crédito (nada se perde)', a.ap.compensada + a.ap.creditoSobra, 320, 1e-9);
    perto('Limite 1: conta = custo de disponibilidade + ECR da energia compensada (art. 310-A, § 3º)', a.ct.total, 100 * C0 + x300 * EC, 1e-9);
    ok('Limite 1: sem o ECR a conta não muda (custo de disponibilidade) e o mínimo é indicado', Math.abs(s0.ct.total - 100 * C0) < 1e-9 && s0.ct.minimo && a.ct.minimo && s0.ct.kwhFaturado === 100);
    const g = roda(900, 900, true);
    ok('Limite 1: com o Fio B acima do mínimo, compensa tudo como antes', g.ap.compensada === 900 && g.ap.creditoSobra === 0 && g.ap.semLimite === undefined && !g.ct.minimo &&
      Math.abs(g.ct.total - 900 * (P + EC)) < 1e-9);
    const q = roda(80, 200, true);
    ok('Limite 1: consumo abaixo da disponibilidade não compensa nada nem paga ECR', q.ap.compensada < 1e-9 && Math.abs(q.ap.creditoSobra - 200) < 1e-9 && Math.abs(q.ct.total - 100 * C0) < 1e-9);
    const d = roda(300, 320, true, 'disponibilidade');
    perto('regra "disponibilidade + Fio B": o ECR incide só sobre os 200 kWh que passam da disponibilidade', d.ct.total, 100 * C0 + 200 * (P + EC), 1e-9);
    // Hora Certa: desfaz na ordem inversa da compensação e a conta fecha no custo de disponibilidade pela convencional
    const em = D.concessionarias.find(function (c) { return c.id === 'energisa-ms'; });
    const tH = E.tarifasHoraCerta(em, 'B1'), pf = function (v) { return { fp: v.fp * 0.75, i: v.i * 0.75, p: v.p * 0.75 }; };
    const rodaH = function (kwh, G, k) {
      const ap = E.aplicar(tH, E.consumoHoraCerta(kwh, 0.103, 0.07), null, { G: G, s: 0 }, null), antes = U.clone(ap.compPostos);
      const e1 = {}; ['fp', 'i', 'p'].forEach(function (x) { e1[x] = E.ecrPosto(cfgP, 2027, tH.sceePostos[x], tH.fioBPostos[x], 0.75, 1, 1) * k; });
      const ex = { disp: 100, cosip: 0, fioBPostos: pf(tH.fioBPostos), ecrPostos: e1, regra: 'maior' };
      return { ap: ap, antes: antes, ct: E.contaCompensada(tH, ap, ex, prem) };
    };
    const h1 = rodaH(250, 400, 1), h0 = rodaH(250, 400, 0);
    ok('Limite 1 na Hora Certa: a conta sem o ECR é o custo de disponibilidade pela convencional, e o intermediário e a ponta são os primeiros a deixar de compensar',
      Math.abs(h0.ct.total - 100 * tH.conv) < 1e-9 && h1.ct.minimo && h1.ap.compPostos.i <= h1.antes.i && h1.ap.compPostos.fp <= h1.antes.fp &&
      (h1.ap.compPostos.fp === h1.antes.fp || h1.ap.compPostos.p < 1e-9), [h1.antes, h1.ap.compPostos]);
    perto('Limite 1 na Hora Certa: créditos usados + guardados = injetado', h1.ap.compensada + h1.ap.creditoSobra, 400, 1e-9);
    perto('Limite 1 na Hora Certa: créditos por posto somam a energia compensada', h1.ap.creditoPostos.fp + h1.ap.creditoPostos.i + h1.ap.creditoPostos.p, h1.ap.compensada, 1e-9);

    // proposta: aviso do fator da prévia nas propostas já feitas e fonte que acompanha a troca do fator
    const PREVIA = 'prévia da ANEEL para 2027 (NT 192/2026)';
    const comFator = function (f) {
      const cx = ctxReferencia(), pr = U.clone(cx.premissas); pr.ecr = Object.assign({}, pr.ecr, { fator: f, fonte: PREVIA });
      return C.calcular(Object.assign(propostaReferencia(cx), { ecrModo: 'incluso', premissas: pr }), cx);
    };
    const rP = comFator(0.524), rN = comFator(0.529), avisoP = function (r) { return r.alertas.some(function (x) { return /fator da prévia \(52,4%\)\. A ANEEL aprovou 52,9%/.test(x.msg); }); };
    ok('ECR: proposta com o fator da prévia mantém os números e avisa; com o fator trocado, a fonte acompanha', rP.fin.ecr.fator === 0.524 && avisoP(rP) && !avisoP(rN) && rN.ecr.fonte === prem.ecr.fonte);

    // migração v21
    const S = App.Store, velho = localStorage.getItem('gsp.config'), vv = localStorage.getItem('gsp.v');
    try {
      const mig = function (e) {
        const cfg = JSON.parse(velho || '{}'); cfg.premissas = Object.assign({}, cfg.premissas || {}, { ecr: e });
        localStorage.setItem('gsp.config', JSON.stringify(cfg)); S.migrar(20);
        return S.configBruta().premissas.ecr;
      };
      const m1 = mig({ padrao: 'incluso', fator: 0.524, inicio: 2027, parcelaSCEE: 0.7, fonte: PREVIA }), m2 = mig({ padrao: 'nao', fator: 0.45, inicio: 2027, parcelaSCEE: 0.7, fonte: PREVIA });
      ok('migração v21: o fator da prévia passa a 52,9% com a nova fonte, sem mexer na escolha; o fator editado fica', m1.fator === 0.529 && m1.fonte === prem.ecr.fonte && m1.padrao === 'incluso' &&
        m2.fator === 0.45 && m2.fonte === PREVIA);
    } finally {
      if (velho == null) localStorage.removeItem('gsp.config'); else localStorage.setItem('gsp.config', velho);
      if (vv == null) localStorage.removeItem('gsp.v'); else localStorage.setItem('gsp.v', vv);
    }
  })();

  // ---------------------------------------------------------------- ECR e Hora Certa resumidos na proposta (padrão): dois quadros curtos, sem as páginas detalhadas
  (function () {
    const em = D.concessionarias.find(function (c) { return c.id === 'energisa-ms'; }), logo = { w: 1400, h: 752 };
    const cx = ctxReferencia(); cx.concessionarias = [Object.assign(U.clone(em), { id: 'c1' })];
    const texto = function (x) {
      const pr = Object.assign(propostaReferencia(cx), x), r = C.calcular(pr, cx);
      return { r: r, t: textoModelo(App.Documento.montar(pr, r, cx, cx.clientes[0], logo)).join('\n') };
    };
    const re = function (v) { return U.brl(Math.round(v)).replace(/,00$/, ''); };
    const DET = /O ECR na sua conta|Benefício por kWh|Tarifa Hora Certa na sua conta|Os seus créditos na Hora Certa|Para onde vão os seus créditos|O que a Hora Certa muda|VPL em 25 anos\n|veja adiante|TE Energia/;
    const a = texto({ ecrModo: 'incluso', horaCerta: 'ano', horaCertaAno: 2031 });
    ok('resumo: um quadro para o ECR e outro para a Hora Certa, sem as páginas detalhadas', /O que é o ECR\?/.test(a.t) && /O que é a Tarifa Hora Certa\?/.test(a.t) && !DET.test(a.t), (a.t.match(DET) || [''])[0]);
    ok('resumo: o quadro do ECR traz o valor do mês no 1º ano com o encargo', a.t.indexOf('Na sua conta: cerca de ' + re(a.r.fin.ecr.primeiro.ecrMes) + ' por mês em 2027, já incluídos nesta proposta') >= 0);
    const cH = a.r.horaCerta.comparativo, dH = cH.hc.economiaMes - cH.conv.economiaMes;
    ok('resumo: o quadro da Hora Certa diz quando entra e quanto muda a economia', /A partir de 2031, a energia da rede custa mais por 3 horas/.test(a.t) &&
      a.t.indexOf('cerca de ' + re(Math.abs(dH)) + ' por mês ' + (dH < 0 ? 'menor' : 'maior') + ' em ' + cH.ano) >= 0, [dH, cH.ano]);
    ok('resumo: uma consideração só, com o fator, as resoluções e a ressalva', (a.t.match(/As contas do ECR \(REN ANEEL 1\.176\/2026\) e da Tarifa Hora Certa \(REN ANEEL 1\.192\/2026\) seguem as regras atuais, com o fator de 52,9%/g) || []).length === 1 &&
      /mas não o preço, os equipamentos nem as garantias desta proposta/.test(a.t) && !/foi calculado com o fator de/.test(a.t));
    const b = texto({ ecrModo: 'incluso', horaCerta: 'ano', horaCertaAno: 2031, detalheRegras: 'completo' });
    ok('resumo × detalhado: os mesmos números; o detalhado mantém as páginas e não repete os quadros', b.r.fin.vpl === a.r.fin.vpl && /O ECR na sua conta/.test(b.t) && /Tarifa Hora Certa na sua conta/.test(b.t) && !/O que é o ECR\?/.test(b.t));
    const c = texto({ ecrModo: 'comparativo', horaCerta: 'nao' }), pC = c.r.fin.ecr.primeiro;
    ok('resumo: "só o comparativo" mostra a economia sem e com o ECR em uma frase', c.t.indexOf('passaria de ' + re(c.r.fin.ecr.sem.anos[pC.n - 1].economiaMes) + ' para ' + re(c.r.fin.ecr.com.anos[pC.n - 1].economiaMes) + ' por mês') >= 0 &&
      !/Tarifa Hora Certa/.test(c.t) && !DET.test(c.t));
    const o = texto({ ecrModo: 'incluso', horaCerta: 'nao', nModulos: 20, destinoCreditos: 'outra', outraConsumo: 150, outraLigacao: 'mono', outraTarifa: 1.2813 }), cS = o.r.creditosSobra;
    ok('resumo: créditos que vão para a outra unidade em uma linha, com o que ela usa de fato', cS && cS.outra > 0.5 && cS.outra < cS.kwh && o.t.indexOf('Créditos que sobram: ' + U.fmt(cS.kwh, 0) +
      ' kWh por mês em ' + cS.ano + '; a outra unidade do titular usa ' + U.fmt(cS.outra, 0) + ' kWh: + ' + re(cS.economiaOutra) + ' por mês lá') >= 0);
    const d = texto({ ecrModo: 'nao', horaCerta: 'nao' });
    ok('resumo: sem o ECR e sem a Hora Certa, a proposta não os menciona', !/ECR|Hora Certa/.test(d.t));
  })();

  // ---------------------------------------------------------------- telhado em 3D: motor de sombreamento e estudo da proposta
  const SB = App.Sombra, TL = App.Telhado;
  const COR = TL.CIDADES[0], LOC3 = { lat: COR.lat, lon: COR.lon, fuso: -4, ghi: COR.ghi, dif: COR.dif, cidade: 'Corumbá', uf: 'MS' };
  const soma3 = function (l) { return l.reduce(function (a, b) { return a + b; }, 0); };
  const plano3 = function (x) { return Object.assign({ tipo: 'duas', comp: 14, larg: 11.2, beiral: 3, inc: 17, az: 0, platibanda: 0 }, x); };
  const MOD3 = { wp: 625, comp: 2.382, larg: 1.134 };
  /** Roda o estudo (as três partes, ou só a 1ª com o.leve) de um telhado e devolve o estudo pronto para a proposta. */
  function estudo3(x, n, o) {
    o = o || {};
    const e = Object.assign({ v: 1, tel: plano3(), obs: [], mont: { paisagem: false, incLaje: 10, passo: 0 }, arr: 'bloco', chaves: null, medido: true, local: LOC3 }, x);
    const c = TL.montar(e, MOD3), partes = [];
    if (o.leve) {
      const ids = TL.escolher(e, c, n);
      partes.push({ parte: 1, ids: ids, base: SB.referencia(LOC3), r: SB.simular({ local: LOC3, mods: ids.map(function (i) { return c.pos[i]; }), solidos: c.sol, entreFilas: c.fil, passo: 30, salto: 4 }) });
    } else SB.trabalho(TL.pedido(e, c, { ids: TL.escolher(e, c, n), n: n, micro: o.micro, por: o.por }), function (m) { partes.push(m); });
    e.chaves = partes[0].ids.map(function (i) { return TL.chave(c.pos[i]); });
    e.res = TL.resumir(partes, { mod: MOD3, por: o.por });
    return { e: e, c: c, partes: partes, t: partes[0].r.total };
  }
  (function () {
    // posição do sol: referência do SPA (NREL) pela biblioteca pvlib, ano de 2027: [lat, lon, fuso, dia do ano, hora, altura, azimute]
    const ref = [[-19.01, -57.65, -4, 172, 9, 30.256, 46.526], [-19.01, -57.65, -4, 355, 15.5, 38.535, 254.728], [-23.55, -46.63, -3, 266, 12, 66.593, 359.314],
      [-30.03, -51.23, -3, 20, 17, 30.139, 262.995], [-3.72, -38.54, -3, 100, 8, 34.994, 77.596], [2.82, -60.67, -4, 355, 11, 59.87, 151.428]];
    let pior = 0;
    ref.forEach(function (x) {
      const q = SB.sol({ lat: x[0], lon: x[1], fuso: x[2] }, x[3], x[4]), daz = Math.abs(((q.az - x[6] + 540) % 360) - 180) * Math.cos(x[5] * Math.PI / 180);
      pior = Math.max(pior, Math.abs(q.alt - x[5]), daz);
    });
    ok('sombra: posição do sol a menos de 0,03° da referência (SPA/pvlib) em 6 lugares e datas', pior < 0.03, pior.toFixed(4) + '°');
    const jun = SB.nascerPor(LOC3, 172), dez = SB.nascerPor(LOC3, 355);
    ok('sombra: em Corumbá o dia de junho tem 10h56 e o de dezembro 13h09 (geométrico)', Math.abs(jun.por - jun.nascer - 10.87) < 0.05 && Math.abs(dez.por - dez.nascer - 13.13) < 0.05, [jun.por - jun.nascer, dez.por - dez.nascer].join(' | '));
    const A = SB.ano(LOC3, 30, 1);
    ok('sombra: a irradiação de cada mês soma a média mensal × dias', A.horizontal.every(function (x, i) { return Math.abs(x - LOC3.ghi[i] * SB.DIAS[i]) < 1e-6; }), Array.from(A.horizontal).map(U.round).join(' '));
    // módulo na horizontal, sem nada em volta: recebe o mesmo que o plano horizontal
    const deitado = { w: 1.134, h: 2.382, c: [0, 0.5, 0], u: [0.567, 0, 0], v: [0, 0, 1.191], n: [0, 1, 0], s: [1, 0, 0], t: [0, 0, 1], inc: 0, agua: 0 };
    const h0 = SB.simular({ local: LOC3, mods: [deitado], solidos: [], passo: 30, salto: 1 }).total;
    ok('sombra: módulo na horizontal e sem obstáculos recebe a irradiação horizontal', Math.abs(h0.livre / h0.horizontal - 1) < 1e-6 && Math.abs(h0.string / h0.livre - 1) < 1e-9, h0.livre + ' | ' + h0.horizontal);
    // sombra de um prédio de 10 m ao meio-dia solar de 21 de junho: comprimento = altura ÷ tan(altura do sol)
    const T0 = plano3({ tipo: 'solo', comp: 60, larg: 60, beiral: 0 }), ag0 = SB.aguas(T0), pr0 = SB.solidos([{ id: 'x', tipo: 'predio', u: 0, v: 5, larg: 40, prof: 2, alt: 10 }], T0, ag0);
    const s0 = SB.sol(LOC3, 172, jun.meio), alcance = 10 / Math.tan(s0.alt * Math.PI / 180), em = function (z) { return Object.assign({}, deitado, { c: [0, 0.001, z] }); };
    const z0 = -4 + alcance, inst = SB.instante([em(z0 - 1.5), em(z0 + 1.5)], pr0, false, s0);
    ok('sombra: a sombra do prédio termina onde a geometria manda (altura ÷ tangente do sol)', Math.abs(s0.alt - 47.56) < 0.05 && inst[0] > 0.99 && inst[1] < 0.01, [s0.alt, alcance, inst].join(' | '));
    // fileiras compridas, com o sol de frente na altura A: parte coberta = 1 − (passo ÷ comprimento) × sen A ÷ sen(A + inclinação)
    const TS = plano3({ tipo: 'solo', comp: 40, larg: 12, beiral: 0 }), agS = SB.aguas(TS), passoS = 2.9, incS = 20, psS = SB.posicoes(TS, agS, Object.assign({ incLaje: incS, passoLaje: passoS, lat: -19 }, MOD3), []);
    const RD = Math.PI / 180, frente = function (alt, az) { return { x: Math.sin((az || 0) * RD) * Math.cos(alt * RD), y: Math.sin(alt * RD), z: -Math.cos((az || 0) * RD) * Math.cos(alt * RD) }; };
    const meioS = psS.filter(function (q) { return q.fila === 0 && Math.abs(q.col - (q.cols - 1) / 2) < 1; })[0], dif = [6, 9, 12, 16, 30].map(function (alt) {
      const v = SB.instante(psS, [], true, frente(alt))[psS.indexOf(meioS)], esperado = Math.max(0, 1 - passoS / MOD3.comp * Math.sin(alt * RD) / Math.sin((alt + incS) * RD));
      return Math.abs(v - esperado);
    });
    ok('sombra: a sombra de uma fileira na outra segue a geometria das fileiras (dentro de meio ponto da malha)', psS.length > 90 && dif.every(function (x) { return x <= 1 / 16 + 0.01; }), dif.map(function (x) { return x.toFixed(3); }).join(' '));
    // a conta direta das fileiras contra a força bruta (raio de cada ponto contra cada módulo), em pé e deitado, com o sol em várias posições
    const bruta = function (mods, d) {
      return mods.map(function (m, a) {
        let c = 0;
        for (let j = 0; j < SB.NY; j++) for (let i = 0; i < SB.NX; i++) {
          const x = (i + 0.5) / SB.NX * 2 - 1, y = (j + 0.5) / SB.NY * 2 - 1, q = [0, 1, 2].map(function (k) { return m.c[k] + m.u[k] * x + m.v[k] * y + m.n[k] * 0.02; }), D = [d.x, d.y, d.z];
          c += mods.some(function (o, b) {
            const e = function (u, v) { return u[0] * v[0] + u[1] * v[1] + u[2] * v[2]; }, r = [0, 1, 2].map(function (k) { return q[k] - o.c[k]; }), t = -e(r, o.n) / e(D, o.n);
            if (a === b || t < 0.02) return false;
            const h = r.map(function (z, k) { return z + t * D[k]; });
            return Math.abs(e(h, o.u)) < e(o.u, o.u) && Math.abs(e(h, o.v)) < e(o.v, o.v);
          }) ? 1 : 0;
        }
        return c / (SB.NX * SB.NY);
      });
    };
    let piorF = 0, comSombra = 0;
    [[false, 2.7, 15, 25], [true, 1.4, 340, 30]].forEach(function (x) {
      const T1 = plano3({ tipo: 'laje', comp: 9, larg: 8, az: x[2] }), ps = SB.posicoes(T1, SB.aguas(T1), Object.assign({ incLaje: x[3], passoLaje: x[1], paisagem: x[0], lat: -19 }, MOD3), []);
      [[8, 350], [12, 60], [20, 300], [25, 15], [40, 0]].forEach(function (s) {
        const d = frente(s[0], s[1]), v = SB.instante(ps, [], true, d), w = bruta(ps, d);
        v.forEach(function (y, k) { piorF = Math.max(piorF, Math.abs(y - w[k])); if (w[k]) comSombra++; });
      });
    });
    ok('sombra: a conta direta das fileiras é igual à força bruta', piorF < 1e-12 && comSombra > 20, piorF + ' | ' + comSombra);
    // mureta: alcança (altura acima do ponto) ÷ tangente do sol; um palmo além, nada
    const TL1 = plano3({ tipo: 'laje', comp: 20, larg: 20, beiral: 3, platibanda: 1 }), agL = SB.aguas(TL1), mur = SB.solidos([], TL1, agL), plana = function (v) { const q = SB.noTerreno(TL1, 0, v); return Object.assign({}, deitado, { c: [q.x, 3.3, q.z], h: 0.4, v: [0, 0, 0.2] }); };
    const s45 = frente(35), alcL = (4 - 3.32) / Math.tan(35 * RD), mu = SB.instante([plana(9.85 - alcL + 0.3), plana(9.85 - alcL - 0.3)], mur, false, s45);
    ok('sombra: a mureta da laje cobre só até onde a altura dela alcança', mu[0] === 1 && mu[1] === 0, alcL + ' | ' + mu.join(' '));
  })();

  (function () {
    const LEVE = { leve: true }, livre = estudo3({ tel: plano3({ inc: 19.01 }) }, 10, LEVE), arv = [{ id: 'a', tipo: 'arvore', u: 4.6, v: 8.4, alt: 8, copa: 5.4, dens: 0.9 }, { id: 'p', tipo: 'predio', u: -13.5, v: 0, larg: 6.5, prof: 9, alt: 6 }];
    const f = TL.contas(livre.e.res, { micro: false, pr: 0.8, sombraPR: 0.03 });
    ok('telhado: inclinado pela latitude e para o norte, sem sombra, o fator é 1 (a inclinação do HSP não conta duas vezes)', Math.abs(f.fator - 1) < 0.004 && f.perda < 0.001, f.fator + ' | ' + f.perda);
    const hz = TL.contas(livre.e.res, { micro: false, pr: 0.8, sombraPR: 0.03, plano: 'horizontal' });
    ok('telhado: com o HSP medido na horizontal, o ganho da inclinação entra', hz.fator > 1.03 && hz.fator < 1.06, String(hz.fator));
    perto('telhado: a sombra já incluída (3%) sai do PR de 80%', f.prSemSombra, 0.8 / 0.97, 1e-9);
    const sul = estudo3({ tel: plano3({ az: 180 }) }, 10, LEVE), leste = estudo3({ tel: plano3({ az: 90 }) }, 10, LEVE);
    ok('telhado: a água sul gera menos que a leste, e a leste menos que a norte', sul.t.livre < leste.t.livre && leste.t.livre < livre.t.livre, [sul.t.livre, leste.t.livre, livre.t.livre].join(' < '));
    const b = estudo3({ obs: arv }, 10), m = estudo3({ obs: arv, arr: 'melhor' }, 10), c = function (x, micro) { return TL.contas(x.e.res, { micro: micro, pr: 0.8, sombraPR: 0.03 }); };
    ok('telhado: string ≤ microinversor ≤ luz ≤ sem sombra', b.t.string < b.t.micro && b.t.micro <= b.t.luz && b.t.luz < b.t.livre, [b.t.string, b.t.micro, b.t.luz, b.t.livre].join(' | '));
    ok('telhado: o melhor lugar gera mais que o bloco no meio e guarda a comparação', m.t.string > b.t.string * 1.01 && Math.abs(c(m).outra - c(b).fator) < 1e-9 && Math.abs(c(b).outra - c(m).fator) < 1e-9, [m.t.string, b.t.string].join(' | '));
    const cul = TL.culpados(b.e, false);
    ok('telhado: aponta a árvore como a maior causa e a hora em que ela pega', cul.obst[0].tipo === 'arvore' && cul.obst[0].frac > cul.obst[1].frac && /manhã/.test(cul.obst[0].hora), JSON.stringify(cul));
    ok('telhado: a frase da proposta diz de onde vem a perda, pelo ponto cardeal', /^A maior perda vem da árvore a nordeste da casa, pela manhã\. Se ela crescer/.test(TL.frase(b.e, false)), TL.frase(b.e, false));
    ok('telhado: sem obstáculos, a frase diz que quase não há sombra', /^O telhado quase não recebe sombra/.test(TL.frase(livre.e, false)));
    const laje = estudo3({ tel: plano3({ tipo: 'laje', platibanda: 1.2, comp: 10, larg: 9 }), mont: { incLaje: 25, passo: 0.1 } }, 12);
    ok('telhado: na laje, a mureta e as fileiras juntas demais fazem sombra', c(laje).perda > 0.01 && /da sombra de uma fileira de módulos na outra e da mureta da laje/.test(TL.frase(laje.e, false)), c(laje).perda + ' ' + TL.frase(laje.e, false));
    const HR = function (o) { const l = Array(24).fill(0); Object.keys(o).forEach(function (h) { l[h] = o[h]; }); return TL.periodo(l); };
    ok('telhado: parte do dia em que a sombra pega', HR({ 7: 5, 8: 3, 12: 2 }) === 'no começo da manhã' && HR({ 9: 5, 10: 3, 15: 2 }) === 'pela manhã' && HR({ 11: 3, 12: 4, 13: 3, 8: 1 }) === 'no meio do dia' &&
      HR({ 14: 4, 15: 4, 16: 2 }) === 'à tarde' && HR({ 16: 5, 17: 4, 9: 1 }) === 'no fim da tarde' && HR({ 8: 3, 12: 3, 17: 3 }) === '' && HR({}) === '');
    // o trabalho em segundo plano recebe o motor em texto: tem de compilar e dar o mesmo resultado
    let volta = null;
    const w = {}, pedLeve = TL.pedido(b.e, b.c, { ids: b.partes[0].ids.slice(0, 2), n: 2 });
    let direto = null;
    SB.trabalho(pedLeve, function (x) { if (x.parte === 1) direto = x.r.total; });
    new Function('w', App.Sombra.fonte.replace('onmessage=', 'w.f=').replace('postMessage(m)', 'w.r(m)'))(w);
    w.r = function (x) { if (x.parte === 1) volta = x.r.total; };
    w.f({ data: pedLeve });
    ok('telhado: o motor em texto (Web Worker) dá o mesmo resultado da página', volta && direto && volta.string === direto.string && volta.micro === direto.micro, volta && String(volta.string));
    const grande = SB.posicoes(plano3({ comp: 60, larg: 40 }), SB.aguas(plano3({ comp: 60, larg: 40 })), MOD3, []);
    ok('telhado: em telhado grande cabem centenas de módulos e o bloco tem a quantidade pedida', grande.length > 600 && SB.emBloco(grande, 300).length === 300, String(grande.length));

    // medidas do módulo: cadastro em milímetros ou, sem elas, a medida comum da potência
    ok('telhado: medidas do módulo do cadastro em mm', JSON.stringify(TL.modulo({ potencia: 625, comprimento: 2382, largura: 1134 })) === '{"wp":625,"comp":2.382,"larg":1.134,"estimado":false}');
    ok('telhado: módulo sem medidas usa a comum da potência e avisa que é estimada', TL.modulo({ potencia: 585 }).comp === 2.278 && TL.modulo({ potencia: 450 }).comp === 1.762 && TL.modulo({ potencia: 585 }).estimado === true && TL.modulo(null).estimado === true);
    // estudo novo: sem obstáculos inventados e com medidas marcadas como de exemplo
    const novo = TL.padrao({ telhado: 'Laje' }, { n: 40, mod: MOD3, local: LOC3 });
    ok('telhado: o estudo novo segue o tipo de telhado da proposta, comporta os módulos, não inventa obstáculos e fica como não medido',
      novo.tel.tipo === 'laje' && TL.montar(novo, MOD3).pos.length >= 40 && !novo.obs.length && novo.medido === false, JSON.stringify(novo.tel));
    const cabe = [['Cerâmico', 10], ['Cerâmico', 30], ['Fibrocimento', 60], ['Solo', 60]].map(function (x) { const q = TL.padrao({ telhado: x[0] }, { n: x[1], mod: MOD3, local: LOC3 }); return TL.montar(q, MOD3).pos.filter(function (y) { return y.agua === 0; }).length / x[1]; });
    ok('telhado: no estudo novo, a água principal sozinha comporta todos os módulos, com folga', cabe.every(function (x) { return x >= 1.2; }), cabe.join(' '));
    const torto = TL.normalizar({ tel: { tipo: 'zzz', comp: 'x', larg: 9999, az: -30 }, obs: [{ tipo: 'nave' }, { id: 'q', tipo: 'caixa', u: 500, v: 0, diam: 'a' }], arr: 7, mont: null }, novo);
    ok('telhado: estudo com dados estragados é corrigido dentro dos limites', torto.tel.tipo === 'laje' && torto.tel.larg === 100 && torto.tel.az === 330 && torto.obs.length === 1 && torto.obs[0].u === n3(novo.tel.comp / 2) && torto.obs[0].diam > 0 && torto.arr === 'bloco', JSON.stringify(torto));
    function n3(x) { return Math.round(x * 100) / 100; }
    const aj = TL.ajustar(b.c, b.partes[0].ids, 13), tira = TL.ajustar(b.c, b.partes[0].ids, 6);
    ok('telhado: aumentar ou diminuir a quantidade mantém os módulos juntos e sem repetir', aj.length === 13 && new Set(aj).size === 13 && tira.length === 6 && tira.every(function (i) { return b.partes[0].ids.indexOf(i) >= 0; }));
    // fuso pelo estado, plano horizontal a partir do HSP cadastrado
    ok('telhado: fuso de MS, SP, AC e do oeste do AM', TL.fuso('MS', -57) === -4 && TL.fuso('SP', -46) === -3 && TL.fuso('AC', -68) === -5 && TL.fuso('AM', -70) === -5 && TL.fuso('AM', -60) === -4);
    const cad = TL.solDoCadastro(LOC3, { hsp: 5.2, fatores: D.localidades[0].fatores }), rc = SB.referencia(Object.assign({}, LOC3, { ghi: cad.ghi, dif: null }));
    ok('telhado: sem internet, o HSP cadastrado (inclinado) volta ao mesmo valor no plano inclinado', Math.abs(soma3(rc.ref) / 365 - 5.2) < 0.03 && soma3(cad.ghi) / 12 < 5.2, soma3(rc.ref) / 365 + ' | ' + soma3(cad.ghi) / 12);
  })();

  (function () {
    const cx = ctxReferencia(), arv = [{ id: 'a', tipo: 'arvore', u: 4.6, v: 8.4, alt: 8, copa: 5.4, dens: 0.9 }], E3 = estudo3({ obs: arv, arr: 'melhor', clienteId: 'cli', localidadeId: 'corumba-ms' }, 10).e;
    const calc = function (x) { return C.calcular(Object.assign(propostaReferencia(cx), { nModulos: 10 }, x), cx); };
    const a = calc({}), b = calc({ telhado3d: E3, sombraModo: 'calculo' }), g = calc({ telhado3d: E3, sombraModo: 'pagina' }), nao = calc({ telhado3d: E3, sombraModo: 'nao' });
    const avisos = function (r) { return r.alertas.map(function (x) { return x.msg; }).filter(function (x) { return /Telhado 3D/.test(x); }); };
    const f = TL.contas(E3.res, { micro: false, fatores: D.localidades[0].fatores, pr: 0.8, sombraPR: 0 });
    perto('telhado na proposta: geração = kWp × HSP × 365 × PR × fator do estudo', b.geracaoAnual, b.kwp * 5.2 * 365 * 0.8 * f.fator, 1e-6);
    perto('telhado na proposta: cada mês é o de antes × a razão do mês', b.geracaoMeses[5], a.geracaoMeses[5] * f.meses[5], 1e-6);
    const com3 = calc({ telhado3d: E3, sombraModo: 'calculo', premissas: Object.assign(U.clone(cx.premissas), { sombraPR: 0.03 }) });
    perto('telhado na proposta: com 3% de sombra já no PR, eles saem antes de entrar a sombra calculada', com3.geracaoAnual, b.geracaoAnual / 0.97, 1e-6);
    ok('telhado na proposta: o estudo não usado e a proposta sem estudo dão os mesmos números', nao.geracaoAnual === a.geracaoAnual && nao.fin.vpl === a.fin.vpl && nao.telhado3d === null && a.telhado3d === null);
    const aC = calc({ consumoMedio: 1200 }), bC = calc({ consumoMedio: 1200, telhado3d: E3, sombraModo: 'calculo' });
    ok('telhado na proposta: com o consumo acima da geração, a economia acompanha a geração', (bC.fin.vpl - aC.fin.vpl) * (bC.geracaoAnual - aC.geracaoAnual) > 0, [aC.fin.vpl, bC.fin.vpl, aC.geracaoAnual, bC.geracaoAnual].join(' | '));
    ok('telhado na proposta: o rendimento da conta é o efetivo e as premissas da proposta não mudam', Math.abs(b.premissas.pr - 0.8 * f.fator) < 1e-12 && cx.premissas.pr === 0.8 && b.prBase === 0.8);
    ok('telhado na proposta: "só descontar" e "mostrar a página" têm o mesmo cálculo', b.geracaoAnual === g.geracaoAnual && b.telhado3d.pagina === false && g.telhado3d.pagina === true && !avisos(g).length, avisos(g).join(' '));
    const n12 = calc({ telhado3d: E3, sombraModo: 'pagina', nModulos: 12 }), cli = calc({ telhado3d: E3, sombraModo: 'pagina', clienteId: 'outro' }), cid = calc({ telhado3d: Object.assign({}, E3, { localidadeId: 'zz' }), sombraModo: 'pagina' });
    ok('telhado na proposta: com outra quantidade de módulos, avisa, mantém o desconto e tira a página', n12.telhado3d.pagina === false && Math.abs(n12.telhado3d.fator - f.fator) < 1e-12 && /foi feito com 10 módulos e a proposta tem 12/.test(avisos(n12).join()), avisos(n12).join());
    ok('telhado na proposta: estudo de outro cliente ou de outra cidade não é usado, com aviso', cli.geracaoAnual === a.geracaoAnual && cid.geracaoAnual === a.geracaoAnual && /é de outro cliente e não foi usado/.test(avisos(cli).join()) && /é de outra cidade/.test(avisos(cid).join()), avisos(cli).join() + avisos(cid).join());
    ok('telhado na proposta: medidas de exemplo geram aviso', /ainda são as de exemplo/.test(avisos(calc({ telhado3d: Object.assign({}, E3, { medido: false }), sombraModo: 'calculo' })).join()));
    const mi = calc({ telhado3d: E3, sombraModo: 'calculo', topologia: 'micro', inversorId: '' });
    ok('telhado na proposta: com microinversor vale a perda por módulo, menor que a da string', mi.telhado3d.perda < b.telhado3d.perda && mi.telhado3d.perda > 0, [mi.telhado3d.perda, b.telhado3d.perda].join(' | '));
    ok('telhado na proposta: PR baixo pela sombra não vira aviso de PR fora da faixa', !b.alertas.some(function (x) { return /Performance Ratio/.test(x.msg); }));
    // página da proposta: só com "mostrar a página" e com as imagens; o desconto e a frase das considerações valem nos dois modos
    const doc = function (r, x, fotos) { return App.Documento.montar(Object.assign(propostaReferencia(cx), { nModulos: 10 }, x), r, cx, cx.clientes[0], { w: 1400, h: 752 }, fotos); };
    const px = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQ==', fotos = { telhado: px, dia: 172, horas: [{ hora: 9, img: px, n: 4 }, { hora: 12, img: px, n: 1 }, { hora: 15, img: px, n: 0 }] };
    const t1 = textoModelo(doc(g, { telhado3d: E3, sombraModo: 'pagina' }, fotos)).join('\n'), t2 = textoModelo(doc(b, { telhado3d: E3, sombraModo: 'calculo' }, null)).join('\n'), t0 = textoModelo(doc(a, {}, null)).join('\n');
    const pct3 = U.fmt(g.telhado3d.perda * 100, 1) + '%';
    ok('página das sombras: perda, geração do mês, ganho da posição, as três horas e a frase', /As sombras no seu telhado/.test(t1) && /Simulação em 3D com o sol de Corumbá\/MS nos 365 dias do ano/.test(t1) && t1.indexOf(pct3) > 0 && t1.indexOf(U.fmt(g.geracaoMensal, 0) + ' kWh') > 0 &&
      /Ganho pela posição escolhida/.test(t1) && /O telhado em 21 de junho, quando as sombras são mais longas/.test(t1) && /4 módulos com sombra/.test(t1) && /1 módulo com sombra/.test(t1) && /nenhum módulo com sombra/.test(t1) && t1.indexOf(TL.frase(E3, false)) > 0, t1.slice(0, 300));
    ok('página das sombras: fica fora em "só descontar", sem as imagens e na proposta sem estudo', !/As sombras no seu telhado/.test(t2) && !/As sombras no seu telhado/.test(t0) && !/As sombras no seu telhado/.test(textoModelo(doc(g, { telhado3d: E3, sombraModo: 'pagina' }, null)).join('\n')));
    const cs = 'A geração já desconta ' + pct3 + ' de perda por sombra';
    ok('proposta: as considerações dizem quanto de sombra já foi descontado, com ou sem a página', t1.indexOf(cs) > 0 && t2.indexOf(cs) > 0 && !/perda por sombra/.test(t0));
    ok('proposta: a descrição do sistema diz que as perdas já incluem as sombras', /já com as sombras/.test(C.descricaoSistema(b, b.premissas)) && !/sombras/.test(C.descricaoSistema(a, a.premissas)), C.descricaoSistema(b, b.premissas));
    // o estudo que não aparece no arquivo: diz o motivo, menos quando foi escolha
    const av = function (r, x) { return App.Documento.avisoEstudo(Object.assign({ id: 'p1' }, x), r); }, comSem = function (v) { const e = Object.assign({}, E3, { semPagina: v }); return av(calc({ telhado3d: e, sombraModo: 'calculo' }), { telhado3d: e, sombraModo: 'calculo' }); };
    ok('estudo fora do arquivo: com a página não há aviso; com outra quantidade de módulos ou outro cliente, diz por quê', av(g, { sombraModo: 'pagina' }) === '' && /ficou fora deste arquivo: o estudo foi feito com 10 módulos e a proposta tem 12\. Abra o Telhado 3D/.test(av(n12, { sombraModo: 'pagina' })) && /o estudo é de outro cliente\./.test(av(cli, { sombraModo: 'pagina' })), av(n12, { sombraModo: 'pagina' }));
    ok('estudo fora do arquivo: página desligada sem ninguém escolher avisa; quem escolheu não é avisado', /a página das sombras está desligada/.test(comSem(undefined)) && /desligada/.test(comSem(false)) && comSem(true) === '' && comSem('agora') === '', comSem(undefined));
    const g0 = TL.guardado;
    try {
      TL.guardado = function (id) { return id === 'p1' ? { quando: '30/12, às 13h40', saiu: false } : null; };
      ok('estudo fora do arquivo: o que ficou só neste aparelho avisa, e o de outra proposta não', /ainda não está na proposta/.test(av(a, { sombraModo: 'nao' })) && av(a, { id: 'p2', sombraModo: 'nao' }) === '' && av(nao, { sombraModo: 'nao' }) !== '');
      TL.guardado = function () { return { quando: '30/12, às 13h40', saiu: true }; };
      ok('estudo fora do arquivo: quem saiu do 3D sem usar não é avisado de novo', av(a, { sombraModo: 'nao' }) === '');
    } finally { if (g0) TL.guardado = g0; else delete TL.guardado; }
    ok('estudo fora do arquivo: proposta sem estudo nenhum não avisa', av(a, { sombraModo: 'nao' }) === '');
    ok('proposta nova: sem estudo de telhado', C.novaProposta(cx).telhado3d === null && C.novaProposta(cx).sombraModo === 'nao');
    ok('premissa "sombra já incluída no PR": 0% de padrão, também nas propostas antigas; o valor informado vale', C.premissas({ premissas: { pr: 0.8 } }, cx).sombraPR === 0 && C.premissas({ premissas: { pr: 0.8, sombraPR: 0.03 } }, cx).sombraPR === 0.03);
    // sem sombra, inclinado pela latitude e para o norte, o 3D não rende mais que a proposta sem ele (os 1.518 kWh/kWp que conferem com usinas medidas)
    const semS = estudo3({ tel: plano3({ inc: 19.01 }), clienteId: 'cli', localidadeId: 'corumba-ms' }, 10).e, rs = calc({ telhado3d: semS, sombraModo: 'calculo' });
    ok('telhado na proposta: sem sombra e virado para o norte, a geração é a de sempre (1.518 kWh por kWp em Corumbá)', Math.abs(rs.geracaoAnual / a.geracaoAnual - 1) < 0.005 && Math.abs(a.geracaoAnual / a.kwp - 1518) < 1, rs.geracaoAnual / rs.kwp + ' | ' + a.geracaoAnual / a.kwp);

    // migração v22: os 3% de fábrica viram 0% na configuração, nos rascunhos e em quem não usa o estudo; o que já saiu do rascunho com o estudo não muda
    const S = App.Store, guarda = ['gsp.config', 'gsp.v', 'gsp.col.propostas'].map(function (k) { return [k, localStorage.getItem(k)]; });
    try {
      const mig = function (v, props) {
        const cfg = JSON.parse(guarda[0][1] || '{}'); cfg.premissas = Object.assign({}, cfg.premissas || {}, { sombraPR: v });
        localStorage.setItem('gsp.config', JSON.stringify(cfg)); localStorage.setItem('gsp.col.propostas', JSON.stringify(props || [])); S.migrar(21);
        return { c: S.configBruta().premissas.sombraPR, p: JSON.parse(localStorage.getItem('gsp.col.propostas')) };
      };
      const P = function (id, status, modo, v, est) { return { id: id, status: status, sombraModo: modo, telhado3d: est === false ? null : { v: 1 }, premissas: { pr: 0.8, sombraPR: v }, atualizadoEm: 'antes' }; };
      const m = mig(0.03, [P('a', 'rascunho', 'pagina', 0.03), P('b', 'enviada', 'calculo', 0.03), P('c', 'aprovada', 'pagina', 0.03), P('d', 'enviada', 'nao', 0.03, false), P('e', 'rascunho', 'pagina', 0.05), { id: 'f', status: 'enviada', premissas: { pr: 0.8 }, atualizadoEm: 'antes' }]);
      const v = m.p.map(function (x) { return x.premissas.sombraPR; }), t = m.p.map(function (x) { return x.atualizadoEm !== 'antes'; });
      ok('migração v22: 3% de fábrica viram 0% na configuração, no rascunho e em quem não usa o estudo; enviada e aprovada com o estudo não mudam', m.c === 0 && v[0] === 0 && v[1] === 0.03 && v[2] === 0.03 && v[3] === 0 && v[4] === 0.05 && v[5] === undefined &&
        t.join() === 'true,false,false,true,false,false', JSON.stringify([m.c, v, t]));
      ok('migração v22: valor editado pelo usuário fica', mig(0.02).c === 0.02);
    } finally {
      guarda.forEach(function (g) { if (g[1] == null) localStorage.removeItem(g[0]); else localStorage.setItem(g[0], g[1]); });
    }
  })();

  /* ------------------------------------------------------------ telhado pelo satélite */

  (function () {
    const G = App.Satelite, R = Math.PI / 180, copia = function (x) { return JSON.parse(JSON.stringify(x)); };
    // retângulo a × b com o lado a no rumo dado (graus a partir do norte), em metros: x = leste, y = norte
    const ret = function (cx, cy, a, b, rumo) {
      const g = (90 - rumo) * R, c = Math.cos(g), z = Math.sin(g);
      return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (q) { return [cx + q[0] * a / 2 * c - q[1] * b / 2 * z, cy + q[0] * a / 2 * z + q[1] * b / 2 * c]; });
    };
    const lado = function (a, b) { return Math.abs(((a - b + 540) % 360) - 180); };                 // ângulo entre dois rumos
    const direcao = function (tel, o) { return (tel.az + 90 + o.giro + (o.larg >= o.prof ? 0 : 90) + 720) % 180; }, eixo = function (a, b) { const d = lado(a, b); return Math.min(d, 180 - d); };

    const m = G.mundo(-19.0095, -57.6525), g = G.globo(m.x, m.y), gr = G.grau(-19), e = G.escala(-19.0095);
    ok('satélite: coordenada → foto → coordenada, com 7 cm por ponto em Corumbá', Math.abs(g.lat + 19.0095) < 1e-9 && Math.abs(g.lon + 57.6525) < 1e-9 && Math.abs(e.x - 0.0706) < 0.0002 && Math.abs(e.y / e.x - 1) < 0.007, JSON.stringify([g, e]));
    ok('satélite: metros por grau conferem com o elipsoide', Math.abs(gr.x - 105292) < 60 && Math.abs(gr.y - 110692) < 60, JSON.stringify(gr));
    ok('satélite: bloco de contornos guarda as diferenças a partir do canto', JSON.stringify(G.decifrar([[5, 7, 10, 0, 0, 4]], 100, 200)) === '[[[105,207],[115,207],[115,211]]]');

    const rumos = [0, 15, 75, 90, 110, 163].map(function (rumo) {
      const r = G.emVolta(ret(30, -12, 14, 9, rumo)), a = G.telhado(r, false, -19), v = G.telhado(r, true, -19), n = G.telhado(r, false, 40);
      return { rumo: rumo, a: a, v: v, n: n, certo: Math.abs(r.x - 30) < 0.01 && Math.abs(r.y + 12) < 0.01 && r.cheio > 0.999 && a.comp === 14 && a.larg === 9 && v.comp === 9 && v.larg === 14 &&
        eixo(a.az, rumo + 90) <= 1 && lado(a.az, 0) <= 90.5 && lado(n.az, 180) <= 90.5 && eixo(v.az, rumo) <= 1 };
    });
    ok('satélite: comprimento, largura e direção de um retângulo em seis rumos; a água principal vai para o lado do sol', rumos.every(function (x) { return x.certo; }), JSON.stringify(rumos.filter(function (x) { return !x.certo; })));

    const emL = [[0, 0], [16, 0], [16, 7], [8, 7], [8, 15], [0, 15]].map(function (p) { const a = 15 * R; return [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)]; }), L = G.casa(emL);
    ok('satélite: casa em L oferece a casa toda e a parte maior; o retângulo, só a casa toda', L.maior && Math.abs(L.maior.a * L.maior.b - 120) < 4 && Math.abs(L.area - 176) < 1e-6 && Math.abs(L.toda.a * L.toda.b - 240) < 1 && G.casa(ret(0, 0, 14, 9, 20)).maior === null, JSON.stringify(L));
    const tl = function (q, vira) { return Object.assign({ tipo: 'duas', beiral: 3, inc: 17, platibanda: 0 }, G.telhado(L[q], vira, -19)); };
    ok('satélite: ao reabrir, volta a parte e a cumeeira do estudo', [['maior', false], ['maior', true], ['toda', false], ['toda', true]].every(function (x) { const q = G.comoEsta(L, tl(x[0], x[1]), -19); return q.qual === x[0] && q.vira === x[1]; }) && G.comoEsta(L, null, -19).qual === 'maior');
    ok('satélite: ponto dentro e distância até a borda do contorno', G.contem(ret(0, 0, 10, 6, 90), 4.9, 2.9) && !G.contem(ret(0, 0, 10, 6, 90), 5.1, 0) && Math.abs(G.borda(ret(0, 0, 10, 6, 90), 8, 0) - 3) < 1e-9);

    /* vizinhos: no lugar e na direção deles */
    const eu = ret(0, 0, 14, 9, 75), tel = Object.assign({ tipo: 'duas', beiral: 3, inc: 17, platibanda: 0 }, G.telhado(G.emVolta(eu), false, -19));
    const viz = G.vizinhos({ x: 0, y: 0 }, tel, [eu, ret(17, 6, 12, 6, 150), ret(60, 0, 9, 9, 0), ret(12, -9, 3, 3, 0)], eu, 3), o = viz[0], p = SB.noTerreno(tel, o.u, o.v);
    ok('satélite: só os vizinhos de perto (com 12 m² ou mais) entram, na altura dada, no lugar e na direção certos', viz.length === 1 && o.tipo === 'predio' && o.sat === true && o.alt === 3 && Math.abs(p.x - 17) < 0.1 && Math.abs(-p.z - 6) < 0.1 && eixo(direcao(tel, o), 150) < 1.1 && Math.abs(o.giro) <= 45, JSON.stringify([viz, p]));
    const gal = G.vizinhos({ x: 0, y: 0 }, tel, [ret(50, 25, 140, 20, 90)], null, 3)[0], pg = gal && SB.noTerreno(tel, gal.u, gal.v);
    ok('satélite: do galpão muito comprido fica o trecho de 80 m mais perto da casa', gal && Math.max(gal.larg, gal.prof) === 80 && Math.abs(pg.x - 20) < 0.2 && Math.abs(-pg.z - 25) < 0.2, JSON.stringify([gal, pg]));
    const t2 = copia(tel), o2 = copia(viz).concat({ id: 'c', tipo: 'caixa', u: 2, v: 1, alt: 1, diam: 1, base: 0 }); G.virar(t2, o2, tel.az + 90);
    const p2 = SB.noTerreno(t2, o2[0].u, o2[0].v);
    ok('satélite: girar a casa não tira o vizinho do lugar nem muda a direção dele; a caixa-d\'água gira com o telhado', Math.abs(p2.x - p.x) < 0.02 && Math.abs(p2.z - p.z) < 0.02 && eixo(direcao(t2, o2[0]), direcao(tel, o)) < 0.3 && o2[1].u === 2 && o2[1].v === 1, JSON.stringify([p, p2, o2]));

    /* escolher de novo: a mesma casa guarda o que foi informado; outra casa começa limpa */
    const sat = { lat: -19.0095, lon: -57.6525 }, dela = G.plano(sat.lat, sat.lon), em = function (x, y) { return G.globo(dela.X(x), dela.Y(y)); };
    const tinha = [{ id: 'a', tipo: 'arvore', u: 3, v: 9, alt: 7, copa: 4 }, { id: 'c', tipo: 'caixa', u: 2, v: 1, alt: 1, diam: 1, base: 0 }, Object.assign(copia(o), { alt: 9.5 })];
    const novoTel = Object.assign({}, tel, { comp: 13, larg: 8, az: (tel.az + 10) % 360 }), pe = SB.noTerreno(tel, 3, 9);
    const perto1 = em(1, 0), nv = G.vizinhos({ x: 0, y: 0 }, novoTel, [ret(16, 6, 12, 6, 150), ret(-15, 0, 8, 8, 0)], null, 3), q1 = G.trocarCasa({ tel: tel, sat: sat }, { tel: novoTel, sat: perto1 }, copia(tinha), copia(nv)), a1 = q1.find(function (x) { return x.id === 'a'; }), pa = a1 && SB.noTerreno(novoTel, a1.u, a1.v);
    ok('satélite: na mesma casa, a árvore fica no mesmo lugar do terreno, e o vizinho, com a altura informada', q1.length === 4 && Math.abs(pa.x + 1 - pe.x) < 0.05 && Math.abs(pa.z - pe.z) < 0.05 && q1.some(function (x) { return x.id === 'c'; }) && q1.filter(function (x) { return x.sat; }).map(function (x) { return x.alt; }).sort().join() === '3,9.5', JSON.stringify([q1, pe, pa]));
    const q2 = G.trocarCasa({ tel: tel, sat: sat }, { tel: novoTel, sat: em(40, 0) }, copia(tinha), copia(nv));
    ok('satélite: outra casa leva só os vizinhos dela', q2.length === 2 && q2.every(function (x) { return x.sat && x.alt === 3; }), JSON.stringify(q2));
    const q3 = G.trocarCasa({ tel: tel, sat: null }, { tel: novoTel, sat: sat }, copia(tinha.slice(0, 2)), copia(nv));
    ok('satélite: escolher a casa depois de desenhar guarda o que já estava no estudo', q3.length === 4 && q3[0].id === 'a' && q3[1].id === 'c', JSON.stringify(q3));

    /* a foto: encaixe dos contornos, ampliação, data e crédito */
    const W = 200, img = new ImageData(W, W), casas = [];
    for (let i = 0; i < W * W; i++) { img.data[i * 4] = 60; img.data[i * 4 + 1] = 90; img.data[i * 4 + 2] = 50; img.data[i * 4 + 3] = 255; }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const x = 22 + i * 42 + (j % 2) * 5, y = 20 + j * 43 + (i % 3) * 4, w = 16 + (i * 7 + j * 3) % 9, a = 12 + (i * 5 + j * 11) % 8;
      casas.push([[x, y], [x + w, y], [x + w, y + a], [x, y + a]]);
      for (let k = y - 2; k < y - 2 + a; k++) for (let l = x + 3; l < x + 3 + w; l++) { img.data[(k * W + l) * 4] = 190; img.data[(k * W + l) * 4 + 1] = 90 + 20 * (i % 2); img.data[(k * W + l) * 4 + 2] = 70; }
    }
    const enc = G.encaixe(img, casas), liso = new ImageData(W, W);
    for (let i = 0; i < W * W * 4; i++) liso.data[i] = 120;
    ok('satélite: acha o deslocamento entre os contornos e a foto; em foto lisa, não inventa', enc.certo && Math.abs(enc.x - 3) <= 0.5 && Math.abs(enc.y + 2) <= 0.5 && !G.encaixe(liso, casas).certo && !G.encaixe(img, []).certo, JSON.stringify(enc));
    const peq = new ImageData(8, 6);
    for (let i = 0; i < 48; i++) { peq.data[i * 4] = 100; peq.data[i * 4 + 1] = 150; peq.data[i * 4 + 2] = 200; peq.data[i * 4 + 3] = 255; }
    const amp = G.ampliar(peq, 3), px = amp.getContext('2d').getImageData(11, 7, 1, 1).data;
    ok('satélite: a ampliação mantém as cores', amp.width === 24 && amp.height === 18 && Math.abs(px[0] - 100) < 2 && Math.abs(px[1] - 150) < 2 && Math.abs(px[2] - 200) < 2 && px[3] === 255, JSON.stringify([amp.width, amp.height, Array.from(px)]));
    const inf = function (d, de, ate) { return { attributes: { 'DATE (YYYYMMDD)': d, FROM_CACHE_LEVEL: String(de), TO_CACHE_LEVEL: String(ate) } }; };
    const s1 = G.lerSobre({ results: [inf('20250328', 12, 17), inf('20230108', 18, 18)] }), s2 = G.lerSobre(null), s3 = G.lerSobre({ results: [inf('Null', 12, 23)] });
    ok('satélite: data da foto por aproximação e o zoom mais fino do lugar (17 a 19)', s1.ate === 18 && s1.data(17) === '28/03/2025' && s1.data(18) === '08/01/2023' && s1.data(19) === '' && s2.ate === 17 && s2.data(17) === '' && s3.ate === 19 && s3.data(17) === '');
    ok('satélite: os créditos das fontes aparecem', G.credito({ data: '21/03/2025', ruas: true, contornos: true }) === 'Powered by Esri · Foto: Esri, Vantor, Earthstar Geographics e comunidade GIS, 21/03/2025 · Ruas: Esri, HERE, Garmin, © OpenStreetMap · Contornos: Microsoft' && G.credito({}) === 'Powered by Esri · Foto: Esri, Vantor, Earthstar Geographics e comunidade GIS');

    /* no motor de sombra e no estudo */
    const T0 = plano3({}), ag = SB.aguas(T0), pr = function (x) { return SB.solidos([Object.assign({ id: 'v', tipo: 'predio', u: 0, v: 12, larg: 10, prof: 4, alt: 3, sat: true }, x)], T0, ag).filter(function (q) { return q.id === 'v'; }); };
    ok('satélite: até a altura do beiral, o vizinho não entra na conta da sombra; acima dele, entra', pr({}).length === 0 && pr({ alt: 3.5 }).length === 1 && SB.solidos([{ id: 'v', tipo: 'predio', u: 0, v: 12, larg: 10, prof: 4, alt: 3 }], plano3({ tipo: 'solo', beiral: 0 }), SB.aguas(plano3({ tipo: 'solo', beiral: 0 }))).length === 1);
    const pad = TL.padrao({ telhado: 'Cerâmico' }, { n: 10, mod: { comp: 2.38, larg: 1.13 } });
    const nrm = TL.normalizar({ sat: { lat: '-19.01', lon: -57.65, contorno: 1, vistos: 0, outro: 'x' }, medido: 'satelite', obs: [{ id: 'v', tipo: 'predio', u: 0, v: 12, larg: 10, prof: 4, alt: 3, giro: 200, sat: true }] }, pad);
    ok('satélite: estudo guardado volta com a casa, os vizinhos e a direção deles; casa inválida é descartada', JSON.stringify(nrm.sat) === '{"lat":-19.01,"lon":-57.65,"contorno":true,"vistos":false}' && nrm.medido === 'satelite' && nrm.obs[0].sat === true && nrm.obs[0].giro === 45 && TL.normalizar({ sat: { lat: 'x' } }, pad).sat === null && TL.normalizar({}, pad).sat === null, JSON.stringify(nrm.sat));
    ok('satélite: nas listas, "Vizinho"; o que a pessoa incluiu continua "Prédio vizinho"', TL.nome({ tipo: 'predio', sat: true }) === 'Vizinho' && TL.nome({ tipo: 'predio' }) === 'Prédio vizinho');
  })();

  /** Contornos reais (dados/contornos), data da foto e falhas de internet, com os pedidos conferidos. */
  async function testarSatelite() {
    const G = App.Satelite, f0 = window.fetch, pedidos = [];
    G.CONTORNOS = '../dados/contornos/';
    try {
      const em = function (lat, lon, r) { const m = G.mundo(lat, lon); return [m.x - r, m.y - r, m.x + r, m.y + r]; };
      window.fetch = function () { return Promise.reject(new TypeError('sem internet')); };
      const falhou = await G.contornos.apply(null, em(-19.0095, -57.6525, 100)).then(function () { return false; }, function () { return true; });
      window.fetch = function (u) { pedidos.push(String(u)); return f0(u); };
      const m = G.mundo(-19.009423, -57.651609), l = await G.contornos.apply(null, em(-19.009423, -57.651609, 1500)), c = l.casas.filter(function (z) { return G.contem(z.P, m.x, m.y); }), L = G.plano(-19.009423, -57.651609);
      const t = c.length && G.telhado(G.casa(c[0].P.map(function (p) { return [L.x(p[0]), L.y(p[1])]; })).toda, false, -19);
      ok('satélite: sem internet, os contornos avisam e o pedido é refeito depois', falhou && l.coberta && l.casas.length > 100, l.casas.length);
      ok('satélite: contorno real de Corumbá no lugar certo, com as medidas', c.length === 1 && t.comp === 13.2 && t.larg === 9.5 && t.az === 339, JSON.stringify([c.length, t]));
      const n = pedidos.length;
      await G.contornos.apply(null, em(-19.0094, -57.6516, 1200));
      const lad = await G.contornos.apply(null, em(-19.005, -57.602, 2500)), cg = await G.contornos.apply(null, em(-20.4697, -54.6201, 1500));
      ok('satélite: cada bloco é lido uma vez só; Ladário tem contornos, Campo Grande ainda não', n <= 6 && new Set(pedidos).size === pedidos.length && lad.casas.length > 100 && !cg.coberta && cg.casas.length === 0, JSON.stringify([n, pedidos.length, lad.casas.length]));
      const idx = await (await f0('../dados/contornos/indice.json')).json(), lic = await (await f0('../dados/contornos/LICENCA.txt')).text();
      ok('satélite: os contornos vão com a fonte, a versão e a licença', /Microsoft/.test(idx.fonte) && idx.licenca === 'CDLA-Permissive-2.0' && idx.casas > 50000 && /Community Data License Agreement - Permissive - Version 2\.0/.test(lic) && /AS IS/.test(lic));

      const q = [];
      window.fetch = function (u, o) { q.push([String(u), o]); return q.length === 1 ? Promise.reject(new TypeError('sem internet')) : Promise.resolve(new Response(JSON.stringify({ results: [{ attributes: { 'DATE (YYYYMMDD)': '20250321', FROM_CACHE_LEVEL: '12', TO_CACHE_LEVEL: '17' } }] }), { status: 200 })); };
      const s0 = await G.sobre(-19.00951, -57.65249), s1 = await G.sobre(-19.00951, -57.65249), s2 = await G.sobre(-19.00962, -57.65231);
      ok('satélite: a data da foto vem da Esri, com a coordenada arredondada e sem dizer de onde vem o pedido; se falhar, tenta de novo', s0.data(17) === '' && s1.data(17) === '21/03/2025' && s2.data(17) === '21/03/2025' && q.length === 2 &&
        /^https:\/\/server\.arcgisonline\.com\/ArcGIS\/rest\/services\/World_Imagery\/MapServer\/identify\?f=json&/.test(q[1][0]) && /&geometry=-57\.652,-19\.010&/.test(q[1][0]) && q[1][1].referrerPolicy === 'no-referrer', JSON.stringify([q.length, q[1] && q[1][0]]));

      const M = App.Mapas, foi = [], img = function () { return new Response(new Blob(['x'], { type: 'image/png' }), { status: 200 }); }, erro = function (c, st) { return new Response(JSON.stringify({ error: { code: c } }), { status: st || 200, headers: { 'content-type': 'application/json' } }); };
      const caso = async function (foto, ruas) { window.fetch = function (u, o) { foi.push([String(u), o]); return Promise.resolve(/World_Imagery/.test(u) ? foto() : ruas()); }; return M.testarEsri(' chave\nde teste '); };
      const t1 = await caso(img, img), t2 = await caso(function () { return erro(498); }, function () { return erro(498, 401); }), t3 = await caso(img, function () { return erro(498, 401); }), t4 = await caso(img, function () { return erro(403, 403); }), t5 = await caso(function () { return erro(500, 500); }, img);
      window.fetch = function () { return Promise.reject(new TypeError('sem internet')); };
      const t6 = await M.testarEsri('K'), t7 = await M.testarEsri('  ');
      ok('mapas: teste da chave da Esri: vale só quando a foto e as ruas chegam', t1.ok && !t2.ok && /não aceitou/.test(t2.msg) && !t3.ok && /não aceitou/.test(t3.msg) && !t4.ok && /Static basemap tiles/.test(t4.msg) && !t5.ok && /erro 500/.test(t5.msg) && t6.semRede && !t7.ok && !t7.semRede, JSON.stringify([t1, t2, t3, t4, t5, t6, t7]));
      ok('mapas: só diz que a chave foi recusada quando foi (fora do ar ou sem internet, não)', t2.recusada && t3.recusada && t4.recusada && !t1.recusada && !t5.recusada && t5.codigo === 500 && !t6.recusada);
      ok('mapas: o teste envia a chave limpa e só o endereço do site', foi.length === 10 && foi.every(function (x) { return /[?&]token=chavedeteste$/.test(x[0]) && x[1].referrerPolicy === 'origin' && !/server\.arcgisonline/.test(x[0]); }), foi[0] && foi[0][0]);
    } catch (e) { ok('satélite: contornos sem erro', false, String(e && e.stack || e)); }
    finally { window.fetch = f0; }
  }

  /** Localização do estudo: tabela de municípios do app, irradiação guardada, da NASA e a reserva sem internet. */
  async function testarTelhado() {
    const f0 = window.fetch, pedidos = [];
    TL.MUNICIPIOS = '../dados/municipios.json';
    try {
      const m = await TL.municipio('Tres Lagoas', 'MS'), m2 = await TL.municipio('corumbá de goiás', 'GO'), m3 = await TL.municipio('Cidade Que Não Existe', 'MS');
      ok('telhado: acha a sede do município, sem depender de acento', Math.abs(m.lat + 20.79) < 0.05 && Math.abs(m2.lat + 15.92) < 0.01 && m3 === null, JSON.stringify([m, m2, m3]));
      localStorage.removeItem('telhado3d.sol');
      window.fetch = function (u) {
        pedidos.push(String(u));
        if (/municipios/.test(u)) return f0(u);
        const v = {}, d = {}; ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'].forEach(function (k, i) { v[k] = 5 + i / 10; d[k] = 2; });
        return Promise.resolve(new Response(JSON.stringify({ properties: { parameter: { ALLSKY_SFC_SW_DWN: v, ALLSKY_SFC_SW_DIFF: d } } }), { status: 200 }));
      };
      const l1 = await TL.localizar({ cidade: 'Goiânia', uf: 'GO', base: { hsp: 5.2 } }), l2 = await TL.localizar({ ponto: { lat: -16.681234, lon: -49.254321, origem: 'gps' }, cidade: 'Goiânia', uf: 'GO', base: {} });
      const nasa = pedidos.filter(function (u) { return /power\.larc\.nasa\.gov/.test(u); });
      ok('telhado: busca o sol na NASA uma vez só e envia apenas a coordenada arredondada', nasa.length === 1 && /longitude=-49\.3&latitude=-16\.7&/.test(nasa[0]) && !/Goi|cidade/i.test(nasa[0]) && l1.ghi[0] === 5 && l2.ghi[11] === 6.1 && l2.lat === -16.6812, nasa.join(' '));
      const l3 = await TL.localizar({ cidade: 'Corumbá', uf: 'MS', base: {} });
      ok('telhado: Corumbá já vem no app, sem consulta', pedidos.filter(function (u) { return /nasa/.test(u); }).length === 1 && l3.ghi[0] === COR.ghi[0] && l3.fuso === -4 && !l3.aviso);
      const l4 = await TL.localizar({ cliente: { cidade: 'Corumbá', geoCep: { lat: -19.02, lon: -57.66 } }, cidade: 'Corumbá', uf: 'MS', base: {} });
      ok('telhado: a coordenada do CEP do cliente vem antes da da cidade', l4.origem === 'cep' && l4.lat === -19.02);
      window.fetch = function () { return Promise.reject(new TypeError('sem internet')); };
      const l5 = await TL.localizar({ ponto: { lat: -10.2, lon: -48.3, origem: 'gps' }, cidade: 'Palmas', uf: 'TO', base: { hsp: 5.4, fatores: Array(12).fill(1) } });
      ok('telhado: sem internet, usa o HSP cadastrado e avisa', l5.fonte === 'cadastro' && /Sem resposta da NASA/.test(l5.aviso) && l5.ghi.length === 12 && l5.ghi.every(function (x) { return x > 3 && x < 7; }), JSON.stringify(l5));
    } catch (e) { ok('telhado: localização sem erro', false, String(e && e.stack || e)); }
    finally { window.fetch = f0; localStorage.removeItem('telhado3d.sol'); }
  }

  window.__testes = { resultados: resultados, testarDocx: testarDocx, cenario: { p: p, ctx: ctx, r: r, pH: pH, ctxH: ctxH, rH: rH } };
})();
