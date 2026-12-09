import type { Meeting, Section, SectionQuota } from './types';

// M=0, T=1, W=2, H=3, F=4, S=5
/** Programs the user qualifies for — sections restricted TO these should NOT be auto-excluded */
const ALLOWED_PROGRAMS = ['BS CS', 'Engg', 'COE'];

const DAY_MAP: Record<string, number> = {
	M: 0,
	T: 1,
	W: 2,
	H: 3,
	F: 4,
	S: 5
};

// Matches: DAYS START-END[AM|PM] type ROOM
// Groups:    1      2    3  4     5   6  7     8      9
const MEETING_RE =
	/([MTWHFS]+)\s+(\d{1,2})(?::(\d{2}))?(AM|PM)?\s*-\s*(\d{1,2})(?::(\d{2}))?(AM|PM)\s+([\w/]+)(?:\s+(.+))?$/i;

function parseMeetingLine(line: string): Meeting | null {
	const m = line.match(MEETING_RE);
	if (!m) return null;

	const days: number[] = [];
	for (const ch of m[1].toUpperCase()) {
		const d = DAY_MAP[ch];
		if (d !== undefined && !days.includes(d)) {
			days.push(d);
		}
	}

	const startAmpm = m[4] || m[7]; // inherit end AM/PM if start not specified
	const startMin = toMinutes(m[2], m[3], startAmpm);
	const endMin = toMinutes(m[5], m[6], m[7]);

	return {
		days,
		startMin,
		endMin,
		type: m[8].toLowerCase(),
		room: m[9]?.trim() ?? ''
	};
}

function toMinutes(h: string, minStr: string | undefined, ampm: string | undefined): number {
	let hour = parseInt(h, 10);
	const min = minStr ? parseInt(minStr, 10) : 0;
	if (ampm && ampm.toUpperCase() === 'PM' && hour !== 12) hour += 12;
	if (ampm && ampm.toUpperCase() === 'AM' && hour === 12) hour = 0;
	return hour * 60 + min;
}

const INSTRUCTOR_RE = /^[A-Z][A-Z\s.,'-]*,\s*[A-Z][A-Z\s.,'-]*$/;

function parseScheduleColumn(html: string): { meetings: Meeting[]; instructor: string } {
	const lines = html.split(/<br\s*\/?>/i);
	const meetings: Meeting[] = [];
	let instructor = '';

	for (const line of lines) {
		const trimmed = line.trim();
		if (!trimmed) continue;

		// Lines inside <em> are BM3 remarks — skip entirely
		if (/^<em>/i.test(trimmed) || /<\/em>$/i.test(trimmed)) continue;

		const stripped = trimmed.replace(/<[^>]+>/g, '').trim();
		if (!stripped) continue;

		// Check instructor pattern: LASTNAME, FIRSTNAME (all caps, comma)
		if (!instructor && INSTRUCTOR_RE.test(stripped)) {
			instructor = stripped;
			continue;
		}

		// Try meeting pattern; a cell line can hold several meetings split by `;`
		for (const part of stripped.split(';')) {
			const meeting = parseMeetingLine(part.trim());
			if (meeting) meetings.push(meeting);
		}
	}

	return { meetings, instructor };
}

function parseCapacity(text: string): { slotsLeft: number; capacity: number } {
	const m = text.match(/(\d+)\s*\/\s*(\d+)/);
	if (m) {
		return { slotsLeft: parseInt(m[1], 10), capacity: parseInt(m[2], 10) };
	}
	return { slotsLeft: 0, capacity: 0 };
}

/**
 * Parse CRS portal HTML into Section[].
 * Accepts a full <table> or <tbody> with <tr> rows.
 * Runs client-side via DOMParser.
 */
export function parseCRSHtml(html: string): Section[] {
	const doc = new DOMParser().parseFromString(html, 'text/html');
	const rows = [...doc.querySelectorAll('tr')];

	const sections: Section[] = [];

	// Rowspan carry-over for demand column
	let rowspanDemand = 0;
	let rowspanRemaining = 0;

	const cellText = (cell: Element | undefined) =>
		(cell?.innerHTML ?? '')
			.replace(/<br\s*\/?>/gi, ' ')
			.replace(/<!--[\s\S]*?-->/g, '')
			.replace(/<[^>]+>/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();

	for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
		const row = rows[rowIdx];
		const cells = [...row.querySelectorAll('td')];
		if (cells.length < 8) {
			// Row collapsed by rowspan on earlier columns — still consume demand carry-over
			if (rowspanRemaining > 0) rowspanRemaining--;
			continue;
		}

		// Detect format: public schedule pages have 9+ columns.
		// Auth format: [0]=CRN [1]=code [2]=units [3]=schedule [4]=remarks [5]=restrictions [6]=capacity [7]=demand
		// Public format: [0]=CRN [1]=code [2]=units [3]=schedule [4]=remarks [5]=SKIP [6]=capacity [7]=demand [8]=restrictions
		const isPublicFormat = cells.length >= 9;
		const restrictionIdx = isPublicFormat ? 8 : 5;

		// td[0]: CRN
		const crnText = (cells[0].textContent ?? '').trim();
		const crn = parseInt(crnText.split('\n')[0].trim(), 10);
		if (isNaN(crn)) continue;

		// td[1]: Section code — public format may not have <strong>
		// Some electives have "<br>" + description (e.g. "CS 174 WFZ<br>Offensive Security…")
		// — keep only the part before any <br> tag
		const codeEl = cells[1].querySelector('strong');
		const sourceHtml = codeEl?.innerHTML ?? cells[1].innerHTML;
		const brIdx = sourceHtml.search(/<br\s*\/?>/i);
		const code = (brIdx === -1 ? sourceHtml : sourceHtml.slice(0, brIdx))
			.replace(/<[^>]+>/g, '')
			.replace(/\s+/g, ' ')
			.trim();
		if (!code) continue;

		// td[2]: Units
		const units = parseFloat(cells[2].textContent ?? '');
		if (isNaN(units)) continue;

		// td[3]: Schedule column
		const { meetings, instructor } = parseScheduleColumn(cells[3].innerHTML);

		// td[4]: Remarks — may contain restriction info
		const remarksText = (cells[4]?.textContent ?? '').trim();

		// td[restrictionIdx]: Restrictions — department/college codes
		let restrictionsText = (cells[restrictionIdx]?.textContent ?? '').trim();
		restrictionsText = restrictionsText.replace(/<!--[\s\S]*?-->/g, '').trim();

		// Public rows can split one section into one sub-row per restriction
		// group, each with its own slots and demand (e.g. BIO 120 THQR:
		// "IB: 2nd year C" 12/12 demand 24 + "For: BS Bio…" 8/8 demand 6).
		const sectionRowspan = parseInt(cells[0].getAttribute('rowspan') ?? '1', 10) || 1;
		let quotas: SectionQuota[] | undefined;
		if (isPublicFormat && sectionRowspan > 1) {
			const quotaCells: Element[][] = [cells];
			for (let k = 1; k < sectionRowspan && rowIdx + k < rows.length; k++) {
				const subCells = [...rows[rowIdx + k].querySelectorAll('td')];
				if (subCells.length >= 4) quotaCells.push(subCells);
			}
			rowIdx += quotaCells.length - 1;

			const parseQuota = (
				groupCell: Element | undefined,
				slotsCell: Element | undefined,
				demandCell: Element | undefined,
				quotaRestrictionCell: Element | undefined
			): SectionQuota => {
				const { slotsLeft, capacity } = parseCapacity(slotsCell?.textContent ?? '');
				return {
					group: cellText(groupCell),
					restrictions: cellText(quotaRestrictionCell),
					slotsLeft,
					capacity,
					demand: parseInt(demandCell?.textContent ?? '', 10) || 0
				};
			};

			const quotaRows = quotaCells.map((quotaRow, index) =>
				index === 0
					? parseQuota(quotaRow[5], quotaRow[6], quotaRow[7], quotaRow[8])
					: parseQuota(quotaRow[0], quotaRow[1], quotaRow[2], quotaRow[3])
			);
			if (quotaRows.length > 1) quotas = quotaRows;
		}

		// Merge both sources — but only include remarks if they contain restriction-like text
		const parts: string[] = [];
		const pushPart = (text: string) => {
			if (text && !parts.includes(text)) parts.push(text);
		};
		pushPart(restrictionsText);
		if (quotas) {
			for (const quota of quotas) {
				pushPart(quota.group);
				pushPart(quota.restrictions);
			}
		}
		if (remarksText && /for\s+|reserved/i.test(remarksText)) pushPart(remarksText);
		const restrictions = parts.join(' | ').replace(/\s+/g, ' ').trim();

		// Check if the restriction's "For:" clause names a program the user is in.
		const allowedProgram = (text: string) => {
			const m = text.match(/for\s*:\s*(.+?)(?:\||$)/i);
			if (!m) return false;
			const programs = m[1].split(/[,/]/).map((p) => p.replace(/\(\d+\s*slots?\)/i, '').trim());
			return programs.some((p) => ALLOWED_PROGRAMS.includes(p));
		};

		const restrictedToOthers = (text: string) =>
			text.length > 0 && /for\s*:|reserved|^D\b/i.test(text) && !allowedProgram(text);

		// Auto-exclude: restrictions column has restriction codes the user does NOT match.
		// With split quotas, the section stays visible while any quota is open.
		const remarksExcluded =
			/for\s+.*only|reserved/i.test(remarksText) && !allowedProgram(remarksText);
		const excluded = quotas
			? remarksExcluded || quotas.every((quota) => restrictedToOthers(quota.restrictions))
			: remarksExcluded ||
				(restrictionsText.length > 0 &&
					/for\s*:|reserved|^D\b/i.test(restrictionsText) &&
					!allowedProgram(restrictionsText));

		// td[6]: Enrolled / Capacity
		const enrolledText = (cells[6]?.textContent ?? '').trim();
		const { slotsLeft, capacity } = parseCapacity(enrolledText);

		// td[7]: Demand (with rowspan carry-over)
		let demand: number;
		if (rowspanRemaining > 0) {
			demand = rowspanDemand;
			rowspanRemaining--;
		} else {
			const demandText = (cells[7]?.textContent ?? '').trim();
			demand = parseInt(demandText, 10) || 0;
			const rowspan = parseInt(cells[7]?.getAttribute('rowspan') ?? '1', 10);
			if (rowspan > 1) {
				rowspanDemand = demand;
				rowspanRemaining = rowspan - 1;
			}
		}

		// When a quota matches an allowed program, its numbers are the ones the
		// student competes for; otherwise keep the primary row's numbers.
		const matchedQuota = quotas?.find(
			(quota) =>
				(quota.capacity > 0 || quota.slotsLeft > 0) &&
				(allowedProgram(quota.restrictions) || allowedProgram(quota.group))
		);

		sections.push({
			crn,
			code,
			units,
			meetings,
			instructor,
			slotsLeft: matchedQuota?.slotsLeft ?? slotsLeft,
			capacity: matchedQuota?.capacity ?? capacity,
			demand: matchedQuota?.demand ?? demand,
			quotas,
			restrictions,
			excluded
		});
	}

	return sections;
}
