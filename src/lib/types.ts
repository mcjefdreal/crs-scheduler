export interface Meeting {
	days: number[]; // 0=Mon..6=Sun, but only 0-5 used
	startMin: number; // minutes from midnight
	endMin: number; // minutes from midnight
	type: string; // "lec", "lab", "disc", etc.
	room: string;
}

/** One availability bucket on a CRS row split by restriction group. */
export interface SectionQuota {
	group: string; // e.g. "IB: 2nd year C"
	restrictions: string; // e.g. "For: BS Bio, B SEd (BioEd)(4 slots)"
	slotsLeft: number;
	capacity: number;
	demand: number;
}

export interface Section {
	crn: number;
	code: string; // e.g. "Eng 13 WFU-3"
	units: number;
	meetings: Meeting[];
	instructor: string;
	slotsLeft: number;
	capacity: number;
	demand: number;
	/** Per-restriction availability when CRS splits one section into quota rows. */
	quotas?: SectionQuota[];
	restrictions: string; // e.g. "Arch: For: Arch", "For: Freshman, DECL(20 slots)"
	excluded: boolean; // auto-set by parser if section has access restrictions
}

export interface Course {
	id: string; // unique, e.g. "eng-13"
	name: string; // e.g. "Eng 13"
	sections: Section[];
	sourceUrl: string; // URL where this was scraped from
	scrapedAt: number; // timestamp
	priority: number; // 0-5, higher = preferred (0 = no priority)
}

export interface Schedule {
	/** Stable identity: member CRNs sorted ascending, joined with "-". */
	id: string;
	sections: Section[]; // one per course
	score: number; // priority-weighted score for ranking (background)
	probability: number; // raw probability 0–1 for display
}

export interface ScheduleResult {
	schedules: Schedule[];
	lockedConflict?: boolean; // true when locked CRNs overlap with each other
	/** First conflicting pair of locked CRNs, in lock order. Set when lockedConflict is true. */
	lockedConflictCrns?: [number, number];
	/** Number of complete combinations collected (capped at MAX_EXAMINED). */
	examined?: number;
	/** True when the leaf cap was reached, so more combinations may exist. */
	truncated?: boolean;
	/** Enrolled CRNs that were not found in any loaded course. Set when non-empty. */
	enrolledMissingCrns?: number[];
}

/** Result ordering shown in the results toolbar. */
export type SortKey = 'fit' | 'chance' | 'earliest' | 'freeDays';

/** Async status shared by fetch, refresh, and generation surfaces. */
export interface BusyState {
	kind: 'idle' | 'running' | 'ok' | 'warn' | 'error';
	message: string;
	detail?: string;
	items?: string[];
	progress?: { done: number; total: number };
}
