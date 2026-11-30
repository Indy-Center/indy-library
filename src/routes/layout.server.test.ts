import { describe, expect, it } from 'vitest';
import type { Session } from '$lib/server/identity';
import { catalogue } from '$lib/testing/fixtures';
import { fakeCms, library, run } from '$lib/testing/library';
import { session } from '$lib/testing/readers';
import { load } from './+layout.server';
import { load as lessonPlanLoad } from './courses/[code]/lesson-plans/[id]/+page.server';

function layoutEvent(
	reader: Session | null,
	lib = library(),
	href = '/',
	params: Record<string, string> = {}
) {
	return {
		...lib.event(reader, href, params),
		cookies: { get: () => undefined }
	};
}

const CATALOGUE = '/api/courseware/catalogue';

describe('root layout', () => {
	it("gives the header the reader's name, CID and ratings, by their short codes", async () => {
		const reader = session('1000002', [], { rating: 'S2', pilotRating: 'PPL' });
		const data = await run(load, layoutEvent(reader));

		expect(data.member).toEqual({
			name: 'Reader 1000002',
			cid: '1000002',
			rating: 'S2',
			pilotRating: 'PPL'
		});
	});

	it('gives a reader with no ratings neither', async () => {
		const data = await run(load, layoutEvent(session('1000002')));

		expect(data.member).toEqual({ name: 'Reader 1000002', cid: '1000002' });
		expect(data.member).not.toHaveProperty('rating');
		expect(data.member).not.toHaveProperty('pilotRating');
	});

	it('gives a visitor who is not signed in no member and nothing from the CMS', async () => {
		const lib = library();
		const data = await run(load, layoutEvent(null, lib));

		expect(data.member).toBeUndefined();
		expect(data.positions).toEqual([]);
		expect(lib.cms.requests).toEqual([]);
	});

	describe('positions', () => {
		it("gives the page the catalogue's positions as the CMS serves them", async () => {
			const data = await run(load, layoutEvent(session('1000002')));

			expect(data.positions).toEqual(catalogue.positions);
		});

		it('gives none when the catalogue cannot be read and no copy is kept', async () => {
			const cms = fakeCms();
			cms.down();
			const data = await run(load, layoutEvent(session('1000002'), library({ cms })));

			expect(data.positions).toEqual([]);
		});

		it('reads the catalogue once for a page request that runs the layout and a page that needs it', async () => {
			const lib = library();
			const params = { code: 'S-GC', id: 'lp-taxi' };
			const event = layoutEvent(
				session('1000002'),
				lib,
				'/courses/S-GC/lesson-plans/lp-taxi',
				params
			);

			// SvelteKit runs the layout's and the page's server loads side by side, with one `locals`.
			// The lesson plan page reads the catalogue for positions, citations and area names too.
			await Promise.all([run(load, event), run(lessonPlanLoad, event)]);

			expect(lib.cms.asked(CATALOGUE)).toBe(1);
		});
	});
});
