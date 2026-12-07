"use client";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <div role="alert" className="space-y-3 rounded-xl border bg-card p-5"><h1 className="font-semibold">Unable to load Time Off</h1><p className="text-sm text-muted-foreground">Reload your balance and request history before submitting again.</p><Button className="min-h-11" variant="outline" onClick={reset}>Reload</Button></div>;
}
