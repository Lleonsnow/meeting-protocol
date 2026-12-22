import { Lora, Onest } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { title, description } from "@/lib/site";
import "./globals.css";

const onest = Onest({ subsets: ["latin", "cyrillic"], variable: "--onest" });
const lora = Lora({ subsets: ["latin", "cyrillic"], variable: "--lora" });

const domain =
  process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
export const metadata = {
  metadataBase: new URL(domain ? `https://${domain}` : "http://localhost:3000"),
  title,
  description,
  openGraph: { title, description, locale: "ru_RU", type: "website" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="ru"
      data-scroll-behavior="smooth"
      className={`thin-scroll ${onest.variable} ${lora.variable}`}
    >
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
