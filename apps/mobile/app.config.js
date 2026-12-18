const base = require("./app.json");

const VARIANTS = {
  BUYER: { name: "BreedHub Buyer", slug: "breedhub-buyer", package: "com.breedhub.buyer", scheme: "breedhubbuyer" },
  BREEDER: { name: "BreedHub Breeder", slug: "breedhub-breeder", package: "com.breedhub.breeder", scheme: "breedhubbreeder" },
  AMBASSADOR: { name: "BreedHub Ambassador", slug: "breedhub-ambassador", package: "com.breedhub.ambassador", scheme: "breedhubambassador" },
  ADMIN: { name: "BreedHub Admin", slug: "breedhub-admin", package: "com.breedhub.admin", scheme: "breedhubadmin" },
};

const key = (process.env.EXPO_PUBLIC_APP_VARIANT || "BUYER").toUpperCase();
const v = VARIANTS[key] || VARIANTS.BUYER;

/**
 * Deep links.
 *
 * Every variant registers the custom scheme so `scheme://join?ref=CODE` opens
 * the right app, and an https intent filter for the canonical web referral URL
 * so a shared `<web host>/join?ref=CODE` link opens the app when it is
 * installed. App Links / Universal Links only become active once the host's
 * association files (`/.well-known/assetlinks.json`) are published. Until then
 * the link simply opens the website, which is the correct fallback.
 */
const webHost = process.env.EXPO_PUBLIC_LINK_HOST || "breedhub.cc";

const intentFilters = [
  {
    action: "VIEW",
    data: [{ scheme: v.scheme }],
    category: ["BROWSABLE", "DEFAULT"],
  },
  {
    action: "VIEW",
    data: [{ scheme: "https", host: webHost, pathPrefix: "/join" }],
    category: ["BROWSABLE", "DEFAULT"],
    autoVerify: true,
  },
  {
    action: "VIEW",
    data: [{ scheme: "https", host: webHost, pathPrefix: "/listings" }],
    category: ["BROWSABLE", "DEFAULT"],
    autoVerify: true,
  },
  {
    action: "VIEW",
    data: [{ scheme: "https", host: webHost, pathPrefix: "/dogs" }],
    category: ["BROWSABLE", "DEFAULT"],
    autoVerify: true,
  },
];

module.exports = {
  ...base.expo,
  name: v.name,
  slug: v.slug,
  scheme: v.scheme,
  // Signs release builds with the real release keystore. Without this, the
  // Expo template silently signs release APKs with the debug key.
  plugins: [...(base.expo.plugins ?? []), "./plugins/withReleaseSigning"],
  ios: {
    ...base.expo.ios,
    bundleIdentifier: v.package,
    // Universal links for the same routes (requires the domain's
    // apple-app-site-association file to be published).
    associatedDomains: [`applinks:${webHost}`],
  },
  android: {
    ...base.expo.android,
    package: v.package,
    intentFilters,
  },
};
