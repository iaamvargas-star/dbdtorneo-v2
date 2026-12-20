import { createClient } from "@supabase/supabase-js";

const rawUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
const SUPABASE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SECRET_KEY ||
  ""
).trim();

const validUrl = rawUrl.startsWith("https://") ? rawUrl : "";

const supabase =
  validUrl && SUPABASE_KEY
    ? createClient(validUrl, SUPABASE_KEY, {
        auth: { persistSession: false },
      })
    : null;

function getClientIp(req) {
  const candidates = [
    req.headers["x-vercel-forwarded-for"],
    req.headers["x-forwarded-for"],
    req.headers["x-real-ip"],
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const ip = String(raw).split(",")[0].trim();
    if (ip) return ip;
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método no permitido." });
  }

  if (!supabase) {
    return res.status(500).json({
      error: "Faltan variables de entorno de Supabase en Vercel o SUPABASE_URL es inválida.",
    });
  }

  const { discord, dbdId, plataforma, pais, rol } = req.body || {};
  const cleanDiscord = String(discord || "").trim();
  const cleanDbdId = String(dbdId || "").trim();
  const cleanPlat = String(plataforma || "").trim();
  const cleanPais = String(pais || "").trim();
  const cleanRol = String(rol || "").trim();

  if (!cleanDiscord || !cleanDbdId || !cleanPlat || !cleanRol) {
    return res.status(400).json({
      error: "Completa todos los campos obligatorios.",
    });
  }

  const ip = getClientIp(req);

  if (ip) {
    const { data: existingIp, error: ipErr } = await supabase
      .from("tournament_players")
      .select("uid")
      .eq("ip", ip)
      .limit(1);

    if (ipErr) {
      return res.status(500).json({
        error: "Error verificando IP: " + ipErr.message,
      });
    }
    if (existingIp && existingIp.length > 0) {
      return res.status(409).json({
        error: "Ya existe una inscripción registrada desde esta conexión.",
      });
    }
  }

  const uid = `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const emptyMatch = {
    map: "Sin confirmar",
    confirmedMap: false,
    killer: "Sin confirmar",
    count: 0,
    rawScore: 0,
    roundedScore: 0,
  };

  const row = {
    uid,
    discord: cleanDiscord,
    dbd_id: cleanDbdId,
    plataforma: cleanPlat,
    pais: cleanPais,
    rol: cleanRol,
    match1: emptyMatch,
    match2: emptyMatch,
    ip,
  };

  const { data, error } = await supabase
    .from("tournament_players")
    .insert(row)
    .select("uid,discord,dbd_id,plataforma,pais,rol,match1,match2")
    .single();

  if (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        error: "Ese Discord, ID de DBD o IP ya está inscrito.",
      });
    }
    return res.status(500).json({
      error: "No se pudo guardar la inscripción: " + error.message,
    });
  }

  return res.status(200).json({ ok: true, player: data });
}
