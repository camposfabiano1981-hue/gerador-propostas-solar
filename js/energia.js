/*
 * Motor energético: tarifas dos grupos A e B (convencional, branca, verde e azul), conta mensal,
 * efeito da geração solar (autoconsumo + compensação, Lei 14.300) e do armazenamento (backup,
 * deslocamento para horários estratégicos e redução de picos de demanda), fluxo de caixa e indicadores.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U;
  const E = {};

  E.MODALIDADES = [
    { id: 'conv', grupo: 'B', label: 'Convencional', curto: 'Convencional' },
    { id: 'branca', grupo: 'B', label: 'Tarifa Branca', curto: 'Branca' },
    { id: 'verde', grupo: 'A', label: 'Horossazonal Verde', curto: 'Verde' },
    { id: 'azul', grupo: 'A', label: 'Horossazonal Azul', curto: 'Azul' },
    // Tarifa Hora Certa (REN ANEEL 1.192/2026): três postos na baixa tensão; entra na proposta pela transição (C.horaCerta), não pela lista
    { id: 'horacerta', grupo: 'B', label: 'Tarifa Hora Certa', curto: 'Hora Certa', oculta: true }
  ];

  E.CENARIOS = [
    { id: 'solar', nome: 'Geração solar', curto: 'Solar', armazenamento: false,
      descricao: 'Somente o sistema fotovoltaico: autoconsumo e compensação de créditos.' },
    { id: 'backup', nome: 'Backup', curto: 'Backup', armazenamento: true,
      descricao: 'Baterias reservadas para manter as cargas críticas durante falta de energia.' },
    { id: 'ponta', nome: 'Horários estratégicos', curto: 'Horários estratégicos', armazenamento: true,
      descricao: 'Baterias carregam fora da ponta (ou com o excedente solar) e descarregam nos horários de tarifa mais cara.' },
    { id: 'picos', nome: 'Redução de picos', curto: 'Redução de picos', armazenamento: true,
      descricao: 'Baterias cortam os picos de demanda, reduzindo a demanda faturada e as multas de ultrapassagem.' }
  ];

  E.modalidade = function (id) {
    return E.MODALIDADES.find(function (m) { return m.id === id; }) || E.MODALIDADES[0];
  };

  E.cenario = function (id) {
    return E.CENARIOS.find(function (c) { return c.id === id; }) || E.CENARIOS[0];
  };

  /** Nome e descrição do cenário conforme a modalidade: sem tarifa horária, "ponta" é a ciclagem diária do banco do backup. */
  E.rotuloCenario = function (def, modalidadeId) {
    if (def.id === 'ponta' && (modalidadeId || 'conv') === 'conv') {
      return { nome: 'Backup + ciclagem diária', curto: 'Ciclagem diária',
        descricao: 'O mesmo banco do backup guarda o excedente solar do dia para uso à noite, mantendo a reserva para falta de energia.' };
    }
    return { nome: def.nome, curto: def.curto, descricao: def.descricao };
  };

  function pos(v) {
    const n = U.num(v);
    return isFinite(n) && n > 0 ? n : null;
  }

  function num0(v) {
    const n = U.num(v);
    return isFinite(n) ? n : 0;
  }

  /* ------------------------------------------------------------ tarifas */

  /** {fp, i, p} com os três valores positivos, ou null. */
  function trioPostos(o) {
    return o && pos(o.fp) && pos(o.i) && pos(o.p) ? { fp: pos(o.fp), i: pos(o.i), p: pos(o.p) } : null;
  }

  /**
   * Resolve as tarifas da proposta (valores informados na proposta têm prioridade sobre a concessionária).
   * Valores com impostos, em R$/kWh (energia) e R$/kW (demanda).
   */
  E.tarifas = function (p, conc, classeTarifa) {
    const mod = E.modalidade(p.modalidade || 'conv');
    const c = conc || {};
    const br = c.branca || {}, vd = c.verde || {}, az = c.azul || {};
    const t = { grupo: mod.grupo, modalidade: mod.id, faltando: [] };
    const exigir = function (v, nome) { if (!(v > 0)) t.faltando.push(nome); return v || 0; };
    if (mod.id === 'conv') {
      t.conv = exigir(pos(p.tarifa) || (c.tarifas && pos(c.tarifas[classeTarifa || 'B1'])), 'tarifa (R$/kWh)');
      t.ponta = t.inter = t.fp = t.conv;
    } else if (mod.id === 'branca') {
      t.ponta = exigir(pos(p.tarifaPonta) || pos(br.ponta), 'tarifa branca de ponta');
      t.inter = exigir(pos(p.tarifaIntermediario) || pos(br.intermediario), 'tarifa branca intermediária');
      t.fp = exigir(pos(p.tarifaForaPonta) || pos(br.foraPonta), 'tarifa branca fora de ponta');
      // custo de disponibilidade pela tarifa convencional (REN 1.000/2021, art. 290, § 4º) e TE Energia por posto (conversão dos créditos)
      t.conv = pos(p.tarifa) || (c.tarifas && pos(c.tarifas[classeTarifa || 'B1'])) || null;
      const hcC = c.horaCerta || {};
      t.teEnergia = trioPostos(hcC.teEnergia);
      t.te = trioPostos(hcC.te);
    } else {
      const src = mod.id === 'verde' ? vd : az;
      t.ponta = exigir(pos(p.tarifaPonta) || pos(src.ponta), 'tarifa de energia na ponta');
      t.fp = exigir(pos(p.tarifaForaPonta) || pos(src.foraPonta), 'tarifa de energia fora de ponta');
      t.inter = t.fp;
      if (mod.id === 'verde') {
        t.dem = exigir(pos(p.tarifaDemanda) || pos(vd.demanda), 'tarifa de demanda (R$/kW)');
      } else {
        t.demP = exigir(pos(p.tarifaDemandaPonta) || pos(az.demandaPonta), 'tarifa de demanda na ponta (R$/kW)');
        t.demFP = exigir(pos(p.tarifaDemandaFP) || pos(az.demandaForaPonta), 'tarifa de demanda fora de ponta (R$/kW)');
      }
    }
    t.referencia = mod.id === 'conv' ? t.conv : t.fp;
    return t;
  };

  /**
   * Tarifa Hora Certa da concessionária para a classe (B1, B2 ou B3), com tributos: tarifas por posto e os componentes da compensação —
   * TE Energia de cada posto (a relação converte os créditos entre postos: REN 1.000/2021, art. 655-G, § 5º; sem ela, a TE inteira),
   * TUSD Fio B e tarifa SCEE (TUSD + TE SCEE, base do ECR) por posto, e a tarifa convencional da classe (custo de disponibilidade, art. 290, § 4º).
   * Sem cadastro próprio, usa a Tarifa Branca (a Hora Certa a substitui com a mesma estrutura).
   */
  E.tarifasHoraCerta = function (conc, classeTarifa) {
    const c = conc || {};
    const hc = c.horaCerta || {}, cl = hc[classeTarifa || 'B1'] || hc.B1 || {}, br = c.branca || {};
    const t = { grupo: 'B', modalidade: 'horacerta', faltando: [] };
    const exigir = function (v, nome) { if (!(v > 0)) t.faltando.push(nome); return v || 0; };
    t.ponta = exigir(pos(cl.ponta) || pos(br.ponta), 'tarifa Hora Certa de ponta');
    t.inter = exigir(pos(cl.intermediario) || pos(br.intermediario), 'tarifa Hora Certa intermediária');
    t.fp = exigir(pos(cl.foraPonta) || pos(br.foraPonta), 'tarifa Hora Certa fora de ponta');
    t.referencia = t.fp;
    t.conv = (c.tarifas && pos(c.tarifas[classeTarifa || 'B1'])) || null;
    t.te = trioPostos(hc.te);
    t.teEnergia = trioPostos(hc.teEnergia);
    t.fioBPostos = trioPostos(cl.fioB);
    t.sceePostos = trioPostos(cl.scee);
    return t;
  };

  E.reajustar = function (t, f) {
    const o = Object.assign({}, t);
    ['conv', 'ponta', 'inter', 'fp', 'dem', 'demP', 'demFP', 'referencia'].forEach(function (k) {
      if (typeof o[k] === 'number') o[k] = o[k] * f;
    });
    return o;
  };

  /** Consumo mensal médio por posto horário. Convencional: tudo em "fp". */
  E.consumo = function (p, consumoMedio) {
    const mod = E.modalidade(p.modalidade || 'conv');
    if (mod.id === 'horacerta') return E.consumoHoraCerta(consumoMedio, U.numOr(p.horaCertaPonta, 0), U.numOr(p.horaCertaInter, 0));
    if (mod.id === 'conv') return { p: 0, i: 0, fp: consumoMedio, total: consumoMedio };
    const cp = num0(p.consumoPonta), ci = mod.id === 'branca' ? num0(p.consumoIntermediario) : 0, cf = num0(p.consumoForaPonta);
    return { p: cp, i: ci, fp: cf, total: cp + ci + cf };
  };

  /** Consumo mensal dividido pelos postos da Hora Certa: frações na ponta e no intermediário; o resto, fora de ponta. */
  E.consumoHoraCerta = function (total, fPonta, fInter) {
    const fp0 = Math.max(0, Math.min(1, fPonta || 0)), fi0 = Math.max(0, Math.min(1 - fp0, fInter || 0));
    return { p: total * fp0, i: total * fi0, fp: total * (1 - fp0 - fi0), total: total };
  };

  /** Demanda contratada e medida (kW). Medida em branco = igual à contratada. */
  E.demanda = function (p) {
    const mod = E.modalidade(p.modalidade || 'conv');
    if (mod.grupo !== 'A') return null;
    if (mod.id === 'verde') {
      const contr = num0(p.demandaContratada);
      return { contr: contr, med: pos(p.demandaMedida) || contr };
    }
    const cP = num0(p.demandaContratadaPonta), cF = num0(p.demandaContratadaFP);
    return { contrP: cP, medP: pos(p.demandaMedidaPonta) || cP, contrFP: cF, medFP: pos(p.demandaMedidaFP) || cF };
  };

  function custoDemanda(contr, med, tarifa, prem) {
    const tol = prem.armazenamento.toleranciaUltrapassagem;
    const fat = Math.max(contr, med);
    const ultrap = med > contr * (1 + tol) ? (med - contr) * tarifa * prem.armazenamento.fatorUltrapassagem : 0;
    return { faturada: fat, custo: fat * tarifa, ultrapassagem: ultrap };
  }

  /**
   * Conta mensal média.
   * c: {p, i, fp} kWh faturáveis (já descontada a energia compensada); d: demanda;
   * ex: {cosip, disp (kWh, só grupo B), compensada (kWh), fioBTarifa (R$/kWh = TUSD Fio B × % do ano), regra,
 *      ecrTarifa (R$/kWh do ECR sobre a energia compensada — fora da regra do maior valor e não abatido pelos créditos)}
   *
   * Grupo B no SCEE (REN ANEEL 1.000/2021, art. 655-I, § 1º, na redação das REN 1.059/2023 e 1.098/2024):
   * a parcela de energia é o MAIOR valor entre o custo de disponibilidade (art. 291) e a energia não compensada
   * somada ao Fio B da energia compensada — os dois não se somam. O autoconsumo simultâneo não passa pelo
   * medidor, não é compensado e não paga Fio B.
   * regra 'disponibilidade' (leitura de algumas distribuidoras): os kWh do custo de disponibilidade são faturados
   * pela tarifa cheia e o Fio B incide só sobre o restante da energia compensada.
   */
  E.conta = function (t, c, d, ex, prem) {
    const disp = t.grupo === 'B' ? (ex.disp || 0) : 0;
    // tarifa horária (Branca / Hora Certa): custo de disponibilidade pela tarifa convencional (REN 1.000/2021, art. 290, § 4º)
    const tDisp = t.modalidade === 'conv' ? t.conv : (t.conv > 0 ? t.conv : t.fp);
    const comp = ex.compensada || 0;
    const tFioB = ex.fioBTarifa || 0;
    let energia = t.modalidade === 'conv' ? c.fp * t.conv : c.p * t.ponta + c.i * t.inter + c.fp * t.fp;
    let kwh = c.p + c.i + c.fp;
    const energiaNaoComp = energia;
    // tarifas horárias com componentes por posto: Fio B e ECR sobre a energia compensada em cada posto
    const cps = ex.compPostos;
    const porPosto = function (v) { return cps && v ? cps.fp * v.fp + cps.i * v.i + cps.p * v.p : null; };
    const fbPosto = porPosto(ex.fioBPostos);
    const fioBCalc = fbPosto != null ? fbPosto : comp * tFioB;
    const custoDisp = disp * tDisp;
    let fioB = fioBCalc, minimo = false, compEcr = 1;
    if (disp > 0 && comp > 0 && ex.regra !== 'disponibilidade') {
      // fioB = acréscimo efetivo do Fio B sobre o maior valor sem ele (zero quando prevalece a disponibilidade)
      const base = Math.max(custoDisp, energia);
      // tolerância: com o Limite 1 (E.limitarAoMinimo), a compensação para exatamente no custo de disponibilidade
      minimo = custoDisp > energia + fioBCalc - 1e-6;
      fioB = Math.max(custoDisp, energia + fioBCalc) - base;
      energia = base;
      if (minimo) kwh = Math.max(kwh, disp);
    } else if (kwh < disp && t.modalidade !== 'conv' && !(comp > 0)) {
      // tarifa horária sem compensação: o maior valor entre o consumo e o custo de disponibilidade (REN 1.000/2021, art. 290)
      minimo = custoDisp > energia;
      energia = Math.max(energia, custoDisp);
      kwh = disp;
    } else if (kwh < disp) {
      // custo de disponibilidade (art. 291): os kWh que faltam saem da energia compensada e não pagam Fio B
      const falta = disp - kwh;
      energia += falta * tDisp;
      fioB = fbPosto != null ? (comp > 0 ? fioBCalc * Math.max(0, comp - falta) / comp : 0) : Math.max(0, comp - falta) * tFioB;
      // esses kWh são faturados, não compensados: também não pagam ECR
      compEcr = comp > 0 ? Math.max(0, comp - falta) / comp : 1;
      kwh = disp;
      minimo = true;
    }
    let demanda = 0, ultrap = 0, faturada = null;
    if (t.modalidade === 'verde' && d) {
      const x = custoDemanda(d.contr, d.med, t.dem, prem);
      demanda = x.custo; ultrap = x.ultrapassagem; faturada = { unica: x.faturada };
    } else if (t.modalidade === 'azul' && d) {
      const xp = custoDemanda(d.contrP, d.medP, t.demP, prem);
      const xf = custoDemanda(d.contrFP, d.medFP, t.demFP, prem);
      demanda = xp.custo + xf.custo; ultrap = xp.ultrapassagem + xf.ultrapassagem; faturada = { p: xp.faturada, fp: xf.faturada };
    }
    const cosip = ex.cosip || 0;
    const ecrPosto = porPosto(ex.ecrPostos);
    const ecr = (ecrPosto != null ? ecrPosto : comp * (ex.ecrTarifa || 0)) * compEcr;
    return {
      energia: energia, kwhFaturado: kwh, demanda: demanda, ultrapassagem: ultrap, demandaFaturada: faturada,
      fioB: fioB, fioBCalculado: fioBCalc, energiaNaoCompensada: energiaNaoComp, custoDisponibilidade: custoDisp, minimo: minimo,
      cosip: cosip, ecr: ecr, total: energia + demanda + ultrap + fioB + ecr + cosip
    };
  };

  /**
   * Compensação (REN 1.000/2021, arts. 655-G e 655-I; ANEEL, NT 14/2026 Anexo VI e NT 18/2026): o excedente abate primeiro o consumo do
   * próprio posto; o que sobra vai, nesta ordem, para o fora de ponta, a ponta e o intermediário, convertido pela relação entre a TE Energia
   * do posto de origem e a do posto de destino (1 kWh injetado fora de ponta abate TE Energia fp ÷ TE Energia ponta ≈ 0,58 kWh na ponta);
   * sem a TE Energia, usa a TE do posto e, sem ela, a tarifa. Limite 2 (art. 655-I, § 2º, II): os kWh compensados, contados no posto de
   * origem, não passam do consumo da rede no ciclo — `comp.lim`, fixado na primeira chamada do mês. `cred`: kWh fora de ponta ou {fp, i, p}.
   * Altera `c`, acumula em `comp` os kWh compensados em cada posto (no destino) e, em `comp.orig`, os kWh de crédito gastos para isso
   * (contados na origem: na ponta, 1 kWh abatido gasta 1 ÷ 0,581 kWh de crédito), e devolve os kWh de crédito que sobram.
   */
  function compensar(t, c, cred, comp) {
    comp = comp || { fp: 0, i: 0, p: 0 };
    if (!(comp.lim >= 0)) comp.lim = c.p + c.i + c.fp;
    if (!comp.orig) comp.orig = { fp: 0, i: 0, p: 0 };
    const cr = typeof cred === 'number' ? { fp: cred, i: 0, p: 0 } : { fp: cred.fp || 0, i: cred.i || 0, p: cred.p || 0 };
    if (t.modalidade === 'conv') {
      // um só posto: 1 kWh de crédito abate 1 kWh
      const tot = cr.fp + cr.i + cr.p, x = Math.max(0, Math.min(tot, c.fp, comp.lim));
      c.fp -= x; comp.fp += x; comp.orig.fp += x; comp.lim -= x;
      return tot - x;
    }
    const te = t.teEnergia || t.te;
    const peso = te ? te : { fp: t.fp, i: t.inter, p: t.ponta };
    const ORDEM = ['fp', 'p', 'i'];
    // 1) no próprio posto
    ORDEM.forEach(function (k) {
      const x = Math.max(0, Math.min(cr[k], c[k], comp.lim));
      c[k] -= x; cr[k] -= x; comp[k] += x; comp.orig[k] += x; comp.lim -= x;
    });
    // 2) o excedente: fora de ponta, ponta e intermediário, convertido entre os postos
    ORDEM.forEach(function (d) {
      ORDEM.forEach(function (o) {
        if (o === d || !(cr[o] > 1e-12) || !(c[d] > 1e-12) || !(comp.lim > 1e-12)) return;
        const f = peso[o] / peso[d];
        const x = Math.min(c[d], cr[o] * f, comp.lim * f);
        c[d] -= x; cr[o] -= x / f; comp[d] += x; comp.orig[d] += x / f; comp.lim -= x / f;
      });
    });
    return cr.fp + cr.i + cr.p;
  }

  /**
   * Limite 1 da compensação no grupo B (REN 1.000/2021, art. 655-I, § 2º, I, e art. 310-A, § 3º, da REN 1.176/2026): a energia compensada vai
   * até o ponto em que a energia não compensada + o Fio B alcança o custo de disponibilidade. O que passaria disso não reduz a conta: fica
   * como crédito e não paga Fio B nem ECR. Na convencional: kWh compensados ≤ (consumo da rede − disponibilidade) × tarifa ÷ (tarifa − Fio B).
   * Na tarifa horária, desfaz na ordem inversa da compensação (intermediário, ponta, fora de ponta).
   * ap: resultado de E.aplicar (altera c, compensada, compPostos e creditoSobra); ex: o mesmo de E.conta. Devolve os kWh de crédito guardados;
   * em ap.semLimite fica a energia + Fio B (R$) que haveria sem o limite.
   */
  E.limitarAoMinimo = function (t, ap, ex) {
    const disp = t.grupo === 'B' ? (ex.disp || 0) : 0, cps = ap.compPostos;
    if (!(disp > 0) || !(ap.compensada > 0) || !cps || ex.regra === 'disponibilidade') return 0;
    const conv = t.modalidade === 'conv';
    const tar = conv ? { fp: t.conv } : { fp: t.fp, i: t.inter, p: t.ponta };
    const postos = conv ? ['fp'] : ['i', 'p', 'fp'];
    // sem o Fio B por posto, E.conta cobra a TUSD Fio B sobre os kWh de crédito gastos (origem)
    const fb = {};
    postos.forEach(function (k) { fb[k] = !conv && ex.fioBPostos ? ex.fioBPostos[k] : (ex.fioBTarifa || 0) * (cps[k] > 0 ? cps.orig[k] / cps[k] : 1); });
    let valor = 0;
    postos.forEach(function (k) { valor += ap.c[k] * tar[k] + cps[k] * fb[k]; });
    let falta = disp * (conv || t.conv > 0 ? t.conv : t.fp) - valor, devolvido = 0;
    if (!(falta > 1e-9)) return 0;
    ap.semLimite = valor;
    postos.forEach(function (k) {
      const ganho = tar[k] - fb[k];
      if (!(falta > 1e-9) || !(cps[k] > 0) || !(ganho > 0)) return;
      const x = Math.min(cps[k], falta / ganho), orig = cps.orig[k] * x / cps[k];
      ap.c[k] += x; cps[k] -= x; cps.orig[k] -= orig;
      devolvido += orig; falta -= x * ganho;
    });
    ap.compensada = Math.max(0, ap.compensada - devolvido);
    ap.creditoSobra = (ap.creditoSobra || 0) + devolvido;
    return devolvido;
  };

  /** Conta com a energia compensada de E.aplicar, já com o Limite 1. */
  E.contaCompensada = function (t, ap, ex, prem) {
    E.limitarAoMinimo(t, ap, ex);
    return E.conta(t, ap.c, ap.d, Object.assign({}, ex, { compensada: ap.compensada, compPostos: ap.compPostos }), prem);
  };

  /** Consumo contínuo de 24 h (ex.: consumo próprio do inversor híbrido) rateado pelos postos horários. */
  E.ratear = function (kwh, modalidadeId, prem) {
    if (!(kwh > 0)) return { p: 0, i: 0, fp: 0 };
    if ((modalidadeId || 'conv') === 'conv') return { p: 0, i: 0, fp: kwh };
    const ar = prem.armazenamento;
    const util = ar.diasUteis / 365;
    const p = kwh * ar.duracaoPonta / 24 * util;
    const i = modalidadeId === 'branca' || modalidadeId === 'horacerta' ? kwh * 2 / 24 * util : 0; // intermediário: 1 h antes e 1 h depois da ponta
    return { p: p, i: i, fp: kwh - p - i };
  };

  const DIAS_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  /**
   * Contas do ano 1 mês a mês: geração pelos fatores mensais da localidade, consumo pelo perfil mensal do cliente
   * e créditos transportados entre os meses (a 1ª volta forma o saldo de regime; devolve a 2ª).
   */
  function contasMensais(t, o, cCliente, cExtra, armMes, ger, ex, prem) {
    const f = o.fatores;
    const somaF = f.reduce(function (s, x) { return s + x; }, 0);
    let banco = 0, contas = [];
    for (let volta = 0; volta < 2; volta++) {
      contas = [];
      for (let m = 0; m < 12; m++) {
        const k = o.consumoFatores ? o.consumoFatores[m] : 1;
        const c = { p: cCliente.p * k + cExtra.p, i: cCliente.i * k + cExtra.i, fp: cCliente.fp * k + cExtra.fp };
        const esc = DIAS_MES[m] / (365 / 12);
        const arm = armMes ? Object.assign({}, armMes, {
          descNoite: (armMes.descNoite || 0) * esc, descPonta: (armMes.descPonta || 0) * esc, descForaPonta: (armMes.descForaPonta || 0) * esc
        }) : null;
        const G = ger * f[m] / somaF;
        const ap = E.aplicar(t, c, o.demanda, G > 0 ? { G: G, s: o.s } : null, arm);
        const antes = banco;
        const cps = Object.assign({}, ap.compPostos, { orig: Object.assign({}, ap.compPostos.orig) });
        banco = compensar(t, ap.c, banco, cps);
        const mes = { c: ap.c, d: ap.d, compensada: ap.compensada + antes - banco, compPostos: cps, creditoSobra: ap.creditoSobra };
        contas.push(E.contaCompensada(t, mes, ex, prem).total);
        banco += mes.creditoSobra;
      }
    }
    return contas;
  }

  /**
   * Aplica geração solar e armazenamento sobre o consumo do mês.
   * sol: {G kWh/mês, s simultaneidade}
   * arm: {descPonta, descNoite (kWh entregues/mês), eta, reducao: {unica|p|fp kW}, readequar}
   */
  E.aplicar = function (t, c0, d0, sol, arm) {
    const c = { p: c0.p, i: c0.i, fp: c0.fp };
    const G = sol ? sol.G : 0, s = sol ? sol.s : 0;
    // geração por posto: o sol fica no fora de ponta; `sol.postos` ({p, i}: frações da geração do mês) põe parte na ponta e no intermediário
    const fr = sol && sol.postos && t.modalidade !== 'conv' ? sol.postos : null;
    const Gp = fr ? G * (fr.p || 0) : 0, Gi = fr ? G * (fr.i || 0) : 0, Gf = G - Gp - Gi;
    const scP = Math.min(s * Gp, c.p), scI = Math.min(s * Gi, c.i), scF = Math.min(s * Gf, c.fp);
    c.p -= scP; c.i -= scI; c.fp -= scF;
    const sc = scP + scI + scF;
    const inj = { fp: Gf - scF, i: Gi - scI, p: Gp - scP };
    let descarga = 0, carga = 0, cargaRede = 0;
    if (arm) {
      const dP = Math.min(arm.descPonta || 0, c.p);
      c.p -= dP;
      // tarifa horária: o que sobra do banco depois da ponta cobre o intermediário (mais caro que a noite)
      const dI = Math.min(arm.descInter || 0, c.i);
      c.i -= dI;
      // sem tarifa horária, a descarga noturna só faz sentido com excedente solar armazenado
      const dN = Math.min(arm.descNoite || 0, c.fp, inj.fp * arm.eta);
      c.fp -= dN;
      const dF = Math.min(arm.descForaPonta || 0, c.fp);
      c.fp -= dF;
      descarga = dP + dI + dN + dF;
      carga = descarga / arm.eta;
      const cs = Math.min(carga, inj.fp);
      inj.fp -= cs;
      cargaRede = carga - cs;
      c.fp += cargaRede;
    }
    // Limite 2: o consumo da rede no mês (depois do autoconsumo e da bateria)
    const compPostos = { fp: 0, i: 0, p: 0, lim: c.p + c.i + c.fp, orig: { fp: 0, i: 0, p: 0 } };
    const injTot = inj.fp + inj.i + inj.p;
    const cred = compensar(t, c, inj, compPostos);
    let d = d0 ? Object.assign({}, d0) : null;
    if (d && arm && arm.reducao) {
      const red = arm.reducao;
      if (t.modalidade === 'verde' && red.unica) {
        d.med = Math.max(0, d.med - red.unica);
        if (arm.readequar) d.contr = Math.max(d.med, d.contr - red.unica);
      } else if (t.modalidade === 'azul') {
        if (red.p) { d.medP = Math.max(0, d.medP - red.p); if (arm.readequar) d.contrP = Math.max(d.medP, d.contrP - red.p); }
        if (red.fp) { d.medFP = Math.max(0, d.medFP - red.fp); if (arm.readequar) d.contrFP = Math.max(d.medFP, d.contrFP - red.fp); }
      }
    }
    return { c: c, d: d, injetada: injTot, compensada: injTot - cred, compPostos: compPostos, creditoPostos: compPostos.orig, autoconsumo: sc, descarga: descarga,
      carga: carga, cargaRede: cargaRede, creditoSobra: cred };
  };

  /* ------------------------------------------------------------ indicadores */

  E.indicadores = function (investimento, liqs, i) {
    const descs = liqs.map(function (x, k) { return x / Math.pow(1 + i, k + 1); });
    function payback(fluxos) {
      let acc = 0;
      for (let k = 0; k < fluxos.length; k++) {
        const e = fluxos[k];
        if (e > 0 && acc + e >= investimento) return k + (investimento - acc) / e;
        acc += e;
      }
      return null;
    }
    function npv(r) {
      let s = -investimento;
      for (let k = 0; k < liqs.length; k++) s += liqs[k] / Math.pow(1 + r, k + 1);
      return s;
    }
    let tir = null;
    if (investimento > 0 && npv(10) <= 0 && npv(-0.99) >= 0) {
      let lo = -0.99, hi = 10;
      for (let k = 0; k < 200; k++) {
        const mid = (lo + hi) / 2;
        if (npv(mid) > 0) lo = mid; else hi = mid;
      }
      tir = (lo + hi) / 2;
    }
    return {
      descontados: descs,
      paybackSimples: investimento > 0 ? payback(liqs) : 0,
      paybackDescontado: investimento > 0 ? payback(descs) : 0,
      vpl: -investimento + descs.reduce(function (s, x) { return s + x; }, 0),
      tir: tir,
      tirAcima: investimento > 0 && tir == null && npv(10) > 0
    };
  };

  /* ------------------------------------------------------------ fluxo de caixa */

  /**
   * ECR (Encargo Complementar de Recursos — Lei 15.269/2025, REN ANEEL 1.176/2026), em R$ por kWh compensado no ano.
   * ecr: {fator, inicio, tarifaSCEE (R$/kWh: TUSD + TE sem a parcela de energia), parcelaSCEE (fração da tarifa, quando a tarifa SCEE
   * não é informada)}; tarifaRef: tarifa de referência (R$/kWh); tusd: TUSD Fio B; pct: % do Fio B pago no ano; fT: reajuste acumulado.
   * O benefício do SCEE é a tarifa compensável menos o Fio B que o consumidor já paga; o ECR é o fator × esse benefício.
   */
  E.ecrTarifa = function (ecr, ano, tarifaRef, tusd, pct, fT, fTusd) {
    if (!ecr || !(ecr.fator > 0) || ano < (ecr.inicio || 2027)) return 0;
    const tSCEE = ecr.tarifaSCEE > 0 ? ecr.tarifaSCEE : (ecr.parcelaSCEE || 0) * (tarifaRef || 0);
    // benefício do ano: tarifa SCEE do ano − o Fio B efetivamente pago no ano (o mesmo reajuste do Fio B cobrado na conta)
    const f = fT || 1, fb = fTusd != null ? fTusd : f;
    return ecr.fator * Math.max(0, tSCEE * f - (tusd || 0) * fb * (pct || 0));
  };

  /** ECR (R$/kWh) de um posto da tarifa horária: fator × (tarifa SCEE do posto − Fio B do posto já pago) × reajuste. */
  E.ecrPosto = function (ecr, ano, scee, fioB, pct, fT, fTusd) {
    if (!ecr || !(ecr.fator > 0) || ano < (ecr.inicio || 2027)) return 0;
    const f = fT || 1, fb = fTusd != null ? fTusd : f;
    return ecr.fator * Math.max(0, (scee || 0) * f - (fioB || 0) * fb * (pct || 0));
  };

  /**
   * Fluxo de caixa anual de um cenário.
   * o: {prem, anoBase, investimento, tarifas, consumo {p,i,fp}, demanda, disp, cosip, tusd, s, geracaoAnual1,
   *     estrategia: null|'backup'|'ponta'|'picos', arm: {capUtil, potencia, eta, degradacao, vida, custoTroca,
   *     reducaoKW, duracao, posto, readequar, reserva (kWh úteis guardados para o backup)}, beneficioBackup (R$/ano),
   *     consumoProprio (kWh/mês do inversor híbrido, só na conta com sistema),
   *     fatores (12 fatores mensais de geração) e consumoFatores (consumo do mês ÷ média) para as contas mensais do ano 1,
   *     ecr: null | {modo: 'incluso'|'comparativo', fator, inicio, tarifaSCEE, parcelaSCEE, fonte}}
   * Com o ECR, o fluxo é calculado com e sem o encargo: 'incluso' devolve o fluxo com ECR e 'comparativo' o fluxo sem ECR; os dois
   * resumos ficam em .ecr para a comparação na proposta.
   */
  E.fluxo = function (o) {
    const cfg = o.ecr && (o.ecr.modo === 'incluso' || o.ecr.modo === 'comparativo') && o.ecr.fator > 0 ? o.ecr : null;
    if (!cfg) return fluxoBase(o, null);
    const com = fluxoBase(o, cfg);
    const anosEcr = com.anos.filter(function (a) { return a.ecrMes > 0; });
    if (!anosEcr.length) return com;
    const sem = fluxoBase(o, null);
    const resumo = function (x) {
      return { economiaMes1: x.economiaMes1, economiaAno1: x.economiaAno1, economiaTotal: x.economiaTotal, paybackSimples: x.paybackSimples,
        paybackDescontado: x.paybackDescontado, vpl: x.vpl, tir: x.tir, tirAcima: x.tirAcima, anos: x.anos };
    };
    const principal = cfg.modo === 'comparativo' ? sem : com;
    principal.ecr = {
      modo: cfg.modo, fator: cfg.fator, inicio: cfg.inicio || 2027, fonte: cfg.fonte || '', tarifaSCEE: cfg.tarifaSCEE || 0, parcelaSCEE: cfg.parcelaSCEE || 0,
      primeiro: anosEcr[0], total: com.anos.reduce(function (s0, a) { return s0 + a.ecr; }, 0), com: resumo(com), sem: resumo(sem)
    };
    return principal;
  };

  function fluxoBase(o, ecrCfg) {
    const prem = o.prem;
    const ar = prem.armazenamento;
    const H = Math.max(1, parseInt(prem.horizonte, 10) || 25);
    const t0 = o.tarifas;
    const anos = [];
    let acum = -o.investimento, somaLiq = 0, somaGer = 0, kwhDesloc1 = 0, red1 = 0;
    // com sistema: o consumo próprio do inversor híbrido (24 h) soma-se ao consumo do cliente
    const comExtra = function (c, mod) {
      const x = E.ratear(o.consumoProprio || 0, mod, prem);
      return { x: x, com: { p: c.p + x.p, i: c.i + x.i, fp: c.fp + x.fp } };
    };
    const baseConv = { c0: o.consumo, ex: comExtra(o.consumo, t0.modalidade) };
    // Tarifa Hora Certa a partir do ano o.horaCerta.desde: tarifas, consumo por posto e componentes da compensação próprios
    const hc = o.horaCerta && o.horaCerta.t && o.horaCerta.consumo ? o.horaCerta : null;
    const baseHC = hc ? { c0: hc.consumo, ex: comExtra(hc.consumo, 'horacerta') } : null;
    let idade = 0, contasMes1 = null;
    // tarifa plana temporária (quem entra por etapa): a conta convencional + o acréscimo; a COSIP fica como está
    const pl = hc && hc.plana && hc.plana.fator > 0 ? hc.plana : null;
    const escalar = function (k, f) {
      const x = Object.assign({}, k), m = 1 + f;
      ['energia', 'fioB', 'fioBCalculado', 'energiaNaoCompensada', 'custoDisponibilidade', 'ecr', 'demanda', 'ultrapassagem'].forEach(function (q) { x[q] = (k[q] || 0) * m; });
      x.total = x.energia + x.demanda + x.ultrapassagem + x.fioB + x.ecr + (k.cosip || 0);
      return x;
    };
    for (let n = 1; n <= H; n++) {
      const ano = o.anoBase + n - 1;
      // com o sistema: Hora Certa a partir de hc.desde; sem o sistema: a partir de hc.desdeSem (null: não entra)
      const emHC = !!(hc && hc.desde != null && ano >= hc.desde);
      const semHC = !!(hc && hc.desdeSem != null && ano >= hc.desdeSem);
      const bs = emHC ? baseHC : baseConv;
      let c0 = bs.c0, cExtra = bs.ex.x;
      const cCom = bs.ex.com;
      const fT = Math.pow(1 + prem.inflacaoTarifa, n - 1);
      let t = E.reajustar(emHC ? hc.t : t0, fT);
      const tConvAno = emHC || semHC ? E.reajustar(t0, fT) : t;
      const tSem = semHC === emHC ? t : (semHC ? E.reajustar(hc.t, fT) : tConvAno);
      const cSem = semHC === emHC ? c0 : (semHC ? baseHC.c0 : baseConv.c0);
      const cosip = o.cosip * Math.pow(1 + prem.reajusteCosip, n - 1);
      const fTusd = prem.reajustarTusd ? fT : 1;
      const tusd = o.tusd * fTusd;
      const ger = o.geracaoAnual1 * Math.pow(1 - prem.degradacao, n - 1);
      const gm = ger / 12;
      const pct = App.Calc.pctFioB(ano, prem);
      let sem = E.conta(tSem, cSem, o.demanda, { cosip: cosip, disp: o.disp }, prem);
      // sem o sistema, nos anos da tarifa plana: a mais barata entre a Hora Certa e a plana
      let planaSem = false;
      if (semHC && pl && pl.ateSem != null && ano <= pl.ateSem) {
        const sp = escalar(E.conta(tConvAno, baseConv.c0, o.demanda, { cosip: cosip, disp: o.disp }, prem), pl.fator);
        if (sp.total < sem.total - 1e-9) { sem = sp; planaSem = true; }
      }

      // armazenamento: capacidade com degradação e substituição ao fim da vida útil
      let extra = 0, capCiclo = 0;
      if (o.estrategia && o.arm && o.arm.capUtil > 0) {
        if (idade >= o.arm.vida) { idade = 0; extra = o.arm.custoTroca; }
        const cap = o.arm.capUtil * Math.pow(1 - (o.arm.degradacao || 0), idade);
        idade += 1;
        // a reserva para as cargas críticas (SOC de backup) fica fora da ciclagem e do corte de picos
        capCiclo = Math.max(0, cap - (o.arm.reserva || 0));
      }
      // conta com o sistema nas tarifas tt (Hora Certa ou convencional), com a estratégia do banco que elas pedem
      const contaComSistema = function (tt, cc) {
        let armMes = null, reducaoKW = 0;
        if (o.estrategia && o.arm && o.arm.capUtil > 0) {
          const eta = o.arm.eta;
          const diasUteis = ar.diasUteis;
          if (o.estrategia === 'ponta') {
            if (tt.modalidade === 'conv') {
              armMes = { eta: eta, descNoite: capCiclo * eta * 365 / 12 };
            } else {
              // por dia útil: a ponta primeiro; o que sobra do banco vai para o intermediário (1 h antes e 1 h depois da ponta)
              const dia = capCiclo * eta, pDia = Math.min(dia, o.arm.potencia * ar.duracaoPonta);
              const iDia = Math.min(Math.max(0, dia - pDia), o.arm.potencia * 2);
              const lim = pDia * diasUteis / 12;
              armMes = { eta: eta, descPonta: lim, descInter: iDia * diasUteis / 12 };
              // Hora Certa com geração solar: o que ainda sobra no banco abastece a noite (fora de ponta), inclusive nos fins de semana
              if (tt.modalidade === 'horacerta' && gm > 0) armMes.descNoite = Math.max(0, dia * 365 / 12 - lim - armMes.descInter);
            }
          } else if (o.estrategia === 'picos' && tt.grupo === 'A') {
            const dur = o.arm.duracao || ar.duracaoPonta;
            reducaoKW = Math.max(0, Math.min(o.arm.reducaoKW || 0, o.arm.potencia, (capCiclo * eta) / dur));
            const energia = reducaoKW * dur * diasUteis / 12;
            const posto = tt.modalidade === 'verde' ? (o.arm.posto || 'foraPonta') : (o.arm.posto || 'ponta');
            armMes = { eta: eta, readequar: o.arm.readequar !== false };
            if (tt.modalidade === 'verde') armMes.reducao = { unica: reducaoKW };
            else armMes.reducao = posto === 'ponta' ? { p: reducaoKW } : { fp: reducaoKW };
            if (posto === 'ponta') armMes.descPonta = energia; else armMes.descForaPonta = energia;
          }
        }
        const ap = E.aplicar(tt, cc, o.demanda, gm > 0 ? { G: gm, s: o.s } : null, armMes);
        const ecrTarifa = E.ecrTarifa(ecrCfg, ano, t0.referencia || t0.fp, o.tusd, pct, fT, fTusd);
        const exCom = { cosip: cosip, disp: o.disp, fioBTarifa: tusd * pct, regra: prem.regraDisponibilidade, ecrTarifa: ecrTarifa };
        // tarifa horária com componentes por posto (Hora Certa): Fio B e ECR de cada posto sobre a energia compensada nele
        if (tt.fioBPostos) {
          const fb = tt.fioBPostos;
          exCom.fioBPostos = { fp: fb.fp * fTusd * pct, i: fb.i * fTusd * pct, p: fb.p * fTusd * pct };
          if (ecrCfg && tt.sceePostos) {
            const sc = tt.sceePostos;
            exCom.ecrPostos = { fp: E.ecrPosto(ecrCfg, ano, sc.fp, fb.fp, pct, fT, fTusd), i: E.ecrPosto(ecrCfg, ano, sc.i, fb.i, pct, fT, fTusd), p: E.ecrPosto(ecrCfg, ano, sc.p, fb.p, pct, fT, fTusd) };
            exCom.ecrTarifa = exCom.ecrPostos.fp;
          }
        }
        const com = E.contaCompensada(tt, ap, exCom, prem);
        return { ap: ap, com: com, exCom: exCom, armMes: armMes, reducaoKW: reducaoKW, ecrTarifa: ecrTarifa };
      };
      let R = contaComSistema(t, cCom);
      // com o sistema, nos anos da tarifa plana (só quem entrou por etapa): a mais barata entre a Hora Certa e a plana
      let plana = false;
      if (emHC && pl && pl.ate != null && ano <= pl.ate) {
        const Rc = contaComSistema(tConvAno, baseConv.ex.com);
        const cp = escalar(Rc.com, pl.fator);
        if (cp.total < R.com.total - 1e-9) { R = Object.assign({}, Rc, { com: cp }); plana = true; t = tConvAno; c0 = baseConv.c0; cExtra = baseConv.ex.x; }
      }
      const ap = R.ap, com = R.com, exCom = R.exCom, armMes = R.armMes, reducaoKW = R.reducaoKW;
      let ecrTarifa = R.ecrTarifa;
      if (n === 1 && Array.isArray(o.fatores) && o.fatores.length === 12) contasMes1 = contasMensais(t, o, c0, cExtra, armMes, ger, exCom, prem);
      const fioBMes = com.fioB, ecrMes = com.ecr;
      // Hora Certa: o ECR varia por posto; o R$/kWh exibido é a média efetiva sobre a energia compensada
      if (exCom.ecrPostos) ecrTarifa = ap.compensada > 0 ? ecrMes / ap.compensada : exCom.ecrPostos.fp;
      const economiaMes = sem.total - com.total;
      const backup = o.estrategia === 'backup' ? (o.beneficioBackup || 0) : 0;
      // créditos que sobram no mês: acumulam na própria unidade (validade de 60 meses) ou abatem outra unidade do mesmo titular (REN 1.000/2021,
      // art. 655-G, § 3º) — a conta dela com e sem os créditos, pelo mesmo motor: na convencional, 1 kWh de crédito abate 1 kWh (§ 7º); na Hora Certa
      // (beneficiária de geração nova ou pela etapa do consumo dela), por posto, com a conversão da ponta; sempre com o mínimo, o Fio B e o ECR
      const dc = o.destinoCreditos;
      let creditoOutraMes = 0, economiaOutraMes = 0, outraHC = false;
      if (dc && ap.creditoSobra > 1e-9 && dc.consumo > 0) {
        outraHC = !!(dc.horaCerta && ano >= dc.horaCerta.desde);
        const tO = outraHC ? E.reajustar(dc.horaCerta.t, fT) : { grupo: 'B', modalidade: 'conv', conv: (dc.tarifa || 0) * fT, referencia: (dc.tarifa || 0) * fT };
        if (outraHC && !(tO.conv > 0)) tO.conv = (dc.tarifa || 0) * fT;
        const cO = outraHC ? { p: dc.horaCerta.consumo.p, i: dc.horaCerta.consumo.i, fp: dc.horaCerta.consumo.fp } : { p: 0, i: 0, fp: dc.consumo };
        const exO = { cosip: 0, disp: dc.disp || 0, regra: prem.regraDisponibilidade };
        const semO = E.conta(tO, cO, null, exO, prem);
        const apO = E.aplicar(tO, cO, null, { G: ap.creditoSobra, s: 0 }, null);
        const exOc = Object.assign({ fioBTarifa: tusd * pct,
          ecrTarifa: E.ecrTarifa(ecrCfg, ano, dc.tarifa || 0, o.tusd, pct, fT, fTusd) }, exO);
        if (outraHC && tO.fioBPostos) {
          const fb = tO.fioBPostos, sc = tO.sceePostos;
          exOc.fioBPostos = { fp: fb.fp * fTusd * pct, i: fb.i * fTusd * pct, p: fb.p * fTusd * pct };
          if (ecrCfg && sc) exOc.ecrPostos = { fp: E.ecrPosto(ecrCfg, ano, sc.fp, fb.fp, pct, fT, fTusd), i: E.ecrPosto(ecrCfg, ano, sc.i, fb.i, pct, fT, fTusd), p: E.ecrPosto(ecrCfg, ano, sc.p, fb.p, pct, fT, fTusd) };
        }
        const comO = E.contaCompensada(tO, apO, exOc, prem);
        creditoOutraMes = apO.compensada;
        economiaOutraMes = Math.max(0, semO.total - comO.total);
      }
      const bruta = (sem.total - (com.total - fioBMes - ecrMes)) * 12 + backup + economiaOutraMes * 12;
      const liq = bruta - fioBMes * 12 - ecrMes * 12 - extra;
      if (n === 1) { kwhDesloc1 = ap.descarga * 12; red1 = reducaoKW; }
      acum += liq; somaLiq += liq; somaGer += ger;
      anos.push({
        n: n, ano: ano, geracao: ger, tarifa: t.referencia, cosip: cosip, pctFioB: pct, injetada: ap.injetada * 12, compensada: ap.compensada * 12,
        fioB: fioBMes * 12, fioBMes: fioBMes, fioBCalcMes: com.fioBCalculado, faturada: com.kwhFaturado,
        ecr: ecrMes * 12, ecrMes: ecrMes, ecrTarifa: ecrTarifa, compensadaMes: ap.compensada, compPostos: ap.compPostos,
        injetadaMes: ap.injetada, creditoPostos: ap.creditoPostos, creditoSobraMes: ap.creditoSobra, creditoOutraMes: creditoOutraMes, economiaOutraMes: economiaOutraMes, outraHC: outraHC,
        horaCerta: emHC, horaCertaSem: semHC, plana: plana, planaSem: planaSem, tarifaPonta: t.ponta, tarifaInter: t.inter, tarifaFP: t.fp, consumoPostos: c0,
        custoDisp: com.custoDisponibilidade, energiaGD: ap.semLimite != null ? ap.semLimite * (plana ? 1 + pl.fator : 1) : com.energiaNaoCompensada + com.fioBCalculado, minimo: com.minimo,
        contaSem: sem.total, contaMin: com.energia, demandaCom: com.demanda + com.ultrapassagem, demandaSem: sem.demanda + sem.ultrapassagem,
        contaCom: com.total, economiaMes: economiaMes, beneficioBackup: backup, descarga: ap.descarga * 12, reducaoKW: reducaoKW,
        bruta: bruta, extra: extra, liq: liq, acumulado: acum
      });
    }
    const ind = E.indicadores(o.investimento, anos.map(function (a) { return a.liq; }), prem.tma);
    anos.forEach(function (a, k) { a.descontado = ind.descontados[k]; });
    return {
      anos: anos,
      horizonte: H,
      economiaMes1: anos[0].economiaMes,
      economiaAno1: anos[0].economiaMes * 12, // só a conta de energia (sem o benefício de backup)
      beneficioAno1: anos[0].liq + anos[0].extra,
      paybackSimples: ind.paybackSimples,
      paybackDescontado: ind.paybackDescontado,
      vpl: ind.vpl,
      tir: ind.tir,
      tirAcima: ind.tirAcima,
      co2t: (somaGer / H) * prem.fatorCO2 * H / 1000,
      economiaTotal: somaLiq,
      kwhDeslocadosAno1: kwhDesloc1,
      reducaoKW1: red1,
      contasMes1: contasMes1,
      projecao: anos.filter(function (a) { return a.n <= 6 || a.n % 5 === 0; })
    };
  }

  /* ------------------------------------------------------------ recomendação */

  /**
   * Escolhe o cenário que faz mais sentido para o cliente, conforme o objetivo informado.
   * objetivo: 'economia' | 'backup' | 'demanda'
   */
  E.recomendar = function (cenarios, objetivo, ctxTexto) {
    const validos = cenarios.filter(function (c) { return c.aplicavel && c.investimento > 0; });
    if (!validos.length) return null;
    const porVpl = validos.slice().sort(function (a, b) { return (b.fin.vpl - a.fin.vpl) || (a.investimento - b.investimento); });
    let escolhido = porVpl[0];
    let motivoObjetivo = null;
    const achar = function (id) { return validos.find(function (c) { return c.id === id; }); };
    if (objetivo === 'backup') {
      const b = achar('backup') || validos.filter(function (c) { return c.n > 0; }).sort(function (a, b2) { return b2.fin.vpl - a.fin.vpl; })[0];
      if (b) { escolhido = b; motivoObjetivo = 'Atende ao objetivo principal do cliente: manter as cargas críticas funcionando durante falta de energia.'; }
    } else if (objetivo === 'demanda') {
      const pk = achar('picos');
      if (pk && pk.fin.reducaoKW1 > 0) { escolhido = pk; motivoObjetivo = 'Atende ao objetivo principal do cliente: reduzir a demanda faturada e as multas de ultrapassagem.'; }
    }
    const motivos = [];
    if (motivoObjetivo) motivos.push(motivoObjetivo);
    if (escolhido === porVpl[0]) {
      motivos.push('Maior VPL entre as alternativas avaliadas (' + U.brl(escolhido.fin.vpl) + ' em ' + escolhido.fin.horizonte + ' anos).');
    } else {
      motivos.push('VPL de ' + U.brl(escolhido.fin.vpl) + ' — o cenário "' + porVpl[0].nome + '" tem VPL maior (' + U.brl(porVpl[0].fin.vpl) +
        '), mas não atende ao objetivo principal com a mesma eficácia.');
    }
    motivos.push('Investimento de ' + U.brl(escolhido.investimento) + ', payback simples de ' + U.anosMeses(escolhido.fin.paybackSimples) +
      (escolhido.fin.tir != null ? ' e TIR de ' + U.fmt(escolhido.fin.tir * 100, 1) + '% a.a.' : '.'));
    const tx = ctxTexto || {};
    if (escolhido.id === 'solar') {
      motivos.push('Menor investimento e retorno mais rápido; não fornece energia durante quedas da rede.');
    } else if (escolhido.id === 'ponta') {
      if (tx.modalidade && tx.modalidade !== 'conv') {
        motivos.push('Desloca ' + U.fmt(escolhido.fin.kwhDeslocadosAno1, 0) + ' kWh/ano para o horário de ponta, onde a energia custa ' +
          U.brl(tx.ponta) + '/kWh contra ' + U.brl(tx.fp) + '/kWh fora de ponta.');
      } else {
        motivos.push('Armazena o excedente solar para uso noturno, reduzindo a energia injetada e o custo do Fio B.');
      }
    } else if (escolhido.id === 'picos') {
      motivos.push('Reduz ' + U.fmtSmart(escolhido.fin.reducaoKW1, 1) + ' kW de demanda, com economia direta na parcela de demanda da fatura.');
    } else if (escolhido.id === 'backup') {
      if (escolhido.metricas && escolhido.metricas.autonomiaH) motivos.push('Mantém as cargas críticas por cerca de ' + U.fmtSmart(escolhido.metricas.autonomiaH, 1) + ' h em falta de energia.');
    }
    const segundo = porVpl.find(function (c) { return c !== escolhido; });
    if (segundo && escolhido.fin.vpl >= segundo.fin.vpl + 1) {
      motivos.push('Supera a segunda melhor alternativa ("' + segundo.nome + '") em ' + U.brl(escolhido.fin.vpl - segundo.fin.vpl) + ' de VPL.');
    }
    return { id: escolhido.id, nome: escolhido.nome, motivos: motivos };
  };

  App.Energia = E;
})(window.App);
