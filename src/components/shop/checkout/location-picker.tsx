"use client"

import { useState } from "react"
import { useLocale } from "next-intl"
import { MapPin } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import GoogleLocationPicker, { GOOGLE_MAPS_KEY, resetGoogleMapsFailure } from "./google-location-picker"

export interface LocationPickerProps {
  onLocationSelect: (location: {
    lat: number
    lng: number
    address: string
    city: string
    postalCode: string
  }) => void
  initialLat?: number
  initialLng?: number
  className?: string
  labels?: {
    searchPlaceholder?: string
    releaseToConfirm?: string
    currentPosition?: string
  }
}

/** The address picker always uses Google Maps; an unavailable map never changes providers. */
export default function LocationPicker(props: LocationPickerProps) {
  const locale = useLocale()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const text = locale === "ar"
    ? { title: "تعذر تحميل خرائط Google", detail: "تحقق من الاتصال ثم أعد المحاولة. يمكنك أيضًا إدخال العنوان في النموذج.", retry: "إعادة المحاولة" }
    : locale === "en"
      ? { title: "Google Maps could not load", detail: "Check your connection and try again. You can also enter your address in the form.", retry: "Try again" }
      : locale === "zh"
        ? { title: "无法加载 Google 地图", detail: "请检查网络连接后重试。您也可以在表单中填写地址。", retry: "重试" }
        : { title: "Google Maps n’a pas pu être chargé", detail: "Vérifiez votre connexion puis réessayez. Vous pouvez aussi saisir votre adresse dans le formulaire.", retry: "Réessayer" }
  if (!GOOGLE_MAPS_KEY || failed) return (
    <div role="alert" className={cn("flex min-h-64 flex-col items-center justify-center gap-3 rounded-xl border border-border bg-muted/10 p-6 text-center", props.className)}>
      <MapPin className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
      <p className="font-semibold">{text.title}</p>
      <p className="max-w-md text-sm text-muted-foreground">{text.detail}</p>
      {GOOGLE_MAPS_KEY && <Button type="button" variant="outline" onClick={() => { resetGoogleMapsFailure(); setFailed(false); setAttempt(n => n + 1) }}>{text.retry}</Button>}
    </div>
  )
  return <GoogleLocationPicker key={attempt} {...props} onFail={() => setFailed(true)} />
}
