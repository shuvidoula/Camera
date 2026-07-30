import type { Metadata, Viewport } from "next";
import { PwaBoot } from "./components/PwaBoot";
import "./globals.css";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://shuvidoulacamera.local";
const ogImageUrl = new URL(
  "og.png",
  siteUrl.endsWith("/") ? siteUrl : `${siteUrl}/`,
).toString();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "ShuviDoulaCamera",
    template: "%s · ShuviDoulaCamera",
  },
  description:
    "Полный комплект PWA + Windows для камеры iPhone или Android в OBS Virtual Camera и NVIDIA Broadcast.",
  applicationName: "ShuviDoulaCamera",
  manifest: `${basePath}/manifest.webmanifest`,
  icons: {
    icon: [
      { url: `${basePath}/icon-192.png`, sizes: "192x192", type: "image/png" },
      { url: `${basePath}/icon-512.png`, sizes: "512x512", type: "image/png" },
    ],
    apple: [
      {
        url: `${basePath}/apple-touch-icon.png`,
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ShuviDoulaCamera",
  },
  formatDetection: {
    telephone: false,
  },
  openGraph: {
    type: "website",
    title: "ShuviDoulaCamera — телефон как веб-камера",
    description:
      "PWA, Windows-компаньон, OBS Virtual Camera и пошаговая инструкция в одном проекте.",
    images: [{ url: ogImageUrl, width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: "ShuviDoulaCamera — телефон как веб-камера",
    description: "Камера телефона → WebRTC → OBS → NVIDIA Broadcast.",
    images: [ogImageUrl],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#07090d",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru">
      <body>
        <PwaBoot />
        {children}
      </body>
    </html>
  );
}
