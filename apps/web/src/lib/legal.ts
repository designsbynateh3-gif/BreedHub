export interface LegalDoc {
  slug: string;
  title: string;
  updated: string;
  sections: Array<{ h: string; body: string[] }>;
}

/**
 * Configurable legal & policy content. The final language must be reviewed by
 * qualified counsel before a public launch — these documents use conservative
 * placeholder/neutral wording that makes no unsupported claims.
 */
export const LEGAL_DOCS: Record<string, LegalDoc> = {
  terms: {
    slug: "terms",
    title: "Terms of Service",
    updated: "2026-09-13",
    sections: [
      {
        h: "1. Acceptance of Terms",
        body: [
          "By creating a BreedHub account or using the platform you agree to these Terms of Service, the Community Guidelines, and all other policies referenced from this document. If you do not agree, do not use the platform.",
        ],
      },
      {
        h: "2. Accounts",
        body: [
          "You must create an account to access the platform. You are responsible for safeguarding your credentials and for all activity under your account. You may not create accounts that impersonate other people or businesses, and you may not transfer accounts without permission.",
        ],
      },
      {
        h: "3. Acceptable Use & Prohibited Content",
        body: [
          "You agree to use BreedHub lawfully. Prohibited content and conduct are described in the Community Guidelines and Prohibited Content policy, and include fraud, misrepresentation, harassment, illegal activity, animal welfare violations, and attempts to abuse referrals, reviews, or subscriptions.",
        ],
      },
      {
        h: "4. Subscriptions & Billing",
        body: [
          "Breeder accounts require a subscription. Billing is handled by Stripe under its own terms. Subscription features and pricing are displayed at the time of purchase. BreedHub may cancel or suspend accounts that violate these terms, without refund where permitted by law. This document does not waive any rights you may have under applicable consumer law.",
        ],
      },
      {
        h: "5. Marketplace & Animal Transactions",
        body: [
          "BreedHub facilitates discovery and communication. Unless specifically stated, BreedHub is not a party to any sale, deposit, or transfer of animals between users. Buyers must perform their own due diligence and are responsible for verifying the health, registration, and legal status of any animal before committing to a transaction. Breeders are responsible for complying with applicable animal sale laws.",
        ],
      },
      {
        h: "6. No Health or Genetic Guarantees",
        body: [
          "Health testing, genetic testing, pedigree, and vaccination information on BreedHub is supplied by breeders unless explicitly marked as BreedHub-verified. BreedHub does not guarantee the health, fertility, genetic compatibility, or breeding success of any animal, and BreedMatch is a facilitation tool, not a veterinary or genetic authority.",
        ],
      },
      {
        h: "7. Content You Post",
        body: [
          "You retain rights to content you post but grant BreedHub a license to host, display, and distribute it for platform purposes. You represent that you have the right to post it and that it does not violate third-party rights.",
        ],
      },
      {
        h: "8. Termination",
        body: [
          "You may stop using BreedHub at any time. BreedHub may suspend or terminate accounts for violations of these terms, and you may request deletion of your account and associated data through Account Settings.",
        ],
      },
      {
        h: "9. Disclaimer of Warranties",
        body: [
          "The platform is provided on an 'as is' and 'as available' basis without warranties of any kind, express or implied. We do not warrant that the platform will be uninterrupted or error-free.",
        ],
      },
      {
        h: "10. Limitation of Liability",
        body: [
          "To the maximum extent permitted by law, BreedHub and its operators are not liable for indirect, incidental, special, or consequential damages, or for any losses arising out of marketplace transactions between users or the accuracy of user-supplied information.",
        ],
      },
      {
        h: "11. Contact",
        body: ["Questions about these terms may be directed to support through the platform."],
      },
    ],
  },
  privacy: {
    slug: "privacy",
    title: "Privacy Policy",
    updated: "2026-09-13",
    sections: [
      {
        h: "1. Information We Collect",
        body: [
          "We collect account information (email, display name, avatar, profile details), content you post, marketplace and listing data, messages, notifications, usage analytics, and device logs needed for security and performance.",
        ],
      },
      {
        h: "2. How We Use Information",
        body: [
          "We use your information to operate the platform, deliver marketplace and social features, process subscriptions, attribute referrals and commissions, moderate content, ensure safety, and improve the product. We use analytics responsibly and do not sell your personal data.",
        ],
      },
      {
        h: "3. Payments",
        body: [
          "Payments and payouts are processed by Stripe. We never store card numbers or banking details. Stripe's privacy practices apply to payment data.",
        ],
      },
      {
        h: "4. Storage & Security",
        body: [
          "Data is stored in Supabase-managed infrastructure with access controls, row-level security, and encrypted transport. Private verification documents are restricted to authorized staff and you.",
        ],
      },
      {
        h: "5. Sharing",
        body: [
          "We share information only as needed to operate the service (hosting, payments, processing), as required by law, or with your consent. Public profile and marketplace data is visible to other users by design.",
        ],
      },
      {
        h: "6. Your Choices",
        body: [
          "You can edit your profile, adjust notification and privacy settings, export or request deletion of your data by contacting support. Deleting your account removes your content unless required by law to retain it.",
        ],
      },
      {
        h: "7. Contact",
        body: ["Privacy questions may be directed to support through the platform."],
      },
    ],
  },
  "marketplace-rules": {
    slug: "marketplace-rules",
    title: "Marketplace Rules",
    updated: "2026-09-13",
    sections: [
      {
        h: "1. Listing Accuracy",
        body: [
          "Breeders must accurately represent every dog they list: breed, age, health, health testing, pedigree, registration, temperament, and pricing. Misrepresentation is grounds for removal and account action.",
        ],
      },
      {
        h: "2. Depicting Animals",
        body: [
          "Photos and videos must depict the actual animal being offered. Stock photography or another dog's photos are prohibited.",
        ],
      },
      {
        h: "3. Pricing & Fees",
        body: [
          "Listings must display the full asking price. Deposits, reservation fees, and shipping costs must be clearly disclosed. BreedHub does not set or validate market pricing.",
        ],
      },
      {
        h: "4. Availability & State",
        body: [
          "Listings must be kept current. A reserved, sold, withdrawn, or removed listing must reflect its real state; BreedHub enforces this platform-wide so buyers are never shown stale inventory.",
        ],
      },
      {
        h: "5. Prohibited Animals & Practices",
        body: [
          "Listings must comply with applicable law and the Animal Welfare policy. This includes standards against listing animals in unsafe conditions and compliance with local regulations for animal sales.",
        ],
      },
    ],
  },
  "breeder-rules": {
    slug: "breeder-rules",
    title: "Breeder Rules",
    updated: "2026-09-13",
    sections: [
      {
        h: "1. Verification & Marketing Claims",
        body: [
          "Breeders may state their health testing and certifications, but may not claim BreedHub certification or guarantee of health. Information is presented as breeder-provided unless BreedHub has verified it.",
        ],
      },
      {
        h: "2. Responsible Care",
        body: [
          "Breeders agree to uphold responsible breeding and animal welfare standards as described in the Responsible Breeding and Animal Welfare policies.",
        ],
      },
      {
        h: "3. Communication",
        body: ["Breeders must respond to inquiries in good faith and abide by applicable advertising and consumer-protection laws."],
      },
      {
        h: "4. Reviews",
        body: [
          "Breeders may not fabricate reviews or ask third parties to do so, and may not remove legitimate negative reviews through the platform.",
        ],
      },
    ],
  },
  "responsible-breeding": {
    slug: "responsible-breeding",
    title: "Responsible Breeding Policy",
    updated: "2026-09-13",
    sections: [
      {
        h: "Purpose",
        body: [
          "BreedHub organizes information and facilitates communication. We require breeders to take responsibility for animal welfare, health testing, and ethical breeding practices.",
        ],
      },
      {
        h: "Minimum Standards",
        body: [
          "Breeders should health-test breeding stock according to breed-appropriate recommendations, maintain vaccination and veterinary records, keep animals housed safely and humanely, and avoid breeding animals with known avoidable health conditions.",
        ],
      },
      {
        h: "Honesty",
        body: [
          "Breeders must honestly represent pedigree, testing, and history. BreedHub-verified status means BreedHub has reviewed documents; it does not mean BreedHub guarantees health.",
        ],
      },
      {
        h: "Guidance",
        body: [
          "Please consult qualified veterinary professionals and breed clubs before making breeding decisions. BreedHub cannot and does not evaluate genetic compatibility, fertility, or health.",
        ],
      },
    ],
  },
  "animal-welfare": {
    slug: "animal-welfare",
    title: "Animal Welfare Policy",
    updated: "2026-09-13",
    sections: [
      {
        h: "Our position",
        body: [
          "BreedHub requires that all animals represented on the platform be treated humanely and in accordance with applicable law. Reports of animal welfare concerns receive priority moderation.",
        ],
      },
      {
        h: "What is reported",
        body: [
          "Misleading depictions of animal condition, suspected unsafe living conditions, or evidence of neglect or abuse may result in removal of content and suspension of accounts, and may be reported to relevant authorities.",
        ],
      },
      {
        h: "Buyers",
        body: [
          "Buyers are encouraged to visit or video-verify facilities and puppies before purchase and to report concerns immediately.",
        ],
      },
    ],
  },
  refunds: {
    slug: "refunds",
    title: "Refund & Cancellation Policy",
    updated: "2026-09-13",
    sections: [
      {
        h: "Subscription Cancellation",
        body: [
          "Breeder subscriptions can be canceled at any time through the billing portal. Cancellation takes effect at the end of the current billing period; access continues until then. Downgrades preserve your dogs, listings, posts, and history.",
        ],
      },
      {
        h: "Animal Deposits & Purchases",
        body: [
          "Deposits, reservations, and animal sales are agreements between the buyer and the breeder. BreedHub is not a party to these transactions and does not process animal payments unless a specific transaction flow is provided. Terms, deposits, and refunds are governed by the breeder's stated policy and applicable law.",
        ],
      },
      {
        h: "Promotional Access",
        body: [
          "Promotional free-month access has no cash value and is not refundable.",
        ],
      },
    ],
  },
  "community-guidelines": {
    slug: "community-guidelines",
    title: "Community Guidelines",
    updated: "2026-09-13",
    sections: [
      {
        h: "Be kind",
        body: ["Treat breeders, buyers, and community members with respect. Harassment, hate, and bullying are not tolerated."],
      },
      {
        h: "Be honest",
        body: ["No misrepresentation, impersonation, fabricated reviews, or manipulated attribution."],
      },
      {
        h: "Keep it legal",
        body: ["No illegal activity, infringing content, or promotion of prohibited conduct or content."],
      },
      {
        h: "Help us moderate",
        body: ["Use the report tools. Reports are reviewed by administrators and decisions are audited."],
      },
    ],
  },
  "prohibited-content": {
    slug: "prohibited-content",
    title: "Prohibited Content",
    updated: "2026-09-13",
    sections: [
      {
        h: "Prohibited",
        body: [
          "Content that is illegal; fraudulent or deceptive; harassment or abuse; adult content; animal cruelty or welfare violations; spam; copyright-infringing; impersonation; misleading health claims; or that attempts to obtain personal or financial data fraudulently.",
        ],
      },
      {
        h: "Enforcement",
        body: [
          "Violations may result in content removal, account suspension or ban, and legal referral where appropriate. Enforcement actions are recorded for traceability.",
        ],
      },
    ],
  },
};

export function getLegalDoc(slug: string): LegalDoc | null {
  return LEGAL_DOCS[slug] ?? null;
}