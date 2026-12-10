import { defineConfig } from "@caatinga/core";

// Circle's USDC on Stellar testnet, through its Stellar Asset Contract (SAC).
// Issuer GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5.
const USDC_SAC_TESTNET = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

export default defineConfig({
  project: "frailejon-payments",
  defaultNetwork: "testnet",
  buildRoot: ".",
  contracts: {
    duplicata: {
      path: "./contracts/duplicata",
      wasm: "./target/wasm32v1-none/release/duplicata.wasm",
      deployArgs: { token: USDC_SAC_TESTNET },
    },
    remesa: {
      path: "./contracts/remesa",
      wasm: "./target/wasm32v1-none/release/remesa.wasm",
      deployArgs: { token: USDC_SAC_TESTNET },
    },
    caucao: {
      path: "./contracts/caucao",
      wasm: "./target/wasm32v1-none/release/caucao.wasm",
      deployArgs: { token: USDC_SAC_TESTNET },
    },
  },
  networks: {
    testnet: {
      rpcUrl: "https://soroban-testnet.stellar.org",
      networkPassphrase: "Test SDF Network ; September 2015",
    },
  },
  smoke: {
    reads: [
      { contract: "duplicata", method: "token", expect: { matcher: "jsonEquals", value: JSON.stringify(USDC_SAC_TESTNET) } },
      { contract: "remesa", method: "token", expect: { matcher: "jsonEquals", value: JSON.stringify(USDC_SAC_TESTNET) } },
      { contract: "caucao", method: "token", expect: { matcher: "jsonEquals", value: JSON.stringify(USDC_SAC_TESTNET) } },
    ],
  },
});
