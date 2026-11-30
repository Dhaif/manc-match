import type { Metadata, Viewport } from "next";
import { Fraunces, Geist } from "next/font/google";

import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const display = Fraunces({ variable: "--font-display", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Manc Match · Find your corner of Manchester",
  description:
    "Tell it what you love (bakeries, great food, gyms, green space) and watch Manchester's neighbourhoods light up to match.",
};

export const viewport: Viewport = {
  themeColor: "#fbf7f1",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} h-full antialiased`}>
      <body className="h-full">
        {children}
        <Toaster position="top-center" />
      </body>
    </html>
  );
}
