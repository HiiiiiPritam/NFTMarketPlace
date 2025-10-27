import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

const ERC721MarketplaceModule = buildModule("ERC721MarketplaceModule", (m) => {
  const name = m.getParameter("name", "MarketplaceNFT");
  const symbol = m.getParameter("symbol", "MNFT");

  const marketplace = m.contract("ERC721Marketplace", [name, symbol]);

  return { marketplace };
});

export default ERC721MarketplaceModule;
