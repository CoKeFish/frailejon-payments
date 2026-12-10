import { defineConfig } from "@caatinga/core";

// TBRL: a test-only "Brazilian real" asset issued by this project on testnet, used through its
// Stellar Asset Contract (SAC). It has no value and is not a real stablecoin. Issuer
// GDOSPH4GRXBE6PSHPXCV42WSMFL7OXATCPNSNOIOCCBERHIXVXBNYIYT (AUTH_REVOCABLE set, so the demo can
// show an investor who cannot receive). The SAC was deployed with the Stellar CLI because
// Caatinga has no config entry for external contracts: see docs/evidence/test-asset-setup.txt.
const TBRL_SAC_TESTNET = "CBZKFLM76F7WXTM4KUNBNUXPK556XR2AMP2HHLAAH4WAUWU5E32KH2IG";

export default defineConfig({
  project: "frailejon-payments",
  defaultNetwork: "testnet",
  buildRoot: ".",
  contracts: {
    duplicata: {
      path: "./contracts/duplicata",
      wasm: "./target/wasm32v1-none/release/duplicata.wasm",
      deployArgs: { token: TBRL_SAC_TESTNET },
    },
  },
  networks: {
    testnet: {
      rpcUrl: "https://soroban-testnet.stellar.org",
      networkPassphrase: "Test SDF Network ; September 2015",
    },
  },
  frontend: {
    bindingsOutput: "./bindings",
  },
  smoke: {
    reads: [
      {
        contract: "duplicata",
        method: "token",
        expect: { matcher: "jsonEquals", value: JSON.stringify(TBRL_SAC_TESTNET) },
      },
      { contract: "duplicata", method: "count" },
    ],
  },
});
