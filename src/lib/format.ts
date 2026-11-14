import type { Meeting, Section } from './types';

/** Compact single-letter day labels, matching the CRS convention (H = Thursday). */
export const DAY_LETTERS = ['M', 'T', 'W', 'H', 'F', 'S'] as const;

/** Days considered by `freeDays`: Mon–Sat. */
const WEEK_DAYS = [0, 1, 2, 3, 4, 5] as const;

/** Format minutes from midnight as 12-hour clock, e.g. `7:00 AM`. */
export function formatTime(min: number): string {
	const h = Math.floor(min / 60);
	const m = min % 60;
	const ampm = h >= 12 ? 'PM' : 'AM';
	const h12 = h % 12 || 12;
	return `${h12}:${m.toString().padStart(2, '0')} ${ampm}`;
}

/**
 * Format a start/end pair with an en dash. When both ends share a meridiem,
 * it is shown once: `8:30–10:00 AM`; otherwise both are shown:
 * `11:30 AM–1:00 PM`.
 */
export function formatTimeRange(startMin: number, endMin: number): string {
	const start = formatTime(startMin);
	const end = formatTime(endMin);
	if (start.slice(-2) === end.slice(-2)) {
		return `${start.slice(0, -3)}–${end}`;
	}
	return `${start}–${end}`;
}

/** Compact day list, e.g. `MWF`. */
export function formatMeetingDays(days: number[]): string {
	return days.map((day) => DAY_LETTERS[day] ?? '?').join('');
}

/** One-line meeting summary, e.g. `MW 8:30–10:00 AM LEC Rm 123`. */
export function formatMeeting(meeting: Meeting): string {
	return [
		formatMeetingDays(meeting.days),
		formatTimeRange(meeting.startMin, meeting.endMin),
		meeting.type.toUpperCase(),
		meeting.room
	]
		.filter(Boolean)
		.join(' ');
}

/** Sum of units across the given sections. */
export function totalUnits(sections: Section[]): number {
	return sections.reduce(
		(sum, section) => sum + (Number.isFinite(section.units) ? section.units : 0),
		0
	);
}

/** Number of distinct days (0=Mon..5=Sat) that have at least one meeting. */
export function dayCount(sections: Section[]): number {
	return new Set(sections.flatMap((s) => s.meetings.flatMap((m) => m.days))).size;
}

/**
 * Days without any meeting. Defaults to the Mon–Sat week, so a schedule with
 * classes on four days has two free days.
 */
export function freeDays(sections: Section[], days: readonly number[] = WEEK_DAYS): number {
	const occupied = new Set(sections.flatMap((s) => s.meetings.flatMap((m) => m.days)));
	return days.filter((day) => !occupied.has(day)).length;
}

/** Earliest meeting start in the set, or null when there are no meetings. */
export function earliestStartMin(sections: Section[]): number | null {
	let earliest: number | null = null;
	for (const section of sections) {
		for (const meeting of section.meetings) {
			if (earliest === null || meeting.startMin < earliest) earliest = meeting.startMin;
		}
	}
	return earliest;
}

/** Latest meeting end in the set, or null when there are no meetings. */
export function latestEndMin(sections: Section[]): number | null {
	let latest: number | null = null;
	for (const section of sections) {
		for (const meeting of section.meetings) {
			if (latest === null || meeting.endMin > latest) latest = meeting.endMin;
		}
	}
	return latest;
}

/**
 * Total idle minutes between consecutive meetings on the same day, summed
 * across the week. Overlapping meetings are merged before gaps are measured.
 */
export function gapMinutes(sections: Section[]): number {
	const byDay = new Map<number, Array<[number, number]>>();
	for (const section of sections) {
		for (const meeting of section.meetings) {
			for (const day of meeting.days) {
				const intervals = byDay.get(day);
				if (intervals) intervals.push([meeting.startMin, meeting.endMin]);
				else byDay.set(day, [[meeting.startMin, meeting.endMin]]);
			}
		}
	}

	let total = 0;
	for (const intervals of byDay.values()) {
		intervals.sort((a, b) => a[0] - b[0]);
		let cursor = intervals[0][1];
		for (let i = 1; i < intervals.length; i++) {
			if (intervals[i][0] > cursor) total += intervals[i][0] - cursor;
			cursor = Math.max(cursor, intervals[i][1]);
		}
	}
	return total;
}
