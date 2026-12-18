import { defineCloudflareConfig } from "@opennextjs/cloudflare";

/**
 * Cloudflare Workers adapter for the BreedHub website.
 *
 * The site is a real Next.js application — server components, route handlers,
 * middleware and Stripe webhooks — so it needs a server runtime rather than a
 * static export. OpenNext compiles the App Router output into a Worker, with
 * the Node.js runtime routes served through the `nodejs_compat` flag declared
 * in wrangler.jsonc.
 */
export default defineCloudflareConfig();
