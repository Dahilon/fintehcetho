import type { Metadata } from "next";
import { Geist, Geist_Mono, Playfair_Display } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const playfairDisplay = Playfair_Display({
  variable: "--font-display",
  subsets: ["latin"],
});

const siteDescription =
  "Peso is a global cross-border wallet built for Africans to receive and send money anywhere and protect their cash from losing value. Join the waitlist for a launch cash reward.";

export const metadata: Metadata = {
  metadataBase: new URL("https://trypeso.com"),
  title: {
    default: "Peso — Get Paid From Anywhere, Built for Africans",
    template: "%s | Peso",
  },
  description: siteDescription,
  openGraph: {
    title: "Peso — Get Paid From Anywhere, Built for Africans",
    description: siteDescription,
    url: "/",
    siteName: "Peso",
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Peso — Get Paid From Anywhere, Built for Africans",
    description: siteDescription,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${playfairDisplay.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
