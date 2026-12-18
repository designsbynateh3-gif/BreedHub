import "server-only";
import Stripe from "stripe";

const key = process.env.STRIPE_SECRET_KEY!;
if (!key) {
  throw new Error("STRIPE_SECRET_KEY is required in the server environment.");
}

/**
 * Cloudflare Workers cannot use the SDK's default HTTP client.
 *
 * That client is built on Node's `http`/`https` modules. The deployed site runs
 * on Cloudflare Workers through OpenNext, where those requests do not survive:
 * every Stripe call from production failed with "An error occurred with our
 * connection to Stripe. Request was retried 2 times." while the identical key
 * and request succeeded from Node. Checkout, the customer portal and Connect
 * onboarding were therefore all dead in production.
 *
 * `createFetchHttpClient()` speaks HTTP through the global `fetch`, which
 * exists in Workers, in Node 18+, and in browsers, so a single configuration
 * serves local development, the test suite and production. Webhook signature
 * verification separately supplies its own WebCrypto provider (see
 * `verifyWebhookEvent`).
 */
export const stripe = new Stripe(key, {
  apiVersion: "2025-02-24.acacia",
  typescript: true,
  httpClient: Stripe.createFetchHttpClient(),
});

export const BREEDER_PRODUCT_KEY = "breedhub-breeder";

/**
 * Resolve a Stripe Price for the Breeder subscription.
 * Order: env STRIPE_PRICE_MONTHLY/ANNUAL → existing price on product → create price.
 * The exact amount is thus controlled through Stripe configuration, not scattered code.
 */
export async function resolveBreederPrice(
  interval: "month" | "year",
): Promise<{ id: string; amount: number; interval: string; product: string }> {
  const envPrice =
    interval === "month" ? process.env.STRIPE_PRICE_MONTHLY : process.env.STRIPE_PRICE_ANNUAL;
  if (envPrice) {
    const price = await stripe.prices.retrieve(envPrice);
    return {
      id: price.id,
      amount: price.unit_amount ?? 0,
      interval: price.recurring?.interval ?? interval,
      product: typeof price.product === "string" ? price.product : price.product.id,
    };
  }

  const products = await stripe.products.list({ active: true, limit: 100 });
  const product = products.data.find((p) => (p.metadata?.breedhub_key as string) === BREEDER_PRODUCT_KEY);

  if (product) {
    const prices = await stripe.prices.list({
      product: product.id,
      active: true,
      type: "recurring",
      limit: 100,
    });
    const match = prices.data.find((p) => p.recurring?.interval === interval);
    if (match) {
      return {
        id: match.id,
        amount: match.unit_amount ?? 0,
        interval,
        product: product.id,
      };
    }
  }

  const defaultAmount =
    interval === "month"
      ? Number(process.env.DEFAULT_BREEDER_PRICE_MONTHLY ?? 29)
      : Number(process.env.DEFAULT_BREEDER_PRICE_ANNUAL ?? 249);

  const createdProduct =
    product ??
    (await stripe.products.create({
      name: "BreedHub Breeder Subscription",
      metadata: { breedhub_key: BREEDER_PRODUCT_KEY },
    }));

  const price = await stripe.prices.create({
    product: createdProduct.id,
    currency: "usd",
    unit_amount: Math.round(defaultAmount * 100),
    recurring: { interval },
    metadata: { breedhub_key: BREEDER_PRODUCT_KEY },
  });

  return { id: price.id, amount: price.unit_amount ?? 0, interval, product: createdProduct.id };
}

export function stripeCustomerDescription(): string {
  return "BreedHub customer";
}

/**
 * Verify a Stripe webhook signature in a runtime-portable way.
 *
 * Stripe's synchronous `webhooks.constructEvent` depends on Node's `crypto`
 * module, which is not dependable on worker runtimes — and the production
 * deployment runs on Cloudflare Workers. The async variant uses WebCrypto,
 * which exists in both Node 18+ and Workers, so a single code path serves
 * local development, the test suite, and production.
 */
export async function verifyWebhookEvent(payload: string, signature: string): Promise<Stripe.Event> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error("STRIPE_WEBHOOK_SECRET not configured.");
  }
  return stripe.webhooks.constructEventAsync(
    payload,
    signature,
    secret,
    undefined,
    Stripe.createSubtleCryptoProvider(),
  );
}

export { Stripe };