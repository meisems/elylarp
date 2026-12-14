// Administrative function selectors (first four bytes of keccak256 of the signature), precomputed so the Worker needs
// no hash library. A selector found in runtime code shows the function may exist; it does not show it is reachable or
// who may call it, and an absent selector does not rule a capability out.

export type PowerEffect = "supply" | "pause" | "restriction" | "fee" | "ownership" | "role" | "upgrade";
export interface AdminSelector { selector: string; signature: string; effect: PowerEffect }
export const EFFECT_LABELS: Record<PowerEffect, string> = { supply: "minting or redemption", pause: "pausing", restriction: "blocking or trading limits", fee: "fee settings", ownership: "ownership transfer", role: "role management", upgrade: "upgrades" };

const TABLE: [string, string, PowerEffect][] = [
  ["0x40c10f19", "mint(address,uint256)", "supply"], ["0xa0712d68", "mint(uint256)", "supply"], ["0x449a52f8", "mintTo(address,uint256)", "supply"], ["0xcc872b66", "issue(uint256)", "supply"], ["0xdb006a75", "redeem(uint256)", "supply"], ["0x4e44d956", "configureMinter(address,uint256)", "supply"],
  ["0x8456cb59", "pause()", "pause"], ["0x3f4ba83a", "unpause()", "pause"],
  ["0xf9f92be4", "blacklist(address)", "restriction"], ["0x1a895266", "unBlacklist(address)", "restriction"], ["0x0ecb93c0", "addBlackList(address)", "restriction"], ["0xe4997dc5", "removeBlackList(address)", "restriction"], ["0xf3bdc228", "destroyBlackFunds(address)", "restriction"], ["0x153b0d1e", "setBlacklist(address,bool)", "restriction"], ["0x8d1fdf2f", "freeze(address)", "restriction"], ["0x45c8b1a6", "unfreeze(address)", "restriction"], ["0xec28438a", "setMaxTxAmount(uint256)", "restriction"], ["0xea1644d5", "setMaxWalletSize(uint256)", "restriction"], ["0x8a8c523c", "enableTrading()", "restriction"], ["0xc2e5ec04", "setTradingEnabled(bool)", "restriction"],
  ["0x69fe0e2d", "setFee(uint256)", "fee"], ["0x0b78f9c0", "setFees(uint256,uint256)", "fee"], ["0xc4081a4c", "setTaxFee(uint256)", "fee"], ["0xc0324c77", "setParams(uint256,uint256)", "fee"], ["0x437823ec", "excludeFromFee(address)", "fee"], ["0xe74b981b", "setFeeRecipient(address)", "fee"],
  ["0xf2fde38b", "transferOwnership(address)", "ownership"], ["0x715018a6", "renounceOwnership()", "ownership"], ["0x79ba5097", "acceptOwnership()", "ownership"], ["0x554bab3c", "updatePauser(address)", "ownership"], ["0xad38bf22", "updateBlacklister(address)", "ownership"], ["0xaa20e1e4", "updateMasterMinter(address)", "ownership"], ["0x2ab60045", "updateRescuer(address)", "ownership"], ["0xb2118a8d", "rescueERC20(address,address,uint256)", "ownership"],
  ["0x2f2ff15d", "grantRole(bytes32,address)", "role"], ["0xd547741f", "revokeRole(bytes32,address)", "role"], ["0x36568abe", "renounceRole(bytes32,address)", "role"],
  ["0x3659cfe6", "upgradeTo(address)", "upgrade"], ["0x4f1ef286", "upgradeToAndCall(address,bytes)", "upgrade"], ["0x8f283970", "changeAdmin(address)", "upgrade"],
];
export const ADMIN_SELECTORS: AdminSelector[] = TABLE.map(([selector, signature, effect]) => ({ selector, signature, effect }));

/** PUSH4 operands and whether DELEGATECALL appears, skipping push data and the trailing CBOR metadata. */
export function scanBytecode(code: string): { push4: Set<string>; delegatecall: boolean } {
  const hex = code.startsWith("0x") ? code.slice(2) : code;
  let bytes = Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
  // Solidity appends CBOR metadata whose length is the last two bytes; it is data, not code.
  if (bytes.length > 2) { const meta = (bytes[bytes.length - 2] << 8) | bytes[bytes.length - 1]; if (meta + 2 < bytes.length && meta < 200) bytes = bytes.slice(0, bytes.length - meta - 2); }
  const push4 = new Set<string>(); let delegatecall = false;
  for (let index = 0; index < bytes.length; index++) {
    const op = bytes[index];
    if (op === 0xf4) delegatecall = true;
    if (op >= 0x60 && op <= 0x7f) {
      const size = op - 0x5f;
      if (size === 4 && index + 4 < bytes.length) push4.add(`0x${[...bytes.slice(index + 1, index + 5)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`);
      index += size;
    }
  }
  return { push4, delegatecall };
}
