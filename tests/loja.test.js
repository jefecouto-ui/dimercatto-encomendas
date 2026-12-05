// Testes da loja (index.html) com Supabase simulado.
const { fixture, simularSupabase, afirmar } = require('./lib');
const F = fixture('loja');
const rotasLoja = extra => [...(extra || []), ['/categorias', F.categorias], ['/produtos', F.produtos], ['/configuracoes', F.configuracoes], ['/rpc/registrar_visita', {}]];
async function abrir(page, base, extra, qs) {
  await page.addInitScript(() => { try { localStorage.clear(); sessionStorage.clear(); sessionStorage.setItem('dm_sacola_ok', '1'); } catch (e) {} });
  const ch = await simularSupabase(page, rotasLoja(extra));
  await page.goto(base + '/index.html' + (qs || ''));
  await page.waitForSelector('.cat-tile', { timeout: 10000 });
  return ch;
}
async function abrirCategoria(page, nome) {
  await page.locator('.cat-tile', { hasText: nome }).first().click();
  await page.waitForSelector('text=' + (nome === 'Salgados' ? 'Coxinha Teste (cento)' : 'Kit Teste Ceia 6 pessoas'), { timeout: 8000 });
}
module.exports = {
  'carrega categorias e produtos': async ({ page, base }) => {
    await abrir(page, base);
    afirmar(await page.locator('.cat-tile').count() === 2, 'deveriam aparecer 2 categorias');
    await abrirCategoria(page, 'Salgados');
    afirmar(await page.locator('text=Empada Teste (cento)').count() > 0, 'produto da lista não apareceu');
  },
  'sem estouro lateral da página': async ({ page, base }) => {
    await abrir(page, base);
    const larg = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    afirmar(larg <= 1, 'a página rola para o lado (' + larg + 'px)');
  },
  'sacola → seus dados com aviso de privacidade': async ({ page, base }) => {
    await abrir(page, base);
    await abrirCategoria(page, 'Kits de Ceia');
    await page.locator('[data-acao="mais"]:visible, .btn-add:visible').first().click();
    await page.locator('#barraBtn:visible, button:visible:has-text("Continuar")').first().click();
    await page.waitForSelector('#fNome', { timeout: 8000 });
    const priv = page.locator('.privacidade');
    afirmar(await priv.count() === 1, 'aviso de privacidade não apareceu');
    const href = await priv.locator('a').first().getAttribute('href');
    afirmar(/wa\.me|whatsapp/.test(href || ''), 'link do WhatsApp do aviso de privacidade inválido');
  },
  'cupom pelo link mostra a faixa': async ({ page, base }) => {
    await abrir(page, base, [['/rpc/validar_cupom', { ok: true, codigo: 'TESTE10', percentual: 10, validade: '2099-12-22', categorias: [1, 2], restrito: false }]], '?cupom=TESTE10');
    await page.waitForSelector('#faixaCupom:not([hidden])', { timeout: 8000 });
    afirmar(/TESTE10/.test(await page.textContent('#faixaCupom')), 'faixa do cupom sem o código');
  }
};
