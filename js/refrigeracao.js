/*
 * Materiais e insumos de refrigeração (climatização): classes de split de 9.000 a 60.000 BTU/h com os dados de instalação
 * — diâmetros das linhas, comprimento máximo, carga adicional de fluido por metro, corrente máxima, disjuntor e cabo do
 * circuito — e o kit de materiais de uma instalação, montado a partir do cadastro (Equipamentos › Materiais e insumos de
 * refrigeração), para as propostas avulsas.
 *
 * Fontes (R-410A): manual de instalação Springer Midea AirVolution hi-wall inverter 42AFV/38TV (256.09.139, 09/21) —
 * 9.000 a 23.000 BTU/h: linhas, comprimento padrão de 7,5 m, carga adicional de 9 a 12 g/m, comprimento equivalente
 * máximo de 25 / 30 m, desnível de 10 / 20 m, parede do tubo de 0,80 mm e a corrente máxima; manual do piso-teto Springer
 * Carrier XPower inverter 38CCV (259.08.083, 04/21) — 30.000 a 60.000 BTU/h: sucção 3/4" ou 7/8" até 10 m de C.M.E. e
 * 7/8" ou 1.1/8" de 10 a 30 m, expansão 3/8", carga adicional de 30 a 50 g/m acima de 7,5 m e a corrente máxima.
 * Disjuntor e cabo pela NBR 5410: corrente de projeto 1,25 × a corrente máxima (como pedem os manuais), disjuntor
 * curva C ≥ Ib e cabo com Iz ≥ In (método B1, 2 condutores carregados, PVC 70 °C) e queda de tensão ≤ 4 %.
 * Os valores variam entre fabricantes e modelos: o técnico confere no manual do equipamento instalado.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const R = {};

  R.GRUPOS = [
    'Tubulação de cobre', 'Isolamento térmico', 'Fluido refrigerante', 'Elétrica — circuito e proteção', 'Elétrica — interligação',
    'Dreno', 'Suportes e fixação', 'Acabamento e vedação', 'Brasagem, vácuo e testes'
  ];
  R.REGRAS = [
    { id: 'fixa', label: 'Fixa por instalação (fator = quantidade)' },
    { id: 'linha', label: 'Por metro de linha frigorífica (fator × comprimento + folga)' },
    { id: 'circuito', label: 'Por metro de circuito até o quadro (fator × distância)' },
    { id: 'dreno', label: 'Por metro de dreno (fator × comprimento do dreno)' },
    { id: 'carga', label: 'Carga adicional de fluido (g/m acima do comprimento padrão)' }
  ];
  R.DIAMETROS = ['1/4', '3/8', '1/2', '5/8', '3/4', '7/8', '1.1/8'];
  R.MM = { '1/4': 6.35, '3/8': 9.52, '1/2': 12.7, '5/8': 15.87, '3/4': 19.05, '7/8': 22.23, '1.1/8': 28.58 };
  R.FLUIDOS = ['R-410A', 'R-32', 'R-22'];

  /**
   * Classes de split (BTU/h nominal): linha de líquido / expansão (liq), sucção até 10 m de comprimento equivalente (suc) e
   * acima (sucLonga), carga adicional (g/m acima de 7,5 m), corrente máxima de referência (A), comprimento equivalente
   * máximo e desnível máximo (m) e a fonte.
   */
  R.CLASSES = [
    { btu: 9000, rot: '9.000 BTU/h', liq: '1/4', suc: '3/8', gpm: 9, imax: 6.34, lmax: 25, desnivel: 10, fonte: 'hi-wall Springer Midea AirVolution' },
    { btu: 12000, rot: '12.000 BTU/h', liq: '1/4', suc: '1/2', gpm: 11, imax: 8.59, lmax: 25, desnivel: 10, fonte: 'hi-wall Springer Midea AirVolution' },
    { btu: 18000, rot: '18.000 BTU/h', liq: '1/4', suc: '1/2', gpm: 10, imax: 9.45, lmax: 30, desnivel: 20, fonte: 'hi-wall Springer Midea AirVolution' },
    { btu: 24000, rot: '22.000 a 24.000 BTU/h', liq: '3/8', suc: '5/8', gpm: 12, imax: 11.8, lmax: 30, desnivel: 20, fonte: 'hi-wall Springer Midea AirVolution (23.000)' },
    { btu: 30000, rot: '30.000 BTU/h', liq: '3/8', suc: '3/4', sucLonga: '7/8', gpm: 30, imax: 16.8, lmax: 30, desnivel: 20, fonte: 'piso-teto Springer Carrier XPower', cargaFabrica: true },
    { btu: 36000, rot: '36.000 BTU/h', liq: '3/8', suc: '3/4', sucLonga: '7/8', gpm: 30, imax: 20.2, lmax: 30, desnivel: 20, fonte: 'piso-teto Springer Carrier XPower', cargaFabrica: true },
    { btu: 48000, rot: '48.000 BTU/h', liq: '3/8', suc: '7/8', sucLonga: '1.1/8', gpm: 35, imax: 26.3, lmax: 30, desnivel: 20, fonte: 'piso-teto Springer Carrier XPower (47.000)', cargaFabrica: true },
    { btu: 60000, rot: '55.000 a 60.000 BTU/h', liq: '3/8', suc: '7/8', sucLonga: '1.1/8', gpm: 50, imax: 30.3, lmax: 30, desnivel: 20, fonte: 'piso-teto Springer Carrier XPower (54.000)', cargaFabrica: true }
  ];
  R.COMP_PADRAO = 7.5;    // comprimento de linha atendido pela carga de fábrica (m)
  R.FOLGA_LINHA = 1;      // folga de tubo para curvas, loops e flanges (m)
  R.DISJUNTORES = [10, 16, 20, 25, 32, 40, 50, 63];
  R.IZ_B1 = { 2.5: 24, 4: 32, 6: 41, 10: 57, 16: 76 };   // NBR 5410, tab. 36: B1, 2 condutores carregados, PVC 70 °C

  const num = function (v, d) {
    if (v == null || String(v).trim() === '') return d;
    const n = Number(String(v).replace(',', '.'));
    return isFinite(n) ? n : d;
  };

  /** Classe do split pela capacidade (BTU/h): a de mesma capacidade ou a menor que a atende. */
  R.classe = function (btu) {
    const b = num(btu, 12000);
    return R.CLASSES.find(function (c) { return c.btu >= b - 1; }) || R.CLASSES[R.CLASSES.length - 1];
  };

  /**
   * Circuito do split pela NBR 5410: Ib = 1,25 × corrente máxima; disjuntor curva C ≥ Ib; cabo com Iz ≥ In e queda de
   * tensão ≤ 4 % na distância até o quadro (ρ do cobre a 70 °C = 0,0225 Ω·mm²/m, ida e volta).
   */
  R.circuito = function (imax, distancia, tensao) {
    const ib = 1.25 * num(imax, 10), V = num(tensao, 220), L = Math.max(0, num(distancia, 10));
    const disj = R.DISJUNTORES.find(function (d) { return d >= ib - 1e-9; }) || R.DISJUNTORES[R.DISJUNTORES.length - 1];
    const queda = function (s) { return 200 * 0.0225 * L * num(imax, 10) / (s * V); };
    const secs = Object.keys(R.IZ_B1).map(Number).sort(function (a, b) { return a - b; });
    let secao = secs.find(function (s) { return R.IZ_B1[s] >= disj; }) || secs[secs.length - 1];
    const porCorrente = secao;
    while (queda(secao) > 4 && secs.indexOf(secao) < secs.length - 1) secao = secs[secs.indexOf(secao) + 1];
    return { ib: ib, disjuntor: disj, secao: secao, quedaPct: queda(secao), porQueda: secao !== porCorrente };
  };

  /** Diâmetros das linhas pela classe e pelo comprimento equivalente (C.M.E. = linha + 0,3 m por curva). */
  R.linhas = function (cl, cme) {
    const longa = !!cl.sucLonga && num(cme, 0) > 10;
    return { liquido: cl.liq, succao: longa ? cl.sucLonga : cl.suc, longa: longa };
  };

  /** Quantidade arredondada pela unidade: metros de 0,5 em 0,5; kg com 0,1; demais inteiros, sempre para cima. */
  R.arredondar = function (q, un) {
    if (!(q > 0)) return 0;
    if (un === 'm' || un === 'm²') return Math.ceil(q * 2 - 1e-9) / 2;
    if (un === 'kg' || un === 'L' || un === 'm³') return Math.ceil(q * 10 - 1e-9) / 10;
    return Math.ceil(q - 1e-9);
  };

  /** O item do cadastro serve para esta instalação? (capacidade, diâmetro, disjuntor, seção do cabo e fluido). */
  function aplica(e, ctx) {
    const caps = Array.isArray(e.capacidades) ? e.capacidades.map(Number).filter(Boolean) : [];
    if (caps.length && caps.indexOf(ctx.classe.btu) < 0) return false;
    if (e.diametro && [ctx.linhas.liquido, ctx.linhas.succao].indexOf(e.diametro) < 0) return false;
    if (num(e.corrente, 0) > 0 && num(e.corrente, 0) !== ctx.circuito.disjuntor) return false;
    if (num(e.secao, 0) > 0 && num(e.secao, 0) !== ctx.circuito.secao) return false;
    if (e.fluido && e.fluido !== ctx.fluido) return false;
    return true;
  }

  /**
   * Kit de materiais de uma instalação de split. o: {btu, linha (m), curvas, quadro (m), dreno (m), fluido, imax (A), tensao (V)}.
   * Devolve {classe, linhas, cme, circuito, cargaKg, itens: [{e, qtd}], avisos}.
   */
  R.kit = function (o, equipamentos) {
    o = o || {};
    const cl = R.classe(o.btu);
    const L = Math.max(0, num(o.linha, 5)), curvas = Math.max(0, num(o.curvas, 4));
    const cme = L + 0.3 * curvas;
    const linhas = R.linhas(cl, cme);
    const imax = num(o.imax, cl.imax);
    const circ = R.circuito(imax, o.quadro, o.tensao);
    const fluido = o.fluido || 'R-410A';
    const cargaKg = Math.max(0, L - R.COMP_PADRAO) * cl.gpm / 1000;
    const ctx = { classe: cl, linhas: linhas, circuito: circ, fluido: fluido };
    const Lt = L + R.FOLGA_LINHA;
    const qtd = function (e) {
      const f = num(e.fator, 1);
      switch (e.regra) {
        case 'linha': return f * Lt;
        case 'circuito': return f * Math.max(0, num(o.quadro, 10));
        case 'dreno': return f * Math.max(0, num(o.dreno, 2));
        case 'carga': return cargaKg;
        default: return f;
      }
    };
    const itens = (equipamentos || []).filter(function (e) { return e.tipo === 'refrigeracao' && e.ativo !== false && e.kit !== false && aplica(e, ctx); })
      .map(function (e) { return { e: e, qtd: R.arredondar(qtd(e), e.unidade || 'un') }; })
      .filter(function (x) { return x.qtd > 0; });
    const avisos = [];
    if (cme > cl.lmax) avisos.push('Comprimento equivalente de ' + cme.toFixed(1).replace('.', ',') + ' m acima do máximo de ' + cl.lmax + ' m da referência (' + cl.fonte + '): confira no manual do modelo.');
    if (L < 2) avisos.push('Linha abaixo de 2 m: os fabricantes pedem comprimento mínimo (ruído e retorno de óleo).');
    if (linhas.longa) avisos.push('Comprimento equivalente acima de 10 m: sucção de ' + linhas.succao + '" (tabela do fabricante para 10 a 30 m).');
    if (cl.cargaFabrica) avisos.push('Condensadoras de piso-teto podem sair de fábrica com carga parcial (ex.: 38CCV com 0,5 kg): some a carga a completar (C3) do manual do modelo à carga adicional.');
    if (circ.porQueda) avisos.push('Cabo do circuito aumentado para ' + String(circ.secao).replace('.', ',') + ' mm² pela queda de tensão (máx. 4 %) na distância até o quadro.');
    if (fluido === 'R-32') avisos.push('R-32 é levemente inflamável (A2L): siga o manual quanto à área mínima do ambiente e às ferramentas compatíveis.');
    const faltam = ['tubo', 'isolante', 'disjuntor', 'cabo'].filter(function (k) {
      return !itens.some(function (x) { return k === 'tubo' ? x.e.grupo === 'Tubulação de cobre' : k === 'isolante' ? x.e.grupo === 'Isolamento térmico' : k === 'disjuntor' ? num(x.e.corrente, 0) > 0 : num(x.e.secao, 0) > 0; });
    });
    if (faltam.length) avisos.push('Sem item ativo no cadastro para: ' + faltam.join(', ') + ' (diâmetro ' + linhas.liquido + '" / ' + linhas.succao + '", disjuntor ' + circ.disjuntor + ' A, cabo ' + String(circ.secao).replace('.', ',') + ' mm²).');
    return { classe: cl, linhas: linhas, cme: cme, circuito: circ, imax: imax, fluido: fluido, cargaKg: cargaKg, itens: itens, avisos: avisos };
  };

  App.Refrigeracao = R;
})(window.App);
