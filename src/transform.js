async function run(input) {
  const cf = input.trmnl.plugin_settings.custom_fields_values || {};
  const canteen = cf.mensa_id;
  const group = String(cf.price_group || "students").toLowerCase();
  const base = `https://openmensa.org/api/v2/canteens/${canteen}/days`;

  // the days endpoint answers with a bare array; TRMNL hands it over under `data`
  const raw = input.data !== undefined ? input.data : input;
  const days = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.data) ? raw.data : []);

  // canteen name for the title bar — a failure here must not kill the menu
  let mensaName = "";
  let mensaCity = "";
  try {
    const cres = await fetch(`https://openmensa.org/api/v2/canteens/${canteen}`);
    if (cres.ok) {
      const ctext = await cres.text();
      if (ctext.trim()) {
        const c = JSON.parse(ctext);
        mensaName = c.name || "";
        mensaCity = c.city || "";
      }
    }
  } catch (e) {
    // leave the name empty, the template falls back to the instance name
  }

  const open = days
    .filter(d => d && !d.closed && d.date)
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  const today = new Date(input.trmnl.system.timestamp_utc * 1000)
    .toLocaleDateString("sv-SE", { timeZone: input.trmnl.user.time_zone_iana });

  const upcoming = open.filter(d => d.date >= today);
  const ordered = upcoming.length ? upcoming : open.slice(-3).reverse();

  const eur = v => (v === null || v === undefined)
    ? "—"
    : v.toFixed(2).replace(".", ",") + " €";

  for (const day of ordered.slice(0, 4)) {
    try {
      const date = day.date;
      const res = await fetch(`${base}/${date}/meals`);
      if (!res.ok) continue;               // 404 = nothing published for that day
      const text = await res.text();
      if (!text.trim()) continue;          // empty body, not JSON
      const all = JSON.parse(text);
      if (!Array.isArray(all) || !all.length) continue;

      // group by counter. a big menu gets one dish per counter, a small one two
      const groups = new Map();
      for (const m of all) {
        const cat = (m.category || "Menü").trim();
        if (!groups.has(cat)) groups.set(cat, []);
        groups.get(cat).push(m);
      }
      const perCounter = groups.size > 5 ? 1 : 2;
      const maxItems = 8;

      const meals = [];
      const sections = [];
      for (const [cat, list] of groups) {
        const items = [];
        for (const m of list.slice(0, perCounter)) {
          if (meals.length >= maxItems) break;
          const notes = m.notes || [];
          const p = m.prices || {};
          const prices = {
            students: eur(p.students),
            employees: eur(p.employees),
            pupils: eur(p.pupils),
            others: eur(p.others)
          };
          const item = {
            name: m.name,
            category: cat,
            price: prices[group] || prices.students,
            prices: prices,
            vegan: notes.some(n => /vegan/i.test(n))
          };
          items.push(item);
          meals.push(item);
        }
        if (items.length) sections.push({ name: cat, meals: items });
        if (meals.length >= maxItems) break;
      }

      return {
        heading: "",
        mensa_name: mensaName,
        mensa_city: mensaCity,
        date: date,
        weekday: new Date(date + "T12:00:00Z")
          .toLocaleDateString("de-DE", { weekday: "long", timeZone: "UTC" }),
        day_month: date.slice(8, 10) + "." + date.slice(5, 7) + ".",
        is_today: date === today,
        meal_count: all.length,
        category_count: groups.size,
        price_group: group,
        price_group_label: group.charAt(0).toUpperCase() + group.slice(1),
        meals: meals,
        sections: sections
      };
    } catch (e) {
      // a failed day shouldn't kill the screen — try the next one
    }
  }

  return {
    heading: "no menu published",
    mensa_name: mensaName,
    mensa_city: mensaCity,
    date: "",
    weekday: "",
    day_month: "",
    is_today: false,
    meal_count: 0,
    category_count: 0,
    price_group: group,
    price_group_label: "",
    meals: [],
    sections: []
  };
}
