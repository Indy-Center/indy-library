import type { Cms } from '$lib/server/cms';
import type { Session } from '$lib/server/identity';
import type { Teaching, TeachingBinding } from '$lib/server/teaching';

declare global {
	namespace Cloudflare {
		/**
		 * Secrets. `wrangler types` only sees the `vars` block and a local `.dev.vars`, so a secret
		 * is invisible to it on a clean checkout. Declaring it here keeps `pnpm check` honest.
		 */
		interface Env {
			/**
			 * The CMS's server credential for the courseware documents, sent as
			 * `Authorization: Bearer <token>`. Set with `wrangler secret put LIBRARY_API_TOKEN`.
			 * Without it every read from the CMS fails, and only copies already kept are served.
			 */
			LIBRARY_API_TOKEN?: string;
		}
	}

	namespace App {
		interface Locals {
			/** Null past `handle` only on the welcome page and the sign-in routes: every other page needs a session. */
			session: Session | null;
			/** The courseware documents, read from the CMS and kept for a few minutes. */
			cms: Cms;
			/** training-tools' answer to "which courses may this person teach?". */
			teaching: Teaching;
		}

		interface Platform {
			// `wrangler types` only knows TRAINING as a bare Fetcher, so it is replaced with its RPC
			// shape. Optional, because `vite dev` may run without it.
			env: Omit<Cloudflare.Env, 'TRAINING'> & {
				TRAINING?: TeachingBinding;
			};
			// The adapter declares this against @cloudflare/workers-types, which this project
			// replaces with `wrangler types`; restated here so it type-checks.
			caches?: CacheStorage & { default: Cache };
		}
	}
}

export {};
