import type { Metadata } from "next";
// Retained outside App Router until the unfinished component can be reviewed.
import { Prototype } from "./prototype";

export const metadata: Metadata = { title: "OpenFlow — Studio Preview" };

export default function PrototypePage() {
  return <Prototype />;
}
