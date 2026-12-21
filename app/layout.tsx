import type { Metadata, Viewport } from "next";
import { Poppins, Noto_Sans_Ethiopic } from "next/font/google";
import "./globals.css";

const poppins = Poppins({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-poppins" });
const ethiopic = Noto_Sans_Ethiopic({ subsets: ["ethiopic"], weight: ["400", "600"], variable: "--font-ethiopic" });

export const metadata: Metadata = {
  title: "Linkin’ Jam | Mastawosha Multimedia & Promotion",
  description: "Radio programs, partner ads, contracts and invoices",
  applicationName: "Linkin’ Jam",
  appleWebApp: { capable: true, title: "Linkin’ Jam", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#f28c00" };

function missingSettings() {
  const missing: string[] = [];
  if (!process.env.DATABASE_URL) missing.push("DATABASE_URL (connect a Postgres database under Storage)");
  return missing;
}

function SettingsNeeded({ missing }: { missing: string[] }) {
  return (
    <main className="mx-auto max-w-xl space-y-4 p-8">
      <h1 className="text-xl font-bold">One more setting is needed</h1>
      <p>Add these in Vercel → your project → Settings → Environment Variables, then Deployments → ⋯ → Redeploy:</p>
      <ul className="list-disc space-y-1 pl-6">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
    </main>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const missing = missingSettings();
  return (
    <html lang="en">
      <body className={`${poppins.variable} ${ethiopic.variable} font-sans antialiased`}>
        {missing.length ? <SettingsNeeded missing={missing} /> : children}
      </body>
    </html>
  );
}
