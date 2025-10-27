// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721URIStorage} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC721Metadata} from "@openzeppelin/contracts/token/ERC721/extensions/IERC721Metadata.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract ERC721Marketplace is ERC721, ERC721URIStorage, Ownable {
  uint256 private _nextId = 1;
  uint256[] private _listedTokenIds;

  //events
  event NFTListed(uint256 tokenId, address seller, uint256 price);
  event NFTMinted(uint256 tokenId, address seller, uint256 price);
  event NFTPurchased(uint256 tokenId, address buyer, uint256 price);

  struct Listing {
    address seller;
    uint256 price;
  }

  mapping(uint256 => Listing) public listings;

  constructor(
    string memory _name,
    string memory _symbol
  ) ERC721(_name, _symbol) Ownable(msg.sender) {}

  function supportsInterface(
    bytes4 interfaceId
  ) public view override(ERC721, ERC721URIStorage) returns (bool) {
    return
      interfaceId == type(IERC721).interfaceId ||
      interfaceId == type(IERC721Metadata).interfaceId ||
      super.supportsInterface(interfaceId);
  }

  function removeTokenFromListed(uint256 tokenId) internal {
        //require(listings[tokenId].price > 0, "not listed");

        uint256 length = _listedTokenIds.length;
        for (uint256 i = 0; i < length; i++) {
            if (_listedTokenIds[i] == tokenId) {
                // move the last element into the place of the one to remove
                _listedTokenIds[i] = _listedTokenIds[length - 1];
                _listedTokenIds.pop();
                break;
            }
        }

        // Finally mark the listing as removed
        delete listings[tokenId];
    }


  function tokenURI(
    uint256 tokenId
  ) public view override(ERC721, ERC721URIStorage) returns (string memory) {
    return super.tokenURI(tokenId);
  }

  function safeMint(string memory tokenUri) public onlyOwner returns (uint256) {
    uint256 tokenId = _nextId++;
    _safeMint(msg.sender, tokenId);
    if (bytes(tokenUri).length > 0) {
      _setTokenURI(tokenId, tokenUri); // optional per-token override
    }
    return tokenId;
  }

  function listing(uint256 tokenId, uint256 price) external {
    require(
      _ownerOf(tokenId) == msg.sender,
      "ERC721: transfer caller is not owner nor approved"
    );
    require(price > 0, "must add valid price");

    listings[tokenId] = Listing(msg.sender, price);
    _listedTokenIds.push(tokenId);
    emit NFTListed(tokenId, msg.sender,price);
  }

  function getAllListings() external view returns (Listing[] memory, uint256[] memory) {
    
    uint count = _listedTokenIds.length;
    Listing[] memory result = new Listing[](count);
    for (uint i = 0; i < count; i++) {
      result[i] = listings[_listedTokenIds[i]];
    }
    return (result, _listedTokenIds);

  }

  function buyNFT(uint256 tokenId) external payable {
        Listing memory listing = listings[tokenId];
        require(listing.price > 0, "Not listed");
        require(msg.value >= listing.price, "Not enough ETH sent");

        // Remove the listing before any external calls
        delete listings[tokenId];

        // Transfer the NFT from seller to buyer
        _transfer(listing.seller, msg.sender, tokenId);

        // Pay the seller safely
        (bool sent, ) = payable(listing.seller).call{value: listing.price}("");
        require(sent, "Payment failed");
        removeTokenFromListed(tokenId);
        emit NFTPurchased(tokenId, msg.sender, listing.price);
    }


  
  function cancelListing(uint256 tokenId) external {
    require(
      _ownerOf(tokenId) == msg.sender,
      "ERC721: transfer caller is not owner nor approved"
    );
    require(listings[tokenId].price > 0, "not listed");

    delete listings[tokenId];
    removeTokenFromListed(tokenId);
  }
}