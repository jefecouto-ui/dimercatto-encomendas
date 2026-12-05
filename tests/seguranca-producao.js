// Teste diário contra o banco REAL, como um visitante sem login (só a chave pública do site).
// Não lê dado de cliente e não muda nada: confere que os dados continuam protegidos.
// As tentativas de alteração gravam o mesmo valor que já existe ou miram um registro que não existe: mesmo se passassem, não mudariam nada.
// Não há tentativa de cadastrar nada (um cadastro que passasse ficaria gravado).
const fs = require('fs'), path = require('path');
const cfg = fs.readFileSync(path.join(__dirname, '..', 'config.js'), 'utf8');
const U = cfg.match(/https:\/\/[a-z0-9]+\.supabase\.co/)[0], K = cfg.match(/sb_publishable_[A-Za-z0-9_-]+/)[0];
const H = { apikey: K, 'Content-Type': 'application/json' };
const PROTEGIDAS = ['pedidos', 'pedido_itens', 'pedido_historico', 'pedido_versoes', 'cadastros_novos', 'visitas', 'equipe', 'vendedores', 'cupons', 'cupom_numeros', 'avaliacoes', 'log_exclusoes', 'produtos_fornecedor'];
const PUBLICAS = ['produtos', 'categorias', 'configuracoes'];
const SO_EQUIPE = { definir_vendedor_pedido: { p_pedido_id: -1, p_codigo: null }, assumir_pedido: { p_pedido_id: -1 }, trocar_codigo_vendedor: { p_id: -1, p_novo: 'x' }, definir_numeros_cupom: { p_codigo: 'NAOEXISTE__', p_numeros: [], p_substituir: false }, status_backup: {} };
const recusado = s => s === 401 || s === 403;
(async () => {
  const falhas = [], ok = m => console.log('  ok   ' + m), ruim = m => { falhas.push(m); console.log('  FALHOU ' + m); };
  for (const t of PROTEGIDAS) {
    const r = await fetch(`${U}/rest/v1/${t}?select=*&limit=1`, { headers: H }); const b = await r.text();
    let linhas = 0; try { const j = JSON.parse(b); if (Array.isArray(j)) linhas = j.length; } catch (e) {}
    if (r.ok && linhas > 0) ruim(`${t}: um visitante sem login CONSEGUIU ler dados (${r.status})`);
    else ok(`${t}: leitura sem login bloqueada (${r.status})`);
  }
  for (const t of PUBLICAS) {
    const r = await fetch(`${U}/rest/v1/${t}?select=*&limit=1`, { headers: H });
    if (r.ok) ok(`${t}: leitura pública funcionando (a loja precisa)`); else ruim(`${t}: a loja não consegue ler (${r.status}) — a loja pode estar fora do ar`);
  }
  const escritas = [
    ['configuracoes', 'chave=eq.modo_teste', { chave: 'modo_teste' }],
    ['equipe', 'email=eq.ninguem@teste.invalid', { email: 'ninguem@teste.invalid' }],
    ['pedidos', 'id=eq.-1', { observacoes: null }]
  ];
  for (const [t, filtro, corpo] of escritas) {
    const r = await fetch(`${U}/rest/v1/${t}?${filtro}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify(corpo) });
    const b = await r.text(); // bloqueio vem como 401/403 (sem permissão) ou 2xx com [] (regra de acesso não deixou alterar nenhuma linha)
    if (recusado(r.status) || (r.ok && b.trim() === '[]')) ok(`${t}: alteração sem login recusada`); else ruim(`${t}: alteração sem login NÃO foi recusada (${r.status})`);
  }
  for (const [f, a] of Object.entries(SO_EQUIPE)) {
    const r = await fetch(`${U}/rest/v1/rpc/${f}`, { method: 'POST', headers: H, body: JSON.stringify(a) });
    if (!r.ok) ok(`função ${f}: recusada sem login (${r.status})`); else ruim(`função ${f}: NÃO foi recusada sem login (${r.status})`);
  }
  const ac = await fetch(`${U}/rest/v1/rpc/acompanhar_pedido`, { method: 'POST', headers: H, body: JSON.stringify({ p_token: '0'.repeat(32) }) });
  const acb = await ac.text();
  if (ac.ok && (acb === 'null' || acb === '')) ok('acompanhar pedido: código inventado não acha nada'); else ruim(`acompanhar pedido com código inventado respondeu algo (${ac.status}: ${acb.slice(0, 60)})`);
  console.log(falhas.length ? `\n${falhas.length} problema(s) de segurança encontrado(s)` : '\nDados dos clientes protegidos');
  process.exit(falhas.length ? 1 : 0);
})().catch(e => { console.log('Não consegui testar: ' + e.message); process.exit(1); });
