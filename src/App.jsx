import { useEffect, useMemo, useState } from "react";
import { Html5QrcodeScanner } from "html5-qrcode";
import {
  createCostura,
  createSpool,
  deleteCostura,
  deleteSpool,
  getCosturaByQr,
  getCosturas,
  getCosturasCorte,
  getFactors,
  getSession,
  getSpoolByQr,
  getSpools,
  onAuthChange,
  registrarArmado,
  registrarSoldadura,
  signIn,
  signOut,
  supabase,
  updateSpool,
} from "./lib/supabase";
import { exportCorteExcel, exportCortePdf, printQrLabels } from "./lib/exporters";
import { importRowsToSupabase, parseImportFile, summarizeImportRows } from "./lib/importers";
import { buildCosturaQrCode, buildSpoolQrCode, calcPulgadas, ESTADO_META, formatDateDisplay, getCurrentMonthRange, toErrorMessage } from "./lib/utils";
import { EstadoBadge, Icon, Row, ScreenWrapper, Section, Spinner, Toast } from "./components/common";

const TABS = [
  { id: "explore", label: "Explorar", icon: "folder" },
  { id: "home", label: "Proceso", icon: "process" },
  { id: "stats", label: "Graficos", icon: "stats" },
  { id: "corte", label: "Corte", icon: "cut" },
  { id: "qr", label: "QR", icon: "qr" },
];

const CLASE_OPTIONS = ["SW", "FW", "FFW"];

function normalizeSearchTerm(value) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [screen, setScreen] = useState("main");
  const [activeTab, setActiveTab] = useState("explore");
  const [spools, setSpools] = useState([]);
  const [costuras, setCosturas] = useState([]);
  const [factors, setFactors] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedSpoolId, setSelectedSpoolId] = useState(null);
  const [lastCreatedCosturaId, setLastCreatedCosturaId] = useState(null);
  const [filterText, setFilterText] = useState("");
  const [filterEstado, setFilterEstado] = useState("TODOS");
  const [soldaduraWindow, setSoldaduraWindow] = useState("15");
  const [explorePath, setExplorePath] = useState({ area: null, linea: null, spoolId: null });
  const [processPath, setProcessPath] = useState({ area: null, linea: null, spoolId: null });
  const [newSpoolDraft, setNewSpoolDraft] = useState(null);
  const [toast, setToast] = useState(null);
  const [corteRange, setCorteRange] = useState(getCurrentMonthRange());

  function showToast(msg, type = "success") {
    setToast({ msg, type });
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => setToast(null), 3000);
  }

  async function loadData() {
    try {
      const [f, sp, co] = await Promise.all([getFactors(), getSpools(), getCosturas()]);
      setFactors(f || []);
      setSpools(sp || []);
      setCosturas(co || []);
    } catch (error) {
      showToast(toErrorMessage(error), "error");
    }
  }

  useEffect(() => {
    getSession()
      .then(({ data: { session: currentSession } }) => setSession(currentSession))
      .catch((error) => showToast(toErrorMessage(error), "error"))
      .finally(() => setLoading(false));

    if (!supabase) return undefined;
    const { data: { subscription } } = onAuthChange((nextSession) => setSession(nextSession));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session) loadData();
  }, [session]);

  const selectedCostura = costuras.find((item) => item.id === selectedId) || null;
  const selectedSpool = spools.find((item) => item.id === selectedSpoolId) || null;
  const hasSupabaseConfig = Boolean(supabase);

  const filteredCosturas = useMemo(() => {
    const text = filterText.trim().toLowerCase();
    const now = new Date();
    const soldaduraThreshold = soldaduraWindow === "ALL"
      ? null
      : new Date(now.getFullYear(), now.getMonth(), now.getDate() - Number(soldaduraWindow));

    return costuras.filter((costura) => {
      const claseMatch = (costura.clase || "SW").toUpperCase() === "SW";
      const spool = spools.find((item) => item.id === costura.spool_id) || costura.spools || {};
      const textMatch =
        !text ||
        costura.numero_costura?.toLowerCase().includes(text) ||
        costura.soldador_1?.toLowerCase().includes(text) ||
        spool.linea?.toLowerCase().includes(text) ||
        spool.spool?.toLowerCase().includes(text);
      const statusMatch = filterEstado === "TODOS" || costura.estado === filterEstado;
      const soldaduraWindowMatch =
        filterEstado !== "SOLDADA" ||
        !soldaduraThreshold ||
        (() => {
          if (!costura.fecha_soldadura) return false;
          const soldaduraDate = new Date(costura.fecha_soldadura);
          return !Number.isNaN(soldaduraDate.getTime()) && soldaduraDate >= soldaduraThreshold;
        })();

      return claseMatch && textMatch && statusMatch && soldaduraWindowMatch;
    });
  }, [costuras, filterEstado, filterText, soldaduraWindow, spools]);

  async function handleLogin(email, password) {
    try {
      const { error } = await signIn(email, password);
      if (error) showToast(error.message, "error");
    } catch (error) {
      showToast(toErrorMessage(error), "error");
    }
  }

  async function handleLogout() {
    await signOut();
    setCosturas([]);
    setSpools([]);
    setFactors([]);
  }

  async function handleCreateSpool(form) {
    try {
      const created = await createSpool({
        ...form,
        qr_code: form.qr_code || buildSpoolQrCode(form.area, form.linea, form.spool),
      });
      setSpools((current) => [created, ...current]);
      setNewSpoolDraft(null);
      setScreen("main");
      setActiveTab("explore");
      showToast("Spool creado");
    } catch (error) {
      showToast(toErrorMessage(error), "error");
    }
  }

  async function handleUpdateSpool(id, form) {
    try {
      const updated = await updateSpool(id, form);
      setSpools((current) => current.map((item) => (item.id === id ? updated : item)));
      setSelectedSpoolId(id);
      setScreen("spoolDetail");
      showToast("Spool actualizado");
    } catch (error) {
      showToast(toErrorMessage(error), "error");
    }
  }

  async function handleDeleteSpool(id) {
    if (!window.confirm("Eliminar este spool?")) return;
    try {
      await deleteSpool(id);
      setSpools((current) => current.filter((item) => item.id !== id));
      setSelectedSpoolId(null);
      setExplorePath((current) => (current.spoolId === id ? { area: current.area, linea: current.linea, spoolId: null } : current));
      setProcessPath((current) => (current.spoolId === id ? { area: current.area, linea: current.linea, spoolId: null } : current));
      setScreen("main");
      setActiveTab("explore");
      showToast("Spool eliminado");
    } catch (error) {
      showToast(toErrorMessage(error), "error");
    }
  }

  async function handleDeleteCostura(id) {
    if (!window.confirm("Eliminar esta costura?")) return;
    try {
      await deleteCostura(id);
      setCosturas((current) => current.filter((item) => item.id !== id));
      if (selectedId === id) setSelectedId(null);
      if (lastCreatedCosturaId === id) setLastCreatedCosturaId(null);
      showToast("Costura eliminada");
    } catch (error) {
      showToast(toErrorMessage(error), "error");
    }
  }

  async function handleCreateCostura(spoolId, form) {
    try {
      const spool = spools.find((item) => item.id === spoolId);
      const factor =
        factors.find((item) => Number(item.diametro) === Number(form.diametro) && item.sch === form.sch)?.factor ?? 1;
      const pulgadas = calcPulgadas(form.diametro, factor, form.tipo);
      const created = await createCostura({
        ...form,
        spool_id: spoolId,
        factor,
        pulgadas,
        estado: "PENDIENTE",
        clase: CLASE_OPTIONS.includes(String(form.clase).toUpperCase()) ? String(form.clase).toUpperCase() : "SW",
        qr_code: form.qr_code || buildCosturaQrCode(spool?.area, spool?.linea, spool?.spool, form.numero_costura),
      });
      setCosturas((current) => [created, ...current]);
      setLastCreatedCosturaId(created.id);
      showToast("Costura creada");
      return created;
    } catch (error) {
      showToast(toErrorMessage(error), "error");
      throw error;
    }
  }

  function handleReturnToExplore() {
    setScreen("main");
    setActiveTab("explore");
  }

  function openNewSpoolFromExplore() {
    const currentSpool = spools.find((item) => item.id === explorePath.spoolId) || null;
    const templateSpool =
      currentSpool ||
      spools.find((item) => {
        const sameArea = (item.area || "Sin area") === explorePath.area;
        const sameLinea = (item.linea || "Sin linea") === explorePath.linea;
        return sameArea && sameLinea;
      }) ||
      null;

    setNewSpoolDraft({
      area: templateSpool?.area || explorePath.area || "",
      linea: templateSpool?.linea || explorePath.linea || "",
      spool: "",
      cuadernillo: templateSpool?.cuadernillo || "",
      revision: templateSpool?.revision || "",
      hoja: templateSpool?.hoja || "",
      piping_class: templateSpool?.piping_class || "",
      qr_code: "",
    });
    setScreen("newSpool");
  }

  async function handleSaveArmado(id, data) {
    try {
      const updated = await registrarArmado(id, data);
      setCosturas((current) => current.map((item) => (item.id === id ? updated : item)));
      setScreen("main");
      setActiveTab("home");
      showToast("Armado registrado");
    } catch (error) {
      showToast(toErrorMessage(error), "error");
    }
  }

  async function handleSaveSoldadura(id, data) {
    try {
      const costura = costuras.find((item) => item.id === id);
      const hasDos = Boolean(data.soldador_2);
      const updated = await registrarSoldadura(id, {
        ...data,
        pulgadas_soldador_1: hasDos ? costura.pulgadas / 2 : costura.pulgadas,
        pulgadas_soldador_2: hasDos ? costura.pulgadas / 2 : 0,
      });
      setCosturas((current) => current.map((item) => (item.id === id ? updated : item)));
      setScreen("main");
      setActiveTab("home");
      showToast("Soldadura registrada");
    } catch (error) {
      showToast(toErrorMessage(error), "error");
    }
  }

  async function handleQrMatch(code) {
    if (!code) return false;
    try {
      const normalizedCode = normalizeSearchTerm(code);
      const [costura, spool] = await Promise.all([getCosturaByQr(code), getSpoolByQr(code)]);
      if (costura) {
        setSelectedId(costura.id);
        setScreen("detail");
        showToast(`QR encontrado: ${costura.numero_costura}`);
        return true;
      }
      if (spool) {
        setSelectedSpoolId(spool.id);
        setScreen("editSpool");
        showToast(`QR encontrado: ${spool.spool}`);
        return true;
      }

      const costurasByNumero = costuras.filter((item) => normalizeSearchTerm(item.numero_costura) === normalizedCode);
      if (costurasByNumero.length === 1) {
        setSelectedId(costurasByNumero[0].id);
        setScreen("detail");
        showToast(`Costura encontrada: ${costurasByNumero[0].numero_costura}`);
        return true;
      }
      if (costurasByNumero.length > 1) {
        showToast("Hay varias costuras con ese numero. Usa QR completo o linea/spool/costura.", "error");
        return false;
      }

      const spoolsByName = spools.filter((item) => normalizeSearchTerm(item.spool) === normalizedCode);
      if (spoolsByName.length === 1) {
        setSelectedSpoolId(spoolsByName[0].id);
        setScreen("editSpool");
        showToast(`Spool encontrado: ${spoolsByName[0].spool}`);
        return true;
      }
      if (spoolsByName.length > 1) {
        showToast("Hay varios spools con ese nombre. Usa linea/spool o QR completo.", "error");
        return false;
      }

      const spoolsByLineaSpool = spools.filter((item) => {
        const combined = normalizeSearchTerm(`${item.linea}/${item.spool}`);
        const combinedAlt = normalizeSearchTerm(`${item.linea}-${item.spool}`);
        return combined === normalizedCode || combinedAlt === normalizedCode;
      });
      if (spoolsByLineaSpool.length === 1) {
        setSelectedSpoolId(spoolsByLineaSpool[0].id);
        setScreen("editSpool");
        showToast(`Spool encontrado: ${spoolsByLineaSpool[0].spool}`);
        return true;
      }

      const costurasByHierarchy = costuras.filter((item) => {
        const spoolItem = spools.find((entry) => entry.id === item.spool_id) || item.spools || {};
        const hierarchy = normalizeSearchTerm(`${spoolItem.linea}/${spoolItem.spool}/${item.numero_costura}`);
        const hierarchyAlt = normalizeSearchTerm(`${spoolItem.linea}-${spoolItem.spool}-${item.numero_costura}`);
        return hierarchy === normalizedCode || hierarchyAlt === normalizedCode;
      });
      if (costurasByHierarchy.length === 1) {
        setSelectedId(costurasByHierarchy[0].id);
        setScreen("detail");
        showToast(`Costura encontrada: ${costurasByHierarchy[0].numero_costura}`);
        return true;
      }

      showToast("QR sin coincidencias", "error");
      return false;
    } catch (error) {
      showToast(toErrorMessage(error), "error");
      return false;
    }
  }

  if (loading) return <div className="app-shell"><Spinner /></div>;

  if (!session) {
    return (
      <>
        <Toast toast={toast} />
        <LoginScreen onLogin={handleLogin} hasSupabaseConfig={hasSupabaseConfig} />
      </>
    );
  }

  return (
    <>
      <Toast toast={toast} />
      <div className="app-shell">
        {screen === "main" && (
          <MainLayout user={session.user} activeTab={activeTab} onLogout={handleLogout} setActiveTab={setActiveTab}>
            {activeTab === "home" && (
              <HomeScreen
                costuras={filteredCosturas}
                spools={spools}
                path={processPath}
                setPath={setProcessPath}
                filterText={filterText}
                setFilterText={setFilterText}
                filterEstado={filterEstado}
                setFilterEstado={setFilterEstado}
                soldaduraWindow={soldaduraWindow}
                setSoldaduraWindow={setSoldaduraWindow}
                onSelect={(costura) => {
                  setSelectedId(costura.id);
                  setScreen("detail");
                }}
                onNew={() => setScreen("newCostura")}
                onRefresh={loadData}
              />
            )}
            {activeTab === "explore" && (
              <ExploreScreen
                spools={spools}
                costuras={costuras}
                lastCreatedCosturaId={lastCreatedCosturaId}
                path={explorePath}
                setPath={setExplorePath}
                onNew={openNewSpoolFromExplore}
                onImport={() => setScreen("import")}
                onManageSpool={(spool) => {
                  setSelectedSpoolId(spool.id);
                  setScreen("spoolDetail");
                }}
                onDeleteSpool={(spool) => handleDeleteSpool(spool.id)}
                onSelectCostura={(costura) => {
                  setSelectedId(costura.id);
                  setScreen("detail");
                }}
                onDeleteCostura={(costura) => handleDeleteCostura(costura.id)}
                onNewCostura={(spoolId) => {
                  setSelectedSpoolId(spoolId);
                  setScreen("newCostura");
                }}
              />
            )}
            {activeTab === "stats" && <StatsScreen costuras={costuras} />}
            {activeTab === "corte" && (
              <CorteScreen range={corteRange} setRange={setCorteRange} spools={spools} showToast={showToast} />
            )}
            {activeTab === "qr" && <QrScreen costuras={costuras} spools={spools} onMatched={handleQrMatch} onPrint={printQrLabels} />}
          </MainLayout>
        )}
        {screen === "detail" && selectedCostura && (
          <DetailScreen
            costura={selectedCostura}
            spool={spools.find((item) => item.id === selectedCostura.spool_id) || selectedCostura.spools || {}}
            onBack={() => setScreen("main")}
            onArmado={() => setScreen("armado")}
            onSoldadura={() => setScreen("soldadura")}
          />
        )}
        {screen === "armado" && selectedCostura && (
          <ArmadoScreen costura={selectedCostura} onBack={() => setScreen("detail")} onSave={handleSaveArmado} />
        )}
        {screen === "soldadura" && selectedCostura && (
          <SoldaduraScreen costura={selectedCostura} onBack={() => setScreen("detail")} onSave={handleSaveSoldadura} />
        )}
        {screen === "newCostura" && (
          <CosturaFormScreen
            factors={factors}
            spools={spools}
            initialSpoolId={selectedSpoolId}
            onBack={handleReturnToExplore}
            onSave={handleCreateCostura}
            onSaveAndClose={async (spoolId, form) => {
              await handleCreateCostura(spoolId, form);
              await loadData();
              handleReturnToExplore();
            }}
          />
        )}
        {screen === "newSpool" && (
          <SpoolFormScreen
            initial={newSpoolDraft}
            isEditing={false}
            onBack={handleReturnToExplore}
            onSave={handleCreateSpool}
          />
        )}
        {screen === "import" && (
          <ImportScreen
            factors={factors}
            spools={spools}
            costuras={costuras}
            onBack={() => {
              setScreen("main");
              setActiveTab("explore");
            }}
            onImportComplete={async () => {
              await loadData();
              setScreen("main");
              setActiveTab("explore");
            }}
            showToast={showToast}
            createSpool={createSpool}
            createCostura={createCostura}
          />
        )}
        {screen === "editSpool" && selectedSpool && (
          <SpoolFormScreen
            initial={selectedSpool}
            isEditing
            onBack={() => setScreen("spoolDetail")}
            onSave={(form) => handleUpdateSpool(selectedSpool.id, form)}
          />
        )}
        {screen === "spoolDetail" && selectedSpool && (
          <SpoolDetailScreen
            spool={selectedSpool}
            costuras={costuras.filter((item) => item.spool_id === selectedSpool.id)}
            onBack={() => {
              setScreen("main");
              setActiveTab("explore");
            }}
            onEdit={() => setScreen("editSpool")}
            onDelete={() => handleDeleteSpool(selectedSpool.id)}
            onSelectCostura={(costura) => {
              setSelectedId(costura.id);
              setScreen("detail");
            }}
          />
        )}
      </div>
    </>
  );
}

function LoginScreen({ onLogin, hasSupabaseConfig }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    if (!email || !password) return;
    setSubmitting(true);
    try {
      await onLogin(email, password);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-screen">
      <div className="brand" style={{ marginBottom: 28, flexDirection: "column" }}>
        <div className="brand-mark"><Icon name="weld" size={28} /></div>
        <div style={{ textAlign: "center" }}>
          <div className="brand-name" style={{ fontSize: 28 }}>ACHERO V3</div>
          <div className="muted">Seguimiento de soldadura de piping</div>
        </div>
      </div>
      <div className="login-panel">
        {!hasSupabaseConfig && (
          <div className="warning" style={{ marginBottom: 16 }}>
            Esta publicacion no tiene configuradas las credenciales de Supabase. En GitHub Actions agrega
            `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` como secrets y redeploya.
          </div>
        )}
        <TextField label="Email" type="email" value={email} onChange={setEmail} />
        <TextField label="Contrasena" type="password" value={password} onChange={setPassword} />
        <button className="primary-button" onClick={handleSubmit} disabled={submitting}>
          {submitting ? "Ingresando..." : "Ingresar"}
        </button>
      </div>
      <p className="muted tiny" style={{ marginTop: 18 }}>
        {hasSupabaseConfig
          ? "Usa tus credenciales de Supabase Auth."
          : "Faltan variables de entorno de Supabase en la publicacion."}
      </p>
    </div>
  );
}

function MainLayout({ user, activeTab, onLogout, setActiveTab, children }) {
  return (
    <>
      <div className="topbar">
        <div className="brand">
          <div className="brand-mark"><Icon name="weld" size={16} /></div>
          <div className="brand-copy">
            <span className="brand-name">ACHERO_V3</span>
            <span className="brand-subtitle">Panel de control</span>
          </div>
        </div>
        <div className="topbar-right">
          <span className="user-pill">{user?.email}</span>
          <button className="icon-button" onClick={onLogout}><Icon name="logout" size={18} /></button>
        </div>
      </div>
      <div className="content-area">{children}</div>
      <div className="bottom-nav">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            className={`nav-button nav-${tab.id} ${activeTab === tab.id ? "active" : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            <Icon name={tab.icon} size={20} />
            <span className="tiny">{tab.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}

function HomeScreen({
  costuras,
  spools,
  path,
  setPath,
  filterText,
  setFilterText,
  filterEstado,
  setFilterEstado,
  soldaduraWindow,
  setSoldaduraWindow,
  onSelect,
  onNew,
  onRefresh,
}) {
  const processSpoolIds = new Set(costuras.map((item) => item.spool_id));
  const processSpools = spools.filter((spool) => processSpoolIds.has(spool.id));
  const areas = [...new Set(processSpools.map((spool) => spool.area || "Sin area"))].sort();
  const lineas = [...new Set(
    processSpools
      .filter((spool) => (spool.area || "Sin area") === path.area)
      .map((spool) => spool.linea || "Sin linea"),
  )].sort();
  const spoolsInPath = processSpools.filter((spool) => {
    const matchArea = (spool.area || "Sin area") === path.area;
    const matchLinea = (spool.linea || "Sin linea") === path.linea;
    return matchArea && matchLinea;
  });
  const currentSpool = processSpools.find((spool) => spool.id === path.spoolId) || null;
  const scopedCosturas = costuras.filter((costura) => {
    const spool = processSpools.find((item) => item.id === costura.spool_id);
    if (!spool) return false;
    if (path.spoolId) return costura.spool_id === path.spoolId;
    if (path.area && path.linea) {
      return (spool.area || "Sin area") === path.area && (spool.linea || "Sin linea") === path.linea;
    }
    if (path.area) return (spool.area || "Sin area") === path.area;
    return true;
  });
  const soldadas = scopedCosturas.filter((item) => item.estado === "SOLDADA");
  const totalPulgadas = soldadas.reduce((sum, item) => sum + Number(item.pulgadas || 0), 0);
  const breadcrumbs = [
    { label: "Areas", active: !path.area, onClick: () => setPath({ area: null, linea: null, spoolId: null }) },
    path.area ? { label: path.area, active: !path.linea, onClick: () => setPath({ area: path.area, linea: null, spoolId: null }) } : null,
    path.linea ? { label: path.linea, active: !path.spoolId, onClick: () => setPath({ area: path.area, linea: path.linea, spoolId: null }) } : null,
    currentSpool ? { label: currentSpool.spool, active: true, onClick: () => undefined } : null,
  ].filter(Boolean);
  const kpiStats = {
    total: scopedCosturas.reduce((sum, item) => sum + Number(item.pulgadas || 0), 0),
    pendiente: scopedCosturas
      .filter((item) => item.estado === "PENDIENTE")
      .reduce((sum, item) => sum + Number(item.pulgadas || 0), 0),
    armada: scopedCosturas
      .filter((item) => item.estado === "ARMADA")
      .reduce((sum, item) => sum + Number(item.pulgadas || 0), 0),
    soldada: scopedCosturas
      .filter((item) => item.estado === "SOLDADA")
      .reduce((sum, item) => sum + Number(item.pulgadas || 0), 0),
  };

  return (
    <div className="page">
      <div className="chip-row">
        {breadcrumbs.map((crumb) => (
          <button key={crumb.label} className={`chip ${crumb.active ? "active" : ""}`} onClick={crumb.onClick}>
            {crumb.label}
          </button>
        ))}
      </div>
      <div className="kpi-row">
        <StatCard compact label="Pulg. total" value={kpiStats.total.toFixed(1)} color="#3579f6" />
        <StatCard compact label="Pendientes" value={kpiStats.pendiente.toFixed(1)} color="#f59e0b" />
        <StatCard compact label="Armadas" value={kpiStats.armada.toFixed(1)} color="#8b5cf6" />
        <StatCard compact label="Soldadas" value={kpiStats.soldada.toFixed(1)} color="#18c37e" />
      </div>
      <div className="search-row" style={{ marginTop: 16 }}>
        <div className="search-box">
          <span className="search-icon"><Icon name="search" size={16} /></span>
          <input className="input" placeholder="Buscar costura, linea o soldador" value={filterText} onChange={(event) => setFilterText(event.target.value)} />
        </div>
        <button className="icon-button" onClick={onRefresh}><Icon name="refresh" size={18} /></button>
      </div>
      <div className="chip-row">
        {["TODOS", "PENDIENTE", "ARMADA", "SOLDADA"].map((estado) => (
          <button key={estado} className={`chip ${filterEstado === estado ? "active" : ""}`} onClick={() => setFilterEstado(estado)}>
            {estado === "TODOS" ? "Todos" : ESTADO_META[estado]?.label}
          </button>
        ))}
      </div>
      {filterEstado === "SOLDADA" && (
        <div style={{ marginTop: 12 }}>
          <label className="label">Mostrar soldaduras</label>
          <select className="select" value={soldaduraWindow} onChange={(event) => setSoldaduraWindow(event.target.value)}>
            <option value="7">Ultimos 7 dias</option>
            <option value="15">Ultimos 15 dias</option>
            <option value="30">Ultimos 30 dias</option>
            <option value="60">Ultimos 60 dias</option>
            <option value="ALL">Todas</option>
          </select>
        </div>
      )}
      <div className="list">
        {!path.area && areas.map((area) => {
          const areaSpools = processSpools.filter((spool) => (spool.area || "Sin area") === area);
          const lineasCount = new Set(areaSpools.map((spool) => spool.linea || "Sin linea")).size;
          const costurasCount = scopedCosturas.filter((costura) => {
            const spool = processSpools.find((item) => item.id === costura.spool_id);
            return (spool?.area || "Sin area") === area;
          }).length;
          return (
            <div key={area} className="list-item clickable" onClick={() => setPath({ area, linea: null, spoolId: null })}>
              <div className="item-head">
                <span className="item-title">{area}</span>
                <span>{lineasCount} lineas</span>
              </div>
              <div className="item-subhead">
                <span>{areaSpools.length} spools</span>
                <span>{costurasCount} costuras</span>
              </div>
            </div>
          );
        })}
        {path.area && !path.linea && lineas.map((linea) => {
          const lineaSpools = processSpools.filter((spool) => (spool.area || "Sin area") === path.area && (spool.linea || "Sin linea") === linea);
          const costurasCount = scopedCosturas.filter((costura) => {
            const spool = processSpools.find((item) => item.id === costura.spool_id);
            return (spool?.area || "Sin area") === path.area && (spool?.linea || "Sin linea") === linea;
          }).length;
          return (
            <div key={linea} className="list-item clickable" onClick={() => setPath({ area: path.area, linea, spoolId: null })}>
              <div className="item-head">
                <span className="item-title">{linea}</span>
                <span>{lineaSpools.length} spools</span>
              </div>
              <div className="item-subhead">
                <span>Area {path.area}</span>
                <span>{costurasCount} costuras</span>
              </div>
            </div>
          );
        })}
        {path.area && path.linea && !path.spoolId && spoolsInPath.map((spool) => {
          const costurasCount = scopedCosturas.filter((costura) => costura.spool_id === spool.id).length;
          return (
            <div key={spool.id} className="list-item clickable" onClick={() => setPath({ area: path.area, linea: path.linea, spoolId: spool.id })}>
              <div className="item-head">
                <span className="item-title">{spool.spool}</span>
                <span>{costurasCount} costuras</span>
              </div>
              <div className="item-subhead">
                <span>{spool.cuadernillo || "Sin cuadernillo"}</span>
                <span>{spool.revision || "Sin rev."}</span>
              </div>
            </div>
          );
        })}
        {path.spoolId && currentSpool && scopedCosturas.map((costura) => {
          const spool = spools.find((item) => item.id === costura.spool_id) || costura.spools || {};
          return (
            <div key={costura.id} className="list-item clickable" onClick={() => onSelect(costura)}>
              <div className="item-head">
                <span className="item-title">{costura.numero_costura}</span>
                <EstadoBadge estado={costura.estado} />
              </div>
              <div className="item-subhead">
                <span>{spool.linea} / {spool.spool}</span>
                <span>{costura.pulgadas} pulg.</span>
              </div>
              <div className="item-footer" style={{ marginTop: 6 }}>
                <span>{costura.tipo} - {costura.diametro}" {costura.sch}</span>
                <span>{costura.soldador_1 || "Sin soldador"} · {(costura.clase || "SW").toUpperCase()}</span>
              </div>
            </div>
          );
        })}
        {!scopedCosturas.length && path.spoolId && <div className="empty">No hay costuras para mostrar.</div>}
        {!areas.length && <div className="empty">No hay costuras de taller para mostrar.</div>}
      </div>
    </div>
  );
}

function ExploreScreen({ spools, costuras, lastCreatedCosturaId, path, setPath, onNew, onImport, onManageSpool, onDeleteSpool, onSelectCostura, onDeleteCostura, onNewCostura }) {
  const areas = [...new Set(spools.map((spool) => spool.area || "Sin area"))].sort();
  const lineas = [...new Set(
    spools
      .filter((spool) => (spool.area || "Sin area") === path.area)
      .map((spool) => spool.linea || "Sin linea"),
  )].sort();
  const spoolsInPath = spools.filter((spool) => {
    const matchArea = (spool.area || "Sin area") === path.area;
    const matchLinea = (spool.linea || "Sin linea") === path.linea;
    return matchArea && matchLinea;
  });
  const costurasInPath = costuras.filter((costura) => costura.spool_id === path.spoolId);
  const currentSpool = spools.find((spool) => spool.id === path.spoolId) || null;

  const breadcrumbs = [
    { label: "Areas", active: !path.area, onClick: () => setPath({ area: null, linea: null, spoolId: null }) },
    path.area ? { label: path.area, active: !path.linea, onClick: () => setPath({ area: path.area, linea: null, spoolId: null }) } : null,
    path.linea ? { label: path.linea, active: !path.spoolId, onClick: () => setPath({ area: path.area, linea: path.linea, spoolId: null }) } : null,
    currentSpool ? { label: currentSpool.spool, active: true, onClick: () => undefined } : null,
  ].filter(Boolean);

  const scopedSpools = spools.filter((spool) => {
    if (path.spoolId) return spool.id === path.spoolId;
    if (path.area && path.linea) {
      return (spool.area || "Sin area") === path.area && (spool.linea || "Sin linea") === path.linea;
    }
    if (path.area) return (spool.area || "Sin area") === path.area;
    return true;
  });

  const scopedSpoolIds = new Set(scopedSpools.map((spool) => spool.id));
  const scopedCosturas = costuras.filter((costura) => scopedSpoolIds.has(costura.spool_id));

  const kpiStats = {
    total: scopedCosturas.reduce((sum, item) => sum + Number(item.pulgadas || 0), 0),
    pendiente: scopedCosturas
      .filter((item) => item.estado === "PENDIENTE")
      .reduce((sum, item) => sum + Number(item.pulgadas || 0), 0),
    armada: scopedCosturas
      .filter((item) => item.estado === "ARMADA")
      .reduce((sum, item) => sum + Number(item.pulgadas || 0), 0),
    soldada: scopedCosturas
      .filter((item) => item.estado === "SOLDADA")
      .reduce((sum, item) => sum + Number(item.pulgadas || 0), 0),
  };

  return (
    <div className="page">
      <div className="chip-row">
        {breadcrumbs.map((crumb) => (
          <button key={crumb.label} className={`chip ${crumb.active ? "active" : ""}`} onClick={crumb.onClick}>
            {crumb.label}
          </button>
        ))}
      </div>

      <div className="kpi-row">
        <StatCard compact label="Pulg. total" value={kpiStats.total.toFixed(1)} color="#3579f6" />
        <StatCard compact label="Pendientes" value={kpiStats.pendiente.toFixed(1)} color="#f59e0b" />
        <StatCard compact label="Armadas" value={kpiStats.armada.toFixed(1)} color="#8b5cf6" />
        <StatCard compact label="Soldadas" value={kpiStats.soldada.toFixed(1)} color="#18c37e" />
      </div>
      <div className="grid-2" style={{ marginTop: 16 }}>
        <button className="primary-button" onClick={onNew}>Nuevo</button>
        <button className="secondary-button" onClick={onImport}>Importar Excel/CSV</button>
      </div>
      <div className="list" style={{ marginTop: 12 }}>
        {!path.area && areas.map((area) => {
          const lineasCount = new Set(spools.filter((spool) => (spool.area || "Sin area") === area).map((spool) => spool.linea)).size;
          const spoolsCount = spools.filter((spool) => (spool.area || "Sin area") === area).length;
          const costurasCount = costuras.filter((costura) => {
            const spool = spools.find((item) => item.id === costura.spool_id);
            return (spool?.area || "Sin area") === area;
          }).length;
          return (
            <div key={area} className="list-item clickable" onClick={() => setPath({ area, linea: null, spoolId: null })}>
              <div className="item-head">
                <span className="item-title">{area}</span>
                <span>{lineasCount} lineas</span>
              </div>
              <div className="item-subhead">
                <span>{spoolsCount} spools</span>
                <span>{costurasCount} costuras</span>
              </div>
            </div>
          );
        })}

        {path.area && !path.linea && lineas.map((linea) => {
          const spoolsCount = spools.filter((spool) => {
            const matchArea = (spool.area || "Sin area") === path.area;
            const matchLinea = (spool.linea || "Sin linea") === linea;
            return matchArea && matchLinea;
          }).length;
          const costurasCount = costuras.filter((costura) => {
            const spool = spools.find((item) => item.id === costura.spool_id);
            return (spool?.area || "Sin area") === path.area && (spool?.linea || "Sin linea") === linea;
          }).length;
          return (
            <div key={linea} className="list-item clickable" onClick={() => setPath({ area: path.area, linea, spoolId: null })}>
              <div className="item-head">
                <span className="item-title">{linea}</span>
                <span>{spoolsCount} spools</span>
              </div>
              <div className="item-subhead">
                <span>Area {path.area}</span>
                <span>{costurasCount} costuras</span>
              </div>
            </div>
          );
        })}

        {path.area && path.linea && !path.spoolId && spoolsInPath.map((spool) => {
          const costurasCount = costuras.filter((costura) => costura.spool_id === spool.id).length;
          return (
            <div key={spool.id} className="list-item clickable" onClick={() => setPath({ area: path.area, linea: path.linea, spoolId: spool.id })}>
              <div className="item-head">
                <span className="item-title">{spool.spool}</span>
                <span>{costurasCount} costuras</span>
              </div>
              <div className="item-subhead">
                <span>{spool.cuadernillo || "Sin cuadernillo"}</span>
                <span>{spool.revision || "Sin rev."}</span>
              </div>
              <div className="item-footer" style={{ marginTop: 6 }}>
                <span>{spool.piping_class || "-"}</span>
                <span>{spool.hoja || "-"}</span>
              </div>
            </div>
          );
        })}

        {path.spoolId && currentSpool && (
          <>
            <div className="grid-2" style={{ marginBottom: 12 }}>
              <button className="primary-button" onClick={() => onNewCostura(currentSpool.id)}>Nueva costura</button>
              <button className="secondary-button" onClick={() => onDeleteSpool(currentSpool)}>Eliminar spool</button>
            </div>
            {costurasInPath.map((costura) => (
              <div
                key={costura.id}
                className="list-item clickable"
                style={costura.id === lastCreatedCosturaId ? {
                  borderColor: "#60a5fa",
                  boxShadow: "0 0 0 1px rgba(96,165,250,0.45), 0 0 24px rgba(37,99,235,0.18)",
                } : undefined}
                onClick={() => onSelectCostura(costura)}
              >
                <div className="item-head">
                  <span className="item-title">{costura.numero_costura}</span>
                  <div className="toolbar-row">
                    {costura.id === lastCreatedCosturaId && <span className="badge" style={{ background: "#dbeafe", color: "#1d4ed8", borderColor: "#93c5fd" }}>Nueva</span>}
                    <button
                      className="icon-button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onDeleteCostura(costura);
                      }}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                    <EstadoBadge estado={costura.estado} />
                  </div>
                </div>
                <div className="item-subhead">
                  <span>{costura.tipo} - {costura.diametro}" {costura.sch}</span>
                  <span>{costura.pulgadas} pulg.</span>
                </div>
                <div className="item-footer" style={{ marginTop: 6 }}>
                  <span>{currentSpool.linea} / {currentSpool.spool}</span>
                  <span>{costura.soldador_1 || "Sin soldador"}</span>
                </div>
              </div>
            ))}
          </>
        )}

        {!spools.length && <div className="empty">Todavia no hay datos para explorar.</div>}
      </div>
    </div>
  );
}

function SpoolDetailScreen({ spool, costuras, onBack, onEdit, onDelete, onSelectCostura }) {
  return (
    <ScreenWrapper title="Detalle de spool" onBack={onBack}>
      <Section
        title={`${spool.linea} / ${spool.spool}`}
        actions={<div className="toolbar-row"><button className="icon-button" onClick={onEdit}><Icon name="edit" size={16} /></button><button className="icon-button" onClick={onDelete}><Icon name="trash" size={16} /></button></div>}
      >
        <Row label="Area" value={spool.area} />
        <Row label="Cuadernillo" value={spool.cuadernillo} />
        <Row label="Revision" value={spool.revision} />
        <Row label="Hoja" value={spool.hoja} />
        <Row label="Piping class" value={spool.piping_class} />
        <Row label="QR" value={spool.qr_code} />
      </Section>
      <Section title="Costuras relacionadas">
        <div className="list">
          {costuras.map((costura) => (
            <div key={costura.id} className="list-item clickable" onClick={() => onSelectCostura(costura)}>
              <div className="item-head">
                <span className="item-title">{costura.numero_costura}</span>
                <EstadoBadge estado={costura.estado} />
              </div>
              <div className="item-subhead">
                <span>{costura.tipo} - {costura.diametro}"</span>
                <span>{costura.pulgadas} pulg.</span>
              </div>
            </div>
          ))}
          {!costuras.length && <div className="empty">Este spool aun no tiene costuras.</div>}
        </div>
      </Section>
    </ScreenWrapper>
  );
}

function SpoolFormScreen({ initial, isEditing = false, onBack, onSave }) {
  const [form, setForm] = useState({
    area: initial?.area || "",
    linea: initial?.linea || "",
    spool: initial?.spool || "",
    cuadernillo: initial?.cuadernillo || "",
    revision: initial?.revision || "",
    hoja: initial?.hoja || "",
    piping_class: initial?.piping_class || "",
    qr_code: initial?.qr_code || "",
  });
  const [saving, setSaving] = useState(false);

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function handleSave() {
    if (!form.area || !form.linea || !form.spool) return;
    setSaving(true);
    await onSave(form);
    setSaving(false);
  }

  return (
    <ScreenWrapper title={isEditing ? "Editar spool" : "Nuevo spool"} onBack={onBack}>
      <Section title="Datos de spool">
        <TextField label="Area *" value={form.area} onChange={(value) => setField("area", value)} />
        <TextField label="Linea *" value={form.linea} onChange={(value) => setField("linea", value)} />
        <TextField label="Spool *" value={form.spool} onChange={(value) => setField("spool", value)} />
        <TextField label="Cuadernillo" value={form.cuadernillo} onChange={(value) => setField("cuadernillo", value)} />
        <TextField label="Revision" value={form.revision} onChange={(value) => setField("revision", value)} />
        <TextField label="Hoja" value={form.hoja} onChange={(value) => setField("hoja", value)} />
        <TextField label="Piping class" value={form.piping_class} onChange={(value) => setField("piping_class", value)} />
        <TextField label="QR code" value={form.qr_code} onChange={(value) => setField("qr_code", value)} />
      </Section>
      <button className="primary-button" onClick={handleSave} disabled={saving}>{saving ? "Guardando..." : isEditing ? "Actualizar spool" : "Crear spool"}</button>
    </ScreenWrapper>
  );
}

function ImportScreen({ factors, spools, costuras, onBack, onImportComplete, showToast, createSpool, createCostura }) {
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState([]);
  const [loadingFile, setLoadingFile] = useState(false);
  const [importing, setImporting] = useState(false);

  const summary = rows.length ? summarizeImportRows(rows) : null;

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setLoadingFile(true);
    try {
      const parsedRows = await parseImportFile(file);
      setRows(parsedRows);
      setFileName(file.name);
      showToast(`Archivo cargado: ${file.name}`);
    } catch (error) {
      showToast(toErrorMessage(error), "error");
      setRows([]);
      setFileName("");
    } finally {
      setLoadingFile(false);
    }
  }

  async function handleImport() {
    if (!rows.length) return;
    setImporting(true);
    try {
      const result = await importRowsToSupabase({
        rows,
        existingSpools: spools,
        existingCosturas: costuras,
        factors,
        createSpool,
        createCostura,
      });
      showToast(
        `Importacion lista: ${result.createdSpools} spools, ${result.createdCosturas} costuras nuevas y ${result.skippedCosturas} omitidas`,
      );
      await onImportComplete();
    } catch (error) {
      showToast(toErrorMessage(error), "error");
    } finally {
      setImporting(false);
    }
  }

  return (
    <ScreenWrapper title="Importar Excel/CSV" onBack={onBack}>
      <Section title="Archivo">
        <div className="warning" style={{ marginBottom: 12 }}>
          Usa la plantilla `templates/import_template.csv`. Se importa la primera hoja del archivo.
        </div>
        <label className="label">Seleccionar archivo</label>
        <input className="input" type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} />
        <Row label="Archivo" value={fileName || "Sin archivo"} />
      </Section>

      <Section title="Resumen">
        <Row label="Spools detectados" value={summary?.spools ?? 0} />
        <Row label="Costuras detectadas" value={summary?.costuras ?? 0} />
        <Row label="Estado" value={loadingFile ? "Leyendo archivo..." : rows.length ? "Listo para importar" : "Esperando archivo"} />
      </Section>

      <Section title="Vista previa">
        <div className="list">
          {rows.slice(0, 8).map((row, index) => (
            <div key={`${row.numero_costura}-${index}`} className="list-item">
              <div className="item-head">
                <span className="item-title">{row.numero_costura}</span>
                <span>{row.linea} / {row.spool}</span>
              </div>
              <div className="item-subhead">
                <span>{row.tipo} - {row.diametro}" {row.sch}</span>
                <span>{(row.clase || "SW").toUpperCase()}</span>
              </div>
            </div>
          ))}
          {!rows.length && <div className="empty">Todavia no cargaste ningun archivo.</div>}
        </div>
      </Section>

      <button className="primary-button" onClick={handleImport} disabled={!rows.length || importing || loadingFile}>
        {importing ? "Importando..." : "Importar a Supabase"}
      </button>
    </ScreenWrapper>
  );
}

function DetailScreen({ costura, spool, onBack, onArmado, onSoldadura }) {
  return (
    <ScreenWrapper title="Detalle de costura" onBack={onBack}>
      <Section title={costura.numero_costura}>
        <div className="item-subhead" style={{ marginBottom: 10 }}>
          <span>{spool.linea} / {spool.spool}</span>
          <EstadoBadge estado={costura.estado} />
        </div>
        <Row label="Diametro" value={`${costura.diametro}" ${costura.sch}`} />
        <Row label="Tipo" value={costura.tipo} />
        <Row label="Clase" value={costura.clase} />
        <Row label="Factor" value={costura.factor} />
        <Row label="Pulgadas" value={costura.pulgadas} />
        <Row label="QR" value={costura.qr_code} />
      </Section>
      <Section title="Fabricacion">
        <Row label="Fecha armado" value={formatDateDisplay(costura.fecha_armado)} />
        <Row label="Canista" value={costura.canista} />
        <Row label="Material 1 / Colada 1" value={`${costura.material_1 || "-"} / ${costura.colada_1 || "-"}`} />
        <Row label="Material 2 / Colada 2" value={`${costura.material_2 || "-"} / ${costura.colada_2 || "-"}`} />
        <Row label="Notas" value={costura.notas_armado} />
      </Section>
      <Section title="Soldadura">
        <Row label="Fecha soldadura" value={formatDateDisplay(costura.fecha_soldadura)} />
        <Row label="Soldador 1" value={costura.soldador_1} />
        <Row label="Soldador 2" value={costura.soldador_2} />
        <Row label="Pulgadas soldador 1" value={costura.pulgadas_soldador_1} />
        <Row label="Pulgadas soldador 2" value={costura.pulgadas_soldador_2} />
      </Section>
      <div className="grid-2">
        <button className="secondary-button" onClick={onArmado} disabled={costura.estado !== "PENDIENTE"}>Registrar armado</button>
        <button className="primary-button" onClick={onSoldadura} disabled={costura.estado !== "ARMADA"}>Registrar soldadura</button>
      </div>
    </ScreenWrapper>
  );
}

function ArmadoScreen({ costura, onBack, onSave }) {
  const [form, setForm] = useState({
    fecha_armado: new Date().toISOString().slice(0, 10),
    canista: costura.canista || "",
    material_1: costura.material_1 || "",
    colada_1: costura.colada_1 || "",
    material_2: costura.material_2 || "",
    colada_2: costura.colada_2 || "",
    notas_armado: costura.notas_armado || "",
  });
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!form.canista) return;
    setSaving(true);
    await onSave(costura.id, form);
    setSaving(false);
  }

  return (
    <ScreenWrapper title="Registrar armado" onBack={onBack}>
      <Section title={costura.numero_costura}>
        <TextField label="Fecha de armado" type="date" value={form.fecha_armado} onChange={(value) => setForm({ ...form, fecha_armado: value })} />
        <TextField label="Canista *" value={form.canista} onChange={(value) => setForm({ ...form, canista: value })} />
        <TextField label="Material 1" value={form.material_1} onChange={(value) => setForm({ ...form, material_1: value })} />
        <TextField label="Colada 1" value={form.colada_1} onChange={(value) => setForm({ ...form, colada_1: value })} />
        <TextField label="Material 2" value={form.material_2} onChange={(value) => setForm({ ...form, material_2: value })} />
        <TextField label="Colada 2" value={form.colada_2} onChange={(value) => setForm({ ...form, colada_2: value })} />
        <TextAreaField label="Notas" value={form.notas_armado} onChange={(value) => setForm({ ...form, notas_armado: value })} />
      </Section>
      <button className="primary-button" onClick={handleSave} disabled={saving}>{saving ? "Guardando..." : "Guardar armado"}</button>
    </ScreenWrapper>
  );
}

function SoldaduraScreen({ costura, onBack, onSave }) {
  const [form, setForm] = useState({
    fecha_soldadura: new Date().toISOString().slice(0, 10),
    soldador_1: costura.soldador_1 || "",
    soldador_2: costura.soldador_2 || "",
  });
  const [saving, setSaving] = useState(false);
  const hasDos = Boolean(form.soldador_2);

  async function handleSave() {
    if (!form.soldador_1) return;
    setSaving(true);
    await onSave(costura.id, form);
    setSaving(false);
  }

  return (
    <ScreenWrapper title="Registrar soldadura" onBack={onBack}>
      <Section title={costura.numero_costura}>
        <Row label="Coladas" value={`${costura.material_1 || "-"} / ${costura.colada_1 || "-"}`} />
        <Row label="Pulgadas" value={costura.pulgadas} />
      </Section>
      <Section title="Datos de soldadura">
        <TextField label="Fecha de soldadura" type="date" value={form.fecha_soldadura} onChange={(value) => setForm({ ...form, fecha_soldadura: value })} />
        <TextField label="Soldador 1 *" value={form.soldador_1} onChange={(value) => setForm({ ...form, soldador_1: value })} />
        <TextField label="Soldador 2" value={form.soldador_2} onChange={(value) => setForm({ ...form, soldador_2: value })} />
      </Section>
      <Section title="Reparto">
        <Row label="Soldador 1" value={hasDos ? (costura.pulgadas / 2).toFixed(2) : costura.pulgadas} />
        <Row label="Soldador 2" value={hasDos ? (costura.pulgadas / 2).toFixed(2) : 0} />
      </Section>
      <button className="primary-button" onClick={handleSave} disabled={saving}>{saving ? "Guardando..." : "Guardar soldadura"}</button>
    </ScreenWrapper>
  );
}

function CosturaFormScreen({ factors, spools, initialSpoolId, onBack, onSave, onSaveAndClose }) {
  const [spoolId, setSpoolId] = useState(initialSpoolId || spools[0]?.id || "");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    numero_costura: "",
    diametro: String(factors[0]?.diametro || 2),
    sch: factors[0]?.sch || "STD",
    tipo: "BW",
    clase: "SW",
  });
  const diametros = [...new Set(factors.map((item) => String(item.diametro)))].sort((a, b) => Number(a) - Number(b));
  const schs = [...new Set(factors.map((item) => item.sch))];
  const factor =
    factors.find(
      (item) => Number(item.diametro) === Number(form.diametro) && String(item.sch).trim().toUpperCase() === String(form.sch).trim().toUpperCase(),
    )?.factor ?? 1;
  const preview = calcPulgadas(Number(form.diametro || 0), factor, form.tipo);

  async function submit(mode) {
    if (!form.numero_costura || !spoolId) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        diametro: Number(form.diametro || 0),
        sch: String(form.sch).trim().toUpperCase(),
      };

      if (mode === "close") {
        await onSaveAndClose(spoolId, payload);
      } else {
        await onSave(spoolId, payload);
        setForm((current) => ({
          ...current,
          numero_costura: "",
        }));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScreenWrapper title="Nueva costura" onBack={onBack}>
      <Section title="Relacion">
        <label className="label">Spool</label>
        <select className="select" value={spoolId} onChange={(event) => setSpoolId(event.target.value)}>
          {spools.map((spool) => <option key={spool.id} value={spool.id}>{spool.linea} / {spool.spool}</option>)}
        </select>
      </Section>
      <Section title="Datos tecnicos">
        <TextField label="Numero de costura *" value={form.numero_costura} onChange={(value) => setForm({ ...form, numero_costura: value })} />
        <label className="label">Diametro</label>
        <input
          className="input"
          list="diametros-list"
          value={form.diametro}
          onChange={(event) => setForm({ ...form, diametro: event.target.value })}
          placeholder='Ej: 2, 4, 6'
        />
        <datalist id="diametros-list">
          {diametros.map((diametro) => <option key={diametro} value={diametro}>{diametro}"</option>)}
        </datalist>
        <label className="label">SCH</label>
        <input
          className="input"
          list="sch-list"
          value={form.sch}
          onChange={(event) => setForm({ ...form, sch: event.target.value })}
          placeholder="Ej: STD, XH, SCH40"
        />
        <datalist id="sch-list">
          {schs.map((sch) => <option key={sch} value={sch} />)}
        </datalist>
        <label className="label">Tipo</label>
        <select className="select" value={form.tipo} onChange={(event) => setForm({ ...form, tipo: event.target.value })}>
          {["BW", "SW", "LET", "BP"].map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}
        </select>
        <label className="label">Clase</label>
        <select className="select" value={form.clase} onChange={(event) => setForm({ ...form, clase: event.target.value })}>
          {CLASE_OPTIONS.map((clase) => <option key={clase} value={clase}>{clase}</option>)}
        </select>
        <Row label="Factor" value={factor} />
        <Row label="Pulgadas estimadas" value={preview} />
      </Section>
      <div className="grid-2">
        <button className="secondary-button" onClick={() => submit("close")} disabled={saving}>
          {saving ? "Guardando..." : "Guardar y ver spool"}
        </button>
        <button className="primary-button" onClick={() => submit("stay")} disabled={saving}>
          {saving ? "Guardando..." : "Guardar y seguir"}
        </button>
      </div>
    </ScreenWrapper>
  );
}

function StatsScreen({ costuras }) {
  const total = costuras.length;
  const bySoldador = {};
  const totalSoldado = costuras.filter((item) => item.estado === "SOLDADA").reduce((sum, item) => {
    if (item.soldador_1) bySoldador[item.soldador_1] = (bySoldador[item.soldador_1] || 0) + Number(item.pulgadas_soldador_1 || 0);
    if (item.soldador_2) bySoldador[item.soldador_2] = (bySoldador[item.soldador_2] || 0) + Number(item.pulgadas_soldador_2 || 0);
    return sum + Number(item.pulgadas || 0);
  }, 0);
  const totalPendiente = costuras
    .filter((item) => item.estado === "PENDIENTE")
    .reduce((sum, item) => sum + Number(item.pulgadas || 0), 0);
  const totalArmada = costuras
    .filter((item) => item.estado === "ARMADA")
    .reduce((sum, item) => sum + Number(item.pulgadas || 0), 0);
  const totalPulgadas = costuras.reduce((sum, item) => sum + Number(item.pulgadas || 0), 0);
  const totalDistribucion = totalPendiente + totalArmada + totalSoldado;
  const pendienteAngle = totalDistribucion ? (totalPendiente / totalDistribucion) * 360 : 0;
  const armadaAngle = totalDistribucion ? (totalArmada / totalDistribucion) * 360 : 0;
  const donutStyle = {
    background: totalDistribucion
      ? `conic-gradient(
          #f59e0b 0deg ${pendienteAngle}deg,
          #8b5cf6 ${pendienteAngle}deg ${pendienteAngle + armadaAngle}deg,
          #18c37e ${pendienteAngle + armadaAngle}deg 360deg
        )`
      : "#e7eef8",
  };
  const soldadores = Object.entries(bySoldador).sort((a, b) => b[1] - a[1]);
  const maxSoldador = soldadores[0]?.[1] || 1;
  const estadoRows = Object.entries(ESTADO_META)
    .map(([key, meta]) => {
      const count = costuras.filter((item) => item.estado === key).length;
      const pulgadas = costuras
        .filter((item) => item.estado === key)
        .reduce((sum, item) => sum + Number(item.pulgadas || 0), 0);
      return { key, meta, count, pulgadas };
    })
    .filter((item) => item.count > 0);

  const today = new Date();
  const trend = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    const key = date.toISOString().slice(0, 10);
    const pulgadas = costuras
      .filter((item) => item.estado === "SOLDADA" && String(item.fecha_soldadura || "").startsWith(key))
      .reduce((sum, item) => sum + Number(item.pulgadas || 0), 0);
    return {
      key,
      label: key.slice(8, 10),
      pulgadas,
    };
  });
  const trendMax = Math.max(...trend.map((item) => item.pulgadas), 1);

  return (
    <div className="page">
      <div className="stats-hero">
        <div>
          <div className="stats-eyebrow">Dashboard</div>
          <h2>Graficos de produccion</h2>
          <p>Seguimiento visual de taller sobre pulgadas, estados y rendimiento.</p>
        </div>
      </div>

      <div className="stats-donut-card">
        <div className="stats-panel-head">
          <h3>Pulgadas por estado</h3>
          <span>Total {totalPulgadas.toFixed(1)} pulg.</span>
        </div>
        <div className="stats-donut-layout">
          <div className="stats-donut" style={donutStyle}>
            <div className="stats-donut-center">
              <span>Total</span>
              <strong>{totalPulgadas.toFixed(1)}</strong>
              <small>pulgadas</small>
            </div>
          </div>
          <div className="stats-donut-legend">
            <div className="stats-legend-row">
              <div className="stats-state-label">
                <span className="stats-state-dot" style={{ background: "#f59e0b" }} />
                <span>Pendientes</span>
              </div>
              <strong>{totalPendiente.toFixed(1)}</strong>
            </div>
            <div className="stats-legend-row">
              <div className="stats-state-label">
                <span className="stats-state-dot" style={{ background: "#8b5cf6" }} />
                <span>Armadas</span>
              </div>
              <strong>{totalArmada.toFixed(1)}</strong>
            </div>
            <div className="stats-legend-row">
              <div className="stats-state-label">
                <span className="stats-state-dot" style={{ background: "#18c37e" }} />
                <span>Soldadas</span>
              </div>
              <strong>{totalSoldado.toFixed(1)}</strong>
            </div>
          </div>
        </div>
      </div>

      <div className="stats-panel">
        <div className="stats-panel-head">
          <h3>Distribucion por estado</h3>
          <span>{total} costuras</span>
        </div>
        <div className="stats-state-list">
          {estadoRows.map(({ key, meta, count, pulgadas }) => (
            <div key={key} className="stats-state-row">
              <div className="stats-state-label">
                <span className="stats-state-dot" style={{ background: meta.color }} />
                <span>{meta.label}</span>
              </div>
              <div className="stats-state-bar">
                <div style={{ width: `${total ? (count / total) * 100 : 0}%`, background: meta.color }} />
              </div>
              <div className="stats-state-values">
                <strong>{count}</strong>
                <span>{pulgadas.toFixed(1)} pulg.</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="stats-panel">
        <div className="stats-panel-head">
          <h3>Pulgadas por soldador</h3>
          <span>{soldadores.length} activos</span>
        </div>
        <div className="stats-soldador-list">
          {soldadores.map(([name, pulgadas]) => (
            <div key={name} className="stats-soldador-row">
              <div className="stats-soldador-head">
                <span>{name}</span>
                <strong>{pulgadas.toFixed(1)} pulg.</strong>
              </div>
              <div className="stats-soldador-bar">
                <div style={{ width: `${(pulgadas / maxSoldador) * 100}%` }} />
              </div>
            </div>
          ))}
          {!soldadores.length && <div className="empty">Todavia no hay soldadores con pulgadas registradas.</div>}
        </div>
      </div>

      <div className="stats-panel">
        <div className="stats-panel-head">
          <h3>Tendencia semanal</h3>
          <span>Ultimos 7 dias</span>
        </div>
        <div className="stats-trend-chart">
          {trend.map((item) => (
            <div key={item.key} className="stats-trend-column">
              <div className="stats-trend-bar-wrap">
                <div
                  className="stats-trend-bar"
                  style={{ height: `${(item.pulgadas / trendMax) * 100}%` }}
                  title={`${item.pulgadas.toFixed(1)} pulg.`}
                />
              </div>
              <strong>{item.label}</strong>
              <span>{item.pulgadas.toFixed(1)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CorteScreen({ range, setRange, spools, showToast }) {
  const [rows, setRows] = useState([]);
  const [loadingRows, setLoadingRows] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoadingRows(true);
      try {
        const result = await getCosturasCorte(range.desde, range.hasta);
        if (!cancelled) setRows(result || []);
      } catch (error) {
        if (!cancelled) showToast(toErrorMessage(error), "error");
      } finally {
        if (!cancelled) setLoadingRows(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [range.desde, range.hasta]);

  const totalPulgadas = rows.reduce((sum, item) => sum + Number(item.pulgadas || 0), 0);
  const bySoldador = {};
  const byCanista = {};
  rows.forEach((item) => {
    if (item.soldador_1) bySoldador[item.soldador_1] = (bySoldador[item.soldador_1] || 0) + Number(item.pulgadas_soldador_1 || 0);
    if (item.soldador_2) bySoldador[item.soldador_2] = (bySoldador[item.soldador_2] || 0) + Number(item.pulgadas_soldador_2 || 0);
    if (item.canista) byCanista[item.canista] = (byCanista[item.canista] || 0) + Number(item.pulgadas || 0);
  });

  return (
    <div className="page">
      <Section title="Periodo">
        <div className="grid-2">
          <TextField label="Desde" type="date" value={range.desde} onChange={(value) => setRange((current) => ({ ...current, desde: value }))} />
          <TextField label="Hasta" type="date" value={range.hasta} onChange={(value) => setRange((current) => ({ ...current, hasta: value }))} />
        </div>
      </Section>
      {loadingRows ? <Spinner /> : (
        <>
          <div className="grid-2">
            <StatCard label="Costuras" value={rows.length} color="#60a5fa" />
            <StatCard label="Pulgadas" value={totalPulgadas.toFixed(1)} color="#f59e0b" />
          </div>
          <Section title="Por soldador">
            {Object.entries(bySoldador).map(([name, pulgadas]) => <Row key={name} label={name} value={`${pulgadas.toFixed(1)} pulg.`} />)}
            {!Object.keys(bySoldador).length && <div className="empty">Sin datos para el periodo.</div>}
          </Section>
          <Section title="Por canista">
            {Object.entries(byCanista).map(([name, pulgadas]) => <Row key={name} label={name} value={`${pulgadas.toFixed(1)} pulg.`} />)}
            {!Object.keys(byCanista).length && <div className="empty">Sin datos para el periodo.</div>}
          </Section>
          <Section title="Detalle">
            <div className="list">
              {rows.map((item) => {
                const spool = spools.find((entry) => entry.id === item.spool_id) || item.spools || {};
                return (
                  <div key={item.id} className="list-item">
                    <div className="item-head">
                      <span className="item-title">{item.numero_costura}</span>
                      <span>{item.pulgadas} pulg.</span>
                    </div>
                    <div className="item-subhead">
                      <span>{spool.linea} / {spool.spool}</span>
                      <span>{formatDateDisplay(item.fecha_soldadura)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>
          <div className="grid-2">
            <button className="secondary-button" onClick={() => { exportCorteExcel({ rows, desde: range.desde, hasta: range.hasta }); showToast("Excel exportado"); }}>
              <span className="toolbar-row"><Icon name="download" size={16} />Exportar Excel</span>
            </button>
            <button className="primary-button" onClick={() => { exportCortePdf({ rows, desde: range.desde, hasta: range.hasta }); showToast("PDF exportado"); }}>
              Exportar PDF
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function QrScreen({ costuras, spools, onMatched, onPrint }) {
  const [manualCode, setManualCode] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerReady, setScannerReady] = useState(false);
  const [printPath, setPrintPath] = useState({ area: null, linea: null, spoolId: null });

  useEffect(() => {
    if (!scannerOpen) return undefined;
    let scanner;
    try {
      scanner = new Html5QrcodeScanner("achero-qr-scanner", { fps: 10, qrbox: 220 }, false);
      scanner.render((decodedText) => {
        setScannerOpen(false);
        onMatched(decodedText);
        scanner?.clear().catch(() => undefined);
      }, () => undefined);
      setScannerReady(true);
    } catch (_error) {
      setScannerReady(false);
    }
    return () => {
      scanner?.clear().catch(() => undefined);
    };
  }, [scannerOpen, onMatched]);

  const areas = [...new Set(spools.map((spool) => spool.area || "Sin area"))].sort();
  const lineas = [...new Set(
    spools
      .filter((spool) => (spool.area || "Sin area") === printPath.area)
      .map((spool) => spool.linea || "Sin linea"),
  )].sort();
  const spoolsInPath = spools.filter((spool) => {
    const matchArea = (spool.area || "Sin area") === printPath.area;
    const matchLinea = (spool.linea || "Sin linea") === printPath.linea;
    return matchArea && matchLinea;
  });
  const currentSpool = spools.find((spool) => spool.id === printPath.spoolId) || null;
  const costurasInPath = costuras.filter((costura) => costura.spool_id === printPath.spoolId);
  const breadcrumbs = [
    { label: "Areas", active: !printPath.area, onClick: () => setPrintPath({ area: null, linea: null, spoolId: null }) },
    printPath.area ? { label: printPath.area, active: !printPath.linea, onClick: () => setPrintPath({ area: printPath.area, linea: null, spoolId: null }) } : null,
    printPath.linea ? { label: printPath.linea, active: !printPath.spoolId, onClick: () => setPrintPath({ area: printPath.area, linea: printPath.linea, spoolId: null }) } : null,
    currentSpool ? { label: currentSpool.spool, active: true, onClick: () => undefined } : null,
  ].filter(Boolean);

  const printableLabels = printPath.spoolId
    ? costurasInPath.map((costura) => ({
      code: costura.qr_code,
      title: `Costura ${costura.numero_costura}`,
      subtitle: `${currentSpool?.linea || "-"} / ${currentSpool?.spool || "-"}`,
    }))
    : spools.filter((spool) => {
      if (printPath.area && printPath.linea) {
        return (spool.area || "Sin area") === printPath.area && (spool.linea || "Sin linea") === printPath.linea;
      }
      if (printPath.area) return (spool.area || "Sin area") === printPath.area;
      return false;
    }).map((spool) => ({
      code: spool.qr_code,
      title: `Spool ${spool.spool}`,
      subtitle: `${spool.area || "-"} / ${spool.linea || "-"}`,
    }));

  async function handleManualSearch() {
    if (!manualCode.trim()) return;
    const matched = await onMatched(manualCode.trim());
    if (matched) setScannerOpen(false);
  }

  function handlePrint() {
    if (!printableLabels.length) return;
    const scopeTitle = printPath.spoolId
      ? `Etiquetas de costuras - ${currentSpool?.spool || ""}`
      : printPath.linea
        ? `Etiquetas de spools - ${printPath.linea}`
        : printPath.area
          ? `Etiquetas de spools - Area ${printPath.area}`
          : "Etiquetas QR";
    onPrint({ title: scopeTitle, labels: printableLabels });
  }

  return (
    <div className="page">
      <Section title="Escanear QR">
        <button className="primary-button" onClick={() => setScannerOpen(true)}>Escanear QR</button>
        <div className="warning" style={{ marginTop: 12 }}>
          Al encontrar un codigo valido, la app abre la pantalla de trabajo de la costura o la edicion del spool.
        </div>
      </Section>

      {scannerOpen && (
        <div className="qr-modal-backdrop">
          <div className="qr-modal">
            <div className="qr-modal-handle" />
            <div className="qr-modal-header">
              <h3>Escanear QR</h3>
              <button className="icon-button qr-close-button" onClick={() => setScannerOpen(false)}>
                <Icon name="close" size={16} />
              </button>
            </div>
            {!scannerReady && <div className="warning" style={{ marginBottom: 12 }}>El escaneo necesita permisos de camara y un navegador compatible.</div>}
            <div id="achero-qr-scanner" className="scanner-box qr-scanner-modal-box" />
            <div className="qr-manual-box">
              <span className="muted tiny">o ingresá el ID manualmente:</span>
              <div className="search-row" style={{ marginTop: 10 }}>
                <input className="input" placeholder="Ej: J-300-01" value={manualCode} onChange={(event) => setManualCode(event.target.value)} />
                <button className="primary-button qr-search-button" onClick={handleManualSearch}>Buscar</button>
              </div>
            </div>
          </div>
        </div>
      )}

      <Section
        title="Impresion de QR"
        actions={<button className="secondary-button" onClick={handlePrint} disabled={!printableLabels.length}>Imprimir</button>}
      >
        <div className="chip-row">
          {breadcrumbs.map((crumb) => (
            <button key={crumb.label} className={`chip ${crumb.active ? "active" : ""}`} onClick={crumb.onClick}>
              {crumb.label}
            </button>
          ))}
        </div>
        <div className="list">
          {!printPath.area && areas.map((area) => {
            const areaSpools = spools.filter((spool) => (spool.area || "Sin area") === area);
            return (
              <div key={area} className="list-item clickable" onClick={() => setPrintPath({ area, linea: null, spoolId: null })}>
                <div className="item-head">
                  <span className="item-title">{area}</span>
                  <span>{areaSpools.length} spools</span>
                </div>
                <div className="item-subhead">
                  <span>{new Set(areaSpools.map((spool) => spool.linea || "Sin linea")).size} lineas</span>
                  <span>Listo para imprimir</span>
                </div>
              </div>
            );
          })}
          {printPath.area && !printPath.linea && lineas.map((linea) => {
            const lineaSpools = spools.filter((spool) => (spool.area || "Sin area") === printPath.area && (spool.linea || "Sin linea") === linea);
            return (
              <div key={linea} className="list-item clickable" onClick={() => setPrintPath({ area: printPath.area, linea, spoolId: null })}>
                <div className="item-head">
                  <span className="item-title">{linea}</span>
                  <span>{lineaSpools.length} spools</span>
                </div>
                <div className="item-subhead">
                  <span>Area {printPath.area}</span>
                  <span>Listo para imprimir</span>
                </div>
              </div>
            );
          })}
          {printPath.area && printPath.linea && !printPath.spoolId && spoolsInPath.map((spool) => (
            <div key={spool.id} className="list-item clickable" onClick={() => setPrintPath({ area: printPath.area, linea: printPath.linea, spoolId: spool.id })}>
              <div className="item-head">
                <span className="item-title">{spool.spool}</span>
                <span>QR spool</span>
              </div>
              <div className="item-subhead">
                <span>{spool.cuadernillo || "Sin cuadernillo"}</span>
                <span>{spool.revision || "Sin rev."}</span>
              </div>
            </div>
          ))}
          {printPath.spoolId && currentSpool && costurasInPath.map((costura) => (
            <div key={costura.id} className="list-item">
              <div className="item-head">
                <span className="item-title">{costura.numero_costura}</span>
                <EstadoBadge estado={costura.estado} />
              </div>
              <div className="item-subhead">
                <span>{costura.tipo} - {costura.diametro}" {costura.sch}</span>
                <span>{costura.pulgadas} pulg.</span>
              </div>
            </div>
          ))}
          {!areas.length && <div className="empty">No hay elementos con QR para imprimir.</div>}
        </div>
      </Section>
    </div>
  );
}

function StatCard({ label, value, color, compact = false }) {
  return (
    <div className={`stat-card ${compact ? "compact" : ""}`}>
      <div className="stat-value" style={{ color }}>{value}</div>
      <div className="muted tiny">{label}</div>
    </div>
  );
}

function TextField({ label, value, onChange, type = "text" }) {
  return <div><label className="label">{label}</label><input className="input" type={type} value={value} onChange={(event) => onChange(event.target.value)} /></div>;
}

function TextAreaField({ label, value, onChange }) {
  return <div><label className="label">{label}</label><textarea className="textarea" value={value} onChange={(event) => onChange(event.target.value)} /></div>;
}
