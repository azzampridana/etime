"use client";
import { Button } from "@/components/ui/button";
export default function ErrorBoundary({ reset }: { reset: () => void }) {
  return <div className="space-y-3"><p role="alert">Time Off records are unavailable. Check your access and filters, then reload. No records were changed.</p><Button variant="outline" onClick={reset}>Reload</Button></div>;
}
