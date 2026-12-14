import type { Metadata } from "next";
import "./globals.css";
import "./preview.css";

export const metadata: Metadata = {
  title: "Zondagsschool | GKU-PKN",
  description: "Kinderen, klassen en zondagen beheren.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="nl"><body>{children}</body></html>;
}
