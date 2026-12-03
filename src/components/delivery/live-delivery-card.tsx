"use client"

import { MapPin, Truck } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useEffect, useState } from "react"

import { Card } from "@/components/ui/card"
import { DeliveryMap, type MapPoint } from "@/components/delivery/public-delivery-tracking"
import type { OrderTracking } from "@/state/api/orders-api-slice"

/**
 * One delivery on its way, as its customer sees it: the truck, their address and the road left between them, with
 * the arrival time. Used on the order page and in the floating truck panel (every bon type, not only online orders).
 */
export function LiveDeliveryCard({ data, heading }: { data: OrderTracking; heading?: string }) {
  const t = useTranslations("orderDetailsPage.tracking")
  const locale = useLocale()
  // The clock for "updated N min ago", ticking every 30 s (the render itself stays pure).
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000)
    return () => window.clearInterval(timer)
  }, [])
  if (data.state === "shipping") {
    return (
      <Card className="flex items-center gap-3 border-primary/40 p-4 sm:p-5">
        <Truck className="h-5 w-5 shrink-0 text-primary" />
        <div className="min-w-0">
          {heading && <p className="text-xs font-semibold text-muted-foreground">{heading}</p>}
          <p className="text-sm font-semibold">{data.carrier ? t("shipping", { carrier: data.carrier }) : t("shippingNoCarrier")}</p>
        </div>
      </Card>
    )
  }
  if (data.state !== "on_the_way") return null
  const p = data.position
  const live = !!p && p.live !== false
  const minutes = p ? Math.max(0, Math.round((now - new Date(p.recorded_at).getTime()) / 60000)) : null
  const dest = data.destination ?? null
  const points: MapPoint[] = []
  if (dest) points.push({ label: t("yourAddress"), lat: dest.lat, lng: dest.lng, color: "#f97316", kind: "home" })
  if (p) points.push({ label: data.vehicule ?? t("truck"), lat: p.latitude, lng: p.longitude, color: live ? "#111827" : "#64748b", kind: "truck" })
  // The road from the server when it has one, else a straight dashed line truck -> address.
  const line: [number, number][] =
    p && data.route?.path?.length ? [[p.latitude, p.longitude], ...data.route.path] : p && dest ? [[p.latitude, p.longitude], [dest.lat, dest.lng]] : []
  return (
    <Card className="overflow-hidden border-primary/40 p-0">
      <div className="flex items-start gap-3 p-4 sm:p-5">
        <span className="relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
          <Truck className="h-5 w-5" />
          <span className="absolute -right-0.5 -top-0.5 h-3 w-3 animate-pulse rounded-full bg-emerald-500 ring-2 ring-background" />
        </span>
        <div className="min-w-0 flex-1">
          {heading && <p className="text-xs font-semibold text-muted-foreground">{heading}</p>}
          <p className="font-semibold">{t("title")}</p>
          {data.arrival && (
            <p className="text-sm font-bold text-primary">
              {data.arrival.nearby
                ? t("nearby")
                : t("eta", {
                    min: data.arrival.eta_range?.[0] ?? data.arrival.eta_minutes,
                    max: data.arrival.eta_range?.[1] ?? data.arrival.eta_minutes,
                    km: data.arrival.distance_km.toLocaleString(locale),
                  })}
            </p>
          )}
          {p && <p className="text-sm text-muted-foreground">{t("subtitle")}</p>}
          <p className="mt-1 text-xs text-muted-foreground">
            {[
              data.vehicule ? t("vehicle", { name: data.vehicule }) : null,
              data.chauffeur ? t("driver", { name: data.chauffeur }) : null,
              live && p?.vitesse_kmh != null && p.vitesse_kmh >= 5 ? t("speed", { speed: Math.round(p.vitesse_kmh) }) : null,
              !live || minutes == null ? null : minutes < 1 ? t("updatedNow") : t("updated", { minutes }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {p && !live && minutes != null && <p className="mt-1 text-xs text-amber-700">{t("lastKnown", { minutes })}</p>}
          {p && !dest && <p className="mt-1 text-xs text-muted-foreground">{t("noDestination")}</p>}
        </div>
      </div>
      {p ? (
        <>
          <div className="px-4 sm:px-5">
            <DeliveryMap
              points={points}
              route={line}
              dashed={!data.route}
              eta={data.arrival ? (data.arrival.nearby ? t("nearby") : `~${data.arrival.eta_minutes} min · ${data.arrival.distance_km.toLocaleString(locale)} km`) : null}
            />
          </div>
          <a
            href={`https://www.google.com/maps?q=${p.latitude},${p.longitude}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 p-4 text-sm font-semibold text-primary"
          >
            <MapPin className="h-4 w-4" />
            {t("openMaps")}
          </a>
        </>
      ) : (
        <p className="px-4 pb-4 text-sm text-muted-foreground sm:px-5">{t("noPosition")}</p>
      )}
    </Card>
  )
}
