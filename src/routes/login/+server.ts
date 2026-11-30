import { redirect } from '@sveltejs/kit';
import { authorizeUrl, beginSignIn, ownUrl } from '$lib/server/identity';
import type { RequestHandler } from './$types';

/**
 * Starts signing in: `?return_url=` is the page to come back to. With `?prompt=none` the reader is
 * shown nothing, and comes back signed out when identity does not already know them.
 */
export const GET: RequestHandler = (event) => {
	const state = crypto.randomUUID();
	beginSignIn(event, state, ownUrl(event.url.searchParams.get('return_url'), event.url));
	redirect(302, authorizeUrl(event, state, event.url.searchParams.get('prompt') === 'none'));
};
