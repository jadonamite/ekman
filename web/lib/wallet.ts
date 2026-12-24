import { Asset, Keypair, xdr } from "@stellar/stellar-sdk";
import { rpcServer } from "./clients.ts";
import { NETWORK } from "./network.ts";
import type { FundConfig } from "./types.ts";

export function cashAsset(fund: FundConfig): Asset {
  return new Asset(fund.cashCode, NETWORK.cashIssuer ?? fund.cashIssuer);
}

/** The dollars in an account, or null when it has not accepted them yet. */
export async function walletCash(fund: FundConfig, address: string): Promise<bigint | null> {
  const key = xdr.LedgerKey.trustline(
    new xdr.LedgerKeyTrustLine({
      accountId: Keypair.fromPublicKey(address).xdrAccountId(),
      asset: cashAsset(fund).toTrustLineXdrObject(),
    }),
  );
  const { entries } = await rpcServer(fund).getLedgerEntries(key);
  const found = entries[0]?.val;
  return found?.type === "trustline" ? BigInt(found.value.balance) : null;
}
