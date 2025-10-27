import { network } from "hardhat";

async function main() {
  const { ethers } = await network.connect();
  const [deployer] = await ethers.getSigners();
  console.log("Deploying contracts with account:", deployer.address);
  console.log("Account balance:", (await deployer.provider?.getBalance(deployer.address))?.toString());

  const name = process.env.MARKETPLACE_NAME ?? "MarketplaceNFT";
  const symbol = process.env.MARKETPLACE_SYMBOL ?? "MNFT";
  
  const marketplace = await ethers.deployContract("ERC721Marketplace", [name, symbol]);
  await marketplace.waitForDeployment();

  console.log("ERC721Marketplace deployed to:", await marketplace.getAddress());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
