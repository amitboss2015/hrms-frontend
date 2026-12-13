/**
 * Salary revision overlay for Mar 12 production UI (index-COTuHP4i).
 * Does not replace the app bundle — adds revision / history / growth on /employees.
 */
(function () {
  const API =
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
      ? "http://localhost:8080/api"
      : "/api");

  const token = () =>
    sessionStorage.getItem("hrms_access_token") || localStorage.getItem("token") || "";
  const tenant = () =>
    localStorage.getItem("hrms_tenant_id") || localStorage.getItem("orgId") || "";
  const headers = () => ({
    "X-Tenant-Id": tenant(),
    ...(token() ? { Authorization: "Bearer " + token() } : {}),
  });

  const inr = (n) =>
    "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

  let employees = [];
  let mounted = false;

  function ensureStyles() {
    if (document.getElementById("sr-styles")) return;
    const s = document.createElement("style");
    s.id = "sr-styles";
    s.textContent = `
      #sr-fab{position:fixed;right:20px;bottom:24px;z-index:9998;display:none;gap:8px;flex-direction:column;align-items:flex-end}
      #sr-fab.open{display:flex}
      #sr-fab button{border:0;border-radius:10px;padding:10px 14px;font-weight:600;font-size:13px;cursor:pointer;box-shadow:0 8px 24px rgba(15,23,42,.18)}
      #sr-open{background:linear-gradient(90deg,#2563eb,#4f46e5);color:#fff}
      #sr-modal-root{position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:center;background:rgba(15,23,42,.5);padding:16px}
      #sr-modal-root.show{display:flex}
      #sr-modal{background:#fff;width:min(920px,100%);max-height:92vh;overflow:auto;border-radius:16px;box-shadow:0 25px 50px rgba(0,0,0,.25)}
      #sr-modal .hd{background:linear-gradient(90deg,#2563eb,#4f46e5);color:#fff;padding:16px 20px;display:flex;justify-content:space-between;gap:12px}
      #sr-modal .hd h2{margin:0;font-size:18px}
      #sr-modal .hd p{margin:4px 0 0;opacity:.9;font-size:13px}
      #sr-modal .tabs{display:flex;gap:4px;padding:8px 12px;background:#f8fafc;border-bottom:1px solid #e2e8f0;overflow:auto}
      #sr-modal .tabs button{border:0;background:transparent;padding:10px 12px;border-bottom:2px solid transparent;font-size:13px;cursor:pointer;color:#64748b;white-space:nowrap}
      #sr-modal .tabs button.on{color:#1d4ed8;border-color:#2563eb;font-weight:600}
      #sr-modal .bd{padding:16px 20px}
      #sr-modal label{display:block;font-size:13px;color:#475569;margin-bottom:10px}
      #sr-modal input,#sr-modal select,#sr-modal textarea{width:100%;margin-top:4px;border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;font-size:13px;box-sizing:border-box}
      #sr-modal .row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
      @media(max-width:700px){#sr-modal .row{grid-template-columns:1fr}}
      #sr-modal .msg{padding:10px 12px;border-radius:8px;font-size:13px;margin-bottom:12px}
      #sr-modal .ok{background:#ecfdf5;color:#047857;border:1px solid #a7f3d0}
      #sr-modal .err{background:#fef2f2;color:#b91c1c;border:1px solid #fecaca}
      #sr-modal .cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:12px 0;padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px}
      @media(max-width:700px){#sr-modal .cards{grid-template-columns:1fr 1fr}}
      #sr-modal .cards .k{font-size:11px;color:#64748b} #sr-modal .cards .v{font-weight:700;margin-top:2px}
      #sr-modal table{width:100%;border-collapse:collapse;font-size:13px}
      #sr-modal th,#sr-modal td{padding:8px;border-bottom:1px solid #f1f5f9;text-align:left}
      #sr-modal th{background:#f1f5f9;color:#475569;font-size:12px}
      #sr-modal .actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
      #sr-modal .btn{border:0;border-radius:8px;padding:10px 14px;font-weight:600;font-size:13px;cursor:pointer}
      #sr-modal .btn-primary{background:#2563eb;color:#fff}
      #sr-modal .btn-ghost{background:#e2e8f0;color:#334155}
      #sr-modal .pos{color:#059669} #sr-modal .neg{color:#dc2626}
      #sr-modal .sr-del{border:0;background:#fee2e2;color:#b91c1c;width:32px;height:32px;border-radius:8px;cursor:pointer;font-size:14px;line-height:1}
      #sr-modal .sr-del:hover{background:#fecaca}
      #sr-emp-list{max-height:200px;overflow:auto;border:1px solid #e2e8f0;border-radius:8px}
      #sr-emp-list label{display:flex;gap:8px;align-items:center;padding:6px 10px;margin:0;border-bottom:1px solid #f8fafc}
    `;
    document.head.appendChild(s);
  }

  function ensureDom() {
    if (document.getElementById("sr-modal-root")) return;
    ensureStyles();
    const fab = document.createElement("div");
    fab.id = "sr-fab";
    fab.innerHTML = `<button id="sr-open" type="button">💰 Salary Revisions</button>`;
    document.body.appendChild(fab);

    const root = document.createElement("div");
    root.id = "sr-modal-root";
    root.innerHTML = `
      <div id="sr-modal" role="dialog" aria-modal="true">
        <div class="hd">
          <div>
            <h2>Salary Revisions</h2>
            <p>One-by-one or bulk revisions with history and growth %</p>
          </div>
          <button id="sr-close" class="btn btn-ghost" style="background:rgba(255,255,255,.2);color:#fff">✕</button>
        </div>
        <div class="tabs">
          <button type="button" data-tab="single" class="on">One by one</button>
          <button type="button" data-tab="bulk">Bulk revise</button>
          <button type="button" data-tab="history">History & growth</button>
        </div>
        <div class="bd">
          <div id="sr-msg"></div>
          <div id="sr-panel-single"></div>
          <div id="sr-panel-bulk" style="display:none"></div>
          <div id="sr-panel-history" style="display:none"></div>
        </div>
      </div>`;
    document.body.appendChild(root);

    document.getElementById("sr-open").onclick = openModal;
    document.getElementById("sr-close").onclick = closeModal;
    root.addEventListener("click", (e) => {
      if (e.target === root) closeModal();
    });
    root.querySelectorAll(".tabs button").forEach((b) => {
      b.onclick = () => switchTab(b.dataset.tab);
    });
  }

  function msg(type, text) {
    const el = document.getElementById("sr-msg");
    if (!text) {
      el.innerHTML = "";
      return;
    }
    el.innerHTML = `<div class="msg ${type === "ok" ? "ok" : "err"}">${text}</div>`;
  }

  function switchTab(tab) {
    rootTabs(tab);
    ["single", "bulk", "history"].forEach((t) => {
      document.getElementById("sr-panel-" + t).style.display = t === tab ? "block" : "none";
    });
    if (tab === "history") loadRecent();
  }

  function rootTabs(active) {
    document.querySelectorAll("#sr-modal .tabs button").forEach((b) => {
      b.classList.toggle("on", b.dataset.tab === active);
    });
  }

  async function loadEmployees() {
    try {
      const res = await fetch(API + "/employees", { headers: headers() });
      if (!res.ok) return;
      const data = await res.json();
      employees = Array.isArray(data) ? data : data.content || data.employees || [];
    } catch (_) {
      employees = [];
    }
  }

  function empOptions(selected) {
    return (
      `<option value="">Select employee…</option>` +
      employees
        .map((e) => {
          const code = e.empCode || e.emp_code || "";
          const name = `${e.firstName || e.first_name || ""} ${e.lastName || e.last_name || ""}`.trim();
          const base = Number(e.baseSalary ?? e.base_salary ?? 0);
          const allw = Number(e.allowance ?? e.increment ?? 0);
          return `<option value="${code}" ${selected === code ? "selected" : ""}>${code} — ${name} (${inr(
            base + allw
          )})</option>`;
        })
        .join("")
    );
  }

  function renderPanels() {
    const today = new Date().toISOString().slice(0, 10);
    document.getElementById("sr-panel-single").innerHTML = `
      <div class="row">
        <label>Employee<select id="sr-emp">${empOptions("")}</select></label>
        <label>Effective from<input id="sr-eff" type="date" value="${today}" /></label>
      </div>
      <div id="sr-preview" class="cards" style="display:none"></div>
      <div class="row">
        <label>New basic salary<input id="sr-base" type="number" min="0" step="0.01" /></label>
        <label>New allowance<input id="sr-allw" type="number" min="0" step="0.01" /></label>
      </div>
      <label>Remarks<input id="sr-remarks" placeholder="e.g. Annual appraisal" /></label>
      <div class="actions"><button class="btn btn-primary" id="sr-save-single">Apply revision</button></div>`;

    document.getElementById("sr-panel-bulk").innerHTML = `
      <div class="row">
        <label>Mode
          <select id="sr-bulk-mode"><option value="PERCENT">% increase</option><option value="ABSOLUTE">Add amount ₹</option></select>
        </label>
        <label id="sr-bulk-val-label">Increase %
          <input id="sr-bulk-val" type="number" value="10" />
        </label>
      </div>
      <div class="row">
        <label>Effective from<input id="sr-bulk-eff" type="date" value="${today}" /></label>
        <label style="display:flex;align-items:end;gap:8px;padding-bottom:8px">
          <input id="sr-all-active" type="checkbox" /> Apply to all active
        </label>
      </div>
      <label>Remarks<input id="sr-bulk-remarks" placeholder="Bulk revision notes" /></label>
      <input id="sr-bulk-filter" placeholder="Filter employees…" style="margin-bottom:8px" />
      <div id="sr-emp-list"></div>
      <div class="actions"><button class="btn btn-primary" id="sr-save-bulk">Apply bulk revision</button></div>`;

    document.getElementById("sr-panel-history").innerHTML = `
      <div class="row">
        <label>Employee<select id="sr-hist-emp">${empOptions("")}</select></label>
        <div class="actions" style="align-items:end"><button class="btn btn-ghost" id="sr-hist-load">Load</button></div>
      </div>
      <div id="sr-growth" class="cards" style="display:none"></div>
      <div style="overflow:auto;margin-top:12px"><table><thead><tr>
        <th>Date</th><th>Employee</th><th style="text-align:right">From</th><th style="text-align:right">To</th><th style="text-align:right">Growth</th><th>Type</th>
      <th style="width:48px"></th></tr></thead><tbody id="sr-hist-body"><tr><td colspan="7">Load to view history</td></tr></tbody></table></div>`;

    document.getElementById("sr-emp").onchange = onEmpChange;
    document.getElementById("sr-base").oninput = updatePreview;
    document.getElementById("sr-allw").oninput = updatePreview;
    document.getElementById("sr-save-single").onclick = saveSingle;
    document.getElementById("sr-bulk-mode").onchange = () => {
      const mode = document.getElementById("sr-bulk-mode").value;
      document.getElementById("sr-bulk-val-label").firstChild.textContent =
        mode === "PERCENT" ? "Increase % " : "Add ₹ ";
    };
    document.getElementById("sr-all-active").onchange = renderBulkList;
    document.getElementById("sr-bulk-filter").oninput = renderBulkList;
    document.getElementById("sr-save-bulk").onclick = saveBulk;
    document.getElementById("sr-hist-load").onclick = () => {
      const code = document.getElementById("sr-hist-emp").value;
      if (code) loadGrowth(code);
      else loadRecent();
    };
    renderBulkList();
  }

  function findEmp(code) {
    return employees.find((e) => (e.empCode || e.emp_code) === code);
  }

  function onEmpChange() {
    const e = findEmp(document.getElementById("sr-emp").value);
    if (!e) {
      document.getElementById("sr-preview").style.display = "none";
      return;
    }
    const base = Number(e.baseSalary ?? e.base_salary ?? 0);
    const allw = Number(e.allowance ?? e.increment ?? 0);
    document.getElementById("sr-base").value = base;
    document.getElementById("sr-allw").value = allw;
    updatePreview();
  }

  function updatePreview() {
    const e = findEmp(document.getElementById("sr-emp").value);
    const box = document.getElementById("sr-preview");
    if (!e) {
      box.style.display = "none";
      return;
    }
    const curBase = Number(e.baseSalary ?? e.base_salary ?? 0);
    const curAllw = Number(e.allowance ?? e.increment ?? 0);
    const cur = curBase + curAllw;
    const nb = Number(document.getElementById("sr-base").value);
    const na = Number(document.getElementById("sr-allw").value);
    const next = (Number.isNaN(nb) ? 0 : nb) + (Number.isNaN(na) ? 0 : na);
    const growth = cur > 0 ? (((next - cur) / cur) * 100).toFixed(2) : "0.00";
    box.style.display = "grid";
    box.innerHTML = `
      <div><div class="k">Current total</div><div class="v">${inr(cur)}</div></div>
      <div><div class="k">New total</div><div class="v">${inr(next)}</div></div>
      <div><div class="k">Growth</div><div class="v ${Number(growth) >= 0 ? "pos" : "neg"}">${growth}%</div></div>
      <div><div class="k">Basic → Allowance</div><div class="v">${inr(nb)} + ${inr(na)}</div></div>`;
  }

  function renderBulkList() {
    const all = document.getElementById("sr-all-active").checked;
    const list = document.getElementById("sr-emp-list");
    if (all) {
      list.innerHTML = `<div style="padding:10px;font-size:13px;color:#64748b">All active employees will be revised.</div>`;
      return;
    }
    const q = (document.getElementById("sr-bulk-filter").value || "").toLowerCase();
    const rows = employees
      .filter((e) => {
        const code = (e.empCode || e.emp_code || "").toLowerCase();
        const name = `${e.firstName || ""} ${e.lastName || ""}`.toLowerCase();
        return !q || code.includes(q) || name.includes(q);
      })
      .map((e) => {
        const code = e.empCode || e.emp_code;
        const name = `${e.firstName || e.first_name || ""} ${e.lastName || e.last_name || ""}`.trim();
        const total =
          Number(e.baseSalary ?? e.base_salary ?? 0) + Number(e.allowance ?? e.increment ?? 0);
        return `<label><input type="checkbox" value="${code}" class="sr-bulk-cb"/> <strong>${code}</strong> ${name} <span style="margin-left:auto;color:#64748b">${inr(
          total
        )}</span></label>`;
      })
      .join("");
    list.innerHTML = rows || `<div style="padding:10px;color:#94a3b8">No employees</div>`;
  }

  async function saveSingle() {
    const empCode = document.getElementById("sr-emp").value;
    const newBaseSalary = Number(document.getElementById("sr-base").value);
    const newIncrement = Number(document.getElementById("sr-allw").value);
    if (!empCode) return msg("err", "Select an employee");
    if (Number.isNaN(newBaseSalary)) return msg("err", "Enter valid basic salary");
    const e0 = findEmp(empCode);
    const curTotal = e0
      ? Number(e0.baseSalary ?? e0.base_salary ?? 0) + Number(e0.allowance ?? e0.increment ?? 0)
      : 0;
    const nextTotal = newBaseSalary + (Number.isNaN(newIncrement) ? 0 : newIncrement);
    if (Math.abs(nextTotal - curTotal) < 0.005) {
      return msg("err", "New salary is same as current — change basic or allowance before applying");
    }
    msg("", "");
    try {
      const res = await fetch(API + "/salary-revisions/single", {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({
          empCode,
          mode: "ABSOLUTE",
          newBaseSalary,
          newIncrement,
          reviseTotal: false,
          effectiveFrom: document.getElementById("sr-eff").value,
          remarks: document.getElementById("sr-remarks").value || "Manual salary revision",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.message || data.errors?.[0] || "Revision failed (" + res.status + ")");
      }
      if (!data.revision) {
        throw new Error(data.message || "No change saved (values may match current salary)");
      }
      const savedCode = empCode;
      msg(
        "ok",
        `Saved revision: ${inr(data.revision.previousTotal)} → ${inr(data.revision.newTotal)} (${Number(
          data.revision.growthPercent || 0
        ).toFixed(2)}% growth). Opening history…`
      );
      await loadEmployees();
      // Refresh one-by-one form to new current, then show history for this employee
      const sel = document.getElementById("sr-emp");
      if (sel) {
        sel.innerHTML = empOptions(savedCode);
        sel.value = savedCode;
        onEmpChange();
      }
      document.getElementById("sr-hist-emp") && (document.getElementById("sr-hist-emp").innerHTML = empOptions(savedCode));
      const histSel = document.getElementById("sr-hist-emp");
      if (histSel) histSel.value = savedCode;
      switchTab("history");
      await loadGrowth(savedCode);
    } catch (e) {
      msg("err", e.message);
    }
  }

  async function saveBulk() {
    const mode = document.getElementById("sr-bulk-mode").value;
    const val = Number(document.getElementById("sr-bulk-val").value);
    const applyToAll = document.getElementById("sr-all-active").checked;
    const empCodes = applyToAll
      ? []
      : [...document.querySelectorAll(".sr-bulk-cb:checked")].map((c) => c.value);
    if (!applyToAll && !empCodes.length) return msg("err", "Select employees or apply to all");
    msg("", "");
    try {
      const body = {
        mode,
        applyToAll,
        empCodes: applyToAll ? undefined : empCodes,
        percentIncrease: mode === "PERCENT" ? val : undefined,
        addAmount: mode === "ABSOLUTE" ? val : undefined,
        reviseTotal: true,
        effectiveFrom: document.getElementById("sr-bulk-eff").value,
        remarks: document.getElementById("sr-bulk-remarks").value || "Bulk salary revision",
      };
      const res = await fetch(API + "/salary-revisions/bulk", {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Bulk failed");
      msg(data.updatedCount > 0 ? "ok" : "err", data.message || `Updated ${data.updatedCount}`);
      await loadEmployees();
    } catch (e) {
      msg("err", e.message);
    }
  }

  function renderHistoryRows(rows) {
    const body = document.getElementById("sr-hist-body");
    if (!rows || !rows.length) {
      body.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:20px">No revision history yet</td></tr>`;
      return;
    }
    body.innerHTML = rows
      .map((r) => {
        const g = Number(r.growthPercent || 0);
        const id = r.id != null ? r.id : "";
        return `<tr data-id="${id}">
          <td>${r.effectiveFrom || (r.createdAt || "").slice(0, 10)}</td>
          <td><strong>${r.empCode || ""}</strong><div style="font-size:11px;color:#64748b">${r.employeeName || ""}</div></td>
          <td style="text-align:right">${inr(r.previousTotal)}</td>
          <td style="text-align:right"><strong>${inr(r.newTotal)}</strong></td>
          <td style="text-align:right" class="${g >= 0 ? "pos" : "neg"}">${g.toFixed(2)}%</td>
          <td style="font-size:11px;color:#64748b">${(r.revisionType || "").replace(/_/g, " ")}</td>
          <td style="text-align:right">
            <button type="button" class="sr-del" data-id="${id}" data-emp="${r.empCode || ""}" title="Remove revision & reset salary if latest">🗑</button>
          </td>
        </tr>`;
      })
      .join("");
    body.querySelectorAll(".sr-del").forEach((btn) => {
      btn.onclick = () => deleteRevision(btn.getAttribute("data-id"), btn.getAttribute("data-emp"));
    });
  }

  async function deleteRevision(id, empCode) {
    if (!id) {
      msg("err", "Missing revision id");
      return;
    }
    const label = empCode || "this employee";
    if (!confirm("Remove this salary revision for " + label + "?\n\nIf it is the latest change, salary will be reset to the previous amount.")) {
      return;
    }
    msg("", "");
    try {
      const res = await fetch(API + "/salary-revisions/" + encodeURIComponent(id) + "?restoreSalary=true", {
        method: "DELETE",
        headers: headers(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.message || "Failed to remove revision");
      }
      msg("ok", data.message || "Revision removed");
      await loadEmployees();
      await loadRecent();
    } catch (e) {
      msg("err", e.message);
    }
  }

  async function loadGrowth(code) {
    msg("", "");
    try {
      const res = await fetch(API + "/salary-revisions/employee/" + encodeURIComponent(code) + "/growth", {
        headers: headers(),
      });
      const raw = await res.text();
      let data = null;
      try {
        data = raw ? JSON.parse(raw) : null;
      } catch (_) {}
      if (!res.ok) {
        throw new Error(
          (data && (data.message || data.error)) ||
            "Failed to load growth (" + res.status + ")"
        );
      }
      const g = document.getElementById("sr-growth");
      g.style.display = "grid";
      const og = Number(data.overallGrowthPercent || 0);
      const last = Number(data.lastRevisionGrowthPercent || 0);
      g.innerHTML = `
        <div><div class="k">Current total</div><div class="v">${inr(data.currentTotal)}</div></div>
        <div><div class="k">Starting total</div><div class="v">${inr(data.startingTotal)}</div></div>
        <div><div class="k">Overall growth</div><div class="v ${og >= 0 ? "pos" : "neg"}">${og.toFixed(2)}%</div></div>
        <div><div class="k">Last revision / count</div><div class="v ${last >= 0 ? "pos" : "neg"}">${last.toFixed(2)}% · ${data.revisionCount || 0}</div></div>`;
      renderHistoryRows(data.history || []);
    } catch (e) {
      msg("err", e.message);
    }
  }

  async function loadRecent() {
    const code = document.getElementById("sr-hist-emp")?.value || "";
    if (code) {
      await loadGrowth(code);
      return;
    }
    try {
      const res = await fetch(API + "/salary-revisions?limit=50", { headers: headers() });
      const raw = await res.text();
      let rows = [];
      try {
        rows = raw ? JSON.parse(raw) : [];
      } catch (_) {}
      if (!res.ok) {
        msg("err", "Failed to load history (" + res.status + ")");
        return;
      }
      document.getElementById("sr-growth").style.display = "none";
      renderHistoryRows(Array.isArray(rows) ? rows : []);
    } catch (e) {
      msg("err", e.message || "Failed to load history");
    }
  }

  async function openModal() {
    msg("", "");
    document.getElementById("sr-modal-root").classList.add("show");
    await loadEmployees();
    renderPanels();
    switchTab("single");
  }

  function closeModal() {
    document.getElementById("sr-modal-root").classList.remove("show");
  }

  function syncFab() {
    const fab = document.getElementById("sr-fab");
    if (!fab) return;
    const onEmployees = /\/employees\/?$/.test(location.pathname) || location.pathname.endsWith("/employees");
    fab.classList.toggle("open", onEmployees);
  }

  function boot() {
    if (mounted) return;
    mounted = true;
    ensureDom();
    syncFab();
    setInterval(syncFab, 800);
    window.addEventListener("popstate", syncFab);
    const _push = history.pushState;
    history.pushState = function () {
      _push.apply(this, arguments);
      setTimeout(syncFab, 50);
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
