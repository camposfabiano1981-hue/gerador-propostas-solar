/*
 * Mapas da planta de localização: a imagem centrada no ponto da UC pela fonte escolhida —
 *  - Google (Maps Static API, satélite com as ruas e os nomes: maptype=hybrid), com a chave da empresa (Configurações › Empresa);
 *  - Esri (satélite World Imagery com as ruas e os nomes por cima): com a chave da conta (ArcGIS Location Platform), os endereços
 *    oficiais, que cobrem o uso comercial; sem ela, o endereço aberto;
 *  - OpenStreetMap (mapa de ruas; também o mapa de situação da cidade);
 *  - imagem enviada pelo projetista (ex.: print do Google Maps ou Google Earth), sem escala.
 * Devolve a imagem em JPEG (bytes), os metros por pixel (para a escala gráfica) e o crédito exigido pela fonte.
 */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.U;
  const M = {};

  M.FONTES = [
    { v: 'auto', t: 'Automático (Google ou Esri)' },
    { v: 'google', t: 'Google — satélite com ruas (precisa da chave)' },
    { v: 'esri', t: 'Esri — satélite com ruas' },
    { v: 'osm', t: 'OpenStreetMap — mapa de ruas (sem chave)' },
    { v: 'imagem', t: 'Imagem enviada (print do Google Maps/Earth)' }
  ];
  M.CREDITOS = {
    google: 'Mapa: Google',
    osm: '© OpenStreetMap contributors',
    imagem: ''
  };
  const ABERTO = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
  /** A foto e as ruas da Esri, com os créditos que cada serviço pede. Na conta, as ruas já vêm com os nomes dos lugares, em blocos de 512 pixels. */
  M.ESRI = {
    aberto: { foto: ABERTO + 'World_Imagery/MapServer', ruas: ABERTO + 'Reference/World_Transportation/MapServer', lugares: ABERTO + 'Reference/World_Boundaries_and_Places/MapServer',
      creditoFoto: 'Esri, Vantor, Earthstar Geographics e comunidade GIS', creditoRuas: 'Esri, HERE, Garmin, © OpenStreetMap' },
    conta: { foto: 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer',
      ruas: 'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/imagery/labels/static',
      creditoFoto: 'Esri, Vantor, GeoEye, Earthstar Geographics, CNES/Airbus DS, USDA, USGS, AeroGRID, IGN e comunidade GIS',
      creditoRuas: 'Esri, TomTom, Garmin, FAO, NOAA, USGS, © OpenStreetMap e comunidade GIS' }
  };
  M.ZOOM_PADRAO = 17;

  /** Metros por pixel na latitude e no zoom (pixel de 256 por bloco). */
  M.metrosPorPixel = function (lat, zoom) { return 156543.03392 * Math.cos(lat * Math.PI / 180) / Math.pow(2, zoom); };

  /** Configuração de mapas da empresa (Configurações › Empresa › Mapas). */
  M.config = function (empresa) {
    const e = empresa || (App.Store && App.Store.config().empresa) || {};
    const m = e.mapas || {};
    return { googleKey: String(m.googleKey || '').trim(), esriKey: limpa(m.esriKey), fonte: m.fonte || 'auto' };
  };
  /** A chave da Esri é longa e costuma vir com espaços ou quebras de linha ao colar. */
  function limpa(chave) { return String(chave || '').replace(/\s+/g, ''); }

  /** Endereço de um recurso da Esri (camada: 'foto', 'ruas' ou, sem a chave, 'lugares'), com a chave quando ela existe. */
  M.urlEsri = function (chave, camada, caminho) {
    const u = M.ESRI[chave ? 'conta' : 'aberto'][camada] + caminho;
    return chave ? u + (u.indexOf('?') < 0 ? '?' : '&') + 'token=' + encodeURIComponent(chave) : u;
  };
  /** Camadas da fonte, de baixo para cima: {url (com {z}, {x} e {y}), lado (pixels do bloco)}. */
  M.camadas = function (fonte, chave) {
    if (fonte === 'osm') return [{ url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', lado: 256 }];
    const b = '/tile/{z}/{y}/{x}', l = [{ url: M.urlEsri(chave, 'foto', b), lado: 256 }, { url: M.urlEsri(chave, 'ruas', b), lado: chave ? 512 : 256 }];
    if (!chave) l.push({ url: M.urlEsri('', 'lugares', b), lado: 256 });
    return l;
  };
  /** Crédito exigido pela fonte da imagem. */
  M.credito = function (fonte, chave) {
    if (fonte !== 'esri') return M.CREDITOS[fonte] || '';
    const e = M.ESRI[chave ? 'conta' : 'aberto'];
    return 'Powered by Esri · Imagem: ' + e.creditoFoto + ' · Ruas: ' + e.creditoRuas;
  };

  /** Fonte efetiva: 'auto' vira Google quando há chave, senão Esri; Google sem chave também cai na Esri. */
  M.fonteEfetiva = function (fonte, cfg) {
    const f = fonte || cfg.fonte || 'auto';
    if (f === 'auto') return cfg.googleKey ? 'google' : 'esri';
    if (f === 'google' && !cfg.googleKey) return 'esri';
    return f;
  };

  /** Endereço da imagem do Google (Maps Static API): tamanho até 640 × 640 e escala 2 (o dobro de pixels). */
  M.urlGoogle = function (lat, lon, zoom, larg, alt, chave, tipo) {
    const w = Math.min(640, Math.round(larg)), h = Math.min(640, Math.round(alt));
    return 'https://maps.googleapis.com/maps/api/staticmap?center=' + lat.toFixed(6) + ',' + lon.toFixed(6) + '&zoom=' + zoom + '&size=' + w + 'x' + h +
      '&scale=2&maptype=' + (tipo || 'hybrid') + '&format=jpg&language=pt-BR&region=BR&key=' + encodeURIComponent(chave);
  };

  /** Blocos (tiles) que cobrem uma janela de larg × alt pixels centrada no ponto. lado: pixels do bloco (256; os de 512 são os do nível zoom − 1). */
  M.blocos = function (lat, lon, zoom, larg, alt, lado) {
    const L = lado || 256, n = Math.pow(2, zoom) * 256;
    const px = (lon + 180) / 360 * n;
    const py = (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * n;
    const x0 = px - larg / 2, y0 = py - alt / 2, out = [];
    for (let tx = Math.floor(x0 / L); tx <= Math.floor((x0 + larg) / L); tx++) {
      for (let ty = Math.floor(y0 / L); ty <= Math.floor((y0 + alt) / L); ty++) out.push({ x: tx, y: ty, dx: Math.round(tx * L - x0), dy: Math.round(ty * L - y0) });
    }
    return out;
  };

  function carregarImagem(src) {
    return new Promise(function (res, rej) {
      const im = new Image();
      im.crossOrigin = 'anonymous'; im.referrerPolicy = 'origin';      // as chaves são restritas ao endereço do site
      im.onload = function () { res(im); };
      im.onerror = function () { rej(new Error('não foi possível carregar ' + String(src).split('?')[0])); };
      im.src = src;
    });
  }
  function canvasParaJpeg(cv, q) {
    return new Promise(function (res, rej) {
      cv.toBlob(function (b) { if (!b) return rej(new Error('falha ao gerar a imagem do mapa')); b.arrayBuffer().then(function (ab) { res(new Uint8Array(ab)); }, rej); }, 'image/jpeg', q || 0.85);
    });
  }

  /** Mosaico dos blocos das camadas (a 1ª por baixo) numa imagem JPEG. */
  async function mosaico(camadas, lat, lon, zoom, larg, alt) {
    const cv = document.createElement('canvas');
    cv.width = larg; cv.height = alt;
    const g = cv.getContext('2d');
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, larg, alt);
    for (const c of camadas) {
      const bl = M.blocos(lat, lon, zoom, larg, alt, c.lado), nivel = zoom - Math.log2(c.lado / 256);
      const ims = await Promise.all(bl.map(function (b) { return carregarImagem(c.url.replace('{z}', nivel).replace('{x}', b.x).replace('{y}', b.y)).catch(function () { return null; }); }));
      if (ims.every(function (x) { return !x; })) throw new Error('mapa indisponível (sem acesso aos servidores de mapas)');
      ims.forEach(function (im, i) { if (im) g.drawImage(im, bl[i].dx, bl[i].dy); });
    }
    return canvasParaJpeg(cv, 0.84);
  }

  /** Imagem do usuário (print) em JPEG de até 1600 px de largura. */
  async function imagemEnviada(dataURL) {
    const im = await carregarImagem(dataURL);
    const k = Math.min(1, 1600 / im.naturalWidth);
    const cv = document.createElement('canvas');
    cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
    const g = cv.getContext('2d');
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(im, 0, 0, cv.width, cv.height);
    return { bytes: await canvasParaJpeg(cv, 0.86), larg: cv.width, alt: cv.height };
  }

  /**
   * Imagem do mapa: o = {lat, lon, zoom, larg, alt (pixels finais), fonte, empresa, imagemDataURL}.
   * Devolve {bytes (JPEG), larg, alt, mPorPx (null sem escala), fonte, credito}.
   */
  M.imagem = async function (o) {
    const cfg = M.config(o.empresa), recusas = [];
    let fonte = M.fonteEfetiva(o.fonte, cfg);
    const z = o.zoom || M.ZOOM_PADRAO;
    if (fonte === 'imagem') {
      if (!o.imagemDataURL) throw new Error('Envie a imagem do mapa (print do Google Maps ou Google Earth) ou escolha outra fonte.');
      const r = await imagemEnviada(o.imagemDataURL);
      return { bytes: r.bytes, larg: r.larg, alt: r.alt, mPorPx: null, fonte: fonte, credito: '' };
    }
    if (fonte === 'google') {
      const w = Math.round(Math.min(640, o.larg / 2)), h = Math.round(Math.min(640, o.alt / 2));
      const resp = await fetch(M.urlGoogle(o.lat, o.lon, z, w, h, cfg.googleKey)).catch(function () { return null; });
      if (resp && resp.ok && /image/.test(resp.headers.get('content-type') || '')) {
        return { bytes: new Uint8Array(await resp.arrayBuffer()), larg: w * 2, alt: h * 2, mPorPx: M.metrosPorPixel(o.lat, z) / 2, fonte: 'google', credito: M.CREDITOS.google };
      }
      // chave recusada (site não autorizado, API não ativada, cota) ou sem rede: segue pela Esri e avisa
      recusas.push('A chave do Google foi recusada (' + (resp ? 'HTTP ' + resp.status : 'sem conexão') + '): confira a chave e as restrições em Configurações › Empresa.');
      fonte = 'esri';
    }
    const W = Math.round(o.larg), H = Math.round(o.alt);
    let bytes;
    try { bytes = await mosaico(M.camadas(fonte, cfg.esriKey), o.lat, o.lon, z, W, H); } catch (e) {
      // chave da Esri recusada (vencida ou sem permissão) ou serviço fora do ar: segue pelo mapa de ruas e avisa; sem rede, vale o erro
      const t = fonte === 'esri' && cfg.esriKey ? await M.testarEsri(cfg.esriKey) : null;
      if (!t || t.ok || t.semRede) throw e;
      recusas.push(t.recusada ? M.RECUSADA : 'A foto da Esri não abriu agora (erro ' + t.codigo + ').');
      fonte = 'osm';
      bytes = await mosaico(M.camadas(fonte), o.lat, o.lon, z, W, H);
    }
    return { bytes: bytes, larg: W, alt: H, mPorPx: M.metrosPorPixel(o.lat, z), fonte: fonte, credito: M.credito(fonte, cfg.esriKey),
      aviso: recusas.length ? recusas.join(' ') + ' Usado o mapa ' + (fonte === 'esri' ? 'da Esri.' : 'de ruas do OpenStreetMap.') : undefined };
  };

  /** Mapa de situação (a cidade, OpenStreetMap). */
  M.situacao = async function (lat, lon, larg, alt, zoom) {
    const z = zoom || 13;
    const bytes = await mosaico(M.camadas('osm'), lat, lon, z, larg, alt);
    return { bytes: bytes, larg: larg, alt: alt, mPorPx: M.metrosPorPixel(lat, z), credito: M.CREDITOS.osm };
  };

  M.RECUSADA = 'A Esri não aceitou a chave dos mapas: confira em Configurações › Empresa.';
  /** Testa a chave da Esri com um bloco da foto e um das ruas: {ok, msg, semRede, recusada, codigo}. */
  M.testarEsri = async function (chave) {
    const c = limpa(chave);
    if (!c) return { ok: false, msg: 'Cole a chave da Esri.' };
    const pede = async function (camada, bloco) {           // 0 = a imagem veio; senão, o código do erro
      const r = await fetch(M.urlEsri(c, camada, '/tile/' + bloco), { referrerPolicy: 'origin', cache: 'no-store' });
      if (r.ok && /image/.test(r.headers.get('content-type') || '')) return 0;
      const j = await r.json().catch(function () { return null; });
      return (j && j.error && Number(j.error.code)) || r.status || 1;
    };
    let l;
    try { l = await Promise.all([pede('foto', '12/2264/1392'), pede('ruas', '11/1132/696')]); } catch (e) { return { ok: false, semRede: true, msg: 'Sem conexão com a Esri.' }; }
    if (!l[0] && !l[1]) return { ok: true, msg: 'Chave funcionando: a foto e as ruas vêm da sua conta da Esri.' };
    const recusou = l.some(function (x) { return x === 498 || x === 499 || x === 401; });
    return { ok: false, recusada: recusou || l.indexOf(403) >= 0, codigo: l[1] || l[0], msg: recusou ? 'A Esri não aceitou a chave. Confira se ela foi colada inteira, se não venceu e se o endereço deste site está em Referrers, na conta da Esri.' :
      l.indexOf(403) >= 0 ? 'A chave existe, mas falta a permissão dos mapas. Na conta da Esri, marque Static basemap tiles e Basemap styles service (grupo Basemaps) e gere outra chave.' :
        'A Esri respondeu com o erro ' + (l[1] || l[0]) + '. Tente de novo em instantes.' };
  };

  /** Testa a chave do Google com uma imagem pequena: {ok, status, msg}. */
  M.testarChave = async function (chave) {
    if (!String(chave || '').trim()) return { ok: false, msg: 'Informe a chave.' };
    try {
      const r = await fetch(M.urlGoogle(-19.0087, -57.653, 15, 64, 64, String(chave).trim(), 'roadmap'));
      if (r.ok && /image/.test(r.headers.get('content-type') || '')) return { ok: true, status: r.status, msg: 'Chave funcionando: a planta de localização sai com o satélite do Google.' };
      const t = await r.text().catch(function () { return ''; });
      return { ok: false, status: r.status, msg: 'O Google recusou a chave (HTTP ' + r.status + '). ' + (/referer|referrer/i.test(t) ? 'O endereço do app não está liberado nas restrições da chave.' :
        /not activated|not enabled|disabled/i.test(t) ? 'Ative a Maps Static API no projeto.' : /billing/i.test(t) ? 'Ative o faturamento do projeto no Google Cloud.' : 'Confira a chave, a API ativada e as restrições.') };
    } catch (e) { return { ok: false, msg: 'Sem conexão com o Google.' }; }
  };

  App.Mapas = M;
})(window.App);
