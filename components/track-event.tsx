"use client";
import { useEffect, useRef } from "react";
import type { AnalyticsEvent } from "@/lib/analytics";

export function trackEvent(event: AnalyticsEvent) {
  if (
    navigator.doNotTrack === "1" ||
    ("globalPrivacyControl" in navigator && navigator.globalPrivacyControl)
  )
    return;
  void fetch("/api/events", {
    method: "POST",
    body: JSON.stringify(event),
    headers: { "Content-Type": "application/json" },
    keepalive: true,
  }).catch(() => {});
}
export function TrackEvent({ event }: { event: AnalyticsEvent }) {
  const last = useRef("");
  const key = JSON.stringify(event);
  useEffect(() => {
    if (last.current === key) return;
    last.current = key;
    trackEvent(JSON.parse(key));
  }, [key]);
  return null;
}

export function TrackedOfficialLink({
  brand,
  application,
  href,
  children,
}: {
  brand: string;
  application?: boolean;
  href: string;
  children: React.ReactNode;
}) {
  return (
    <a
      className="btn"
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={() =>
        trackEvent({
          kind: application ? "application_click" : "website_click",
          brand,
        })
      }
    >
      {children}
    </a>
  );
}
