// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

contract InspectorFixture {
    address public owner = address(0x123456);
    bool public enabled = true;
    int24 public signedSmall = -12345;
    bytes5 public marker = hex"0102030405";
    uint24[12] public packed;
    uint16[][] public nested;
    struct Record { uint16 a; int16 b; uint256 c; }
    Record[] public records;
    mapping(address => mapping(int16 => Record)) public ledger;
    mapping(string => uint256) public names;
    mapping(bytes => uint256) public blobs;
    mapping(bytes3 => uint256) public tags;
    string public empty;
    string public shortText = "abcdefghijklmnopqrstuvwxyz12345";
    string public boundaryText = "abcdefghijklmnopqrstuvwxyz123456";
    string public longText = "abcdefghijklmnopqrstuvwxyz1234567";
    bytes public invalidText = hex"fffe";

    constructor() {
        for (uint24 i; i < 12; i++) packed[i] = 1000 + i;
        nested.push(); nested[0].push(11); nested[0].push(22);
        nested.push(); nested[1].push(33);
        records.push(Record(500, -50, 999999));
        records.push(Record(600, -60, 888888));
        ledger[owner][-7] = Record(123, -321, 2**200 + 9);
        names[unicode"storage 🔍"] = 909;
        blobs[hex"0100ff"] = 808;
        tags[hex"010203"] = 707;
    }
}

contract StorageV1 {
    uint128 public left;
    uint128 public right;
    function setPacked(uint128 a, uint128 b) external { left = a; right = b; }
}

contract StorageV2 {
    uint256 public wide;
    function setWide(uint256 value) external { wide = value; }
}

contract JournalFixture {
    uint256 public counter = 7;
    mapping(address => mapping(uint256 => uint256)) public ledger;
    function sequence() external {
        assembly { sstore(0, 8) sstore(0, 8) sstore(0, 7) tstore(9, 55) tstore(9, 0) }
    }
    function failChild() external { counter = 30; revert("child"); }
    function caught() external { counter = 8; try this.failChild() {} catch {} counter = 9; }
    function failRoot() external { this.caught(); revert("root"); }
    function faultChild() external { counter = 44; assembly { invalid() } }
    function caughtFault() external {
        counter = 8;
        (bool success,) = address(this).call{gas: 100000}(abi.encodeWithSignature("faultChild()"));
        require(!success); counter = 10;
    }
    function nested(address key, uint256 value) external { ledger[key][17] = value; }
    function relay(address target, address key, uint256 value) external { JournalFixture(target).nested(key, value); }
    function create(bool fail) external returns (address) { return address(new JournalChild(fail)); }
    function delegated(address code) external {
        (bool success,) = code.delegatecall(abi.encodeWithSignature("setWide(uint256)", uint256(93)));
        require(success);
    }
    function callcoded(address code) external {
        bytes memory input = abi.encodeWithSignature("setWide(uint256)", uint256(94));
        bool success;
        assembly { success := callcode(gas(), code, 0, add(input, 32), mload(input), 0, 0) }
        require(success);
    }
    function manyWrites(uint256 count) external {
        assembly { for { let i := 0 } lt(i, count) { i := add(i, 1) } { sstore(2, i) } }
    }
    function create2Child(bytes32 salt) external returns (address) { return address(new JournalChild{salt: salt}(false)); }
}
contract JournalChild {
    uint256 public value;
    constructor(bool fail) { value = 99; require(!fail, "creation"); }
}

// Controlled test fixtures only. These are never production deployment artifacts.
contract FixtureProxy {
    address immutable admin = msg.sender;
    bytes32 constant IMPLEMENTATION = bytes32(uint256(keccak256("eip1967.proxy.implementation")) - 1);
    constructor(address implementation) { _set(implementation); }
    function _set(address implementation) private { bytes32 slot = IMPLEMENTATION; assembly { sstore(slot, implementation) } }
    function upgradeTo(address implementation) external { require(msg.sender == admin); _set(implementation); }
    fallback() external { bytes32 slot = IMPLEMENTATION; address implementation; assembly { implementation := sload(slot) } _delegate(implementation); }
    function _delegate(address implementation) private {
        assembly {
            calldatacopy(0, 0, calldatasize())
            let success := delegatecall(gas(), implementation, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            switch success case 0 { revert(0, returndatasize()) } default { return(0, returndatasize()) }
        }
    }
}

contract UpgradeBatchFixture {
    FixtureProxy public proxy;
    address public first;
    address public second;
    constructor() {
        first = address(new StorageV1()); second = address(new StorageV2());
        proxy = new FixtureProxy(first);
    }
    function run() external {
        StorageV1(address(proxy)).setPacked(11, 22);
        proxy.upgradeTo(second);
        StorageV2(address(proxy)).setWide(33);
    }
}

contract FixtureBeacon {
    address public implementation;
    address immutable owner = msg.sender;
    constructor(address target) { implementation = target; }
    function upgradeTo(address target) external { require(msg.sender == owner); implementation = target; }
}

contract FixtureBeaconProxy {
    bytes32 constant BEACON = bytes32(uint256(keccak256("eip1967.proxy.beacon")) - 1);
    constructor(address beacon) { bytes32 slot = BEACON; assembly { sstore(slot, beacon) } }
    fallback() external {
        bytes32 slot = BEACON; address beacon;
        assembly { beacon := sload(slot) }
        address target = FixtureBeacon(beacon).implementation();
        assembly {
            calldatacopy(0, 0, calldatasize())
            let success := delegatecall(gas(), target, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            switch success case 0 { revert(0, returndatasize()) } default { return(0, returndatasize()) }
        }
    }
}

contract NamespaceFixture {
    /// @custom:storage-location erc7201:ethsh.fixture.Namespace
    struct State { address owner; bool paused; uint256 total; }
    function _state() private pure returns (State storage s) {
        bytes32 root = keccak256(abi.encode(uint256(keccak256("ethsh.fixture.Namespace")) - 1)) & ~bytes32(uint256(0xff));
        assembly { s.slot := root }
    }
    constructor() { State storage s = _state(); s.owner = msg.sender; s.paused = true; s.total = 987654321; }
    function getState() external view returns (address, bool, uint256) { State storage s = _state(); return (s.owner, s.paused, s.total); }
}

contract JournalMortalFixture {
    uint256 public counter = 7;
    function destroy() external { counter = 9; selfdestruct(payable(msg.sender)); }
}
contract FixtureProxyOwned is FixtureProxy {
    uint256 private ownCounter = 41;
    constructor(address implementation) FixtureProxy(implementation) {}
    function readOwnCounter() external view returns (uint256) { return ownCounter; }
}
