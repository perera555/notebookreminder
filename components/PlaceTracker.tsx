"use client";

// Records where you are, automatically, while the app is open (browsers do not allow web apps to read GPS
// in the background). A place is saved once you have stayed ~1½ minutes within 100 m, so driving past
// somewhere does not count as a visit. Turned on/off on the Places page; the choice is kept on this device.

import { useEffect } from "react";
import { api } from "./api";

export const AUTO_PLACES_KEY = "auto-places";
const CHANGED = "auto-places-changed";
export const PLACE_UPDATED = "place-updated";

const STAY_MS = 90_000; // stay this long…
const STAY_M = 100; // …within this distance to count as being at a place
const POST_EVERY_MS = 2 * 60_000; // while staying, refresh "still here" this often
const POLL_MS = 2 * 60_000; // ask for a fix this often even if the phone isn't moving
const MAX_ACCURACY_M = 200;

export function autoPlacesOn(): boolean {
  return typeof localStorage !== "undefined" && localStorage.getItem(AUTO_PLACES_KEY) === "on";
}

export function setAutoPlaces(on: boolean) {
  localStorage.setItem(AUTO_PLACES_KEY, on ? "on" : "off");
  window.dispatchEvent(new Event(CHANGED));
}

function metres(a: GeolocationCoordinates, b: GeolocationCoordinates) {
  const R = 6371000;
  const r = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(r(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(r(a.latitude)) * Math.cos(r(b.latitude)) * Math.sin(r(b.longitude - a.longitude) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function send(c: GeolocationCoordinates) {
  const res = await api<{ isNew: boolean }>("/api/places", {
    body: { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy },
  });
  window.dispatchEvent(new CustomEvent(PLACE_UPDATED, { detail: res }));
  return res;
}

/** "Check in" now: one GPS reading, saved straight away. */
export function checkInNow(): Promise<{ isNew: boolean }> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("This device has no location (GPS)."));
    navigator.geolocation.getCurrentPosition(
      (p) => send(p.coords).then(resolve, reject),
      (e) => reject(new Error(e.code === 1 ? "Location permission is off. Allow it in the browser settings." : "Could not get your location. Try again.")),
      { enableHighAccuracy: true, timeout: 30_000, maximumAge: 30_000 },
    );
  });
}

export function PlaceTracker() {
  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    let watchId: number | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let anchor: { c: GeolocationCoordinates; t: number } | null = null;
    let lastPost = 0;
    let first = true;

    const onFix = (p: GeolocationPosition) => {
      const c = p.coords;
      if (c.accuracy > MAX_ACCURACY_M) return;
      const now = Date.now();
      // Opening the app: save where you are straight away.
      if (first) {
        first = false;
        anchor = { c, t: now };
        lastPost = now;
        send(c).catch(() => {});
        return;
      }
      if (!anchor || metres(anchor.c, c) > STAY_M) {
        anchor = { c, t: now }; // moving: wait until you stop somewhere
        return;
      }
      if (now - anchor.t >= STAY_MS && now - lastPost >= POST_EVERY_MS) {
        lastPost = now;
        send(c).catch(() => {});
      }
    };

    const start = () => {
      if (watchId !== null || !autoPlacesOn() || document.visibilityState !== "visible") return;
      const opts = { enableHighAccuracy: true, maximumAge: 60_000, timeout: 60_000 };
      watchId = navigator.geolocation.watchPosition(onFix, () => {}, opts);
      poll = setInterval(() => navigator.geolocation.getCurrentPosition(onFix, () => {}, opts), POLL_MS);
    };
    const stop = () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      if (poll) clearInterval(poll);
      watchId = null;
      poll = null;
      first = true;
      anchor = null;
    };
    const refresh = () => {
      if (autoPlacesOn() && document.visibilityState === "visible") start();
      else stop();
    };

    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener(CHANGED, refresh);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener(CHANGED, refresh);
    };
  }, []);
  return null;
}
