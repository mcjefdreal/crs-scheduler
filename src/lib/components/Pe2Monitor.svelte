<script lang="ts">
	import { batchLetterUrl, isTermCode, parseCRSHtml, TERM_CODE_STORAGE_KEY } from '$lib';
	import Icon from './Icon.svelte';
	import Notice from './Notice.svelte';

	type Pe2Status = 'new' | 'unchanged' | 'gone';
	interface Pe2Section {
		code: string;
		slotsLeft: number;
		capacity: number;
		status: Pe2Status;
	}

	interface Props {
		termCode: string;
	}

	let { termCode }: Props = $props();

	const LS_PE2_SECTIONS = 'pe2-sections';
	const LS_PE2_PREV = 'pe2-previous';
	const LS_PE2_FETCHED = 'pe2-fetched-at';
	const LS_PE2_SHOW_ALL = 'pe2-show-all';
	const LS_PE2_TERM = 'pe2-term';

	const uid = $props.id();

	// Safe during SSR and in storage-restricted browsers.
	function readStorage(key: string): string | null {
		try {
			return localStorage.getItem(key);
		} catch {
			return null;
		}
	}

	// The page adopts the stored term in onMount, so the panel must match the
	// cache against that term rather than the first-paint inferred one.
	// svelte-ignore state_referenced_locally
	const initialTermCode = termCode;
	const storedPageTerm = readStorage(TERM_CODE_STORAGE_KEY);
	const cacheTerm = isTermCode(storedPageTerm) ? storedPageTerm : initialTermCode;
	const storedPe2Term = readStorage(LS_PE2_TERM);
	const termMatches = storedPe2Term === cacheTerm;

	let pe2Sections = $state<Pe2Section[]>(termMatches ? loadJson(LS_PE2_SECTIONS, []) : []);
	let previousSections = $state<Array<{ code: string; slotsLeft: number; capacity: number }>>(
		termMatches ? loadJson(LS_PE2_PREV, []) : []
	);
	let isPe2Fetching = $state(false);
	let pe2Error = $state<string | null>(null);
	let pe2FetchedAt = $state<number | null>(termMatches ? loadJson(LS_PE2_FETCHED, null) : null);
	let showAllPe2 = $state(loadJson(LS_PE2_SHOW_ALL, false));
	let pe2Search = $state('');

	let pe2DataTerm = cacheTerm;

	function loadJson<T>(key: string, fallback: T): T {
		try {
			const raw = localStorage.getItem(key);
			return raw ? JSON.parse(raw) : fallback;
		} catch {
			return fallback;
		}
	}

	function persist(term: string = pe2DataTerm) {
		localStorage.setItem(LS_PE2_SECTIONS, JSON.stringify(pe2Sections));
		localStorage.setItem(LS_PE2_PREV, JSON.stringify(previousSections));
		localStorage.setItem(LS_PE2_FETCHED, JSON.stringify(pe2FetchedAt));
		localStorage.setItem(LS_PE2_SHOW_ALL, JSON.stringify(showAllPe2));
		// Written last so a partial write cannot relabel stale sections.
		localStorage.setItem(LS_PE2_TERM, term);
	}

	$effect(() => {
		const current = termCode;
		const stored = readStorage(TERM_CODE_STORAGE_KEY);
		const target = isTermCode(stored) ? stored : current;
		if (pe2DataTerm === target) return;
		pe2DataTerm = target;
		pe2Sections = [];
		previousSections = [];
		pe2FetchedAt = null;
		pe2Error = null;
		pe2Search = '';
		persist(target);
	});

	const visibleCount = $derived(pe2Sections.filter((s) => s.status !== 'gone').length);

	const filteredPe2Sections = $derived(
		pe2Sections.filter((s) => {
			const term = pe2Search.trim().toLowerCase();
			if (!term) return true;
			return s.code.toLowerCase().includes(term);
		})
	);

	const checkedLabel = $derived(
		pe2FetchedAt
			? new Date(pe2FetchedAt).toLocaleTimeString([], {
					hour: '2-digit',
					minute: '2-digit'
				})
			: null
	);

	const sectionLabel = $derived(
		`${visibleCount} ${visibleCount === 1 ? 'section' : 'sections'}`
	);

	function slotText(section: Pe2Section): string {
		return section.capacity > 0
			? `${section.slotsLeft} / ${section.capacity} slots`
			: `${section.slotsLeft} slots left`;
	}

	function statusText(section: Pe2Section): string {
		if (section.status === 'new') return 'New';
		if (section.status === 'gone') return 'Gone';
		if (section.slotsLeft > 0) return `${section.slotsLeft} left`;
		return 'Full';
	}

	function statusTone(section: Pe2Section): 'info' | 'danger' | 'ok' | 'warn' {
		if (section.status === 'new') return 'info';
		if (section.status === 'gone') return 'danger';
		if (section.slotsLeft > 0) return 'ok';
		return 'warn';
	}

	async function fetchPe2() {
		const requestedTerm = termCode;
		pe2Error = null;
		isPe2Fetching = true;
		try {
			const res = await fetch('/api/fetch-crs', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ url: batchLetterUrl(requestedTerm, 'P') })
			});
			if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
			const data = await res.json();
			if (requestedTerm !== termCode) return;
			const sections = parseCRSHtml(data.html);

			const fresh = sections
				.filter((s) => s.code.toUpperCase().startsWith('PE 2'))
				.filter((s) => showAllPe2 || s.slotsLeft > 0)
				.map((s) => ({ code: s.code, slotsLeft: s.slotsLeft, capacity: s.capacity }))
				.sort((a, b) => a.code.localeCompare(b.code));

			const previousCodes = new Set(previousSections.map((s) => s.code));
			const freshCodes = new Set(fresh.map((s) => s.code));

			const current: Pe2Section[] = fresh.map((s) => ({
				...s,
				status: previousCodes.size === 0 || previousCodes.has(s.code) ? 'unchanged' : 'new'
			}));

			const gone: Pe2Section[] = previousSections
				.filter((s) => !freshCodes.has(s.code))
				.map((s) => ({ ...s, status: 'gone' as Pe2Status }));

			pe2Sections = [...current, ...gone];
			previousSections = fresh;
			pe2FetchedAt = Date.now();
			persist();
		} catch (err) {
			if (requestedTerm === termCode) {
				pe2Error = err instanceof Error ? err.message : 'Failed to fetch PE 2 classes.';
			}
		} finally {
			isPe2Fetching = false;
		}
	}

	function handleShowAllChange(event: Event) {
		showAllPe2 = (event.currentTarget as HTMLInputElement).checked;
		persist();
		void fetchPe2();
	}
</script>

<section class="pe2" aria-labelledby={`${uid}-title`}>
	<details class="pe2-details">
		<summary class="pe2-summary">
			<span class="chev" aria-hidden="true"><Icon name="chevron" size={16} /></span>
			<span class="pe2-heading">
				<span id={`${uid}-title`} class="pe2-title">PE 2 availability</span>
				<span class="pe2-meta">
					{checkedLabel ? `Checked ${checkedLabel}` : 'Not checked yet'}
				</span>
			</span>
			<span class="pe2-count">{sectionLabel}</span>
		</summary>

		<div class="pe2-body">
			<div class="pe2-controls">
				<label class="full-toggle" for={`${uid}-show-all`}>
					<input
						id={`${uid}-show-all`}
						class="checkbox"
						type="checkbox"
						checked={showAllPe2}
						onchange={handleShowAllChange}
					/>
					<span>Show full sections</span>
				</label>
				<button
					type="button"
					class="btn btn-secondary refresh-btn"
					disabled={isPe2Fetching}
					onclick={fetchPe2}
				>
					{isPe2Fetching ? 'Refreshing…' : 'Refresh'}
				</button>
			</div>

			{#if isPe2Fetching}
				<p class="progress-text" aria-live="polite">Refreshing PE 2 availability…</p>
			{/if}

			{#if pe2Error}
				<div class="notice-slot">
					<Notice
						kind="danger"
						title="Could not refresh PE 2 availability"
						detail={pe2Error}
					/>
				</div>
			{/if}

			<div class="field">
				<label class="label" for={`${uid}-search`}>Search PE 2 sections</label>
				<input
					id={`${uid}-search`}
					class="input"
					type="search"
					autocomplete="off"
					placeholder="PE 2 Varsity"
					bind:value={pe2Search}
				/>
				{#if pe2Search.trim()}
					<p class="meta count-text">
						{filteredPe2Sections.length} of {pe2Sections.length} sections
					</p>
				{/if}
			</div>

			{#if pe2Sections.length === 0}
				<div class="empty">
					{#if pe2FetchedAt === null}
						<p class="empty-title">Check PE 2 availability</p>
						<p class="empty-body">Refresh to see open sections.</p>
					{:else}
						<p class="empty-title">No open PE 2 classes</p>
						<p class="empty-body">
							Check back later or turn on “Show full sections”.
						</p>
					{/if}
				</div>
			{:else}
				<ul class="pe2-list">
					{#each filteredPe2Sections as section (section.code + '-' + section.status)}
						<li class="pe2-row" data-status={section.status}>
							<div class="pe2-info">
								<span class="pe2-code mono">{section.code}</span>
								<span class="pe2-slots">{slotText(section)}</span>
							</div>
							<span class="tag pe2-status" data-tone={statusTone(section)}>
								{statusText(section)}
							</span>
						</li>
					{:else}
						<li class="empty-row">No sections match “{pe2Search.trim()}”.</li>
					{/each}
				</ul>
			{/if}
		</div>
	</details>
</section>

<style>
	.pe2 {
		padding: 24px 0 0;
		border-top: 1px solid var(--color-rule);
	}

	.pe2-summary {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		list-style: none;
		cursor: pointer;
	}

	.pe2-summary::-webkit-details-marker {
		display: none;
	}

	.chev {
		display: inline-flex;
		flex: none;
		color: var(--color-ink-3);
		transition: transform var(--dur-1) var(--ease-out);
	}

	.pe2-details[open] .chev {
		transform: rotate(90deg);
	}

	.pe2-heading {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.pe2-title {
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 600;
	}

	.pe2-meta {
		overflow: hidden;
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		color: var(--color-ink-3);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.pe2-count {
		flex: none;
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		color: var(--color-ink-3);
	}

	.pe2-body {
		padding-top: 8px;
	}

	.pe2-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 12px;
	}

	.full-toggle {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 32px;
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		color: var(--color-ink);
		cursor: pointer;
	}

	.checkbox {
		appearance: none;
		flex: none;
		width: 16px;
		height: 16px;
		margin: 0;
		border: 1.5px solid var(--color-control-border);
		border-radius: var(--radius-xs);
		background-color: var(--color-surface);
		cursor: pointer;
	}

	.checkbox:hover {
		border-color: var(--color-ink-3);
	}

	.checkbox:checked {
		border-color: var(--color-maroon);
		background-color: var(--color-maroon);
		background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 6.5 5 9l4.5-5.5' fill='none' stroke='%23ffffff' stroke-width='1.75' stroke-linecap='square'/%3E%3C/svg%3E");
		background-repeat: no-repeat;
		background-position: center;
		background-size: 12px 12px;
	}

	.refresh-btn {
		flex: none;
	}

	.progress-text {
		margin: 8px 0 0;
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		color: var(--color-ink-3);
	}

	.notice-slot {
		margin-top: 12px;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-top: 12px;
	}

	.count-text {
		margin: 0;
	}

	.empty {
		padding-top: 12px;
		margin-top: 12px;
		border-top: 1px solid var(--color-rule);
	}

	.empty-title {
		margin: 0;
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		font-weight: 600;
	}

	.empty-body {
		margin: 4px 0 0;
		font-size: var(--text-sm);
		line-height: var(--text-sm--line-height);
		color: var(--color-ink-2);
	}

	.pe2-list {
		max-height: 256px;
		margin: 12px 0 0;
		padding: 0;
		overflow-y: auto;
		list-style: none;
		border-top: 1px solid var(--color-rule);
	}

	.pe2-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		min-height: 40px;
		padding: 4px 0;
		border-bottom: 1px solid var(--color-rule);
	}

	.pe2-row:last-child {
		border-bottom: 0;
	}

	.pe2-info {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 8px;
		min-width: 0;
	}

	.pe2-code {
		overflow: hidden;
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.pe2-row[data-status='gone'] .pe2-code {
		color: var(--color-ink-3);
		text-decoration: line-through;
	}

	.pe2-slots {
		font-size: var(--text-2xs);
		line-height: var(--text-2xs--line-height);
		color: var(--color-ink-3);
		white-space: nowrap;
	}

	.pe2-row[data-status='gone'] .pe2-slots {
		color: var(--color-ink-3);
	}

	.pe2-status {
		flex: none;
	}

	.pe2-status[data-tone='info'] {
		color: var(--color-info);
	}

	.pe2-status[data-tone='ok'] {
		color: var(--color-ok);
	}

	.pe2-status[data-tone='warn'] {
		color: var(--color-warn);
	}

	.pe2-status[data-tone='danger'] {
		color: var(--color-danger);
	}

	.empty-row {
		padding: 12px 0;
		font-size: var(--text-xs);
		line-height: var(--text-xs--line-height);
		color: var(--color-ink-3);
		border-top: 1px solid var(--color-rule);
	}

	@media (max-width: 1023.98px) {
		.full-toggle {
			min-height: 44px;
		}
	}
</style>
