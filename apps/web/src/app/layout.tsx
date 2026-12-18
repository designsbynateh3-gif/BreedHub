import type { Metadata, Viewport } from "next";
import StyleInjector from "@/components/StyleInjector";

export const metadata: Metadata = {
  title: {
    default: "BreedHub — The future of dog breeding & community",
    template: "%s · BreedHub",
  },
  description:
    "BreedHub is the unified marketplace, social network, and breeding platform for dogs. Discover dogs, follow breeders, browse the marketplace, and connect with responsible breeding.",
  applicationName: "BreedHub",
  manifest: "/manifest.json",
  robots: { index: true, follow: true },
  openGraph: {
    title: "BreedHub",
    description: "The future of dog breeding & community",
    type: "website",
  },
  icons: {
    icon: "/icons/icon.svg",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#050810",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <StyleInjector />
        {children}
      </body>
    </html>
  );
}