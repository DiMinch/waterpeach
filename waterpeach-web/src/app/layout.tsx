import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const quicksand = localFont({
  src: [
    { path: "./fonts/Quicksand-Light.ttf", weight: "300", style: "normal" },
    { path: "./fonts/Quicksand-Regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/Quicksand-Medium.ttf", weight: "500", style: "normal" },
    { path: "./fonts/Quicksand-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "./fonts/Quicksand-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-quicksand",
  display: "swap",
});

export const metadata: Metadata = {
  title: "waterpeach - Bảo vệ tài chính gia đình",
  description: "Mạng lưới bảo vệ tài chính gia đình và Fraud Ops Workspace.",
  applicationName: "Waterpeach Ops",
  appleWebApp: {
    capable: true,
    title: "Waterpeach Ops",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#122b49",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`h-full antialiased ${quicksand.variable}`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
