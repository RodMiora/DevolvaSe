import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { MediaPlayerProvider } from "@/components/MediaPlayer";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  // viewport-fit=cover + safe-area: sem isso o conteúdo fica sob o notch/barra de gestos no iPhone.
  viewportFit: "cover",
  // Zoom liberado: ajuda muito a ler cifras/tablaturas (PDF) no celular.
};

export const metadata: Metadata = {
  title: "Música App",
  description: "Gestão de aulas de música",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Música App",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <MediaPlayerProvider>{children}</MediaPlayerProvider>
      </body>
    </html>
  );
}
