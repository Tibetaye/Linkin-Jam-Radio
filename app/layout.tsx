import type { Metadata } from "next";
import { Poppins, Noto_Sans_Ethiopic } from "next/font/google";
import "./globals.css";

const poppins = Poppins({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-poppins" });
const ethiopic = Noto_Sans_Ethiopic({ subsets: ["ethiopic"], weight: ["400", "600"], variable: "--font-ethiopic" });

export const metadata: Metadata = {
  title: "Linkin’ Jam | Mastawosha Multimedia & Promotion",
  description: "Radio programs, partner ads, contracts and invoices",
  icons: { icon: "/logo.png" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${poppins.variable} ${ethiopic.variable} font-sans antialiased`}>{children}</body>
    </html>
  );
}
