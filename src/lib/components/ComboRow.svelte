<script lang="ts">
	import { formatMeetingDays, formatTimeRange, freeDays } from '$lib/format';
	import type { Schedule } from '$lib/types';

	interface Props {
		schedule: Schedule;
		rank: number;
		selected: boolean;
		checked: boolean;
		onselect: () => void;
		oncheck: () => void;
		onkeydown?: (event: KeyboardEvent) => void;
		/** True when the compare cap is reached and this row is not selected yet. */
		checkDisabled?: boolean;
	}

	let {
		schedule,
		rank,
		selected,
		checked,
		onselect,
		oncheck,
		onkeydown,
		checkDisabled = false
	}: Props = $props();

	const rankLabel = $derived(`#${String(rank).padStart(2, '0')}`);
	const chance = $derived(`${(schedule.probability * 100).toFixed(1)}%`);
	const freeCount = $derived(freeDays(schedule.sections));
	const firstMeeting = $derived.by(() => {
		const meetings = schedule.sections
			.flatMap((section) => section.meetings)
			.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
		return meetings[0] ?? null;
	});
	const compactTime = $derived(
		firstMeeting
			? `${formatMeetingDays(firstMeeting.days)} ${clock(firstMeeting.startMin)}–${clock(firstMeeting.endMin)}`
			: 'No meetings'
	);
	const summary = $derived(
		firstMeeting
			? `${formatMeetingDays(firstMeeting.days)} ${formatTimeRange(
					firstMeeting.startMin,
					firstMeeting.endMin
				)} · ${freeCount} free day${freeCount === 1 ? '' : 's'}`
			: `No meetings · ${freeCount} free day${freeCount === 1 ? '' : 's'}`
	);

	function clock(minutes: number): string {
		const hours = Math.floor(minutes / 60);
		const mins = minutes % 60;
		return `${hours % 12 || 12}:${mins.toString().padStart(2, '0')}`;
	}
</script>

<li class="combo" data-selected={selected}>
	<button
		type="button"
		class="row"
		tabindex={selected ? 0 : -1}
		aria-current={selected ? 'true' : undefined}
		aria-label={`Schedule ${rank}, chance estimate ${chance}, ${summary}`}
		onclick={onselect}
		onkeydown={onkeydown}
	>
		<span class="marker" aria-hidden="true"></span>
		<span class="rank">{rankLabel}</span>
		<span class="chance">{chance}</span>
		<span class="time">{compactTime}</span>
		<span class="free"
			>{freeCount} free<span class="sr-only"> day{freeCount === 1 ? '' : 's'}</span></span
		>
	</button>

	<label class="check">
		<input
			type="checkbox"
			tabindex="-1"
			checked={checked}
			disabled={checkDisabled}
			onchange={() => oncheck()}
		/>
		<span class="sr-only">Compare schedule {rank}</span>
	</label>
</li>

<style>
	.combo {
		position: relative;
		border-bottom: 1px solid var(--color-rule);
	}

	.row {
		display: grid;
		grid-template-columns: 8px 30px minmax(0, 1fr) auto;
		grid-template-rows: 20px 16px;
		align-content: center;
		align-items: center;
		column-gap: 10px;
		row-gap: 2px;
		width: 100%;
		height: 64px;
		padding: 0 40px 0 12px;
		border: 0;
		background-color: transparent;
		color: var(--color-ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.row:hover {
		background-color: var(--color-row-hover);
	}

	.row:focus-visible {
		outline: var(--focus-ring);
		outline-offset: -2px;
	}

	.combo[data-selected='true'] .row {
		background-color: var(--color-row-selected);
	}

	.marker {
		grid-column: 1;
		grid-row: 1 / span 2;
		width: 8px;
		height: 8px;
		background-color: transparent;
	}

	.combo[data-selected='true'] .marker {
		background-color: var(--color-maroon);
	}

	.rank {
		grid-column: 2;
		grid-row: 1;
		color: var(--color-ink-3);
		font-size: 12px;
		line-height: 16px;
	}

	.combo[data-selected='true'] .rank {
		color: var(--color-maroon);
	}

	.chance {
		grid-column: 3;
		grid-row: 1;
		font-size: 15px;
		line-height: 20px;
		font-weight: 600;
	}

	.time {
		grid-column: 2 / span 2;
		grid-row: 2;
		color: var(--color-ink-3);
		font-size: 12px;
		line-height: 16px;
		white-space: nowrap;
	}

	.free {
		grid-column: 4;
		grid-row: 2;
		justify-self: end;
		color: var(--color-ink-3);
		font-size: 11px;
		line-height: 14px;
		white-space: nowrap;
	}

	.check {
		position: absolute;
		top: 50%;
		right: 4px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		transform: translateY(-50%);
		cursor: pointer;
	}

	.check input {
		width: 16px;
		height: 16px;
		margin: 0;
		border: 1.5px solid var(--color-control-border);
		border-radius: var(--radius-xs);
		background-color: var(--color-surface);
		appearance: none;
		cursor: pointer;
	}

	.check input:checked {
		border-color: var(--color-maroon);
		background-color: var(--color-maroon);
	}

	.check input:checked::before {
		content: '';
		display: block;
		width: 8px;
		height: 4px;
		margin: 3px auto 0;
		border-bottom: 1.5px solid var(--color-surface);
		border-left: 1.5px solid var(--color-surface);
		transform: rotate(-45deg);
	}

	.check input:focus-visible {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}

	.check input:disabled {
		border-color: var(--color-rule-strong);
		background-color: var(--color-surface-2);
		cursor: not-allowed;
	}

	.check input:checked:disabled {
		border-color: var(--color-maroon);
		background-color: var(--color-maroon);
	}

	@media (max-width: 1023.98px) {
		.row {
			height: 72px;
			padding-right: 48px;
		}

		.check {
			right: 2px;
			width: 44px;
			height: 44px;
		}

		.check input {
			width: 18px;
			height: 18px;
		}
	}
</style>
