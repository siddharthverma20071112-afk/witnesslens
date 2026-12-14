import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WitnessLens — SV-COMP Witness 2.0 Explorer",
  description: "SV-COMP Witness 2.0 YAML validator, explorer, and loop-invariant repair tool.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-[#f6f8fa] text-[#1f2328] antialiased dark:bg-[#0d1117] dark:text-[#e6edf3]">
        {children}
      </body>
    </html>
  );
}
