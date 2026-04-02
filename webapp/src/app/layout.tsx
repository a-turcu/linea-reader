import type { Metadata } from "next";
import { Geist, Geist_Mono, Literata } from "next/font/google";
import PostHogProvider from "@/components/PostHogProvider";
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
  title: "Linea - Subtitles for Reading",
  description: "Side-by-side translation reader for language learning",
  icons: [
    { rel: 'icon', url: '/favicon_white.ico', media: '(prefers-color-scheme: light)' },
    { rel: 'icon', url: '/favicon_black.ico', media: '(prefers-color-scheme: dark)' },
  ],
  other: {
    "apple-mobile-web-app-title": "Linea",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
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
          </ThemeProvider>
        </PostHogProvider>
      </body>
    </html>
  );
}
