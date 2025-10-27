import "dotenv/config";
import type { HardhatUserConfig } from "hardhat/config";

import hardhatToolboxMochaEthersPlugin from "@nomicfoundation/hardhat-toolbox-mocha-ethers";
import hardhatVerify from "@nomicfoundation/hardhat-verify";

const SEPOLIA_RPC_URL = process.env.SEPOLIA_RPC_URL;
const SEPOLIA_PRIVATE_KEY = process.env.SEPOLIA_PRIVATE_KEY;

const networks: NonNullable<HardhatUserConfig["networks"]> = {
  localhost: {
    type: "http",
    url: process.env.LOCALHOST_RPC_URL ?? "http://127.0.0.1:8545",
  },
};

if (SEPOLIA_RPC_URL && SEPOLIA_RPC_URL.length > 0) {
  networks.sepolia = {
    type: "http",
    url: SEPOLIA_RPC_URL,
    accounts:
      SEPOLIA_PRIVATE_KEY && SEPOLIA_PRIVATE_KEY.length > 0
        ? [SEPOLIA_PRIVATE_KEY]
        : [],
  };
}

const config: HardhatUserConfig = {
  plugins: [hardhatToolboxMochaEthersPlugin, hardhatVerify],
  solidity: {
    version: "0.8.20",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks,
  verify: {
    etherscan: {
      apiKey: process.env.ETHERSCAN_API_KEY,
    },
  }
};

export default config;
