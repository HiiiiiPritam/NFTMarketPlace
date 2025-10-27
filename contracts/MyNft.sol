// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/*──────────────────────────────────────────────────────────────────────────────
|                                Interfaces  ( this is just for educational purpose , dont include this in actual code)                                  |
──────────────────────────────────────────────────────────────────────────────*/

interface IERC165 {
    function supportsInterface(bytes4 interfaceId) external view returns (bool);
}

// Core ERC-721
interface IERC721 is IERC165 {
    /* Events */
    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Approval(address indexed owner, address indexed approved, uint256 indexed tokenId);
    event ApprovalForAll(address indexed owner, address indexed operator, bool approved);

    /* Required functions */
    function balanceOf(address owner) external view returns (uint256);
    function ownerOf(uint256 tokenId) external view returns (address);

    function safeTransferFrom(address from, address to, uint256 tokenId, bytes calldata data) external;
    function safeTransferFrom(address from, address to, uint256 tokenId) external;
    function transferFrom(address from, address to, uint256 tokenId) external;

    function approve(address to, uint256 tokenId) external;
    function getApproved(uint256 tokenId) external view returns (address);

    function setApprovalForAll(address operator, bool _approved) external;
    function isApprovedForAll(address owner, address operator) external view returns (bool);
}

// Metadata extension
interface IERC721Metadata is IERC721 {
    function name() external view returns (string memory);
    function symbol() external view returns (string memory);
    function tokenURI(uint256 tokenId) external view returns (string memory);
}

// Receiver for safe transfers
interface IERC721Receiver {
    function onERC721Received(address operator, address from, uint256 tokenId, bytes calldata data)
        external
        returns (bytes4);
}

/*──────────────────────────────────────────────────────────────────────────────
|                                 Libraries                                    |
──────────────────────────────────────────────────────────────────────────────*/

library AddressUtils {
    function isContract(address account) internal view returns (bool) {
        // extcodesize > 0 means it's a contract (for EOAs, it's 0)
        return account.code.length > 0;
    }
}

library Strings {
    // minimal uint256 -> decimal string
    function toString(uint256 value) internal pure returns (string memory) {
        if (value == 0) return "0";
        uint256 temp = value;
        uint256 digits;
        while (temp != 0) { digits++; temp /= 10; }
        bytes memory buffer = new bytes(digits);
        while (value != 0) {
            digits -= 1;
            buffer[digits] = bytes1(uint8(48 + uint256(value % 10)));
            value /= 10;
        }
        return string(buffer);
    }
}

/*──────────────────────────────────────────────────────────────────────────────
|                                  ERC165                                      |
──────────────────────────────────────────────────────────────────────────────*/

abstract contract ERC165 is IERC165 {
    function supportsInterface(bytes4 interfaceId) public view virtual override returns (bool) {
        return interfaceId == type(IERC165).interfaceId;
    }
}

/*──────────────────────────────────────────────────────────────────────────────
|                             Minimal Ownable                                  |
──────────────────────────────────────────────────────────────────────────────*/

abstract contract Ownable {
    error NotOwner();

    address private _owner;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    constructor(address initialOwner) {
        _owner = initialOwner;
        emit OwnershipTransferred(address(0), initialOwner);
    }

    modifier onlyOwner() {
        if (msg.sender != _owner) revert NotOwner();
        _;
    }

    function owner() public view returns (address) { return _owner; }

    function transferOwnership(address newOwner) public onlyOwner {
        require(newOwner != address(0), "zero addr");
        emit OwnershipTransferred(_owner, newOwner);
        _owner = newOwner;
    }
}

/*──────────────────────────────────────────────────────────────────────────────
|                                   ERC721                                     |
|    Implements: ERC165, IERC721, IERC721Metadata                              |
|    Safety: custom errors, safeTransfer checks, approval/ownership rules      |
──────────────────────────────────────────────────────────────────────────────*/

contract ERC721 is ERC165, IERC721, IERC721Metadata {
    using AddressUtils for address;

    /*────────────── errors (gas friendly) ─────────────*/
    error ZeroAddress();
    error NonexistentToken();
    error NotOwnerNorApproved();
    error NotTokenOwner();
    error AlreadyMinted();
    error ApprovalToCurrentOwner();
    error ApproveCallerNotOwnerNorApprovedForAll();

    /*────────────── storage ─────────────*/
    string private _name;
    string private _symbol;

    // tokenId => owner
    mapping(uint256 => address) private _owners;
    // owner => balance
    mapping(address => uint256) private _balances;
    // tokenId => approved spender
    mapping(uint256 => address) private _tokenApprovals;
    // owner => (operator => approved)
    mapping(address => mapping(address => bool)) private _operatorApprovals;

    // Base URI and optional per-token URIs
    string private _baseTokenURI;
    mapping(uint256 => string) private _tokenURIs; // optional, if you want per-token override

    /*────────────── ctor ─────────────*/
    constructor(string memory name_, string memory symbol_) {
        _name = name_;
        _symbol = symbol_;
    }

    /*────────────── ERC165 ─────────────*/
    function supportsInterface(bytes4 interfaceId)
        public
        view
        virtual
        override(ERC165, IERC165)
        returns (bool)
    {
        return
            interfaceId == type(IERC721).interfaceId ||
            interfaceId == type(IERC721Metadata).interfaceId ||
            super.supportsInterface(interfaceId);
    }

    /*────────────── IERC721Metadata ─────────────*/
    function name() public view override returns (string memory) { return _name; }
    function symbol() public view override returns (string memory) { return _symbol; }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        if (!_exists(tokenId)) revert NonexistentToken();
        // If specific tokenURI set, return it; else baseURI + tokenId
        string memory specific = _tokenURIs[tokenId];
        if (bytes(specific).length != 0) return specific;

        string memory base = _baseTokenURI;
        if (bytes(base).length == 0) return "";
        return string(abi.encodePacked(base, Strings.toString(tokenId)));
    }

    /*────────────── IERC721 view ─────────────*/
    function balanceOf(address owner_) public view override returns (uint256) {
        if (owner_ == address(0)) revert ZeroAddress();
        return _balances[owner_];
    }

    function ownerOf(uint256 tokenId) public view override returns (address) {
        address owner_ = _owners[tokenId];
        if (owner_ == address(0)) revert NonexistentToken();
        return owner_;
    }

    function getApproved(uint256 tokenId) public view override returns (address) {
        if (!_exists(tokenId)) revert NonexistentToken();
        return _tokenApprovals[tokenId];
    }

    function isApprovedForAll(address owner_, address operator) public view override returns (bool) {
        return _operatorApprovals[owner_][operator];
    }

    /*────────────── approvals ─────────────*/
    function approve(address to, uint256 tokenId) public override {
        address owner_ = ownerOf(tokenId);
        if (to == owner_) revert ApprovalToCurrentOwner();
        if (msg.sender != owner_ && !isApprovedForAll(owner_, msg.sender)) {
            revert ApproveCallerNotOwnerNorApprovedForAll();
        }
        _approve(to, tokenId);
    }

    function setApprovalForAll(address operator, bool approved) public override {
        if (operator == msg.sender) revert();
        _operatorApprovals[msg.sender][operator] = approved;
        emit ApprovalForAll(msg.sender, operator, approved);
    }

    /*────────────── transfers ─────────────*/
    // Unsafe transfer: does NOT verify receiver contract implements IERC721Receiver
    function transferFrom(address from, address to, uint256 tokenId) public override {
        if (!_isApprovedOrOwner(msg.sender, tokenId)) revert NotOwnerNorApproved();
        _transfer(from, to, tokenId);
    }

    // Safe transfer with data
    function safeTransferFrom(address from, address to, uint256 tokenId, bytes calldata data) public override {
        if (!_isApprovedOrOwner(msg.sender, tokenId)) revert NotOwnerNorApproved();
        _safeTransfer(from, to, tokenId, data);
    }

    // Safe transfer without data
    function safeTransferFrom(address from, address to, uint256 tokenId) public override {
        if (!_isApprovedOrOwner(msg.sender, tokenId)) revert NotOwnerNorApproved();
        _safeTransfer(from, to, tokenId, "");
    }

    /*────────────── internal helpers ─────────────*/
    function _exists(uint256 tokenId) internal view returns (bool) {
        return _owners[tokenId] != address(0);
    }

    function _isApprovedOrOwner(address spender, uint256 tokenId) internal view returns (bool) {
        address owner_ = ownerOf(tokenId); // reverts if nonexistent
        return (spender == owner_ || getApproved(tokenId) == spender || isApprovedForAll(owner_, spender));
    }

    function _safeTransfer(address from, address to, uint256 tokenId, bytes memory data) internal {
        _transfer(from, to, tokenId);
        if (to.isContract()) {
            // call receiver hook
            bytes4 retval = IERC721Receiver(to).onERC721Received(msg.sender, from, tokenId, data);
            if (retval != IERC721Receiver.onERC721Received.selector) {
                revert("ERC721: receiver rejected");
            }
        }
    }

    function _transfer(address from, address to, uint256 tokenId) internal {
        if (ownerOf(tokenId) != from) revert NotTokenOwner();
        if (to == address(0)) revert ZeroAddress();

        // Clear per-token approval (Checks-Effects-Interactions order)
        _approve(address(0), tokenId);

        // Effects
        _balances[from] -= 1;
        _balances[to]   += 1;
        _owners[tokenId] = to;

        emit Transfer(from, to, tokenId);
    }

    function _approve(address to, uint256 tokenId) internal {
        _tokenApprovals[tokenId] = to;
        emit Approval(ownerOf(tokenId), to, tokenId);
    }

    /*────────────── mint / burn ─────────────*/
    function _mint(address to, uint256 tokenId) internal {
        if (to == address(0)) revert ZeroAddress();
        if (_exists(tokenId)) revert AlreadyMinted();

        _balances[to] += 1;
        _owners[tokenId] = to;

        emit Transfer(address(0), to, tokenId);
    }

    function _safeMint(address to, uint256 tokenId, bytes memory data) internal {
        _mint(to, tokenId);
        if (to.isContract()) {
            bytes4 retval = IERC721Receiver(to).onERC721Received(msg.sender, address(0), tokenId, data);
            if (retval != IERC721Receiver.onERC721Received.selector) {
                revert("ERC721: receiver rejected");
            }
        }
    }

    function _safeMint(address to, uint256 tokenId) internal {
        _safeMint(to, tokenId, "");
    }

    function _burn(uint256 tokenId) internal {
        address owner_ = ownerOf(tokenId); // reverts if nonexistent

        // Clear approval
        _approve(address(0), tokenId);

        _balances[owner_] -= 1;
        delete _owners[tokenId];
        delete _tokenURIs[tokenId]; // if you store per-token URIs

        emit Transfer(owner_, address(0), tokenId);
    }

    /*────────────── URI management (optional) ─────────────*/
    function _setBaseURI(string memory newBase) internal {
        _baseTokenURI = newBase;
    }

    function _setTokenURI(uint256 tokenId, string memory uri) internal {
        if (!_exists(tokenId)) revert NonexistentToken();
        _tokenURIs[tokenId] = uri;
    }
}

/*──────────────────────────────────────────────────────────────────────────────
|                         Concrete minter (example)                            |
|         - Ownable gating                                                                 |
|         - Auto-increment token IDs                                                     |
|         - Safe mint + per-token URI                                                    |
──────────────────────────────────────────────────────────────────────────────*/

contract MyNftMinter is ERC721, Ownable {
    uint256 private _nextId = 1;

    constructor(string memory _n, string memory _s, string memory base)
        ERC721(_n, _s)
        Ownable(msg.sender)
    {
        _setBaseURI(base); // e.g., "ipfs://QmHash/"
    }

    function mint(address to, string calldata tokenUri) external onlyOwner {
        uint256 tid = _nextId++;
        _safeMint(to, tid);
        if (bytes(tokenUri).length > 0) {
            _setTokenURI(tid, tokenUri); // optional per-token override
        }
    }

    // convenience: batch mint
    function batchMint(address to, uint256 count) external onlyOwner {
        for (uint256 i = 0; i < count; i++) {
            _safeMint(to, _nextId++);
        }
    }

    // owner can burn if they want lifecycle control
    function burn(uint256 tokenId) external {
        if (msg.sender != ownerOf(tokenId)) revert NotOwner();
        _burn(tokenId);
    }
}
