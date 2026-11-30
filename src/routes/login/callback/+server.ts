import { error, redirect } from '@sveltejs/kit';
import { endSignIn, exchangeCode, ownUrl, setToken } from '$lib/server/identity';
import type { RequestHandler } from './$types';

const EXPIRED = 'This sign-in has expired. Open the library again to sign in.';

/** Where identity sends the browser back to, with a code to exchange for the access token. */
export const GET: RequestHandler = async (event) => {
	const code = event.url.searchParams.get('code');
	const state = event.url.searchParams.get('state');
	const returnUrl = state && endSignIn(event.cookies, state);
	// The cookie's URL is checked again: it is only as trustworthy as the browser.
	const goBack = () => redirect(302, ownUrl(returnUrl, event.url));
	// The answer to `prompt=none` for a reader identity does not know.
	if (returnUrl && event.url.searchParams.get('error') === 'login_required') goBack();
	if (!code || !returnUrl) error(400, EXPIRED);

	const exchanged = await exchangeCode(event, code).catch((err) => {
		console.error('[indy-library] identity could not finish a sign-in', err);
		error(502, 'Signing in did not work. Try again in a few minutes.');
	});
	if (!exchanged) error(400, EXPIRED);

	setToken(event, exchanged.token, exchanged.maxAge);
	return goBack();
};
