// Testes da página de acompanhar pedido (acompanhar.html) com Supabase simulado.
const { simularSupabase, afirmar } = require('./lib');
const item = (codigo, nome, q, sub) => ({ codigo, nome, quantidade: q, unidade: 'un', subtotal_centavos: sub, opcao: null });
const base0 = { numero: 'NAT-0999', cliente: 'Cliente', modalidade: 'retirada', data_desejada: '2099-12-24', horario: '10:00', status: 'confirmado', total_centavos: 45000, total_estimado: false, versao: 1, itens: [item('900001', 'Kit Teste Ceia', 1, 45000)] };
async function abrir(page, base, pedido, extra) {
  const est = { concordou: null };
  await simularSupabase(page, [
    ...(extra || []),
    ['/rpc/acompanhar_pedido', () => ({ json: pedido })],
    ['/rpc/concordar_alteracao', (u, req) => { est.concordou = JSON.parse(req.postData() || '{}'); pedido.cliente_ok_versao = pedido.versao; return { json: {} }; }],
    ['/configuracoes', [{ chave: 'whatsapp', valor: '5571900000000' }]]
  ]);
  await page.goto(base + '/acompanhar.html?c=tok-teste');
  return est;
}
module.exports = {
  'mostra o pedido e as etapas': async ({ page, base }) => {
    await abrir(page, base, JSON.parse(JSON.stringify(base0)));
    await page.waitForSelector('text=NAT-0999', { timeout: 8000 });
    const t = await page.innerText('#app');
    afirmar(/Etapas do pedido/.test(t) && /Confirmado/.test(t), 'etapas do pedido não apareceram');
    afirmar(/450,00/.test(t), 'total do pedido não apareceu');
    afirmar(!/71900000000|CPF/i.test(t), 'a página não deveria mostrar telefone nem CPF');
  },
  'link com código errado avisa que não achou': async ({ page, base }) => {
    await abrir(page, base, null);
    await page.waitForSelector('text=Não encontramos este pedido', { timeout: 8000 });
  },
  'cliente concorda com a alteração do pedido': async ({ page, base }) => {
    const p = JSON.parse(JSON.stringify(base0));
    Object.assign(p, { versao: 2, motivo: 'Ajuste de teste', original: { itens: [item('900001', 'Kit Teste Ceia', 2, 90000)] } });
    const est = await abrir(page, base, p);
    await page.waitForSelector('#btnOk', { timeout: 8000 });
    const tab = await page.locator('.alterado table').innerText();
    afirmar(/Antes/.test(tab) && /Agora/.test(tab) && /90,00|900,00/.test(tab) && /450,00/.test(tab), 'a comparação antes/agora não mostra os dois valores');
    await page.click('#btnOk');
    await page.waitForSelector('text=Você concordou com esta alteração', { timeout: 8000 });
    afirmar(est.concordou && est.concordou.p_token === 'tok-teste' && est.concordou.p_versao === 2, 'concordar_alteracao chamado com dados errados: ' + JSON.stringify(est.concordou));
  }
};
