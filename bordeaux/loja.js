export const shop = "https://encomendas.dimercatto.com.br/";
const db = "https://bovgohsmmvehqmkevsih.supabase.co";
export const official =
  typeof location !== "undefined" && location.origin === new URL(shop).origin;
export const money = (c) =>
  (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function salvador(now = Date.now()) {
  const date = new Date(now - 10800000),
    iso = date.toISOString();
  return {
    iso: iso.slice(0, 10),
    hm: iso.slice(11, 16),
    weekday: date.getUTCDay(),
    label: date.toLocaleDateString("pt-BR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    }),
  };
}
export async function readLive(source) {
  if (source.host !== db) throw Error("Origem inválida");
  const signal = AbortSignal.timeout(10500);
  const cfg = await fetch(shop + "config.js", {
    cache: "no-store",
    signal,
    credentials: "omit",
  });
  if (!cfg.ok) throw Error("Configuração indisponível");
  const text = await cfg.text();
  const key = text.match(
    /SUPABASE_KEY\s*:\s*"(sb_publishable_[a-zA-Z0-9_-]+)"/,
  )?.[1];
  if (!key || !text.includes(db)) throw Error("Confira a conexão da loja");
  const parts = await Promise.all(
    ["categorias", "produtos", "campanhas", "configuracoes"].map(
      async (table) => {
        const path = source.routes[table];
        if (!path.startsWith(table + "?select="))
          throw Error("Consulta inválida");
        const r = await fetch(db + "/rest/v1/" + path, {
          headers: { apikey: key, "Content-Type": "application/json" },
          cache: "no-store",
          signal,
          credentials: "omit",
        });
        if (!r.ok) throw Error("Consulta indisponível");
        let list = await r.json();
        if (!Array.isArray(list)) throw Error("Formato inesperado");
        if (table === "configuracoes") {
          list = list.filter((i) => source.fields.includes(i.chave));
          if (
            !["prazo_data", "prazo_hora", "tema"].every((field) =>
              list.some((i) => i.chave === field),
            )
          )
            throw Error("Sem parâmetros de venda");
        }
        return [table, list];
      },
    ),
  );
  return { ...Object.fromEntries(parts), updated: new Date().toISOString() };
}
function localDate(d) {
  if (!d) return 0;
  const s = String(d).slice(0, 16);
  return Date.parse(s + ":00-03:00");
}
export function catalog(data, now = Date.now()) {
  const day = salvador(now),
    cfg = Object.fromEntries(data.configuracoes.map((x) => [x.chave, x.valor]));
  const until =
    cfg.prazo_data && cfg.prazo_hora
      ? localDate(cfg.prazo_data + "T" + cfg.prazo_hora)
      : 0;
  const reopen = localDate(cfg.prazo_reabre);
  const closed =
    Number.isNaN(until) ||
    !!(until && now >= until && !(reopen > until && now >= reopen));
  const campaigns = new Map(
    data.campanhas
      .filter(
        (k) =>
          (!k.vitrine_de || now >= Date.parse(k.vitrine_de)) &&
          (!k.vitrine_ate || now <= Date.parse(k.vitrine_ate)),
      )
      .map((k) => [k.id, k]),
  );
  const categories = data.categorias.filter(
    (c) => !c.campanha_id || campaigns.has(c.campanha_id),
  );
  const visible = new Map(categories.map((c) => [c.id, c]));
  const items = [];
  for (const p of data.produtos) {
    const c = visible.get(p.categoria_id);
    if (
      (!c && p.categoria_id != null) ||
      (p.dias_semana?.length && !p.dias_semana.includes(day.weekday)) ||
      (cfg.ocultar_sem_foto === true && !p.foto_url)
    )
      continue;
    const campaign = campaigns.get(c?.campanha_id);
    const start = (p.pedido_de || c?.pedido_de || "").slice(0, 5),
      end = (p.pedido_ate || c?.pedido_ate || "").slice(0, 5);
    const choices = p.opcoes?.itens || [],
      sold = p.opcoes?.esgotados || [];
    const soldOut =
      p.esgotado ||
      !!(choices.length && choices.every((i) => sold.includes(i)));
    const expired = campaign?.prazo_em && now >= Date.parse(campaign.prazo_em);
    const status = soldOut
      ? "Esgotado"
      : expired
        ? "Prazo encerrado"
        : p.dias_semana?.length && start && day.hm < start
          ? "A partir das " + hour(start)
          : p.dias_semana?.length && end && day.hm > end
            ? "Encerrado hoje"
            : "";
    if (
      typeof p.codigo !== "string" ||
      p.codigo.includes("||") ||
      !Number.isInteger(p.preco_centavos) ||
      p.preco_centavos < 0
    )
      continue;
    items.push({
      ...p,
      category: c?.nome || "Outros",
      group: c?.campanha_id || 0,
      choices,
      sold,
      start,
      end,
      soldOut,
      expired,
      status,
      min: Number(p.minimo) || 1,
      step: Number(p.incremento) || 1,
      price: p.preco_centavos,
      photo: p.foto_url?.startsWith(
        db + "/storage/v1/object/public/fotos-produtos/",
      )
        ? p.foto_url
        : null,
    });
  }
  return {
    day,
    cfg,
    closed,
    until,
    reopen,
    categories: categories.filter((c) =>
      items.some((p) => p.categoria_id === c.id),
    ),
    items,
    byCode: new Map(items.map((p) => [p.codigo, p])),
  };
}
export function hour(s) {
  return s?.replace(":", "h").replace(/h00$/, "h");
}
export function subtotal(p, q) {
  return Math.round(
    p.price *
      (p.unidade === "kg" && p.peso_unidade_g > 0
        ? Math.round(p.peso_unidade_g * q) / 1000
        : q),
  );
}
export function idOf(p, opt = "") {
  return p.codigo + (opt ? "||" + opt : "");
}
export function inspect(store, bag) {
  const lines = Object.entries(bag).map(([key, item]) => {
    const [code, opt = "", ...rest] = key.split("||"),
      p = store.byCode.get(code);
    const q = item.q;
    let error = !p
      ? "Fora do cardápio"
      : rest.length || (p.choices.length ? !p.choices.includes(opt) : !!opt)
        ? "Opção alterada"
        : p.sold.includes(opt)
          ? "Sabor esgotado"
          : p.status;
    if (p && !error) {
      const steps = (q - p.min) / p.step;
      if (
        !Number.isFinite(q) ||
        q < p.min ||
        (p.maximo != null && q > Number(p.maximo)) ||
        Math.abs(steps - Math.round(steps)) > 1e-6
      )
        error = "Quantidade inválida";
      else if (item.price !== p.price) error = "Preço atualizado";
    }
    return {
      p,
      key,
      opt,
      q,
      error,
      name: p?.nome || item.name,
      amount: p ? subtotal(p, q) : null,
    };
  });
  const mixed = new Set(lines.map((i) => i.p?.group)).size > 1;
  const todayOnly = lines.some((i) => i.p?.dias_semana?.length);
  const requiresNotice = lines.some(
    (i) =>
      i.p &&
      (i.p.antecedencia_dias == null
        ? Math.max(1, Number(store.cfg.antecedencia_dias) || 1)
        : Number(i.p.antecedencia_dias)) > 0,
  );
  const incompatible = todayOnly && requiresNotice;
  return {
    lines,
    mixed,
    incompatible,
    total: lines.reduce((a, i) => a + (i.amount || 0), 0),
    valid:
      !!lines.length &&
      !store.closed &&
      !mixed &&
      !incompatible &&
      !store.cfg.modo_teste &&
      lines.every((i) => !i.error),
  };
}
export function transfer(store, bag, storage) {
  const check = inspect(store, bag);
  if (!check.valid) throw Error("Confira os itens e o funcionamento da loja.");
  const key = "dm_encomenda_v1";
  const old = JSON.parse(storage.getItem(key) || "{}");
  if (!old || typeof old !== "object" || Array.isArray(old))
    throw Error("Abra a loja para revisar a sacola anterior.");
  const cart = Object.fromEntries(
    check.lines.map((i) => [i.key, { q: i.q, obs: "" }]),
  );
  const saved = Object.entries(old.carrinho || {});
  if (saved.length) {
    if (
      saved.length !== check.lines.length ||
      saved.some(([k, v]) => v.q !== cart[k]?.q)
    )
      throw Error(
        "Já há outra sacola no site. Revise ou finalize a anterior na loja antes de continuar.",
      );
    return;
  }
  storage.setItem(
    key,
    JSON.stringify({ ...old, carrinho: cart, salvo_em: Date.now() }),
  );
}
