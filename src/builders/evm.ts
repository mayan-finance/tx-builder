import {
  getSwapFromEvmTxPayload,
  getSwiftFromEvmGasLessParams,
  getHyperCoreSwiftFromEvmGasLessParams,
  getHyperCoreWithdrawParams,
  getQuoteSuitableReferrerAddress,
  type Quote,
  type Erc20Permit,
} from '@mayanfinance/swap-sdk';
import type { BuildEvmTxParams, EvmTransactionResult } from '../types';

/**
 * Build unsigned EVM transaction based on quote type
 *
 * For HyperCore withdraws (fromChain === 'hypercore'): Returns typed data for EIP-712 signing
 * For gasless SWIFT quotes: Returns typed data for EIP-712 signing (no on-chain tx)
 * For all other quotes: Returns transaction calldata for eth_sendRawTransaction
 */
export async function buildEvmTransaction(
  quote: Quote,
  params: BuildEvmTxParams,
  apiKey?: string
): Promise<EvmTransactionResult> {
  const {
    swapperAddress,
    destinationAddress,
    signerChainId,
    permit,
    referrerAddresses,
    customPayload,
    swiftRefundAddress,
  } = params;

  const payload = customPayload ? hexToBuffer(customPayload) : undefined;
  const permitParam: Erc20Permit | undefined = permit;

  // HyperCore withdraw: User signs Hyperliquid typed data, relayer submits via /submit
  if (quote.fromChain === 'hypercore') {
    if (quote.type !== 'SWIFT' || !quote.gasless) {
      throw new Error('Only SWIFT gasless quotes are supported for HyperCore withdraw');
    }
    const referrerAddress = getQuoteSuitableReferrerAddress(quote, referrerAddresses);
    const withdrawParams = getHyperCoreWithdrawParams(
      quote,
      swapperAddress,
      destinationAddress,
      referrerAddress,
      payload,
      swiftRefundAddress
    );

    return {
      chainCategory: 'evm',
      quoteType: quote.type,
      gasless: true,
      // No transaction - user signs typed data instead
      typedData: {
        domain: withdrawParams.domain,
        types: withdrawParams.types,
        value: withdrawParams.value,
      },
    };
  }

  // Gasless SWIFT: User signs typed data, relayer submits on-chain
  if (quote.type === 'SWIFT' && quote.gasless) {
    const referrerAddress = getQuoteSuitableReferrerAddress(quote, referrerAddresses);
    // HyperCore deposits route through the HC deposit processor with a deposit payload
    const gaslessParams = quote.toChain === 'hypercore'
      ? getHyperCoreSwiftFromEvmGasLessParams(
          quote,
          swapperAddress,
          destinationAddress,
          referrerAddress,
          signerChainId,
          permitParam,
          payload,
          swiftRefundAddress
        )
      : getSwiftFromEvmGasLessParams(
          quote,
          swapperAddress,
          destinationAddress,
          referrerAddress,
          signerChainId,
          permitParam,
          payload,
          swiftRefundAddress
        );

    return {
      chainCategory: 'evm',
      quoteType: quote.type,
      gasless: true,
      // No transaction for gasless - user signs typed data instead
      typedData: {
        domain: gaslessParams.orderTypedData.domain,
        types: gaslessParams.orderTypedData.types,
        value: gaslessParams.orderTypedData.value,
      },
      // Opaque to clients - echoed back to /submit unchanged
      submitParams: {
        swiftVersion: gaslessParams.swiftVersion,
        orderHash: gaslessParams.orderHash,
        orderParams: gaslessParams.orderParams,
        permitParams: gaslessParams.permitParams ?? null,
        customPayload: gaslessParams.customPayload,
      },
    };
  }

  // Non-gasless: Build transaction calldata
  const options = {
    apiKey,
    swiftRefundAddress,
  }
  const txPayload = await getSwapFromEvmTxPayload(
    quote,
    swapperAddress,
    destinationAddress,
    referrerAddresses,
    swapperAddress,
    signerChainId,
    payload,
    permitParam,
    options,
  );

  // Resolve the 'to' address if it's a promise
  const toAddress = typeof txPayload.to === 'string' 
    ? txPayload.to 
    : await txPayload.to;

  return {
    chainCategory: 'evm',
    quoteType: quote.type,
    gasless: false,
    transaction: {
      to: toAddress as string,
      data: txPayload.data as string,
      value: txPayload.value?.toString() ?? '0',
      chainId: typeof signerChainId === 'number' ? signerChainId : parseInt(signerChainId),
    },
    forwarderParams: txPayload._forwarder ? {
      method: txPayload._forwarder.method,
      params: txPayload._forwarder.params,
    } : undefined,
  };
}

function hexToBuffer(hex: string): Buffer {
  const cleanHex = hex.startsWith('0x') ? hex.slice(2) : hex;
  return Buffer.from(cleanHex, 'hex');
}

