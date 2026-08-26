// Synthetic mental-health triage unit. Offset 0 is today; positive is past.
function seedTimestamp(daysAgo, hhmm, today = new Date()) {
    const [h, m] = hhmm.split(":").map(Number);
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
}

function seedDate(daysAgo, today = new Date()) {
    const d = new Date(today);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - daysAgo);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

function seedWeekDate(mondayOffset, today = new Date()) {
    const d = new Date(today);
    d.setHours(0, 0, 0, 0);
    const dow = d.getDay();
    d.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1) + mondayOffset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function displaySeedDate(daysAgo, today = new Date()) {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    return d.toLocaleDateString("en-AU", { day: "2-digit", month: "short", year: "numeric" });
}

function buildSeed(today = new Date()) {
    today = new Date(today);

function req({ daysAgo = 0, date, ...fields }) {
    const extra = (fields.requestKind || "LATE_FINISH") === "EXTRA_SHIFT";
    const kindDefaults = extra
        ? { requestKind: "EXTRA_SHIFT", shiftType: "Extra", startTime: "07:30", endTime: "15:30", normalStartTime: "", normalEndTime: "" }
        : { requestKind: "LATE_FINISH", shiftType: "AM", startTime: "15:30", endTime: "22:00", normalStartTime: "07:30", normalEndTime: "15:30" };
    return {
        reasonCode: "BPF",
        note: "",
        fatigueAllowanceFlag: false,
        approvedById: "",
        approvedAt: "",
        approvedById2: "",
        approvedAt2: "",
        tlOverride: false,
        ...kindDefaults,
        ...fields,
        date: date || fields.date || seedDate(daysAgo, today),
        createdAt: fields.createdAt || seedTimestamp(daysAgo, "12:00", today),
        seed: true
    };
}

function signerId(name) {
    return [...SIGNERS, ...STAFF_USERS].find(u => u.name === name)?.userId || "";
}

function bothSignoffs(daysAgo, ccc = "Marcus Brody", tl = "Clara Higgins") {
    return {
        approvedById: signerId(ccc),
        approvedAt: seedTimestamp(daysAgo, "08:30", today),
        approvedById2: signerId(tl),
        approvedAt2: seedTimestamp(Math.max(0, daysAgo - 1), "14:15", today)
    };
}

const SIGNERS = [
    { userId: "U001", name: "Marcus Brody", role: "CCC / in-charge", levels: [0] },
    { userId: "U002", name: "Sarah Connor", role: "CCC / in-charge", levels: [0] },
    { userId: "U003", name: "Clara Higgins", role: "Team leader", levels: [0, 1] },
    { userId: "U004", name: "Nadia Okafor", role: "Team leader", levels: [0, 1] }
];

const DEFAULT_PROFILES = [
    { staffId: "S001", stream: "CN", employment: "PART_TIME", fte: 0.8 },
    { staffId: "S002", stream: "CN", employment: "FULL_TIME", fte: 1.0 },
    { staffId: "S003", stream: "CN", employment: "FULL_TIME", fte: 1.0 },
    { staffId: "S004", stream: "CN", employment: "PART_TIME", fte: 0.6 },
    { staffId: "S005", stream: "HP", employment: "PART_TIME", fte: 0.8 },
    { staffId: "S006", stream: "CN", employment: "FULL_TIME", fte: 1.0 },
    { staffId: "S007", stream: "HP", employment: "PART_TIME", fte: 0.8 },
    { staffId: "S008", stream: "CN", employment: "CASUAL", fte: null },
    { staffId: "S009", stream: "CN", employment: "FULL_TIME", fte: 1.0 },
    { staffId: "S010", stream: "CN", employment: "FULL_TIME", fte: 1.0 }
];

DEFAULT_PROFILES.forEach(p => { p.seed = true; });

const DIRECTORY = [
    { staffId: "S001", name: "Sarah Jenkins", role: "Clinical Nurse (CN)" },
    { staffId: "S002", name: "Michael Chang", role: "Clinical Nurse Consultant (CNC)" },
    { staffId: "S003", name: "Emily Rodriguez", role: "Team Leader (TL)" },
    { staffId: "S004", name: "David Kim", role: "Clinical Nurse (CN)" },
    { staffId: "S005", name: "Amanda Smith", role: "Health Practitioner Level 3 (HP3)" },
    { staffId: "S006", name: "James Wilson", role: "Clinical Nurse (CN)" },
    { staffId: "S007", name: "Priya Patel", role: "Health Practitioner Level 4 (HP4)" },
    { staffId: "S008", name: "Marcus Vance", role: "Nurse Practitioner (NP)" },
    { staffId: "S009", name: "Elena Rostova", role: "Team Leader (TL)" },
    { staffId: "S010", name: "Tom Baker", role: "Clinical Care Coordinator (CCC)" }
];

const STAFF_USERS = DIRECTORY.map(s => ({ userId: s.staffId, name: s.name, role: "Staff", levels: [], staffId: s.staffId }));

const DEFAULT_LEAVE = [
    { id: "L001", staffId: "S001", leaveDate: seedDate(2, today), leaveType: "Sick" },
    { id: "L002", staffId: "S004", leaveDate: seedDate(2, today), leaveType: "Sick" },
    { id: "L003", staffId: "S007", leaveDate: seedDate(7, today), leaveType: "Emergent" },
    { id: "L004", staffId: "S002", leaveDate: seedDate(4, today), leaveType: "Planned" },
    { id: "L005", staffId: "S006", leaveDate: seedDate(35, today), leaveType: "Sick" },
    { id: "L007", staffId: "S008", leaveDate: seedDate(3, today), leaveType: "Sick" }
];

DEFAULT_LEAVE.forEach(l => { l.seed = true; });

const DEFAULT_REQUESTS = [

    // Sarah Jenkins — 19.0 hrs worked plus a staff-raised pending request.
    // High fatigue warning and recent sick leave both show.
    req({
        id: "REQ001", staffId: "S001", daysAgo: 12, shiftType: "Night",
        startTime: "07:30", endTime: "13:30", normalStartTime: "21:30", normalEndTime: "07:30",
        reasonCode: "BPF", note: "Sustained high-acuity presentations overnight. Casual mental health pool exhausted.",
        fatigueAllowanceFlag: true, status: "WORKED",
        ...bothSignoffs(12)
    }),
    req({
        id: "REQ002", staffId: "S001", daysAgo: 8,
        reasonCode: "BPF", note: "Unplanned 1:1 specialling for a consumer assessed at high risk of self-harm.",
        status: "WORKED",
        ...bothSignoffs(8)
    }),
    req({
        id: "REQ003", staffId: "S001", daysAgo: 3,
        reasonCode: "EMERGENT_LEAVE", note: "Held over after a same-day sick call on the incoming PM triage line.",
        status: "WORKED",
        ...bothSignoffs(3, "Sarah Connor")
    }),
    req({
        id: "REQ004", staffId: "S001", daysAgo: 0, endTime: "19:30",
        reasonCode: "BPF", note: "Continuous observation required this evening for a consumer at high absconding risk.",
        status: "PENDING_APPROVAL"
    }),

    // Michael Chang — 2.0 hrs completed plus 4.0 requested two days out.
    // Eligible. Planned leave only.
    req({
        id: "REQ005", staffId: "S002", daysAgo: 5, endTime: "17:30",
        reasonCode: "OTHER", note: "Late presentation required an extended risk assessment beyond rostered shift end.",
        status: "WORKED",
        ...bothSignoffs(5, "Sarah Connor")
    }),
    req({
        id: "REQ006", staffId: "S002", daysAgo: 6, shiftType: "PM",
        startTime: "21:30", endTime: "23:30", normalStartTime: "13:30", normalEndTime: "21:30",
        reasonCode: "OTHER", note: "Stayed on to attend a debrief after a critical incident.",
        status: "REJECTED",
    }),
    req({
        id: "REQ007", staffId: "S002", daysAgo: -2, shiftType: "PM",
        startTime: "21:30", endTime: "01:30", normalStartTime: "13:30", normalEndTime: "21:30",
        reasonCode: "BPF", note: "Unfilled short-notice resignation line. Agency contact timeline failed.",
        status: "PENDING_APPROVAL"
    }),
    req({
        id: "REQ008", staffId: "S002", daysAgo: 16, shiftType: "PM",
        startTime: "21:30", endTime: "23:30", normalStartTime: "13:30", normalEndTime: "21:30",
        reasonCode: "OTHER", note: "Returned — shift date should be corrected before resubmission.",
        status: "DRAFT",
    }),

    // Emily Rodriguez — overnight clash pair (outside the 14-day window so
    // they do not move dashboard totals). Open the draft with Edit to see
    // the double-booking block. Plus 4.0 hrs in the window.
    req({
        id: "REQ009", staffId: "S003", daysAgo: 21, shiftType: "PM",
        startTime: "21:30", endTime: "02:30", normalStartTime: "13:30", normalEndTime: "21:30",
        reasonCode: "BPF", note: "Overnight cover held past midnight while a consumer waited on a mental health bed.",
        status: "APPROVED",
        ...bothSignoffs(21, "Sarah Connor")
    }),
    req({
        id: "REQ010", staffId: "S003", daysAgo: 20, requestKind: "EARLY_START", shiftType: "AM",
        startTime: "01:00", endTime: "06:00", normalStartTime: "07:30", normalEndTime: "15:30",
        reasonCode: "EMERGENT_LEAVE", note: "Early call-in after an overnight sick call on the triage roster.",
        status: "DRAFT"
    }),
    req({
        id: "REQ011", staffId: "S003", daysAgo: 4, endTime: "19:30",
        reasonCode: "OTHER", note: "Held back to finish a risk assessment handover before shift end.",
        status: "APPROVED",
        ...bothSignoffs(4, "Marcus Brody", "Nadia Okafor")
    }),

    req({ id: "REQ043", staffId: "S003", daysAgo: 13, reasonCode: "OTHER", note: "In-window edge example.", status: "APPROVED", ...bothSignoffs(13) }),
    req({ id: "REQ044", staffId: "S003", daysAgo: 14, reasonCode: "OTHER", note: "Just outside the rolling window.", status: "APPROVED", ...bothSignoffs(14) }),

    // David Kim — 8.0 hrs (4.0 approved past + 4.0 pending), recent sick
    // leave. Historical row sits outside the window.
    req({
        id: "REQ012", staffId: "S004", daysAgo: 3, endTime: "19:30",
        reasonCode: "OTHER", note: "Held back to finish a risk assessment handover before shift end.",
        status: "APPROVED",
        ...bothSignoffs(3)
    }),
    req({
        id: "REQ013", staffId: "S004", daysAgo: 1, shiftType: "PM",
        startTime: "21:30", endTime: "01:30", normalStartTime: "13:30", normalEndTime: "21:30",
        reasonCode: "EMERGENT_LEAVE", note: "Roster vacancy following short-notice leave from the incoming PM triage line.",
        status: "PENDING_APPROVAL"
    }),
    req({
        id: "REQ014", staffId: "S004", daysAgo: 25, endTime: "19:30",
        reasonCode: "BPF", note: "Historical record: additional staffing during a period of sustained presentation volume.",
        status: "APPROVED",
        ...bothSignoffs(25)
    }),

    // Amanda Smith — HP stream. Returned draft, 1st sign-off only, future mid.
    req({
        id: "REQ015", staffId: "S005", daysAgo: 10, shiftType: "Night",
        startTime: "07:30", endTime: "17:30", normalStartTime: "21:30", normalEndTime: "07:30",
        reasonCode: "BPF", note: "Reason for overtime was not specific enough about unit acuity at the time.",
        status: "DRAFT",
    }),
    req({
        id: "REQ016", staffId: "S005", daysAgo: 1, shiftType: "Mid",
        startTime: "18:00", endTime: "22:00", normalStartTime: "10:00", normalEndTime: "18:00",
        reasonCode: "OTHER", note: "Extended observation following an overnight code black in the assessment area.",
        fatigueAllowanceFlag: true, status: "PARTIALLY_APPROVED",
        approvedById: signerId("Marcus Brody"), approvedAt: seedTimestamp(1, "08:30", today)
    }),
    req({
        id: "REQ017", staffId: "S005", daysAgo: -1, shiftType: "Mid",
        startTime: "18:00", endTime: "22:00", normalStartTime: "10:00", normalEndTime: "18:00",
        reasonCode: "OTHER", note: "Supplementary staffing ahead of a scheduled unit accreditation audit.",
        status: "APPROVED",
        ...bothSignoffs(1, "Sarah Connor")
    }),

    // James Wilson — 12.0 hrs completed plus 6.0 booked four days out plus
    // 4.0 requested six days out = 22.0, over the 16h cap. Cancelling REQ020
    // drops him to 16.0 with the requested line remaining.
    req({
        id: "REQ018", staffId: "S006", daysAgo: 6, endTime: "21:30",
        reasonCode: "BPF", note: "Second assessor held over for a run of unallocated triage referrals.",
        status: "WORKED",
        ...bothSignoffs(6)
    }),
    req({
        id: "REQ019", staffId: "S006", daysAgo: 4, endTime: "21:30",
        reasonCode: "BPF", note: "Elevated acuity across the unit required a second nurse for continuous observation.",
        status: "APPROVED",
        ...bothSignoffs(4, "Sarah Connor")
    }),
    req({
        id: "REQ020", staffId: "S006", daysAgo: -4, endTime: "21:30",
        reasonCode: "BPF", note: "Approved cover for a known vacancy on the PM triage line next week.",
        status: "APPROVED",
        ...bothSignoffs(1)
    }),
    req({
        id: "REQ045", staffId: "S006", daysAgo: -6, endTime: "19:30",
        reasonCode: "BPF", note: "Offered a late finish next week. Waiting on sign-off.",
        status: "PENDING_APPROVAL",
        createdAt: seedTimestamp(0, "09:40", today)
    }),

    // Priya Patel — 0.8 HP. Two extras next weekend demonstrate the 76 split
    // (Saturday ordinary, Sunday 0.8 OT). A third future extra is pending. Emergent leave
    // in the window. Early-start draft and a not-worked night.
    req({
        id: "REQ021", staffId: "S007", date: seedWeekDate(12, today), requestKind: "EXTRA_SHIFT",
        reasonCode: "OTHER", note: "Extra shift on a rostered day off to cover a vacant Saturday triage line.",
        status: "APPROVED",
        ...bothSignoffs(1)
    }),
    req({
        id: "REQ022", staffId: "S007", date: seedWeekDate(13, today), requestKind: "EXTRA_SHIFT",
        reasonCode: "OTHER", note: "Second extra next weekend. Ordinary until 76 this fortnight, remainder overtime.",
        status: "APPROVED",
        ...bothSignoffs(1, "Sarah Connor")
    }),
    req({
        id: "REQ023", staffId: "S007", date: seedDate(-22, today), requestKind: "EXTRA_SHIFT",
        startTime: "07:30", endTime: "15:30",
        reasonCode: "BPF", note: "Offered an extra. Waiting on sign-off.",
        status: "PENDING_APPROVAL"
    }),
    req({
        id: "REQ024", staffId: "S007", daysAgo: 8, requestKind: "EARLY_START",
        startTime: "05:00", endTime: "07:30", normalStartTime: "07:30", normalEndTime: "15:30",
        reasonCode: "BPF", note: "Came in early to keep the safe assessment room staffed.",
        fatigueAllowanceFlag: true, status: "DRAFT",
    }),
    req({
        id: "REQ025", staffId: "S007", daysAgo: 3, shiftType: "Night",
        startTime: "07:30", endTime: "09:30", normalStartTime: "21:30", normalEndTime: "07:30",
        reasonCode: "EMERGENT_LEAVE", note: "Cover for AM nurse who called in sick; stood down when agency arrived early.",
        status: "NOT_WORKED",
        ...bothSignoffs(4, "Sarah Connor")
    }),
    req({
        id: "REQ026", staffId: "S007", daysAgo: 20, shiftType: "Night",
        startTime: "05:30", endTime: "09:30", normalStartTime: "21:30", normalEndTime: "05:30",
        reasonCode: "OTHER", note: "Handover delayed by a complex transfer to an inpatient mental health unit.",
        status: "APPROVED",
        ...bothSignoffs(20)
    }),

    // Marcus Vance — casual. Five 8-hour extras next week: four
    // ordinary, fifth 6 ordinary / 2 overtime. Overnight clash pair is
    // outside the window and the current week.
    req({
        id: "REQ027", staffId: "S008", date: seedWeekDate(7, today), requestKind: "EXTRA_SHIFT",
        reasonCode: "OTHER", note: "Casual extra, Monday of next week.",
        status: "APPROVED",
        ...bothSignoffs(5)
    }),
    req({
        id: "REQ028", staffId: "S008", date: seedWeekDate(8, today), requestKind: "EXTRA_SHIFT",
        reasonCode: "OTHER", note: "Casual extra, Tuesday of next week.",
        status: "APPROVED",
        ...bothSignoffs(4)
    }),
    req({
        id: "REQ029", staffId: "S008", date: seedWeekDate(9, today), requestKind: "EXTRA_SHIFT",
        reasonCode: "OTHER", note: "Casual extra, Wednesday of next week.",
        status: "APPROVED",
        ...bothSignoffs(3)
    }),
    req({
        id: "REQ030", staffId: "S008", date: seedWeekDate(10, today), requestKind: "EXTRA_SHIFT",
        reasonCode: "OTHER", note: "Casual extra, Thursday of next week.",
        status: "APPROVED",
        ...bothSignoffs(2)
    }),
    req({
        id: "REQ031", staffId: "S008", date: seedWeekDate(11, today), requestKind: "EXTRA_SHIFT",
        reasonCode: "OTHER", note: "Casual extra, Friday of next week. Ordinary until 38 this week, remainder overtime.",
        status: "APPROVED",
        ...bothSignoffs(1, "Sarah Connor")
    }),
    req({
        id: "REQ032", staffId: "S008", daysAgo: 21, shiftType: "PM",
        startTime: "21:30", endTime: "02:30", normalStartTime: "13:30", normalEndTime: "21:30",
        reasonCode: "BPF", note: "Overnight cover held past midnight while a consumer waited on a mental health bed.",
        status: "APPROVED",
        ...bothSignoffs(21)
    }),
    req({
        id: "REQ033", staffId: "S008", daysAgo: 20, requestKind: "EARLY_START", shiftType: "AM",
        startTime: "01:00", endTime: "06:00", normalStartTime: "07:30", normalEndTime: "15:30",
        reasonCode: "EMERGENT_LEAVE", note: "Early call-in after an overnight sick call. Clashes with REQ032 — open Edit to see the block.",
        status: "DRAFT"
    }),

    // Elena Rostova — TL override, cancelled future, today's approved
    // (Confirm worked), and a touching overnight pair (not a clash).
    req({
        id: "REQ034", staffId: "S009", daysAgo: 2, endTime: "21:30",
        reasonCode: "EMERGENT_LEAVE", note: "Backfilled a same-day sick call with no casual mental health pool availability.",
        status: "APPROVED",
        approvedById: signerId("Clara Higgins"), approvedAt: seedTimestamp(2, "08:30", today),
        approvedById2: signerId("Clara Higgins"), approvedAt2: seedTimestamp(2, "08:32", today),
        tlOverride: true
    }),
    req({
        id: "REQ035", staffId: "S009", daysAgo: -5, shiftType: "PM",
        startTime: "21:30", endTime: "01:30", normalStartTime: "13:30", normalEndTime: "21:30",
        reasonCode: "EMERGENT_LEAVE", note: "Cover booked for a vacancy that was later filled substantively.",
        status: "CANCELLED",
        ...bothSignoffs(2, "Sarah Connor")
    }),
    req({
        id: "REQ036", staffId: "S009", daysAgo: 0, endTime: "19:30",
        reasonCode: "OTHER", note: "Handover delayed while awaiting an inpatient bed for an involuntary consumer.",
        status: "APPROVED",
        ...bothSignoffs(0)
    }),
    req({
        id: "REQ037", staffId: "S009", daysAgo: 24, shiftType: "PM",
        startTime: "21:30", endTime: "01:30", normalStartTime: "13:30", normalEndTime: "21:30",
        reasonCode: "OTHER", note: "Held back past midnight to complete an assessment handover.",
        status: "APPROVED",
        ...bothSignoffs(24, "Sarah Connor")
    }),
    req({
        id: "REQ038", staffId: "S009", daysAgo: 23, requestKind: "EARLY_START", shiftType: "AM",
        startTime: "01:30", endTime: "06:30", normalStartTime: "07:30", normalEndTime: "15:30",
        reasonCode: "OTHER", note: "Straight into an early call-in after the overnight handover finished. Touches REQ037, does not overlap.",
        status: "DRAFT"
    }),

    // Tom Baker — 18.0 hrs, high fatigue, no recent leave.
    req({
        id: "REQ039", staffId: "S010", daysAgo: 11, shiftType: "Night",
        startTime: "07:30", endTime: "13:30", normalStartTime: "21:30", normalEndTime: "07:30",
        reasonCode: "EMERGENT_LEAVE", note: "Short-notice sick leave cover for the senior triage assessment role.",
        fatigueAllowanceFlag: true, status: "WORKED",
        ...bothSignoffs(11, "Sarah Connor")
    }),
    req({
        id: "REQ040", staffId: "S010", daysAgo: 7, shiftType: "Night",
        startTime: "07:30", endTime: "13:30", normalStartTime: "21:30", normalEndTime: "07:30",
        reasonCode: "BPF", note: "No qualified overnight mental health leadership cover available across internal registries.",
        status: "WORKED",
        ...bothSignoffs(7)
    }),
    req({
        id: "REQ041", staffId: "S010", daysAgo: 2, shiftType: "Night",
        startTime: "07:30", endTime: "11:30", normalStartTime: "21:30", normalEndTime: "07:30",
        reasonCode: "BPF", note: "Roster vacancy remained open following an extended assessment backlog in the triage bay.",
        status: "APPROVED",
        ...bothSignoffs(2)
    }),
    req({
        id: "REQ042", staffId: "S010", daysAgo: 5, endTime: "17:30",
        reasonCode: "OTHER", note: "Brief extension to complete documentation before night handover.",
        status: "WORKED",
        ...bothSignoffs(5, "Sarah Connor", "Nadia Okafor")
    })
];

const REQ = "Overtime request";
const LEAVE = "Leave record";
const PROFILE = "Staff profile";

const DEFAULT_AUDIT = [
    { id: "A100001", timestamp: seedTimestamp(13, "14:12", today), actorId: signerId("Sarah Jenkins"), entity: REQ, entityId: "REQ001", action: "Created", fromStatus: "", toStatus: "PENDING_APPROVAL", reason: "", detail: "Request created." },
    { id: "A100002", timestamp: seedTimestamp(12, "08:30", today), actorId: signerId("Marcus Brody"), entity: REQ, entityId: "REQ001", action: "Signed off", fromStatus: "PENDING_APPROVAL", toStatus: "PARTIALLY_APPROVED", reason: "", detail: "1st sign-off given by Marcus Brody (CCC / in-charge)." },
    { id: "A100003", timestamp: seedTimestamp(11, "14:15", today), actorId: signerId("Clara Higgins"), entity: REQ, entityId: "REQ001", action: "Signed off", fromStatus: "PARTIALLY_APPROVED", toStatus: "APPROVED", reason: "", detail: "2nd sign-off given by Clara Higgins (Team leader)." },
    { id: "A100004", timestamp: seedTimestamp(10, "09:20", today), actorId: signerId("Clara Higgins"), entity: REQ, entityId: "REQ001", action: "Worked", fromStatus: "APPROVED", toStatus: "WORKED", reason: "", detail: "Shift confirmed as worked." },

    { id: "A100005", timestamp: seedTimestamp(10, "22:50", today), actorId: signerId("Amanda Smith"), entity: REQ, entityId: "REQ015", action: "Created", fromStatus: "", toStatus: "PENDING_APPROVAL", reason: "", detail: "Request created." },
    { id: "A100006", timestamp: seedTimestamp(9, "09:15", today), actorId: signerId("Marcus Brody"), entity: REQ, entityId: "REQ015", action: "Returned to draft", fromStatus: "PENDING_APPROVAL", toStatus: "DRAFT", reason: "Please note the acuity and observation levels at the time. Why was the casual pool empty?", detail: "Returned to draft for changes. Sign-offs cleared." },

    { id: "A100007", timestamp: seedTimestamp(8, "15:30", today), actorId: signerId("Priya Patel"), entity: REQ, entityId: "REQ024", action: "Created", fromStatus: "", toStatus: "PENDING_APPROVAL", reason: "", detail: "Request created." },
    { id: "A100008", timestamp: seedTimestamp(7, "10:20", today), actorId: signerId("Clara Higgins"), entity: REQ, entityId: "REQ024", action: "Returned to draft", fromStatus: "PENDING_APPROVAL", toStatus: "DRAFT", reason: "Please clarify the observation level the consumer was on.", detail: "Returned to draft for changes. Sign-offs cleared." },

    { id: "A100009", timestamp: seedTimestamp(16, "21:10", today), actorId: signerId("Michael Chang"), entity: REQ, entityId: "REQ008", action: "Created", fromStatus: "", toStatus: "PENDING_APPROVAL", reason: "", detail: "Request created." },
    { id: "A100010", timestamp: seedTimestamp(15, "09:00", today), actorId: signerId("Marcus Brody"), entity: REQ, entityId: "REQ008", action: "Returned to draft", fromStatus: "PENDING_APPROVAL", toStatus: "DRAFT", reason: "Returned for revision. Shift date should be corrected.", detail: "Returned to draft for changes. Sign-offs cleared." },

    { id: "A100011", timestamp: seedTimestamp(1, "19:45", today), actorId: signerId("Sarah Jenkins"), entity: REQ, entityId: "REQ004", action: "Created", fromStatus: "", toStatus: "PENDING_APPROVAL", reason: "", detail: "Request created." },
    { id: "A100012", timestamp: seedTimestamp(0, "07:55", today), actorId: signerId("Sarah Jenkins"), entity: REQ, entityId: "REQ004", action: "Resubmitted", fromStatus: "DRAFT", toStatus: "PENDING_APPROVAL", reason: "", detail: "Resubmitted after edit. Changed: endTime, note." },

    { id: "A100013", timestamp: seedTimestamp(2, "07:50", today), actorId: signerId("Elena Rostova"), entity: REQ, entityId: "REQ034", action: "Created", fromStatus: "", toStatus: "PENDING_APPROVAL", reason: "", detail: "Request created." },
    { id: "A100014", timestamp: seedTimestamp(2, "08:30", today), actorId: signerId("Clara Higgins"), entity: REQ, entityId: "REQ034", action: "Signed off", fromStatus: "PENDING_APPROVAL", toStatus: "PARTIALLY_APPROVED", reason: "", detail: "1st sign-off given by Clara Higgins (Team leader)." },
    { id: "A100015", timestamp: seedTimestamp(2, "08:32", today), actorId: signerId("Clara Higgins"), entity: REQ, entityId: "REQ034", action: "Signed off", fromStatus: "PARTIALLY_APPROVED", toStatus: "APPROVED", reason: "", detail: "2nd sign-off given by Clara Higgins (Team leader). TL override: the same team leader gave both sign-offs." },

    { id: "A100016", timestamp: seedTimestamp(1, "16:00", today), actorId: signerId("Amanda Smith"), entity: REQ, entityId: "REQ016", action: "Created", fromStatus: "", toStatus: "PENDING_APPROVAL", reason: "", detail: "Request created." },
    { id: "A100017", timestamp: seedTimestamp(1, "08:30", today), actorId: signerId("Marcus Brody"), entity: REQ, entityId: "REQ016", action: "Signed off", fromStatus: "PENDING_APPROVAL", toStatus: "PARTIALLY_APPROVED", reason: "", detail: "1st sign-off given by Marcus Brody (CCC / in-charge)." },

    { id: "A100018", timestamp: seedTimestamp(3, "11:10", today), actorId: signerId("Elena Rostova"), entity: REQ, entityId: "REQ035", action: "Created", fromStatus: "", toStatus: "PENDING_APPROVAL", reason: "", detail: "Request created." },
    { id: "A100019", timestamp: seedTimestamp(2, "08:30", today), actorId: signerId("Sarah Connor"), entity: REQ, entityId: "REQ035", action: "Signed off", fromStatus: "PENDING_APPROVAL", toStatus: "PARTIALLY_APPROVED", reason: "", detail: "1st sign-off given by Sarah Connor (CCC / in-charge)." },
    { id: "A100020", timestamp: seedTimestamp(2, "13:45", today), actorId: signerId("Clara Higgins"), entity: REQ, entityId: "REQ035", action: "Signed off", fromStatus: "PARTIALLY_APPROVED", toStatus: "APPROVED", reason: "", detail: "2nd sign-off given by Clara Higgins (Team leader)." },
    { id: "A100021", timestamp: seedTimestamp(1, "09:05", today), actorId: signerId("Elena Rostova"), entity: REQ, entityId: "REQ035", action: "Cancelled", fromStatus: "APPROVED", toStatus: "CANCELLED", reason: "Vacancy filled permanently, cover no longer required.", detail: "Shift cancelled. Reason: Vacancy filled permanently, cover no longer required." },

    { id: "A100022", timestamp: seedTimestamp(6, "23:40", today), actorId: signerId("Michael Chang"), entity: REQ, entityId: "REQ006", action: "Created", fromStatus: "", toStatus: "PENDING_APPROVAL", reason: "", detail: "Request created." },
    { id: "A100023", timestamp: seedTimestamp(5, "08:12", today), actorId: signerId("Marcus Brody"), entity: REQ, entityId: "REQ006", action: "Rejected", fromStatus: "PENDING_APPROVAL", toStatus: "REJECTED", reason: "Debrief attendance is rostered time under the local agreement, not overtime. Please claim through the roster.", detail: "Rejected. Sign-offs cleared." },

    { id: "A100024", timestamp: seedTimestamp(4, "06:20", today), actorId: signerId("Priya Patel"), entity: REQ, entityId: "REQ025", action: "Created", fromStatus: "", toStatus: "PENDING_APPROVAL", reason: "", detail: "Request created." },
    { id: "A100025", timestamp: seedTimestamp(4, "07:00", today), actorId: signerId("Sarah Connor"), entity: REQ, entityId: "REQ025", action: "Signed off", fromStatus: "PENDING_APPROVAL", toStatus: "PARTIALLY_APPROVED", reason: "", detail: "1st sign-off given by Sarah Connor (CCC / in-charge)." },
    { id: "A100026", timestamp: seedTimestamp(4, "12:30", today), actorId: signerId("Clara Higgins"), entity: REQ, entityId: "REQ025", action: "Signed off", fromStatus: "PARTIALLY_APPROVED", toStatus: "APPROVED", reason: "", detail: "2nd sign-off given by Clara Higgins (Team leader)." },
    { id: "A100027", timestamp: seedTimestamp(2, "09:50", today), actorId: signerId("Priya Patel"), entity: REQ, entityId: "REQ025", action: "Not worked", fromStatus: "APPROVED", toStatus: "NOT_WORKED", reason: "Agency nurse arrived at 05:00, extension not needed.", detail: "Shift recorded as not worked. Reason: Agency nurse arrived at 05:00, extension not needed." },

    { id: "A100028", timestamp: seedTimestamp(2, "10:15", today), actorId: signerId("Clara Higgins"), entity: LEAVE, entityId: "L002", action: "Leave recorded", fromStatus: "", toStatus: "", reason: "", detail: "David Kim — Sick leave on " + displaySeedDate(2, today) + "." },
    { id: "A100029", timestamp: seedTimestamp(2, "10:18", today), actorId: signerId("Clara Higgins"), entity: LEAVE, entityId: "L001", action: "Leave recorded", fromStatus: "", toStatus: "", reason: "", detail: "Sarah Jenkins — Sick leave on " + displaySeedDate(2, today) + "." },
    { id: "A100030", timestamp: seedTimestamp(1, "14:00", today), actorId: signerId("Clara Higgins"), entity: LEAVE, entityId: "L006", action: "Leave recorded", fromStatus: "", toStatus: "", reason: "", detail: "James Wilson — Sick leave on " + displaySeedDate(1, today) + "." },
    { id: "A100031", timestamp: seedTimestamp(1, "14:03", today), actorId: signerId("Clara Higgins"), entity: LEAVE, entityId: "L006", action: "Leave removed", fromStatus: "", toStatus: "", reason: "Entered against the wrong person.", detail: "James Wilson — Sick leave on " + displaySeedDate(1, today) + " removed. Entered against the wrong person." },

    { id: "A100032", timestamp: seedTimestamp(20, "11:00", today), actorId: signerId("Clara Higgins"), entity: PROFILE, entityId: "S007", action: "Profile updated", fromStatus: "", toStatus: "", reason: "", detail: "Priya Patel — PART_TIME, FTE 0.8." },

    { id: "A100033", timestamp: seedTimestamp(0, "09:40", today), actorId: signerId("James Wilson"), entity: REQ, entityId: "REQ045", action: "Created", fromStatus: "", toStatus: "PENDING_APPROVAL", reason: "", detail: "Request created." }
];

DEFAULT_AUDIT.sort((a, b) => a.timestamp.localeCompare(b.timestamp));


const DEFAULT_COMMENTS = [
    { id: "C100001", requestId: "REQ006", actorId: signerId("Clara Higgins"), at: seedTimestamp(5, "10:00", today), text: "Debrief attendance is rostered time under the local agreement, not overtime. Please claim through the roster." },
    { id: "C100002", requestId: "REQ008", actorId: signerId("Marcus Brody"), at: seedTimestamp(15, "09:00", today), text: "Returned for revision. Shift date should be corrected." },
    { id: "C100003", requestId: "REQ015", actorId: signerId("Marcus Brody"), at: seedTimestamp(9, "10:00", today), text: "Please note the acuity and observation levels at the time. Why was the casual pool empty?" },
    { id: "C100004", requestId: "REQ024", actorId: signerId("Clara Higgins"), at: seedTimestamp(7, "10:00", today), text: "Please clarify the observation level the consumer was on." }
];
DEFAULT_COMMENTS.forEach(c => { c.seed = true; });

DEFAULT_AUDIT.forEach(ev => { ev.seed = true; });

    return { requests: DEFAULT_REQUESTS, leave: DEFAULT_LEAVE, audit: DEFAULT_AUDIT, comments: DEFAULT_COMMENTS, signers: SIGNERS, directory: DIRECTORY, profiles: DEFAULT_PROFILES, staffUsers: STAFF_USERS };
}

const built = buildSeed();
const SIGNERS = built.signers;
const DIRECTORY = built.directory;
const DEFAULT_PROFILES = built.profiles;
const STAFF_USERS = built.staffUsers;
const DEFAULT_LEAVE = built.leave;
const DEFAULT_REQUESTS = built.requests;
const DEFAULT_AUDIT = built.audit;
const DEFAULT_COMMENTS = built.comments;

if (typeof module !== "undefined" && module.exports) {
    module.exports = { seedDate, seedWeekDate, seedTimestamp, buildSeed, SIGNERS, DIRECTORY, DEFAULT_PROFILES, DEFAULT_REQUESTS, DEFAULT_LEAVE, DEFAULT_AUDIT, DEFAULT_COMMENTS, STAFF_USERS };
}
