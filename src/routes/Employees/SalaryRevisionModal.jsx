import React, { useEffect, useMemo, useState } from "react";

const getApiBase = () => {
  if (import.meta.env?.VITE_API_BASE_URL) return import.meta.env.VITE_API_BASE_URL;
  if (localStorage.getItem("baseUrl")) return localStorage.getItem("baseUrl");
  const hostname = window.location.hostname;
  if (hostname === "localhost" || hostname === "127.0.0.1") return "http://localhost:8080/api";
  return "/api";
};
const API_BASE = getApiBase();

const getToken = () =>
  sessionStorage.getItem("hrms_access_token") ||
  localStorage.getItem("token") ||
  "";

const getTenantId = () =>
  localStorage.getItem("hrms_tenant_id") ||
  localStorage.getItem("orgId") ||
  "";

const authHeaders = () => ({
  "X-Tenant-Id": getTenantId(),
  ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
});

const formatINR = (n) =>
  `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const growthClass = (pct) => {
  const v = Number(pct) || 0;
  if (v > 0) return "text-emerald-600";
  if (v < 0) return "text-red-600";
  return "text-slate-500";
};

/**
 * Salary revision hub: one-by-one, bulk %, Excel import, and revision history / growth.
 */
export default function SalaryRevisionModal({ open, onClose, employees = [], onDone }) {
  const [tab, setTab] = useState("single"); // single | bulk | excel | history
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  // Single
  const [empCode, setEmpCode] = useState("");
  const [newBase, setNewBase] = useState("");
  const [newIncr, setNewIncr] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [remarks, setRemarks] = useState("");

  // Bulk
  const [selected, setSelected] = useState(() => new Set());
  const [applyToAll, setApplyToAll] = useState(false);
  const [bulkMode, setBulkMode] = useState("PERCENT"); // PERCENT | ABSOLUTE
  const [percent, setPercent] = useState("10");
  const [addAmount, setAddAmount] = useState("");
  const [bulkSearch, setBulkSearch] = useState("");

  // Excel
  const [excelFile, setExcelFile] = useState(null);
  const [excelRemarks, setExcelRemarks] = useState("Annual / bulk salary revision");

  // History
  const [histEmp, setHistEmp] = useState("");
  const [growth, setGrowth] = useState(null);
  const [recent, setRecent] = useState([]);

  const activeEmployees = useMemo(
    () => (employees || []).filter((e) => (e.status || "ACTIVE") === "ACTIVE"),
    [employees]
  );

  const selectedEmployee = useMemo(
    () => activeEmployees.find((e) => e.emp_code === empCode),
    [activeEmployees, empCode]
  );

  const currentTotal = selectedEmployee
    ? Number(selectedEmployee.base_salary || 0) + Number(selectedEmployee.increment || 0)
    : 0;

  const previewNewTotal = useMemo(() => {
    const base = Number(newBase);
    const incr = newIncr === "" ? Number(selectedEmployee?.increment || 0) : Number(newIncr);
    if (Number.isNaN(base)) return null;
    return base + (Number.isNaN(incr) ? 0 : incr);
  }, [newBase, newIncr, selectedEmployee]);

  const previewGrowth = useMemo(() => {
    if (previewNewTotal == null || currentTotal <= 0) return null;
    return (((previewNewTotal - currentTotal) / currentTotal) * 100).toFixed(2);
  }, [previewNewTotal, currentTotal]);

  const filteredBulk = useMemo(() => {
    const q = bulkSearch.trim().toLowerCase();
    if (!q) return activeEmployees;
    return activeEmployees.filter(
      (e) =>
        (e.emp_code || "").toLowerCase().includes(q) ||
        `${e.first_name || ""} ${e.last_name || ""}`.toLowerCase().includes(q) ||
        (e.department || "").toLowerCase().includes(q)
    );
  }, [activeEmployees, bulkSearch]);

  useEffect(() => {
    if (!open) return;
    setMessage(null);
    setExcelFile(null);
    if (tab === "history") {
      loadRecent();
    }
  }, [open, tab]);

  useEffect(() => {
    if (!selectedEmployee) return;
    setNewBase(String(selectedEmployee.base_salary ?? ""));
    setNewIncr(String(selectedEmployee.increment ?? 0));
  }, [selectedEmployee?.emp_code]);

  if (!open) return null;

  const showMsg = (type, text) => setMessage({ type, text });

  async function submitSingle() {
    if (!empCode) return showMsg("error", "Select an employee");
    if (newBase === "" || Number.isNaN(Number(newBase))) {
      return showMsg("error", "Enter a valid new base salary");
    }
    setBusy(true);
    try {
      const body = {
        empCode,
        mode: "ABSOLUTE",
        newBaseSalary: Number(newBase),
        newIncrement: newIncr === "" ? undefined : Number(newIncr),
        reviseTotal: false,
        effectiveFrom,
        remarks: remarks || "Manual salary revision",
      };
      const res = await fetch(`${API_BASE}/salary-revisions/single`, {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.message || data.errors?.[0] || "Revision failed");
      }
      showMsg(
        "success",
        `Revised ${empCode}: ${formatINR(data.revision?.previousTotal)} → ${formatINR(
          data.revision?.newTotal
        )} (${data.revision?.growthPercent ?? 0}%)`
      );
      onDone?.();
    } catch (e) {
      showMsg("error", e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitBulk() {
    const codes = applyToAll ? [] : Array.from(selected);
    if (!applyToAll && codes.length === 0) {
      return showMsg("error", "Select at least one employee or choose Apply to all");
    }
    if (bulkMode === "PERCENT" && (percent === "" || Number.isNaN(Number(percent)))) {
      return showMsg("error", "Enter a valid percentage");
    }
    if (bulkMode === "ABSOLUTE" && (addAmount === "" || Number.isNaN(Number(addAmount)))) {
      return showMsg("error", "Enter a valid amount to add");
    }

    setBusy(true);
    try {
      const body = {
        mode: bulkMode,
        applyToAll,
        empCodes: applyToAll ? undefined : codes,
        percentIncrease: bulkMode === "PERCENT" ? Number(percent) : undefined,
        addAmount: bulkMode === "ABSOLUTE" ? Number(addAmount) : undefined,
        reviseTotal: true,
        effectiveFrom,
        remarks: remarks || `Bulk ${bulkMode === "PERCENT" ? percent + "%" : "amount"} revision`,
      };
      const res = await fetch(`${API_BASE}/salary-revisions/bulk`, {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Bulk revision failed");
      showMsg(
        data.updatedCount > 0 ? "success" : "error",
        data.message || `Updated ${data.updatedCount}`
      );
      if (data.updatedCount > 0) onDone?.();
    } catch (e) {
      showMsg("error", e.message);
    } finally {
      setBusy(false);
    }
  }

  async function downloadTemplate() {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/salary-revisions/template`, {
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error("Failed to download template");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "salary_revision_template.xlsx";
      a.click();
      URL.revokeObjectURL(url);
      showMsg("success", "Template downloaded");
    } catch (e) {
      showMsg("error", e.message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadExcel() {
    if (!excelFile) return showMsg("error", "Choose an Excel file first");
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", excelFile);
      if (excelRemarks) fd.append("remarks", excelRemarks);
      const res = await fetch(`${API_BASE}/salary-revisions/import`, {
        method: "POST",
        headers: authHeaders(),
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || "Import failed");
      showMsg(
        data.updatedCount > 0 ? "success" : "error",
        data.message || `Updated ${data.updatedCount}`
      );
      if (data.updatedCount > 0) {
        setExcelFile(null);
        onDone?.();
      }
    } catch (e) {
      showMsg("error", e.message);
    } finally {
      setBusy(false);
    }
  }

  async function loadGrowth(code) {
    if (!code) return;
    setBusy(true);
    try {
      const res = await fetch(
        `${API_BASE}/salary-revisions/employee/${encodeURIComponent(code)}/growth`,
        { headers: authHeaders() }
      );
      if (!res.ok) throw new Error("Failed to load growth");
      setGrowth(await res.json());
    } catch (e) {
      showMsg("error", e.message);
      setGrowth(null);
    } finally {
      setBusy(false);
    }
  }

  async function loadRecent() {
    try {
      const q = histEmp ? `?empCode=${encodeURIComponent(histEmp)}&limit=50` : "?limit=50";
      const res = await fetch(`${API_BASE}/salary-revisions${q}`, {
        headers: authHeaders(),
      });
      if (!res.ok) return;
      setRecent(await res.json());
    } catch {
      /* ignore */
    }
  }

  async function removeRevision(rev) {
    if (!rev?.id) return;
    const label = rev.empCode || "this employee";
    if (
      !window.confirm(
        `Remove this salary revision for ${label}?\n\nIf it is the latest change, salary will be reset to the previous amount.`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(
        `${API_BASE}/salary-revisions/${encodeURIComponent(rev.id)}?restoreSalary=true`,
        { method: "DELETE", headers: authHeaders() }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.message || "Failed to remove revision");
      }
      showMsg("success", data.message || "Revision removed");
      if (histEmp) await loadGrowth(histEmp);
      else {
        setGrowth(null);
        await loadRecent();
      }
      onDone?.();
    } catch (e) {
      showMsg("error", e.message);
    } finally {
      setBusy(false);
    }
  }

  const toggleSelect = (code) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const tabs = [
    { id: "single", label: "One by one" },
    { id: "bulk", label: "Bulk revise" },
    { id: "excel", label: "Excel" },
    { id: "history", label: "History & growth" },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-hidden flex flex-col">
        <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-4 flex items-start justify-between">
          <div>
            <h2 className="text-xl font-bold text-white">Update Salary</h2>
            <p className="text-blue-100 text-sm">
              Revise salaries one-by-one or in bulk. Every change is kept in revision history with growth %.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-white/80 hover:text-white text-2xl leading-none"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div className="flex border-b bg-slate-50 px-2 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                tab === t.id
                  ? "border-blue-600 text-blue-700"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {message && (
            <div
              className={`p-3 rounded-lg text-sm border ${
                message.type === "success"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-red-50 text-red-700 border-red-200"
              }`}
            >
              {message.text}
            </div>
          )}

          {tab === "single" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="block text-sm">
                  <span className="text-slate-600 font-medium">Employee</span>
                  <select
                    className="mt-1 w-full border rounded-lg px-3 py-2"
                    value={empCode}
                    onChange={(e) => setEmpCode(e.target.value)}
                  >
                    <option value="">Select employee…</option>
                    {activeEmployees.map((e) => (
                      <option key={e.emp_code} value={e.emp_code}>
                        {e.emp_code} — {e.first_name} {e.last_name} ({formatINR(
                          Number(e.base_salary || 0) + Number(e.increment || 0)
                        )})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="text-slate-600 font-medium">Effective from</span>
                  <input
                    type="date"
                    className="mt-1 w-full border rounded-lg px-3 py-2"
                    value={effectiveFrom}
                    onChange={(e) => setEffectiveFrom(e.target.value)}
                  />
                </label>
              </div>

              {selectedEmployee && (
                <div className="rounded-xl bg-slate-50 border p-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                  <div>
                    <div className="text-xs text-slate-500">Current base</div>
                    <div className="font-semibold">{formatINR(selectedEmployee.base_salary)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Current increment</div>
                    <div className="font-semibold">{formatINR(selectedEmployee.increment)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Current total</div>
                    <div className="font-semibold text-blue-700">{formatINR(currentTotal)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Preview growth</div>
                    <div className={`font-semibold ${growthClass(previewGrowth)}`}>
                      {previewGrowth == null ? "—" : `${previewGrowth}%`}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="block text-sm">
                  <span className="text-slate-600 font-medium">New base salary</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="mt-1 w-full border rounded-lg px-3 py-2"
                    value={newBase}
                    onChange={(e) => setNewBase(e.target.value)}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-slate-600 font-medium">New increment</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="mt-1 w-full border rounded-lg px-3 py-2"
                    value={newIncr}
                    onChange={(e) => setNewIncr(e.target.value)}
                  />
                </label>
              </div>

              <label className="block text-sm">
                <span className="text-slate-600 font-medium">Remarks</span>
                <input
                  className="mt-1 w-full border rounded-lg px-3 py-2"
                  placeholder="e.g. Annual appraisal FY26"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                />
              </label>

              <button
                disabled={busy}
                onClick={submitSingle}
                className="px-5 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50"
              >
                {busy ? "Saving…" : "Apply revision"}
              </button>
            </div>
          )}

          {tab === "bulk" && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-3 items-end">
                <div className="flex rounded-lg border overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setBulkMode("PERCENT")}
                    className={`px-3 py-2 text-sm ${
                      bulkMode === "PERCENT" ? "bg-blue-600 text-white" : "bg-white text-slate-600"
                    }`}
                  >
                    % increase
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkMode("ABSOLUTE")}
                    className={`px-3 py-2 text-sm ${
                      bulkMode === "ABSOLUTE" ? "bg-blue-600 text-white" : "bg-white text-slate-600"
                    }`}
                  >
                    Add amount
                  </button>
                </div>
                {bulkMode === "PERCENT" ? (
                  <label className="text-sm">
                    <span className="text-slate-600 font-medium">Increase %</span>
                    <input
                      type="number"
                      className="mt-1 block w-28 border rounded-lg px-3 py-2"
                      value={percent}
                      onChange={(e) => setPercent(e.target.value)}
                    />
                  </label>
                ) : (
                  <label className="text-sm">
                    <span className="text-slate-600 font-medium">Add ₹</span>
                    <input
                      type="number"
                      className="mt-1 block w-36 border rounded-lg px-3 py-2"
                      value={addAmount}
                      onChange={(e) => setAddAmount(e.target.value)}
                    />
                  </label>
                )}
                <label className="text-sm">
                  <span className="text-slate-600 font-medium">Effective from</span>
                  <input
                    type="date"
                    className="mt-1 block border rounded-lg px-3 py-2"
                    value={effectiveFrom}
                    onChange={(e) => setEffectiveFrom(e.target.value)}
                  />
                </label>
                <label className="flex items-center gap-2 text-sm pb-2">
                  <input
                    type="checkbox"
                    checked={applyToAll}
                    onChange={(e) => setApplyToAll(e.target.checked)}
                  />
                  Apply to all active
                </label>
              </div>

              <label className="block text-sm">
                <span className="text-slate-600 font-medium">Remarks</span>
                <input
                  className="mt-1 w-full border rounded-lg px-3 py-2"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Bulk appraisal notes"
                />
              </label>

              {!applyToAll && (
                <>
                  <input
                    className="w-full border rounded-lg px-3 py-2 text-sm"
                    placeholder="Filter employees…"
                    value={bulkSearch}
                    onChange={(e) => setBulkSearch(e.target.value)}
                  />
                  <div className="border rounded-xl max-h-56 overflow-y-auto divide-y">
                    {filteredBulk.map((e) => {
                      const total =
                        Number(e.base_salary || 0) + Number(e.increment || 0);
                      const checked = selected.has(e.emp_code);
                      return (
                        <label
                          key={e.emp_code}
                          className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelect(e.emp_code)}
                          />
                          <span className="font-medium w-16">{e.emp_code}</span>
                          <span className="flex-1 truncate">
                            {e.first_name} {e.last_name}
                          </span>
                          <span className="text-slate-500">{formatINR(total)}</span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="text-xs text-slate-500">
                    {selected.size} selected · increase applies to current total (base + increment)
                  </div>
                </>
              )}

              <button
                disabled={busy}
                onClick={submitBulk}
                className="px-5 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50"
              >
                {busy ? "Applying…" : "Apply bulk revision"}
              </button>
            </div>
          )}

          {tab === "excel" && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Download the template (current salaries), edit yellow columns, then upload.
                Each changed row creates a revision with growth %.
              </p>
              <button
                disabled={busy}
                onClick={downloadTemplate}
                className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
              >
                Download template
              </button>
              <label className="block text-sm">
                <span className="text-slate-600 font-medium">Remarks (stored on each revision)</span>
                <input
                  className="mt-1 w-full border rounded-lg px-3 py-2"
                  value={excelRemarks}
                  onChange={(e) => setExcelRemarks(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                <span className="text-slate-600 font-medium">Upload filled Excel</span>
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  className="mt-1 block w-full text-sm"
                  onChange={(e) => setExcelFile(e.target.files?.[0] || null)}
                />
              </label>
              <button
                disabled={busy || !excelFile}
                onClick={uploadExcel}
                className="px-5 py-2.5 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50"
              >
                {busy ? "Importing…" : "Import & create revisions"}
              </button>
            </div>
          )}

          {tab === "history" && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2 items-end">
                <label className="text-sm flex-1 min-w-[200px]">
                  <span className="text-slate-600 font-medium">Employee</span>
                  <select
                    className="mt-1 w-full border rounded-lg px-3 py-2"
                    value={histEmp}
                    onChange={(e) => setHistEmp(e.target.value)}
                  >
                    <option value="">All recent revisions</option>
                    {activeEmployees.map((e) => (
                      <option key={e.emp_code} value={e.emp_code}>
                        {e.emp_code} — {e.first_name} {e.last_name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  disabled={busy}
                  onClick={() => {
                    loadRecent();
                    if (histEmp) loadGrowth(histEmp);
                    else setGrowth(null);
                  }}
                  className="px-4 py-2 bg-slate-800 text-white rounded-lg text-sm"
                >
                  Load
                </button>
              </div>

              {growth && (
                <div className="rounded-xl border bg-gradient-to-br from-blue-50 to-indigo-50 p-4 grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <div className="text-xs text-slate-500">Current total</div>
                    <div className="text-lg font-bold text-slate-800">
                      {formatINR(growth.currentTotal)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Starting total</div>
                    <div className="text-lg font-bold text-slate-800">
                      {formatINR(growth.startingTotal)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Overall growth</div>
                    <div className={`text-lg font-bold ${growthClass(growth.overallGrowthPercent)}`}>
                      {Number(growth.overallGrowthPercent || 0).toFixed(2)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Revisions</div>
                    <div className="text-lg font-bold text-slate-800">
                      {growth.revisionCount}
                    </div>
                  </div>
                </div>
              )}

              <div className="border rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-100 text-slate-600">
                    <tr>
                      <th className="text-left px-3 py-2">Date</th>
                      <th className="text-left px-3 py-2">Employee</th>
                      <th className="text-right px-3 py-2">From</th>
                      <th className="text-right px-3 py-2">To</th>
                      <th className="text-right px-3 py-2">Growth</th>
                      <th className="text-left px-3 py-2">Type</th>
                      <th className="w-12 px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(growth?.history || recent).map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 whitespace-nowrap">
                          {r.effectiveFrom || (r.createdAt || "").slice(0, 10)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium">{r.empCode}</div>
                          <div className="text-xs text-slate-500 truncate max-w-[140px]">
                            {r.employeeName}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right">{formatINR(r.previousTotal)}</td>
                        <td className="px-3 py-2 text-right font-medium">
                          {formatINR(r.newTotal)}
                        </td>
                        <td className={`px-3 py-2 text-right font-semibold ${growthClass(r.growthPercent)}`}>
                          {Number(r.growthPercent || 0).toFixed(2)}%
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-500">
                          {(r.revisionType || "").replace(/_/g, " ")}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <button
                            type="button"
                            disabled={busy}
                            title="Remove revision & reset salary if latest"
                            onClick={() => removeRevision(r)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-red-50 text-red-700 hover:bg-red-100 disabled:opacity-50"
                          >
                            🗑
                          </button>
                        </td>
                      </tr>
                    ))}
                    {(growth?.history || recent).length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-3 py-8 text-center text-slate-400">
                          No revision history yet
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="border-t px-6 py-3 bg-slate-50 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
