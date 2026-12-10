import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Living Studio", description: "Grundrisse prüfen und in 3D einrichten" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="de"><body>{children}</body></html>;
}
