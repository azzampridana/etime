"use client";
import { Button } from "@/components/ui/button";
export default function ErrorBoundary({ reset }: { reset: () => void }) { return <div className="space-y-3"><p role="alert">Time Off requests could not be loaded.</p><Button variant="outline" onClick={reset}>Reload</Button></div>; }
