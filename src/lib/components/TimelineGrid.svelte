<script module lang="ts">
	/**
	 * Timetable geometry helpers kept pure so the lane/bounds rules are easy to
	 * audit. `HOUR_PX` mirrors `--timeline-hour` (40px) from layout.css; it is
	 * used only for the text-density thresholds and time-label offsets.
	 */
	export const HOUR_PX = 40;
	export const MIN_HOUR = 360; // 6:00 AM
	export const MAX_START = 480; // 8:00 AM
	export const MIN_END = 1080; // 6:00 PM
	export const MAX_END = 1320; // 10:00 PM

	export function clamp(value: number, low: number, high: number): number {
		return Math.min(Math.max(value, low), high);
	}

	/** Bounds formula from the spec: one hour of padding, whole-hour snap, clamped. */
	export function computeBounds(
		meetings: ReadonlyArray<{ startMin: number; endMin: number }>
	): { start: number; end: number } {
		let min = Number.POSITIVE_INFINITY;
		let max = Number.NEGATIVE_INFINITY;
		for (const meeting of meetings) {
			min = Math.min(min, meeting.startMin);
			max = Math.max(max, meeting.endMin);
		}
		if (!Number.isFinite(min) || !Number.isFinite(max)) {
			return { start: 360, end: 1080 };
		}
		return {
			start: clamp(Math.floor((min - 60) / 60) * 60, MIN_HOUR, MAX_START),
			end: clamp(Math.ceil((max + 60) / 60) * 60, MIN_END, MAX_END)
		};
	}

	/** First lane whose end is at or before `start`; otherwise a new lane. */
	export function assignLanes<T extends { startMin: number; endMin: number }>(
		items: T[]
	): Array<T & { lane: number }> {
		const laneEnds: number[] = [];
		const placed: Array<T & { lane: number }> = [];
		for (const item of items) {
			let lane = laneEnds.findIndex((end) => end <= item.startMin);
			if (lane === -1) {
				lane = laneEnds.length;
				laneEnds.push(item.endMin);
			} else {
				laneEnds[lane] = item.endMin;
			}
			placed.push({ ...item, lane });
		}
		return placed;
	}
</script>

<script lang="ts">
	import type { Meeting, Section } from '$lib/types';
	import { formatTimeRange } from '$lib/format';

	interface Props {
		sections: Section[];
		startMin?: number;
		endMin?: number;
		selectedCrn?: number | null;
		onselect?: (section: Section) => void;
		readonly?: boolean;
		label?: string;
	}

	let {
		sections,
		startMin,
		endMin,
		selectedCrn = null,
		onselect,
		readonly = false,
		label = 'Schedule timetable'
	}: Props = $props();

	const uid = $props.id();
	const tooltipId = `${uid}-tooltip`;

	const DAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
	const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
	const TOOLTIP_WIDTH = 240;
	const TOOLTIP_HEIGHT = 168;
	const TOOLTIP_GAP = 6;
	const VIEWPORT_MARGIN = 8;

	interface Block {
		key: string;
		section: Section;
		meeting: Meeting;
		day: number;
		startMin: number;
		endMin: number;
		color: number;
		lane: number;
		lanes: number;
	}

	interface TooltipState {
		block: Block;
		top: number;
		left: number;
	}

	let hoverTimer: ReturnType<typeof setTimeout> | null = null;
	let tooltip = $state<TooltipState | null>(null);

	const computedBounds = $derived(
		computeBounds(sections.flatMap((section) => section.meetings))
	);
	const start = $derived(startMin ?? computedBounds.start);
	const end = $derived(endMin ?? computedBounds.end);
	const span = $derived(Math.max(end - start, 60));
	const hours = $derived(span / 60);

	const courseCodes = $derived(
		[...new Set(sections.map((section) => courseCodeOf(section.code)))].sort((a, b) =>
			a.localeCompare(b)
		)
	);

	function courseCodeOf(code: string): string {
		const parts = code.trim().split(/\s+/);
		return parts.length > 2 ? parts.slice(0, 2).join(' ') : code.trim();
	}

	function sectionCodeOf(code: string): string {
		const parts = code.trim().split(/\s+/);
		return parts.length > 2 ? parts.slice(2).join(' ') : '';
	}

	function colorFor(section: Section): number {
		const index = courseCodes.indexOf(courseCodeOf(section.code));
		return ((index < 0 ? 0 : index) % 6) + 1;
	}

	const dayBlocks = $derived.by<Block[][]>(() => {
		const days: Block[][] = [[], [], [], [], [], []];
		for (const section of sections) {
			const color = colorFor(section);
			section.meetings.forEach((meeting, meetingIndex) => {
				for (const day of meeting.days) {
					if (day < 0 || day > 5) continue;
					days[day].push({
						key: `${section.crn}-${meetingIndex}-${day}`,
						section,
						meeting,
						day,
						startMin: meeting.startMin,
						endMin: meeting.endMin,
						color,
						lane: 0,
						lanes: 1
					});
				}
			});
		}

		for (const blocks of days) {
			blocks.sort(
				(a, b) =>
					a.startMin - b.startMin ||
					a.endMin - b.endMin ||
					a.section.code.localeCompare(b.section.code)
			);
			const placed = assignLanes(blocks);
			const laneCount = placed.reduce((count, block) => Math.max(count, block.lane + 1), 0);
			for (let i = 0; i < blocks.length; i += 1) {
				blocks[i].lane = placed[i].lane;
				blocks[i].lanes = laneCount;
			}
		}
		return days;
	});

	const hourMarks = $derived.by(() => {
		const marks: Array<{ min: number; topPx: number }> = [];
		for (let min = Math.ceil(start / 60) * 60; min <= end; min += 60) {
			marks.push({ min, topPx: ((min - start) / 60) * HOUR_PX });
		}
		return marks;
	});

	const ruleMarks = $derived.by(() => {
		const marks: Array<{ top: number; kind: 'hour' | 'half' }> = [];
		for (let min = Math.ceil(start / 60) * 60; min < end; min += 60) {
			if (min > start) marks.push({ top: ((min - start) / span) * 100, kind: 'hour' });
		}
		for (let min = Math.ceil(start / 30) * 30; min < end; min += 30) {
			if (min > start && min % 60 !== 0) {
				marks.push({ top: ((min - start) / span) * 100, kind: 'half' });
			}
		}
		return marks;
	});

	const meetingList = $derived.by(() =>
		sections
			.flatMap((section) =>
				section.meetings.map((meeting) => ({ section, meeting }))
			)
			.sort(
				(a, b) =>
					a.meeting.startMin - b.meeting.startMin ||
					a.meeting.endMin - b.meeting.endMin ||
					a.section.code.localeCompare(b.section.code)
			)
	);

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

	function accessibleName(block: Block): string {
		return `${block.section.code}, ${dayNamesOf(block.meeting)}, ${formatTimeRange(
			block.meeting.startMin,
			block.meeting.endMin
		)}, ${roomLabel(block.meeting.room)}`;
	}

	function hourLabel(min: number, isLast: boolean, isFirst: boolean): string {
		const hour = Math.floor(min / 60);
		const hour12 = hour % 12 || 12;
		const meridiem = hour < 12 ? 'AM' : 'PM';
		return hour === 6 || hour === 12 || isLast || isFirst ? `${hour12} ${meridiem}` : `${hour12}`;
	}

	function compactClock(min: number): string {
		const hour = Math.floor(min / 60) % 12 || 12;
		const minutes = min % 60;
		return minutes === 0 ? `${hour}` : `${hour}:${minutes.toString().padStart(2, '0')}`;
	}

	/** Short inline range for blocks: `10:30–12`, `11:30–1`. */
	function compactRange(startMin: number, endMin: number): string {
		return `${compactClock(startMin)}–${compactClock(endMin)}`;
	}

	function blockLayout(block: Block) {
		const visibleStart = Math.max(block.startMin, start);
		const visibleEnd = Math.min(block.endMin, end);
		if (visibleEnd <= visibleStart) return null;

		const top = ((visibleStart - start) / span) * 100;
		const height = ((visibleEnd - visibleStart) / span) * 100;
		const heightPx = ((visibleEnd - visibleStart) / 60) * HOUR_PX;
		const laneCount = Math.max(block.lanes, 1);
		const gap = laneCount > 1 ? 2 : 0;
		const inset = laneCount > 1 ? 1 : 0;
		const mode = heightPx < 28 ? 'line' : heightPx < 44 ? 'compact' : 'full';
		const style = [
			`top: ${top}%`,
			`height: ${height}%`,
			`left: calc(${block.lane} * 100% / ${laneCount} + ${inset}px)`,
			`width: calc(100% / ${laneCount} - ${gap}px)`,
			`--block-bg: var(--color-block-${block.color}-bg)`,
			`--block-rule: var(--color-block-${block.color}-rule)`,
			`--block-ink: var(--color-block-${block.color}-ink)`
		].join('; ');
		return { mode, style };
	}

	function clearHoverTimer() {
		if (hoverTimer !== null) {
			clearTimeout(hoverTimer);
			hoverTimer = null;
		}
	}

	function openTooltip(block: Block, element: HTMLElement) {
		clearHoverTimer();
		const rect = element.getBoundingClientRect();
		const spaceBelow = window.innerHeight - rect.bottom;
		const spaceAbove = rect.top;
		const above = spaceBelow < TOOLTIP_HEIGHT + TOOLTIP_GAP && spaceAbove > spaceBelow;
		const top = above
			? Math.max(VIEWPORT_MARGIN, rect.top - TOOLTIP_GAP - TOOLTIP_HEIGHT)
			: Math.min(
					window.innerHeight - TOOLTIP_HEIGHT - VIEWPORT_MARGIN,
					rect.bottom + TOOLTIP_GAP
				);
		const left = clamp(
			rect.left,
			VIEWPORT_MARGIN,
			Math.max(VIEWPORT_MARGIN, window.innerWidth - TOOLTIP_WIDTH - VIEWPORT_MARGIN)
		);
		tooltip = { block, top, left };
	}

	function scheduleHover(block: Block, element: HTMLElement) {
		clearHoverTimer();
		hoverTimer = setTimeout(() => openTooltip(block, element), 120);
	}

	function closeTooltip() {
		clearHoverTimer();
		tooltip = null;
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') closeTooltip();
	}

	function handleSelect(event: MouseEvent, section: Section) {
		event.preventDefault();
		onselect?.(section);
	}
</script>

<svelte:window onkeydown={handleKeydown} onscroll={closeTooltip} />

<div class="timeline" role="group" aria-label={label}>
	<div class="timeline-scroll" onscroll={closeTooltip}>
		<div class="timetable" style="--hours: {hours}">
			<div class="corner"></div>
			{#each DAY_LABELS as dayLabel (dayLabel)}
				<div class="day-header">{dayLabel}</div>
			{/each}

			<div class="gutter">
				{#each hourMarks as mark, index (mark.min)}
					<span
						class="time-label"
						style="top: {clamp(
							mark.topPx - 7,
							0,
							Math.max(0, hours * HOUR_PX - 14)
						)}px"
					>
						{hourLabel(mark.min, index === hourMarks.length - 1, index === 0)}
					</span>
				{/each}
			</div>

			{#each DAY_LABELS as _, dayIndex (dayIndex)}
				<div class="day-col">
					{#each ruleMarks as mark (mark.kind + mark.top)}
						<div class="rule {mark.kind}" style="top: {mark.top}%"></div>
					{/each}

					{#each dayBlocks[dayIndex] as block (block.key)}
						{@const layout = blockLayout(block)}
						{#if layout}
							{#if readonly}
								<div class="block" style={layout.style}>
									{#if layout.mode === 'line'}
										<span class="block-line">
											<span class="block-line-code">{block.section.code}</span
											><span class="block-line-sep"> · </span
											><span class="block-line-room">{block.meeting.room || 'TBA'}</span>
										</span>
									{:else}
										<span class="block-code">{block.section.code}</span>
										<span class="block-room">{block.meeting.room || 'TBA'}</span>
										{#if layout.mode === 'full'}
											<span class="block-time"
												>{compactRange(block.meeting.startMin, block.meeting.endMin)}</span
											>
										{/if}
									{/if}
								</div>
							{:else}
								<button
									type="button"
									class="block"
									style={layout.style}
									aria-pressed={selectedCrn === block.section.crn}
									aria-label={accessibleName(block)}
									aria-describedby={tooltip && tooltip.block.key === block.key
										? tooltipId
										: undefined}
									onclick={(event) => handleSelect(event, block.section)}
									onfocus={(event) => openTooltip(block, event.currentTarget)}
									onblur={closeTooltip}
									onmouseenter={(event) => scheduleHover(block, event.currentTarget)}
									onmouseleave={closeTooltip}
								>
									{#if layout.mode === 'line'}
										<span class="block-line">
											<span class="block-line-code">{block.section.code}</span
											><span class="block-line-sep"> · </span
											><span class="block-line-room">{block.meeting.room || 'TBA'}</span>
										</span>
									{:else}
										<span class="block-code">{block.section.code}</span>
										<span class="block-room">{block.meeting.room || 'TBA'}</span>
										{#if layout.mode === 'full'}
											<span class="block-time"
												>{compactRange(block.meeting.startMin, block.meeting.endMin)}</span
											>
										{/if}
									{/if}
								</button>
							{/if}
						{/if}
					{/each}
				</div>
			{/each}
		</div>
	</div>

	<ul class="visually-hidden">
		{#each meetingList as item, index (index)}
			<li>
				{item.section.code}, {dayNamesOf(item.meeting)},
				{formatTimeRange(item.meeting.startMin, item.meeting.endMin)},
				{roomLabel(item.meeting.room)}
			</li>
		{/each}
	</ul>

	{#if tooltip}
		<div
			class="popover"
			role="tooltip"
			id={tooltipId}
			style="top: {tooltip.top}px; left: {tooltip.left}px"
		>
			<div class="popover-head">
				<span class="popover-code">{courseCodeOf(tooltip.block.section.code)}</span>
				{#if sectionCodeOf(tooltip.block.section.code)}
					<span class="popover-section">{sectionCodeOf(tooltip.block.section.code)}</span>
				{/if}
				<span class="popover-crn">Class Code {tooltip.block.section.crn}</span>
			</div>
			<dl class="popover-rows">
				<dt>Instructor</dt>
				<dd>{tooltip.block.section.instructor || 'TBA'}</dd>
				<dt>Time</dt>
				<dd
					>{dayNamesOf(tooltip.block.meeting)} ·
					{formatTimeRange(
						tooltip.block.meeting.startMin,
						tooltip.block.meeting.endMin
					)}</dd
				>
				<dt>Room</dt>
				<dd>{tooltip.block.meeting.room || 'TBA'}</dd>
				{#if tooltip.block.section.quotas && tooltip.block.section.quotas.length > 0}
					<dt>Quotas</dt>
					<dd class="popover-quotas">
						{#each tooltip.block.section.quotas as quota, quotaIndex (quotaIndex)}
							<span class="popover-quota">
								<span class="popover-quota-group"
									>{quota.group || `Quota ${quotaIndex + 1}`} · {quota.slotsLeft}/{quota.capacity} ·
									demand {quota.demand}</span
								>
								{#if quota.restrictions}
									<span class="popover-quota-restriction">{quota.restrictions}</span>
								{/if}
							</span>
						{/each}
					</dd>
				{:else}
					<dt>Slots</dt>
					<dd
						>{tooltip.block.section.slotsLeft}/{tooltip.block.section.capacity}</dd
					>
					<dt>Demand</dt>
					<dd>{tooltip.block.section.demand}</dd>
				{/if}
			</dl>
		</div>
	{/if}
</div>

<style>
	.timeline {
		position: relative;
		width: 100%;
	}

	.timeline-scroll {
		overflow-x: auto;
		overscroll-behavior-x: contain;
		background: var(--color-surface);
	}

	.timetable {
		display: grid;
		grid-template-columns: var(--timeline-gutter) repeat(6, minmax(0, 1fr));
		grid-template-rows: 32px calc(var(--hours) * var(--timeline-hour));
		min-width: 560px;
		background: var(--color-surface);
		border-top: 1px solid var(--color-rule);
		border-bottom: 1px solid var(--color-rule);
	}

	.corner {
		position: sticky;
		top: 0;
		left: 0;
		z-index: 4;
		background: var(--color-surface);
		border-bottom: 1px solid var(--color-rule);
	}

	.day-header {
		position: sticky;
		top: 0;
		z-index: 2;
		display: flex;
		align-items: center;
		justify-content: center;
		background: var(--color-surface);
		border-bottom: 1px solid var(--color-rule);
		color: var(--color-ink-3);
		font-family: var(--font-sans);
		font-size: 11px;
		line-height: 14px;
		font-weight: 500;
		letter-spacing: var(--tracking-day);
	}

	.gutter {
		position: sticky;
		left: 0;
		z-index: 3;
		background: var(--color-surface);
	}

	.time-label {
		position: absolute;
		right: 4px;
		color: var(--color-ink-3);
		font-family: var(--font-sans);
		font-size: 11px;
		line-height: 14px;
		font-weight: 500;
		white-space: nowrap;
	}

	.day-col {
		position: relative;
		min-width: 0;
		border-left: 1px solid var(--color-rule);
	}

	.rule {
		position: absolute;
		right: 0;
		left: 0;
		z-index: 0;
		pointer-events: none;
	}

	.rule.hour {
		border-top: 1px solid var(--color-grid-line);
	}

	.rule.half {
		border-top: 1px dashed var(--color-grid-half);
	}

	.block {
		position: absolute;
		z-index: 1;
		display: flex;
		flex-direction: column;
		box-sizing: border-box;
		container-type: inline-size;
		min-height: 22px;
		padding: 4px 6px;
		overflow: hidden;
		border: 1px solid var(--block-rule);
		border-radius: var(--radius-sm);
		background: var(--block-bg);
		color: var(--block-ink);
		font-family: var(--font-sans);
		text-align: left;
	}

	button.block {
		cursor: pointer;
		touch-action: manipulation;
		-webkit-appearance: none;
		appearance: none;
	}

	button.block:hover {
		background: color-mix(in oklab, var(--block-bg), var(--color-ink) 4%);
	}

	.block:focus-visible,
	.block[aria-pressed='true'] {
		outline: var(--focus-ring);
		outline-offset: -2px;
	}

	.block-code {
		overflow: hidden;
		font-family: var(--font-sans);
		font-size: 12px;
		line-height: 14px;
		font-weight: 600;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.block-room,
	.block-time {
		overflow: hidden;
		font-size: 11px;
		line-height: 14px;
		font-weight: 400;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	@container (max-width: 78px) {
		.block-time {
			display: none;
		}
	}

	@container (max-width: 96px) {
		.block-room {
			display: none;
		}

		.block-code {
			white-space: normal;
			overflow-wrap: anywhere;
		}
	}

	.block-line {
		display: block;
		overflow: hidden;
		font-size: 11px;
		line-height: 12px;
		font-weight: 600;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.block-line-room {
		font-weight: 400;
	}

	.block-line-code {
		font-family: var(--font-sans);
	}

	.popover {
		position: fixed;
		z-index: var(--z-popover);
		box-sizing: border-box;
		width: 240px;
		padding: 10px 12px;
		border: 1px solid var(--color-rule);
		border-radius: var(--radius-md);
		background: var(--color-surface);
		box-shadow: var(--shadow-popover);
		color: var(--color-ink);
		pointer-events: none;
	}

	.popover-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 6px;
		margin-bottom: 8px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--color-rule);
	}

	.popover-code {
		font-family: var(--font-sans);
		font-size: 12px;
		line-height: 14px;
		font-weight: 600;
	}

	.popover-section,
	.popover-crn {
		color: var(--color-ink-3);
		font-family: var(--font-sans);
		font-size: 11px;
		line-height: 14px;
	}

	.popover-crn {
		margin-left: auto;
	}

	.popover-rows {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 2px 10px;
		margin: 0;
	}

	.popover-rows dt {
		color: var(--color-ink-3);
		font-size: 11px;
		line-height: 14px;
	}

	.popover-rows dd {
		margin: 0;
		color: var(--color-ink-2);
		font-size: 11px;
		line-height: 14px;
		text-align: right;
	}

	.popover-quota {
		display: block;
	}

	.popover-quota + .popover-quota {
		margin-top: 4px;
	}

	.popover-quota-group {
		display: block;
	}

	.popover-quota-restriction {
		display: block;
		color: var(--color-warn);
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
		border: 0;
	}
</style>
