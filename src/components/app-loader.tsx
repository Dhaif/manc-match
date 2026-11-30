"use client";

import dynamic from "next/dynamic";

// The app reads its state from the URL and drives a WebGL map, so it only renders in the browser.
const MancMatch = dynamic(() => import("@/components/manc-match"), {
  ssr: false,
  loading: () => (
    <div className="grid h-svh place-items-center">
      <div className="text-center">
        <p className="font-heading text-3xl font-semibold tracking-tight">
          Manc <span className="text-primary italic">Match</span>
        </p>
        <p className="mt-2 animate-pulse text-sm text-muted-foreground">
          Counting the bakeries…
        </p>
      </div>
    </div>
  ),
});

export function AppLoader() {
  return <MancMatch />;
}
