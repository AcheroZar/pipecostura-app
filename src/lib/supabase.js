import { createClient } from "@supabase/supabase-js";
import { buildCosturaQrCode, buildSpoolQrCode } from "./utils";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || "";
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || "";
const hasConfig = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = hasConfig ? createClient(supabaseUrl, supabaseAnonKey) : null;

function assertSupabase() {
  if (!supabase) {
    throw new Error("Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.");
  }
  return supabase;
}

async function logAuditEntries(tabla, registroId, before = null, after = null, accion) {
  if (!supabase) return;

  const previous = before || {};
  const next = after || {};
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  const changes = [];

  for (const key of keys) {
    const oldValue = previous[key] ?? null;
    const newValue = next[key] ?? null;
    if (accion === "UPDATE" && oldValue === newValue) continue;
    changes.push({
      tabla,
      registro_id: registroId,
      campo_modificado: key,
      valor_anterior: oldValue === null ? null : String(oldValue),
      valor_nuevo: newValue === null ? null : String(newValue),
      accion,
    });
  }

  if (!changes.length) return;

  const { error } = await supabase.from("audit_log").insert(changes);
  if (error) console.warn("No se pudo escribir audit_log", error.message);
}

export async function signIn(email, password) {
  return assertSupabase().auth.signInWithPassword({ email, password });
}

export async function signOut() {
  return assertSupabase().auth.signOut();
}

export async function getSession() {
  return assertSupabase().auth.getSession();
}

export function onAuthChange(callback) {
  return assertSupabase().auth.onAuthStateChange((_event, session) => callback(session));
}

export async function getFactors() {
  const { data, error } = await assertSupabase().from("factors").select("*").order("diametro");
  if (error) throw error;
  return data;
}

export async function getSpools() {
  const { data, error } = await assertSupabase().from("spools").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function createSpool(spool) {
  const client = assertSupabase();
  const payload = {
    ...spool,
    qr_code: spool.qr_code || buildSpoolQrCode(spool.area, spool.linea, spool.spool),
  };
  const { data, error } = await client.from("spools").insert([payload]).select().single();
  if (error) {
    if (error.code === "23505") {
      const { data: existingByQr } = await client.from("spools").select("*").eq("qr_code", payload.qr_code).maybeSingle();
      if (existingByQr) return existingByQr;
      const { data: existingByIdentity } = await client
        .from("spools")
        .select("*")
        .eq("linea", payload.linea)
        .eq("spool", payload.spool)
        .maybeSingle();
      if (existingByIdentity) return existingByIdentity;
    }
    throw error;
  }
  await logAuditEntries("spools", data.id, null, data, "INSERT");
  return data;
}

export async function updateSpool(id, fields) {
  const client = assertSupabase();
  const { data: before, error: beforeError } = await client.from("spools").select("*").eq("id", id).single();
  if (beforeError) throw beforeError;
  const { data, error } = await client.from("spools").update(fields).eq("id", id).select().single();
  if (error) throw error;
  await logAuditEntries("spools", id, before, data, "UPDATE");
  return data;
}

export async function deleteSpool(id) {
  const client = assertSupabase();
  const { data: before, error: beforeError } = await client.from("spools").select("*").eq("id", id).single();
  if (beforeError) throw beforeError;
  const { error } = await client.from("spools").delete().eq("id", id);
  if (error) throw error;
  await logAuditEntries("spools", id, before, null, "DELETE");
}

export async function deleteCostura(id) {
  const client = assertSupabase();
  const { data: before, error: beforeError } = await client.from("costuras").select("*").eq("id", id).single();
  if (beforeError) throw beforeError;
  const { error } = await client.from("costuras").delete().eq("id", id);
  if (error) throw error;
  await logAuditEntries("costuras", id, before, null, "DELETE");
}

export async function getCosturas() {
  const { data, error } = await assertSupabase()
    .from("costuras")
    .select("*, spools(*)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function createCostura(costura) {
  const client = assertSupabase();
  const payload = {
    ...costura,
    qr_code: costura.qr_code || buildCosturaQrCode(costura.area, costura.linea, costura.spool, costura.numero_costura),
  };
  let data = null;
  let error = null;

  ({ data, error } = await client
    .from("costuras")
    .insert([payload])
    .select("*, spools(*)")
    .single());

  if (error && /column "pulgadas"/i.test(error.message || "")) {
    const { pulgadas, ...payloadWithoutPulgadas } = payload;
    ({ data, error } = await client
      .from("costuras")
      .insert([payloadWithoutPulgadas])
      .select("*, spools(*)")
      .single());
  }

  if (error) {
    if (error.code === "23505") {
      const { data: existingByQr } = await client
        .from("costuras")
        .select("*, spools(*)")
        .eq("qr_code", payload.qr_code)
        .maybeSingle();
      if (existingByQr && existingByQr.spool_id === payload.spool_id && String(existingByQr.numero_costura) === String(payload.numero_costura)) {
        return existingByQr;
      }
      throw new Error(`Ya existe una costura con QR ${payload.qr_code}.`);
    }
    throw error;
  }
  await logAuditEntries("costuras", data.id, null, data, "INSERT");
  return data;
}

export async function updateCostura(id, fields) {
  const client = assertSupabase();
  const { data: before, error: beforeError } = await client.from("costuras").select("*").eq("id", id).single();
  if (beforeError) throw beforeError;
  const { data, error } = await client.from("costuras").update(fields).eq("id", id).select("*, spools(*)").single();
  if (error) throw error;
  await logAuditEntries("costuras", id, before, data, "UPDATE");
  return data;
}

export async function registrarArmado(id, armado) {
  return updateCostura(id, { ...armado, estado: "ARMADA" });
}

export async function registrarSoldadura(id, soldadura) {
  return updateCostura(id, { ...soldadura, estado: "SOLDADA" });
}

export async function getCosturasCorte(desde, hasta) {
  const { data, error } = await assertSupabase()
    .from("costuras")
    .select("*, spools(*)")
    .eq("estado", "SOLDADA")
    .gte("fecha_soldadura", desde)
    .lte("fecha_soldadura", hasta)
    .order("fecha_soldadura", { ascending: true });
  if (error) throw error;
  return data;
}

export async function getCosturaByQr(qrCode) {
  const { data, error } = await assertSupabase()
    .from("costuras")
    .select("*, spools(*)")
    .eq("qr_code", qrCode)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getSpoolByQr(qrCode) {
  const { data, error } = await assertSupabase().from("spools").select("*").eq("qr_code", qrCode).maybeSingle();
  if (error) throw error;
  return data;
}
