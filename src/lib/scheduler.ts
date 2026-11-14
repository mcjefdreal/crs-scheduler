import type { Course, Meeting, Schedule, ScheduleResult, Section } from './types';

export interface ScheduleOptions {
	/** Minutes from midnight — meetings starting before this are penalized. */
	earliestStartMin?: number;
	/** Minimum minutes between meetings on the same day. 0 = back-to-back OK. */
	minGapMinutes?: number;
	/** Days to avoid (0=Mon..5=Sat). Soft penalty per occupied off-day. */
	daysOff?: number[];
	/** CRNs that MUST be in every schedule (bypass excluded/slotsLeft=0). */
	lockedCrns?: number[];
	/**
	 * CRNs the student is already enrolled in: guaranteed in every schedule,
	 * chance 1.00, and excluded from the priority multiplier.
	 */
	enrolledCrns?: number[];
	/** Instructor names to exclude. Case-insensitive match. */
	excludedInstructors?: string[];
	/** When true, include sections with 0 slots left (for scheduling around enlisted classes). */
	includeZeroSlot?: boolean;
}

/**
 * Check if two meetings overlap in time.
 * Overlap = share any day AND time ranges intersect.
 */
export function doMeetingsOverlap(a: Meeting, b: Meeting): boolean {
	const shareDay = a.days.some((day) => b.days.includes(day));
	if (!shareDay) return false;
	return a.startMin < b.endMin && b.startMin < a.endMin;
}

/** Score a section: how likely student gets in. Higher = better, capped at 1.0. */
export function sectionScore(section: Section): number {
	return Math.min(section.slotsLeft, section.demand) / Math.max(section.demand, 1);
}

const TIME_PENALTY = 0.5;

/**
 * Score a section for ranking: availability chance, times the early-start
 * penalty, times the course-priority boost. Shared with `explain.ts` so the
 * explanation reproduces the scheduler math exactly.
 */
export function scoreSection(section: Section, opts?: ScheduleOptions, priority = 0): number {
	let score = Math.min(section.slotsLeft, section.demand) / Math.max(section.demand, 1);
	const earliest = opts?.earliestStartMin;
	if (earliest !== undefined) {
		const hasEarly = section.meetings.some((m) => m.startMin < earliest);
		if (hasEarly) score *= TIME_PENALTY;
	}
	if (priority > 0) {
		score *= 1 + priority * 0.5;
	}
	return score;
}

function sectionsOverlap(a: Section, b: Section): boolean {
	for (const ma of a.meetings) {
		for (const mb of b.meetings) {
			if (doMeetingsOverlap(ma, mb)) return true;
		}
	}
	return false;
}

/**
 * Check two meetings have sufficient gap on a shared day.
 * If they don't share a day, always OK.
 * If meetings overlap, gap check fails (no gap).
 */
export function meetingsGapOK(a: Meeting, b: Meeting, minGapMinutes: number): boolean {
	const shareDay = a.days.some((day) => b.days.includes(day));
	if (!shareDay) return true;
	// Overlapping meetings have no gap
	if (a.startMin < b.endMin && b.startMin < a.endMin) return false;
	const gap = Math.min(Math.abs(a.endMin - b.startMin), Math.abs(b.endMin - a.startMin));
	return gap >= minGapMinutes;
}

/**
 * Returns true if any meeting pair between sections has insufficient gap
 * (gap < minGap on a shared day).
 */
function sectionsHaveGap(a: Section, b: Section, minGap: number): boolean {
	if (minGap <= 0) return false;
	for (const ma of a.meetings) {
		for (const mb of b.meetings) {
			if (!meetingsGapOK(ma, mb, minGap)) return true;
		}
	}
	return false;
}

const MAX_SCHEDULES = 50;
/**
 * Leaf cap. The old code stopped DFS after 50 leaves and then sorted, so "top
 * 50" was false. Collect up to this many complete combinations, then sort and
 * slice. Measured at ~20 ms for a 6-course / 15,625-combination fixture, so the
 * 5,000 cap stays well under the 150 ms budget.
 */
const MAX_EXAMINED = 5000;

/** Stable schedule identity: member CRNs sorted ascending, joined with "-". */
export function scheduleId(sections: Section[]): string {
	return sections
		.map((s) => s.crn)
		.sort((a, b) => a - b)
		.join('-');
}

/**
 * Generate non-overlapping schedule combinations from a list of courses.
 * Uses backtracking with MRV ordering and overlap pruning.
 * Collects up to MAX_EXAMINED leaves, then returns the top MAX_SCHEDULES
 * sorted by score descending wrapped in a ScheduleResult.
 */
export function generateSchedules(courses: Course[], opts?: ScheduleOptions): ScheduleResult {
	// ---- Enrolled + locked CRNs (guaranteed sections) ----
	// Finite enrolled CRNs, deduped in input order.
	const enrolledList = (opts?.enrolledCrns ?? []).filter(
		(crn, index, all) => Number.isFinite(crn) && all.indexOf(crn) === index
	);
	const enrolledSet = new Set(enrolledList);
	// With no enrolled CRNs the legacy locked array is used untouched (including
	// duplicates) so the no-enrollment path stays byte-identical.
	const guaranteedCrns =
		enrolledList.length > 0
			? [...enrolledList, ...(opts?.lockedCrns ?? []).filter((crn) => !enrolledSet.has(crn))]
			: (opts?.lockedCrns ?? []);

	const guaranteedSections: Section[] = [];
	const guaranteedCourseIds = new Set<string>();
	const foundCrns = new Set<number>();

	for (const crn of guaranteedCrns) {
		for (const course of courses) {
			const section = course.sections.find((s) => s.crn === crn);
			if (section) {
				guaranteedSections.push(section);
				guaranteedCourseIds.add(course.id);
				foundCrns.add(crn);
				break;
			}
		}
	}

	// Enrolled CRNs are mandatory: report any the loaded courses don't contain.
	const enrolledMissing = enrolledList.filter((crn) => !foundCrns.has(crn));
	if (enrolledMissing.length > 0) {
		return { schedules: [], enrolledMissingCrns: enrolledMissing, examined: 0, truncated: false };
	}

	// Check guaranteed sections don't overlap with each other
	for (let i = 0; i < guaranteedSections.length; i++) {
		for (let j = i + 1; j < guaranteedSections.length; j++) {
			const overlaps = sectionsOverlap(guaranteedSections[i], guaranteedSections[j]);
			const gapFails =
				!overlaps &&
				!!opts?.minGapMinutes &&
				opts.minGapMinutes > 0 &&
				sectionsHaveGap(guaranteedSections[i], guaranteedSections[j], opts.minGapMinutes);
			if (overlaps || gapFails) {
				return {
					schedules: [],
					lockedConflict: true,
					lockedConflictCrns: [guaranteedSections[i].crn, guaranteedSections[j].crn],
					examined: 0,
					truncated: false
				};
			}
		}
	}

	// ---- Pre-processing: filter exclusions + instructor exclusion ----
	const filtered = courses.map((c) => ({
		...c,
		sections: c.sections.filter(
			(s) =>
				!s.excluded &&
				(opts?.includeZeroSlot || s.slotsLeft > 0) &&
				!opts?.excludedInstructors?.some(
					(excl) => s.instructor.toLowerCase() === excl.toLowerCase()
				)
		)
	}));
	const valid = filtered.filter((c) => c.sections.length > 0 && !guaranteedCourseIds.has(c.id));

	if (valid.length === 0 && guaranteedSections.length === 0) {
		return { schedules: [], examined: 0, truncated: false };
	}

	// Build crn → course priority map
	const crnToPriority = new Map<number, number>();
	for (const course of courses) {
		for (const section of course.sections) {
			// Invert: P1 (value 1) = highest → effective weight 5
			crnToPriority.set(section.crn, course.priority ? 6 - course.priority : 0);
		}
	}

	// MRV: sort courses by section count ascending
	const sorted = [...valid].sort((a, b) => a.sections.length - b.sections.length);

	const results: Schedule[] = [];
	// Guaranteed sections seed the DFS, deduped by CRN (a CRN can be both
	// enrolled and locked).
	const initialSelected: Section[] = [];
	const initialCrns = new Set<number>();
	for (const section of guaranteedSections) {
		if (initialCrns.has(section.crn)) continue;
		initialCrns.add(section.crn);
		initialSelected.push(section);
	}

	function backtrack(selected: Section[], courseIdx: number) {
		if (results.length >= MAX_EXAMINED) return;

		if (courseIdx === sorted.length) {
			// Enrolled sections are guaranteed: chance 1, no priority boost.
			const pending = selected.filter((s) => !enrolledSet.has(s.crn));

			// Raw probability: product of section scores WITHOUT priority boost
			let probability = pending.reduce((prod, s) => prod * scoreSection(s, opts, 0), 1);

			// Day-off penalty. Occupied days come from all selected sections; a
			// schedule made only of enrolled sections is already guaranteed.
			let dayoffPenalty = 1;
			if (pending.length > 0 && opts?.daysOff && opts.daysOff.length > 0) {
				const occupiedDays = new Set(selected.flatMap((s) => s.meetings.flatMap((m) => m.days)));
				const violations = opts.daysOff.filter((d) => occupiedDays.has(d)).length;
				dayoffPenalty = Math.pow(0.7, violations);
			}
			probability *= dayoffPenalty;

			// Priority multiplier (kept separate for ranking only)
			const priorityMult = pending.reduce(
				(prod, s) => prod * (1 + (crnToPriority.get(s.crn) ?? 0) * 0.5),
				1
			);

			results.push({
				id: scheduleId(selected),
				sections: [...selected],
				score: probability * priorityMult,
				probability
			});
			return;
		}

		const course = sorted[courseIdx];
		for (const section of course.sections) {
			const hasOverlap = selected.some((sel) => sectionsOverlap(sel, section));
			if (hasOverlap) continue;

			const gapViolation =
				opts?.minGapMinutes &&
				opts.minGapMinutes > 0 &&
				selected.some((sel) => sectionsHaveGap(sel, section, opts.minGapMinutes!));
			if (gapViolation) continue;

			selected.push(section);
			backtrack(selected, courseIdx + 1);
			selected.pop();
		}
	}

	backtrack(initialSelected, 0);

	const examined = results.length;
	// Conservative: reaching the cap means further combinations may exist.
	const truncated = examined >= MAX_EXAMINED;
	results.sort((a, b) => b.score - a.score);
	return { schedules: results.slice(0, MAX_SCHEDULES), examined, truncated };
}
