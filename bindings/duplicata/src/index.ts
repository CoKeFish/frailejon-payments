import "./caatinga-polyfills.js";
export { Client } from "./client.js";
export * from "./types.js";

export const networks = {
  testnet: {
    networkPassphrase: "Test SDF Network ; September 2015",
    contractId: "CCLVYQ6ZJDSFBUQPZSLV3SFRENLHPNZ6C7SK3JWV2PRVGFKMJGA4Z4A3",
  },
} as const;