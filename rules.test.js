const test = require("node:test");
const assert = require("node:assert");
const rules = require("./rules.js");
const seedData = require("./seedData.js");

test("hoursBetween returns the duration of a normal same-day shift", () => {
    assert.strictEqual(rules.hoursBetween("08:00", "16:30"), 8.5);
});

test("hoursBetween returns 10 hours for a shift crossing midnight (21:30 to 07:30)", () => {
    assert.strictEqual(rules.hoursBetween("21:30", "07:30"), 10);
});

test("bookingInterval places a shift finishing after midnight on the following day", () => {
    const interval = rules.bookingInterval("2026-08-20", "21:30", "02:30");
    const oneDayInMinutes = 24 * 60;
    assert.ok(interval.end - interval.start < oneDayInMinutes);
    assert.strictEqual(interval.end - interval.start, 5 * 60);
});

test("bookingsOverlap is true for a real overnight clash across two dates", () => {
    const a = rules.bookingInterval("2026-08-20", "21:30", "02:30");
    const b = rules.bookingInterval("2026-08-21", "01:00", "06:00");
    assert.strictEqual(rules.bookingsOverlap(a, b), true);
});

test("bookingsOverlap is false for shifts that merely touch at the endpoints", () => {
    const a = rules.bookingInterval("2026-08-20", "18:00", "01:30");
    const b = rules.bookingInterval("2026-08-21", "01:30", "07:30");
    assert.strictEqual(rules.bookingsOverlap(a, b), false);
});

test("bookingsOverlap is false for two shifts on different, unrelated dates", () => {
    const a = rules.bookingInterval("2026-08-01", "09:00", "17:00");
    const b = rules.bookingInterval("2026-08-15", "09:00", "17:00");
    assert.strictEqual(rules.bookingsOverlap(a, b), false);
});

test("inferKind identifies same-day late finishes and early starts", () => {
    assert.strictEqual(rules.inferKind("2026-08-20", "07:30", "15:30", "15:30", "19:00"), "LATE_FINISH");
    assert.strictEqual(rules.inferKind("2026-08-20", "07:30", "15:30", "05:00", "07:30"), "EARLY_START");
});

test("inferKind moves overnight late finish onto the following day", () => {
    const date = "2026-08-20";
    assert.strictEqual(rules.inferKind(date, "21:30", "07:30", "07:30", "13:30"), "LATE_FINISH");
    const duty = rules.dutyInterval({ date, normalStartTime: "21:30", normalEndTime: "07:30", startTime: "07:30", endTime: "13:30", requestKind: "LATE_FINISH" });
    assert.strictEqual(duty.end - duty.start, 16 * 60);

    const earlyStartDate = "2026-08-20";
    assert.strictEqual(rules.inferKind(earlyStartDate, "21:30", "07:30", "19:30", "21:30"), "EARLY_START");
    const earlyStartDuty = rules.dutyInterval({ date: earlyStartDate, normalStartTime: "21:30", normalEndTime: "07:30", startTime: "19:30", endTime: "21:30", requestKind: "EARLY_START" });
    assert.strictEqual(earlyStartDuty.end - earlyStartDuty.start, 12 * 60);

    const nextDutyAtTen = rules.bookingInterval("2026-08-21", "10:00", "22:00");
    const nextDutyAtFourteen = rules.bookingInterval("2026-08-21", "14:00", "22:00");
    assert.strictEqual(rules.restGapHours(duty, nextDutyAtTen), 0);
    assert.strictEqual(rules.restGapHours(duty, nextDutyAtFourteen), 0.5);
});

test("requestsClash catches extra overtime over another rostered duty", () => {
    const late = { id: "late", date: "2026-08-20", startTime: "15:30", endTime: "19:00", normalStartTime: "07:30", normalEndTime: "15:30", requestKind: "LATE_FINISH" };
    const extra = { id: "extra", date: "2026-08-20", startTime: "07:30", endTime: "15:30", requestKind: "EXTRA_SHIFT", normalStartTime: "", normalEndTime: "" };
    assert.strictEqual(rules.requestsClash(extra, late), true);
});

test("requestsClash does not clash late finish with early start on one rostered shift", () => {
    const late = { id: "late", date: "2026-08-20", startTime: "15:30", endTime: "19:00", normalStartTime: "07:30", normalEndTime: "15:30", requestKind: "LATE_FINISH" };
    const early = { id: "early", date: "2026-08-20", startTime: "05:00", endTime: "07:30", normalStartTime: "07:30", normalEndTime: "15:30", requestKind: "EARLY_START" };
    assert.strictEqual(rules.requestsClash(late, early), false);
});

test("isFutureDate is true for a date after the pinned today", () => {
    assert.strictEqual(rules.isFutureDate("2026-08-11", "2026-08-10"), true);
});

test("isFutureDate is false for a date equal to the pinned today", () => {
    assert.strictEqual(rules.isFutureDate("2026-08-10", "2026-08-10"), false);
});

test("isFutureDate is false for a date before the pinned today", () => {
    assert.strictEqual(rules.isFutureDate("2026-08-09", "2026-08-10"), false);
});

test("canCancel is false for a CANCELLED request", () => {
    assert.strictEqual(rules.canCancel({ status: "CANCELLED" }), false);
});

test("canCancel is false for a NOT_WORKED request", () => {
    assert.strictEqual(rules.canCancel({ status: "NOT_WORKED" }), false);
});

test("canCancel is false for a WORKED request", () => {
    assert.strictEqual(rules.canCancel({ status: "WORKED" }), false);
});

test("canCancel is false for a REJECTED request", () => {
    assert.strictEqual(rules.canCancel({ status: "REJECTED" }), false);
});

test("canCancel is true for every other status", () => {
    ["DRAFT", "PENDING_APPROVAL", "PARTIALLY_APPROVED", "APPROVED"]
        .forEach(status => {
            assert.strictEqual(rules.canCancel({ status }), true, `expected canCancel to be true for ${status}`);
        });
});

test("cancelEndState is NOT_WORKED for a shift dated today", () => {
    assert.strictEqual(rules.cancelEndState({ date: "2026-08-10" }, "2026-08-10"), "NOT_WORKED");
});

test("cancelEndState is NOT_WORKED for a shift dated yesterday", () => {
    assert.strictEqual(rules.cancelEndState({ date: "2026-08-09" }, "2026-08-10"), "NOT_WORKED");
});

test("cancelEndState is CANCELLED for a shift dated tomorrow", () => {
    assert.strictEqual(rules.cancelEndState({ date: "2026-08-11" }, "2026-08-10"), "CANCELLED");
});

test("getRollingMetrics counts completed hours only for shifts inside the rolling window", () => {
    const today = "2026-08-10";
    const requests = [
        { staffId: "S1", date: "2026-08-05", startTime: "09:00", endTime: "17:00", status: "APPROVED" },
        { staffId: "S1", date: "2026-07-01", startTime: "09:00", endTime: "17:00", status: "APPROVED" }
    ];
    const metrics = rules.getRollingMetrics("S1", requests, [], today);
    assert.strictEqual(metrics.completedHours, 8);
});

test("getRollingMetrics counts approved future shifts as booked", () => {
    const today = "2026-08-10";
    const requests = [
        { staffId: "S1", date: "2026-08-15", startTime: "09:00", endTime: "13:00", status: "APPROVED" }
    ];
    const metrics = rules.getRollingMetrics("S1", requests, [], today);
    assert.strictEqual(metrics.bookedHours, 4);
    assert.strictEqual(metrics.requestedHours, 0);
    assert.deepStrictEqual(metrics.bookedDates, ["2026-08-15"]);
    assert.strictEqual(metrics.otHours, 4);
});

test("getRollingMetrics excludes CANCELLED and NOT_WORKED shifts from both completed and booked hours", () => {
    const today = "2026-08-10";
    const requests = [
        { staffId: "S1", date: "2026-08-05", startTime: "09:00", endTime: "17:00", status: "CANCELLED" },
        { staffId: "S1", date: "2026-08-05", startTime: "09:00", endTime: "17:00", status: "NOT_WORKED" },
        { staffId: "S1", date: "2026-08-15", startTime: "09:00", endTime: "17:00", status: "CANCELLED" }
    ];
    const metrics = rules.getRollingMetrics("S1", requests, [], today);
    assert.strictEqual(metrics.completedHours, 0);
    assert.strictEqual(metrics.bookedHours, 0);
    assert.strictEqual(metrics.requestedHours, 0);
    assert.strictEqual(metrics.otHours, 0);
});

function profileFor(staffId) {
    return seedData.DEFAULT_PROFILES.find(p => p.staffId === staffId);
}

function assertSeedDashboard(todayDate) {
    const seed = seedData.buildSeed(todayDate);
    const today = seedData.seedDate(0, todayDate);
    const metrics = staffId => rules.getRollingMetrics(staffId, seed.requests, seed.leave, today, profileFor(staffId));
    assert.strictEqual(metrics("S006").otHours, 22);
    assert.strictEqual(metrics("S006").bookedHours, 6);
    assert.strictEqual(metrics("S006").requestedHours, 4);
    assert.strictEqual(metrics("S010").otHours, 18);
    assert.strictEqual(metrics("S008").otHours, 2);
    assert.strictEqual(metrics("S008").hasRecentLeave, false);
    assert.strictEqual(metrics("S007").otHours, 0.8);
    assert.strictEqual(metrics("S007").requestedHours, 0);
    assert.strictEqual(metrics("S002").otHours, 6);
    assert.strictEqual(metrics("S002").requestedHours, 4);
    assert.strictEqual(metrics("S002").bookedHours, 0);
    assert.ok(metrics("S001").otHours > 16);
    assert.strictEqual(metrics("S001").hasRecentLeave, true);
}

test("seed dashboard numbers hold on a pinned Monday", () => assertSeedDashboard(new Date(2026, 7, 24)));
test("seed dashboard numbers hold on a pinned Sunday", () => assertSeedDashboard(new Date(2026, 7, 30)));

test("hasRecentLeave includes Sick leave at today-13 but not today-14", () => {
    const today = "2026-08-24";
    const sick = date => [{ staffId: "S1", leaveType: "Sick", leaveDate: date }];
    assert.strictEqual(rules.getRollingMetrics("S1", [], sick("2026-08-11"), today).hasRecentLeave, true);
    assert.strictEqual(rules.getRollingMetrics("S1", [], sick("2026-08-10"), today).hasRecentLeave, false);
});

test("hasRecentLeave ignores Planned leave and suppresses leave warnings for casuals", () => {
    const today = "2026-08-24";
    assert.strictEqual(rules.getRollingMetrics("S1", [], [{ staffId: "S1", leaveType: "Planned", leaveDate: "2026-08-20" }], today).hasRecentLeave, false);
    assert.strictEqual(rules.getRollingMetrics("S008", [], [{ staffId: "S008", leaveType: "Sick", leaveDate: "2026-08-20" }], today, MARCUS).hasRecentLeave, false);
});

test("isInWindow is true at today-13 and false at today-14", () => {
    assert.strictEqual(rules.isInWindow("2026-08-11", "2026-08-24"), true);
    assert.strictEqual(rules.isInWindow("2026-08-10", "2026-08-24"), false);
});

test("DRAFT and REJECTED contribute no rolling hours", () => {
    const requests = [
        { staffId: "S1", date: "2026-08-20", startTime: "09:00", endTime: "17:00", status: "DRAFT" },
        { staffId: "S1", date: "2026-08-20", startTime: "09:00", endTime: "17:00", status: "REJECTED" }
    ];
    const metrics = rules.getRollingMetrics("S1", requests, [], "2026-08-24");
    assert.strictEqual(metrics.completedHours, 0);
    assert.strictEqual(metrics.bookedHours, 0);
    assert.strictEqual(metrics.requestedHours, 0);
    assert.strictEqual(metrics.otHours, 0);
});

test("getRollingMetrics counts future pending and partially approved shifts as requested", () => {
    const today = "2026-08-10";
    const requests = [
        { staffId: "S1", date: "2026-08-15", startTime: "09:00", endTime: "13:00", status: "PENDING_APPROVAL" },
        { staffId: "S1", date: "2026-08-18", startTime: "09:00", endTime: "11:00", status: "PARTIALLY_APPROVED" }
    ];
    const metrics = rules.getRollingMetrics("S1", requests, [], today);
    assert.strictEqual(metrics.requestedHours, 6);
    assert.strictEqual(metrics.bookedHours, 0);
    assert.deepStrictEqual(metrics.requestedDates, ["2026-08-15", "2026-08-18"]);
    assert.strictEqual(metrics.otHours, 6);
});

test("getRollingMetrics keeps booked and requested hours on separate date lists", () => {
    const today = "2026-08-10";
    const requests = [
        { staffId: "S1", date: "2026-08-15", startTime: "09:00", endTime: "15:00", status: "APPROVED" },
        { staffId: "S1", date: "2026-08-18", startTime: "09:00", endTime: "13:00", status: "PENDING_APPROVAL" }
    ];
    const metrics = rules.getRollingMetrics("S1", requests, [], today);
    assert.strictEqual(metrics.bookedHours, 6);
    assert.strictEqual(metrics.requestedHours, 4);
    assert.deepStrictEqual(metrics.bookedDates, ["2026-08-15"]);
    assert.deepStrictEqual(metrics.requestedDates, ["2026-08-18"]);
    assert.strictEqual(metrics.otHours, 10);
});

test("isInBookedWindow is true for tomorrow and for the last day of the forward window", () => {
    assert.strictEqual(rules.isInBookedWindow("2026-08-11", "2026-08-10"), true);
    assert.strictEqual(rules.isInBookedWindow("2026-08-24", "2026-08-10"), true);
});

test("isInBookedWindow is false for today and for a date past the forward window", () => {
    assert.strictEqual(rules.isInBookedWindow("2026-08-10", "2026-08-10"), false);
    assert.strictEqual(rules.isInBookedWindow("2026-08-25", "2026-08-10"), false);
});

test("an approved shift dated beyond the forward window does not count as booked", () => {
    const requests = [
        { id: "R1", staffId: "S1", date: "2026-08-25", startTime: "07:00", endTime: "11:00", status: "APPROVED" }
    ];
    const metrics = rules.getRollingMetrics("S1", requests, [], "2026-08-10");
    assert.strictEqual(metrics.bookedHours, 0);
    assert.strictEqual(metrics.requestedHours, 0);
    assert.strictEqual(metrics.otHours, 0);
});

test("canConfirmWorked is true only for APPROVED dated today or earlier", () => {
    assert.strictEqual(rules.canConfirmWorked({ status: "APPROVED", date: "2026-08-10" }, "2026-08-10"), true);
    assert.strictEqual(rules.canConfirmWorked({ status: "APPROVED", date: "2026-08-09" }, "2026-08-10"), true);
    assert.strictEqual(rules.canConfirmWorked({ status: "APPROVED", date: "2026-08-11" }, "2026-08-10"), false);
    assert.strictEqual(rules.canConfirmWorked({ status: "PARTIALLY_APPROVED", date: "2026-08-09" }, "2026-08-10"), false);
    assert.strictEqual(rules.canConfirmWorked({ status: "WORKED", date: "2026-08-09" }, "2026-08-10"), false);
});

test("needsReconciling is APPROVED and dated strictly before today", () => {
    assert.strictEqual(rules.needsReconciling({ status: "APPROVED", date: "2026-08-09" }, "2026-08-10"), true);
    assert.strictEqual(rules.needsReconciling({ status: "APPROVED", date: "2026-08-10" }, "2026-08-10"), false);
    assert.strictEqual(rules.needsReconciling({ status: "WORKED", date: "2026-08-09" }, "2026-08-10"), false);
});

test("WORKED hours count toward the rolling total", () => {
    const requests = [
        { id: "R1", staffId: "S1", date: "2026-08-08", startTime: "07:00", endTime: "11:00", status: "WORKED" }
    ];
    const metrics = rules.getRollingMetrics("S1", requests, [], "2026-08-10");
    assert.strictEqual(metrics.completedHours, 4);
});

const TODAY = "2026-08-24";
const PRIYA={staffId:"S007",employment:"PART_TIME",fte:.8,stream:"HP"};
const JAMES={staffId:"S006",employment:"FULL_TIME",fte:1,stream:"CN"};
const MARCUS={staffId:"S008",employment:"CASUAL",fte:null,stream:"CN"};
const extra=(id,staff,date,h=8)=>({id,staffId:staff,date,startTime:"07:00",endTime:h===10?"17:00":"15:00",normalStartTime:"",normalEndTime:"",requestKind:"EXTRA_SHIFT",status:"APPROVED"});
test("A: 0.8 extra shifts split chronologically",()=>{const a=extra("A1","S007","2026-08-24"),b=extra("A2","S007","2026-08-25");assert.strictEqual(rules.splitOrdinaryOt(PRIYA,[a],a,TODAY).ordinaryHours,8);assert.strictEqual(rules.splitOrdinaryOt(PRIYA,[a,b],b,TODAY).otHours,.8);});
test("ceiling hours are isolated per staff member", () => {
    const first = extra("STAFF-A", "S1", "2026-08-24");
    const second = extra("STAFF-B", "S2", "2026-08-25");
    const requests = [first, second];
    const profile = staffId => ({ staffId, employment: "PART_TIME", fte: 0.8 });
    for (const [staffId, request] of [["S1", first], ["S2", second]]) {
        const split = rules.splitOrdinaryOt(profile(staffId), requests, request, TODAY);
        assert.strictEqual(split.ordinaryHours, 8);
        assert.strictEqual(split.otHours, 0);
        const metrics = rules.getRollingMetrics(staffId, requests, [], TODAY, { employment: "PART_TIME", fte: 0.8 });
        assert.strictEqual(metrics.otHours, 0);
    }
});
test("same-start extras use createdAt before id as the tie-break", () => {
    const prior = [0, 1, 2, 3].map(i => ({ ...extra("PRIOR" + i, "S008", TODAY), startTime: "06:00", endTime: "14:00", createdAt: `2026-08-24T0${i}:00:00.000Z` }));
    const earlier = { ...extra("Z-LATER-ID", "S008", TODAY), createdAt: "2026-08-24T09:00:00.000Z" };
    const later = { ...extra("A-EARLIER-ID", "S008", TODAY), createdAt: "2026-08-24T10:00:00.000Z" };
    assert.strictEqual(rules.splitOrdinaryOt(MARCUS, [...prior, later, earlier], later, TODAY).ordinaryHours, 0);
    assert.strictEqual(rules.splitOrdinaryOt(MARCUS, [...prior, later, earlier], earlier, TODAY).ordinaryHours, 6);
});
test("B: prior extra hours move split",()=>{const prior={id:"B0",staffId:"S007",date:TODAY,startTime:"15:00",endTime:"18:12",requestKind:"LATE_FINISH",status:"APPROVED"};const a=extra("B1","S007","2026-08-25"),b=extra("B2","S007","2026-08-26");assert.strictEqual(rules.splitOrdinaryOt(PRIYA,[prior,a,b],b,TODAY).otHours,4);});
test("C: late finish is overtime",()=>{const q={id:"C",staffId:"S007",date:TODAY,startTime:"15:00",endTime:"19:00",requestKind:"LATE_FINISH",status:"APPROVED"};assert.strictEqual(rules.splitOrdinaryOt(PRIYA,[q],q,TODAY).otHours,4);});
test("D: early start is overtime",()=>{const q={id:"D",staffId:"S007",date:TODAY,startTime:"05:00",endTime:"07:00",requestKind:"EARLY_START",status:"APPROVED"};assert.strictEqual(rules.splitOrdinaryOt(PRIYA,[q],q,TODAY).otHours,2);});
test("E: full-time extra shift is overtime",()=>{const q=extra("E","S006",TODAY);assert.strictEqual(rules.splitOrdinaryOt(JAMES,[q],q,TODAY).otHours,8);});
test("F: casual fifth shift is 6 ordinary and 2 overtime",()=>{const qs=[0,1,2,3,4].map((d,i)=>extra("F"+i,"S008",`2026-08-${24+d}`));const x=rules.splitOrdinaryOt(MARCUS,qs,qs[4],TODAY);assert.strictEqual(x.ordinaryHours,6);assert.strictEqual(x.otHours,2);});
test("G: rest gap is eight hours",()=>{const a=rules.dutyInterval({...extra("G1","S008","2026-08-24",10),startTime:"21:30",endTime:"07:30"}),b=rules.dutyInterval({...extra("G2","S008","2026-08-25"),startTime:"15:30",endTime:"23:30"});assert.strictEqual(rules.restGapHours(a,b),8);});
test("H: night extra is ten hours",()=>{const q={...extra("H","S007",TODAY,10),startTime:"21:30",endTime:"07:30"};assert.strictEqual(rules.splitOrdinaryOt(PRIYA,[q],q,TODAY).ordinaryHours,10);});
test("I: contracted hours",()=>{assert.strictEqual(rules.contractedHours(PRIYA),60.8);assert.strictEqual(rules.contractedHours(JAMES),76);assert.strictEqual(rules.contractedHours(MARCUS),0);});
test("J: fortnight and week bounds",()=>{assert.deepStrictEqual(rules.payFortnightBounds(TODAY),{start:"2026-08-17",end:"2026-08-30"});assert.deepStrictEqual(rules.payWeekBounds(TODAY),{start:"2026-08-24",end:"2026-08-30"});assert.strictEqual(rules.isInPayFortnight("2026-08-23",TODAY),true);assert.strictEqual(rules.isInPayWeek("2026-08-23",TODAY),false);});

test("extra-shift OT from last fortnight still counts inside the rolling window", () => {
    const extras = [
        extra("P1", "S007", "2026-08-15"),
        extra("P2", "S007", "2026-08-16")
    ];
    const today = "2026-08-25";
    const split = rules.splitOrdinaryOt(PRIYA, extras, extras[1], today);
    assert.strictEqual(split.otHours, 0.8);
    const metrics = rules.getRollingMetrics("S007", extras, [], today, PRIYA);
    assert.strictEqual(metrics.completedHours, 0.8);
    assert.strictEqual(metrics.otHours, 0.8);
});

test("next-fortnight extra is split in its own fortnight, not today's", () => {
    const extras = [
        extra("C1", "S007", "2026-08-29"),
        extra("C2", "S007", "2026-08-30"),
        extra("N1", "S007", "2026-08-31")
    ];
    const split = rules.splitOrdinaryOt(PRIYA, extras, extras[2], "2026-08-25");
    assert.strictEqual(split.ordinaryHours, 8);
    assert.strictEqual(split.otHours, 0);
});

test("casual fifth-extra OT stays in the rolling total after the week rolls", () => {
    const qs = [0, 1, 2, 3, 4].map((d, i) => extra("M" + i, "S008", `2026-08-${24 + d}`));
    const afterWeek = "2026-08-31";
    const metrics = rules.getRollingMetrics("S008", qs, [], afterWeek, MARCUS);
    assert.strictEqual(metrics.completedHours, 2);
    assert.strictEqual(metrics.otHours, 2);
});

test("bookedDates lists only dates that contribute pay-overtime", () => {
    const qs = [0, 1, 2, 3, 4].map((d, i) => extra("M" + i, "S008", `2026-08-${24 + d}`));
    const metrics = rules.getRollingMetrics("S008", qs, [], "2026-08-25", MARCUS);
    assert.strictEqual(metrics.bookedHours, 2);
    assert.deepStrictEqual(metrics.bookedDates, ["2026-08-28"]);
});

test("requestedDates lists only dates that contribute pay-overtime", () => {
    const qs = [0, 1, 2, 3, 4].map((d, i) => extra("M" + i, "S008", `2026-08-${24 + d}`)).map(r => ({ ...r, status: "PENDING_APPROVAL" }));
    const metrics = rules.getRollingMetrics("S008", qs, [], "2026-08-25", MARCUS);
    assert.strictEqual(metrics.requestedHours, 2);
    assert.strictEqual(metrics.bookedHours, 0);
    assert.deepStrictEqual(metrics.requestedDates, ["2026-08-28"]);
});

test("getRollingMetrics ignores overtime dated a month ahead (James 14 h in-window + 4 h late finish)", () => {
    const inWindow = [
        { id: "JW1", staffId: "S006", date: "2026-08-20", startTime: "15:30", endTime: "22:30", normalStartTime: "07:30", normalEndTime: "15:30", requestKind: "LATE_FINISH", status: "APPROVED" },
        { id: "JW2", staffId: "S006", date: "2026-08-22", startTime: "15:30", endTime: "22:30", normalStartTime: "07:30", normalEndTime: "15:30", requestKind: "LATE_FINISH", status: "APPROVED" }
    ];
    const late = { id: "JW3", staffId: "S006", date: "2026-09-24", startTime: "15:30", endTime: "19:30", normalStartTime: "07:30", normalEndTime: "15:30", requestKind: "LATE_FINISH", status: "APPROVED" };
    const metrics = rules.getRollingMetrics("S006", inWindow.concat(late), [], TODAY, JAMES);
    assert.strictEqual(metrics.completedHours, 14);
    assert.strictEqual(metrics.bookedHours, 0);
    assert.strictEqual(metrics.requestedHours, 0);
    assert.strictEqual(metrics.otHours, 14);
});

test("getRollingMetrics ignores requested overtime dated past the forward window", () => {
    const inWindow = { id: "P1", staffId: "S1", date: "2026-08-28", startTime: "09:00", endTime: "13:00", status: "PENDING_APPROVAL" };
    const late = { id: "P2", staffId: "S1", date: "2026-09-24", startTime: "09:00", endTime: "13:00", status: "PENDING_APPROVAL" };
    const metrics = rules.getRollingMetrics("S1", [inWindow, late], [], TODAY);
    assert.strictEqual(metrics.requestedHours, 4);
    assert.deepStrictEqual(metrics.requestedDates, ["2026-08-28"]);
    assert.strictEqual(metrics.otHours, 4);
});

test("getRollingMetrics reshuffles extra-shift overtime onto a later approved extra (Priya 26th candidate + 28th approved)", () => {
    const approved = extra("P28", "S007", "2026-08-28");
    const candidate = extra("P26", "S007", "2026-08-26");
    const metrics = rules.getRollingMetrics("S007", [approved, { ...candidate, status: "APPROVED" }], [], TODAY, PRIYA);
    assert.strictEqual(metrics.otHours, 0.8);
});

const cand = (over = {}) => ({ id: "__new__", staffId: "S1", date: "2026-08-20", startTime: "15:30", endTime: "19:00", normalStartTime: "07:30", normalEndTime: "15:30", requestKind: "LATE_FINISH", rostered: true, fatigueAllowanceFlag: false, status: "PENDING_APPROVAL", ...over });
const VALIDATION_PROFILE = { staffId: "S1", employment: "FULL_TIME", fte: 1, stream: "CN" };
const validationItem = (items, title) => items.find(item => item.title === title);
const assertValidation = (items, level, title, detail) => {
    const item = validationItem(items, title);
    assert.ok(item, `missing ${title}`);
    assert.strictEqual(item.level, level);
    assert.strictEqual(item.title, title);
    assert.strictEqual(item.detail, detail);
};
const assertAbsent = (items, title) => assert.strictEqual(validationItem(items, title), undefined);
const alertDateForTest = date => new Date(...date.split("-").map((v, i) => i === 1 ? Number(v) - 1 : Number(v))).toLocaleDateString("en-AU", { day: "2-digit", month: "short", year: "numeric" });

test("validateCandidate blocks when rostered times are missing", () => {
    const items = rules.validateCandidate(cand({ normalStartTime: "", normalEndTime: "" }), [], [], VALIDATION_PROFILE, TODAY);
    assertValidation(items, "block", "Rostered times required", "Enter the rostered start and finish times, or untick the rostered-on-shift box.");
    assertAbsent(rules.validateCandidate(cand({ rostered: false, normalStartTime: "", normalEndTime: "" }), [], [], VALIDATION_PROFILE, TODAY), "Rostered times required");
});

test("validateCandidate blocks rostered and overtime overlap", () => {
    const items = rules.validateCandidate(cand({ startTime: "14:00" }), [], [], VALIDATION_PROFILE, TODAY);
    assertValidation(items, "block", "Overlapping shift times", "Rostered hours and overtime overlap. Overtime must sit fully outside the rostered shift. This must be fixed before the request can be submitted.");
    assertAbsent(rules.validateCandidate(cand({ startTime: "15:30" }), [], [], VALIDATION_PROFILE, TODAY), "Overlapping shift times");
});

test("validateCandidate blocks a double booking and ignores cancelled requests", () => {
    const other = { id: "OTHER", staffId: "S1", date: "2026-08-20", startTime: "15:30", endTime: "19:00", normalStartTime: "07:30", normalEndTime: "15:30", requestKind: "LATE_FINISH", status: "APPROVED" };
    const request = cand({ requestKind: "EXTRA_SHIFT", rostered: false, normalStartTime: "", normalEndTime: "", startTime: "07:30", endTime: "15:30" });
    assertValidation(rules.validateCandidate(request, [other], [], VALIDATION_PROFILE, TODAY), "block", "Double booking", `Overlaps OTHER on ${alertDateForTest(other.date)} (15:30–19:00) for the same staff member.`);
    assertAbsent(rules.validateCandidate(request, [{ ...other, status: "CANCELLED" }], [], VALIDATION_PROFILE, TODAY), "Double booking");
});

test("validateCandidate warns when minimum rest is below ten hours", () => {
    const other = { id: "REST", staffId: "S1", date: "2026-08-19", startTime: "15:30", endTime: "23:30", normalStartTime: "", normalEndTime: "", requestKind: "EXTRA_SHIFT", status: "APPROVED" };
    assertValidation(rules.validateCandidate(cand(), [other], [], VALIDATION_PROFILE, TODAY), "warn", "Minimum rest warning", "Only 8.0 hours rest separates this duty from another counting duty; less than 10 hours. Ordinary rostered shifts without overtime requests are not visible because there is no roster feed.");
    assertAbsent(rules.validateCandidate(cand(), [{ ...other, endTime: "21:30" }], [], VALIDATION_PROFILE, TODAY), "Minimum rest warning");
});

test("validateCandidate warns when ordinary hours cross the ceiling", () => {
    assertValidation(rules.validateCandidate(cand({ staffId: "S006", requestKind: "EXTRA_SHIFT", rostered: false, normalStartTime: "", normalEndTime: "", startTime: "07:00", endTime: "15:00" }), [], [], JAMES, TODAY), "warn", "Ordinary hours ceiling crossed", "8.0 hrs of this request will be overtime; projected pay fortnight (76 hours) total is 84.0 hrs.");
    assertAbsent(rules.validateCandidate(cand({ staffId: "S007", requestKind: "EXTRA_SHIFT", rostered: false, normalStartTime: "", normalEndTime: "", startTime: "07:00", endTime: "15:00" }), [], [], PRIYA, TODAY), "Ordinary hours ceiling crossed");
});

test("validateCandidate warns when the rolling limit is crossed", () => {
    const prior = Array.from({ length: 4 }, (_, i) => ({ id: "ROLL" + i, staffId: "S1", date: `2026-08-${18 + i}`, startTime: "15:30", endTime: "19:30", normalStartTime: "07:30", normalEndTime: "15:30", requestKind: "LATE_FINISH", status: "APPROVED" }));
    const items = rules.validateCandidate(cand(), prior, [], VALIDATION_PROFILE, TODAY);
    assertValidation(items, "warn", "Rolling overtime limit exceeded", "Rolling overtime will reach <strong>19.5 hrs</strong>, above the 16.0 hr limit.");
    const below = prior.slice(0, 2);
    assertAbsent(rules.validateCandidate(cand(), below, [], VALIDATION_PROFILE, TODAY), "Rolling overtime limit exceeded");
});

test("validateCandidate warns above the single-shift limit and accepts exactly sixteen hours", () => {
    const extraLong = cand({ staffId: "", rostered: false, normalStartTime: "", normalEndTime: "", requestKind: "EXTRA_SHIFT", startTime: "07:00", endTime: "23:30" });
    assertValidation(rules.validateCandidate(extraLong, [], [], null, TODAY), "warn", "Single shift limit exceeded", "Total shift duration will be <strong>16.5 hrs</strong>, above the 16.0 hr limit.");
    assertAbsent(rules.validateCandidate({ ...extraLong, endTime: "23:00" }, [], [], null, TODAY), "Single shift limit exceeded");
    const lateLong = cand({ staffId: "", normalStartTime: "21:30", normalEndTime: "07:30", startTime: "07:30", endTime: "14:00", requestKind: "LATE_FINISH" });
    assertValidation(rules.validateCandidate(lateLong, [], [], null, TODAY), "warn", "Single shift limit exceeded", "Total shift duration will be <strong>16.5 hrs</strong>, above the 16.0 hr limit.");
    assertAbsent(rules.validateCandidate({ ...lateLong, endTime: "13:30" }, [], [], null, TODAY), "Single shift limit exceeded");
});

test("validateCandidate warns for recent sick or emergent leave", () => {
    const leave = { staffId: "S1", leaveType: "Sick", leaveDate: TODAY };
    assertValidation(rules.validateCandidate(cand(), [], [leave], VALIDATION_PROFILE, TODAY), "warn", "Recent sick or emergent leave", "This staff member has taken sick or emergent leave inside the rolling window.");
    assertAbsent(rules.validateCandidate(cand(), [], [{ ...leave, leaveDate: "2026-07-01" }], VALIDATION_PROFILE, TODAY), "Recent sick or emergent leave");
    assertAbsent(rules.validateCandidate(cand({ staffId: "S008" }), [], [leave], MARCUS, TODAY), "Recent sick or emergent leave");
});

test("validateCandidate warns when fatigue allowance is flagged", () => {
    assertValidation(rules.validateCandidate(cand({ fatigueAllowanceFlag: true }), [], [], null, TODAY), "warn", "Fatigue allowance flagged", "This shift is marked as attracting a fatigue allowance. Consider rearranging the shift to avoid it.");
    assertAbsent(rules.validateCandidate(cand(), [], [], null, TODAY), "Fatigue allowance flagged");
});

test("validateCandidate returns only staff-independent items without a staff selection", () => {
    const other = { id: "STAFF-CLASH", staffId: "S1", date: "2026-08-20", startTime: "15:30", endTime: "19:00", normalStartTime: "07:30", normalEndTime: "15:30", requestKind: "LATE_FINISH", status: "APPROVED" };
    const leave = { staffId: "S1", leaveType: "Sick", leaveDate: TODAY };
    const items = rules.validateCandidate(cand({ staffId: "", normalStartTime: "", normalEndTime: "", fatigueAllowanceFlag: true }), [other, ...Array.from({ length: 4 }, (_, i) => extra("STAFF-OT" + i, "S1", `2026-08-${18 + i}`))], [leave], null, TODAY);
    assert.deepStrictEqual(items.map(item => item.title), ["Rostered times required", "Fatigue allowance flagged"]);
});

function seedClashPair(staffId, otherId, candidateId) {
    return {
        other: { id: otherId, staffId, date: "2026-08-04", startTime: "21:30", endTime: "02:30", normalStartTime: "13:30", normalEndTime: "21:30", requestKind: "LATE_FINISH", status: "APPROVED" },
        candidate: { ...cand({ id: candidateId, staffId, date: "2026-08-05", startTime: "01:00", endTime: "06:00", normalStartTime: "07:30", normalEndTime: "15:30", requestKind: "EARLY_START" }) }
    };
}

test("validateCandidate blocks Emily Rodriguez seed clash REQ010 against REQ009", () => {
    const pair = seedClashPair("S003", "REQ009", "REQ010");
    const item = validationItem(rules.validateCandidate(pair.candidate, [pair.other], [], { staffId: "S003", employment: "FULL_TIME", fte: 1, stream: "CN" }, TODAY), "Double booking");
    assert.strictEqual(item.level, "block");
    assert.strictEqual(item.title, "Double booking");
    assert.ok(item.detail.includes("REQ009"));
});

test("validateCandidate blocks Marcus Vance seed clash REQ033 against REQ032", () => {
    const pair = seedClashPair("S008", "REQ032", "REQ033");
    const item = validationItem(rules.validateCandidate(pair.candidate, [pair.other], [], MARCUS, TODAY), "Double booking");
    assert.strictEqual(item.level, "block");
    assert.strictEqual(item.title, "Double booking");
    assert.ok(item.detail.includes("REQ032"));
});

const CCC = { name: "Marcus Brody", role: "CCC / in-charge", levels: [0] };
const TL = { name: "Clara Higgins", role: "Team leader", levels: [0, 1] };
const STAFF = { name: "Sarah Jenkins", role: "Staff", levels: [], staffId: "S001" };
const OTHER_STAFF = { name: "Michael Chang", role: "Staff", levels: [], staffId: "S002" };
const PERMISSION_TODAY = "2026-08-10";
const actionReq = overrides => Object.assign({ id: "R1", staffId: "S001", date: PERMISSION_TODAY, status: "PENDING_APPROVAL", approvedBy: "" }, overrides);

test("permissions enforce sign-off levels and TL override", () => {
    const partial = actionReq({ status: "PARTIALLY_APPROVED", approvedBy: CCC.name });
    assert.strictEqual(rules.canSign(partial, CCC), false);
    assert.ok(!rules.allowedActions(partial, CCC, PERMISSION_TODAY).includes("sign"));
    const override = actionReq({ status: "PARTIALLY_APPROVED", approvedBy: TL.name });
    assert.strictEqual(rules.isTlOverride(override, TL), true);
    assert.strictEqual(rules.canSign(override, TL), true);
    assert.ok(rules.allowedActions(override, TL, PERMISSION_TODAY).includes("sign"));
});

test("id-based sign-off helpers use approvedById", () => {
    const tl = { userId: "U003", role: "Team leader", levels: [0, 1] };
    assert.strictEqual(rules.nextSignoffLevel(actionReq({ approvedById: "" })), 0);
    assert.strictEqual(rules.nextSignoffLevel(actionReq({ approvedById: "U003" })), 1);

    assert.strictEqual(rules.isTlOverride(actionReq({ status: "PARTIALLY_APPROVED", approvedById: "U003" }), tl), true);
    assert.strictEqual(rules.isTlOverride(actionReq({ status: "PARTIALLY_APPROVED", approvedById: "U002" }), tl), false);
    assert.strictEqual(rules.isTlOverride(actionReq({ status: "PENDING_APPROVAL", approvedById: "" }), tl), false);
    assert.ok(rules.allowedActions(actionReq({ status: "PARTIALLY_APPROVED", approvedById: "U003" }), tl, PERMISSION_TODAY).includes("sign"));
});

test("create-time TL approval is not an override", () => {
    assert.strictEqual(rules.createStatus(TL), "APPROVED");
    assert.strictEqual(rules.isTlOverride(actionReq({ approvedBy: "" }), TL), false);
    assert.strictEqual(rules.createStatus(STAFF), "PENDING_APPROVAL");
    assert.strictEqual(rules.createStatus(CCC), "PARTIALLY_APPROVED");
});

test("staff cancellation is limited to their own draft and pending requests", () => {
    for (const status of ["DRAFT", "PENDING_APPROVAL"]) {
        const req = actionReq({ status });
        assert.strictEqual(rules.staffMayCancel(req, STAFF), true);
        assert.ok(rules.allowedActions(req, STAFF, PERMISSION_TODAY).includes("cancel"));
    }
    for (const req of [actionReq({ status: "PARTIALLY_APPROVED" }), actionReq({ status: "APPROVED" }), actionReq({ staffId: "S002", status: "DRAFT" })]) {
        assert.strictEqual(rules.staffMayCancel(req, STAFF), false);
    }
});

test("staff never receives sign, review, or worked actions", () => {
    for (const status of ["PENDING_APPROVAL", "PARTIALLY_APPROVED"]) {
        assert.ok(!rules.allowedActions(actionReq({ status, approvedBy: status === "PARTIALLY_APPROVED" ? CCC.name : "" }), STAFF, PERMISSION_TODAY).some(a => ["sign", "return", "reject"].includes(a)));
    }
    assert.strictEqual(rules.canReview(CCC), false);
    assert.strictEqual(rules.canReview(TL), true);
    assert.strictEqual(rules.canReview(STAFF), false);
});

test("ended requests offer no actions", () => {
    for (const status of ["WORKED", "NOT_WORKED", "CANCELLED", "REJECTED"]) {
        for (const user of [CCC, TL, STAFF]) assert.deepStrictEqual(rules.allowedActions(actionReq({ status }), user, PERMISSION_TODAY), []);
    }
});

test("approved past and present requests offer worked and cancel to signers", () => {
    for (const user of [CCC, TL]) {
        assert.deepStrictEqual(rules.allowedActions(actionReq({ status: "APPROVED", date: PERMISSION_TODAY }), user, PERMISSION_TODAY), ["worked", "cancel"]);
        assert.deepStrictEqual(rules.allowedActions(actionReq({ status: "APPROVED", date: "2026-08-11" }), user, PERMISSION_TODAY), ["cancel"]);
    }
    assert.deepStrictEqual(rules.allowedActions(actionReq({ status: "APPROVED" }), STAFF, PERMISSION_TODAY), []);
});

test("permission matrix preserves action ordering", () => {
    assert.deepStrictEqual(rules.allowedActions(actionReq(), CCC, PERMISSION_TODAY), ["sign", "cancel"]);
    assert.deepStrictEqual(rules.allowedActions(actionReq(), TL, PERMISSION_TODAY), ["sign", "return", "reject", "cancel"]);
    for (const user of [CCC, TL, STAFF]) assert.deepStrictEqual(rules.allowedActions(actionReq({ status: "DRAFT" }), user, PERMISSION_TODAY), ["edit", "cancel"]);
    assert.deepStrictEqual(rules.allowedActions(actionReq({ status: "DRAFT", staffId: "S002" }), STAFF, PERMISSION_TODAY), []);
});
