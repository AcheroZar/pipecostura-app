import { useState, useEffect, useCallback } from "react";
import {
  supabase,
  signIn, signOut, onAuthChange,
  getFactors, getSpools,
  getCosturas, createCostura, updateCostura,
  registrarArmado, registrarSoldadura,
  getCostrasCorte,
} from "./supabase";

// ─── HELPERS ─────────────────────────────────────────────────────────────────
const MULT = { LET: 2, BP: 2, SW: 1, BW: 1 };

const calcPulgadas = (diametro, factor, tipo) =>
  parseFloat((diametro * factor * (MULT[tipo] ?? 1)).toFixed(2));

const ESTADO_META = {
  PENDIENTE:     { label: "Pendiente",     color: "#64748b", bg: "#f1f5f9" },
  ARMADA:        { label: "Armada",        color: "#b45309", bg: "#fef3c7" },
  SOLDADA:       { label: "Soldada",       color: "#047857", bg: "#d1fae5" },
  EN_INSPECCION: { label: "En inspección", color: "#1d4ed8", bg: "#dbeafe" },
  RECHAZADA:     { label: "Rechazada",     color: "#b91c1c", bg: "#fee2e2" },
  REPARADA:      { label: "Reparada",      color: "#7c3aed", bg: "#ede9fe" },
};

const EstadoBadge = ({ estado }) => {
  const m = ESTADO_META[estado] || ESTADO_META.PENDIENTE;
  return (
    <span style={{
      background: m.bg, color: m.color,
      border: `1px solid ${m.color}33`,
      borderRadius: 20, padding: "2px 10px",
      fontSize: 11, fontWeight: 600,
    }}>{m.label}</span>
  );
};

const Icon = ({ name, size = 18 }) => {
  const icons = {
    home:     "M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M9 22V12h6v10",
    stats:    "M18 20V10 M12 20V4 M6 20v-6",
    cut:      "M6 2v6 M18 2v6 M12 2v6 M3 8h18 M3 12h18 M3 16h18 M6 18v4 M18 18v4 M12 18v4",
    qr:       "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h-3z M19 14v3 M14 19h3 M19 19v2 M21 19h-2",
    plus:     "M12 5v14 M5 12h14",
    back:     "M19 12H5 M12 19l-7-7 7-7",
    search:   "M11 17A6 6 0 1 0 11 5a6 6 0 0 0 0 12z M21 21l-4.35-4.35",
    logout:   "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9",
    weld:     "M12 2L2 7l10 5 10-5-10-5z M2 17l10 5 10-5 M2 12l10 5 10-5",
    refresh:  "M23 4v6h-6 M1 20v-6h6 M3.51 9a9 9 0 0 1 14.85-3.36L23 10 M1 14l4.64 4.36A9 9 0 0 0 20.49 15",
    download: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3",
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {(icons[name] || "").split(" M").map((d, i) => (
        <path key={i} d={i === 0 ? d : "M" + d} />
      ))}
    </svg>
  );
};

// Spinner simple
const Spinner = () => (
  <div style={{ display: "flex", justifyContent: "center", padding: 40 }}>
    <div style={{ width: 28, height: 28, border: "3px solid #334155",
      borderTop: "3px solid #60a5fa", borderRadius: "50%",
      animation: "spin 0.7s linear infinite" }} />
    <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
  </div>
);

const Toast = ({ msg, type = "success" }) => (
  msg ? (
    <div style={{
      position: "fixed", top: 16, left: "50%", transform: "translateX(-50%)",
      background: type === "error" ? "#7f1d1d" : "#064e3b",
      color: "white", padding: "10px 20px", borderRadius: 10, fontSize: 13,
      zIndex: 999, maxWidth: 340, textAlign: "center", boxShadow: "0 4px 20px rgba(0,0,0,0.4)",
    }}>{msg}</div>
  ) : null
);

// ─── APP ROOT ─────────────────────────────────────────────────────────────────
export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [screen, setScreen] = useState("main");
  const [activeTab, setActiveTab] = useState("home");
  const [spools, setSpools] = useState([]);
  const [costuras, setCosturas] = useState([]);
  const [factors, setFactors] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [filterText, setFilterText] = useState("");
  const [filterEstado, setFilterEstado] = useState("TODOS");
  const [toast, setToast] = useState(null);
  const [corteRange, setCorteRange] = useState({
    desde: new Date().toISOString().slice(0, 8) + "01",
    hasta: new Date().toISOString().slice(0, 10),
  });

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  // Auth listener
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Load data cuando hay sesión
  const loadData = useCallback(async () => {
    try {
      const [f, sp, co] = await Promise.all([getFactors(), getSpools(), getCosturas()]);
      setFactors(f || []);
      setSpools(sp || []);
      setCosturas(co || []);
    } catch (e) {
      showToast("Error cargando datos: " + e.message, "error");
    }
  }, []);

  useEffect(() => {
    if (session) loadData();
  }, [session, loadData]);

  const handleLogin = async (email, pass) => {
    const { error } = await signIn(email, pass);
    if (error) showToast(error.message, "error");
  };

  const handleLogout = async () => {
    await signOut();
    setCosturas([]); setSpools([]); setFactors([]);
  };

  const handleSaveArmado = async (id, data) => {
    try {
      const updated = await registrarArmado(id, data);
      setCosturas(cs => cs.map(c => c.id === id ? { ...c, ...updated } : c));
      setScreen("detail");
      showToast("Armado registrado correctamente");
    } catch (e) {
      showToast("Error: " + e.message, "error");
    }
  };

  const handleSaveSoldadura = async (id, data) => {
    try {
      const costura = costuras.find(c => c.id === id);
      const hasDos = !!data.soldador_2;
      const p1 = hasDos ? costura.pulgadas / 2 : costura.pulgadas;
      const p2 = hasDos ? costura.pulgadas / 2 : 0;
      const updated = await registrarSoldadura(id, {
        ...data,
        pulgadas_soldador_1: p1,
        pulgadas_soldador_2: p2,
      });
      setCosturas(cs => cs.map(c => c.id === id ? { ...c, ...updated } : c));
      setScreen("detail");
      showToast("Soldadura registrada correctamente");
    } catch (e) {
      showToast("Error: " + e.message, "error");
    }
  };

  const handleAddCostura = async (spoolId, formData) => {
    try {
      const factor = factors.find(
        f => f.diametro === formData.diametro && f.sch === formData.sch
      )?.factor ?? 1;
      const pulgadas = calcPulgadas(formData.diametro, factor, formData.tipo);
      const nueva = await createCostura({
        spool_id: spoolId,
        factor,
        pulgadas,
        estado: "PENDIENTE",
        ...formData,
      });
      setCosturas(cs => [{ ...nueva }, ...cs]);
      setScreen("main");
      showToast("Costura creada");
    } catch (e) {
      showToast("Error: " + e.message, "error");
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", background: "#0f172a",
        display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Spinner />
      </div>
    );
  }

  if (!session) return <LoginScreen onLogin={handleLogin} />;

  const costurasFiltered = costuras.filter(c => {
    const sp = spools.find(s => s.id === c.spool_id) || c.spools || {};
    const txt = filterText.toLowerCase();
    const matchTxt = !txt
      || c.numero_costura?.toLowerCase().includes(txt)
      || c.soldador_1?.toLowerCase().includes(txt)
      || sp.linea?.toLowerCase().includes(txt)
      || sp.spool?.toLowerCase().includes(txt);
    const matchEst = filterEstado === "TODOS" || c.estado === filterEstado;
    return matchTxt && matchEst;
  });

  const selectedCostura = costuras.find(c => c.id === selectedId);
  const getSpool = (id) => spools.find(s => s.id === id) || selectedCostura?.spools || {};

  const screens = {
    main: (
      <MainLayout user={session.user} activeTab={activeTab}
        setActiveTab={setActiveTab} onLogout={handleLogout} setScreen={setScreen}>
        {activeTab === "home" && (
          <HomeScreen
            costuras={costurasFiltered} spools={spools}
            filterText={filterText} setFilterText={setFilterText}
            filterEstado={filterEstado} setFilterEstado={setFilterEstado}
            onSelect={c => { setSelectedId(c.id); setScreen("detail"); }}
            onNew={() => setScreen("newCostura")}
            onRefresh={loadData}
          />
        )}
        {activeTab === "stats" && <StatsScreen costuras={costuras} />}
        {activeTab === "corte" && (
          <CorteScreen
            range={corteRange} setRange={setCorteRange}
            showToast={showToast}
            spools={spools}
          />
        )}
      </MainLayout>
    ),
    detail: selectedCostura && (
      <DetailScreen
        costura={selectedCostura}
        spool={getSpool(selectedCostura.spool_id)}
        onBack={() => setScreen("main")}
        onArmado={() => setScreen("armado")}
        onSoldadura={() => setScreen("soldadura")}
      />
    ),
    armado: selectedCostura && (
      <ArmadoScreen
        costura={selectedCostura}
        onBack={() => setScreen("detail")}
        onSave={(data) => handleSaveArmado(selectedCostura.id, data)}
      />
    ),
    soldadura: selectedCostura && (
      <SoldaduraScreen
        costura={selectedCostura}
        onBack={() => setScreen("detail")}
        onSave={(data) => handleSaveSoldadura(selectedCostura.id, data)}
      />
    ),
    newCostura: (
      <NewCosturaScreen
        spools={spools}
        factors={factors}
        onBack={() => setScreen("main")}
        onSave={handleAddCostura}
      />
    ),
  };

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", minHeight: "100vh",
      background: "#0f172a", display: "flex", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: 430, minHeight: "100vh",
        background: "#0f172a", position: "relative" }}>
        {toast && <Toast msg={toast.msg} type={toast.type} />}
        {screens[screen] || screens.main}
      </div>
    </div>
  );
}

// ─── LOGIN ────────────────────────────────────────────────────────────────────
function LoginScreen({ onLogin }) {
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [loading, setLoading] = useState(false);

  const handle = async () => {
    if (!email || !pass) return;
    setLoading(true);
    await onLogin(email, pass);
    setLoading(false);
  };

  return (
    <div style={{ minHeight: "100vh",
      background: "linear-gradient(160deg,#0f172a 0%,#1e3a5f 100%)",
      display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", padding: 32 }}>
      <div style={{ marginBottom: 32, textAlign: "center" }}>
        <div style={{ width: 64, height: 64, background: "#2563eb", borderRadius: 20,
          display: "flex", alignItems: "center", justifyContent: "center",
          margin: "0 auto 16px", color: "white" }}>
          <Icon name="weld" size={32} />
        </div>
        <h1 style={{ color: "#f8fafc", fontSize: 28, fontWeight: 700, margin: 0 }}>ACHERO</h1>
        <p style={{ color: "#94a3b8", fontSize: 14, margin: "4px 0 0" }}>
          Seguimiento de soldadura de piping
        </p>
      </div>
      <div style={{ background: "#1e293b", borderRadius: 20, padding: 28,
        width: "100%", maxWidth: 360, border: "1px solid #334155" }}>
        <label style={lbl}>Email</label>
        <input style={inp} value={email} onChange={e => setEmail(e.target.value)}
          type="email" placeholder="usuario@empresa.com" autoComplete="email" />
        <label style={{ ...lbl, marginTop: 14 }}>Contraseña</label>
        <input style={inp} value={pass} onChange={e => setPass(e.target.value)}
          type="password" placeholder="••••••••" autoComplete="current-password"
          onKeyDown={e => e.key === "Enter" && handle()} />
        <button style={{ ...btnPrimary, opacity: loading ? 0.7 : 1 }}
          onClick={handle} disabled={loading}>
          {loading ? "Ingresando..." : "Ingresar"}
        </button>
      </div>
      <p style={{ color: "#475569", fontSize: 12, marginTop: 20 }}>ACHERO V3 — Supabase</p>
    </div>
  );
}

// ─── MAIN LAYOUT ──────────────────────────────────────────────────────────────
function MainLayout({ children, user, activeTab, setActiveTab, onLogout }) {
  const tabs = [
    { id: "home", icon: "home", label: "Inicio" },
    { id: "stats", icon: "stats", label: "Stats" },
    { id: "corte", icon: "cut", label: "Corte" },
    { id: "qr", icon: "qr", label: "QR" },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
      <div style={{ background: "#1e293b", borderBottom: "1px solid #334155",
        padding: "12px 16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 32, height: 32, background: "#2563eb", borderRadius: 10,
            display: "flex", alignItems: "center", justifyContent: "center", color: "white" }}>
            <Icon name="weld" size={16} />
          </div>
          <span style={{ color: "#f8fafc", fontWeight: 700, fontSize: 16 }}>ACHERO V3</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ color: "#94a3b8", fontSize: 12 }}>{user?.email}</span>
          <button onClick={onLogout}
            style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer" }}>
            <Icon name="logout" size={18} />
          </button>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", paddingBottom: 72 }}>
        {children}
      </div>

      <div style={{ position: "fixed", bottom: 0, left: "50%", transform: "translateX(-50%)",
        width: "100%", maxWidth: 430, background: "#1e293b",
        borderTop: "1px solid #334155", display: "flex", zIndex: 100 }}>
        {tabs.map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id)}
            style={{ flex: 1, background: "none", border: "none", cursor: "pointer",
              padding: "10px 0", display: "flex", flexDirection: "column",
              alignItems: "center", gap: 3,
              color: activeTab === t.id ? "#60a5fa" : "#64748b" }}>
            <Icon name={t.icon} size={20} />
            <span style={{ fontSize: 10, fontWeight: activeTab === t.id ? 600 : 400 }}>
              {t.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── HOME ─────────────────────────────────────────────────────────────────────
function HomeScreen({ costuras, spools, filterText, setFilterText,
  filterEstado, setFilterEstado, onSelect, onNew, onRefresh }) {

  const getSpool = (c) => spools.find(s => s.id === c.spool_id) || c.spools || {};
  const soldadas = costuras.filter(c => c.estado === "SOLDADA").length;
  const totalPulg = costuras.filter(c => c.estado === "SOLDADA")
    .reduce((a, c) => a + (c.pulgadas || 0), 0).toFixed(1);

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 16 }}>
        {[
          { label: "Costuras", value: costuras.length, color: "#60a5fa" },
          { label: "Soldadas", value: soldadas, color: "#34d399" },
          { label: "Pulgadas", value: totalPulg, color: "#f59e0b" },
        ].map(k => (
          <div key={k.label} style={{ background: "#1e293b", borderRadius: 12,
            padding: "12px 8px", textAlign: "center", border: "1px solid #334155" }}>
            <div style={{ color: k.color, fontSize: 22, fontWeight: 700 }}>{k.value}</div>
            <div style={{ color: "#94a3b8", fontSize: 11 }}>{k.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        <div style={{ flex: 1, position: "relative" }}>
          <span style={{ position: "absolute", left: 12, top: "50%",
            transform: "translateY(-50%)", color: "#64748b", pointerEvents: "none" }}>
            <Icon name="search" size={16} />
          </span>
          <input style={{ ...inp, paddingLeft: 38, margin: 0, background: "#1e293b",
            color: "#f1f5f9", border: "1px solid #334155", width: "100%", boxSizing: "border-box" }}
            placeholder="Buscar costura, línea, soldador..."
            value={filterText} onChange={e => setFilterText(e.target.value)} />
        </div>
        <button onClick={onRefresh}
          style={{ background: "#1e293b", border: "1px solid #334155", borderRadius: 10,
            padding: "0 12px", color: "#94a3b8", cursor: "pointer" }}>
          <Icon name="refresh" size={18} />
        </button>
      </div>

      <div style={{ display: "flex", gap: 6, overflowX: "auto",
        paddingBottom: 6, marginBottom: 14 }}>
        {["TODOS", "PENDIENTE", "ARMADA", "SOLDADA"].map(e => {
          const active = filterEstado === e;
          return (
            <button key={e} onClick={() => setFilterEstado(e)}
              style={{ flex: "none", padding: "4px 12px", borderRadius: 20,
                fontSize: 12, cursor: "pointer",
                border: "1px solid " + (active ? "#2563eb" : "#334155"),
                background: active ? "#1d4ed8" : "#1e293b",
                color: active ? "white" : "#94a3b8",
                fontWeight: active ? 600 : 400 }}>
              {e === "TODOS" ? "Todos" : ESTADO_META[e]?.label}
            </button>
          );
        })}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {costuras.map(c => {
          const sp = getSpool(c);
          return (
            <div key={c.id} onClick={() => onSelect(c)}
              style={{ background: "#1e293b", borderRadius: 14, padding: "14px 16px",
                border: "1px solid #334155", cursor: "pointer" }}>
              <div style={{ display: "flex", alignItems: "center",
                justifyContent: "space-between", marginBottom: 6 }}>
                <span style={{ color: "#f1f5f9", fontWeight: 600, fontSize: 15 }}>
                  {c.numero_costura}
                </span>
                <EstadoBadge estado={c.estado} />
              </div>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <span style={{ color: "#94a3b8", fontSize: 12 }}>
                  📍 {sp.linea} / {sp.spool}
                </span>
                <span style={{ color: "#94a3b8", fontSize: 12 }}>
                  ⌀ {c.diametro}" {c.sch} — {c.tipo}
                </span>
                <span style={{ color: "#f59e0b", fontSize: 12, fontWeight: 600 }}>
                  {c.pulgadas} pulg.
                </span>
              </div>
              {c.soldador_1 && (
                <div style={{ color: "#64748b", fontSize: 11, marginTop: 4 }}>
                  🔧 {c.soldador_1}{c.soldador_2 ? ` + ${c.soldador_2}` : ""}
                </div>
              )}
            </div>
          );
        })}
        {costuras.length === 0 && (
          <div style={{ textAlign: "center", color: "#475569", padding: 40 }}>
            Sin resultados
          </div>
        )}
      </div>

      <button onClick={onNew}
        style={{ position: "fixed", bottom: 84, right: 16, width: 52, height: 52,
          background: "#2563eb", border: "none", borderRadius: "50%", cursor: "pointer",
          display: "flex", alignItems: "center", justifyContent: "center",
          color: "white", boxShadow: "0 4px 20px rgba(37,99,235,0.5)", zIndex: 90 }}>
        <Icon name="plus" size={22} />
      </button>
    </div>
  );
}

// ─── DETAIL ───────────────────────────────────────────────────────────────────
function DetailScreen({ costura: c, spool: sp, onBack, onArmado, onSoldadura }) {
  return (
    <ScreenWrapper onBack={onBack} title={c.numero_costura}>
      <Section title="Identificación">
        <Row label="Línea" value={sp?.linea} />
        <Row label="Spool" value={sp?.spool} />
        <Row label="Estado" value={<EstadoBadge estado={c.estado} />} />
        <Row label="Área" value={sp?.area} />
        <Row label="Piping Class" value={sp?.piping_class} />
        <Row label="Rev." value={sp?.revision} />
      </Section>
      <Section title="Datos técnicos">
        <Row label="Diámetro" value={`${c.diametro}"`} />
        <Row label="SCH" value={c.sch} />
        <Row label="Tipo" value={c.tipo} />
        <Row label="Clase" value={c.clase} />
        <Row label="Factor" value={c.factor} />
        <Row label="Pulgadas"
          value={<span style={{ color: "#f59e0b", fontWeight: 700 }}>{c.pulgadas}</span>} />
      </Section>

      {c.estado !== "PENDIENTE" && (
        <Section title="Armado">
          <Row label="Fecha" value={c.fecha_armado} />
          <Row label="Cañista" value={c.canista} />
          <Row label="Material 1" value={c.material_1} />
          <Row label="Colada 1" value={c.colada_1} />
          {c.material_2 && <Row label="Material 2" value={c.material_2} />}
          {c.colada_2 && <Row label="Colada 2" value={c.colada_2} />}
          {c.notas_armado && <Row label="Notas" value={c.notas_armado} />}
        </Section>
      )}

      {c.estado === "SOLDADA" && (
        <Section title="Soldadura">
          <Row label="Fecha" value={c.fecha_soldadura} />
          <Row label="Soldador 1" value={c.soldador_1} />
          <Row label="Pulgadas S1"
            value={<span style={{ color: "#34d399" }}>{c.pulgadas_soldador_1}</span>} />
          {c.soldador_2 && <>
            <Row label="Soldador 2" value={c.soldador_2} />
            <Row label="Pulgadas S2"
              value={<span style={{ color: "#34d399" }}>{c.pulgadas_soldador_2}</span>} />
          </>}
        </Section>
      )}

      <div style={{ paddingTop: 8 }}>
        {c.estado === "PENDIENTE" && (
          <button style={{ ...btnPrimary, background: "#92400e" }} onClick={onArmado}>
            Registrar Armado
          </button>
        )}
        {c.estado === "ARMADA" && (
          <button style={{ ...btnPrimary, background: "#047857" }} onClick={onSoldadura}>
            Registrar Soldadura
          </button>
        )}
      </div>
    </ScreenWrapper>
  );
}

// ─── ARMADO ───────────────────────────────────────────────────────────────────
function ArmadoScreen({ costura, onBack, onSave }) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    fecha_armado: new Date().toISOString().slice(0, 10),
    canista: "", material_1: "", colada_1: "",
    material_2: "", colada_2: "", notas_armado: "",
  });
  const f = k => e => setForm(p => ({ ...p, [k]: e.target.value }));

  const handle = async () => {
    if (!form.canista || !form.material_1 || !form.colada_1) return;
    setSaving(true);
    await onSave(form);
    setSaving(false);
  };

  return (
    <ScreenWrapper onBack={onBack} title="Registrar Armado">
      <Section title={costura.numero_costura}>
        <span style={{ color: "#94a3b8", fontSize: 13 }}>
          ⌀ {costura.diametro}" {costura.sch} — {costura.tipo} — {costura.pulgadas} pulg.
        </span>
      </Section>
      <Section title="Datos de armado">
        <label style={lbl}>Fecha de armado</label>
        <input type="date" style={inp} value={form.fecha_armado} onChange={f("fecha_armado")} />
        <label style={lbl}>Cañista responsable *</label>
        <input style={inp} value={form.canista} onChange={f("canista")} placeholder="Nombre del cañista" />
      </Section>
      <Section title="Coladas">
        <label style={lbl}>Material 1 *</label>
        <input style={inp} value={form.material_1} onChange={f("material_1")} placeholder="Ej: A106 GrB" />
        <label style={lbl}>Colada 1 *</label>
        <input style={inp} value={form.colada_1} onChange={f("colada_1")} placeholder="Número de colada" />
        <label style={lbl}>Material 2 (opcional)</label>
        <input style={inp} value={form.material_2} onChange={f("material_2")} placeholder="Ej: A234 WPB" />
        <label style={lbl}>Colada 2 (opcional)</label>
        <input style={inp} value={form.colada_2} onChange={f("colada_2")} placeholder="Número de colada" />
        <label style={lbl}>Notas</label>
        <textarea style={{ ...inp, minHeight: 72 }} value={form.notas_armado}
          onChange={f("notas_armado")} placeholder="Observaciones opcionales" />
      </Section>
      <div style={{ paddingTop: 8 }}>
        <button style={{ ...btnPrimary, background: "#92400e", opacity: saving ? 0.7 : 1 }}
          onClick={handle} disabled={saving}>
          {saving ? "Guardando..." : "Guardar Armado"}
        </button>
      </div>
    </ScreenWrapper>
  );
}

// ─── SOLDADURA ────────────────────────────────────────────────────────────────
function SoldaduraScreen({ costura, onBack, onSave }) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    fecha_soldadura: new Date().toISOString().slice(0, 10),
    soldador_1: "", soldador_2: "",
  });
  const f = k => e => setForm(p => ({ ...p, [k]: e.target.value }));
  const hasDos = !!form.soldador_2;
  const p1 = hasDos ? (costura.pulgadas / 2).toFixed(2) : costura.pulgadas;
  const p2 = hasDos ? (costura.pulgadas / 2).toFixed(2) : 0;

  const handle = async () => {
    if (!form.soldador_1) return;
    setSaving(true);
    await onSave(form);
    setSaving(false);
  };

  return (
    <ScreenWrapper onBack={onBack} title="Registrar Soldadura">
      <Section title={costura.numero_costura}>
        <span style={{ color: "#94a3b8", fontSize: 13 }}>
          ⌀ {costura.diametro}" {costura.sch} — {costura.tipo} — {costura.pulgadas} pulg.
        </span>
        <div style={{ color: "#64748b", fontSize: 12, marginTop: 6 }}>
          Coladas: {costura.material_1}/{costura.colada_1}
          {costura.material_2 ? ` · ${costura.material_2}/${costura.colada_2}` : ""}
        </div>
      </Section>
      <Section title="Datos de soldadura">
        <label style={lbl}>Fecha de soldadura</label>
        <input type="date" style={inp} value={form.fecha_soldadura} onChange={f("fecha_soldadura")} />
        <label style={lbl}>Soldador 1 *</label>
        <input style={inp} value={form.soldador_1} onChange={f("soldador_1")} placeholder="Nombre soldador 1" />
        <label style={lbl}>Soldador 2 (opcional)</label>
        <input style={inp} value={form.soldador_2} onChange={f("soldador_2")} placeholder="Dejar vacío si es uno solo" />
      </Section>
      <Section title="Reparto de pulgadas">
        <div style={{ background: "#0f172a", borderRadius: 10, padding: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ color: "#94a3b8", fontSize: 13 }}>Soldador 1</span>
            <span style={{ color: "#34d399", fontWeight: 700 }}>{p1} pulg.</span>
          </div>
          {hasDos && (
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <span style={{ color: "#94a3b8", fontSize: 13 }}>Soldador 2</span>
              <span style={{ color: "#34d399", fontWeight: 700 }}>{p2} pulg.</span>
            </div>
          )}
          <div style={{ borderTop: "1px solid #334155", marginTop: 8, paddingTop: 8,
            display: "flex", justifyContent: "space-between" }}>
            <span style={{ color: "#64748b", fontSize: 12 }}>Total</span>
            <span style={{ color: "#f59e0b", fontWeight: 700 }}>{costura.pulgadas} pulg.</span>
          </div>
        </div>
      </Section>
      <div style={{ paddingTop: 8 }}>
        <button style={{ ...btnPrimary, background: "#047857", opacity: saving ? 0.7 : 1 }}
          onClick={handle} disabled={saving}>
          {saving ? "Guardando..." : "Guardar Soldadura"}
        </button>
      </div>
    </ScreenWrapper>
  );
}

// ─── NEW COSTURA ──────────────────────────────────────────────────────────────
function NewCosturaScreen({ spools, factors, onBack, onSave }) {
  const [saving, setSaving] = useState(false);
  const [spoolId, setSpoolId] = useState(spools[0]?.id || "");
  const [form, setForm] = useState({
    numero_costura: "", diametro: 2, sch: "STD", tipo: "BW", clase: "A",
  });
  const f = k => e => {
    const v = k === "diametro" ? parseFloat(e.target.value) : e.target.value;
    setForm(p => ({ ...p, [k]: v }));
  };

  const factor = factors.find(fc => fc.diametro === form.diametro && fc.sch === form.sch)?.factor ?? 1;
  const preview = calcPulgadas(form.diametro, factor, form.tipo);

  // Diámetros y SCH únicos desde factors
  const diams = [...new Set(factors.map(f => f.diametro))].sort((a, b) => a - b);
  const schs = [...new Set(factors.map(f => f.sch))];

  const handle = async () => {
    if (!form.numero_costura) return;
    setSaving(true);
    await onSave(spoolId, form);
    setSaving(false);
  };

  return (
    <ScreenWrapper onBack={onBack} title="Nueva Costura">
      <Section title="Spool">
        <label style={lbl}>Spool</label>
        <select style={inp} value={spoolId} onChange={e => setSpoolId(e.target.value)}>
          {spools.map(s => (
            <option key={s.id} value={s.id}>{s.linea} / {s.spool}</option>
          ))}
        </select>
      </Section>
      <Section title="Datos técnicos">
        <label style={lbl}>N° Costura *</label>
        <input style={inp} value={form.numero_costura} onChange={f("numero_costura")} placeholder="CS-XXX" />
        <label style={lbl}>Diámetro</label>
        <select style={inp} value={form.diametro} onChange={f("diametro")}>
          {diams.map(d => <option key={d} value={d}>{d}"</option>)}
        </select>
        <label style={lbl}>SCH</label>
        <select style={inp} value={form.sch} onChange={f("sch")}>
          {schs.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <label style={lbl}>Tipo</label>
        <select style={inp} value={form.tipo} onChange={f("tipo")}>
          {["BW", "SW", "LET", "BP"].map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <label style={lbl}>Clase</label>
        <input style={inp} value={form.clase} onChange={f("clase")} placeholder="A / B / C" />
        <div style={{ background: "#0f172a", borderRadius: 10, padding: 12, marginTop: 4 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
            <span style={{ color: "#94a3b8", fontSize: 13 }}>Factor</span>
            <span style={{ color: "#60a5fa" }}>{factor}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={{ color: "#94a3b8", fontSize: 13 }}>Pulgadas estimadas</span>
            <span style={{ color: "#f59e0b", fontWeight: 700, fontSize: 16 }}>{preview}</span>
          </div>
        </div>
      </Section>
      <div style={{ paddingTop: 8 }}>
        <button style={{ ...btnPrimary, opacity: saving ? 0.7 : 1 }}
          onClick={handle} disabled={saving}>
          {saving ? "Guardando..." : "Crear Costura"}
        </button>
      </div>
    </ScreenWrapper>
  );
}

// ─── STATS ────────────────────────────────────────────────────────────────────
function StatsScreen({ costuras }) {
  const total = costuras.length;
  const byEstado = Object.keys(ESTADO_META).reduce((acc, k) => {
    acc[k] = costuras.filter(c => c.estado === k).length;
    return acc;
  }, {});
  const bySoldador = {};
  costuras.filter(c => c.estado === "SOLDADA").forEach(c => {
    if (c.soldador_1) bySoldador[c.soldador_1] = (bySoldador[c.soldador_1] || 0) + (c.pulgadas_soldador_1 || 0);
    if (c.soldador_2) bySoldador[c.soldador_2] = (bySoldador[c.soldador_2] || 0) + (c.pulgadas_soldador_2 || 0);
  });
  const totalPulg = costuras.filter(c => c.estado === "SOLDADA")
    .reduce((a, c) => a + (c.pulgadas || 0), 0);

  return (
    <div style={{ padding: 16 }}>
      <h2 style={{ color: "#f1f5f9", fontSize: 18, fontWeight: 600, marginBottom: 16 }}>
        Estadísticas
      </h2>
      <div style={{ background: "#1e293b", borderRadius: 14, padding: 16,
        border: "1px solid #334155", marginBottom: 14 }}>
        <h3 style={secTitle}>Estado de costuras</h3>
        {Object.entries(ESTADO_META).map(([k, m]) => byEstado[k] > 0 && (
          <div key={k} style={{ marginBottom: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 3 }}>
              <span style={{ color: "#f1f5f9", fontSize: 13 }}>{m.label}</span>
              <span style={{ color: "#94a3b8", fontSize: 13 }}>{byEstado[k]} / {total}</span>
            </div>
            <div style={{ height: 6, background: "#0f172a", borderRadius: 3, overflow: "hidden" }}>
              <div style={{ width: `${((byEstado[k] / total) * 100).toFixed(0)}%`,
                height: "100%", background: m.color, borderRadius: 3 }} />
            </div>
          </div>
        ))}
      </div>
      <div style={{ background: "#1e293b", borderRadius: 14, padding: 16,
        border: "1px solid #334155" }}>
        <h3 style={secTitle}>Pulgadas por soldador</h3>
        {Object.entries(bySoldador).sort((a, b) => b[1] - a[1]).map(([n, p]) => (
          <div key={n} style={{ display: "flex", justifyContent: "space-between",
            padding: "8px 0", borderBottom: "1px solid #334155" }}>
            <span style={{ color: "#f1f5f9", fontSize: 14 }}>{n}</span>
            <span style={{ color: "#f59e0b", fontWeight: 700 }}>{p.toFixed(1)} pulg.</span>
          </div>
        ))}
        <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 10 }}>
          <span style={{ color: "#64748b", fontSize: 13 }}>Total soldado</span>
          <span style={{ color: "#34d399", fontWeight: 700 }}>{totalPulg.toFixed(1)} pulg.</span>
        </div>
      </div>
    </div>
  );
}

// ─── CORTE QUINCENAL ──────────────────────────────────────────────────────────
function CorteScreen({ range, setRange, showToast, spools }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await getCostrasCorte(range.desde, range.hasta);
      setData(res || []);
    } catch (e) {
      showToast("Error: " + e.message, "error");
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, [range.desde, range.hasta]);

  const totalPulg = data.reduce((a, c) => a + (c.pulgadas || 0), 0);
  const bySoldador = {};
  data.forEach(c => {
    if (c.soldador_1) bySoldador[c.soldador_1] = (bySoldador[c.soldador_1] || 0) + (c.pulgadas_soldador_1 || 0);
    if (c.soldador_2) bySoldador[c.soldador_2] = (bySoldador[c.soldador_2] || 0) + (c.pulgadas_soldador_2 || 0);
  });
  const byCanista = {};
  data.forEach(c => {
    if (c.canista) byCanista[c.canista] = (byCanista[c.canista] || 0) + (c.pulgadas || 0);
  });

  const getSpool = (c) => spools.find(s => s.id === c.spool_id) || c.spools || {};

  return (
    <div style={{ padding: 16 }}>
      <h2 style={{ color: "#f1f5f9", fontSize: 18, fontWeight: 600, marginBottom: 16 }}>
        Corte Quincenal
      </h2>

      <div style={{ background: "#1e293b", borderRadius: 14, padding: 14,
        border: "1px solid #334155", marginBottom: 14 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div>
            <label style={lbl}>Desde</label>
            <input type="date" style={inp} value={range.desde}
              onChange={e => setRange(p => ({ ...p, desde: e.target.value }))} />
          </div>
          <div>
            <label style={lbl}>Hasta</label>
            <input type="date" style={inp} value={range.hasta}
              onChange={e => setRange(p => ({ ...p, hasta: e.target.value }))} />
          </div>
        </div>
      </div>

      {loading ? <Spinner /> : <>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
          {[
            { label: "Costuras", value: data.length, color: "#60a5fa" },
            { label: "Pulgadas", value: totalPulg.toFixed(1), color: "#f59e0b" },
          ].map(k => (
            <div key={k.label} style={{ background: "#1e293b", borderRadius: 12,
              padding: 14, border: "1px solid #334155", textAlign: "center" }}>
              <div style={{ color: k.color, fontSize: 26, fontWeight: 700 }}>{k.value}</div>
              <div style={{ color: "#94a3b8", fontSize: 12 }}>{k.label}</div>
            </div>
          ))}
        </div>

        <div style={{ background: "#1e293b", borderRadius: 14, padding: 14,
          border: "1px solid #334155", marginBottom: 14 }}>
          <h3 style={secTitle}>Por soldador</h3>
          {Object.entries(bySoldador).map(([n, p]) => (
            <div key={n} style={{ display: "flex", justifyContent: "space-between",
              padding: "7px 0", borderBottom: "1px solid #334155" }}>
              <span style={{ color: "#f1f5f9", fontSize: 14 }}>{n}</span>
              <span style={{ color: "#34d399", fontWeight: 700 }}>{p.toFixed(1)} pulg.</span>
            </div>
          ))}
          {Object.keys(bySoldador).length === 0 && (
            <p style={{ color: "#475569", fontSize: 13 }}>Sin datos en el período</p>
          )}
        </div>

        <div style={{ background: "#1e293b", borderRadius: 14, padding: 14,
          border: "1px solid #334155", marginBottom: 14 }}>
          <h3 style={secTitle}>Por cañista</h3>
          {Object.entries(byCanista).map(([n, p]) => (
            <div key={n} style={{ display: "flex", justifyContent: "space-between",
              padding: "7px 0", borderBottom: "1px solid #334155" }}>
              <span style={{ color: "#f1f5f9", fontSize: 14 }}>{n}</span>
              <span style={{ color: "#60a5fa", fontWeight: 700 }}>{p.toFixed(1)} pulg.</span>
            </div>
          ))}
        </div>

        <div style={{ background: "#1e293b", borderRadius: 14, padding: 14,
          border: "1px solid #334155", marginBottom: 14 }}>
          <h3 style={secTitle}>Detalle</h3>
          {data.map(c => {
            const sp = getSpool(c);
            return (
              <div key={c.id} style={{ padding: "8px 0", borderBottom: "1px solid #334155" }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "#f1f5f9", fontSize: 13, fontWeight: 600 }}>
                    {c.numero_costura}
                  </span>
                  <span style={{ color: "#f59e0b", fontSize: 13, fontWeight: 600 }}>
                    {c.pulgadas} pulg.
                  </span>
                </div>
                <div style={{ color: "#64748b", fontSize: 11 }}>
                  {sp.linea} — {c.tipo} ⌀{c.diametro}" — {c.fecha_soldadura}
                </div>
              </div>
            );
          })}
        </div>

        <button style={btnPrimary}
          onClick={() => showToast("Exportación Excel/PDF — próximamente con SheetJS + jsPDF")}>
          <span style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
            <Icon name="download" size={18} /> Exportar Excel / PDF
          </span>
        </button>
      </>}
    </div>
  );
}

// ─── SHARED COMPONENTS ────────────────────────────────────────────────────────
function ScreenWrapper({ children, onBack, title }) {
  return (
    <div style={{ background: "#0f172a", minHeight: "100vh" }}>
      <div style={{ background: "#1e293b", borderBottom: "1px solid #334155",
        padding: "12px 16px", display: "flex", alignItems: "center", gap: 12 }}>
        <button onClick={onBack}
          style={{ background: "none", border: "none", color: "#60a5fa", cursor: "pointer", padding: 0 }}>
          <Icon name="back" size={20} />
        </button>
        <span style={{ color: "#f1f5f9", fontWeight: 600, fontSize: 16 }}>{title}</span>
      </div>
      <div style={{ padding: 16 }}>{children}</div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div style={{ background: "#1e293b", borderRadius: 14, padding: 16,
      border: "1px solid #334155", marginBottom: 12 }}>
      <h3 style={secTitle}>{title}</h3>
      {children}
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center",
      padding: "6px 0", borderBottom: "1px solid #0f172a" }}>
      <span style={{ color: "#64748b", fontSize: 13 }}>{label}</span>
      <span style={{ color: "#f1f5f9", fontSize: 13, fontWeight: 500, textAlign: "right" }}>
        {value || "—"}
      </span>
    </div>
  );
}

// ─── SHARED STYLES ────────────────────────────────────────────────────────────
const lbl = { color: "#94a3b8", fontSize: 12, fontWeight: 500, marginBottom: 4, display: "block" };
const inp = {
  width: "100%", background: "#0f172a", border: "1px solid #334155",
  borderRadius: 8, padding: "10px 12px", color: "#f1f5f9", fontSize: 14,
  marginBottom: 10, boxSizing: "border-box", outline: "none",
};
const btnPrimary = {
  width: "100%", background: "#2563eb", border: "none", borderRadius: 12,
  padding: "14px", color: "white", fontSize: 15, fontWeight: 600,
  cursor: "pointer", letterSpacing: "0.01em",
};
const secTitle = {
  color: "#94a3b8", fontSize: 11, fontWeight: 600, marginBottom: 12,
  textTransform: "uppercase", letterSpacing: "0.07em",
};
