import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Example balance and history",
  description: "The balance, open orders and history of an example Ekman treasury from a recorded test run.",
  alternates: { canonical: "/example/balance" },
};

/** Names the page. The layout draws it. */
export default function ExampleBalancePage() {
  return null;
}
