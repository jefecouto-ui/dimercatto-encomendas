// Roda todos os testes (*.test.js) e sai com erro se algum falhar.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const { servidor, naoPrevistas } = require('./lib');
(async () => {
  const srv = await servidor(), navegador = await chromium.launch();
  const arquivos = fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js')).sort();
  let falhas = 0, total = 0;
  for (const arq of arquivos) {
    const testes = require(path.join(__dirname, arq));
    for (const [nome, fn] of Object.entries(testes)) {
      total++;
      for (const [vNome, viewport] of [['computador', { width: 1280, height: 900 }], ['celular', { width: 390, height: 844 }]]) {
        const ctx = await navegador.newContext({ viewport, serviceWorkers: 'block' }); const page = await ctx.newPage();
        const erros = []; page.on('pageerror', e => erros.push(e.message));
        try {
          await fn({ page, base: srv.url, viewport: vNome });
          if (erros.length) throw new Error('erro de JavaScript na página: ' + erros.join(' | '));
          console.log('  ok   ' + arq + ' › ' + nome + ' (' + vNome + ')');
        } catch (e) {
          falhas++; console.log('  FALHOU ' + arq + ' › ' + nome + ' (' + vNome + '): ' + e.message.split('\n')[0]);
          try { fs.mkdirSync(path.join(__dirname, 'falhas'), { recursive: true }); await page.screenshot({ path: path.join(__dirname, 'falhas', (arq + '-' + nome + '-' + vNome).replace(/[^\w.-]+/g, '_') + '.png'), fullPage: true }); } catch (_) {}
        }
        await ctx.close();
      }
    }
  }
  await navegador.close(); srv.fechar();
  if (naoPrevistas.size) console.log('\nAviso: chamadas ao Supabase sem resposta simulada (receberam lista vazia):\n  ' + [...naoPrevistas].sort().join('\n  '));
  console.log((falhas ? '\n' + falhas + ' falha(s)' : '\nTudo certo') + ' — ' + total + ' testes, em computador e celular');
  process.exit(falhas ? 1 : 0);
})();
