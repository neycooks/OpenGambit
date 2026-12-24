import type { Metadata } from "next";
import type { ReactNode } from "react";
import Sidebar from "@/components/Sidebar";
import "./globals.css";

export const metadata: Metadata = {
  icons: { icon: "/chess-svgs/web-images/favicon.svg" },
  title: "OpenGambit — Chess Coach & Game Analysis",
  description:
    "Import games from Chess.com and Lichess. Every move rated by Stockfish, best alternatives, opening knowledge, and a coach that teaches you from your mistakes.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="og-shell">
          <Sidebar />
          <main className="og-main">{children}</main>
        </div>
      </body>
    </html>
  );
}
