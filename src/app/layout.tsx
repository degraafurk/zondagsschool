import type { Metadata } from "next";
import "./globals.css";
import "./preview.css";

export const metadata: Metadata = {
  title: "Zondagsschool | GKU-PKN",
  description: "Kinderen, klassen en zondagen beheren.",
  manifest: "/manifest.webmanifest",
  icons: {
    apple: "/gku-pkn-logo.png",
    icon: "/gku-pkn-logo.png",
  },
  appleWebApp: {
    capable: true,
    title: "Zondagsschool",
    statusBarStyle: "default",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="nl"><body>{children}</body></html>;
}

