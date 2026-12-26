import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "ProofReady",
  description: "Prepare investment proofs and find document gaps for salaried employees in India.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}<footer className="mx-auto max-w-4xl px-4 py-6 text-sm text-slate-700">ProofReady checks documents against the cited rules. It is not tax advice.</footer></body>
    </html>
  );
}
