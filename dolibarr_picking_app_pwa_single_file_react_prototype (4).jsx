import React, { useEffect, useMemo, useRef, useState } from "react";

/**
 * Dolibarr Picking App (PWA) – single-file, zero-deps (runs here)
 * ----------------------------------------------------------------
 * ✅ Mobile-first UI (Tailwind classes)
 * ✅ Works with Dolibarr DOLAPIKEY header OR username/password -> token
 * ✅ Demo mode (no server needed) so you can test tout de suite
 * ✅ Camera barcode scan (if @zxing/browser is available); otherwise manual
 * ✅ Offline queue (localStorage) + manual Sync
 * ⚠️ Replace endpoints to fit your Dolibarr version/modules
 */

// --- Tiny UI kit (no external imports) ---
const cls = (...a) => a.filter(Boolean).join(" ");
const Button = ({ className="", variant="primary", size="md", ...p }) => (
  <button
    className={cls(
      "rounded-2xl px-4 py-2 font-medium shadow-sm active:scale-[.99]",
      variant === "outline" && "border bg-white",
      variant === "ghost" && "bg-transparent",
      variant === "danger" && "bg-red-600 text-white",
      variant === "success" && "bg-green-600 text-white",
      variant === "secondary" && "bg-slate-200",
      variant === "primary" && "bg-slate-900 text-white",
      size === "sm" && "text-sm px-3 py-1.5",
      className
    )}
    {...p}
  />
);
const Card = ({ className="", ...p }) => <div className={cls("rounded-2xl border bg-white", className)} {...p} />;
const CardHeader = ({ className="", ...p }) => <div className={cls("px-4 pt-4", className)} {...p} />;
const CardTitle = ({ className="", ...p }) => <div className={cls("text-lg font-semibold", className)} {...p} />;
const CardContent = ({ className="", ...p }) => <div className={cls("px-4 pb-4", className)} {...p} />;
const Input = ({ className="", ...p }) => <input className={cls("w-full rounded-xl border px-3 py-2", className)} {...p} />;
const Label = ({ className="", ...p }) => <label className={cls("block text-sm text-slate-600 mb-1", className)} {...p} />;
const Badge = ({ children }) => <span className="text-xs rounded-full bg-slate-100 border px-2 py-0.5">{children}</span>;

// ---- Local storage helpers ----
const storage = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  del: (k) => localStorage.removeItem(k),
};

// ---- Dolibarr client (API key OR token) ----
const createDolibarrClient = ({ baseUrl, apiKey, token }) => {
  const base = baseUrl?.replace(/\/$/, "");
  const commonHeaders = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  const authHeaders = apiKey ? { DOLAPIKEY: apiKey } : token ? { Authorization: `Bearer ${token}` } : {};

  const get = async (path, params = {}) => {
    const qs = new URLSearchParams(params).toString();
    const url = `${base}${path}${qs ? `?${qs}` : ""}`;
    const res = await fetch(url, { headers: { ...commonHeaders, ...authHeaders } });
    if (!res.ok) throw new Error(`GET ${path} → ${res.status}`);
    return res.json();
  };

  const post = async (path, body = {}) => {
    const res = await fetch(`${base}${path}`, { method: "POST", headers: { ...commonHeaders, ...authHeaders }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`POST ${path} → ${res.status}`);
    return res.json();
  };

  return { get, post };
};

// ---- Barcode scanner (optional @zxing/browser) ----
const BarcodeScanner = ({ onDetected, onClose }) => {
  const videoRef = useRef(null);
  const [err, setErr] = useState(null);
  const [manual, setManual] = useState("");
  const [active, setActive] = useState(false);

  useEffect(() => {
    let codeReader; let stream;
    (async () => {
      try {
        setActive(true);
        const mod = await import(/* @vite-ignore */ "@zxing/browser").catch(() => null);
        if (!mod) throw new Error("Module scanner indisponible — saisie manuelle");
        const { BrowserMultiFormatReader } = mod;
        codeReader = new BrowserMultiFormatReader();
        const devices = await BrowserMultiFormatReader.listVideoInputDevices();
        const deviceId = devices?.[0]?.deviceId;
        stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: deviceId || undefined, facingMode: { ideal: "environment" } } });
        if (videoRef.current) videoRef.current.srcObject = stream;
        await codeReader.decodeFromVideoDevice(deviceId || undefined, videoRef.current, (result) => {
          if (result) onDetected(result.getText());
        });
      } catch (e) { setErr(e.message || String(e)); }
    })();
    return () => { try { setActive(false); if (stream) stream.getTracks().forEach(t => t.stop()); } catch {} };
  }, [onDetected]);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex flex-col">
      <div className="p-3 flex items-center justify-between text-white">
        <div className="flex items-center gap-2">📷 <span>Scanner</span></div>
        <Button variant="secondary" onClick={onClose}>Fermer</Button>
      </div>
      <div className="flex-1 flex flex-col items-center justify-center gap-3 p-3">
        <video ref={videoRef} autoPlay playsInline className="w-full max-w-md rounded-2xl shadow-lg"/>
        {err && <div className="text-red-300 text-sm">{err}</div>}
        <div className="w-full max-w-md flex items-center gap-2">
          <Input placeholder="Entrer le code manuellement" value={manual} onChange={e=>setManual(e.target.value)} onKeyDown={e=>{ if(e.key==='Enter' && manual) onDetected(manual) }} />
          <Button onClick={()=> manual && onDetected(manual)}>OK</Button>
        </div>
        {!active && <div className="text-white/80 text-sm flex items-center gap-2">⏳ Initialisation caméra…</div>}
      </div>
    </div>
  );
};

// ---- Utils ----
const fmtQty = (q)=> Number(q || 0).toLocaleString();
const isPicked = (line)=> (line.qty_picked || 0) >= (line.qty || 0);

// ---- Demo seed ----
const demoOrders = [
  { id: 101, ref: "CO2301", thirdparty_name: "Alpha SARL", date: Date.now() - 86400000 },
  { id: 102, ref: "CO2302", thirdparty_name: "Beta EURL", date: Date.now() - 7200000 },
];
const demoLines = {
  101: [
    { id: 1, product_ref: "TSHIRT-BLANC-S", product_label: "T-shirt blanc S", qty: 3, qty_picked: 0, barcode: "1234567890123", product_id: 11 },
    { id: 2, product_ref: "PANT-NAVY-42", product_label: "Pantalon navy 42", qty: 1, qty_picked: 0, barcode: "2345678901234", product_id: 22 },
  ],
  102: [
    { id: 3, product_ref: "HOODIE-GRIS-M", product_label: "Hoodie gris M", qty: 2, qty_picked: 0, barcode: "3456789012345", product_id: 33 },
  ],
};

export default function App() {
  // Auth state
  const [baseUrl, setBaseUrl] = useState(() => storage.get("doli_base", ""));
  const [apiKey, setApiKey] = useState(() => storage.get("doli_key", ""));
  const [login, setLogin] = useState(() => storage.get("doli_login", ""));
  const [password, setPassword] = useState(() => storage.get("doli_password", ""));
  const [token, setToken] = useState(() => storage.get("doli_token", ""));
  const [warehouse, setWarehouse] = useState(() => storage.get("doli_warehouse", ""));
  const [demo, setDemo] = useState(() => storage.get("doli_demo", true));

  const [client, setClient] = useState(null);
  const [loading, setLoading] = useState(false);
  const [orders, setOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showScanner, setShowScanner] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [queue, setQueue] = useState(() => storage.get("doli_queue", []));

  // Persist
  useEffect(()=> storage.set("doli_base", baseUrl), [baseUrl]);
  useEffect(()=> storage.set("doli_key", apiKey), [apiKey]);
  useEffect(()=> storage.set("doli_login", login), [login]);
  useEffect(()=> storage.set("doli_password", password), [password]);
  useEffect(()=> storage.set("doli_token", token), [token]);
  useEffect(()=> storage.set("doli_warehouse", warehouse), [warehouse]);
  useEffect(()=> storage.set("doli_demo", demo), [demo]);
  useEffect(()=> storage.set("doli_queue", queue), [queue]);

  // Build client whenever creds change
  useEffect(() => {
    if (!demo && baseUrl && (apiKey || token)) {
      setClient(createDolibarrClient({ baseUrl, apiKey, token }));
    } else {
      setClient(null);
    }
  }, [demo, baseUrl, apiKey, token]);

  const notify = (title, desc) => setToasts(t => [...t, { id: crypto.randomUUID(), title, desc }]);
  const dismissToast = (id) => setToasts(t => t.filter(x => x.id !== id));

  // --- Auth helpers ---
  const doLoginWithPassword = async () => {
    if (!baseUrl || !login || !password) { notify("Champs manquants", "Base URL, login et mot de passe requis"); return; }
    setLoading(true);
    try {
      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/index.php/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ login, password }),
      });
      if (!res.ok) throw new Error(`Login → ${res.status}`);
      const data = await res.json();
      const tk = data?.success?.token || data?.token || data?.access_token || "";
      if (!tk) throw new Error("Token introuvable dans la réponse");
      setToken(tk);
      notify("Connecté", "Jeton récupéré");
    } catch (e) {
      notify("Échec connexion", e.message || String(e));
    } finally { setLoading(false); }
  };

  const clearAuth = () => { setApiKey(""); setLogin(""); setPassword(""); setToken(""); };

  // --- API data loaders ---
  const fetchOrders = async () => {
    setLoading(true);
    try {
      if (demo) {
        setOrders(demoOrders);
        storage.set("orders_cache", demoOrders);
        notify("Mode démo", `${demoOrders.length} commande(s)`);
      } else {
        const cli = createDolibarrClient({ baseUrl, apiKey, token });
        const raw = await cli.get("/api/index.php/orders", { sortfield: "date", sortorder: "ASC", limit: 50 });
        const mapped = (raw || []).filter(o => ["validated", 1, 2].includes(o.status) || o.fk_statut === 1).map(o => ({
          id: o.id, ref: o.ref, thirdparty_name: o.thirdparty?.name || o.socname || "", date: o.date || o.date_commande,
        }));
        setOrders(mapped);
        storage.set("orders_cache", mapped);
        notify("Commandes", `${mapped.length} trouvée(s)`);
      }
    } catch (e) { notify("Erreur", e.message || String(e)); }
    finally { setLoading(false); }
  };

  const fetchOrderLines = async (orderId) => {
    if (demo) return demoLines[orderId] || [];
    const cli = createDolibarrClient({ baseUrl, apiKey, token });
    const order = await cli.get(`/api/index.php/orders/${orderId}`);
    const lns = (order?.lines || []).map(l => ({
      id: l.id,
      product_ref: l.ref || l.product_ref || l.product_ref_supplier || l.product?.ref,
      product_label: l.product_label || l.label || l.desc || l.product?.label,
      qty: Number(l.qty || l.qty_asked || l.qty_shipment || l.qty_fulfilled || l.qty_shipped || l.qtyordered || 0),
      qty_picked: 0,
      barcode: l.product?.barcode || l.product_barcode || "",
      product_id: l.fk_product || l.product?.id,
    }));
    return lns;
  };

  const openOrder = async (order) => {
    setLoading(true);
    try { const lines = await fetchOrderLines(order.id); setSelectedOrder({ ...order, lines }); }
    catch (e) { notify("Erreur", e.message); }
    finally { setLoading(false); }
  };

  const handleScan = (code) => {
    setShowScanner(false);
    if (!selectedOrder) return;
    const idx = selectedOrder.lines.findIndex(l => (l.barcode && l.barcode === code) || (l.product_ref && l.product_ref === code));
    if (idx === -1) { notify("Code inconnu", `Aucune ligne ne correspond: ${code}`); return; }
    const line = selectedOrder.lines[idx];
    const remain = Math.max(0, (line.qty || 0) - (line.qty_picked || 0));
    if (remain <= 0) { notify("Déjà complet", `${line.product_ref} déjà ramassé`); return; }
    const updated = { ...line, qty_picked: (line.qty_picked || 0) + 1 };
    const newLines = [...selectedOrder.lines]; newLines[idx] = updated;
    setSelectedOrder({ ...selectedOrder, lines: newLines });
    setQueue(q => [...q, { id: crypto.randomUUID(), ts: Date.now(), kind: "PICK", order_id: selectedOrder.id, line_id: line.id, product_id: line.product_id, qty: 1, warehouse }]);
    notify("Scan OK", `${line.product_ref} → +1 (${updated.qty_picked}/${line.qty})`);
  };

  const allPicked = useMemo(() => selectedOrder ? selectedOrder.lines.every(isPicked) : false, [selectedOrder]);

  const syncQueue = async () => {
    if (queue.length === 0) { notify("Rien à synchroniser", "La file est vide"); return; }
    setLoading(true);
    try {
      if (demo) {
        // In demo, just flush the queue
        setQueue([]);
        notify("Synchronisé (démo)", "Mouvements vidés");
      } else {
        const cli = createDolibarrClient({ baseUrl, apiKey, token });
        for (const action of queue) {
          if (action.kind === "PICK") {
            // ⚠️ Adaptez ceci selon votre workflow Dolibarr
            await cli.post("/api/index.php/stockmovements", {
              product_id: action.product_id,
              warehouse_id: warehouse || undefined,
              qty: -Math.abs(action.qty),
              price: 0,
              movementlabel: `Picking C${action.order_id} L${action.line_id}`,
            });
          }
        }
        setQueue([]);
        notify("Synchronisé", "Tous les mouvements ont été envoyés");
      }
    } catch (e) { notify("Échec sync", e.message || String(e)); }
    finally { setLoading(false); }
  };

  const completeOrder = async () => {
    if (!selectedOrder) return;
    setLoading(true);
    try {
      await syncQueue();
      if (!demo) {
        const cli = createDolibarrClient({ baseUrl, apiKey, token });
        await cli.post(`/api/index.php/orders/${selectedOrder.id}/validate`, {});
      }
      notify("Commande marquée comme préparée", selectedOrder.ref);
      setSelectedOrder(null);
      fetchOrders();
    } catch (e) { notify("Erreur finalisation", e.message); }
    finally { setLoading(false); }
  };

  const resetAll = () => { setApiKey(""); setLogin(""); setPassword(""); setToken(""); setBaseUrl(""); setClient(null); };

  // ---- UI ----
  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-slate-50 to-slate-100 p-3 pb-24">
      <header className="sticky top-0 z-40 bg-white/80 backdrop-blur border-b rounded-b-2xl shadow-sm p-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xl">📦</span>
          <span className="font-semibold">Dolibarr Picking</span>
          {warehouse && <span className="ml-2"><Badge>Dépôt: {warehouse}</Badge></span>}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchOrders}>↻ Actualiser</Button>
          <Button variant="ghost" size="sm" onClick={resetAll}>🚪</Button>
        </div>
      </header>

      {/* Auth & Settings */}
      <div className="max-w-2xl mx-auto mt-4 grid gap-3">
        <Card>
          <CardHeader>
            <CardTitle>Connexion & Réglages</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="grid gap-2">
              <Label>Mode</Label>
              <div className="flex items-center gap-2">
                <Button variant={demo?"success":"outline"} size="sm" onClick={()=>setDemo(true)}>Démo</Button>
                <Button variant={!demo?"success":"outline"} size="sm" onClick={()=>setDemo(false)}>Dolibarr</Button>
              </div>
              {demo && <div className="text-xs text-slate-500">Le mode démo vous permet d'essayer sans serveur.</div>}
            </div>

            {!demo && (
              <>
                <div>
                  <Label>Base URL</Label>
                  <Input placeholder="https://votre-dolibarr.tld" value={baseUrl} onChange={e=>setBaseUrl(e.target.value)} />
                </div>
                <div className="grid md:grid-cols-2 gap-3">
                  <div>
                    <Label>API Key (DOLAPIKEY)</Label>
                    <Input type="password" value={apiKey} onChange={e=>setApiKey(e.target.value)} placeholder="Option 1: clé API" />
                  </div>
                  <div className="grid gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <Label>Login</Label>
                        <Input value={login} onChange={e=>setLogin(e.target.value)} placeholder="Option 2: login" />
                      </div>
                      <div>
                        <Label>Mot de passe</Label>
                        <Input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Mot de passe" />
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button size="sm" onClick={doLoginWithPassword}>Obtenir un token</Button>
                      {token && <Badge>Token ✓</Badge>}
                    </div>
                  </div>
                </div>
              </>
            )}

            <div className="grid md:grid-cols-2 gap-3">
              <div>
                <Label>ID Dépôt (optionnel)</Label>
                <Input placeholder="ex: 1" value={warehouse} onChange={e=>setWarehouse(e.target.value)} />
              </div>
              <div className="flex items-end gap-2">
                <Button className="w-full" onClick={fetchOrders}>Charger les commandes</Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Orders list or details */}
        {!selectedOrder ? (
          <Card>
            <CardHeader>
              <CardTitle>Commandes</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <Input placeholder="Rechercher (ref / client)…" onChange={(e)=>{
                const v = e.target.value.toLowerCase();
                const list = storage.get("orders_cache", []);
                const filtered = list.filter(o => (o.ref||"").toLowerCase().includes(v) || (o.thirdparty_name||"").toLowerCase().includes(v));
                setOrders(filtered);
              }} />

              {loading && <div className="text-slate-600">⏳ Chargement…</div>}

              <div className="grid gap-2">
                {orders.map(o => (
                  <div key={o.id} className="rounded-2xl border p-3 flex items-center justify-between hover:shadow-sm">
                    <div>
                      <div className="font-medium">{o.ref}</div>
                      <div className="text-sm text-slate-500">{o.thirdparty_name}</div>
                    </div>
                    <Button onClick={()=> openOrder(o)}>Ouvrir</Button>
                  </div>
                ))}
                {orders.length===0 && !loading && (
                  <div className="rounded-2xl border p-6 text-center text-slate-500">Aucune commande chargée. Cliquez sur « Charger les commandes ».</div>
                )}
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>Commande {selectedOrder.ref}</span>
                <div className="flex items-center gap-2">
                  <Button variant="outline" onClick={()=> setShowScanner(true)}>Scanner</Button>
                  <Button variant="ghost" onClick={()=> setSelectedOrder(null)}>Retour</Button>
                </div>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3">
                {selectedOrder.lines.map((l, idx) => (
                  <div key={l.id || idx} className={cls("p-3 rounded-2xl border flex items-center gap-3", isPicked(l) ? "bg-green-50 border-green-200" : "bg-white")}>
                    <div className="flex-1">
                      <div className="font-medium">{l.product_ref} <span className="text-slate-500">— {l.product_label}</span></div>
                      <div className="text-sm text-slate-600">À ramasser: {fmtQty(l.qty)} · Ramassé: {fmtQty(l.qty_picked)} {l.barcode && <span className="ml-2"><Badge>{l.barcode}</Badge></span>}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" onClick={()=> handleScan(l.barcode || l.product_ref)}>+1</Button>
                      <Button variant="outline" onClick={()=>{
                        const copy = [...selectedOrder.lines];
                        copy[idx] = { ...l, qty_picked: Math.max(0, (l.qty_picked||0)-1) };
                        setSelectedOrder({ ...selectedOrder, lines: copy });
                      }}>-1</Button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between">
                <div className="text-sm text-slate-600">{selectedOrder.lines.filter(isPicked).length}/{selectedOrder.lines.length} lignes complètes</div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" onClick={syncQueue}>Sync mouvements ({queue.length})</Button>
                  <Button disabled={!allPicked} onClick={completeOrder}>Finaliser</Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Scanner overlay */}
      {showScanner && <BarcodeScanner onDetected={handleScan} onClose={()=> setShowScanner(false)} />}

      {/* Toasts */}
      <div className="fixed bottom-4 left-0 right-0 mx-auto max-w-sm space-y-2">
        {toasts.map(t => (
          <div key={t.id} className="rounded-xl border shadow bg-white p-3 flex items-start justify-between">
            <div>
              <div className="font-medium text-sm">{t.title}</div>
              {t.desc && <div className="text-xs text-slate-600">{t.desc}</div>}
            </div>
            <Button variant="ghost" size="sm" onClick={()=>dismissToast(t.id)}>OK</Button>
          </div>
        ))}
      </div>

      <footer className="mt-6 text-center text-xs text-slate-400">v0.2 • PWA mobile • Démo intégrée • Connexion API key ou token</footer>
    </div>
  );
}
