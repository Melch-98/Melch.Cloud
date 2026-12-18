import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Poppins } from "next/font/google";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { PostHogProvider } from "@/components/PostHogProvider";
import "./globals.css";

const sans = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-sans",
});

const display = Poppins({
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
  variable: "--font-display",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-mono",
});

function appOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL || "https://melch.cloud";
  try {
    return new URL(raw).origin;
  } catch {
    return "https://melch.cloud";
  }
}

const appUrl = appOrigin();

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: "melch.cloud | Command Center",
  description: "Command center for media buying teams.",
  applicationName: "melch.cloud",
  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon-180.png", sizes: "180x180" }],
    other: [{ rel: "mask-icon", url: "/safari-pinned-tab.svg", color: "#0D0D0D" }],
  },
  openGraph: {
    title: "melch.cloud | Command Center",
    description: "Command center for media buying teams.",
    url: appUrl,
    siteName: "melch.cloud",
    type: "website",
    images: [
      {
        url: "/og-image-1200x630.png",
        width: 1200,
        height: 630,
        alt: "Melch Media. I drink raw milk and run ads.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/og-image-1200x630.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#0D0D0D",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`dark ${sans.variable} ${display.variable} ${mono.variable}`} style={{ colorScheme: 'dark' }}>
      <body className="min-h-screen bg-brand-bg font-sans text-brand-text-primary antialiased">
        <PostHogProvider>
          {children}
        </PostHogProvider>
        <SpeedInsights />
      </body>
    </html>
  );
}
