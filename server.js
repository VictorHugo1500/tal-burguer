// Tal Burguer — site de pedidos + robô do WhatsApp + alarme
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');

const { CFG, calcularPedido, textoPedido, reais: R } = require('./docs/config.js');
const SITE = path.join(__dirname, 'docs');
const GH = 'C:/Program Files/GitHub CLI/gh.exe';

function calcular(p) {
  const c = calcularPedido(p);
  if (c.frete === undefined) throw 'Escolha a cidade';
  if (!Object.keys(c.qtd).length) throw 'Escolha pelo menos 1 item';
  return c;
}

let numPedido = 0; const ARQ = path.join(__dirname, 'pedidos.txt');
try { numPedido = (fs.readFileSync(ARQ, 'utf8').match(/PEDIDO Nº/g) || []).length; } catch {}
const porNsu = {}; // código do pedido -> nº, para avisar quando o pagamento cair

// ---------- robô do WhatsApp ----------
let LINK = process.env.LINK || 'http://localhost:8080', zap = null, zapOk = false;
const RESP = path.join(__dirname, 'respondidos.json');
let respondidos = {}; try { respondidos = JSON.parse(fs.readFileSync(RESP, 'utf8')); } catch {}
let envios = [], inicio = Date.now();
try {
  const { Client, LocalAuth } = require('whatsapp-web.js'), qr = require('qrcode-terminal');
  zap = new Client({ authStrategy: new LocalAuth({ dataPath: path.join(__dirname, '.wa') }),
    puppeteer: { headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' } });
  zap.on('qr', q => { console.log('\nEscaneie no celular (WhatsApp > Aparelhos conectados):'); qr.generate(q, { small: true }); });
  zap.on('ready', () => { zapOk = true; inicio = Date.now(); console.log('WhatsApp conectado!'); });
  zap.on('message', async m => {
    // TRAVAS: só mensagem nova (depois de ligar), só conversa individual, só contato NÃO salvo, 1x por dia, máx 30/hora
    if (m.fromMe || m.isStatus || !/@(c\.us|lid)$/.test(m.from)) return;
    if (!zapOk || m.timestamp * 1000 < inicio) return;
    if (respondidos[m.from] && Date.now() - respondidos[m.from] < 24 * 3600e3) return;
    let ct; try { ct = await m.getContact(); } catch { return; }
    if (ct.isGroup || ct.isMe) return;
    envios = envios.filter(t => Date.now() - t < 3600e3);
    if (envios.length >= 30) return console.log('Limite de respostas por hora atingido');
    envios.push(Date.now()); respondidos[m.from] = Date.now(); fs.writeFileSync(RESP, JSON.stringify(respondidos));
    console.log('Mandei o cardápio para', ct.number || m.from);
    const card = CFG.lanches.map(l => `🍔 *${l.nome}* — ${R(l.preco)}`).join('\n') + '\n' + CFG.bebidas.map(b => `🥤 ${b.nome} — ${R(b.preco)}`).join('\n');
    await zap.sendMessage(m.from, `Olá! Bem-vindo(a) ao *${CFG.loja}* 🍔🔥\n\n${card}\n\n👉 *Faça seu pedido aqui:*\n${CFG.site}?c=${encodeURIComponent(m.from)}\n\nEntregamos em Indaial, Blumenau e Timbó.`);
  });
  zap.initialize().catch(e => console.log('WhatsApp falhou:', e.message));
} catch (e) { console.log('Robô do WhatsApp desligado:', e.message); }

// ---------- servidor ----------
const TIPOS = { '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type' };
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', ...CORS }); res.end(JSON.stringify(obj)); };
const lerCorpo = (req, cb) => { let body = ''; req.on('data', d => { body += d; if (body.length > 2e4) req.destroy(); }); req.on('end', () => cb(body)); };
const avisarLuana = txt => zapOk && zap.getNumberId(CFG.avisar).then(id => zap.sendMessage(id ? id._serialized : CFG.avisar + '@c.us', txt)).catch(e => console.log('Não consegui avisar a Luana:', e.message));
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  if (url.pathname === '/ping') return json(res, 200, { ok: true });
  if (req.method === 'POST' && url.pathname === '/pedido') return lerCorpo(req, body => {
    try {
      const p = JSON.parse(body);
      for (const k of ['nome', 'tel', 'rua', 'bairro', 'obs', 'ref', 'troco', 'c', 'nsu']) p[k] = String(p[k] || '').slice(0, 300).trim();
      p.link = /^https:\/\/[\w.-]*infinitepay\.io\//.test(p.link) ? String(p.link).slice(0, 300) : '';
      if (!p.nome || !p.rua || !p.bairro || !p.tel) throw 'Preencha nome, telefone e endereço';
      if (!CFG.pagamentos[p.pag]) throw 'Escolha a forma de pagamento';
      if (p.nsu && porNsu[p.nsu]) return json(res, 200, { ok: true, n: porNsu[p.nsu], total: calcular(p).total }); // reenvio
      const c = calcular(p), n = ++numPedido, txt = textoPedido('PEDIDO Nº ' + n, p, c);
      if (p.nsu) porNsu[p.nsu] = n;
      fs.appendFileSync(ARQ, txt + '\n' + '='.repeat(40) + '\n');
      const f = path.join(__dirname, 'ultimo_pedido.txt'); fs.writeFileSync(f, txt);
      spawn('pythonw', [path.join(__dirname, 'alarme_pedido.py'), f], { detached: true, stdio: 'ignore' }).on('error', e => console.log('ALARME FALHOU:', e.message)).unref();
      console.log('\n' + txt);
      if (zapOk) {
        avisarLuana('🍔🔔 *NOVO PEDIDO*\n\n' + txt);
        const dest = p.c || (p.tel.replace(/\D/g, '').replace(/^(?!55)/, '55') + '@c.us');
        let msg = `✅ *Pedido Nº ${n} recebido!*\n\n${txt.split('\n').slice(2).join('\n')}`;
        if (p.link) msg += `\n\n💳 *Pague por aqui (Pix ou cartão):*\n${p.link}`;
        else if (p.pag === 'pix') msg += `\n\n💠 *Chave Pix (celular):* ${CFG.pix}\nMande o comprovante aqui, por favor!`;
        zap.sendMessage(dest, msg).catch(e => console.log('Não consegui mandar confirmação:', e.message));
      }
      json(res, 200, { ok: true, n, total: c.total });
    } catch (e) { json(res, 400, { erro: String(e) }); }
  });
  // InfinitePay avisa aqui quando o pagamento é aprovado. Não confiamos no aviso: conferimos no payment_check.
  if (req.method === 'POST' && url.pathname === '/pago') return lerCorpo(req, async body => {
    try {
      const w = JSON.parse(body);
      const r = await fetch('https://api.checkout.infinitepay.io/payment_check', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handle: CFG.infinitepay, order_nsu: w.order_nsu, transaction_nsu: w.transaction_nsu, slug: w.invoice_slug }) });
      const ck = await r.json();
      if (!ck.success || !ck.paid) { console.log('Aviso de pagamento NÃO confirmado:', w.order_nsu); return json(res, 200, { ok: false }); }
      const n = porNsu[w.order_nsu], forma = ck.capture_method === 'pix' ? 'Pix' : 'cartão';
      const txt = `💰 *PAGAMENTO CONFIRMADO*\n${n ? 'Pedido Nº ' + n : 'Código ' + w.order_nsu} · ${R(ck.amount / 100)} no ${forma}` + (w.receipt_url ? `\nComprovante: ${w.receipt_url}` : '');
      console.log('\n' + txt); avisarLuana(txt);
      fs.appendFileSync(ARQ, txt.replace(/\*/g, '') + '\n' + '='.repeat(40) + '\n');
      json(res, 200, { ok: true });
    } catch (e) { console.log('Erro no aviso de pagamento:', e.message || e); json(res, 400, { erro: 'invalido' }); }
  });
  const f = path.join(SITE, path.normalize(url.pathname === '/' ? 'index.html' : url.pathname).replace(/^(\.\.[\\/])+/, ''));
  if (!f.startsWith(SITE)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end('404'); } res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream', ...CORS }); res.end(d); });
}).listen(8080, () => console.log('Site rodando em http://localhost:8080'));

// ---------- túnel público (cloudflared) ----------
const cf = path.join(__dirname, 'cloudflared.exe');
if (!process.env.LINK && fs.existsSync(cf)) {
  const t = spawn(cf, ['tunnel', '--url', 'http://localhost:8080']);
  const ler = d => { const m = String(d).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/); if (m && LINK !== m[0]) { LINK = m[0]; console.log('\n>>> LINK DO PC: ' + LINK); avisarSite(LINK); } };
  t.stdout.on('data', ler); t.stderr.on('data', ler);
}

// Grava o endereço do túnel em docs/pc.json no GitHub, para o site achar este PC.
function avisarSite(url) {
  const api = `repos/${CFG.repo}/contents/docs/pc.json`, run = (args, cb) => require('child_process').execFile(GH, args, { windowsHide: true }, cb);
  run(['api', api, '--jq', '.sha'], (e, sha) => {
    const conteudo = Buffer.from(JSON.stringify({ url, t: new Date().toISOString() })).toString('base64');
    const args = ['api', '-X', 'PUT', api, '-f', 'message=PC ligado', '-f', 'content=' + conteudo];
    if (!e && sha.trim()) args.push('-f', 'sha=' + sha.trim());
    run(args, e2 => console.log(e2 ? 'NÃO consegui avisar o site (pedidos vão pelo WhatsApp): ' + e2.message : '>>> Site avisado: pedidos do site vão cair aqui no PC\n'));
  });
}
console.log('Site dos clientes: ' + CFG.site);
