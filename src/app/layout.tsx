import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ChainGuard — Supply Chain Disruption Agent",
  description:
    "An AI agent that detects live shipping disruptions, finds at-risk purchase orders, evaluates backup suppliers and proposes reroutes for human approval.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
