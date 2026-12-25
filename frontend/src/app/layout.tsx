import type { Metadata } from "next";
import { Playfair_Display, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Atelier AI — Virtual Dress Try-On Studio",
  description:
    "AI-powered virtual clothing try-on studio & smart retail kiosk powered by Computer Vision, IDM-VTON, and CatVTON.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${playfair.variable}`}>
      <body className="min-h-screen bg-[#faf8f5] text-[#171615] antialiased">
        {children}
      </body>
    </html>
  );
}
