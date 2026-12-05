// Ferramentas comuns dos testes: servidor local do site e Supabase simulado (nenhum dado real de cliente).
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '..');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf' };
function servidor() {
  return new Promise(ok => {
    const s = http.createServer((req, res) => {
      let f = decodeURIComponent(req.url.split('?')[0]); if (f.endsWith('/')) f += 'index.html';
      const arq = path.join(RAIZ, f);
      if (!arq.startsWith(RAIZ) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arq)] || 'application/octet-stream' }); fs.createReadStream(arq).pipe(res);
    });
    s.listen(0, '127.0.0.1', () => ok({ url: 'http://127.0.0.1:' + s.address().port, fechar: () => s.close() }));
  });
}
const fixture = nome => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', nome + '.json'), 'utf8'));
// rotas: lista de [trecho da URL, resposta (objeto ou função(url, req) → {status, json})]
const naoPrevistas = new Set();
async function simularSupabase(page, rotas) {
  const chamadas = [];
  await page.route(/supabase\.co|fonts\.googleapis|fonts\.gstatic|unpkg|jsdelivr|cdnjs/, async r => {
    const u = r.request().url(); chamadas.push(u);
    if (/fonts\.g/.test(u)) return r.fulfill({ status: 200, body: '' });
    for (const [trecho, resp] of rotas) if (u.includes(trecho)) {
      const v = typeof resp === 'function' ? resp(u, r.request()) : { json: resp };
      return r.fulfill({ status: v.status || 200, json: v.json === undefined ? {} : v.json });
    }
    naoPrevistas.add(u.split('?')[0].replace(/^https?:\/\/[^/]+/, '')); // chamada que nenhum teste previu: responde vazio e avisa no fim
    return r.fulfill({ status: 200, json: [] });
  });
  return chamadas;
}
function afirmar(cond, msg) { if (!cond) throw new Error(msg); }
module.exports = { naoPrevistas, servidor, fixture, simularSupabase, afirmar, RAIZ };
