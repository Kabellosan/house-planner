// IKEA Denmark search + product details proxy.
// IKEA has no official public API; this uses the same endpoints ikea.com/dk uses.
// Only signed-in household members can call it, and it only ever talks to IKEA hosts.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";
const CACHE_DAYS = 14;

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

// ---------- vegan check ----------
const SAFE_PHRASES = /(kunst|imiteret|syntetisk\w*|vegansk|faux)\s*-?\s*\w+|\w+(look|effekt|imitation)\b/gi;
const NON_VEGAN: [RegExp, string][] = [
  [/læder|leather|\bnappa|ruskind|suede|skind\b|\bhud\b|kohud|lammeskind|fåreskind/i, "leather/hide"],
  [/(^|[^a-zæøå])(ny|lamme|fåre|merino)?uld(en|ent|ne|blanding|garn)?([^a-zæøå]|$)|\bwool\b/i, "wool"],
  [/(^|[^a-zæøå])(ande|gåse)?dun(e|fyld|blanding)?([^a-zæøå]|$)|\bdown\b|(^|[^a-zæøå])(ande|gåse)?fjer(fyld|blanding)?([^a-zæøå]|$)|feather/i, "down/feathers"],
  [/silke|\bsilk\b/i, "silk"],
  [/kashmir|cashmere|mohair|alpaka|alpaca|angora|kamelhår|hestehår|horsehair/i, "animal hair"],
  [/bivoks|beeswax|\bshellak|shellac/i, "beeswax/shellac"],
];
export function veganCheck(text: string): { vegan: boolean; flags: string[] } {
  const cleaned = (text || "").replace(SAFE_PHRASES, " ");
  const flags = NON_VEGAN.filter(([re]) => re.test(cleaned)).map(([, l]) => l);
  return { vegan: flags.length === 0, flags };
}

// ---------- search ----------
async function search(q: string, size: number) {
  const url = `https://sik.search.blue.cdtapps.com/dk/da/search-result-page?q=${encodeURIComponent(q)}&size=${size}&types=PRODUCT`;
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!r.ok) throw new Error(`IKEA search failed (${r.status})`);
  const d = await r.json();
  const items = d?.searchResultPage?.products?.main?.items ?? [];
  return items
    .map((it: any) => it.product)
    .filter(Boolean)
    .map((p: any) => {
      const nameCheck = veganCheck(`${p.name} ${p.typeName} ${p.mainImageAlt ?? ""}`);
      return {
        itemNo: p.itemNo,
        name: p.name,
        typeName: p.typeName,
        price: p.salesPrice?.numeral ?? null,
        currency: p.salesPrice?.currencyCode ?? "DKK",
        image: p.mainImageUrl,
        url: p.pipUrl,
        measureText: p.itemMeasureReferenceText || null,
        color: p.colors?.map((c: any) => c.hex)?.[0] ?? null,
        nameFlags: nameCheck.flags,
      };
    });
}

// ---------- product details ----------
function extractJsonArray(src: string, from: number): any[] | null {
  const start = src.indexOf("[", from);
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "[") depth++;
    else if (ch === "]" && --depth === 0) {
      try { return JSON.parse(src.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}
const cm = (s?: string) => {
  if (!s) return null;
  const m = s.replace(",", ".").match(/([\d.]+)\s*(mm|cm|m)\b/);
  if (!m) return null;
  const v = parseFloat(m[1]);
  return m[2] === "mm" ? v / 10 : m[2] === "m" ? v * 100 : v;
};
function stripTags(s: string) {
  return s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

async function details(url: string) {
  const u = new URL(url);
  if (u.hostname !== "www.ikea.com" || !u.pathname.startsWith("/dk/")) throw new Error("Only IKEA Denmark product pages are allowed");
  const itemNo = (u.pathname.match(/-([s]?\d{8})\/?$/)?.[1] ?? "").replace(/^s/, "");
  if (itemNo) {
    const { data } = await admin.from("ikea_cache").select("data,fetched_at").eq("item_no", itemNo).maybeSingle();
    if (data && Date.now() - new Date(data.fetched_at).getTime() < CACHE_DAYS * 864e5) return data.data;
  }
  const r = await fetch(u.toString(), { headers: { "User-Agent": UA, "Accept-Language": "da-DK,da;q=0.9" } });
  if (!r.ok) throw new Error(`IKEA product page failed (${r.status})`);
  const html = await r.text();

  // dimensions
  const dims: Record<string, number | null> = {};
  const raw: { name: string; measure: string }[] = [];
  const mp = html.indexOf('"measurementsProps"');
  if (mp >= 0) {
    const arr = extractJsonArray(html, html.indexOf('"measurements"', mp));
    for (const m of arr ?? []) {
      if (!m?.name || !m?.measure) continue;
      raw.push({ name: m.name, measure: m.measure });
      const key = String(m.name).toLowerCase();
      const v = cm(m.measure);
      if (v == null) continue;
      if (key === "bredde" && dims.width == null) dims.width = v;
      else if (key === "dybde" && dims.depth == null) dims.depth = v;
      else if (key === "længde" && dims.length == null) dims.length = v;
      else if (key === "højde" && dims.height == null) dims.height = v;
      else if (key === "diameter" && dims.diameter == null) dims.diameter = v;
      else if (key === "max. højde" && dims.height == null) dims.height = v;
    }
  }
  const width = dims.width ?? dims.diameter ?? dims.length ?? null;
  const depth = dims.depth ?? (dims.width != null ? dims.length : null) ?? dims.diameter ?? null;

  // materials
  let materials = "";
  const ms = html.indexOf('id="SEC_product-details-material-and-care"');
  if (ms >= 0) {
    let chunk = stripTags(html.slice(ms, ms + 30000)).replace(/^id="[^>]*>/, "");
    chunk = chunk.replace(/^.*?Materiale\s/, "");
    const cut = chunk.search(/\b(Vedligeholdelse|Montering og dokumenter|Miljø|Gode at vide)\b/);
    materials = (cut > 0 ? chunk.slice(0, cut) : chunk.slice(0, 1500)).trim();
  }
  const check = veganCheck(materials);
  const out = {
    itemNo,
    width, depth, height: dims.height ?? null, round: dims.diameter != null && dims.width == null,
    measurements: raw,
    materials: materials || null,
    vegan: materials ? check.vegan : null,
    flags: check.flags,
  };
  if (itemNo) await admin.from("ikea_cache").upsert({ item_no: itemNo, data: out, fetched_at: new Date().toISOString() });
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: userData } = await admin.auth.getUser(token);
    if (!userData?.user) return json({ error: "Please sign in" }, 401);

    const body = req.method === "POST" ? await req.json() : Object.fromEntries(new URL(req.url).searchParams);
    if (body.action === "details") {
      const urls: string[] = (Array.isArray(body.urls) ? body.urls : [body.url]).filter(Boolean).slice(0, 12);
      const results = await Promise.all(urls.map(async (u) => {
        try { return { url: u, ...(await details(u)) }; } catch (e) { return { url: u, error: String((e as Error).message) }; }
      }));
      return json({ results });
    }
    const q = String(body.q ?? "").trim().slice(0, 100);
    if (!q) return json({ items: [] });
    const size = Math.min(Math.max(parseInt(body.size ?? "24"), 1), 48);
    return json({ items: await search(q, size) });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
