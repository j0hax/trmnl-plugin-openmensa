// OpenMensa → TRMNL: pick the next open day with published meals and shape it
// for the four layouts. All copy is localized here so the templates stay dumb.

const API = "https://openmensa.org/api/v2/canteens";
const FETCH_TIMEOUT_MS = 8000;
const MAX_CANDIDATE_DAYS = 4; // open days tried per render, all in parallel
const MAX_MEALS = 8;

const I18N = {
  en: {
    locale: "en-GB",
    priceGroup: { students: "Students", employees: "Employees", pupils: "Pupils", others: "Others" },
    defaultCategory: "Menu",
    nextOpen: "next open day",
    nextOpenShort: "next open",
    andMoreOne: "and 1 more",
    andMoreMany: "and {n} more",
    noMenu: "no menu published",
    checkBack: "check back tomorrow",
    notConfigured: "Mensa ID not configured",
    setupHint: "choose a canteen in the plugin settings",
    dayMonth: (date) =>
      new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
    price: (v) => "€" + v.toFixed(2),
  },
  de: {
    locale: "de-DE",
    priceGroup: { students: "Studenten", employees: "Mitarbeitende", pupils: "Schüler", others: "Sonstige" },
    defaultCategory: "Menü",
    nextOpen: "nächster Öffnungstag",
    nextOpenShort: "öffnet wieder",
    andMoreOne: "und 1 weiteres",
    andMoreMany: "und {n} weitere",
    noMenu: "kein Menü veröffentlicht",
    checkBack: "später erneut prüfen",
    notConfigured: "Mensa-ID nicht konfiguriert",
    setupHint: "Mensa in den Plugin-Einstellungen wählen",
    dayMonth: (date) => date.slice(8, 10) + "." + date.slice(5, 7) + ".",
    price: (v) => v.toFixed(2).replace(".", ",") + "\u00A0€",
  },
};

// one fetch that never throws and never hangs: null on any failure
async function fetchJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null; // 404 = nothing published for that day
    const text = await res.text();
    if (!text.trim()) return null; // empty body, not JSON
    return JSON.parse(text);
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function run(input) {
  const settings = (input.trmnl && input.trmnl.plugin_settings) || {};
  const cf = settings.custom_fields_values || {};
  const canteen = String(cf.mensa_id == null ? "" : cf.mensa_id).trim();
  const group = String(cf.price_group || "students").toLowerCase();
  const lang = String(cf.language || "en").toLowerCase().charAt(0) === "d" ? "de" : "en";
  const t = I18N[lang];

  const sys = (input.trmnl && input.trmnl.system) || {};
  const user = (input.trmnl && input.trmnl.user) || {};
  const zone = user.time_zone_iana || "UTC";
  const nowMs = sys.timestamp_utc ? Number(sys.timestamp_utc) * 1000 : Date.now();
  const today = new Date(nowMs).toLocaleDateString("sv-SE", { timeZone: zone });

  const state = {
    heading: "",
    subline: "",
    error_message: "",
    mensa_name: "",
    mensa_city: "",
    subtitle: "",
    date: "",
    weekday: "",
    day_month: "",
    is_today: false,
    meal_count: 0,
    category_count: 0,
    price_group: group,
    price_group_label: t.priceGroup[group] || t.priceGroup.students,
    next_open: t.nextOpen,
    next_open_short: t.nextOpenShort,
    and_more_one: t.andMoreOne,
    and_more_many: t.andMoreMany,
    meals: [],
    sections: [],
  };

  // a missing or malformed id would poll /canteens/undefined — say so instead
  if (!/^\d+$/.test(canteen)) {
    return Object.assign(state, {
      heading: t.notConfigured,
      subline: t.setupHint,
      error_message: t.notConfigured,
    });
  }

  const base = API + "/" + canteen;

  // the days endpoint answers with a bare array; TRMNL hands it over under `data`
  const raw = input.data !== undefined ? input.data : input;
  const days = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.data) ? raw.data : []);

  const open = days
    .filter((d) => d && !d.closed && d.date)
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  const upcoming = open.filter((d) => d.date >= today);
  // fallback when the window has moved past every listed day: the most recent ones
  const ordered = upcoming.length ? upcoming : open.slice(-MAX_CANDIDATE_DAYS).reverse();
  const candidates = ordered.slice(0, MAX_CANDIDATE_DAYS);

  // one concurrent round trip: canteen name/city + the meals of every candidate day
  const settled = await Promise.allSettled([
    fetchJson(base),
    ...candidates.map((day) => fetchJson(base + "/days/" + day.date + "/meals")),
  ]);

  const info = settled[0].status === "fulfilled" ? settled[0].value : null;
  state.mensa_name = (info && info.name) || "";
  state.mensa_city = (info && info.city) || "";
  state.subtitle = [state.mensa_city, state.price_group_label].filter(Boolean).join(" · ");

  let day = null;
  let all = null;
  for (let i = 0; i < candidates.length; i++) {
    const meals = settled[i + 1].status === "fulfilled" ? settled[i + 1].value : null;
    if (Array.isArray(meals) && meals.length) {
      day = candidates[i];
      all = meals;
      break;
    }
  }

  if (!day) {
    return Object.assign(state, {
      heading: t.noMenu,
      subline: t.checkBack,
      error_message: t.noMenu,
    });
  }

  // group by counter. a big menu gets one dish per counter, a small one two
  const groups = new Map();
  for (const m of all) {
    const cat = (m.category || "").trim() || t.defaultCategory;
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(m);
  }
  const perCounter = groups.size > 5 ? 1 : 2;

  const eur = (v) => (v === null || v === undefined) ? "—" : t.price(v);

  const meals = [];
  const sections = [];
  let sawGroupPrice = false;
  for (const [cat, list] of groups) {
    const items = [];
    for (const m of list.slice(0, perCounter)) {
      if (meals.length >= MAX_MEALS) break;
      const notes = m.notes || [];
      const p = m.prices || {};
      sawGroupPrice = sawGroupPrice || p[group] != null;
      const prices = {
        students: eur(p.students),
        employees: eur(p.employees),
        pupils: eur(p.pupils),
        others: eur(p.others),
      };
      const vegan = notes.some((n) => /vegan/i.test(n));
      const item = {
        name: m.name,
        category: cat,
        // fall back to the student price when the chosen group has none
        price: eur(p[group] != null ? p[group] : p.students),
        prices: prices,
        vegan: vegan,
        vegetarian: !vegan && notes.some((n) => /ohne fleisch|vegetar|vegetabil/i.test(n)),
      };
      items.push(item);
      meals.push(item);
    }
    if (items.length) sections.push({ name: cat, meals: items });
    if (meals.length >= MAX_MEALS) break;
  }

  // when the chosen group has no prices on this menu, every shown price fell
  // back to the student price — label it as such so the title bar stays honest
  if (group !== "students" && !sawGroupPrice) {
    state.price_group_label = t.priceGroup.students;
    state.subtitle = [state.mensa_city, state.price_group_label].filter(Boolean).join(" · ");
  }

  return Object.assign(state, {
    date: day.date,
    weekday: new Date(day.date + "T12:00:00Z").toLocaleDateString(t.locale, { weekday: "long", timeZone: "UTC" }),
    day_month: t.dayMonth(day.date),
    is_today: day.date === today,
    meal_count: all.length,
    category_count: groups.size,
    meals: meals,
    sections: sections,
  });
}
