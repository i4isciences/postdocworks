"use client";

import { useEffect, useState } from "react";
import { useMe } from "./data";

type State = "loading" | "unsupported" | "unavailable" | "blocked" | "off" | "on";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function keyBytes(key: string) {
  const text = atob((key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

async function api(method: string, body?: unknown) {
  const response = await fetch("/api/d2p/push", { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const data = (await response.json().catch(() => ({}))) as { error?: string; publicKey?: string };
  if (!response.ok) throw new Error(data.error || "Notifications are unavailable right now.");
  return data;
}

/** "Push first, email as backup": the member turns push on for each browser they use. */
export function PushSettings() {
  const { notice } = useMe();
  const [state, setState] = useState<State>("loading");
  const [publicKey, setPublicKey] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    async function check(): Promise<State> {
      if (!supported()) return "unsupported";
      const { publicKey: key = "" } = await api("GET");
      if (!key) return "unavailable";
      if (live) setPublicKey(key);
      if (Notification.permission === "denied") return "blocked";
      const registration = await navigator.serviceWorker.getRegistration("/sw.js");
      return (await registration?.pushManager.getSubscription()) ? "on" : "off";
    }
    check().then((next) => { if (live) setState(next); }).catch(() => { if (live) setState("unavailable"); });
    return () => { live = false; };
  }, []);

  async function turnOn() {
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== "granted") { setState(Notification.permission === "denied" ? "blocked" : "off"); return; }
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      const subscription = (await registration.pushManager.getSubscription())
        ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
      await api("POST", subscription.toJSON());
      setState("on");
      notice("Notifications are on for this browser.");
    } catch (error) { notice(error instanceof Error ? error.message : "Notifications could not be turned on."); }
    finally { setBusy(false); }
  }

  async function turnOff() {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration("/sw.js");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await api("DELETE", { endpoint: subscription.endpoint });
        await subscription.unsubscribe();
      }
      setState("off");
    } catch (error) { notice(error instanceof Error ? error.message : "Notifications could not be turned off."); }
    finally { setBusy(false); }
  }

  const text: Record<State, string> = {
    loading: "Checking this browser…",
    unsupported: "This browser can't show push notifications. We use email instead.",
    unavailable: "Push notifications are not set up yet. We use email instead.",
    blocked: "Notifications are blocked in your browser settings. We use email instead.",
    off: "Push first, email as backup. No repeated pings.",
    on: "On for this browser. Email is used only if push can't reach you.",
  };

  return (
    <section className="panel" id="notifications">
      <h2>Notifications</h2>
      <p className="muted small">{text[state]}</p>
      {state === "off" && <button type="button" className="btn" disabled={busy} onClick={() => void turnOn()}>Turn on push notifications</button>}
      {state === "on" && <button type="button" className="btn outline" disabled={busy} onClick={() => void turnOff()}>Turn off on this browser</button>}
    </section>
  );
}
