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
	const guaranteedByCourse = new Map<string, Section[]>();
	const foundCrns = new Set<number>();

	for (const crn of guaranteedCrns) {
		for (const course of courses) {
			const section = course.sections.find((s) => s.crn === crn);
			if (section) {
				guaranteedSections.push(section);
				foundCrns.add(crn);
				const list = guaranteedByCourse.get(course.id);
				if (list) list.push(section);
				else guaranteedByCourse.set(course.id, [section]);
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

	// A section is a lab when a meeting is typed lab; every other section is a
	// lecture. Courses offering both are scheduled as a lec + lab pair whose
	// meeting days match, so neither half can appear alone.
	const isLabSection = (section: Section) =>
		section.meetings.some((meeting) => meeting.type.includes('lab'));
	const sectionDaysKey = (section: Section) =>
		[...new Set(section.meetings.flatMap((meeting) => meeting.days))]
			.sort((a, b) => a - b)
			.join('-');

	// Pairing is required by the course's original composition, not the
	// filtered list: filtering out every lab must not turn the lectures into
	// standalone options.
	const pairRequired = new Set<string>();
	for (const course of courses) {
		const hasLab = course.sections.some(isLabSection);
		const hasLecture = course.sections.some((section) => !isLabSection(section));
		if (hasLab && hasLecture) pairRequired.add(course.id);
	}

	interface CourseUnit {
		options: Section[][];
	}

	const originalById = new Map(courses.map((course) => [course.id, course]));

	const units: CourseUnit[] = [];
	let guaranteedPairIncomplete = false;

	for (const course of filtered) {
		const guaranteed = guaranteedByCourse.get(course.id) ?? [];
		const labs = course.sections.filter(isLabSection);
		const lectures = course.sections.filter((section) => !isLabSection(section));
		const paired = pairRequired.has(course.id);

		if (!paired) {
			if (guaranteed.length > 0 || course.sections.length === 0) continue;
			units.push({ options: course.sections.map((section) => [section]) });
			continue;
		}

		// CS-style lab codes name their lecture: "CS 32 WFR/TVW1" → "CS 32 WFR".
		// Otherwise pair by matching meeting days, then any non-overlapping lab.
		const originalSections = (originalById.get(course.id) ?? course).sections;
		const lectureCodes = new Set(
			originalSections
				.filter((section) => !isLabSection(section))
				.map((section) => section.code.trim())
		);
		const labOwner = (lab: Section): string | null => {
			const slash = lab.code.indexOf('/');
			if (slash < 0) return null;
			const owner = lab.code.slice(0, slash).trim();
			return lectureCodes.has(owner) ? owner : null;
		};
		const explicitlyOwned = new Set(
			originalSections
				.filter(isLabSection)
				.map(labOwner)
				.filter((owner): owner is string => owner !== null)
		);
		const compatible = (a: Section, b: Section) => !sectionsOverlap(a, b);
		const labsFor = (lecture: Section): Section[] => {
			const own = lecture.code.trim();
			if (explicitlyOwned.has(own)) {
				return labs.filter((lab) => labOwner(lab) === own && compatible(lecture, lab));
			}
			const free = labs.filter((lab) => labOwner(lab) === null && compatible(lecture, lab));
			const key = sectionDaysKey(lecture);
			const sameDay = key === '' ? [] : free.filter((lab) => sectionDaysKey(lab) === key);
			return sameDay.length > 0 ? sameDay : free;
		};
		const lecturesFor = (lab: Section): Section[] => {
			const owner = labOwner(lab);
			if (owner !== null) {
				const lecture = lectures.find((entry) => entry.code.trim() === owner);
				return lecture && compatible(lecture, lab) ? [lecture] : [];
			}
			const free = lectures.filter(
				(lecture) => !explicitlyOwned.has(lecture.code.trim()) && compatible(lecture, lab)
			);
			const key = sectionDaysKey(lab);
			const sameDay = key === '' ? [] : free.filter((lecture) => sectionDaysKey(lecture) === key);
			return sameDay.length > 0 ? sameDay : free;
		};

		const guaranteedLectures = guaranteed.filter((section) => !isLabSection(section));
		const guaranteedLabs = guaranteed.filter(isLabSection);
		let options: Section[][];

		if (guaranteedLectures.length > 0 && guaranteedLabs.length > 0) {
			continue; // the pair is already pinned
		} else if (guaranteedLectures.length > 0) {
			options = labsFor(guaranteedLectures[0]).map((lab) => [lab]);
		} else if (guaranteedLabs.length > 0) {
			options = lecturesFor(guaranteedLabs[0]).map((lecture) => [lecture]);
		} else {
			options = lectures.flatMap((lecture) => labsFor(lecture).map((lab) => [lecture, lab]));
		}

		if (options.length === 0) {
			if (guaranteed.length > 0) guaranteedPairIncomplete = true;
			continue;
		}
		units.push({ options });
	}

	if (guaranteedPairIncomplete) {
		return { schedules: [], examined: 0, truncated: false };
	}

	if (units.length === 0 && guaranteedSections.length === 0) {
		return { schedules: [], examined: 0, truncated: false };
	}

	// Build crn → course map so priority applies once per course, not once per
	// section (a paired course has two sections in the schedule).
	const crnToCourse = new Map<number, Course>();
	for (const course of courses) {
		for (const section of course.sections) {
			crnToCourse.set(section.crn, course);
		}
	}

	// MRV: sort units by the number of section options ascending
	const sorted = [...units].sort((a, b) => a.options.length - b.options.length);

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

			// Priority multiplier (kept separate for ranking only). A lab pair
			// belongs to one course, so its priority is counted once.
			const pendingCourses = new Set<Course>();
			for (const section of pending) {
				const course = crnToCourse.get(section.crn);
				if (course) pendingCourses.add(course);
			}
			const priorityMult = [...pendingCourses].reduce(
				(prod, course) => prod * (1 + (course.priority ? 6 - course.priority : 0) * 0.5),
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

		const unit = sorted[courseIdx];
		for (const option of unit.options) {
			const fresh: Section[] = [];
			let blocked = false;
			for (const section of option) {
				if (selected.some((sel) => sel.crn === section.crn)) continue;
				if (selected.some((sel) => sectionsOverlap(sel, section))) {
					blocked = true;
					break;
				}
				const gapViolation =
					opts?.minGapMinutes &&
					opts.minGapMinutes > 0 &&
					selected.some((sel) => sectionsHaveGap(sel, section, opts.minGapMinutes!));
				if (gapViolation) {
					blocked = true;
					break;
				}
				fresh.push(section);
			}
			if (blocked) continue;

			const minGap = opts?.minGapMinutes ?? 0;
			if (minGap > 0) {
				for (let i = 0; i < option.length && !blocked; i++) {
					for (let j = i + 1; j < option.length; j++) {
						if (sectionsHaveGap(option[i], option[j], minGap)) {
							blocked = true;
							break;
						}
					}
				}
			}
			if (blocked) continue;

			selected.push(...fresh);
			backtrack(selected, courseIdx + 1);
			selected.length -= fresh.length;
		}
	}

	backtrack(initialSelected, 0);

	const examined = results.length;
	// Conservative: reaching the cap means further combinations may exist.
	const truncated = examined >= MAX_EXAMINED;
	results.sort((a, b) => b.score - a.score);
	return { schedules: results.slice(0, MAX_SCHEDULES), examined, truncated };
}
