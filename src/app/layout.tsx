import type { Metadata, Viewport } from "next";
import { Heebo } from "next/font/google";
import PwaRegister from "@/components/PwaRegister";
import "./globals.css";

const heebo = Heebo({
  subsets: ["hebrew", "latin"],
  variable: "--font-heebo",
});

export const metadata: Metadata = {
  title: "השוואת סל קניות",
  description:
    "השוואת מחירי משלוחי סופר אונליין לפי קבצי שקיפות המחירים, והשוואת סניפים פיזיים לפי CHP.",
  applicationName: "השוואת סל",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "השוואת סל",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0f6b4c",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="he" dir="rtl">
      <body className={`${heebo.variable} antialiased`}>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
