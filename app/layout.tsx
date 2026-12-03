import StoreProvider from "@/state/StoreProvider"
import { NextIntlClientProvider } from "next-intl"
import { getLocale, getMessages } from "next-intl/server"
import { Inter, Tajawal } from "next/font/google"
import type { Metadata } from "next"
import { Toaster } from "sonner"

import { getAuthCookies } from "@/lib/cookies"
import { UserSessionInitializer } from "@/components/auth/user-session-initializer"
import { CurrentUserInitializer } from "@/components/auth/current-user-initializer"
import { AuthDebugPanel } from "@/components/auth/auth-debug-panel"
import { GoogleOneTapWrapper } from "@/components/auth/google-one-tap-wrapper"
import { ArtisanRequestPromptWrapper } from "@/components/auth/artisan-request-prompt-wrapper"
import { CartContextProvider } from "@/components/layout/cart-context-provider"
import { SmartFab } from "@/components/layout/smart-fab"
import { DeliveryFab } from "@/components/delivery/delivery-fab"
import { ShopAssistant } from "@/components/layout/shop-assistant"
import { ShopFab } from "@/components/layout/shop-fab"
import { ThemeProvider } from "@/components/theme/theme-provider"
import { RevealObserver } from "@/components/motion/reveal-observer"
import { revealInitScript, themeInitScript } from "@/lib/init-scripts"
import { AuthDialogProvider } from "@/components/providers/auth-dialog-provider"
import { LocalePreferenceInitializer } from "@/components/i18n/locale-preference-initializer"
import { AnalyticsTags } from "@/components/analytics/analytics-tags"

import "./arabic-fonts.css"
import "./globals.css"

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
  display: "swap",
  fallback: [
    "system-ui",
    "-apple-system",
    "BlinkMacSystemFont",
    "Segoe UI",
    "Roboto",
    "sans-serif",
  ],
  preload: true,
  adjustFontFallback: true,
})

const tajawal = Tajawal({
  subsets: ["arabic"],
  weight: ["200", "300", "400", "500", "700", "800", "900"],
  variable: "--font-tajawal",
  display: "swap",
  fallback: ["Tahoma", "Arial", "sans-serif"],
  // Only Arabic pages use it: do not preload 7 Arabic font files on every page.
  preload: false,
  adjustFontFallback: true,
})

export const metadata: Metadata = {
  authors: [{ name: "2M Crafters" }],
  // New "B" monogram (white on black) everywhere: tab icon, home-screen icons and Android.
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: { url: "/apple-icon.png", sizes: "180x180" },
  },
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const locale = await getLocale()
  const messages = await getMessages()

  const isRtl = locale === "ar"

  const session = await getAuthCookies()

  return (
    <html lang={locale} dir={isRtl ? "rtl" : "ltr"} suppressHydrationWarning>
      <head>
        {/* Resolve theme + motion readiness before first paint (no flash). */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript + revealInitScript }} />
        <meta name="theme-color" content="#0d0d0d" />
      </head>
      <body className={`${inter.variable} ${tajawal.variable} ${inter.className} font-sans antialiased`}>
        <NextIntlClientProvider messages={messages} locale={locale}>
          <ThemeProvider>
          <StoreProvider>
            <LocalePreferenceInitializer />
            <UserSessionInitializer session={session} />
            <CurrentUserInitializer />
            <AuthDebugPanel />
            <GoogleOneTapWrapper />
            <SmartFab />
            <DeliveryFab />
            <ShopAssistant />
            <ShopFab />
            <RevealObserver />
            <ArtisanRequestPromptWrapper />
            <CartContextProvider>
              <AuthDialogProvider>
                <div className="min-h-screen flex flex-col">
                  <div className="flex-1">{children}</div>
                </div>
              </AuthDialogProvider>
            </CartContextProvider>
          </StoreProvider>
          </ThemeProvider>
        </NextIntlClientProvider>

        <Toaster
          position={isRtl ? "top-left" : "top-right"}
          dir={isRtl ? "rtl" : "ltr"}
          theme="system"
          offset={88}
          richColors={false}
          closeButton={false}
          expand={true}
          duration={4000}
          gap={12}
          visibleToasts={5}
        />
        <AnalyticsTags />
      </body>
    </html>
  )
}
