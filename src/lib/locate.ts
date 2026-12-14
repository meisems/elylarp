// Which scanned networks have contract code at an address (src/lib/chain/evidence.ts locate).
export type ChainPresence =
  | { chainId: number; network: string; status: "contract"; block: string; symbol: string | null; name: string | null }
  | { chainId: number; network: string; status: "no-code"; block: string }
  | { chainId: number; network: string; status: "unreadable"; reason: string };
export interface Location { address: string; chains: ChainPresence[]; found: number[] }
