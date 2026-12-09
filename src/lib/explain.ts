import { doMeetingsOverlap, meetingsGapOK, scoreSection, type ScheduleOptions } from './scheduler';
import type { Course, Schedule, ScheduleResult, Section } from './types';

/** Per-section breakdown of a schedule's fit score. */
export interface SectionExplanation {
	crn: number;
	code: string;
	slotsLeft: number;
	demand: number;
	/**
	 * Raw availability chance, capped at 1 (no early-start or priority factors).
	 * Always 1 when `enrolled` is true.
	 */
	chance: number;
	/**
	 * Effective priority weight used by the ranking math: P1 → 5, P5 → 1,
	 * no priority → 0. The multiplier for one section is `1 + priority * 0.5`.
	 * Always 0 when `enrolled` is true.
	 */
	priority: number;
	/** True when the student is already enrolled in this CRN (guaranteed). */
	enrolled: boolean;
}

/** Full ranking breakdown for one schedule. */
export interface ScheduleExplanation {
	/** Product of each non-enrolled section's raw availability chance. */
	sectionChance: number;
	/** Product of each non-enrolled section's `1 + effectivePriority * 0.5`. */
	priorityMultiplier: number;
	/** `0.5 ^ earlySections` over non-enrolled sections. */
	earlyMultiplier: number;
	/** `0.7 ^ offDayHits`, or 1 when every section is enrolled. */
	dayOffMultiplier: number;
	/** Must equal `schedule.score` within 1e-9. */
	fitScore: number;
	/** Non-enrolled sections with a meeting starting before `options.earliestStartMin`. */
	earlySections: number;
	/** Occupied days that appear in `options.daysOff`, over all sections. */
	offDayHits: number;
	/** Sections the student is already enrolled in. */
	enrolledCount: number;
	/** Sections still requiring a seat (not enrolled). */
	remainingCount: number;
	perSection: SectionExplanation[];
}

const EARLY_PENALTY = 0.5;
const DAY_OFF_PENALTY = 0.7;

/**
 * Effective priority weight used by the scheduler: P1 (highest) → 5,
 * P5 → 1, unset → 0.
 */
export function effectivePriority(course: Course | undefined): number {
	return course?.priority ? 6 - course.priority : 0;
}

/**
 * Recompute the ranking breakdown for a generated schedule.
 *
 * `options` should be the same options passed to `generateSchedules`; the
 * multipliers reflect current preferences. Reproduces the scheduler math with
 * the same multiplication order, so `fitScore` matches `schedule.score`.
 */
export function explainSchedule(
	schedule: Schedule,
	courses: Course[],
	options: ScheduleOptions = {}
): ScheduleExplanation {
	const enrolledList = (options.enrolledCrns ?? []).filter(
		(crn, index, all) => Number.isFinite(crn) && all.indexOf(crn) === index
	);
	const enrolledSet = new Set(enrolledList);

	const courseByCrn = new Map<number, Course>();
	for (const course of courses) {
		for (const section of course.sections) {
			courseByCrn.set(section.crn, course);
		}
	}

	const perSection: SectionExplanation[] = schedule.sections.map((section) => {
		const enrolled = enrolledSet.has(section.crn);
		return {
			crn: section.crn,
			code: section.code,
			slotsLeft: section.slotsLeft,
			demand: section.demand,
			chance: enrolled ? 1 : scoreSection(section, undefined, 0),
			priority: enrolled ? 0 : effectivePriority(courseByCrn.get(section.crn)),
			enrolled
		};
	});

	const pendingEntries = perSection.filter((entry) => !entry.enrolled);
	const enrolledCount = perSection.length - pendingEntries.length;
	const remainingCount = pendingEntries.length;

	const sectionChance = pendingEntries.reduce((product, entry) => product * entry.chance, 1);
	const pendingCourses = new Set<Course>();
	for (const entry of pendingEntries) {
		const course = courseByCrn.get(entry.crn);
		if (course) pendingCourses.add(course);
	}
	const priorityMultiplier = [...pendingCourses].reduce(
		(product, course) => product * (1 + effectivePriority(course) * 0.5),
		1
	);

	const earlySections = schedule.sections.filter(
		(section) =>
			!enrolledSet.has(section.crn) &&
			options.earliestStartMin !== undefined &&
			section.meetings.some((meeting) => meeting.startMin < options.earliestStartMin!)
	).length;
	const earlyMultiplier = Math.pow(EARLY_PENALTY, earlySections);

	const occupied = new Set(
		schedule.sections.flatMap((section) =>
			section.meetings.flatMap((meeting) => meeting.days)
		)
	);
	const offDayHits = (options.daysOff ?? []).filter((day) => occupied.has(day)).length;
	const dayOffMultiplier = remainingCount === 0 ? 1 : Math.pow(DAY_OFF_PENALTY, offDayHits);

	// Mirror generateSchedules exactly: build probability from the same scoring
	// helper over non-enrolled sections, apply the day-off penalty, then the
	// priority factor.
	let probability = schedule.sections.reduce(
		(product, section) =>
			enrolledSet.has(section.crn) ? product : product * scoreSection(section, options, 0),
		1
	);
	probability *= dayOffMultiplier;
	const fitScore = probability * priorityMultiplier;

	return {
		sectionChance,
		priorityMultiplier,
		earlyMultiplier,
		dayOffMultiplier,
		fitScore,
		earlySections,
		offDayHits,
		enrolledCount,
		remainingCount,
		perSection
	};
}

export interface NoScheduleDiagnosis {
	/** Courses with no eligible section after the hard filters. */
	emptyCourses: Array<{ id: string; name: string }>;
	/** First locked pair that conflicts, when locks are the cause. */
	lockedConflictCrns?: [number, number];
	/** Enrolled CRNs missing from the loaded courses, when provided or derivable. */
	enrolledMissingCrns?: number[];
	/** First course pair whose sections all conflict with each other. */
	courseConflict?: {
		courseA: string;
		courseB: string;
		reason: 'overlap' | 'gap';
	};
	/** True when the last generation hit the leaf cap (cap notice, not a failure). */
	truncated: boolean;
}

/** Why a section pair is rejected: direct overlap, or too small a gap. */
function sectionConflict(
	a: Section,
	b: Section,
	minGap: number
): 'overlap' | 'gap' | null {
	let gapFailure = false;
	for (const ma of a.meetings) {
		for (const mb of b.meetings) {
			if (doMeetingsOverlap(ma, mb)) return 'overlap';
			if (minGap > 0 && !meetingsGapOK(ma, mb, minGap)) gapFailure = true;
		}
	}
	return gapFailure ? 'gap' : null;
}

/**
 * Explain why a generation produced no schedules: courses emptied by the hard
 * filters, a conflicting locked pair, or two courses that cannot coexist at
 * all. Complements the cap notice via `truncated`.
 */
export function diagnoseNoSchedules(
	courses: Course[],
	options: ScheduleOptions = {},
	result?: Pick<ScheduleResult, 'lockedConflictCrns' | 'truncated' | 'enrolledMissingCrns'>
): NoScheduleDiagnosis {
	const enrolledList = (options.enrolledCrns ?? []).filter(
		(crn, index, all) => Number.isFinite(crn) && all.indexOf(crn) === index
	);
	const enrolledSet = new Set(enrolledList);
	const guaranteedCrns =
		enrolledList.length > 0
			? [...enrolledList, ...(options.lockedCrns ?? []).filter((crn) => !enrolledSet.has(crn))]
			: (options.lockedCrns ?? []);
	const guaranteedSet = new Set(guaranteedCrns);
	const guaranteedCourseIds = new Set(
		courses
			.filter((course) => course.sections.some((section) => guaranteedSet.has(section.crn)))
			.map((course) => course.id)
	);

	const courseCrns = new Set(
		courses.flatMap((course) => course.sections.map((section) => section.crn))
	);
	const derivedEnrolledMissing = enrolledList.filter((crn) => !courseCrns.has(crn));

	const eligible = courses.map((course) => ({
		course,
		sections: course.sections.filter(
			(section) =>
				!section.excluded &&
				(options.includeZeroSlot || section.slotsLeft > 0) &&
				!options.excludedInstructors?.some(
					(excluded) => section.instructor.toLowerCase() === excluded.toLowerCase()
				)
		)
	}));

	const emptyCourses = eligible
		.filter((entry) => entry.sections.length === 0 && !guaranteedCourseIds.has(entry.course.id))
		.map((entry) => ({ id: entry.course.id, name: entry.course.name }));

	const minGap = options.minGapMinutes ?? 0;
	let lockedConflictCrns = result?.lockedConflictCrns;
	if (!lockedConflictCrns && guaranteedCrns.length > 0) {
		const guaranteedSections: Section[] = [];
		for (const crn of guaranteedCrns) {
			for (const course of courses) {
				const found = course.sections.find((section) => section.crn === crn);
				if (found) {
					guaranteedSections.push(found);
					break;
				}
			}
		}
		outer: for (let i = 0; i < guaranteedSections.length; i++) {
			for (let j = i + 1; j < guaranteedSections.length; j++) {
				if (sectionConflict(guaranteedSections[i], guaranteedSections[j], minGap)) {
					lockedConflictCrns = [guaranteedSections[i].crn, guaranteedSections[j].crn];
					break outer;
				}
			}
		}
	}

	let courseConflict: NoScheduleDiagnosis['courseConflict'];
	for (let i = 0; i < eligible.length && !courseConflict; i++) {
		const a = eligible[i];
		if (a.sections.length === 0) continue;
		for (let j = i + 1; j < eligible.length; j++) {
			const b = eligible[j];
			if (b.sections.length === 0) continue;
			let allConflict = true;
			let anyGap = false;
			for (const sectionA of a.sections) {
				for (const sectionB of b.sections) {
					const conflict = sectionConflict(sectionA, sectionB, minGap);
					if (!conflict) {
						allConflict = false;
						break;
					}
					if (conflict === 'gap') anyGap = true;
				}
				if (!allConflict) break;
			}
			if (allConflict) {
				courseConflict = {
					courseA: a.course.name,
					courseB: b.course.name,
					reason: anyGap ? 'gap' : 'overlap'
				};
				break;
			}
		}
	}

	return {
		emptyCourses,
		lockedConflictCrns,
		enrolledMissingCrns:
			result?.enrolledMissingCrns ??
			(derivedEnrolledMissing.length > 0 ? derivedEnrolledMissing : undefined),
		courseConflict,
		truncated: result?.truncated ?? false
	};
}
