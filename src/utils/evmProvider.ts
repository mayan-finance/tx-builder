import { JsonRpcProvider } from 'ethers';

export type EvmProviderResolver = (chainId: number) => JsonRpcProvider;

/**
 * Stands in for a chain with no RPC URL configured. The SDK asks for a provider
 * on every EVM build but only reads the chain for some routes (BLINK), so builds
 * that never touch the chain keep working and the rest fail with a clear error
 * instead of a connection error against a made-up URL.
 */
class UnconfiguredRpcProvider extends JsonRpcProvider {
  readonly #chainId: number;

  constructor(chainId: number) {
    super('http://127.0.0.1', chainId, { staticNetwork: true });
    this.#chainId = chainId;
  }

  override async _send(): Promise<never> {
    throw new Error(`No RPC URL configured for chain ID ${this.#chainId}`);
  }
}

/**
 * Providers pinned to their chain (`staticNetwork`), so asking one for its
 * network costs no RPC call. swap-sdk >= 16 checks the provider's network on
 * every EVM build; without the pin each build would spend an eth_chainId round
 * trip and start failing whenever the RPC is unreachable, even for routes that
 * never read the chain.
 *
 * A provider is made per call, as before: sharing one would batch the RPC
 * calls of unrelated requests together, and public endpoints cap batch sizes.
 */
export function createEvmProviderResolver(evmRpcUrls: Record<number, string> = {}): EvmProviderResolver {
  return (chainId: number): JsonRpcProvider => {
    const rpcUrl = evmRpcUrls[chainId];
    return rpcUrl
      ? new JsonRpcProvider(rpcUrl, chainId, { staticNetwork: true })
      : new UnconfiguredRpcProvider(chainId);
  };
}
