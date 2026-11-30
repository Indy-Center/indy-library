import type { RequestHandler } from './$types';

/** The blank page a silent sign-in ends on, inside the welcome page's hidden iframe. */
export const GET: RequestHandler = () =>
	new Response('<!doctype html><title>Library | Indy Center</title>', {
		headers: {
			'Content-Type': 'text/html; charset=utf-8',
			'Content-Security-Policy': "default-src 'none'; frame-ancestors 'self'"
		}
	});
