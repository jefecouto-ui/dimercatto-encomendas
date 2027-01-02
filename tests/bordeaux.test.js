// Integração em origem simulada. Não há acesso ao domínio real nem ao banco.
const { RAIZ } = require('./lib');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const loja = 'https://encomendas.dimercatto.com.br';
const origem = JSON.parse(readFileSync(path.join(RAIZ, 'bordeaux/origem.json'), 'utf8'));
const codigo = 'TESTE-ALMOCO';
const opcoes = ['Prato A', 'Prato B'];
async function preparar(page) {
  const catalogo = {
    produtos: [{codigo, nome:'Almoço de teste', categoria_id:9, dias_semana:[5], unidade:'un',
      preco_centavos:3890, minimo:1, incremento:1, antecedencia_dias:0, opcoes:{itens:opcoes}}],
    categorias: [{id:9, nome:'Almoço', pedido_de:'11:30:00', pedido_ate:'15:00:00'}],
    campanhas: [],
    configuracoes: [{chave:'prazo_data',valor:''},{chave:'prazo_hora',valor:''},{chave:'tema',valor:'dia_a_dia'}]
  };
  let pedidos = 0;
  await page.clock.setFixedTime(new Date('2027-01-01T15:30:00Z'));
  await page.route('**/*', r => {
    const req = r.request(), url = new URL(req.url()), rota = url.pathname;
    if (rota.endsWith('/criar_pedido')) pedidos++;
    if (req.method() !== 'GET') return r.abort();
    if (url.origin === origem.host && rota.startsWith('/rest/v1/')) {
      const tabela = rota.split('/').pop();
      return r.fulfill({json: catalogo[tabela] || [], headers:{'Access-Control-Allow-Origin':'*'}});
    }
    if (url.origin !== loja) return r.abort();
    if (rota === '/config.js') return r.fulfill({contentType:'application/javascript',
      body:'window.DM_CONFIG={SUPABASE_URL:"'+origem.host+'",SUPABASE_KEY:"sb_publishable_teste"}; window.DM_svg=()=>"";'});
    if(rota === '/bordeaux/catalogo.json')return r.fulfill({json:{...catalogo,updated:'2027-01-01T15:30:00Z'}});
    const file = path.resolve(RAIZ, '.' + rota + (rota.endsWith('/') ? 'index.html' : ''));
    if (!file.startsWith(RAIZ + path.sep)) return r.abort();
    return r.fulfill({path:file});
  });
  page.setDefaultTimeout(5000);
  await page.goto(loja + '/bordeaux/');
  await page.waitForFunction(() => document.querySelector('#source').textContent.includes('consultada'));
  await page.locator('.hero .cream').click();
  await page.locator('dialog [data-act=plus]').first().click();
  await page.locator('.picked [data-act=plus]').click();
  await page.locator('.option:not(.picked) [data-act=plus]').click();
  await page.locator('[data-act=add]').click();
  await page.locator('[data-act=review]').click();
  return () => pedidos;
}
module.exports = {
  'transfere duas opções para a loja sem criar pedido': async ({page}) => {
    const pedidos = await preparar(page);
    await page.locator('[data-act=continue]').click();
    await page.waitForURL(loja+'/?app=1');
    await page.waitForSelector('[data-sacola=continuar]');
    assert.match(await page.locator('.dlg-sacola').innerText(), /116,70/);
    const cart = await page.evaluate(() => JSON.parse(localStorage.getItem('dm_encomenda_v1')).carrinho);
    assert.deepEqual(Object.keys(cart).sort(), opcoes.map(nome => codigo+'||'+nome));
    assert.deepEqual(opcoes.map(nome => cart[codigo+'||'+nome].q),[2,1]);
    assert.equal(pedidos(),0);
  },
  'preserva uma sacola diferente que já estava no site': async ({page}) => {
    const pedidos = await preparar(page);
    const anterior = JSON.stringify({carrinho:{outro:{q:1,obs:'Manter'}}});
    await page.evaluate(s => localStorage.setItem('dm_encomenda_v1',s),anterior);
    await page.locator('[data-act=continue]').click();
    await page.waitForSelector('.note');
    assert.match(await page.locator('.note').innerText(), /outra sacola/);
    assert.equal(await page.evaluate(()=>localStorage.getItem('dm_encomenda_v1')),anterior);
    assert.equal(pedidos(),0);
  },
};
