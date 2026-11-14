<script lang="ts">
	import type { Meeting, Section } from '$lib/types';
	import { formatTime, formatTimeRange } from '$lib/format';

	interface Props {
		sections: Section[];
		selectedCrn?: number | null;
		onselect?: (section: Section) => void;
	}

	let { sections, selectedCrn = null, onselect }: Props = $props();

	const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
	const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

	interface AgendaEntry {
		key: string;
		section: Section;
		meeting: Meeting;
	}

	interface AgendaGroup {
		day: number;
		label: string;
		name: string;
		entries: AgendaEntry[];
	}

	const groups = $derived.by<AgendaGroup[]>(() => {
		const days: AgendaEntry[][] = [[], [], [], [], [], []];
		for (const section of sections) {
			section.meetings.forEach((meeting, meetingIndex) => {
				for (const day of meeting.days) {
					if (day < 0 || day > 5) continue;
					days[day].push({
						key: `${section.crn}-${meetingIndex}`,
						section,
						meeting
					});
				}
			});
		}

		const result: AgendaGroup[] = [];
		for (let day = 0; day < days.length; day += 1) {
			if (days[day].length === 0) continue;
			days[day].sort(
				(a, b) =>
					a.meeting.startMin - b.meeting.startMin ||
					a.meeting.endMin - b.meeting.endMin ||
					a.section.code.localeCompare(b.section.code)
			);
			result.push({
				day,
				label: DAY_LABELS[day],
				name: DAY_NAMES[day],
				entries: days[day]
			});
		}
		return result;
	});

	function dayNamesOf(meeting: Meeting): string {
		return meeting.days
			.map((day) => DAY_NAMES[day] ?? '')
			.filter((name) => name.length > 0)
			.join(' ');
	}

	function roomLabel(room: string): string {
		const trimmed = room.trim();
		if (!trimmed) return 'Room TBA';
		if (/^(room|rm)\.?\s/i.test(trimmed)) return trimmed;
		return `Room ${trimmed}`;
	}

	function accessibleName(entry: AgendaEntry): string {
		return `${entry.section.code}, ${dayNamesOf(entry.meeting)}, ${formatTimeRange(
			entry.meeting.startMin,
			entry.meeting.endMin
		)}, ${roomLabel(entry.meeting.room)}`;
	}

	function handleSelect(event: MouseEvent, section: Section) {
		event.preventDefault();
		onselect?.(section);
	}
</script>

<div class="agenda">
	{#each groups as group (group.day)}
		<section class="day" aria-label={group.name}>
			<h3 class="day-heading">{group.label}</h3>
			<ul class="rows">
				{#each group.entries as entry (entry.key)}
					<li>
						<button
							type="button"
							class="row"
							aria-pressed={selectedCrn === entry.section.crn}
							aria-label={accessibleName(entry)}
							onclick={(event) => handleSelect(event, entry.section)}
						>
							<span class="time">
								<span class="time-line">{formatTime(entry.meeting.startMin)}</span>
								<span class="time-line">{formatTime(entry.meeting.endMin)}</span>
							</span>
							<span class="body">
								<span class="code">{entry.section.code}</span>
								<span class="instructor">{entry.section.instructor || 'TBA'}</span>
							</span>
							<span class="room">{entry.meeting.room || 'TBA'}</span>
						</button>
					</li>
				{/each}
			</ul>
		</section>
	{/each}

	{#if groups.length === 0}
		<p class="empty">No meetings</p>
	{/if}
</div>

<style>
	.agenda {
		width: 100%;
	}

	.day-heading {
		margin: 0;
		padding: 8px 0 6px;
		color: var(--color-ink-3);
		font-family: var(--font-sans);
		font-size: 11px;
		line-height: 14px;
		font-weight: 500;
		letter-spacing: var(--tracking-day);
	}

	.rows {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.row {
		display: grid;
		grid-template-columns: 96px minmax(0, 1fr) auto;
		gap: 10px;
		align-items: center;
		width: 100%;
		min-height: 48px;
		padding: 6px 0;
		border: 0;
		border-bottom: 1px solid var(--color-rule);
		background: transparent;
		color: var(--color-ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.row:hover {
		background: var(--color-row-hover);
	}

	.row:focus-visible {
		outline: var(--focus-ring);
		outline-offset: -2px;
	}

	.row[aria-pressed='true'] {
		background: var(--color-row-selected);
		outline: var(--focus-ring);
		outline-offset: -2px;
	}

	.time {
		display: flex;
		flex-direction: column;
		gap: 1px;
		width: 96px;
		color: var(--color-ink-3);
		font-family: var(--font-sans);
		font-size: 11px;
		line-height: 14px;
		font-weight: 500;
		white-space: nowrap;
	}

	.time-line {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.body {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.code {
		overflow: hidden;
		font-family: var(--font-sans);
		font-size: 12px;
		line-height: 16px;
		font-weight: 600;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.instructor {
		overflow: hidden;
		color: var(--color-ink-2);
		font-family: var(--font-sans);
		font-size: 12px;
		line-height: 16px;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.room {
		overflow: hidden;
		max-width: 112px;
		color: var(--color-ink-3);
		font-family: var(--font-sans);
		font-size: 11px;
		line-height: 14px;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.empty {
		margin: 0;
		padding: 16px 0;
		border-top: 1px solid var(--color-rule);
		color: var(--color-ink-3);
		font-size: 12px;
		line-height: 16px;
	}
</style>
