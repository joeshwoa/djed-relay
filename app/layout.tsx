import type { ReactNode } from "react";
export const metadata = { title: "Relay · Approval lab" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
