document.addEventListener("DOMContentLoaded", () => {

    const {
        ROLLING_WINDOW_DAYS, displayDate, DEFAULT_PROFILE,
        todayStr, windowStartStr, isInWindow, isFutureDate,
        hoursBetween, otHours,
        cancelEndState, needsReconciling, getRollingMetrics, windowEndStr,
        nextSignoffLevel, isTlOverride, createStatus, allowedActions,
        contractedHours, inferKind,
        ROLLING_LIMIT_HOURS, validateCandidate, escapeHtml
    } = OvertimeRules;

    const SIGNOFF_LEVELS = ["1st sign-off", "2nd sign-off"];

    function currentUser() {
        const userId = localStorage.getItem("ot_current_user");
        if (userId === null) {
            localStorage.setItem("ot_current_user", SIGNERS[0].userId);
            return SIGNERS[0];
        }
        return [...SIGNERS, ...STAFF_USERS].find(u => u.userId === userId) || null;
    }
    function isStaffUser(user = currentUser()) { return !!user && user.role === "Staff"; }
    function staffIdForUser(user = currentUser()) { return user?.staffId || ""; }
    const REASON_LABELS = {
        EMERGENT_LEAVE: "Cover emergent leave",
        BPF: "Fill BPF requirements",
        OTHER: "Other"
    };

    const STATUS_LABELS = {
        DRAFT: "Draft",
        PENDING_APPROVAL: "Pending approval",
        PARTIALLY_APPROVED: "Partially approved",
        APPROVED: "Approved",
        WORKED: "Worked",
        NOT_WORKED: "Not worked",
        CANCELLED: "Cancelled",
        REJECTED: "Rejected"
    };

    const STATUS_CLASSES = {
        DRAFT: "bg-slate-100 text-slate-700 border-slate-300",
        PENDING_APPROVAL: "bg-amber-50 text-amber-800 border-amber-300",
        PARTIALLY_APPROVED: "bg-blue-50 text-blue-800 border-blue-300",
        APPROVED: "bg-green-50 text-green-800 border-green-300",
        REJECTED: "bg-red-50 text-red-800 border-red-300",
        CANCELLED: "bg-slate-200 text-slate-600 border-slate-400",
        NOT_WORKED: "bg-slate-700 text-white border-slate-700",
        WORKED: "bg-emerald-700 text-white border-emerald-700"
    };

    function showStorageError(message) {
        let el = document.getElementById("storage-error");
        if (!el) {
            el = document.createElement("p");
            el.id = "storage-error";
            el.setAttribute("role", "alert");
            el.className = "basis-full text-sm bg-red-50 border border-red-200 text-red-900 rounded px-3 py-2";
            document.querySelector("header").appendChild(el);
        }
        el.textContent = message;
        el.classList.remove("hidden");
    }
    function clearStorageError() {
        const el = document.getElementById("storage-error");
        if (el) el.classList.add("hidden");
    }

    const STATE_KEY = "ot_state";
    const CURRENT_VERSION = 2;
    const OLD_KEYS = ["ot_requests", "ot_leave", "ot_audit", "ot_profiles", "ot_seeded_on", "ot_schema"];
    let seededOn;
    let leaveRecords;
    let otRequests;
    let auditEvents;
    let requestComments;
    let profiles;

    function seedState() {
        return { version: CURRENT_VERSION, seededOn: todayStr(), requests: structuredClone(DEFAULT_REQUESTS), leave: structuredClone(DEFAULT_LEAVE), audit: structuredClone(DEFAULT_AUDIT), comments: structuredClone(DEFAULT_COMMENTS), profiles: structuredClone(DEFAULT_PROFILES) };
    }
    function adopt(state) {
        seededOn = state.seededOn; otRequests = state.requests; leaveRecords = state.leave; auditEvents = state.audit; requestComments = state.comments; profiles = state.profiles;
    }
    function snapshot() {
        return { version: CURRENT_VERSION, seededOn, requests: otRequests, leave: leaveRecords, audit: auditEvents, comments: requestComments, profiles };
    }
    function asArray(value) { return Array.isArray(value) ? value : []; }
    function newId(prefix, existingIds) {
        const digits = prefix === "L" ? 4 : 6;
        const lower = 10 ** (digits - 1);
        const range = 9 * lower;
        const taken = new Set(existingIds);
        let id;
        do {
            id = `${prefix}${Math.floor(lower + Math.random() * range)}`;
        } while (taken.has(id));
        return id;
    }
    function stripRequestLogs(state) {
        state.comments = asArray(state.comments);
        for (const req of asArray(state.requests)) {
            for (const c of asArray(req.comments)) {
                const text = c.text || "";
                const already = DEFAULT_COMMENTS.some(s => s.requestId === req.id && s.text === text)
                    || state.comments.some(s => s.requestId === req.id && (s.text || "") === text);
                if (!already) state.comments.push({ id: newId("C", DEFAULT_COMMENTS.map(s => s.id).concat(state.comments.map(s => s.id))), requestId: req.id, actorId: c.actorId || "", at: c.at || c.timestamp || "", text });
            }
            delete req.comments;
            delete req.changeLog;
        }
        state.comments = mergeBy(structuredClone(DEFAULT_COMMENTS), state.comments, "id");
        for (const ev of asArray(state.audit)) {
            if (ev.fromStatus == null) ev.fromStatus = "";
            if (ev.toStatus == null) ev.toStatus = "";
            if (ev.reason == null) ev.reason = "";
        }
    }
    function migrate(state) {
        if (!state || typeof state !== "object" || Array.isArray(state)) return null;
        switch (state.version) {
            case 0: state.version = 1;
            case 1:
                state.requests = asArray(state.requests); state.leave = asArray(state.leave); state.audit = asArray(state.audit); state.profiles = asArray(state.profiles);
                if (typeof state.seededOn !== "string") state.seededOn = todayStr();
                stripRequestLogs(state); state.version = 2;
            case 2:
                state.requests = asArray(state.requests); state.leave = asArray(state.leave); state.audit = asArray(state.audit); state.profiles = asArray(state.profiles); state.comments = asArray(state.comments);
                if (typeof state.seededOn !== "string") state.seededOn = todayStr();
                stripRequestLogs(state); return state;
            default: return null;
        }
    }
    function notSeed(row) { return !row.seed; }
    function mergeBy(seedRows, userRows, key) {
        const taken = new Set(userRows.map(r => r[key]));
        return seedRows.filter(s => !taken.has(s[key])).concat(userRows);
    }
    function applyRollover(state) {
        if (state.seededOn === todayStr()) return state;
        state.requests = mergeBy(structuredClone(DEFAULT_REQUESTS), state.requests.filter(notSeed), "id");
        state.leave = mergeBy(structuredClone(DEFAULT_LEAVE), state.leave.filter(notSeed), "id");
        state.audit = structuredClone(DEFAULT_AUDIT).concat(state.audit.filter(notSeed));
        state.comments = mergeBy(structuredClone(DEFAULT_COMMENTS), asArray(state.comments).filter(notSeed), "id");
        state.profiles = mergeBy(structuredClone(DEFAULT_PROFILES), state.profiles.filter(notSeed), "staffId");
        state.seededOn = todayStr();
        return state;
    }
    function parseJson(raw, fallback) {
        if (raw == null) return fallback;
        try { const value = JSON.parse(raw); return value == null ? fallback : value; } catch (e) { return fallback; }
    }
    function tagLegacySeedFlags(state) {
        const sets = [new Set(DEFAULT_REQUESTS.map(r => r.id)), new Set(DEFAULT_LEAVE.map(r => r.id)), new Set(DEFAULT_AUDIT.map(r => r.id)), new Set(DEFAULT_PROFILES.map(r => r.staffId)), new Set(DEFAULT_COMMENTS.map(r => r.id))];
        [state.requests, state.leave, state.audit].forEach((rows, i) => rows.forEach(r => { if (sets[i].has(r.id)) r.seed = true; }));
        asArray(state.comments).forEach(r => { if (sets[4].has(r.id)) r.seed = true; });
        state.profiles.forEach(r => { if (sets[3].has(r.staffId)) r.seed = true; });
    }
    function readOldKeys() {
        if (localStorage.getItem("ot_schema") !== "user-ids") return null;
        const hasAny = OLD_KEYS.some(k => !["ot_seeded_on", "ot_schema"].includes(k) && localStorage.getItem(k) != null);
        if (!hasAny) return null;
        const state = { version: 0, seededOn: localStorage.getItem("ot_seeded_on") || todayStr(), requests: parseJson(localStorage.getItem("ot_requests"), []), leave: parseJson(localStorage.getItem("ot_leave"), []), audit: parseJson(localStorage.getItem("ot_audit"), []), profiles: parseJson(localStorage.getItem("ot_profiles"), []) };
        tagLegacySeedFlags(state); return state;
    }
    function removeOldKeys() { OLD_KEYS.forEach(k => localStorage.removeItem(k)); }
    function loadState() {
        const raw = localStorage.getItem(STATE_KEY);
        if (raw != null) {
            try { const state = migrate(JSON.parse(raw)); if (!state) throw new Error("invalid state"); return applyRollover(state); }
            catch (e) { showStorageError("Could not read saved data. Showing the seed dataset."); return seedState(); }
        }
        const imported = readOldKeys();
        if (imported) return applyRollover(migrate(imported) || seedState());
        return seedState();
    }
    function save() {
        try { localStorage.setItem(STATE_KEY, JSON.stringify(snapshot())); clearStorageError(); }
        catch (e) { showStorageError("Could not save. Browser storage is full or blocked. Changes are in this tab only until this is fixed."); }
    }
    function pull() {
        const raw = localStorage.getItem(STATE_KEY);
        if (raw == null) return;
        try { const state = migrate(JSON.parse(raw)); if (!state) throw new Error("invalid state"); adopt(applyRollover(state)); }
        catch (e) { showStorageError("Could not read saved data. Keeping what is on this screen."); }
    }
    adopt(loadState());
    const bootStorageError = document.getElementById("storage-error") && !document.getElementById("storage-error").classList.contains("hidden");
    removeOldKeys();
    if (!bootStorageError) save();
    const store = {
        upsertRequest(req) {
            pull(); req.seed = false;
            const i = otRequests.findIndex(r => r.id === req.id);
            if (i >= 0) otRequests[i] = req; else otRequests.push(req);
            save();
        },
        appendAudit(ev) { pull(); auditEvents.push(ev); save(); },
        addLeave(l) { pull(); leaveRecords.push(l); save(); },
        addComment(c) { pull(); c.seed = false; requestComments.push(c); save(); },
        removeLeave(id) {
            pull();
            const index = leaveRecords.findIndex(l => l.id === id);
            if (index >= 0) leaveRecords.splice(index, 1);
            save();
        },
        upsertProfile(p) {
            pull(); p.seed = false;
            const i = profiles.findIndex(x => x.staffId === p.staffId);
            if (i >= 0) profiles[i] = p; else profiles.push(p);
            save();
        }
    };
    function getProfile(staffId) { return profiles.find(p => p.staffId === staffId) || { staffId, ...DEFAULT_PROFILE }; }
    let editingRequestId = null;
    const END_STATES = ["WORKED", "NOT_WORKED", "CANCELLED", "REJECTED"];
    let activeFilter = "ACTIVE";
    let logSort = { key: null, dir: 1 };
    const STATUS_ORDER = Object.keys(STATUS_LABELS);
    let activeStaffFilter = "";

    function shortDate(dateStr) {
        if (!dateStr) return "—";
        const [y, m, d] = dateStr.split("-");
        return `${d}/${m}/${y}`;
    }

    function displayTimestamp(isoStr) {
        if (!isoStr) return "—";
        if (/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return displayDate(isoStr);
        const d = new Date(isoStr);
        if (isNaN(d.getTime())) return isoStr;
        return d.toLocaleString("en-AU", {
            day: "2-digit", month: "short", year: "numeric",
            hour: "2-digit", minute: "2-digit"
        });
    }

    function lookupStaff(staffId) {
        return DIRECTORY.find(s => s.staffId === staffId) || { staffId, name: staffId, role: "Unknown" };
    }

    function lookupUser(userId) {
        return [...SIGNERS, ...STAFF_USERS].find(u => u.userId === userId) || { userId, name: userId || "Unknown", role: "Unknown" };
    }

    function statusPill(status) {
        const cls = STATUS_CLASSES[status] || STATUS_CLASSES.DRAFT;
        return `<span class="inline-block border rounded px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${cls}">${STATUS_LABELS[status] || status}</span>`;
    }

    function safetyLegend() {
        return {
            fatigue: `High fatigue warning: more than ${ROLLING_LIMIT_HOURS.toFixed(1)} overtime hrs in the ${ROLLING_WINDOW_DAYS}-day window (worked plus booked and requested).`,
            leave: `Recent sick leave: Sick or Emergent leave recorded inside the same ${ROLLING_WINDOW_DAYS}-day window.`,
            booked: `Future OT booked: approved overtime dated in the next ${ROLLING_WINDOW_DAYS} days. Already included in the hours.`,
            eligible: `Eligible: neither of the warnings above applies.`
        };
    }

    function safetyPill(metrics) {
        const pills = [];
        const legend = safetyLegend();
        const pill = (cls, title, text) =>
            `<span class="inline-block border ${cls} rounded px-1.5 py-0.5 text-[11px] font-semibold cursor-help" title="${escapeHtml(title)}">${text}</span>`;

        if (metrics.otHours > ROLLING_LIMIT_HOURS) {
            pills.push(pill("border-red-300 bg-red-50 text-red-800", legend.fatigue,
                `High fatigue warning <span class="font-normal tabular">(${metrics.otHours.toFixed(1)} / ${ROLLING_LIMIT_HOURS.toFixed(1)})</span>`));
        }
        if (metrics.hasRecentLeave) {
            pills.push(pill("border-amber-300 bg-amber-50 text-amber-800", legend.leave, "Recent sick leave"));
        }
        if (pills.length === 0) {
            pills.push(pill("border-green-300 bg-green-50 text-green-800", legend.eligible, "Eligible"));
        }

        if (metrics.bookedHours > 0) {
            pills.push(pill("border-blue-300 bg-blue-50 text-blue-800", legend.booked, "Future OT booked"));
        }

        return `<div class="flex flex-wrap gap-1">${pills.join("")}</div>`;
    }

    const tabs = {
        directory: { button: document.getElementById("tab-btn-directory"), view: document.getElementById("tab-directory") },
        form: { button: document.getElementById("tab-btn-form"), view: document.getElementById("tab-form") },
        history: { button: document.getElementById("tab-btn-history"), view: document.getElementById("tab-history") },
        leave: { button: document.getElementById("tab-btn-leave"), view: document.getElementById("tab-leave") },
        profiles: { button: document.getElementById("tab-btn-profiles"), view: document.getElementById("tab-profiles") },
        audit: { button: document.getElementById("tab-btn-audit"), view: document.getElementById("tab-audit") }
    };

    function currentTabName() {
        return Object.keys(tabs).find(key => !tabs[key].view.classList.contains("hidden")) || "directory";
    }

    function switchTab(target) {
        if (isStaffUser() && (target === "leave" || target === "profiles" || target === "audit")) {
            target = "directory";
        }
        Object.keys(tabs).forEach(key => {
            const isActive = key === target;
            tabs[key].button.classList.toggle("active-tab", isActive);
            tabs[key].view.classList.toggle("hidden", !isActive);
        });
    }

    Object.keys(tabs).forEach(key => {
        tabs[key].button.addEventListener("click", () => switchTab(key));
    });

    const bookingForm = document.getElementById("ot-booking-form");
    const formStaffSelect = document.getElementById("form-staff-select");
    const formDate = document.getElementById("form-date");
    const formShiftType = document.getElementById("form-shift-type");
    const formStartTime = document.getElementById("form-start-time");
    const formEndTime = document.getElementById("form-end-time");
    const formNormalStartTime = document.getElementById("form-normal-start-time");
    const formNormalEndTime = document.getElementById("form-normal-end-time");
    const formReasonCode = document.getElementById("form-reason-code");
    const formNote = document.getElementById("form-note");
    const formRosteredToggle = document.getElementById("form-rostered-toggle");
    const formFatigue = document.getElementById("form-fatigue");
    const formValidationAlerts = document.getElementById("form-validation-alerts");
    const formSubmitBtn = document.getElementById("form-submit-btn");
    const calcNormalHours = document.getElementById("calc-normal-hours");
    const calcOtDuration = document.getElementById("calc-ot-duration");
    const calcTotalHours = document.getElementById("calc-total-hours");

    function renderHeader(staffView = isStaffUser()) {
        document.getElementById("system-date-display").innerText = displayDate(todayStr());
        document.getElementById("policy-indicator").innerText =
            `${displayDate(windowStartStr())} – ${displayDate(todayStr())}`;

        const badge = document.getElementById("approval-badge");
        if (staffView) {
            badge.innerText = "";
            badge.classList.add("hidden");
            return;
        }
        const awaiting = otRequests.filter(isAwaitingSignoff).length;
        badge.innerText = awaiting;
        badge.classList.toggle("hidden", awaiting === 0);
    }

    function renderDashboard(staffView = isStaffUser()) {
        const tbody = document.getElementById("directory-tbody");
        const visibleDirectory = staffView ? DIRECTORY.filter(s => s.staffId === staffIdForUser()) : DIRECTORY;
        const rows = visibleDirectory
            .map(staff => ({ staff, metrics: getRollingMetrics(staff.staffId, otRequests, leaveRecords, todayStr(), getProfile(staff.staffId)) }))
            .sort((a, b) => b.metrics.otHours - a.metrics.otHours || a.staff.name.localeCompare(b.staff.name));

        document.getElementById("dashboard-title").innerText = staffView ? "My hours" : "Staff overtime dashboard";
        document.getElementById("dashboard-description").innerText = staffView
            ? "Your rolling overtime, booked hours, requested hours and safety status."
            : "Rolling overtime exposure per staff member, highest first. Hours count from submission, not approval — only drafts and rejections are excluded. Future approved shifts show as booked; future pending and partially approved shifts show as requested. Click a row to see that person's requests.";
        document.querySelectorAll("[data-unit-only]").forEach(el => el.classList.toggle("hidden", staffView));
        if (staffView) {
            ["tile-awaiting", "tile-reconcile"]
                .forEach(id => { document.getElementById(id).innerText = ""; });
        } else {
            document.getElementById("tile-awaiting").innerText = otRequests.filter(isAwaitingSignoff).length;
            document.getElementById("tile-reconcile").innerText = otRequests.filter(r => needsReconciling(r)).length;
        }
        const legend = safetyLegend();
        document.getElementById("safety-legend").innerHTML =
            [legend.fatigue, legend.leave, legend.booked].map(t => `<span>${escapeHtml(t)}</span>`).join("");
        document.getElementById("dashboard-window-note").innerText =
            `Worked: ${displayDate(windowStartStr())} to ${displayDate(todayStr())}. Booked and requested: up to ${displayDate(windowEndStr())}. Limit ${ROLLING_LIMIT_HOURS.toFixed(1)} hrs.`;

        tbody.innerHTML = rows.map(({ staff, metrics }) => {
            const over = metrics.otHours > ROLLING_LIMIT_HOURS;

            const forwardLine = (hours, label, dates) => hours > 0
                ? `<div class="font-normal text-slate-600 text-[11px]">(${hours.toFixed(1)} ${label} for ${dates.map(shortDate).join(", ")})</div>`
                : "";
            const forward = `${forwardLine(metrics.bookedHours, "booked", metrics.bookedDates)}${forwardLine(metrics.requestedHours, "requested", metrics.requestedDates)}`;

            return `
                <tr class="cursor-pointer hover:bg-slate-50" data-staff-id="${escapeHtml(staff.staffId)}" title="Show this person's requests">
                    <td class="px-4 py-2.5 font-semibold">${escapeHtml(staff.name)}</td>
                    <td class="px-4 py-2.5 text-slate-600">${escapeHtml(staff.role)}</td>
                    <td class="px-4 py-2.5 text-right tabular font-semibold ${over ? "text-red-700" : ""}"><div>${metrics.otHours.toFixed(1)}</div>${forward}</td>
                    <td class="px-4 py-2.5">${safetyPill(metrics)}</td>
                </tr>`;
        }).join("");

        tbody.querySelectorAll("tr[data-staff-id]").forEach(tr => {
            tr.addEventListener("click", () => showLogFor(tr.dataset.staffId, "ALL"));
        });
    }

    function showLogFor(staffId, statusFilter) {
        activeFilter = statusFilter || activeFilter;
        document.getElementById("history-filter").value = activeFilter;
        if (isStaffUser()) {
            renderLog(isStaffUser());
            switchTab("history");
            return;
        }
        activeStaffFilter = staffId || "";
        document.getElementById("history-staff-filter").value = activeStaffFilter;
        renderLog(isStaffUser());
        switchTab("history");
    }

    function isAwaitingSignoff(req) {
        return req.status === "PENDING_APPROVAL" || req.status === "PARTIALLY_APPROVED";
    }

    function signoffCell(req, staffView = isStaffUser()) {
        if (staffView) return `<span class="text-slate-400 text-[11px]">Awaiting approval</span>`;
        const lines = [
            { userId: req.approvedById, at: req.approvedAt, level: SIGNOFF_LEVELS[0] },
            { userId: req.approvedById2, at: req.approvedAt2, level: SIGNOFF_LEVELS[1] }
        ];
        return lines.map(l => {
            if (!l.userId) return `<div class="text-slate-400 text-[11px]">${l.level}: not signed</div>`;
            const signer = lookupUser(l.userId);
            return `<div class="text-[11px]"><span class="text-slate-500">${l.level}:</span> <span class="font-semibold">${escapeHtml(signer.name)}</span> <span class="text-slate-500 tabular">${displayTimestamp(l.at)}</span></div>`;
        }).join("");
    }

    function actionsCell(req) {
        const user = currentUser();
        if (!user) return `<span class="text-slate-400 text-[11px]">Select a user</span>`;
        const allowed = allowedActions(req, user);
        const buttons = [];
        const level = nextSignoffLevel(req);
        if (isAwaitingSignoff(req) && (user.levels || []).length > 0 && !allowed.includes("sign")) {
            const title = `${SIGNOFF_LEVELS[level]} needs a ${level === 0 ? "CCC / in-charge or team leader" : "team leader"}. You are signed in as ${user.role}.`;
            buttons.push(`<button disabled title="${escapeHtml(title)}" class="bg-green-600 text-white text-[11px] font-semibold rounded px-2 py-1 opacity-40 cursor-not-allowed">Sign off</button>`);
        }
        allowed.forEach(action => {
            if (action === "edit") buttons.push(`<button data-action="edit" data-id="${req.id}" class="border border-slate-300 text-slate-700 text-[11px] font-semibold rounded px-2 py-1 cursor-pointer hover:bg-slate-50">Edit</button>`);
            if (action === "sign") {
                const title = isTlOverride(req, user) ? "You gave the 1st sign-off. Giving the 2nd as well is recorded as a TL override." : `Give the ${SIGNOFF_LEVELS[level]}`;
                buttons.push(`<button data-action="sign" data-id="${req.id}" title="${escapeHtml(title)}" class="bg-green-600 text-white text-[11px] font-semibold rounded px-2 py-1 cursor-pointer hover:bg-green-700">Sign off</button>`);
            }
            if (action === "return") buttons.push(`<button data-action="return" data-id="${req.id}" class="border border-slate-300 text-slate-700 text-[11px] font-semibold rounded px-2 py-1 cursor-pointer hover:bg-slate-50">Return</button>`);
            if (action === "reject") buttons.push(`<button data-action="reject" data-id="${req.id}" class="border border-red-300 text-red-700 text-[11px] font-semibold rounded px-2 py-1 cursor-pointer hover:bg-red-50">Reject</button>`);
            if (action === "worked") buttons.push(`<button data-action="worked" data-id="${req.id}" title="Confirm this shift was worked as approved" class="bg-emerald-700 text-white text-[11px] font-semibold rounded px-2 py-1 cursor-pointer hover:bg-emerald-800">Confirm worked</button>`);
            if (action === "cancel") {
                const label = isFutureDate(req.date) ? "Cancel shift" : "Cancel shift - Not worked";
                buttons.push(`<button data-action="cancel" data-id="${req.id}" class="border border-amber-400 text-amber-800 text-[11px] font-semibold rounded px-2 py-1 cursor-pointer hover:bg-amber-50">${label}</button>`);
            }
        });
        return buttons.length === 0 ? `<span class="text-slate-400 text-[11px]">&mdash;</span>` : `<div class="flex flex-wrap gap-1">${buttons.join("")}</div>`;
    }

    function sortRows(rows) {
        if (!logSort.key) return rows;
        const cmp = logSort.key === "date"
            ? (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
            : (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || a.date.localeCompare(b.date);
        return rows.slice().sort((a, b) => cmp(a, b) * logSort.dir);
    }

    function renderSortArrows() {
        document.querySelectorAll(".log-sort").forEach(btn => {
            const on = btn.dataset.sort === logSort.key;
            btn.querySelector(".sort-arrow").textContent = on ? (logSort.dir === 1 ? "▲" : "▼") : "";
            btn.classList.toggle("text-slate-800", on);
        });
    }

    function matchesStatusFilter(req) {
        if (activeFilter === "ALL") return true;
        if (activeFilter === "ACTIVE") return !END_STATES.includes(req.status);
        if (activeFilter === "AWAITING") return isAwaitingSignoff(req);
        if (activeFilter === "RECONCILE") return needsReconciling(req);
        return req.status === activeFilter;
    }

    function renderLog(staffView = isStaffUser()) {
        const tbody = document.getElementById("history-tbody");
        const rows = sortRows(otRequests.filter(req =>
            staffView
                ? req.staffId === staffIdForUser() && matchesStatusFilter(req)
                : (!activeStaffFilter || req.staffId === activeStaffFilter) && matchesStatusFilter(req)
        ));
        document.getElementById("history-heading").innerText = staffView ? "My requests" : "Request log";
        document.getElementById("history-description").innerText = staffView ? "Your overtime requests and their status." : "Requests with their status and sign-off record. Shows active requests by default; ended ones — worked, not worked, cancelled, rejected — are behind the status filter. Filter to awaiting sign-off for the approval queue.";
        const staffFilterWrap = document.getElementById("history-staff-filter-wrap");
        staffFilterWrap.classList.toggle("hidden", staffView);
        document.querySelectorAll("[data-staff-only-hide]").forEach(el => el.classList.toggle("hidden", staffView));
        renderSortArrows();

        if (rows.length === 0) {
            tbody.innerHTML = `<tr><td colspan="8" class="px-4 py-6 text-center text-slate-500">No requests match this filter. Ended requests (worked, not worked, cancelled, rejected) are under <strong>All requests</strong> or their own status.</td></tr>`;
            return;
        }

        tbody.innerHTML = rows.map(req => {
            const staff = lookupStaff(req.staffId);
            const fatigue = req.fatigueAllowanceFlag
                ? `<span class="inline-block border border-purple-300 bg-purple-50 text-purple-800 rounded px-1 py-0.5 text-[10px] font-semibold ml-1">Fatigue allowance</span>`
                : "";
            const noteHtml = req.note
                ? `<div class="text-[11px] text-slate-500 max-w-xs">${escapeHtml(req.note)}</div>`
                : "";
            const commentsHtml = requestComments.filter(c => c.requestId === req.id).map(c =>
                `<div class="text-[11px] text-amber-800 mt-0.5">${escapeHtml(lookupUser(c.actorId).name)}: ${escapeHtml(c.text)}</div>`
            ).join("");
            const log = auditEvents.filter(ev => ev.entityId === req.id);
            const changeLogHtml = log.length === 0 ? "" : `
                <details class="mt-1">
                    <summary class="text-[11px] text-slate-500 cursor-pointer">Change log (${log.length})</summary>
                    ${log.map(c => `
                        <div class="text-[11px] text-slate-600 mt-0.5 pl-2 border-l border-slate-200">
                            <span class="tabular">${displayTimestamp(c.timestamp)}</span> &middot;
                            <span class="font-semibold">${escapeHtml(lookupUser(c.actorId).name)}</span>: ${escapeHtml(c.detail)}
                        </div>`).join("")}
                </details>`;

            return `
                <tr class="align-top">
                    <td class="px-4 py-2.5 font-semibold tabular">${escapeHtml(req.id)}</td>
                    <td class="px-4 py-2.5">${escapeHtml(staff.name)}</td>
                    <td class="px-4 py-2.5">
                        <div class="tabular">${displayDate(req.date)}</div>
                        <div class="text-[11px] text-slate-500 tabular">${escapeHtml(req.shiftType)} &middot; ${escapeHtml(req.startTime)}–${escapeHtml(req.endTime)}</div>
                    </td>
                    <td class="px-4 py-2.5 text-right tabular font-semibold">${otHours(req).toFixed(1)}</td>
                    <td class="px-4 py-2.5">
                        <div>${REASON_LABELS[req.reasonCode] || escapeHtml(req.reasonCode)}${fatigue}</div>
                        ${noteHtml}
                        ${commentsHtml}
                        ${changeLogHtml}
                    </td>
                    <td class="px-4 py-2.5">${statusPill(req.status)}</td>
                    <td data-staff-only-hide class="px-4 py-2.5">${signoffCell(req, staffView)}</td>
                    <td class="px-4 py-2.5">${actionsCell(req)}</td>
                </tr>`;
        }).join("");

        tbody.querySelectorAll("button[data-action]").forEach(btn => {
            btn.addEventListener("click", () => handleLogAction(btn.dataset.action, btn.dataset.id));
        });
    }

    function renderLeave() {
        const tbody = document.getElementById("leave-tbody");
        if (leaveRecords.length === 0) {
            tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-6 text-center text-slate-500">No leave recorded.</td></tr>`;
            return;
        }
        tbody.innerHTML = leaveRecords.map(lv => {
            const staff = lookupStaff(lv.staffId);
            const counts = (lv.leaveType === "Sick" || lv.leaveType === "Emergent") && isInWindow(lv.leaveDate);
            return `
                <tr>
                    <td class="px-4 py-2.5 font-semibold">${escapeHtml(staff.name)}</td>
                    <td class="px-4 py-2.5 tabular">${displayDate(lv.leaveDate)}</td>
                    <td class="px-4 py-2.5">${escapeHtml(lv.leaveType)}</td>
                    <td class="px-4 py-2.5 text-[11px] ${counts ? "text-amber-800 font-semibold" : "text-slate-400"}">${counts ? "Triggers warning" : "—"}</td>
                    <td class="px-4 py-2.5 text-right">
                        <button data-leave-id="${lv.id}" class="border border-red-300 text-red-700 text-[11px] font-semibold rounded px-2 py-1 cursor-pointer hover:bg-red-50">Remove</button>
                    </td>
                </tr>`;
        }).join("");

        tbody.querySelectorAll("button[data-leave-id]").forEach(btn => {
            btn.addEventListener("click", () => {
                const removed = leaveRecords.find(l => l.id === btn.dataset.leaveId);
                store.removeLeave(btn.dataset.leaveId);
                if (removed) {
                    recordAudit("Leave record", removed.id, "Leave removed",
                        `${lookupStaff(removed.staffId).name} — ${removed.leaveType} leave on ${displayDate(removed.leaveDate)} removed.`);
                }
                render();
            });
        });
    }

    function renderAudit() {
        const tbody = document.getElementById("audit-tbody");

        if (auditEvents.length === 0) {
            tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-6 text-center text-slate-500">No changes recorded yet. Entries appear here as requests and leave records are changed.</td></tr>`;
            return;
        }

        tbody.innerHTML = auditEvents.slice().reverse().map(ev => `
            <tr class="align-top">
                <td class="px-4 py-2.5 tabular whitespace-nowrap text-slate-600">${escapeHtml(displayTimestamp(ev.timestamp))}</td>
                <td class="px-4 py-2.5 font-semibold whitespace-nowrap">${escapeHtml(ev.action)}</td>
                <td class="px-4 py-2.5">
                    <div class="tabular font-semibold">${escapeHtml(ev.entityId)}</div>
                    <div class="text-[11px] text-slate-500">${escapeHtml(ev.entity)}</div>
                </td>
                <td class="px-4 py-2.5 text-slate-700">${escapeHtml(ev.detail)}</td>
                <td class="px-4 py-2.5 text-slate-600 whitespace-nowrap">${escapeHtml(lookupUser(ev.actorId).name)}</td>
            </tr>`).join("");
    }

    function populateUserPicker() {
        const picker = document.getElementById("current-user");
        const option = u => `<option value="${escapeHtml(u.userId)}">${escapeHtml(u.name)} — ${escapeHtml(u.role)}</option>`;
        const group = (label, users) => `<optgroup label="${escapeHtml(label)}">${users.map(option).join("")}</optgroup>`;
        picker.innerHTML = '<option value="">Select a user</option>'
            + group("CCC / in-charge", SIGNERS.filter(u => u.role === "CCC / in-charge"))
            + group("Team leader", SIGNERS.filter(u => u.role === "Team leader"))
            + group("Staff", STAFF_USERS);
        const storedUserId = localStorage.getItem("ot_current_user");
        picker.value = storedUserId === null ? SIGNERS[0].userId : storedUserId;
        if (!currentUser()) picker.value = "";
        picker.addEventListener("change", () => {
            localStorage.setItem("ot_current_user", picker.value);
            editingRequestId = null;
            applyAccessView(isStaffUser());
            if (isStaffUser()) switchTab("directory");
            resetForm();
            render();
        });
    }

    function populateStaffSelects() {
        const options = ['<option value="">Select staff member</option>']
            .concat(DIRECTORY.map(s => `<option value="${s.staffId}">${escapeHtml(s.name)} — ${escapeHtml(s.role)}</option>`))
            .join("");
        formStaffSelect.innerHTML = options;
        document.getElementById("leave-staff-select").innerHTML = options;
        document.getElementById("history-staff-filter").innerHTML =
            ['<option value="">All staff</option>']
                .concat(DIRECTORY.map(s => `<option value="${s.staffId}">${escapeHtml(s.name)}</option>`))
                .join("");
    }

    function clamp(value) { return Math.min(0.9, Math.max(0.1, Math.round(value * 10) / 10)); }

    function renderProfiles() {
        const tbody = document.getElementById("profiles-tbody");
        tbody.innerHTML = DIRECTORY.map(staff => {
            const p = getProfile(staff.staffId);
            const hrs = contractedHours(p);
            return `<tr><td class="px-4 py-2.5 font-semibold">${escapeHtml(staff.name)}</td><td class="px-4 py-2.5">${escapeHtml(staff.role)}</td><td class="px-4 py-2.5"><select data-profile="${staff.staffId}" data-field="stream" class="border rounded p-1"><option ${p.stream === "CN" ? "selected" : ""}>CN</option><option ${p.stream === "HP" ? "selected" : ""}>HP</option></select></td><td class="px-4 py-2.5"><select data-profile="${staff.staffId}" data-field="employment" class="border rounded p-1"><option value="CASUAL" ${p.employment === "CASUAL" ? "selected" : ""}>Casual</option><option value="FULL_TIME" ${p.employment === "FULL_TIME" ? "selected" : ""}>Full-time</option><option value="PART_TIME" ${p.employment === "PART_TIME" ? "selected" : ""}>Part-time</option></select></td><td class="px-4 py-2.5">${p.employment === "PART_TIME" ? `<input data-profile="${staff.staffId}" data-field="fte" type="number" step="0.1" min="0.1" max="0.9" value="${p.fte ?? "0.8"}" class="w-20 border rounded p-1">` : (p.employment === "FULL_TIME" ? "1.0" : "—")}</td><td class="px-4 py-2.5">${hrs ? hrs.toFixed(1) : "—"}</td></tr>`;
        }).join("");
        tbody.querySelectorAll("[data-profile]").forEach(el => el.addEventListener("change", () => {
            if (!currentUser()) return;
            let p = getProfile(el.dataset.profile);
            if (!profiles.some(x => x.staffId === el.dataset.profile)) { p = { ...p, staffId: el.dataset.profile }; }
            const oldEmployment = p.employment;
            const oldFte = p.fte;
            if (el.dataset.field === "stream") p.stream = el.value;
            if (el.dataset.field === "employment") {
                p.employment = el.value;
                p.fte = el.value === "CASUAL" ? null : el.value === "FULL_TIME" ? 1
                    : (Number.isFinite(p.fte) ? clamp(p.fte) : 0.8);
            }
            if (el.dataset.field === "fte") {
                if (el.value === "") return;
                const value = Number(el.value);
                if (!Number.isFinite(value)) return;
                p.fte = clamp(value);
            }
            if (p.employment === "PART_TIME" && !Number.isFinite(p.fte)) return;
            store.upsertProfile(p);
            const oldFteDisplay = Number.isFinite(oldFte) ? oldFte : oldEmployment === "FULL_TIME" ? 1 : oldFte ?? "—";
            const oldValue = `${oldEmployment}, FTE ${oldFteDisplay}`;
            const newValue = `${p.employment}, FTE ${p.fte ?? "—"}`;
            recordAudit("Staff profile", p.staffId, "Profile updated", `${lookupStaff(p.staffId).name} — ${oldValue} → ${newValue}.`);
            render();
        }));
    }

    function applyAccessView(staffView = isStaffUser()) {
        document.getElementById("tab-btn-directory").innerText = staffView ? "My hours" : "Staff overtime dashboard";
        document.getElementById("tab-btn-history").childNodes[0].textContent = staffView ? "My requests" : "Request log";
        document.getElementById("tab-btn-leave").classList.toggle("hidden", staffView);
        document.getElementById("tab-btn-profiles").classList.toggle("hidden", staffView);
        document.getElementById("tab-btn-audit").classList.toggle("hidden", staffView);
        if (staffView) {
            formStaffSelect.value = staffIdForUser();
            formStaffSelect.disabled = true;
            if (["leave", "profiles", "audit"].includes(currentTabName())) switchTab("directory");
        } else {
            formStaffSelect.disabled = false;
        }
    }

    function render() {
        const staffView = isStaffUser();
        applyAccessView(staffView);
        if (!staffView) {
            renderProfiles();
            renderLeave();
            renderAudit();
        }
        renderHeader(staffView);
        renderDashboard(staffView);
        renderLog(staffView);
    }

    function isRosteredOnForm() {
        return formRosteredToggle.checked;
    }

    function readForm() {
        const rostered = isRosteredOnForm();
        const normalStartTime = rostered ? formNormalStartTime.value : "";
        const normalEndTime = rostered ? formNormalEndTime.value : "";
        const date = formDate.value || todayStr();
        return {
            staffId: formStaffSelect.value,
            date,
            shiftType: formShiftType.value,
            requestKind: inferKind(date, normalStartTime, normalEndTime, formStartTime.value, formEndTime.value),
            startTime: formStartTime.value,
            endTime: formEndTime.value,
            normalStartTime,
            normalEndTime,
            reasonCode: formReasonCode.value,
            note: formNote.value.trim(),
            fatigueAllowanceFlag: formFatigue.value === "yes"
        };
    }

    function fillForm(req) {
        formStaffSelect.value = req.staffId;
        formRosteredToggle.checked = (req.requestKind || "LATE_FINISH") !== "EXTRA_SHIFT";
        updateRosteredVisibility();
        formDate.value = req.date;
        formShiftType.value = req.shiftType;
        formStartTime.value = req.startTime;
        formEndTime.value = req.endTime;
        formNormalStartTime.value = req.normalStartTime || "07:30";
        formNormalEndTime.value = req.normalEndTime || "15:30";
        formReasonCode.value = req.reasonCode;
        formNote.value = req.note || "";
        formFatigue.value = req.fatigueAllowanceFlag ? "yes" : "no";
        document.getElementById("form-heading").innerText = `Editing ${req.id}`;
        formSubmitBtn.innerText = "Resubmit request";
    }

    function alertBox(kind, title, detail) {
        const cls = kind === "block"
            ? "p-2.5 bg-red-50 border border-red-200 rounded text-red-900"
            : "p-2.5 bg-amber-50 border border-amber-200 rounded text-amber-900";
        return `<div class="${cls}">
                <strong>${title}</strong><p class="mt-0.5">${detail}</p>
            </div>`;
    }

    function recalcAndValidate() {
        const fields = readForm();
        const rostered = isRosteredOnForm();
        const normalDuration = hoursBetween(fields.normalStartTime, fields.normalEndTime);
        const otDuration = hoursBetween(fields.startTime, fields.endTime);
        calcNormalHours.innerText = `${normalDuration.toFixed(1)} hrs`;
        calcOtDuration.innerText = `${otDuration.toFixed(1)} hrs`;
        calcTotalHours.innerText = `${(normalDuration + otDuration).toFixed(1)} hrs`;
        const others = otRequests.filter(r => r.id !== editingRequestId);
        const profile = fields.staffId ? getProfile(fields.staffId) : null;
        const items = validateCandidate({
            ...fields,
            id: editingRequestId || "__new__",
            rostered,
            status: "PENDING_APPROVAL"
        }, others, leaveRecords, profile, todayStr());
        formValidationAlerts.innerHTML = items.map(i => alertBox(i.level, i.title, i.detail)).join("");
        formValidationAlerts.classList.toggle("hidden", items.length === 0);
        const blocked = items.some(i => i.level === "block");
        formSubmitBtn.disabled = blocked;
        formSubmitBtn.classList.toggle("opacity-50", blocked);
        formSubmitBtn.classList.toggle("cursor-not-allowed", blocked);
    }

    function updateRosteredVisibility() {
        const on = isRosteredOnForm();
        document.getElementById("form-rostered-fieldset").classList.toggle("hidden", !on);
        document.getElementById("form-total-hours-row").classList.toggle("hidden", !on);
        formNormalStartTime.disabled = !on;
        formNormalEndTime.disabled = !on;
    }
    [formStaffSelect, formDate, formStartTime, formEndTime, formNormalStartTime, formNormalEndTime, formFatigue, formRosteredToggle]
        .forEach(el => el.addEventListener("change", () => { updateRosteredVisibility(); recalcAndValidate(); }));

    function recordAudit(entity, entityId, action, detail, extra) {
        const user = currentUser();
        if (!user) return;
        extra = extra || {};
        store.appendAudit({ id: newId("A", auditEvents.map(ev => ev.id)), timestamp: new Date().toISOString(), actorId: user.userId, entity, entityId, action, fromStatus: extra.fromStatus || "", toStatus: extra.toStatus || "", reason: extra.reason || "", detail });
    }

    function logChange(req, text, action, fromStatus, toStatus, reason) {
        const user = currentUser();
        if (!user) return;
        store.upsertRequest(req);
        recordAudit("Overtime request", req.id, action, text, { fromStatus: fromStatus || "", toStatus: toStatus || "", reason: reason || "" });
    }

    function transition(req, newStatus, logText, auditAction, reason) {
        const fromStatus = req.status;
        req.status = newStatus;
        if (newStatus === "DRAFT" || newStatus === "PENDING_APPROVAL" || newStatus === "REJECTED") {
            req.approvedById = "";
            req.approvedAt = "";
            req.approvedById2 = "";
            req.approvedAt2 = "";
            req.tlOverride = false;
        }
        logChange(req, logText, auditAction, fromStatus, newStatus, reason);
        render();
    }

    function resetIfEditing(req) {
        if (editingRequestId === req.id) resetForm();
    }

    bookingForm.addEventListener("submit", e => {
        e.preventDefault();

        if (formSubmitBtn.disabled) return;
        if (!formFatigue.value || !currentUser()) return;

        const fields = readForm();

        if (isStaffUser()) fields.staffId = staffIdForUser();

        if (editingRequestId) {
            const req = otRequests.find(r => r.id === editingRequestId);
            if (!req) return;
            if (isStaffUser() && req.staffId !== staffIdForUser()) return;
            if (req.status !== "DRAFT") return;
            const changed = Object.keys(fields).filter(k => req[k] !== fields[k]);
            Object.assign(req, fields);
            const logText = changed.length
                ? `Resubmitted after edit. Changed: ${changed.join(", ")}.`
                : "Resubmitted without changes.";
            transition(req, "PENDING_APPROVAL", logText, "Resubmitted");
        } else {
            const user = currentUser();
            const now = new Date().toISOString();
            const status = createStatus(user);
            const createSignoff = status !== "PENDING_APPROVAL";
            const tlCreate = status === "APPROVED";
            const req = Object.assign({
                id: newId("REQ", otRequests.map(existing => existing.id)),
                createdAt: now
            }, fields, {
                status,
                approvedById: createSignoff ? user.userId : "", approvedAt: createSignoff ? now : "",
                approvedById2: tlCreate ? user.userId : "", approvedAt2: tlCreate ? now : "",
                tlOverride: false
            });
            logChange(req, "Request created.", "Created", "", status);
            if (createSignoff) logChange(req, `1st sign-off given by ${user.name} (${user.role}).`, "Signed off", "PENDING_APPROVAL", "PARTIALLY_APPROVED");
            if (tlCreate) logChange(req, `2nd sign-off given by ${user.name} (${user.role}).`, "Signed off", "PARTIALLY_APPROVED", "APPROVED");
        }

        resetForm();
        render();
        switchTab("history");
    });

    function resetForm() {
        bookingForm.reset();
        formRosteredToggle.checked = true;
        formFatigue.value = "";
        updateRosteredVisibility();
        formDate.value = todayStr();
        if (isStaffUser()) {
            formStaffSelect.value = staffIdForUser();
            formStaffSelect.disabled = true;
        }
        editingRequestId = null;
        document.getElementById("form-heading").innerText = "New overtime request";
        formSubmitBtn.innerText = "Submit overtime request";
        formValidationAlerts.classList.add("hidden");
        recalcAndValidate();
    }

    document.getElementById("form-cancel-btn").addEventListener("click", () => {
        resetForm();
        switchTab("directory");
    });

    function handleLogAction(action, id) {
        const req = otRequests.find(r => r.id === id);
        if (!req) return;
        if (!allowedActions(req, currentUser()).includes(action)) return;

        if (action === "edit") {
            editingRequestId = id;
            fillForm(req);
            recalcAndValidate();
            switchTab("form");
            return;
        }

        const staff = lookupStaff(req.staffId);
        const summary = `${req.id} — ${staff.name}, ${displayDate(req.date)}, ${req.startTime}–${req.endTime} (${otHours(req).toFixed(1)} hrs).`;

        if (action === "cancel") {
            const datePassed = !isFutureDate(req.date);
            openActionDialog({
                title: datePassed ? "Record this shift as not worked" : "Cancel this shift",
                summary,
                note: "Sign-offs already recorded are kept. Your reason is written to the request's change log.",
                label: "Reason",
                multiline: true,
                placeholder: datePassed
                    ? "Why was this shift not worked?"
                    : "Why is this shift being called off?",
                warning: datePassed ? {
                    title: req.date === todayStr()
                        ? "This shift is dated today."
                        : "This shift date has already passed.",
                    text: "The shift may already have been worked. Check before recording this. If it counted toward this person's rolling overtime hours, this takes those hours back out."
                } : undefined,
                submitLabel: datePassed ? "Cancel shift - Not worked" : "Cancel shift",
                submitClass: "bg-amber-600 hover:bg-amber-700",
                onSubmit: text => {
                    const newStatus = cancelEndState(req, todayStr());
                    const logText = newStatus === "CANCELLED"
                        ? `Shift cancelled. Reason: ${text}`
                        : `Shift recorded as not worked. Reason: ${text}`;
                    const auditAction = newStatus === "CANCELLED" ? "Cancelled" : "Not worked";
                    transition(req, newStatus, logText, auditAction, text);
                    resetIfEditing(req);
                }
            });
            return;
        }

        if (action === "worked") {
            openActionDialog({
                title: "Confirm this shift was worked",
                summary,
                note: "Records the shift as worked as approved. It keeps counting toward rolling hours and can no longer be cancelled.",
                label: "Note (optional)",
                multiline: true,
                optional: true,
                submitLabel: "Confirm worked",
                submitClass: "bg-emerald-700 hover:bg-emerald-800",
                onSubmit: text => {
                    transition(
                        req,
                        "WORKED",
                        text ? `Shift confirmed as worked. ${text}` : "Shift confirmed as worked.",
                        "Worked",
                        text
                    );
                    resetIfEditing(req);
                }
            });
            return;
        }

        if (action === "sign") {
            const user = currentUser();
            const level = nextSignoffLevel(req);
            const override = isTlOverride(req, user);
            openActionDialog({
                title: override ? "Give the 2nd sign-off as a TL override" : `Give the ${SIGNOFF_LEVELS[level]}`,
                summary,
                note: (level === 0
                    ? "First of two sign-offs. A team leader gives the second."
                    : override
                        ? `You already gave the ${SIGNOFF_LEVELS[0]} on this request. Giving the ${SIGNOFF_LEVELS[1]} too is allowed for a team leader when no other signer is available, and is recorded as a TL override in the change log and audit trail.`
                        : `Second and final sign-off. The ${SIGNOFF_LEVELS[0]} by ${lookupUser(req.approvedById).name} is already recorded.`)
                    + ` This records ${user.name} as the signer.`,
                noField: true,
                submitLabel: override ? `Sign off as ${user.name} (TL override)` : `Sign off as ${user.name}`,
                submitClass: override ? "bg-purple-700 hover:bg-purple-800" : "bg-green-700 hover:bg-green-800",
                onSubmit: () => {
                    const name = user.name;
                    if (level === 0) {
                        req.approvedById = user.userId;
                        req.approvedAt = new Date().toISOString();
                    } else {
                        req.approvedById2 = user.userId;
                        req.approvedAt2 = new Date().toISOString();
                        if (override) req.tlOverride = true;
                    }
                    const logText = override
                        ? `${SIGNOFF_LEVELS[level]} given by ${name} (${user.role}). TL override: the same team leader gave both sign-offs.`
                        : `${SIGNOFF_LEVELS[level]} given by ${name} (${user.role}).`;
                    transition(req, level === 0 ? "PARTIALLY_APPROVED" : "APPROVED", logText, "Signed off");
                    resetIfEditing(req);
                }
            });
            return;
        }

        if (action === "return" || action === "reject") {
            const isReject = action === "reject";
            openActionDialog({
                title: isReject ? "Reject this request" : "Return this request for changes",
                summary,
                note: isReject
                    ? "The request ends here. Any sign-offs are cleared and the hours stop counting."
                    : "The request goes back to draft for the requester to fix and resubmit. Any sign-offs are cleared.",
                label: isReject ? "Reason for rejection" : "Feedback for the requester",
                multiline: true,
                submitLabel: isReject ? "Reject request" : "Return to draft",
                submitClass: isReject ? "bg-red-700 hover:bg-red-800" : "bg-amber-600 hover:bg-amber-700",
                onSubmit: text => {
                    store.addComment({ id: newId("C", requestComments.map(c => c.id)), requestId: req.id, actorId: currentUser().userId, at: new Date().toISOString(), text });
                    transition(
                        req,
                        isReject ? "REJECTED" : "DRAFT",
                        isReject ? "Rejected. Sign-offs cleared." : "Returned to draft for changes. Sign-offs cleared.",
                        isReject ? "Rejected" : "Returned to draft",
                        text
                    );
                    resetIfEditing(req);
                }
            });
        }
    }

    const actionDialog = document.getElementById("action-dialog");
    const actionForm = document.getElementById("action-form");
    const actionTitle = document.getElementById("action-dialog-title");
    const actionSummary = document.getElementById("action-dialog-summary");
    const actionNote = document.getElementById("action-dialog-note");
    const actionLabel = document.getElementById("action-label");
    const actionInput = document.getElementById("action-input");
    const actionTextarea = document.getElementById("action-textarea");
    const actionError = document.getElementById("action-error");
    const actionSubmitBtn = document.getElementById("action-submit-btn");
    const actionWarning = document.getElementById("action-warning");
    const actionWarningTitle = document.getElementById("action-warning-title");
    const actionWarningText = document.getElementById("action-warning-text");
    let actionOnSubmit = null;
    let actionField = actionInput;

    let actionNoField = false;

    let actionOptional = false;

    function openActionDialog({ title, summary, note, label, multiline, noField, optional, placeholder, warning, submitLabel, submitClass, onSubmit }) {
        actionOptional = !!optional;
        actionTitle.innerText = title;
        actionSummary.innerText = summary;
        actionNote.innerText = note || "";
        actionNoField = !!noField;
        actionLabel.innerText = label || "";
        actionLabel.parentElement.classList.toggle("hidden", actionNoField);
        actionField = multiline ? actionTextarea : actionInput;
        actionInput.placeholder = "";
        actionTextarea.placeholder = "";
        if (placeholder && !actionNoField) actionField.placeholder = placeholder;
        if (warning) {
            actionWarningTitle.innerText = warning.title;
            actionWarningText.innerText = warning.text;
            actionWarning.classList.remove("hidden");
        } else {
            actionWarning.classList.add("hidden");
        }
        actionInput.classList.toggle("hidden", multiline || actionNoField);
        actionTextarea.classList.toggle("hidden", !multiline || actionNoField);
        actionInput.value = "";
        actionTextarea.value = "";
        actionError.classList.add("hidden");
        actionSubmitBtn.innerText = submitLabel;
        actionSubmitBtn.className = `${submitClass} text-white text-sm font-semibold rounded px-4 py-2 cursor-pointer`;
        actionOnSubmit = onSubmit;
        actionDialog.showModal();
        if (actionNoField) actionSubmitBtn.focus(); else actionField.focus();
    }

    document.getElementById("action-dialog-close").addEventListener("click", () => actionDialog.close());
    actionDialog.addEventListener("close", () => { actionOnSubmit = null; });

    actionForm.addEventListener("submit", e => {
        const value = actionNoField ? "" : actionField.value.trim();
        if (!value && !actionNoField && !actionOptional) {
            e.preventDefault();
            actionError.classList.remove("hidden");
            actionField.focus();
            return;
        }
        const fn = actionOnSubmit;
        actionOnSubmit = null;
        if (fn) fn(value);
    });

    document.getElementById("history-filter").addEventListener("change", e => {
        activeFilter = e.target.value;
        renderLog(isStaffUser());
    });

    document.querySelectorAll(".log-sort").forEach(btn => {
        btn.addEventListener("click", () => {
            const key = btn.dataset.sort;
            if (logSort.key !== key) logSort = { key, dir: 1 };
            else if (logSort.dir === 1) logSort.dir = -1;
            else logSort = { key: null, dir: 1 };
            renderLog(isStaffUser());
        });
    });

    document.getElementById("history-staff-filter").addEventListener("change", e => {
        activeStaffFilter = e.target.value;
        renderLog(isStaffUser());
    });

    document.getElementById("tile-awaiting-btn").addEventListener("click", () => showLogFor("", "AWAITING"));
    document.getElementById("tile-reconcile-btn").addEventListener("click", () => showLogFor("", "RECONCILE"));


    document.getElementById("leave-form").addEventListener("submit", e => {
        e.preventDefault();
        if (isStaffUser() || !currentUser()) return;
        const record = {
            id: newId("L", leaveRecords.map(existing => existing.id)),
            staffId: document.getElementById("leave-staff-select").value,
            leaveDate: document.getElementById("leave-date").value,
            leaveType: document.getElementById("leave-type").value
        };
        store.addLeave(record);
        recordAudit("Leave record", record.id, "Leave recorded",
            `${lookupStaff(record.staffId).name} — ${record.leaveType} leave on ${displayDate(record.leaveDate)}.`);
        e.target.reset();
        render();
    });

    document.getElementById("reset-system-btn").addEventListener("click", () => {
        if (confirm("Clear all local data, including the audit trail, and reload the seed dataset?")) {
            localStorage.clear();
            window.location.reload();
        }
    });

    populateUserPicker();
    populateStaffSelects();
    resetForm();
    render();
});
