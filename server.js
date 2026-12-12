// Tal Burguer — recebe os pedidos do site, toca o alarme, avisa a Luana e responde clientes novos no WhatsApp
const http = require('http'), fs = require('fs'), path = require('path'), { spawn, execFile } = require('child_process');

const { CFG, calcularPedido, textoPedido, reais: R } = require('./docs/config.js');
const SITE = path.join(__dirname, 'docs');
const GH = 'C:/Program Files/GitHub CLI/gh.exe';
const lerJSON = (f, padrao) => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8')); } catch { return padrao; } };
const salvarJSON = (f, v) => fs.writeFileSync(path.join(__dirname, f), JSON.stringify(v));

function calcular(p) {
  const c = calcularPedido(p);
  if (c.frete === undefined) throw 'Escolha a cidade';
  if (!Object.keys(c.qtd).length) throw 'Escolha pelo menos 1 item';
  return c;
}
function limpar(p) {
  for (const k of ['nome', 'tel', 'rua', 'bairro', 'obs', 'ref', 'troco', 'c', 'nsu']) p[k] = String(p[k] || '').slice(0, 300).trim();
  p.link = /^https:\/\/[\w.-]*infinitepay\.io\//.test(p.link) ? String(p.link).slice(0, 400) : '';
  if (!p.nome || !p.rua || !p.bairro || !p.tel) throw 'Preencha nome, telefone e endereço';
  if (!CFG.pagamentos[p.pag]) throw 'Escolha a forma de pagamento';
  return p;
}

let numPedido = 0; const ARQ = path.join(__dirname, 'pedidos.txt');
try { numPedido = (fs.readFileSync(ARQ, 'utf8').match(/PEDIDO Nº/g) || []).length; } catch {}
// Pedidos pagos online ficam aqui ESPERANDO o pagamento. Só viram pedido (alarme + Luana) depois de pagos.
const pendentes = lerJSON('pendentes.json', {});   // nsu -> pedido
const feitos = lerJSON('feitos.json', {});         // nsu -> nº do pedido (para não repetir)

// ---------- robô do WhatsApp ----------
let zap = null, zapOk = false;
// conhecidos = todo mundo que já tinha conversa com a loja. O robô NUNCA manda nada pra eles.
const conhecidos = lerJSON('respondidos.json', {});
let envios = [], inicio = Date.now();
try {
  const { Client, LocalAuth } = require('whatsapp-web.js'), qr = require('qrcode-terminal');
  zap = new Client({ authStrategy: new LocalAuth({ dataPath: path.join(__dirname, '.wa') }),
    puppeteer: { headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' } });
  zap.on('qr', q => { console.log('\nEscaneie no celular (WhatsApp > Aparelhos conectados):'); qr.generate(q, { small: true }); });
  zap.on('ready', async () => {
    try { // marca todas as conversas que já existem como "contato antigo"
      const chats = await zap.getChats(); let novos = 0;
      for (const ch of chats) if (!conhecidos[ch.id._serialized]) { conhecidos[ch.id._serialized] = 1; novos++; }
      salvarJSON('respondidos.json', conhecidos);
      console.log(`WhatsApp conectado! ${chats.length} conversas antigas ignoradas pelo robô.`);
    } catch (e) { console.log('WhatsApp conectado, mas não li as conversas antigas:', e.message); }
    inicio = Date.now(); zapOk = true;
  });
  zap.on('message', async m => {
    // TRAVAS: só conversa individual, só depois de ligar, só quem NUNCA conversou com a loja, 1 vez por pessoa, máx 30/hora
    if (m.fromMe || m.isStatus || !/@(c\.us|lid)$/.test(m.from)) return;
    if (!zapOk || m.timestamp * 1000 < inicio || conhecidos[m.from]) return;
    conhecidos[m.from] = Date.now(); salvarJSON('respondidos.json', conhecidos); // daqui pra frente nunca mais
    let ct, hist;
    try { ct = await m.getContact(); hist = await (await m.getChat()).fetchMessages({ limit: 30 }); } catch { return; }
    if (ct.isGroup || ct.isMe || ct.isMyContact) return; // contato salvo no celular: não responde
    if (hist.some(x => x.fromMe || x.timestamp < m.timestamp - 3600)) return; // já tinha conversa antes: não responde
    envios = envios.filter(t => Date.now() - t < 3600e3);
    if (envios.length >= 30) return console.log('Limite de respostas por hora atingido');
    envios.push(Date.now());
    console.log('Cliente novo, mandei o cardápio para', ct.number || m.from);
    const card = CFG.lanches.map(l => `🍔 *${l.nome}* — ${R(l.preco)}`).join('\n') + '\n' + CFG.bebidas.map(b => `🥤 ${b.nome} — ${R(b.preco)}`).join('\n');
    await zap.sendMessage(m.from, `Olá! Bem-vindo(a) ao *${CFG.loja}* 🍔🔥\n\n${card}\n\n👉 *Faça seu pedido aqui:*\n${CFG.site}?c=${encodeURIComponent(m.from)}\n\nEntregamos em Indaial, Blumenau e Timbó.`);
  });
  zap.initialize().catch(e => console.log('WhatsApp falhou:', e.message));
} catch (e) { console.log('Robô do WhatsApp desligado:', e.message); }
const avisarLuana = txt => zapOk && [].concat(CFG.avisar).forEach(num => zap.getNumberId(num).then(id => zap.sendMessage(id ? id._serialized : num + '@c.us', txt)).catch(e => console.log('Não consegui avisar ' + num + ':', e.message)));

// ---------- pedido confirmado: alarme + Luana + cliente ----------
function registrar(p) {
  if (p.nsu && feitos[p.nsu]) return feitos[p.nsu];
  const c = calcular(p), n = ++numPedido, txt = textoPedido('PEDIDO Nº ' + n, p, c);
  if (p.nsu) { feitos[p.nsu] = n; salvarJSON('feitos.json', feitos); delete pendentes[p.nsu]; salvarJSON('pendentes.json', pendentes); }
  fs.appendFileSync(ARQ, txt + '\n' + '='.repeat(40) + '\n');
  const f = path.join(__dirname, 'ultimo_pedido.txt'); fs.writeFileSync(f, txt);
  spawn('pythonw', [path.join(__dirname, 'alarme_pedido.py'), f], { detached: true, stdio: 'ignore' }).on('error', e => console.log('ALARME FALHOU:', e.message)).unref();
  console.log('\n' + txt);
  if (zapOk) {
    avisarLuana('🍔🔔 *NOVO PEDIDO*\n\n' + txt);
    const dest = p.c || (p.tel.replace(/\D/g, '').replace(/^(?!55)/, '55') + '@c.us');
    let msg = `✅ *Pedido Nº ${n} recebido!*\n\n${txt.split('\n').slice(2).join('\n')}`;
    if (p.pag === 'pix' && !p.pago) msg += `\n\n💠 *Chave Pix (celular):* ${CFG.pix}\nMande o comprovante aqui, por favor!`;
    zap.sendMessage(dest, msg).catch(e => console.log('Não consegui mandar confirmação:', e.message));
  }
  return n;
}

// Confere na InfinitePay se o pedido foi pago (não confia no que o navegador/webhook diz).
const conferindo = {};
function confirmarPagamento({ order_nsu, transaction_nsu, slug, receipt_url }, pedidoDoSite) {
  const nsu = String(order_nsu || '');
  if (feitos[nsu]) return Promise.resolve(feitos[nsu]);
  return conferindo[nsu] = conferindo[nsu] || (async () => {
    try {
      const p = pendentes[nsu] || (pedidoDoSite && pedidoDoSite.nsu === nsu && limpar(pedidoDoSite));
      if (!p) throw 'Pedido não encontrado';
      const r = await fetch('https://api.checkout.infinitepay.io/payment_check', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handle: CFG.infinitepay, order_nsu: nsu, transaction_nsu, slug }) });
      const ck = await r.json();
      if (!ck.success || !ck.paid) throw 'Pagamento ainda não confirmado';
      const total = Math.round(calcular(p).total * 100);
      if (ck.amount < total) throw `Valor pago (${R(ck.amount / 100)}) menor que o pedido (${R(total / 100)})`;
      p.pago = `JÁ PAGO ✅ ${R(ck.paid_amount / 100)} no ${ck.capture_method === 'pix' ? 'Pix' : 'cartão de crédito'}` +
        (/^https:\/\//.test(receipt_url || '') ? `\nComprovante: ${String(receipt_url).slice(0, 300)}` : '');
      return registrar(p);
    } finally { delete conferindo[nsu]; }
  })();
}

// ---------- servidor ----------
const TIPOS = { '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type' };
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', ...CORS }); res.end(JSON.stringify(obj)); };
const lerCorpo = (req, cb) => { let body = ''; req.on('data', d => { body += d; if (body.length > 2e4) req.destroy(); }); req.on('end', () => cb(body)); };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  if (url.pathname === '/ping') return json(res, 200, { ok: true });
  if (req.method === 'POST' && url.pathname === '/pedido') return lerCorpo(req, body => {
    try {
      const p = limpar(JSON.parse(body)), c = calcular(p);
      if (CFG.online.includes(p.pag) && p.link && p.nsu) { // pago online: guarda e espera o pagamento, SEM alarme
        if (!feitos[p.nsu]) { pendentes[p.nsu] = { ...p, criado: Date.now() }; salvarJSON('pendentes.json', pendentes); }
        console.log(`(pedido ${p.nsu} de ${p.nome} aguardando pagamento online: ${R(c.total)})`);
        return json(res, 200, { ok: true, pendente: true, total: c.total });
      }
      json(res, 200, { ok: true, n: registrar(p), total: c.total });
    } catch (e) { json(res, 400, { erro: String(e) }); }
  });
  // /pago: aviso da InfinitePay (webhook). /confirmar: o site avisa quando o cliente volta do pagamento.
  if (req.method === 'POST' && (url.pathname === '/pago' || url.pathname === '/confirmar')) return lerCorpo(req, async body => {
    try {
      const w = JSON.parse(body);
      const n = await confirmarPagamento({ ...w, slug: w.slug || w.invoice_slug }, w.pedido);
      json(res, 200, { ok: true, n });
    } catch (e) {
      console.log('Pagamento não confirmado:', String(e.message || e));
      json(res, url.pathname === '/pago' ? 400 : 200, { ok: false, erro: String(e.message || e) });
    }
  });
  const f = path.join(SITE, path.normalize(url.pathname === '/' ? 'index.html' : url.pathname).replace(/^(\.\.[\\/])+/, ''));
  if (!f.startsWith(SITE)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end('404'); } res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream', ...CORS }); res.end(d); });
}).listen(+process.env.PORTA || 8080, () => console.log('Site rodando em http://localhost:' + (+process.env.PORTA || 8080)));

// limpa pedidos que nunca foram pagos (mais de 1 dia)
setInterval(() => { for (const k in pendentes) if (Date.now() - pendentes[k].criado > 864e5) delete pendentes[k]; salvarJSON('pendentes.json', pendentes); }, 3600e3);

// ---------- túnel público (cloudflared) ----------
let LINK = '';
const cf = path.join(__dirname, 'cloudflared.exe');
if (!process.env.SEM_TUNEL && fs.existsSync(cf)) {
  const t = spawn(cf, ['tunnel', '--url', 'http://localhost:8080']);
  const ler = d => { const m = String(d).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/); if (m && LINK !== m[0]) { LINK = m[0]; console.log('\n>>> LINK DO PC: ' + LINK); avisarSite(LINK); } };
  t.stdout.on('data', ler); t.stderr.on('data', ler);
}

// Grava o endereço do túnel em docs/pc.json no GitHub, para o site achar este PC.
function avisarSite(url) {
  const api = `repos/${CFG.repo}/contents/docs/pc.json`, run = (args, cb) => execFile(GH, args, { windowsHide: true }, cb);
  run(['api', api, '--jq', '.sha'], (e, sha) => {
    const conteudo = Buffer.from(JSON.stringify({ url, t: new Date().toISOString() })).toString('base64');
    const args = ['api', '-X', 'PUT', api, '-f', 'message=PC ligado', '-f', 'content=' + conteudo];
    if (!e && sha.trim()) args.push('-f', 'sha=' + sha.trim());
    run(args, e2 => console.log(e2 ? 'NÃO consegui avisar o site (pedidos vão pelo WhatsApp): ' + e2.message : '>>> Site avisado: pedidos do site vão cair aqui no PC\n'));
  });
}
console.log('Site dos clientes: ' + CFG.site);
