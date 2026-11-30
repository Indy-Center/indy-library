import type { Session } from '$lib/server/identity';

/** A signed-in reader. */
export function session(
	cid: string,
	roles: string[] = [],
	ratings: { rating?: string; pilotRating?: string } = {}
): Session {
	return {
		cid,
		name: `Reader ${cid}`,
		roles,
		rating: ratings.rating ?? null,
		pilotRating: ratings.pilotRating ?? null
	};
}
