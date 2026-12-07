import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "سوا يونايتد — منظومة إدارة النشاط والتعاقدات",
    template: "%s · سوا يونايتد",
  },
  description:
    "نظام إدارة مجموعة سوا يونايتد: العملاء، التعاقدات، الدفعات، الفرص، الأصول والمهام عبر قطاعات الأغذية والسيارات والعقارات والبترول.",
  applicationName: "SAWA UNITED ERP",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "سوا يونايتد",
    startupImage: [{ url: "/icon", media: "(min-width: 1024px)" }],
  },
  formatDetection: { telephone: false, address: false, email: false },
  icons: { icon: "/icon", apple: "/icon", shortcut: "/icon" },
  other: { "mobile-web-app-capable": "yes", "application-name": "SAWA UNITED ERP" },
};

export const viewport: Viewport = {
  themeColor: "#0e1512",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
