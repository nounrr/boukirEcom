"use client"

import { Truck } from "lucide-react"
import { useTranslations } from "next-intl"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"

import { LiveDeliveryCard } from "@/components/delivery/live-delivery-card"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"
import { useGetMyDeliveriesQuery, type MyDelivery } from "@/state/api/orders-api-slice"
import { useAppSelector } from "@/state/hooks"

const SEEN_KEY = "boukir.deliveries.seen"

function readSeen(): string[] {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY)
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list.map(String) : []
  } catch {
    return []
  }
}
function writeSeen(keys: string[]) {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(keys.slice(-50)))
  } catch {
    /* private window: the panel simply opens again next time */
  }
}

/** The customer's deliveries on their way, each with its map (the floating panel and the /deliveries page). */
export function MyDeliveriesList({ deliveries }: { deliveries: MyDelivery[] }) {
  const t = useTranslations("deliveryFab")
  return (
    <div className="space-y-4">
      {deliveries.map((d) => (
        <LiveDeliveryCard key={d.key} data={d} heading={t("bon", { numero: d.numero })} />
      ))}
    </div>
  )
}

/**
 * The floating truck: as soon as one of the signed-in customer's bons leaves (online order or a bon made in the
 * shop), a truck button appears on every page and the map opens by itself the first time, with the truck, their
 * address and the road left. Nothing to send to the customer, no link to open.
 */
export function DeliveryFab() {
  const t = useTranslations("deliveryFab")
  const pathname = usePathname()
  const isAuthenticated = useAppSelector((state) => state.user.isAuthenticated)
  const [open, setOpen] = useState(false)
  const [hasDeliveries, setHasDeliveries] = useState(false)
  const { data } = useGetMyDeliveriesQuery(undefined, {
    skip: !isAuthenticated,
    // Faster while a truck is on its way (the map follows it), slower otherwise.
    pollingInterval: hasDeliveries ? 15000 : 45000,
    refetchOnFocus: true,
  })
  const deliveries = (isAuthenticated ? data?.deliveries ?? [] : []).filter((d) => d.state === "on_the_way" || d.state === "shipping")
  const keys = deliveries.map((d) => d.key).join(",")

  // Adjusted during render (no effect): the next poll uses the right pace.
  if (hasDeliveries !== (keys !== "")) setHasDeliveries(keys !== "")

  // A delivery the customer has not seen yet: the map opens by itself (that is the notice on the site).
  useEffect(() => {
    if (!keys) return
    const seen = readSeen()
    const fresh = keys.split(",").filter((k) => !seen.includes(k))
    if (!fresh.length) return
    writeSeen([...seen, ...fresh])
    setOpen(true)
  }, [keys])

  const onPage = /\/deliveries(\/|$)/.test(pathname)
  if (!deliveries.length || onPage) return null
  const hasStickyBar = /\/(services|maalems)\/\d+(\/|$)|\/product\/[^/]+$|\/calculateurs\/[^/]+$|\/projet(\/|$)|\/(checkout|cart)(\/|$)/.test(pathname)
  const first = deliveries.find((d) => d.state === "on_the_way") ?? deliveries[0]
  const eta = first.state === "on_the_way" && first.arrival && !first.arrival.nearby ? first.arrival.eta_range?.[1] ?? first.arrival.eta_minutes : null

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("open")}
        className={cn(
          "fixed start-4 z-[55] flex items-center gap-2 rounded-full bg-primary py-2.5 pe-4 ps-2.5 text-primary-foreground shadow-[0_20px_40px_-12px_rgba(0,0,0,0.55)] transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:start-6",
          hasStickyBar ? "bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-6" : "bottom-[calc(1rem+env(safe-area-inset-bottom))] sm:bottom-6",
        )}
      >
        <span className="relative grid size-9 place-items-center rounded-full bg-background/15">
          <Truck className="size-5" aria-hidden="true" />
          <span className="absolute -end-0.5 -top-0.5 size-3 animate-ping rounded-full bg-emerald-400" aria-hidden="true" />
          <span className="absolute -end-0.5 -top-0.5 size-3 rounded-full bg-emerald-500 ring-2 ring-primary" aria-hidden="true" />
        </span>
        <span className="text-start leading-tight">
          <span className="block text-sm font-bold">{deliveries.length > 1 ? t("count", { count: deliveries.length }) : t("title")}</span>
          <span className="block text-xs opacity-80">{eta != null ? t("eta", { minutes: eta }) : t("follow")}</span>
        </span>
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Truck className="size-5 text-primary" aria-hidden="true" />
              {t("panelTitle")}
            </SheetTitle>
            <SheetDescription>{t("panelHint")}</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-6">
            <MyDeliveriesList deliveries={deliveries} />
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
