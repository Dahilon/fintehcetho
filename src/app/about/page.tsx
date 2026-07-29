import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LanguageSelector } from "@/components/language-selector";

export const metadata: Metadata = {
  title: "About",
  description: "A manifesto for building a global financial account.",
};

const paragraphs = [
  "We believe where you're born shouldn't determine how your money works.",
  "Today, billions of people still live with financial limitations they didn't choose. Sending money across borders is expensive. Receiving money can take days. Savings lose value. People juggle multiple accounts, currencies, and apps just to do things others take for granted.",
  "Meanwhile, modern financial products continue to be built for a small part of the world.",
  "We think that's wrong.",
  "We're building a future where money moves as freely as information. A future where one account can connect to every bank you own, receive money from anywhere, spend everywhere, and help you make better financial decisions over time.",
  "Our vision is simple:",
  "Every person should have access to modern banking, regardless of where they live.",
  "The product we're building starts with a global account. Over time, it becomes the place where your entire financial life lives.",
  "Connect every account. Receive money globally. Spend with physical and virtual cards. Hold multiple currencies. Earn more from your savings. Pay bills. Support family across borders. Understand your finances. Build wealth.",
  "Eventually, we want money to feel invisible.",
  "You shouldn't have to think about which bank to use, which currency you're holding, or whether a transfer will arrive on Monday instead of Saturday. Your money should simply work.",
  "We're not interested in building another bank.",
  "We're interested in building the financial layer millions of people wish already existed.",
  "The world has spent decades building products that assume everyone lives in New York, London, or San Francisco. Entire generations have adapted around fragmented systems, borders, and limitations.",
  "We believe the next generation won't.",
  "This company was started in San Francisco by a small team with roots thousands of miles away. We've experienced both worlds firsthand: the convenience of modern financial products and the frustration of living without them.",
  "That perspective shapes everything we build.",
  "We're still early. The product doesn't exist in its final form yet. What exists today is the belief that the next great financial company won't be built by asking how to improve banking by 10%.",
  "It will be built by asking:",
  "What would money look like if we started over today?",
  "That's the question we're spending the next decade trying to answer.",
  "And if we get it right, where you're born will no longer determine what's possible with your money.",
];

export default function AboutPage() {
  return (
    <main className="min-h-screen bg-background px-6 py-10 text-center text-foreground sm:py-14">
      <header className="relative mx-auto mb-16 flex max-w-6xl items-center justify-between">
        <Link href="/" aria-label="Peso home" className="flex items-center gap-2.5">
          <Image
            src="/fintech-logo.webp"
            alt=""
            aria-hidden="true"
            width="98"
            height="96"
            className="h-10 w-auto"
          />
          <span className="text-xl font-semibold tracking-tight">Peso</span>
        </Link>
        <Link
          href="/"
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-base font-medium text-muted-foreground duration-150 hover:text-accent-foreground"
        >
          Main
        </Link>
        <LanguageSelector />
      </header>

      <article className="mx-auto max-w-3xl pb-24">
        <h1 className="font-display text-6xl font-normal leading-none tracking-normal sm:text-7xl">
          About
        </h1>
        <div className="mx-auto mt-12 space-y-6 text-balance text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
          {paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </article>
    </main>
  );
}
