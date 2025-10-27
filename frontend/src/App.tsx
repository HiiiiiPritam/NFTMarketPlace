import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BrowserProvider,
  Contract,
  formatEther,
  parseEther,
} from "ethers";
import type { ChangeEvent, FormEvent } from "react";
import type { Eip1193Provider } from "ethers";

import { ERC721MarketplaceABI } from "./abi/ERC721Marketplace";
import "./App.css";

type ListingEntry = {
  tokenId: bigint;
  seller: string;
  price: bigint;
  tokenUri: string;
  imageURL: string;
};

declare global {
  interface Window {
    ethereum?: Eip1193Provider & {
      on?: (event: string, handler: (...args: unknown[]) => void | Promise<void>) => void;
      removeListener?: (
        event: string,
        handler: (...args: unknown[]) => void | Promise<void>
      ) => void;
    };
  }
}

const ENV_ADDRESS = import.meta.env.VITE_MARKETPLACE_ADDRESS ?? "";

const getInitialAddress = () => {
  if (typeof window === "undefined") return ENV_ADDRESS;
  const stored = window.localStorage.getItem("marketplaceAddress");
  return stored && stored.length > 0 ? stored : ENV_ADDRESS;
};

const shortenAddress = (value?: string) => {
  if (!value) return "";
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
};

function App() {
  const [walletAddress, setWalletAddress] = useState<string>();
  const [chainId, setChainId] = useState<string>();
  const [ownerAddress, setOwnerAddress] = useState<string>();
  const [statusMessage, setStatusMessage] = useState<string>();
  const [marketplaceAddress, setMarketplaceAddress] = useState<string>(getInitialAddress);
  const [pinataJwt, setPinataJwt] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return window.localStorage.getItem("pinataJwt") ?? "";
  });
  const [provider, setProvider] = useState<BrowserProvider>();
  const [contract, setContract] = useState<Contract>();
  const [listings, setListings] = useState<ListingEntry[]>([]);
  const [isFetchingListings, setIsFetchingListings] = useState(false);

  const [mintName, setMintName] = useState("");
  const [mintDescription, setMintDescription] = useState("");
  const [mintImageFile, setMintImageFile] = useState<File | null>(null);
  const [mintImagePreview, setMintImagePreview] = useState<string | null>(null);
  const [isMinting, setIsMinting] = useState(false);
  const mintImageInputRef = useRef<HTMLInputElement | null>(null);
  const [listTokenId, setListTokenId] = useState("");
  const [listTokenPrice, setListTokenPrice] = useState("");
  const [listedImages, setListedImages] = useState<string[]>([]);

  // Turn ipfs://… into a browser-friendly URL.
// You can swap the gateway host if you like.
const toHttpFromIpfs = (uri: string) => {
  if (!uri) return "";
  if (uri.startsWith("ipfs://")) {
    const cidPath = uri.slice("ipfs://".length);
    return `https://ipfs.io/ipfs/${cidPath}`;
    // or your Pinata gateway:
    // return `https://bronze-left-chinchilla-507.mypinata.cloud/ipfs/${cidPath}`;
  }
  return uri; // already http(s) or data: URI
};

const fetchJsonSafe = async <T = any>(url: string, signal?: AbortSignal): Promise<T | undefined> => {
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return undefined;
    return (await res.json()) as T;
  } catch {
    return undefined;
  }
};


  const isOwner = useMemo(() => {
    if (!walletAddress || !ownerAddress) return false;
    return walletAddress.toLowerCase() === ownerAddress.toLowerCase();
  }, [walletAddress, ownerAddress]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const trimmed = marketplaceAddress.trim();
    if (trimmed.length > 0) {
      window.localStorage.setItem("marketplaceAddress", trimmed);
    } else {
      window.localStorage.removeItem("marketplaceAddress");
    }
  }, [marketplaceAddress]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const trimmed = pinataJwt.trim();
    if (trimmed.length > 0) {
      window.localStorage.setItem("pinataJwt", trimmed);
    } else {
      window.localStorage.removeItem("pinataJwt");
    }
  }, [pinataJwt]);

  useEffect(() => {
    return () => {
      if (mintImagePreview) {
        URL.revokeObjectURL(mintImagePreview);
      }
    };
  }, [mintImagePreview]);

  const resetConnectionState = useCallback(() => {
    setWalletAddress(undefined);
    setContract(undefined);
    setOwnerAddress(undefined);
    setListings([]);
    setChainId(undefined);
  }, []);

  const fetchListings = useCallback(
  async (instance?: Contract) => {
    const target = instance ?? contract;
    if (!target) return;

    const abort = new AbortController();
    try {
      setIsFetchingListings(true);

      const [rawListings, tokenIds]: [
        Array<{ seller: string; price: bigint }>,
        bigint[]
      ] = await target.getAllListings();

      // Build entries in parallel
      const entries = await Promise.all(
        tokenIds.map(async (tokenId, i) => {
          const listing = rawListings[i];
          if (!listing || listing.price === 0n) return undefined;

          // 1) Read tokenURI from the contract
          let tokenUri = "";
          try {
            tokenUri = await target.tokenURI(tokenId);
          } catch {
            /* ignore */
          }

          // 2) Normalize to an HTTP URL (if ipfs://)
          const tokenUriHttp = toHttpFromIpfs(tokenUri);

          // 3) Fetch metadata JSON and extract image
          let imageURL = "";
          if (tokenUriHttp.startsWith("data:application/json")) {
            // Handle data URI (rare, but some contracts inline JSON)
            try {
              const [, base64] = tokenUriHttp.split("base64,");
              const json = JSON.parse(atob(base64)) as { image?: string };
              imageURL = toHttpFromIpfs(json?.image ?? "");
            } catch { /* ignore */ }
          } else if (tokenUriHttp.startsWith("http")) {
            const meta = await fetchJsonSafe<{ image?: string }>(tokenUriHttp, abort.signal);
            imageURL = toHttpFromIpfs(meta?.image ?? "");
          }

          return {
            tokenId,
            seller: listing.seller,
            price: listing.price,
            tokenUri: tokenUriHttp || tokenUri, // fall back to raw if normalization failed
            imageURL,
          } satisfies ListingEntry;
        })
      );

      const visible = entries.filter((e): e is ListingEntry => Boolean(e));
      setListings(visible);

      // Build image array once (avoid repeated setState in a loop)
      setListedImages(visible.map(e => e.imageURL).filter(Boolean));
    } catch (error) {
      console.error(error);
      setStatusMessage("Unable to load listings. Check the contract address and network.");
    } finally {
      setIsFetchingListings(false);
    }

    // optional: return a cleanup if you use this inside effects
    return () => abort.abort();
  },
  [contract]
);


  const initialiseContract = useCallback(
    async (activeProvider: BrowserProvider, contractAddress: string) => {
      if (!contractAddress) {
        setStatusMessage("Set a marketplace contract address before connecting.");
        return;
      }

      try {
        const signer = await activeProvider.getSigner();
        const instance = new Contract(contractAddress, ERC721MarketplaceABI, signer);
        setContract(instance);

        const [owner, network] = await Promise.all([
          instance.owner(),
          activeProvider.getNetwork(),
        ]);

        setOwnerAddress(owner);
        setChainId(network.chainId.toString());
        await fetchListings(instance);
      } catch (error) {
        console.error(error);
        setStatusMessage("Failed to initialise contract. Ensure the address is correct for the selected network.");
      }
    },
    [fetchListings]
  );

  const connectWallet = useCallback(async () => {
    if (!window.ethereum) {
      setStatusMessage("No injected wallet detected. Install MetaMask or another EIP-1193 compatible wallet.");
      return;
    }

    try {
      const nextProvider = new BrowserProvider(window.ethereum);
      await nextProvider.send("eth_requestAccounts", []);
      const signer = await nextProvider.getSigner();
      const address = await signer.getAddress();

      setProvider(nextProvider);
      setWalletAddress(address);
      setStatusMessage(undefined);

      await initialiseContract(nextProvider, marketplaceAddress);
    } catch (error) {
      console.error(error);
      setStatusMessage("Failed to connect wallet.");
    }
  }, [initialiseContract, marketplaceAddress]);

  useEffect(() => {
    if (!window.ethereum) return;
    const handleAccountsChanged = async (...args: unknown[]) => {
      const arrayCandidate = Array.isArray(args[0]) ? args[0] : [];
      const accounts = (arrayCandidate as unknown[]).filter(
        (value): value is string => typeof value === "string"
      );
      if (accounts.length === 0) {
        resetConnectionState();
        return;
      }

      setWalletAddress(accounts[0]);

      if (provider && marketplaceAddress) {
        await initialiseContract(provider, marketplaceAddress);
      }
    };

    const handleChainChanged = async () => {
      if (!provider || !marketplaceAddress) return;
      await initialiseContract(provider, marketplaceAddress);
    };

    window.ethereum.on?.("accountsChanged", handleAccountsChanged);
    window.ethereum.on?.("chainChanged", handleChainChanged);

    return () => {
      window.ethereum?.removeListener?.("accountsChanged", handleAccountsChanged);
      window.ethereum?.removeListener?.("chainChanged", handleChainChanged);
    };
  }, [initialiseContract, marketplaceAddress, provider, resetConnectionState]);

  const uploadAssetToIpfs = useCallback(
    async (params: { name: string; description: string; file: File }) => {
      if (!pinataJwt || pinataJwt.trim().length === 0) {
        throw new Error("Provide a Pinata JWT and save configuration before minting.");
      }

      const authHeader = `Bearer ${pinataJwt.trim()}`;
      const imageForm = new FormData();
      imageForm.append("file", params.file, params.file.name || "asset.png");

      const imageResponse = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
        method: "POST",
        headers: {
          Authorization: authHeader,
        },
        body: imageForm,
      });

      if (!imageResponse.ok) {
        const detail = await imageResponse.text();
        throw new Error(`Image upload failed: ${detail}`);
      }

      const imagePayload = (await imageResponse.json()) as { IpfsHash?: string };
      if (!imagePayload?.IpfsHash) {
        throw new Error("Unexpected response from Pinata when uploading the image.");
      }

      const metadata = {
        name: params.name,
        description: params.description,
        image: `https://bronze-left-chinchilla-507.mypinata.cloud/ipfs/${imagePayload.IpfsHash}`,
      };

      const metadataResponse = await fetch("https://api.pinata.cloud/pinning/pinJSONToIPFS", {
        method: "POST",
        headers: {
          Authorization: authHeader,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(metadata),
      });

      if (!metadataResponse.ok) {
        const detail = await metadataResponse.text();
        throw new Error(`Metadata upload failed: ${detail}`);
      }

      const metadataPayload = (await metadataResponse.json()) as { IpfsHash?: string };
      if (!metadataPayload?.IpfsHash) {
        throw new Error("Unexpected response from Pinata when uploading metadata.");
      }

      return {
        imageUri: `https://bronze-left-chinchilla-507.mypinata.cloud/ipfs/${imagePayload.IpfsHash}`,
        metadataUri: `https://bronze-left-chinchilla-507.mypinata.cloud/ipfs/${metadataPayload.IpfsHash}`,
      };
    },
    [pinataJwt]
  );

  const handleMint = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!contract) {
        setStatusMessage("Connect your wallet before minting.");
        return;
      }

      if (!isOwner) {
        setStatusMessage("Only the marketplace owner can mint new NFTs.");
        return;
      }

      if (!mintName.trim() || !mintDescription.trim() || !mintImageFile) {
        setStatusMessage("Provide a name, description, and image before minting.");
        return;
      }

      setIsMinting(true);
      try {
        setStatusMessage("Uploading asset to IPFS via Pinata...");
        const uploadResult = await uploadAssetToIpfs({
          name: mintName.trim(),
          description: mintDescription.trim(),
          file: mintImageFile,
        });

        setStatusMessage("Minting NFT on-chain...");
        const nextTokenId = await contract.safeMint.staticCall(uploadResult.metadataUri);
        const tx = await contract.safeMint(uploadResult.metadataUri);
        await tx.wait();

        setMintName("");
        setMintDescription("");
        setMintImageFile(null);
        if (mintImagePreview) {
          URL.revokeObjectURL(mintImagePreview);
          setMintImagePreview(null);
        }
        if (mintImageInputRef.current) {
          mintImageInputRef.current.value = "";
        }

        await fetchListings();

        setStatusMessage(
          `Minted token #${nextTokenId.toString()} with metadata ${uploadResult.metadataUri}`
        );
      } catch (error) {
        console.error(error);
        if (error instanceof Error) {
          setStatusMessage(error.message);
        } else {
          setStatusMessage("Mint failed. Check the console for details.");
        }
      } finally {
        setIsMinting(false);
      }
    },
    [
      contract,
      fetchListings,
      isOwner,
      mintDescription,
      mintImageFile,
      mintImagePreview,
      mintName,
      uploadAssetToIpfs,
    ]
  );

  const handleMintImageChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      setMintImageFile(file ?? null);

      if (mintImagePreview) {
        URL.revokeObjectURL(mintImagePreview);
      }

      if (file) {
        const preview = URL.createObjectURL(file);
        setMintImagePreview(preview);
      } else {
        setMintImagePreview(null);
      }
    },
    [mintImagePreview]
  );

  const handleListToken = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!contract) {
        setStatusMessage("Connect your wallet before listing NFTs.");
        return;
      }

      if (!listTokenId || !listTokenPrice) {
        setStatusMessage("Provide both a token ID and price.");
        return;
      }

      try {
        const tokenId = BigInt(listTokenId);
        const price = parseEther(listTokenPrice);
        setStatusMessage("Creating listing...");
        const tx = await contract.listing(tokenId, price);
        await tx.wait();
        setListTokenId("");
        setListTokenPrice("");
        setStatusMessage("Listing created.");
        await fetchListings();
      } catch (error) {
        console.error(error);
        setStatusMessage("Listing failed. Confirm ownership or approvals for the token.");
      }
    },
    [contract, listTokenId, listTokenPrice, fetchListings]
  );

  const handleCancelListing = useCallback(
    async (tokenId: bigint) => {
      if (!contract) {
        setStatusMessage("Connect your wallet before cancelling listings.");
        return;
      }

      try {
        setStatusMessage(`Cancelling listing #${tokenId.toString()}...`);
        const tx = await contract.cancelListing(tokenId);
        await tx.wait();
        setStatusMessage("Listing cancelled.");
        await fetchListings();
      } catch (error) {
        console.error(error);
        setStatusMessage("Cancel failed. Are you the current owner?");
      }
    },
    [contract, fetchListings]
  );

  const handleBuy = useCallback(
    async (tokenId: bigint, price: bigint) => {
      if (!contract) {
        setStatusMessage("Connect your wallet before buying listed NFTs.");
        return;
      }

      try {
        setStatusMessage(`Purchasing token #${tokenId.toString()}...`);
        const tx = await contract.buyNFT(tokenId, { value: price });
        await tx.wait();
        setStatusMessage("Purchase successful.");
        await fetchListings();
      } catch (error) {
        console.error(error);
        setStatusMessage("Purchase failed. Check your balance and try again.");
      }
    },
    [contract, fetchListings]
  );

  return (
    <div className="app">
      <header className="app__header">
        <div>
          <h1>ERC721 Marketplace</h1>
          <p>Interact with the on-chain marketplace contract from your browser.</p>
        </div>
        <div className="wallet">
          <button type="button" onClick={connectWallet} className="primary">
            {walletAddress ? "Reconnect" : "Connect Wallet"}
          </button>
          <dl>
            <div>
              <dt>Wallet</dt>
              <dd>{walletAddress ? shortenAddress(walletAddress) : "Not connected"}</dd>
            </div>
            <div>
              <dt>Chain</dt>
              <dd>{chainId ?? "—"}</dd>
            </div>
            <div>
              <dt>Marketplace</dt>
              <dd>{marketplaceAddress ? shortenAddress(marketplaceAddress) : "—"}</dd>
            </div>
            <div>
              <dt>Owner</dt>
              <dd>{ownerAddress ? shortenAddress(ownerAddress) : "—"}</dd>
            </div>
          </dl>
        </div>
      </header>

      <section className="section">
        <h2>Configuration</h2>
        <form
          className="card configuration"
          onSubmit={(event) => {
            event.preventDefault();
            const nextAddress = marketplaceAddress.trim();
            if (!nextAddress) {
              setStatusMessage("Provide a contract address before saving.");
              return;
            }
            setMarketplaceAddress(nextAddress);
            setStatusMessage("Configuration saved.");
            if (provider) {
              void initialiseContract(provider, nextAddress);
            }
          }}
        >
          <label htmlFor="marketplace-address">Marketplace contract address</label>
          <input
            id="marketplace-address"
            placeholder="0x..."
            value={marketplaceAddress}
            onChange={(event) => setMarketplaceAddress(event.target.value)}
          />
          <small>
            Provide the deployed <code>ERC721Marketplace</code> address (from Hardhat, Ignition, or production network).
          </small>

          <label htmlFor="pinata-jwt">Pinata JWT (for IPFS uploads)</label>
          <input
            id="pinata-jwt"
            placeholder="eyJhbGciOi..."
            type="password"
            value={pinataJwt}
            onChange={(event) => setPinataJwt(event.target.value)}
          />
          <small>
            Generate a JWT in Pinata and paste it here. The token stays in this browser (localStorage) and is used only when uploading assets.
          </small>

          <button type="submit">Save Configuration</button>
        </form>
      </section>

      {statusMessage && <p className="status">{statusMessage}</p>}

      <section className="section actions">
        <div className="card">
          <h3>Mint NFT</h3>
          <p>Only the marketplace owner can mint new NFTs. Metadata is uploaded through Pinata before minting.</p>
          <form onSubmit={handleMint}>
            <label htmlFor="mint-name">Name</label>
            <input
              id="mint-name"
              placeholder="Moonlit Market #1"
              value={mintName}
              onChange={(event) => setMintName(event.target.value)}
            />

            <label htmlFor="mint-description">Description</label>
            <textarea
              id="mint-description"
              placeholder="Describe the NFT"
              value={mintDescription}
              onChange={(event) => setMintDescription(event.target.value)}
              rows={3}
            />

            <label htmlFor="mint-image">Artwork image</label>
            <input
              id="mint-image"
              type="file"
              accept="image/*"
              ref={mintImageInputRef}
              onChange={handleMintImageChange}
            />
            {mintImagePreview && (
              <img src={mintImagePreview} alt="Preview" className="image-preview" />
            )}

            <button
              type="submit"
              disabled={
                isMinting ||
                !mintName ||
                !mintDescription ||
                !mintImageFile ||
                !pinataJwt.trim()
              }
            >
              {isMinting ? "Minting..." : "Upload & Mint"}
            </button>
          </form>
        </div>

        <div className="card">
          <h3>List token</h3>
          <p>Transfer ownership to your wallet before listing.</p>
          <form onSubmit={handleListToken}>
            <label htmlFor="list-token-id">Token ID</label>
            <input
              id="list-token-id"
              inputMode="numeric"
              placeholder="1"
              value={listTokenId}
              onChange={(event) => setListTokenId(event.target.value)}
            />
            <label htmlFor="list-token-price">Price (ETH)</label>
            <input
              id="list-token-price"
              inputMode="decimal"
              placeholder="0.1"
              value={listTokenPrice}
              onChange={(event) => setListTokenPrice(event.target.value)}
            />
            <button type="submit" disabled={!listTokenId || !listTokenPrice}>
              List for sale
            </button>
          </form>
        </div>
      </section>

      <section className="section">
        <div className="listings-header">
          <h2>Active listings</h2>
          <button type="button" onClick={() => fetchListings()} disabled={isFetchingListings}>
            {isFetchingListings ? "Refreshing..." : "Refresh"}
          </button>
        </div>
        {listings.length === 0 ? (
          <p className="muted">No listings on-chain right now.</p>
        ) : (
          <div className="listing-grid">
            {listings.map((listing) => {
              const tokenId = listing.tokenId.toString();
              const priceEth = formatEther(listing.price);
              const isSeller =
                !!walletAddress &&
                walletAddress.toLowerCase() === listing.seller.toLowerCase();

              return (
                <article className="listing-card" key={tokenId}>
                  <header>
                    <h3>Token #{tokenId}</h3>
                    <dl>
                      <div>
                        <dt>Seller</dt>
                        <dd>{shortenAddress(listing.seller)}</dd>
                      </div>
                      <div>
                        <dt>Price</dt>
                        <dd>{priceEth} ETH</dd>
                      </div>
                    </dl>
                  </header>
                  {listing.tokenUri && (<>
                    <p className="token-uri">
                      <span>Token URI:</span>
                      <a href={listing.tokenUri} target="_blank" rel="noreferrer">
                        {listing.tokenUri}
                      </a>
                    </p>
                    <br />
                    <img style={{height:200, width:200}} src={listing.imageURL} alt="" />
                    </>
                  )}
                  <div className="listing-actions">
                    <button
                      type="button"
                      onClick={() => handleBuy(listing.tokenId, listing.price)}
                      disabled={isSeller}
                      className="primary"
                    >
                      Buy
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCancelListing(listing.tokenId)}
                      disabled={!isSeller}
                    >
                      Cancel
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default App;
