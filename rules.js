// Hours, overlaps, rolling window and who may act. No DOM, no localStorage.
// Browser global (OvertimeRules) and Node module. No build step.
const OvertimeRules = (function () {

    const ROLLING_WINDOW_DAYS = 14;
    const FULL_TIME_FORTNIGHT_HOURS = 76;
    const CASUAL_WEEK_HOURS = 38;
    const PAY_FORTNIGHT_DAYS = 14;
    const PAY_WEEK_DAYS = 7;
    const PAY_FORTNIGHT_ANCHOR = "2026-08-17";
    const MIN_REST_HOURS = 10;
    const ROLLING_LIMIT_HOURS = 16.0;
    // Confirmed unit practice, not the award consecutive-duty cap (correctional
    // only for nurses; HP is "not more than two consecutive shifts"). Extra
    // shift: OT clock alone. Late finish or early start: rostered hours plus OT.
    const SINGLE_SHIFT_LIMIT_HOURS = 16.0;
    const DEFAULT_PROFILE = { stream: "CN", employment: "FULL_TIME", fte: 1.0 };

    // CANCELLED and NOT_WORKED never count. Do not add them.
    // WORKED is APPROVED plus confirmation that it happened.
    const COUNTING_STATUSES = ["PENDING_APPROVAL", "PARTIALLY_APPROVED", "APPROVED", "WORKED"];
    const BOOKED_STATUSES = ["APPROVED"];
    const REQUESTED_STATUSES = ["PENDING_APPROVAL", "PARTIALLY_APPROVED"];

    function todayStr() {
        return formatLocalDate(new Date());
    }

    function parseLocalDate(dateStr) {
        if (!dateStr) return new Date();
        const [y, m, d] = dateStr.split("-").map(Number);
        return new Date(y, m - 1, d);
    }

    function formatLocalDate(dateObj) {
        const y = dateObj.getFullYear();
        const m = String(dateObj.getMonth() + 1).padStart(2, "0");
        const d = String(dateObj.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    // Inclusive of both endpoints: offset by DAYS - 1, not DAYS.
    function windowStartStr(today = todayStr()) {
        const start = parseLocalDate(today);
        start.setDate(start.getDate() - (ROLLING_WINDOW_DAYS - 1));
        return formatLocalDate(start);
    }

    function isInWindow(dateStr, today = todayStr()) {
        const d = parseLocalDate(dateStr);
        return d >= parseLocalDate(windowStartStr(today)) && d <= parseLocalDate(today);
    }

    function isFutureDate(dateStr, today = todayStr()) {
        return parseLocalDate(dateStr) > parseLocalDate(today);
    }

    function windowEndStr(today = todayStr()) {
        const end = parseLocalDate(today);
        end.setDate(end.getDate() + ROLLING_WINDOW_DAYS);
        return formatLocalDate(end);
    }

    function isInBookedWindow(dateStr, today = todayStr()) {
        const d = parseLocalDate(dateStr);
        return d > parseLocalDate(today) && d <= parseLocalDate(windowEndStr(today));
    }

    function hoursBetween(startVal, endVal) {
        if (!startVal || !endVal) return 0;
        const [startH, startM] = startVal.split(":").map(Number);
        const [endH, endM] = endVal.split(":").map(Number);
        let duration = (endH + endM / 60) - (startH + startM / 60);
        if (duration < 0) duration += 24;
        return duration;
    }

    // Absolute timeline in minutes. Date.UTC is a day counter, not a timezone.
    function bookingInterval(dateStr, startVal, endVal) {
        if (!dateStr || !startVal || !endVal) return null;
        const toMinutes = t => {
            const [h, m] = t.split(":").map(Number);
            return h * 60 + m;
        };
        const [y, mo, d] = dateStr.split("-").map(Number);
        const dayStart = Date.UTC(y, mo - 1, d) / 60000;
        const start = dayStart + toMinutes(startVal);
        let end = dayStart + toMinutes(endVal);
        if (end < start) end += 24 * 60;
        return { start, end };
    }

    // Touching endpoints do not overlap (07:30 finish, 07:30 start).
    function bookingsOverlap(a, b) {
        if (!a || !b) return false;
        return a.start < b.end && b.start < a.end;
    }

    // Overnight roster: an OT block in the daytime gap sits on the nearer edge.
    function placedOtInterval(date, normalStart, normalEnd, otStart, otEnd) {
        const rostered = bookingInterval(date, normalStart, normalEnd);
        const ot = bookingInterval(date, otStart, otEnd);
        if (!ot) return null;
        const clockMinutes = time => {
            const [h, m] = time.split(":").map(Number);
            return h * 60 + m;
        };
        const normalStartMinutes = clockMinutes(normalStart);
        const normalEndMinutes = clockMinutes(normalEnd);
        const otStartMinutes = clockMinutes(otStart);
        const otEndMinutes = clockMinutes(otEnd);
        if (rostered && normalEndMinutes < normalStartMinutes &&
            otStartMinutes >= normalEndMinutes && otEndMinutes <= normalStartMinutes &&
            (otStartMinutes - normalEndMinutes) <= (normalStartMinutes - otEndMinutes)) {
            ot.start += 24 * 60;
            ot.end += 24 * 60;
        }
        return ot;
    }

    function inferKind(date, normalStart, normalEnd, otStart, otEnd) {
        if (!normalStart || !normalEnd) return "EXTRA_SHIFT";
        const rostered = bookingInterval(date, normalStart, normalEnd);
        const ot = placedOtInterval(date, normalStart, normalEnd, otStart, otEnd);
        if (!rostered || !ot) return "LATE_FINISH";
        return ot.start >= rostered.end ? "LATE_FINISH" : "EARLY_START";
    }

    const otHours = req => hoursBetween(req.startTime, req.endTime);

    function canCancel(req) {
        return req.status !== "CANCELLED"
            && req.status !== "NOT_WORKED"
            && req.status !== "WORKED"
            && req.status !== "REJECTED";
    }

    function cancelEndState(req, today = todayStr()) {
        return isFutureDate(req.date, today) ? "CANCELLED" : "NOT_WORKED";
    }

    function canConfirmWorked(req, today = todayStr()) {
        return req.status === "APPROVED" && !isFutureDate(req.date, today);
    }

    function needsReconciling(req, today = todayStr()) {
        return req.status === "APPROVED" && parseLocalDate(req.date) < parseLocalDate(today);
    }

    function holdsLevel(user, n) {
        return Array.isArray(user && user.levels) && user.levels.includes(n);
    }

    function nextSignoffLevel(req) {
        return (req.approvedById || req.approvedBy) ? 1 : 0;
    }

    function canSign(req, user) {
        return holdsLevel(user, nextSignoffLevel(req));
    }

    function canReview(user) {
        return holdsLevel(user, 1);
    }

    function isTlOverride(req, user) {
        return nextSignoffLevel(req) === 1 && (user.userId || user.name) === (req.approvedById || req.approvedBy);
    }

    function staffMayCancel(req, user) {
        if (!req || !user || !user.staffId) return false;
        if (holdsLevel(user, 0) || holdsLevel(user, 1)) return false;
        return req.staffId === user.staffId
            && (req.status === "DRAFT" || req.status === "PENDING_APPROVAL");
    }

    function createStatus(user) {
        if (holdsLevel(user, 1)) return "APPROVED";
        if (holdsLevel(user, 0)) return "PARTIALLY_APPROVED";
        return "PENDING_APPROVAL";
    }

    function allowedActions(req, user, today = todayStr()) {
        const actions = [];
        if (!req || !user) return actions;
        const signer = holdsLevel(user, 0) || holdsLevel(user, 1);
        const ownStaff = !!user.staffId && req.staffId === user.staffId && !signer;
        const awaiting = req.status === "PENDING_APPROVAL" || req.status === "PARTIALLY_APPROVED";
        if (req.status === "DRAFT" && (signer || ownStaff)) actions.push("edit");
        if (signer && awaiting && canSign(req, user)) actions.push("sign");
        if (signer && awaiting && canReview(user)) {
            actions.push("return");
            actions.push("reject");
        }
        if (signer && canConfirmWorked(req, today)) actions.push("worked");
        if (canCancel(req) && (signer || staffMayCancel(req, user))) actions.push("cancel");
        return actions;
    }

    function addDays(dateStr, n) { const [y,m,d] = dateStr.split("-").map(Number); const t = new Date(Date.UTC(y,m-1,d) + n * 86400000); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`; }
    function dayNumber(dateStr) { const [y,m,d] = dateStr.split("-").map(Number); return Date.UTC(y,m-1,d) / 86400000; }
    function payFortnightBounds(today = todayStr(), anchor = PAY_FORTNIGHT_ANCHOR) { const k = Math.floor((dayNumber(today)-dayNumber(anchor))/PAY_FORTNIGHT_DAYS); const start=addDays(anchor,k*PAY_FORTNIGHT_DAYS); return {start,end:addDays(start,PAY_FORTNIGHT_DAYS-1)}; }
    function payWeekBounds(today = todayStr(), anchor = PAY_FORTNIGHT_ANCHOR) { const k = Math.floor((dayNumber(today)-dayNumber(anchor))/PAY_WEEK_DAYS); const start=addDays(anchor,k*PAY_WEEK_DAYS); return {start,end:addDays(start,PAY_WEEK_DAYS-1)}; }
    function isInPayFortnight(dateStr, today = todayStr(), anchor = PAY_FORTNIGHT_ANCHOR) { const b=payFortnightBounds(today,anchor); return dateStr>=b.start && dateStr<=b.end; }
    function isInPayWeek(dateStr, today = todayStr(), anchor = PAY_FORTNIGHT_ANCHOR) { const b=payWeekBounds(today,anchor); return dateStr>=b.start && dateStr<=b.end; }
    function contractedHours(profile) { if (!profile || profile.employment === "CASUAL") return 0; return Math.round(Number(profile.fte) * FULL_TIME_FORTNIGHT_HOURS * 10) / 10; }
    function normalizedKind(req) { return req.requestKind || "LATE_FINISH"; }
    function requestsClash(a, b) {
        const aOt = placedOtInterval(a.date, a.normalStartTime, a.normalEndTime, a.startTime, a.endTime);
        const bOt = placedOtInterval(b.date, b.normalStartTime, b.normalEndTime, b.startTime, b.endTime);
        return bookingsOverlap(aOt, dutyInterval(b)) || bookingsOverlap(dutyInterval(a), bOt);
    }
    function dutyInterval(req) {
        if (!req || !req.date) return null;
        if (normalizedKind(req) === "LATE_FINISH") return bookingInterval(req.date, req.normalStartTime, req.endTime);
        if (normalizedKind(req) === "EARLY_START") return bookingInterval(req.date, req.startTime, req.normalEndTime);
        return bookingInterval(req.date, req.startTime, req.endTime);
    }
    function restGapHours(a, b) { if (!a || !b) return 0; if (a.start < b.end && b.start < a.end) return 0; const earlier = a.start <= b.start ? a : b, later = earlier === a ? b : a; return Math.max(0, (later.start - earlier.end) / 60); }
    function profileOrDefault(profile) { return profile || DEFAULT_PROFILE; }
    function hoursTowardCeiling(profile, requests, today = todayStr(), exceptId, beforeReq) {
        profile = profileOrDefault(profile);
        const casual = profile.employment === "CASUAL";
        const before = beforeReq ? bookingInterval(beforeReq.date, beforeReq.startTime, beforeReq.endTime) : null;
        // 76/38 belongs to the extra's own pay period, not today's.
        const periodDate = (beforeReq && beforeReq.date) ? beforeReq.date : today;
        const mine = requests.filter(r =>
            r.staffId === profile.staffId
            && COUNTING_STATUSES.includes(r.status)
            && r.id !== exceptId
            && (casual ? isInPayWeek(r.date, periodDate) : isInPayFortnight(r.date, periodDate))
        ).filter(r => {
            if (!before) return true;
            const iv = bookingInterval(r.date, r.startTime, r.endTime);
            const createdBefore = r.createdAt && beforeReq.createdAt
                && String(r.createdAt) < String(beforeReq.createdAt);
            const createdAtTie = r.createdAt && beforeReq.createdAt
                && String(r.createdAt) === String(beforeReq.createdAt);
            return iv.start < before.start || (iv.start === before.start && (
                createdBefore || (createdAtTie && String(r.id) < String(beforeReq.id))
                || (!r.createdAt || !beforeReq.createdAt) && String(r.id) < String(beforeReq.id)
            ));
        });
        return contractedHours(profile) + mine.reduce((sum, r) => sum + otHours(r), 0);
    }
    function splitOrdinaryOt(profile, requests, req, today = todayStr()) {
        profile=profileOrDefault(profile); const duration=otHours(req), ceiling=profile.employment === "CASUAL" ? CASUAL_WEEK_HOURS : FULL_TIME_FORTNIGHT_HOURS;
        const prior=hoursTowardCeiling(profile,requests,today,req.id,req);
        if (normalizedKind(req) !== "EXTRA_SHIFT") return {ordinaryHours:0,otHours:duration,windowTotal:prior+duration,ceiling};
        const ordinary=Math.min(duration,Math.max(0,ceiling-prior)); return {ordinaryHours:ordinary,otHours:Math.round((duration-ordinary)*10)/10,windowTotal:Math.round((prior+duration)*10)/10,ceiling};
    }

    function escapeHtml(str) {
        return String(str == null ? "" : str)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }

    function displayDate(dateStr) {
        if (!dateStr) return "—";
        return parseLocalDate(dateStr).toLocaleDateString("en-AU", { day: "2-digit", month: "short", year: "numeric" });
    }

    function getRollingMetrics(staffId, requests, leaveRecords, today = todayStr(), profile) {
        profile = profileOrDefault(profile);
        if (!profile.staffId) profile = { staffId, ...profile };
        const mine = requests.filter(r => r.staffId === staffId);

        const completed = mine
            .filter(r => COUNTING_STATUSES.includes(r.status))
            .filter(r => isInWindow(r.date, today));

        const booked = mine
            .filter(r => BOOKED_STATUSES.includes(r.status))
            .filter(r => isInBookedWindow(r.date, today));
        const requested = mine
            .filter(r => REQUESTED_STATUSES.includes(r.status))
            .filter(r => isInBookedWindow(r.date, today));

        const completedHours = completed.reduce((acc, r) => acc + splitOrdinaryOt(profile, requests, r, today).otHours, 0);
        const forwardSplits = rows => rows.map(r => ({
            date: r.date,
            otHours: splitOrdinaryOt(profile, requests, r, today).otHours
        }));
        const bookedSplits = forwardSplits(booked);
        const requestedSplits = forwardSplits(requested);
        const bookedHours = bookedSplits.reduce((acc, s) => acc + s.otHours, 0);
        const requestedHours = requestedSplits.reduce((acc, s) => acc + s.otHours, 0);
        const datesWithOt = splits => [...new Set(splits.filter(s => s.otHours > 0).map(s => s.date))].sort();
        const bookedDates = datesWithOt(bookedSplits);
        const requestedDates = datesWithOt(requestedSplits);

        const recentLeave = leaveRecords
            .filter(l => l.staffId === staffId)
            .filter(l => l.leaveType === "Sick" || l.leaveType === "Emergent")
            .filter(l => isInWindow(l.leaveDate, today));
        if (profile.employment === "CASUAL") recentLeave.length = 0;

        return {
            completedHours,
            bookedHours,
            requestedHours,
            otHours: completedHours + bookedHours + requestedHours,
            bookedDates,
            requestedDates,
            hasRecentLeave: recentLeave.length > 0
        };
    }

    function validateCandidate(candidate, otherRequests, leaveRecords, profile, today = todayStr()) {
        const items = [];
        const others = (otherRequests || []).filter(r => r.id !== candidate.id);

        if (candidate.rostered && (!candidate.normalStartTime || !candidate.normalEndTime)) {
            items.push({ level: "block", title: "Rostered times required", detail: "Enter the rostered start and finish times, or untick the rostered-on-shift box." });
        }
        if (candidate.rostered && bookingsOverlap(
            bookingInterval(candidate.date, candidate.normalStartTime, candidate.normalEndTime),
            bookingInterval(candidate.date, candidate.startTime, candidate.endTime)
        )) {
            items.push({ level: "block", title: "Overlapping shift times", detail: "Rostered hours and overtime overlap. Overtime must sit fully outside the rostered shift. This must be fixed before the request can be submitted." });
        }

        let metrics;
        let split;
        if (typeof candidate.staffId === "string" && candidate.staffId) {
            const clash = others.find(r => r.staffId === candidate.staffId &&
                COUNTING_STATUSES.includes(r.status) && requestsClash(candidate, r));
            if (clash) items.push({ level: "block", title: "Double booking", detail: `Overlaps ${escapeHtml(clash.id)} on ${escapeHtml(displayDate(clash.date))} (${escapeHtml(clash.startTime)}–${escapeHtml(clash.endTime)}) for the same staff member.` });

            const candidateDuty = dutyInterval(candidate);
            const shortRest = others.filter(r => r.staffId === candidate.staffId && COUNTING_STATUSES.includes(r.status))
                .map(r => restGapHours(candidateDuty, dutyInterval(r))).filter(g => g < MIN_REST_HOURS)[0];
            if (shortRest !== undefined) items.push({ level: "warn", title: "Minimum rest warning", detail: `Only ${shortRest.toFixed(1)} hours rest separates this duty from another counting duty; less than ${MIN_REST_HOURS} hours. Ordinary rostered shifts without overtime requests are not visible because there is no roster feed.` });

            split = splitOrdinaryOt(profile, others.concat(candidate), candidate, today);
            if (split.windowTotal > split.ceiling) {
                const windowName = (profile && profile.employment === "CASUAL") ? "current Monday week (38 hours)" : "pay fortnight (76 hours)";
                items.push({ level: "warn", title: "Ordinary hours ceiling crossed", detail: `${split.otHours.toFixed(1)} hrs of this request will be overtime; projected ${windowName} total is ${split.windowTotal.toFixed(1)} hrs.` });
            }
            metrics = getRollingMetrics(candidate.staffId, others.concat({ ...candidate, status: "APPROVED" }), leaveRecords || [], today, profile);
            const projected = metrics.otHours;
            if (projected > ROLLING_LIMIT_HOURS) {
                const bits = [];
                if (metrics.bookedHours > 0) bits.push(`<strong>${metrics.bookedHours.toFixed(1)} hrs</strong> already booked on approved shifts dated after today`);
                if (metrics.requestedHours > 0) bits.push(`<strong>${metrics.requestedHours.toFixed(1)} hrs</strong> already requested and awaiting sign-off dated after today`);
                const extraNote = bits.length ? ` This includes ${bits.join(" and ")}.` : "";
                items.push({ level: "warn", title: "Rolling overtime limit exceeded", detail: `Rolling overtime will reach <strong>${projected.toFixed(1)} hrs</strong>, above the ${ROLLING_LIMIT_HOURS.toFixed(1)} hr limit.${extraNote}` });
            }
        }

        const otDuration = hoursBetween(candidate.startTime, candidate.endTime);
        const normalDuration = candidate.rostered ? hoursBetween(candidate.normalStartTime, candidate.normalEndTime) : 0;
        const shiftHours = candidate.requestKind === "EXTRA_SHIFT" ? otDuration : normalDuration + otDuration;
        if (shiftHours > SINGLE_SHIFT_LIMIT_HOURS) {
            items.push({ level: "warn", title: "Single shift limit exceeded", detail: `Total shift duration will be <strong>${shiftHours.toFixed(1)} hrs</strong>, above the ${SINGLE_SHIFT_LIMIT_HOURS.toFixed(1)} hr limit.` });
        }
        if (metrics && metrics.hasRecentLeave) {
            items.push({ level: "warn", title: "Recent sick or emergent leave", detail: "This staff member has taken sick or emergent leave inside the rolling window." });
        }
        if (candidate.fatigueAllowanceFlag) {
            items.push({ level: "warn", title: "Fatigue allowance flagged", detail: "This shift is marked as attracting a fatigue allowance. Consider rearranging the shift to avoid it." });
        }
        return items;
    }

    return {
        ROLLING_WINDOW_DAYS, ROLLING_LIMIT_HOURS, SINGLE_SHIFT_LIMIT_HOURS,
        FULL_TIME_FORTNIGHT_HOURS, CASUAL_WEEK_HOURS, PAY_FORTNIGHT_DAYS, PAY_WEEK_DAYS,
        PAY_FORTNIGHT_ANCHOR, MIN_REST_HOURS,
        COUNTING_STATUSES,
        BOOKED_STATUSES,
        REQUESTED_STATUSES,
        parseLocalDate,
        displayDate,
        todayStr,
        windowStartStr,
        isInWindow,
        isFutureDate,
        windowEndStr,
        isInBookedWindow,
        hoursBetween,
        bookingInterval,
        bookingsOverlap,
        otHours,
        canCancel,
        cancelEndState,
        canConfirmWorked,
        needsReconciling,
        nextSignoffLevel,
        canSign,
        canReview,
        isTlOverride,
        staffMayCancel,
        createStatus,
        allowedActions,
        addDays, payFortnightBounds, payWeekBounds, isInPayFortnight, isInPayWeek,
        DEFAULT_PROFILE, contractedHours, inferKind, requestsClash, dutyInterval, restGapHours, hoursTowardCeiling, splitOrdinaryOt,
        getRollingMetrics, validateCandidate, escapeHtml
    };
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = OvertimeRules;
}
