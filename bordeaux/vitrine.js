import {
  shop,
  official,
  money,
  readLive,
  catalog,
  hour,
  idOf,
  inspect,
  transfer,
  subtotal,
  salvador,
} from "./loja.js";
const $ = (s) => document.querySelector(s),
  dlg = $("dialog");
const html = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const icon = (n) =>
  `<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#${n}"/></svg>`;
const btn = (act, body, cls = "", id = "", label = "") =>
  `<button data-act="${act}" class="${cls}" data-id="${html(id)}" ${label ? 'aria-label="' + html(label) + '"' : ""}>${body}</button>`;
const get = (k, d) => {
  if (window.DM_PACK) return d;
  try {
    return JSON.parse(localStorage.getItem("dm5-" + k)) ?? d;
  } catch {
    return d;
  }
};
const save = (k, d) => {
  if (window.DM_PACK) return false;
  try {
    localStorage.setItem("dm5-" + k, JSON.stringify(d));
    return true;
  } catch {
    return false;
  }
};
const clean = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const amount = (q) => q.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
let source,
  data,
  store,
  live = false,
  busy = false,
  mode = "home",
  category = "",
  query = "",
  favorites = get("likes", []),
  bag = get("bag", {}),
  timer,
  draft = {},
  active = "",
  view = "",
  removed,
  news = "",
  sharpen = get("sharp", true);
function toast(t) {
  $("#toast").textContent = t;
  $("#toast").hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($("#toast").hidden = true), 2500);
}
function localTime() {
  return new Date(data.updated).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Bahia",
  });
}
function name(p) {
  return { 9: "Marmita Di Mercatto", 10: "Sopas", 11: "Mingau" }[
    p.categoria_id
  ] && p.dias_semana?.length
    ? { 9: "Marmita Di Mercatto", 10: "Sopas", 11: "Mingau" }[p.categoria_id]
    : p.nome === "PAO FRANCÊS"
      ? "Pão francês"
      : p.nome;
}
function picture(p, cls = "", loading = "lazy") {
  const path = source.photos[p.photo];
  const src = path
    ? window.DM_PACK?.photos[path] || "midia/" + encodeURIComponent(path)
    : p.photo;
  return `<span class="picture ${cls}">${icon(p.categoria_id === 7 ? "coffee" : "utensils")}${src ? "<img " + (loading === "eager" ? 'fetchpriority="high"' : 'loading="lazy"') + ' src="' + html(src) + '" alt="' + html(p.nome) + '">' : ""}</span>`;
}
document.addEventListener(
  "error",
  (e) => {
    if (e.target.matches?.(".picture img")) e.target.remove();
  },
  true,
);
const like = (p) =>
  `<button data-act="like" data-id="${html(p.codigo)}" class="like" aria-pressed="${favorites.includes(p.codigo)}" aria-label="Favoritar ${html(name(p))}">${icon("heart")}</button>`;
const price = (p) =>
  money(p.price) +
  (p.unidade === "kg"
    ? " / kg"
    : p.unidade === "un"
      ? ""
      : " / " + html(p.unidade));
const windowText = (p) =>
  [hour(p.start), hour(p.end)].filter(Boolean).join(" às ");
const action = (p, text, style = "") =>
  btn("detail", text, style, p.codigo, "Ver " + name(p));
function header() {
  const paused = store.closed || store.cfg.modo_teste;
  const tag = !live
    ? busy
      ? "Atualizando…"
      : "Modo consulta"
    : paused
      ? "Pedidos pausados"
      : store.cfg.entrega_ativa
        ? "Retirada e entrega"
        : "Retirada na loja";
  $("#status").innerHTML =
    icon("map-pin") +
    "<span>Graça, Salvador<small>" +
    tag +
    "</small></span>" +
    icon("chevron-down");
  const sum = inspect(store, bag);
  $("nav").innerHTML = [
    ["home", "Início", "house"],
    ["all", "Cardápio", "layout-grid"],
    ["likes", "Favoritos", "heart"],
    ["basket", "Sacola", "shopping-bag"],
  ]
    .map(([act, label, i]) => {
      const full = act === "basket" && sum.lines.length;
      return `<button data-act="${act}" ${mode === act ? 'aria-current="page"' : ""} aria-label="${label}${full ? " · " + money(sum.total) : ""}" class="${full ? "full" : ""}">${icon(i)}<span>${full ? money(sum.total) : label}</span>${full ? "<b>" + sum.lines.length + "</b>" : ""}</button>`;
    })
    .join("");
  $("#source").innerHTML =
    icon(live ? "circle-check" : "info") +
    (live
      ? "Loja consultada às " + localTime()
      : busy
        ? "Consultando a loja…"
        : "Cópia para consulta");
  document.body.classList.toggle("sharp", sharpen);
}
function smallCard(p) {
  const subtitle = p.soldOut
    ? "Esgotado"
    : p.expired
      ? "Prazo encerrado"
      : p.choices.length
        ? p.choices.length + " opções"
        : p.valor_estimado
          ? "Valor estimado"
          : p.subcategoria || p.category;
  return `<article class="tile">${action(p, picture(p), "tap")}${like(p)}
 <div class="meta"><div>${action(p, html(name(p)), "name")}<small>${html(subtitle)}</small></div></div>
 <div class="price"><b>${price(p)}</b>${action(p, icon(p.soldOut ? "info" : "plus"), "plus")}</div></article>`;
}
function home() {
  const find = (id) =>
    store.items.find((p) => p.categoria_id === id && p.dias_semana?.length);
  const lead =
    find(9) ||
    store.items.find((p) => p.photo && p.destaque) ||
    store.items.find((p) => p.photo) ||
    store.items[0];
  if (!lead)
    return (
      "<h1>Cardápio</h1><p>Nenhum produto publicado neste momento.</p>" +
      btn("refresh", "Consultar novamente", "cta")
    );
  const next = [find(10), find(11)].filter((p) => p && p !== lead);
  let names = lead.choices
    .filter((i) => !lead.sold.includes(i))
    .map((s) => s.split(",")[0])
    .join(" · ");
  const day = store.day.label;
  const start = lead.categoria_id === 9;
  return `<div class="day">${icon("sun")}${html(day)}</div>
 <div class="intro"><h1>Cardápio <em>de hoje</em></h1>${btn("week", icon("calendar-days") + " Semana", "see agenda")}</div>
 <div class="today"><section class="hero">
 <div class="heroTop"><div class="heroPhoto">${btn("zoom", picture(lead, "", "eager") + "<span>" + icon("expand") + "</span>", "tap", lead.codigo, "Ampliar foto")}${like(lead)}</div>
 <div class="lead"><div class="eyeline">${icon("concierge-bell")}${html(lead.category)}</div>
 <h2>${start ? "Marmita <em>Di Mercatto</em>" : html(name(lead))}</h2>
 <div class="hours">${icon("clock-3")}${html(windowText(lead) || lead.unidade)}</div></div></div>
 ${names ? "<p>" + html(names) + "</p>" : ""}
 <div class="heroFoot"><b>${price(lead)}</b>${action(lead, (lead.soldOut ? "Esgotado" : start ? "Ver pratos" : "Ver opções") + icon("arrow-right"), "cream")}</div></section>
 <section class="later">${next.length ? `<div class="section"><h2>${store.day.hm < (next[0].start || "15:00") ? "Para mais tarde" : "Sopas e mingau"}</h2><span class="hours">${icon("moon")}${html(windowText(next[0]))}</span></div><div class="grid">${next.map(smallCard).join("")}</div>` : ""}</section></div>
 <div class="section discover"><h2>Explore a loja</h2>${btn("all", "Ver tudo " + icon("chevron-right"), "see")}</div>
 <div class="categories">${store.categories
   .filter((c) => ![9, 10, 11].includes(c.id))
   .map((c) =>
     btn(
       "category",
       icon(c.id === 7 ? "coffee" : "store") +
         html(c.id === 8 ? "Padaria" : c.nome) +
         icon("chevron-right"),
       "category",
       c.id,
     ),
   )
   .join("")}</div>
 ${btn("orders", icon("receipt-text") + " Acompanhar pedidos no site " + icon("arrow-up-right"), "track")}`;
}
function results() {
  const list = store.categories
    .flatMap((c) => store.items.filter((p) => p.categoria_id === c.id))
    .concat(store.items.filter((p) => p.categoria_id == null))
    .filter(
      (p) =>
        (mode !== "likes" || favorites.includes(p.codigo)) &&
        (!category || String(p.categoria_id) === category) &&
        clean(
          [
            p.nome,
            name(p),
            p.category,
            p.descricao,
            p.subcategoria,
            ...p.choices,
          ].join(" "),
        ).includes(clean(query.trim())),
    );
  $("#listing").innerHTML =
    '<div class="count">' +
    list.length +
    (list.length === 1 ? " produto" : " produtos") +
    "</div>" +
    (list.length
      ? '<div class="grid">' + list.map(smallCard).join("") + "</div>"
      : '<div class="empty">' +
        icon(mode === "likes" ? "heart" : "search") +
        "<h2>" +
        (mode === "likes" && !favorites.length
          ? "Guarde seus preferidos"
          : "Nada por aqui") +
        "</h2><p>" +
        (mode === "likes" && !favorites.length
          ? "Toque no coração para salvar os produtos que você adora."
          : "Experimente outro nome ou categoria.") +
        "</p>" +
        btn("all", "Ver todo o cardápio", "cta") +
        "</div>");
}
function render() {
  header();
  const search = mode !== "home";
  const wasFocus = document.activeElement?.id === "query";
  $("#page").innerHTML = search
    ? `<h1 class="listTitle">${mode === "likes" ? "Meus <em>favoritos</em>" : "Todo o <em>cardápio</em>"}</h1>
 <label class="search">${icon("search")}<input id="query" type="search" value="${html(query)}" aria-label="Pesquisar" placeholder="Buscar produtos ou sabores"></label>
 <div class="chips">${[{ id: "", nome: "Tudo" }, ...store.categories].map((c) => btn("filter", html(c.id === 8 ? "Padaria" : c.nome), category === String(c.id) ? "selected" : "", c.id)).join("")}</div><div id="listing"></div>`
    : home();
  if (search) {
    results();
    const chips = $(".chips"),
      chosen = $(".chips .selected");
    if (chosen)
      chips.scrollLeft =
        chosen.offsetLeft - chips.clientWidth / 2 + chosen.clientWidth / 2;
    $("#query").oninput = (e) => {
      query = e.target.value;
      results();
    };
    if (wasFocus) $("#query").focus();
  }
}
function sheet(title, content, foot = "", back = "close") {
  dlg.innerHTML = `<div class="bar">${back === "close" ? "<span></span>" : btn(back, icon("arrow-left"), "circle", "", "Voltar")}<h2 id="title">${title}</h2>${btn("close", icon("x"), "circle", "", "Fechar")}</div><div class="content">${content}</div>${foot ? '<div class="foot">' + foot + "</div>" : ""}`;
  if (!dlg.open) dlg.showModal();
}
function step(key, q, canAdd) {
  return `<div class="step">${btn("minus", icon("minus"), "minus", key, "Diminuir quantidade")}<b>${amount(q)}</b><button data-act="plus" data-id="${html(key)}" aria-label="Aumentar quantidade" ${canAdd ? "" : "disabled"}>${icon("plus")}</button></div>`;
}
const allowed = (p, q) =>
  p.maximo == null || q + p.step <= Number(p.maximo) + 1e-7;
function detail(code, reset = true) {
  const p = store.byCode.get(code);
  if (!p) return;
  if (reset) draft = {};
  const scroll = reset ? 0 : $(".content")?.scrollTop || 0;
  active = code;
  view = "detail";
  const choices = p.choices.length ? p.choices : [""];
  const unavailable = p.soldOut || p.expired;
  const rows = choices
    .map((opt, i) => {
      const key = idOf(p, opt),
        q = draft[key]?.q || 0;
      const [title, ...sides] = (opt || name(p)).split(", ");
      return `<div class="option ${q ? "picked" : ""}"><div><b>${html(title)}</b><small>${html(sides.join(", ") || (!opt && p.peso_unidade_g ? "Cerca de " + p.peso_unidade_g + " g por unidade" : !opt && p.unidade === "kg" ? "Quantidade em kg" : ""))}</small></div>
 ${unavailable || p.sold.includes(opt) ? "<small>Indisponível</small>" : q ? step(key, q, allowed(p, q + (bag[key]?.q || 0))) : btn("plus", icon("plus"), "plus", key, "Adicionar " + title)}</div>`;
    })
    .join("");
  const total = inspect(store, draft).total;
  const hint = !live
    ? "Preço para consulta. Confirme no site da loja."
    : store.closed
      ? "Pedidos pausados. Você pode guardar sua seleção."
      : p.status
        ? p.status + ". Guarde a seleção para conferir mais tarde."
        : p.valor_estimado
          ? "O valor final depende do peso."
          : "";
  sheet(
    html(name(p)),
    `<div class="feature">${btn("zoom", picture(p, "", "eager"), "tap", p.codigo, "Ver foto inteira")}${like(p)}<div><small>${html(p.category)} · ${html(windowText(p) || "Di Mercatto")}</small><b>${price(p)}</b></div></div><p>${html(p.descricao)}</p>
 <h3>${html(p.opcoes?.titulo || "Quantidade")}</h3>${rows}`,
    (hint ? "<small>" + html(hint) + "</small>" : "") +
      `<button class="cta" data-act="add" ${!Object.keys(draft).length ? "disabled" : ""}>${store.closed || !live || p.status ? "Guardar na sacola" : "Adicionar à sacola"}${total ? " · " + money(total) : ""}</button>`,
  );
  $(".content").scrollTop = scroll;
}
function syncBag() {
  if (!save("bag", bag) && !window.DM_PACK)
    toast("Não foi possível salvar neste navegador.");
  header();
}
function basket() {
  view = "basket";
  const check = inspect(store, bag);
  const undo = removed
    ? btn("undo", icon("rotate-ccw") + " Desfazer remoção", "track")
    : "";
  const empty =
    '<div class="empty">' +
    icon("shopping-bag") +
    "<h2>Sua sacola está vazia</h2>" +
    btn("home", "Explorar cardápio", "cta") +
    "</div>";
  const rows = check.lines
    .map(
      (
        i,
      ) => `<div class="item">${i.p ? picture(i.p) : ""}<div><b>${html(i.opt ? i.opt.split(",")[0] : i.name)}</b><small>${html(i.p?.category || "")} ${i.error ? " · " + html(i.error) : ""}</small>
 ${i.error === "Preço atualizado" ? btn("accept", "Aceitar novo preço", "see", i.key) : ""}
 <div class="between">${i.p ? step(i.key, i.q, !i.error && allowed(i.p, i.q)) : btn("remove", "Retirar", "see", i.key)}<strong>${i.p ? money(i.amount) : ""}</strong></div></div>${btn("remove", icon("x"), "circle", i.key, "Remover item")}</div>`,
    )
    .join("");
  const reason = window.DM_PACK
    ? "Cópia para consulta. A lista não é transferida ao site."
    : !live
      ? "Você está vendo uma cópia. Conecte-se para verificar os preços."
      : store.closed
        ? "A loja pausou os pedidos. Sua seleção fica guardada neste aparelho."
        : check.incompatible
          ? "Os pratos do dia e os itens que exigem antecedência precisam de sacolas separadas."
          : check.mixed
            ? "Finalize as encomendas de cada campanha separadamente."
            : store.cfg.modo_teste
              ? "A loja está em modo de teste."
              : !check.valid
                ? "Revise os itens sinalizados antes de continuar."
                : official
                  ? "Retirada, entrega e pagamento serão confirmados no site da loja."
                  : "Esta prévia não envia pedidos. A sacola só passa automaticamente no domínio da loja.";
  const estimate = check.lines.some((i) => i.p?.valor_estimado);
  sheet(
    "Sua <em>sacola</em>",
    (news ? '<p class="note" role="status">' + html(news) + "</p>" : "") +
      (rows
        ? rows +
          undo +
          btn("home", icon("plus") + " Escolher mais produtos", "track")
        : undo + empty),
    rows
      ? `<div class="between">Subtotal${estimate ? " estimado" : ""}<b>${money(check.total)}</b></div><small>${reason}</small>
 ${btn(window.DM_PACK ? "go" : "review", window.DM_PACK ? "Conferir no site da loja" : busy ? "Consultando a loja…" : check.valid && live ? "Revisar seleção " + icon("arrow-right") : "Verificar disponibilidade " + icon("refresh-cw"), "cta")}`
      : "",
  );
}
function review() {
  view = "review";
  const check = inspect(store, bag);
  sheet(
    "Revisar <em>seleção</em>",
    check.lines
      .map(
        (i) =>
          `<div class="option"><div>${html(i.p.nome)}<small>${amount(i.q)} × ${html(i.opt || i.p.unidade)}</small></div><b>${money(i.amount)}</b></div>`,
      )
      .join("") +
      "<p>" +
      (official
        ? "A próxima etapa abre o site oficial com esta sacola. Você ainda vai confirmar os dados e o envio."
        : "Prévia fora do domínio oficial. Copie a lista para consultar ao escolher os produtos no site. A sacola não será transferida por este link.") +
      "</p>",
    `<div class="between">Subtotal <b>${money(check.total)}</b></div>` +
      (official
        ? btn("continue", "Continuar na loja " + icon("arrow-right"), "cta")
        : btn("copy", "Copiar minha lista", "cta") +
          btn("go", "Abrir site de encomendas ↗", "track")),
    "basket",
  );
}
function week(offset = 0) {
  view = "week";
  const plan = Array.from({ length: 7 }, (_, i) =>
    catalog(data, Date.now() + 86400000 * i),
  );
  const day = plan[offset];
  const daily = day.items.filter((p) => p.dias_semana?.length);
  const days = plan
    .map(
      ({ day }, i) =>
        `<button data-act="day" data-id="${i}" aria-pressed="${offset === i}" aria-label="${html(day.label)}"><span>${i === 0 ? "Hoje" : day.label.slice(0, 3)}</span><b>${day.iso.slice(-2)}</b></button>`,
    )
    .join("");
  const listing = daily
    .map(
      (p) =>
        `<section class="weekFood"><div class="pair">${picture(p)}<div><small>${html(windowText(p))}</small><h3>${html(name(p))}</h3><b>${price(p)}</b></div></div>${p.choices
          .map((item) => {
            const [title, ...sides] = item.split(", ");
            return (
              '<div class="dishLine"><b>' +
              html(title) +
              "</b>" +
              (sides.length
                ? "<small>" + html(sides.join(", ")) + "</small>"
                : "") +
              (offset === 0 && p.sold.includes(item)
                ? "<small>Esgotado</small>"
                : "") +
              "</div>"
            );
          })
          .join("")}</section>`,
    )
    .join("");
  sheet(
    "À mesa <em>na semana</em>",
    `<div class="week">${days}</div><h2 class="dateLabel">${html(day.day.label)}</h2>${listing || "<p>A loja ainda não publicou opções para este dia.</p>"}`,
    "<small>Programação da loja sujeita a alterações. Os pratos do dia só podem ser pedidos no próprio dia.</small>" +
      btn("home", "Voltar ao cardápio de hoje", "cta"),
  );
}

function info() {
  view = "info";
  sheet(
    "Di Mercatto",
    `<div class="store">${icon("map-pin")}<h2>Graça, Salvador</h2><p>${live ? "Consulta à loja" : "Última cópia"} · ${html(new Date(data.updated).toLocaleString("pt-BR", { timeZone: "America/Bahia" }))}</p></div>
 <h3>${store.closed ? "Encomendas pausadas" : "Sobre o atendimento"}</h3>
 <p>${store.closed ? "O prazo informado pela loja terminou." + (store.reopen > Date.now() ? " Reabertura em " + new Date(store.reopen).toLocaleString("pt-BR", { timeZone: "America/Bahia" }) + "." : " Ainda não há uma data de reabertura.") : "A disponibilidade depende do horário e do produto."} ${store.cfg.entrega_ativa ? "Retirada ou entrega, conforme a cobertura da loja." : "Retirada na loja."}</p>
 <p>${official ? "A confirmação é feita no site de encomendas." : "Prévia com catálogo da loja. A sacola fica neste navegador e não é enviada ao site."}</p>
 ${window.DM_PACK ? "" : btn("refresh", icon("refresh-cw") + " Atualizar cardápio", "track")}${btn("orders", "Consultar meus pedidos no site ↗", "track")}`,
    btn("go", "Abrir site da loja " + icon("arrow-up-right"), "cta"),
  );
}
function zoom(code) {
  const p = store.byCode.get(code);
  if (!p) return;
  const from = view === "detail";
  view = "zoom";
  active = code;
  sheet(
    html(name(p)),
    picture(p, "wide", "eager"),
    btn("sharp", sharpen ? "Ver original" : "Realçar nitidez", "cta"),
    from ? "back" : "close",
  );
}
let pending;
function update() {
  if (pending) return pending;
  if (window.DM_PACK) {
    live = false;
    busy = false;
    store = catalog(data);
    render();
    return;
  }
  busy = true;
  pending = (async () => {
    try {
      const fresh = await readLive(source);
      const next = catalog(fresh);
      data = fresh;
      store = next;
      live = true;
      save("catalog", fresh);
    } catch {
      live = false;
      store = catalog(data);
    } finally {
      busy = false;
      pending = null;
    }
    render();
    if (dlg.open) {
      if (view === "basket") basket();
      if (view === "info") info();
      if (view === "detail") {
        if (store.byCode.has(active)) detail(active, false);
        else dlg.close();
      }
    }
  })();
  return pending;
}
function adjust(key, sign, clear = false) {
  const [code, opt] = key.split("||"),
    p = store.byCode.get(code);
  const obj = view === "detail" ? draft : bag;
  const q = obj[key]?.q || 0;
  if (sign > 0 && (!p || p.soldOut || p.expired || p.sold.includes(opt)))
    return;
  const next = clear ? 0 : q ? Number((q + sign * p.step).toFixed(3)) : p.min;
  if (
    !clear &&
    ((!q && sign < 0) ||
      (sign > 0 &&
        p.maximo != null &&
        next + (obj === draft ? bag[key]?.q || 0 : 0) > Number(p.maximo)))
  )
    return;
  if (clear || next < p.min) {
    if (obj === bag) removed = [key, bag[key]];
    delete obj[key];
  } else
    obj[key] = { q: next, name: p.nome, price: obj[key]?.price ?? p.price };
  if (obj === draft) return detail(code, false);
  if (!clear && next >= p.min) removed = null;
  const pos = $(".content").scrollTop;
  syncBag();
  basket();
  $(".content").scrollTop = pos;
}
function add() {
  const next = { ...bag };
  removed = null;
  for (const [key, item] of Object.entries(draft)) {
    const [code, opt] = key.split("||"),
      p = store.byCode.get(code),
      q = Number(((next[key]?.q || 0) + item.q).toFixed(3));
    if (
      !p ||
      p.expired ||
      p.soldOut ||
      p.sold.includes(opt) ||
      p.price !== item.price ||
      (p.choices.length && !p.choices.includes(opt)) ||
      (p.maximo != null && q > Number(p.maximo))
    ) {
      detail(active);
      $(".foot small")?.remove();
      $(".foot").prepend("As opções mudaram. Confira a seleção.");
      return;
    }
    next[key] = { ...item, q, price: next[key]?.price ?? item.price };
  }
  bag = next;
  news = "";
  syncBag();
  basket();
}
function likeToggle(code, button) {
  favorites = favorites.includes(code)
    ? favorites.filter((i) => i !== code)
    : [...favorites, code];
  if (!save("likes", favorites) && !window.DM_PACK)
    toast("Favoritos disponíveis apenas nesta sessão.");
  document.querySelectorAll("[data-act=like]").forEach((b) => {
    if (b.dataset.id === code)
      b.setAttribute("aria-pressed", favorites.includes(code));
  });
  if (mode === "likes") results();
}
function nav(act, id) {
  if (dlg.open) dlg.close();
  query = "";
  category = act === "category" ? id : "";
  mode = ["search", "category"].includes(act) ? "all" : act;
  render();
  window.scrollTo(0, 0);
  if (act === "search") $("#query").focus();
}
async function proceed(act, b) {
  b.disabled = true;
  const prior = JSON.stringify(bag);
  b.textContent = "Consultando a loja…";
  news = "";
  await update();
  if (
    !dlg.open ||
    prior !== JSON.stringify(bag) ||
    view !== (act === "review" ? "basket" : "review")
  )
    return;
  const check = inspect(store, bag);
  if (!live || !check.valid) {
    news = window.DM_PACK
      ? "Esta cópia é para consulta. Confira a disponibilidade no site oficial."
      : live
        ? "Disponibilidade atualizada. Confira as condições abaixo."
        : "Não foi possível confirmar com a loja. Tente novamente.";
    basket();
    return;
  }
  if (act === "review") return review();
  if (!official) return;
  try {
    transfer(store, bag, localStorage);
    location.assign(shop + "?app=1");
  } catch (e) {
    news = e.message;
    basket();
  }
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b || !store || b.disabled) return;
  const { act, id } = b.dataset;
  switch (act) {
    case "home":
    case "all":
    case "likes":
    case "search":
    case "category":
      return nav(act, id);
    case "filter":
      category = id;
      render();
      return;
    case "like":
      return likeToggle(id, b);
    case "week":
      return week();
    case "day":
      return week(Number(id));
    case "info":
      return info();
    case "refresh":
      if (window.DM_PACK) return location.assign(shop);
      b.disabled = true;
      b.textContent = "Consultando…";
      await update();
      return;
    case "detail":
      return detail(id);
    case "back":
      return detail(active, false);
    case "sharp":
      sharpen = !sharpen;
      save("sharp", sharpen);
      header();
      b.textContent = sharpen ? "Ver original" : "Realçar nitidez";
      return;
    case "zoom":
      return zoom(id);
    case "close":
      return dlg.close();
    case "plus":
    case "minus":
    case "remove":
      return adjust(id, act === "plus" ? 1 : -1, act === "remove");
    case "add":
      return add();
    case "basket":
      news = "";
      return basket();
    case "accept":
      bag[id].price = store.byCode.get(id.split("||")[0]).price;
      syncBag();
      return basket();
    case "undo":
      if (removed) {
        bag[removed[0]] = removed[1];
        removed = null;
        syncBag();
        basket();
      }
      return;
    case "review":
    case "continue":
      return proceed(act, b);
    case "orders":
      location.assign(shop + "#pedidos");
      return;
    case "go":
      location.assign(shop);
      return;
    case "copy": {
      const text = inspect(store, bag)
        .lines.map(
          (i) => amount(i.q) + " × " + i.name + (i.opt ? " — " + i.opt : ""),
        )
        .join("\n");
      try {
        await navigator.clipboard.writeText(text);
        b.textContent = "Lista copiada";
      } catch {
        const el = document.createElement("textarea");
        el.value = text;
        el.readOnly = true;
        $(".content").append(el);
        el.select();
      }
    }
  }
});
dlg.onclose = () => {
  view = "";
  removed = null;
  news = "";
};
async function start() {
  const local = async (path) =>
    window.DM_PACK?.[path] || (await fetch(path)).json();
  source = await local("origem.json");
  const backup = await local("catalogo.json"),
    saved = get("catalog", null);
  data =
    saved && Date.parse(saved.updated) > Date.parse(backup.updated)
      ? saved
      : backup;
  store = catalog(data);
  busy = true;
  render();
  if (!window.DM_PACK && "serviceWorker" in navigator)
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  await update();
  window.addEventListener("online", update);
  window.addEventListener("offline", () => {
    live = false;
    header();
    if (view === "review" || view === "basket") basket();
    else if (view === "info") info();
  });
  function tick() {
    if (document.hidden) return;
    const day = salvador();
    if (day.iso !== store.day.iso || day.hm !== store.day.hm) {
      store = catalog(data);
      if (!dlg.open) render();
      else if (view === "basket" || view === "review") basket();
    }
    if (
      !dlg.open &&
      Date.now() - Date.parse(data.updated) > 180000 &&
      navigator.onLine &&
      !window.DM_PACK
    )
      update();
  }
  setInterval(tick, 30000);
  document.addEventListener("visibilitychange", tick);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) update();
  });
}
start().catch(() => {
  $("#page").innerHTML =
    '<h1>Di Mercatto</h1><p>Não foi possível abrir o cardápio.</p><a href="' +
    shop +
    '">Abrir o site de encomendas</a>';
});
