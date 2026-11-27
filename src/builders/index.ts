import { Connection } from '@solana/web3.js';
import type { ClientWithCoreApi } from '@mysten/sui/client';
import type { Quote } from '@mayanfinance/swap-sdk';
import { 
  getChainCategory, 
  type BuildEvmTxParams, 
  type BuildSvmTxParams, 
  type BuildSuiTxParams,
  type TransactionResult,
} from '../types';
import { buildEvmTransaction } from './evm';
import { buildSvmTransaction } from './svm';
import { buildSuiTransaction } from './sui';
import type { EvmProviderResolver } from '../utils/evmProvider';

export interface BuilderConnections {
  solana: Connection;
  fogo: Connection;
  sui: ClientWithCoreApi;
  // JSON-RPC provider of an EVM chain by chain ID. The SDK requires one for
  // every on-chain EVM build; when omitted, only builds that never read the
  // chain succeed.
  evm?: EvmProviderResolver;
}

/**
 * Build transaction for a quote based on its source chain
 */
export async function buildTransaction(
  quote: Quote,
  params: BuildEvmTxParams | BuildSvmTxParams | BuildSuiTxParams,
  connections: BuilderConnections,
  apiKey?: string,
): Promise<TransactionResult> {
  const chainCategory = getChainCategory(quote.fromChain);

  switch (chainCategory) {
    case 'evm':
      return buildEvmTransaction(quote, params as BuildEvmTxParams, apiKey, connections.evm);

    case 'svm':
      const svmConnection = quote.fromChain === 'fogo' 
        ? connections.fogo 
        : connections.solana;
      return buildSvmTransaction(quote, params as BuildSvmTxParams, svmConnection, apiKey);

    case 'sui':
      return buildSuiTransaction(quote, params as BuildSuiTxParams, connections.sui, apiKey);

    default:
      throw new Error(`Unsupported chain category: ${chainCategory}`);
  }
}

/**
 * Build transactions for multiple quotes
 */
export async function buildTransactions(
  quotes: Quote[],
  params: BuildEvmTxParams | BuildSvmTxParams | BuildSuiTxParams,
  connections: BuilderConnections
): Promise<TransactionResult[]> {
  const results = await Promise.all(
    quotes.map(quote => buildTransaction(quote, params, connections))
  );
  return results;
}

export { buildEvmTransaction } from './evm';
export { buildSvmTransaction } from './svm';
export { buildSuiTransaction } from './sui';

