import { Suspense } from "react";
import Tab from "@/components/Tab";

// Client-rendered: the tab's data comes from /api/expenses/[id].
export default function Page() {
  return <Suspense><Tab /></Suspense>;
}
