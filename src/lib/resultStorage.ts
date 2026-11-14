import { scheduleId } from './scheduler';
import type { Course, Schedule } from './types';

/** Versioned localStorage key: bump when the stored payload shape changes. */
export const RESULTS_STORAGE_KEY = 'crs-scheduler:results:v1';
export const RESULTS_VERSION = 1 as const;

export interface StoredResults {
	version: typeof RESULTS_VERSION;
	savedAt: number;
	fingerprint: string;
	schedules: Schedule[];
	examined?: number;
	truncated?: boolean;
	/** Already-enrolled CRNs the results were generated with. */
	enrolledCrns?: number[];
}

export interface ResultsMeta {
	examined?: number;
	truncated?: boolean;
	enrolledCrns?: number[];
}

/** Order-insensitive identity of an enrolled CRN set (finite, deduped). */
function enrolledKey(crns: readonly number[]): string {
	return [...new Set(crns.filter((crn) => Number.isFinite(crn)))]
		.sort((a, b) => a - b)
		.join(',');
}

/**
 * Canonical snapshot of everything that makes a result set stale: course ids,
 * scrape timestamps, and each section's CRN / slots / capacity / excluded
 * flag. Course and section order does not matter.
 */
export function courseFingerprint(courses: Course[]): string {
	const canonical = [...courses]
		.sort((a, b) => a.id.localeCompare(b.id))
		.map((course) => {
			const sections = [...course.sections]
				.sort((a, b) => a.crn - b.crn)
				.map((s) => `${s.crn}:${s.slotsLeft}:${s.capacity}:${s.excluded ? 1 : 0}`)
				.join(',');
			return `${course.id}|${course.scrapedAt}|${sections}`;
		})
		.join(';');
	return `v${RESULTS_VERSION}:${canonical}`;
}

function getStorage(): Storage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

function isSchedule(value: unknown): value is Schedule {
	if (!value || typeof value !== 'object') return false;
	const schedule = value as Record<string, unknown>;
	return (
		typeof schedule.id === 'string' &&
		Array.isArray(schedule.sections) &&
		typeof schedule.score === 'number' &&
		typeof schedule.probability === 'number'
	);
}

function isStoredResults(value: unknown): value is StoredResults {
	if (!value || typeof value !== 'object') return false;
	const stored = value as Record<string, unknown>;
	return (
		stored.version === RESULTS_VERSION &&
		typeof stored.fingerprint === 'string' &&
		typeof stored.savedAt === 'number' &&
		Array.isArray(stored.schedules) &&
		stored.schedules.every(isSchedule)
	);
}

/** Persist the last generation. The key is only readable while the data matches. */
export function saveResults(
	courses: Course[],
	schedules: Schedule[],
	meta: ResultsMeta = {}
): boolean {
	const storage = getStorage();
	if (!storage) return false;
	const payload: StoredResults = {
		version: RESULTS_VERSION,
		savedAt: Date.now(),
		fingerprint: courseFingerprint(courses),
		schedules,
		examined: meta.examined,
		truncated: meta.truncated,
		enrolledCrns: meta.enrolledCrns ?? []
	};
	try {
		storage.setItem(RESULTS_STORAGE_KEY, JSON.stringify(payload));
		return true;
	} catch {
		return false;
	}
}

/**
 * Restore the last generation when the stored fingerprint still matches the
 * current courses. Returns null on missing, malformed, or stale data.
 */
export function loadResults(
	courses: Course[],
	enrolledCrns: readonly number[] = []
): StoredResults | null {
	const storage = getStorage();
	if (!storage) return null;
	try {
		const raw = storage.getItem(RESULTS_STORAGE_KEY);
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		if (!isStoredResults(parsed)) return null;
		if (parsed.fingerprint !== courseFingerprint(courses)) return null;
		// A legacy payload without the field counts as an empty set.
		const storedEnrolled = Array.isArray(parsed.enrolledCrns) ? parsed.enrolledCrns : [];
		if (enrolledKey(storedEnrolled) !== enrolledKey(enrolledCrns)) return null;
		return {
			...parsed,
			enrolledCrns: storedEnrolled,
			schedules: parsed.schedules.map((schedule) => ({
				...schedule,
				id: schedule.id || scheduleId(schedule.sections)
			}))
		};
	} catch {
		return null;
	}
}

/** Drop persisted results (called when the user regenerates or clears). */
export function clearResults(): void {
	getStorage()?.removeItem(RESULTS_STORAGE_KEY);
}
