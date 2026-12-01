/*
 * Comandos elétricos (força e comando) aplicados a motores, refrigeração e instalações prediais: modelos paramétricos no estilo
 * dos diagramas do QElectroTech e do CADe SIMU — símbolos IEC 60617, letras de identificação IEC 81346-2 (Q, K, F, S, B, H, M, E,
 * Y, U, A, X) e numeração de bornes IEC 60947 (A1-A2; auxiliares 13-14, 21-22…; relé térmico 95-96 / 97-98; temporizado 15-16 /
 * 15-18). Cada modelo monta a folha A3 (coordenadas em mm, y para baixo) com os elementos ligados por redes; o mesmo modelo é
 * desenhado (App.ComandoDesenho) e simulado aqui: potenciais pelos contatos fechados, bobinas uma a uma até estabilizar,
 * temporizadores, curto-circuito (dispara a proteção) e a física de cada aplicação (câmara fria, pressões, níveis, rampa…).
 * Dimensionamento: corrente do motor (placa ou P / (√3 V η cos φ)), contator pela corrente de emprego AC-3, faixa do relé térmico e
 * do disjuntor-motor, fusíveis gL/gG, cabo do motor (Iz ≥ 1,25 In, NBR 5410 6.5.1.2) e comando. Sem DOM.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  /* ------------------------------------------------------------------ tabelas */
  const CV = [0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 7.5, 10, 12.5, 15, 20, 25, 30, 40, 50, 60, 75, 100];
  // motor de indução 4 polos (valores típicos IE2): [kW, rendimento, fator de potência] — com a corrente de placa, ela prevalece
  const MOTOR = [[0.37, 0.70, 0.72], [0.55, 0.73, 0.75], [0.75, 0.77, 0.76], [1.1, 0.79, 0.78], [1.5, 0.81, 0.79], [2.2, 0.83, 0.81], [3, 0.85, 0.82],
    [3.7, 0.855, 0.82], [4.5, 0.865, 0.83], [5.5, 0.87, 0.83], [7.5, 0.88, 0.84], [9.2, 0.89, 0.85], [11, 0.895, 0.85], [15, 0.905, 0.86], [18.5, 0.91, 0.86],
    [22, 0.915, 0.86], [30, 0.92, 0.86], [37, 0.925, 0.87], [45, 0.93, 0.87], [55, 0.935, 0.87], [75, 0.94, 0.87]];
  const AC3 = [9, 12, 18, 25, 32, 40, 50, 65, 80, 95, 115, 150, 185, 225, 265, 330, 400];
  // faixas de ajuste (A) típicas de mercado — conferir no catálogo do fabricante escolhido
  const RT = [[0.1, 0.16], [0.16, 0.25], [0.25, 0.4], [0.4, 0.63], [0.63, 1], [1, 1.6], [1.6, 2.5], [2.5, 4], [4, 6], [5.5, 8], [7, 10], [9, 13], [12, 18],
    [16, 24], [23, 32], [30, 40], [37, 50], [48, 65], [55, 70], [63, 80], [80, 104], [95, 120], [110, 140], [130, 175], [150, 200]];
  const DM = [[0.1, 0.16], [0.16, 0.25], [0.25, 0.4], [0.4, 0.63], [0.63, 1], [1, 1.6], [1.6, 2.5], [2.5, 4], [4, 6.3], [6.3, 10], [9, 14], [13, 18], [17, 23],
    [20, 25], [23, 28], [27, 32], [30, 40], [37, 50], [45, 63], [57, 75], [70, 90], [80, 100]];
  const FUS = [2, 4, 6, 10, 16, 20, 25, 35, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400];
  const DISJ = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125];
  // capacidade de condução (A), cobre PVC 70 °C, método B1, 3 condutores carregados (NBR 5410, tab. 36)
  const IC_B1 = { 1.5: 15.5, 2.5: 21, 4: 28, 6: 36, 10: 50, 16: 68, 25: 89, 35: 110, 50: 134, 70: 171, 95: 207, 120: 239, 150: 275, 185: 314, 240: 370 };
  const SECOES = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240];
  const TENSOES = { '220': { ff: 220, fn: 127 }, '380': { ff: 380, fn: 220 }, '440': { ff: 440, fn: 254 } };
  const PROTECOES = [
    { id: 'dm+rt', t: 'Disjuntor-motor (curto-circuito) + relé térmico (sobrecarga)' },
    { id: 'dm', t: 'Disjuntor-motor (térmico e magnético), sem relé térmico' },
    { id: 'fus+rt', t: 'Fusíveis gL/gG + relé térmico' },
    { id: 'aR', t: 'Disjuntor-motor + fusíveis ultrarrápidos aR (coordenação tipo 2)', eqp: true }
  ];

  const MODELOS = [
    { id: 'direta', grupo: 'Motores', nome: 'Partida direta', motor: true },
    { id: 'reversao', grupo: 'Motores', nome: 'Partida direta com reversão', motor: true },
    { id: 'estrela', grupo: 'Motores', nome: 'Partida estrela-triângulo', motor: true },
    { id: 'soft', grupo: 'Motores', nome: 'Partida com soft-starter', motor: true },
    { id: 'inversor', grupo: 'Motores', nome: 'Inversor de frequência', motor: true },
    { id: 'camara', grupo: 'Refrigeração', nome: 'Câmara fria: controlador, degelo e ventilação', motor: true },
    { id: 'pumpdown', grupo: 'Refrigeração', nome: 'Câmara com recolhimento de gás (pump-down)', motor: true },
    { id: 'condensadora', grupo: 'Refrigeração', nome: 'Condensadora / ar-condicionado com retardo', motor: true },
    { id: 'bomba', grupo: 'Prediais', nome: 'Bomba d\'água por chave-boia (M-0-A)', motor: true },
    { id: 'iluminacao', grupo: 'Prediais', nome: 'Iluminação por fotocélula e programador horário', motor: false }
  ];

  function num(v, def) {
    if (v === '' || v == null) return def;
    const n = Number(String(v).replace(',', '.'));
    return isFinite(n) ? n : def;
  }
  function fmt(v, nd) { return (Math.round(v * Math.pow(10, nd || 0)) / Math.pow(10, nd || 0)).toString().replace('.', ','); }
  function modelo(id) { return MODELOS.find(function (m) { return m.id === id; }) || MODELOS[0]; }

  /** Corrente nominal do motor trifásico: a de placa, se informada; senão P / (√3 V η cos φ) com os valores típicos da potência. */
  function correnteMotor(kW, V, inPlaca) {
    const ip = num(inPlaca, 0);
    if (ip > 0) return ip;
    const t = MOTOR.find(function (m) { return m[0] >= kW - 1e-9; }) || MOTOR[MOTOR.length - 1];
    return kW * 1000 / (Math.sqrt(3) * V * t[1] * t[2]);
  }
  /** Correntes nominais da SSW900 (A, regime AC-53b 3-30:330, ligação padrão com três cabos — manual do usuário, tabela 7.2). */
  const SSW900 = [10, 17, 24, 30, 45, 61, 85, 105, 130, 171, 200, 255, 312, 365, 412];
  /**
   * Carga acionada pela soft-starter: tipo de controle (C1.1), fator de multiplicação da corrente (Fm, "Dica técnica WEG — Soft-starters:
   * como escolher o modelo": I soft ≥ In × FS × Fm), classe térmica sugerida (C5.9.6), tempo de aceleração de referência a 300 % In
   * (só para a simulação) e os valores sugeridos dos campos quando a carga é escolhida.
   */
  const CARGAS_SOFT = [
    { id: 'geral', t: 'Uso geral · rampa de tensão + limite de corrente', c11: 1, ctrl: 'V + lim. I', fm: function () { return 1; }, classe: 5,
      sug: { rampa: 10, tensaoIni: 30, limCorrente: 300, paradaSoft: 0, kickStart: false } },
    { id: 'bomba', t: 'Bomba centrífuga · controle de bombas (golpe de aríete)', c11: 4, ctrl: 'Bombas', fm: function () { return 1; }, classe: 1,
      sug: { rampa: 10, tensaoIni: 35, limCorrente: 300, paradaSoft: 15, kickStart: false } },
    { id: 'ventilador', t: 'Ventilador de alta inércia · limite de corrente', c11: 2, ctrl: 'Lim. I', fm: function (cv) { return cv > 25 ? 1.5 : 1.2; }, classe: 3, tb: 14,
      sug: { rampa: 30, tensaoIni: 30, limCorrente: 350, paradaSoft: 0, kickStart: false } },
    { id: 'pesada', t: 'Exaustor, moinho, britador ou transportador · limite de corrente + pulso', c11: 2, ctrl: 'Lim. I', fm: function () { return 1.8; }, classe: 5, tb: 10,
      sug: { rampa: 30, tensaoIni: 30, limCorrente: 350, paradaSoft: 0, kickStart: true } },
    { id: 'centrifuga', t: 'Centrífuga ou prensa com volante · inércia muito alta', c11: 2, ctrl: 'Lim. I', fm: function () { return 2; }, classe: 5, tb: 45,
      sug: { rampa: 60, tensaoIni: 30, limCorrente: 350, paradaSoft: 0, kickStart: false } }
  ];
  const CLASSES = { 1: 'Classe 10', 3: 'Classe 20', 5: 'Classe 30' };
  function cargaSoft(p) {
    const c = CARGAS_SOFT.find(function (x) { return x.id === (p && p.cargaSoft); }) || CARGAS_SOFT[0];
    return Object.assign({}, c, { fm: c.fm(num(p && p.cv, 5)) });
  }
  /** Curva V/f do CFW500 (P0202 = 0): pontos P0 a P3 (manual de programação, 9.1); a quadrática é a aproximação da nota do manual. */
  const CURVAS_VF = {
    linear: { t: 'Linear · torque constante (esteiras, misturadores, compressores)', P0136: null, P0144: 33.3, P0143: 66.7 },
    quadratica: { t: 'Quadrática · bombas centrífugas e ventiladores (economia de energia)', P0136: 0, P0144: 11.1, P0143: 44.4 }
  };
  function curvaVf(p) { return CURVAS_VF[p && p.curvaVf] || CURVAS_VF.linear; }
  /** Tensão de saída (% da nominal) da curva V/f na frequência f (Hz), com a curva em 60 Hz (P0145 = 60, P0146 = 40, P0147 = 20). */
  function tensaoVf(p, f) {
    const c = curvaVf(p), boost = c.P0136 == null ? 2 : c.P0136;
    const pts = [[0, boost], [20, c.P0144], [40, c.P0143], [60, 100]];
    if (f >= 60) return 100;
    for (let i = 1; i < pts.length; i++) if (f <= pts[i][0]) { const a = pts[i - 1], b = pts[i]; return a[1] + (b[1] - a[1]) * (f - a[0]) / (b[0] - a[0]); }
    return 100;
  }
  /* --- dados dos fabricantes (proteção de curto e fusíveis ultrarrápidos aR) --- */
  /** CFW500 (guia de instalação 10007168908, tabelas 5 e 6): [corrente nominal A, modelo, fusível aR WEG, I²t do retificador A²s, disjuntor-motor WEG]. */
  const CFW500_T4 = [
    [1.0, 'CFW500A01P0T4', 'FNH00-20K-A', 450, 'MPW18-3-D016'], [1.6, 'CFW500A01P6T4', 'FNH00-20K-A', 450, 'MPW18-3-D025'], [2.6, 'CFW500A02P6T4', 'FNH00-20K-A', 450, 'MPW18-3-U004'],
    [4.3, 'CFW500A04P3T4', 'FNH00-20K-A', 450, 'MPW18-3-D063'], [6.1, 'CFW500A06P1T4', 'FNH00-20K-A', 450, 'MPW18-3-U010'], [10, 'CFW500B10P0T4', 'FNH00-25K-A', 1000, 'MPW18-3-U016'],
    [14, 'CFW500C14P0T4', 'FNH00-35K-A', 1000, 'MPW40-3-U020'], [16, 'CFW500C16P0T4', 'FNH00-35K-A', 1000, 'MPW40-3-U025'], [24, 'CFW500D24P0T4', 'FNH00-63K-A', 1800, 'MPW65-3-U040'],
    [31, 'CFW500D31P0T4', 'FNH00-63K-A', 1800, 'MPW65-3-U050'], [39, 'CFW500E39P0T4', 'FNH00-80K-A', 2100, 'MPW65-3-U050'], [49, 'CFW500E49P0T4', 'FNH00-100K-A', 13000, 'MPW65-3-U065'],
    [61, 'CFW500F77P0T4', 'FNH00-100K-A', 3050, 'MDW-C80-3'], [73, 'CFW500F88P0T4', 'FNH00-125K-A', 3050, 'MDW-C100-3'], [88, 'CFW500F0105T4', 'FNH1-125K-A', 5200, 'ACW160H-U125-3']
  ];
  const CFW500_T2 = [
    [1.6, 'CFW500A01P6B2', 'FNH00-20K-A', 680, 'MPW18-3-D025'], [2.6, 'CFW500A02P6B2', 'FNH00-20K-A', 680, 'MPW18-3-U004'], [4.3, 'CFW500A04P3B2', 'FNH00-20K-A', 680, 'MPW18-3-D063'],
    [7.0, 'CFW500A07P0T2', 'FNH00-20K-A', 680, 'MPW18-3-U010'], [9.6, 'CFW500A09P6T2', 'FNH00-25K-A', 1250, 'MPW18-3-U016'], [16, 'CFW500B16P0T2', 'FNH00-40K-A', 1000, 'MPW40-3-U025'],
    [24, 'CFW500C24P0T2', 'FNH00-63K-A', 1000, 'MPW40-3-U040'], [28, 'CFW500D28P0T2', 'FNH00-63K-A', 2750, 'MPW40-3-U040'], [33, 'CFW500D33P0T2', 'FNH00-80K-A', 2750, 'MPW65-3-U050'],
    [47, 'CFW500D47P0T2', 'FNH00-100K-A', 2750, 'MPW65-3-U065'], [56, 'CFW500E56P0T2', 'FNH00-125K-A', 6600, 'MPW80-3-U080']
  ];
  /** SSW900 (manual do usuário, tabela 3.9 — ligação padrão): fusível aR WEG (NH00 a NH3) e I²t do SCR (A²s). */
  const SSW900_AR = { 10: ['FNH00-40K-A', 720], 17: ['FNH00-40K-A', 720], 24: ['FNH00-80K-A', 4000], 30: ['FNH00-100K-A', 4000], 45: ['FNH00-125K-A', 8000], 61: ['FNH00-160K-A', 10500],
    85: ['FNH00-250K-A', 51200], 105: ['FNH1-315K-A', 125000], 130: ['FNH1-400K-A', 97000], 171: ['FNH2-500K-A', 168000], 200: ['FNH2-630K-A', 245000], 255: ['FNH3-500K-A', 90000],
    312: ['FNH3-800K-A', 238000], 365: ['FNH3-800K-A', 238000], 412: ['FNH3-900K-A', 320000] };
  /** Altivar Machine ATV320 (anexo SCCR NVE21777, trifásico): [kW do motor, código, disjuntor-motor GV, fusível classe J (A)]. */
  const ATV320_N4 = [[0.37, 'ATV320U04N4', 'GV2P07', 6], [0.55, 'ATV320U06N4', 'GV2P07', 6], [0.75, 'ATV320U07N4', 'GV2P08', 6], [1.1, 'ATV320U11N4', 'GV2P08', 12], [1.5, 'ATV320U15N4', 'GV2P10', 12],
    [2.2, 'ATV320U22N4', 'GV2P14', 15], [3, 'ATV320U30N4', 'GV2P14', 17.5], [4, 'ATV320U40N4', 'GV3P13', 25], [5.5, 'ATV320U55N4', 'GV3P18', 40], [7.5, 'ATV320U75N4', 'GV3P25', 40],
    [11, 'ATV320D11N4', 'GV3P32', 60], [15, 'ATV320D15N4', 'GV3P40', 60]];
  const ATV320_M3 = [[0.18, 'ATV320U02M3C', 'GV2P08', 5], [0.37, 'ATV320U04M3C', 'GV2P08', 7], [0.55, 'ATV320U06M3C', 'GV2P10', 15], [0.75, 'ATV320U07M3C', 'GV2P10', 15], [1.1, 'ATV320U11M3C', 'GV2P14', 25],
    [1.5, 'ATV320U15M3C', 'GV2P14', 25], [2.2, 'ATV320U22M3C', 'GV2P16', 25], [3, 'ATV320U30M3C', 'GV2P20', 45], [4, 'ATV320U40M3C', 'GV2P21', 45], [5.5, 'ATV320U55M3C', 'GV3P40', 60],
    [7.5, 'ATV320U75M3C', 'GV3P50', 70], [11, 'ATV320D11M3C', 'GV3P65', 100], [15, 'ATV320D15M3C', 'GV4PB80S', 100]];
  /** Inversor escolhido: WEG CFW500 pela corrente do motor; Schneider ATV320 pela potência do motor (seleção do catálogo). */
  function inversorSel(p, V, In, kW) {
    if (p.marcaInv === 'schneider') {
      const L = V <= 240 ? ATV320_M3 : ATV320_N4, r = L.find(function (x) { return x[0] >= kW * 0.99; }), x = r || L[L.length - 1];   // 7,5 cv = 5,5 kW
      return { marca: 'schneider', familia: 'ATV320', modelo: x[1] + (V <= 240 ? '' : 'B'), kW: x[0], dj: x[2], classeJ: x[3], fora: !r, rot: x[1] + ' (' + fmt(x[0], 2) + ' kW)' };
    }
    const L = V <= 240 ? CFW500_T2 : CFW500_T4, r = L.find(function (x) { return x[0] >= In - 1e-6; }), x = r || L[L.length - 1];
    return { marca: 'weg', familia: 'CFW500', modelo: x[1], In: x[0], fusAR: x[2], i2t: x[3], dj: x[4], fora: !r, rot: x[1] + ' (' + fmt(x[0], 1) + ' A)' };
  }
  /** Aplicação do inversor com PID: processo, unidade, fundo de escala do transmissor (4–20 mA), setpoint e ação. */
  const PROCESSOS_PID = {
    pressao: { t: 'Pressão constante · bomba booster (pressurização de rede)', tag: 'PT', var: 'Pressão', u: 'bar', fe: 10, sp: 4, nd: 2, reversa: false, carga: 'Consumo de água (vazão)', trans: 'Transmissor de pressão 0–10 bar' },
    nivel: { t: 'Nível · bomba de enchimento de reservatório', tag: 'LT', var: 'Nível', u: 'm', fe: 5, sp: 3, nd: 2, reversa: false, carga: 'Consumo (saída do reservatório)', trans: 'Transmissor de nível 0–5 m (hidrostático)' },
    temperatura: { t: 'Temperatura · ventilador de resfriamento (ação reversa)', tag: 'TT', var: 'Temperatura', u: '°C', fe: 100, sp: 35, nd: 1, reversa: true, carga: 'Carga térmica do processo', trans: 'Transmissor de temperatura 0–100 °C (PT100)' }
  };
  function processoPid(p) { return PROCESSOS_PID[p && p.pidProc] || PROCESSOS_PID.pressao; }
  const acima = function (lista, v) { return lista.find(function (x) { return x >= v - 1e-9; }) || lista[lista.length - 1]; };
  /** Faixa que contém a corrente de ajuste (a primeira, com o ajuste mais perto do fim da faixa). */
  function faixa(lista, i) {
    const ok = lista.filter(function (f) { return i >= f[0] - 1e-9 && i <= f[1] + 1e-9; });
    return ok.length ? ok[0] : lista[lista.length - 1];
  }
  function ic(s) {
    if (App.QuadroCalc && App.QuadroCalc.ic) return App.QuadroCalc.ic(s, 3, 'PVC', 'B1');
    return IC_B1[s] || 0;
  }
  /** Cabo do circuito do motor: Iz ≥ 1,25 × a corrente (NBR 5410, 6.5.1.2), mínimo 2,5 mm² (força). */
  function caboMotor(i) { return SECOES.find(function (s) { return s >= 2.5 && ic(s) >= 1.25 * i; }) || SECOES[SECOES.length - 1]; }
  const fmtFaixa = function (f) { return fmt(f[0], 2) + '–' + fmt(f[1], 2) + ' A'; };

  /** Dimensionamento a partir dos parâmetros do projeto. */
  function dimensionar(p) {
    const T = TENSOES[p.tensao] || TENSOES['380'];
    const cv = num(p.cv, 5), kW = cv * 0.7355;
    const In = correnteMotor(kW, T.ff, p.inPlaca);
    const mod = p.modelo;
    const fase = mod === 'estrela' ? In / Math.sqrt(3) : In;   // corrente no enrolamento / relé térmico da estrela-triângulo
    const d = {
      V: T.ff, Vfn: T.fn, Vc: p.comando === 'FF' ? T.ff : T.fn, cv: cv, kW: kW, In: In, ip: In * (mod === 'estrela' ? 1 : 1),
      Ia: In * 7.5,
      kLinha: acima(AC3, mod === 'estrela' ? 0.58 * In : In),
      kTri: acima(AC3, 0.58 * In), kEst: acima(AC3, 0.34 * In),
      rt: faixa(RT, fase), rtAjuste: fase,
      dm: faixa(DM, In),
      fus: acima(FUS, (mod === 'estrela' || mod === 'soft' || mod === 'inversor' ? 1.6 : 2) * In),
      cabo: caboMotor(mod === 'estrela' ? fase : In), caboLinha: caboMotor(In),
      cmd: { fus: 2, cabo: 1 },
      soft: acima(SSW900, In * cargaSoft(p).fm), fmSoft: cargaSoft(p).fm,
      invSel: inversorSel(p, T.ff, In, kW)
    };
    d.inv = d.invSel.In || d.invSel.kW;
    d.softAR = SSW900_AR[d.soft];
    // câmara: resistências de degelo (3 ramos em estrela)
    d.potDegelo = num(p.potDegelo, 3);
    d.iDegelo = d.potDegelo * 1000 / (Math.sqrt(3) * T.ff);
    d.kDegelo = acima(AC3, d.iDegelo);
    d.qDegelo = acima(DISJ, 1.25 * d.iDegelo);
    // iluminação
    d.potLuz = num(p.potLuz, 1.2);
    d.iLuz = d.potLuz * 1000 / T.fn;
    d.kLuz = acima(AC3, d.iLuz * 1.1);
    d.qLuz = acima(DISJ, 1.25 * d.iLuz);
    return d;
  }

  /* ------------------------------------------------------------------ montagem da folha (mm, y para baixo) */
  const ALT = { contato: 20, fusivel: 16, disj1: 20, bobina: 18, lampada: 16, motor1: 20, alim: 18, entrada: 18, valvula: 18, luminaria: 16, transmissor: 20 };
  const ALT3 = { dm3: 30, disj3: 22, fus3: 18, contator3: 22, termico3: 18, soft3: 26, inv3: 30, resist3: 24 };
  const G = 5;

  function Folha(o) {
    Object.assign(this, o);
    this.els = []; this.fios = []; this.pontos = []; this.textos = []; this.caixas = []; this.n = 0; this.seq = {};
  }
  Folha.prototype.rede = function () { this.n += 1; return '_' + this.n; };
  Folha.prototype.fio = function (rede, pts) { this.fios.push({ rede: rede, pts: pts }); };
  Folha.prototype.ponto = function (rede, x, y) { this.pontos.push({ rede: rede, x: x, y: y }); };
  Folha.prototype.texto = function (x, y, s, cls, anc) { this.textos.push({ x: x, y: y, s: s, cls: cls || '', anc: anc || 'start' }); };
  /** Numeração dos bornes dos contatos (IEC 60947): dígito de sequência + função (1-2 NF, 3-4 NA; temporizado 5-6 / 5-8). */
  Folha.prototype.numerar = function (e) {
    if (e.bornes) return e.bornes;
    const op = e.op || '';
    if (op === 'termico' || op === 'disparo') return e.k === 'NF' ? ['95', '96'] : ['97', '98'];
    if (/^(press|boia|termostato)$/.test(op)) return e.k === 'NF' ? ['1', '2'] : ['1', '4'];
    if (op === 'tempo') return e.k === 'NF' ? ['15', '16'] : ['15', '18'];   // contato reversor temporizado
    if (/^(botao|emerg|seletor|chave)$/.test(op)) {   // blocos de contato de botoeira / seletor: 11-12 / 13-14, depois 21-22 / 23-24
      const sb = this.seq['b:' + e.dev] = (this.seq['b:' + e.dev] || 0) + 1;
      return e.k === 'NF' ? [sb + '1', sb + '2'] : [sb + '3', sb + '4'];
    }
    // auxiliares de contator: NA nas posições ímpares (13-14, 33-34, 53-54), NF nas pares (21-22, 41-42) — como os 1NA+1NF de linha
    const q = this.seq[e.dev] || (this.seq[e.dev] = { na: -1, nf: 0 });
    if (e.k === 'NF') { q.nf += 2; return [q.nf + '1', q.nf + '2']; }
    q.na += 2; return [q.na + '3', q.na + '4'];
  };
  Folha.prototype.el = function (o) {
    if (o.t === 'contato') o.bornes = this.numerar(o);
    this.els.push(o); return o;
  };
  Folha.prototype.coluna = function (x) {
    const cw = (this.x1 - this.x0) / this.cols;
    return Math.max(1, Math.min(this.cols, Math.floor((x - this.x0) / cw) + 1));
  };
  function altura(it) {
    if (it.par) return Math.max.apply(null, it.par.map(function (r) { return r.reduce(function (a, b) { return a + ALT[b.t]; }, 0) + G * (r.length - 1); })) + 8;
    return ALT[it.t];
  }
  /** Caminho de corrente vertical entre dois trilhos: itens de cima para baixo; os de "fundo" (cargas) ficam junto do trilho de baixo. */
  Folha.prototype.serie = function (x, y0, y1, itens, rTop, rBot) {
    itens = itens.filter(Boolean);
    const topo = itens.filter(function (it) { return !it.fundo; }), fundo = itens.filter(function (it) { return it.fundo; });
    const pos = [];
    let y = y0 + G;
    topo.forEach(function (it) { pos.push([it, y]); y += altura(it) + G; });
    let yb = y1 - G;
    const pf = [];
    for (let i = fundo.length - 1; i >= 0; i--) { yb -= altura(fundo[i]); pf.unshift([fundo[i], yb]); yb -= G; }
    const todos = pos.concat(pf);
    let rede = rTop, yAnt = y0;
    const self = this;
    todos.forEach(function (par, k) {
      const it = par[0], yi = par[1];
      const rOut = k === todos.length - 1 ? rBot : self.rede();
      self.fio(rede, [[x, yAnt], [x, yi]]);
      if (it.par) self.paralelo(it, x, yi, rede, rOut);
      else self.el(Object.assign({}, it, { x: x, y: yi, h: ALT[it.t], a: rede, b: rOut }));
      rede = rOut; yAnt = yi + altura(it);
    });
    this.fio(rede, [[x, yAnt], [x, y1]]);
    return todos.length ? todos[todos.length - 1][1] + altura(todos[todos.length - 1][0]) : y0;
  };
  Folha.prototype.paralelo = function (it, x, y, rA, rB) {
    const h = altura(it), dx = it.dx || 22, xf = x + dx * (it.par.length - 1);
    this.fio(rA, [[x, y], [xf, y]]); this.ponto(rA, x, y);
    this.fio(rB, [[x, y + h], [xf, y + h]]); this.ponto(rB, x, y + h);
    const self = this;
    it.par.forEach(function (ramo, k) {
      const xr = x + dx * k;
      let yy = y + 4, rede = rA, yAnt = y;
      ramo.forEach(function (el, j) {
        const rOut = j === ramo.length - 1 ? rB : self.rede();
        self.fio(rede, [[xr, yAnt], [xr, yy]]);
        self.el(Object.assign({}, el, { x: xr, y: yy, h: ALT[el.t], a: rede, b: rOut }));
        rede = rOut; yAnt = yy + ALT[el.t]; yy = yAnt + G;
      });
      self.fio(rede, [[xr, yAnt], [xr, y + h]]);
    });
  };
  /** Trilho horizontal com os pontos de derivação. */
  Folha.prototype.trilho = function (rede, y, x0, x1, derivas) {
    this.fio(rede, [[x0, y], [x1, y]]);
    const self = this;
    (derivas || []).forEach(function (x) { if (x > x0 + 0.1 && x < x1 - 0.1) self.ponto(rede, x, y); });
  };
  /** Força: elementos tripolares empilhados nas três fases (xs); devolve as redes de saída e o y final. */
  Folha.prototype.forca = function (xs, y, itens, rIn) {
    let r = rIn, yy = y;
    const self = this;
    itens.filter(Boolean).forEach(function (it) {
      const h = ALT3[it.t];
      const rOut = it.saida || xs.map(function () { return self.rede(); });
      self.el(Object.assign({}, it, { xs: xs, y: yy, h: h, a: r, b: rOut }));
      yy += h;
      xs.forEach(function (x, i) { self.fio(rOut[i], [[x, yy], [x, yy + 8]]); });
      yy += 8; r = rOut;
    });
    return { redes: r, y: yy };
  };
  /** Fases de alimentação no alto da força. */
  Folha.prototype.fases = function (xs, y1) {
    const self = this;
    ['L1', 'L2', 'L3'].forEach(function (l, i) { self.texto(xs[i], 15.5, l, 'rot', 'middle'); self.fio(l, [[xs[i], 17.5], [xs[i], y1]]); });
  };
  /**
   * Régua de bornes de controle de um equipamento (o conector do inversor / soft-starter): bornes numerados como no manual.
   * tipo 'di' = entrada digital (o optoacoplador interno é uma carga entre o borne e a fonte interna `int`); 'do' = saída a
   * transistor (chave interna entre o borne e `int`, fechada com S.saida[id]); os demais só ligam fios.
   */
  Folha.prototype.conector = function (o) { return this.el(Object.assign({ t: 'conector' }, o)); };
  /** Bornes X1 do motor e o motor trifásico. */
  Folha.prototype.motor = function (xs, y, redes, o) {
    const self = this;
    const nomes = ['U1', 'V1', 'W1'];
    xs.forEach(function (x, i) { self.el({ t: 'borne', x: x, y: y + 2, rede: redes[i], regua: 'X1', borne: nomes[i] }); self.fio(redes[i], [[x, y], [x, y + 8]]); });
    return this.el(Object.assign({ t: 'motor3', id: 'M1', xs: xs, y: y + 8, cx: xs[1], cy: y + 8 + 22, r: 12, a: redes }, o || {}));
  };

  const NA = function (dev, extra) { return Object.assign({ t: 'contato', k: 'NA', dev: dev }, extra || {}); };
  const NF = function (dev, extra) { return Object.assign({ t: 'contato', k: 'NF', dev: dev }, extra || {}); };
  const BOB = function (dev, extra) { return Object.assign({ t: 'bobina', dev: dev, fundo: true }, extra || {}); };
  const LAMP = function (id, cor, fun) { return { t: 'lampada', id: id, cor: cor, fun: fun, fundo: true }; };

  /** Cores dos sinaleiros: IEC 60204-1 (verde = normal/em operação, branco = informação, amarelo = anormal) ou a prática antiga. */
  function cores(p) {
    return p.sinalizacao === 'br' ? { liga: 'vermelha', desliga: 'verde', falha: 'amarela', info: 'branca' } : { liga: 'verde', desliga: 'branca', falha: 'amarela', info: 'branca' };
  }

  /** Folha A3 vazia com as fontes (força L1-L2-L3 e N; comando CL/CN), a alimentação do comando e os trilhos. */
  function novaFolha(p, d, o) {
    const ff = p.comando === 'FF';
    const f = new Folha(Object.assign({
      w: 420, h: 297, x0: 25, x1: 413, y0: 7, y1: 290, cols: 10, yN: 230,
      fontes: [{ rede: 'L1', fase: 0 }, { rede: 'L2', fase: 1 }, { rede: 'L3', fase: 2 }, { rede: 'N', n: true }, { rede: 'CL', fase: 0 }, ff ? { rede: 'CN', fase: 1 } : { rede: 'CN', n: true }],
      protecoes: [], ops: [], estado: [], medidas: null, dims: d, p: p
    }, o || {}));
    f.ff = ff;
    return f;
  }
  /** Alimentação do comando: rótulo, fusível F21 (e o botão de emergência), trilho de cima em yTop e o de baixo (N ou L2) em yN. */
  function comandoBase(f, xa, xb, derivas, y0, rotulo) {
    const p = f.p, d = f.dims;
    y0 = y0 || 18;
    f.texto(xa + 3, y0 - 1.5, (f.ff ? 'L1 / L2 · ' : 'L1 · N · ') + d.Vc + ' V~' + (rotulo || ''), 'fun', 'start');
    f.fio('CL', [[xa, y0 - 2.5], [xa, y0]]);
    f.el({ t: 'fusivel', id: 'F21', x: xa, y: y0, h: 16, a: 'CL', b: 'c0', bornes: ['1', '2'], fun: d.cmd.fus + ' A gL' });
    let top = 'c0', y = y0 + 16;
    if (p.emergencia) {
      f.fio('c0', [[xa, y], [xa, y + 3]]);
      f.el(NF('SE1', { x: xa, y: y + 3, h: 20, a: 'c0', b: 'c1', op: 'emerg', fun: 'Emergência', bornes: ['11', '12'] }));
      top = 'c1'; y += 23;
    } else f.rede0 = 'c0';
    const yTop = y + 4;
    f.fio(top, [[xa, y], [xa, yTop]]);
    f.trilho(top, yTop, xa, xb, derivas);
    f.trilho('CN', f.yN, xa + 8, xb, derivas);
    f.texto(xa + 6, f.yN + 1, f.ff ? 'L2' : 'N', 'rot', 'end');
    f.protecoes.push('F21');
    return { rede: top, y: yTop };
  }

  /* ------------------------------------------------------------------ modelos */
  const C = {};

  function protecaoForca(p, d, comRT) {
    const itens = [];
    const eqp = p.modelo === 'soft' || p.modelo === 'inversor';
    if (p.protecao === 'fus+rt') itens.push({ t: 'fus3', id: 'F1', fun: 'Fusíveis ' + d.fus + ' A gL/gG' });
    else if (p.protecao === 'aR' && eqp) {
      // coordenação tipo 2 (IEC 60947-4-2 / manuais WEG): disjuntor de curto e seccionamento + fusíveis ultrarrápidos aR dos semicondutores
      const ar = p.modelo === 'soft' ? (d.softAR || [''])[0] : d.invSel.fusAR;
      itens.push({ t: 'dm3', id: 'Q1', soMag: true, fun: 'Curto-circuito' }, { t: 'fus3', id: 'F1', fun: 'aR ' + (ar || 'ultrarrápido'), ar: true });
    } else itens.push({ t: 'dm3', id: 'Q1', soMag: p.protecao === 'dm+rt' });
    return itens;
  }
  /** Contato de proteção do motor no comando: 95-96 do relé térmico ou o auxiliar 13-14 do disjuntor-motor. */
  function contatoProtecao(p, extra) {
    return p.protecao === 'dm' ? NA('Q1', Object.assign({ op: 'auxq', bornes: ['13', '14'] }, extra || {})) : NF('F7', Object.assign({ op: 'termico' }, extra || {}));
  }
  function contatoFalha(p) { return p.protecao === 'dm' ? NA('Q1', { op: 'disparo', bornes: ['97', '98'] }) : NA('F7', { op: 'termico' }); }
  function opsMotor(p, extra) {
    const ops = [];
    if (p.emergencia) ops.push({ tipo: 'trava', dev: 'SE1', rot: 'SE1 · Emergência', sub: 'cogumelo com trava (clique de novo para destravar)' });
    ops.push.apply(ops, extra || []);
    if (p.protecao !== 'fus+rt') ops.push({ tipo: 'chave', dev: 'Q1', rot: 'Q1 · Disjuntor-motor', sub: 'liga / desliga a força' });
    ops.push(p.protecao === 'dm' ? { tipo: 'falha', dev: 'Q1', rot: 'Sobrecarga em M1', sub: 'dispara o disjuntor-motor Q1' } : { tipo: 'falha', dev: 'F7', rot: 'Sobrecarga em M1', sub: 'dispara o relé térmico F7' });
    return ops;
  }

  C.direta = function (p, d) {
    const f = novaFolha(p, d, { titulo: 'Partida direta', sub: 'Motor ' + fmt(d.cv, 2) + ' cv · ' + d.V + ' V 3~ 60 Hz · In ' + fmt(d.In, 1) + ' A · comando ' + d.Vc + ' V~' });
    const xs = [52, 64, 76], cr = cores(p);
    f.fases(xs, 24);
    const comRT = p.protecao !== 'dm';
    let r = f.forca(xs, 24, protecaoForca(p, d).concat([{ t: 'contator3', dev: 'K1', fun: 'Contator' }, comRT ? { t: 'termico3', id: 'F7' } : null]), ['L1', 'L2', 'L3']);
    f.motor(xs, r.y, r.redes, { fun: 'Motor ' + fmt(d.cv, 2) + ' cv' });
    const xa = 162, cols = [184, 226, 252, 278];
    const b = comandoBase(f, xa, cols[3], cols);
    f.serie(cols[0], b.y, f.yN, [
      contatoProtecao(p),
      NF('S0', { op: 'botao', fun: 'Desliga' }),
      { par: [[NA('S1', { op: 'botao', fun: 'Liga' })], [NA('K1')]], dx: 24 },
      BOB('K1')
    ], b.rede, 'CN');
    f.serie(cols[1], b.y, f.yN, [NA('K1'), LAMP('H1', cr.liga, 'Ligado')], b.rede, 'CN');
    f.serie(cols[2], b.y, f.yN, [NF('K1'), LAMP('H2', cr.desliga, 'Deslig.')], b.rede, 'CN');
    f.serie(cols[3], b.y, f.yN, [contatoFalha(p), LAMP('H3', cr.falha, 'Falha')], b.rede, 'CN');
    f.protecoes.unshift(p.protecao === 'fus+rt' ? 'F1' : 'Q1');
    f.ops = opsMotor(p, [{ tipo: 'pulso', dev: 'S1', rot: 'S1 · Liga', sub: 'botão NA 13-14 (segure)' }, { tipo: 'pulso', dev: 'S0', rot: 'S0 · Desliga', sub: 'botão NF 11-12' }]);
    f.estado = ['Q1', 'F1', 'K1', 'M1', 'H1', 'H2', 'H3', 'F7', 'SE1'];
    f.explica = 'S1 energiza a bobina de K1 (A1-A2): os contatos principais 1-2, 3-4 e 5-6 ligam o motor e o auxiliar 13-14, em paralelo com S1, faz o selo. S0 (NF 11-12) desliga. ' +
      (p.protecao === 'dm' ? 'O disjuntor-motor Q1 protege contra curto e sobrecarga; o auxiliar 13-14 corta o comando quando ele abre e o 97-98 sinaliza o disparo (H3).'
        : 'Uma sobrecarga faz o relé térmico F7 abrir o 95-96 (desliga K1) e fechar o 97-98 (H3).') + ' H1 indica motor ligado e H2, desligado (NF de K1).';
    return f;
  };

  C.reversao = function (p, d) {
    const f = novaFolha(p, d, { titulo: 'Partida direta com reversão', sub: 'Motor ' + fmt(d.cv, 2) + ' cv · ' + d.V + ' V 3~ · In ' + fmt(d.In, 1) + ' A · intertravamento elétrico' + (p.interBotoes ? ' e por botões' : '') });
    const xs = [44, 56, 68], xs2 = [92, 104, 116], cr = cores(p);
    f.fases(xs, 24);
    let r = f.forca(xs, 24, protecaoForca(p, d), ['L1', 'L2', 'L3']);
    const q = r.redes, y1 = r.y;
    const yk = y1 + 10;
    xs.forEach(function (x, i) { f.fio(q[i], [[x, y1], [x, yk]]); });
    [y1 + 1.5, y1 + 4.5, y1 + 7.5].forEach(function (y, i) { f.fio(q[i], [[xs[i], y], [xs2[i], y], [xs2[i], yk]]); f.ponto(q[i], xs[i], y); });
    f.el({ t: 'contator3', dev: 'K1', xs: xs, y: yk, h: 22, a: q, b: ['a1', 'a2', 'a3'], fun: 'Horário' });
    f.el({ t: 'contator3', dev: 'K2', xs: xs2, y: yk, h: 22, a: q, b: ['a3', 'a2', 'a1'], fun: 'Anti-hor.' });
    const yo = yk + 22;
    const yt = yo + 30;
    xs.forEach(function (x, i) { f.fio('a' + (i + 1), [[x, yo], [x, yt]]); });
    f.fio('a1', [[xs2[2], yo], [xs2[2], yo + 6], [xs[0], yo + 6]]); f.ponto('a1', xs[0], yo + 6);
    f.fio('a2', [[xs2[1], yo], [xs2[1], yo + 10], [xs[1], yo + 10]]); f.ponto('a2', xs[1], yo + 10);
    f.fio('a3', [[xs2[0], yo], [xs2[0], yo + 14], [xs[2], yo + 14]]); f.ponto('a3', xs[2], yo + 14);
    let rr = { redes: ['a1', 'a2', 'a3'], y: yt };
    if (p.protecao !== 'dm') rr = f.forca(xs, yt, [{ t: 'termico3', id: 'F7' }], ['a1', 'a2', 'a3']);
    f.motor(xs, rr.y, rr.redes, { fun: 'Motor ' + fmt(d.cv, 2) + ' cv' });
    const xa = 160, k1 = 192, k2 = 250, h1 = 306, h2 = 330, h3 = 354;
    const b = comandoBase(f, xa, h3, [xa + 14, h1, h2, h3]);
    const yb = f.serie(xa + 14, b.y, b.y + 54, [contatoProtecao(p), NF('S0', { op: 'botao', fun: 'Desliga' })], b.rede, 'c2');
    f.trilho('c2', b.y + 54, xa + 14, k2, [k1, k2]);
    f.serie(k1, b.y + 54, f.yN, [
      { par: [[NA('S1', { op: 'botao', fun: 'Horário' })], [NA('K1')]], dx: 22 },
      p.interBotoes ? NF('S2', { op: 'botao', fun: 'Anti-hor.' }) : null,
      NF('K2', { inter: true }),
      BOB('K1')
    ], 'c2', 'CN');
    f.serie(k2, b.y + 54, f.yN, [
      { par: [[NA('S2', { op: 'botao', fun: 'Anti-hor.' })], [NA('K2')]], dx: 22 },
      p.interBotoes ? NF('S1', { op: 'botao', fun: 'Horário' }) : null,
      NF('K1', { inter: true }),
      BOB('K2')
    ], 'c2', 'CN');
    f.serie(h1, b.y, f.yN, [NA('K1'), LAMP('H1', cr.liga, 'Horário')], b.rede, 'CN');
    f.serie(h2, b.y, f.yN, [NA('K2'), LAMP('H2', cr.liga, 'Anti-h.')], b.rede, 'CN');
    f.serie(h3, b.y, f.yN, [contatoFalha(p), LAMP('H3', cr.falha, 'Falha')], b.rede, 'CN');
    void yb;
    f.protecoes.unshift(p.protecao === 'fus+rt' ? 'F1' : 'Q1');
    f.ops = opsMotor(p, [
      { tipo: 'pulso', dev: 'S1', rot: 'S1 · Horário', sub: 'botão NA 13-14' },
      { tipo: 'pulso', dev: 'S2', rot: 'S2 · Anti-horário', sub: 'botão NA 13-14' },
      { tipo: 'pulso', dev: 'S0', rot: 'S0 · Desliga', sub: 'botão NF 11-12' },
      { tipo: 'inter', dev: 'INTER', rot: 'Intertravamento K1/K2', sub: 'NF de cada contator em série na bobina do outro' }
    ]);
    f.estado = ['Q1', 'F1', 'K1', 'K2', 'M1', 'H1', 'H2', 'H3', 'F7', 'SE1'];
    f.explica = 'K1 liga o motor na sequência L1-L2-L3 (horário) e K2 troca L1 com L3 (anti-horário). Cada bobina tem o seu selo e, em série, o NF do outro contator: o intertravamento elétrico' +
      (p.interBotoes ? ', reforçado pelo NF da botoeira do outro sentido' : '') + '. Retire o intertravamento no painel e ligue os dois sentidos: L1 e L3 entram em curto e a proteção da força desarma.';
    return f;
  };

  C.estrela = function (p, d) {
    const f = novaFolha(p, d, { titulo: 'Partida estrela-triângulo', sub: 'Motor ' + fmt(d.cv, 2) + ' cv · ' + d.V + ' V 3~ (6 terminais) · In ' + fmt(d.In, 1) + ' A · tempo ' + num(p.tempoY, 8) + ' s' });
    const xs = [48, 60, 72], xs2 = [98, 110, 122], cr = cores(p);
    f.fases(xs, 24);
    let r = f.forca(xs, 24, protecaoForca(p, d), ['L1', 'L2', 'L3']);
    const q = r.redes, y1 = r.y, yk = y1 + 10;
    xs.forEach(function (x, i) { f.fio(q[i], [[x, y1], [x, yk]]); });
    [y1 + 1.5, y1 + 4.5, y1 + 7.5].forEach(function (y, i) { f.fio(q[i], [[xs[i], y], [xs2[i], y], [xs2[i], yk]]); f.ponto(q[i], xs[i], y); });
    f.el({ t: 'contator3', dev: 'K1', xs: xs, y: yk, h: 22, a: q, b: ['k1', 'k2', 'k3'], fun: 'Rede' });
    f.el({ t: 'contator3', dev: 'K2', xs: xs2, y: yk, h: 22, a: q, b: ['w2', 'u2', 'v2'], fun: 'Triâng.' });
    xs.forEach(function (x, i) { f.fio('k' + (i + 1), [[x, yk + 22], [x, yk + 30]]); });
    let rr = { redes: ['k1', 'k2', 'k3'], y: yk + 30 };
    if (p.protecao !== 'dm') rr = f.forca(xs, yk + 30, [{ t: 'termico3', id: 'F7' }], ['k1', 'k2', 'k3']);
    const ym = rr.y;
    ['U1', 'V1', 'W1'].forEach(function (n, i) { f.el({ t: 'borne', x: xs[i], y: ym + 2, rede: rr.redes[i], regua: 'X1', borne: n }); f.fio(rr.redes[i], [[xs[i], ym], [xs[i], ym + 8]]); });
    const cy = ym + 28;
    const yb = cy + 20;
    f.el({ t: 'motor6', id: 'M1', xs: xs, y: ym + 8, cx: xs[1], cy: cy, r: 13, a: rr.redes, z: ['u2', 'v2', 'w2'], fun: 'Motor ' + fmt(d.cv, 2) + ' cv' });
    ['u2', 'v2', 'w2'].forEach(function (n, i) { f.el({ t: 'borne', x: xs[i], y: yb + 2, rede: n, regua: 'X1', borne: n.toUpperCase() }); });
    const yK3 = yb + 22;
    xs.forEach(function (x, i) { f.fio(['u2', 'v2', 'w2'][i], [[x, yb - 4], [x, yK3]]); });
    // K2 (triângulo): L1 → W2, L2 → U2, L3 → V2
    f.fio('w2', [[xs2[0], yk + 22], [xs2[0], yb + 6], [xs[2], yb + 6]]); f.ponto('w2', xs[2], yb + 6);
    f.fio('u2', [[xs2[1], yk + 22], [xs2[1], yb + 10], [xs[0], yb + 10]]); f.ponto('u2', xs[0], yb + 10);
    f.fio('v2', [[xs2[2], yk + 22], [xs2[2], yb + 14], [xs[1], yb + 14]]); f.ponto('v2', xs[1], yb + 14);
    f.el({ t: 'contator3', dev: 'K3', xs: xs, y: yK3, h: 22, a: ['u2', 'v2', 'w2'], b: ['Y', 'Y', 'Y'], fun: 'Estrela' });
    f.fio('Y', [[xs[0], yK3 + 22], [xs[0], yK3 + 26], [xs[2], yK3 + 26], [xs[2], yK3 + 22]]); f.fio('Y', [[xs[1], yK3 + 22], [xs[1], yK3 + 26]]); f.ponto('Y', xs[1], yK3 + 26);
    const xa = 160, c0 = 176, kt = 214, k3 = 246, k2 = 282, h1 = 326, h2 = 350, h3 = 374;
    const b = comandoBase(f, xa, h3, [c0, h1, h2, h3]);
    const yb2 = b.y + (p.emergencia ? 92 : 96);
    f.serie(c0, b.y, yb2, [contatoProtecao(p), NF('S0', { op: 'botao', fun: 'Desliga' }), { par: [[NA('S1', { op: 'botao', fun: 'Liga' })], [NA('K1')]], dx: 20 }], b.rede, 'cb');
    f.trilho('cb', yb2, c0, k2, [c0, kt, k3, k2]);
    f.serie(c0, yb2, f.yN, [BOB('K1')], 'cb', 'CN');
    f.serie(kt, yb2, f.yN, [BOB('KT1', { tempo: { tipo: 'on', t: num(p.tempoY, 8) }, fun: 'Temporizador' })], 'cb', 'CN');
    f.serie(k3, yb2, f.yN, [NF('KT1', { op: 'tempo' }), NF('K2'), BOB('K3')], 'cb', 'CN');
    f.serie(k2, yb2, f.yN, [NA('KT1', { op: 'tempo' }), NF('K3'), BOB('K2')], 'cb', 'CN');
    f.serie(h1, b.y, f.yN, [NA('K3'), LAMP('H1', cr.info, 'Estrela')], b.rede, 'CN');
    f.serie(h2, b.y, f.yN, [NA('K2'), LAMP('H2', cr.liga, 'Triâng.')], b.rede, 'CN');
    f.serie(h3, b.y, f.yN, [contatoFalha(p), LAMP('H3', cr.falha, 'Falha')], b.rede, 'CN');
    f.protecoes.unshift(p.protecao === 'fus+rt' ? 'F1' : 'Q1');
    f.ops = opsMotor(p, [{ tipo: 'pulso', dev: 'S1', rot: 'S1 · Liga', sub: 'partida em estrela' }, { tipo: 'pulso', dev: 'S0', rot: 'S0 · Desliga', sub: 'botão NF 11-12' }]);
    f.estado = ['Q1', 'F1', 'K1', 'K3', 'K2', 'KT1', 'M1', 'H1', 'H2', 'H3', 'F7', 'SE1'];
    f.explica = 'S1 energiza K1 (rede) e o temporizador KT1; com o NF temporizado 15-16 fechado, K3 fecha a estrela (U2-V2-W2 em curto) e o motor parte com a tensão de cada enrolamento ÷ √3 (corrente e conjugado ≈ 1/3). ' +
      'Passado o tempo, o 15-16 abre (K3 cai) e o NA 15-18 liga K2, que fecha o triângulo (W2-L1, U2-L2, V2-L3). K2 e K3 são intertravados pelos NF 21-22: os dois juntos dariam curto. ' +
      'Corrente de linha In = ' + fmt(d.In, 1) + ' A; nos contatores K1 e K2 e no relé térmico (no ramo do enrolamento) ' + fmt(0.58 * d.In, 1) + ' A; em K3 ' + fmt(0.34 * d.In, 1) + ' A.';
    return f;
  };

  /* --- equipamentos WEG: régua de controle, 2 / 3 fios e a tabela de parâmetros (manuais de programação do fabricante) --- */
  /** Coluna de comando em 24 Vcc: contato entre o barramento (bus, em yB) e a entrada digital (borne em yT). */
  function colunasDI(f, cols, yB, yT, bus, xFim) {
    f.trilho(bus, yB, cols[0].x, xFim, cols.map(function (c) { return c.x; }));
    cols.forEach(function (c) { f.serie(c.x, yB, yT, [c.it], bus, 'di' + c.di); });
  }
  /** Modo de controle do motor no inversor: V/f linear, V/f quadrático ou vetorial (sensorless). */
  function controleInv(p) { return p && (p.curvaVf === 'quadratica' || p.curvaVf === 'vetorial') ? p.curvaVf : 'linear'; }
  /** Frequência de dormir do PID no CFW500 (P0217): bomba booster logo acima da rotação de vazão zero; demais, pouco acima da mínima. */
  function dormirPid(p) { const fmax = num(p.fmax, 60), fmin = num(p.fmin, 3); return processoPid(p) === PROCESSOS_PID.pressao ? Math.round(fmax * 0.84) : Math.min(fmax, fmin + 5); }
  /** Escala do PID: fundo de escala do transmissor com as casas decimais (P0528 / P0529 no CFW500; PIF2 / PIP2 no ATV320). */
  function escalaPid(pr) { const k = Math.pow(10, pr.nd === 2 ? 2 : 1); return { val: Math.round(pr.fe * k), dec: pr.nd === 2 ? 2 : 1 }; }
  /** Tabela de parâmetros do CFW500 (manual de programação V4.1x, cap. 9, 13 e 16): colunas fábrica / 2 fios / 3 fios. */
  function parametrosCFW500(p, d, tres) {
    const fm = function (v, nd) { return fmt(num(v, 0), nd == null ? 1 : nd); };
    const igual = function (cod, desc, fab, aj) { return [cod, desc, fab, aj, aj]; };
    const In = d.In, ctl = controleInv(p), quad = ctl === 'quadratica', vet = ctl === 'vetorial', pid = p.aplicInv === 'pid', pr = processoPid(p), cv = curvaVf(p), esc = escalaPid(pr);
    const di = pid ? { P0263: ['1 (Gira/Para)', '6 (Liga)'], P0264: ['20 (Reset)', '7 (Desliga)'], P0265: ['0 (livre)', '20 (Reset)'], P0266: ['0 (livre)', '0 (livre)'] }
      : { P0263: ['1 (Gira/Para)', '6 (Liga)'], P0264: ['8 (Sentido)', '7 (Desliga)'], P0265: ['20 (Reset)', '8 (Sentido)'], P0266: ['0 (livre)', '20 (Reset)'] };
    const sel = d.invSel, spPct = pr.sp / pr.fe * 100;
    const L = [
      igual('P0204', 'Carrega padrão de fábrica (1º)', '0', '5 (60 Hz)'),
      igual('P0202', 'Tipo de controle', '0', vet ? '3 (Sensorless)' : '0 (V/f)'),
      igual('P0400', 'Tensão nominal do motor', 'modelo', d.V + ' V'),
      igual('P0401', 'Corrente nominal do motor', '1,0×Inom', fmt(In, 1) + ' A'),
      igual('P0402', 'Rotação nominal do motor', '1710', 'placa'),
      igual('P0403', 'Frequência nominal do motor', '60 Hz', '60 Hz'),
      igual('P0404', 'Potência nominal do motor', 'modelo', fmt(d.cv, 2) + ' cv'),
      igual('P0156', 'Sobrecarga a 100 % da velocidade', '1,1×Inom', fmt(1.1 * In, 1) + ' A')
    ];
    if (vet) L.push(igual('P0408', 'Autoajuste (motor frio)', '0', '1 (sem girar)'), igual('P0409', 'Resistência do estator', 'modelo', 'autoajuste'),
      igual('P0410', 'Corrente de magnetização', '0,0 A', 'autoajuste'), igual('P0161', 'Ganho P do regulador de velocidade', '7,0', '7,0'), igual('P0169', 'Corrente máx. de torque (+)', '125,0 %', '125,0 %'));
    else L.push(igual('P0136', 'Boost de torque manual', 'modelo', quad ? '0,0 %' : 'modelo'), igual('P0138', 'Compensação do escorregamento', '0,0 %', '0,0 %'),
      igual('P0142', 'Tensão de saída máxima (P3)', '100,0 %', '100,0 %'), igual('P0143', 'Tensão intermediária (P2, 40 Hz)', '66,7 %', fmt(cv.P0143, 1) + ' %'),
      igual('P0144', 'Tensão mínima (P1, 20 Hz)', '33,3 %', fmt(cv.P0144, 1) + ' %'), igual('P0145', 'Início do enfraq. de campo (P3)', '60,0 Hz', '60,0 Hz'));
    if (quad) L.push(igual('P0588', 'Economia de energia: torque máx.', '0 %', '60 %'));
    L.push(igual('P0100', 'Tempo de aceleração', '10,0 s', fm(p.rampa) + ' s'), igual('P0101', 'Tempo de desaceleração', '10,0 s', fm(p.desacel) + ' s'),
      igual('P0133', 'Frequência mínima', '3,0 Hz', fm(p.fmin) + ' Hz'), igual('P0134', 'Frequência máxima', '66,0 Hz', fm(p.fmax) + ' Hz'),
      igual('P0220', 'Seleção LOC/REM', '2', '1 (REM)'), igual('P0222', pid ? 'Referência em REM (setpoint)' : 'Referência em REM', '1', pid ? '0 (IHM)' : '1 (AI1)'),
      igual('P0226', 'Sentido de giro em REM', '4', pid ? '0 (horário)' : '4 (DIx)'), igual('P0227', 'Gira/Para em REM', '1', '1 (DIx)'),
      igual('P0231', 'Função da AI1', '0', '0 (veloc.)'), igual('P0233', pid ? 'Sinal da AI1 (DIP S1.1 em ON)' : 'Sinal da AI1 (chave DIP em V)', '0', pid ? '1 (4–20 mA)' : '0 (0–10 V)'),
      igual('P0271', 'Sinal das DIs', '0', '0 (NPN)'));
    ['P0263', 'P0264', 'P0265', 'P0266'].forEach(function (k, i) { L.push([k, 'Função da DI' + (i + 1) + ' (borne ' + (2 * i + 1) + ')', ['1', '8', '20', '10'][i], di[k][0], di[k][1]]); });
    L.push(igual('P0275', 'DO1 relé (11 NA · 13 C · 15 NF)', '13', '11 (Run)'), igual('P0276', 'DO2 transistor NPN (borne 10)', '2', '26 (Falha)'));
    if (pid) L.push(igual('P0203', 'Função especial: PID', '0', '1 (PID via AI1)'), igual('P0525', 'Setpoint pela IHM (% da escala)', '0,0 %', fmt(spPct, 1) + ' %'),
      igual('P0527', 'Ação do PID', '0', pr.reversa ? '1 (reversa)' : '0 (direta)'), igual('P0528', 'Escala da variável de processo', '1000', String(esc.val)),
      igual('P0529', 'Casas decimais da variável', '1', esc.dec + (esc.dec === 2 ? ' (wx.yz)' : ' (wxy.z)')), igual('P0520', 'Ganho proporcional', '1,000', '1,000'),
      igual('P0521', 'Ganho integral', '0,430', '0,430'), igual('P0522', 'Ganho diferencial', '0,000', '0,000'),
      igual('P0217', 'Frequência para dormir', '0,0 Hz', fmt(dormirPid(p), 1) + ' Hz'), igual('P0218', 'Tempo para dormir', '0 s', '10 s'), igual('P0535', 'Banda para acordar (% escala)', '0,0 %', '5,0 %'));
    const notas = [
      'Parametrize em ordem: P0204 = 5 (padrão 60 Hz), dados do motor (P0400 a P0404, pela placa) e depois as entradas e saídas. P0220 = 1 deixa o comando sempre pelos bornes (modo remoto).',
      vet ? 'Vetorial sensorless (P0202 = 3): separa as correntes de fluxo e de torque, dá torque alto em baixa rotação e mantém a rotação com a carga — esteiras com partida carregada, extrusoras, misturadores, transportadores. Faça o autoajuste com o motor frio e os dados de placa (P0408 = 1, sem girar; 2 só com o motor desacoplado). Um motor por inversor, com corrente ≥ 1/3 da do inversor (manual de programação, cap. 13).'
        : quad ? 'Controle escalar V/f (P0202 = 0) com curva quadrática para bomba centrífuga ou ventilador: P0136 = 0, P0144 = 11,1 % e P0143 = 44,4 % aproximam V ∝ f² (nota do manual, 9.1); P0588 = 60 % liga a economia de energia (ajuste P0407 com o FP da placa). Não use em carga de torque constante: falta torque na partida.'
          : 'Controle escalar V/f (P0202 = 0) com curva linear (torque constante, de fábrica): o boost P0136 compensa a queda no estator em baixa rotação — use o menor valor que parte o motor com carga — e P0138 positivo mantém a rotação com a carga. O escalar aceita vários motores no mesmo inversor (cada um com relé térmico).',
      pid ? 'PID (P0203 = 1): o transmissor ' + pr.tag + ' 4–20 mA a 2 fios é alimentado pelo +24 V (borne 9) e entra na AI1 (borne 6), com a chave DIP S1.1 em ON e P0233 = 1; setpoint ' + fmt(pr.sp, pr.nd === 2 ? 1 : 0) + ' ' + pr.u + ' pela IHM (P0525 = ' + fmt(spPct, 1) + ' % de ' + fmt(pr.fe, 0) + ' ' + pr.u + '). Ação ' + (pr.reversa ? 'reversa (P0527 = 1): mais rotação baixa a temperatura' : 'direta (P0527 = 0): mais rotação aumenta a variável') + '. Dormir: abaixo de P0217 por P0218 com o erro dentro de P0535; acorda quando o erro sai da banda (manual, cap. 16).'
        : 'Entradas NPN (P0271 = 0, padrão): o contato fecha a DI com o GND (borne 4). Potenciômetro R1: extremos em +10 V (8) e GND (4), cursor na AI1 (6), chave DIP da AI1 em V; a referência vai de P0133 a P0134.',
      tres ? '3 fios (desenho): S1 (NA) dá o pulso de partida na DI1 e S0 (NF) mantém a DI2 fechada — o selo é interno ao inversor; abrir S0 para pela rampa de desaceleração.'
        : '2 fios (desenho): S1 fechado na DI1 gira; aberto, para pela rampa. Ao voltar a energia com S1 fechado, o motor parte sozinho — para evitar, use 3 fios.',
      'DO2 é transistor NPN (coletor aberto): aciona o relé de interface KA1 de 24 Vcc (borne 9) com diodo de roda livre. DO1 é relé (11 NA, 13 comum, 15 NF), usado em H1.',
      'Proteção (guia de instalação, tabela 5): ' + sel.modelo + ' com fusível ultrarrápido aR ' + sel.fusAR + ' (I²t do retificador ' + fmt(sel.i2t, 0) + ' A²s) ou disjuntor-motor ' + sel.dj + '. A sobrecarga do motor fica no inversor (P0156 a P0158).' + (sel.fora ? ' ATENÇÃO: o motor passa do maior CFW500 desta tensão — use um modelo maior (CFW300/CFW700/CFW11).' : '')
    ];
    return {
      titulo: 'PARAMETRIZAÇÃO · WEG CFW500',
      sub: 'Manual de programação CFW500 V4.1x · ' + (vet ? 'vetorial sensorless' : 'escalar V/f ' + (quad ? 'quadrático' : 'linear')) + (pid ? ' · PID' : '') + ' · plug-in CFW500-IOS',
      cols: ['Parâm.', 'Descrição', 'Fábrica', '2 fios', '3 fios'], ativa: tres ? 4 : 3,
      linhas: L,
      notas: notas
    };
  }
  /** Tabela de parâmetros do Schneider Altivar Machine ATV320 (manual de programação NVE41295): códigos da IHM, fábrica / 2 fios / 3 fios. */
  function parametrosATV320(p, d, tres) {
    const fm = function (v, nd) { return fmt(num(v, 0), nd == null ? 1 : nd); };
    const igual = function (cod, desc, fab, aj) { return [cod, desc, fab, aj, aj]; };
    const ctl = controleInv(p), vet = ctl === 'vetorial', quad = ctl === 'quadratica', pid = p.aplicInv === 'pid', pr = processoPid(p), sel = d.invSel, esc = escalaPid(pr);
    const L = [
      igual('CFG', 'Macroconfiguração', 'STS', pid ? 'PID' : 'STS'),
      igual('BFR', 'Padrão do motor (frequência)', '50 Hz IEC', '60 Hz NEMA'),
      igual('NPR', 'Potência nominal do motor', 'modelo', fmt(d.kW, 2) + ' kW'),
      igual('UNS', 'Tensão nominal do motor', 'modelo', d.V + ' V'),
      igual('NCR', 'Corrente nominal do motor', 'modelo', fmt(d.In, 1) + ' A'),
      igual('FRS', 'Frequência nominal do motor', '50 Hz', '60 Hz'),
      igual('NSP', 'Rotação nominal do motor', 'modelo', 'placa'),
      igual('ITH', 'Corrente térmica do motor', 'modelo', fmt(d.In, 1) + ' A'),
      igual('CTT', 'Tipo de controle do motor', 'STD', vet ? 'VVC (SVC V)' : quad ? 'UFQ (quadr.)' : 'STD (V/f)'),
      igual('TUN', 'Autoajuste (motor frio)', 'NO', 'YES'),
      igual('ACC', 'Aceleração', '3,0 s', fm(p.rampa) + ' s'),
      igual('DEC', 'Desaceleração', '3,0 s', fm(p.desacel) + ' s'),
      igual('LSP', 'Velocidade mínima', '0 Hz', fm(p.fmin) + ' Hz'),
      igual('HSP', 'Velocidade máxima', '50 Hz', fm(p.fmax) + ' Hz'),
      ['TCC', 'Comando a 2 ou 3 fios', '2C', '2C', '3C'],
      ['TCT', 'Tipo do comando a 2 fios', 'TRN', pid ? 'LEL (nível)' : 'TRN (borda)', '—'],
      igual('FR1', pid ? 'Referência 1 (setpoint do PID)' : 'Referência 1 (velocidade)', 'AI1', 'AI1'),
      ['RRS', 'Reverso', 'LI2', pid ? 'NO' : 'LI2', pid ? 'NO' : 'LI3'],
      ['RSF', 'Reset de falha', 'NO', pid ? 'LI2' : 'LI3', pid ? 'LI3' : 'LI4'],
      igual('R1', 'Relé R1 (R1A NA · R1B NF · R1C)', 'FLT', 'FLT (falha)'),
      igual('R2', 'Relé R2 (R2A–R2C): em operação', 'NO', 'RUN')
    ];
    if (pid) L.push(igual('PIF', 'Realimentação do PID', 'NO', 'AI3'), igual('AI3T', 'Tipo da AI3', '0A', '0A (corrente)'), igual('CRL3', 'AI3 mínimo', '0 mA', '4 mA'), igual('CRH3', 'AI3 máximo', '20 mA', '20 mA'),
      igual('PIF1', 'Realimentação mínima', '100', '0'), igual('PIF2', 'Realimentação máxima (escala)', '1000', String(esc.val)), igual('PIP1', 'Processo mínimo', '150', '0'), igual('PIP2', 'Processo máximo', '900', String(esc.val)),
      igual('RPG', 'Ganho proporcional', '1', '1'), igual('RIG', 'Ganho integral', '1', '1'), igual('PIC', 'Correção reversa', 'NO', pr.reversa ? 'YES' : 'NO'),
      igual('TLS', 'Tempo na mínima para dormir', '0 s', '10 s'), igual('RSL', 'Limiar para acordar (erro)', '0', '5'));
    const notas = [
      'Parametrize em ordem: BFR = 60 Hz, dados de placa (NPR, UNS, NCR, FRS, NSP), ITH = In, CTT e o autoajuste TUN = YES com o motor frio; depois as entradas e saídas. Mudar CTT apaga o autoajuste (manual de programação NVE41295).',
      vet ? 'Vetorial sem sensor (CTT = VVC, SVC V): malha interna de velocidade, torque alto na partida e em baixa rotação — esteiras, transportadores, misturadores, máquinas de processo. Exige o autoajuste; um motor por inversor.'
        : quad ? 'CTT = UFQ (torque variável): lei quadrática para bombas e ventiladores, com menos fluxo em baixa rotação. Não use em carga de torque constante.'
          : 'CTT = STD (padrão): lei V/f constante com a compensação do fundo da curva (UFR) — aplicações simples e motores em paralelo (cada um com relé térmico).',
      pid ? 'PID: transmissor ' + pr.tag + ' 4–20 mA a 2 fios alimentado pelo +24 e ligado na AI3 (entrada de corrente 250 Ω, CRL3 = 4 mA); setpoint pelo potenciômetro na AI1 (macro PID). PIC = ' + (pr.reversa ? 'YES (ação reversa: mais rotação baixa a temperatura)' : 'NO (ação direta)') + '. Dormir: após TLS na velocidade mínima LSP; acorda quando o erro passa de RSL. TCT = LEL religa sozinho após falta de energia.'
        : 'Potenciômetro R1: extremos em 10V e COM, cursor na AI1 (referência FR1 = AI1, de LSP a HSP).',
      'Entradas LI em lógica source (chave SW1 em SRC, padrão): o contato liga o +24 à LI. ' + (tres ? '3 fios (TCC = 3C): LI1 é a parada (NF, mantém o comando), LI2 avante e LI3 reverso por pulso.' : '2 fios (TCC = 2C): LI1 avante' + (pid ? '' : ', LI2 reverso') + '; ' + (pid ? 'TCT = LEL.' : 'TCT = TRN (de fábrica) exige nova borda para partir após falta de energia.')),
      'STO (Safe Torque Off) fica ligado ao P24 pelo jumper de fábrica; o +24 alimenta só as entradas. R1 (FLT) fica energizado sem falha: o NF R1B–R1C acende H3 na falha ou com o inversor desligado; R2 = RUN acende H1.',
      'Proteção (anexo SCCR NVE21777): ' + sel.modelo + ' com disjuntor-motor ' + sel.dj + ' ou fusíveis classe J ' + fmt(sel.classeJ, 1) + ' A. Para fusíveis ultrarrápidos aR, escolha pelo I²t com o fabricante do fusível. A sobrecarga do motor fica no inversor (ITH).' + (sel.fora ? ' ATENÇÃO: o motor passa da gama do ATV320 (até 15 kW) — use ATV340/ATV630.' : '')
    ];
    return {
      titulo: 'PARAMETRIZAÇÃO · SCHNEIDER ATV320',
      sub: 'Manual de programação ATV320 (NVE41295) · ' + (vet ? 'vetorial SVC V' : quad ? 'V/f quadrático' : 'V/f padrão') + (pid ? ' · PID' : '') + ' · códigos da IHM',
      cols: ['Parâm.', 'Descrição', 'Fábrica', '2 fios', '3 fios'], ativa: tres ? 4 : 3,
      linhas: L,
      notas: notas
    };
  }
  /**
   * Tabela de parâmetros da SSW900 (manual de programação, cap. 11 e 13): grupos C1 partida e parada, C2 motor, C3 LOC/REM, C4 E/S,
   * C5 proteções e C7 pulso na partida, conforme a carga (uso geral, bomba centrífuga ou alta inércia).
   */
  function parametrosSSW900(p, d, tres) {
    const fm = function (v, nd) { return fmt(num(v, 0), nd == null ? 0 : nd); };
    const igual = function (cod, desc, fab, aj) { return [cod, desc, fab, aj, aj]; };
    const c = cargaSoft(p), parada = num(p.paradaSoft, 0), bomba = c.id === 'bomba', limite = c.c11 === 2, kick = limite && !!p.kickStart;
    const notas = [
      'Eletrônica alimentada pelo conector Control Supply: 1 (fase) e 2 (neutro), 110 a 240 V~ nos modelos de 10 A a 200 A. As DIs usam o +24 V interno (borne 13), com o jumper de fábrica 11-12 (0 V – COM).',
      tres ? '3 fios (desenho): Start (NA) na DI1 e Stop (NF) na DI2; o selo é interno à soft-starter.' + (bomba ? ' Bomba só em manual: para ligar e desligar pelas boias use 2 fios.' : '')
        : bomba ? '2 fios (desenho): na DI1, o seletor S1 em A passa pelas boias (B1 superior NF, B2 inferior NA) e em M liga direto; a SSW parte enquanto a DI1 estiver fechada.'
          : '2 fios (desenho): chave na DI1 (gira fechada / para aberta). Com a chave fechada, ao voltar a energia o motor parte de novo — para evitar, use 3 fios.',
      'RL1 (Funcionamento) comanda o contator de isolação K1, como no manual do usuário (comandos por entradas digitais e contator de isolação). Relés de 1 A / 240 V~.'
    ];
    if (bomba) notas.push('Controle de bombas (C1.1 = 4): algoritmo para bombas centrífugas que reduz o golpe de aríete na partida e na parada. Ajuste C1.2 para a bomba girar logo no acionamento e C1.3 / C1.13 só o necessário, olhando o manômetro: a pressão deve subir e cair sem oscilações. C1.14 só se a pressão não cair no início da parada; aumente C1.15 se o motor parar ainda energizado (manual de programação, 13.6).',
      'Subcorrente (C5.2.1) desliga a bomba girando a seco (falha F065): ajuste o nível abaixo da menor corrente normal de operação (S1.1.5). Sequência de fase (C5.5) impede o giro invertido da bomba (falha F067).');
    else if (limite) notas.push('Limite de corrente (C1.1 = 2): a corrente fica em C1.7 até o fim da aceleração; comece com 3 a 4 × In e só reduza se a rede pedir. C1.3 vira proteção de rotor bloqueado: se o motor não acelerar a tempo, falha F062 (manual de programação, 13.3). Teste a vazio com rampa de tensão; com limite de corrente, parta com carga.',
      'Carga de alta inércia: SSW900 escolhida por In × Fm (' + fmt(c.fm, 1) + ' para esta carga, dica técnica WEG de dimensionamento). Nos modelos de 45 A a 200 A sem kit de ventilação são até 3 partidas por hora; com o kit, 10. A parada fica por inércia (C1.13 = 0): a rampa de parada não encurta a desaceleração.' + (kick ? ' Pulso na partida (C7.2) vence o atrito inicial; aumente C7.2.2 até o motor sair do repouso.' : ''));
    else notas.push('Soft-starter não varia a velocidade: não há potenciômetro de referência. Rampa, tensão inicial e limite de corrente são parâmetros (C1); nas SSW07 esses ajustes ficam nos trimpots frontais.');
    notas.push('Classe térmica (C5.9.6): ' + (c.classe === 5 && c.id === 'geral' ? 'fica a de fábrica (classe 30); ' : 'sugestão pela severidade da partida (10 normal, 20 pesada, 30 muito pesada); ') + 'confirme a mínima pela partida real (D4.1.2 e D4.2.2) e a máxima pelo tempo de rotor bloqueado a quente do motor (manual de programação, 13.9).');
    if (d.Vc > 264) notas.unshift('ATENÇÃO: comando em ' + d.Vc + ' V~ está acima da alimentação da eletrônica e dos relés (até 240 V~): use comando fase-neutro ou transformador de comando.');
    const L = [
      igual('C1.1', 'Tipo de controle da partida', '1', c.c11 + ' (' + c.ctrl + ')'),
      limite ? null : igual('C1.2', 'Tensão inicial da partida', '30 %', fm(p.tensaoIni) + ' %'),
      igual('C1.3', limite ? 'Tempo máximo de partida (F062)' : 'Tempo de partida (rampa)', '20 s', fm(p.rampa) + ' s'),
      c.c11 === 1 ? igual('C1.4', 'Detecção do fim da partida', '1', '1 (auto)') : null,
      bomba ? null : igual('C1.7', 'Limite de corrente na partida', '300 %', fm(p.limCorrente) + ' %'),
      igual('C1.13', 'Tempo de parada (0 = inércia)', '0 s', fm(parada) + ' s'),
      bomba ? igual('C1.14', 'Degrau de tensão na parada', '100 %', '100 %') : null,
      bomba ? igual('C1.15', 'Tensão final da parada', '30 %', '30 %') : null,
      igual('C2.1', 'Tensão nominal do motor', '380 V', d.V + ' V'),
      igual('C2.2', 'Corrente nominal do motor', '10,0 A', fmt(d.In, 1) + ' A'),
      igual('C2.3', 'Rotação nominal do motor', '1780 rpm', 'placa'),
      igual('C2.4', 'Potência nominal do motor', '7,5 kW', fmt(d.kW, 2) + ' kW'),
      igual('C2.5', 'Fator de potência do motor', '0,89', 'placa'),
      igual('C2.6', 'Fator de serviço do motor', '1,00', 'placa'),
      igual('C3.1', 'Modo LOC/REM', '3', '0 (LOC)'),
      igual('C3.2', 'Comando em LOC', '0', '1 (DIx)'),
      ['C4.1.1', 'Função da DI1 (borne 6)', '2', '1 (Gira/Para)', '2 (Start)'],
      ['C4.1.2', 'Função da DI2 (borne 7)', '3', '11 (Reset)', '3 (Stop)'],
      ['C4.1.3', 'Função da DI3 (borne 8)', '0', '0 (livre)', '11 (Reset)'],
      igual('C4.2.1', 'DO1 · RL1 (14-15)', '1', '1 (Funcion.)'),
      igual('C4.2.2', 'DO2 · RL2 (16-17)', '3', '2 (T. plena)'),
      igual('C4.2.3', 'DO3 · RL3 (18 NA · 19 C · 20 NF)', '7', '7 (Falha)'),
      bomba ? igual('C5.2.1.1', 'Subcorrente: modo', '0', '1 (F065)') : null,
      bomba ? igual('C5.2.1.2', 'Subcorrente: % abaixo de In', '20 %', '40 %') : null,
      bomba ? igual('C5.2.1.3', 'Subcorrente: tempo', '1 s', '5 s') : null,
      bomba ? igual('C5.5.1', 'Sequência de fase', '0', '1 (RST)') : null,
      igual('C5.9.6', 'Classe térmica do motor', '5 (Cl. 30)', c.classe + ' (Cl. ' + CLASSES[c.classe].slice(7) + ')'),
      kick ? igual('C7.2.1', 'Pulso na partida (kick start)', '0', '1 (ativo)') : null,
      kick ? igual('C7.2.2', 'Pulso na partida: tempo', '0,1 s', '0,5 s') : null,
      kick ? igual('C7.2.4', 'Pulso na partida: corrente', '500 %', '500 %') : null
    ].filter(Boolean);
    return {
      titulo: 'PARAMETRIZAÇÃO · WEG SSW900',
      sub: 'Manual de programação SSW900 · ' + (bomba ? 'bomba centrífuga (controle de bombas)' : limite ? 'alta inércia (limite de corrente)' : 'uso geral') + ' · grupos C1 a C5' + (kick ? ', C7' : ''),
      cols: ['Parâm.', 'Descrição', 'Fábrica', '2 fios', '3 fios'], ativa: tres ? 4 : 3,
      linhas: L,
      notas: notas
    };
  }

  /** Perfil de partida e parada da soft-starter (gráfico da folha 1): tensão (% Un) ou corrente (% In) no tempo. */
  function curvaSoft(p, d) {
    const c = cargaSoft(p), T = Math.max(1, num(p.rampa, 10)), Tp = Math.max(0, num(p.paradaSoft, 0)), ini = num(p.tensaoIni, 30), lim = num(p.limCorrente, 300);
    if (c.c11 === 2) {
      const ta = tempoAcel(p), ok = ta <= T, tf = ok ? ta : T, reg = Math.max(tf + 4, T * 1.04), kick = !!p.kickStart;
      const corr = [[0, 0]].concat(kick ? [[0, 500], [0.5, 500], [0.5, lim]] : [[0, lim]], [[tf, lim]], ok ? [[tf, 100], [reg, 100]] : [[tf, 0]]);
      const vel = ok ? [[0, 0], [tf, 97], [reg, 97]] : [[0, 0], [T, 70]];
      return { titulo: 'PERFIL DE PARTIDA · limite de corrente (C1.1 = 2)', ex: 't (s)', ey: '% In · % rotação', xmax: reg * 1.08, ymax: Math.max(kick ? 520 : 0, lim * 1.15, 120),
        series: [{ pts: corr, rot: 'corrente (% In)', cor: 'v' }, { pts: vel, rot: 'rotação (% da nominal)', cor: 'c', trac: true }],
        marcas: [{ x: tf, rot: ok ? 'fim da aceleração ≈ ' + fmt(tf, 0) + ' s' : 'F062 em ' + fmt(T, 0) + ' s' }, { x: T, rot: 'C1.3 = ' + fmt(T, 0) + ' s', linha: true }],
        hs: [{ y: lim, rot: 'C1.7 = ' + fmt(lim, 0) + ' %' }].concat(kick ? [{ y: 500, rot: 'C7.2.4 = 500 % por 0,5 s' }] : []),
        nota: 'Tempo de aceleração estimado para a simulação (' + c.t.split(' · ')[0].toLowerCase() + '); o real depende da inércia da carga.' };
    }
    const bomba = c.id === 'bomba', reg = Math.max(4, T * 0.4), t1 = T + reg, Tpp = Tp > 0 ? Tp : 0;
    const pts = [[0, 0], [0, ini]];
    if (bomba) { for (let i = 1; i <= 8; i++) { const u = i / 8; pts.push([T * u, ini + (100 - ini) * (1 - Math.pow(1 - u, 1.6))]); } }
    else pts.push([T, 100]);
    pts.push([t1, 100]);
    if (Tpp) { if (bomba) pts.push([t1, 100], [t1 + Tpp, 30], [t1 + Tpp, 0]); else pts.push([t1 + Tpp, Math.max(30, ini)], [t1 + Tpp, 0]); }
    else pts.push([t1, 0]);
    const tfim = t1 + Tpp + 3;
    return { titulo: bomba ? 'PERFIL · controle de bombas (C1.1 = 4)' : 'PERFIL · rampa de tensão + limite de corrente (C1.1 = 1)', ex: 't (s)', ey: '% Un', xmax: tfim * 1.04, ymax: 115,
      series: [{ pts: pts, rot: 'tensão no motor (% Un)', cor: 'v' }],
      marcas: [{ x: T, rot: 'C1.3 = ' + fmt(T, 0) + ' s', linha: true }].concat(Tpp ? [{ x: t1, rot: 'Stop', linha: true }, { x: t1 + Tpp, rot: 'C1.13 = ' + fmt(Tpp, 0) + ' s', linha: true }] : [{ x: t1, rot: 'Stop: parada por inércia', linha: true }]),
      hs: [{ y: ini, rot: 'C1.2 = ' + fmt(ini, 0) + ' %' }].concat(bomba && Tpp ? [{ y: 30, rot: 'C1.15 = 30 %' }] : []),
      nota: bomba ? 'Partida e parada suaves: a coluna d\'água acelera e desacelera sem picos de pressão (golpe de aríete) nem batida da válvula de retenção.'
        : 'Com C1.4 = 1 a tensão plena entra assim que o motor atinge a rotação, antes do fim de C1.3.' };
  }
  /** Tempo de aceleração estimado (s) com limite de corrente: referência da carga a 300 % In, proporcional a (300 / C1.7)²; abaixo de 200 % não parte. */
  function tempoAcel(p) {
    const c = cargaSoft(p), lim = num(p.limCorrente, 300);
    if (lim < 200) return Infinity;
    return (c.tb || 8) * Math.pow(300 / lim, 2) * (p.kickStart ? 0.9 : 1);
  }

  C.soft = function (p, d) {
    const tres = p.fios === '3', c = cargaSoft(p), bomba = c.id === 'bomba', boias = bomba && !tres;
    const f = novaFolha(p, d, { titulo: 'Partida com soft-starter' + (bomba ? ' · bomba centrífuga' : c.c11 === 2 ? ' · alta inércia' : ''),
      sub: (bomba ? 'Motobomba ' : 'Motor ') + fmt(d.cv, 2) + ' cv · ' + d.V + ' V 3~ · In ' + fmt(d.In, 1) + ' A · WEG SSW900 ' + d.soft + ' A · ' + c.t.split(' · ')[0].toLowerCase() + ' · comando a ' + (tres ? '3' : '2') + ' fios' });
    f.fontes.push({ rede: 'P24', fase: 7 }, { rede: 'M24', n: true });
    f.fixos = { P24: '+24', M24: '0V' };
    const xs = [52, 64, 76], cr = cores(p);
    f.fases(xs, 24);
    const pr = protecaoForca(p, d);
    if (pr[0].t === 'dm3') pr[0].soMag = false;
    let r = f.forca(xs, 24, pr.concat([{ t: 'contator3', dev: 'K1', fun: 'Isolação' }, { t: 'soft3', id: 'U1', fun: 'SSW900' }]), ['L1', 'L2', 'L3']);
    f.motor(xs, r.y, r.redes, { fun: (bomba ? 'Motobomba ' : 'Motor ') + fmt(d.cv, 2) + ' cv', via: 'U1' });
    // entradas digitais no +24 V interno (borne 13); COM ligado ao 0 V pelo jumper de fábrica 11-12
    const xa = 162, yB = 27, yT = 112;
    f.yN = 240;
    const xDI = boias ? [178, 224, 238] : [178, 202, 226];
    const cols = tres
      ? [{ x: xDI[0], di: 1, it: NA('S1', { op: 'botao', fun: 'Start' }) }, { x: xDI[1], di: 2, it: NF('S0', { op: 'botao', fun: 'Stop' }) }, { x: xDI[2], di: 3, it: NA('S3', { op: 'botao', fun: 'Reset' }) }]
      : [{ x: xDI[0], di: 1, it: boias
          ? { par: [[NA('S1', { op: 'seletor', pos: ['A'], fun: 'Auto', bornes: ['13', '14'] }), NF('B1', { op: 'boia', fun: 'Sup.', campo: 'X2' }), NA('B2', { op: 'boia', fun: 'Inf.', campo: 'X2' })],
            [NA('S1', { op: 'seletor', pos: ['M'], fun: 'Manual', bornes: ['23', '24'] })]], dx: 24 }
          : NA('S1', { op: 'chave', fun: 'Gira/Para' }) },
        { x: xDI[1], di: 2, it: NA('S3', { op: 'botao', fun: 'Reset' }) }];
    const x0v = 250, xCom = 262, x24 = 274;
    f.texto(xa + 3, 19.5, 'U1 · SSW900 · entradas digitais no +24 V interno (borne 13)', 'fun');
    colunasDI(f, cols, yB, yT, 'P24', x24);
    f.fio('P24', [[x24, yB], [x24, yT]]);
    f.fio('M24', [[x0v, yT], [x0v, yT - 7], [xCom, yT - 7], [xCom, yT]]);
    f.texto((x0v + xCom) / 2, yT - 8.6, 'jumper de fábrica', 'borne', 'middle');
    const di = function (n, x) { return { x: x, n: String(5 + n), s: 'DI' + n, rede: 'di' + n, tipo: 'di', int: 'M24', id: 'U1.DI' + n }; };
    f.conector({ id: 'U1', rot: 'U1', fun: 'SSW900', x0: 168, x1: 282, y: yT,
      bornes: [di(1, xDI[0]), di(2, xDI[1]), di(3, xDI[2]), { x: x0v, n: '11', s: '0 V', rede: 'M24' }, { x: xCom, n: '12', s: 'COM', rede: 'M24' }, { x: x24, n: '13', s: '+24 V', rede: 'P24' }],
      nota: 'Relés: RL1 14-15 · RL2 16-17 · RL3 18 NA / 19 C / 20 NF (abaixo) · Control Supply 1-2' });
    // 220 V: eletrônica, contator de isolação pelo RL1 e sinalização pelos relés
    const c1 = 186, c2 = 214, c3 = 244, c4 = 272, c5 = 300;
    const b = comandoBase(f, xa, c5, [c1, c2, c3, c4, c5], 138);
    f.serie(c1, b.y, f.yN, [{ t: 'alim', id: 'U1', fun: 'Eletrônica', fundo: true }], b.rede, 'CN');
    f.serie(c2, b.y, f.yN, [NA('U1.RUN', { op: 'rele', rot: 'U1', fun: 'RL1 Funcion.', bornes: ['14', '15'] }), BOB('K1')], b.rede, 'CN');
    f.serie(c3, b.y, f.yN, [NA('K1'), LAMP('H1', cr.liga, bomba ? 'Bomba' : 'Ligado')], b.rede, 'CN');
    f.serie(c4, b.y, f.yN, [NA('U1.FIM', { op: 'rele', rot: 'U1', fun: 'RL2 T. plena', bornes: ['16', '17'] }), LAMP('H2', cr.info, 'Regime')], b.rede, 'CN');
    f.serie(c5, b.y, f.yN, [NA('U1.FALHA', { op: 'rele', rot: 'U1', fun: 'RL3 Falha', bornes: ['19', '18'] }), LAMP('H3', cr.falha, 'Falha')], b.rede, 'CN');
    f.protecoes.unshift.apply(f.protecoes, p.protecao === 'fus+rt' ? ['F1'] : p.protecao === 'aR' ? ['F1', 'Q1'] : ['Q1']);
    f.dis = tres ? { start: 1, stop: 2, reset: 3 } : { gira: 1, reset: 2 };
    f.parametros = parametrosSSW900(p, d, tres);
    f.curva = curvaSoft(p, d);
    f.ops = [];
    if (p.emergencia) f.ops.push({ tipo: 'trava', dev: 'SE1', rot: 'SE1 · Emergência', sub: 'cogumelo com trava (clique de novo para destravar)' });
    if (tres) f.ops.push({ tipo: 'pulso', dev: 'S1', rot: 'S1 · Start', sub: 'pulso NA na DI1 (C4.1.1 = 2)' }, { tipo: 'pulso', dev: 'S0', rot: 'S0 · Stop', sub: 'NF na DI2 (C4.1.2 = 3)' }, { tipo: 'pulso', dev: 'S3', rot: 'S3 · Reset', sub: 'DI3 (C4.1.3 = 11)' });
    else if (boias) f.ops.push({ tipo: 'seletor', dev: 'S1', rot: 'S1 · Seletor', pos: [['M', 'Manual'], ['0', 'Desligado'], ['A', 'Automático']] },
      { tipo: 'liga', dev: 'rua', rot: 'Água da rua', sub: 'enche a cisterna', inverso: true },
      { tipo: 'faixa', dev: 'consumo', rot: 'Consumo do prédio', min: 0, max: 100, passo: 10, unid: '%' },
      { tipo: 'pulso', dev: 'S3', rot: 'S3 · Reset', sub: 'DI2 (C4.1.2 = 11)' });
    else f.ops.push({ tipo: 'comuta', dev: 'S1', rot: 'S1 · Gira / para', sub: 'comutador na DI1 (C4.1.1 = 1)' }, { tipo: 'pulso', dev: 'S3', rot: 'S3 · Reset', sub: 'DI2 (C4.1.2 = 11)' });
    if (p.protecao !== 'fus+rt') f.ops.push({ tipo: 'chave', dev: 'Q1', rot: 'Q1 · Disjuntor-motor', sub: 'liga / desliga a força' });
    f.ops.push({ tipo: 'falhaDev', dev: 'U1', rot: 'Falha na soft-starter', sub: 'RL3 fecha; RL1 abre e K1 cai' });
    f.estado = ['Q1', 'F1', 'SE1'].concat(boias ? ['S1'] : [], ['U1', 'K1', 'M1'], boias ? ['B1', 'B2'] : [], ['H1', 'H2', 'H3']);
    const ctrl = bomba ? 'No controle de bombas (C1.1 = 4) a SSW eleva a tensão de ' + num(p.tensaoIni, 30) + ' % a 100 % em ' + num(p.rampa, 10) + ' s com a curva própria para bombas centrífugas' +
        (num(p.paradaSoft, 0) > 0 ? ' e, no desligamento, desce a tensão até 30 % em ' + num(p.paradaSoft, 0) + ' s mantendo K1 fechado: a coluna d\'água desacelera sem golpe de aríete. ' : '. Sem tempo de parada (C1.13 = 0) a bomba para por inércia e o golpe de aríete não é atenuado. ') +
        'A subcorrente (C5.2.1) desarma a SSW se a bomba girar a seco (F065). '
      : c.c11 === 2 ? 'Com limite de corrente (C1.1 = 2) a SSW segura a corrente em ' + num(p.limCorrente, 300) + ' % de In' + (p.kickStart ? ', depois de um pulso de 500 % por 0,5 s (C7.2),' : '') + ' até a carga de alta inércia acelerar; se não acelerar em ' + num(p.rampa, 30) + ' s (C1.3), desarma em F062. Na simulação o tempo de aceleração é estimado pela carga. '
      : 'A SSW eleva a tensão do motor de ' + num(p.tensaoIni, 30) + ' % a 100 % em até ' + num(p.rampa, 10) + ' s, limitando a corrente a ' + num(p.limCorrente, 300) + ' % de In. ';
    f.explica = (tres ? 'Comando a 3 fios: o pulso de S1 (Start, NA) na DI1 parte e o selo é interno à SSW900; S0 (Stop, NF) na DI2 para. '
      : boias ? 'Comando a 2 fios pelas boias: com S1 em automático, a DI1 fecha quando a caixa superior baixa (B1 fecha) e há água na cisterna (B2 fechada); com a caixa cheia B1 abre e a bomba para. Em manual, S1 fecha a DI1 direto (sem a proteção das boias). '
        : 'Comando a 2 fios: S1 fechado na DI1 parte e mantém; aberto, para. ') +
      'Com a partida, o relé RL1 (Funcionamento, C4.2.1 = 1) liga o contator de isolação K1. ' + ctrl +
      'No fim da partida o RL2 (tensão plena) acende H2 e o bypass interno assume. Em falha, o RL3 acende H3 e o RL1 abre (K1 cai); S3 na DI reseta. ' +
      'Soft-starter SSW900 ' + d.soft + ' A ≥ In × Fm = ' + fmt(d.In, 1) + ' × ' + fmt(c.fm, 1) + ' = ' + fmt(d.In * c.fm, 1) + ' A; a sobrecarga do motor é protegida pela própria SSW (classe térmica C5.9).';
    if (boias) f.fisica = 'bomba';
    return f;
  };

  /**
   * Entradas, referência e sinalização do inversor: WEG CFW500 (plug-in CFW500-IOS, DIs NPN) ou Schneider ATV320 (LIs em lógica source),
   * com potenciômetro (velocidade) ou transmissor 4–20 mA (PID). Devolve os itens de sinalização em 220 V.
   */
  function controleInversor(f, p, tres, pid, pr, cr, xa, yB, yT) {
    const sch = p.marcaInv === 'schneider', yP = 60, yK = 42, xD = [174, 196, 218, 240];
    const tr = function () { return { t: 'transmissor', id: pr.tag + '1', tag: pr.tag, fun: '4–20 mA', campo: 'X2', bornes: ['+', '−'] }; };
    let ordem, it;
    if (sch) {
      it = { gira: NA('S1', { op: 'chave', fun: pid ? 'Gira/Para' : 'Avante' }), girarev: NA('S2', { op: 'chave', fun: 'Reverso' }), desliga: NF('S0', { op: 'botao', fun: 'Parar' }),
        liga: NA('S1', { op: 'botao', fun: pid ? 'Liga' : 'Avante' }), ligarev: NA('S2', { op: 'botao', fun: 'Reverso' }), reset: NA('S3', { op: 'botao', fun: 'Reset' }) };
      ordem = tres ? (pid ? ['desliga', 'liga', 'reset'] : ['desliga', 'liga', 'ligarev', 'reset']) : (pid ? ['gira', 'reset'] : ['gira', 'girarev', 'reset']);
    } else {
      it = { gira: NA('S1', { op: 'chave', fun: 'Gira/Para' }), sentido: NA('S2', { op: 'chave', fun: 'Sentido' }), liga: NA('S1', { op: 'botao', fun: 'Liga' }),
        desliga: NF('S0', { op: 'botao', fun: 'Desliga' }), reset: NA('S3', { op: 'botao', fun: 'Reset' }) };
      ordem = tres ? (pid ? ['liga', 'desliga', 'reset'] : ['liga', 'desliga', 'sentido', 'reset']) : (pid ? ['gira', 'reset'] : ['gira', 'sentido', 'reset']);
    }
    const cols = ordem.map(function (k, i) { return { x: xD[i], di: i + 1, it: it[k] }; });
    f.dis = {}; ordem.forEach(function (k, i) { f.dis[k] = i + 1; });
    f.ordemDI = ordem;
    if (sch) {
      // ATV320: lógica source (SW1 em SRC): o contato liga o +24 à LI; potenciômetro em 10V / AI1 / COM; transmissor do PID na AI3
      const x24 = 252, xC = 264, xA1 = 276, x10 = 288, xA3 = 300;
      f.texto(xa + 3, 19.5, 'U1 · ATV320 · entradas LI em lógica source (SW1 em SRC): o contato liga o +24 à LI', 'fun');
      colunasDI(f, cols, yB, yT, 'P24', x24);
      f.fio('P24', [[x24, yB], [x24, yT]]);
      f.fio('M24', [[xC, yP], [xC, yT]]); f.fio('M24', [[xC, yP], [xA1 - 6, yP]]);
      f.fio('p10', [[xA1 + 6, yP], [x10, yP], [x10, yT]]);
      f.fio('ai1', [[xA1, yP + 5], [xA1, yT]]);
      f.el({ t: 'pot', id: 'R1', x: xA1, y: yP, fun: pid ? 'Setpoint' : '10 kΩ' });
      if (pid) { f.ponto('P24', x24, yK); f.fio('P24', [[x24, yK], [xA3, yK]]); f.serie(xA3, yK, yT, [tr()], 'P24', 'ai3'); }
      const li = function (n, x) { return { x: x, n: 'LI' + n, s: 'DI' + n, rede: 'di' + n, tipo: 'di', int: 'M24', id: 'U1.DI' + n }; };
      f.conector({ id: 'U1', rot: 'U1', fun: 'ATV320', x0: 166, x1: 308, y: yT,
        bornes: [li(1, xD[0]), li(2, xD[1]), li(3, xD[2]), li(4, xD[3]), { x: x24, n: '+24', s: 'LI', rede: 'P24' }, { x: xC, n: 'COM', s: '0 V', rede: 'M24' }, { x: xA1, n: 'AI1', s: '0–10 V', rede: 'ai1' },
          { x: x10, n: '10V', s: 'ref.', rede: 'p10' }, pid ? { x: xA3, n: 'AI3', s: '4–20 mA', rede: 'ai3', tipo: 'ai', int: 'M24', id: 'U1.AI3' } : { x: xA3, n: 'AI3', s: 'mA', rede: 'ai3' }],
        nota: 'STO ligado ao P24 (jumper de fábrica) · relés R1A NA / R1B NF / R1C comum (falha) e R2A–R2C (em operação), abaixo' });
      return [[NA('U1.RUN', { op: 'rele', rot: 'U1', fun: 'R2 Run', bornes: ['R2A', 'R2C'] }), LAMP('H1', cr.liga, 'Gira')],
        [NF('U1.R1', { op: 'rele', rot: 'U1', fun: 'R1 Falha', bornes: ['R1C', 'R1B'] }), LAMP('H3', cr.falha, 'Falha')]];
    }
    // CFW500: entradas NPN (P0271 = 0): o contato fecha a DI com o GND (borne 4)
    const xG = 256, xAI = 269, x10 = 282, x24 = 295, xDO = 308;
    f.texto(xa + 3, 19.5, 'U1 · CFW500-IOS · entradas digitais NPN: o contato liga a DI ao GND (borne 4)', 'fun');
    colunasDI(f, cols, yB, yT, 'M24', xG);
    f.fio('M24', [[xG, yB], [xG, yT]]);
    if (pid) {
      // transmissor 4–20 mA a 2 fios: +24 V (borne 9) → transmissor → AI1 (borne 6), chave DIP S1.1 em ON
      f.ponto('P24', x24, yK); f.fio('P24', [[x24, yK], [xAI, yK]]);
      f.serie(xAI, yK, yT, [tr()], 'P24', 'ai1');
    } else {
      // potenciômetro: extremos em +10 V e GND, cursor na AI1
      f.ponto('M24', xG, yP);
      f.fio('M24', [[xG, yP], [xAI - 6, yP]]);
      f.fio('p10', [[xAI + 6, yP], [x10, yP], [x10, yT]]);
      f.fio('ai1', [[xAI, yP + 5], [xAI, yT]]);
      f.el({ t: 'pot', id: 'R1', x: xAI, y: yP, fun: '10 kΩ' });
    }
    // DO2 (transistor NPN) aciona o relé de interface KA1 no +24 V
    f.fio('P24', [[x24, yT], [x24, yK], [xDO, yK]]);
    f.serie(xDO, yK, yT, [BOB('KA1', { fun: 'Falha', vcc: true, refLado: true })], 'P24', 'do2');
    const di = function (n, x) { return { x: x, n: String(2 * n - 1), s: 'DI' + n, rede: 'di' + n, tipo: 'di', int: 'P24', id: 'U1.DI' + n }; };
    f.conector({ id: 'U1', rot: 'U1', fun: 'CFW500-IOS', x0: 166, x1: 316, y: yT,
      bornes: [di(1, xD[0]), di(2, xD[1]), di(3, xD[2]), di(4, xD[3]), { x: xG, n: '4', s: 'GND', rede: 'M24' },
        pid ? { x: xAI, n: '6', s: 'AI1', rede: 'ai1', tipo: 'ai', int: 'M24', id: 'U1.AI1' } : { x: xAI, n: '6', s: 'AI1', rede: 'ai1' },
        { x: x10, n: '8', s: '+10 V', rede: 'p10' }, { x: x24, n: '9', s: '+24 V', rede: 'P24' }, { x: xDO, n: '10', s: 'DO2', rede: 'do2', tipo: 'do', int: 'M24', id: 'U1.DO2' }],
      nota: 'DO1 (relé): 11 NA · 13 C · 15 NF (H1, abaixo) · chave DIP S1.1 da AI1 em ' + (pid ? 'ON (4–20 mA)' : 'V (0–10 V)') });
    return [[NA('U1.RUN', { op: 'rele', rot: 'U1', fun: 'DO1 Run', bornes: ['13', '11'] }), LAMP('H1', cr.liga, 'Gira')], [NA('KA1'), LAMP('H3', cr.falha, 'Falha')]];
  }

  C.inversor = function (p, d) {
    const tres = p.fios === '3', sch = p.marcaInv === 'schneider', pid = p.aplicInv === 'pid', pr = processoPid(p), ctl = controleInv(p), sel = d.invSel;
    const nomeCtl = ctl === 'vetorial' ? 'vetorial' : ctl === 'quadratica' ? 'V/f quadrático' : 'V/f linear';
    const f = novaFolha(p, d, { titulo: 'Inversor de frequência' + (pid ? ' · PID de ' + pr.var.toLowerCase() : ''),
      sub: 'Motor ' + fmt(d.cv, 2) + ' cv · ' + d.V + ' V 3~ · In ' + fmt(d.In, 1) + ' A · ' + (sch ? 'Schneider ' : 'WEG ') + sel.modelo + ' · ' + nomeCtl + ' · comando a ' + (tres ? '3' : '2') + ' fios · ' + (pid ? 'PID com ' + pr.tag + ' 4–20 mA' : 'velocidade pelo potenciômetro') });
    f.fontes.push({ rede: 'P24', fase: 7 }, { rede: 'M24', n: true });
    f.fixos = { P24: '+24', M24: sch ? 'COM' : 'GND' };
    const xs = [52, 64, 76], cr = cores(p);
    f.fases(xs, 24);
    const prt = protecaoForca(p, d);
    if (prt[0].t === 'dm3' && p.protecao !== 'aR') prt[0].soMag = false;
    let r = f.forca(xs, 24, prt.concat([{ t: 'inv3', id: 'U1', fun: sel.familia, sch: sch }]), ['L1', 'L2', 'L3']);
    f.motor(xs, r.y, r.redes, { fun: (pid && !pr.reversa ? 'Motobomba ' : 'Motor ') + fmt(d.cv, 2) + ' cv', via: 'U1' });
    const xa = 162, yB = 27, yT = 112;
    f.yN = 240;
    const sin = controleInversor(f, p, tres, pid, pr, cr, xa, yB, yT);
    const s1 = 204, s2 = 240;
    const b = comandoBase(f, xa, s2, [s1, s2], 138, ' (sinalização)');
    f.serie(s1, b.y, f.yN, sin[0], b.rede, 'CN');
    f.serie(s2, b.y, f.yN, sin[1], b.rede, 'CN');
    f.protecoes = (p.protecao === 'fus+rt' ? ['F1'] : p.protecao === 'aR' ? ['F1', 'Q1'] : ['Q1']).concat(['F21']);
    f.parametros = sch ? parametrosATV320(p, d, tres) : parametrosCFW500(p, d, tres);
    f.pid = pid;
    // operação: botoeiras / chaves conforme a ligação, referência, processo e falhas
    const subs = sch
      ? { gira: 'LI1 (TCC = 2C)', girarev: 'LI2 (RRS = LI2)', desliga: 'NF na LI1 (3C: parada)', liga: 'pulso NA na LI2 (avante)', ligarev: 'pulso NA na LI3 (RRS = LI3)', reset: 'RSF = LI' + f.dis.reset }
      : { gira: 'comutador na DI1 (P0263 = 1)', sentido: 'DI' + f.dis.sentido + ' (= 8): fechado = anti-horário', liga: 'pulso NA na DI1 (P0263 = 6)', desliga: 'NF na DI2 (P0264 = 7)', reset: 'DI' + f.dis.reset + ' (= 20)' };
    const rots = { gira: 'S1 · ' + (sch && !pid ? 'Avante' : 'Gira / para'), girarev: 'S2 · Reverso', sentido: 'S2 · Sentido', desliga: 'S0 · ' + (sch ? 'Parar' : 'Desliga'), liga: 'S1 · ' + (sch && !pid ? 'Avante' : 'Liga'), ligarev: 'S2 · Reverso', reset: 'S3 · Reset' };
    const devs = { gira: 'S1', girarev: 'S2', sentido: 'S2', desliga: 'S0', liga: 'S1', ligarev: 'S2', reset: 'S3' };
    f.ops = f.ordemDI.map(function (k) { return { tipo: /^(gira|girarev|sentido)$/.test(k) ? 'comuta' : 'pulso', dev: devs[k], rot: rots[k], sub: subs[k] }; });
    if (pid) {
      if (sch) f.ops.push({ tipo: 'faixa', dev: 'R1', rot: 'R1 · Setpoint (AI1, % de ' + fmt(pr.fe, 0) + ' ' + pr.u + ')', min: 0, max: 100, passo: 5, unid: '%' });
      else f.ops.push({ tipo: 'faixa', dev: 'SP', rot: 'Setpoint P0525 (% de ' + fmt(pr.fe, 0) + ' ' + pr.u + ')', min: 0, max: 100, passo: 5, unid: '%' });
      f.ops.push({ tipo: 'faixa', dev: 'consumo', rot: pr.carga, min: 0, max: 100, passo: 10, unid: '%' });
    } else {
      f.ops.push({ tipo: 'faixa', dev: 'R1', rot: 'R1 · Velocidade (AI1)', min: 0, max: 100, passo: 5, unid: '%' });
      f.ops.push({ tipo: 'faixa', dev: 'carga', rot: 'Carga no eixo (% do torque nominal' + (ctl === 'quadratica' ? ' a 60 Hz, quadrática' : ', constante') + ')', min: 0, max: 150, passo: 10, unid: '%' });
    }
    if (p.protecao !== 'fus+rt') f.ops.push({ tipo: 'chave', dev: 'Q1', rot: 'Q1 · Disjuntor', sub: 'liga / desliga a força' });
    f.ops.push({ tipo: 'falhaDev', dev: 'U1', rot: 'Falha no inversor', sub: sch ? 'sobrecorrente / sobretensão: R1 desenergiza' : 'sobrecorrente / sobretensão: DO2 liga KA1' });
    f.estado = ['Q1', 'F1', 'U1', 'M1'].concat(sch ? [] : ['KA1'], ['H1', 'H3']);
    const lei = ctl === 'vetorial' ? 'controle vetorial sem sensor (' + (sch ? 'CTT = VVC' : 'P0202 = 3') + '): as correntes de fluxo e de torque são controladas separadamente, com torque alto em baixa rotação e a rotação mantida com a carga. '
      : 'controle escalar (V/f' + (sch ? ', CTT = ' + (ctl === 'quadratica' ? 'UFQ' : 'STD') : ', P0202 = 0') + '): a tensão segue a curva ' + (ctl === 'quadratica' ? 'quadrática, própria de bomba centrífuga e ventilador. ' : 'linear (V/f constante até 60 Hz), própria de cargas de torque constante. ');
    const cmd = sch
      ? (tres ? 'Comando a 3 fios (TCC = 3C): S0 (NF) na LI1 mantém o comando, o pulso de S1 na LI2 parte avante' + (pid ? '' : ' e o de S2 na LI3, reverso') + '; abrir S0 para. ' : 'Comando a 2 fios (TCC = 2C): S1 na LI1 gira avante' + (pid ? '' : ', S2 na LI2 gira reverso') + '. ') + 'As LIs estão em lógica source: cada contato liga o +24 à entrada. '
      : (tres ? 'Comando a 3 fios: o pulso de S1 (NA) na DI1 liga e o selo é interno; S0 (NF) na DI2 desliga pela rampa' + (pid ? '' : '; S2 na DI3 escolhe o sentido') + '. ' : 'Comando a 2 fios: S1 fechado na DI1 gira, aberto para pela rampa' + (pid ? '' : '; S2 na DI2 escolhe o sentido') + '. ') + 'As entradas são NPN: cada contato fecha a DI com o GND (borne 4). ';
    const ref = pid ? 'Em PID, o transmissor ' + pr.tag + '1 (4–20 mA) mede a ' + pr.var.toLowerCase() + ' e o inversor ajusta a rotação para mantê-la no setpoint (' + fmt(pr.sp, 1) + ' ' + pr.u + '), com ação ' + (pr.reversa ? 'reversa' : 'direta') + ' e o modo dormir quando a demanda some. '
      : 'O potenciômetro R1 dá a referência de ' + num(p.fmin, 3) + ' a ' + num(p.fmax, 60) + ' Hz; o controle "Carga no eixo" mostra a rotação real (escorregamento) e o torque disponível em cada modo. ';
    f.explica = 'O inversor U1 (' + (sch ? 'Schneider Altivar ' : 'WEG ') + sel.modelo + ') retifica a rede e sintetiza no motor tensão e frequência variáveis em ' + lei + cmd + ref +
      (sch ? 'O relé R2 (RUN) acende H1; o NF de R1 (FLT) acende H3 na falha. ' : 'O relé DO1 (Run) acende H1; a DO2 (transistor) liga o relé de interface KA1, que acende H3 na falha. ') +
      'A sobrecarga do motor é protegida pelo próprio U1' + (p.protecao === 'aR' ? '; os fusíveis ultrarrápidos aR protegem os semicondutores contra curto (coordenação tipo 2).' : '.');
    f.curva = curvaInversor(p);
    f.fisica = pid ? 'pid' : 'inversor';
    return f;
  };
  /** Capacidade de torque do motor no inversor (% do nominal) na frequência fz: vetorial ≈ 150 % desde ~0,5 Hz; V/f linear perde abaixo de 5 Hz (boost); quadrática ∝ fluxo². */
  function capTorque(p, fz) {
    const ctl = controleInv(p);
    if (ctl === 'vetorial') return fz < 0.5 ? 120 : 150;
    if (ctl === 'linear') return fz >= 5 ? 150 : 150 * (0.75 + 0.25 * fz / 5);
    const v = tensaoVf(p, fz) / 100, flux = fz > 0.3 ? Math.min(1, v / (fz / 60)) : 0;
    return 150 * flux * flux;
  }
  /** Gráfico da folha 1: curva V/f (escalar) ou a capacidade de torque × frequência (vetorial, comparada com o V/f). */
  function curvaInversor(p) {
    const ctl = controleInv(p), fmax = Math.max(60, num(p.fmax, 60)), sch = p.marcaInv === 'schneider';
    if (ctl === 'vetorial') {
      const serie = function (c) { const pp = Object.assign({}, p, { curvaVf: c }), pts = []; for (let fz = 0; fz <= 60; fz += 1) pts.push([fz, capTorque(pp, fz)]); return pts; };
      return { titulo: 'TORQUE DISPONÍVEL × FREQUÊNCIA · vetorial ' + (sch ? '(CTT = VVC)' : '(P0202 = 3)'), ex: 'f (Hz)', ey: '% do torque nominal', xmax: 66, ymax: 170,
        series: [{ pts: serie('vetorial'), rot: 'vetorial (desenhado)', cor: 'v' }, { pts: serie('linear'), rot: 'V/f linear', cor: 'c', trac: true }],
        marcas: [{ x: 5, rot: '5 Hz', linha: true }], hs: [{ y: 100, rot: 'torque nominal' }],
        nota: 'Vetorial: torque de partida e em baixa rotação perto do máximo e rotação mantida com a carga (escorregamento compensado) — esteiras, extrusoras, misturadores.' };
    }
    const quad = ctl === 'quadratica';
    const serie = function (q) {
      const pp = Object.assign({}, p, { curvaVf: q ? 'quadratica' : 'linear' });
      const pts = [];
      for (let fz = 0; fz <= 60; fz += 2.5) pts.push([fz, tensaoVf(pp, fz)]);
      if (fmax > 60) pts.push([fmax, 100]);
      return pts;
    };
    const cv = curvaVf(p);
    return { titulo: 'CURVA V/f · controle escalar ' + (sch ? '(CTT = ' + (quad ? 'UFQ' : 'STD') + ')' : '(P0202 = 0)'), ex: 'f (Hz)', ey: '% da tensão nominal', xmax: fmax * 1.1, ymax: 115,
      series: [{ pts: serie(quad), rot: quad ? 'quadrática (desenhada)' : 'linear (desenhada)', cor: 'v' }, { pts: serie(!quad), rot: quad ? 'linear' : 'quadrática', cor: 'c', trac: true }],
      pontos: sch ? [[0, quad ? 0 : 2, 'U0 (UFR)'], [60, 100, 'UNS / FRS']] : [[0, quad ? 0 : 2, 'P0136'], [20, cv.P0144, 'P0144'], [40, cv.P0143, 'P0143'], [60, 100, 'P0142 / P0145']],
      marcas: [{ x: 60, rot: '60 Hz', linha: true }].concat(fmax > 60 ? [{ x: fmax, rot: (sch ? 'HSP' : 'P0134') + ' = ' + fmt(fmax, 0) + ' Hz', linha: true }] : []),
      hs: [],
      nota: quad ? 'V ∝ f²: menos fluxo em baixa rotação, onde a bomba ou o ventilador pedem pouco torque (economia de energia).'
        : 'V/f constante: fluxo e torque disponíveis constantes até 60 Hz; acima disso, enfraquecimento de campo (tensão fixa em 100 %).' };
  }

  C.camara = function (p, d) {
    const natural = p.degelo === 'natural';
    const f = novaFolha(p, d, { titulo: 'Câmara fria · compressor, degelo e ventilação', sub: 'Compressor ' + fmt(d.cv, 2) + ' cv · ' + d.V + ' V 3~ · ' + (p.camara === 'congelados' ? 'congelados (−18 °C)' : 'resfriados (0 °C)') + ' · degelo ' + (natural ? 'natural' : 'elétrico ' + fmt(d.potDegelo, 1) + ' kW') });
    const xc = [42, 54, 66], xd = [108, 120, 132], cr = cores(p);
    [['L1', 19], ['L2', 22.5], ['L3', 26]].forEach(function (pp, i) {
      f.fio(pp[0], [[32, pp[1]], [natural ? 70 : 136, pp[1]]]); f.texto(30.5, pp[1] + 1, pp[0], 'borne', 'end');
      f.fio(pp[0], [[xc[i], pp[1]], [xc[i], 30]]); f.ponto(pp[0], xc[i], pp[1]);
      if (!natural) { f.fio(pp[0], [[xd[i], pp[1]], [xd[i], 30]]); f.ponto(pp[0], xd[i], pp[1]); }
    });
    let r = f.forca(xc, 30, protecaoForca(p, d).concat([{ t: 'contator3', dev: 'K1', fun: 'Compressor' }, p.protecao !== 'dm' ? { t: 'termico3', id: 'F7' } : null]), ['L1', 'L2', 'L3']);
    f.motor(xc, r.y, r.redes, { fun: 'Compressor' });
    // ventilador do condensador junto com o compressor (L1 depois de K1 + N)
    const kOut = f.els.find(function (e) { return e.t === 'contator3' && e.dev === 'K1'; });
    const yv = kOut.y + 26;
    f.fio(kOut.b[0], [[xc[0], yv], [92, yv], [92, yv + 6]]); f.ponto(kOut.b[0], xc[0], yv);
    f.el({ t: 'motor1', id: 'M3', x: 92, y: yv + 6, h: 20, a: kOut.b[0], b: 'N', fun: 'Vent. cond.', campo: 'X1', bornes: ['L', 'N'] });
    f.fio('N', [[92, yv + 26], [92, yv + 32]]); f.texto(92, yv + 36, 'N', 'borne', 'middle');
    if (!natural) {
      const rd = f.forca(xd, 30, [{ t: 'disj3', id: 'Q2', fun: 'Degelo ' + d.qDegelo + ' A' }, { t: 'contator3', dev: 'K2', fun: 'Degelo' }], ['L1', 'L2', 'L3']);
      f.el({ t: 'resist3', id: 'E1', xs: xd, y: rd.y, h: 24, a: rd.redes, fun: 'Resist.' });
    }
    // comando
    const xa = 164, xal = 184, xcp = 218, xh1 = 250, xdg = 284, xh2 = 316, xv = 350, xh3 = 382;
    const der = natural ? [xal, xcp, xh1, xv, xh3] : [xal, xcp, xh1, xdg, xh2, xv, xh3];
    const b = comandoBase(f, xa, xh3, der);
    f.serie(xal, b.y, f.yN, [{ t: 'alim', id: 'A1' }], b.rede, 'CN');
    f.serie(xcp, b.y, f.yN, [NA('A1.COMP', { op: 'ctrl', rot: 'A1', fun: 'Refrig.', bornes: ['3', '4'] }), contatoProtecao(p),
      NF('B1', { op: 'press', alvo: 'P>', fun: 'Alta', rearme: true, campo: 'X2' }), NF('B2', { op: 'press', alvo: 'P<', fun: 'Baixa', campo: 'X2' }), BOB('K1')], b.rede, 'CN');
    f.serie(xh1, b.y, f.yN, [NA('K1'), LAMP('H1', cr.liga, 'Comp.')], b.rede, 'CN');
    if (!natural) {
      f.serie(xdg, b.y, f.yN, [NA('A1.DEG', { op: 'ctrl', rot: 'A1', fun: 'Degelo', bornes: ['5', '6'] }), NF('K1'), BOB('K2')], b.rede, 'CN');
      f.serie(xh2, b.y, f.yN, [NA('K2'), LAMP('H2', cr.info, 'Degelo')], b.rede, 'CN');
    }
    f.serie(xv, b.y, f.yN, [NA('A1.VENT', { op: 'ctrl', rot: 'A1', fun: 'Vent.', bornes: ['7', '8'] }), { t: 'motor1', id: 'M2', fun: 'Vent. evap.', fundo: true, campo: 'X2', bornes: ['L', 'N'] }], b.rede, 'CN');
    f.serie(xh3, b.y, f.yN, [contatoFalha(p), LAMP('H3', cr.falha, 'Falha')], b.rede, 'CN');
    f.caixas.push({ x0: xal - 10, y0: b.y + 2.5, x1: xv + 9, y1: b.y + 28, rot: ['A1 · controlador digital', 'S1 câmara · S2 evaporador'], rx: xal + 2 });
    f.protecoes = [p.protecao === 'fus+rt' ? 'F1' : 'Q1', 'Q2', 'F21'];
    f.ops = [{ tipo: 'acao', dev: 'forcarDegelo', rot: 'Forçar degelo', sub: 'antecipa o próximo ciclo' },
      { tipo: 'liga', dev: 'porta', rot: 'Porta aberta', sub: 'mais carga térmica' },
      { tipo: 'liga', dev: 'falhaCond', rot: 'Falha vent. condensador', sub: 'a pressão de alta sobe' },
      { tipo: 'liga', dev: 'falhaGas', rot: 'Falta de fluido', sub: 'a pressão de baixa cai' },
      p.protecao === 'dm' ? { tipo: 'falha', dev: 'Q1', rot: 'Sobrecarga no compressor', sub: 'dispara Q1' } : { tipo: 'falha', dev: 'F7', rot: 'Sobrecarga no compressor', sub: 'dispara o relé térmico F7' },
      { tipo: 'rearme', dev: 'B1', rot: 'Rearmar pressostato de alta B1', sub: 'rearme manual (P < 18 bar)' }];
    if (p.protecao !== 'fus+rt') f.ops.push({ tipo: 'chave', dev: 'Q1', rot: 'Q1 · Compressor', sub: 'disjuntor-motor' });
    if (!natural) f.ops.push({ tipo: 'chave', dev: 'Q2', rot: 'Q2 · Degelo', sub: 'disjuntor das resistências' });
    f.estado = ['Q1', 'F1', 'Q2', 'A1', 'K1', 'K2', 'M1', 'M2', 'M3', 'E1', 'B1', 'B2', 'F7'];
    f.explica = 'O controlador A1 mede a câmara (S1) e o evaporador (S2) e comanda as saídas: refrigeração liga K1 (compressor M1 e ventilador do condensador M3) entre o setpoint e o setpoint + diferencial; ' +
      (natural ? 'no degelo natural o compressor para e os ventiladores do evaporador seguem ligados até o fim do tempo; '
        : 'o degelo liga K2 (resistências E1), com o compressor parado e intertravado pelo NF de K1, até o evaporador chegar a 10 °C; depois vem a drenagem; ') +
      'a ventilação do evaporador M2 para no degelo e volta quando o evaporador esfria. Os pressostatos ficam em série na bobina de K1: alta B1 (24 bar, rearme manual) e baixa B2 (abre a 0,8 bar, fecha a 1,6 bar). Numeração dos bornes do controlador ilustrativa.';
    f.fisica = 'camara';
    return f;
  };

  C.pumpdown = function (p, d) {
    const f = novaFolha(p, d, { titulo: 'Câmara com recolhimento de gás (pump-down)', sub: 'Compressor ' + fmt(d.cv, 2) + ' cv · ' + d.V + ' V 3~ · termostato na válvula solenoide · pressostato de baixa na partida' });
    const xc = [46, 58, 70], cr = cores(p);
    f.fases(xc, 26);
    let r = f.forca(xc, 26, protecaoForca(p, d).concat([{ t: 'contator3', dev: 'K1', fun: 'Compressor' }, p.protecao !== 'dm' ? { t: 'termico3', id: 'F7' } : null]), ['L1', 'L2', 'L3']);
    f.motor(xc, r.y, r.redes, { fun: 'Compressor' });
    const kOut = f.els.find(function (e) { return e.t === 'contator3' && e.dev === 'K1'; });
    const yv = kOut.y + 26;
    f.fio(kOut.b[0], [[xc[0], yv], [98, yv], [98, yv + 6]]); f.ponto(kOut.b[0], xc[0], yv);
    f.el({ t: 'motor1', id: 'M3', x: 98, y: yv + 6, h: 20, a: kOut.b[0], b: 'N', fun: 'Vent. cond.', campo: 'X1', bornes: ['L', 'N'] });
    f.fio('N', [[98, yv + 26], [98, yv + 32]]); f.texto(98, yv + 36, 'N', 'borne', 'middle');
    const xa = 164, c0 = 186, c1 = 228, c2 = 262, c3 = 296, c4 = 330;
    const b = comandoBase(f, xa, c4, [c0, c1, c2, c3, c4]);
    f.serie(c0, b.y, f.yN, [NA('B3', { op: 'termostato', fun: 'Termostato', campo: 'X2' }), { t: 'valvula', id: 'YV1', fun: 'Solenoide', fundo: true, campo: 'X2', bornes: ['A1', 'A2'] }], b.rede, 'CN');
    f.serie(c1, b.y, f.yN, [contatoProtecao(p), NF('B1', { op: 'press', alvo: 'P>', fun: 'Alta', rearme: true, campo: 'X2' }), NA('B2', { op: 'press', alvo: 'P<', fun: 'Baixa', campo: 'X2' }), BOB('K1')], b.rede, 'CN');
    f.serie(c2, b.y, f.yN, [NA('K1'), LAMP('H1', cr.liga, 'Comp.')], b.rede, 'CN');
    f.serie(c3, b.y, f.yN, [{ t: 'motor1', id: 'M2', fun: 'Vent. evap.', fundo: true, campo: 'X2', bornes: ['L', 'N'] }], b.rede, 'CN');
    f.serie(c4, b.y, f.yN, [contatoFalha(p), LAMP('H3', cr.falha, 'Falha')], b.rede, 'CN');
    f.protecoes = [p.protecao === 'fus+rt' ? 'F1' : 'Q1', 'F21'];
    f.ops = [{ tipo: 'liga', dev: 'porta', rot: 'Porta aberta', sub: 'mais carga térmica' }, { tipo: 'liga', dev: 'falhaCond', rot: 'Falha vent. condensador', sub: 'a pressão de alta sobe' },
      { tipo: 'liga', dev: 'vazaValvula', rot: 'Solenoide sem vedação', sub: 'passa gás fechada' },
      p.protecao === 'dm' ? { tipo: 'falha', dev: 'Q1', rot: 'Sobrecarga no compressor', sub: 'dispara Q1' } : { tipo: 'falha', dev: 'F7', rot: 'Sobrecarga no compressor', sub: 'dispara o relé térmico F7' },
      { tipo: 'rearme', dev: 'B1', rot: 'Rearmar pressostato de alta B1', sub: 'rearme manual (P < 18 bar)' }];
    if (p.protecao !== 'fus+rt') f.ops.push({ tipo: 'chave', dev: 'Q1', rot: 'Q1 · Compressor', sub: 'disjuntor-motor' });
    f.estado = ['Q1', 'F1', 'YV1', 'K1', 'M1', 'M2', 'M3', 'B1', 'B2', 'B3', 'F7'];
    f.explica = 'Recolhimento de gás (pump-down): o termostato B3 só abre e fecha a válvula solenoide YV1 da linha de líquido. Com a válvula aberta, a pressão de sucção sobe e o pressostato de baixa B2 fecha (1,5 bar), ligando o compressor. ' +
      'Satisfeita a temperatura, a válvula fecha e o compressor recolhe o fluido para o condensador/tanque até a sucção cair a 0,5 bar, quando B2 abre e o compressor para — o evaporador fica sem líquido na parada (protege contra golpe de líquido na partida). Com a solenoide sem vedação, o compressor liga e desliga sozinho.';
    f.fisica = 'pumpdown';
    return f;
  };

  C.condensadora = function (p, d) {
    const f = novaFolha(p, d, { titulo: 'Condensadora / ar-condicionado com retardo', sub: 'Compressor ' + fmt(d.cv, 2) + ' cv · ' + d.V + ' V 3~ · termostato · retardo anti-reciclagem ' + num(p.retardo, 180) + ' s' });
    const xc = [46, 58, 70], cr = cores(p);
    f.fases(xc, 26);
    let r = f.forca(xc, 26, protecaoForca(p, d).concat([{ t: 'contator3', dev: 'K1', fun: 'Compressor' }, p.protecao !== 'dm' ? { t: 'termico3', id: 'F7' } : null]), ['L1', 'L2', 'L3']);
    f.motor(xc, r.y, r.redes, { fun: 'Compressor' });
    const kOut = f.els.find(function (e) { return e.t === 'contator3' && e.dev === 'K1'; });
    const yv = kOut.y + 26;
    f.fio(kOut.b[0], [[xc[0], yv], [98, yv], [98, yv + 6]]); f.ponto(kOut.b[0], xc[0], yv);
    f.el({ t: 'motor1', id: 'M2', x: 98, y: yv + 6, h: 20, a: kOut.b[0], b: 'N', fun: 'Vent. cond.', campo: 'X1', bornes: ['L', 'N'] });
    f.fio('N', [[98, yv + 26], [98, yv + 32]]); f.texto(98, yv + 36, 'N', 'borne', 'middle');
    const xa = 164, c0 = 182, c1 = 216, c2 = 252, c3 = 296, c4 = 322, c5 = 348, c6 = 374;
    const b = comandoBase(f, xa, c6, [c0, c1, c2, c4, c5, c6]);
    f.serie(c0, b.y, f.yN, [NA('S1', { op: 'seletor', pos: ['V', 'R'], fun: 'Ventilar', bornes: ['13', '14'] }), BOB('K2', { fun: 'Vent. evap.' })], b.rede, 'CN');
    f.serie(c1, b.y, f.yN, [NA('S1', { op: 'seletor', pos: ['R'], fun: 'Refrigerar', bornes: ['23', '24'] }), NA('B3', { op: 'termostato', fun: 'Termostato', campo: 'X2' }),
      BOB('KT1', { tempo: { tipo: 'on', t: num(p.retardo, 180) }, fun: 'Retardo' })], b.rede, 'CN');
    f.serie(c2, b.y, f.yN, [NA('KT1', { op: 'tempo' }), contatoProtecao(p), NF('B1', { op: 'press', alvo: 'P>', fun: 'Alta', rearme: true, campo: 'X2' }),
      NF('B2', { op: 'press', alvo: 'P<', fun: 'Baixa', campo: 'X2' }), NA('K2'), BOB('K1')], b.rede, 'CN');
    f.serie(c3, b.y, f.yN, [NA('K2', { bornes: ['33', '34'] }), { t: 'motor1', id: 'M3', fun: 'Vent. evap.', fundo: true, campo: 'X2', bornes: ['L', 'N'] }], b.rede, 'CN');
    f.serie(c4, b.y, f.yN, [NA('K1'), LAMP('H1', cr.liga, 'Comp.')], b.rede, 'CN');
    f.serie(c5, b.y, f.yN, [NA('K2', { bornes: ['43', '44'] }), LAMP('H2', cr.info, 'Ventil.')], b.rede, 'CN');
    f.serie(c6, b.y, f.yN, [contatoFalha(p), LAMP('H3', cr.falha, 'Falha')], b.rede, 'CN');
    f.protecoes = [p.protecao === 'fus+rt' ? 'F1' : 'Q1', 'F21'];
    f.ops = [{ tipo: 'seletor', dev: 'S1', rot: 'S1 · Seletor', pos: [['0', 'Desligado'], ['V', 'Ventilar'], ['R', 'Refrigerar']] },
      { tipo: 'liga', dev: 'porta', rot: 'Janela aberta', sub: 'mais carga térmica' }, { tipo: 'liga', dev: 'falhaCond', rot: 'Falha vent. condensador', sub: 'a pressão de alta sobe' },
      p.protecao === 'dm' ? { tipo: 'falha', dev: 'Q1', rot: 'Sobrecarga no compressor', sub: 'dispara Q1' } : { tipo: 'falha', dev: 'F7', rot: 'Sobrecarga no compressor', sub: 'dispara o relé térmico F7' },
      { tipo: 'rearme', dev: 'B1', rot: 'Rearmar pressostato de alta B1', sub: 'rearme manual (P < 18 bar)' }];
    f.estado = ['Q1', 'F1', 'S1', 'K2', 'KT1', 'K1', 'M1', 'M2', 'M3', 'B1', 'B2', 'B3', 'F7'];
    f.explica = 'O seletor S1 escolhe ventilar (K2 liga o ventilador do evaporador) ou refrigerar. Em refrigerar, o termostato B3 energiza o temporizador KT1, que só libera o compressor K1 depois de ' + num(p.retardo, 180) +
      ' s (retardo anti-reciclagem: protege o compressor de partidas seguidas com as pressões ainda desequilibradas). K1 só liga com o ventilador do evaporador funcionando (NA de K2) e com os pressostatos e a proteção fechados.';
    f.fisica = 'condensadora';
    return f;
  };

  C.bomba = function (p, d) {
    const f = novaFolha(p, d, { titulo: 'Bomba d\'água por chave-boia', sub: 'Motobomba ' + fmt(d.cv, 2) + ' cv · ' + d.V + ' V 3~ · seletor manual-0-automático · boias superior e inferior' });
    const xs = [52, 64, 76], cr = cores(p);
    f.fases(xs, 24);
    let r = f.forca(xs, 24, protecaoForca(p, d).concat([{ t: 'contator3', dev: 'K1', fun: 'Bomba' }, p.protecao !== 'dm' ? { t: 'termico3', id: 'F7' } : null]), ['L1', 'L2', 'L3']);
    f.motor(xs, r.y, r.redes, { fun: 'Motobomba' });
    const xa = 162, c0 = 186, c1 = 260, c2 = 290, c3 = 320;
    const b = comandoBase(f, xa, c3, [c0, c1, c2, c3]);
    f.serie(c0, b.y, f.yN, [
      { par: [[NA('S1', { op: 'seletor', pos: ['A'], fun: 'Auto', bornes: ['13', '14'] }), NF('B1', { op: 'boia', fun: 'Sup.', campo: 'X2' }), NA('B2', { op: 'boia', fun: 'Inf.', campo: 'X2' })],
        [NA('S1', { op: 'seletor', pos: ['M'], fun: 'Manual', bornes: ['23', '24'] })]], dx: 34 },
      contatoProtecao(p), BOB('K1')], b.rede, 'CN');
    f.serie(c1, b.y, f.yN, [NA('K1'), LAMP('H1', cr.liga, 'Bomba')], b.rede, 'CN');
    f.serie(c2, b.y, f.yN, [NF('B2', { op: 'boia', fun: 'Inf.', campo: 'X2' }), LAMP('H2', cr.falha, 'S/ água')], b.rede, 'CN');
    f.serie(c3, b.y, f.yN, [contatoFalha(p), LAMP('H3', cr.falha, 'Falha')], b.rede, 'CN');
    f.protecoes = [p.protecao === 'fus+rt' ? 'F1' : 'Q1', 'F21'];
    f.ops = [{ tipo: 'seletor', dev: 'S1', rot: 'S1 · Seletor', pos: [['M', 'Manual'], ['0', 'Desligado'], ['A', 'Automático']] },
      { tipo: 'liga', dev: 'rua', rot: 'Água da rua', sub: 'enche o reservatório inferior', inverso: true },
      { tipo: 'faixa', dev: 'consumo', rot: 'Consumo do prédio', min: 0, max: 100, passo: 10, unid: '%' },
      p.protecao === 'dm' ? { tipo: 'falha', dev: 'Q1', rot: 'Sobrecarga na bomba', sub: 'dispara Q1' } : { tipo: 'falha', dev: 'F7', rot: 'Sobrecarga na bomba', sub: 'dispara o relé térmico F7' }];
    if (p.protecao !== 'fus+rt') f.ops.push({ tipo: 'chave', dev: 'Q1', rot: 'Q1 · Disjuntor-motor', sub: 'liga / desliga a força' });
    f.estado = ['Q1', 'F1', 'S1', 'K1', 'M1', 'B1', 'B2', 'H1', 'H2', 'H3', 'F7'];
    f.explica = 'Em automático, a bomba liga quando o nível da caixa superior baixa (a boia superior B1 fecha) e desliga quando ela enche (B1 abre); a boia inferior B2 só deixa ligar com água na cisterna (proteção contra funcionamento a seco) e acende H2 quando falta água. ' +
      'Em manual, S1 liga a bomba direto (só com a proteção). As boias têm a histerese própria (contrapeso): a superior liga a 30 % e desliga a 90 %; a inferior libera acima de 30 % e bloqueia abaixo de 15 %.';
    f.fisica = 'bomba';
    return f;
  };

  C.iluminacao = function (p, d) {
    const f = novaFolha(p, d, { titulo: 'Iluminação por fotocélula e programador horário', sub: 'Contator K1 · 3 circuitos de ' + fmt(d.potLuz, 1) + ' kW · ' + d.Vfn + ' V F+N · seletor manual-0-automático' });
    const xs = [50, 62, 74], cr = cores(p);
    f.fases(xs, 24);
    let r = f.forca(xs, 24, [{ t: 'disj3', id: 'Q1', fun: 'Geral' }, { t: 'contator3', dev: 'K1', fun: 'Iluminação' }], ['L1', 'L2', 'L3']);
    const yq = r.y, xc = [50, 88, 124], yN = yq + 76;
    // um circuito por fase, cada um com o seu minidisjuntor, abertos em leque
    xs.forEach(function (x, i) {
      if (i) { f.fio(r.redes[i], [[x, yq], [x, yq + 4 * i], [xc[i], yq + 4 * i], [xc[i], yq + 14]]); f.ponto(r.redes[i], x, yq); }
      else f.fio(r.redes[i], [[x, yq], [x, yq + 14]]);
      f.el({ t: 'disj1', id: 'Q' + (i + 2), x: xc[i], y: yq + 14, h: 20, a: r.redes[i], b: 'l' + i, bornes: ['1', '2'], fun: d.qLuz + ' A', forca: true });
      f.fio('l' + i, [[xc[i], yq + 34], [xc[i], yq + 46]]);
      f.el({ t: 'luminaria', id: 'E' + (i + 1), x: xc[i], y: yq + 46, h: 16, a: 'l' + i, b: 'N', fun: 'Circ. ' + (i + 1), campo: 'X1' });
      f.fio('N', [[xc[i], yq + 62], [xc[i], yN]]);
      if (i < 2) f.ponto('N', xc[i], yN);
    });
    f.fio('N', [[xc[0], yN], [140, yN], [140, 17.5]]); f.texto(140, 15.5, 'N', 'rot', 'middle');
    const xa = 162, c0 = 186, c1 = 290;
    const b = comandoBase(f, xa, c1, [c0, c1]);
    f.serie(c0, b.y, f.yN, [
      { par: [[NA('S1', { op: 'seletor', pos: ['A'], fun: 'Auto', bornes: ['13', '14'] }), NA('B1', { op: 'luz', fun: 'Fotocél.', campo: 'X2', bornes: ['1', '4'] }),
        NA('P1', { op: 'relogio', fun: 'Program.', bornes: ['1', '4'] })],
        [NA('S1', { op: 'seletor', pos: ['M'], fun: 'Manual', bornes: ['23', '24'] })]], dx: 40 },
      BOB('K1')], b.rede, 'CN');
    f.serie(c1, b.y, f.yN, [NA('K1'), LAMP('H1', cr.liga, 'Acesa')], b.rede, 'CN');
    f.protecoes = ['Q1', 'F21'];
    f.ops = [{ tipo: 'seletor', dev: 'S1', rot: 'S1 · Seletor', pos: [['M', 'Manual'], ['0', 'Desligado'], ['A', 'Automático']] },
      { tipo: 'liga', dev: 'nublado', rot: 'Dia nublado / sombra', sub: 'a fotocélula vê menos luz' },
      { tipo: 'chave', dev: 'Q1', rot: 'Q1 · Disjuntor geral', sub: 'liga / desliga a força' }];
    f.estado = ['Q1', 'S1', 'K1', 'B1', 'P1', 'E1', 'E2', 'E3', 'H1'];
    f.explica = 'Em automático, a fotocélula B1 (relé fotoelétrico) fecha ao escurecer e o programador horário P1 limita o horário (liga ' + (p.progLiga || '17:30') + ', desliga ' + (p.progDesliga || '23:30') +
      '): os dois em série comandam o contator K1, que liga os três circuitos de iluminação (um por fase, com o seu disjuntor). Em manual, S1 liga direto. A fotocélula tem um retardo para não piscar com faróis e relâmpagos.';
    f.fisica = 'iluminacao';
    return f;
  };

  /** Número de cada fio de comando (como a numeração automática do QElectroTech): 1, 2, 3… na ordem do desenho. */
  function numerarFios(f) {
    const fixos = Object.assign({ CL: f.ff ? 'L1' : 'L1', CN: f.ff ? 'L2' : 'N', P24: '+24', M24: 'COM' }, f.fixos || {});
    const forca = {};
    f.els.forEach(function (e) { if (e.xs) [].concat(e.a || [], e.b || [], e.z || []).forEach(function (r) { forca[r] = true; }); });
    ['L1', 'L2', 'L3', 'N', 'PE', 'Y'].forEach(function (r) { forca[r] = true; });
    f.els.filter(function (e) { return e.forca; }).forEach(function (e) { forca[e.a] = forca[e.b] = true; });
    const nums = {};
    let n = 0;
    f.fios.forEach(function (w) {
      if (forca[w.rede] || nums[w.rede]) return;
      if (fixos[w.rede]) { nums[w.rede] = fixos[w.rede]; return; }
      n += 1; nums[w.rede] = String(n);
    });
    f.numFio = nums;
  }

  /** Bornes de campo (régua X2): os dispositivos fora do quadro (boias, pressostatos, termostato, fotocélula, ventiladores, válvula). */
  function bornes(f) {
    const reg = { X1: [], X2: [] };
    f.els.filter(function (e) { return e.t === 'borne'; }).forEach(function (e) { reg[e.regua].push({ borne: e.borne, fio: e.borne, destino: 'M1' }); });
    let k = 0;
    const porRede = {};
    const fio = function (r) { return f.numFio[r] || (/^_/.test(r) ? '—' : r); };
    f.els.filter(function (e) { return e.campo; }).forEach(function (e) {
      const id = e.id || e.dev;
      if (e.campo === 'X1') { reg.X1.push({ borne: String(reg.X1.length + 1), fio: fio(e.a), destino: id + ' ' + (e.bornes ? e.bornes[0] : '') }); return; }
      // dois dispositivos de campo em série dividem o borne do fio entre eles
      e.bX = [e.a, e.b].map(function (r, j) {
        if (porRede[r]) { porRede[r].destino += ' / ' + id + ' ' + (e.bornes ? e.bornes[j] : ''); porRede[r].comp = true; return porRede[r].borne; }
        k += 1;
        porRede[r] = { borne: String(k), fio: fio(r), destino: id + ' ' + (e.bornes ? e.bornes[j] : '') };
        reg.X2.push(porRede[r]);
        return String(k);
      });
    });
    PE_MOTOR(f, reg);
    return reg;
  }
  function PE_MOTOR(f, reg) { if (f.els.some(function (e) { return /motor[36]/.test(e.t); })) reg.X1.push({ borne: 'PE', fio: 'PE', destino: 'M1 (terra)' }); }

  /** Monta o modelo (folha) do projeto. */
  function montar(p) {
    p = Object.assign(novo(), p || {});
    const d = dimensionar(p);
    const f = (C[p.modelo] || C.direta)(p, d);
    f.modelo = p.modelo;
    numerarFios(f);
    f.regua = bornes(f);
    f.tempos = {};
    f.els.filter(function (e) { return e.t === 'bobina' && e.tempo; }).forEach(function (e) { f.tempos[e.dev] = e.tempo; });
    f.materiais = materiais(f, p, d);
    return f;
  }

  /* ------------------------------------------------------------------ materiais */
  function materiais(f, p, d) {
    const L = [];
    const add = function (ref, desc, qtd) { L.push({ ref: ref, desc: desc, qtd: String(qtd || 1) }); };
    const els = f.els;
    const tem = function (fn) { return els.some(fn); };
    const auxDe = function (dev) {
      const c = els.filter(function (e) { return e.t === 'contato' && e.dev === dev && !e.op; });
      return { na: c.filter(function (e) { return e.k === 'NA'; }).length, nf: c.filter(function (e) { return e.k === 'NF'; }).length };
    };
    const bob = d.Vc + ' Vca';
    const invS = f.modelo === 'inversor' ? d.invSel : null;
    els.filter(function (e) { return e.t === 'dm3' && invS; }).forEach(function (e) { add(e.id, 'Disjuntor-motor ' + (invS.marca === 'weg' ? 'WEG ' + invS.dj + ' (guia de instalação do CFW500, tabela 5)' : 'Schneider ' + invS.dj + ' (anexo SCCR do ATV320)') + ', ' + d.V + ' V, proteção de curto e seccionamento da entrada do inversor'); });
    els.filter(function (e) { return e.t === 'dm3' && !invS; }).forEach(function (e) { add(e.id, 'Disjuntor-motor tripolar, faixa ' + fmtFaixa(d.dm) + (e.soMag ? ' (proteção magnética; sobrecarga no relé térmico)' : ' (térmico ajustado em ' + fmt(d.In, 1) + ' A, magnético fixo)') + ', ' + d.V + ' V, com bloco auxiliar 1NA+1NF' + (tem(function (x) { return x.op === 'disparo'; }) ? ' e contato de sinalização de disparo' : '')); });
    els.filter(function (e) { return e.t === 'fus3' && !e.ar; }).forEach(function (e) { add('F1-F3', 'Fusível gL/gG ' + d.fus + ' A com base (NH ou Diazed), coordenação tipo 1 (protege a instalação)', 3); });
    els.filter(function (e) { return e.t === 'fus3' && e.ar; }).forEach(function () {
      if (f.modelo === 'soft' && d.softAR) add('F1-F3', 'Fusível ultrarrápido aR WEG ' + d.softAR[0] + ' (I²t do SCR ' + fmt(d.softAR[1], 0) + ' A²s; manual da SSW900, tabela 3.9) com base / seccionadora NH ' + d.softAR[0].replace(/^FNH(\d+)-.*/, '$1'), 3);
      else if (invS && invS.marca === 'weg') add('F1-F3', 'Fusível ultrarrápido aR WEG ' + invS.fusAR + ' (I²t do retificador ' + fmt(invS.i2t, 0) + ' A²s; guia de instalação do CFW500, tabela 5) com base / seccionadora NH ' + invS.fusAR.replace(/^FNH(\d+)-.*/, '$1'), 3);
      else add('F1-F3', 'Fusível ultrarrápido aR para semicondutores: escolher pelo I²t com o fabricante do fusível (a Schneider testou o ATV320 com fusível classe J ' + fmt(invS ? invS.classeJ : 0, 1) + ' A ou disjuntor ' + (invS ? invS.dj : '') + ')', 3);
    });
    els.filter(function (e) { return e.t === 'disj3'; }).forEach(function (e) { add(e.id, 'Disjuntor termomagnético tripolar ' + (e.id === 'Q2' ? d.qDegelo : f.modelo === 'iluminacao' ? Math.max(d.qLuz, 16) : acima(DISJ, 1.25 * d.In)) + ' A curva C, ' + d.V + ' V'); });
    els.filter(function (e) { return e.t === 'disj1' && e.forca; }).forEach(function (e) { add(e.id, 'Minidisjuntor unipolar ' + d.qLuz + ' A curva C'); });
    const ks = {};
    els.filter(function (e) { return e.t === 'contator3'; }).forEach(function (e) { ks[e.dev] = e; });
    Object.keys(ks).forEach(function (k) {
      const a = auxDe(k);
      const ie = f.modelo === 'estrela' ? (k === 'K3' ? d.kEst : d.kTri) : f.modelo === 'camara' && k === 'K2' ? d.kDegelo : f.modelo === 'iluminacao' ? d.kLuz : d.kLinha;
      add(k, 'Contator tripolar ' + ie + ' A (AC-3), bobina ' + bob + ', ' + Math.max(a.na, 1) + 'NA' + (a.nf ? '+' + a.nf + 'NF' : '') + ' auxiliares (' + (ks[k].fun || '') + ')');
    });
    els.filter(function (e) { return e.t === 'bobina' && !ks[e.dev] && !e.tempo; }).forEach(function (e) {
      const a = auxDe(e.dev);
      if (e.vcc) add(e.dev, 'Relé de interface 24 Vcc (borne / trilho DIN) com diodo de roda livre, ' + a.na + 'NA' + (a.nf ? '+' + a.nf + 'NF' : '') + ' — ' + (e.fun || '').toLowerCase());
      else add(e.dev, 'Contator auxiliar / relé ' + bob + ', ' + a.na + 'NA+' + a.nf + 'NF');
    });
    els.filter(function (e) { return e.t === 'bobina' && e.tempo; }).forEach(function (e) { add(e.dev, 'Relé de tempo ' + (e.tempo.tipo === 'on' ? 'com retardo na energização' : 'com retardo na desenergização') + ', ' + bob + ', ajuste em ' + e.tempo.t + ' s, contato reversor (15-16 / 15-18)'); });
    if (tem(function (e) { return e.t === 'termico3'; })) add('F7', 'Relé térmico de sobrecarga, faixa ' + fmtFaixa(d.rt) + ', ajuste em ' + fmt(d.rtAjuste, 1) + ' A, contatos 95-96 / 97-98');
    if (tem(function (e) { return e.t === 'soft3'; })) add('U1', 'Soft-starter WEG SSW900 ' + d.soft + ' A (≥ In × Fm = ' + fmt(d.In, 1) + ' × ' + fmt(d.fmSoft, 1) + ' = ' + fmt(d.In * d.fmSoft, 1) + ' A), ' + d.V + ' V, bypass interno, relés RL1 / RL2 / RL3, eletrônica 110–240 V~' + (d.soft >= 45 && d.soft <= 200 && cargaSoft(p).c11 === 2 ? '; kit de ventilação acima de 3 partidas/h' : ''));
    if (tem(function (e) { return e.t === 'inv3'; })) add('U1', invS.marca === 'weg'
      ? 'Inversor de frequência WEG ' + invS.modelo + ' (' + fmt(invS.In, 1) + ' A ≥ In ' + fmt(d.In, 1) + ' A), ' + d.V + ' V 3~, com módulo plug-in CFW500-IOS (4 DI, AI1, DO1 relé, DO2 transistor)'
      : 'Inversor de frequência Schneider Altivar Machine ' + invS.modelo + ' (' + fmt(invS.kW, 2) + ' kW, para o motor de ' + fmt(d.cv, 2) + ' cv / ' + fmt(d.kW, 2) + ' kW; confira In ≤ corrente do inversor no catálogo), ' + d.V + ' V 3~, bloco de controle LI1–LI6, AI1–AI3, R1, R2 e STO');
    if (tem(function (e) { return e.t === 'pot'; })) add('R1', 'Potenciômetro linear 10 kΩ com knob (' + (f.pid ? 'setpoint do PID' : 'referência de velocidade') + ': ' + (invS && invS.marca === 'schneider' ? '10V, AI1 e COM' : '+10 V, AI1 e GND') + ' do inversor)');
    els.filter(function (e) { return e.t === 'transmissor'; }).forEach(function (e) { add(e.id, processoPid(p).trans + ', saída 4–20 mA a 2 fios, alimentação 24 Vcc'); });
    if (tem(function (e) { return e.t === 'alim' && e.id === 'A1'; })) add('A1', 'Controlador digital de refrigeração com sensores de câmara e de evaporador, saídas compressor, degelo e ventilação, alimentação ' + bob);
    if (tem(function (e) { return e.t === 'resist3'; })) add('E1', 'Resistências de degelo ' + fmt(d.potDegelo, 1) + ' kW total, ligação em estrela ' + d.V + ' V');
    els.filter(function (e) { return e.t === 'motor1'; }).forEach(function (e) { add(e.id, 'Motor monofásico ' + (f.ff ? d.V : d.Vfn) + ' V do ' + String(e.fun || '').toLowerCase()); });
    els.filter(function (e) { return e.t === 'valvula'; }).forEach(function (e) { add(e.id, 'Válvula solenoide da linha de líquido, bobina ' + bob); });
    els.filter(function (e) { return e.t === 'luminaria'; }).forEach(function (e) { add(e.id, 'Circuito de iluminação ' + fmt(d.potLuz, 1) + ' kW (' + e.fun + ')'); });
    const vistos = {};
    els.filter(function (e) { return e.t === 'contato' && e.op; }).forEach(function (e) {
      const id = e.dev.split('.')[0];
      if (vistos[id + e.op]) return; vistos[id + e.op] = true;
      if (e.op === 'botao') add(id, 'Botão de impulso 22 mm, ' + (e.k === 'NF' ? '1NF (11-12), vermelho' : '1NA (13-14), verde') + ' — ' + (e.fun || ''));
      else if (e.op === 'emerg') add(id, 'Botão de emergência tipo cogumelo, giro para destravar, 1NF (11-12), vermelho com fundo amarelo (NBR 12100 / IEC 60947-5-5)');
      else if (e.op === 'seletor') add(id, 'Comutador / seletor 22 mm, posições ' + (f.ops.find(function (o) { return o.dev === id; }) || { pos: [] }).pos.map(function (q) { return q[0]; }).join('-') + ', 2NA');
      else if (e.op === 'chave') add(id, 'Comutador 2 posições 22 mm, 1NA (' + (e.fun || '') + ')');
      else if (e.op === 'press') add(id, 'Pressostato de ' + (e.alvo === 'P>' ? 'alta, desarme 24 bar, rearme manual' : f.modelo === 'pumpdown' ? 'baixa, liga 1,5 bar / desliga 0,5 bar, rearme automático' : 'baixa, desliga 0,8 bar / liga 1,6 bar, rearme automático') + ', contato reversor');
      else if (e.op === 'termostato') add(id, 'Termostato de ambiente (bulbo / digital) com contato reversor');
      else if (e.op === 'boia') add(id, 'Chave-boia de nível (' + (e.fun === 'Sup.' ? 'reservatório superior' : 'reservatório inferior / cisterna') + '), contato reversor 1-2 / 1-4');
      else if (e.op === 'luz') add(id, 'Relé fotoelétrico (fotocélula) ' + d.Vfn + ' V, contato NA');
      else if (e.op === 'relogio') add(id, 'Programador horário digital (trilho DIN), contato reversor');
    });
    const lamps = els.filter(function (e) { return e.t === 'lampada'; });
    lamps.forEach(function (e) { add(e.id, 'Sinaleiro LED 22 mm ' + bob + ', ' + e.cor + ' (' + e.fun + ')'); });
    add('F21', 'Fusível de comando ' + d.cmd.fus + ' A gL com base (ou minidisjuntor 2 A curva C)');
    if (p.modelo !== 'iluminacao') add('X1', 'Bornes de força ' + fmt(d.cabo, 1) + ' mm² (motor U1, V1, W1' + (p.modelo === 'estrela' ? ', U2, V2, W2' : '') + ' e PE)', f.regua.X1.length || 4);
    if (f.regua.X2.length) add('X2', 'Bornes de comando 2,5 mm² (dispositivos de campo)', f.regua.X2.length);
    if (p.modelo !== 'iluminacao') add('—', 'Cabo do motor: ' + (p.modelo === 'estrela' ? '2 × (3 × ' + fmt(d.cabo, 1) + ' mm²)' : '3 × ' + fmt(d.cabo, 1) + ' mm²') + ' + PE, cobre PVC 70 °C, B1 (Iz ≥ 1,25 × ' + (p.modelo === 'estrela' ? fmt(0.58 * d.In, 1) : fmt(d.In, 1)) + ' A)');
    add('—', 'Fiação de comando: cabo flexível ' + d.cmd.cabo + ' mm² 450/750 V com anilhas de identificação (numeração dos fios)');
    return L;
  }

  /* ------------------------------------------------------------------ simulação */
  function novoEstado(f) {
    const S = { press: {}, trava: {}, liga: {}, trip: {}, bob: {}, atu: {}, sel: {}, saida: {}, temp: {}, dev: {}, agora: 0, inter: true, log: [], vars: {}, falhas: {} };
    f.els.forEach(function (e) { if (/^(disj3|dm3|disj1)$/.test(e.t)) S.liga[e.id] = true; });
    (f.ops || []).forEach(function (o) { if (o.tipo === 'seletor') S.sel[o.dev] = o.pos[o.pos.length - 1][0]; });
    f.els.forEach(function (e) { if (e.t === 'soft3' || e.t === 'inv3') S.dev[e.id] = { p: 0, freq: 0, fs: 0, saida: false, run: false }; });
    if (f.modelo === 'inversor') { S.sel.S1 = ''; S.sel.S2 = ''; S.vars.R1 = 70; }
    if (FIS[f.fisica]) FIS[f.fisica].ini(S, f);
    return S;
  }
  function registrar(S, msg, alerta) {
    S.log.unshift({ t: S.agora, m: msg, a: !!alerta });
    if (S.log.length > 80) S.log.length = 80;
  }
  function atuado(f, S, e) {
    const op = e.op || '';
    if (op === 'botao') return !!S.press[e.dev];
    if (op === 'emerg') return !!S.trava[e.dev];
    if (op === 'seletor') return (e.pos || []).indexOf(S.sel[e.dev]) >= 0;
    if (op === 'chave') return S.sel[e.dev] === 'on';
    if (op === 'termico' || op === 'disparo') return !!S.trip[e.dev];
    if (op === 'auxq') return !!S.liga[e.dev] && !S.trip[e.dev];
    if (/^(press|boia|termostato|luz|relogio)$/.test(op)) return !!S.atu[e.dev];
    if (op === 'ctrl') return !!S.bob[e.dev.split('.')[0]] && !!S.saida[e.dev];
    if (op === 'rele') return !!S.saida[e.dev];
    if (op === 'tempo') {
      const tm = f.tempos[e.dev] || { tipo: 'on', t: 5 };
      const t0 = S.temp[e.dev];
      if (tm.tipo === 'on') return !!S.bob[e.dev] && t0 != null && S.agora - t0 >= tm.t - 1e-9;
      return !!S.bob[e.dev] || (t0 != null && S.agora - t0 < tm.t);
    }
    return !!S.bob[e.dev];
  }
  function conduz(f, S, e) {
    if (e.inter && !S.inter) return true;
    return e.k === 'NA' ? atuado(f, S, e) : !atuado(f, S, e);
  }
  const ligado = function (S, id) { return !!S.liga[id] && !S.trip[id]; };
  function ramos(f, S, abertos) {
    const out = [];
    f.els.forEach(function (e) {
      switch (e.t) {
        case 'fusivel': out.push({ a: e.a, b: e.b, on: !S.trip[e.id] && !abertos[e.id] }); break;
        case 'disj1': out.push({ a: e.a, b: e.b, on: ligado(S, e.id) && !abertos[e.id] }); break;
        case 'contato': out.push({ a: e.a, b: e.b, on: conduz(f, S, e) }); break;
        case 'disj3': case 'dm3': e.a.forEach(function (r, i) { out.push({ a: r, b: e.b[i], on: ligado(S, e.id) && !abertos[e.id] }); }); break;
        case 'fus3': e.a.forEach(function (r, i) { out.push({ a: r, b: e.b[i], on: !S.trip[e.id] && !abertos[e.id] }); }); break;
        case 'contator3': e.a.forEach(function (r, i) { out.push({ a: r, b: e.b[i], on: !!S.bob[e.dev] }); }); break;
        case 'termico3': e.a.forEach(function (r, i) { out.push({ a: r, b: e.b[i], on: true }); }); break;
        case 'soft3': case 'inv3': e.a.forEach(function (r, i) { out.push({ a: r, b: e.b[i], on: !!(S.dev[e.id] && S.dev[e.id].saida) }); }); break;
        case 'bobina': case 'lampada': case 'motor1': case 'alim': case 'entrada': case 'valvula': case 'luminaria': out.push({ a: e.a, b: e.b, carga: e }); break;
        case 'transmissor': out.push({ a: e.a, b: e.b, on: true }); break;
        case 'conector': e.bornes.forEach(function (b) {
          if (b.tipo === 'di' || b.tipo === 'ai') out.push({ a: b.rede, b: b.int, carga: b.carga || (b.carga = { t: 'entrada', id: b.id }) });
          else if (b.tipo === 'do') out.push({ a: b.rede, b: b.int, on: !!S.saida[b.id] });
        }); break;
        default: break;
      }
    });
    return out;
  }
  function potenciais(f, rs) {
    const adj = new Map();
    const lig = function (a, b) { if (!adj.has(a)) adj.set(a, []); adj.get(a).push(b); };
    rs.forEach(function (r) { if (!r.carga && r.on) { lig(r.a, r.b); lig(r.b, r.a); } });
    const pot = {}, comp = {};
    const marca = function (orig, fn) {
      const vis = new Set([orig]), fila = [orig];
      while (fila.length) {
        const x = fila.shift();
        fn(pot[x] || (pot[x] = { f: new Set(), n: false }));
        (adj.get(x) || []).forEach(function (y) { if (!vis.has(y)) { vis.add(y); fila.push(y); } });
      }
    };
    f.fontes.forEach(function (s) { marca(s.rede, function (pp) { if (s.n) pp.n = true; else pp.f.add(s.fase); }); });
    // componentes conexas (para a estrela do motor de 6 terminais)
    let idc = 0;
    adj.forEach(function (_, k) {
      if (comp[k] != null) return;
      idc += 1; const fila = [k]; comp[k] = idc;
      while (fila.length) { const x = fila.shift(); (adj.get(x) || []).forEach(function (y) { if (comp[y] == null) { comp[y] = idc; fila.push(y); } }); }
    });
    const curto = Object.keys(pot).filter(function (k) { return pot[k].f.size > 1 || (pot[k].f.size && pot[k].n); });
    return { pot: pot, comp: comp, curto: curto };
  }
  function energizada(pot, a, b) {
    const pa = pot[a], pb = pot[b];
    if (!pa || !pb) return false;
    if (pa.f.size && pb.n) return true;
    if (pb.f.size && pa.n) return true;
    if (pa.f.size === 1 && pb.f.size === 1 && Array.from(pa.f)[0] !== Array.from(pb.f)[0]) return true;
    return false;
  }
  const fase1 = function (pot, r) { const pp = pot[r]; return pp && pp.f.size === 1 && !pp.n ? Array.from(pp.f)[0] : null; };
  function estadoTri(P, e) {
    const fs = e.a.map(function (r) { return fase1(P.pot, r); });
    const vivas = fs.filter(function (v) { return v != null; });
    const dist = new Set(vivas).size;
    if (e.t === 'motor6') {
      const zs = e.z.map(function (r) { return fase1(P.pot, r); });
      if (vivas.length === 3 && dist === 3) {
        const cz = e.z.map(function (r) { return P.comp[r]; });
        if (zs.every(function (v) { return v == null; }) && cz[0] != null && cz[0] === cz[1] && cz[1] === cz[2]) return { gira: true, sentido: sent(fs), ligacao: 'Y' };
        if (zs.every(function (v, i) { return v != null && v !== fs[i]; }) && new Set(zs).size === 3) return { gira: true, sentido: sent(fs), ligacao: 'Δ' };
        return { gira: false, falta: true };
      }
      return { gira: false, falta: vivas.length > 0 };
    }
    if (vivas.length === 3 && dist === 3) return { gira: true, sentido: sent(fs) };
    return { gira: false, falta: vivas.length > 0 && vivas.length < 3 };
  }
  function sent(fs) { return (fs[1] - fs[0] + 3) % 3 === 1 && (fs[2] - fs[1] + 3) % 3 === 1 ? 'h' : 'a'; }

  /** Resolve o circuito: potenciais pelos contatos fechados, curto-circuito (dispara a proteção) e as bobinas uma a uma até estabilizar. */
  function resolver(f, S) {
    for (let it = 0; it < 60; it++) {
      const rs = ramos(f, S, {});
      const P = potenciais(f, rs);
      if (P.curto.length) {
        let ok = false;
        for (let i = 0; i < f.protecoes.length; i++) {
          const id = f.protecoes[i];
          const ab = {}; ab[id] = true;
          const fechado = id in S.liga ? ligado(S, id) : !S.trip[id];
          if (fechado && !potenciais(f, ramos(f, S, ab)).curto.length) {
            S.trip[id] = true; ok = true;
            registrar(S, 'Curto-circuito ' + (P.curto.some(function (k) { return P.pot[k].f.size > 1; }) ? 'entre fases' : 'fase-neutro') + ': ' + id + ' ' + (/^F/.test(id) ? 'queimou' : 'desarmou') + '.', true);
            break;
          }
        }
        if (!ok) { f.protecoes.forEach(function (id) { S.trip[id] = true; }); registrar(S, 'Curto-circuito: proteções desarmadas.', true); }
        continue;
      }
      let mudou = false;
      for (let i = 0; i < rs.length; i++) {
        const r = rs[i];
        if (!r.carga) continue;
        const e = r.carga;
        if (!/^(bobina|alim|entrada|valvula)$/.test(e.t)) continue;
        const id = e.dev || e.id;
        const on = energizada(P.pot, r.a, r.b);
        if (!!S.bob[id] !== on) {
          S.bob[id] = on; mudou = true;
          if (f.tempos[id]) S.temp[id] = S.agora;
          registrar(S, (e.t === 'bobina' ? id + (on ? ' energizado (A1-A2).' : ' desenergizado.') : e.t === 'alim' ? (e.fun === 'Eletrônica' ? 'Eletrônica de ' + id + (on ? ' alimentada (Control Supply).' : ' sem alimentação.') : 'Controlador ' + id + (on ? ' alimentado.' : ' sem alimentação.')) :
            e.t === 'valvula' ? 'Válvula ' + id + (on ? ' aberta (bobina energizada).' : ' fechada.') : 'Entrada ' + id + (on ? ' acionada.' : ' desacionada.')), e.t === 'alim' && !on);
          break;
        }
      }
      if (mudou) continue;
      const energ = {};
      rs.forEach(function (r) { if (r.carga) energ[r.carga.id || r.carga.dev] = energizada(P.pot, r.a, r.b); });
      const tri = {};
      f.els.filter(function (e) { return /^(motor3|motor6|resist3)$/.test(e.t); }).forEach(function (e) { tri[e.id] = estadoTri(P, e); });
      return { pot: P.pot, energ: energ, tri: tri };
    }
    registrar(S, 'O circuito não estabilizou (oscilação).', true);
    return { pot: {}, energ: {}, tri: {} };
  }
  /** Temporizadores ainda contando? (para o laço da tela pedir passos) */
  function contando(f, S) {
    return Object.keys(f.tempos).some(function (k) {
      const t0 = S.temp[k]; if (t0 == null) return false;
      const dt = S.agora - t0, tm = f.tempos[k];
      return (tm.tipo === 'on' ? S.bob[k] : !S.bob[k]) && dt < tm.t;
    });
  }
  /** Avança a simulação dt segundos (temporizadores, dispositivos e a física do modelo) e devolve o novo resultado. */
  function passo(f, S, dt) {
    S.agora += dt;
    let R = resolver(f, S);
    dispositivos(f, S, R, dt);
    if (FIS[f.fisica]) FIS[f.fisica].passo(S, f, R, dt);
    R = resolver(f, S);
    return R;
  }
  /** Torque de carga no eixo (% do nominal) na frequência fz: constante (V/f linear e vetorial) ou quadrático (curva quadrática e PID de bomba / ventilador). */
  function cargaEixo(f, S, fz) {
    if (f.pid) return 100 * Math.pow(fz / 60, 2);
    const L = num(S.vars.carga, 60);
    return controleInv(f.p) === 'quadratica' ? L * Math.pow(fz / 60, 2) : L;
  }
  /**
   * Soft-starter e inversor: comando pelas entradas digitais (2 fios = nível; 3 fios = pulso de partida com o selo interno, enquanto a
   * entrada de parada NF estiver fechada), reset de falha pela DI, rampas e saídas (relés / transistor).
   */
  function dispositivos(f, S, R, dt) {
    const m = f.dis || {};
    f.els.filter(function (e) { return e.t === 'soft3' || e.t === 'inv3'; }).forEach(function (e) {
      const D = S.dev[e.id] || (S.dev[e.id] = { p: 0, freq: 0, fs: 0, saida: false, run: false });
      const rede = e.a.every(function (r) { return R.pot[r] && R.pot[r].f.size === 1; });
      // a eletrônica da soft-starter tem alimentação própria (Control Supply); a do inversor vem do barramento CC
      const eletr = e.t === 'soft3' ? !!R.energ[e.id] : rede;
      const di = function (n) { return !!n && eletr && !!R.energ[e.id + '.DI' + n]; };
      if (S.falhas[e.id] && di(m.reset)) { S.falhas[e.id] = false; registrar(S, e.id + ': falha resetada pela DI' + m.reset + '.'); }
      const antes = !!D.run;
      if (!eletr || S.falhas[e.id]) D.run = false;
      else if (m.stop || m.desliga) {                                                                                          // 3 fios
        if (!di(m.stop || m.desliga)) D.run = false;
        else if (di(m.start || m.liga)) { D.run = true; D.rev = false; }
        else if (di(m.ligarev)) { D.run = true; D.rev = true; }
      } else { D.run = di(m.gira) || di(m.girarev); if (m.girarev) D.rev = !di(m.gira) && di(m.girarev); }                   // 2 fios
      if (m.sentido) D.rev = di(m.sentido);
      if (D.run !== antes && eletr && !S.falhas[e.id]) registrar(S, e.id + (D.run ? ': comando de partida pela DI' + (m.start || m.liga || m.gira) + (m.stop || m.desliga ? ' (selo interno, 3 fios).' : ' (2 fios).') : ': comando de parada.'));
      if (e.t === 'soft3') {
        const T = Math.max(0.1, num(f.p.rampa, 10)), Tp = num(f.p.paradaSoft, 0), ini = num(f.p.tensaoIni, 30) / 100;
        const lim = cargaSoft(f.p).c11 === 2, ok = D.run && rede && !S.falhas[e.id];
        if (ok && lim) {
          // limite de corrente: a corrente fica em C1.7 até a carga acelerar; se passar de C1.3, falha F062 (excesso de tempo de partida)
          const ta = tempoAcel(f.p);
          D.tp = (D.tp || 0) + dt; D.parando = false;
          if (D.p < 1) {
            D.p = isFinite(ta) ? Math.min(1, D.p + dt / ta) : 0;
            D.i = f.p.kickStart && D.tp <= 0.5 ? 500 : num(f.p.limCorrente, 300);
            if (D.p < 1 && D.tp > T) {
              S.falhas[e.id] = true; D.run = false; D.p = 0; D.i = 0; D.tp = 0;
              registrar(S, e.id + ': F062 — excesso de tempo de partida: a carga não acelerou em ' + fmt(T, 0) + ' s com ' + num(f.p.limCorrente, 300) + ' % In (aumente C1.7 ou C1.3).', true);
            }
          } else D.i = 100;
        } else if (ok) { D.p = Math.min(1, D.p + dt / T); D.parando = false; }
        else if (!D.run && D.p > 0 && Tp > 0 && rede && eletr && !S.falhas[e.id] && (D.parando || antes)) { D.parando = true; D.p = Math.max(0, D.p - dt / Tp); if (!D.p) D.parando = false; }
        else { D.p = 0; D.parando = false; }
        if (!ok) { D.tp = 0; if (!D.parando) D.i = 0; }
        D.saida = D.p > 0 || (D.run && rede);
        D.v = D.saida ? Math.round(100 * (ini + (1 - ini) * D.p)) : 0;
        const run = D.run || !!D.parando;
        if (!!S.saida[e.id + '.RUN'] !== run) { S.saida[e.id + '.RUN'] = run; registrar(S, e.id + (run ? ': RL1 (funcionamento) fechou — liga K1.' : ': RL1 abriu — K1 cai.')); }
        const fim = D.run && D.p >= 1 - 1e-9;
        if (!!S.saida[e.id + '.FIM'] !== fim) { S.saida[e.id + '.FIM'] = fim; if (fim) registrar(S, e.id + ': tensão plena — RL2 fechou, bypass interno.'); }
      } else {
        const fmax = num(f.p.fmax, 60), fmin = num(f.p.fmin, 3);
        // referência: PID (calculada pela física do processo; 0 no modo dormir) ou o potenciômetro na AI1
        const ref = f.pid ? (S.vars.dorme ? 0 : Math.min(fmax, Math.max(fmin, num(S.vars.refPid, fmin)))) : Math.min(fmax, Math.max(fmin, fmax * num(S.vars.R1, 70) / 100));
        const sentido = D.rev ? -1 : 1;
        const alvo = D.run ? sentido * ref : 0;
        const acc = fmax / Math.max(0.1, num(f.p.rampa, 10)), dec = fmax / Math.max(0.1, num(f.p.desacel, 10));
        if (!rede || S.falhas[e.id]) { D.fs = 0; D.lim = false; }   // sem rede ou em falha: o motor para por inércia
        else if (D.fs !== alvo) {
          const acelera = Math.abs(alvo) > Math.abs(D.fs) && (D.fs === 0 || Math.sign(alvo) === Math.sign(D.fs));
          // limitação de corrente: com torque de carga acima do disponível nesta frequência, a rampa de aceleração fica retida
          const L = cargaEixo(f, S, Math.abs(D.fs) + 1);
          const limita = acelera && L > capTorque(f.p, Math.abs(D.fs) + 0.5);
          if (limita && !D.lim) registrar(S, e.id + ': corrente no limite — torque de carga ' + Math.round(L) + ' % maior que o disponível em ' + fmt(Math.abs(D.fs), 1) + ' Hz (' + (controleInv(f.p) === 'quadratica' ? 'a curva quadrática não serve para torque constante' : 'aumente o boost ou use o controle vetorial') + ').', true);
          D.lim = limita;
          const passo = (acelera ? acc : dec) * dt;
          if (!limita) D.fs = Math.abs(alvo - D.fs) <= passo ? alvo : D.fs + Math.sign(alvo - D.fs) * passo;
        } else D.lim = false;
        D.freq = Math.abs(D.fs);
        if (D.freq > 0.05) D.sentido = D.fs < 0 ? 'a' : 'h';
        D.saida = D.freq > 0.05;
        if (!!S.saida[e.id + '.RUN'] !== D.saida) { S.saida[e.id + '.RUN'] = D.saida; registrar(S, e.id + (D.saida ? ': saída ativa — DO1 (Run) fechou.' : ': parado — DO1 abriu.')); }
      }
      S.saida[e.id + '.FALHA'] = !!S.falhas[e.id];
      // ATV320: R1 (FLT) fica energizado sem falha; o NF R1B–R1C fecha na falha ou com o inversor desligado
      if (e.t === 'inv3' && e.sch) S.saida[e.id + '.R1'] = eletr && !S.falhas[e.id];
      S.saida[e.id + '.DO2'] = !!S.falhas[e.id] && eletr;
    });
  }
  /** Depois de uma ação na tela: resolve, deixa os dispositivos reagirem (sem avançar o tempo) e resolve de novo. */
  function reagir(f, S) {
    let R = resolver(f, S);
    if (Object.keys(S.dev).length) { dispositivos(f, S, R, 0); R = resolver(f, S); }
    return R;
  }

  /* ------------------------------------------------------------------ física dos modelos */
  const FIS = {};
  const hhmm = function (s) { s = Math.floor(s) % 86400; return String(Math.floor(s / 3600)).padStart(2, '0') + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0'); };
  function pressoes(S, V, comp, vCond, dt) {
    const paAlvo = comp ? (vCond ? 15 : 30) : 9;
    V.Pa += (paAlvo - V.Pa) * Math.min(1, dt / (comp && !vCond ? 200 : 40));
    if (!S.atu.B1 && V.Pa >= 24) { S.atu.B1 = true; registrar(S, 'Pressão de alta ' + V.Pa.toFixed(1) + ' bar: B1 desarmou (rearme manual).', true); }
  }
  FIS.camara = {
    ini: function (S, f) {
      const sp = f.p.camara === 'congelados' ? -18 : 0;
      Object.assign(S.vars, { T: sp + 5, T2: sp + 3, Pa: 9, Pb: 4.5, etapa: 'refrig', tEt: 0, intervalo: 4 * 3600, proxDeg: 4 * 3600, relogio: 6 * 3600, sp: sp, dif: 2, comp: false, retVent: false, vel: 60 });
    },
    passo: function (S, f, R, dt) {
      const V = S.vars, natural = f.p.degelo === 'natural';
      const ctrl = !!S.bob.A1, antes = V.etapa;
      if (ctrl) {
        V.proxDeg -= dt;
        if (V.etapa === 'refrig') {
          if (!V.comp && V.T >= V.sp + V.dif) V.comp = true;
          if (V.comp && V.T <= V.sp) V.comp = false;
          if (V.retVent && V.T2 <= V.sp - 2) V.retVent = false;
          S.saida = Object.assign(S.saida, { 'A1.COMP': V.comp, 'A1.DEG': false, 'A1.VENT': !V.retVent });
          if (V.proxDeg <= 0) { V.etapa = 'degelo'; V.tEt = 0; V.comp = false; }
        } else if (V.etapa === 'degelo') {
          V.tEt += dt;
          S.saida = Object.assign(S.saida, { 'A1.COMP': false, 'A1.DEG': !natural, 'A1.VENT': natural });
          if ((!natural && V.T2 >= 10) || V.tEt >= (natural ? 25 : 30) * 60) { V.etapa = 'drenagem'; V.tEt = 0; registrar(S, 'Fim do degelo (evaporador ' + V.T2.toFixed(1) + ' °C).'); }
        } else {
          V.tEt += dt;
          S.saida = Object.assign(S.saida, { 'A1.COMP': false, 'A1.DEG': false, 'A1.VENT': false });
          if (V.tEt >= 3 * 60) { V.etapa = 'refrig'; V.tEt = 0; V.proxDeg = V.intervalo; V.retVent = true; }
        }
      } else S.saida = Object.assign(S.saida, { 'A1.COMP': false, 'A1.DEG': false, 'A1.VENT': false });
      if (antes !== V.etapa) registrar(S, { refrig: 'Volta à refrigeração (ventiladores aguardam o evaporador esfriar).', degelo: 'Início do degelo' + (natural ? ' natural (compressor parado, ventiladores ligados).' : ': K2 liga as resistências.'), drenagem: 'Drenagem: tudo parado por 3 min.' }[V.etapa]);
      const comp = !!(R.tri.M1 && R.tri.M1.gira), heat = !!(R.tri.E1 && R.tri.E1.gira);
      const vEvap = !!R.energ.M2, vCond = !!R.energ.M3 && !S.falhas.falhaCond;
      let resta = dt;
      while (resta > 0) {
        const h = Math.min(2, resta); resta -= h;
        const perda = (32 - V.T) / 9000 * (S.falhas.porta ? 4 : 1);
        const frio = comp ? 0.0095 * (S.falhas.falhaGas ? 0.25 : 1) * (vEvap ? 1 : 0.35) : 0;
        V.T += (perda - frio + (heat ? 0.0005 : 0)) * h;
        const alvo2 = comp ? V.T - (S.falhas.falhaGas ? 4 : 10) : V.T;
        V.T2 += ((alvo2 - V.T2) / 150 + (heat ? 0.05 : 0) + (natural && V.etapa === 'degelo' && vEvap ? 0.004 : 0)) * h;
        pressoes(S, V, comp, vCond, h);
        const pbAlvo = comp ? (S.falhas.falhaGas ? 0.3 : 1.9) : (S.falhas.falhaGas ? 2.2 : 4.5);
        V.Pb += (pbAlvo - V.Pb) * Math.min(1, h / 50);
        V.relogio += h;
      }
      if (!S.atu.B2 && V.Pb <= 0.8) { S.atu.B2 = true; registrar(S, 'Pressão de baixa ' + V.Pb.toFixed(2) + ' bar: B2 abriu.', true); }
      if (S.atu.B2 && V.Pb >= 1.6) { S.atu.B2 = false; registrar(S, 'Pressão de baixa ' + V.Pb.toFixed(2) + ' bar: B2 fechou.'); }
    },
    medidas: function (S) {
      const V = S.vars, tmin = V.sp - 25, tmax = V.sp + 20;
      return [{ rot: 'Câmara (S1)', v: V.T, u: '°C', nd: 1, min: tmin, max: tmax, lim: [V.sp, V.sp + V.dif] }, { rot: 'Evaporador (S2)', v: V.T2, u: '°C', nd: 1, min: tmin, max: tmax, lim: [10] },
        { rot: 'Pressão de alta', v: V.Pa, u: 'bar', nd: 1, min: 0, max: 32, lim: [24] }, { rot: 'Pressão de baixa', v: V.Pb, u: 'bar', nd: 2, min: 0, max: 6, lim: [0.8, 1.6] }];
    },
    visor: function (S) {
      const V = S.vars, prox = Math.max(0, V.proxDeg);
      return { valor: S.bob.A1 ? (Math.abs(V.T) < 0.05 ? 0 : V.T).toFixed(1) : '----', unid: '°C', leds: [['COMP', S.bob.A1 && S.saida['A1.COMP'], 'v'], ['DEG', S.bob.A1 && S.saida['A1.DEG']], ['VENT', S.bob.A1 && S.saida['A1.VENT'], 'v'], ['ALM', !!(S.trip.F7 || S.trip.Q1 || S.atu.B1 || S.atu.B2)]],
        linha: S.bob.A1 ? 'Etapa: ' + { refrig: 'Refrigeração', degelo: 'Degelo', drenagem: 'Drenagem' }[V.etapa] + (V.etapa === 'refrig' ? ' · próximo degelo em ' + Math.floor(prox / 3600) + 'h' + String(Math.floor(prox / 60) % 60).padStart(2, '0') : '') + ' · ' + hhmm(V.relogio) : 'Sem alimentação' };
    },
    acao: function (S, dev) { if (dev === 'forcarDegelo' && S.vars.etapa === 'refrig') { S.vars.proxDeg = 0; registrar(S, 'Degelo forçado pelo operador.'); } }
  };
  FIS.pumpdown = {
    ini: function (S, f) { Object.assign(S.vars, { T: 5, T2: 3, Pa: 9, Pb: 0.3, sp: f.p.camara === 'congelados' ? -18 : 0, dif: 2, relogio: 6 * 3600, vel: 60 }); if (f.p.camara === 'congelados') S.vars.T = -13; },
    passo: function (S, f, R, dt) {
      const V = S.vars;
      if (!S.atu.B3 && V.T >= V.sp + V.dif) { S.atu.B3 = true; registrar(S, 'Termostato B3 fechou (' + V.T.toFixed(1) + ' °C): abre a solenoide.'); }
      if (S.atu.B3 && V.T <= V.sp) { S.atu.B3 = false; registrar(S, 'Termostato B3 abriu (' + V.T.toFixed(1) + ' °C): fecha a solenoide e recolhe o gás.'); }
      const comp = !!(R.tri.M1 && R.tri.M1.gira), valv = !!R.energ.YV1 || !!S.falhas.vazaValvula;
      const vEvap = !!R.energ.M2, vCond = !!R.energ.M3 && !S.falhas.falhaCond;
      let resta = dt;
      while (resta > 0) {
        const h = Math.min(2, resta); resta -= h;
        const perda = (32 - V.T) / 9000 * (S.falhas.porta ? 4 : 1);
        const frio = comp && valv ? 0.0095 * (vEvap ? 1 : 0.35) : 0;
        V.T += (perda - frio) * h;
        V.T2 += (((comp && valv ? V.T - 10 : V.T) - V.T2) / 150) * h;
        pressoes(S, V, comp, vCond, h);
        const pbAlvo = comp ? (valv ? (S.falhas.vazaValvula && !R.energ.YV1 ? 1.0 : 1.9) : 0.2) : (valv ? 3.5 : V.Pb + 0.02);
        V.Pb += (pbAlvo - V.Pb) * Math.min(1, h / (comp && !valv ? 25 : 60));
        V.relogio += h;
      }
      if (!S.atu.B2 && V.Pb >= 1.5) { S.atu.B2 = true; registrar(S, 'Sucção ' + V.Pb.toFixed(2) + ' bar: B2 fechou (liga o compressor).'); }
      if (S.atu.B2 && V.Pb <= 0.5) { S.atu.B2 = false; registrar(S, 'Sucção ' + V.Pb.toFixed(2) + ' bar: B2 abriu (fim do recolhimento).'); }
    },
    medidas: function (S) {
      const V = S.vars, tmin = V.sp - 25, tmax = V.sp + 20;
      return [{ rot: 'Câmara', v: V.T, u: '°C', nd: 1, min: tmin, max: tmax, lim: [V.sp, V.sp + V.dif] }, { rot: 'Pressão de alta', v: V.Pa, u: 'bar', nd: 1, min: 0, max: 32, lim: [24] },
        { rot: 'Pressão de sucção', v: V.Pb, u: 'bar', nd: 2, min: 0, max: 6, lim: [0.5, 1.5] }];
    },
    visor: function (S) { const V = S.vars; return { valor: V.T.toFixed(1), unid: '°C', leds: [['SOL', !!S.bob.YV1, 'v'], ['COMP', !!S.bob.K1, 'v'], ['ALM', !!(S.trip.F7 || S.trip.Q1 || S.atu.B1)]], linha: 'Termostato ' + (S.atu.B3 ? 'pedindo frio' : 'satisfeito') + ' · ' + hhmm(V.relogio) }; }
  };
  FIS.condensadora = {
    ini: function (S) { Object.assign(S.vars, { T: 27, Pa: 9, Pb: 4.5, sp: 23, dif: 1.5, relogio: 13 * 3600, vel: 10 }); S.sel.S1 = 'R'; },
    passo: function (S, f, R, dt) {
      const V = S.vars;
      if (!S.atu.B3 && V.T >= V.sp + V.dif) { S.atu.B3 = true; registrar(S, 'Termostato B3 fechou (' + V.T.toFixed(1) + ' °C).'); }
      if (S.atu.B3 && V.T <= V.sp) { S.atu.B3 = false; registrar(S, 'Termostato B3 abriu (' + V.T.toFixed(1) + ' °C).'); }
      const comp = !!(R.tri.M1 && R.tri.M1.gira), vEvap = !!R.energ.M3, vCond = !!R.energ.M2 && !S.falhas.falhaCond;
      let resta = dt;
      while (resta > 0) {
        const h = Math.min(2, resta); resta -= h;
        V.T += ((34 - V.T) / 2400 * (S.falhas.porta ? 3 : 1) - (comp ? (vEvap ? 0.006 : 0.002) : 0)) * h;
        pressoes(S, V, comp, vCond, h);
        V.Pb += ((comp ? 4.8 : 8) - V.Pb) * Math.min(1, h / 40);
        V.relogio += h;
      }
    },
    medidas: function (S) { const V = S.vars; return [{ rot: 'Ambiente', v: V.T, u: '°C', nd: 1, min: 15, max: 36, lim: [V.sp, V.sp + V.dif] }, { rot: 'Pressão de alta', v: V.Pa, u: 'bar', nd: 1, min: 0, max: 32, lim: [24] }, { rot: 'Pressão de baixa', v: V.Pb, u: 'bar', nd: 1, min: 0, max: 10, lim: [] }]; },
    visor: function (S, f) {
      const V = S.vars, t0 = S.temp.KT1, tm = f.tempos.KT1;
      const falta = S.bob.KT1 && t0 != null && tm ? Math.max(0, tm.t - (S.agora - t0)) : 0;
      return { valor: V.T.toFixed(1), unid: '°C', leds: [['VENT', !!S.bob.K2, 'v'], ['TEMP', !!S.bob.KT1 && falta > 0], ['COMP', !!S.bob.K1, 'v']], linha: (falta > 0 ? 'Retardo: libera o compressor em ' + Math.ceil(falta) + ' s' : 'Termostato ' + (S.atu.B3 ? 'pedindo frio' : 'satisfeito')) + ' · ' + hhmm(V.relogio) };
    }
  };
  FIS.bomba = {
    ini: function (S, f) { Object.assign(S.vars, { sup: 45, inf: 70, consumo: 40, relogio: 7 * 3600, vel: f && f.modelo === 'soft' ? 10 : 60 }); S.falhas.rua = true; S.sel.S1 = 'A'; S.atu.B2 = true; },
    passo: function (S, f, R, dt) {
      const V = S.vars, bomba = !!(R.tri.M1 && R.tri.M1.gira);
      const seco = V.inf <= 0.5;
      // soft-starter: a subcorrente (C5.2.1, 40 % abaixo de In por 5 s) desarma a bomba girando a seco (F065)
      if (f.modelo === 'soft') {
        if (bomba && seco && !S.falhas.U1) {
          V.tSeco = (V.tSeco || 0) + dt;
          if (V.tSeco >= 5) { S.falhas.U1 = true; V.tSeco = 0; registrar(S, 'U1: F065 — subcorrente: a bomba girou a seco por 5 s (C5.2.1); RL3 acende H3.', true); }
        } else V.tSeco = 0;
      }
      V.sup += ((bomba && !seco ? 0.05 : 0) - 0.00045 * num(V.consumo, 40)) * dt;
      V.inf += ((S.falhas.rua ? 0.012 : 0) - (bomba ? 0.03 : 0)) * dt;
      V.sup = Math.max(0, Math.min(100, V.sup)); V.inf = Math.max(0, Math.min(100, V.inf));
      V.relogio += dt;
      // boia superior: NF abre com o nível alto (90 %), fecha com o nível baixo (30 %)
      if (!S.atu.B1 && V.sup >= 90) { S.atu.B1 = true; registrar(S, 'Caixa superior cheia (' + V.sup.toFixed(0) + ' %): boia B1 abriu.'); }
      if (S.atu.B1 && V.sup <= 30) { S.atu.B1 = false; registrar(S, 'Caixa superior a ' + V.sup.toFixed(0) + ' %: boia B1 fechou.'); }
      // boia inferior: NA fecha com água (acima de 30 %), abre sem água (abaixo de 15 %)
      if (!S.atu.B2 && V.inf >= 30) { S.atu.B2 = true; registrar(S, 'Cisterna com água (' + V.inf.toFixed(0) + ' %): boia B2 liberou.'); }
      if (S.atu.B2 && V.inf <= 15) { S.atu.B2 = false; registrar(S, 'Cisterna baixa (' + V.inf.toFixed(0) + ' %): boia B2 bloqueou a bomba.', true); }
    },
    medidas: function (S) { const V = S.vars; return [{ rot: 'Caixa superior', v: V.sup, u: '%', nd: 0, min: 0, max: 100, lim: [30, 90] }, { rot: 'Cisterna (inferior)', v: V.inf, u: '%', nd: 0, min: 0, max: 100, lim: [15, 30] }]; },
    visor: null
  };
  FIS.iluminacao = {
    ini: function (S, f) { Object.assign(S.vars, { relogio: 16 * 3600, vel: 600, liga: hm(f.p.progLiga || '17:30'), desliga: hm(f.p.progDesliga || '23:30') }); S.sel.S1 = 'A'; },
    passo: function (S, f, R, dt) {
      const V = S.vars;
      V.relogio = (V.relogio + dt) % 86400;
      const h = V.relogio / 3600;
      const luz = Math.max(0, Math.sin((h - 6) / 12 * Math.PI)) * (S.falhas.nublado ? 0.35 : 1);
      V.lux = luz * 1000;
      if (!S.atu.B1 && V.lux < 20) { S.atu.B1 = true; registrar(S, 'Escureceu (' + V.lux.toFixed(0) + ' lx): a fotocélula B1 fechou.'); }
      if (S.atu.B1 && V.lux > 60) { S.atu.B1 = false; registrar(S, 'Clareou (' + V.lux.toFixed(0) + ' lx): a fotocélula B1 abriu.'); }
      const dentro = V.liga < V.desliga ? V.relogio >= V.liga && V.relogio < V.desliga : V.relogio >= V.liga || V.relogio < V.desliga;
      if (!!S.atu.P1 !== dentro) { S.atu.P1 = dentro; registrar(S, 'Programador P1 ' + (dentro ? 'ligou' : 'desligou') + ' (' + hhmm(V.relogio) + ').'); }
    },
    medidas: function (S) { const V = S.vars; return [{ rot: 'Iluminância', v: V.lux || 0, u: 'lx', nd: 0, min: 0, max: 1000, lim: [20, 60] }]; },
    visor: function (S) { const V = S.vars; return { valor: hhmm(V.relogio), unid: 'h', leds: [['FOTO', !!S.atu.B1, 'v'], ['PROG', !!S.atu.P1, 'v'], ['K1', !!S.bob.K1, 'v']], linha: 'Programador: liga ' + hhmm(V.liga) + ', desliga ' + hhmm(V.desliga) }; }
  };
  /** Rotação real do motor de 4 polos (rpm): síncrona × (1 − escorregamento); no vetorial o escorregamento é compensado. */
  function rotacaoReal(f, S, fz) {
    const s = (controleInv(f.p) === 'vetorial' ? 0.002 : 0.033) * Math.min(150, cargaEixo(f, S, fz)) / 100;
    return fz * 30 * (1 - s);
  }
  FIS.inversor = {
    ini: function (S) { if (S.vars.carga == null) S.vars.carga = 60; },
    passo: function () {},
    medidas: function (S, f) {
      const D = S.dev.U1 || { freq: 0 }, fmax = num(f && f.p.fmax, 60);
      const Vn = (TENSOES[f && f.p.tensao] || TENSOES['380']).ff, vet = controleInv(f && f.p) === 'vetorial';
      const Vs = D.freq > 0.05 ? Vn * (vet ? tensaoVf(Object.assign({}, f.p, { curvaVf: 'linear' }), D.freq) : tensaoVf(f && f.p, D.freq)) / 100 : 0;
      return [{ rot: 'Frequência', v: D.freq, u: 'Hz', nd: 1, min: 0, max: fmax, lim: [] }, { rot: 'Rotação real (4 polos, com escorregamento)', v: D.freq > 0.05 ? rotacaoReal(f, S, D.freq) : 0, u: 'rpm', nd: 0, min: 0, max: fmax * 30, lim: [] },
        { rot: 'Tensão de saída (' + (vet ? 'vetorial' : 'V/f ' + (controleInv(f.p) === 'quadratica' ? 'quadr.' : 'linear')) + ')', v: Vs, u: 'V', nd: 0, min: 0, max: Vn, lim: [] },
        { rot: 'Torque disponível nesta frequência', v: capTorque(f.p, D.freq), u: '%', nd: 0, min: 0, max: 160, lim: [cargaEixo(f, S, Math.max(D.freq, 0.5))] }];
    },
    visor: function (S, f) {
      const D = S.dev.U1 || { freq: 0 }, fmax = num(f && f.p.fmax, 60), fmin = num(f && f.p.fmin, 3);
      const ref = Math.min(fmax, Math.max(fmin, fmax * num(S.vars.R1, 70) / 100));
      return { valor: D.freq.toFixed(1), unid: 'Hz', leds: [['RUN', !!D.saida, 'v'], ['REV', D.sentido === 'a' && !!D.saida], ['LIM', !!D.lim], ['FLT', !!S.falhas.U1]],
        linha: (D.lim ? 'Corrente no limite' : D.saida ? (D.sentido === 'a' ? 'Anti-horário' : 'Horário') : D.run ? 'Partindo' : 'Parado') + ' · AI1 ' + num(S.vars.R1, 70) + ' % → ' + ref.toFixed(1) + ' Hz' };
    }
  };
  /**
   * PID do inversor com o processo simulado: pressão (bomba booster: P = 6·n² − 3·c·n bar), nível (enchimento − consumo) ou
   * temperatura (ventilador de resfriamento, ação reversa). PI em % da escala do transmissor, saída de fmin a fmax e modo dormir.
   */
  FIS.pid = {
    ini: function (S, f) {
      const pr = processoPid(f.p), sp = Math.round(pr.sp / pr.fe * 100);
      Object.assign(S.vars, { vel: 1, consumo: 40, PV: pr.reversa ? 30 : 0, refPid: num(f.p.fmin, 3), I: 0, dorme: false, tDorme: 0 });
      if (f.p.marcaInv === 'schneider') S.vars.R1 = sp; else S.vars.SP = sp;
    },
    sp: function (S, f) { const pr = processoPid(f.p); return num(f.p.marcaInv === 'schneider' ? S.vars.R1 : S.vars.SP, pr.sp / pr.fe * 100) / 100 * pr.fe; },
    passo: function (S, f, R, dt) {
      const pr = processoPid(f.p), V = S.vars, D = S.dev.U1 || { freq: 0 }, sch = f.p.marcaInv === 'schneider';
      const fmax = num(f.p.fmax, 60), fmin = num(f.p.fmin, 3), x = D.freq / 60, c = num(V.consumo, 40) / 100;
      // processo
      if (pr === PROCESSOS_PID.pressao) {
        const peq = Math.max(0, 6 * x * x - 3 * c * x);
        if (x > 0.05) V.PV += (peq - V.PV) * Math.min(1, dt / 1.5); else V.PV = Math.max(0, V.PV - (0.02 + 0.4 * c) * dt);
      } else if (pr === PROCESSOS_PID.nivel) V.PV = Math.max(0, Math.min(pr.fe, V.PV + (0.06 * x - 0.04 * c) * dt));
      else V.PV += (25 + 40 * c * (1 - 0.8 * x) - V.PV) * Math.min(1, dt / 8);
      // controlador PI (erro em % do fundo de escala; ação reversa inverte o sinal)
      const sp = FIS.pid.sp(S, f), e = (pr.reversa ? V.PV - sp : sp - V.PV) / pr.fe * 100, banda = 5;
      if (!D.run || S.falhas.U1) { V.I = 0; V.dorme = false; V.tDorme = 0; V.refPid = fmin; return; }
      if (V.dorme) {
        if (e > banda) { V.dorme = false; V.I = Math.max(0, (dormirPid(f.p) - fmin) / (fmax - fmin) * 100); registrar(S, 'U1: acordou — o erro (' + e.toFixed(1) + ' %) passou da banda (' + (sch ? 'RSL' : 'P0535') + ' = 5 %).'); }
        else { V.refPid = fmin; return; }
      }
      V.I = Math.max(0, Math.min(100, V.I + 0.6 * e * dt));
      const out = Math.max(0, Math.min(100, 1.0 * e + V.I));
      V.refPid = fmin + (fmax - fmin) * out / 100;
      // modo dormir: referência abaixo da frequência de dormir (CFW500: P0217 / P0218; ATV320: LSP por TLS) com o erro dentro da banda
      const fDorme = sch ? fmin + 0.5 : dormirPid(f.p);
      if (V.refPid <= fDorme && Math.abs(e) <= banda && D.freq > 0) {
        V.tDorme += dt;
        if (V.tDorme >= 10) { V.dorme = true; V.tDorme = 0; registrar(S, 'U1: modo dormir — demanda baixa (' + (sch ? 'LSP por TLS = 10 s' : 'abaixo de P0217 = ' + fmt(fDorme, 0) + ' Hz por P0218 = 10 s') + '); o motor para e o PID vigia a variável.'); }
      } else V.tDorme = 0;
    },
    medidas: function (S, f) {
      const pr = processoPid(f.p), V = S.vars, D = S.dev.U1 || { freq: 0 }, sp = FIS.pid.sp(S, f);
      return [{ rot: pr.var + ' (' + pr.tag + '1, setpoint ' + fmt(sp, pr.nd === 2 ? 1 : 0) + ' ' + pr.u + ')', v: V.PV || 0, u: pr.u, nd: pr.nd === 2 ? 2 : 1, min: 0, max: pr.fe, lim: [sp] },
        { rot: 'Frequência (saída do PID)', v: D.freq, u: 'Hz', nd: 1, min: 0, max: num(f.p.fmax, 60), lim: [] }];
    },
    visor: function (S, f) {
      const pr = processoPid(f.p), V = S.vars, D = S.dev.U1 || { freq: 0 }, sp = FIS.pid.sp(S, f);
      return { valor: (V.PV || 0).toFixed(pr.nd === 2 ? 2 : 1), unid: pr.u, leds: [['RUN', !!D.saida, 'v'], ['DORME', !!V.dorme], ['FLT', !!S.falhas.U1]],
        linha: 'SP ' + sp.toFixed(pr.nd === 2 ? 2 : 1) + ' ' + pr.u + ' · ' + D.freq.toFixed(1) + ' Hz' + (V.dorme ? ' · dormindo' : '') };
    }
  };
  function hm(s) { const m = String(s).match(/(\d{1,2}):(\d{2})/); return m ? (Number(m[1]) * 3600 + Number(m[2]) * 60) : 0; }

  /* ------------------------------------------------------------------ registro */
  function novo() {
    return {
      modelo: 'direta', titulo: '', clienteId: '', obra: '', endereco: '', data: '', desenhista: '',
      tensao: '380', comando: 'FN', cv: 5, inPlaca: '', protecao: 'dm+rt', emergencia: false, sinalizacao: 'iec', interBotoes: false,
      tempoY: 8, rampa: 10, retardo: 180, fios: '2', desacel: 10, fmin: 3, fmax: 60, tensaoIni: 30, limCorrente: 300, paradaSoft: 0, cargaSoft: 'geral', kickStart: false, curvaVf: 'linear', marcaInv: 'weg', aplicInv: 'velocidade', pidProc: 'pressao', camara: 'resfriados', degelo: 'eletrico', potDegelo: 3, potLuz: 1.2, progLiga: '17:30', progDesliga: '23:30', notas: ''
    };
  }
  function normalizar(p) {
    const b = novo();
    p = p || {};
    Object.keys(b).forEach(function (k) { if (p[k] === undefined) p[k] = b[k]; });
    if (!MODELOS.some(function (m) { return m.id === p.modelo; })) p.modelo = 'direta';
    return p;
  }

  App.ComandoCalc = {
    MODELOS: MODELOS, CARGAS_SOFT: CARGAS_SOFT, CURVAS_VF: CURVAS_VF, SSW900: SSW900, SSW900_AR: SSW900_AR, CFW500_T2: CFW500_T2, CFW500_T4: CFW500_T4, ATV320_N4: ATV320_N4, ATV320_M3: ATV320_M3, PROCESSOS_PID: PROCESSOS_PID, processoPid: processoPid, inversorSel: inversorSel, capTorque: capTorque, controleInv: controleInv, cargaSoft: cargaSoft, curvaVf: curvaVf, tensaoVf: tensaoVf, tempoAcel: tempoAcel, CV: CV, AC3: AC3, RT: RT, DM: DM, FUS: FUS, TENSOES: TENSOES, PROTECOES: PROTECOES, ALT: ALT, ALT3: ALT3,
    num: num, fmt: fmt, modelo: modelo, correnteMotor: correnteMotor, faixa: faixa, caboMotor: caboMotor, dimensionar: dimensionar,
    montar: montar, novo: novo, normalizar: normalizar,
    novoEstado: novoEstado, resolver: resolver, passo: passo, reagir: reagir, contando: contando, atuado: atuado, conduz: conduz, ligado: ligado, registrar: registrar, FIS: FIS, hhmm: hhmm
  };
})(window.App);
