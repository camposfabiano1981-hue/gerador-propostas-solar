/*
 * Motor de cálculo: dimensionamento On-Grid e Híbrido, lista de materiais,
 * análise financeira de 25 anos (Lei 14.300/2022 — Fio B) e condições de pagamento.
 * Funções puras: recebem a proposta e o contexto (cadastros/premissas) e devolvem o resultado.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U;
  const D = App.DEFAULTS;
  const C = {};

  C.LIG_LABEL = { mono: 'Monofásica', bi: 'Bifásica', tri: 'Trifásica' };
  C.LIG_ADJ = { mono: 'monofásica', bi: 'bifásica', tri: 'trifásica' };

  /** Monta o contexto a partir do armazenamento local. */
  C.contexto = function () {
    const S = App.Store;
    const cfg = S.config();
    return {
      empresa: cfg.empresa,
      premissas: cfg.premissas,
      textos: cfg.textos,
      mercado: cfg.mercado || null,   // Selic, CDI e IPCA do Banco Central (BrasilAPI)
      equipamentos: S.list('equipamentos'),
      concessionarias: S.list('concessionarias'),
      localidades: S.list('localidades'),
      pagamentos: S.list('pagamentos'),
      clientes: S.list('clientes'),
      projetos: S.list('projetos'),
      avulsas: S.list('avulsas')
    };
  };

  /** Mês de conclusão de um projeto ("10/2025" → nº de meses) para ordenar do mais recente ao mais antigo. */
  C.periodoProjeto = function (pr) {
    const m = String((pr && pr.conclusao) || '').match(/(\d{1,2})\s*\/\s*(\d{4})/);
    if (m) return Number(m[2]) * 12 + Number(m[1]);
    const a = String((pr && pr.conclusao) || '').match(/(\d{4})/);
    return a ? Number(a[1]) * 12 : 0;
  };

  /** Projeto pronto para a proposta: marcado para exibição e com as 2 fotos. */
  C.projetoPronto = function (pr) {
    return !!(pr && pr.exibir !== false && pr.foto1 && pr.foto1.dataURL && pr.foto2 && pr.foto2.dataURL);
  };

  /**
   * Projetos realizados da proposta: os prontos, priorizando o mesmo tipo de sistema, o mesmo segmento do cliente
   * e a mesma cidade, depois os mais recentes. Quantidade em Configurações › Empresa (padrão 4).
   */
  C.projetosProposta = function (p, r, ctx) {
    const n = Math.max(0, parseInt(U.numOr(ctx.empresa && ctx.empresa.projetosNaProposta, 4), 10) || 0);
    if (!n || p.incluirProjetos === false) return [];
    const norm = function (x) { return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); };
    const segmento = r.grupo === 'A' ? 'industrial' : norm((r.classe || '').split(' ')[0]).replace('poder', 'publico');
    const cidade = norm(r.cidade);
    const prontos = (ctx.projetos || []).filter(C.projetoPronto).map(function (pr, i) {
      const pontos = (pr.tipoSistema === r.tipoSistema ? 4 : 0) + (pr.segmento === segmento ? 2 : 0) + (cidade && norm(pr.cidade) === cidade ? 1 : 0);
      return { pr: pr, pontos: pontos, periodo: C.periodoProjeto(pr), i: i };
    });
    prontos.sort(function (a, b) { return (b.pontos - a.pontos) || (b.periodo - a.periodo) || (a.i - b.i); });
    return prontos.slice(0, n).map(function (x) { return x.pr; });
  };

  function porId(lista, id) {
    return (lista || []).find(function (x) { return x.id === id; }) || null;
  }

  function pos(v) {
    const n = U.num(v);
    return isFinite(n) && n > 0 ? n : null;
  }

  C.pctFioB = function (ano, prem) {
    const tab = (prem.fioB || []).slice().sort(function (a, b) { return a.ano - b.ano; });
    if (!tab.length) return prem.fioBDepois == null ? 1 : prem.fioBDepois;
    if (ano < tab[0].ano) return 0;
    const exato = tab.find(function (x) { return x.ano === ano; });
    if (exato) return exato.pct;
    if (ano > tab[tab.length - 1].ano) return prem.fioBDepois == null ? 1 : prem.fioBDepois;
    let ult = 0;
    tab.forEach(function (x) { if (x.ano <= ano) ult = x.pct; });
    return ult;
  };

  /** Texto do cronograma do Fio B a partir do ano-base: "2026=60%, 2027=75%, 2028=90%, 2029+=100%". */
  C.fioBTexto = function (anoBase, prem, sep) {
    const partes = [];
    const ultimoTab = Math.max.apply(null, (prem.fioB || []).map(function (x) { return x.ano; }).concat([anoBase - 1]));
    for (let a = anoBase; a <= Math.max(anoBase, ultimoTab + 1); a++) {
      const p = C.pctFioB(a, prem);
      if (a > ultimoTab) { partes.push(a + '+=' + U.fmtSmart(p * 100, 1) + '%'); break; }
      partes.push(a + '=' + U.fmtSmart(p * 100, 1) + '%');
    }
    return partes.join(sep || ', ');
  };

  /** Consumo contínuo de W watts em kWh por mês médio. */
  C.kwhMes = function (w) {
    return U.numOr(w, 0) * 24 * 365 / 12 / 1000;
  };

  C.MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  C.pmt = function (pv, i, n) {
    if (!n) return pv;
    if (!i) return pv / n;
    const f = Math.pow(1 + i, n);
    return pv * (i * f) / (f - 1);
  };

  C.taxaTxt = function (t) {
    return U.fmtSmart(t * 100, 2) + '%';
  };

  C.pagamentos = function (total, lista) {
    return (lista || []).filter(function (p) { return p.ativo !== false; }).map(function (pg) {
      const n = Math.max(1, parseInt(pg.parcelas, 10) || 1);
      const taxa = U.numOr(pg.taxa, 0);
      const obs = pg.obs ? ' (' + pg.obs + ')' : '';
      let parcela, totalPago, label;
      if (pg.tipo === 'avista') {
        totalPago = total * (1 - taxa);
        parcela = totalPago;
        label = (pg.nome || 'À vista') + (taxa > 0 ? ' — desconto de ' + C.taxaTxt(taxa) : '') + obs;
        return { id: pg.id, label: label, prazo: '1x', parcela: parcela, total: totalPago };
      }
      if (pg.tipo === 'acrescimo') {
        totalPago = total * (1 + taxa);
        parcela = totalPago / n;
        label = (pg.nome || 'Cartão') + ' ' + n + 'x — ' + (taxa > 0 ? 'acréscimo de ' + C.taxaTxt(taxa) : 'sem acréscimo') + obs;
      } else {
        // financiamento pelo CET (juros + IOF + tarifas + seguro) com carência: a 1ª parcela vence em carenciaDias (sem carência,
        // em 30 dias); o saldo corre pelo CET até lá — parcela = PMT(valor × (1 + CET)^((carência − 30) / 30), CET, n)
        const car = Math.max(0, U.numOr(pg.carenciaDias, 0));
        const mesesCar = car > 30 ? (car - 30) / 30 : 0;
        parcela = C.pmt(total * Math.pow(1 + taxa, mesesCar), taxa, n);
        totalPago = parcela * n;
        label = (pg.nome || 'Financiamento') + ' ' + n + 'x — CET ' + C.taxaTxt(taxa) + ' a.m.' + (car > 30 ? ' · 1ª parcela em ' + Math.round(car) + ' dias' : '') + obs;
        return { id: pg.id, label: label, prazo: n + 'x', parcela: parcela, total: totalPago, cet: taxa, carenciaDias: car };
      }
      return { id: pg.id, label: label, prazo: n + 'x', parcela: parcela, total: totalPago };
    });
  };

  /* ---------------------------------------------------------------- equipamentos */

  C.descModulo = function (m) {
    if (!m) return '';
    if (m.descricaoProposta) return m.descricaoProposta;
    const p = ['Módulo ' + [m.tecnologia, m.fabricante, m.potencia ? m.potencia + 'W' : ''].filter(Boolean).join(' ')];
    if (pos(m.eficiencia)) p.push('Ef. ' + U.fmtSmart(m.eficiencia, 2) + '%');
    if (m.detalhe) p.push(m.detalhe);
    if (m.modelo) p.push(m.modelo);
    return p.join(' — ');
  };

  C.garantiaModulo = function (m) {
    if (!m) return '';
    const a = [];
    if (pos(m.garantiaProduto)) a.push(m.garantiaProduto + ' anos produto');
    if (pos(m.garantiaPerformance)) a.push(m.garantiaPerformance + ' anos performance');
    return a.join(' / ') || 'Conf. fabricante';
  };

  C.specInversor = function (i) {
    if (!i) return '';
    let s = U.fmtSmart(i.potencia, 2) + ' kW ' + [i.fases, i.tensao].filter(Boolean).join(' ');
    if (pos(i.mppts)) s += ' / ' + i.mppts + ' MPPT';
    if (i.tipo === 'micro' && pos(i.modulosPorUnidade)) s += ' / ' + i.modulosPorUnidade + ' módulos';
    if (i.tipo === 'hibrido' && pos(i.tensaoBateria)) s += ' / Bateria ' + U.fmtSmart(i.tensaoBateria, 1) + 'V';
    return s.trim();
  };

  C.TITULO_INVERSOR = { hibrido: 'Inversor Híbrido', micro: 'Microinversor', inversor: 'Inversor' };

  C.descInversor = function (i) {
    if (!i) return '';
    if (i.descricaoProposta) return i.descricaoProposta;
    return (C.TITULO_INVERSOR[i.tipo] || 'Inversor') + ' ' + [i.fabricante, i.modelo].filter(Boolean).join(' ') + ' — ' + C.specInversor(i);
  };

  C.descBateria = function (b) {
    if (!b) return '';
    if (b.descricaoProposta) return b.descricaoProposta;
    const s = ['Bateria ' + [b.quimica, b.fabricante, b.modelo].filter(Boolean).join(' ')];
    const spec = [];
    if (pos(b.energia)) spec.push(U.fmtSmart(b.energia, 2) + ' kWh');
    if (pos(b.tensao)) spec.push(U.fmtSmart(b.tensao, 1) + ' V');
    if (pos(b.capacidadeAh)) spec.push(U.fmtSmart(b.capacidadeAh, 0) + ' Ah');
    if (spec.length) s.push(spec.join(' / '));
    if (pos(b.ciclos)) s.push(U.fmt(b.ciclos, 0) + ' ciclos');
    return s.join(' — ');
  };

  C.specBess = function (b) {
    if (!b) return '';
    const s = [];
    if (pos(b.energia)) s.push(U.fmtSmart(b.energia, 2) + ' kWh');
    if (pos(b.potencia)) s.push(U.fmtSmart(b.potencia, 2) + ' kW');
    return s.join(' / ');
  };

  C.descBess = function (b) {
    if (!b) return '';
    if (b.descricaoProposta) return b.descricaoProposta;
    const s = ['Sistema de Armazenamento (BESS) ' + [b.fabricante, b.modelo].filter(Boolean).join(' ')];
    const spec = C.specBess(b);
    if (spec) s.push(spec);
    const extra = [b.quimica, b.fases, pos(b.eficiencia) ? 'Ef. ' + U.fmtSmart(b.eficiencia, 1) + '%' : '', pos(b.ciclos) ? U.fmt(b.ciclos, 0) + ' ciclos' : ''].filter(Boolean);
    if (extra.length) s.push(extra.join(' / '));
    return s.join(' — ');
  };

  C.descEquip = function (e) {
    if (!e) return '';
    if (e.tipo === 'modulo') return C.descModulo(e);
    if (e.tipo === 'inversor' || e.tipo === 'hibrido' || e.tipo === 'micro') return C.descInversor(e);
    if (e.tipo === 'bateria') return C.descBateria(e);
    if (e.tipo === 'bess') return C.descBess(e);
    return e.descricaoProposta || e.descricao || [e.fabricante, e.modelo].filter(Boolean).join(' ');
  };

  C.garantiaEquip = function (e) {
    if (!e) return '';
    if (e.tipo === 'modulo') return C.garantiaModulo(e);
    if (['inversor', 'hibrido', 'micro', 'bateria', 'bess'].indexOf(e.tipo) >= 0) return pos(e.garantia) ? e.garantia + ' anos' : 'Conf. fabricante';
    return e.garantia || 'Conf. fabricante';
  };

  C.nomeEquip = function (e) {
    if (!e) return '';
    if (e.tipo === 'modulo') return [e.fabricante, e.modelo, e.potencia ? e.potencia + ' Wp' : ''].filter(Boolean).join(' ');
    if (e.tipo === 'inversor' || e.tipo === 'hibrido') return [e.fabricante, e.modelo, e.potencia ? U.fmtSmart(e.potencia, 2) + ' kW' : ''].filter(Boolean).join(' ');
    if (e.tipo === 'micro') return [e.fabricante, e.modelo, e.potencia ? U.fmtSmart(e.potencia, 2) + ' kW' : '', pos(e.modulosPorUnidade) ? '(' + e.modulosPorUnidade + ' módulos)' : ''].filter(Boolean).join(' ');
    if (e.tipo === 'bateria') return [e.fabricante, e.modelo, e.energia ? U.fmtSmart(e.energia, 2) + ' kWh' : ''].filter(Boolean).join(' ');
    if (e.tipo === 'bess') return [e.fabricante, e.modelo, C.specBess(e)].filter(Boolean).join(' ');
    return e.descricao || [e.fabricante, e.modelo].filter(Boolean).join(' ');
  };

  /** Geração mês a mês (kWh, inteiros) com o perfil da localidade, ajustada para somar a geração anual da proposta. */
  C.producaoMensal = function (r) {
    const soma = r.geracaoMeses.reduce(function (a, b) { return a + b; }, 0);
    const ajuste = soma > 0 ? r.geracaoAnual / soma : 1;
    return r.geracaoMeses.map(function (v) { return U.round(v * ajuste, 0); });
  };

  /** Descrição do sistema no subtítulo do gráfico de produção: módulos | inversores | perdas | cidade. */
  C.descricaoSistema = function (r, prem) {
    const mod = r.modulo, inv = r.inversor;
    return [
      mod ? r.nModulos + ' Módulos ' + mod.fabricante + ' ' + U.fmt(mod.potencia, 0) + 'W' : '',
      inv ? r.nInversores + (r.nInversores > 1 ? (r.micro ? ' Microinversores ' : ' Inversores ') : (r.micro ? ' Microinversor ' : ' Inversor ')) + inv.fabricante + ' ' + U.fmtSmart(inv.potencia, 2) + 'kW' : '',
      'Perdas: ' + U.fmtSmart((1 - prem.pr) * 100, 1) + '%' + (r.telhado3d && !r.telhado3d.ignorado ? ', já com as sombras' : ''),
      [r.cidade, r.uf].filter(Boolean).join('–')
    ].filter(Boolean).join('  |  ');
  };

  /** Classe de tensão da bateria: 'LV' (48 V) ou 'HV' (alta tensão). */
  C.classeBateria = function (b) {
    if (!b) return null;
    if (b.tipoBateria) return b.tipoBateria;
    return pos(b.tensao) && b.tensao > 60 ? 'HV' : 'LV';
  };

  /** Classe de bateria aceita pelo inversor híbrido. */
  C.classeBateriaInversor = function (inv) {
    if (!inv) return null;
    if (inv.tipoBateria) return inv.tipoBateria;
    return pos(inv.tensaoBateria) && inv.tensaoBateria > 60 ? 'HV' : 'LV';
  };

  /** Percentual do cadastro (ex.: 95) como fração; aceita também a fração (0,95). */
  function frac(v) {
    const n = pos(v);
    return n ? (n > 1 ? n / 100 : n) : null;
  }

  // valores típicos quando só um dos datasheets informa a eficiência (produto ≈ premissa padrão de 92%)
  C.EF_BATERIA_TIPICA = 0.95;
  C.EF_INVERSOR_BATERIA_TIPICA = 0.97;

  /**
   * Eficiência de ciclo do armazenamento. BESS: a do gabinete (CA–CA). Híbrido: eficiência de ciclo (round-trip) da bateria ×
   * eficiência bateria↔CA do inversor, conforme os datasheets; faltando uma delas usa o valor típico; sem nenhuma, a premissa.
   */
  C.eficienciaCiclo = function (bat, inv, prem, bess) {
    const eb = bat ? frac(bat.eficiencia) : null;
    if (bess) return eb || prem.hibrido.eficiencia;
    const ei = inv ? frac(inv.efBateria) : null;
    if (eb == null && ei == null) return prem.hibrido.eficiencia;
    return (eb == null ? C.EF_BATERIA_TIPICA : eb) * (ei == null ? C.EF_INVERSOR_BATERIA_TIPICA : ei);
  };

  /** DoD: o informado na proposta, o do datasheet ou energia útil ÷ nominal; senão a premissa. */
  C.dodBateria = function (bat, dodProposta, prem) {
    if (pos(dodProposta)) return U.num(dodProposta) / 100;
    if (bat && frac(bat.dod)) return frac(bat.dod);
    if (bat && pos(bat.energiaUtil) && pos(bat.energia)) return Math.min(1, bat.energiaUtil / bat.energia);
    return prem.hibrido.dod;
  };

  /** Voc do módulo no frio (V): coeficiente de Voc do datasheet e temperatura mínima da célula; sem coeficiente, fator das premissas. */
  C.vocFrio = function (m, prem) {
    const coef = U.num(m && m.coefVoc);
    if (isFinite(coef) && coef !== 0) return m.voc * (1 + Math.abs(coef) / 100 * (25 - U.numOr(prem.tempMinima, 0)));
    return m.voc * prem.fatorVocFrio;
  };

  /** Vmp do módulo no calor (V), pelo coeficiente de Voc e a temperatura máxima da célula; sem coeficiente, o Vmp nominal. */
  C.vmpQuente = function (m, prem) {
    // o Vmp cai com a temperatura quase como a potência: usa o coeficiente de Pmáx quando cadastrado; senão o de Voc
    const cp = U.num(m && m.coefPmax);
    const coef = isFinite(cp) && cp !== 0 ? cp : U.num(m && m.coefVoc);
    if (isFinite(coef) && coef !== 0) return m.vmp * (1 - Math.abs(coef) / 100 * (U.numOr(prem.tempMaxCelula, 70) - 25));
    return m.vmp;
  };

  /** Imp do módulo (A): a do datasheet ou Pmáx ÷ Vmp. */
  C.impModulo = function (m) {
    return pos(m && m.imp) || (m && pos(m.vmp) && pos(m.potencia) ? m.potencia / m.vmp : null);
  };

  /** Área ocupada por módulo (m²): a do datasheet ou comprimento × largura. */
  C.areaModulo = function (m) {
    return pos(m && m.area) || (m && pos(m.comprimento) && pos(m.largura) ? m.comprimento * m.largura / 1e6 : null);
  };

  /** Potência contínua de descarga de uma unidade (kW): a do datasheet ou corrente contínua × tensão. */
  C.potenciaUnidade = function (b) {
    if (!b) return null;
    if (pos(b.potencia)) return b.potencia;
    if (pos(b.iDescargaMax) && pos(b.tensao)) return b.iDescargaMax * b.tensao / 1000;
    return null;
  };

  /** Potência de bateria do inversor híbrido (kW): a do datasheet ou corrente máxima × tensão do banco. tipo 'carga' | 'descarga'. */
  C.potenciaBateriaInversor = function (inv, vBanco, tipo) {
    if (!inv) return null;
    if (pos(inv.pBateriaMax)) return inv.pBateriaMax;
    const i = pos(tipo === 'carga' ? inv.iCargaMax : inv.iDescargaMax);
    const v = pos(vBanco) || pos(inv.tensaoBateria);
    return i && v ? i * v / 1000 : null;
  };

  function fasesCompat(inv, ligacao) {
    const tri = /tri/i.test(inv.fases || '');
    if (ligacao === 'tri') return { ok: true, pen: tri ? 0 : 0.3 };
    return { ok: !tri, pen: 0 };
  }

  /** Nº de microinversores para N módulos (cada unidade recebe `modulosPorUnidade` módulos). */
  C.qtdMicro = function (inv, nModulos) {
    const m = pos(inv && inv.modulosPorUnidade) || 1;
    return Math.max(1, Math.ceil(nModulos / m - 1e-9));
  };

  /** Módulo dentro da faixa de potência recomendada pelo fabricante do microinversor? */
  function moduloCompativel(inv, wp) {
    if (!wp) return true;
    if (pos(inv.potModuloMin) && wp < inv.potModuloMin) return false;
    if (pos(inv.potModuloMax) && wp > inv.potModuloMax) return false;
    return true;
  }

  /**
   * Escolhe inversor e quantidade com FDG (fator de dimensionamento global = P_FV / P_inversor, Pcc/Pca) mais próximo do alvo.
   * Microinversores: a quantidade é definida pelo nº de módulos (nMod) e a compatibilidade pela potência do módulo (wp).
   */
  C.sugerirInversor = function (kwp, ligacao, candidatos, prem, potCargasW, nMod, wp) {
    let melhor = null;
    if (!(kwp > 0)) return null;
    (candidatos || []).forEach(function (inv) {
      const pot = pos(inv.potencia);
      if (!pot) return;
      const fc = fasesCompat(inv, ligacao);
      if (!fc.ok) return;
      if (inv.tipo === 'micro') {
        if (!(nMod > 0)) return;
        const n = C.qtdMicro(inv, nMod);
        const fdg = kwp / (n * pot);
        let score = Math.abs(fdg - prem.fdgAlvo) + fc.pen;
        if (fdg < prem.fdgMin || fdg > prem.fdgMax) score += 10;
        if (!moduloCompativel(inv, wp)) score += 20;
        // módulos ociosos na última unidade (ex.: 3 módulos num micro de 4 entradas)
        score += ((n * (pos(inv.modulosPorUnidade) || 1)) - nMod) * 0.02;
        if (!melhor || score < melhor.score) melhor = { inv: inv, n: n, fdg: fdg, score: score };
        return;
      }
      for (let n = 1; n <= 4; n++) {
        const fdg = kwp / (n * pot);
        let score = Math.abs(fdg - prem.fdgAlvo) + fc.pen + (n - 1) * 0.08;
        if (fdg < prem.fdgMin || fdg > prem.fdgMax) score += 10;
        // limites do datasheet: entrada FV máxima e unidades em paralelo (híbrido)
        if (pos(inv.pFVMax) && kwp > inv.pFVMax * n + 1e-9) score += 10;
        if (inv.tipo === 'hibrido' && pos(inv.paraleloMax) && n > inv.paraleloMax) score += 10;
        if (potCargasW > 0) {
          const bk = (pos(inv.potenciaBackup) || pot) * n * 1000;
          if (bk < potCargasW * prem.hibrido.fatorSegurancaInversor) score += 5;
        }
        if (!melhor || score < melhor.score) melhor = { inv: inv, n: n, fdg: fdg, score: score };
      }
    });
    return melhor;
  };

  /**
   * Off-grid: inversores para a potência simultânea das cargas (× fator de segurança, pela potência em modo isolado — EPS/backup —
   * do datasheet) e para o gerador FV (potência FV máxima da entrada MPPT; sem ela, a potência × FDG máximo).
   */
  C.nInversoresOffgrid = function (inv, kwp, potCargasW, prem) {
    const pot = pos(inv && inv.potencia);
    if (!pot) return 1;
    const bk = pos(inv.potenciaBackup) || pot;
    const nCarga = potCargasW > 0 ? Math.ceil(potCargasW * prem.hibrido.fatorSegurancaInversor / (bk * 1000) - 1e-9) : 1;
    const nFV = kwp > 0 ? Math.ceil(kwp / (pos(inv.pFVMax) || pot * prem.fdgMax) - 1e-9) : 1;
    return Math.max(1, nCarga, nFV);
  };

  /** Off-grid: o inversor (híbrido/off-grid) que atende as cargas e o gerador com menos unidades e menos sobra de potência. */
  C.sugerirInversorOffgrid = function (kwp, ligacao, candidatos, prem, potCargasW, picoW) {
    let melhor = null;
    (candidatos || []).forEach(function (inv) {
      const pot = pos(inv.potencia);
      if (!pot) return;
      const fc = fasesCompat(inv, ligacao);
      if (!fc.ok) return;
      const n = C.nInversoresOffgrid(inv, kwp, potCargasW, prem);
      const bk = (pos(inv.potenciaBackup) || pot) * n * 1000;
      let score = n + fc.pen;
      if (potCargasW > 0) score += Math.max(0, bk / (potCargasW * prem.hibrido.fatorSegurancaInversor) - 1) * 0.3;
      if (pos(inv.paraleloMax) && n > inv.paraleloMax) score += 10;
      if (picoW > 0 && pos(inv.surtoKW) && inv.surtoKW * n * 1000 < picoW) score += 3;
      if (!melhor || score < melhor.score) melhor = { inv: inv, n: n, fdg: kwp > 0 ? kwp / (n * pot) : 0, score: score };
    });
    return melhor;
  };

  function qtdRegra(regra, fator, q) {
    const f = U.numOr(fator, 1);
    switch (regra) {
      case 'porModulo': return Math.ceil(q.nMod * f - 1e-9);
      case 'porInversor': return Math.ceil(q.nInv * f - 1e-9);
      case 'porMppt': return Math.ceil(q.mppts * f - 1e-9);
      case 'porBateria': return Math.ceil(q.nBat * f - 1e-9);
      case 'fixa':
      default: return f;
    }
  }

  /* ---------------------------------------------------------------- materiais: proposta solar × propostas avulsas */

  C.USOS_MATERIAL = [
    { id: 'solar', label: 'Proposta solar', desc: 'Lista de materiais do sistema fotovoltaico' },
    { id: 'avulsa', label: 'Propostas avulsas', desc: 'Materiais utilizados nas propostas de serviços' },
    { id: 'ambas', label: 'Proposta solar e avulsas', desc: 'Aparece nas duas listas' }
  ];

  const materiaisAvulsas = new WeakMap();
  /** Ids dos materiais do cadastro já usados em propostas avulsas. */
  function idsMateriaisAvulsas(avulsas) {
    if (!Array.isArray(avulsas)) return {};
    let ids = materiaisAvulsas.get(avulsas);
    if (!ids) {
      ids = {};
      avulsas.forEach(function (a) { (a.materiais || []).forEach(function (m) { if (m.equipamentoId) ids[m.equipamentoId] = true; }); });
      materiaisAvulsas.set(avulsas, ids);
    }
    return ids;
  }

  /**
   * Onde o material do cadastro é usado: 'solar' (lista de materiais da proposta solar), 'avulsa' (propostas avulsas) ou 'ambas'.
   * Materiais gravados antes desta escolha: os do catálogo inicial são da proposta solar; os criados pelo usuário e já usados
   * em propostas avulsas ficam só nas avulsas (entravam sozinhos nas propostas solares).
   */
  C.usoMaterial = function (e, ctx) {
    if (e && e.tipo === 'refrigeracao') return 'avulsa';   // materiais e insumos de refrigeração: só nas propostas de serviços
    if (!e || e.tipo !== 'material') return 'solar';
    if (e.uso === 'solar' || e.uso === 'avulsa' || e.uso === 'ambas') return e.uso;
    const naAvulsa = !!idsMateriaisAvulsas(ctx && ctx.avulsas)[e.id];
    if (/^mat-/.test(String(e.id))) return naAvulsa ? 'ambas' : 'solar';
    return naAvulsa ? 'avulsa' : 'ambas';
  };

  /** Item da lista da proposta solar gerado a partir de um material das propostas avulsas (não pertence ao sistema). */
  C.itemDeAvulsa = function (it, ctx) {
    if (!it || it.manual || !it.equipamentoId) return false;
    const eq = porId(ctx.equipamentos, it.equipamentoId);
    return !!eq && eq.tipo === 'material' && C.usoMaterial(eq, ctx) === 'avulsa';
  };

  /**
   * Infraestrutura elétrica CA: a soma da lista de materiais CA (quantidade × custo) ou o valor informado. Propostas gravadas
   * antes da lista não têm infraModo e continuam com o valor informado.
   */
  C.totalMateriaisCA = function (lista) {
    return U.round((lista || []).reduce(function (s, m) { return s + U.numOr(m && m.qtd, 0) * U.numOr(m && m.custo, 0); }, 0), 2);
  };
  C.infraValor = function (p) { return p && p.infraModo === 'lista' ? C.totalMateriaisCA(p.materiaisCA) : U.numOr(p && p.infraValor, 0); };

  /**
   * Proposta em aberto acompanha os custos do cadastro alterados depois da última gravação (pedidos de compra lançados em
   * Materiais e acessórios): custo da lista de materiais CA e preço dos materiais da lista do kit. Preços digitados depois da
   * última compra ficam como estão. Devolve {n, infraAntes, infraDepois} ou null quando nada mudou.
   */
  C.atualizarCustosProposta = function (p, ctx) {
    const desde = String(p.atualizadoEm || '');
    const eqs = {};
    (ctx.equipamentos || []).forEach(function (e) { eqs[e.id] = e; });
    const mudou = function (eq) { return !!eq && eq.tipo === 'material' && String(eq.custoAtualizadoEm || eq.atualizadoEm || '') > desde; };
    const infraAntes = C.infraValor(p);
    let n = 0;
    (p.materiaisCA || []).forEach(function (m) {
      const eq = eqs[m.equipamentoId];
      if (!mudou(eq)) return;
      const c = U.num(eq.custo) > 0 ? U.num(eq.custo) : U.numOr(eq.preco, 0);
      if (c > 0 && Math.abs(c - U.numOr(m.custo, 0)) > 0.00005) { m.custo = c; n++; }
    });
    (p.itens || []).forEach(function (it) {
      const eq = !it.manual && eqs[it.equipamentoId];
      if (!mudou(eq)) return;
      const pr = U.numOr(eq.preco, 0);
      if (pr > 0 && Math.abs(pr - U.numOr(it.precoUnit, 0)) > 0.005) { it.precoUnit = pr; n++; }
    });
    if (!n) return null;
    if (p.infraModo === 'lista') p.infraValor = C.totalMateriaisCA(p.materiaisCA);
    return { n: n, infraAntes: infraAntes, infraDepois: C.infraValor(p) };
  };

  /** Combinação de kits de estrutura (ex.: kits p/ 4 e p/ 2 módulos) cobrindo N módulos. */
  C.combinarKits = function (kits, nMod) {
    const ord = kits.slice().filter(function (k) { return pos(k.fator); }).sort(function (a, b) { return b.fator - a.fator; });
    const res = [];
    let resto = nMod;
    ord.forEach(function (k, i) {
      if (resto <= 0) return;
      const q = i === ord.length - 1 ? Math.ceil(resto / k.fator) : Math.floor(resto / k.fator);
      if (q > 0) { res.push({ eq: k, qtd: q }); resto -= q * k.fator; }
    });
    return res;
  };

  /**
   * Gera a lista de materiais a partir do dimensionamento.
   * opcoes: {fv: incluir itens do sistema FV, armazenamento: nº de unidades de bateria/BESS}
   */
  C.gerarItens = function (p, r, ctx, opcoes) {
    const o = opcoes || {};
    const comFV = o.fv !== false;
    const nArm = o.armazenamento != null ? o.armazenamento : (r.hibrido ? r.hibrido.nBaterias : 0);
    const itens = [];
    const add = function (eq, categoria, qtd, unidade) {
      if (!(qtd > 0)) return;
      itens.push({
        id: U.uid(), equipamentoId: eq.id, categoria: categoria, descricao: C.descEquip(eq),
        qtd: qtd, unidade: unidade || eq.unidade || 'un', precoUnit: U.numOr(eq.preco, 0), garantia: C.garantiaEquip(eq)
      });
    };
    if (comFV && r.modulo) add(r.modulo, 'modulo', r.nModulos, 'un');
    if (comFV && r.inversor) add(r.inversor, 'inversor', r.nInversores, 'un');
    if (r.hibrido && r.hibrido.bateria) add(r.hibrido.bateria, r.hibrido.bateria.tipo === 'bess' ? 'bess' : 'bateria', nArm, 'un');
    if (!comFV) return itens;

    const q = {
      nMod: r.nModulos, nInv: r.nInversores,
      mppts: (pos(r.inversor && r.inversor.mppts) || 1) * r.nInversores,
      nBat: nArm
    };
    const ativos = (ctx.equipamentos || []).filter(function (e) { return e.ativo !== false && e.autoIncluir; });
    // aplicaEm: ambos | ongrid | hibrido (sistemas com baterias: híbrido e off-grid) | offgrid | bess (tipo de sistema) ou
    // string | micro (topologia do inversor)
    const ehMicro = !!(r.inversor && r.inversor.tipo === 'micro');
    const aplica = function (e) {
      const a = e.aplicaEm || 'ambos';
      if (a === 'ambos') return true;
      if (a === 'micro') return ehMicro;
      if (a === 'string') return !ehMicro;
      if (a === 'hibrido') return p.tipoSistema === 'hibrido' || p.tipoSistema === 'offgrid';
      return a === p.tipoSistema;
    };

    const estruturas = ativos.filter(function (e) {
      return e.tipo === 'estrutura' && (!e.telhado || e.telhado === 'Todos' || e.telhado === p.telhado) && aplica(e);
    });
    C.combinarKits(estruturas.filter(function (e) { return e.regra === 'kitModulos'; }), r.nModulos)
      .forEach(function (k) { add(k.eq, 'estrutura', k.qtd); });
    estruturas.filter(function (e) { return e.regra !== 'kitModulos'; })
      .forEach(function (e) { add(e, 'estrutura', qtdRegra(e.regra, e.fator, q)); });

    ativos.filter(function (e) { return e.tipo === 'material' && aplica(e) && C.usoMaterial(e, ctx) !== 'avulsa'; })
      .forEach(function (e) { add(e, 'material', qtdRegra(e.regra, e.fator, q)); });

    return itens;
  };

  C.textoEstrutura = function (itens, ctx) {
    const est = (itens || []).filter(function (i) { return i.categoria === 'estrutura'; });
    if (!est.length) return '';
    const fabs = [];
    const partes = est.map(function (i) {
      const eq = porId(ctx.equipamentos, i.equipamentoId);
      if (eq && eq.fabricante && fabs.indexOf(eq.fabricante) < 0) fabs.push(eq.fabricante);
      const nome = (eq && eq.resumo) || i.descricao;
      return eq && eq.regra === 'kitModulos' ? U.fmtSmart(i.qtd, 2) + '× ' + nome : U.fmtSmart(i.qtd, 2) + ' ' + nome;
    });
    return (fabs.length ? fabs.join(' / ') + ' — ' : '') + partes.join(' + ');
  };

  C.qtdTxt = function (item) {
    const u = (item.unidade || 'un').trim();
    const q = U.fmtSmart(item.qtd, 2);
    if (!u || u === 'un' || u === 'unid') return q;
    if (u === 'm') return q + 'm';
    return q + ' ' + u;
  };

  /* ---------------------------------------------------------------- financeiro */

  /**
   * Ano de referência dos destaques da proposta (redução da conta, economia do mês e quadro "Quanto você economiza"): o 1º ano ou,
   * com o ECR incluído nos cálculos e cobrado a partir do 2º ano (proposta emitida no ano anterior ao início da cobrança), o 1º ano
   * com o encargo — na prática, o sistema já opera com o ECR.
   */
  C.anoReferencia = function (fin) {
    const anos = fin && fin.anos;
    if (!anos || !anos.length) return null;
    const e = fin.ecr;
    if (e && e.modo === 'incluso' && !(anos[0].ecrMes > 0) && e.primeiro && e.primeiro.n === 2 && anos[1]) return anos[1];
    return anos[0];
  };

  /** Data ISO (aaaa-mm-dd) mais n dias. */
  function somarDias(iso, n) {
    const p = String(iso || '').slice(0, 10).split('-').map(function (x) { return parseInt(x, 10); });
    if (p.length !== 3 || p.some(function (x) { return !isFinite(x); })) return '';
    return new Date(Date.UTC(p[0], p[1] - 1, p[2] + (n || 0))).toISOString().slice(0, 10);
  }
  C._somarDias = somarDias;

  /**
   * Tarifa Hora Certa (REN ANEEL 1.192/2026; NT Conjuntas 14 e 18/2026) na proposta do grupo B convencional: a partir de que ano a conta passa
   * para a tarifa por horário, com e sem o sistema, por quê, as tarifas e os componentes por posto da concessionária (classe da proposta) e o
   * consumo dividido pelos postos (perfil informado ou o médio da classe). Modos: 'auto' (regras da ANEEL), 'sempre', 'ano' e 'nao'.
   * Regras ('auto'): a geração conectada a partir do corte (05/04/2027) entra já, sem opção de saída nem tarifa plana; a conectada antes entra
   * pela etapa (abril de 2028, 2029 e 2031) cuja média mensal do ano de referência — a energia puxada da rede, sem o autoconsumo, ou a injetada,
   * o que for maior — alcança o limite (1.800, 1.000 e 500 kWh); sem o sistema, pela média de consumo. Quem entra por etapa pode ficar na tarifa
   * plana temporária (`plana` acima da convencional) por `planaAnos` anos: o fluxo usa a conta mais barata nesses anos.
   * Devolve null quando não se aplica; `info` explica (ex.: consumo abaixo da última etapa, com e sem o sistema = adesão voluntária).
   */
  C.horaCerta = function (p, r, prem, conc, classe, anoBase) {
    const modo = p.horaCerta === 'auto' || p.horaCerta === 'sempre' || p.horaCerta === 'ano' ? p.horaCerta : 'nao';
    if (modo === 'nao' || r.grupo !== 'B' || r.modalidade.id !== 'conv' || r.offgridAtivo) return null;
    const hcP = Object.assign({}, D.premissas.horaCerta, prem.horaCerta || {});
    const cls = String((classe && classe.id) || '');
    const perfil = /Rural/i.test(cls) ? { p: hcP.rurPonta, i: hcP.rurInter } : (/Residencial/i.test(cls) ? { p: hcP.resPonta, i: hcP.resInter } : { p: hcP.comPonta, i: hcP.comInter });
    const fP = U.num(p.horaCertaPonta), fI = U.num(p.horaCertaInter);
    const pPonta = isFinite(fP) && String(p.horaCertaPonta).trim() !== '' ? fP : U.numOr(perfil.p, 0.1);
    const pInter = isFinite(fI) && String(p.horaCertaInter).trim() !== '' ? fI : U.numOr(perfil.i, 0.07);
    const kwhTxt = function (v) { return U.fmt(v, 0) + ' kWh/mês'; };
    // etapas: ano de entrada (abril), limite de consumo e ano de referência da média
    const etapas = [[hcP.ano1, hcP.kwh1, hcP.ref1], [hcP.ano2, hcP.kwh2, hcP.ref2], [hcP.ano3, hcP.kwh3, hcP.ref3]]
      .map(function (e) { const ano = parseInt(e[0], 10); return { ano: ano, kwh: U.num(e[1]), ref: parseInt(e[2], 10) || ano - 2 }; })
      .filter(function (e) { return e.ano > 0 && e.kwh > 0; }).sort(function (a, b) { return a.ano - b.ano; });
    const minKwh = etapas.length ? Math.min.apply(null, etapas.map(function (e) { return e.kwh; })) : 0;
    // sem o sistema: a média de consumo (tudo vem da rede)
    const etSem = etapas.find(function (e) { return r.consumoMedio >= e.kwh; }) || null;
    // conexão prevista: a informada na proposta ou a data da proposta mais o prazo padrão
    const conexao = /^\d{4}-\d{2}-\d{2}/.test(String(p.horaCertaConexao || '')) ? String(p.horaCertaConexao).slice(0, 10)
      : somarDias(p.data || U.todayISO(), Math.max(0, parseInt(hcP.diasConexao, 10) || 0));
    const anoCon = U.anoDe(conexao), mesCon = Math.max(0, Math.min(11, (parseInt(conexao.slice(5, 7), 10) || 1) - 1));
    // com o sistema: média mensal da energia puxada da rede (sem o autoconsumo, que acontece de dia) e da injetada
    const G = r.kwp > 0 ? (r.geracaoAnual || 0) / 12 : 0;
    const autoc = Math.min(U.numOr(r.simultaneidade, 0) * G, r.consumoMedio * Math.max(0, 1 - pPonta - pInter));
    const rede = Math.max(0, r.consumoMedio - autoc), inj = Math.max(0, G - autoc);
    const medida = function (e) {
      const m0 = anoCon < e.ref ? 0 : (anoCon > e.ref ? 12 : mesCon); // meses do ano de referência ainda sem o sistema
      const c = (m0 * r.consumoMedio + (12 - m0) * rede) / 12, i = (12 - m0) * inj / 12;
      return { consumo: c, injecao: i, valor: Math.max(c, i), semSistema: m0 >= 12 };
    };
    const pl = { fator: Math.max(0, U.numOr(hcP.plana, 0)), anos: Math.max(0, parseInt(hcP.planaAnos, 10) || 0) };
    const comPlana = pl.fator > 0 && pl.anos > 0;
    let desde = null, desdeSem = null, motivo = '', novaGD = false, etCom = null, medCom = null, planaAte = null, planaAteSem = null;
    if (modo === 'sempre') { desde = desdeSem = anoBase; motivo = 'desde o início'; }
    else if (modo === 'ano') { desde = desdeSem = parseInt(p.horaCertaAno, 10) || anoBase; motivo = 'a partir de ' + desde + ' (informado na proposta)'; }
    else {
      if (etSem) { desdeSem = Math.max(anoBase, etSem.ano); if (comPlana) planaAteSem = etSem.ano + pl.anos - 1; }
      const corte = String(hcP.corteNovasGD || '');
      const ampliacao = !!p.horaCertaAmpliacao;
      if (corte && conexao >= corte && !ampliacao) {
        novaGD = true;
        desde = Math.max(anoBase, anoCon);
        motivo = 'conexão do sistema prevista para ' + U.dataBR(conexao) + ', a partir de ' + U.dataBR(corte) + ': a nova geração distribuída entra na Hora Certa ' +
          'na ligação, sem opção de saída nem tarifa plana';
      } else {
        etCom = etapas.find(function (e) { return medida(e).valor >= e.kwh; }) || null;
        if (etCom) {
          medCom = medida(etCom);
          desde = Math.max(anoBase, etCom.ano);
          if (comPlana) planaAte = etCom.ano + pl.anos - 1;
          motivo = (ampliacao && conexao >= corte ? 'ampliação de usina já conectada (não conta como nova geração); ' : '') +
            (medCom.semSistema ? 'consumo médio de ' + kwhTxt(r.consumoMedio) + ' em ' + etCom.ref + ', antes do sistema'
            : (medCom.injecao > medCom.consumo ? 'energia injetada' : 'energia puxada da rede') + ' de ' + kwhTxt(medCom.valor) + ' em ' + etCom.ref + ' (média com o sistema)') +
            ', a partir de ' + kwhTxt(etCom.kwh) + ': etapa de abril de ' + etCom.ano;
        } else if (etSem) {
          const mm = medida(etapas[etapas.length - 1]);
          motivo = (ampliacao && conexao >= corte ? 'ampliação de usina já conectada (não conta como nova geração); ' : '') +
            'com o sistema, a energia puxada da rede (' + kwhTxt(mm.consumo) + ') e a injetada (' + kwhTxt(mm.injecao) + ') ficam abaixo de ' + kwhTxt(minKwh) +
            ': a conta continua na tarifa convencional; sem o sistema, entraria na Hora Certa em abril de ' + etSem.ano;
        } else {
          return { aplicavel: false, info: 'Tarifa Hora Certa: consumo e injeção abaixo de ' + kwhTxt(minKwh) + ', com e sem o sistema — adesão voluntária, não considerada.' };
        }
      }
    }
    const t = App.Energia.tarifasHoraCerta(conc, classe ? classe.tarifa : 'B1');
    if (t.faltando.length) return { aplicavel: false, info: 'Tarifa Hora Certa: cadastre ' + t.faltando.join(', ') + ' da concessionária (Cadastros › Concessionárias) para considerá-la.' };
    return {
      aplicavel: true, modo: modo, desde: desde, desdeSem: desdeSem, motivo: motivo, t: t, perfil: { p: pPonta, i: pInter },
      perfilInformado: (isFinite(fP) && String(p.horaCertaPonta).trim() !== '') || (isFinite(fI) && String(p.horaCertaInter).trim() !== ''),
      consumo: App.Energia.consumoHoraCerta(r.consumoMedio, pPonta, pInter), horario: (conc && conc.horarioPonta) || '',
      conexao: conexao, novaGD: novaGD, corte: String(hcP.corteNovasGD || ''),
      enquadramento: { rede: rede, injecao: inj, autoconsumo: autoc, etapa: etCom, medida: medCom, etapaSem: etSem },
      plana: modo === 'auto' && comPlana && (planaAte != null || planaAteSem != null) ? { fator: pl.fator, anos: pl.anos, ate: planaAte, ateSem: planaAteSem } : null
    };
  };

  /** Redução da conta com o sistema no ano (fração). */
  C.reducaoConta = function (a) { return a && a.contaSem > 0 ? 1 - a.contaCom / a.contaSem : 0; };

  /**
   * Sol ao longo do dia: parcela da geração em cada hora (6h às 18h, perfil senoidal de um dia de céu limpo) e as janelas de melhor
   * uso — "melhor" (≥ 85% do pico: 10h às 14h) e "boa" (≥ 70%: 9h às 15h).
   */
  C.SOL_HORAS = (function () {
    const ini = 6, dur = 12, horas = [];
    for (let h = ini; h < ini + dur; h++) horas.push({ h: h, parcela: (Math.cos(Math.PI * (h - ini) / dur) - Math.cos(Math.PI * (h + 1 - ini) / dur)) / 2 });
    return { horas: horas, melhor: [10, 14], boa: [9, 15], ponto: 12 };
  })();

  /**
   * Controle de injeção (página opcional da proposta): a menor injeção na rede para a menor fatura, sem sair da compensação (SCEE).
   * No ano de referência dos destaques (C.anoReferencia), com o Fio B e o ECR da proposta, compara a proposta sem controle, a gestão de
   * cargas (consumo comandado no horário de sol: automação e hábitos), a bateria (híbrido: o excedente carrega o banco e abastece a casa à
   * noite), a gestão com a bateria de melhor retorno e a menor injeção possível (gestão + bateria para todo o excedente). Cada kWh usado na
   * hora abate a tarifa inteira; injetado, abate a tarifa menos o Fio B e o ECR — por isso trocar injeção por consumo reduz a conta, e
   * diminuir o gerador não. A melhor solução é a de maior VPL. r: resultado de C.calcular; extra: {kwInversor}.
   */
  C.otimizacao = function (r, p, prem, extra) {
    const E = App.Energia;
    const cen = r.cen, base = r.fin;
    if (!cen || !cen.entFluxo || !base || !base.anos || !base.anos.length) return null;
    const ot = Object.assign({}, D.premissas.otimizacao, prem.otimizacao || {});
    const ar = prem.armazenamento, hb = prem.hibrido;
    const ref = C.anoReferencia(base) || base.anos[0];
    const k = ref.n - 1;
    const ent = cen.entFluxo;
    const dias = 365 / 12;
    const s0 = Math.max(0, Math.min(1, U.numOr(ent.s, 0)));
    const resumo = function (f, inv, extraInv) {
      const a = f.anos[k];
      return { investimento: inv, extra: extraInv || 0, injetadaMes: a.injetada / 12, compensadaMes: a.compensadaMes, contaCom: a.contaCom, contaSem: a.contaSem,
        economiaMes: a.economiaMes, reducao: C.reducaoConta(a), fioBMes: a.fioBMes, ecrMes: a.ecrMes || 0, payback: f.paybackSimples, tir: f.tir, tirAcima: f.tirAcima,
        vpl: f.vpl, economiaTotal: f.economiaTotal };
    };
    const indicadoresInc = function (f, fRef, inc) {
      if (!(inc > 0)) return { paybackInc: null, vplInc: f.vpl - fRef.vpl, tirInc: null };
      const ind = E.indicadores(inc, f.anos.map(function (a, i) { return a.liq - fRef.anos[i].liq; }), prem.tma);
      return { paybackInc: ind.paybackSimples, vplInc: ind.vpl, tirInc: ind.tir };
    };
    const geracaoMes = ref.geracao / 12, injetadaMes = ref.injetada / 12;
    const o = {
      ano: ref.ano, s0: s0, geracaoMes: geracaoMes, autoconsumoMes: Math.max(0, geracaoMes - injetadaMes), injetadaMes: injetadaMes, compensadaMes: ref.compensadaMes,
      fioBkWh: ref.compensadaMes > 0 ? ref.fioBCalcMes / ref.compensadaMes : 0, ecrkWh: ref.ecrTarifa || 0, fioBMes: ref.fioBMes, ecrMes: ref.ecrMes || 0,
      piso: r.grupo === 'B' ? ref.custoDisp + ref.cosip : null, contaBase: ref.contaCom, sol: C.SOL_HORAS, solucoes: [], motivos: []
    };
    o.custoRedeMes = o.fioBMes + o.ecrMes;
    o.custoRedekWh = o.fioBkWh + o.ecrkWh;
    // quanto vale cada kWh no ano: usado na hora, injetado (tarifa − Fio B − ECR) e guardado na bateria (perdas do ciclo e desgaste)
    const eta = U.numOr(hb.eficiencia, 0.92), dod = U.numOr(hb.dod, 0.9), mod = Math.max(0.5, U.numOr(ot.bateriaKwh, 5.12));
    const ciclos = Math.max(1, U.numOr(ar.ciclosPadrao, 6000));
    // na Hora Certa a bateria descarrega primeiro na ponta: o kWh guardado vale a tarifa de ponta
    o.valor = { uso: ref.tarifa, injetado: Math.max(0, ref.tarifa - o.custoRedekWh), bateria: (ref.horaCerta && ref.tarifaPonta ? ref.tarifaPonta : ref.tarifa) * eta,
      bateriaNaPonta: !!(ref.horaCerta && ref.tarifaPonta), desgaste: U.numOr(ot.bateriaPreco, 0) / (mod * dod * ciclos), eta: eta };
    const linhaBase = Object.assign({ id: 'base', nome: 'Esta proposta, sem controle', s: s0 }, resumo(base, r.total));
    o.solucoes.push(linhaBase);
    // gestão de cargas: o consumo comandado no horário de sol (automação e hábitos) aumenta o consumo na hora
    const qInf = U.num(p.cargasComandaveis);
    const Q = qInf > 0 ? qInf : Math.max(0, U.numOr(ot.gestaoPontos, 0.25)) * geracaoMes / dias;
    const sG = Math.min(0.9, s0 + (geracaoMes > 0 ? Q * dias / geracaoMes : 0));
    const kitG = Math.max(0, U.numOr(ot.kitGestao, 0));
    let fG = null, linhaG = null;
    if (sG > s0 + 0.005) {
      fG = E.fluxo(Object.assign({}, ent, { s: sG, investimento: r.total + kitG }));
      linhaG = Object.assign({ id: 'gestao', nome: 'Gestão de cargas (' + U.fmt(sG * 100, 0) + '% usado na hora)', s: sG, kwhDia: Q }, resumo(fG, r.total + kitG, kitG), indicadoresInc(fG, base, kitG));
      o.solucoes.push(linhaG);
    }
    o.gestao = { kwhDia: Q, informado: qInf > 0, s: sG, kit: kitG };
    // bateria (só nas propostas sem armazenamento): o excedente do dia carrega o banco e abastece a casa à noite
    if (!r.armazenamentoAtivo && injetadaMes > 1) {
      const kwInv = Math.max(0, U.numOr(extra && extra.kwInversor, r.kwp));
      const vida = Math.max(1, Math.min(U.numOr(ar.vidaCalendario, 15), ciclos / 365));
      const nLim = Math.max(1, parseInt(ot.maxModulos, 10) || 6);
      const simular = function (n, s, invBase) {
        const capNom = n * mod, capUtil = capNom * dod;
        const inc = n * U.numOr(ot.bateriaPreco, 0) + kwInv * U.numOr(ot.hibridoPorKw, 0);
        const f = E.fluxo(Object.assign({}, ent, {
          s: s, investimento: invBase + inc, estrategia: 'ponta',
          consumoProprio: (ent.consumoProprio || 0) + U.numOr(hb.consumoProprioW, 40) * 24 * dias / 1000,
          arm: { capUtil: capUtil, potencia: kwInv, eta: eta, degradacao: ar.degradacao, vida: vida, custoTroca: n * U.numOr(ot.bateriaPreco, 0) * U.numOr(ar.trocaPct, 0.6), reserva: 0 }
        }));
        return { n: n, capNominal: capNom, capUtil: capUtil, incremento: inc, kwInversor: kwInv, vida: vida, fin: f };
      };
      // nº de módulos para guardar todo o excedente do dia (limitado nas premissas)
      const nTudo = function (fRef) { const injDia = fRef.anos[k].injetada / 365; return Math.max(1, Math.min(nLim, Math.ceil(injDia / (mod * dod) - 1e-9))); };
      const melhor = function (s, invBase, fRef) {
        const nMax = nTudo(fRef);
        const pedido = U.num(p.otimBateriaKwh);
        if (pedido > 0) return simular(Math.max(1, Math.ceil(pedido / mod - 1e-9)), s, invBase);
        let b = null;
        for (let n = 1; n <= nMax; n++) { const x = simular(n, s, invBase); if (!b || x.fin.vpl > b.fin.vpl + 0.5) b = x; }
        return b;
      };
      const linhaBat = function (id, nome, x, fRef, s, invBase) {
        const l = Object.assign({ id: id, nome: nome, s: s, bateria: { n: x.n, capNominal: x.capNominal, capUtil: x.capUtil, incremento: x.incremento, kwInversor: x.kwInversor, vida: x.vida } },
          resumo(x.fin, invBase + x.incremento, invBase + x.incremento - r.total), indicadoresInc(x.fin, fRef, x.incremento));
        l.economiaExtraMes = x.fin.anos[k].economiaMes - fRef.anos[k].economiaMes;
        return l;
      };
      const kwh = function (x) { return U.fmtSmart(x.capNominal, 2) + ' kWh'; };
      const bS = melhor(s0, r.total, base);
      o.solucoes.push(linhaBat('bateria', 'Bateria de ' + kwh(bS) + ' (híbrido)', bS, base, s0, r.total));
      let bG = null;
      if (fG) {
        bG = melhor(sG, r.total + kitG, fG);
        o.solucoes.push(linhaBat('gestaoBateria', 'Gestão de cargas + bateria de ' + kwh(bG), bG, fG, sG, r.total + kitG));
      }
      // a menor injeção possível: gestão (se houver) + bateria para todo o excedente do dia
      const sM = fG ? sG : s0, invM = fG ? r.total + kitG : r.total, fM = fG || base;
      const nM = nTudo(fM);
      const ultima = o.solucoes[o.solucoes.length - 1];
      if (!(ultima.bateria && ultima.bateria.n === nM)) {
        const xM = simular(nM, sM, invM);
        o.solucoes.push(linhaBat('minimo', (fG ? 'Gestão de cargas + bateria de ' : 'Bateria de ') + kwh(xM), xM, fM, sM, invM));
      }
      o.bateriaPronta = kwInv * U.numOr(ot.hibridoPorKw, 0);
    }
    // a melhor solução (maior VPL; empate: menor investimento) e a de menor injeção
    const melhorSol = o.solucoes.reduce(function (m, x) { return !m || x.vpl > m.vpl + 1 || (Math.abs(x.vpl - m.vpl) <= 1 && x.investimento < m.investimento) ? x : m; }, null);
    const menorInj = o.solucoes.reduce(function (m, x) { return !m || x.injetadaMes < m.injetadaMes - 0.5 ? x : m; }, null);
    o.idealId = melhorSol.id; o.ideal = melhorSol;
    o.menorId = menorInj.id; o.menor = menorInj;
    // os motivos, em linguagem do cliente
    const brl = U.brl, kwhMes = function (v) { return U.fmt(v, 0) + ' kWh/mês'; };
    o.motivos.push('Cada kWh usado na hora abate ' + brl(o.valor.uso) + ' da conta; injetado, abate ' + brl(o.valor.injetado) + '. Trocar injeção por consumo na hora economiza ' +
      brl(o.custoRedekWh) + ' por kWh — e diminuir o gerador não ajuda, porque a energia injetada ainda abate ' + brl(o.valor.injetado) + '.');
    if (linhaG) o.motivos.push('Com a gestão de cargas (cerca de ' + U.fmt(Q, 1) + ' kWh por dia ligados no horário de sol), a injeção cai para ' + kwhMes(linhaG.injetadaMes) +
      ' e a conta para ' + brl(linhaG.contaCom) + (kitG > 0 ? '; o kit de ' + brl(kitG) + ' volta em ' + (linhaG.paybackInc != null ? U.anosMeses(linhaG.paybackInc) : 'mais de ' + base.horizonte + ' anos') + '.' : ', sem investimento.'));
    const lb = o.solucoes.filter(function (x) { return x.bateria; });
    const bRef = lb.find(function (x) { return x.id === 'gestaoBateria'; }) || lb.find(function (x) { return x.id === 'bateria'; });
    if (bRef) {
      o.bateria = Object.assign({}, bRef.bateria, { paybackInc: bRef.paybackInc, vplInc: bRef.vplInc, economiaExtraMes: bRef.economiaExtraMes });
      o.bateriaVale = bRef.vplInc > 0;
      const comG = bRef.id === 'gestaoBateria' ? ', somada à gestão de cargas,' : '';
      o.motivos.push(bRef.economiaExtraMes < 0.5
        ? 'A bateria de ' + U.fmtSmart(bRef.bateria.capNominal, 2) + ' kWh' + comG + ' leva a injeção para ' + kwhMes(bRef.injetadaMes) + ', mas não reduz mais a conta, que já chega ao mínimo: ' +
          'hoje ela se justifica pela segurança na falta de energia, não pela economia.'
        : 'A bateria de ' + U.fmtSmart(bRef.bateria.capNominal, 2) + ' kWh' + comG + ' leva a injeção para ' + kwhMes(bRef.injetadaMes) +
          ' e economiza mais ' + brl(bRef.economiaExtraMes) + ' por mês; o acréscimo de ' + brl(bRef.bateria.incremento) + ' ' +
          (o.bateriaVale ? 'volta em ' + U.anosMeses(bRef.paybackInc) + ': vale a pena.'
            : (bRef.paybackInc != null ? 'só volta em ' + U.anosMeses(bRef.paybackInc) : 'não volta dentro do horizonte') + ': hoje a bateria se justifica pela segurança na falta de energia, não pela economia.'));
    }
    if (menorInj.id !== melhorSol.id) o.motivos.push('Menor injeção possível: ' + menorInj.nome.charAt(0).toLowerCase() + menorInj.nome.slice(1) + ' — ' + kwhMes(menorInj.injetadaMes) +
      ' na rede e conta de ' + brl(menorInj.contaCom) + ', com ' + brl(menorInj.investimento - r.total) + ' a mais de investimento.');
    if (o.bateria && !o.bateriaVale && o.bateriaPronta > 0) o.motivos.push('Para acrescentar baterias no futuro, escolha um inversor híbrido (cerca de ' + brl(o.bateriaPronta) + ' a mais).');
    return o;
  };

  /** Fluxo de caixa de um sistema FV no grupo B convencional (mantido para compatibilidade). */
  C.financeiro = function (o) {
    return App.Energia.fluxo({
      prem: o.prem, anoBase: o.anoBase, investimento: o.investimento,
      tarifas: { grupo: 'B', modalidade: 'conv', conv: o.tarifa, ponta: o.tarifa, inter: o.tarifa, fp: o.tarifa, referencia: o.tarifa },
      consumo: { p: 0, i: 0, fp: o.consumoMedio }, demanda: null, disp: o.disp, cosip: o.cosip, tusd: o.tusd,
      s: o.simultaneidade, geracaoAnual1: o.geracaoAnual1, estrategia: null, ecr: o.ecr || null, horaCerta: o.horaCerta || null
    });
  };

  /**
   * Off-grid: o investimento comparado ao gerador a diesel que atenderia a mesma demanda (custo evitado: litros × preço do diesel +
   * manutenção, com reajuste anual) e a troca do banco ao fim da vida. Sem comparação: os indicadores ficam em branco.
   * o: {prem, anoBase, investimento, energiaAno (kWh/ano das cargas), custoKwh (R$/kWh do diesel no ano 1), reajuste, vidaBat, custoTroca,
   *     litrosKwh, comparar}
   */
  C.finOffgrid = function (o) {
    const prem = o.prem, E = App.Energia;
    const H = Math.max(1, parseInt(prem.horizonte, 10) || 25);
    const anos = [];
    let acum = -o.investimento, somaLiq = 0, idade = 0;
    for (let n = 1; n <= H; n++) {
      const fR = Math.pow(1 + (o.reajuste || 0), n - 1);
      const custo = o.energiaAno * o.custoKwh * fR;
      let extra = 0;
      if (o.vidaBat > 0 && idade >= o.vidaBat) { idade = 0; extra = o.custoTroca || 0; }
      idade += 1;
      const liq = custo - extra;
      acum += liq; somaLiq += liq;
      anos.push({ n: n, ano: o.anoBase + n - 1, geracao: o.energiaAno, tarifa: o.custoKwh * fR, contaSem: custo / 12, contaCom: 0, economiaMes: custo / 12,
        bruta: custo, extra: extra, liq: liq, acumulado: acum, litros: o.energiaAno * (o.litrosKwh || 0), fioB: 0, fioBMes: 0, injetada: 0, compensada: 0, minimo: false,
        beneficioBackup: 0, descarga: 0, reducaoKW: 0, demandaCom: 0, demandaSem: 0 });
    }
    const ind = E.indicadores(o.investimento, anos.map(function (a) { return a.liq; }), prem.tma);
    anos.forEach(function (a, k) { a.descontado = ind.descontados[k]; });
    const semComp = !o.comparar || !(o.custoKwh > 0);
    return {
      anos: anos, horizonte: H, semComparacao: semComp, custoKwhDiesel: o.custoKwh, litrosAno: o.energiaAno * (o.litrosKwh || 0),
      litrosKwh: o.litrosKwh || 0, dieselPreco: o.dieselPreco || 0, manutKwh: o.manutKwh || 0,
      economiaMes1: anos[0].economiaMes, economiaAno1: anos[0].bruta, beneficioAno1: anos[0].bruta,
      paybackSimples: semComp ? null : ind.paybackSimples, paybackDescontado: semComp ? null : ind.paybackDescontado,
      vpl: semComp ? null : ind.vpl, tir: semComp ? null : ind.tir, tirAcima: semComp ? false : ind.tirAcima,
      co2t: o.energiaAno * (o.litrosKwh || 0) * H * (prem.offgrid ? prem.offgrid.fatorCO2Diesel : 2.68) / 1000,
      economiaTotal: somaLiq, kwhDeslocadosAno1: 0, reducaoKW1: 0, contasMes1: null,
      projecao: anos.filter(function (a) { return a.n <= 6 || a.n % 5 === 0; })
    };
  };

  /**
   * Faixas de instalação por módulo do preço pela margem: 1 (automática), 2 e 3, com o valor de cada uma nas premissas de preço.
   * O número gravado na proposta é o da faixa (a 2 continua sendo a 2), para as propostas já feitas manterem o preço;
   * outro valor qualquer volta à faixa 1. Premissas gravadas antes da faixa 3 usam o valor padrão dela.
   */
  C.faixaInstalacao = function (v) { const n = Number(v); return n === 2 || n === 3 ? n : 1; };
  C.valorFaixaInstalacao = function (pp, faixa) {
    const k = 'instalacaoFaixa' + C.faixaInstalacao(faixa);
    return U.numOr(pp && pp[k] !== undefined ? pp[k] : D.premissas.preco[k], 0);
  };
  /** As três faixas na ordem do valor (a mais barata primeiro; empate, pelo número). */
  C.faixasInstalacao = function (pp) {
    return [1, 2, 3].map(function (n) { return { faixa: n, valor: C.valorFaixaInstalacao(pp, n) }; })
      .sort(function (a, b) { return a.valor - b.valor || a.faixa - b.faixa; });
  };

  /** Premissas completas (com valores padrão para chaves novas). */
  C.premissas = function (p, ctx) {
    const prem = App.Store.ajustarPremissas(U.clone(p.premissas || ctx.premissas || D.premissas));
    ['fdgMin', 'fdgMax', 'fdgAlvo', 'regraDisponibilidade', 'sombraPR'].forEach(function (k) { if (prem[k] == null) prem[k] = D.premissas[k]; });
    prem.hibrido = Object.assign({}, D.premissas.hibrido, prem.hibrido || {});
    prem.armazenamento = Object.assign({}, D.premissas.armazenamento, prem.armazenamento || {});
    prem.offgrid = Object.assign({}, D.premissas.offgrid, prem.offgrid || {});
    prem.preco = Object.assign({}, D.premissas.preco, prem.preco || {});
    prem.ecr = Object.assign({}, D.premissas.ecr, prem.ecr || {});
    prem.otimizacao = Object.assign({}, D.premissas.otimizacao, prem.otimizacao || {});
    prem.horaCerta = Object.assign({}, D.premissas.horaCerta, prem.horaCerta || {});
    return prem;
  };

  /** Configuração dos cenários da proposta, completando valores ausentes. */
  C.cenariosConfig = function (p) {
    const E = App.Energia;
    const tipo = p.tipoSistema || 'ongrid';
    const grupoA = E.modalidade(p.modalidade).grupo === 'A';
    const cfg = U.clone(p.cenarios || {});
    const pad = {
      solar: { ativo: true },
      backup: { ativo: true, incluirFV: true, n: '', horasFaltaAno: '', custoHoraFalta: '' },
      ponta: { ativo: true, incluirFV: true, n: '' },
      picos: { ativo: grupoA, incluirFV: true, n: '', reducaoKW: '', duracaoH: '', posto: '', readequar: true }
    };
    Object.keys(pad).forEach(function (k) { cfg[k] = Object.assign({}, pad[k], cfg[k] || {}); });
    if (tipo === 'ongrid') {
      cfg.backup.ativo = cfg.ponta.ativo = cfg.picos.ativo = false;
      cfg.solar.ativo = true;
    }
    if (tipo === 'bess' && p.bessComFV === false) {
      cfg.solar.ativo = false;
      cfg.backup.incluirFV = cfg.ponta.incluirFV = cfg.picos.incluirFV = false;
    }
    return cfg;
  };

  /* ---------------------------------------------------------------- cálculo completo */

  C.calcular = function (p, ctx) {
    const E = App.Energia;
    const prem = C.premissas(p, ctx);
    const ar = prem.armazenamento;
    const eqs = ctx.equipamentos || [];
    const alertas = [];
    const alerta = function (nivel, msg) { alertas.push({ nivel: nivel, msg: msg }); };
    const tipo = p.tipoSistema || 'ongrid';
    // off-grid: usa a parte técnica do híbrido (inversor híbrido/off-grid, bateria, tensão do banco, surto), sem a rede
    const og = tipo === 'offgrid';
    const r = {
      premissas: prem, alertas: alertas, tipoSistema: tipo,
      hibridoAtivo: tipo === 'hibrido' || og, offgridAtivo: og, bessAtivo: tipo === 'bess',
      armazenamentoAtivo: tipo === 'hibrido' || tipo === 'bess' || og
    };
    r.permiteFV = tipo !== 'bess' || p.bessComFV !== false;

    // Local, concessionária e tarifas
    const loc = porId(ctx.localidades, p.localidadeId);
    const conc = porId(ctx.concessionarias, p.concessionariaId) || (loc && porId(ctx.concessionarias, loc.concessionariaId));
    const classe = D.CLASSES.find(function (c) { return c.id === p.classe; }) || D.CLASSES[0];
    r.localidade = loc;
    r.concessionaria = conc;
    r.classe = classe.id;
    r.modalidade = E.modalidade(og ? 'conv' : (p.modalidade || 'conv'));
    r.grupo = r.modalidade.grupo;
    r.subgrupo = r.grupo === 'A' ? (p.subgrupo || 'A4') : classe.tarifa;
    r.tarifas = E.tarifas(p, conc, classe.tarifa);
    r.tarifa = r.tarifas.referencia;
    r.tarifaInformada = !!pos(p.tarifa);
    r.tusdFioB = pos(p.tusdFioB) || (conc && pos(conc.tusdFioB)) || 0;
    // ECR (Lei 15.269/2025): escolha da proposta — não incluir, incluir nos cálculos ou só mostrar o comparativo
    const modoEcr = og ? 'nao' : (p.ecrModo === 'incluso' || p.ecrModo === 'comparativo' ? p.ecrModo : 'nao');
    r.ecr = modoEcr === 'nao' ? null : {
      modo: modoEcr, fator: Math.max(0, U.numOr(prem.ecr.fator, 0)), inicio: parseInt(prem.ecr.inicio, 10) || 2027,
      tarifaSCEE: pos(p.tarifaSCEE) || (r.grupo === 'B' && conc && pos(conc.tarifaSCEE)) || 0, parcelaSCEE: Math.max(0, U.numOr(prem.ecr.parcelaSCEE, 0)), fonte: prem.ecr.fonte || ''
    };
    // fator da prévia (NT 192/2026): fica nas propostas já feitas; o aviso mostra o fator aprovado. Fator já trocado: a fonte acompanha
    if (r.ecr && /NT 192\/2026/.test(r.ecr.fonte)) {
      if (Math.abs(r.ecr.fator - 0.524) < 1e-9) alerta('aviso', 'ECR com o fator da prévia (52,4%). A ANEEL aprovou ' + U.fmtSmart(D.premissas.ecr.fator * 100, 1) + '% para 2027: atualize o fator nesta proposta.');
      else if (Math.abs(r.ecr.fator - D.premissas.ecr.fator) < 1e-9) r.ecr.fonte = D.premissas.ecr.fonte;
    }
    if (r.ecr && !(r.ecr.fator > 0)) alerta('aviso', 'ECR escolhido na proposta, mas com fator zero: informe o fator em Premissas financeiras.');
    else if (r.ecr && !(r.ecr.tarifaSCEE > 0)) alerta('info', 'ECR: tarifa SCEE estimada em ' + U.fmtSmart(r.ecr.parcelaSCEE * 100, 1) + '% da tarifa. Informe a tarifa SCEE da resolução da ANEEL (TUSD + TE sem a parcela de energia) na proposta ou no cadastro da concessionária.');
    const cosipP = U.num(p.cosip);
    r.cosip = isFinite(cosipP) && String(p.cosip).trim() !== '' ? cosipP : (loc && isFinite(U.num(loc.cosip)) ? U.num(loc.cosip) : 0);
    r.hsp = pos(p.hsp) || (loc && pos(loc.hsp)) || 0;
    r.fatores = (loc && Array.isArray(loc.fatores) && loc.fatores.length === 12) ? loc.fatores.map(function (f) { return U.numOr(f, 1); }) : Array(12).fill(1);
    r.cidade = p.cidade || (loc ? loc.cidade : '');
    r.uf = p.uf || (loc ? loc.uf : '');
    if (!loc) alerta('erro', 'Selecione a localidade (cidade) para obter a irradiação (HSP).');
    if (r.tarifas.faltando.length && !og) {
      alerta('erro', 'Informe ' + r.tarifas.faltando.join(', ') + ' — na proposta (fatura do cliente) ou em Cadastros › Concessionárias.');
    }

    // Consumo (off-grid: pela lista de cargas — potência × quantidade × horas de uso por dia — ou pelo consumo mensal)
    r.ogDemanda = og ? (p.ogDemanda === 'consumo' ? 'consumo' : 'cargas') : null;
    if (og && r.ogDemanda === 'cargas') {
      const eDia = (p.cargas || []).reduce(function (s, c) { return s + U.numOr(c.qtd, 0) * U.numOr(c.potencia, 0) * U.numOr(c.horas, 0); }, 0) / 1000;
      r.consumoMeses = C.DIAS_MES.map(function (d) { return eDia * d; });
      r.consumoMedio = eDia * C.DIAS_MES_MEDIO;
    } else if (r.modalidade.id === 'conv') {
      const cm = Array.isArray(p.consumoMensal) ? p.consumoMensal.map(function (v) { return U.num(v); }) : [];
      if (p.consumoModo === 'mensal' && cm.filter(isFinite).length === 12) {
        r.consumoMeses = cm;
        r.consumoMedio = cm.reduce(function (s, x) { return s + x; }, 0) / 12;
      } else {
        r.consumoMedio = U.numOr(p.consumoMedio, 0);
        r.consumoMeses = Array(12).fill(r.consumoMedio);
      }
    } else {
      r.consumoMedio = E.consumo(p, 0).total;
      r.consumoMeses = Array(12).fill(r.consumoMedio);
    }
    r.consumoPostos = E.consumo(p, r.consumoMedio);
    if (!(r.consumoMedio > 0)) {
      alerta('erro', og ? (r.ogDemanda === 'cargas' ? 'Informe as cargas: quantidade, potência (W) e horas de uso por dia.' : 'Informe o consumo médio mensal (kWh).')
        : (r.modalidade.id === 'conv' ? 'Informe o consumo médio mensal (kWh).' : 'Informe o consumo por posto horário (ponta e fora de ponta).'));
    }
    r.demanda = og ? null : E.demanda(p);
    if (r.grupo === 'A') {
      const semDem = r.modalidade.id === 'verde' ? !(r.demanda.contr > 0) : !(r.demanda.contrP > 0 || r.demanda.contrFP > 0);
      if (semDem) alerta('erro', 'Informe a demanda contratada (kW) do cliente do grupo A.');
    }
    r.ligacao = p.ligacao || 'bi';
    r.disponibilidade = r.grupo === 'B' && !og ? U.numOr(prem.disponibilidade && prem.disponibilidade[r.ligacao], 0) : 0;
    r.simultaneidade = U.numOr(p.simultaneidade, prem.simultaneidade);

    // Armazenamento: cargas críticas e equipamento (bateria do híbrido ou gabinete BESS)
    if (r.armazenamentoAtivo) {
      const diasAut = og ? (pos(p.ogAutonomiaDias) || prem.offgrid.autonomiaDias) : null;
      const aut = og ? diasAut * 24 : U.numOr(p.autonomiaHoras, prem.hibrido.autonomiaHoras);
      // horas de uso de cada carga: no backup, durante a falta de energia, limitadas à autonomia desejada (em branco = toda a
      // autonomia); no off-grid, horas de uso por dia
      // off-grid pelo consumo mensal: a lista de cargas (escondida nesse modo) não entra; a potência e o motor são os informados
      const listaCargas = og && p.ogDemanda === 'consumo' ? [] : (p.cargas || []);
      const h = { autonomiaHoras: aut, autonomiaDias: diasAut, cargas: listaCargas.map(function (c) {
        const qtd = U.numOr(c.qtd, 0), pot = U.numOr(c.potencia, 0);
        const horas = og ? U.numOr(c.horas, 0) : (aut > 0 ? Math.min(pos(c.horas) || aut, aut) : U.numOr(c.horas, 0));
        return { descricao: c.descricao || '', qtd: qtd, potencia: pot, horas: horas, potTotal: qtd * pot, energia: qtd * pot * horas, motor: !!c.motor };
      }) };
      h.potCargasSoma = h.cargas.reduce(function (s, c) { return s + c.potTotal; }, 0);
      // off-grid: a potência máxima simultânea informada (nem tudo liga ao mesmo tempo); em branco, todas as cargas juntas
      h.potCargas = og && pos(p.ogPotenciaSimultanea) ? U.num(p.ogPotenciaSimultanea) * 1000 : h.potCargasSoma;
      h.energiaBackup = h.cargas.reduce(function (s, c) { return s + c.energia; }, 0);
      if (og && !(h.potCargas > 0)) alerta('erro', 'Informe a potência máxima simultânea das cargas (kW) ou a lista de cargas: ela define o inversor.');
      // pico de partida (W): todas as cargas ligadas + o maior motor partindo (partida direta, um motor por vez)
      // (off-grid pelo consumo mensal, sem lista: o maior motor informado)
      const maiorMotor = Math.max(h.cargas.reduce(function (m, c) { return c.motor && c.qtd > 0 ? Math.max(m, c.potencia) : m; }, 0), og ? U.numOr(p.ogMaiorMotor, 0) : 0);
      h.picoPartida = h.potCargas + maiorMotor * (prem.hibrido.fatorPartida - 1);
      const tipoEq = r.bessAtivo ? 'bess' : 'bateria';
      const idEq = r.bessAtivo ? p.bessId : p.bateriaId;
      h.tipoEquip = tipoEq;
      // sem bateria escolhida: a primeira ativa compatível com o inversor híbrido selecionado (48 V × alta tensão)
      const invSel = r.hibridoAtivo ? porId(eqs, p.inversorId) : null;
      const classeInv = invSel ? C.classeBateriaInversor(invSel) : null;
      const ativaDoTipo = function (e) { return e.tipo === tipoEq && e.ativo !== false; };
      h.bateria = porId(eqs, idEq) ||
        eqs.find(function (e) { return ativaDoTipo(e) && (!classeInv || tipoEq !== 'bateria' || C.classeBateria(e) === classeInv); }) ||
        eqs.find(ativaDoTipo) || null;
      h.dod = C.dodBateria(h.bateria, p.dod, prem);
      r.hibrido = h;
      if (!h.bateria) alerta('erro', r.bessAtivo ? 'Cadastre/selecione um equipamento BESS (Cadastros › Equipamentos › BESS).' : 'Cadastre/selecione uma bateria para o sistema híbrido.');
    }

    // Módulos e potência
    const modulo = r.permiteFV ? porId(eqs, p.moduloId) : null;
    r.modulo = modulo;
    if (r.permiteFV && !modulo) alerta('erro', 'Selecione o módulo fotovoltaico.');
    const wp = modulo ? U.numOr(modulo.potencia, 0) : 0;
    // Consumo do dimensionamento: no híbrido soma o consumo próprio do inversor (24 h) e, se o cenário detalhado cicla
    // a bateria, as perdas do ciclo. Na 1ª passada usa a premissa; a 2ª (p._dimExtra) usa o inversor e as perdas calculadas.
    const dimExtra = p._dimExtra || { proprio: r.hibridoAtivo && r.permiteFV ? C.kwhMes(prem.hibrido.consumoProprioW) : 0, perdas: 0 };
    r.dimensionamento = { consumo: r.consumoMedio, proprio: dimExtra.proprio, perdas: dimExtra.perdas };
    r.consumoDimensionamento = r.consumoMedio + dimExtra.proprio + dimExtra.perdas;
    // estudo do telhado em 3D (App.Telhado), quando a proposta usa: a sombra, a inclinação e a orientação dos módulos entram no rendimento
    // (PR sem a sombra que já incluía × sol aproveitado no telhado) e no perfil do ano; o HSP continua o da localidade
    r.prBase = prem.pr;
    const invEsc = porId(eqs, p.inversorId);
    r.telhado3d = r.permiteFV && App.Telhado ? App.Telhado.naProposta(p, prem, {
      micro: invEsc ? invEsc.tipo === 'micro' : !r.hibridoAtivo && p.topologia === 'micro', fatores: r.fatores, plano: loc && loc.hspPlano, modulo: modulo
    }) : null;
    if (r.telhado3d && !r.telhado3d.ignorado) { prem.pr = r.telhado3d.pr; r.fatores = r.telhado3d.fatores; }
    // mês médio de 365 ÷ 12 dias: a geração mensal é a anual ÷ 12 (o HSP é a média diária do ano)
    r.kwpNecessario = r.permiteFV && r.hsp > 0 ? r.consumoDimensionamento / (r.hsp * C.DIAS_MES_MEDIO * prem.pr) : 0;
    if (r.permiteFV && (r.prBase < 0.65 || r.prBase > 0.9)) {
      alerta('aviso', 'Performance Ratio de ' + U.fmtSmart(r.prBase * 100, 1) + '% fora da faixa usual (65–90%): confira o valor no Dimensionamento.');
    }
    if (og) {
      // Off-grid (IEEE 1562; CRESESB): o gerador atende o MÊS CRÍTICO — a maior razão demanda ÷ sol — com toda a energia passando
      // pelo banco (eficiência do ciclo) e a margem de recarga (relação gerador/carga); o banco cobre os dias de autonomia
      const ogp = prem.offgrid;
      const somaF = r.fatores.reduce(function (a, b) { return a + b; }, 0) || 12;
      const eta = dimExtra.eta || C.eficienciaCiclo(r.hibrido && r.hibrido.bateria, null, prem, false);
      const proprioDia = dimExtra.proprio / C.DIAS_MES_MEDIO;
      const demDia = r.consumoMeses.map(function (c, i) { return c / C.DIAS_MES[i] + proprioDia; });
      const hspMes = r.fatores.map(function (f) { return r.hsp * f * 12 / somaF; });
      let crit = 0;
      demDia.forEach(function (d, i) { if (hspMes[i] > 0 && (!(hspMes[crit] > 0) || d / hspMes[i] > demDia[crit] / hspMes[crit])) crit = i; });
      const margem = pos(p.ogMargem) || ogp.margemGerador;
      const fT = pos(p.ogFatorTemperatura) || ogp.fatorTemperatura;
      r.offgrid = { eta: eta, etaDim: eta, proprioDia: proprioDia, demandaDia: demDia, demandaDiaMax: Math.max.apply(null, demDia), hspMes: hspMes, mesCritico: crit,
        margem: margem, fatorTemperatura: fT, autonomiaDias: r.hibrido ? r.hibrido.autonomiaDias : ogp.autonomiaDias, cargasDia: r.consumoMedio / C.DIAS_MES_MEDIO };
      r.kwpNecessario = r.permiteFV && hspMes[crit] > 0 ? demDia[crit] * margem / (hspMes[crit] * prem.pr * eta) : 0;
      // energia que o banco precisa guardar: a demanda do dia mais exigente × dias de autonomia, corrigida pela temperatura
      if (r.hibrido) r.hibrido.energiaBackup = r.offgrid.demandaDiaMax * 1000 * r.offgrid.autonomiaDias / fT;
    }
    r.nModulosSugerido = wp > 0 ? Math.ceil((r.kwpNecessario * 1000) / wp - 1e-9) : 0;
    r.nModulos = !r.permiteFV ? 0 : (pos(p.nModulos) ? Math.round(U.num(p.nModulos)) : r.nModulosSugerido);
    r.kwp = (r.nModulos * wp) / 1000;
    if (r.telhado3d) {
      const t3 = App.Telhado.conferir(r.telhado3d, r.nModulos);
      if (t3.ignorado) alerta('aviso', 'Telhado 3D: o estudo ' + t3.ignorado + ' e não foi usado. Refaça o estudo ou retire-o da proposta.');
      else if (t3.mudou.length) {
        alerta('aviso', 'Telhado 3D: o estudo ' + t3.mudou.join('; ') + '. A perda por sombra continua a do estudo' +
          (p.sombraModo === 'pagina' ? ' e a página das sombras fica fora da proposta' : '') + ' até você abrir o 3D e tocar em "Usar na proposta".');
      }
      if (!t3.ignorado && !t3.est.medido) alerta('aviso', 'Telhado 3D: as medidas do telhado ainda são as de exemplo. Informe as do local antes de enviar a proposta.');
      if (!t3.ignorado && t3.est.medido === 'satelite') alerta('info', 'Telhado 3D: as medidas do telhado vieram do satélite. Confira na visita.');
      if (!t3.ignorado && t3.perda > 0.2) alerta('aviso', 'Telhado 3D: a sombra tira ' + U.fmt(t3.perda * 100, 0) + '% da geração. Avalie outro lugar para os módulos ou microinversores.');
    }
    r.geracaoAnual = r.kwp * r.hsp * 365 * prem.pr;
    r.geracaoMensal = r.geracaoAnual / 12;
    r.geracaoMeses = r.fatores.map(function (f) { return r.geracaoMensal * f; });
    r.cobertura = r.consumoMedio > 0 ? r.geracaoMensal / r.consumoMedio : 0;
    r.areaModulo = C.areaModulo(modulo) || prem.areaModulo;
    // degradação anual dos módulos: a do datasheet (após o 1º ano) ou a das premissas
    r.degradacaoModulos = modulo && pos(modulo.degradacaoAnual) ? modulo.degradacaoAnual / 100 : prem.degradacao;
    r.degradacaoDatasheet = !!(modulo && pos(modulo.degradacaoAnual));
    r.area = r.nModulos * r.areaModulo;

    // Inversor (string, microinversor ou híbrido)
    r.topologia = !r.hibridoAtivo && p.topologia === 'micro' ? 'micro' : 'string';
    const tipoInv = r.hibridoAtivo ? 'hibrido' : (r.topologia === 'micro' ? 'micro' : 'inversor');
    let candidatos = eqs.filter(function (e) { return e.tipo === tipoInv && e.ativo !== false; });
    const batHib = r.hibridoAtivo && r.hibrido ? r.hibrido.bateria : null;
    if (batHib) {
      const compat = candidatos.filter(function (e) { return C.classeBateriaInversor(e) === C.classeBateria(batHib); });
      if (compat.length) candidatos = compat;
    }
    const invPreSel = r.permiteFV ? porId(eqs, p.inversorId) : null;
    const sug = !r.permiteFV ? null : (og ? C.sugerirInversorOffgrid(r.kwp, r.ligacao, candidatos, prem, r.hibrido ? r.hibrido.potCargas : 0, r.hibrido ? r.hibrido.picoPartida : 0)
      : C.sugerirInversor(r.kwp, r.ligacao, candidatos, prem, r.hibrido && r.hibridoAtivo ? r.hibrido.potCargas : 0, r.nModulos, wp));
    r.inversorSugerido = sug;
    const inv = invPreSel || (sug && sug.inv) || null;
    r.inversor = inv;
    r.micro = !!(inv && inv.tipo === 'micro');
    if (inv && batHib && C.classeBateriaInversor(inv) !== C.classeBateria(batHib)) {
      alerta('erro', 'Bateria ' + batHib.fabricante + ' ' + batHib.modelo + ' (' + (C.classeBateria(batHib) === 'HV' ? 'alta tensão' : '48 V') +
        ') incompatível com o inversor ' + inv.fabricante + ' ' + inv.modelo + ' (' + (C.classeBateriaInversor(inv) === 'HV' ? 'alta tensão' : '48 V') + ').');
    }
    if (r.permiteFV && !inv && (r.kwp > 0 || !candidatos.length)) {
      alerta('erro', r.hibridoAtivo ? 'Cadastre/selecione um inversor híbrido compatível.'
        : (tipoInv === 'micro' ? 'Cadastre/selecione um microinversor compatível com a ligação.' : 'Cadastre/selecione um inversor compatível com a ligação.'));
    }
    if (r.hibrido) {
      // eficiência de ciclo (datasheets da bateria e do inversor híbrido) e capacidade para o backup:
      // energia das cargas ÷ (DoD × eficiência)
      const hb = r.hibrido;
      hb.eficiencia = C.eficienciaCiclo(hb.bateria, r.hibridoAtivo ? inv : null, prem, r.bessAtivo);
      hb.capNecessaria = hb.energiaBackup / 1000 / (hb.dod * hb.eficiencia);
      // energia útil mantida como reserva (SOC de backup) quando o banco também faz ciclagem ou corte de picos
      hb.reservaUtil = hb.energiaBackup / 1000 / hb.eficiencia;
    }
    const potInv = inv ? U.numOr(inv.potencia, 0) : 0;
    let nInv;
    if (!inv) nInv = 0;
    else if (pos(p.nInversores)) nInv = Math.round(U.num(p.nInversores));
    else if (r.micro) nInv = r.nModulos > 0 ? C.qtdMicro(inv, r.nModulos) : 1;
    else if (!invPreSel && sug) nInv = sug.n;
    else if (og) nInv = C.nInversoresOffgrid(inv, r.kwp, r.hibrido ? r.hibrido.potCargas : 0, prem);
    else nInv = potInv > 0 && r.kwp > 0 ? Math.max(1, Math.round(r.kwp / (prem.fdgAlvo * potInv))) : 1;
    r.nInversores = nInv;
    r.potInversores = potInv * nInv;
    // consumo próprio do inversor híbrido (kWh/mês): o do cadastro do inversor ou o das premissas
    r.consumoProprioW = r.hibridoAtivo && inv ? U.numOr(inv.consumoProprioW, prem.hibrido.consumoProprioW) * Math.max(1, nInv) : 0;
    r.consumoProprio = C.kwhMes(r.consumoProprioW);
    if (inv && pos(inv.pFVMax) && r.kwp > inv.pFVMax * Math.max(1, nInv) + 1e-9) {
      alerta('aviso', 'Potência FV de ' + U.kwp(r.kwp) + ' kWp acima da entrada FV máxima do inversor (' + U.fmtSmart(inv.pFVMax * Math.max(1, nInv), 2) + ' kWp).');
    }
    // FDG — fator de dimensionamento global: potência FV (Pcc) ÷ potência dos inversores (Pca)
    r.fdg = r.kwp > 0 && r.potInversores > 0 ? r.kwp / r.potInversores : 0;
    r.fdgOk = r.fdg >= prem.fdgMin && r.fdg <= prem.fdgMax;
    if (og && inv && r.kwp > 0 && !pos(inv.pFVMax) && r.fdg > prem.fdgMax) {
      alerta('aviso', 'Gerador de ' + U.kwp(r.kwp) + ' kWp para ' + U.fmtSmart(r.potInversores, 2) + ' kW de inversor: no off-grid o gerador pode ser maior que o inversor, ' +
        'até a potência FV máxima (entrada MPPT) do datasheet — cadastre-a no inversor para conferir.');
    }
    if (inv && r.kwp > 0 && !r.fdgOk && !og) {
      alerta('aviso', 'FDG (Pcc/Pca) ' + U.fmt(r.fdg, 3) + ' fora da faixa recomendada (' + U.fmt(prem.fdgMin, 2) + '–' + U.fmt(prem.fdgMax, 2) + '). ' +
        (r.fdg > prem.fdgMax ? 'Inversor subdimensionado: haverá corte de potência (clipping) nos horários de pico.' : 'Inversor superdimensionado em relação ao gerador FV.'));
    }
    if (inv && r.ligacao !== 'tri' && /tri/i.test(inv.fases || '')) alerta('erro', 'Inversor trifásico incompatível com ligação ' + C.LIG_ADJ[r.ligacao] + '.');
    if (r.hibridoAtivo && inv && pos(inv.paraleloMax) && nInv > inv.paraleloMax) {
      alerta('aviso', nInv + ' inversores híbridos ' + inv.modelo + ': o datasheet admite ' + (inv.paraleloMax > 1 ? 'no máximo ' + inv.paraleloMax + ' em paralelo' : 'operação sem paralelismo') +
        '. Use um modelo de maior potência ou sistemas independentes (cada um com seu banco e suas cargas).');
    }

    // Microinversor: entradas suficientes, faixa de potência e tensão do módulo
    if (r.micro && modulo) {
      const capacidade = nInv * (pos(inv.modulosPorUnidade) || 1);
      if (r.nModulos > capacidade) alerta('erro', r.nModulos + ' módulos para ' + nInv + ' microinversor(es) de ' + (inv.modulosPorUnidade || 1) + ' entradas (máx. ' + capacidade + ' módulos).');
      if (!moduloCompativel(inv, wp)) alerta('aviso', 'Módulo de ' + wp + ' W fora da faixa recomendada para o ' + inv.modelo + ' (' + (inv.potModuloMin || '—') + '–' + (inv.potModuloMax || '—') + ' W).');
      if (pos(modulo.voc) && pos(inv.vmaxCC) && C.vocFrio(modulo, prem) > inv.vmaxCC) alerta('erro', 'Voc do módulo (corrigido p/ frio) acima da tensão máxima de entrada do microinversor (' + inv.vmaxCC + ' V).');
      const impMod = C.impModulo(modulo);
      if (pos(modulo.isc) && pos(inv.iscMaxMppt) && modulo.isc > inv.iscMaxMppt + 1e-9) {
        alerta('erro', 'Isc do módulo (' + U.fmtSmart(modulo.isc, 2) + ' A) acima da corrente de curto-circuito máxima por entrada do microinversor (' + U.fmtSmart(inv.iscMaxMppt, 2) + ' A).');
      } else if (impMod && pos(inv.imaxMppt) && impMod > inv.imaxMppt + 1e-9) {
        alerta('aviso', 'Corrente de operação do módulo (≈ ' + U.fmtSmart(impMod, 2) + ' A) acima da corrente máxima por entrada do microinversor (' + U.fmtSmart(inv.imaxMppt, 2) +
          ' A): haverá limitação de corrente (perda de geração).');
      }
    }
    // microinversores: circuitos (ramais) CA conforme o máximo de unidades por ramal do datasheet
    r.ramaisMicro = r.micro && inv && pos(inv.maxPorRamal) && nInv > 0 ? Math.ceil(nInv / inv.maxPorRamal - 1e-9) : null;

    // Arranjo (strings) — validação opcional quando houver dados elétricos
    r.strings = null;
    if (!r.micro && modulo && inv && pos(modulo.voc) && pos(inv.vmaxCC) && r.nModulos > 0) {
      // tensão máxima: a menor entre a entrada CC do inversor e a tensão máxima do sistema do módulo; Voc corrigido p/ frio
      const vocFrio = C.vocFrio(modulo, prem);
      const vLimite = Math.min(inv.vmaxCC, pos(modulo.vMaxSistema) || Infinity);
      const maxSerie = Math.floor(vLimite / vocFrio + 1e-9);
      const totMppt = (pos(inv.mppts) || 1) * nInv;
      const nStr = Math.max(1, Math.ceil(r.nModulos / Math.max(1, maxSerie)));
      const porStr = Math.ceil(r.nModulos / nStr);
      const menorStr = Math.floor(r.nModulos / nStr);
      // strings por MPPT (distribuição uniforme) e correntes do módulo: Isc (STC) e Imp = Pmáx ÷ Vmp
      const porMppt = Math.ceil(nStr / totMppt - 1e-9);
      const impMod = C.impModulo(modulo);
      r.strings = {
        maxSerie: maxSerie, nStrings: nStr, porString: porStr, menorString: menorStr, mppts: totMppt, porMppt: porMppt,
        vocFrioString: porStr * vocFrio, vLimite: vLimite, limitePeloModulo: vLimite < inv.vmaxCC,
        entradas: pos(inv.stringsPorMppt) ? totMppt * inv.stringsPorMppt : null,
        iscMppt: pos(modulo.isc) ? porMppt * modulo.isc : null, impMppt: impMod ? porMppt * impMod : null
      };
      const st = r.strings;
      if (maxSerie < 1) alerta('erro', 'Voc do módulo (corrigido p/ frio) excede a tensão máxima CC ' + (st.limitePeloModulo ? 'do sistema do módulo.' : 'do inversor.'));
      if (st.entradas && nStr > st.entradas) {
        alerta('erro', nStr + ' strings para ' + st.entradas + ' entradas do inversor (' + totMppt + ' MPPT × ' + inv.stringsPorMppt + ' string' + (inv.stringsPorMppt > 1 ? 's' : '') +
          '). Aumente o número de inversores ou use um modelo com mais entradas.');
      }
      if (st.iscMppt && pos(inv.iscMaxMppt) && st.iscMppt > inv.iscMaxMppt + 1e-9) {
        alerta('erro', 'Corrente de curto-circuito por MPPT (' + porMppt + ' × ' + U.fmtSmart(modulo.isc, 2) + ' A = ' + U.fmtSmart(st.iscMppt, 2) +
          ' A) acima do máximo do inversor (' + U.fmtSmart(inv.iscMaxMppt, 2) + ' A).');
      } else if (st.impMppt && pos(inv.imaxMppt) && st.impMppt > inv.imaxMppt + 1e-9) {
        alerta('aviso', 'Corrente de operação por MPPT (≈ ' + U.fmtSmart(st.impMppt, 2) + ' A) acima da corrente máxima de entrada do inversor (' + U.fmtSmart(inv.imaxMppt, 2) +
          ' A): haverá limitação de corrente (perda de geração).');
      }
      if (st.iscMppt && pos(modulo.fusivelMax) && porMppt >= 3 && (porMppt - 1) * modulo.isc > modulo.fusivelMax + 1e-9) {
        alerta('aviso', porMppt + ' strings em paralelo no MPPT: a corrente reversa ((n − 1) × Isc = ' + U.fmtSmart((porMppt - 1) * modulo.isc, 1) +
          ' A) supera o fusível máximo do módulo (' + U.fmtSmart(modulo.fusivelMax, 0) + ' A). Preveja fusíveis de string (ABNT NBR 16690).');
      }
      const vmpCalor = C.vmpQuente(modulo, prem);
      if (pos(inv.mpptMin) && pos(modulo.vmp) && menorStr * vmpCalor < inv.mpptMin) {
        alerta('aviso', 'Tensão da string (' + U.fmt(menorStr * vmpCalor, 0) + ' V' + (vmpCalor !== modulo.vmp ? ' com a célula a ' + U.fmt(U.numOr(prem.tempMaxCelula, 70), 0) + ' °C' : '') +
          ') abaixo da faixa MPPT mínima do inversor (' + inv.mpptMin + ' V).');
      }
      // Vmp no frio (sobe na mesma proporção do Voc) × faixa MPPT máxima
      const vmpFrio = pos(modulo.vmp) ? modulo.vmp * vocFrio / modulo.voc : 0;
      if (pos(inv.mpptMax) && vmpFrio && porStr * vmpFrio > inv.mpptMax + 1e-9) {
        alerta('aviso', 'Tensão da string no frio (' + U.fmt(porStr * vmpFrio, 0) + ' V) acima da faixa MPPT máxima do inversor (' + inv.mpptMax + ' V). Use mais strings, mais curtas.');
      }
      // strings em paralelo no mesmo MPPT precisam ter a mesma quantidade de módulos
      const nMaiores = r.nModulos - menorStr * nStr, nMenores = nStr - nMaiores;
      st.desiguais = porStr !== menorStr;
      if (st.desiguais && porMppt > 1 && ((nMaiores % porMppt) !== 0 || (nMenores % porMppt) !== 0) && nStr > totMppt) {
        alerta('aviso', nStr + ' strings de tamanhos diferentes (' + nMaiores + ' × ' + porStr + ' e ' + nMenores + ' × ' + menorStr + ' módulos) para ' + totMppt + ' MPPT: strings em paralelo no mesmo MPPT ' +
          'devem ter a mesma quantidade de módulos. Ajuste o número de módulos (ex.: ' + (menorStr * nStr) + ' ou ' + (porStr * nStr) + ') ou use um inversor com mais MPPTs.');
      }
      if (pos(inv.vPartida) && menorStr * modulo.voc < inv.vPartida) {
        alerta('aviso', 'Voc da string (' + U.fmt(menorStr * modulo.voc, 0) + ' V) abaixo da tensão de partida do inversor (' + inv.vPartida + ' V).');
      }
    }

    const limite = U.num(prem.limiteKwp && prem.limiteKwp[r.ligacao]);
    // potência instalada (REN 1.000/2021): o menor valor entre a potência dos módulos e a dos inversores
    r.potInstalada = r.potInversores > 0 ? Math.min(r.kwp, r.potInversores) : r.kwp;
    if (r.grupo === 'A' && r.demanda && r.potInstalada > 0) {
      const contr = r.modalidade.id === 'verde' ? r.demanda.contr : Math.max(r.demanda.contrP || 0, r.demanda.contrFP || 0);
      if (contr > 0 && r.potInstalada > contr + 1e-9) {
        alerta('aviso', 'Potência instalada de ' + U.fmtSmart(r.potInstalada, 2) + ' kW acima da demanda contratada (' + U.fmtSmart(contr, 1) + ' kW): a geração fica limitada à potência disponibilizada ' +
          '(REN 1.000/2021). Preveja o aumento da demanda contratada ou limite a potência dos inversores.');
      }
    }
    if (r.grupo === 'B' && !og && isFinite(limite) && limite > 0 && r.potInstalada > limite) {
      alerta('aviso', 'Potência instalada de ' + U.fmtSmart(r.potInstalada, 2) + ' kW (' + U.kwp(r.kwp) + ' kWp de módulos) acima do limite de referência para ligação ' + C.LIG_ADJ[r.ligacao] +
        ' (' + U.fmtSmart(limite, 1) + ' kW). Pode ser necessária adequação do padrão de entrada (não inclusa).');
    }
    if (r.consumoMedio > 0 && r.kwp > 0 && !og) {
      if (r.cobertura < 0.9) alerta('info', 'Geração cobre ' + U.fmt(r.cobertura * 100, 1) + '% do consumo médio.');
      if (r.cobertura > 1.3) alerta('info', 'Geração excede o consumo em ' + U.fmt((r.cobertura - 1) * 100, 1) + '% — créditos excedentes não são monetizados na análise.');
    }

    // Preço do sistema fotovoltaico (sem armazenamento)
    const catArm = ['bateria', 'bess'];
    // a lista gravada perde os materiais das propostas avulsas que tenham entrado sozinhos (ficam só os do sistema)
    const itensP = (Array.isArray(p.itens) ? p.itens : []).filter(function (i) { return !C.itemDeAvulsa(i, ctx); });
    const itensFVP = itensP.filter(function (i) { return catArm.indexOf(i.categoria) < 0; });
    const itensFVGerados = r.permiteFV ? C.gerarItens(p, r, ctx, { armazenamento: 0, fv: true }) : [];
    const somaItens = function (l) { return l.reduce(function (s, it) { return s + U.numOr(it.qtd, 0) * U.numOr(it.precoUnit, 0); }, 0); };
    r.kitFVSoma = somaItens(itensFVP.length ? itensFVP : itensFVGerados);
    r.kit = p.kitManual ? U.numOr(p.kitValor, 0) : r.kitFVSoma;
    r.infra = r.permiteFV ? C.infraValor(p) : 0;
    // outros valores: parcela própria do preço (com descrição); comissão: parte da mão de obra, só para controle gerencial
    r.outros = r.permiteFV ? U.numOr(p.outrosValor, 0) : 0;
    r.outrosDescricao = String(p.outrosDescricao || '').trim() || 'Outros valores';
    // preço pela margem (propostas novas): custos diretos + lucro + comissão, ambos em % do valor final (ou lucro em R$)
    r.precoMargem = p.precificacao === 'margem';
    if (r.precoMargem) {
      const pp = prem.preco;
      const pctOu = function (v, pad) { const n = U.num(v); return v !== '' && v != null && isFinite(n) ? n : pad; };
      r.instalacaoFaixa = C.faixaInstalacao(p.instalacaoFaixa);
      r.instalacaoModulo = C.valorFaixaInstalacao(pp, r.instalacaoFaixa);
      r.instalacao = r.permiteFV ? r.nModulos * r.instalacaoModulo : 0;
      r.comissaoPct = Math.max(0, pctOu(p.comissaoPct, pp.comissaoPct));
      r.lucroModo = p.lucroModo === 'valor' ? 'valor' : 'pct';
      r.lucroPct = r.lucroModo === 'pct' ? Math.max(0, pctOu(p.lucroPct, pp.lucroPct)) : 0;
      r.lucroFixo = r.lucroModo === 'valor' ? Math.max(0, U.numOr(p.lucroValor, 0)) : 0;
      r.custoFV = r.permiteFV ? r.kit + r.instalacao + r.infra + r.outros : 0;
      const divisor = 1 - r.comissaoPct - r.lucroPct;
      if (divisor < 0.2) alerta('erro', 'Lucro + comissão (' + U.fmt((r.lucroPct + r.comissaoPct) * 100, 1) + '% do valor final) inviabilizam o preço — reduza os percentuais.');
      // valor final P = (custos + lucro em R$) ÷ (1 − % comissão − % lucro); lucro e comissão saem de P
      r.precificar = function (custo) {
        if (!(custo > 0) || divisor < 0.2) return { total: 0, lucro: 0, comissao: 0 };
        const total = (custo + r.lucroFixo) / divisor;
        return { total: total, lucro: r.lucroModo === 'pct' ? total * r.lucroPct : r.lucroFixo, comissao: total * r.comissaoPct };
      };
      const pfv = r.precificar(r.custoFV);
      r.investimentoFV = pfv.total;
      r.lucro = pfv.lucro;
      r.comissao = pfv.comissao;
      // na proposta, lucro e comissão entram na linha de mão de obra + projeto + instalação + homologação
      r.maoObra = r.permiteFV ? r.instalacao + r.lucro + r.comissao : 0;
      r.maoObraLiquida = r.instalacao;
    } else if (!r.permiteFV) {
      r.maoObra = 0;
      r.investimentoFV = 0;
    } else if (p.precoModo === 'separado') {
      r.maoObra = U.numOr(p.maoObraValor, 0);
      r.investimentoFV = r.kit + r.infra + r.maoObra + r.outros;
    } else {
      r.investimentoFV = U.numOr(p.valorTotal, 0);
      r.maoObra = r.investimentoFV - r.kit - r.infra - r.outros;
      if (r.investimentoFV > 0 && r.maoObra < 0) alerta('erro', 'Valor do sistema FV menor que kit + infraestrutura' + (r.outros ? ' + outros valores' : '') + ': mão de obra ficaria negativa.');
    }
    if (!r.precoMargem) {
      r.comissao = r.permiteFV ? U.numOr(p.comissaoValor, 0) : 0;
      r.maoObraLiquida = r.maoObra - r.comissao;
      if (r.comissao > 0 && r.maoObra >= 0 && r.maoObraLiquida < 0) alerta('aviso', 'Comissão (' + U.brl(r.comissao) + ') maior que a mão de obra (' + U.brl(r.maoObra) + ').');
    }

    // Unidade de armazenamento: energia, potência e custo
    const h = r.hibrido;
    let unid = null;
    if (h && h.bateria) {
      const eq = h.bateria;
      const itemEq = itensP.find(function (i) { return i.equipamentoId === eq.id; });
      unid = {
        equip: eq,
        energia: pos(eq.energia) || 0,
        potencia: C.potenciaUnidade(eq) || (r.bessAtivo ? 0 : (pos(eq.energia) || 0) * 0.5),
        preco: itemEq ? U.numOr(itemEq.precoUnit, 0) : U.numOr(eq.preco, 0),
        vida: Math.min(pos(eq.vidaAnos) || ar.vidaCalendario, ar.vidaCalendario),
        ciclos: pos(eq.ciclos) || ar.ciclosPadrao
      };
      h.serie = 1;
      const baixaTensao = C.classeBateria(eq) !== 'HV';
      if (r.hibridoAtivo && inv && pos(eq.tensao)) {
        // baterias em série: tensão nominal do inversor ÷ tensão da bateria ou, em baixa tensão, o mínimo para entrar na faixa do inversor
        if (pos(inv.tensaoBateria)) h.serie = Math.max(1, Math.round(inv.tensaoBateria / eq.tensao));
        else if (baixaTensao && pos(inv.vBatMin)) h.serie = Math.max(1, Math.ceil(inv.vBatMin / eq.tensao - 1e-9));
      }
      h.tensaoBanco = pos(eq.tensao) ? eq.tensao * h.serie : null;
      // o banco não entrega mais que o inversor híbrido permite (potência de backup e potência de bateria do datasheet)
      h.pBateriaInv = r.hibridoAtivo && inv ? C.potenciaBateriaInversor(inv, h.tensaoBanco, 'descarga') : null;
      h.pCargaInv = r.hibridoAtivo && inv ? C.potenciaBateriaInversor(inv, h.tensaoBanco, 'carga') : null;
      unid.limitePotencia = r.hibridoAtivo && inv
        ? Math.min(pos(inv.potenciaBackup) || potInv, h.pBateriaInv || Infinity) * Math.max(1, nInv) : Infinity;
      unid.potenciaInformada = !!C.potenciaUnidade(eq);
      // carga por unidade (kW): corrente contínua de carga × tensão
      unid.potenciaCarga = pos(eq.iCargaMax) && pos(eq.tensao) ? eq.iCargaMax * eq.tensao / 1000 : null;
      if (r.hibridoAtivo && inv && h.tensaoBanco) {
        const vMin = pos(inv.vBatMin), vMax = pos(inv.vBatMax);
        if (baixaTensao && ((vMin && h.tensaoBanco < vMin - 1e-9) || (vMax && h.tensaoBanco > vMax + 1e-9))) {
          alerta('erro', 'Banco de ' + U.fmtSmart(h.tensaoBanco, 1) + ' V (' + h.serie + ' × ' + U.fmtSmart(eq.tensao, 1) + ' V) fora da faixa de tensão de bateria do inversor (' +
            (vMin || '…') + '–' + (vMax || '…') + ' V).');
        } else if (!baixaTensao && (vMin || vMax)) {
          // alta tensão: a faixa de operação da bateria precisa cruzar a do inversor
          const bMin = pos(eq.vMin) || eq.tensao, bMax = pos(eq.vMax) || eq.tensao;
          if ((vMax && bMin > vMax + 1e-9) || (vMin && bMax < vMin - 1e-9)) {
            alerta('erro', 'Tensão da bateria (' + U.fmtSmart(bMin, 0) + (bMax !== bMin ? '–' + U.fmtSmart(bMax, 0) : '') + ' V) fora da faixa de bateria do inversor (' +
              (vMin || '…') + '–' + (vMax || '…') + ' V). Confira a configuração de módulos indicada pelo fabricante.');
          }
        }
      }
      if (!unid.energia) { alerta('erro', 'Equipamento de armazenamento sem energia (kWh) cadastrada.'); unid = null; }
      else if (r.hibridoAtivo && !unid.potenciaInformada && h.potCargas > 0) {
        alerta('info', 'Potência de descarga da bateria ' + [eq.fabricante, eq.modelo].filter(Boolean).join(' ') + ' não cadastrada: considerado 0,5C (' +
          U.fmtSmart(unid.potencia, 2) + ' kW por unidade). Confira o datasheet.');
      }
    }
    r.unidadeArm = unid;
    const potenciaArm = function (n) { return unid ? Math.min(n * (unid.potencia || unid.energia * 0.5), unid.limitePotencia) : 0; };
    const arredSerie = function (n) { const s = (h && h.serie) || 1; return Math.max(s, Math.ceil(n / s - 1e-9) * s); };

    // Cenários
    const cfg = C.cenariosConfig(p);
    r.cenariosConfig = cfg;
    const anoBase = U.anoDe(p.data);
    r.anoBase = anoBase;
    // Tarifa Hora Certa: a partir de que ano a conta muda para a tarifa por horário (o fluxo troca as tarifas nesse ano)
    // créditos que sobram: acumulam nesta unidade ou vão para outra unidade do mesmo titular (convencional, mesma distribuidora)
    r.destinoCreditos = null;
    if (p.destinoCreditos === 'outra' && r.grupo === 'B' && !r.offgridAtivo && pos(p.outraConsumo)) {
      const ligO = p.outraLigacao === 'mono' || p.outraLigacao === 'tri' ? p.outraLigacao : 'bi';
      r.destinoCreditos = { consumo: pos(p.outraConsumo), ligacao: ligO, disp: U.numOr(prem.disponibilidade && prem.disponibilidade[ligO], 0),
        tarifa: pos(p.outraTarifa) || (conc && conc.tarifas && pos(conc.tarifas.B1)) || r.tarifa || 0 };
    }
    const hcx = C.horaCerta(p, r, prem, conc, classe, anoBase);
    r.horaCerta = hcx && hcx.aplicavel ? hcx : null;
    if (hcx && !hcx.aplicavel && hcx.info) alerta('info', hcx.info);
    // a outra unidade (beneficiária) na Hora Certa: junto com a geração nova, sem saída (REN ANEEL 1.192/2026); senão, pela etapa do consumo dela
    const modoHC = p.horaCerta === 'auto' || p.horaCerta === 'sempre' || p.horaCerta === 'ano' ? p.horaCerta : 'nao';
    if (r.destinoCreditos && modoHC !== 'nao' && r.modalidade.id === 'conv') {
      const dcx = r.destinoCreditos, hcO = Object.assign({}, D.premissas.horaCerta, prem.horaCerta || {});
      let desdeO = null;
      if (r.horaCerta && (r.horaCerta.modo !== 'auto' || r.horaCerta.novaGD)) desdeO = r.horaCerta.desde;
      else if (modoHC === 'auto') {
        const etO = [[hcO.ano1, hcO.kwh1], [hcO.ano2, hcO.kwh2], [hcO.ano3, hcO.kwh3]]
          .map(function (e) { return { ano: parseInt(e[0], 10), kwh: U.num(e[1]) }; }).filter(function (e) { return e.ano > 0 && e.kwh > 0; })
          .sort(function (a, b) { return a.ano - b.ano; }).find(function (e) { return dcx.consumo >= e.kwh; });
        if (etO) desdeO = Math.max(anoBase, etO.ano);
      }
      const tO = App.Energia.tarifasHoraCerta(conc, 'B1');
      if (desdeO != null && !tO.faltando.length) {
        dcx.horaCerta = { desde: desdeO, t: tO, novaGD: !!(r.horaCerta && r.horaCerta.novaGD),
          consumo: App.Energia.consumoHoraCerta(dcx.consumo, U.numOr(hcO.resPonta, 0.103), U.numOr(hcO.resInter, 0.07)) };
      }
    }
    if (r.horaCerta) alerta('info', (r.horaCerta.desde != null ? 'Tarifa Hora Certa a partir de ' + r.horaCerta.desde + ' (' + r.horaCerta.motivo + ')'
      : 'Tarifa Hora Certa: ' + r.horaCerta.motivo) + ', com ' + U.fmtSmart(r.horaCerta.perfil.p * 100, 1) +
      '% do consumo na ponta e ' + U.fmtSmart(r.horaCerta.perfil.i * 100, 1) + '% no intermediário' +
      (r.horaCerta.t.teEnergia ? '' : (r.horaCerta.t.te ? ' — sem a TE Energia por posto, os créditos são convertidos pela TE' : ' — sem a TE por posto, os créditos são convertidos pela tarifa')) + '.');
    // perfil fora do comum: a ANEEL mediu de 9% a 11% na ponta (NT 18/2026) e menos de 3% das unidades passam de 20%
    if (r.horaCerta && r.horaCerta.perfil.p > 0.2 + 1e-9) {
      const pf = r.horaCerta.perfil;
      alerta('aviso', 'Hora Certa com ' + U.fmtSmart(pf.p * 100, 1) + '% do consumo na ponta e ' + U.fmtSmart(pf.i * 100, 1) + '% no intermediário (' +
        (r.horaCerta.perfilInformado ? 'informado na proposta' : 'padrão das Configurações') + '): bem acima do que a ANEEL mediu — média de 9% a 11% na ponta, e menos de 3% das ' +
        'unidades passam de 20%. Confira com o cliente: esse perfil encarece muito a conta na Hora Certa, com e sem o sistema.');
    }
    const sol = r.kwp > 0 ? r.geracaoAnual : 0;
    const injMes = sol / 12 * (1 - r.simultaneidade);
    const cp = r.consumoPostos;
    const tarifasOk = !r.tarifas.faltando.length;
    const objetivo = p.objetivo || 'economia';

    const dimensionar = function (id, c) {
      if (!unid) return 0;
      if (pos(c.n)) return Math.round(U.num(c.n));
      const eU = unid.energia, pU = unid.potencia || eU * 0.5;
      const util = function (kwh) { return kwh / (h.dod * h.eficiencia); };
      let n = 0;
      if (id === 'backup') {
        const nE = h.energiaBackup > 0 ? Math.ceil(util(h.energiaBackup / 1000) / eU - 1e-9) : 1;
        // potência contínua das baterias ≥ fator de segurança × cargas críticas
        const nP = h.potCargas > 0 ? Math.ceil((h.potCargas / 1000) * prem.hibrido.fatorSegurancaInversor / pU - 1e-9) : 0;
        n = Math.max(1, nE, nP);
      } else if (id === 'ponta') {
        if (r.modalidade.id === 'conv') {
          // Sem tarifa horária não há arbitragem: o ganho de guardar o excedente solar é só o Fio B evitado
          // (frequentemente nulo, pois prevalece o custo de disponibilidade — art. 655-I) menos as perdas do ciclo.
          // Por isso a ciclagem usa o mesmo banco do backup, em vez de um banco para todo o excedente.
          return c.incluirFV && injMes > 0 ? dimensionar('backup', cfg.backup) : 0;
        }
        const eDia = cp.p * 12 / ar.diasUteis;
        const pNec = eDia / ar.duracaoPonta;
        if (eDia > 0) n = Math.max(1, Math.ceil((util(eDia) + h.capNecessaria) / eU - 1e-9), pNec > 0 ? Math.ceil(pNec / pU - 1e-9) : 0);
      } else if (id === 'picos') {
        const kw = C.reducaoAlvo(r, c, prem);
        const dur = pos(c.duracaoH) || ar.duracaoPonta;
        if (kw > 0) n = Math.max(1, Math.ceil((util(kw * dur) + h.capNecessaria) / eU - 1e-9), Math.ceil(kw / pU - 1e-9));
      }
      return n > 0 ? arredSerie(n) : 0;
    };

    // off-grid: um cenário só — o sistema isolado completo (gerador, inversor e o banco dos dias de autonomia)
    const cenarioOffgrid = function () {
      const cen = { id: 'offgrid', nome: 'Sistema off-grid', descricao: 'Toda a energia vem do sol e das baterias, sem a rede da distribuidora.', ativo: true, aplicavel: true, motivoNA: '', incluirFV: true };
      if (!unid) { cen.aplicavel = false; cen.motivoNA = 'Selecione a bateria.'; cen.n = 0; cen.investimento = 0; return cen; }
      cen.n = pos(p.ogBaterias) ? Math.round(U.num(p.ogBaterias)) : dimensionar('backup', {});
      cen.capInstalada = cen.n * unid.energia;
      cen.capUtil = cen.capInstalada * h.dod;
      cen.potencia = potenciaArm(cen.n);
      cen.kitArm = cen.n * unid.preco;
      cen.instalArm = cen.n > 0 ? (pos(p.instalArmValor) || cen.kitArm * ar.instalPct) : 0;
      cen.invArm = cen.kitArm + cen.instalArm;
      if (r.precoMargem) {
        const pc = r.precificar(r.custoFV + cen.invArm);
        cen.investimento = pc.total; cen.lucro = pc.lucro; cen.comissao = pc.comissao; cen.invFV = cen.investimento - cen.invArm;
      } else {
        cen.invFV = r.investimentoFV;
        cen.investimento = cen.invFV + cen.invArm;
      }
      cen.kwp = r.kwp;
      // um ciclo por dia: vida do banco pela vida de calendário ou pelos ciclos do datasheet
      cen.vidaArmAnos = Math.max(1, Math.min(unid.vida, unid.ciclos / 365));
      const ogp = prem.offgrid, compara = p.ogCompararDiesel !== false;
      const custoKwh = compara ? (pos(p.ogDieselPreco) || ogp.dieselPreco) * (pos(p.ogDieselLkWh) || ogp.dieselLkWh) + U.numOr(p.ogDieselManutKwh, ogp.dieselManutKwh) : 0;
      cen.fin = C.finOffgrid({
        prem: prem, anoBase: anoBase, investimento: cen.investimento, energiaAno: r.consumoMeses.reduce(function (a, b) { return a + b; }, 0),
        custoKwh: custoKwh, reajuste: ogp.reajusteDiesel, vidaBat: prem.hibrido.trocaBateriaAno > 0 ? prem.hibrido.trocaBateriaAno - 1 : cen.vidaArmAnos,
        custoTroca: cen.kitArm * (prem.hibrido.trocaBateriaAno > 0 ? prem.hibrido.trocaBateriaPct : ar.trocaPct),
        litrosKwh: compara ? (pos(p.ogDieselLkWh) || ogp.dieselLkWh) : 0, comparar: compara,
        dieselPreco: pos(p.ogDieselPreco) || ogp.dieselPreco, manutKwh: U.numOr(p.ogDieselManutKwh, ogp.dieselManutKwh)
      });
      cen.metricas = { autonomiaH: null, reducaoKW: 0, kwhDeslocados: 0 };
      cen.beneficios = { total: cen.fin.beneficioAno1, backup: 0, demanda: 0 };
      return cen;
    };

    const cenarios = og ? [cenarioOffgrid()] : E.CENARIOS.map(function (def) {
      const c = cfg[def.id];
      const rot = E.rotuloCenario(def, r.modalidade.id);
      const cen = { id: def.id, nome: rot.nome, descricao: rot.descricao, ativo: !!c.ativo, aplicavel: true, motivoNA: '' };
      cen.incluirFV = def.id === 'solar' ? true : (r.permiteFV && c.incluirFV !== false);
      if (def.id === 'solar' && !(r.permiteFV && r.kwp > 0)) { cen.aplicavel = false; cen.motivoNA = 'Sem sistema fotovoltaico nesta proposta.'; }
      if (def.armazenamento && !unid) { cen.aplicavel = false; cen.motivoNA = 'Selecione o equipamento de armazenamento.'; }
      if (def.id === 'picos' && r.grupo !== 'A') { cen.aplicavel = false; cen.motivoNA = 'Clientes do grupo B não pagam demanda (kW).'; }
      cen.n = def.armazenamento && cen.aplicavel ? dimensionar(def.id, c) : 0;
      if (def.id === 'ponta' && cen.aplicavel && !cen.n) {
        cen.aplicavel = false;
        cen.motivoNA = r.modalidade.id === 'conv' ? 'Na tarifa convencional a ciclagem diária só se aplica com excedente solar injetado.' : 'Informe o consumo na ponta.';
      }
      if (def.id === 'picos' && cen.aplicavel && !cen.n) { cen.aplicavel = false; cen.motivoNA = 'Informe a demanda medida/contratada para definir a redução.'; }
      if (!cen.aplicavel || !cen.ativo || !tarifasOk) {
        cen.investimento = 0;
        return cen;
      }
      cen.capInstalada = cen.n * (unid ? unid.energia : 0);
      cen.capUtil = cen.capInstalada * (h ? h.dod : 0);
      cen.potencia = potenciaArm(cen.n);
      cen.kitArm = cen.n * (unid ? unid.preco : 0);
      cen.instalArm = cen.n > 0 ? (pos(p.instalArmValor) || cen.kitArm * ar.instalPct) : 0;
      cen.invArm = cen.kitArm + cen.instalArm;
      if (r.precoMargem) {
        // lucro e comissão sobre o valor final do cenário (sistema FV + armazenamento)
        const pc = r.precificar((cen.incluirFV ? r.custoFV : 0) + cen.invArm);
        cen.investimento = pc.total;
        cen.lucro = pc.lucro;
        cen.comissao = pc.comissao;
        cen.invFV = cen.investimento - cen.invArm;
      } else {
        cen.invFV = cen.incluirFV ? r.investimentoFV : 0;
        cen.investimento = cen.invFV + cen.invArm;
      }
      cen.kwp = cen.incluirFV ? r.kwp : 0;
      const ciclosAno = def.id === 'ponta' ? (r.modalidade.id === 'conv' ? 365 : ar.diasUteis) : (def.id === 'picos' ? ar.diasUteis : 12);
      const vida = unid ? Math.max(1, Math.min(unid.vida, unid.ciclos / ciclosAno)) : 0;
      cen.vidaArmAnos = vida;
      const trocaManual = r.hibridoAtivo && prem.hibrido.trocaBateriaAno > 0;
      const custoHora = U.numOr(c.custoHoraFalta, 0), horasFalta = U.numOr(c.horasFaltaAno, 0);
      const entFluxo = {
        prem: r.degradacaoDatasheet ? Object.assign({}, prem, { degradacao: r.degradacaoModulos }) : prem, anoBase: anoBase, investimento: cen.investimento, tarifas: r.tarifas, consumo: cp, demanda: r.demanda,
        disp: r.disponibilidade, cosip: r.cosip, tusd: r.tusdFioB, s: r.simultaneidade, ecr: r.ecr, horaCerta: r.horaCerta, destinoCreditos: r.destinoCreditos,
        geracaoAnual1: cen.incluirFV ? r.geracaoAnual : 0,
        estrategia: def.armazenamento ? def.id : null,
        arm: cen.n > 0 ? {
          capUtil: cen.capUtil, potencia: cen.potencia, eta: h.eficiencia, degradacao: ar.degradacao,
          vida: trocaManual ? prem.hibrido.trocaBateriaAno - 1 : vida,
          custoTroca: cen.kitArm * (trocaManual ? prem.hibrido.trocaBateriaPct : ar.trocaPct),
          reducaoKW: C.reducaoAlvo(r, c, prem), duracao: pos(c.duracaoH) || ar.duracaoPonta,
          posto: c.posto || '', readequar: c.readequar !== false, reserva: h.reservaUtil
        } : null,
        beneficioBackup: def.id === 'backup' ? custoHora * horasFalta : 0,
        consumoProprio: r.consumoProprio,
        fatores: r.fatores, consumoFatores: r.consumoMedio > 0 ? r.consumoMeses.map(function (x) { return x / r.consumoMedio; }) : null
      };
      cen.fin = E.fluxo(entFluxo);
      cen.entFluxo = entFluxo; // a otimização da conta refaz o fluxo com outros hábitos e com baterias
      cen.metricas = {
        autonomiaH: h && h.energiaBackup > 0 && cen.n > 0 ? (cen.capUtil * h.eficiencia) / (h.energiaBackup / 1000) * h.autonomiaHoras : null,
        reducaoKW: cen.fin.reducaoKW1,
        kwhDeslocados: cen.fin.kwhDeslocadosAno1
      };
      const a1 = cen.fin.anos[0];
      cen.beneficios = { total: cen.fin.beneficioAno1, backup: a1.beneficioBackup, demanda: Math.max(0, (a1.demandaSem - a1.demandaCom) * 12) };
      return cen;
    });
    r.cenarios = cenarios;
    const avaliados = cenarios.filter(function (c) { return c.ativo && c.aplicavel && c.fin; });
    r.cenariosAvaliados = avaliados;
    // híbrido/BESS: a recomendação escolhe entre os cenários com armazenamento; "Geração solar" fica só como comparação
    const comArm = avaliados.filter(function (c) { return c.n > 0; });
    const candRec = r.armazenamentoAtivo && comArm.length ? comArm : avaliados;
    r.recomendacao = avaliados.length > 1 ? E.recomendar(candRec, objetivo, { modalidade: r.modalidade.id, ponta: r.tarifas.ponta, fp: r.tarifas.fp }) : null;
    const soSolar = avaliados.find(function (c) { return c.id === 'solar'; });
    const recCen = r.recomendacao && avaliados.find(function (c) { return c.id === r.recomendacao.id; });
    if (candRec !== avaliados && soSolar && recCen && soSolar.fin.vpl > recCen.fin.vpl + 0.5) {
      r.recomendacao.motivos.push('Sem armazenamento (cenário "' + soSolar.nome + '") o VPL seria ' + U.brl(soSolar.fin.vpl - recCen.fin.vpl) +
        ' maior: as baterias se justificam pela segurança no fornecimento, não pela economia na conta.');
    }
    let escolhidoId = p.cenarioEscolhido && p.cenarioEscolhido !== 'auto' ? p.cenarioEscolhido : null;
    if (!escolhidoId && !p.cenarioEscolhido && r.hibridoAtivo && p.usoBateria) escolhidoId = p.usoBateria === 'ciclagem' ? 'ponta' : 'backup';
    let escolhido = avaliados.find(function (c) { return c.id === escolhidoId; }) ||
      (r.recomendacao && avaliados.find(function (c) { return c.id === r.recomendacao.id; })) || avaliados[0] || null;
    r.cen = escolhido;
    r.comparar = r.armazenamentoAtivo && avaliados.length > 1;

    // Banco de baterias do cenário escolhido (texto técnico)
    if (h) {
      h.nSugerido = escolhido && escolhido.n ? escolhido.n : dimensionar('backup', cfg.backup);
      h.nBaterias = escolhido ? escolhido.n : 0;
      const vb = h.bateria ? pos(h.bateria.tensao) : null;
      h.paralelo = Math.max(1, Math.floor(h.nBaterias / (h.serie || 1)));
      h.capInstalada = h.nBaterias * (unid ? unid.energia : 0);
      h.capUtil = h.capInstalada * h.dod;
      h.potenciaArm = potenciaArm(h.nBaterias);
      h.autonomiaEstimada = h.energiaBackup > 0 && h.nBaterias > 0 ? (h.capUtil * h.eficiencia) / (h.energiaBackup / 1000) * h.autonomiaHoras : null;
      h.tensaoBanco = (vb || 0) * (h.serie || 1);
      h.paraleloMax = h.bateria && !r.bessAtivo ? pos(h.bateria.paraleloMax) : null;
      if (h.nBaterias > 0 && h.paraleloMax && C.classeBateria(h.bateria) !== 'HV' && h.paralelo > h.paraleloMax) {
        alerta('aviso', h.paralelo + ' baterias ' + [h.bateria.fabricante, h.bateria.modelo].filter(Boolean).join(' ') + ' em paralelo: o datasheet admite no máximo ' + h.paraleloMax + '.');
      }
      const altaTensao = !r.bessAtivo && C.classeBateria(h.bateria) === 'HV';
      h.configuracao = r.bessAtivo
        ? (h.nBaterias > 1 ? h.nBaterias + ' gabinetes em paralelo' : '1 gabinete')
        : (altaTensao && h.nBaterias > 1
          // alta tensão: a capacidade cresce com módulos em série na torre (e torres em paralelo), conforme o fabricante
          ? h.nBaterias + ' × ' + U.fmtSmart(unid ? unid.energia : 0, 2) + ' kWh = ' + U.fmtSmart(h.capInstalada, 2) + ' kWh em alta tensão (módulos/torres conforme o fabricante)'
          : ((h.serie || 1) > 1
            ? h.serie + ' em série × ' + h.paralelo + ' em paralelo (' + U.fmtSmart(h.tensaoBanco, 1) + ' V)'
            : (h.nBaterias > 1 ? h.nBaterias + ' em paralelo' : '1 unidade') + (vb ? ' (' + U.fmtSmart(vb, 1) + ' V)' : '')));
      h.usoBateria = og ? 'offgrid' : (escolhido && escolhido.id === 'ponta' ? 'ciclagem' : 'backup');
      h.estrategia = escolhido ? escolhido.id : null;
      h.potBackup = r.hibridoAtivo ? (inv ? (pos(inv.potenciaBackup) || potInv) * nInv : 0) : h.potenciaArm;
      h.backupOk = h.potBackup * 1000 >= h.potCargas * prem.hibrido.fatorSegurancaInversor;
      const temArm = escolhido && escolhido.n > 0;
      if (temArm && h.potCargas > 0 && !h.backupOk) {
        alerta(og ? 'erro' : 'aviso', (og ? 'Potência do inversor em modo isolado (' : 'Potência de backup (') + U.fmtSmart(h.potBackup, 2) + ' kW) abaixo de ' +
          U.fmtSmart(prem.hibrido.fatorSegurancaInversor, 2) + ' × potência ' + (og ? 'simultânea das cargas' : 'das cargas críticas') + ' (' + U.fmtSmart(h.potCargas / 1000, 2) + ' kW)' +
          (og ? ': aumente os inversores ou use um modelo maior.' : '.'));
      }
      if (temArm && !og && h.autonomiaEstimada != null && h.autonomiaEstimada + 1e-9 < h.autonomiaHoras) {
        alerta('aviso', 'Armazenamento atende ' + U.fmtSmart(h.autonomiaEstimada, 1) + ' h das ' + U.fmtSmart(h.autonomiaHoras, 1) + ' h de autonomia desejadas.');
      }
      const capMax = h.bateria && !r.bessAtivo ? pos(h.bateria.capMaxSistema) : null;
      if (temArm && capMax && h.capInstalada > capMax + 1e-9) {
        alerta('aviso', 'Banco de ' + U.fmtSmart(h.capInstalada, 2) + ' kWh acima do máximo do sistema ' + [h.bateria.fabricante, h.bateria.modelo].filter(Boolean).join(' ') +
          ' (' + U.fmtSmart(capMax, 2) + ' kWh por inversor, conforme o fabricante). Reduza as baterias ou use outro modelo.');
      }
      if (escolhido && escolhido.id === 'backup' && !h.cargas.length) alerta('aviso', 'Informe as cargas críticas que devem funcionar durante a falta de energia.');
      const fs = prem.hibrido.fatorSegurancaInversor;
      // potência contínua do banco (baterias e, no híbrido, o limite de bateria do inversor) × cargas críticas
      if (temArm && h.potCargas > 0 && h.potenciaArm * 1000 + 1e-6 < h.potCargas * fs) {
        const pelasBaterias = unid && h.nBaterias * unid.potencia <= unid.limitePotencia;
        alerta('aviso', 'Potência contínua do banco (' + U.fmtSmart(h.potenciaArm, 2) + ' kW) abaixo de ' + U.fmtSmart(fs, 2) + ' × ' + (og ? 'potência simultânea das cargas' : 'cargas críticas') + ' (' +
          U.fmtSmart(h.potCargas * fs / 1000, 2) + ' kW)' + (pelasBaterias ? '. Aumente as baterias.' : ', limitada pelo inversor.'));
      }
      if (r.hibridoAtivo && inv && temArm) {
        const nI = Math.max(1, nInv);
        if (pos(inv.capBateriaMax) && h.capInstalada > inv.capBateriaMax * nI + 1e-9) {
          alerta('aviso', 'Banco de ' + U.fmtSmart(h.capInstalada, 2) + ' kWh acima da capacidade máxima de bateria do inversor (' + U.fmtSmart(inv.capBateriaMax * nI, 2) + ' kWh).');
        }
        const picoBat = h.bateria && pos(h.bateria.picoKW) ? h.bateria.picoKW * h.nBaterias : null;
        if (picoBat && h.picoPartida > picoBat * 1000 + 1e-6) {
          alerta('aviso', 'Pico de partida estimado (' + U.fmtSmart(h.picoPartida / 1000, 2) + ' kW) acima da potência de pico do banco de baterias (' + U.fmtSmart(picoBat, 2) + ' kW).');
        }
        if (pos(inv.surtoKW) && h.picoPartida > inv.surtoKW * nI * 1000 + 1e-6) {
          alerta('aviso', 'Pico de partida estimado (' + U.fmtSmart(h.picoPartida / 1000, 2) + ' kW, motor partindo a ' + U.fmtSmart(prem.hibrido.fatorPartida, 1) +
            '× com as demais cargas ligadas) acima do surto do inversor (' + U.fmtSmart(inv.surtoKW * nI, 2) + ' kW).');
        }
      }
      h.nBackupAuto = unid ? dimensionar('backup', {}) : 0;
      r.balanco = temArm && (escolhido.id === 'ponta' || escolhido.id === 'picos') ? C.balancoBanco(r, escolhido, prem) : null;
      const b = r.balanco;
      if (b && b.utilizacao + 1e-9 < prem.hibrido.utilizacaoMin) {
        const excedeBackup = h.nBaterias > h.nBackupAuto;
        let msg = 'Na ciclagem o banco usa ' + U.fmt(b.utilizacao * 100, 0) + '% da capacidade disponível' + (b.mes != null ? ' no mês de menor geração (' + C.MESES_CURTOS[b.mes] + ')' : '') +
          ' — mínimo recomendado ' + U.fmt(prem.hibrido.utilizacaoMin * 100, 0) + '%. ';
        msg += b.motivo || 'Banco maior que a energia ciclada';
        if (b.modulosParaEncher) msg += ': seriam ' + b.modulosParaEncher + ' módulos para enchê-lo.';
        else if (excedeBackup && b.bateriasIdeais && b.bateriasIdeais < h.nBaterias) msg += ': bastam ' + b.bateriasIdeais + ' bateria(s).';
        else msg += '.';
        if (!excedeBackup) msg += ' O banco é definido pelo backup; mais baterias não aumentam a economia.';
        alerta(excedeBackup ? 'aviso' : 'info', msg);
      }
      if (b && b.potenciaCargaKW && r.hibridoAtivo && inv && h.pCargaInv && b.potenciaCargaKW > h.pCargaInv * Math.max(1, nInv) + 1e-9) {
        alerta('aviso', 'Recarregar ' + U.fmtSmart(b.cargaDia, 1) + ' kWh por dia exige cerca de ' + U.fmtSmart(b.potenciaCargaKW, 2) + ' kW de carga, acima da potência de bateria do inversor (' +
          U.fmtSmart(h.pCargaInv * Math.max(1, nInv), 2) + ' kW).');
      }
      if (b && b.potenciaCargaKW && unid && unid.potenciaCarga && b.potenciaCargaKW > unid.potenciaCarga * h.nBaterias + 1e-9) {
        alerta('aviso', 'Recarregar ' + U.fmtSmart(b.cargaDia, 1) + ' kWh por dia exige cerca de ' + U.fmtSmart(b.potenciaCargaKW, 2) + ' kW, acima da corrente de carga das baterias (' +
          U.fmtSmart(unid.potenciaCarga * h.nBaterias, 2) + ' kW no banco).');
      }
    }

    // Off-grid: balanço mês a mês (gerador × demanda), autonomia do banco, recarga e potência de carga
    if (og && r.offgrid) {
      const o = r.offgrid, ogp = prem.offgrid;
      const eta = h && h.eficiencia ? h.eficiencia : o.eta;
      o.eta = eta;
      o.meses = o.demandaDia.map(function (d, i) {
        // energia por dia entregue às cargas: gerador × HSP do mês × perdas (PR) × ciclo do banco
        const ger = r.kwp * o.hspMes[i] * prem.pr * eta;
        return { mes: i, hsp: o.hspMes[i], geracaoDia: ger, demandaDia: d, cobertura: d > 0 ? ger / d : 0, sobraDia: Math.max(0, ger - d), faltaDia: Math.max(0, d - ger) };
      });
      const mc = o.meses[o.mesCritico];
      o.coberturaCritica = mc.cobertura;
      o.excedenteAno = o.meses.reduce(function (sm, m) { return sm + m.sobraDia * C.DIAS_MES[m.mes]; }, 0);
      o.mesesComFalta = o.meses.filter(function (m) { return m.faltaDia > 1e-6; }).map(function (m) { return m.mes; });
      o.nBaterias = h ? h.nBaterias : 0;
      o.capInstalada = h ? h.capInstalada : 0;
      o.capUtil = h ? h.capUtil : 0;
      o.autonomiaDesejada = h ? h.autonomiaDias : ogp.autonomiaDias;
      o.autonomiaDias = o.demandaDiaMax > 0 && h ? h.capUtil * eta * o.fatorTemperatura / o.demandaDiaMax : 0;
      // dias para repor, com o excedente do mês crítico, a energia dos dias de autonomia (depois de um período sem sol)
      o.diasRecarga = mc.sobraDia > 1e-6 ? o.autonomiaDesejada * mc.demandaDia / mc.sobraDia : null;
      o.profundidadeDiaria = o.capInstalada > 0 ? (o.demandaDiaMax / eta) / o.capInstalada : null;
      // potência média de carga do banco no mês crítico (toda a energia do dia passando pelo banco, nas horas de sol pleno)
      o.cargaKW = mc.hsp > 0 ? (mc.demandaDia / eta) / mc.hsp : null;
      o.kwpSugerido = r.kwpNecessario;
      const nomeMes = C.MESES_CURTOS[o.mesCritico];
      if (r.kwp > 0 && o.demandaDiaMax > 0) {
        if (mc.cobertura + 1e-9 < 1) {
          alerta('erro', 'Com ' + r.nModulos + ' módulos (' + U.kwp(r.kwp) + ' kWp) o gerador cobre ' + U.fmt(mc.cobertura * 100, 0) + '% da demanda em ' + nomeMes +
            ' (mês crítico) e o banco não se recupera: use ' + r.nModulosSugerido + ' módulos (sugerido) ou reduza as cargas.');
        } else if (mc.cobertura + 0.005 < o.margem) {
          alerta('aviso', 'Margem de recarga de ' + U.fmt((mc.cobertura - 1) * 100, 0) + '% no mês crítico (' + nomeMes + '), abaixo da adotada (' + U.fmt((o.margem - 1) * 100, 0) +
            '%): depois de dias nublados o banco demora a recarregar. Sugerido: ' + r.nModulosSugerido + ' módulos.');
        }
      }
      if (h && h.nBaterias > 0 && o.autonomiaDias + 0.01 < o.autonomiaDesejada) {
        alerta('aviso', 'O banco atende ' + U.fmtSmart(o.autonomiaDias, 1) + ' dia(s) de autonomia dos ' + U.fmtSmart(o.autonomiaDesejada, 1) + ' desejados: aumente as baterias.');
      }
      if (o.diasRecarga != null && o.diasRecarga > ogp.diasRecargaMax) {
        alerta('aviso', 'No mês crítico (' + nomeMes + ') o excedente leva cerca de ' + U.fmt(o.diasRecarga, 0) + ' dias para repor os ' + U.fmtSmart(o.autonomiaDesejada, 1) +
          ' dia(s) de autonomia depois de um período sem sol (referência: até ' + ogp.diasRecargaMax + '). Aumente o gerador.');
      }
      if (o.cargaKW && h && inv && h.pCargaInv && o.cargaKW > h.pCargaInv * Math.max(1, nInv) + 1e-9) {
        alerta('aviso', 'Recarregar o banco no mês crítico pede cerca de ' + U.fmtSmart(o.cargaKW, 2) + ' kW de carga, acima da potência de bateria do inversor (' +
          U.fmtSmart(h.pCargaInv * Math.max(1, nInv), 2) + ' kW).');
      }
      if (o.cargaKW && unid && unid.potenciaCarga && h && h.nBaterias > 0 && o.cargaKW > unid.potenciaCarga * h.nBaterias + 1e-9) {
        alerta('aviso', 'Recarregar o banco no mês crítico pede cerca de ' + U.fmtSmart(o.cargaKW, 2) + ' kW, acima da corrente de carga das baterias (' +
          U.fmtSmart(unid.potenciaCarga * h.nBaterias, 2) + ' kW no banco).');
      }
      if (h && h.picoPartida > h.potCargas && inv && !pos(inv.surtoKW)) {
        alerta('info', 'Há motores nas cargas: confira o surto (pico de partida) do inversor no datasheet — estimado ' + U.fmtSmart(h.picoPartida / 1000, 2) + ' kW.');
      }
    }

    // Itens do cenário escolhido
    const incluiFV = !escolhido || escolhido.incluirFV;
    r.incluiFV = r.permiteFV && incluiFV;
    const nArm = escolhido ? escolhido.n : 0;
    r.itens = itensP.length ? itensP : C.gerarItens(p, r, ctx, { armazenamento: nArm, fv: r.incluiFV });
    r.itensAutomaticos = !itensP.length;
    r.kitSoma = somaItens(r.itens);

    // Valores do cenário escolhido
    r.kitArm = escolhido ? escolhido.kitArm || 0 : 0;
    r.instalArm = escolhido ? escolhido.instalArm || 0 : 0;
    if (!r.incluiFV) { r.kit = 0; r.infra = 0; r.maoObra = 0; r.outros = 0; r.comissao = 0; r.maoObraLiquida = 0; r.instalacao = 0; }
    if (r.precoMargem && escolhido) {
      r.lucro = escolhido.lucro || 0;
      r.comissao = escolhido.comissao || 0;
      // sem sistema FV no cenário, lucro e comissão entram na instalação do armazenamento
      if (r.incluiFV) r.maoObra = r.instalacao + r.lucro + r.comissao;
      else r.instalArm += r.lucro + r.comissao;
    }
    r.total = escolhido ? escolhido.investimento : (r.incluiFV ? r.investimentoFV : 0);
    if (!(r.total > 0)) alerta('erro', r.permiteFV ? 'Informe o valor da proposta.' : 'Informe o preço do equipamento de armazenamento.');
    if (!p.kitManual && r.kitFVSoma === 0 && r.permiteFV && r.incluiFV && (itensP.length ? itensFVP : itensFVGerados).length) {
      alerta('aviso', 'Itens do kit sem preço — cadastre os preços nos equipamentos ou informe o valor do kit manualmente.');
    }
    if (nArm > 0 && unid && !(unid.preco > 0)) alerta('aviso', 'Equipamento de armazenamento sem preço — cadastre o preço para compor o investimento dos cenários.');

    // Divergência entre a lista de materiais e o dimensionamento
    if (!r.itensAutomaticos) {
      const soma = function (cat) {
        return r.itens.filter(function (i) { return i.categoria === cat; }).reduce(function (s, i) { return s + U.numOr(i.qtd, 0); }, 0);
      };
      const div = [];
      if (r.incluiFV && soma('modulo') !== r.nModulos) div.push('módulos');
      if (r.incluiFV && soma('inversor') !== r.nInversores) div.push('inversores');
      if (h && (soma('bateria') + soma('bess')) !== nArm) div.push(r.bessAtivo ? 'BESS' : 'baterias');
      r.itensDivergentes = div;
      if (div.length) alerta('aviso', 'A lista de materiais não confere com o dimensionamento (' + div.join(', ') + '). Use "Regerar lista" na etapa de materiais.');
    }

    // Financeiro do cenário escolhido
    r.fin = escolhido ? escolhido.fin : C.financeiro({
      prem: prem, anoBase: anoBase, investimento: 0, geracaoAnual1: 0, consumoMedio: r.consumoMedio,
      disp: r.disponibilidade, tarifa: r.tarifa || 0, tusd: r.tusdFioB, cosip: r.cosip, simultaneidade: r.simultaneidade, ecr: r.ecr, horaCerta: r.horaCerta
    });
    // créditos que sobram todo mês (média do ano): sem destino, acumulam e tendem a expirar em 60 meses
    r.creditosSobra = null;
    if (r.fin && r.fin.anos) {
      const aS = r.fin.anos.find(function (a) { return a.injetadaMes > 0 && a.creditoSobraMes > Math.max(5, 0.05 * a.injetadaMes); });
      if (aS) {
        r.creditosSobra = { ano: aS.ano, kwh: aS.creditoSobraMes, outra: aS.creditoOutraMes || 0, economiaOutra: aS.economiaOutraMes || 0, horaCerta: !!aS.horaCerta };
        const kw = function (v) { return U.fmt(v, 0) + ' kWh'; };
        if (!r.destinoCreditos) {
          alerta('aviso', 'Sobram ' + kw(aS.creditoSobraMes) + ' de crédito por mês em ' + aS.ano + ' (média do ano)' +
            (aS.horaCerta ? ', porque na Hora Certa o crédito usado no mês não passa do consumo da rede' : '') +
            ': acumulam nesta unidade por até 60 meses e, como sobram todo mês, tendem a expirar. Destine a sobra a outra unidade do mesmo titular ' +
            '(Financeiro › Créditos que sobram) ou reduza o sistema.');
        } else if (aS.creditoOutraMes < aS.creditoSobraMes - 1) {
          alerta('info', 'A outra unidade usa ' + kw(aS.creditoOutraMes) + ' dos ' + kw(aS.creditoSobraMes) + ' de crédito que sobram por mês em ' + aS.ano +
            ' (o consumo dela acima do mínimo); o restante acumula e tende a expirar.');
        }
      }
    }
    // Hora Certa: o mesmo cenário na tarifa convencional, para o comparativo do 1º ano na tarifa por horário
    if (r.horaCerta && escolhido && escolhido.entFluxo && r.fin && r.fin.anos) {
      const aHC = r.fin.anos.find(function (a) { return a.horaCerta && !a.plana; }) || r.fin.anos.find(function (a) { return a.horaCerta; });
      if (aHC) {
        const conv = E.fluxo(Object.assign({}, escolhido.entFluxo, { horaCerta: null }));
        const aCv = conv.anos[aHC.n - 1];
        r.horaCerta.comparativo = { ano: aHC.ano, n: aHC.n,
          conv: { contaSem: aCv.contaSem, contaCom: aCv.contaCom, economiaMes: aCv.economiaMes, fioBMes: aCv.fioBMes, ecrMes: aCv.ecrMes || 0, contaMin: aCv.contaMin, kwhNaoCoberto: aCv.faturada, cosip: aCv.cosip },
          hc: { contaSem: aHC.contaSem, contaCom: aHC.contaCom, economiaMes: aHC.economiaMes, fioBMes: aHC.fioBMes, ecrMes: aHC.ecrMes || 0, contaMin: aHC.contaMin, kwhNaoCoberto: aHC.faturada, cosip: aHC.cosip, compPostos: aHC.compPostos },
          fin: { conv: { payback: conv.paybackSimples, vpl: conv.vpl, economiaTotal: conv.economiaTotal }, hc: { payback: r.fin.paybackSimples, vpl: r.fin.vpl, economiaTotal: r.fin.economiaTotal } } };
      }
    }
    r.trocaBateria = null;
    if (escolhido && escolhido.fin) {
      const tr = escolhido.fin.anos.find(function (a) { return a.extra > 0; });
      if (tr) r.trocaBateria = { ano: tr.n, custo: tr.extra };
    }
    if (r.total > 0 && escolhido && escolhido.fin && !(og && escolhido.fin.semComparacao)) {
      if (r.fin.tir != null && r.fin.tir < prem.tma) alerta('aviso', 'TIR (' + U.fmt(r.fin.tir * 100, 2) + '% a.a.) abaixo da TMA (' + U.fmt(prem.tma * 100, 2) + '% a.a.).');
      if (r.fin.paybackSimples == null) alerta('aviso', 'O investimento não se paga dentro do horizonte de análise.');
    }

    // on-grid no grupo B: menor nº de módulos que dá a mesma conta no ano 1 (acima dele prevalece o custo de disponibilidade)
    r.modulosMesmaConta = null;
    if (tipo === 'ongrid' && r.grupo === 'B' && escolhido && escolhido.fin && r.nModulos > 1 && wp > 0 && tarifasOk && !(r.horaCerta && r.horaCerta.desde != null && r.horaCerta.desde <= anoBase)) {
      const a1 = escolhido.fin.anos[0];
      const pct1 = C.pctFioB(anoBase, prem);
      const ecr1 = r.ecr && r.ecr.modo === 'incluso' ? E.ecrTarifa(r.ecr, anoBase, r.tarifas.referencia || r.tarifas.fp, r.tusdFioB, pct1, 1) : 0;
      const contaCom = function (n) {
        const gm = n * wp / 1000 * r.hsp * 365 * prem.pr / 12;
        const ap = E.aplicar(r.tarifas, cp, r.demanda, { G: gm, s: r.simultaneidade }, null);
        return E.contaCompensada(r.tarifas, ap, { cosip: r.cosip, disp: r.disponibilidade, fioBTarifa: r.tusdFioB * pct1, regra: prem.regraDisponibilidade, ecrTarifa: ecr1 }, prem).total;
      };
      let nMin = r.nModulos;
      while (nMin > 1 && contaCom(nMin - 1) <= a1.contaCom + 0.5) nMin--;
      if (a1.minimo && nMin < r.nModulos) {
        r.modulosMesmaConta = nMin;
        const a10 = escolhido.fin.anos[Math.min(9, escolhido.fin.anos.length - 1)];
        alerta('info', 'Com ' + nMin + ' módulos a conta do 1º ano seria a mesma (' + U.brl(a1.contaCom) + '/mês): acima disso prevalece o custo de disponibilidade (' + r.disponibilidade +
          ' kWh). ' + (r.nModulos - nMin === 1 ? 'O módulo a mais forma' : 'Os ' + (r.nModulos - nMin) + ' módulos a mais formam') + ' créditos e folga para a degradação e o aumento de consumo' +
          (a10 && !a10.minimo ? '' : ', sem reduzir a conta') + '.');
      }
    }

    // faixa da conta com sistema no ano 1 (sazonalidade da geração e do consumo, créditos transportados)
    r.contasMes = null;
    const cm = escolhido && escolhido.fin && escolhido.fin.contasMes1;
    if (cm) {
      let iMin = 0, iMax = 0;
      cm.forEach(function (v, i) { if (v < cm[iMin]) iMin = i; if (v > cm[iMax]) iMax = i; });
      r.contasMes = { valores: cm, min: cm[iMin], mesMin: iMin, max: cm[iMax], mesMax: iMax, media: cm.reduce(function (s, x) { return s + x; }, 0) / 12 };
    }

    // 2ª passada do dimensionamento: consumo próprio do inversor escolhido e perdas do ciclo do cenário detalhado
    if (!p._dimExtra && r.hibridoAtivo && r.permiteFV) {
      const a1 = escolhido && escolhido.fin ? escolhido.fin.anos[0] : null;
      const cicla = escolhido && (escolhido.id === 'ponta' || escolhido.id === 'picos') && escolhido.n > 0;
      const perdas = cicla && a1 && h ? a1.descarga / 12 * (1 / h.eficiencia - 1) : 0;
      // off-grid: a eficiência do ciclo com o inversor escolhido (datasheet) entra no gerador e no banco
      const etaOg = og && h && r.offgrid && Math.abs(h.eficiencia - r.offgrid.etaDim) > 0.0005 ? h.eficiencia : null;
      if (Math.abs(r.consumoProprio - dimExtra.proprio) > 0.01 || perdas > 0.01 || etaOg) {
        return C.calcular(Object.assign({}, p, { _dimExtra: { proprio: r.consumoProprio, perdas: perdas, eta: etaOg || dimExtra.eta || null } }), ctx);
      }
    }

    // otimização da conta (seção opcional): hábitos no horário de sol, baterias e o sistema ideal
    r.otimizacao = !og && p.otimizacao === 'sim' && r.total > 0 && r.incluiFV && r.kwp > 0
      ? C.otimizacao(r, p, prem, { kwInversor: r.potInversores > 0 ? r.potInversores : r.kwp }) : null;

    // portfólio: projetos realizados exibidos após a apresentação da empresa
    r.projetos = C.projetosProposta(p, r, ctx);
    const nProj = Math.max(0, parseInt(U.numOr(ctx.empresa && ctx.empresa.projetosNaProposta, 4), 10) || 0);
    if (nProj && p.incluirProjetos !== false && r.projetos.length < nProj) {
      alerta('info', (r.projetos.length ? 'A proposta mostra ' + r.projetos.length + ' projeto(s) realizado(s); recomendado: ' + nProj + '. '
        : 'A seção de projetos realizados ficará fora da proposta. ') + 'Cadastre obras concluídas com 2 fotos em Cadastros › Projetos realizados.');
    }

    r.pagamentos = C.pagamentos(r.total, (ctx.pagamentos || []).filter(function (pg) {
      return !Array.isArray(p.pagamentosIds) || p.pagamentosIds.indexOf(pg.id) >= 0;
    }));

    // Textos de identificação
    const invTxt = r.incluiFV && inv ? (nInv > 1 ? nInv + '× ' : '') + inv.fabricante + ' ' + U.fmtSmart(potInv, 2) + 'kW' : '';
    const modTxt = r.incluiFV && modulo ? modulo.fabricante + ' ' + wp + 'W' : '';
    const armTxt = h && nArm > 0 ? U.fmtSmart(nArm * (unid ? unid.energia : 0), 2) + ' kWh' : '';
    r.tecnologia = p.tecnologiaTexto || [modTxt ? modTxt + (modulo.tecnologia ? ' ' + modulo.tecnologia : '') : '', invTxt]
      .filter(Boolean).join(' + ') + (armTxt ? (modTxt || invTxt ? ' + ' : '') + (r.bessAtivo && h.bateria ? 'BESS ' + h.bateria.fabricante + ' ' : '') + armTxt : '');
    r.resumoCabecalho = (r.incluiFV && r.kwp > 0 ? U.kwp(r.kwp) + ' kWp — ' + [modTxt, invTxt].filter(Boolean).join(' + ') : '') +
      (armTxt ? (r.incluiFV && r.kwp > 0 ? ' + ' : 'Armazenamento ') + armTxt : '');
    r.estruturaTexto = p.estruturaTexto || C.textoEstrutura(r.itens, ctx);
    r.monitoramento = p.monitoramento || (inv && inv.monitoramento) || 'Aplicativo do fabricante do inversor (Wi-Fi)';
    r.erros = alertas.filter(function (a) { return a.nivel === 'erro'; }).length;
    return r;
  };

  C.DIAS_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  C.DIAS_MES_MEDIO = 365 / 12;

  /**
   * Balanço diário do banco num cenário que cicla a bateria (energia entregue por dia ÷ capacidade disponível acima da
   * reserva de backup = fator de utilização).
   * Tarifa convencional (recarga só pelo excedente solar): no mês de menor geração, compara excedente solar, carga do
   * banco e consumo noturno, e indica os módulos que encheriam o banco (até o limite do consumo noturno).
   * Tarifas horárias e grupo A (recarga também pela rede): usa a energia ciclada no ano 1 por dia útil.
   */
  C.balancoBanco = function (r, cen, prem) {
    const h = r.hibrido, u = r.unidadeArm;
    const eta = h.eficiencia;
    const capCiclo = Math.max(0, cen.capUtil - h.reservaUtil);
    const entregaMax = capCiclo * eta;
    const b = { mes: null, capCiclo: capCiclo, entregaMaxDia: entregaMax, reservaUtil: h.reservaUtil };
    const bateriasPara = function (entregaDia) {
      const serie = h.serie || 1;
      const n = Math.ceil(((h.reservaUtil + entregaDia / eta) / h.dod) / u.energia - 1e-9);
      return Math.max(h.nBackupAuto || 1, Math.ceil(Math.max(1, n) / serie - 1e-9) * serie);
    };
    if (!(entregaMax > 0)) {
      return Object.assign(b, { entregueDia: 0, cargaDia: 0, utilizacao: 0, limitante: 'reserva', motivo: 'Toda a capacidade útil está reservada para o backup.' });
    }
    if (r.modalidade.id === 'conv') {
      const f = r.fatores;
      const somaF = f.reduce(function (x, y) { return x + y; }, 0);
      let iMin = 0;
      f.forEach(function (x, i) { if (x < f[iMin]) iMin = i; });
      const dias = C.DIAS_MES[iMin];
      const gerDia = cen.incluirFV ? r.geracaoAnual * f[iMin] / somaF / dias : 0;
      const consDia = (r.consumoMeses[iMin] + r.consumoProprio) / dias;
      const instDia = Math.min(r.simultaneidade * gerDia, consDia);
      const excedente = gerDia - instDia, noturno = consDia - instDia;
      const entregue = Math.max(0, Math.min(entregaMax, excedente * eta, noturno));
      const limitante = entregue >= entregaMax - 1e-9 ? 'banco' : (excedente * eta <= noturno ? 'excedente' : 'consumo');
      Object.assign(b, {
        mes: iMin, geracaoDia: gerDia, consumoDia: consDia, excedenteDia: excedente, noturnoDia: noturno,
        entregueDia: entregue, cargaDia: entregue / eta, utilizacao: entregue / entregaMax, limitante: limitante,
        // potência média de carga para recarregar o banco nas horas de sol pleno equivalentes do mês (HSP do mês)
        potenciaCargaKW: r.hsp > 0 ? (entregue / eta) / (r.hsp * f[iMin] / (somaF / 12)) : null
      });
      if (limitante === 'excedente') {
        b.motivo = 'Falta excedente solar para recarregá-lo';
        // energia ciclável com G kWh/dia de geração: E = (1 − s)·η·G, limitada pelo consumo noturno (cons − s·G);
        // o máximo, com o FV ideal, é a·cons ÷ (a + s), com a = (1 − s)·η
        const a = (1 - r.simultaneidade) * eta;
        if (a > 0 && r.modulo && r.kwp > 0 && gerDia > 0) {
          const maxCiclavel = a * consDia / (a + r.simultaneidade);
          b.maxCiclavelDia = maxCiclavel;
          if (maxCiclavel >= entregaMax * prem.hibrido.utilizacaoMin) {
            const nMod = Math.ceil((Math.min(entregaMax, maxCiclavel) / a) / (gerDia / r.kwp) * 1000 / r.modulo.potencia - 1e-9);
            if (nMod > r.nModulos) b.modulosParaEncher = nMod;
          } else {
            // nem com mais módulos o consumo noturno absorve o banco: o problema é o tamanho do banco
            b.motivo = 'Mesmo com mais módulos, o consumo noturno só absorve ' + U.fmtSmart(maxCiclavel, 1) + ' kWh/dia';
            b.bateriasIdeais = bateriasPara(maxCiclavel);
          }
        }
      } else if (limitante === 'consumo') {
        b.motivo = 'O consumo noturno não absorve mais energia';
        b.bateriasIdeais = bateriasPara(entregue);
      }
      return b;
    }
    const diasCiclo = prem.armazenamento.diasUteis;
    const entregue = cen.fin.kwhDeslocadosAno1 / diasCiclo;
    Object.assign(b, { entregueDia: entregue, cargaDia: entregue / eta, utilizacao: entregue / entregaMax });
    if (entregue >= entregaMax - 1e-9) b.limitante = 'banco';
    else if (cen.id === 'picos') { b.limitante = 'demanda'; b.motivo = 'A redução de demanda pedida usa só parte do banco'; b.bateriasIdeais = bateriasPara(entregue); }
    else {
      const consPontaDia = r.consumoPostos.p * 12 / diasCiclo;
      const pot = cen.potencia * prem.armazenamento.duracaoPonta;
      if (pot + 1e-9 < Math.min(entregaMax, consPontaDia)) { b.limitante = 'potencia'; b.motivo = 'Limitado pela potência de descarga na ponta'; }
      else { b.limitante = 'consumo'; b.motivo = 'O consumo na ponta não absorve mais energia'; b.bateriasIdeais = bateriasPara(entregue); }
    }
    return b;
  };

  /** Redução de demanda alvo (kW) para o cenário de picos. */
  C.reducaoAlvo = function (r, c, prem) {
    if (!r.demanda) return 0;
    const informado = pos(c.reducaoKW);
    if (informado) return informado;
    const pct = prem.armazenamento.reducaoDemandaPct;
    if (r.modalidade.id === 'verde') return r.demanda.med * pct;
    const posto = c.posto || 'ponta';
    return (posto === 'ponta' ? r.demanda.medP : r.demanda.medFP) * pct;
  };

  /** Nova proposta em branco com padrões. */
  C.novaProposta = function (ctx) {
    const loc = (ctx.localidades || [])[0];
    const num = App.Store.proximoNumero(U.todayISO());
    const mod = (ctx.equipamentos || []).find(function (e) { return e.tipo === 'modulo' && e.ativo !== false; });
    return {
      id: null,
      numero: num.numero,
      data: U.todayISO(),
      validadeDias: ctx.empresa.validadeDias || 5,
      status: 'rascunho',
      tipoSistema: 'ongrid',
      clienteId: null,
      localidadeId: loc ? loc.id : null,
      concessionariaId: loc ? loc.concessionariaId : null,
      classe: 'Residencial B1',
      modalidade: 'conv',
      subgrupo: 'A4',
      ligacao: 'bi',
      ligacaoConfirmar: false,
      tensao: '220 V',
      telhado: 'Fibrocimento',
      telhadoDetalhe: 'parafuso estrutural',
      consumoModo: 'media',
      consumoMedio: null,
      consumoMensal: Array(12).fill(''),
      consumoPonta: '',
      consumoIntermediario: '',
      consumoForaPonta: '',
      demandaContratada: '',
      demandaMedida: '',
      demandaContratadaPonta: '',
      demandaMedidaPonta: '',
      demandaContratadaFP: '',
      demandaMedidaFP: '',
      tarifa: '',
      tarifaPonta: '',
      tarifaIntermediario: '',
      tarifaForaPonta: '',
      tarifaDemanda: '',
      tarifaDemandaPonta: '',
      tarifaDemandaFP: '',
      tusdFioB: '',
      tarifaSCEE: '',
      ecrModo: (ctx.premissas.ecr && ctx.premissas.ecr.padrao) || 'nao',
      otimizacao: ctx.premissas.otimizacao && ctx.premissas.otimizacao.padrao === 'sim' ? 'sim' : 'nao',
      otimBateriaKwh: '',
      cargasComandaveis: '',
      horaCerta: (ctx.premissas.horaCerta && ctx.premissas.horaCerta.padrao) || 'auto',
      horaCertaAno: '',
      horaCertaConexao: '',
      horaCertaAmpliacao: false,
      destinoCreditos: 'acumular',
      outraConsumo: '',
      outraLigacao: 'bi',
      outraTarifa: '',
      horaCertaPonta: '',
      horaCertaInter: '',
      cosip: '',
      hsp: '',
      simultaneidade: ctx.premissas.simultaneidade,
      moduloId: mod ? mod.id : null,
      nModulos: '',
      topologia: 'string',
      inversorId: null,
      nInversores: '',
      cargas: [],
      autonomiaHoras: ctx.premissas.hibrido.autonomiaHoras,
      bateriaId: null,
      bessId: null,
      bessComFV: true,
      dod: '',
      instalArmValor: '',
      objetivo: 'economia',
      cenarioEscolhido: 'auto',
      cenarios: null,
      itens: [],
      kitManual: false,
      kitValor: '',
      infraValor: '',
      infraModo: 'lista',
      materiaisCA: [],
      infraDescricao: ctx.textos.infraDescricao,
      precificacao: 'margem',
      instalacaoFaixa: 1,
      lucroModo: 'pct',
      lucroPct: (ctx.premissas.preco || D.premissas.preco).lucroPct,
      lucroValor: '',
      comissaoPct: (ctx.premissas.preco || D.premissas.preco).comissaoPct,
      precoModo: 'composto',
      valorTotal: '',
      maoObraValor: '',
      comissaoValor: '',
      outrosValor: '',
      outrosDescricao: '',
      telhado3d: null,
      sombraModo: 'nao',
      pagamentosIds: (ctx.pagamentos || []).filter(function (p) { return p.ativo !== false; }).map(function (p) { return p.id; }),
      premissas: U.clone(ctx.premissas),
      tecnologiaTexto: '',
      estruturaTexto: '',
      monitoramento: '',
      observacoes: '',
      incluirProjetos: true,
      _seq: num
    };
  };

  App.Calc = C;
})(window.App);
