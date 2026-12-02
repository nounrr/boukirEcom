"use client"

import { Truck } from "lucide-react"
import { useTranslations } from "next-intl"

import { MyDeliveriesList } from "@/components/delivery/delivery-fab"
import { Card } from "@/components/ui/card"
import { useGetMyDeliveriesQuery } from "@/state/api/orders-api-slice"
import { useAppSelector } from "@/state/hooks"

/** The customer's deliveries on their way (where a tap on the "on its way" notification leads). */
export default function DeliveriesPage() {
  const t = useTranslations("deliveryFab")
  const isAuthenticated = useAppSelector((state) => state.user.isAuthenticated)
  const { data, isLoading } = useGetMyDeliveriesQuery(undefined, { skip: !isAuthenticated, pollingInterval: 15000, refetchOnFocus: true })
  const deliveries = (data?.deliveries ?? []).filter((d) => d.state === "on_the_way" || d.state === "shipping")
  return (
    <div className="container mx-auto max-w-2xl space-y-4 px-4 py-8">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <Truck className="size-6 text-primary" aria-hidden="true" />
        {t("panelTitle")}
      </h1>
      {!isAuthenticated ? (
        <Card className="p-5 text-sm text-muted-foreground">{t("signIn")}</Card>
      ) : isLoading ? (
        <Card className="h-64 animate-pulse bg-muted" />
      ) : deliveries.length ? (
        <MyDeliveriesList deliveries={deliveries} />
      ) : (
        <Card className="p-5 text-sm text-muted-foreground">{t("none")}</Card>
      )}
    </div>
  )
}
