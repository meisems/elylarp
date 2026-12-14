// The one network ElyLarp reads: Elysium, chain 99901. Every fact says who published it and what was checked
// independently; a provider's own description of its endpoint is never treated as proof that a network is official.
// Copied from Larpsium's records (29 Oct - 5 Nov 2026) and trimmed to chain 99901. Recheck before changing.

export type NetworkId = "elysium-99901";
/** verified-test: an official test network whose identity was checked on chain. documented-mainnet: a production
 * network whose own documentation publishes the chain ID that its RPC returns. provisional: a live network whose
 * official identity is unconfirmed. pending: published as coming, with no usable configuration yet. */
export type NetworkStatus = "verified-test" | "documented-mainnet" | "provisional" | "pending";
export interface NetworkFact { fact: string; source: string; basis: "official-docs" | "provider-statement" | "independent-rpc-check" }
export interface NetworkRecord {
  id: NetworkId; status: NetworkStatus; environment: "testnet" | "production-candidate" | "production";
  /** Who runs the network, so two networks that share a name are never confused. */
  operator: string;
  /** Null while the network has no published chain ID. */
  chainId: number | null;
  name: string; shortName: string;
  /** What visitors are told about the network's standing, in one sentence. */
  standing: string;
  native: { symbol: string; decimals: number };
  /** Wrapped native token used as the quote asset in pools, when known for this network. */
  wrappedNative: string | null;
  /** Keyless public endpoints, read in order. */
  publicRpcUrls: string[];
  /** Operator of each public endpoint, by host, so reports can attribute reads. */
  rpcOperators: Record<string, string>;
  /** An endpoint that serves only blocks already posted to the parent chain, when one exists. */
  postedViewRpc?: string;
  /** Public WebSocket endpoints, recorded for low-latency event ingestion. Reviews read over HTTPS and do not use them. */
  publicWsUrls?: string[];
  /** Alchemy's network slug, when Alchemy serves this network. */
  alchemySlug: string | null;
  /** Block explorer base URL; null when none is published. Links are omitted rather than invented. */
  explorerUrl: string | null;
  /** Blockscout REST base (`.../api/v2`) when the explorer's API answers without a browser checkpoint. Holder history
   * then reads logs from its Etherscan-compatible API, which serves any block range. */
  blockscoutRest: string | null;
  /** Widest eth_getLogs range the public endpoints accept; the RPC client also learns limits from rejections. */
  logRangeBlocks: number;
  /** How blocks become final on the parent chain. */
  settlement: { parentChain: string; parentChainId: number; rollupContract: string | null; note: string };
  /** Features that depend on this network's data sources. */
  features: { boxa: boolean; kleos: boolean; walletReview: boolean; nativeFundingSignals: boolean };
  facts: NetworkFact[];
  /** Facts that are not established and what would establish them. */
  unknowns: string[];
}

export const NETWORKS: Record<NetworkId, NetworkRecord> = {
  "elysium-99901": {
    id: "elysium-99901", status: "documented-mainnet", environment: "production", operator: "Kinetiq", chainId: 99901,
    name: "Elysium", shortName: "Elysium 99901",
    standing: "Elysium mainnet: Kinetiq's Orbit rollup settling to HyperEVM, chain ID 99901 as published in its docs.",
    native: { symbol: "HYPE", decimals: 18 }, wrappedNative: "0xba876237b0f021a6c6d852d6c26e107997cc5e81",
    // Kinetiq's official RPC first, followed by all live & community Elysium readers (matching OGsium's RPC pool +
    // Ascend/Chainzy/Boxa readers) with per-isolate health resting and archive tracking. rpc.boxa.club is batch-posted.
    publicRpcUrls: [
      "https://rpc.elysium.kinetiq.xyz",
      "https://rpc.montramarkets.xyz",
      "https://rpc.agoradex.app",
      "https://rpc.elyscan.live",
      "https://rpc.mesa.cx",
      "https://rpc.betweenquotes.xyz",
      "https://rpc.ascendlaunch.xyz",
      "https://rpc.chainzy.io",
      "https://rpc-live.boxa.club",
      "https://rpc.boxa.club",
    ],
    postedViewRpc: "https://rpc.boxa.club",
    rpcOperators: {
      "rpc.elysium.kinetiq.xyz": "Kinetiq's official Elysium RPC",
      "rpc.montramarkets.xyz": "Montra Markets RPC (community)",
      "rpc.agoradex.app": "AgoraDex RPC (community, archive, logs in 10,000-block pieces)",
      "rpc.elyscan.live": "Elyscan explorer RPC (community)",
      "rpc.mesa.cx": "Mesa RPC (community)",
      "rpc.betweenquotes.xyz": "BetweenQuotes RPC (community)",
      "rpc.ascendlaunch.xyz": "Ascend Launch RPC (community)",
      "rpc.chainzy.io": "Chainzy RPC (community)",
      "rpc-live.boxa.club": "Boxa community RPC (sequencer view)",
      "rpc.boxa.club": "Boxa community RPC (batch-posted view)",
    },
    alchemySlug: "elysium-mainnet", explorerUrl: "https://elysium.kinetiq.xyz/explorer", blockscoutRest: null, logRangeBlocks: 10_000,
    settlement: { parentChain: "HyperEVM", parentChainId: 999, rollupContract: "0x508c173dfe5f737b3493195bf785d71fa76fd217", note: "Arbitrum Orbit rollup settling to HyperEVM; a block can stay unposted for a while after it is sequenced." },
    features: { boxa: true, kleos: true, walletReview: false, nativeFundingSignals: false },
    facts: [
      { fact: "Mainnet chain ID 99901, currency HYPE, explorer elysium.kinetiq.xyz/explorer, settles to HyperEVM (chain ID 999).", source: "https://elysium.kinetiq.xyz/docs/connecting-to-elysium", basis: "official-docs" },
      { fact: "WHYPE on mainnet is 0xbA876237B0F021A6c6D852d6c26E107997cC5E81 (canonical; look-alikes exist).", source: "https://elysium.kinetiq.xyz/docs/contract-addresses", basis: "official-docs" },
      { fact: "rpc.elysium.kinetiq.xyz and rpc.agoradex.app returned chain 0x1863d (99901) and genesis 0x14cd46a8…b600 (14 December 2026).", source: "https://rpc.elysium.kinetiq.xyz", basis: "independent-rpc-check" },
      { fact: "rpc.elysium.kinetiq.xyz answered a whole-chain eth_getLogs until it passed 10,000 logs; rpc.agoradex.app refused ranges over 10,000 blocks (14 December 2026).", source: "https://rpc.elysium.kinetiq.xyz", basis: "independent-rpc-check" },
    ],
    unknowns: [
      "The posted view (rpc.boxa.club) has one community provider, so whether a block is posted to HyperEVM is not independently confirmed; without it the checkpoint is 64 blocks below the head.",
    ],
  },
};

export const DEFAULT_NETWORK: NetworkId = "elysium-99901";
/** Short public label for a standing. */
export const statusLabel = (status: NetworkStatus): string => status === "provisional" ? "Provisional" : status === "verified-test" ? "Official testnet" : status === "documented-mainnet" ? "Documented mainnet" : "Pending";
/** The primary (and only) network. */
export const PRIMARY_NETWORK: NetworkRecord = NETWORKS[DEFAULT_NETWORK];
export const networkReady = (network: NetworkRecord = PRIMARY_NETWORK) => network.chainId !== null && network.publicRpcUrls.length > 0;
export const SCANNED_NETWORKS: NetworkRecord[] = [PRIMARY_NETWORK];
export const networkByChainId = (chainId: number | null | undefined): NetworkRecord | undefined => SCANNED_NETWORKS.find((item) => item.chainId === chainId);
export const NETWORK: NetworkRecord = PRIMARY_NETWORK;

/** Parses a comma-separated list of HTTPS RPC URLs (OGsium RPC_URLS env convention), deduplicated in order. */
export function parseRpcUrls(raw?: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of (raw ?? "").split(",")) {
    const url = part.trim();
    if (/^https:\/\/[^\s]+$/.test(url) && !seen.has(url)) {
      seen.add(url);
      out.push(url);
    }
  }
  return out;
}

/** Returns a NetworkRecord overridden with env RPC_URLS when configured. */
export function networkWithRpc(raw?: string, base: NetworkRecord = PRIMARY_NETWORK): NetworkRecord {
  const urls = parseRpcUrls(raw);
  if (!urls.length) return base;
  return {
    ...base,
    publicRpcUrls: urls,
    postedViewRpc: base.postedViewRpc && urls.includes(base.postedViewRpc) ? base.postedViewRpc : undefined,
  };
}
