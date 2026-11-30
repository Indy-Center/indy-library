import { readTimeZone } from '@indy-center/centerline-svelte/server';
import type { HeaderMember } from '@indy-center/centerline-svelte';
import type { Session } from '$lib/server/identity';
import { cataloguePositions } from '$lib/server/reader';
import type { LayoutServerLoad } from './$types';

/**
 * The header's member: name, CID and VATSIM's controller and pilot ratings by their short codes,
 * each rating left out when identity has none. Only these four go to the browser, not the roles.
 */
function member({ name, cid, rating, pilotRating }: Session): HeaderMember {
	return {
		name,
		cid,
		...(rating ? { rating } : {}),
		...(pilotRating ? { pilotRating } : {})
	};
}

/**
 * Header data and the page's positions. Nothing here gates anything: `handle` does that, and a
 * layout load is the wrong place for it.
 */
export const load = (async ({ locals, cookies }) => {
	return {
		member: locals.session ? member(locals.session) : undefined,
		// No `profile`: identity holds no time zone yet (identity time-zone 01).
		timeZone: readTimeZone(cookies),
		// For Centerline's `Position` (its positions lookup): only the catalogue's positions, never
		// the whole catalogue, which stays on the server. The library's own CMS read, so a page that
		// needs the catalogue too shares it. None on the welcome page before signing in.
		positions: locals.session ? await cataloguePositions(locals) : []
	};
}) satisfies LayoutServerLoad;
