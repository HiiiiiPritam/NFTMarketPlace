import { expect } from "chai";
import hre from "hardhat";
import { ZeroAddress, parseEther } from "ethers";

describe("ERC721Marketplace", function () {
  async function deployMarketplace() {
    const { ethers } = await hre.network.connect();
    const [owner, seller, buyer] = await ethers.getSigners();
    const marketplace = await ethers.deployContract("ERC721Marketplace", ["TestNFT", "TNFT"]);
    await marketplace.waitForDeployment();

    return { marketplace, owner, seller, buyer, ethers };
  }

  describe("minting", function () {
    it("mints new tokens to the contract owner with optional token URI", async function () {
      const { marketplace, owner } = await deployMarketplace();

      const tokenId = await marketplace.safeMint.staticCall("ipfs://token-metadata");
      await marketplace.safeMint("ipfs://token-metadata");

      expect(await marketplace.ownerOf(tokenId)).to.equal(owner.address);
      expect(await marketplace.tokenURI(tokenId)).to.equal("ipfs://token-metadata");
    });

    it("reverts when a non-owner tries to mint", async function () {
      const { marketplace, seller } = await deployMarketplace();
      await expect(
        marketplace.connect(seller).safeMint("ipfs://an-uri")
      ).to.be.revertedWithCustomError(marketplace, "OwnableUnauthorizedAccount");
    });
  });

  describe("listings", function () {
    it("stores listings and emits an event", async function () {
      const { marketplace, owner, seller } = await deployMarketplace();
      const tokenId = await marketplace.safeMint.staticCall("");
      await marketplace.safeMint("");
      await marketplace.transferFrom(owner.address, seller.address, tokenId);

      const price = parseEther("0.5");
      await expect(marketplace.connect(seller).listing(tokenId, price))
        .to.emit(marketplace, "NFTListed")
        .withArgs(tokenId, seller.address, price);

      const listing = await marketplace.listings(tokenId);
      expect(listing.seller).to.equal(seller.address);
      expect(listing.price).to.equal(price);

      const [listingStructs, ids] = await marketplace.getAllListings();
      expect(ids).to.deep.equal([tokenId]);
      expect(listingStructs[0].seller).to.equal(seller.address);
      expect(listingStructs[0].price).to.equal(price);
    });

    it("reverts when non-owner tries to list or price is zero", async function () {
      const { marketplace, owner, seller } = await deployMarketplace();
      const tokenId = await marketplace.safeMint.staticCall("");
      await marketplace.safeMint("");

      await expect(
        marketplace.connect(seller).listing(tokenId, parseEther("1"))
      ).to.be.revertedWith("ERC721: transfer caller is not owner nor approved");

      await marketplace.transferFrom(owner.address, seller.address, tokenId);
      await expect(
        marketplace.connect(seller).listing(tokenId, 0n)
      ).to.be.revertedWith("must add valid price");
    });

    it("allows the owner of a listed token to cancel", async function () {
      const { marketplace, owner, seller } = await deployMarketplace();
      const tokenId = await marketplace.safeMint.staticCall("");
      await marketplace.safeMint("");
      await marketplace.transferFrom(owner.address, seller.address, tokenId);

      const price = parseEther("1");
      await marketplace.connect(seller).listing(tokenId, price);
      await marketplace.connect(seller).cancelListing(tokenId);

      const listing = await marketplace.listings(tokenId);
      expect(listing.seller).to.equal(ZeroAddress);
      expect(listing.price).to.equal(0n);
    });
  });

  describe("purchases", function () {
    it("transfers ownership, pays the seller and cleans up the listing", async function () {
      const { marketplace, owner, seller, buyer, ethers } = await deployMarketplace();
      const tokenId = await marketplace.safeMint.staticCall("");
      await marketplace.safeMint("");
      await marketplace.transferFrom(owner.address, seller.address, tokenId);

      const price = parseEther("1");
      await marketplace.connect(seller).listing(tokenId, price);

      const sellerBalanceBefore = await ethers.provider.getBalance(seller.address);
      await expect(
        marketplace.connect(buyer).buyNFT(tokenId, { value: price })
      )
        .to.emit(marketplace, "NFTPurchased")
        .withArgs(tokenId, buyer.address, price);

      expect(await marketplace.ownerOf(tokenId)).to.equal(buyer.address);

      const sellerBalanceAfter = await ethers.provider.getBalance(seller.address);
      expect(sellerBalanceAfter - sellerBalanceBefore).to.equal(price);

      const listing = await marketplace.listings(tokenId);
      expect(listing.price).to.equal(0n);

      await expect(
        marketplace.connect(buyer).buyNFT(tokenId, { value: price })
      ).to.be.revertedWith("Not listed");
    });

    it("reverts when buyer sends insufficient value", async function () {
      const { marketplace, owner, seller, buyer } = await deployMarketplace();
      const tokenId = await marketplace.safeMint.staticCall("");
      await marketplace.safeMint("");
      await marketplace.transferFrom(owner.address, seller.address, tokenId);
      await marketplace.connect(seller).listing(tokenId, parseEther("1"));

      await expect(
        marketplace.connect(buyer).buyNFT(tokenId, { value: parseEther("0.5") })
      ).to.be.revertedWith("Not enough ETH sent");
    });
  });
});
