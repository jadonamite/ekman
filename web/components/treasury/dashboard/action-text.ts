import { formatUnits, parseUnits, shortAddress } from "@/lib/format";
import { NETWORK } from "@/lib/network";
import type { TreasurySnapshot } from "@/lib/types";
import type { ActionText } from "../opening/action-dialog";

/** What the receipt says about an owner's action. */
export function actionText(path: string, body: object, snap: TreasurySnapshot): ActionText {
  const values = body as Record<string, unknown>;
  const payouts = snap.payouts.status === "ready" ? snap.payouts.data : [];
  const payout = payouts.find((p) => p.id === values.id);
  const money = (raw: string) => `${formatUnits(raw)} ${snap.cashCode}`;
  const typed = () => {
    try {
      return money(String(parseUnits(String(values.amount))));
    } catch {
      return String(values.amount);
    }
  };
  const who = (address: string) => {
    const name = snap.payees?.find((p) => p.address === address)?.name;
    return name ? `${name[0].toUpperCase()}${name.slice(1)} (${shortAddress(address, 4)})` : shortAddress(address);
  };
  const scheduled: ActionText["fields"] = payout
    ? [["Payout", `#${payout.id}, ${money(payout.amount)}`], ["To", who(payout.payee)]]
    : [["Payout", `#${values.id}`]];

  switch (path) {
    case "add-payout":
      return {
        done: "Payout added",
        note: "Ekman pays it when it falls due.",
        failed: "Payout not added",
        fields: [
          ["Amount", typed()],
          ["To", who(String(values.payee))],
          ["Due", `In ${values.minutes} ${values.minutes === 1 ? "minute" : "minutes"}`],
        ],
      };
    case "cancel":
      return { done: "Payout cancelled", note: "This payout has been removed from the schedule.", failed: "Payout not cancelled", fields: scheduled };
    case "pay":
      return { done: "Payout sent", note: "The payment has been sent to the payee.", failed: "Payout not sent", fields: scheduled };
    case "redeem-all":
      return { done: "Taking everything out", note: "Investing is off. The cash arrives when the fund settles.", failed: "Nothing was taken out", fields: [] };
    case "investing":
      return values.on
        ? { done: "Investing resumed", note: "The next sweep moves spare cash into the fund.", failed: "Investing not resumed", fields: [] }
        : { done: "Investing stopped", note: "Cash now stays in the treasury.", failed: "Investing not stopped", fields: [] };
    case "pause":
      return values.on
        ? { done: "Treasury paused", note: "No sweeps or payouts happen until you resume it.", failed: "Treasury not paused", fields: [] }
        : { done: "Treasury resumed", note: "Sweeps and payouts run again.", failed: "Treasury not resumed", fields: [] };
    case "policy":
      return {
        done: "Rules saved",
        note: "The next sweep follows them.",
        failed: "Rules not saved",
        fields: [
          ["Safety margin", `${values.margin} ${snap.cashCode}`],
          ["Minimum move", `${values.minSweep} ${snap.cashCode}`],
          ["Lead time", `${values.leadMinutes} minutes`],
        ],
      };
    case "test-usdc": {
      const amount = `${(NETWORK.testCash ?? 0).toLocaleString("en-US")}.00 ${snap.cashCode}`;
      return {
        done: "Test USDC received",
        note: "It is in your wallet. Add it to your treasury next.",
        failed: "Test USDC not sent",
        unchanged: "No test USDC was sent.",
        fields: [["Amount", amount], ["To", "Your wallet"]],
      };
    }
    case "deposit":
      return {
        done: "Money added",
        note: "It has moved from your wallet to your treasury.",
        failed: "Money not added",
        unchanged: "The money is still in your wallet.",
        fields: [["Amount", typed()], ["From", "Your wallet"]],
      };
    case "withdraw":
      return {
        done: "Cash withdrawn",
        note: "The cash has been withdrawn from the treasury.",
        failed: "Cash not withdrawn",
        fields: [["Amount", typed()], ["To", who(String(values.to))]],
      };
    default:
      return { done: "Sweep done", note: "Ekman checked the treasury's payout schedule and placed any orders needed.", failed: "Sweep not done", fields: [] };
  }
}
