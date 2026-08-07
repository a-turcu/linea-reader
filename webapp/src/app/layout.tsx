import type { Metadata } from "next";
import { Geist, Geist_Mono, Literata } from "next/font/google";
import ThemeProvider from "@/components/ThemeProvider";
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
  metadataBase: new URL("http://localhost:3000"),
  title: "Linea - Local-first Reading for Language Learners",
  description: "A local-first reading app for language learning. Your data stays on your device. Sentence-level translations and word alignments.",
  applicationName: "Linea",
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    siteName: "Linea",
    title: "Linea - Local-first Reading for Language Learners",
    description: "A local-first reading app for language learning. Your data stays on your device.",
    url: "http://localhost:3000",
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
  url: "http://localhost:3000",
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
        <ThemeProvider>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
