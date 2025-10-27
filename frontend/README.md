# Marketplace Frontend

This Vite + React application provides a browser interface for the `ERC721Marketplace` smart contract. It connects to an injected wallet (MetaMask, Rabby, etc.) and exposes the core marketplace flows:

- Connect wallet and inspect the connected account/network.
- Mint new NFTs (restricted to the marketplace owner).
- List an owned token at a specified ETH price.
- Buy any active listing.
- Cancel listings that belong to the connected account.

## Getting Started

```sh
cd frontend
npm install
npm run dev
```

By default the dapp asks for the contract address when you first open it. You can either:

1. Create a `.env` file and set `VITE_MARKETPLACE_ADDRESS=0xYourDeployedAddress`, or
2. Paste the address into the “Configuration” form on the homepage (it will be stored in `localStorage` for subsequent visits).

The UI displays the connected wallet address, the detected network chain ID, the contract owner, and all current listings. Listings are fetched directly from `getAllListings()` and each entry is enriched with its `tokenURI`.

### IPFS uploads

- Before minting, enter a Pinata JWT in the configuration card (create one at [pinata.cloud](https://pinata.cloud)). The token is only stored in your browser `localStorage`.
- The mint form collects a name, description, and image file. The image is uploaded to Pinata/IPFS, the metadata JSON is generated and pinned automatically, and the resulting URI is passed to `safeMint`.
- Because only the marketplace owner can mint, ensure you connect with the address that deployed the contract.

To generate a production bundle run:

```sh
npm run build
```

Build output is emitted to `frontend/dist/` and can be hosted on any static web host.
