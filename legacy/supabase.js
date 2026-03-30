import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://ymqpshonbowztaldsqgy.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InltcXBzaG9uYm93enRhbGRzcWd5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ1ODAzODYsImV4cCI6MjA5MDE1NjM4Nn0.ZrxH0VHXjPV6i2dk68beRV1NzV-LvSFDeCJlTrrs_l4";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ─── AUTH ─────────────────────────────────────────────────────────────────────
export const signIn = (email, password) =>
    supabase.auth.signInWithPassword({ email, password });

export const signOut = () => supabase.auth.signOut();

export const getSession = () => supabase.auth.getSession();

export const onAuthChange = (callback) =>
    supabase.auth.onAuthStateChange((_event, session) => callback(session));

// ─── FACTORS ─────────────────────────────────────────────────────────────────
export const getFactors = async () => {
    const { data, error } = await supabase.from("factors").select("*");
    if (error) throw error;
    return data;
};

// ─── SPOOLS ──────────────────────────────────────────────────────────────────
export const getSpools = async () => {
    const { data, error } = await supabase
        .from("spools")
        .select("*")
        .order("created_at", { ascending: false });
    if (error) throw error;
    return data;
};

export const createSpool = async (spool) => {
    const { data, error } = await supabase
        .from("spools")
        .insert([spool])
        .select()
        .single();
    if (error) throw error;
    return data;
};

// ─── COSTURAS ────────────────────────────────────────────────────────────────
export const getCosturas = async () => {
    const { data, error } = await supabase
        .from("costuras")
        .select("*, spools(*)")
        .order("created_at", { ascending: false });
    if (error) throw error;
    return data;
};

export const getCosturaById = async (id) => {
    const { data, error } = await supabase
        .from("costuras")
        .select("*, spools(*)")
        .eq("id", id)
        .single();
    if (error) throw error;
    return data;
};

export const createCostura = async (costura) => {
    const { data, error } = await supabase
        .from("costuras")
        .insert([costura])
        .select()
        .single();
    if (error) throw error;
    return data;
};

export const updateCostura = async (id, fields) => {
    const { data, error } = await supabase
        .from("costuras")
        .update(fields)
        .eq("id", id)
        .select()
        .single();
    if (error) throw error;
    return data;
};

// Registrar armado: actualiza campos de fabricación y cambia estado a ARMADA
export const registrarArmado = async (id, armado) => {
    return updateCostura(id, {
        ...armado,
        estado: "ARMADA",
    });
};

// Registrar soldadura: actualiza campos de soldadura y cambia estado a SOLDADA
export const registrarSoldadura = async (id, soldadura) => {
    return updateCostura(id, {
        ...soldadura,
        estado: "SOLDADA",
    });
};

// ─── CORTE QUINCENAL ─────────────────────────────────────────────────────────
// Trae todas las costuras SOLDADA dentro del rango de fechas
export const getCostrasCorte = async (desde, hasta) => {
    const { data, error } = await supabase
        .from("costuras")
        .select("*, spools(*)")
        .eq("estado", "SOLDADA")
        .gte("fecha_soldadura", desde)
        .lte("fecha_soldadura", hasta)
        .order("fecha_soldadura", { ascending: true });
    if (error) throw error;
    return data;
};

// ─── AUDIT LOG ───────────────────────────────────────────────────────────────
export const getAuditLog = async (registroId) => {
    const { data, error } = await supabase
        .from("audit_log")
        .select("*")
        .eq("registro_id", registroId)
        .order("created_at", { ascending: false });
    if (error) throw error;
    return data;
};
