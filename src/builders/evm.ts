import {
  getSwapFromEvmTxPayload,
  getSwiftFromEvmGasLessParams,
  getHyperCoreSwiftFromEvmGasLessParams,
  getHyperCoreWithdrawParams,
  getBlinkGaslessFromEvmParams,
  getQuoteSuitableReferrerAddress,
  getQuoteRefundAddress,
  getEvmChainIdByName,
  type Quote,
  type Erc20Permit,
} from '@mayanfinance/swap-sdk';
import type { BuildEvmTxParams, EvmTransactionResult } from '../types';
import { createEvmProviderResolver, type EvmProviderResolver } from '../utils/evmProvider';

/**
 * Build unsigned EVM transaction based on quote type
 *
 * For HyperCore withdraws (fromChain === 'hypercore'): Returns typed data for EIP-712 signing
 * For gasless SWIFT and BLINK quotes: Returns typed data for EIP-712 signing (no on-chain tx)
 * For all other quotes: Returns transaction calldata for eth_sendRawTransaction
 *
 * `getEvmProvider` supplies the JSON-RPC provider of the source chain, which the
 * SDK requires for every on-chain build. Without one, builds that never read
 * the chain still work.
 */
export async function buildEvmTransaction(
  quote: Quote,
  params: BuildEvmTxParams,
  apiKey?: string,
  getEvmProvider: EvmProviderResolver = createEvmProviderResolver()
): Promise<EvmTransactionResult> {
  const {
    swapperAddress,
    destinationAddress,
    signerChainId,
    permit,
    referrerAddresses,
    customPayload,
    refundAddress,
    swiftRefundAddress,
    allowBlinkEvmDirectTransfer,
  } = params;

  const payload = customPayload ? hexToBuffer(customPayload) : undefined;
  // The SDK compares BLINK permits with strict bigint/number checks, so the
  // JSON strings are converted. Other quote types keep the permit exactly as
  // received: it is ABI-encoded or relayed as is.
  const permitParam: Erc20Permit | undefined = quote.type === 'BLINK' ? normalizePermit(permit) : permit;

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
      swiftRefundAddress ?? refundAddress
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
    const swiftRefund = swiftRefundAddress ?? refundAddress;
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
          swiftRefund
        )
      : getSwiftFromEvmGasLessParams(
          quote,
          swapperAddress,
          destinationAddress,
          referrerAddress,
          signerChainId,
          permitParam,
          payload,
          swiftRefund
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

  const evmProvider = getEvmProvider(getEvmChainIdByName(quote.fromChain));

  // Gasless BLINK: User signs a Permit2 transfer bound to the order, Blink's
  // relayer makes the deposit
  if (quote.type === 'BLINK' && quote.gasless) {
    const blinkParams = await getBlinkGaslessFromEvmParams(
      quote,
      swapperAddress,
      destinationAddress,
      referrerAddresses,
      signerChainId,
      permitParam,
      evmProvider,
      getQuoteRefundAddress(quote, swapperAddress, destinationAddress, { refundAddress, swiftRefundAddress }),
      apiKey
    );

    return {
      chainCategory: 'evm',
      quoteType: quote.type,
      gasless: true,
      typedData: {
        domain: blinkParams.typedData.domain,
        types: blinkParams.typedData.types,
        value: blinkParams.typedData.value,
      },
      // Opaque to clients - echoed back to /submit unchanged
      submitParams: {
        quoteHash: blinkParams.quoteHash,
        orderParams: blinkParams.orderParams,
        order: blinkParams.order,
      },
    };
  }

  // Non-gasless: Build transaction calldata
  const options = {
    evmProvider,
    apiKey,
    refundAddress,
    swiftRefundAddress,
    allowBlinkEvmDirectTransfer: allowBlinkEvmDirectTransfer === true,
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

  // A BLINK deposit sent to the input token itself is the plain transfer the
  // client opted in to with allowBlinkEvmDirectTransfer
  const directTransfer = quote.type === 'BLINK'
    && String(toAddress).toLowerCase() === quote.fromToken.contract.toLowerCase();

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
    ...(directTransfer ? { directTransfer: true as const } : {}),
  };
}

function normalizePermit(permit: Erc20Permit | undefined): Erc20Permit | undefined {
  if (!permit) return undefined;
  return {
    value: BigInt(permit.value),
    deadline: Number(permit.deadline),
    v: Number(permit.v),
    r: permit.r,
    s: permit.s,
  };
}

function hexToBuffer(hex: string): Buffer {
  const cleanHex = hex.startsWith('0x') ? hex.slice(2) : hex;
  return Buffer.from(cleanHex, 'hex');
}
