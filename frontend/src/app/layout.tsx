import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WitnessLens — SV-COMP Witness 2.0 Explorer",
  description:
    "SV-COMP Witness 2.0 YAML validator, trace explorer, and loop-invariant synthesizer for formal software verification.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-screen bg-[#FAFAFA] text-[#111827] antialiased selection:bg-blue-600/20 dark:bg-[#0F1115] dark:text-[#F3F4F6]">
        {children}
      </body>
    </html>
  );
}
