interface Network {
  name: string;
  passphrase: string;
  explorer: string;
  /** Who issues the dollar that treasuries hold. Null where the fund issues a test one. */
  cashIssuer: string | null;
  /** Test dollars an owner can ask for. Null where the dollar is real. */
  testCash: number | null;
}

const NETWORKS: Record<string, Network> = {
  testnet: {
    name: "Testnet",
    passphrase: "Test SDF Network ; September 2015",
    explorer: "https://stellar.expert/explorer/testnet",
    cashIssuer: null,
    testCash: 250_000,
  },
  mainnet: {
    name: "Mainnet",
    passphrase: "Public Global Stellar Network ; September 2015",
    explorer: "https://stellar.expert/explorer/public",
    cashIssuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    testCash: null,
  },
};

/** The network this site runs on, set by NEXT_PUBLIC_EKMAN_NETWORK. */
export const NETWORK = NETWORKS[process.env.NEXT_PUBLIC_EKMAN_NETWORK || "testnet"] ?? NETWORKS.testnet;
