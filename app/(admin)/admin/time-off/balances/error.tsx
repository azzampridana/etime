"use client";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <div role="alert" className="space-y-3 rounded-xl border bg-card p-6"><h1 className="font-semibold">Unable to load Time Off balances</h1><p className="text-sm text-muted-foreground">No estimated balance is shown. Reload authoritative data before making adjustments.</p><Button className="min-h-11" onClick={reset}>Reload</Button></div>;
}
