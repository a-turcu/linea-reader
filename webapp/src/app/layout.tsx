import type { Metadata } from "next";
import { Geist, Geist_Mono, Literata } from "next/font/google";
import PostHogProvider from "@/components/PostHogProvider";
import ThemeProvider from "@/components/ThemeProvider";
import CookieConsent from "@/components/CookieConsent";
import "flag-icons/css/flag-icons.min.css";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const literata = Literata({
  variable: "--font-literata",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.readlinea.com"),
  title: "Linea - Subtitles for Reading",
  description: "Side-by-side translation reader for language learning",
  applicationName: "Linea",
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    siteName: "Linea",
    title: "Linea - Subtitles for Reading",
    description: "Side-by-side translation reader for language learning",
    url: "https://www.readlinea.com",
    type: "website",
  },
  icons: [
    { rel: 'icon', url: '/favicon_white.ico', media: '(prefers-color-scheme: light)' },
    { rel: 'icon', url: '/favicon_black.ico', media: '(prefers-color-scheme: dark)' },
  ],
  other: {
    "apple-mobile-web-app-title": "Linea",
  },
};

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Linea",
  alternateName: "Linea - Subtitles for Reading",
  url: "https://www.readlinea.com",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
        <script dangerouslySetInnerHTML={{ __html: `
          (function() {
            try {
              var stored = JSON.parse(localStorage.getItem('settings-storage') || '{}');
              var theme = (stored.state && stored.state.theme) || 'system';
              if (theme === 'system') {
                theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
              }
              document.documentElement.setAttribute('data-theme', theme);
            } catch(e) {}
          })();
        `}} />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${literata.variable} antialiased`}
      >
        <PostHogProvider>
          <ThemeProvider>
            {children}
            <CookieConsent />
          </ThemeProvider>
        </PostHogProvider>
      </body>
    </html>
  );
}
