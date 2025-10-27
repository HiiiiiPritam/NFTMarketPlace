# ERC721 Marketplace Stack

This repository contains a complete Hardhat 3 + React stack for the `ERC721Marketplace` smart contract located in `contracts/ERC721Marketplace.sol`. The project now includes:

- A Solidity ERC-721 marketplace with mint, list, purchase, and cancel flows.
- TypeScript Hardhat tests that exercise primary behaviours and revert paths.
- A Hardhat Ignition deployment module and a scripted deployment entry point.
- A Vite/React frontend that connects to MetaMask, surfaces marketplace listings, and allows users to mint (owner only), list, buy, and cancel NFTs.

### Prerequisites

- Node.js 20+
- pnpm or npm (examples below use `npm`)
- A wallet such as MetaMask for interacting with the frontend

### Smart Contracts

Compile and test the contracts with Hardhat:

```sh
npm install
npx hardhat test
```

Useful scripts:

- `npx hardhat run scripts/deploy.ts --network <network>` – deploy from scripts.
- `npx hardhat ignition deploy ignition/modules/ERC721MarketplaceModule.ts` – deploy with Ignition (add `--network sepolia` to target Sepolia).

Set environment variables as needed:

- `SEPOLIA_RPC_URL` – HTTPS RPC endpoint.
- `SEPOLIA_PRIVATE_KEY` – private key for deployments.
- `LOCALHOST_RPC_URL` – optional override for local node URL.

### Frontend

The frontend lives in `frontend/` and is built with Vite + React.

```sh
cd frontend
npm install
npm run dev
```

Configuration options:

- Set `VITE_MARKETPLACE_ADDRESS` in a `.env` file to pre-load a contract address, or paste the address into the “Configuration” form in the UI.
- The same configuration card accepts a Pinata JWT; the frontend uses it to upload NFT images and metadata to IPFS before minting.
- The dapp will prompt for MetaMask access. Once connected, you can mint (if you are the marketplace owner), list tokens by ID, buy active listings, or cancel your own listings.

For production builds run `npm run build`; the output is emitted to `frontend/dist/`.

### Repository Structure

- `contracts/` – Solidity sources (`ERC721Marketplace.sol`, `MyNft.sol`).
- `ignition/modules/` – Hardhat Ignition module for deployments.
- `scripts/` – TypeScript deployment utilities (`deploy.ts`).
- `test/` – Hardhat/mocha tests (`ERC721Marketplace.test.ts`).
- `frontend/` – Vite React application for marketplace interactions.

### Notes

- The marketplace owner mints NFTs to their own address; transfer tokens to another wallet before listing if you want a different seller.
- Listings are refreshed from on-chain data; use the “Refresh” button if you transact outside of the dapp.
- Minting from the UI requires a Pinata JWT and automatically builds the metadata JSON with the uploaded image before invoking `safeMint`.
- The tests use Hardhat’s ethers v6 integration; always connect to the network with `hre.network.connect()` when writing new tests.
